import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ImagePlus, Loader2, RefreshCw, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import type {
  AiChatMessage,
  AiImageAttachment,
  DailyNote,
  DashboardSummary,
  DisplayCurrency,
  FinancialGoal,
  TodayPerformance,
} from '../types/journal';
import { compressTradeScreenshot } from '../utils/imageCompressor';
import {
  BLUEPRINT_LIMITS,
  computeGoalProgress,
  formatIdr,
  formatMoney,
  getCurrencyShortLabel,
} from '../utils/tradingEngine';

export interface PendingAiAttachments {
  nonce: number;
  images: AiImageAttachment[];
  suggestedPrompt: string;
}

interface AiMentorSectionProps {
  messages: AiChatMessage[];
  overallSummary: DashboardSummary;
  todayStats: TodayPerformance;
  goals: FinancialGoal[];
  notes: DailyNote[];
  displayCurrency: DisplayCurrency;
  usdToIdrRate: number;
  pendingAttachments?: PendingAiAttachments | null;
  onConsumePendingAttachments?: () => void;
  onSaveMessage: (role: 'user' | 'model', text: string) => Promise<void>;
  onClearMessages: () => Promise<void>;
}

const TIMEFRAME_PRESETS = ['H4', 'H1', 'M30', 'M15', 'M5', 'M1'] as const;

function guessTimeframeLabel(filename: string): string {
  const upper = filename.toUpperCase();
  const match = /\b(D1|W1|H4|H2|H1|M30|M15|M5|M3|M1|ENTRY|EXIT|TP|SL)\b/.exec(upper);
  if (match) return match[1].slice(0, BLUEPRINT_LIMITS.SCREENSHOT_LABEL_MAX);
  return '';
}

function buildMessageWithPhotoSummary(question: string, images: AiImageAttachment[]): string {
  if (images.length === 0) return question;
  const labels = images.map((img, i) => img.label.trim() || `Chart ${i + 1}`).join(', ');
  const prefix = `[Lampiran foto: ${labels}]`;
  return question ? `${prefix}\n${question}` : prefix;
}

const SUGGESTED_PROMPTS = [
  'Analisa performa trading saya secara keseluruhan',
  'Evaluasi hasil profit / loss saya hari ini',
  'Metode mana yang paling menguntungkan dan mana yang harus dihindari?',
  'Cek catatan harian dan evaluasi psikologi trading saya',
  'Strategi realistis untuk mencapai target wishlist terdekat saya',
];

function renderInlineBold(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-semibold text-slate-900 dark:text-slate-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function SafeMessageText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-xs sm:text-sm leading-relaxed">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={idx} className="h-1" aria-hidden="true" />;
        }
        if (/^#{1,3}\s+/.test(line)) {
          return (
            <h4 key={idx} className="font-semibold text-slate-900 dark:text-slate-100 pt-1">
              {renderInlineBold(line.replace(/^#{1,3}\s+/, ''))}
            </h4>
          );
        }
        if (/^[-*•]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-teal-600 dark:text-teal-400 mt-0.5 shrink-0">•</span>
              <span className="flex-1">{renderInlineBold(line.replace(/^[-*•]\s+/, ''))}</span>
            </div>
          );
        }
        if (/^\d+\.\s+/.test(line)) {
          const match = /^(\d+\.)\s+(.*)$/.exec(line);
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="font-mono font-semibold text-teal-700 dark:text-teal-400 shrink-0">
                {match?.[1]}
              </span>
              <span className="flex-1">{renderInlineBold(match?.[2] ?? line)}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(rawLine)}</p>;
      })}
    </div>
  );
}

export function AiMentorSection({
  messages,
  overallSummary,
  todayStats,
  goals,
  notes,
  displayCurrency,
  usdToIdrRate,
  pendingAttachments,
  onConsumePendingAttachments,
  onSaveMessage,
  onClearMessages,
}: AiMentorSectionProps) {
  const [streamingText, setStreamingText] = useState('');
  const [optimisticUserText, setOptimisticUserText] = useState<string | null>(null);
  const [optimisticUserThumbs, setOptimisticUserThumbs] = useState<string[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [attachments, setAttachments] = useState<AiImageAttachment[]>([]);
  const [isCompressingImages, setIsCompressingImages] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedRequest, setLastFailedRequest] = useState<{
    question: string;
    images: AiImageAttachment[];
  } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastConsumedNonceRef = useRef<number | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, streamingText, isLoading]);

  useEffect(() => {
    if (!pendingAttachments) return;
    if (lastConsumedNonceRef.current === pendingAttachments.nonce) return;
    lastConsumedNonceRef.current = pendingAttachments.nonce;
    setAttachments(pendingAttachments.images.slice(0, BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE));
    if (pendingAttachments.suggestedPrompt) {
      setInputValue(pendingAttachments.suggestedPrompt);
    }
    setErrorMsg(null);
    onConsumePendingAttachments?.();
  }, [pendingAttachments, onConsumePendingAttachments]);

  const appendImageFiles = async (files: File[]) => {
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    const slotsLeft = Math.max(0, BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE - attachments.length);
    if (slotsLeft <= 0) {
      setErrorMsg(
        `Maksimal ${BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE} screenshot per pertanyaan.`
      );
      return;
    }

    setErrorMsg(null);
    setIsCompressingImages(true);
    try {
      const nextItems: AiImageAttachment[] = [];
      for (let i = 0; i < Math.min(slotsLeft, imageFiles.length); i += 1) {
        const file = imageFiles[i];
        const compressed = await compressTradeScreenshot(file);
        nextItems.push({
          id: `ai-img-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          label: guessTimeframeLabel(file.name),
          mimeType: compressed.mimeType,
          base64: compressed.base64ForAi,
          previewUrl: compressed.thumbDataUrl || compressed.fullDataUrl,
        });
      }
      setAttachments((prev) =>
        [...prev, ...nextItems].slice(0, BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE)
      );
      if (imageFiles.length > slotsLeft) {
        setErrorMsg(
          `Hanya ${slotsLeft} gambar pertama yang ditambahkan (maksimal ${BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE} foto).`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses screenshot.');
    } finally {
      setIsCompressingImages(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) {
      void appendImageFiles(files);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const pastedImages: File[] = [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) pastedImages.push(file);
      }
    }
    if (pastedImages.length > 0) {
      e.preventDefault();
      void appendImageFiles(pastedImages);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length > 0) {
      void appendImageFiles(files);
    }
  };

  const handleUpdateAttachmentLabel = (id: string, label: string) => {
    const safeLabel = label.slice(0, BLUEPRINT_LIMITS.SCREENSHOT_LABEL_MAX);
    setAttachments((prev) => prev.map((img) => (img.id === id ? { ...img, label: safeLabel } : img)));
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((img) => img.id !== id));
  };

  const contextPayload = useMemo(() => {
    const money = (idr: number, showPlus = false) =>
      formatMoney(idr, displayCurrency, usdToIdrRate, showPlus);

    return {
      mataUangAktif: `${getCurrencyShortLabel(displayCurrency)} (1 USD = ${formatIdr(usdToIdrRate)}, 1 USD = 100 Cent/USC)`,
      ringkasanAkun: {
        modalAwal: money(overallSummary.accountInitialCapitalIdr),
        totalDepositBersih: money(overallSummary.netCashflowIdr, true),
        saldoSaatIni: money(overallSummary.currentBalanceIdr),
        profitLossBersih: money(overallSummary.pureTradingPnLIdr, true),
        returnPct: `${overallSummary.pureTradingReturnPct}%`,
        totalTrade: overallSummary.totalTrades,
        winCount: overallSummary.winCount,
        lossCount: overallSummary.lossCount,
        beCount: overallSummary.beCount,
        winRatePct: `${overallSummary.winRatePct}%`,
        profitFactor:
          overallSummary.profitFactor === null ? 'Infinity' : overallSummary.profitFactor,
        avgWin: money(overallSummary.avgWinIdr),
        avgLoss: money(overallSummary.avgLossIdr),
      },
      performaHariIni: {
        tanggal: todayStats.dateLabel,
        totalTrade: todayStats.totalTrades,
        win: todayStats.winCount,
        loss: todayStats.lossCount,
        be: todayStats.beCount,
        winRatePct: `${todayStats.winRatePct}%`,
        profitLossHariIni: money(todayStats.netPnLIdr, true),
        remDaruratStatus: overallSummary.circuitBreaker.isTodayTriggered
          ? 'TERPICU (3x+ loss hari ini)'
          : overallSummary.circuitBreaker.isWarning
          ? 'PERINGATAN (2x loss hari ini)'
          : 'Aman',
      },
      analisaMetode: overallSummary.methodStats.map((m) => ({
        metode: m.method,
        trade: m.totalTrades,
        winRate: `${m.winRatePct}%`,
        netPnL: money(m.netPnLIdr, true),
        profitFactor: m.profitFactor === null ? 'Infinity' : m.profitFactor,
        pairTerbanyak: m.topPair,
      })),
      performaPerPair: overallSummary.pairStats.map((p) => ({
        pair: p.pair,
        trade: p.totalTrades,
        winRate: `${p.winRatePct}%`,
        netPnL: money(p.netPnLIdr, true),
      })),
      riwayatTradeTerbaru: overallSummary.computedRows.slice(-20).map((r) => ({
        no: r.no,
        tanggal: r.dateLabel,
        sesi: r.session,
        pair: r.pair,
        posisi: r.position,
        metode: r.method,
        risikoPct: r.riskPercent,
        hasil: r.outcome,
        pnl: money(r.pnlIdr, true),
        catatan: r.note,
      })),
      targetWishlist: goals.map((g) => {
        const p = computeGoalProgress(overallSummary.currentBalanceIdr, g.targetAmountIdr);
        return {
          nama: g.title,
          target: money(g.targetAmountIdr),
          tercapaiPct: `${p.progressPct}%`,
          sisaPct: `${p.remainingPct}%`,
          kurang: money(p.remainingIdr),
          status: p.isAchieved ? 'Tercapai' : 'Proses',
        };
      }),
      catatanHarianTerbaru: notes.slice(0, 8).map((n) => ({
        tanggal: n.dateLabel,
        judul: n.title,
        kondisi: n.mood,
        isi: n.content.slice(0, 400),
      })),
    };
  }, [overallSummary, todayStats, goals, notes, displayCurrency, usdToIdrRate]);

  const sendQuestion = async (
    rawQuestion: string,
    options?: { skipSavingUserMsg?: boolean; imagesOverride?: AiImageAttachment[] }
  ) => {
    const question = rawQuestion.trim();
    const sentImages = options?.imagesOverride ?? attachments;
    const skipSavingUserMsg = Boolean(options?.skipSavingUserMsg);

    if ((!question && sentImages.length === 0) || isLoading || isCompressingImages) return;

    const effectivePrompt =
      question ||
      'Analisa screenshot chart trading terlampir secara menyeluruh (keselarasan timeframe, struktur, area penting, kualitas entry, SL/TP & risiko, serta evaluasi singkat).';
    const savedDisplayText = buildMessageWithPhotoSummary(effectivePrompt, sentImages);

    setErrorMsg(null);
    setLastFailedRequest(null);
    if (!options?.imagesOverride) {
      setInputValue('');
      setAttachments([]);
    }
    setStreamingText('');
    setIsLoading(true);

    const lastSavedMsg = messages[messages.length - 1];
    const isDuplicateUnanswered =
      Boolean(lastSavedMsg) &&
      lastSavedMsg.role === 'user' &&
      lastSavedMsg.text.trim() === savedDisplayText.trim();

    if (!skipSavingUserMsg && !isDuplicateUnanswered) {
      setOptimisticUserText(savedDisplayText);
      setOptimisticUserThumbs(sentImages.map((img) => img.previewUrl));
      try {
        await onSaveMessage('user', savedDisplayText);
        setOptimisticUserText(null);
        setOptimisticUserThumbs([]);
      } catch {
        // Keep optimistic message visible while continuing to answer
      }
    }

    const controller = new AbortController();
    const timeoutMs = sentImages.length > 0 ? 45000 : 35000;
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const priorHistory = messages.slice(-8).map((m) => ({ role: m.role, text: m.text }));
      while (
        priorHistory.length > 0 &&
        priorHistory[priorHistory.length - 1].role === 'user' &&
        priorHistory[priorHistory.length - 1].text.trim() === savedDisplayText.trim()
      ) {
        priorHistory.pop();
      }

      const response = await fetch('/api/ai-mentor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: effectivePrompt,
          history: priorHistory,
          context: contextPayload,
          images: sentImages.map((img) => ({
            mimeType: img.mimeType,
            base64: img.base64,
            label: img.label,
          })),
        }),
        signal: controller.signal,
      });

      const contentType = response.headers.get('content-type') || '';

      // Handle non-SSE JSON error responses (e.g. missing key 503, 404 on static host, or 400)
      if (!response.ok || contentType.includes('application/json')) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        if (response.status === 404 || response.status === 405) {
          throw new Error(
            'Layanan AI (/api/ai-mentor) belum tersedia di alamat website ini. Pastikan project sudah di-push dengan endpoint API & GEMINI_API_KEY diatur di hosting (atau gunakan link AI Studio).'
          );
        }
        throw new Error(
          data.error ||
            `Gagal mendapatkan analisa dari AI (HTTP ${response.status}). Silakan coba lagi.`
        );
      }

      if (!response.body) {
        throw new Error('Koneksi streaming ke AI terputus.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      const processEventBlock = (rawBlock: string) => {
        const line = rawBlock.trim();
        if (!line.startsWith('data:')) return;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) return;

        let payload: { type?: string; text?: string; error?: string };
        try {
          payload = JSON.parse(jsonStr) as {
            type?: string;
            text?: string;
            error?: string;
          };
        } catch {
          return;
        }

        if (payload.type === 'delta' && payload.text) {
          accumulated += payload.text;
          setStreamingText(accumulated);
        } else if (payload.type === 'error') {
          throw new Error(payload.error || 'Gagal mendapatkan analisa dari AI.');
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          processEventBlock(evt);
        }
      }

      if (buffer.trim()) {
        processEventBlock(buffer);
      }

      const finalAnswer = accumulated.trim();
      if (!finalAnswer) {
        throw new Error('AI tidak mengembalikan jawaban. Silakan coba lagi.');
      }

      await onSaveMessage('model', finalAnswer);
      setStreamingText('');
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      setErrorMsg(
        isTimeout
          ? 'Permintaan ke AI terlalu lama. Klik Coba Lagi untuk mengirim ulang.'
          : err instanceof Error
          ? err.message
          : 'Gagal menghubungi server AI.'
      );
      setLastFailedRequest({ question: effectivePrompt, images: sentImages });
      setStreamingText('');
    } finally {
      window.clearTimeout(timeoutId);
      setOptimisticUserText(null);
      setOptimisticUserThumbs([]);
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(inputValue);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendQuestion(inputValue);
    }
  };

  const handleClearChat = async () => {
    if (isLoading || isClearing) return;
    setIsClearing(true);
    setErrorMsg(null);
    setLastFailedRequest(null);
    setStreamingText('');
    try {
      await onClearMessages();
      setConfirmingClear(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus riwayat chat.');
    } finally {
      setIsClearing(false);
    }
  };

  const hasAnyMessages = messages.length > 0 || Boolean(optimisticUserText) || Boolean(streamingText);

  return (
    <section
      aria-label="AI Mentor dan Analis Trading"
      className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden transition-colors"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-teal-700 dark:text-teal-400">
            <Sparkles className="w-5 h-5" aria-hidden="true" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              AI Analis &amp; Mentor Trading
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
            Tersinkron otomatis ke Firestore. AI membaca{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              {overallSummary.totalTrades} trade
            </strong>
            , profit/loss hari ini (
            <strong className="font-mono text-slate-700 dark:text-slate-200">
              {formatMoney(todayStats.netPnLIdr, displayCurrency, usdToIdrRate, true)}
            </strong>
            ),{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              {goals.length} target
            </strong>
            , dan{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              {notes.length} catatan harian
            </strong>
            . Bisa lampirkan hingga{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              {BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE} screenshot chart
            </strong>{' '}
            (H4, H1, M15, M5) untuk analisa visual.
          </p>
        </div>

        {messages.length > 0 &&
          (confirmingClear ? (
            <div className="inline-flex items-center gap-1.5">
              <span className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                Hapus semua chat?
              </span>
              <button
                type="button"
                disabled={isClearing}
                onClick={() => setConfirmingClear(false)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isLoading || isClearing}
                onClick={() => void handleClearChat()}
                className="px-2.5 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors disabled:opacity-50"
              >
                {isClearing ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isLoading || isClearing}
              onClick={() => setConfirmingClear(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Obrolan Baru
            </button>
          ))}
      </div>

      {/* Chat Area */}
      <div className="flex-1 min-h-[380px] max-h-[540px] overflow-y-auto px-6 py-5 space-y-4 bg-slate-50/50 dark:bg-slate-950/30">
        {!hasAnyMessages ? (
          <div className="space-y-5 py-4">
            <div className="space-y-1.5 text-center max-w-md mx-auto">
              <div className="w-11 h-11 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center mx-auto">
                <Sparkles className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Ada yang ingin dievaluasi hari ini?
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Pilih pertanyaan cepat di bawah atau ketik pertanyaanmu sendiri. Riwayat chat otomatis tersimpan di database.
              </p>
            </div>

            <div className="flex flex-wrap justify-center gap-2 max-w-2xl mx-auto">
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isLoading}
                  onClick={() => void sendQuestion(prompt)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#111827] hover:bg-teal-50 dark:hover:bg-teal-950/50 hover:text-teal-800 dark:hover:text-teal-300 border border-slate-200 dark:border-slate-700 hover:border-teal-300 dark:hover:border-teal-800 rounded-lg transition-colors text-left"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 ${
                    msg.role === 'user'
                      ? 'bg-teal-700 dark:bg-teal-600 text-white rounded-br-sm'
                      : 'bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 text-slate-800 dark:text-slate-200 rounded-bl-sm'
                  }`}
                >
                  {msg.role === 'model' ? (
                    <SafeMessageText text={msg.text} />
                  ) : (
                    <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words">
                      {msg.text}
                    </p>
                  )}
                </div>
              </div>
            ))}

            {optimisticUserText && (
              <div className="flex justify-end">
                <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl rounded-br-sm px-4 py-3 bg-teal-700 dark:bg-teal-600 text-white space-y-2">
                  {optimisticUserThumbs.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {optimisticUserThumbs.map((thumb, idx) => (
                        <img
                          key={idx}
                          src={thumb}
                          alt={`Chart ${idx + 1}`}
                          className="w-16 h-12 object-cover rounded-md border border-white/25 bg-slate-900"
                        />
                      ))}
                    </div>
                  )}
                  <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words">
                    {optimisticUserText}
                  </p>
                </div>
              </div>
            )}

            {streamingText && (
              <div className="flex justify-start">
                <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl rounded-bl-sm px-4 py-3 bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 text-slate-800 dark:text-slate-200">
                  <SafeMessageText text={streamingText} />
                </div>
              </div>
            )}
          </>
        )}

        {isLoading && !streamingText && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl rounded-bl-sm bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <Loader2
                className="w-3.5 h-3.5 animate-spin text-teal-600 dark:text-teal-400"
                aria-hidden="true"
              />
              <span>Menganalisis data jurnal trading &amp; chart...</span>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300"
          >
            <span>{errorMsg}</span>
            {lastFailedRequest && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() =>
                  void sendQuestion(lastFailedRequest.question, {
                    skipSavingUserMsg: true,
                    imagesOverride: lastFailedRequest.images,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors shrink-0"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                Coba Lagi
              </button>
            )}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input Composer with Multi-Screenshot Attachments */}
      <form
        onSubmit={handleSubmit}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`px-5 py-3.5 border-t border-slate-200/90 dark:border-slate-800 transition-colors space-y-2.5 ${
          isDragging
            ? 'bg-teal-50/70 dark:bg-teal-950/30'
            : 'bg-white dark:bg-[#111827]'
        }`}
      >
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {attachments.map((img, idx) => (
              <div
                key={img.id}
                className="flex flex-col gap-1 p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 w-[124px]"
              >
                <div className="relative rounded-md overflow-hidden bg-slate-900">
                  <img
                    src={img.previewUrl}
                    alt={img.label || `Chart ${idx + 1}`}
                    className="w-full h-14 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(img.id)}
                    aria-label={`Hapus foto ${idx + 1}`}
                    className="absolute top-1 right-1 p-0.5 rounded-full bg-slate-950/80 text-white hover:bg-rose-600 transition-colors"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
                <input
                  type="text"
                  value={img.label}
                  onChange={(e) => handleUpdateAttachmentLabel(img.id, e.target.value)}
                  placeholder={`Label #${idx + 1}`}
                  maxLength={BLUEPRINT_LIMITS.SCREENSHOT_LABEL_MAX}
                  className="w-full px-1.5 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
                />
                <div className="flex flex-wrap gap-0.5">
                  {TIMEFRAME_PRESETS.map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => handleUpdateAttachmentLabel(img.id, tf)}
                      className={`px-1 py-0.5 text-[9px] font-mono rounded transition-colors ${
                        img.label === tf
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-teal-100 dark:hover:bg-teal-900/60'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            id="ai-mentor-image-input"
            type="file"
            accept="image/*"
            multiple
            onChange={handleFileChange}
            className="sr-only"
          />
          <button
            type="button"
            disabled={
              isLoading ||
              isCompressingImages ||
              attachments.length >= BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE
            }
            onClick={() => fileInputRef.current?.click()}
            title={`Lampirkan screenshot chart (${attachments.length}/${BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE})`}
            aria-label="Lampirkan screenshot chart"
            className="inline-flex items-center justify-center gap-1 h-[42px] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 rounded-xl transition-colors shrink-0"
          >
            {isCompressingImages ? (
              <Loader2 className="w-4 h-4 animate-spin text-teal-600 dark:text-teal-400" aria-hidden="true" />
            ) : (
              <ImagePlus className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            )}
            <span className="hidden sm:inline font-mono text-[11px]">
              {attachments.length}/{BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE}
            </span>
          </button>

          <label htmlFor="ai-mentor-input" className="sr-only">
            Pertanyaan untuk AI Analis
          </label>
          <textarea
            id="ai-mentor-input"
            rows={1}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            maxLength={2000}
            placeholder={
              attachments.length > 0
                ? 'Tulis fokus analisa (opsional) atau langsung Kirim...'
                : 'Tanya AI soal hasil trading atau paste/upload screenshot chart (H1, M15, M5)...'
            }
            className="flex-1 min-h-[42px] max-h-32 px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 resize-none"
          />
          <button
            type="submit"
            disabled={isLoading || isCompressingImages || (!inputValue.trim() && attachments.length === 0)}
            aria-label="Kirim pertanyaan ke AI"
            className="inline-flex items-center justify-center gap-1.5 h-[42px] px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-50 rounded-xl transition-colors shrink-0"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="w-4 h-4" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">Kirim</span>
          </button>
        </div>

        <p className="text-[10px] text-slate-400 dark:text-slate-500">
          Tips: Bisa upload banyak screenshot sekaligus, drag &amp; drop, atau tempel (Ctrl+V) chart H4/H1/M15/M5. Foto hanya dianalisa langsung dan tidak memenuhi riwayat chat.
        </p>
      </form>
    </section>
  );
}
