import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Loader2, RefreshCw, RotateCcw, Send, Sparkles } from 'lucide-react';
import type {
  AiChatMessage,
  DailyNote,
  DashboardSummary,
  DisplayCurrency,
  FinancialGoal,
  TodayPerformance,
} from '../types/journal';
import {
  computeGoalProgress,
  formatIdr,
  formatMoney,
  getCurrencyShortLabel,
} from '../utils/tradingEngine';

interface AiMentorSectionProps {
  messages: AiChatMessage[];
  overallSummary: DashboardSummary;
  todayStats: TodayPerformance;
  goals: FinancialGoal[];
  notes: DailyNote[];
  displayCurrency: DisplayCurrency;
  usdToIdrRate: number;
  onSaveMessage: (role: 'user' | 'model', text: string) => Promise<void>;
  onClearMessages: () => Promise<void>;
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
  onSaveMessage,
  onClearMessages,
}: AiMentorSectionProps) {
  const [streamingText, setStreamingText] = useState('');
  const [optimisticUserText, setOptimisticUserText] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, streamingText, isLoading]);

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

  const sendQuestion = async (rawQuestion: string, skipSavingUserMsg = false) => {
    const question = rawQuestion.trim();
    if (!question || isLoading) return;

    setErrorMsg(null);
    setLastFailedQuestion(null);
    setInputValue('');
    setStreamingText('');
    setIsLoading(true);

    const lastSavedMsg = messages[messages.length - 1];
    const isDuplicateUnanswered =
      Boolean(lastSavedMsg) &&
      lastSavedMsg.role === 'user' &&
      lastSavedMsg.text.trim() === question;

    if (!skipSavingUserMsg && !isDuplicateUnanswered) {
      setOptimisticUserText(question);
      try {
        await onSaveMessage('user', question);
        setOptimisticUserText(null);
      } catch {
        // Keep optimistic message visible while continuing to answer
      }
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 35000);

    try {
      const priorHistory = messages.slice(-8).map((m) => ({ role: m.role, text: m.text }));
      while (
        priorHistory.length > 0 &&
        priorHistory[priorHistory.length - 1].role === 'user' &&
        priorHistory[priorHistory.length - 1].text.trim() === question
      ) {
        priorHistory.pop();
      }

      const response = await fetch('/api/ai-mentor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          history: priorHistory,
          context: contextPayload,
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
      setLastFailedQuestion(question);
      setStreamingText('');
    } finally {
      window.clearTimeout(timeoutId);
      setOptimisticUserText(null);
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
    setLastFailedQuestion(null);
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
            .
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
                <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl rounded-br-sm px-4 py-3 bg-teal-700 dark:bg-teal-600 text-white">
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
              <span>Menganalisis data jurnal tradingmu...</span>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300"
          >
            <span>{errorMsg}</span>
            {lastFailedQuestion && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void sendQuestion(lastFailedQuestion, true)}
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

      {/* Input Composer */}
      <form
        onSubmit={handleSubmit}
        className="px-5 py-4 border-t border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-end gap-2.5"
      >
        <label htmlFor="ai-mentor-input" className="sr-only">
          Pertanyaan untuk AI Analis
        </label>
        <textarea
          id="ai-mentor-input"
          rows={1}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          maxLength={2000}
          placeholder="Tanya AI soal hasil trading, metode, risiko, atau targetmu..."
          className="flex-1 min-h-[42px] max-h-32 px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 resize-none"
        />
        <button
          type="submit"
          disabled={isLoading || !inputValue.trim()}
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
      </form>
    </section>
  );
}
