import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { ImagePlus, Loader2, RotateCcw, Target, Trash2, X } from 'lucide-react';
import type { DisplayCurrency, FinancialGoal } from '../types/journal';
import {
  BLUEPRINT_LIMITS,
  currencyToIdr,
  formatIdr,
  formatMoney,
  getCurrencyInputStep,
  getCurrencyShortLabel,
  idrToCurrency,
} from '../utils/tradingEngine';
import { compressGoalPhoto } from '../utils/imageCompressor';
import type { ScreenshotPayload, TradeScreenshotAction } from '../services/firestoreJournal';

interface AddGoalModalProps {
  isOpen: boolean;
  onClose: () => void;
  displayCurrency: DisplayCurrency;
  usdToIdrRate: number;
  editingGoal?: FinancialGoal | null;
  onCreateGoal: (
    goal: Omit<FinancialGoal, 'id' | 'createdAt' | 'hasPhoto' | 'photoThumb'>,
    photo?: ScreenshotPayload
  ) => Promise<void>;
  onUpdateGoal: (
    goalId: string,
    goal: Omit<FinancialGoal, 'id' | 'createdAt' | 'hasPhoto' | 'photoThumb'>,
    photoAction: TradeScreenshotAction
  ) => Promise<void>;
}

function formatAmountForInput(amountIdr: number, currency: DisplayCurrency, rate: number): string {
  if (currency === 'IDR') return String(Math.round(amountIdr));
  const converted = idrToCurrency(amountIdr, currency, rate);
  return String(Number(converted.toFixed(2)));
}

export function AddGoalModal({
  isOpen,
  onClose,
  displayCurrency,
  usdToIdrRate,
  editingGoal = null,
  onCreateGoal,
  onUpdateGoal,
}: AddGoalModalProps) {
  const isEditMode = Boolean(editingGoal);

  const [title, setTitle] = useState('');
  const [inputCurrency, setInputCurrency] = useState<DisplayCurrency>(displayCurrency);
  const [amountInput, setAmountInput] = useState('');
  const [note, setNote] = useState('');
  const [pendingPhoto, setPendingPhoto] = useState<ScreenshotPayload | null>(null);
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const editingGoalRef = useRef(editingGoal);
  editingGoalRef.current = editingGoal;
  const displayCurrencyRef = useRef(displayCurrency);
  displayCurrencyRef.current = displayCurrency;
  const usdToIdrRateRef = useRef(usdToIdrRate);
  usdToIdrRateRef.current = usdToIdrRate;
  const editingGoalId = editingGoal?.id ?? null;

  useEffect(() => {
    if (!isOpen) return;
    const currentGoal = editingGoalRef.current;
    const currentCurrency = displayCurrencyRef.current;
    const currentRate = usdToIdrRateRef.current;

    setFormError(null);
    setPendingPhoto(null);
    setRemoveExistingPhoto(false);
    setIsDragging(false);
    setInputCurrency(currentCurrency);

    if (currentGoal) {
      setTitle(currentGoal.title);
      setAmountInput(formatAmountForInput(currentGoal.targetAmountIdr, currentCurrency, currentRate));
      setNote(currentGoal.note || '');
    } else {
      setTitle('');
      setAmountInput('');
      setNote('');
    }
  }, [isOpen, editingGoalId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen) return null;

  const handleSwitchCurrency = (nextCurrency: DisplayCurrency) => {
    if (nextCurrency === inputCurrency) return;
    const currentVal = Number(amountInput);
    if (amountInput.trim() && Number.isFinite(currentVal) && currentVal > 0) {
      const idrValue = currencyToIdr(currentVal, inputCurrency, usdToIdrRate);
      setAmountInput(formatAmountForInput(idrValue, nextCurrency, usdToIdrRate));
    }
    setInputCurrency(nextCurrency);
  };

  const handleProcessFile = async (fileOrBlob: File | Blob) => {
    setFormError(null);
    setIsCompressing(true);
    try {
      const compressed = await compressGoalPhoto(fileOrBlob);
      setPendingPhoto({
        mimeType: compressed.mimeType,
        fullDataUrl: compressed.fullDataUrl,
        thumbDataUrl: compressed.thumbDataUrl,
      });
      setRemoveExistingPhoto(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memproses foto target.');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await handleProcessFile(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await handleProcessFile(file);
    }
  };

  const handlePaste = async (e: ClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.clipboardData.items);
    const imageItem = items.find((item) => item.type.startsWith('image/'));
    if (imageItem) {
      const blob = imageItem.getAsFile();
      if (blob) {
        e.preventDefault();
        await handleProcessFile(blob);
      }
    }
  };

  const parsedNum = Number(amountInput);
  const previewIdr =
    Number.isFinite(parsedNum) && parsedNum > 0
      ? currencyToIdr(parsedNum, inputCurrency, usdToIdrRate)
      : 0;

  const existingThumb = editingGoal?.hasPhoto ? editingGoal.photoThumb : undefined;
  const activePreviewUrl = pendingPhoto
    ? pendingPhoto.thumbDataUrl
    : removeExistingPhoto
    ? undefined
    : existingThumb;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanTitle = title.trim().slice(0, BLUEPRINT_LIMITS.GOAL_TITLE_MAX);
    if (!cleanTitle) {
      setFormError('Masukkan nama target atau wishlist terlebih dahulu.');
      return;
    }

    const num = Number(amountInput);
    if (!Number.isFinite(num) || num <= 0) {
      setFormError(`Target harga harus lebih dari 0 ${getCurrencyShortLabel(inputCurrency)}.`);
      return;
    }

    const targetAmountIdr = currencyToIdr(num, inputCurrency, usdToIdrRate);
    if (targetAmountIdr <= 0 || targetAmountIdr > BLUEPRINT_LIMITS.MAX_AMOUNT_IDR) {
      setFormError('Nominal target berada di luar batas yang diizinkan.');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        title: cleanTitle,
        targetAmountIdr,
        note: note.trim().slice(0, BLUEPRINT_LIMITS.GOAL_NOTE_MAX),
      };

      if (isEditMode && editingGoal) {
        let photoAction: TradeScreenshotAction = { mode: 'keep' };
        if (pendingPhoto) {
          photoAction = { mode: 'replace', screenshot: pendingPhoto };
        } else if (removeExistingPhoto && editingGoal.hasPhoto) {
          photoAction = { mode: 'remove' };
        }
        await onUpdateGoal(editingGoal.id, payload, photoAction);
      } else {
        await onCreateGoal(payload, pendingPhoto ?? undefined);
      }
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan target keuangan.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 dark:bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-goal-modal-title"
      onClick={() => {
        if (!isSaving) onClose();
      }}
      onPaste={handlePaste}
    >
      <div
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400">
              <Target className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="add-goal-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {isEditMode ? 'Edit Target Keuangan' : 'Tambah Target / Wishlist'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Otomatis sinkron dengan saldo akun trading saat ini
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Tutup dialog target"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
          >
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Title */}
          <div className="space-y-1.5">
            <label
              htmlFor="goal-title-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Nama Target / Wishlist
            </label>
            <input
              id="goal-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.GOAL_TITLE_MAX}
              placeholder="Contoh: Beli Laptop Baru, iPhone 16 Pro, Modal Full Lot"
              required
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
            />
          </div>

          {/* Currency & Target Nominal */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="goal-amount-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Nominal Target ({getCurrencyShortLabel(inputCurrency)})
              </label>
              <div
                className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md"
                role="group"
                aria-label="Pilih mata uang input target"
              >
                {(['IDR', 'USD', 'CENT'] as DisplayCurrency[]).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => handleSwitchCurrency(cur)}
                    className={`px-2 py-0.5 text-[10px] font-semibold rounded transition-colors ${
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
              id="goal-amount-input"
              type="number"
              min="0"
              step={getCurrencyInputStep(inputCurrency)}
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder={
                inputCurrency === 'IDR'
                  ? 'Contoh: 5000000'
                  : inputCurrency === 'USD'
                  ? 'Contoh: 300'
                  : 'Contoh: 30000'
              }
              required
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
            />
            {previewIdr > 0 && (
              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Setara {formatIdr(previewIdr)}
                {inputCurrency !== 'USD' && (
                  <> · {formatMoney(previewIdr, 'USD', usdToIdrRate)}</>
                )}
                {inputCurrency === 'USD' && (
                  <> · {formatMoney(previewIdr, 'CENT', usdToIdrRate)}</>
                )}
              </p>
            )}
          </div>

          {/* Photo upload zone */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Foto Wishlist / Motivasi <span className="text-slate-400 font-normal">(opsional)</span>
            </span>

            <input
              ref={fileInputRef}
              id="goal-photo-input"
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="sr-only"
            />

            {activePreviewUrl ? (
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-900">
                <div className="relative h-40 w-full bg-slate-900">
                  <img
                    src={activePreviewUrl}
                    alt="Pratinjau foto target"
                    className="w-full h-full object-cover"
                  />
                  {isCompressing && (
                    <div className="absolute inset-0 bg-slate-950/60 flex items-center justify-center gap-2 text-xs text-white">
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Mengompres foto...
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {pendingPhoto ? 'Foto baru siap disimpan' : 'Foto saat ini'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="goal-photo-input"
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer transition-colors"
                    >
                      <ImagePlus className="w-3 h-3" aria-hidden="true" />
                      Ganti
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (pendingPhoto) {
                          setPendingPhoto(null);
                        } else {
                          setRemoveExistingPhoto(true);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-400 bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-900/70 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      Hapus
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`rounded-lg border-2 border-dashed p-5 text-center transition-colors ${
                  isDragging
                    ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/30'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/50 hover:border-teal-500/70'
                }`}
              >
                {isCompressing ? (
                  <div className="flex items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-300 py-2">
                    <Loader2 className="w-4 h-4 animate-spin text-teal-600" aria-hidden="true" />
                    Mengompres foto...
                  </div>
                ) : (
                  <div className="space-y-2">
                    <ImagePlus
                      className="w-6 h-6 mx-auto text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    />
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Tarik foto ke sini, tekan <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded">Ctrl+V</kbd>, atau{' '}
                      <label
                        htmlFor="goal-photo-input"
                        className="font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        pilih file gambar
                      </label>
                    </p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      PNG, JPG, atau WebP — otomatis dikompres agar ringan
                    </p>
                    {removeExistingPhoto && existingThumb && (
                      <button
                        type="button"
                        onClick={() => setRemoveExistingPhoto(false)}
                        className="inline-flex items-center gap-1 mt-1 px-2.5 py-1 text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        Urungkan hapus foto lama
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="goal-note-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Catatan / Motivasi <span className="text-slate-400 font-normal">(opsional)</span>
            </label>
            <textarea
              id="goal-note-input"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.GOAL_NOTE_MAX}
              placeholder="Contoh: Hadiah konsisten trading disiplin 3 bulan tanpa melanggar rem darurat."
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving || isCompressing}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Menyimpan...
                </>
              ) : isEditMode ? (
                'Simpan Perubahan'
              ) : (
                'Simpan Target'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
