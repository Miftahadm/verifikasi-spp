import { KeyRound, Lock, ShieldAlert, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { AuthStatusResponse } from '../types/adm.ts';

interface AdminAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (token: string) => void;
}

export function AdminAuthModal({ isOpen, onClose, onAuthenticated }: AdminAuthModalProps) {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setPasscode('');
    setConfirmPasscode('');

    let active = true;
    fetch('/api/admin/auth-status')
      .then((res) => res.json())
      .then((data: AuthStatusResponse) => {
        if (active) setAuthStatus(data);
      })
      .catch(() => {
        if (active) setErrorMsg('Gagal memeriksa status autentikasi Admin.');
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const isSetupMode = authStatus?.needsSetup === true;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (passcode.trim().length < 4) {
      setErrorMsg('Password minimal 4 karakter.');
      return;
    }

    if (isSetupMode && passcode !== confirmPasscode) {
      setErrorMsg('Konfirmasi password tidak cocok.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = isSetupMode ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = (await res.json()) as { token?: string; error?: string; needsSetup?: boolean };

      if (!res.ok || !data.token) {
        if (data.needsSetup) {
          setAuthStatus({ needsSetup: true, envPasscodeActive: false });
        }
        setErrorMsg(data.error || 'Gagal masuk ke Portal Admin.');
        return;
      }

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
              {isSetupMode ? <KeyRound className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            </div>
            <div>
              <h2 id="admin-auth-title" className="text-base font-semibold text-slate-900">
                {isSetupMode ? 'Aktivasi Password Admin' : 'Masuk Portal Admin'}
              </h2>
              <p className="text-xs text-slate-500">
                {isSetupMode
                  ? 'Tetapkan password pengelola untuk pertama kali (misal PIN/kode akses).'
                  : 'Masukkan password Admin untuk mengelola SPP dan tampilan.'}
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
            <label htmlFor="admin-passcode" className="block text-xs font-medium text-slate-700">
              {isSetupMode ? 'Buat Password Admin' : 'Password Admin'}
            </label>
            <input
              id="admin-passcode"
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              autoFocus
              required
              placeholder="Masukkan password..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 focus:outline-none"
            />
          </div>

          {isSetupMode && (
            <div>
              <label
                htmlFor="admin-passcode-confirm"
                className="block text-xs font-medium text-slate-700"
              >
                Konfirmasi Password
              </label>
              <input
                id="admin-passcode-confirm"
                type="password"
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                required
                placeholder="Ulangi password..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 focus:outline-none"
              />
            </div>
          )}

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading || authStatus === null}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white transition hover:bg-teal-800 disabled:opacity-60"
            >
              {loading ? 'Memproses...' : isSetupMode ? 'Aktifkan & Masuk' : 'Masuk Admin'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
