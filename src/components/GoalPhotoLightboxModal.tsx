import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Download, ImagePlus, Loader2, Trash2, X } from 'lucide-react';
import type { DisplayCurrency, FinancialGoal } from '../types/journal';
import { formatMoney } from '../utils/tradingEngine';
import { compressGoalPhoto } from '../utils/imageCompressor';
import type { ScreenshotPayload } from '../services/firestoreJournal';

interface GoalPhotoLightboxModalProps {
  goal: FinancialGoal | null;
  fullImageUrl: string | null;
  isLoading: boolean;
  loadError: string | null;
  displayCurrency: DisplayCurrency;
  usdToIdrRate: number;
  onClose: () => void;
  onReplacePhoto: (goalId: string, photo: ScreenshotPayload) => Promise<void>;
  onRemovePhoto: (goalId: string) => Promise<void>;
}

export function GoalPhotoLightboxModal({
  goal,
  fullImageUrl,
  isLoading,
  loadError,
  displayCurrency,
  usdToIdrRate,
  onClose,
  onReplacePhoto,
  onRemovePhoto,
}: GoalPhotoLightboxModalProps) {
  const [isMutating, setIsMutating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!goal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goal, onClose]);

  useEffect(() => {
    setActionError(null);
  }, [goal?.id]);

  if (!goal) return null;

  const displayedSrc = fullImageUrl || goal.photoThumb || null;

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setActionError(null);
    setIsMutating(true);
    try {
      const compressed = await compressGoalPhoto(file);
      await onReplacePhoto(goal.id, {
        mimeType: compressed.mimeType,
        fullDataUrl: compressed.fullDataUrl,
        thumbDataUrl: compressed.thumbDataUrl,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memperbarui foto target.');
    } finally {
      setIsMutating(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemove = async () => {
    setActionError(null);
    setIsMutating(true);
    try {
      await onRemovePhoto(goal.id);
      onClose();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menghapus foto target.');
    } finally {
      setIsMutating(false);
    }
  };

  const handleDownload = () => {
    if (!displayedSrc) return;
    const ext = displayedSrc.startsWith('data:image/webp')
      ? 'webp'
      : displayedSrc.startsWith('data:image/png')
      ? 'png'
      : 'jpg';
    const slug = goal.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'target';
    const link = document.createElement('a');
    link.href = displayedSrc;
    link.download = `wishlist-${slug}.${ext}`;
    link.click();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 dark:bg-black/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-photo-lightbox-title"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="min-w-0">
            <h2
              id="goal-photo-lightbox-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              {goal.title}
            </h2>
            <p className="text-xs font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-0.5">
              Target: {formatMoney(goal.targetAmountIdr, displayCurrency, usdToIdrRate)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau foto target"
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-auto bg-slate-950/5 dark:bg-slate-950 flex items-center justify-center p-4 min-h-[260px]">
          {isLoading && !displayedSrc ? (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Memuat foto...</span>
            </div>
          ) : displayedSrc ? (
            <div className="relative flex items-center justify-center w-full">
              <img
                src={displayedSrc}
                alt={`Foto target ${goal.title}`}
                className="max-h-[60vh] w-auto max-w-full rounded-lg object-contain border border-slate-200 dark:border-slate-800 bg-slate-900"
              />
              {isLoading && (
                <div className="absolute top-2 right-2 inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-white bg-slate-900/80 rounded-md">
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  Resolusi penuh...
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {loadError || 'Foto tidak ditemukan.'}
            </p>
          )}
        </div>

        {(goal.note || actionError || loadError) && (
          <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 bg-white dark:bg-[#111827]">
            {goal.note && (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Catatan: </span>
                {goal.note}
              </p>
            )}
            {(actionError || loadError) && (
              <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">
                {actionError || loadError}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              id="goal-lightbox-replace-photo"
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="sr-only"
            />
            <label
              htmlFor="goal-lightbox-replace-photo"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer transition-colors ${
                isMutating ? 'opacity-60 pointer-events-none' : ''
              }`}
            >
              <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
              Ganti Foto
            </label>

            {goal.hasPhoto && (
              <button
                type="button"
                disabled={isMutating}
                onClick={handleRemove}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-900/70 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 disabled:opacity-60 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Hapus Foto
              </button>
            )}
          </div>

          {displayedSrc && (
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Unduh Foto
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
