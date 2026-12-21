import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-4-hydrogen';

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const PARSE_SYSTEM_INSTRUCTION = `Kamu adalah asisten pencatatan Jurnal Trading Forex. Tugasmu mengekstrak daftar transaksi forex dari catatan teks atau screenshot history trading menjadi data terstruktur dalam Bahasa Indonesia.

Untuk setiap transaksi, tentukan:
- dateKey: format YYYY-MM-DD (jika tahun tidak disebut, gunakan tahun dari tanggal referensi saat ini)
- session: wajib salah satu dari "Asia", "London", atau "New York" (perkirakan dari jam atau keterangan sesi, default "London")
- pair: simbol pair huruf besar seperti "XAUUSD", "EURUSD", "GBPUSD", "USDJPY"
- position: wajib "Buy" atau "Sell"
- method: nama metode / strategi setup yang digunakan (contoh: "Breakout Structure", "Pullback EMA", "Supply & Demand", "SMC / FVG", "Support & Resistance", "Counter-Trend Scalping"). Jika tidak disebut, simpulkan ringkas dari catatan atau isi "Setup Umum".
- riskPercent: angka persentase risiko per trade (default 1.5 jika tidak disebut)
- outcome: wajib "Win", "Loss", atau "BE"
- pnlIdr: angka bulat Rupiah bertanda (+ untuk Win, - untuk Loss, 0 untuk BE). Jika dalam USD atau ribuan (misal "+15rb", "-10k"), konversi ke angka penuh Rupiah (jika USD tanpa kurs, gunakan Rp16.000/USD).
- note: catatan singkat setup & kondisi eksekusi (maks 1 kalimat).`;

const app = express();
app.use(express.json({ limit: '15mb' }));

app.post('/api/analyze-trades', async (req, res) => {
  const ai = createGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'GEMINI_API_KEY belum terkonfigurasi di environment server. Silakan gunakan tab Input Manual untuk mencatat trade.',
    });
    return;
  }

  try {
    const {
      rawText = '',
      imageBase64,
      imageMimeType,
      referenceDate,
      usdToIdrRate,
    } = req.body as {
      rawText?: string;
      imageBase64?: string;
      imageMimeType?: string;
      referenceDate?: string;
      usdToIdrRate?: number;
    };

    const safeUsdRate =
      typeof usdToIdrRate === 'number' &&
      Number.isFinite(usdToIdrRate) &&
      usdToIdrRate > 0 &&
      usdToIdrRate <= 1_000_000
        ? usdToIdrRate
        : 16000;

    const trimmedText = typeof rawText === 'string' ? rawText.trim() : '';
    const hasImage = typeof imageBase64 === 'string' && imageBase64.length > 0;

    if (!trimmedText && !hasImage) {
      res.status(400).json({
        error: 'Isi catatan trade atau lampirkan screenshot terlebih dahulu.',
      });
      return;
    }

    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [];

    if (hasImage) {
      const allowedMime =
        typeof imageMimeType === 'string' && imageMimeType.startsWith('image/')
          ? imageMimeType
          : 'image/png';
      parts.push({
        inlineData: {
          mimeType: allowedMime,
          data: imageBase64,
        },
      });
    }

    const promptText = [
      `Tanggal referensi: ${referenceDate || new Date().toISOString().slice(0, 10)}.`,
      `Gunakan kurs konversi user: 1 USD = Rp${safeUsdRate} dan 1 USD = 100 Cent/USC (1 USC = Rp${safeUsdRate / 100}). Konversi nilai USD atau Cent/USC ke pnlIdr (Rupiah penuh).`,
      trimmedText
        ? `Catatan transaksi dari user:\n${trimmedText}`
        : 'Ekstrak seluruh transaksi yang terlihat pada screenshot terlampir.',
    ].join('\n\n');

    parts.push({ text: promptText });

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: { parts },
      config: {
        systemInstruction: PARSE_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            parsedTrades: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  dateKey: { type: Type.STRING },
                  session: { type: Type.STRING },
                  pair: { type: Type.STRING },
                  position: { type: Type.STRING },
                  method: { type: Type.STRING },
                  riskPercent: { type: Type.NUMBER },
                  outcome: { type: Type.STRING },
                  pnlIdr: { type: Type.NUMBER },
                  note: { type: Type.STRING },
                },
                required: [
                  'dateKey',
                  'session',
                  'pair',
                  'position',
                  'method',
                  'riskPercent',
                  'outcome',
                  'pnlIdr',
                  'note',
                ],
              },
            },
          },
          required: ['parsedTrades'],
        },
      },
    });

    const jsonStr = (response.text ?? '{}').trim();
    const parsed = JSON.parse(jsonStr);
    res.json(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal memproses data trade.';
    res.status(500).json({
      error: `Gagal memproses impor catatan: ${message}`,
    });
  }
});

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

app.post('/api/ai-mentor', async (req, res) => {
  const ai = createGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'GEMINI_API_KEY belum tersedia di environment server. Periksa pengaturan kunci API di panel Settings > Secrets.',
    });
    return;
  }

  const {
    question = '',
    history = [],
    context = {},
  } = req.body as {
    question?: string;
    history?: ChatHistoryItem[];
    context?: Record<string, unknown>;
  };

  const trimmedQuestion = typeof question === 'string' ? question.trim().slice(0, 2000) : '';
  if (!trimmedQuestion) {
    res.status(400).json({ error: 'Tuliskan pertanyaan atau topik analisa terlebih dahulu.' });
    return;
  }

  const safeHistory: ChatHistoryItem[] = Array.isArray(history)
    ? history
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
    serializedContext = JSON.stringify(context ?? {}).slice(0, 18000);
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

  // Configure Server-Sent Events for instant streaming responsiveness
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let clientClosed = false;
  // In Node.js 18+, req emits 'close' once the request body finishes reading.
  // Listen on res 'close' while checking !res.writableEnded to detect actual client disconnect.
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  const sendEvent = (payload: Record<string, unknown>) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  const candidates: Array<{ model: string; thinkingLevel: 'low' }> = [
    { model: AI_MENTOR_PRIMARY_MODEL, thinkingLevel: 'low' },
    { model: AI_MENTOR_FALLBACK_MODEL, thinkingLevel: 'low' },
  ];

  // Emit an immediate SSE comment so proxies flush the stream right away
  if (!clientClosed && !res.writableEnded) {
    res.write(': connected\n\n');
  }

  let emittedAnyText = false;
  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i += 1) {
    if (clientClosed) break;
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
        if (clientClosed) break;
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
        if (!res.writableEnded) res.end();
        return;
      }

      // If primary returned empty text without error, try fallback
      lastError = new Error('AI tidak mengembalikan jawaban teks.');
      console.warn(`[ai-mentor] ${candidate.model} returned empty text stream.`);
    } catch (err) {
      if (timeoutId) clearTimeout(timeoutId);
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      console.warn(`[ai-mentor] ${candidate.model} failed: ${errMsg}`);
      // Only fall back before any output chunk has been streamed
      if (!emittedAnyText && i < candidates.length - 1 && isRetryableModelError(err)) {
        continue;
      }
      // Also allow fallback on transient network hiccup or timeout before any output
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
      'Kunci API Gemini tidak valid atau akses ditolak. Silakan periksa kembali di panel Settings > Secrets.';
  } else if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('429')) {
    friendlyError =
      'Batas kuota AI sementara habis. Tunggu beberapa saat lalu coba lagi, atau periksa tier kunci API di panel Settings > Secrets.';
  } else if (isRetryableModelError(lastError)) {
    friendlyError =
      'Server AI sedang padat sementara. Klik Coba Lagi beberapa detik lagi.';
  }

  sendEvent({ type: 'error', error: friendlyError });
  if (!res.writableEnded) res.end();
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JurnalFx server listening on http://localhost:${PORT}`);
  });
}

startServer();
