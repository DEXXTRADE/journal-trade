import { useMemo, useState, type ChangeEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Target,
  Trash2,
} from 'lucide-react';
import type { DisplayCurrency, FinancialGoal } from '../types/journal';
import { computeGoalProgress, formatIdr, formatMoney } from '../utils/tradingEngine';
import { compressGoalPhoto } from '../utils/imageCompressor';
import type { ScreenshotPayload } from '../services/firestoreJournal';

interface GoalsSectionProps {
  goals: FinancialGoal[];
  currentBalanceIdr: number;
  displayCurrency: DisplayCurrency;
  usdToIdrRate: number;
  isBalanceBlurred?: boolean;
  onOpenAddGoal: () => void;
  onEditGoal: (goal: FinancialGoal) => void;
  onRequestDeleteGoal: (goal: FinancialGoal) => void;
  onOpenPhoto: (goal: FinancialGoal) => void;
  onQuickAttachPhoto: (goalId: string, photo: ScreenshotPayload) => Promise<void>;
}

interface GoalDashboardStripProps {
  goals: FinancialGoal[];
  currentBalanceIdr: number;
  displayCurrency: DisplayCurrency;
  usdToIdrRate: number;
  isBalanceBlurred?: boolean;
  onOpenGoalsView: () => void;
  onOpenAddGoal: () => void;
  onOpenPhoto: (goal: FinancialGoal) => void;
}

function sortGoalsForDisplay(goals: FinancialGoal[], currentBalanceIdr: number): FinancialGoal[] {
  return [...goals].sort((a, b) => {
    const pa = computeGoalProgress(currentBalanceIdr, a.targetAmountIdr);
    const pb = computeGoalProgress(currentBalanceIdr, b.targetAmountIdr);
    if (pa.isAchieved !== pb.isAchieved) {
      return pa.isAchieved ? 1 : -1;
    }
    if (!pa.isAchieved) {
      // Closest active target first (highest percentage achieved)
      if (pb.progressPct !== pa.progressPct) return pb.progressPct - pa.progressPct;
    }
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export function GoalDashboardStrip({
  goals,
  currentBalanceIdr,
  displayCurrency,
  usdToIdrRate,
  isBalanceBlurred = false,
  onOpenGoalsView,
  onOpenAddGoal,
  onOpenPhoto,
}: GoalDashboardStripProps) {
  const ordered = useMemo(
    () => sortGoalsForDisplay(goals, currentBalanceIdr),
    [goals, currentBalanceIdr]
  );

  if (goals.length === 0) {
    return (
      <section
        aria-label="Ringkasan target keuangan"
        className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 transition-colors"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="p-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 shrink-0">
            <Target className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Target Keuangan &amp; Wishlist
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tambahkan barang atau target saldo beserta fotonya — progres otomatis terhitung dari saldo akunmu.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenAddGoal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200/80 dark:border-teal-800/70 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Tambah Target
        </button>
      </section>
    );
  }

  const featured = ordered[0];
  const progress = computeGoalProgress(currentBalanceIdr, featured.targetAmountIdr);
  const achievedCount = goals.filter(
    (g) => computeGoalProgress(currentBalanceIdr, g.targetAmountIdr).isAchieved
  ).length;

  return (
    <section
      aria-label="Ringkasan target keuangan"
      className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 transition-colors"
    >
      <div className="flex flex-col md:flex-row md:items-center gap-4">
        {/* Thumbnail */}
        {featured.hasPhoto && featured.photoThumb ? (
          <button
            type="button"
            onClick={() => onOpenPhoto(featured)}
            title={`Lihat foto ${featured.title}`}
            className="w-full md:w-28 h-24 md:h-20 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 shrink-0 group focus:outline-none focus:ring-2 focus:ring-teal-500/40"
          >
            <img
              src={featured.photoThumb}
              alt={`Foto target ${featured.title}`}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
            />
          </button>
        ) : (
          <div className="hidden md:flex w-20 h-20 rounded-lg bg-teal-50 dark:bg-teal-950/50 border border-teal-200/70 dark:border-teal-900/70 items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
            <Target className="w-6 h-6" aria-hidden="true" />
          </div>
        )}

        {/* Content & Progress */}
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>Target Terdekat</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {achievedCount}/{goals.length} Tercapai
                </span>
              </div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                {featured.title}
              </h2>
            </div>

            <div className="text-right font-mono tabular-nums shrink-0">
              <span
                className={`text-base font-bold ${
                  progress.isAchieved
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-teal-700 dark:text-teal-400'
                }`}
              >
                {progress.progressPct.toFixed(1)}%
              </span>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {progress.isAchieved
                  ? 'Target tercapai'
                  : `${progress.remainingPct.toFixed(1)}% lagi`}
              </div>
            </div>
          </div>

          <div
            className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
            role="progressbar"
            aria-valuenow={progress.progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Progres target ${featured.title}`}
          >
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                progress.isAchieved
                  ? 'bg-emerald-500 dark:bg-emerald-400'
                  : 'bg-teal-600 dark:bg-teal-500'
              }`}
              style={{ width: `${progress.progressPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
            <span>
              <span
                className={`inline-block transition-all duration-200 ${
                  isBalanceBlurred ? 'blur-sm select-none pointer-events-none' : ''
                }`}
                aria-hidden={isBalanceBlurred}
              >
                {formatMoney(Math.max(0, currentBalanceIdr), displayCurrency, usdToIdrRate)}
              </span>{' '}
              /{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {formatMoney(featured.targetAmountIdr, displayCurrency, usdToIdrRate)}
              </strong>
            </span>
            {progress.isAchieved ? (
              <span className="inline-flex items-center gap-1 font-sans font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Siap diwujudkan
                {progress.surplusIdr > 0 && (
                  <span
                    className={`font-mono font-medium inline-block transition-all duration-200 ${
                      isBalanceBlurred ? 'blur-sm select-none pointer-events-none' : ''
                    }`}
                    aria-hidden={isBalanceBlurred}
                  >
                    (+{formatMoney(progress.surplusIdr, displayCurrency, usdToIdrRate)})
                  </span>
                )}
              </span>
            ) : (
              <span>
                Kurang{' '}
                <strong
                  className={`text-slate-800 dark:text-slate-200 inline-block transition-all duration-200 ${
                    isBalanceBlurred ? 'blur-sm select-none pointer-events-none' : ''
                  }`}
                  aria-hidden={isBalanceBlurred}
                >
                  {formatMoney(progress.remainingIdr, displayCurrency, usdToIdrRate)}
                </strong>
              </span>
            )}
          </div>
        </div>

        {/* Action */}
        <div className="flex md:flex-col items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenGoalsView}
            className="flex-1 md:w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
          >
            Semua Target ({goals.length})
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onOpenAddGoal}
            className="flex-1 md:w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200/70 dark:border-teal-800/70 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Tambah
          </button>
        </div>
      </div>
    </section>
  );
}

export function GoalsSection({
  goals,
  currentBalanceIdr,
  displayCurrency,
  usdToIdrRate,
  isBalanceBlurred = false,
  onOpenAddGoal,
  onEditGoal,
  onRequestDeleteGoal,
  onOpenPhoto,
  onQuickAttachPhoto,
}: GoalsSectionProps) {
  const [uploadingGoalId, setUploadingGoalId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const orderedGoals = useMemo(
    () => sortGoalsForDisplay(goals, currentBalanceIdr),
    [goals, currentBalanceIdr]
  );

  const achievedCount = useMemo(
    () =>
      goals.filter((g) => computeGoalProgress(currentBalanceIdr, g.targetAmountIdr).isAchieved)
        .length,
    [goals, currentBalanceIdr]
  );

  const totalTargetIdr = useMemo(
    () => goals.reduce((sum, g) => sum + g.targetAmountIdr, 0),
    [goals]
  );

  const handleQuickPhotoChange = async (goalId: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setUploadingGoalId(goalId);
    try {
      const compressed = await compressGoalPhoto(file);
      await onQuickAttachPhoto(goalId, {
        mimeType: compressed.mimeType,
        fullDataUrl: compressed.fullDataUrl,
        thumbDataUrl: compressed.thumbDataUrl,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal mengunggah foto target.');
    } finally {
      setUploadingGoalId(null);
      e.target.value = '';
    }
  };

  return (
    <section aria-label="Target keuangan dan wishlist" className="space-y-6">
      {/* Header Summary Card */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 transition-colors">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-teal-700 dark:text-teal-400">
            <Target className="w-5 h-5" aria-hidden="true" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Target Keuangan &amp; Wishlist
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl leading-relaxed">
            Setiap target otomatis tersinkronisasi dengan <strong className="text-slate-700 dark:text-slate-200">Saldo Akun Saat Ini</strong> (termasuk semua hasil trade, deposit, dan withdraw) sehingga persentase pencapaian selalu akurat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 lg:gap-6">
          <div className="text-left lg:text-right">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Saldo Tersinkron
            </div>
            <div
              className={`text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 transition-all duration-200 ${
                isBalanceBlurred ? 'blur-md select-none pointer-events-none' : ''
              }`}
              aria-hidden={isBalanceBlurred}
            >
              {formatMoney(currentBalanceIdr, displayCurrency, usdToIdrRate)}
            </div>
            {currentBalanceIdr < 0 && (
              <div className="text-[11px] text-rose-600 dark:text-rose-400">
                Saldo negatif · progres dihitung 0%
              </div>
            )}
          </div>

          <div className="h-9 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" aria-hidden="true" />

          <div className="text-left lg:text-right">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Status Target
            </div>
            <div className="text-base font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
              {achievedCount}/{goals.length} Tercapai
            </div>
            {goals.length > 0 && (
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Total {formatMoney(totalTargetIdr, displayCurrency, usdToIdrRate)}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenAddGoal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Tambah Target
          </button>
        </div>
      </div>

      {uploadError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300"
        >
          {uploadError}
        </div>
      )}

      {/* Empty State */}
      {orderedGoals.length === 0 ? (
        <div className="bg-white dark:bg-[#111827] border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center mx-auto">
            <Target className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Belum ada target wishlist
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Buat target pertama kamu — misalnya gadget, dana darurat, atau target saldo akun — lengkap dengan fotonya sebagai penyemangat trading disiplin.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAddGoal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Buat Target Pertama
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {orderedGoals.map((goal) => {
            const progress = computeGoalProgress(currentBalanceIdr, goal.targetAmountIdr);
            const isUploading = uploadingGoalId === goal.id;
            const quickInputId = `quick-goal-photo-${goal.id}`;

            return (
              <article
                key={goal.id}
                className={`bg-white dark:bg-[#111827] border rounded-xl overflow-hidden flex flex-col transition-colors ${
                  progress.isAchieved
                    ? 'border-emerald-300/90 dark:border-emerald-800/80'
                    : 'border-slate-200/90 dark:border-slate-800'
                }`}
              >
                {/* Photo Header */}
                <div className="relative h-44 w-full bg-slate-100 dark:bg-slate-900 overflow-hidden">
                  {goal.hasPhoto && goal.photoThumb ? (
                    <button
                      type="button"
                      onClick={() => onOpenPhoto(goal)}
                      title={`Lihat foto ${goal.title}`}
                      className="w-full h-full block group focus:outline-none"
                    >
                      <img
                        src={goal.photoThumb}
                        alt={`Foto wishlist ${goal.title}`}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </button>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-slate-500 p-4">
                      <input
                        id={quickInputId}
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleQuickPhotoChange(goal.id, e)}
                        className="sr-only"
                      />
                      {isUploading ? (
                        <div className="flex items-center gap-2 text-xs text-teal-700 dark:text-teal-400">
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>Mengunggah foto...</span>
                        </div>
                      ) : (
                        <>
                          <Target className="w-8 h-8 opacity-40" aria-hidden="true" />
                          <label
                            htmlFor={quickInputId}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-teal-700 dark:text-teal-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-teal-50 dark:hover:bg-teal-950/40 cursor-pointer transition-colors"
                          >
                            <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                            Tambah Foto
                          </label>
                        </>
                      )}
                    </div>
                  )}

                  {progress.isAchieved && (
                    <div className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600/95 rounded-md shadow-sm">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Tercapai
                    </div>
                  )}
                </div>

                {/* Card Body */}
                <div className="flex-1 p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug break-words">
                          {goal.title}
                        </h3>
                        <div className="text-sm font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400 mt-0.5">
                          {formatMoney(goal.targetAmountIdr, displayCurrency, usdToIdrRate)}
                        </div>
                        {displayCurrency !== 'IDR' && (
                          <div className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                            {formatIdr(goal.targetAmountIdr)}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onEditGoal(goal)}
                          aria-label={`Edit target ${goal.title}`}
                          title="Edit target"
                          className="p-1.5 text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 rounded-lg transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteGoal(goal)}
                          aria-label={`Hapus target ${goal.title}`}
                          title="Hapus target"
                          className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {goal.note && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">
                        {goal.note}
                      </p>
                    )}
                  </div>

                  {/* Progress Footer */}
                  <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                      <span
                        className={`text-sm font-bold ${
                          progress.isAchieved
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {progress.progressPct.toFixed(1)}% tercapai
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {progress.isAchieved ? 'Selesai!' : `${progress.remainingPct.toFixed(1)}% lagi`}
                      </span>
                    </div>

                    <div
                      className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                      role="progressbar"
                      aria-valuenow={progress.progressPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Progres target ${goal.title}`}
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          progress.isAchieved
                            ? 'bg-emerald-500 dark:bg-emerald-400'
                            : 'bg-teal-600 dark:bg-teal-500'
                        }`}
                        style={{ width: `${progress.progressPct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span>
                        Saldo{' '}
                        <span
                          className={`inline-block transition-all duration-200 ${
                            isBalanceBlurred ? 'blur-sm select-none pointer-events-none' : ''
                          }`}
                          aria-hidden={isBalanceBlurred}
                        >
                          {formatMoney(Math.max(0, currentBalanceIdr), displayCurrency, usdToIdrRate)}
                        </span>
                      </span>
                      {progress.isAchieved ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                          {progress.surplusIdr > 0 ? (
                            <>
                              Surplus{' '}
                              <span
                                className={`inline-block transition-all duration-200 ${
                                  isBalanceBlurred ? 'blur-sm select-none pointer-events-none' : ''
                                }`}
                                aria-hidden={isBalanceBlurred}
                              >
                                {formatMoney(progress.surplusIdr, displayCurrency, usdToIdrRate)}
                              </span>
                            </>
                          ) : (
                            'Pas di target'
                          )}
                        </span>
                      ) : (
                        <span>
                          Kurang{' '}
                          <strong
                            className={`text-slate-700 dark:text-slate-300 inline-block transition-all duration-200 ${
                              isBalanceBlurred ? 'blur-sm select-none pointer-events-none' : ''
                            }`}
                            aria-hidden={isBalanceBlurred}
                          >
                            {formatMoney(progress.remainingIdr, displayCurrency, usdToIdrRate)}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
