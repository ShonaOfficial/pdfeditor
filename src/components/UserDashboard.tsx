import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileClock,
  FileText,
  FolderOpen,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Moon,
  QrCode,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Sun,
  Ticket,
  Trash2,
} from 'lucide-react';
import { ShareQrModal } from './ShareQrModal';
import type {
  AppUser,
  CloudPdfFile,
  CloudSessionItem,
  FeatureFlag,
  PlanPackage,
  PlanSettings,
  SiteBranding,
  VoucherPreview,
  VoucherRedemption,
} from '../types/account';
import {
  apiClient,
  ApiError,
  calculatePackageSavings,
  formatBytes,
  formatDateId,
  formatIdr,
  getBaseReferencePackage,
} from '../utils/apiClient';

type DashboardTab = 'files' | 'sessions' | 'plan' | 'vouchers' | 'security';

interface UserDashboardProps {
  user: AppUser | null;
  authLoading?: boolean;
  features: FeatureFlag[];
  planSettings: PlanSettings;
  planPackages: PlanPackage[];
  branding: SiteBranding;
  emailDeliveryConfigured?: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onNavigateEditor: () => void;
  onNavigateAdmin: () => void;
  onOpenLogin: () => void;
  onOpenPremiumModal: () => void;
  onOpenCloudSave: () => void;
  onOpenCloudSessionModal: () => void;
  onOpenCloudFileInEditor: (file: CloudPdfFile) => Promise<void>;
  onRestoreCloudSession: (session: CloudSessionItem) => Promise<void>;
  onUserUpdated: (user: AppUser, message: string) => void;
  onLogout: () => Promise<void>;
  onToast: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const UserDashboard: React.FC<UserDashboardProps> = ({
  user,
  authLoading = false,
  features,
  planSettings,
  planPackages,
  branding,
  emailDeliveryConfigured = true,
  darkMode,
  onToggleDarkMode,
  onNavigateEditor,
  onNavigateAdmin,
  onOpenLogin,
  onOpenPremiumModal,
  onOpenCloudSave,
  onOpenCloudSessionModal,
  onOpenCloudFileInEditor,
  onRestoreCloudSession,
  onUserUpdated,
  onLogout,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<DashboardTab>('files');
  const [files, setFiles] = useState<CloudPdfFile[]>([]);
  const [sessions, setSessions] = useState<CloudSessionItem[]>([]);
  const [redemptions, setRedemptions] = useState<VoucherRedemption[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [loadingRedemptions, setLoadingRedemptions] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'public' | 'private'>('all');
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [busySessionId, setBusySessionId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);
  const [shareQrFile, setShareQrFile] = useState<CloudPdfFile | null>(null);

  // Voucher redeem form inside dashboard
  const [voucherCode, setVoucherCode] = useState('');
  const [voucherPreview, setVoucherPreview] = useState<VoucherPreview | null>(null);
  const [voucherBusy, setVoucherBusy] = useState(false);
  const [voucherError, setVoucherError] = useState<string | null>(null);

  // Security & Password settings state
  const [pwdStep, setPwdStep] = useState<'verify_email' | 'verify_code' | 'new_password'>('verify_email');
  const [oldEmailInput, setOldEmailInput] = useState('');
  const [pwdOtpCode, setPwdOtpCode] = useState('');
  const [pwdChangeToken, setPwdChangeToken] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmNewPwd, setConfirmNewPwd] = useState('');
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdInfo, setPwdInfo] = useState<string | null>(null);

  // Google account first-time password setup
  const [googleNewPwd, setGoogleNewPwd] = useState('');
  const [googleConfirmPwd, setGoogleConfirmPwd] = useState('');
  const [showGooglePwd, setShowGooglePwd] = useState(false);
  const [googlePwdBusy, setGooglePwdBusy] = useState(false);

  const loadFiles = useCallback(async () => {
    if (!user) return;
    setLoadingFiles(true);
    setError(null);
    try {
      const res = await apiClient.listMyFiles();
      setFiles(res.files || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat daftar dokumen Cloud.');
    } finally {
      setLoadingFiles(false);
    }
  }, [user]);

  const loadSessions = useCallback(async () => {
    if (!user) return;
    setLoadingSessions(true);
    try {
      const res = await apiClient.listCloudSessions();
      setSessions(res.sessions || []);
    } catch {
      // Keep quiet if unavailable
    } finally {
      setLoadingSessions(false);
    }
  }, [user]);

  const loadRedemptions = useCallback(async () => {
    if (!user) return;
    setLoadingRedemptions(true);
    try {
      const res = await apiClient.getMyRedemptions();
      setRedemptions(res.redemptions || []);
    } catch {
      // Keep quiet if unavailable
    } finally {
      setLoadingRedemptions(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      void loadFiles();
      void loadSessions();
      void loadRedemptions();
    } else {
      setFiles([]);
      setSessions([]);
      setRedemptions([]);
    }
  }, [user, loadFiles, loadSessions, loadRedemptions]);

  const isPremium = user?.plan === 'premium' || user?.role === 'admin';
  const maxFiles = isPremium ? planSettings.premiumMaxFiles : planSettings.freeMaxFiles;
  const maxFileMb = isPremium ? planSettings.premiumMaxFileMb : planSettings.freeMaxFileMb;

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return files.filter((f) => {
      if (visibilityFilter === 'public' && !f.isPublic) return false;
      if (visibilityFilter === 'private' && f.isPublic) return false;
      if (!q) return true;
      return f.title.toLowerCase().includes(q) || f.fileName.toLowerCase().includes(q);
    });
  }, [files, searchQuery, visibilityFilter]);

  const totalViews = useMemo(() => files.reduce((s, f) => s + f.shareViews, 0), [files]);
  const sharedCount = useMemo(() => files.filter((f) => f.isPublic).length, [files]);

  const handleTogglePublic = async (file: CloudPdfFile) => {
    setBusyFileId(file.id);
    try {
      const res = await apiClient.updateCloudFile(file.id, { isPublic: !file.isPublic });
      setFiles((prev) => prev.map((x) => (x.id === file.id ? res.file : x)));
      onToast(
        res.file.isPublic ? 'Tautan berbagi publik diaktifkan.' : 'Dokumen diubah menjadi privat.',
        'success'
      );
    } catch (err) {
      if (err instanceof ApiError && err.requiresPremium) {
        onOpenPremiumModal();
      }
      onToast(err instanceof ApiError ? err.message : 'Gagal memperbarui status berbagi.', 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleToggleDownload = async (file: CloudPdfFile) => {
    setBusyFileId(file.id);
    try {
      const res = await apiClient.updateCloudFile(file.id, { allowDownload: !file.allowDownload });
      setFiles((prev) => prev.map((x) => (x.id === file.id ? res.file : x)));
      onToast(
        res.file.allowDownload ? 'Izin unduh publik diaktifkan.' : 'Izin unduh publik dinonaktifkan.',
        'info'
      );
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal mengubah izin unduh.', 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleCopyShareLink = async (file: CloudPdfFile) => {
    const url = `${window.location.origin}/share/${file.shareToken}`;
    try {
      await navigator.clipboard.writeText(url);
      onToast('Tautan berbagi berhasil disalin ke clipboard.', 'success');
    } catch {
      onToast(url, 'info');
    }
  };

  const handleOpenShareQr = async (file: CloudPdfFile) => {
    if (file.isPublic) {
      setShareQrFile(file);
      return;
    }
    setBusyFileId(file.id);
    try {
      const res = await apiClient.updateCloudFile(file.id, { isPublic: true });
      setFiles((prev) => prev.map((x) => (x.id === file.id ? res.file : x)));
      setShareQrFile(res.file);
      onToast('Tautan publik & QR Code diaktifkan.', 'success');
    } catch (err) {
      if (err instanceof ApiError && err.requiresPremium) {
        onOpenPremiumModal();
      }
      onToast(err instanceof ApiError ? err.message : 'Gagal mengaktifkan tautan berbagi.', 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    setBusyFileId(fileId);
    try {
      await apiClient.deleteCloudFile(fileId);
      setFiles((prev) => prev.filter((x) => x.id !== fileId));
      setConfirmDeleteId(null);
      onToast('Dokumen dihapus dari Cloud.', 'success');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal menghapus dokumen.', 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleOpenInEditor = async (file: CloudPdfFile) => {
    setBusyFileId(file.id);
    try {
      await onOpenCloudFileInEditor(file);
    } finally {
      setBusyFileId(null);
    }
  };

  const handleRestoreSessionItem = async (session: CloudSessionItem) => {
    setBusySessionId(session.id);
    try {
      await onRestoreCloudSession(session);
    } finally {
      setBusySessionId(null);
    }
  };

  const handleDeleteSessionItem = async (sessionId: string) => {
    setBusySessionId(sessionId);
    try {
      await apiClient.deleteCloudSession(sessionId);
      setSessions((prev) => prev.filter((x) => x.id !== sessionId));
      setConfirmDeleteSessionId(null);
      onToast('Sesi Cloud dihapus.', 'success');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal menghapus sesi Cloud.', 'error');
    } finally {
      setBusySessionId(null);
    }
  };

  const handlePreviewVoucher = async () => {
    const code = voucherCode.trim().toUpperCase();
    if (!code) {
      setVoucherError('Masukkan kode voucher terlebih dahulu.');
      return;
    }
    setVoucherBusy(true);
    setVoucherError(null);
    try {
      const res = await apiClient.previewVoucher(code);
      setVoucherCode(code);
      setVoucherPreview(res);
    } catch (err) {
      setVoucherPreview(null);
      setVoucherError(err instanceof ApiError ? err.message : 'Kode voucher tidak valid.');
    } finally {
      setVoucherBusy(false);
    }
  };

  const handleRedeemVoucher = async () => {
    const code = voucherCode.trim().toUpperCase();
    if (!code) {
      setVoucherError('Masukkan kode voucher terlebih dahulu.');
      return;
    }
    setVoucherBusy(true);
    setVoucherError(null);
    try {
      const res = await apiClient.redeemVoucher(code);
      setVoucherCode('');
      setVoucherPreview(null);
      onUserUpdated(res.user, res.message);
      void loadRedemptions();
    } catch (err) {
      setVoucherError(err instanceof ApiError ? err.message : 'Gagal menukarkan voucher.');
    } finally {
      setVoucherBusy(false);
    }
  };

  if (authLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Memuat dashboard akun"
        className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col"
      >
        <header className="h-14 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl skeleton-shimmer" />
            <div className="w-32 h-4 rounded-full skeleton-shimmer" />
          </div>
          <div className="flex items-center gap-2">
            <div className="w-24 h-8 rounded-xl skeleton-shimmer" />
            <div className="w-28 h-8 rounded-xl skeleton-shimmer" />
            <div className="w-8 h-8 rounded-xl skeleton-shimmer" />
          </div>
        </header>
        <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="h-24 rounded-2xl skeleton-shimmer" />
            <div className="h-24 rounded-2xl skeleton-shimmer" />
            <div className="h-24 rounded-2xl skeleton-shimmer" />
          </div>
          <div className="flex items-center gap-2">
            <div className="w-28 h-9 rounded-xl skeleton-shimmer" />
            <div className="w-28 h-9 rounded-xl skeleton-shimmer" />
            <div className="w-28 h-9 rounded-xl skeleton-shimmer" />
          </div>
          <div className="h-64 rounded-2xl skeleton-shimmer" />
        </main>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
        <header className="h-14 px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onNavigateEditor}
            className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 text-slate-500" />
            <span>{branding.siteName}</span>
          </button>
          <button
            type="button"
            onClick={onOpenLogin}
            className="px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold whitespace-nowrap"
          >
            Masuk / Daftar
          </button>
        </header>
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-foxit-500/12 text-foxit-600 dark:text-foxit-400 flex items-center justify-center mx-auto">
              <FileText className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold">Dashboard Akun &amp; Cloud PDF</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Masuk dengan email atau akun Google untuk menyimpan dokumen PDF ke Cloud, membagikan tautan, dan mengaktifkan paket Premium atau voucher.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={onOpenLogin}
                className="px-5 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold"
              >
                Masuk Sekarang
              </button>
              <button
                type="button"
                onClick={onNavigateEditor}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Kembali ke Editor
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const navItems: Array<{ id: DashboardTab; label: string; icon: React.ReactNode }> = [
    { id: 'files', label: 'Dokumen Cloud', icon: <FolderOpen className="w-4 h-4" /> },
    { id: 'sessions', label: 'Sesi Cloud', icon: <FileClock className="w-4 h-4" /> },
    { id: 'plan', label: 'Paket & Fitur', icon: <Crown className="w-4 h-4" /> },
    { id: 'vouchers', label: 'Voucher & Riwayat', icon: <Ticket className="w-4 h-4" /> },
    { id: 'security', label: 'Keamanan & Password', icon: <KeyRound className="w-4 h-4" /> },
  ];

  const activeTabLabel = navItems.find((n) => n.id === activeTab)?.label || 'Dashboard';

  return (
    <div className="h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Left Sidebar Navigation */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
        <div className="h-14 px-5 flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800">
          {branding.logoUrl ? (
            <img
              src={branding.logoUrl}
              alt={branding.siteName}
              className="w-8 h-8 rounded-xl object-contain bg-white border border-slate-200/80 dark:border-slate-700/80 p-0.5 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-xl bg-foxit-500 text-white flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
          )}
          <span className="font-extrabold text-sm tracking-tight whitespace-nowrap truncate">
            {branding.siteName}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-foxit-50 dark:bg-foxit-500/15 text-foxit-700 dark:text-foxit-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="my-3 border-t border-slate-200 dark:border-slate-800" />

          <button
            type="button"
            onClick={onNavigateEditor}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke Editor PDF</span>
          </button>

          {user.role === 'admin' && (
            <button
              type="button"
              onClick={onNavigateAdmin}
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Shield className="w-4 h-4 text-foxit-500" />
              <span>Buka Panel Admin</span>
            </button>
          )}
        </nav>

        {/* Account Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{user.name}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.email}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Paket {isPremium ? 'Premium' : 'Free'} · {user.role === 'admin' ? 'Admin' : 'Pengguna'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Bar */}
        <header className="h-14 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2 min-w-0 text-xs sm:text-sm">
            <button
              type="button"
              onClick={onNavigateEditor}
              className="md:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              title="Kembali ke Editor"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="text-slate-400 hidden sm:inline">Dashboard</span>
            <span className="text-slate-400 hidden sm:inline">/</span>
            <h1 className="font-bold text-slate-900 dark:text-white truncate">{activeTabLabel}</h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenCloudSave}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>Simpan PDF Aktif</span>
            </button>
            {user.role === 'admin' && (
              <button
                type="button"
                onClick={onNavigateAdmin}
                className="md:hidden px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold whitespace-nowrap"
              >
                Admin
              </button>
            )}
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label="Ubah tema"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Mobile Tab Strip */}
        <div className="md:hidden px-4 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                activeTab === item.id
                  ? 'bg-foxit-500 text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Scrollable Body */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-6">
          {/* KPI Summary Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400">Dokumen Cloud</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {files.length} <span className="text-sm font-normal text-slate-400">/ {maxFiles}</span>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                Maks. {maxFileMb} MB per file
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400">Status Paket</p>
              <p className="text-2xl font-bold mt-1 text-slate-900 dark:text-white">
                {isPremium ? 'Premium' : 'Free'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {isPremium
                  ? user.planExpiresAt
                    ? `Aktif s/d ${formatDateId(user.planExpiresAt)}`
                    : 'Permanen (Tanpa Batas Waktu)'
                  : 'Upgrade atau tukar kode voucher'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400">Tautan Publik</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {sharedCount}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Dari {files.length} dokumen tersimpan
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Tayangan Share</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {totalViews}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Kunjungan halaman /share
              </p>
            </div>
          </section>

          {/* TAB 1: CLOUD FILES */}
          {activeTab === 'files' && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari judul atau nama file PDF..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-foxit-500/40"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                    {(['all', 'public', 'private'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setVisibilityFilter(f)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          visibilityFilter === f
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {f === 'all' ? 'Semua' : f === 'public' ? 'Publik' : 'Privat'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadFiles()}
                    title="Muat ulang"
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingFiles ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {error && (
                <div className="m-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-center gap-2 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {loadingFiles && files.length === 0 ? (
                <div className="p-6 space-y-3">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
                  ))}
                </div>
              ) : filteredFiles.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <FileText className="w-8 h-8 text-slate-400 mx-auto" />
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {files.length === 0 ? 'Belum ada dokumen PDF di Cloud' : 'Tidak ada dokumen yang cocok'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Simpan hasil edit PDF Anda ke Cloud agar mudah diakses dari perangkat mana saja dan dibagikan lewat tautan.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenCloudSave}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    <span>Simpan Dokumen Aktif</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                        <th className="py-3 px-4">Dokumen</th>
                        <th className="py-3 px-3 text-right">Halaman</th>
                        <th className="py-3 px-3 text-right">Ukuran</th>
                        <th className="py-3 px-3">Visibilitas</th>
                        <th className="py-3 px-3 text-right">Dilihat</th>
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                      {filteredFiles.map((file) => {
                        const busy = busyFileId === file.id;
                        return (
                          <tr
                            key={file.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3 min-w-0">
                                {file.thumbnailDataUrl ? (
                                  <img
                                    src={file.thumbnailDataUrl}
                                    alt={file.title}
                                    referrerPolicy="no-referrer"
                                    className="w-9 h-11 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white"
                                  />
                                ) : (
                                  <div className="w-9 h-11 rounded bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                                    <FileText className="w-4 h-4" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <p className="font-semibold text-slate-900 dark:text-white truncate max-w-[220px]">
                                      {file.title}
                                    </p>
                                    {file.hasEditableSession && (
                                      <span
                                        title="Menyimpan struktur teks & anotasi sehingga bisa diedit kembali"
                                        className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-[9px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0"
                                      >
                                        Siap Edit
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                                    {file.fileName} · Diperbarui {formatDateId(file.updatedAt)}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {file.pageCount}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {formatBytes(file.sizeBytes)}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="flex items-center gap-2 text-xs">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleTogglePublic(file)}
                                  className={`font-semibold hover:underline flex items-center gap-1 ${
                                    file.isPublic
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {file.isPublic ? <Globe className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                                  <span>{file.isPublic ? 'Publik' : 'Privat'}</span>
                                </button>
                                {file.isPublic && (
                                  <>
                                    <span className="text-slate-300 dark:text-slate-700">·</span>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleToggleDownload(file)}
                                      className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:underline"
                                    >
                                      {file.allowDownload ? 'Unduh: Ya' : 'Unduh: Tidak'}
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {file.shareViews}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleOpenInEditor(file)}
                                  className="px-2.5 py-1.5 rounded-lg bg-foxit-50 dark:bg-foxit-500/15 text-foxit-700 dark:text-foxit-300 hover:bg-foxit-100 dark:hover:bg-foxit-500/25 font-semibold transition-colors disabled:opacity-50"
                                >
                                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Edit'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleOpenShareQr(file)}
                                  title={file.isPublic ? 'Bagikan Link & QR Code' : 'Aktifkan Link Publik & QR Code'}
                                  className={`p-1.5 rounded-lg border transition-colors disabled:opacity-50 ${
                                    file.isPublic
                                      ? 'border-foxit-300 dark:border-foxit-500/40 bg-foxit-50 dark:bg-foxit-500/15 text-foxit-700 dark:text-foxit-300 hover:bg-foxit-100 dark:hover:bg-foxit-500/25'
                                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  <QrCode className="w-3.5 h-3.5" />
                                </button>
                                {file.isPublic && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => void handleCopyShareLink(file)}
                                      title="Salin tautan berbagi"
                                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    <a
                                      href={`/share/${file.shareToken}`}
                                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                                      title="Buka halaman berbagi"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                    <a
                                      href={`/api/share/${file.shareToken}/download`}
                                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                                      title="Unduh PDF"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                    </a>
                                  </>
                                )}
                                {confirmDeleteId === file.id ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleDeleteFile(file.id)}
                                    className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white font-semibold"
                                  >
                                    Hapus?
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setConfirmDeleteId(file.id)}
                                    title="Hapus dokumen"
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* TAB 1b: CLOUD SESSIONS */}
          {activeTab === 'sessions' && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Sesi Kerja Cloud ({sessions.length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Simpan seluruh tab editor, teks, stempel, tanda tangan &amp; anotasi agar bisa dilanjutkan kapan saja.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenCloudSessionModal}
                    className="px-3.5 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    <span>Simpan Sesi Aktif</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void loadSessions()}
                    title="Muat ulang"
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingSessions ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {loadingSessions && sessions.length === 0 ? (
                <div className="p-6 space-y-3">
                  {[1, 2].map((n) => (
                    <div key={n} className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
                  ))}
                </div>
              ) : sessions.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <FileClock className="w-8 h-8 text-slate-400 mx-auto" />
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      Belum ada Sesi Kerja Cloud
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Gunakan tombol Simpan Sesi Cloud di editor untuk mencadangkan seluruh tab &amp; progres edit Anda ke Cloud.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenCloudSessionModal}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    <span>Simpan Sesi Sekarang</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                        <th className="py-3 px-4">Nama Sesi</th>
                        <th className="py-3 px-3 text-right">Tab</th>
                        <th className="py-3 px-3 text-right">Total Hal</th>
                        <th className="py-3 px-3 text-right">Ukuran</th>
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                      {sessions.map((ses) => {
                        const busy = busySessionId === ses.id;
                        return (
                          <tr
                            key={ses.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3 min-w-0">
                                {ses.thumbnailDataUrl ? (
                                  <img
                                    src={ses.thumbnailDataUrl}
                                    alt={ses.title}
                                    className="w-9 h-11 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white"
                                  />
                                ) : (
                                  <div className="w-9 h-11 rounded bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                                    <FileClock className="w-4 h-4" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900 dark:text-white truncate max-w-[240px]">
                                    {ses.title}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                                    Disimpan {formatDateId(ses.updatedAt)}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {ses.tabCount}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {ses.totalPages}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {formatBytes(ses.sizeBytes)}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleRestoreSessionItem(ses)}
                                  className="px-2.5 py-1.5 rounded-lg bg-foxit-50 dark:bg-foxit-500/15 text-foxit-700 dark:text-foxit-300 hover:bg-foxit-100 dark:hover:bg-foxit-500/25 font-semibold transition-colors disabled:opacity-50"
                                >
                                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Lanjutkan Edit'}
                                </button>
                                {confirmDeleteSessionId === ses.id ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleDeleteSessionItem(ses.id)}
                                    className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white font-semibold"
                                  >
                                    Hapus?
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setConfirmDeleteSessionId(ses.id)}
                                    title="Hapus sesi"
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* TAB 2: PLAN & FEATURES */}
          {activeTab === 'plan' && (
            <section className="space-y-4">
              <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Paket Anda: {isPremium ? 'Premium' : 'Free'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    Kuota {maxFiles} file Cloud · Maksimal {maxFileMb} MB/file
                    {isPremium
                      ? user.planExpiresAt
                        ? ` · Aktif hingga ${formatDateId(user.planExpiresAt)}`
                        : ' · Aktif Permanen (Tanpa Batas Waktu)'
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenPremiumModal}
                  className="px-4 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Crown className="w-4 h-4" />
                  <span>{isPremium ? 'Perpanjang / Tukar Voucher' : 'Upgrade ke Premium'}</span>
                </button>
              </div>

              {/* Dynamic Packages Grid with Savings & Benefits */}
              {(() => {
                const activePkgs = planPackages.filter((p) => p.active).sort((a, b) => a.sortOrder - b.sortOrder);
                if (activePkgs.length === 0) return null;
                const baseRef = getBaseReferencePackage(activePkgs, planSettings.monthlyPriceIdr);
                return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activePkgs.map((pkg) => {
                      const sav = calculatePackageSavings(pkg, baseRef);
                      const included = features.filter(
                        (f) => f.enabled && pkg.featureKeys.includes(f.featureKey)
                      );
                      return (
                        <div
                          key={pkg.id}
                          className={`p-5 rounded-xl bg-white dark:bg-slate-900 border space-y-3 ${
                            pkg.isPopular
                              ? 'border-foxit-500/80 ring-1 ring-foxit-500/20'
                              : 'border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{pkg.name}</h3>
                                {pkg.badgeText && (
                                  <span className="px-2 py-0.5 rounded-md bg-foxit-500/12 text-foxit-700 dark:text-foxit-300 text-[10px] font-bold">
                                    {pkg.badgeText}
                                  </span>
                                )}
                              </div>
                              {pkg.tagline && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{pkg.tagline}</p>
                              )}
                            </div>
                            <div className="text-right shrink-0">
                              {sav.savingsIdr > 0 && (
                                <p className="text-[11px] line-through text-slate-400 font-mono tabular-nums">
                                  {formatIdr(sav.referencePriceIdr)}
                                </p>
                              )}
                              <p className="text-base font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                                {pkg.tier === 'free' ? 'Rp 0' : formatIdr(pkg.priceIdr)}
                              </p>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400">/{pkg.durationLabel}</p>
                            </div>
                          </div>

                          {pkg.tier === 'premium' && (
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                              {sav.savingsIdr > 0 && (
                                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-400 font-bold">
                                  Hemat {formatIdr(sav.savingsIdr)} ({sav.savingsPercent}%)
                                </span>
                              )}
                              <span className="text-slate-500 dark:text-slate-400">
                                Setara {formatIdr(sav.pricePerMonthIdr)}/bln
                              </span>
                            </div>
                          )}

                          {pkg.benefits.length > 0 && (
                            <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                              {pkg.benefits.map((b, i) => (
                                <li key={i} className="flex items-start gap-1.5">
                                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                  <span>{b}</span>
                                </li>
                              ))}
                            </ul>
                          )}

                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                              {included.length} fitur termasuk:
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {included.map((f) => (
                                <span
                                  key={f.featureKey}
                                  className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-700 dark:text-slate-300"
                                >
                                  {f.label}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
                );
              })()}

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Matriks Fitur Free &amp; Premium</h3>
                  {(() => {
                    const base = getBaseReferencePackage(planPackages, planSettings.monthlyPriceIdr);
                    return (
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        Mulai {formatIdr(base.priceIdr)}/{base.durationLabel}
                      </span>
                    );
                  })()}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                        <th className="py-3 px-4">Fitur</th>
                        <th className="py-3 px-3">Kategori</th>
                        <th className="py-3 px-3">Paket</th>
                        <th className="py-3 px-4 text-right">Akses Anda</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {features.map((f) => {
                        const unlocked = f.enabled && (f.tier === 'free' || isPremium);
                        return (
                          <tr key={f.featureKey}>
                            <td className="py-3 px-4">
                              <p className="font-semibold text-slate-900 dark:text-white">{f.label}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">{f.description}</p>
                            </td>
                            <td className="py-3 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">{f.category}</td>
                            <td className="py-3 px-3 font-semibold whitespace-nowrap">
                              <span className={f.tier === 'premium' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
                                {f.tier === 'premium' ? 'Premium' : 'Free'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {!f.enabled ? (
                                <span className="text-slate-400">Nonaktif</span>
                              ) : unlocked ? (
                                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                                  <Check className="w-3.5 h-3.5" />
                                  Terbuka
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={onOpenPremiumModal}
                                  className="inline-flex items-center gap-1 text-foxit-600 dark:text-foxit-400 font-semibold hover:underline"
                                >
                                  <Lock className="w-3.5 h-3.5" />
                                  Buka Premium
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* TAB 3: VOUCHERS & REDEMPTIONS */}
          {activeTab === 'vouchers' && (
            <section className="space-y-5">
              <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Tukar Kode Voucher</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Masukkan kode voucher untuk mengaktifkan paket Premium atau mendapatkan potongan harga otomatis.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={voucherCode}
                    onChange={(e) => {
                      setVoucherCode(e.target.value.toUpperCase());
                      setVoucherPreview(null);
                      setVoucherError(null);
                    }}
                    placeholder="Contoh: GRATISPRO, DISKON50, HEMAT20K"
                    className="flex-1 px-3.5 py-2.5 rounded-xl text-xs font-mono uppercase bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-foxit-500/40"
                  />
                  <button
                    type="button"
                    disabled={voucherBusy}
                    onClick={() => void handlePreviewVoucher()}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    Cek Kode
                  </button>
                  <button
                    type="button"
                    disabled={voucherBusy}
                    onClick={() => void handleRedeemVoucher()}
                    className="px-4 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold whitespace-nowrap flex items-center justify-center gap-1.5"
                  >
                    {voucherBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Tukar Voucher</span>
                  </button>
                </div>

                {voucherPreview && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                          {voucherPreview.voucher.code} · {voucherPreview.benefitLabel}
                        </p>
                        <p className="text-emerald-800/80 dark:text-emerald-300/80">
                          {voucherPreview.voucher.description}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {voucherPreview.finalPriceIdr === 0 ? 'GRATIS' : formatIdr(voucherPreview.finalPriceIdr)}
                    </span>
                  </div>
                )}

                {voucherError && (
                  <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{voucherError}</span>
                  </p>
                )}
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Riwayat Penukaran Voucher</h3>
                </div>
                {loadingRedemptions ? (
                  <div className="p-5 space-y-2">
                    <div className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
                  </div>
                ) : redemptions.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500 dark:text-slate-400">
                    Anda belum pernah menukarkan kode voucher.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                          <th className="py-3 px-4">Kode</th>
                          <th className="py-3 px-3">Manfaat</th>
                          <th className="py-3 px-4 text-right">Tanggal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {redemptions.map((r) => (
                          <tr key={r.id}>
                            <td className="py-3 px-4 font-mono font-bold text-slate-900 dark:text-white">{r.voucherCode}</td>
                            <td className="py-3 px-3 text-slate-700 dark:text-slate-300">{r.appliedBenefit}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {formatDateId(r.redeemedAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* TAB: KEAMANAN & PASSWORD */}
          {activeTab === 'security' && (
            <section className="space-y-6 max-w-2xl">
              {/* Account Security Overview */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-foxit-500" />
                    <span>Keamanan Akun &amp; Kata Sandi</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Kelola kata sandi login Anda. Penggantian kata sandi mewajibkan verifikasi email lama terlebih dahulu.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Email Akun</p>
                    <p className="font-semibold text-slate-900 dark:text-white truncate mt-0.5">{user.email}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Login Google</p>
                    <p className={`font-semibold mt-0.5 ${user.googleLinked ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'}`}>
                      {user.googleLinked ? 'Terhubung' : 'Belum terhubung'}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Status Password</p>
                    <p className={`font-semibold mt-0.5 ${user.hasPassword === false ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {user.hasPassword === false ? 'Belum Diatur' : 'Sudah Diatur'}
                    </p>
                  </div>
                </div>
              </div>

              {pwdError && (
                <div className="flex items-start gap-2 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{pwdError}</span>
                </div>
              )}
              {pwdInfo && (
                <div className="flex items-start gap-2 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{pwdInfo}</span>
                </div>
              )}

              {/* CASE A: Google Account without password yet -> Direct setup */}
              {user.googleLinked && user.hasPassword === false ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Buat Kata Sandi Baru (Akun Google)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Akun Anda masuk melalui Google dan belum memiliki kata sandi. Atur kata sandi sekarang agar nanti dapat masuk menggunakan email dan kata sandi.
                    </p>
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setPwdError(null);
                      setPwdInfo(null);
                      if (googleNewPwd.length < 6 || googleNewPwd.length > 128) {
                        setPwdError('Kata sandi baru harus antara 6 hingga 128 karakter.');
                        return;
                      }
                      if (googleNewPwd !== googleConfirmPwd) {
                        setPwdError('Konfirmasi kata sandi baru tidak cocok.');
                        return;
                      }
                      setGooglePwdBusy(true);
                      try {
                        const res = await apiClient.setupGooglePassword({
                          newPassword: googleNewPwd,
                          confirmPassword: googleConfirmPwd,
                        });
                        setGoogleNewPwd('');
                        setGoogleConfirmPwd('');
                        setPwdInfo(res.message);
                        if (res.user) onUserUpdated(res.user, res.message);
                      } catch (err) {
                        setPwdError(err instanceof ApiError ? err.message : 'Gagal membuat kata sandi baru.');
                      } finally {
                        setGooglePwdBusy(false);
                      }
                    }}
                    className="space-y-3.5"
                  >
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Kata Sandi Baru
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type={showGooglePwd ? 'text' : 'password'}
                          required
                          minLength={6}
                          maxLength={128}
                          value={googleNewPwd}
                          onChange={(e) => setGoogleNewPwd(e.target.value)}
                          placeholder="Minimal 6 karakter"
                          className="w-full pl-9 pr-10 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40"
                        />
                        <button
                          type="button"
                          onClick={() => setShowGooglePwd((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        >
                          {showGooglePwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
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
                          type={showGooglePwd ? 'text' : 'password'}
                          required
                          minLength={6}
                          maxLength={128}
                          value={googleConfirmPwd}
                          onChange={(e) => setGoogleConfirmPwd(e.target.value)}
                          placeholder="Ulangi kata sandi baru"
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={googlePwdBusy}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      {googlePwdBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>Simpan Kata Sandi Baru</span>
                    </button>
                  </form>
                </div>
              ) : (
                /* CASE B: 3-step Change Password flow requiring OLD EMAIL verification first */
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Ganti Kata Sandi
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Untuk mengganti kata sandi, verifikasi email lama akun Anda terlebih dahulu menggunakan kode verifikasi yang dikirim ke email Anda dan server verifikasi.
                    </p>
                  </div>

                  {!emailDeliveryConfigured && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-800 dark:text-amber-200">
                      Pengiriman email verifikasi belum aktif di server. Admin perlu mengatur{' '}
                      <span className="font-mono font-semibold">RESEND_API_KEY</span>,{' '}
                      <span className="font-mono font-semibold">MAIL_FROM</span>, dan{' '}
                      <span className="font-mono font-semibold">SERVER_VERIFY_EMAIL</span> pada environment secrets.
                    </div>
                  )}

                  {/* Stepper */}
                  <div className="grid grid-cols-3 gap-2 text-[11px] font-semibold">
                    {[
                      { id: 'verify_email', label: '1. Verifikasi Email Lama' },
                      { id: 'verify_code', label: '2. Kode Verifikasi' },
                      { id: 'new_password', label: '3. Password Baru' },
                    ].map((s, idx) => {
                      const activeIndex = pwdStep === 'verify_email' ? 0 : pwdStep === 'verify_code' ? 1 : 2;
                      const active = idx <= activeIndex;
                      return (
                        <div
                          key={s.id}
                          className={`py-2 px-2 rounded-lg text-center border ${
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

                  {/* Step 1: Verify old email */}
                  {pwdStep === 'verify_email' && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setPwdError(null);
                        setPwdInfo(null);
                        const trimmed = oldEmailInput.trim().toLowerCase();
                        if (!trimmed) {
                          setPwdError('Masukkan email lama akun Anda.');
                          return;
                        }
                        setPwdBusy(true);
                        try {
                          const res = await apiClient.requestChangePasswordCode(trimmed);
                          setPwdOtpCode('');
                          setPwdStep('verify_code');
                          setPwdInfo(res.message);
                        } catch (err) {
                          setPwdError(err instanceof ApiError ? err.message : 'Gagal mengirim kode verifikasi.');
                        } finally {
                          setPwdBusy(false);
                        }
                      }}
                      className="space-y-3.5"
                    >
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Konfirmasi Email Lama Akun
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="email"
                            required
                            value={oldEmailInput}
                            onChange={(e) => setOldEmailInput(e.target.value)}
                            placeholder="Ketik email lama akun Anda"
                            className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40"
                          />
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                          Kode 6 digit akan dikirim ke email lama Anda dan notifikasi dikirim ke email server verifikasi.
                        </p>
                      </div>

                      <button
                        type="submit"
                        disabled={pwdBusy}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                      >
                        {pwdBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>Kirim Kode Verifikasi</span>
                      </button>
                    </form>
                  )}

                  {/* Step 2: Enter 6-digit OTP */}
                  {pwdStep === 'verify_code' && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setPwdError(null);
                        setPwdInfo(null);
                        const cleanCode = pwdOtpCode.replace(/\D/g, '');
                        if (cleanCode.length !== 6) {
                          setPwdError('Masukkan kode verifikasi 6 digit.');
                          return;
                        }
                        setPwdBusy(true);
                        try {
                          const res = await apiClient.verifyChangePasswordCode(cleanCode);
                          setPwdChangeToken(res.changeToken);
                          setNewPwd('');
                          setConfirmNewPwd('');
                          setPwdStep('new_password');
                          setPwdInfo('Email lama berhasil diverifikasi! Silakan masukkan kata sandi baru Anda.');
                        } catch (err) {
                          setPwdError(err instanceof ApiError ? err.message : 'Kode verifikasi tidak valid.');
                        } finally {
                          setPwdBusy(false);
                        }
                      }}
                      className="space-y-3.5"
                    >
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
                            value={pwdOtpCode}
                            onChange={(e) => setPwdOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="000000"
                            className="w-full pl-9 pr-3 py-2.5 rounded-xl text-sm font-mono tracking-[0.35em] text-center bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40"
                          />
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                          Cek kotak masuk atau folder spam email <span className="font-semibold text-slate-700 dark:text-slate-300">{user.email}</span>.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="submit"
                          disabled={pwdBusy}
                          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                        >
                          {pwdBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                          <span>Verifikasi Kode</span>
                        </button>
                        <button
                          type="button"
                          disabled={pwdBusy}
                          onClick={() => {
                            setPwdStep('verify_email');
                            setPwdError(null);
                            setPwdInfo(null);
                          }}
                          className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Kirim Ulang Kode
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Step 3: Enter & confirm new password */}
                  {pwdStep === 'new_password' && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setPwdError(null);
                        setPwdInfo(null);
                        if (newPwd.length < 6 || newPwd.length > 128) {
                          setPwdError('Kata sandi baru harus antara 6 hingga 128 karakter.');
                          return;
                        }
                        if (newPwd !== confirmNewPwd) {
                          setPwdError('Verifikasi kata sandi baru tidak cocok.');
                          return;
                        }
                        setPwdBusy(true);
                        try {
                          const res = await apiClient.changePassword({
                            changeToken: pwdChangeToken,
                            newPassword: newPwd,
                            confirmPassword: confirmNewPwd,
                          });
                          setPwdStep('verify_email');
                          setOldEmailInput('');
                          setPwdOtpCode('');
                          setPwdChangeToken('');
                          setNewPwd('');
                          setConfirmNewPwd('');
                          setPwdInfo(res.message);
                          if (res.user) onUserUpdated(res.user, res.message);
                        } catch (err) {
                          setPwdError(err instanceof ApiError ? err.message : 'Gagal memperbarui kata sandi.');
                        } finally {
                          setPwdBusy(false);
                        }
                      }}
                      className="space-y-3.5"
                    >
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Kata Sandi Baru
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type={showNewPwd ? 'text' : 'password'}
                            required
                            minLength={6}
                            maxLength={128}
                            value={newPwd}
                            onChange={(e) => setNewPwd(e.target.value)}
                            placeholder="Minimal 6 karakter"
                            className="w-full pl-9 pr-10 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPwd((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                          >
                            {showNewPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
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
                            type={showNewPwd ? 'text' : 'password'}
                            required
                            minLength={6}
                            maxLength={128}
                            value={confirmNewPwd}
                            onChange={(e) => setConfirmNewPwd(e.target.value)}
                            placeholder="Ulangi kata sandi baru"
                            className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="submit"
                          disabled={pwdBusy}
                          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                        >
                          {pwdBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                          <span>Simpan Kata Sandi Baru</span>
                        </button>
                        <button
                          type="button"
                          disabled={pwdBusy}
                          onClick={() => {
                            setPwdStep('verify_email');
                            setPwdChangeToken('');
                            setNewPwd('');
                            setConfirmNewPwd('');
                            setPwdError(null);
                            setPwdInfo(null);
                          }}
                          className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Batalkan
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </section>
          )}
        </main>
      </div>

      <ShareQrModal
        open={Boolean(shareQrFile)}
        shareUrl={shareQrFile ? `${window.location.origin}/share/${shareQrFile.shareToken}` : ''}
        title={shareQrFile?.title || 'Dokumen PDF'}
        allowDownload={shareQrFile?.allowDownload}
        onClose={() => setShareQrFile(null)}
        onToast={onToast}
      />
    </div>
  );
};
