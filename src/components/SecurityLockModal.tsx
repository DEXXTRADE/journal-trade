import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, X } from 'lucide-react';
import { BLUEPRINT_LIMITS } from '../utils/tradingEngine';
import {
  generateAccessSalt,
  hashAccessPin,
  isAccessLockConfigured,
  validateAccessPinInput,
  verifyAccessPin,
  type AccessLockConfig,
} from '../utils/accessLock';

const MAX_ATTEMPTS_BEFORE_COOLDOWN = 5;
const COOLDOWN_SECONDS = 15;

interface SecurityLockModalProps {
  isOpen: boolean;
  onClose: () => void;
  lockConfig: AccessLockConfig;
  onSaveNewPin: (saltHex: string, hashHex: string) => Promise<void>;
}

export function SecurityLockModal({
  isOpen,
  onClose,
  lockConfig,
  onSaveNewPin,
}: SecurityLockModalProps) {
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPins, setShowPins] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownRemaining, setCooldownRemaining] = useState(0);

  useEffect(() => {
    if (cooldownRemaining <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownRemaining((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownRemaining]);

  useEffect(() => {
    if (!isOpen) return;
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setShowPins(false);
    setError(null);
    setSavedSuccess(false);
    setFailedAttempts(0);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSaving || cooldownRemaining > 0) return;
    setError(null);
    setSavedSuccess(false);

    if (!isAccessLockConfigured(lockConfig)) {
      setError('Konfigurasi kunci akses tidak valid. Tidak dapat mengganti sandi.');
      return;
    }

    if (!currentPin.trim()) {
      setError('Masukkan sandi / PIN saat ini untuk verifikasi.');
      return;
    }

    const validationError = validateAccessPinInput(newPin);
    if (validationError) {
      setError(validationError);
      return;
    }

    if (newPin.trim() !== confirmPin.trim()) {
      setError('Konfirmasi sandi / PIN baru tidak cocok.');
      return;
    }

    setIsSaving(true);
    try {
      const currentOk = await verifyAccessPin(
        currentPin,
        lockConfig.saltHex,
        lockConfig.hashHex
      );
      if (currentOk !== true) {
        const nextAttempts = failedAttempts + 1;
        setCurrentPin('');
        if (nextAttempts >= MAX_ATTEMPTS_BEFORE_COOLDOWN) {
          setCooldownRemaining(COOLDOWN_SECONDS);
          setFailedAttempts(0);
          setError(
            `Sandi saat ini salah terlalu banyak. Tunggu ${COOLDOWN_SECONDS} detik sebelum mencoba lagi.`
          );
        } else {
          setFailedAttempts(nextAttempts);
          setError(
            `Sandi / PIN saat ini salah. Sisa percobaan sebelum jeda: ${
              MAX_ATTEMPTS_BEFORE_COOLDOWN - nextAttempts
            }.`
          );
        }
        return;
      }

      const nextSalt = generateAccessSalt();
      const nextHash = await hashAccessPin(newPin, nextSalt);
      await onSaveNewPin(nextSalt, nextHash);

      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setFailedAttempts(0);
      setCooldownRemaining(0);
      setSavedSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui sandi / PIN.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="security-lock-modal-title"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200/80 dark:border-teal-800/70 flex items-center justify-center text-teal-700 dark:text-teal-400">
              <KeyRound className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="security-lock-modal-title"
                className="text-sm font-bold text-slate-900 dark:text-white"
              >
                Ubah PIN / Sandi Akses
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Tersinkron otomatis ke semua perangkat dan komputer kantor
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan PIN"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4" noValidate>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowPins((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 transition-colors"
            >
              {showPins ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sembunyikan karakter</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tampilkan karakter</span>
                </>
              )}
            </button>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="current-access-pin"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              PIN / Sandi Saat Ini
            </label>
            <input
              id="current-access-pin"
              type={showPins ? 'text' : 'password'}
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.ACCESS_LOCK_MAX_LENGTH}
              autoComplete="current-password"
              disabled={isSaving}
              placeholder="Masukkan PIN / sandi lama"
              className="w-full px-3.5 py-2 text-sm text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500 font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="new-access-pin"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              PIN / Sandi Baru
            </label>
            <input
              id="new-access-pin"
              type={showPins ? 'text' : 'password'}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.ACCESS_LOCK_MAX_LENGTH}
              autoComplete="new-password"
              disabled={isSaving}
              placeholder={`Minimal ${BLUEPRINT_LIMITS.ACCESS_LOCK_MIN_LENGTH} karakter`}
              className="w-full px-3.5 py-2 text-sm text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500 font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="confirm-new-access-pin"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Ulangi PIN / Sandi Baru
            </label>
            <input
              id="confirm-new-access-pin"
              type={showPins ? 'text' : 'password'}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.ACCESS_LOCK_MAX_LENGTH}
              autoComplete="new-password"
              disabled={isSaving}
              placeholder="Ketik ulang PIN / sandi baru"
              className="w-full px-3.5 py-2 text-sm text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500 font-mono"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/80 rounded-xl"
            >
              {error}
            </div>
          )}

          {savedSuccess && (
            <div
              role="status"
              className="px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/80 rounded-xl flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>PIN / sandi akses berhasil diperbarui dan disinkronkan.</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={isSaving || cooldownRemaining > 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-600 disabled:opacity-60 rounded-xl transition-colors"
            >
              {isSaving
                ? 'Menyimpan...'
                : cooldownRemaining > 0
                ? `Tunggu ${cooldownRemaining} dtk`
                : 'Simpan Sandi Baru'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
