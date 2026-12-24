import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { ImagePlus, Loader2, Plus, Save, Send, Trash2, X } from 'lucide-react';
import type {
  ComputedTradeRow,
  DisplayCurrency,
  TradeDirection,
  TradeEntry,
  TradeOutcome,
  TradePhoto,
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

interface DraftScreenshotItem {
  localId: string;
  name: string;
  label: string;
  compressed: CompressedScreenshot;
}

interface ExistingPhotoItem {
  id: string;
  label: string;
  originalLabel: string;
  thumbDataUrl: string;
  imageDataUrl: string;
  isRemoved: boolean;
}

interface AddTradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  displayCurrency: DisplayCurrency;
  usdToIdrRate: number;
  editingTrade?: ComputedTradeRow | null;
  onLoadTradePhotos?: (tradeId: string, legacyThumb?: string) => Promise<TradePhoto[]>;
  onSubmitManualTrade: (
    trade: Omit<TradeEntry, 'id' | 'createdAt'>,
    screenshots?: ScreenshotPayload[]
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
    screenshots?: ScreenshotPayload[];
  }) => Promise<boolean>;
  isImportingAi: boolean;
  aiError: string | null;
  onClearAiError: () => void;
}

type ModalTab = 'manual' | 'import';

const TIMEFRAME_PRESETS = ['H4', 'H1', 'M30', 'M15', 'M5', 'M1', 'Entry', 'Exit'];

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

function guessTimeframeLabel(fileName: string): string {
  const upper = fileName.toUpperCase();
  for (const tf of ['MN', 'W1', 'D1', 'H4', 'H1', 'M30', 'M15', 'M5', 'M1']) {
    if (new RegExp(`(^|[^A-Z0-9])${tf}([^A-Z0-9]|$)`).test(upper)) {
      return tf;
    }
  }
  return '';
}

export function AddTradeModal({
  isOpen,
  onClose,
  displayCurrency,
  usdToIdrRate,
  editingTrade = null,
  onLoadTradePhotos,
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

  // Manual / Edit multi-screenshot state
  const [manualShots, setManualShots] = useState<DraftScreenshotItem[]>([]);
  const [existingPhotos, setExistingPhotos] = useState<ExistingPhotoItem[]>([]);
  const [isLoadingExistingPhotos, setIsLoadingExistingPhotos] = useState(false);
  const [isCompressingManual, setIsCompressingManual] = useState(false);
  const [isDraggingManual, setIsDraggingManual] = useState(false);
  const manualFileInputRef = useRef<HTMLInputElement>(null);

  // Import multi-screenshot state
  const [rawText, setRawText] = useState('');
  const [importShots, setImportShots] = useState<DraftScreenshotItem[]>([]);
  const [isCompressingImport, setIsCompressingImport] = useState(false);
  const [isDraggingImport, setIsDraggingImport] = useState(false);
  const [importValidationError, setImportValidationError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const editingTradeRef = useRef(editingTrade);
  editingTradeRef.current = editingTrade;
  const onLoadTradePhotosRef = useRef(onLoadTradePhotos);
  onLoadTradePhotosRef.current = onLoadTradePhotos;
  const displayCurrencyRef = useRef(displayCurrency);
  displayCurrencyRef.current = displayCurrency;
  const usdToIdrRateRef = useRef(usdToIdrRate);
  usdToIdrRateRef.current = usdToIdrRate;

  const editingTradeId = editingTrade?.id ?? null;

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    const currentTrade = editingTradeRef.current;
    const currentCurrency = displayCurrencyRef.current;
    const currentRate = usdToIdrRateRef.current;
    const loadPhotos = onLoadTradePhotosRef.current;

    setManualError(null);
    setActiveTab('manual');
    setInputCurrency(currentCurrency);
    setManualShots([]);
    setExistingPhotos([]);
    setIsSavingEdit(false);
    if (manualFileInputRef.current) manualFileInputRef.current.value = '';

    if (currentTrade) {
      setDateKey(currentTrade.dateKey);
      setSession(currentTrade.session);
      setPair(currentTrade.pair);
      setPosition(currentTrade.position);
      setMethod(currentTrade.method);
      setRiskPercent(String(currentTrade.riskPercent));
      setOutcome(currentTrade.outcome);
      setPnlAmount(formatPnlForInput(currentTrade.pnlIdr, currentCurrency, currentRate));
      setNote(currentTrade.note || '');

      const shouldLoadPhotos =
        Boolean(currentTrade.hasScreenshot) || (currentTrade.screenshotCount ?? 0) > 0;

      if (shouldLoadPhotos && loadPhotos) {
        setIsLoadingExistingPhotos(true);
        void loadPhotos(currentTrade.id, currentTrade.screenshotThumb)
          .then((loaded) => {
            if (cancelled) return;
            setExistingPhotos(
              loaded.map((p) => ({
                id: p.id,
                label: p.label,
                originalLabel: p.label,
                thumbDataUrl: p.thumbDataUrl || p.imageDataUrl,
                imageDataUrl: p.imageDataUrl,
                isRemoved: false,
              }))
            );
          })
          .catch((err) => {
            if (cancelled) return;
            if (currentTrade.screenshotThumb) {
              setExistingPhotos([
                {
                  id: 'legacy',
                  label: 'Chart',
                  originalLabel: 'Chart',
                  thumbDataUrl: currentTrade.screenshotThumb,
                  imageDataUrl: currentTrade.screenshotThumb,
                  isRemoved: false,
                },
              ]);
            }
            setManualError(
              err instanceof Error
                ? `Gagal memuat screenshot tersimpan: ${err.message}`
                : 'Gagal memuat screenshot tersimpan.'
            );
          })
          .finally(() => {
            if (!cancelled) setIsLoadingExistingPhotos(false);
          });
      } else {
        setIsLoadingExistingPhotos(false);
      }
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
      setIsLoadingExistingPhotos(false);
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, editingTradeId]);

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

  const keptExistingCount = existingPhotos.filter((p) => !p.isRemoved).length;
  const totalManualCount = keptExistingCount + manualShots.length;
  const remainingManualSlots = Math.max(
    0,
    BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE - totalManualCount
  );
  const remainingImportSlots = Math.max(
    0,
    BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE - importShots.length
  );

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

  const processManualImages = async (files: Array<File | Blob>, labels?: string[]) => {
    if (files.length === 0) return;
    setManualError(null);

    if (remainingManualSlots <= 0) {
      setManualError(`Maksimal ${BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE} screenshot per trade.`);
      return;
    }

    const slice = files.slice(0, remainingManualSlots);
    if (files.length > slice.length) {
      setManualError(
        `Hanya ${slice.length} foto ditambahkan (maksimal ${BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE} foto per trade).`
      );
    }

    setIsCompressingManual(true);
    try {
      const additions: DraftScreenshotItem[] = [];
      for (let i = 0; i < slice.length; i += 1) {
        const file = slice[i];
        const compressed = await compressTradeScreenshot(file);
        const name = labels?.[i] || (file instanceof File ? file.name : `screenshot-${Date.now()}.png`);
        additions.push({
          localId: `draft-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          name,
          label: guessTimeframeLabel(name),
          compressed,
        });
      }
      setManualShots((prev) =>
        [...prev, ...additions].slice(
          0,
          Math.max(0, BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE - keptExistingCount)
        )
      );
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Gagal memproses foto.');
    } finally {
      setIsCompressingManual(false);
    }
  };

  const handleManualFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    void processManualImages(
      files,
      files.map((f) => f.name)
    );
    if (manualFileInputRef.current) manualFileInputRef.current.value = '';
  };

  const removeDraftManualShot = (localId: string) => {
    setManualShots((prev) => prev.filter((item) => item.localId !== localId));
  };

  const updateDraftManualLabel = (localId: string, label: string) => {
    setManualShots((prev) =>
      prev.map((item) =>
        item.localId === localId
          ? { ...item, label: label.slice(0, BLUEPRINT_LIMITS.SCREENSHOT_LABEL_MAX) }
          : item
      )
    );
  };

  const toggleRemoveExistingPhoto = (id: string) => {
    setExistingPhotos((prev) =>
      prev.map((p) => (p.id === id ? { ...p, isRemoved: !p.isRemoved } : p))
    );
  };

  const updateExistingPhotoLabel = (id: string, label: string) => {
    setExistingPhotos((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, label: label.slice(0, BLUEPRINT_LIMITS.SCREENSHOT_LABEL_MAX) } : p
      )
    );
  };

  const processImportImages = async (files: Array<File | Blob>, labels?: string[]) => {
    if (files.length === 0) return;
    setImportValidationError(null);
    onClearAiError();

    if (remainingImportSlots <= 0) {
      setImportValidationError(
        `Maksimal ${BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE} screenshot.`
      );
      return;
    }

    const slice = files.slice(0, remainingImportSlots);
    setIsCompressingImport(true);
    try {
      const additions: DraftScreenshotItem[] = [];
      for (let i = 0; i < slice.length; i += 1) {
        const file = slice[i];
        const compressed = await compressTradeScreenshot(file);
        const name = labels?.[i] || (file instanceof File ? file.name : `screenshot-${Date.now()}.png`);
        additions.push({
          localId: `imp-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          name,
          label: guessTimeframeLabel(name),
          compressed,
        });
      }
      setImportShots((prev) =>
        [...prev, ...additions].slice(0, BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE)
      );
    } catch (err) {
      setImportValidationError(err instanceof Error ? err.message : 'Gagal memproses gambar.');
    } finally {
      setIsCompressingImport(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    void processImportImages(
      files,
      files.map((f) => f.name)
    );
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeImportShot = (localId: string) => {
    setImportShots((prev) => prev.filter((item) => item.localId !== localId));
  };

  const updateImportShotLabel = (localId: string, label: string) => {
    setImportShots((prev) =>
      prev.map((item) =>
        item.localId === localId
          ? { ...item, label: label.slice(0, BLUEPRINT_LIMITS.SCREENSHOT_LABEL_MAX) }
          : item
      )
    );
  };

  const handleModalPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) imageFiles.push(file);
      }
    }
    if (imageFiles.length === 0) return;
    e.preventDefault();
    const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
    const names = imageFiles.map((_, idx) => `paste-${stamp}-${idx + 1}.png`);
    if (activeTab === 'manual' || isEditing) {
      void processManualImages(imageFiles, names);
    } else {
      void processImportImages(imageFiles, names);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>, target: ModalTab) => {
    e.preventDefault();
    if (target === 'manual') setIsDraggingManual(false);
    else setIsDraggingImport(false);
    const files = Array.from(e.dataTransfer?.files ?? []).filter((f) =>
      f.type.startsWith('image/')
    );
    if (files.length === 0) return;
    if (target === 'manual') {
      void processManualImages(
        files,
        files.map((f) => f.name)
      );
    } else {
      void processImportImages(
        files,
        files.map((f) => f.name)
      );
    }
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
    if (isCompressingManual || isLoadingExistingPhotos) {
      setManualError('Tunggu proses screenshot selesai.');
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

    const newScreenshotPayloads: ScreenshotPayload[] = manualShots.map((item) => ({
      mimeType: item.compressed.mimeType,
      fullDataUrl: item.compressed.fullDataUrl,
      thumbDataUrl: item.compressed.thumbDataUrl,
      label: item.label.trim(),
    }));

    if (editingTrade && onSubmitEditTrade) {
      const removeIds = existingPhotos.filter((p) => p.isRemoved).map((p) => p.id);
      const labelUpdates = existingPhotos
        .filter(
          (p) => !p.isRemoved && p.id !== 'legacy' && p.label.trim() !== p.originalLabel.trim()
        )
        .map((p) => ({ id: p.id, label: p.label.trim() }));

      const screenshotAction: TradeScreenshotAction =
        newScreenshotPayloads.length > 0 || removeIds.length > 0 || labelUpdates.length > 0
          ? {
              mode: 'sync',
              add: newScreenshotPayloads,
              removeIds,
              labelUpdates,
            }
          : { mode: 'keep' };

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

    onSubmitManualTrade(
      payload,
      newScreenshotPayloads.length > 0 ? newScreenshotPayloads : undefined
    );

    setMethod('');
    setPnlAmount('');
    setNote('');
    setManualShots([]);
    onClose();
  };

  const handleImportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!rawText.trim() && importShots.length === 0) {
      setImportValidationError('Tempel catatan hasil trade atau lampirkan screenshot.');
      return;
    }
    if (isCompressingImport) {
      setImportValidationError('Tunggu proses kompresi gambar selesai.');
      return;
    }
    setImportValidationError(null);
    onClearAiError();
    const firstShot = importShots[0];
    const ok = await onSubmitAiImport({
      rawText: rawText.trim(),
      imageBase64: firstShot?.compressed.base64ForAi,
      imageMimeType: firstShot?.compressed.mimeType,
      screenshots:
        importShots.length > 0
          ? importShots.map((item) => ({
              mimeType: item.compressed.mimeType,
              fullDataUrl: item.compressed.fullDataUrl,
              thumbDataUrl: item.compressed.thumbDataUrl,
              label: item.label.trim(),
            }))
          : undefined,
    });
    if (ok) {
      setRawText('');
      setImportShots([]);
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
                ? 'Perbarui detail transaksi, nominal, catatan, atau kelola banyak screenshot chart.'
                : 'Masukkan detail transaksi dan lampirkan beberapa screenshot chart (H1, M15, M5, dll).'}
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

            {/* Multi-Screenshot Upload Zone */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Screenshot / Foto Chart ({totalManualCount}/{BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE})
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  Bisa banyak foto (H1, M15, M5, dll) · Ctrl+V / drag &amp; drop
                </span>
              </div>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingManual(true);
                }}
                onDragLeave={() => setIsDraggingManual(false)}
                onDrop={(e) => handleDrop(e, 'manual')}
                className={`rounded-lg border border-dashed p-3.5 space-y-3 transition-colors ${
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
                  multiple
                  onChange={handleManualFileChange}
                  className="sr-only"
                />

                {isLoadingExistingPhotos && (
                  <div className="flex items-center justify-center gap-2 py-2 text-xs text-slate-500">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Memuat foto screenshot saat ini...</span>
                  </div>
                )}

                {(existingPhotos.length > 0 || manualShots.length > 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {existingPhotos.map((p) => (
                      <div
                        key={p.id}
                        className={`flex items-center gap-2.5 p-2 rounded-lg border transition-colors ${
                          p.isRemoved
                            ? 'border-rose-300/70 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20 opacity-60'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                        }`}
                      >
                        <img
                          src={p.thumbDataUrl || p.imageDataUrl}
                          alt={p.label || 'Screenshot tersimpan'}
                          className="w-16 h-12 rounded object-cover bg-slate-900 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          {p.id !== 'legacy' ? (
                            <input
                              type="text"
                              value={p.label}
                              disabled={p.isRemoved}
                              onChange={(e) => updateExistingPhotoLabel(p.id, e.target.value)}
                              maxLength={BLUEPRINT_LIMITS.SCREENSHOT_LABEL_MAX}
                              placeholder="Label (mis: H1, M15)"
                              className="w-full px-2 py-1 text-[11px] font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                            />
                          ) : (
                            <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                              {p.label || 'Chart'}
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleRemoveExistingPhoto(p.id)}
                            className={`text-[11px] font-medium hover:underline ${
                              p.isRemoved
                                ? 'text-teal-700 dark:text-teal-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {p.isRemoved ? 'Batalkan hapus' : 'Hapus foto'}
                          </button>
                        </div>
                      </div>
                    ))}

                    {manualShots.map((item) => (
                      <div
                        key={item.localId}
                        className="flex items-start gap-2.5 p-2 rounded-lg border border-teal-200/80 dark:border-teal-900/70 bg-white dark:bg-slate-900"
                      >
                        <img
                          src={item.compressed.thumbDataUrl}
                          alt={item.name}
                          className="w-16 h-12 rounded object-cover bg-slate-900 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={item.label}
                              onChange={(e) => updateDraftManualLabel(item.localId, e.target.value)}
                              maxLength={BLUEPRINT_LIMITS.SCREENSHOT_LABEL_MAX}
                              placeholder="Timeframe (M15/M5/H1)"
                              className="w-full px-2 py-1 text-[11px] font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => removeDraftManualShot(item.localId)}
                              aria-label="Hapus screenshot baru"
                              className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            {TIMEFRAME_PRESETS.slice(0, 6).map((tf) => (
                              <button
                                key={tf}
                                type="button"
                                onClick={() => updateDraftManualLabel(item.localId, tf)}
                                className={`px-1.5 py-0.5 text-[9px] font-mono rounded border transition-colors ${
                                  item.label.toUpperCase() === tf
                                    ? 'bg-teal-600 border-teal-600 text-white'
                                    : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-teal-500'
                                }`}
                              >
                                {tf}
                              </button>
                            ))}
                            <span className="text-[10px] font-mono text-slate-400 ml-auto">
                              {formatKb(item.compressed.fullDataUrl)}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {isCompressingManual ? (
                  <div className="flex items-center justify-center gap-2 py-2 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Mengompres screenshot...</span>
                  </div>
                ) : remainingManualSlots > 0 ? (
                  <div className="flex justify-center py-1">
                    <label
                      htmlFor="manual-screenshot-upload"
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-teal-700 dark:hover:text-teal-400 hover:border-teal-400 transition-colors"
                    >
                      <ImagePlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        {totalManualCount > 0
                          ? `Tambah Screenshot Lagi (sisa ${remainingManualSlots})`
                          : 'Pilih Foto Screenshot (bisa lebih dari 1)'}
                      </span>
                    </label>
                  </div>
                ) : (
                  <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
                    Batas maksimal {BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE} screenshot tercapai.
                  </p>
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
                disabled={isCompressingManual || isSavingEdit || isLoadingExistingPhotos}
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
              className={`rounded-lg border border-dashed p-3.5 space-y-3 transition-colors ${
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
                    multiple
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                  <label
                    htmlFor="import-screenshot-upload"
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  >
                    <ImagePlus className="w-4 h-4 text-slate-600 dark:text-slate-400" aria-hidden="true" />
                    Lampirkan Screenshot ({importShots.length}/{BLUEPRINT_LIMITS.MAX_SCREENSHOTS_PER_TRADE})
                  </label>
                  {isCompressingImport && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      Mengompres...
                    </span>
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

              {importShots.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {importShots.map((item) => (
                    <div
                      key={item.localId}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-1"
                    >
                      <div className="relative">
                        <img
                          src={item.compressed.thumbDataUrl}
                          alt={item.name}
                          className="w-full h-16 rounded object-cover bg-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => removeImportShot(item.localId)}
                          aria-label="Hapus screenshot"
                          className="absolute top-1 right-1 p-0.5 rounded bg-slate-950/75 text-white hover:bg-rose-600"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={item.label}
                        onChange={(e) => updateImportShotLabel(item.localId, e.target.value)}
                        maxLength={BLUEPRINT_LIMITS.SCREENSHOT_LABEL_MAX}
                        placeholder="Label (H1/M15)"
                        className="w-full px-1.5 py-0.5 text-[10px] font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                      />
                    </div>
                  ))}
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
