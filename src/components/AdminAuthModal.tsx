import { Lock, ShieldAlert, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';

const LOCKOUT_MESSAGE = "Mohon ma'af, ini hanya untuk Admin. Terima kasih";

// Persist lockout UI state in memory so closing & reopening the modal doesn't hide it
let cachedLockedUntil = 0;

interface AdminAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (token: string) => void;
}

export function AdminAuthModal({ isOpen, onClose, onAuthenticated }: AdminAuthModalProps) {
  const [passcode, setPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<number>(() => cachedLockedUntil);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);

  const isLocked = lockedUntil > Date.now();

  useEffect(() => {
    if (!isOpen) return;
    setPasscode('');

    if (cachedLockedUntil > Date.now()) {
      setLockedUntil(cachedLockedUntil);
      setRemainingAttempts(0);
      setErrorMsg(LOCKOUT_MESSAGE);
    } else {
      setLockedUntil(0);
      setErrorMsg(null);
    }

    let cancelled = false;
    fetch('/api/admin/auth-status')
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            loginLocked?: boolean;
            remainingAttempts?: number;
            retryAfterSeconds?: number;
            lockoutMessage?: string;
          } | null
        ) => {
          if (cancelled || !data) return;
          if (data.loginLocked && data.retryAfterSeconds && data.retryAfterSeconds > 0) {
            const until = Date.now() + data.retryAfterSeconds * 1000;
            cachedLockedUntil = until;
            setLockedUntil(until);
            setRemainingAttempts(0);
            setErrorMsg(data.lockoutMessage || LOCKOUT_MESSAGE);
          } else if (typeof data.remainingAttempts === 'number') {
            cachedLockedUntil = 0;
            setLockedUntil(0);
            setRemainingAttempts(data.remainingAttempts);
          }
        }
      )
      .catch(() => {
        // Ignore transient network check errors
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (lockedUntil <= Date.now()) return;
    const ms = Math.max(500, lockedUntil - Date.now() + 50);
    const timer = window.setTimeout(() => {
      cachedLockedUntil = 0;
      setLockedUntil(0);
      setRemainingAttempts(2);
      setErrorMsg(null);
    }, ms);
    return () => window.clearTimeout(timer);
  }, [lockedUntil]);

  if (!isOpen) {
    return null;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (lockedUntil > Date.now()) {
      setErrorMsg(LOCKOUT_MESSAGE);
      return;
    }

    setErrorMsg(null);

    if (passcode.trim().length < 4) {
      setErrorMsg('Password minimal 4 karakter.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = (await res.json()) as {
        token?: string;
        error?: string;
        locked?: boolean;
        remainingAttempts?: number;
        retryAfterSeconds?: number;
      };

      if (!res.ok || !data.token) {
        if (data.locked || res.status === 429) {
          const retryMs = Math.max(1, data.retryAfterSeconds ?? 600) * 1000;
          const until = Date.now() + retryMs;
          cachedLockedUntil = until;
          setLockedUntil(until);
          setRemainingAttempts(0);
          setPasscode('');
          setErrorMsg(data.error || LOCKOUT_MESSAGE);
          return;
        }
        if (typeof data.remainingAttempts === 'number') {
          setRemainingAttempts(data.remainingAttempts);
        }
        setErrorMsg(data.error || 'Gagal masuk ke Portal Admin.');
        return;
      }

      cachedLockedUntil = 0;
      setLockedUntil(0);
      setRemainingAttempts(null);
      onAuthenticated(data.token);
      onClose();
    } catch {
      setErrorMsg('Kesalahan jaringan saat memverifikasi akses Admin.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-auth-title"
    >
      <div className="animate-fade-up w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h2 id="admin-auth-title" className="text-base font-semibold text-slate-900">
                Masuk Portal Admin
              </h2>
              <p className="text-xs text-slate-500">
                Masukkan password Admin untuk mengelola SPP dan tampilan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog login"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="admin-passcode" className="block text-xs font-medium text-slate-700">
                Password Admin
              </label>
              {remainingAttempts !== null && !isLocked && (
                <span className="text-[11px] font-medium text-slate-500">
                  Sisa percobaan: {remainingAttempts}x
                </span>
              )}
            </div>
            <input
              id="admin-passcode"
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              autoFocus={!isLocked}
              disabled={isLocked || loading}
              required
              autoComplete="current-password"
              placeholder={isLocked ? 'Akses dibatasi sementara' : 'Masukkan password...'}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                isLocked
                  ? 'border-amber-300 bg-amber-50 font-semibold text-amber-900'
                  : 'border-rose-200 bg-rose-50 text-rose-700'
              }`}
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {isLocked ? 'Tutup' : 'Batal'}
            </button>
            <button
              type="submit"
              disabled={loading || isLocked}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLocked ? 'Akses Dibatasi' : loading ? 'Memproses...' : 'Masuk Admin'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
