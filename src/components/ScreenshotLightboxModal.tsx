import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { ComputedTradeRow, DisplayCurrency, TradePhoto } from '../types/journal';
import { BLUEPRINT_LIMITS, formatMoney } from '../utils/tradingEngine';
import { compressTradeScreenshot } from '../utils/imageCompressor';
import type { ScreenshotPayload } from '../services/firestoreJournal';

interface ScreenshotLightboxModalProps {
  trade: ComputedTradeRow | null;
  photos: TradePhoto[];
  isLoading: boolean;
  loadError: string | null;
  displayCurrency: DisplayCurrency;
  usdToIdrRate: number;
  onClose: () => void;
  onAddPhotos: (tradeId: string, screenshots: ScreenshotPayload[]) => Promise<void>;
  onRemovePhoto: (tradeId: string, photoId: string) => Promise<void>;
  onAnalyzeInAi?: (trade: ComputedTradeRow, photos: TradePhoto[]) => void;
}

export function ScreenshotLightboxModal({
  trade,
  photos,
  isLoading,
  loadError,
  displayCurrency,
  usdToIdrRate,
  onClose,
  onAddPhotos,
  onRemovePhoto,
  onAnalyzeInAi,
}: ScreenshotLightboxModalProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isMutating, setIsMutating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setActiveIndex(0);
    setActionError(null);
  }, [trade?.id]);

  useEffect(() => {
    if (activeIndex >= photos.length && photos.length > 0) {
      setActiveIndex(photos.length - 1);
    }
  }, [photos.length, activeIndex]);

  useEffect(() => {
    if (!trade) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (photos.length > 1) {
        if (e.key === 'ArrowRight') {
          setActiveIndex((prev) => (prev + 1) % photos.length);
        } else if (e.key === 'ArrowLeft') {
          setActiveIndex((prev) => (prev - 1 + photos.length) % photos.length);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [trade, photos.length, onClose]);

  if (!trade) return null;

  const activePhoto = photos[activeIndex] ?? null;
  const displayedSrc = activePhoto?.imageDataUrl || (photos.length === 0 ? trade.screenshotThumb : null) || null;
  const canAddMore = photos.length < BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE;

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;

    const slotsLeft = Math.max(0, BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE - photos.length);
    if (slotsLeft <= 0) {
      setActionError(`Maksimal ${BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE} screenshot per trade.`);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setActionError(null);
    setIsMutating(true);
    try {
      const compressedList: ScreenshotPayload[] = [];
      for (const file of files.slice(0, slotsLeft)) {
        const compressed = await compressTradeScreenshot(file);
        compressedList.push({
          mimeType: compressed.mimeType,
          fullDataUrl: compressed.fullDataUrl,
          thumbDataUrl: compressed.thumbDataUrl,
          label: '',
        });
      }
      await onAddPhotos(trade.id, compressedList);
      setActiveIndex(photos.length);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menambah screenshot.');
    } finally {
      setIsMutating(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveActive = async () => {
    if (!activePhoto) return;
    setActionError(null);
    setIsMutating(true);
    try {
      await onRemovePhoto(trade.id, activePhoto.id);
      if (photos.length <= 1) {
        onClose();
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menghapus screenshot.');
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
    const labelPart = activePhoto?.label
      ? `-${activePhoto.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
      : `-${activeIndex + 1}`;
    const link = document.createElement('a');
    link.href = displayedSrc;
    link.download = `trade-${trade.no}-${trade.pair.toLowerCase()}${labelPart}-${trade.dateKey}.${ext}`;
    link.click();
  };

  const pnlColor =
    trade.pnlIdr > 0
      ? 'text-emerald-700 dark:text-emerald-400'
      : trade.pnlIdr < 0
      ? 'text-rose-700 dark:text-rose-400'
      : 'text-amber-700 dark:text-amber-400';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 dark:bg-black/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lightbox-title"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="lightbox-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                #{trade.no} {trade.pair} · {trade.position}
              </h2>
              <span className={`text-sm font-mono tabular-nums font-bold ${pnlColor}`}>
                {trade.outcome} ({formatMoney(trade.pnlIdr, displayCurrency, usdToIdrRate, true)})
              </span>
              {photos.length > 0 && (
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  Foto {activeIndex + 1}/{photos.length}
                  {activePhoto?.label ? ` · ${activePhoto.label}` : ''}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {trade.dateLabel} · {trade.session} · Metode: {trade.method} · Risiko {trade.riskPercent.toFixed(1)}%
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau foto"
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="relative flex-1 overflow-auto bg-slate-950/5 dark:bg-slate-950 flex items-center justify-center p-4 min-h-[260px]">
          {isLoading && !displayedSrc ? (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Memuat galeri screenshot...</span>
            </div>
          ) : displayedSrc ? (
            <div className="relative flex items-center justify-center w-full">
              {photos.length > 1 && (
                <button
                  type="button"
                  onClick={() => setActiveIndex((prev) => (prev - 1 + photos.length) % photos.length)}
                  aria-label="Foto sebelumnya"
                  className="absolute left-1 sm:left-2 z-10 p-2 rounded-full bg-slate-900/75 text-white hover:bg-slate-900 transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                </button>
              )}

              <img
                src={displayedSrc}
                alt={`Screenshot trade #${trade.no} ${trade.pair}${activePhoto?.label ? ` (${activePhoto.label})` : ''}`}
                className="max-h-[56vh] w-auto max-w-full rounded-lg object-contain border border-slate-200 dark:border-slate-800 bg-slate-900"
              />

              {photos.length > 1 && (
                <button
                  type="button"
                  onClick={() => setActiveIndex((prev) => (prev + 1) % photos.length)}
                  aria-label="Foto berikutnya"
                  className="absolute right-1 sm:right-2 z-10 p-2 rounded-full bg-slate-900/75 text-white hover:bg-slate-900 transition-colors"
                >
                  <ChevronRight className="w-5 h-5" aria-hidden="true" />
                </button>
              )}

              {isLoading && (
                <div className="absolute top-2 right-2 inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-white bg-slate-900/80 rounded-md">
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  Memuat foto lain...
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {loadError || 'Screenshot tidak ditemukan.'}
            </p>
          )}
        </div>

        {/* Thumbnail strip for multi-screenshot navigation */}
        {photos.length > 1 && (
          <div className="px-5 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 flex items-center gap-2 overflow-x-auto">
            {photos.map((photo, idx) => {
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`relative shrink-0 rounded-lg overflow-hidden border-2 transition-all ${
                    isSelected
                      ? 'border-teal-500 ring-2 ring-teal-500/30'
                      : 'border-slate-200 dark:border-slate-700 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img
                    src={photo.thumbDataUrl || photo.imageDataUrl}
                    alt={photo.label || `Foto ${idx + 1}`}
                    className="w-16 h-11 object-cover bg-slate-900"
                  />
                  <span className="absolute bottom-0 inset-x-0 bg-slate-950/75 text-white text-[9px] font-mono text-center px-1 truncate">
                    {photo.label || `#${idx + 1}`}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {(trade.note || actionError || loadError) && (
          <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 bg-white dark:bg-[#111827]">
            {trade.note && (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Catatan: </span>
                {trade.note}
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
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              id="lightbox-add-screenshots"
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileChange}
              className="sr-only"
            />
            {canAddMore && (
              <label
                htmlFor="lightbox-add-screenshots"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer transition-colors ${
                  isMutating ? 'opacity-60 pointer-events-none' : ''
                }`}
              >
                <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                Tambah Foto ({photos.length}/{BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE})
              </label>
            )}

            {activePhoto && (
              <button
                type="button"
                disabled={isMutating}
                onClick={handleRemoveActive}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-900/70 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 disabled:opacity-60 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Hapus Foto Ini
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onAnalyzeInAi && photos.length > 0 && (
              <button
                type="button"
                onClick={() => onAnalyzeInAi(trade, photos)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Analisa di AI ({photos.length})
              </button>
            )}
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
    </div>
  );
}
