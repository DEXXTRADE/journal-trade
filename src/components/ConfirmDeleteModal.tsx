import { useEffect } from 'react';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';
import type { ComputedTradeRow, DisplayCurrency } from '../types/journal';
import { formatMoney } from '../utils/tradingEngine';

interface ConfirmDeleteModalProps {
  trade: ComputedTradeRow | null;
  displayCurrency: DisplayCurrency;
  usdToIdrRate: number;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: (trade: ComputedTradeRow) => void;
}

export function ConfirmDeleteModal({
  trade,
  displayCurrency,
  usdToIdrRate,
  isDeleting,
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  useEffect(() => {
    if (!trade) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [trade, isDeleting, onCancel]);

  if (!trade) return null;

  const pnlColor =
    trade.pnlIdr > 0
      ? 'text-emerald-700 dark:text-emerald-400'
      : trade.pnlIdr < 0
      ? 'text-rose-700 dark:text-rose-400'
      : 'text-amber-700 dark:text-amber-400';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 dark:bg-black/75 p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
      aria-describedby="confirm-delete-desc"
      onClick={() => {
        if (!isDeleting) onCancel();
      }}
    >
      <div
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 shrink-0">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="confirm-delete-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Hapus Hasil Trade?
              </h2>
              <p
                id="confirm-delete-desc"
                className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed"
              >
                Apakah kamu yakin ingin menghapus hasil trade ini? Data yang dihapus tidak dapat dikembalikan.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isDeleting}
            onClick={onCancel}
            aria-label="Tutup dialog konfirmasi"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-50 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded-lg border border-slate-200/90 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 p-3.5 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              #{trade.no} {trade.pair} · {trade.position}
            </span>
            <span className={`font-mono tabular-nums font-bold ${pnlColor}`}>
              {trade.outcome} ({formatMoney(trade.pnlIdr, displayCurrency, usdToIdrRate, true)})
            </span>
          </div>
          <div className="text-slate-500 dark:text-slate-400">
            {trade.dateLabel} · {trade.session} · {trade.method}
          </div>
          {trade.hasScreenshot && (
            <div className="text-[11px] text-rose-600 dark:text-rose-400 pt-0.5">
              Foto screenshot yang terlampir pada trade ini juga akan ikut dihapus.
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isDeleting}
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={() => onConfirm(trade)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 dark:bg-rose-600 dark:hover:bg-rose-500 rounded-lg transition-colors disabled:opacity-60"
          >
            {isDeleting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                Menghapus...
              </>
            ) : (
              <>
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Ya, Hapus
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
