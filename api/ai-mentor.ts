import { GoogleGenAI } from '@google/genai';

const AI_MENTOR_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const AI_MENTOR_FALLBACK_MODEL = 'gemini-helium';

const MENTOR_SYSTEM_INSTRUCTION = `Kamu adalah Mentor & Analis Jurnal Trading Forex pribadi yang objektif, tajam, disiplin, dan berbicara dalam Bahasa Indonesia yang santai namun profesional.

Aturan jawaban:
- Dasarkan setiap analisa HANYA pada data nyata di JSON konteks jurnal pengguna dan visual chart pada screenshot yang dilampirkan. Jangan pernah mengarang angka, pair, metode, atau transaksi.
- Jika pertanyaan meminta angka/evaluasi (misalnya profit hari ini, metode terbaik/terburuk, progres target, win rate), sebutkan angka pastinya langsung dari JSON di kalimat pertama.
- Jika pengguna melampirkan screenshot chart (misalnya H4, H1, M30, M15, M5, M1, Entry/Exit), analisa secara tajam dan jujur:
  1. **Keselarasan Multi-Timeframe**: arah tren & struktur market di timeframe besar (HTF) dibandingkan konfirmasi entry di timeframe kecil (LTF).
  2. **Area Penting & Price Action**: zona Support/Resistance, Supply/Demand, liquidity sweep, FVG/order block, atau breakout yang terlihat.
  3. **Eksekusi & Risiko**: kualitas titik entry, penempatan Stop Loss/Take Profit, estimasi Risk:Reward, dan kecocokan dengan metode di jurnal.
  4. **Saran Konkret**: apa yang sudah bagus dan apa yang perlu diperbaiki. Jika gambar buram, terpotong, atau angka harga/SL/TP tidak terbaca jelas, katakan jujur bagian mana yang tidak terlihat jelas.
- Jika ada tanda overtrading, risiko tinggi, atau rem darurat harian (3x loss/hari) aktif atau mendekati batas, ingatkan dengan tegas namun suportif.
- Jawab singkat, padat, rapi, dan mudah dipindai (poin singkat dan **tebal** seperlunya).`;

interface ChatHistoryItem {
  role: 'user' | 'model';
  text: string;
}

interface RawAiImageInput {
  mimeType?: string;
  base64?: string;
  label?: string;
}

interface SafeAiImage {
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  base64: string;
  label: string;
}

const ALLOWED_IMAGE_MIMES = new Set(['image/webp', 'image/jpeg', 'image/png']);
const MAX_AI_IMAGES = 6;
const MAX_IMAGE_BASE64_LEN = 600_000;

function sanitizeAiImages(rawImages: unknown): SafeAiImage[] {
  if (!Array.isArray(rawImages)) return [];
  const result: SafeAiImage[] = [];
  for (const item of rawImages) {
    if (result.length >= MAX_AI_IMAGES) break;
    if (!item || typeof item !== 'object') continue;
    const raw = item as RawAiImageInput;
    if (typeof raw.base64 !== 'string') continue;

    let cleanBase64 = raw.base64.trim();
    let inferredMime = typeof raw.mimeType === 'string' ? raw.mimeType.trim().toLowerCase() : '';

    const dataUrlMatch = /^data:(image\/(?:webp|jpeg|png));base64,(.+)$/i.exec(cleanBase64);
    if (dataUrlMatch) {
      inferredMime = dataUrlMatch[1].toLowerCase();
      cleanBase64 = dataUrlMatch[2].trim();
    } else if (cleanBase64.startsWith('data:')) {
      continue;
    }

    if (!ALLOWED_IMAGE_MIMES.has(inferredMime)) continue;
    if (!cleanBase64 || cleanBase64.length > MAX_IMAGE_BASE64_LEN) continue;

    const cleanLabel =
      typeof raw.label === 'string'
        ? raw.label.replace(/[\r\n]+/g, ' ').trim().slice(0, 24)
        : '';

    result.push({
      mimeType: inferredMime as SafeAiImage['mimeType'],
      base64: cleanBase64,
      label: cleanLabel,
    });
  }
  return result;
}

function isRetryableModelError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toUpperCase();
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('HIGH DEMAND') ||
    msg.includes('OVERLOADED') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('TIMEOUT') ||
    msg.includes('504')
  );
}

export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return new Response(
      JSON.stringify({
        error:
          'GEMINI_API_KEY belum tersedia di environment server. Tambahkan GEMINI_API_KEY di Environment Variables hosting (atau Settings > Secrets di AI Studio).',
      }),
      { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  let body: {
    question?: string;
    history?: ChatHistoryItem[];
    context?: Record<string, unknown>;
    images?: RawAiImageInput[];
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return new Response(
      JSON.stringify({ error: 'Format permintaan tidak valid.' }),
      { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  const safeImages = sanitizeAiImages(body.images);
  const rawTrimmedQuestion =
    typeof body.question === 'string' ? body.question.trim().slice(0, 2000) : '';
  if (!rawTrimmedQuestion && safeImages.length === 0) {
    return new Response(
      JSON.stringify({
        error: 'Tuliskan pertanyaan atau lampirkan minimal 1 screenshot chart terlebih dahulu.',
      }),
      { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  const trimmedQuestion =
    rawTrimmedQuestion ||
    'Analisa screenshot chart trading terlampir secara menyeluruh (keselarasan timeframe, struktur, area penting, kualitas entry, SL/TP & risiko, serta evaluasi singkat).';

  const safeHistory: ChatHistoryItem[] = Array.isArray(body.history)
    ? body.history
        .filter(
          (m): m is ChatHistoryItem =>
            Boolean(m) &&
            (m.role === 'user' || m.role === 'model') &&
            typeof m.text === 'string' &&
            m.text.trim().length > 0
        )
        .slice(-10)
        .map((m) => ({
          role: m.role,
          text: m.text.trim().slice(0, 2000),
        }))
    : [];

  let serializedContext = '{}';
  try {
    serializedContext = JSON.stringify(body.context ?? {}).slice(0, 18000);
  } catch {
    serializedContext = '{}';
  }

  const fullSystemInstruction = `${MENTOR_SYSTEM_INSTRUCTION}

Snapshot data jurnal trading pengguna saat ini (JSON):
${serializedContext}`;

  const userContent: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: SafeAiImage['mimeType']; data: string }
  > = [];

  safeImages.forEach((img, idx) => {
    const tag = img.label || `Chart ${idx + 1}`;
    userContent.push({
      type: 'text',
      text: `[Foto chart ${idx + 1}/${safeImages.length}: ${tag}]`,
    });
    userContent.push({
      type: 'image',
      mime_type: img.mimeType,
      data: img.base64,
    });
  });

  userContent.push({
    type: 'text',
    text: trimmedQuestion,
  });

  const input =
    safeHistory.length > 0
      ? [
          ...safeHistory.map((turn) => ({
            type: turn.role === 'user' ? ('user_input' as const) : ('model_output' as const),
            content: [{ type: 'text' as const, text: turn.text }],
          })),
          {
            type: 'user_input' as const,
            content: userContent,
          },
        ]
      : safeImages.length > 0
      ? userContent
      : trimmedQuestion;

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const encoder = new TextEncoder();
  const hasImages = safeImages.length > 0;
  const candidates: Array<{ model: string; thinkingLevel: 'low' }> = hasImages
    ? [
        { model: AI_MENTOR_FALLBACK_MODEL, thinkingLevel: 'low' },
        { model: AI_MENTOR_PRIMARY_MODEL, thinkingLevel: 'low' },
      ]
    : [
        { model: AI_MENTOR_PRIMARY_MODEL, thinkingLevel: 'low' },
        { model: AI_MENTOR_FALLBACK_MODEL, thinkingLevel: 'low' },
      ];
  const candidateTimeoutMs = hasImages ? 25000 : 15000;

  const readable = new ReadableStream({
    async start(controller) {
      let closed = false;
      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };
      const sendEvent = (payload: Record<string, unknown>) => {
        safeEnqueue(`data: ${JSON.stringify(payload)}\n\n`);
      };
      const closeStream = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // stream already closed
        }
      };

      safeEnqueue(': connected\n\n');

      let emittedAnyText = false;
      let lastError: unknown = null;

      for (let i = 0; i < candidates.length; i += 1) {
        if (closed || request.signal.aborted) break;
        const candidate = candidates[i];
        let timeoutId: ReturnType<typeof setTimeout> | undefined;
        try {
          const stream = await Promise.race([
            ai.interactions.create({
              model: candidate.model,
              input,
              system_instruction: fullSystemInstruction,
              generation_config: { thinking_level: candidate.thinkingLevel },
              stream: true,
              store: false,
            }),
            new Promise<never>((_, reject) => {
              timeoutId = setTimeout(
                () => reject(new Error(`Timeout menghubungi ${candidate.model}`)),
                candidateTimeoutMs
              );
            }),
          ]);
          if (timeoutId) clearTimeout(timeoutId);

          for await (const event of stream) {
            if (closed || request.signal.aborted) break;
            if (
              event.event_type === 'step.delta' &&
              event.delta?.type === 'text' &&
              event.delta.text
            ) {
              emittedAnyText = true;
              sendEvent({ type: 'delta', text: event.delta.text });
            }
          }

          if (emittedAnyText) {
            sendEvent({ type: 'done' });
            closeStream();
            return;
          }

          lastError = new Error('AI tidak mengembalikan jawaban teks.');
        } catch (err) {
          if (timeoutId) clearTimeout(timeoutId);
          lastError = err;
          const errMsg = err instanceof Error ? err.message : String(err);
          if (!emittedAnyText && i < candidates.length - 1 && isRetryableModelError(err)) {
            continue;
          }
          if (!emittedAnyText && i < candidates.length - 1) {
            const upper = errMsg.toUpperCase();
            if (!upper.includes('API_KEY_INVALID') && !upper.includes('PERMISSION_DENIED')) {
              continue;
            }
          }
          break;
        }
      }

      const rawMsg =
        lastError instanceof Error ? lastError.message : 'Terjadi kesalahan saat menghubungi AI.';
      const upper = rawMsg.toUpperCase();

      let friendlyError = `Gagal menganalisis dengan AI: ${rawMsg}`;
      if (upper.includes('API_KEY_INVALID') || upper.includes('PERMISSION_DENIED')) {
        friendlyError =
          'Kunci API Gemini tidak valid atau akses ditolak. Periksa GEMINI_API_KEY di Environment Variables hosting (atau Settings > Secrets).';
      } else if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('429')) {
        friendlyError =
          'Batas kuota AI sementara habis. Tunggu beberapa saat lalu coba lagi.';
      } else if (isRetryableModelError(lastError)) {
        friendlyError = 'Server AI sedang padat sementara. Klik Coba Lagi beberapa detik lagi.';
      }

      sendEvent({ type: 'error', error: friendlyError });
      closeStream();
    },
  });

  return new Response(readable, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
