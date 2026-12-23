import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { BLUEPRINT_LIMITS } from '../utils/tradingEngine';
import {
  generateAccessSalt,
  hashAccessPin,
  isAccessLockConfigured,
  validateAccessPinInput,
  verifyAccessPin,
  type AccessLockConfig,
} from '../utils/accessLock';

interface PinLockScreenProps {
  mode: 'setup' | 'unlock';
  journalName: string;
  lockConfig: AccessLockConfig;
  onUnlock: () => void;
  onSetupComplete: (saltHex: string, hashHex: string) => Promise<void>;
}

const MAX_ATTEMPTS_BEFORE_COOLDOWN = 5;
const COOLDOWN_SECONDS = 15;

export function PinLockScreen({
  mode,
  journalName,
  lockConfig,
  onUnlock,
  onSetupComplete,
}: PinLockScreenProps) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    setError(null);
    setPin('');
    setConfirmPin('');
  }, [mode]);

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    const validationError = validateAccessPinInput(pin);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (pin.trim() !== confirmPin.trim()) {
      setError('Konfirmasi PIN / sandi tidak cocok.');
      return;
    }

    setIsSubmitting(true);
    try {
      const saltHex = generateAccessSalt();
      const hashHex = await hashAccessPin(pin, saltHex);
      await onSetupComplete(saltHex, hashHex);
      setPin('');
      setConfirmPin('');
      onUnlock();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan PIN / sandi ke database. Coba lagi.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnlockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting || cooldownRemaining > 0) return;
    setError(null);

    if (!pin.trim()) {
      setError('Masukkan PIN atau sandi terlebih dahulu.');
      return;
    }

    if (!isAccessLockConfigured(lockConfig)) {
      setPin('');
      setError('Konfigurasi kunci akses tidak valid. Akses tetap ditolak demi keamanan.');
      return;
    }

    setIsSubmitting(true);
    try {
      const isValid = await verifyAccessPin(pin, lockConfig.saltHex, lockConfig.hashHex);
      if (isValid === true) {
        setPin('');
        setFailedAttempts(0);
        setCooldownRemaining(0);
        onUnlock();
      } else {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        setPin('');
        if (nextAttempts >= MAX_ATTEMPTS_BEFORE_COOLDOWN) {
          setCooldownRemaining(COOLDOWN_SECONDS);
          setFailedAttempts(0);
          setError(
            `Terlalu banyak percobaan salah. Tunggu ${COOLDOWN_SECONDS} detik sebelum mencoba lagi.`
          );
        } else {
          const left = MAX_ATTEMPTS_BEFORE_COOLDOWN - nextAttempts;
          setError(`PIN / sandi salah. Sisa percobaan sebelum jeda: ${left}.`);
        }
      }
    } catch {
      setError('Gagal memverifikasi PIN / sandi. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isSetup = mode === 'setup';
  const isDisabled = isSubmitting || cooldownRemaining > 0;

  return (
    <div className="min-h-screen bg-[#060A14] text-slate-100 flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      {/* Subtle architectural background glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(20,184,166,0.12),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(15,23,42,0.8),_transparent_60%)]"
      />

      <main className="relative w-full max-w-md bg-[#0B1120] border border-slate-800/90 rounded-2xl shadow-2xl shadow-slate-950/70 p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-teal-500/10 border border-teal-500/30 flex items-center justify-center text-teal-400">
            {isSetup ? (
              <KeyRound className="w-6 h-6" aria-hidden="true" />
            ) : (
              <Lock className="w-6 h-6" aria-hidden="true" />
            )}
          </div>

          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight text-white">
              {isSetup ? 'Buat PIN / Sandi Akses' : 'Jurnal Terkunci'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              {isSetup
                ? `Atur PIN atau sandi pribadi untuk mengunci akses ke ${journalName}. Tersinkron otomatis di semua perangkat.`
                : `Masukkan PIN atau sandi untuk membuka ${journalName}.`}
            </p>
          </div>
        </div>

        <form
          onSubmit={isSetup ? handleSetupSubmit : handleUnlockSubmit}
          className="space-y-4"
          noValidate
        >
          <div className="space-y-1.5">
            <label
              htmlFor="access-pin-input"
              className="block text-xs font-medium text-slate-300"
            >
              {isSetup ? 'PIN / Sandi Baru' : 'PIN / Sandi'}
            </label>
            <div className="relative">
              <input
                id="access-pin-input"
                type={showPin ? 'text' : 'password'}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.ACCESS_LOCK_MAX_LENGTH}
                autoFocus
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                disabled={isDisabled}
                placeholder={
                  isSetup ? 'Contoh: 4829 atau sandi rahasia' : 'Masukkan PIN atau sandi'
                }
                className="w-full px-3.5 py-2.5 pr-11 text-sm text-white placeholder:text-slate-500 bg-[#111827] border border-slate-700/90 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 transition-colors disabled:opacity-60 font-mono tracking-wider"
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                aria-label={showPin ? 'Sembunyikan PIN atau sandi' : 'Tampilkan PIN atau sandi'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors"
              >
                {showPin ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {isSetup && (
            <div className="space-y-1.5">
              <label
                htmlFor="access-pin-confirm-input"
                className="block text-xs font-medium text-slate-300"
              >
                Ulangi PIN / Sandi
              </label>
              <input
                id="access-pin-confirm-input"
                type={showPin ? 'text' : 'password'}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.ACCESS_LOCK_MAX_LENGTH}
                autoComplete="new-password"
                disabled={isDisabled}
                placeholder="Ketik ulang PIN atau sandi"
                className="w-full px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 bg-[#111827] border border-slate-700/90 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 transition-colors disabled:opacity-60 font-mono tracking-wider"
              />
              <p className="text-[11px] text-slate-500">
                Minimal {BLUEPRINT_LIMITS.ACCESS_LOCK_MIN_LENGTH} sampai{' '}
                {BLUEPRINT_LIMITS.ACCESS_LOCK_MAX_LENGTH} karakter (bisa angka PIN maupun teks).
              </p>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-xs font-medium text-rose-200 bg-rose-950/60 border border-rose-800/80 rounded-xl"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isDisabled}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-500 disabled:bg-slate-700 disabled:text-slate-400 rounded-xl transition-colors"
          >
            {isSubmitting ? (
              <span>{isSetup ? 'Menyimpan kunci...' : 'Memverifikasi...'}</span>
            ) : cooldownRemaining > 0 ? (
              <span>Tunggu {cooldownRemaining} detik...</span>
            ) : isSetup ? (
              <>
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>Simpan &amp; Buka Jurnal</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>Buka Jurnal</span>
              </>
            )}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-800/80 flex items-center justify-center gap-2 text-[11px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-teal-500/80 shrink-0" aria-hidden="true" />
          <span>
            {isSetup
              ? 'PIN disimpan dalam bentuk hash teracak, bukan teks biasa.'
              : 'Setiap tautan dibuka baru akan selalu meminta PIN / sandi.'}
          </span>
        </div>
      </main>
    </div>
  );
}
