import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { ImagePlus, Loader2, Plus, Save, Send, X } from 'lucide-react';
import type {
  ComputedTradeRow,
  DisplayCurrency,
  TradeDirection,
  TradeEntry,
  TradeOutcome,
  TradingSession,
} from '../types/journal';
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
import {
  compressTradeScreenshot,
  type CompressedScreenshot,
} from '../utils/imageCompressor';
import type {
  ScreenshotPayload,
  TradeScreenshotAction,
} from '../services/firestoreJournal';

interface AddTradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  displayCurrency: DisplayCurrency;
  usdToIdrRate: number;
  editingTrade?: ComputedTradeRow | null;
  onSubmitManualTrade: (
    trade: Omit<TradeEntry, 'id' | 'createdAt'>,
    screenshot?: ScreenshotPayload
  ) => void;
  onSubmitEditTrade?: (
    tradeId: string,
    trade: Omit<TradeEntry, 'id' | 'createdAt'>,
    screenshotAction: TradeScreenshotAction
  ) => Promise<void>;
  onSubmitAiImport: (payload: {
    rawText: string;
    imageBase64?: string;
    imageMimeType?: string;
    screenshot?: ScreenshotPayload;
  }) => Promise<boolean>;
  isImportingAi: boolean;
  aiError: string | null;
  onClearAiError: () => void;
}

type ModalTab = 'manual' | 'import';

function formatKb(dataUrl: string): string {
  const approxBytes = Math.round((dataUrl.length * 3) / 4);
  if (approxBytes < 1024) return `${approxBytes} B`;
  return `${Math.round(approxBytes / 1024)} KB`;
}

function formatPnlForInput(pnlIdr: number, currency: DisplayCurrency, rate: number): string {
  const absIdr = Math.abs(pnlIdr);
  if (absIdr === 0) return '';
  if (currency === 'IDR') return String(Math.round(absIdr));
  const converted = idrToCurrency(absIdr, currency, rate);
  return String(Number(converted.toFixed(2)));
}

export function AddTradeModal({
  isOpen,
  onClose,
  displayCurrency,
  usdToIdrRate,
  editingTrade = null,
  onSubmitManualTrade,
  onSubmitEditTrade,
  onSubmitAiImport,
  isImportingAi,
  aiError,
  onClearAiError,
}: AddTradeModalProps) {
  const isEditing = Boolean(editingTrade);
  const [activeTab, setActiveTab] = useState<ModalTab>('manual');

  // Manual / Edit state
  const [dateKey, setDateKey] = useState(() => getLocalDateKey());
  const [session, setSession] = useState<TradingSession>('London');
  const [pair, setPair] = useState('XAUUSD');
  const [position, setPosition] = useState<TradeDirection>('Buy');
  const [method, setMethod] = useState('');
  const [riskPercent, setRiskPercent] = useState('1.5');
  const [outcome, setOutcome] = useState<TradeOutcome>('Win');
  const [inputCurrency, setInputCurrency] = useState<DisplayCurrency>(displayCurrency);
  const [pnlAmount, setPnlAmount] = useState('');
  const [note, setNote] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Manual / Edit screenshot state
  const [manualShot, setManualShot] = useState<CompressedScreenshot | null>(null);
  const [manualShotName, setManualShotName] = useState<string | null>(null);
  const [existingThumbUrl, setExistingThumbUrl] = useState<string | null>(null);
  const [removeExistingShot, setRemoveExistingShot] = useState(false);
  const [isCompressingManual, setIsCompressingManual] = useState(false);
  const [isDraggingManual, setIsDraggingManual] = useState(false);
  const manualFileInputRef = useRef<HTMLInputElement>(null);

  // Import state
  const [rawText, setRawText] = useState('');
  const [importShot, setImportShot] = useState<CompressedScreenshot | null>(null);
  const [imageFileName, setImageFileName] = useState<string | null>(null);
  const [isCompressingImport, setIsCompressingImport] = useState(false);
  const [isDraggingImport, setIsDraggingImport] = useState(false);
  const [importValidationError, setImportValidationError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    setManualError(null);
    setActiveTab('manual');
    setInputCurrency(displayCurrency);
    setManualShot(null);
    setManualShotName(null);
    setRemoveExistingShot(false);
    setIsSavingEdit(false);
    if (manualFileInputRef.current) manualFileInputRef.current.value = '';

    if (editingTrade) {
      setDateKey(editingTrade.dateKey);
      setSession(editingTrade.session);
      setPair(editingTrade.pair);
      setPosition(editingTrade.position);
      setMethod(editingTrade.method);
      setRiskPercent(String(editingTrade.riskPercent));
      setOutcome(editingTrade.outcome);
      setPnlAmount(formatPnlForInput(editingTrade.pnlIdr, displayCurrency, usdToIdrRate));
      setNote(editingTrade.note || '');
      setExistingThumbUrl(
        editingTrade.hasScreenshot && editingTrade.screenshotThumb
          ? editingTrade.screenshotThumb
          : null
      );
    } else {
      setDateKey(getLocalDateKey());
      setSession('London');
      setPair('XAUUSD');
      setPosition('Buy');
      setMethod('');
      setRiskPercent('1.5');
      setOutcome('Win');
      setPnlAmount('');
      setNote('');
      setExistingThumbUrl(null);
    }
  }, [isOpen, editingTrade, displayCurrency, usdToIdrRate]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSavingEdit && !isImportingAi) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSavingEdit, isImportingAi, onClose]);

  if (!isOpen) return null;

  const parsedInputPnl = Number(pnlAmount || '0');
  const previewIdr =
    outcome === 'BE' || !Number.isFinite(parsedInputPnl) || parsedInputPnl <= 0
      ? 0
      : currencyToIdr(
          outcome === 'Loss' ? -Math.abs(parsedInputPnl) : Math.abs(parsedInputPnl),
          inputCurrency,
          usdToIdrRate
        );

  const handleSwitchInputCurrency = (nextCurrency: DisplayCurrency) => {
    if (nextCurrency === inputCurrency) return;
    const num = Number(pnlAmount);
    if (outcome !== 'BE' && pnlAmount.trim() !== '' && Number.isFinite(num) && num > 0) {
      const idrVal = currencyToIdr(num, inputCurrency, usdToIdrRate);
      setPnlAmount(formatPnlForInput(idrVal, nextCurrency, usdToIdrRate));
    }
    setInputCurrency(nextCurrency);
  };

  const processManualImage = async (file: File | Blob, label?: string) => {
    setManualError(null);
    setIsCompressingManual(true);
    try {
      const compressed = await compressTradeScreenshot(file);
      setManualShot(compressed);
      setManualShotName(label || (file instanceof File ? file.name : 'screenshot-paste.png'));
      setRemoveExistingShot(false);
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Gagal memproses foto.');
    } finally {
      setIsCompressingManual(false);
    }
  };

  const handleManualFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void processManualImage(file, file.name);
  };

  const clearManualShot = () => {
    setManualShot(null);
    setManualShotName(null);
    if (existingThumbUrl) {
      setRemoveExistingShot(true);
    }
    if (manualFileInputRef.current) manualFileInputRef.current.value = '';
  };

  const processImportImage = async (file: File | Blob, label?: string) => {
    setImportValidationError(null);
    onClearAiError();
    setIsCompressingImport(true);
    try {
      const compressed = await compressTradeScreenshot(file);
      setImportShot(compressed);
      setImageFileName(label || (file instanceof File ? file.name : 'screenshot-paste.png'));
    } catch (err) {
      setImportValidationError(err instanceof Error ? err.message : 'Gagal memproses gambar.');
    } finally {
      setIsCompressingImport(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void processImportImage(file, file.name);
  };

  const clearImportImage = () => {
    setImportShot(null);
    setImageFileName(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleModalPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          const label = `screenshot-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.png`;
          if (activeTab === 'manual' || isEditing) {
            void processManualImage(file, label);
          } else {
            void processImportImage(file, label);
          }
        }
        break;
      }
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>, target: ModalTab) => {
    e.preventDefault();
    if (target === 'manual') setIsDraggingManual(false);
    else setIsDraggingImport(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (target === 'manual') void processManualImage(file, file.name);
    else void processImportImage(file, file.name);
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanPair = pair.trim().toUpperCase();
    const finalMethod = method.trim();
    const parsedRisk = Number(riskPercent);
    const rawPnl = Number(pnlAmount || '0');

    if (!cleanPair) {
      setManualError('Nama pair wajib diisi (contoh: XAUUSD, EURUSD).');
      return;
    }
    if (!finalMethod) {
      setManualError('Tulis nama metode / strategi trading Anda.');
      return;
    }
    if (!Number.isFinite(parsedRisk) || parsedRisk <= 0) {
      setManualError('Persentase risiko harus lebih dari 0.');
      return;
    }
    if (outcome !== 'BE' && (!Number.isFinite(rawPnl) || rawPnl <= 0)) {
      setManualError(`Masukkan nominal Profit/Loss (${getCurrencyShortLabel(inputCurrency)}) lebih dari 0.`);
      return;
    }
    if (isCompressingManual) {
      setManualError('Tunggu proses kompresi screenshot selesai.');
      return;
    }

    setManualError(null);
    const convertedIdr =
      outcome === 'BE'
        ? 0
        : currencyToIdr(
            outcome === 'Loss' ? -Math.abs(rawPnl) : Math.abs(rawPnl),
            inputCurrency,
            usdToIdrRate
          );

    const payload: Omit<TradeEntry, 'id' | 'createdAt'> = {
      dateKey,
      session,
      dateLabel: formatShortDateLabel(dateKey),
      pair: cleanPair,
      position,
      method: finalMethod,
      riskPercent: Number(parsedRisk.toFixed(2)),
      outcome,
      pnlIdr: convertedIdr,
      note: note.trim(),
    };

    if (editingTrade && onSubmitEditTrade) {
      let screenshotAction: TradeScreenshotAction = { mode: 'keep' };
      if (manualShot) {
        screenshotAction = {
          mode: 'replace',
          screenshot: {
            mimeType: manualShot.mimeType,
            fullDataUrl: manualShot.fullDataUrl,
            thumbDataUrl: manualShot.thumbDataUrl,
          },
        };
      } else if (removeExistingShot && existingThumbUrl) {
        screenshotAction = { mode: 'remove' };
      }

      setIsSavingEdit(true);
      try {
        await onSubmitEditTrade(editingTrade.id, payload, screenshotAction);
        onClose();
      } catch (err) {
        setManualError(
          err instanceof Error ? err.message : 'Gagal menyimpan perubahan trade.'
        );
      } finally {
        setIsSavingEdit(false);
      }
      return;
    }

    const screenshotPayload: ScreenshotPayload | undefined = manualShot
      ? {
          mimeType: manualShot.mimeType,
          fullDataUrl: manualShot.fullDataUrl,
          thumbDataUrl: manualShot.thumbDataUrl,
        }
      : undefined;

    onSubmitManualTrade(payload, screenshotPayload);

    setMethod('');
    setPnlAmount('');
    setNote('');
    clearManualShot();
    onClose();
  };

  const handleImportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!rawText.trim() && !importShot) {
      setImportValidationError('Tempel catatan hasil trade atau lampirkan screenshot.');
      return;
    }
    if (isCompressingImport) {
      setImportValidationError('Tunggu proses kompresi gambar selesai.');
      return;
    }
    setImportValidationError(null);
    onClearAiError();
    const ok = await onSubmitAiImport({
      rawText: rawText.trim(),
      imageBase64: importShot?.base64ForAi,
      imageMimeType: importShot?.mimeType,
      screenshot: importShot
        ? {
            mimeType: importShot.mimeType,
            fullDataUrl: importShot.fullDataUrl,
            thumbDataUrl: importShot.thumbDataUrl,
          }
        : undefined,
    });
    if (ok) {
      setRawText('');
      clearImportImage();
      onClose();
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600 dark:focus:border-teal-500';

  const pnlPlaceholder =
    inputCurrency === 'USD'
      ? outcome === 'Loss'
        ? 'Contoh: 1.25'
        : 'Contoh: 2.50'
      : inputCurrency === 'CENT'
      ? outcome === 'Loss'
        ? 'Contoh: 50'
        : 'Contoh: 150'
      : outcome === 'Loss'
      ? 'Contoh: 10000'
      : 'Contoh: 25000';

  const shownExistingThumb = !manualShot && !removeExistingShot ? existingThumbUrl : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 dark:bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-add-trade-title"
      onPaste={handleModalPaste}
    >
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 id="modal-add-trade-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {isEditing && editingTrade ? `Edit Trade #${editingTrade.no} (${editingTrade.pair})` : 'Catat Trade Baru'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isEditing
                ? 'Perbarui detail transaksi, nominal, catatan, atau foto screenshot trade ini.'
                : 'Masukkan detail transaksi, nominal (IDR / USD / Cent), dan foto screenshot chart.'}
            </p>
          </div>
          <button
            type="button"
            disabled={isSavingEdit}
            onClick={onClose}
            aria-label={isEditing ? 'Tutup dialog edit trade' : 'Tutup dialog catat trade'}
            className="p-2 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {!isEditing && (
          <div
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/90 rounded-lg w-fit"
            role="tablist"
            aria-label="Metode pencatatan"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'manual'}
              onClick={() => setActiveTab('manual')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'manual'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Form Jurnal
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'import'}
              onClick={() => setActiveTab('import')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'import'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Impor Catatan / Screenshot
            </button>
          </div>
        )}

        {activeTab === 'manual' || isEditing ? (
          <form onSubmit={handleManualSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="trade-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tanggal
                </label>
                <input
                  id="trade-date"
                  type="date"
                  value={dateKey}
                  onChange={(e) => setDateKey(e.target.value)}
                  required
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="trade-session" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Sesi Market
                </label>
                <select
                  id="trade-session"
                  value={session}
                  onChange={(e) => setSession(e.target.value as TradingSession)}
                  className={inputClass}
                >
                  <option value="Asia">Asia</option>
                  <option value="London">London</option>
                  <option value="New York">New York</option>
                </select>
              </div>

              <div>
                <label htmlFor="trade-pair" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Pair
                </label>
                <input
                  id="trade-pair"
                  type="text"
                  value={pair}
                  onChange={(e) => setPair(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.PAIR_MAX}
                  placeholder="XAUUSD"
                  required
                  className={`${inputClass} uppercase`}
                />
              </div>

              <div>
                <label htmlFor="trade-position" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Posisi
                </label>
                <select
                  id="trade-position"
                  value={position}
                  onChange={(e) => setPosition(e.target.value as TradeDirection)}
                  className={inputClass}
                >
                  <option value="Buy">Buy</option>
                  <option value="Sell">Sell</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="trade-method" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Metode / Strategi
                </label>
                <input
                  id="trade-method"
                  type="text"
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.METHOD_MAX}
                  placeholder="Ketik metode Anda (contoh: Breakout Structure, Pullback EMA)"
                  required
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="trade-risk" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Risiko (%)
                </label>
                <input
                  id="trade-risk"
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="100"
                  value={riskPercent}
                  onChange={(e) => setRiskPercent(e.target.value)}
                  required
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>

              <div>
                <label htmlFor="trade-outcome" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Hasil
                </label>
                <select
                  id="trade-outcome"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value as TradeOutcome)}
                  className={inputClass}
                >
                  <option value="Win">Win</option>
                  <option value="Loss">Loss</option>
                  <option value="BE">BE (Breakeven)</option>
                </select>
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="trade-pnl" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nominal Profit/Loss ({getCurrencyUnitLabel(inputCurrency)})
                  </label>
                  <div
                    className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md"
                    role="group"
                    aria-label="Satuan mata uang input"
                  >
                    {(['IDR', 'USD', 'CENT'] as DisplayCurrency[]).map((cur) => (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => handleSwitchInputCurrency(cur)}
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded transition-colors ${
                          inputCurrency === cur
                            ? 'bg-white dark:bg-slate-950 text-teal-700 dark:text-teal-400 shadow-sm'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {getCurrencyShortLabel(cur)}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="trade-pnl"
                  type="number"
                  min="0"
                  step={getCurrencyInputStep(inputCurrency)}
                  disabled={outcome === 'BE'}
                  value={outcome === 'BE' ? '0' : pnlAmount}
                  onChange={(e) => setPnlAmount(e.target.value)}
                  placeholder={pnlPlaceholder}
                  className={`${inputClass} font-mono tabular-nums disabled:bg-slate-50 dark:disabled:bg-slate-800/50 disabled:text-slate-400 dark:disabled:text-slate-500`}
                />
                {outcome !== 'BE' && parsedInputPnl > 0 ? (
                  <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Setara: {formatIdr(previewIdr, true)} · {formatMoney(previewIdr, 'USD', usdToIdrRate, true)} ·{' '}
                    {formatMoney(previewIdr, 'CENT', usdToIdrRate, true)}
                  </p>
                ) : (
                  <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                    Kurs aktif: 1 USD = {formatIdr(usdToIdrRate)} · 1 USD = {CENTS_PER_USD} Cent (USC)
                  </p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="trade-note" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Catatan Setup
              </label>
              <input
                id="trade-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.NOTE_MAX}
                placeholder="Contoh: Retest support valid di H1, eksekusi sesuai plan"
                className={inputClass}
              />
            </div>

            {/* Screenshot Upload Zone for Manual / Edit Trade */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Screenshot / Foto Chart (opsional)
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  Pilih file, drag &amp; drop, atau Ctrl+V
                </span>
              </div>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingManual(true);
                }}
                onDragLeave={() => setIsDraggingManual(false)}
                onDrop={(e) => handleDrop(e, 'manual')}
                className={`rounded-lg border border-dashed p-3.5 transition-colors ${
                  isDraggingManual
                    ? 'border-teal-600 bg-teal-50/60 dark:bg-teal-950/30'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/50'
                }`}
              >
                <input
                  ref={manualFileInputRef}
                  id="manual-screenshot-upload"
                  type="file"
                  accept="image/*"
                  onChange={handleManualFileChange}
                  className="sr-only"
                />

                {isCompressingManual ? (
                  <div className="flex items-center justify-center gap-2 py-4 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Mengompres screenshot agar ringan di riwayat...</span>
                  </div>
                ) : manualShot ? (
                  <div className="flex items-center gap-3">
                    <img
                      src={manualShot.thumbDataUrl}
                      alt="Pratinjau screenshot trade"
                      className="w-24 h-16 rounded-md border border-slate-200 dark:border-slate-700 object-cover bg-slate-900 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                        {manualShotName || 'Screenshot baru terlampir'}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                        Ukuran simpan: {formatKb(manualShot.fullDataUrl)} · Thumbnail siap ditampilkan di riwayat
                      </p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <label
                          htmlFor="manual-screenshot-upload"
                          className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                        >
                          Ganti foto
                        </label>
                        <button
                          type="button"
                          onClick={clearManualShot}
                          className="text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  </div>
                ) : shownExistingThumb ? (
                  <div className="flex items-center gap-3">
                    <img
                      src={shownExistingThumb}
                      alt="Screenshot trade saat ini"
                      className="w-24 h-16 rounded-md border border-slate-200 dark:border-slate-700 object-cover bg-slate-900 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                        Foto screenshot saat ini
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Biarkan seperti ini atau pilih foto baru untuk mengganti.
                      </p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <label
                          htmlFor="manual-screenshot-upload"
                          className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                        >
                          Ganti foto
                        </label>
                        <button
                          type="button"
                          onClick={() => setRemoveExistingShot(true)}
                          className="text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline"
                        >
                          Hapus foto
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 py-2.5">
                    <label
                      htmlFor="manual-screenshot-upload"
                      className="flex items-center gap-2.5 cursor-pointer text-xs text-slate-600 dark:text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 transition-colors"
                    >
                      <ImagePlus className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                      <span>
                        <strong className="font-semibold text-slate-800 dark:text-slate-200">
                          Klik untuk pilih foto screenshot
                        </strong>{' '}
                        atau tempel (Ctrl+V) langsung di sini
                      </span>
                    </label>
                    {removeExistingShot && existingThumbUrl && (
                      <button
                        type="button"
                        onClick={() => setRemoveExistingShot(false)}
                        className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline"
                      >
                        Batalkan hapus foto
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {manualError && (
              <div
                role="alert"
                className="p-3 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg"
              >
                {manualError}
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isCompressingManual || isSavingEdit}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {isSavingEdit ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    Menyimpan...
                  </>
                ) : isEditing ? (
                  <>
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    Simpan Perubahan
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Simpan Trade
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleImportSubmit} className="space-y-4">
            <div>
              <label htmlFor="import-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Tempel Catatan atau Poin Transaksi
              </label>
              <textarea
                id="import-notes"
                rows={4}
                value={rawText}
                onChange={(e) => {
                  setRawText(e.target.value);
                  if (importValidationError) setImportValidationError(null);
                }}
                placeholder={
                  'Contoh:\n- EURUSD Buy metode Breakout Structure, risiko 1.5%, win +150 USC\n- XAUUSD Sell metode Counter-Trend Scalping, risiko 2%, loss -$0.85'
                }
                className={`${inputClass} py-2.5 px-3.5`}
              />
              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                Konversi otomatis memakai kurs Anda: 1 USD = {formatIdr(usdToIdrRate)} · 1 USD = {CENTS_PER_USD} USC
              </p>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingImport(true);
              }}
              onDragLeave={() => setIsDraggingImport(false)}
              onDrop={(e) => handleDrop(e, 'import')}
              className={`rounded-lg border border-dashed p-3.5 transition-colors ${
                isDraggingImport
                  ? 'border-teal-600 bg-teal-50/60 dark:bg-teal-950/30'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/50'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    ref={fileInputRef}
                    id="import-screenshot-upload"
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                  <label
                    htmlFor="import-screenshot-upload"
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  >
                    <ImagePlus className="w-4 h-4 text-slate-600 dark:text-slate-400" aria-hidden="true" />
                    Lampirkan Screenshot
                  </label>
                  {isCompressingImport && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      Mengompres...
                    </span>
                  )}
                  {imageFileName && !isCompressingImport && (
                    <div className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 min-w-0">
                      <span className="truncate max-w-[160px]">{imageFileName}</span>
                      <button
                        type="button"
                        onClick={clearImportImage}
                        aria-label="Hapus screenshot"
                        className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded shrink-0"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isImportingAi || isCompressingImport}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-lg hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  {isImportingAi ? 'Memproses...' : 'Ekstrak & Simpan'}
                </button>
              </div>

              {importShot && (
                <div className="mt-3 flex items-center gap-3">
                  <img
                    src={importShot.fullDataUrl}
                    alt="Pratinjau screenshot impor"
                    className="max-h-40 rounded-lg border border-slate-200 dark:border-slate-700 object-contain bg-slate-900"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Foto ini juga akan ikut tersimpan dan nampak di riwayat jurnal ({formatKb(importShot.fullDataUrl)}).
                  </p>
                </div>
              )}
            </div>

            {(importValidationError || aiError) && (
              <div
                role="alert"
                className="p-3 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg"
              >
                {importValidationError || aiError}
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
