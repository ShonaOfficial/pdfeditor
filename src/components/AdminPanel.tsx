import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Crown,
  Database,
  ExternalLink,
  FileText,
  FolderOpen,
  LayoutDashboard,
  Loader2,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  Sliders,
  Sun,
  Ticket,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  AdminDatabaseInfo,
  AdminOverviewStats,
  AppUser,
  CloudPdfFile,
  FeatureFlag,
  PlanSettings,
  PlanTier,
  UserRole,
  VoucherItem,
  VoucherRedemption,
  VoucherType,
} from '../types/account';
import { apiClient, ApiError, formatBytes, formatDateId, formatIdr } from '../utils/apiClient';

type AdminTab = 'overview' | 'features' | 'plans' | 'vouchers' | 'users' | 'files' | 'database';

interface AdminPanelProps {
  user: AppUser | null;
  authLoading?: boolean;
  features: FeatureFlag[];
  planSettings: PlanSettings;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onNavigateEditor: () => void;
  onNavigateDashboard: () => void;
  onOpenAdminLogin: () => void;
  onFeaturesUpdated: (features: FeatureFlag[]) => void;
  onPlanSettingsUpdated: (settings: PlanSettings) => void;
  onLogout: () => Promise<void>;
  onToast: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  user,
  authLoading = false,
  features,
  planSettings,
  darkMode,
  onToggleDarkMode,
  onNavigateEditor,
  onNavigateDashboard,
  onOpenAdminLogin,
  onFeaturesUpdated,
  onPlanSettingsUpdated,
  onLogout,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Admin datasets
  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);
  const [redemptions, setRedemptions] = useState<VoucherRedemption[]>([]);
  const [allFiles, setAllFiles] = useState<CloudPdfFile[]>([]);
  const [dbInfo, setDbInfo] = useState<AdminDatabaseInfo | null>(null);

  // Plan settings form state
  const [planForm, setPlanForm] = useState<PlanSettings>(planSettings);
  const [savingPlan, setSavingPlan] = useState(false);

  // Feature mutation tracking
  const [busyFeatureKey, setBusyFeatureKey] = useState<string | null>(null);

  // User filter & mutation
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'premium' | 'free' | 'admin'>('all');
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Voucher create form
  const [vCode, setVCode] = useState('');
  const [vDesc, setVDesc] = useState('');
  const [vType, setVType] = useState<VoucherType>('free_premium');
  const [vDiscount, setVDiscount] = useState(50);
  const [vDays, setVDays] = useState(30);
  const [vMaxUses, setVMaxUses] = useState(100);
  const [vExpiresAt, setVExpiresAt] = useState('');
  const [creatingVoucher, setCreatingVoucher] = useState(false);
  const [busyVoucherId, setBusyVoucherId] = useState<string | null>(null);
  const [confirmDeleteVoucherId, setConfirmDeleteVoucherId] = useState<string | null>(null);

  // Files delete
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [fileSearch, setFileSearch] = useState('');

  useEffect(() => {
    setPlanForm(planSettings);
  }, [planSettings]);

  const isAdmin = user?.role === 'admin';

  const loadTabData = useCallback(
    async (tab: AdminTab) => {
      if (!isAdmin) return;
      setLoading(true);
      setError(null);
      try {
        if (tab === 'overview') {
          const [ov, feat] = await Promise.all([apiClient.getAdminOverview(), apiClient.getAdminFeatures()]);
          setStats(ov.stats);
          onFeaturesUpdated(feat.features);
          onPlanSettingsUpdated(feat.planSettings);
        } else if (tab === 'features' || tab === 'plans') {
          const res = await apiClient.getAdminFeatures();
          onFeaturesUpdated(res.features);
          onPlanSettingsUpdated(res.planSettings);
        } else if (tab === 'vouchers') {
          const res = await apiClient.getAdminVouchers();
          setVouchers(res.vouchers || []);
          setRedemptions(res.redemptions || []);
        } else if (tab === 'users') {
          const res = await apiClient.getAdminUsers();
          setUsers(res.users || []);
        } else if (tab === 'files') {
          const res = await apiClient.getAdminFiles();
          setAllFiles(res.files || []);
        } else if (tab === 'database') {
          const res = await apiClient.getAdminDatabase();
          setDbInfo(res);
        }
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Gagal memuat data Panel Admin.');
      } finally {
        setLoading(false);
      }
    },
    [isAdmin, onFeaturesUpdated, onPlanSettingsUpdated]
  );

  useEffect(() => {
    if (isAdmin) {
      void loadTabData(activeTab);
    }
  }, [isAdmin, activeTab, loadTabData]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userFilter === 'premium' && u.plan !== 'premium') return false;
      if (userFilter === 'free' && u.plan !== 'free') return false;
      if (userFilter === 'admin' && u.role !== 'admin') return false;
      if (!q) return true;
      return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    });
  }, [users, userSearch, userFilter]);

  const filteredFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    if (!q) return allFiles;
    return allFiles.filter(
      (f) =>
        f.title.toLowerCase().includes(q) ||
        f.fileName.toLowerCase().includes(q) ||
        (f.ownerEmail || '').toLowerCase().includes(q) ||
        (f.ownerName || '').toLowerCase().includes(q)
    );
  }, [allFiles, fileSearch]);

  const handleUpdateFeature = async (featureKey: string, patch: { tier?: PlanTier; enabled?: boolean }) => {
    setBusyFeatureKey(featureKey);
    try {
      const res = await apiClient.updateFeatureFlag(featureKey, patch);
      if (res.feature) {
        onFeaturesUpdated(features.map((f) => (f.featureKey === featureKey ? res.feature : f)));
        onToast(`Fitur "${res.feature.label}" diperbarui.`, 'success');
      }
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal memperbarui fitur.', 'error');
    } finally {
      setBusyFeatureKey(null);
    }
  };

  const handleSavePlanSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPlan(true);
    try {
      const res = await apiClient.updatePlanSettings(planForm);
      onPlanSettingsUpdated(res.planSettings);
      onToast('Pengaturan harga & kuota Paket Free/Premium berhasil disimpan.', 'success');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal menyimpan pengaturan paket.', 'error');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = vCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 3) {
      onToast('Kode voucher minimal 3 karakter (huruf/angka).', 'warning');
      return;
    }
    setCreatingVoucher(true);
    try {
      const res = await apiClient.createAdminVoucher({
        code: cleanCode,
        description: vDesc.trim() || `Voucher ${cleanCode}`,
        voucherType: vType,
        discountValue: vType === 'free_premium' ? 100 : vDiscount,
        durationDays: vDays,
        maxUses: vMaxUses,
        expiresAt: vExpiresAt.trim() ? new Date(vExpiresAt).toISOString() : null,
      });
      if (res.voucher) {
        setVouchers((prev) => [res.voucher, ...prev]);
      }
      setVCode('');
      setVDesc('');
      setVExpiresAt('');
      onToast(`Voucher "${cleanCode}" berhasil dibuat!`, 'success');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal membuat voucher.', 'error');
    } finally {
      setCreatingVoucher(false);
    }
  };

  const handleToggleVoucherActive = async (v: VoucherItem) => {
    setBusyVoucherId(v.id);
    try {
      const res = await apiClient.updateAdminVoucher(v.id, { active: !v.active });
      if (res.voucher) {
        setVouchers((prev) => prev.map((x) => (x.id === v.id ? res.voucher : x)));
        onToast(`Voucher ${v.code} ${res.voucher.active ? 'diaktifkan' : 'dinonaktifkan'}.`, 'success');
      }
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal mengubah status voucher.', 'error');
    } finally {
      setBusyVoucherId(null);
    }
  };

  const handleDeleteVoucher = async (voucherId: string) => {
    setBusyVoucherId(voucherId);
    try {
      await apiClient.deleteAdminVoucher(voucherId);
      setVouchers((prev) => prev.filter((x) => x.id !== voucherId));
      setConfirmDeleteVoucherId(null);
      onToast('Voucher berhasil dihapus.', 'success');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal menghapus voucher.', 'error');
    } finally {
      setBusyVoucherId(null);
    }
  };

  const handleUpdateUser = async (
    targetUser: AppUser,
    patch: { role?: UserRole; plan?: PlanTier; durationDays?: number }
  ) => {
    setBusyUserId(targetUser.id);
    try {
      const res = await apiClient.updateAdminUser(targetUser.id, patch);
      if (res.user) {
        setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? { ...u, ...res.user } : u)));
        onToast(`Akun ${targetUser.email} diperbarui.`, 'success');
      }
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal memperbarui akun pengguna.', 'error');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDeleteAdminFile = async (fileId: string) => {
    setBusyFileId(fileId);
    try {
      await apiClient.deleteCloudFile(fileId);
      setAllFiles((prev) => prev.filter((f) => f.id !== fileId));
      onToast('File PDF dihapus dari database.', 'success');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal menghapus file.', 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  if (authLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Memuat panel admin"
        className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col"
      >
        <header className="h-14 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl skeleton-shimmer" />
            <div className="w-36 h-4 rounded-full skeleton-shimmer" />
          </div>
          <div className="flex items-center gap-2">
            <div className="w-24 h-8 rounded-xl skeleton-shimmer" />
            <div className="w-8 h-8 rounded-xl skeleton-shimmer" />
          </div>
        </header>
        <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <div className="w-24 h-9 rounded-xl skeleton-shimmer shrink-0" />
            <div className="w-28 h-9 rounded-xl skeleton-shimmer shrink-0" />
            <div className="w-24 h-9 rounded-xl skeleton-shimmer shrink-0" />
            <div className="w-24 h-9 rounded-xl skeleton-shimmer shrink-0" />
            <div className="w-24 h-9 rounded-xl skeleton-shimmer shrink-0" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="h-24 rounded-2xl skeleton-shimmer" />
            <div className="h-24 rounded-2xl skeleton-shimmer" />
            <div className="h-24 rounded-2xl skeleton-shimmer" />
            <div className="h-24 rounded-2xl skeleton-shimmer" />
          </div>
          <div className="h-72 rounded-2xl skeleton-shimmer" />
        </main>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
        <header className="h-14 px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onNavigateEditor}
            className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 text-slate-500" />
            <span>PDF Studio Pro</span>
          </button>
          <button
            type="button"
            onClick={onOpenAdminLogin}
            className="px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold whitespace-nowrap"
          >
            Masuk / Klaim Admin
          </button>
        </header>
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-foxit-500/12 text-foxit-600 dark:text-foxit-400 flex items-center justify-center mx-auto">
              <Shield className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold">Akses Khusus Administrator</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Masuk dengan akun Admin atau masukkan ADMIN_PASSCODE untuk mengatur fitur Free/Premium, harga paket, kode voucher, dan pengguna.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={onOpenAdminLogin}
                className="px-5 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold"
              >
                Aktifkan / Login Admin
              </button>
              <button
                type="button"
                onClick={onNavigateEditor}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Kembali
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Ringkasan', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'features', label: 'Fitur Free & Premium', icon: <Sliders className="w-4 h-4" /> },
    { id: 'plans', label: 'Paket & Harga', icon: <Crown className="w-4 h-4" /> },
    { id: 'vouchers', label: 'Voucher & Promo', icon: <Ticket className="w-4 h-4" /> },
    { id: 'users', label: 'Pengguna', icon: <Users className="w-4 h-4" /> },
    { id: 'files', label: 'Semua Dokumen', icon: <FolderOpen className="w-4 h-4" /> },
    { id: 'database', label: 'Database D1', icon: <Database className="w-4 h-4" /> },
  ];

  const activeLabel = navItems.find((n) => n.id === activeTab)?.label || 'Admin Panel';

  return (
    <div className="h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
        <div className="h-14 px-5 flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800">
          <div className="w-8 h-8 rounded-xl bg-slate-900 dark:bg-foxit-500 text-white flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4" />
          </div>
          <span className="font-extrabold text-sm tracking-tight whitespace-nowrap">Admin Studio</span>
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
            onClick={onNavigateDashboard}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FolderOpen className="w-4 h-4" />
            <span>Dashboard Pengguna</span>
          </button>
          <button
            type="button"
            onClick={onNavigateEditor}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke Editor PDF</span>
          </button>
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{user.name}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-14 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2 min-w-0 text-xs sm:text-sm">
            <button
              type="button"
              onClick={onNavigateEditor}
              className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="text-slate-400 hidden sm:inline">Admin Panel</span>
            <span className="text-slate-400 hidden sm:inline">/</span>
            <h1 className="font-bold text-slate-900 dark:text-white truncate">{activeLabel}</h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadTabData(activeTab)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Muat Ulang</span>
            </button>
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Mobile Tab Navigation */}
        <div className="lg:hidden px-4 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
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

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-6">
          {error && (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-center gap-2 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* 1. OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Total Pengguna</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">{stats?.totalUsers ?? '—'}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    {stats ? `${stats.premiumUsers} Premium · ${stats.freeUsers} Free` : 'Memuat...'}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Dokumen Cloud</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">{stats?.totalFiles ?? '—'}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    {stats ? `${stats.sharedFiles} publik · ${stats.totalShareViews} tayangan` : 'Memuat...'}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Voucher Aktif</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">
                    {stats ? `${stats.activeVouchers} / ${stats.totalVouchers}` : '—'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    {stats ? `${stats.totalRedemptions} total penukaran` : 'Memuat...'}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Harga Premium</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">
                    {formatIdr(planSettings.monthlyPriceIdr)}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    Tahunan {formatIdr(planSettings.yearlyPriceIdr)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('features')}
                  className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-foxit-500/60 text-left transition-colors space-y-1.5"
                >
                  <Sliders className="w-5 h-5 text-foxit-500" />
                  <h2 className="text-sm font-bold">Atur Fitur Free &amp; Premium</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pindahkan fitur antara paket Free dan Premium atau aktif/nonaktifkan secara real-time.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('vouchers')}
                  className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-foxit-500/60 text-left transition-colors space-y-1.5"
                >
                  <Ticket className="w-5 h-5 text-foxit-500" />
                  <h2 className="text-sm font-bold">Buat &amp; Kelola Voucher</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Buat voucher Premium gratis, diskon persen, atau potongan rupiah beserta batas kuota.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('users')}
                  className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-foxit-500/60 text-left transition-colors space-y-1.5"
                >
                  <Users className="w-5 h-5 text-foxit-500" />
                  <h2 className="text-sm font-bold">Kelola Pengguna &amp; Paket</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Upgrade manual pengguna ke Premium, atur durasi aktif, atau kelola hak akses Admin.
                  </p>
                </button>
              </div>
            </div>
          )}

          {/* 2. FEATURES FREE / PREMIUM */}
          {activeTab === 'features' && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-bold">Kontrol Fitur Free &amp; Premium</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Perubahan tier atau status aktif langsung tersimpan ke Cloudflare D1 dan diterapkan di editor.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                      <th className="py-3 px-4">Fitur</th>
                      <th className="py-3 px-3">Kategori</th>
                      <th className="py-3 px-3">Tier Paket</th>
                      <th className="py-3 px-4 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {features.map((f) => {
                      const busy = busyFeatureKey === f.featureKey;
                      return (
                        <tr key={f.featureKey} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900 dark:text-white">{f.label}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{f.description}</p>
                          </td>
                          <td className="py-3 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">{f.category}</td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleUpdateFeature(f.featureKey, { tier: 'free' })}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                                  f.tier === 'free'
                                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                Free
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleUpdateFeature(f.featureKey, { tier: 'premium' })}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                                  f.tier === 'premium'
                                    ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-xs'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                Premium
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleUpdateFeature(f.featureKey, { enabled: !f.enabled })}
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                                f.enabled
                                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500'
                              }`}
                            >
                              {busy ? '...' : f.enabled ? 'Aktif' : 'Nonaktif'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 3. PLANS & PRICING */}
          {activeTab === 'plans' && (
            <form
              onSubmit={(e) => void handleSavePlanSettings(e)}
              className="max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
            >
              <div>
                <h2 className="text-sm font-bold">Pengaturan Harga &amp; Kuota Paket</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Atur harga langganan Premium (IDR) serta batas penyimpanan Cloud untuk pengguna Free dan Premium.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Harga Premium Bulanan (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={planForm.monthlyPriceIdr}
                    onChange={(e) => setPlanForm((p) => ({ ...p, monthlyPriceIdr: Number(e.target.value) }))}
                    className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Harga Premium Tahunan (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={planForm.yearlyPriceIdr}
                    onChange={(e) => setPlanForm((p) => ({ ...p, yearlyPriceIdr: Number(e.target.value) }))}
                    className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Kuota File Cloud (Free)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={planForm.freeMaxFiles}
                    onChange={(e) => setPlanForm((p) => ({ ...p, freeMaxFiles: Number(e.target.value) }))}
                    className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Kuota File Cloud (Premium)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={planForm.premiumMaxFiles}
                    onChange={(e) => setPlanForm((p) => ({ ...p, premiumMaxFiles: Number(e.target.value) }))}
                    className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Batas Ukuran File Free (MB)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={planForm.freeMaxFileMb}
                    onChange={(e) => setPlanForm((p) => ({ ...p, freeMaxFileMb: Number(e.target.value) }))}
                    className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Batas Ukuran File Premium (MB)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={planForm.premiumMaxFileMb}
                    onChange={(e) => setPlanForm((p) => ({ ...p, premiumMaxFileMb: Number(e.target.value) }))}
                    className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {savingPlan ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>Simpan Pengaturan Paket</span>
                </button>
              </div>
            </form>
          )}

          {/* 4. VOUCHERS */}
          {activeTab === 'vouchers' && (
            <div className="space-y-6">
              {/* Create Voucher Form */}
              <form
                onSubmit={(e) => void handleCreateVoucher(e)}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <Plus className="w-4 h-4 text-foxit-500" />
                  <h2 className="text-sm font-bold">Buat Kode Voucher Baru</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Kode Voucher
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={32}
                      value={vCode}
                      onChange={(e) => setVCode(e.target.value.toUpperCase())}
                      placeholder="PROMO2026"
                      className="w-full px-3 py-2 rounded-xl text-xs font-mono uppercase bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Tipe Voucher
                    </label>
                    <select
                      value={vType}
                      onChange={(e) => setVType(e.target.value as VoucherType)}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="free_premium">Gratis Premium</option>
                      <option value="discount_percent">Diskon Persen (%)</option>
                      <option value="discount_fixed">Potongan Rupiah (Rp)</option>
                    </select>
                  </div>
                  {vType !== 'free_premium' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        {vType === 'discount_percent' ? 'Diskon (%)' : 'Potongan (Rp)'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={vType === 'discount_percent' ? 100 : 10000000}
                        value={vDiscount}
                        onChange={(e) => setVDiscount(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Durasi Premium (Hari)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={vDays}
                      onChange={(e) => setVDays(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Kuota Maks. Pakai
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      value={vMaxUses}
                      onChange={(e) => setVMaxUses(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Deskripsi Singkat
                    </label>
                    <input
                      type="text"
                      maxLength={240}
                      value={vDesc}
                      onChange={(e) => setVDesc(e.target.value)}
                      placeholder="Voucher promo pengguna baru"
                      className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Kedaluwarsa (Opsional)
                    </label>
                    <input
                      type="date"
                      value={vExpiresAt}
                      onChange={(e) => setVExpiresAt(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={creatingVoucher}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {creatingVoucher ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>Tambah Voucher</span>
                  </button>
                </div>
              </form>

              {/* Voucher List */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-bold">Daftar Voucher ({vouchers.length})</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                        <th className="py-3 px-4">Kode &amp; Deskripsi</th>
                        <th className="py-3 px-3">Nilai</th>
                        <th className="py-3 px-3 text-right">Durasi</th>
                        <th className="py-3 px-3 text-right">Terpakai</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {vouchers.map((v) => {
                        const busy = busyVoucherId === v.id;
                        return (
                          <tr key={v.id}>
                            <td className="py-3 px-4">
                              <p className="font-mono font-bold text-slate-900 dark:text-white">{v.code}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">{v.description}</p>
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                              {v.voucherType === 'free_premium'
                                ? 'Gratis 100%'
                                : v.voucherType === 'discount_percent'
                                  ? `Diskon ${v.discountValue}%`
                                  : `Potongan ${formatIdr(v.discountValue)}`}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                              {v.durationDays} hr
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                              {v.usedCount} / {v.maxUses}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleVoucherActive(v)}
                                className={`font-semibold hover:underline ${
                                  v.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                                }`}
                              >
                                {v.active ? 'Aktif' : 'Nonaktif'}
                              </button>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {confirmDeleteVoucherId === v.id ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleDeleteVoucher(v.id)}
                                  className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-semibold"
                                >
                                  Hapus?
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setConfirmDeleteVoucherId(v.id)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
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

              {/* Redemption History */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-bold">Riwayat Penukaran Voucher ({redemptions.length})</h3>
                </div>
                {redemptions.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500 dark:text-slate-400">Belum ada penukaran voucher.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                          <th className="py-3 px-4">Pengguna</th>
                          <th className="py-3 px-3">Kode</th>
                          <th className="py-3 px-3">Manfaat</th>
                          <th className="py-3 px-4 text-right">Tanggal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {redemptions.map((r) => (
                          <tr key={r.id}>
                            <td className="py-3 px-4">
                              <p className="font-semibold text-slate-900 dark:text-white">{r.userName || '—'}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">{r.userEmail || ''}</p>
                            </td>
                            <td className="py-3 px-3 font-mono font-bold">{r.voucherCode}</td>
                            <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{r.appliedBenefit}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                              {formatDateId(r.redeemedAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 5. USERS */}
          {activeTab === 'users' && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Cari nama atau email pengguna..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                  {(['all', 'premium', 'free', 'admin'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setUserFilter(f)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                        userFilter === f
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {f === 'all' ? 'Semua' : f}
                    </button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                      <th className="py-3 px-4">Pengguna</th>
                      <th className="py-3 px-3 text-right">File</th>
                      <th className="py-3 px-3">Paket</th>
                      <th className="py-3 px-3">Role</th>
                      <th className="py-3 px-4 text-right">Aktif Hingga</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredUsers.map((u) => {
                      const busy = busyUserId === u.id;
                      return (
                        <tr key={u.id}>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900 dark:text-white">{u.name}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {u.email} · {u.googleLinked ? 'Google' : 'Email'}
                            </p>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{u.fileCount ?? 0}</td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleUpdateUser(u, { plan: 'free' })}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                                  u.plan === 'free'
                                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                                    : 'text-slate-500'
                                }`}
                              >
                                Free
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleUpdateUser(u, { plan: 'premium', durationDays: 30 })}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                                  u.plan === 'premium'
                                    ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-xs'
                                    : 'text-slate-500'
                                }`}
                              >
                                Premium
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <select
                              disabled={busy}
                              value={u.role}
                              onChange={(e) => void handleUpdateUser(u, { role: e.target.value as UserRole })}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                            >
                              <option value="user">User</option>
                              <option value="admin">Admin</option>
                            </select>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {u.role === 'admin' ? 'Selamanya' : formatDateId(u.planExpiresAt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 6. ALL FILES */}
          {activeTab === 'files' && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fileSearch}
                    onChange={(e) => setFileSearch(e.target.value)}
                    placeholder="Cari dokumen atau email pemilik..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <span className="text-xs text-slate-500 font-mono tabular-nums">{filteredFiles.length} file</span>
              </div>
              {filteredFiles.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">Belum ada dokumen tersimpan di Cloud.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                        <th className="py-3 px-4">Dokumen</th>
                        <th className="py-3 px-3">Pemilik</th>
                        <th className="py-3 px-3 text-right">Ukuran</th>
                        <th className="py-3 px-3 text-right">Views</th>
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredFiles.map((f) => (
                        <tr key={f.id}>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <FileText className="w-4 h-4 text-foxit-500 shrink-0" />
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 dark:text-white truncate max-w-[220px]">{f.title}</p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                  {f.pageCount} hal. · {f.isPublic ? 'Publik' : 'Privat'}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-medium">{f.ownerName || '—'}</p>
                            <p className="text-[11px] text-slate-500">{f.ownerEmail || ''}</p>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            {formatBytes(f.sizeBytes)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{f.shareViews}</td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {f.isPublic && (
                                <a
                                  href={`/share/${f.shareToken}`}
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                disabled={busyFileId === f.id}
                                onClick={() => void handleDeleteAdminFile(f.id)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* 7. DATABASE D1 */}
          {activeTab === 'database' && (
            <div className="space-y-4 max-w-4xl">
              {dbInfo ? (
                <>
                  <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                          <span>Cloudflare D1 Terhubung ({dbInfo.driver})</span>
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          keep_vars: true aktif di wrangler.jsonc agar variabel &amp; secret dashboard Cloudflare tidak terhapus saat deploy ulang.
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Google OAuth: {dbInfo.googleOAuthConfigured ? 'Aktif' : 'Belum diatur'}
                      </span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Google OAuth Redirect URI
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          value={dbInfo.callbackUrl}
                          className="flex-1 px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(dbInfo.callbackUrl);
                              onToast('Callback URL disalin.', 'success');
                            } catch {
                              onToast(dbInfo.callbackUrl, 'info');
                            }
                          }}
                          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Salin</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                      {dbInfo.tables.map((t) => (
                        <div
                          key={t.name}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                        >
                          <p className="text-[11px] font-mono text-slate-500 truncate">{t.name}</p>
                          <p className="text-lg font-bold font-mono tabular-nums mt-0.5">{t.count}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  Memuat status database D1...
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
