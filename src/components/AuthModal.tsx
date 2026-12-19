import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import type { AppUser } from '../types/account';
import { apiClient, ApiError } from '../utils/apiClient';

type AuthTab = 'login' | 'register';
type AuthMode = 'login' | 'register' | 'forgot' | 'set_google_password';
type ForgotStep = 'email' | 'code' | 'new_password';

interface AuthModalProps {
  open: boolean;
  initialTab?: AuthTab;
  googleOAuthConfigured: boolean;
  emailDeliveryConfigured?: boolean;
  onClose: () => void;
  onAuthenticated: (user: AppUser, message: string) => void;
  onRefreshBootstrap: () => Promise<AppUser | null>;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialTab = 'login',
  googleOAuthConfigured,
  emailDeliveryConfigured = true,
  onClose,
  onAuthenticated,
  onRefreshBootstrap,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialTab);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Forgot password state
  const [forgotStep, setForgotStep] = useState<ForgotStep>('email');
  const [otpCode, setOtpCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Google sign-in immediate password setup
  const [pendingGoogleUser, setPendingGoogleUser] = useState<AppUser | null>(null);

  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialTab);
      setForgotStep('email');
      setOtpCode('');
      setResetToken('');
      setNewPassword('');
      setConfirmPassword('');
      setPassword('');
      setShowPassword(false);
      setShowNewPassword(false);
      setPendingGoogleUser(null);
      setError(null);
      setInfo(null);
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
          if (user.googleLinked && user.hasPassword === false) {
            setPendingGoogleUser(user);
            setNewPassword('');
            setConfirmPassword('');
            setShowNewPassword(false);
            setInfo('Akun Google berhasil terhubung! Anda bisa langsung membuat kata sandi baru sekarang.');
            setMode('set_google_password');
          } else {
            onAuthenticated(user, `Berhasil masuk dengan Google sebagai ${user.name}`);
          }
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

  const resetMessages = () => {
    setError(null);
    setInfo(null);
  };

  const handleGoogleLogin = async () => {
    resetMessages();
    setGoogleBusy(true);
    try {
      const { url } = await apiClient.getGoogleAuthUrl();
      const popup = window.open(url, 'purrpdf_google_oauth', 'width=520,height=640,noopener=no');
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
    resetMessages();
    setBusy(true);
    try {
      if (mode === 'login') {
        const res = await apiClient.login(email.trim(), password);
        onAuthenticated(res.user, `Selamat datang kembali, ${res.user.name}!`);
      } else if (mode === 'register') {
        const res = await apiClient.register(name.trim(), email.trim(), password);
        onAuthenticated(res.user, `Akun berhasil dibuat. Selamat datang, ${res.user.name}!`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Permintaan gagal. Silakan coba lagi.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setError('Masukkan alamat email terdaftar Anda.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiClient.requestForgotPassword(trimmedEmail);
      setEmail(trimmedEmail);
      setOtpCode('');
      setForgotStep('code');
      setInfo(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengirim kode verifikasi.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setError('Masukkan kode verifikasi 6 digit.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiClient.verifyResetCode(email.trim().toLowerCase(), cleanCode);
      setResetToken(res.resetToken);
      setNewPassword('');
      setConfirmPassword('');
      setForgotStep('new_password');
      setInfo('Kode verifikasi cocok. Silakan buat kata sandi baru Anda.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Kode verifikasi tidak valid.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (newPassword.length < 6 || newPassword.length > 128) {
      setError('Kata sandi baru harus antara 6 hingga 128 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiClient.resetPassword({
        email: email.trim().toLowerCase(),
        resetToken,
        newPassword,
        confirmPassword,
      });
      setMode('login');
      setForgotStep('email');
      setOtpCode('');
      setResetToken('');
      setPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setInfo(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui kata sandi.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSetupPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (newPassword.length < 6 || newPassword.length > 128) {
      setError('Kata sandi baru harus antara 6 hingga 128 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiClient.setupGooglePassword({ newPassword, confirmPassword });
      const updatedUser = res.user || pendingGoogleUser;
      if (updatedUser) {
        onAuthenticated(updatedUser, res.message);
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan kata sandi baru.');
    } finally {
      setBusy(false);
    }
  };

  const headerTitle =
    mode === 'login'
      ? 'Masuk ke Akun'
      : mode === 'register'
        ? 'Buat Akun Baru'
        : mode === 'forgot'
          ? 'Reset Kata Sandi'
          : 'Buat Kata Sandi Akun';

  const headerSubtitle =
    mode === 'forgot'
      ? 'Verifikasi lewat email Anda & email server verifikasi sebelum mengganti kata sandi.'
      : mode === 'set_google_password'
        ? `Anda masuk sebagai ${pendingGoogleUser?.email || 'akun Google'}. Atur kata sandi untuk login via email.`
        : 'Simpan PDF ke Cloud, aktifkan Paket Premium, dan kelola dokumen Anda.';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy && !googleBusy && mode !== 'set_google_password') {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0 pr-2">
            <h2 id="auth-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
              {headerTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{headerSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (mode === 'set_google_password' && pendingGoogleUser) {
                onAuthenticated(pendingGoogleUser, `Berhasil masuk dengan Google sebagai ${pendingGoogleUser.name}`);
              } else {
                onClose();
              }
            }}
            aria-label="Tutup dialog"
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs (only for login / register) */}
        {(mode === 'login' || mode === 'register') && (
          <div className="px-6 pt-4">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  resetMessages();
                }}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  resetMessages();
                }}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Daftar
              </button>
            </div>
          </div>
        )}

        <div className="p-6 space-y-4">
          {/* Google OAuth Button for Login / Register */}
          {(mode === 'login' || mode === 'register') && (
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
                  Login Google belum diaktifkan pada server. Silakan masuk menggunakan email.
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

          {/* LOGIN / REGISTER FORM */}
          {(mode === 'login' || mode === 'register') && (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              {mode === 'register' && (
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
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Kata Sandi
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setForgotStep('email');
                        resetMessages();
                      }}
                      className="text-[11px] font-semibold text-foxit-600 dark:text-foxit-400 hover:underline"
                    >
                      Lupa kata sandi?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40 focus:border-foxit-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || googleBusy}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mode === 'login' ? 'Masuk' : 'Daftar Akun Gratis'}</span>
              </button>
            </form>
          )}

          {/* FORGOT PASSWORD 3-STEP FLOW */}
          {mode === 'forgot' && (
            <div className="space-y-4">
              {/* Step Indicator */}
              <div className="grid grid-cols-3 gap-1.5 text-[11px] font-semibold">
                {[
                  { id: 'email', label: '1. Email' },
                  { id: 'code', label: '2. Verifikasi' },
                  { id: 'new_password', label: '3. Sandi Baru' },
                ].map((s, idx) => {
                  const activeIndex = forgotStep === 'email' ? 0 : forgotStep === 'code' ? 1 : 2;
                  const active = idx <= activeIndex;
                  return (
                    <div
                      key={s.id}
                      className={`py-1.5 px-2 rounded-lg text-center border ${
                        active
                          ? 'bg-foxit-50 dark:bg-foxit-500/15 border-foxit-200 dark:border-foxit-500/40 text-foxit-700 dark:text-foxit-300'
                          : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-400'
                      }`}
                    >
                      {s.label}
                    </div>
                  );
                })}
              </div>

              {!emailDeliveryConfigured && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-800 dark:text-amber-200">
                  Pengiriman email verifikasi belum aktif di server. Atur <span className="font-mono font-semibold">RESEND_API_KEY</span>, <span className="font-mono font-semibold">MAIL_FROM</span>, dan <span className="font-mono font-semibold">SERVER_VERIFY_EMAIL</span> pada secrets server.
                </div>
              )}

              {forgotStep === 'email' && (
                <form onSubmit={(e) => void handleForgotRequestCode(e)} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Email Akun Terdaftar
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
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                      Kode verifikasi dikirim ke email Anda dan notifikasi dikirim ke email server verifikasi (balas langsung ke email Anda).
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Kirim Kode Verifikasi</span>
                  </button>
                </form>
              )}

              {forgotStep === 'code' && (
                <form onSubmit={(e) => void handleForgotVerifyCode(e)} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Kode Verifikasi 6 Digit
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="000000"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl text-sm font-mono tracking-[0.35em] text-center bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40 focus:border-foxit-500"
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                      Periksa kotak masuk / spam pada <span className="font-semibold text-slate-700 dark:text-slate-300">{email}</span>.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Verifikasi Kode</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setForgotStep('email');
                      resetMessages();
                    }}
                    className="w-full text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Kirim ulang atau ganti email
                  </button>
                </form>
              )}

              {forgotStep === 'new_password' && (
                <form onSubmit={(e) => void handleForgotResetPassword(e)} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Kata Sandi Baru
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        maxLength={128}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className="w-full pl-9 pr-10 py-2.5 rounded-xl text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40 focus:border-foxit-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        {showNewPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Verifikasi Kata Sandi Baru
                    </label>
                    <div className="relative">
                      <ShieldCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        maxLength={128}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Ulangi kata sandi baru"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40 focus:border-foxit-500"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Simpan Kata Sandi Baru</span>
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setForgotStep('email');
                  resetMessages();
                }}
                className="w-full flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali ke Halaman Masuk</span>
              </button>
            </div>
          )}

          {/* POST-GOOGLE-OAUTH IMMEDIATE NEW PASSWORD SETUP */}
          {mode === 'set_google_password' && (
            <form onSubmit={(e) => void handleGoogleSetupPassword(e)} className="space-y-3.5">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
                Akun Anda sudah terverifikasi lewat Google. Anda dapat langsung menambahkan kata sandi baru agar nanti bisa login menggunakan email &amp; kata sandi juga.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Kata Sandi Baru
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    maxLength={128}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40 focus:border-foxit-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showNewPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Verifikasi Kata Sandi Baru
                </label>
                <div className="relative">
                  <ShieldCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi kata sandi baru"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40 focus:border-foxit-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Simpan Kata Sandi &amp; Lanjutkan</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (pendingGoogleUser) {
                    onAuthenticated(pendingGoogleUser, `Berhasil masuk dengan Google sebagai ${pendingGoogleUser.name}`);
                  } else {
                    onClose();
                  }
                }}
                className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Lewati untuk sekarang
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
