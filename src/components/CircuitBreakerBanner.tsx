import { AlertTriangle, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { CircuitBreakerStatus, DisplayCurrency } from '../types/journal';
import { formatMoney, formatShortDateLabel } from '../utils/tradingEngine';

interface CircuitBreakerBannerProps {
  status: CircuitBreakerStatus;
  displayCurrency: DisplayCurrency;
  usdToIdrRate: number;
}

export function CircuitBreakerBanner({
  status,
  displayCurrency,
  usdToIdrRate,
}: CircuitBreakerBannerProps) {
  const {
    dailyLossLimit,
    todayDateKey,
    todayLossCount,
    todayLossIdr,
    isTodayTriggered,
    isWarning,
    triggeredDays,
    hasAnyTriggeredDay,
  } = status;

  const containerStyle = hasAnyTriggeredDay
    ? 'bg-rose-50/90 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70'
    : isWarning
    ? 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/70'
    : 'bg-white dark:bg-[#111827] border-slate-200/90 dark:border-slate-800';

  const filledSegments = Math.min(dailyLossLimit, todayLossCount);

  return (
    <section
      aria-label="Pemantauan Circuit Breaker"
      data-testid="circuit-breaker-banner"
      data-status={hasAnyTriggeredDay ? 'triggered' : isWarning ? 'warning' : 'safe'}
      className={`border rounded-xl px-5 py-4 transition-colors ${containerStyle}`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`p-2 rounded-lg shrink-0 mt-0.5 ${
              hasAnyTriggeredDay
                ? 'bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300'
                : isWarning
                ? 'bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300'
                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {hasAnyTriggeredDay ? (
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            ) : isWarning ? (
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            ) : (
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            )}
          </div>

          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isTodayTriggered
                  ? 'Circuit Breaker Aktif — Batas 3x Loss Hari Ini Tercapai!'
                  : hasAnyTriggeredDay
                  ? 'Peringatan Circuit Breaker — Terdeteksi Hari ≥ 3x Loss'
                  : isWarning
                  ? 'Waspada Circuit Breaker — 2 dari 3 Loss Hari Ini'
                  : 'Circuit Breaker (Rem Darurat): Aman'}
              </h2>
              <span
                className={`text-xs font-mono tabular-nums font-semibold ${
                  isTodayTriggered
                    ? 'text-rose-700 dark:text-rose-300'
                    : isWarning
                    ? 'text-amber-800 dark:text-amber-300'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {todayLossCount}/{dailyLossLimit} Loss Hari Ini ({formatShortDateLabel(todayDateKey)})
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isTodayTriggered ? (
                <>
                  Total kerugian hari ini mencapai{' '}
                  <span className="font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-300">
                    -{formatMoney(todayLossIdr, displayCurrency, usdToIdrRate)}
                  </span>
                  . Hentikan eksekusi entry baru hari ini dan evaluasi setup sebelum sesi berikutnya.
                </>
              ) : hasAnyTriggeredDay ? (
                <>
                  Terdapat hari dengan ≥ {dailyLossLimit}x loss pada periode yang dipantau. Pastikan tetap berhenti trading saat batas harian tercapai.
                </>
              ) : isWarning ? (
                <>
                  1 loss lagi hari ini (saat ini{' '}
                  <span className="font-mono tabular-nums font-semibold text-amber-800 dark:text-amber-300">
                    -{formatMoney(todayLossIdr, displayCurrency, usdToIdrRate)}
                  </span>
                  ) akan mengaktifkan rem darurat. Perketat seleksi setup atau kurangi ukuran risiko.
                </>
              ) : (
                <>
                  Aturan rem darurat harian memantau batas maksimal {dailyLossLimit}x loss per hari.
                  {todayLossCount > 0 && (
                    <>
                      {' '}
                      Loss hari ini:{' '}
                      <span className="font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400">
                        -{formatMoney(todayLossIdr, displayCurrency, usdToIdrRate)}
                      </span>
                      .
                    </>
                  )}
                </>
              )}
            </p>

            {triggeredDays.length > 0 && (
              <div className="pt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className="font-medium text-rose-800 dark:text-rose-200">Hari terpicu:</span>
                {triggeredDays.map((day) => (
                  <span
                    key={day.dateKey}
                    className="font-mono tabular-nums text-rose-700 dark:text-rose-300 font-semibold"
                  >
                    {day.dateLabel} ({day.lossCount}x Loss · -{formatMoney(day.totalLossIdr, displayCurrency, usdToIdrRate)})
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 3-Segment Visual Daily Loss Meter */}
        <div className="flex items-center gap-3 shrink-0 self-start lg:self-center">
          <div className="text-right hidden sm:block">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Meter Loss Harian
            </div>
            <div
              className={`text-xs font-mono tabular-nums font-semibold ${
                isTodayTriggered
                  ? 'text-rose-700 dark:text-rose-300'
                  : isWarning
                  ? 'text-amber-800 dark:text-amber-300'
                  : 'text-slate-700 dark:text-slate-200'
              }`}
            >
              {todayLossCount} / {dailyLossLimit} Slot
            </div>
          </div>

          <div
            className="flex items-center gap-1.5"
            role="img"
            aria-label={`Meter loss hari ini: ${todayLossCount} dari ${dailyLossLimit}`}
          >
            {Array.from({ length: dailyLossLimit }).map((_, idx) => {
              const isFilled = idx < filledSegments;
              const slotColor = !isFilled
                ? 'bg-slate-200 dark:bg-slate-700'
                : isTodayTriggered
                ? 'bg-rose-600 dark:bg-rose-500'
                : isWarning
                ? 'bg-amber-500 dark:bg-amber-400'
                : 'bg-rose-500';
              return (
                <span
                  key={idx}
                  className={`w-7 h-2.5 rounded-sm transition-colors ${slotColor}`}
                />
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
