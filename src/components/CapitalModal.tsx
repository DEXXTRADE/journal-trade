import { useEffect, useState, type FormEvent } from 'react';
import { Trash2, X } from 'lucide-react';
import type { CashflowEntry, DisplayCurrency } from '../types/journal';
import {
  BLUEPRINT_LIMITS,
  CENTS_PER_USD,
  currencyToIdr,
  formatIdr,
  formatMoney,
  formatShortDateLabel,
  getCurrencyInputStep,
  getCurrencyShortLabel,
  getCurrencyUnitLabel,
  getLocalDateKey,
  idrToCurrency,
} from '../utils/tradingEngine';

interface CapitalModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCapitalIdr: number;
  displayCurrency: DisplayCurrency;
  usdToIdrRate: number;
  onUpdateInitialCapital: (amountIdr: number) => void;
  onUpdateDisplayCurrency: (currency: DisplayCurrency) => void;
  onUpdateUsdToIdrRate: (rate: number) => void;
  cashflows: CashflowEntry[];
  onAddCashflow: (entry: Omit<CashflowEntry, 'id' | 'createdAt'>) => void;
  onDeleteCashflow: (id: string) => void;
}

function formatCapitalForInput(amountIdr: number, currency: DisplayCurrency, rate: number): string {
  if (currency === 'IDR') return String(Math.round(amountIdr));
  const converted = idrToCurrency(amountIdr, currency, rate);
  return String(Number(converted.toFixed(2)));
}

export function CapitalModal({
  isOpen,
  onClose,
  initialCapitalIdr,
  displayCurrency,
  usdToIdrRate,
  onUpdateInitialCapital,
  onUpdateDisplayCurrency,
  onUpdateUsdToIdrRate,
  cashflows,
  onAddCashflow,
  onDeleteCashflow,
}: CapitalModalProps) {
  const [rateInput, setRateInput] = useState(String(usdToIdrRate));
  const [capitalInput, setCapitalInput] = useState(() =>
    formatCapitalForInput(initialCapitalIdr, displayCurrency, usdToIdrRate)
  );
  const [dateKey, setDateKey] = useState(() => getLocalDateKey());
  const [type, setType] = useState<'deposit' | 'withdraw'>('deposit');
  const [amountInput, setAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [rateSavedNotice, setRateSavedNotice] = useState(false);

  useEffect(() => {
    setRateInput(String(usdToIdrRate));
  }, [usdToIdrRate]);

  useEffect(() => {
    setCapitalInput(formatCapitalForInput(initialCapitalIdr, displayCurrency, usdToIdrRate));
  }, [initialCapitalIdr, displayCurrency, usdToIdrRate]);

  if (!isOpen) return null;

  const parsedRatePreview = Number(rateInput);
  const validRatePreview =
    Number.isFinite(parsedRatePreview) && parsedRatePreview > 0 ? parsedRatePreview : usdToIdrRate;
  const oneCentIdr = validRatePreview / CENTS_PER_USD;

  const parsedCapitalNum = Number(capitalInput);
  const capitalPreviewIdr =
    Number.isFinite(parsedCapitalNum) && parsedCapitalNum > 0
      ? currencyToIdr(parsedCapitalNum, displayCurrency, usdToIdrRate)
      : 0;

  const parsedCashflowNum = Number(amountInput);
  const cashflowPreviewIdr =
    Number.isFinite(parsedCashflowNum) && parsedCashflowNum > 0
      ? currencyToIdr(parsedCashflowNum, displayCurrency, usdToIdrRate)
      : 0;

  const handleRateSave = (e: FormEvent) => {
    e.preventDefault();
    const num = Number(rateInput);
    if (!Number.isFinite(num) || num <= 0 || num > BLUEPRINT_LIMITS.MAX_USD_TO_IDR_RATE) {
      setFormError('Masukkan kurs 1 USD (dalam Rupiah) yang valid antara 1 sampai 1.000.000.');
      return;
    }
    setFormError(null);
    onUpdateUsdToIdrRate(Math.round(num * 100) / 100);
    setRateSavedNotice(true);
    window.setTimeout(() => setRateSavedNotice(false), 2000);
  };

  const handleCapitalSave = (e: FormEvent) => {
    e.preventDefault();
    const num = Number(capitalInput);
    if (!Number.isFinite(num) || num <= 0) {
      setFormError(`Modal awal harus lebih dari 0 ${getCurrencyShortLabel(displayCurrency)}.`);
      return;
    }
    const idrAmount = currencyToIdr(num, displayCurrency, usdToIdrRate);
    if (idrAmount <= 0) {
      setFormError('Nominal modal awal terlalu kecil setelah dikonversi ke Rupiah.');
      return;
    }
    setFormError(null);
    onUpdateInitialCapital(idrAmount);
  };

  const handleAddCashflow = (e: FormEvent) => {
    e.preventDefault();
    const amount = Number(amountInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError(
        `Masukkan nominal transaksi modal yang valid lebih dari 0 ${getCurrencyShortLabel(displayCurrency)}.`
      );
      return;
    }
    const amountIdr = currencyToIdr(amount, displayCurrency, usdToIdrRate);
    if (amountIdr <= 0) {
      setFormError('Nominal terlalu kecil setelah dikonversi ke Rupiah.');
      return;
    }
    setFormError(null);
    onAddCashflow({
      dateKey,
      dateLabel: formatShortDateLabel(dateKey),
      type,
      amountIdr,
      note: noteInput.trim() || (type === 'deposit' ? 'Deposit akun' : 'Withdraw profit'),
    });
    setAmountInput('');
    setNoteInput('');
  };

  const fieldClass =
    'w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600 dark:focus:border-teal-500';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 dark:bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-capital-title"
    >
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 id="modal-capital-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Modal, Mata Uang &amp; Kurs
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Pilih mata uang (IDR / USD / Cent), tentukan kurs 1 USD sendiri, serta kelola modal &amp; arus kas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog modal"
            className="p-2 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Currency & Custom USD/IDR Rate Settings */}
        <form onSubmit={handleRateSave} className="space-y-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Mata Uang Tampilan Jurnal
            </span>
            <div
              className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800/90 rounded-lg"
              role="group"
              aria-label="Pilih mata uang tampilan"
            >
              {(
                [
                  { id: 'IDR', label: 'IDR (Rp)' },
                  { id: 'USD', label: 'USD ($)' },
                  { id: 'CENT', label: 'Cent (USC)' },
                ] as Array<{ id: DisplayCurrency; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateDisplayCurrency(opt.id)}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                    displayCurrency === opt.id
                      ? 'bg-white dark:bg-slate-950 text-teal-700 dark:text-teal-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="usd-rate-input" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Kurs Kustom: 1 USD = Berapa Rupiah (Rp)?
            </label>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <input
                id="usd-rate-input"
                type="number"
                min="1"
                max={BLUEPRINT_LIMITS.MAX_USD_TO_IDR_RATE}
                step="1"
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
                placeholder="16000"
                className="w-full sm:flex-1 min-w-0 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                {rateSavedNotice ? 'Kurs Tersimpan' : 'Simpan Kurs'}
              </button>
            </div>
            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              1 USD = {formatIdr(validRatePreview)} · 1 USD = {CENTS_PER_USD} Cent (USC) · 1 Cent = Rp
              {oneCentIdr.toLocaleString('id-ID', { maximumFractionDigits: 2 })}
            </p>
          </div>
        </form>

        <form onSubmit={handleCapitalSave} className="space-y-2.5 pb-5 border-b border-slate-100 dark:border-slate-800">
          <label htmlFor="initial-capital-input" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Modal Awal ({getCurrencyUnitLabel(displayCurrency)})
          </label>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <input
              id="initial-capital-input"
              type="number"
              min={displayCurrency === 'IDR' ? '1000' : '0.01'}
              step={getCurrencyInputStep(displayCurrency)}
              value={capitalInput}
              onChange={(e) => setCapitalInput(e.target.value)}
              className="w-full sm:flex-1 min-w-0 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Simpan Modal Awal
            </button>
          </div>
          {capitalPreviewIdr > 0 && (
            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Setara: {formatIdr(capitalPreviewIdr)} · {formatMoney(capitalPreviewIdr, 'USD', usdToIdrRate)} ·{' '}
              {formatMoney(capitalPreviewIdr, 'CENT', usdToIdrRate)}
            </p>
          )}
        </form>

        <form onSubmit={handleAddCashflow} className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Catat Deposit / Withdraw</h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="cf-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Jenis
              </label>
              <select
                id="cf-type"
                value={type}
                onChange={(e) => setType(e.target.value as 'deposit' | 'withdraw')}
                className={fieldClass}
              >
                <option value="deposit">Deposit</option>
                <option value="withdraw">Withdraw</option>
              </select>
            </div>

            <div>
              <label htmlFor="cf-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tanggal
              </label>
              <input
                id="cf-date"
                type="date"
                value={dateKey}
                onChange={(e) => setDateKey(e.target.value)}
                required
                className={fieldClass}
              />
            </div>

            <div>
              <label htmlFor="cf-amount" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nominal ({getCurrencyShortLabel(displayCurrency)})
              </label>
              <input
                id="cf-amount"
                type="number"
                min={displayCurrency === 'IDR' ? '1000' : '0.01'}
                step={getCurrencyInputStep(displayCurrency)}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder={displayCurrency === 'USD' ? '10.00' : displayCurrency === 'CENT' ? '500' : '50000'}
                className={`${fieldClass} font-mono tabular-nums`}
              />
            </div>
          </div>

          {cashflowPreviewIdr > 0 && (
            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 -mt-2">
              Setara: {formatIdr(cashflowPreviewIdr)} · {formatMoney(cashflowPreviewIdr, 'USD', usdToIdrRate)} ·{' '}
              {formatMoney(cashflowPreviewIdr, 'CENT', usdToIdrRate)}
            </p>
          )}

          <div>
            <label htmlFor="cf-note" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Keterangan
            </label>
            <input
              id="cf-note"
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.CASHFLOW_NOTE_MAX}
              placeholder="Contoh: Tambah saldo akun / Tarik sebagian profit"
              className={fieldClass}
            />
          </div>

          {formError && (
            <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">
              {formError}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Simpan Transaksi Modal
            </button>
          </div>
        </form>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Riwayat Deposit &amp; Withdraw</h3>
          {cashflows.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Belum ada catatan deposit atau withdraw.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {cashflows.map((cf) => (
                <li key={cf.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      <span
                        className={
                          cf.type === 'deposit'
                            ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                            : 'text-rose-700 dark:text-rose-400 font-semibold'
                        }
                      >
                        {cf.type === 'deposit' ? 'Deposit' : 'Withdraw'}
                      </span>{' '}
                      · {cf.dateLabel} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatMoney(cf.amountIdr, displayCurrency, usdToIdrRate)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{cf.note}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteCashflow(cf.id)}
                    aria-label={`Hapus transaksi ${cf.dateLabel}`}
                    className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
