import { GoogleGenAI, Type } from '@google/genai';

const MODEL_NAME = 'gemini-4-hydrogen';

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

export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return new Response(
      JSON.stringify({
        error:
          'GEMINI_API_KEY belum terkonfigurasi di environment server. Tambahkan GEMINI_API_KEY di Environment Variables Vercel lalu redeploy.',
      }),
      { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  try {
    const body = (await request.json()) as {
      rawText?: string;
      imageBase64?: string;
      imageMimeType?: string;
      referenceDate?: string;
      usdToIdrRate?: number;
    };

    const { rawText = '', imageBase64, imageMimeType, referenceDate, usdToIdrRate } = body;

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
      return new Response(
        JSON.stringify({
          error: 'Isi catatan trade atau lampirkan screenshot terlebih dahulu.',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }

    const parts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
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

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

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
    return new Response(JSON.stringify(parsed), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal memproses data trade.';
    return new Response(
      JSON.stringify({
        error: `Gagal memproses impor catatan: ${message}`,
      }),
      { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
}
