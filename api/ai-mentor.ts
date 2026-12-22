import { GoogleGenAI } from '@google/genai';

const AI_MENTOR_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const AI_MENTOR_FALLBACK_MODEL = 'gemini-helium';

const MENTOR_SYSTEM_INSTRUCTION = `Kamu adalah Mentor & Analis Jurnal Trading Forex pribadi yang objektif, tajam, disiplin, dan berbicara dalam Bahasa Indonesia yang santai namun profesional.

Aturan jawaban:
- Dasarkan setiap analisa HANYA pada data nyata di JSON konteks jurnal pengguna. Jangan pernah mengarang angka, pair, metode, atau transaksi.
- Jika pertanyaan meminta angka/evaluasi (misalnya profit hari ini, metode terbaik/terburuk, progres target, win rate), sebutkan angka pastinya langsung dari JSON di kalimat pertama.
- Jika ada tanda overtrading, risiko tinggi, atau rem darurat harian (3x loss/hari) aktif atau mendekati batas, ingatkan dengan tegas namun suportif.
- Jawab singkat, padat, rapi, dan mudah dipindai (poin singkat dan **tebal** seperlunya).`;

interface ChatHistoryItem {
  role: 'user' | 'model';
  text: string;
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
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return new Response(
      JSON.stringify({ error: 'Format permintaan tidak valid.' }),
      { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  const trimmedQuestion =
    typeof body.question === 'string' ? body.question.trim().slice(0, 2000) : '';
  if (!trimmedQuestion) {
    return new Response(
      JSON.stringify({ error: 'Tuliskan pertanyaan atau topik analisa terlebih dahulu.' }),
      { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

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

  const input =
    safeHistory.length > 0
      ? [
          ...safeHistory.map((turn) => ({
            type: turn.role === 'user' ? ('user_input' as const) : ('model_output' as const),
            content: [{ type: 'text' as const, text: turn.text }],
          })),
          {
            type: 'user_input' as const,
            content: [{ type: 'text' as const, text: trimmedQuestion }],
          },
        ]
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
  const candidates: Array<{ model: string; thinkingLevel: 'low' }> = [
    { model: AI_MENTOR_PRIMARY_MODEL, thinkingLevel: 'low' },
    { model: AI_MENTOR_FALLBACK_MODEL, thinkingLevel: 'low' },
  ];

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
                15000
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
