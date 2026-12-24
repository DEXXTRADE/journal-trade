import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Download, ImagePlus, Loader2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { ComputedTradeRow, DisplayCurrency, TradeOutcome } from '../types/journal';
import {
  formatMoney,
  getCurrencyShortLabel,
  idrToCurrency,
} from '../utils/tradingEngine';
import { compressTradeScreenshot } from '../utils/imageCompressor';
import type { ScreenshotPayload } from '../services/firestoreJournal';

interface JournalLogTableProps {
  rows: ComputedTradeRow[];
  availableMethods: string[];
  methodFilter: string;
  displayCurrency: DisplayCurrency;
  usdToIdrRate: number;
  onMethodFilterChange: (method: string) => void;
  onEditTrade: (row: ComputedTradeRow) => void;
  onRequestDeleteTrade: (row: ComputedTradeRow) => void;
  onOpenAddModal: () => void;
  onOpenScreenshot: (row: ComputedTradeRow) => void;
  onQuickAttachScreenshots: (tradeId: string, screenshots: ScreenshotPayload[]) => Promise<void>;
}

type OutcomeFilter = 'ALL' | TradeOutcome;

export function JournalLogTable({
  rows,
  availableMethods,
  methodFilter,
  displayCurrency,
  usdToIdrRate,
  onMethodFilterChange,
  onEditTrade,
  onRequestDeleteTrade,
  onOpenAddModal,
  onOpenScreenshot,
  onQuickAttachScreenshots,
}: JournalLogTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>('ALL');
  const [uploadingTradeId, setUploadingTradeId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const targetTradeIdRef = useRef<string | null>(null);
  const quickFileInputRef = useRef<HTMLInputElement>(null);

  const usedMethods = useMemo(() => {
    const set = new Set(rows.map((r) => r.method));
    return availableMethods.filter((m) => set.has(m));
  }, [rows, availableMethods]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (outcomeFilter !== 'ALL' && row.outcome !== outcomeFilter) {
        return false;
      }
      if (methodFilter !== 'ALL' && row.method !== methodFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.pair.toLowerCase().includes(q) ||
        row.method.toLowerCase().includes(q) ||
        row.dateLabel.toLowerCase().includes(q) ||
        row.session.toLowerCase().includes(q) ||
        row.note.toLowerCase().includes(q)
      );
    });
  }, [rows, searchQuery, outcomeFilter, methodFilter]);

  const handleQuickUploadClick = (tradeId: string) => {
    setUploadError(null);
    targetTradeIdRef.current = tradeId;
    quickFileInputRef.current?.click();
  };

  const handleQuickFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/'));
    const tradeId = targetTradeIdRef.current;
    if (files.length === 0 || !tradeId) return;

    setUploadError(null);
    setUploadingTradeId(tradeId);
    try {
      const compressedList: ScreenshotPayload[] = [];
      for (const file of files.slice(0, 6)) {
        const compressed = await compressTradeScreenshot(file);
        compressedList.push({
          mimeType: compressed.mimeType,
          fullDataUrl: compressed.fullDataUrl,
          thumbDataUrl: compressed.thumbDataUrl,
          label: '',
        });
      }
      await onQuickAttachScreenshots(tradeId, compressedList);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal mengunggah foto trade.');
    } finally {
      setUploadingTradeId(null);
      targetTradeIdRef.current = null;
      if (quickFileInputRef.current) quickFileInputRef.current.value = '';
    }
  };

  const handleExportCsv = () => {
    const curLabel = getCurrencyShortLabel(displayCurrency);
    const header = [
      'No',
      'Tanggal',
      'Sesi',
      'Pair',
      'Posisi',
      'Metode',
      'Risiko (%)',
      'Hasil',
      `Profit/Loss (${curLabel})`,
      `Saldo Akhir (${curLabel})`,
      'Profit/Loss (IDR)',
      'Foto',
      'Catatan',
    ];
    const escapeCell = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const formatCsvNum = (idr: number) => {
      if (displayCurrency === 'IDR') return Math.round(idr);
      return Number(idrToCurrency(idr, displayCurrency, usdToIdrRate).toFixed(2));
    };

    const csvLines = [
      header.map(escapeCell).join(','),
      ...filteredRows.map((r) =>
        [
          r.no,
          r.dateLabel,
          r.session,
          r.pair,
          r.position,
          r.method,
          `${r.riskPercent}%`,
          r.outcome,
          formatCsvNum(r.pnlIdr),
          formatCsvNum(r.endingBalanceIdr),
          r.pnlIdr,
          r.hasScreenshot
            ? (r.screenshotCount ?? 1) > 1
              ? `Ada (${r.screenshotCount})`
              : 'Ada'
            : 'Tidak',
          r.note,
        ]
          .map(escapeCell)
          .join(',')
      ),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `jurnal-trade-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      aria-labelledby="heading-log-jurnal"
      className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-6 transition-colors"
    >
      <input
        ref={quickFileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleQuickFileChange}
        className="sr-only"
        aria-label="Unggah foto screenshot trade"
      />

      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h2 id="heading-log-jurnal" className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Riwayat Transaksi (Trade Log)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Daftar lengkap trade beserta foto screenshot setup, metode, hasil, saldo akhir, dan catatan.
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2.5 shrink-0">
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="journal-search" className="sr-only">
              Cari pair, metode, atau catatan
            </label>
            <input
              id="journal-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari pair atau catatan..."
              className="pl-9 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600 dark:focus:border-teal-500 w-44 sm:w-48"
            />
          </div>

          <div>
            <label htmlFor="method-filter-select" className="sr-only">
              Filter berdasarkan metode
            </label>
            <select
              id="method-filter-select"
              value={methodFilter}
              onChange={(e) => onMethodFilterChange(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600 dark:focus:border-teal-500"
            >
              <option value="ALL">Semua Metode</option>
              {usedMethods.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/90 rounded-lg shrink-0"
            role="group"
            aria-label="Filter hasil trade"
          >
            {(['ALL', 'Win', 'Loss', 'BE'] as OutcomeFilter[]).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setOutcomeFilter(opt)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  outcomeFilter === opt
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {opt === 'ALL' ? 'Semua' : opt}
              </button>
            ))}
          </div>

          {rows.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Ekspor CSV
            </button>
          )}
        </div>
      </div>

      {uploadError && (
        <div
          role="alert"
          className="mt-3 p-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg"
        >
          {uploadError}
        </div>
      )}

      {rows.length === 0 ? (
        <div className="py-12 text-center space-y-3">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Belum ada transaksi yang tercatat.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Mulai catat trade pertama Anda untuk mengisi tabel riwayat, grafik saldo, dan analisa metode.
          </p>
          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-lg hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Catat Trade Pertama
          </button>
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Tidak ada trade yang cocok dengan filter yang dipilih.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left border-collapse" data-testid="journal-log-table">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th scope="col" className="py-3 pr-2.5 whitespace-nowrap">No</th>
                <th scope="col" className="py-3 px-2.5 whitespace-nowrap">Foto</th>
                <th scope="col" className="py-3 px-2.5 whitespace-nowrap">Tanggal / Sesi</th>
                <th scope="col" className="py-3 px-2.5 whitespace-nowrap">Pair</th>
                <th scope="col" className="py-3 px-2.5 whitespace-nowrap">Posisi</th>
                <th scope="col" className="py-3 px-2.5 whitespace-nowrap">Metode</th>
                <th scope="col" className="py-3 px-2.5 text-right whitespace-nowrap">Risiko</th>
                <th scope="col" className="py-3 px-2.5 whitespace-nowrap">Hasil</th>
                <th scope="col" className="py-3 px-2.5 text-right whitespace-nowrap">Profit/Loss</th>
                <th scope="col" className="py-3 px-2.5 text-right whitespace-nowrap">Saldo Akhir</th>
                <th scope="col" className="py-3 px-2.5 min-w-[200px]">Catatan</th>
                <th scope="col" className="py-3 pl-2 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-[13px]">
              {filteredRows.map((row) => {
                const outcomeTextClass =
                  row.outcome === 'Win'
                    ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                    : row.outcome === 'Loss'
                    ? 'text-rose-700 dark:text-rose-400 font-semibold'
                    : 'text-amber-700 dark:text-amber-400 font-semibold';

                const pnlClass =
                  row.pnlIdr > 0
                    ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                    : row.pnlIdr < 0
                    ? 'text-rose-700 dark:text-rose-400 font-semibold'
                    : 'text-slate-600 dark:text-slate-400';

                const isUploadingRow = uploadingTradeId === row.id;

                return (
                  <tr key={row.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                    <td className="py-3 pr-2.5 font-mono tabular-nums text-slate-500 dark:text-slate-400 align-middle whitespace-nowrap">
                      {row.no}
                    </td>
                    <td className="py-2.5 px-2.5 align-middle whitespace-nowrap">
                      {isUploadingRow ? (
                        <div className="w-14 h-10 rounded-md border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center bg-slate-50 dark:bg-slate-900">
                          <Loader2 className="w-4 h-4 animate-spin text-teal-600" aria-hidden="true" />
                        </div>
                      ) : row.hasScreenshot && row.screenshotThumb ? (
                        <button
                          type="button"
                          onClick={() => onOpenScreenshot(row)}
                          aria-label={`Lihat ${row.screenshotCount ?? 1} screenshot trade #${row.no} ${row.pair}`}
                          title={`Klik untuk lihat ${row.screenshotCount ?? 1} screenshot`}
                          className="group relative block w-14 h-10 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 hover:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/40 transition-all"
                        >
                          <img
                            src={row.screenshotThumb}
                            alt={`Screenshot #${row.no} ${row.pair}`}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-150"
                          />
                          {(row.screenshotCount ?? 1) > 1 && (
                            <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 bg-slate-950/85 text-white text-[10px] font-mono font-bold rounded leading-tight">
                              {row.screenshotCount}
                            </span>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleQuickUploadClick(row.id)}
                          aria-label={`Tambah screenshot trade #${row.no} ${row.pair}`}
                          title="Tambah foto screenshot"
                          className="w-14 h-10 rounded-md border border-dashed border-slate-300 dark:border-slate-700 text-slate-400 dark:text-slate-500 hover:text-teal-600 dark:hover:text-teal-400 hover:border-teal-500 dark:hover:border-teal-500 flex items-center justify-center transition-colors"
                        >
                          <ImagePlus className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-2.5 text-slate-700 dark:text-slate-300 whitespace-nowrap align-middle">
                      <span>{row.dateLabel}</span>
                      <span className="text-slate-400 dark:text-slate-600 mx-1" aria-hidden="true">·</span>
                      <span className="text-slate-500 dark:text-slate-400 text-xs">{row.session}</span>
                    </td>
                    <td className="py-3 px-2.5 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap align-middle">
                      {row.pair}
                    </td>
                    <td className="py-3 px-2.5 text-slate-700 dark:text-slate-300 whitespace-nowrap align-middle">
                      {row.position}
                    </td>
                    <td className="py-3 px-2.5 text-slate-700 dark:text-slate-300 whitespace-nowrap align-middle">
                      {row.method}
                    </td>
                    <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap align-middle">
                      {row.riskPercent.toFixed(1)}%
                    </td>
                    <td className={`py-3 px-2.5 whitespace-nowrap align-middle ${outcomeTextClass}`}>
                      {row.outcome}
                    </td>
                    <td className={`py-3 px-2.5 text-right font-mono tabular-nums whitespace-nowrap align-middle ${pnlClass}`}>
                      {formatMoney(row.pnlIdr, displayCurrency, usdToIdrRate, true)}
                    </td>
                    <td className="py-3 px-2.5 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap align-middle">
                      {formatMoney(row.endingBalanceIdr, displayCurrency, usdToIdrRate)}
                    </td>
                    <td className="py-3 px-2.5 text-slate-600 dark:text-slate-400 text-xs leading-relaxed min-w-[200px] align-middle">
                      {row.note || '—'}
                    </td>
                    <td className="py-3 pl-2 text-right align-middle whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onEditTrade(row)}
                          aria-label={`Edit trade #${row.no} ${row.pair}`}
                          title="Edit trade"
                          className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/60 rounded-md transition-colors"
                        >
                          <Pencil className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteTrade(row)}
                          aria-label={`Hapus trade #${row.no} ${row.pair}`}
                          title="Hapus trade"
                          className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-md transition-colors"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
