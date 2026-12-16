import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, Loader2, Lock, Mail, ShieldCheck, User, X } from 'lucide-react';
import type { AppUser } from '../types/account';
import { apiClient, ApiError } from '../utils/apiClient';

type AuthTab = 'login' | 'register' | 'admin';

interface AuthModalProps {
  open: boolean;
  initialTab?: AuthTab;
  currentUser: AppUser | null;
  googleOAuthConfigured: boolean;
  hasAdmin: boolean;
  adminPasscodeConfigured: boolean;
  onClose: () => void;
  onAuthenticated: (user: AppUser, message: string) => void;
  onRefreshBootstrap: () => Promise<AppUser | null>;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialTab = 'login',
  currentUser,
  googleOAuthConfigured,
  hasAdmin,
  adminPasscodeConfigured,
  onClose,
  onAuthenticated,
  onRefreshBootstrap,
}) => {
  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError(null);
      setInfo(null);
      setPassword('');
      setPasscode('');
    }
  }, [open, initialTab]);

  // Listen for Google OAuth callback postMessage strictly from same origin
  useEffect(() => {
    if (!open) return;
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; error?: string } | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        setGoogleBusy(false);
        setError(null);
        const user = await onRefreshBootstrap();
        if (user) {
          onAuthenticated(user, `Berhasil masuk dengan Google sebagai ${user.name}`);
        } else {
          onClose();
        }
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        setGoogleBusy(false);
        setError(data.error || 'Autentikasi Google gagal. Silakan coba lagi.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [open, onRefreshBootstrap, onAuthenticated, onClose]);

  if (!open) return null;

  const handleGoogleLogin = async () => {
    setError(null);
    setInfo(null);
    setGoogleBusy(true);
    try {
      const { url } = await apiClient.getGoogleAuthUrl();
      const popup = window.open(url, 'pdf_studio_google_oauth', 'width=520,height=640,noopener=no');
      if (!popup) {
        window.location.assign(url);
        return;
      }
      const timer = window.setInterval(() => {
        if (popup.closed) {
          window.clearInterval(timer);
          setGoogleBusy(false);
        }
      }, 600);
    } catch (err) {
      setGoogleBusy(false);
      setError(err instanceof ApiError ? err.message : 'Gagal memulai login Google.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (tab === 'login') {
        const res = await apiClient.login(email.trim(), password);
        onAuthenticated(res.user, `Selamat datang kembali, ${res.user.name}!`);
      } else if (tab === 'register') {
        const res = await apiClient.register(name.trim(), email.trim(), password);
        onAuthenticated(res.user, `Akun berhasil dibuat. Selamat datang, ${res.user.name}!`);
      } else {
        const res = await apiClient.claimAdmin({
          email: currentUser ? undefined : email.trim(),
          name: currentUser ? undefined : name.trim() || 'Admin Studio',
          password: currentUser ? undefined : password,
          passcode: passcode.trim() || undefined,
        });
        if (res.user) {
          onAuthenticated(res.user, 'Akses Admin berhasil diaktifkan.');
        } else {
          setInfo('Status Admin diperbarui.');
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Permintaan gagal. Silakan coba lagi.');
    } finally {
      setBusy(false);
    }
  };

  const showAdminTab = !hasAdmin || adminPasscodeConfigured;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 id="auth-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
              {tab === 'login' ? 'Masuk ke Akun' : tab === 'register' ? 'Buat Akun Baru' : 'Akses Administrator'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Simpan PDF ke Cloud, aktifkan Paket Premium, dan kelola dokumen Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-6 pt-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'login'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'register'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Daftar
            </button>
            {showAdminTab && (
              <button
                type="button"
                onClick={() => {
                  setTab('admin');
                  setError(null);
                }}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  tab === 'admin'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Admin
              </button>
            )}
          </div>
        </div>

        <div className="p-6 space-y-4">
          {/* Google OAuth Button for Login / Register */}
          {tab !== 'admin' && (
            <>
              <button
                type="button"
                disabled={googleBusy || busy}
                onClick={() => void handleGoogleLogin()}
                className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {googleBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin text-foxit-500" />
                ) : (
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                    />
                  </svg>
                )}
                <span>{googleBusy ? 'Menghubungkan ke Google...' : 'Lanjutkan dengan Google'}</span>
              </button>
              {!googleOAuthConfigured && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                  Google Login aktif otomatis saat variabel GOOGLE_CLIENT_ID &amp; GOOGLE_CLIENT_SECRET terpasang di Worker.
                </p>
              )}

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-[11px] text-slate-400 font-medium">atau dengan email</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>
            </>
          )}

          {/* Error & Info alerts */}
          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          {info && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{info}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            {tab === 'admin' && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                  <ShieldCheck className="w-4 h-4 text-foxit-500" />
                  <span>{currentUser ? 'Tingkatkan Akun Saat Ini ke Admin' : 'Aktivasi / Klaim Akun Admin'}</span>
                </div>
                <p className="leading-relaxed">
                  {adminPasscodeConfigured
                    ? 'Masukkan kode sandi ADMIN_PASSCODE yang tersimpan di Cloudflare Secrets.'
                    : 'Belum ada Admin terdaftar. Buat akun Admin pertama untuk mengelola fitur Free/Premium dan Voucher.'}
                </p>
              </div>
            )}

            {tab === 'admin' && adminPasscodeConfigured && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Admin Passcode
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Masukkan ADMIN_PASSCODE"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40 focus:border-foxit-500"
                  />
                </div>
              </div>
            )}

            {(tab === 'register' || (tab === 'admin' && !currentUser)) && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nama Lengkap
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nama Anda"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40 focus:border-foxit-500"
                  />
                </div>
              </div>
            )}

            {(tab !== 'admin' || !currentUser) && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@email.com"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40 focus:border-foxit-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40 focus:border-foxit-500"
                    />
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={busy || googleBusy}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {tab === 'login'
                  ? 'Masuk'
                  : tab === 'register'
                    ? 'Daftar Akun Gratis'
                    : currentUser
                      ? 'Aktifkan Akses Admin'
                      : 'Klaim & Masuk Admin'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
