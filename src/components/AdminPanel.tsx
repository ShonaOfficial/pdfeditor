import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Database,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Infinity as InfinityIcon,
  LayoutDashboard,
  Loader2,
  LogOut,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShoppingBag,
  Sliders,
  Sparkles,
  Sun,
  Ticket,
  Trash2,
  Upload,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AdminDatabaseInfo,
  AdminOverviewStats,
  AppUser,
  CloudPdfFile,
  FeatureFlag,
  PlanPackage,
  PlanSettings,
  PlanTier,
  SiteBranding,
  SiteSeoAdsSettings,
  UserRole,
  VoucherItem,
  VoucherRedemption,
  VoucherType,
} from '../types/account';
import {
  apiClient,
  ApiError,
  calculatePackageSavings,
  DEFAULT_SITE_BRANDING,
  formatBytes,
  formatDateId,
  formatDateTimeId,
  formatIdr,
  formatUnlockDurationText,
  generateRandomVoucherCode,
  getBaseReferencePackage,
} from '../utils/apiClient';
import { AdminSeoAdsSection } from './AdminSeoAdsSection';
import { AdminAffiliateAdsSection } from './AdminAffiliateAdsSection';

type AdminTab =
  | 'overview'
  | 'features'
  | 'plans'
  | 'vouchers'
  | 'branding'
  | 'seo'
  | 'affiliate'
  | 'users'
  | 'files'
  | 'database';
type DurationUnit = 'day' | 'month' | 'year';
type VoucherDurationUnit = DurationUnit | 'permanent';

const durationToDays = (value: number, unit: DurationUnit): number => {
  const v = Math.max(1, Math.round(Number(value) || 1));
  if (unit === 'year') return Math.min(3650, v * 365);
  if (unit === 'month') return Math.min(3650, v * 30);
  return Math.min(3650, v);
};

const durationToLabel = (value: number, unit: DurationUnit): string => {
  const v = Math.max(1, Math.round(Number(value) || 1));
  if (unit === 'year') return `${v} Tahun`;
  if (unit === 'month') return `${v} Bulan`;
  return `${v} Hari`;
};

const daysToDurationParts = (days: number): { value: number; unit: DurationUnit } => {
  const d = Math.max(1, Math.round(Number(days) || 1));
  if (d >= 365 && d % 365 === 0) return { value: d / 365, unit: 'year' };
  if (d >= 30 && d % 30 === 0) return { value: d / 30, unit: 'month' };
  return { value: d, unit: 'day' };
};

const formatVoucherDuration = (days: number): string => {
  if (!Number.isFinite(days) || days <= 0) return 'Permanen';
  const parts = daysToDurationParts(days);
  return durationToLabel(parts.value, parts.unit);
};

const toLocalDateTimeInput = (iso?: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const buildFutureLocalDateTime = (hoursFromNow: number): string => {
  const d = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000);
  return toLocalDateTimeInput(d.toISOString());
};

const isVoucherExpired = (v: VoucherItem): boolean => {
  if (!v.expiresAt) return false;
  const parsed = Date.parse(v.expiresAt);
  return !Number.isNaN(parsed) && parsed <= Date.now();
};

interface AdminPanelProps {
  user: AppUser | null;
  authLoading?: boolean;
  features: FeatureFlag[];
  planSettings: PlanSettings;
  planPackages: PlanPackage[];
  branding: SiteBranding;
  seoAds: SiteSeoAdsSettings;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onNavigateEditor: () => void;
  onNavigateDashboard: () => void;
  onOpenAdminLogin: () => void;
  onFeaturesUpdated: (features: FeatureFlag[]) => void;
  onPlanSettingsUpdated: (settings: PlanSettings) => void;
  onPlanPackagesUpdated: (packages: PlanPackage[]) => void;
  onBrandingUpdated: (branding: SiteBranding) => void;
  onSeoAdsUpdated: (seoAds: SiteSeoAdsSettings) => void;
  onLogout: () => Promise<void>;
  onToast: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  user,
  authLoading = false,
  features,
  planSettings,
  planPackages,
  branding,
  seoAds,
  darkMode,
  onToggleDarkMode,
  onNavigateEditor,
  onNavigateDashboard,
  onOpenAdminLogin,
  onFeaturesUpdated,
  onPlanSettingsUpdated,
  onPlanPackagesUpdated,
  onBrandingUpdated,
  onSeoAdsUpdated,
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

  // Plan Packages builder state
  const [syncingAllToLowest, setSyncingAllToLowest] = useState(false);

  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);
  const [pkgName, setPkgName] = useState('');
  const [pkgTagline, setPkgTagline] = useState('');
  const [pkgTier, setPkgTier] = useState<PlanTier>('premium');
  const [pkgDurationValue, setPkgDurationValue] = useState(1);
  const [pkgDurationUnit, setPkgDurationUnit] = useState<DurationUnit>('month');
  const [pkgPriceIdr, setPkgPriceIdr] = useState(49000);
  const [pkgUseManualNormal, setPkgUseManualNormal] = useState(false);
  const [pkgNormalPriceIdr, setPkgNormalPriceIdr] = useState(0);
  const [pkgBadgeText, setPkgBadgeText] = useState('');
  const [pkgPopular, setPkgPopular] = useState(false);
  const [pkgSortOrder, setPkgSortOrder] = useState(10);
  const [pkgFeatureKeys, setPkgFeatureKeys] = useState<string[]>(() => features.map((f) => f.featureKey));
  const [pkgBenefits, setPkgBenefits] = useState<string[]>([
    'Akses seluruh alat edit PDF & kunci font 100% identik',
    'Penyimpanan Cloud Dashboard & berbagi tautan publik',
  ]);
  const [newBenefitInput, setNewBenefitInput] = useState('');
  const [savingPkg, setSavingPkg] = useState(false);
  const [busyPkgId, setBusyPkgId] = useState<string | null>(null);
  const [confirmDeletePkgId, setConfirmDeletePkgId] = useState<string | null>(null);
  const pkgFormRef = useRef<HTMLFormElement | null>(null);
  const pkgNameInputRef = useRef<HTMLInputElement | null>(null);

  // Feature search, filter & mutation tracking
  const [featureSearch, setFeatureSearch] = useState('');
  const [featureFilter, setFeatureFilter] = useState<'all' | 'free' | 'premium' | 'ad_unlockable' | 'disabled'>('all');
  const [busyFeatureKey, setBusyFeatureKey] = useState<string | null>(null);
  const [adDurationDrafts, setAdDurationDrafts] = useState<Record<string, { hours: number; minutes: number }>>({});

  const filteredFeatures = useMemo(() => {
    const q = featureSearch.trim().toLowerCase();
    return features.filter((f) => {
      if (featureFilter === 'free' && f.tier !== 'free') return false;
      if (featureFilter === 'premium' && f.tier !== 'premium') return false;
      if (featureFilter === 'ad_unlockable' && !(f.tier === 'premium' && f.unlockableViaAd)) return false;
      if (featureFilter === 'disabled' && f.enabled) return false;
      if (!q) return true;
      return (
        f.label.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.featureKey.toLowerCase().includes(q)
      );
    });
  }, [features, featureSearch, featureFilter]);

  // User filter & mutation
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'premium' | 'free' | 'admin'>('all');
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Voucher create form (Manual & Auto Generator)
  const [voucherMode, setVoucherMode] = useState<'manual' | 'auto'>('manual');
  const [vCode, setVCode] = useState('');
  const [vPrefix, setVPrefix] = useState('PRO');
  const [vCodeLength, setVCodeLength] = useState(8);
  const [vQuantity, setVQuantity] = useState(5);
  const [vDesc, setVDesc] = useState('');
  const [vType, setVType] = useState<VoucherType>('free_premium');
  const [vDiscount, setVDiscount] = useState(50);
  const [vDurationValue, setVDurationValue] = useState(1);
  const [vDurationUnit, setVDurationUnit] = useState<VoucherDurationUnit>('month');
  const [vMaxUses, setVMaxUses] = useState(100);
  const [vExpiryMode, setVExpiryMode] = useState<'permanent' | 'scheduled'>('permanent');
  const [vExpiresAt, setVExpiresAt] = useState('');
  const [creatingVoucher, setCreatingVoucher] = useState(false);
  const [lastGeneratedVouchers, setLastGeneratedVouchers] = useState<VoucherItem[]>([]);
  const [voucherSearch, setVoucherSearch] = useState('');
  const [busyVoucherId, setBusyVoucherId] = useState<string | null>(null);
  const [confirmDeleteVoucherId, setConfirmDeleteVoucherId] = useState<string | null>(null);
  const [editingExpiryVoucherId, setEditingExpiryVoucherId] = useState<string | null>(null);
  const [editingExpiryValue, setEditingExpiryValue] = useState('');
  const [redemptionSearch, setRedemptionSearch] = useState('');
  const [redemptionVoucherFilter, setRedemptionVoucherFilter] = useState('all');
  const redemptionsSectionRef = useRef<HTMLDivElement | null>(null);

  // Files delete
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [fileSearch, setFileSearch] = useState('');

  // Branding (Logo, Favicon & Site Name) form state
  const [brandingForm, setBrandingForm] = useState<SiteBranding>(branding);
  const [savingBranding, setSavingBranding] = useState(false);
  const logoUploadRef = useRef<HTMLInputElement | null>(null);
  const faviconUploadRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPlanForm(planSettings);
  }, [planSettings]);

  useEffect(() => {
    setBrandingForm(branding);
  }, [branding]);

  const optimizeUploadedBrandingImage = (file: File, maxDim: number): Promise<string> =>
    new Promise((resolve, reject) => {
      if (!file.type.startsWith('image/') || file.type.includes('svg')) {
        reject(new Error('Gunakan gambar PNG, JPG, WebP, atau ICO (bukan SVG).'));
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        reject(new Error('Ukuran file gambar maksimal 5 MB.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.onload = () => {
        const src = String(reader.result || '');
        const img = new window.Image();
        img.onerror = () => reject(new Error('File gambar tidak dapat diproses.'));
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(16, Math.round((img.width || maxDim) * scale));
          const h = Math.max(16, Math.round((img.height || maxDim) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Gagal menyiapkan kanvas gambar.'));
            return;
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);
          let out = canvas.toDataURL('image/png');
          if (out.length > 350_000) {
            out = canvas.toDataURL('image/webp', 0.9);
          }
          if (out.length > 550_000) {
            reject(new Error('Hasil gambar terlalu besar. Gunakan gambar dengan resolusi lebih kecil.'));
            return;
          }
          resolve(out);
        };
        img.src = src;
      };
      reader.readAsDataURL(file);
    });

  const handleUploadBrandingImage = async (file: File, kind: 'logo' | 'favicon') => {
    try {
      const dataUrl = await optimizeUploadedBrandingImage(file, kind === 'favicon' ? 128 : 384);
      setBrandingForm((prev) =>
        kind === 'logo' ? { ...prev, logoUrl: dataUrl } : { ...prev, faviconUrl: dataUrl }
      );
      onToast(
        kind === 'logo'
          ? 'Pratinjau logo diperbarui. Klik "Simpan Logo & Branding" untuk menerapkan.'
          : 'Pratinjau favicon diperbarui. Klik "Simpan Logo & Branding" untuk menerapkan.',
        'info'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal memproses gambar.', 'error');
    }
  };

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBranding(true);
    try {
      const payload: SiteBranding = {
        siteName: brandingForm.siteName.trim() || DEFAULT_SITE_BRANDING.siteName,
        siteTagline: brandingForm.siteTagline.trim(),
        logoUrl: brandingForm.logoUrl.trim(),
        faviconUrl: brandingForm.faviconUrl.trim() || DEFAULT_SITE_BRANDING.faviconUrl,
      };
      const res = await apiClient.updateAdminBranding(payload);
      onBrandingUpdated(res.branding);
      setBrandingForm(res.branding);
      onToast('Logo, favicon & nama brand berhasil disimpan!', 'success');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal menyimpan pengaturan branding.', 'error');
    } finally {
      setSavingBranding(false);
    }
  };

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
          if (Array.isArray(feat.planPackages)) onPlanPackagesUpdated(feat.planPackages);
        } else if (tab === 'features' || tab === 'plans') {
          const res = await apiClient.getAdminFeatures();
          onFeaturesUpdated(res.features);
          onPlanSettingsUpdated(res.planSettings);
          if (Array.isArray(res.planPackages)) onPlanPackagesUpdated(res.planPackages);
        } else if (tab === 'vouchers') {
          const [res, pkgRes] = await Promise.all([
            apiClient.getAdminVouchers(),
            apiClient.getAdminPackages().catch(() => null),
          ]);
          setVouchers(res.vouchers || []);
          setRedemptions(res.redemptions || []);
          if (pkgRes?.packages) onPlanPackagesUpdated(pkgRes.packages);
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
    [isAdmin, onFeaturesUpdated, onPlanSettingsUpdated, onPlanPackagesUpdated]
  );

  useEffect(() => {
    if (isAdmin) {
      void loadTabData(activeTab);
    }
  }, [isAdmin, activeTab, loadTabData]);

  const baseRef = useMemo(
    () => getBaseReferencePackage(planPackages, planSettings.monthlyPriceIdr),
    [planPackages, planSettings.monthlyPriceIdr]
  );

  const hasLegacyManualNormalPrices = useMemo(
    () => planPackages.some((p) => p.tier === 'premium' && p.normalPriceIdr > 0),
    [planPackages]
  );

  const pkgDurationDays = useMemo(
    () => (pkgTier === 'free' ? 0 : durationToDays(pkgDurationValue, pkgDurationUnit)),
    [pkgTier, pkgDurationValue, pkgDurationUnit]
  );

  const pkgDurationLabel = useMemo(
    () => (pkgTier === 'free' ? 'Selamanya' : durationToLabel(pkgDurationValue, pkgDurationUnit)),
    [pkgTier, pkgDurationValue, pkgDurationUnit]
  );

  const livePkgSavings = useMemo(
    () =>
      calculatePackageSavings(
        {
          id: editingPkgId || undefined,
          tier: pkgTier,
          priceIdr: pkgTier === 'free' ? 0 : pkgPriceIdr,
          normalPriceIdr: pkgTier === 'free' ? 0 : pkgUseManualNormal ? pkgNormalPriceIdr : 0,
          durationDays: pkgDurationDays,
        },
        baseRef
      ),
    [editingPkgId, pkgTier, pkgPriceIdr, pkgUseManualNormal, pkgNormalPriceIdr, pkgDurationDays, baseRef]
  );

  const vDurationDays = useMemo(
    () => (vDurationUnit === 'permanent' ? 0 : durationToDays(vDurationValue, vDurationUnit)),
    [vDurationValue, vDurationUnit]
  );

  const vDurationLabel = useMemo(
    () => (vDurationUnit === 'permanent' ? 'Permanen (Tanpa Batas Waktu)' : durationToLabel(vDurationValue, vDurationUnit)),
    [vDurationValue, vDurationUnit]
  );

  const filteredVouchers = useMemo(() => {
    const q = voucherSearch.trim().toLowerCase();
    if (!q) return vouchers;
    return vouchers.filter(
      (v) => v.code.toLowerCase().includes(q) || v.description.toLowerCase().includes(q)
    );
  }, [vouchers, voucherSearch]);

  const voucherFilterOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of vouchers) {
      counts.set(v.code, 0);
    }
    for (const r of redemptions) {
      counts.set(r.voucherCode, (counts.get(r.voucherCode) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [vouchers, redemptions]);

  const filteredRedemptions = useMemo(() => {
    const q = redemptionSearch.trim().toLowerCase();
    return redemptions.filter((r) => {
      if (redemptionVoucherFilter !== 'all' && r.voucherCode !== redemptionVoucherFilter) return false;
      if (!q) return true;
      return (
        (r.userName || '').toLowerCase().includes(q) ||
        (r.userEmail || '').toLowerCase().includes(q) ||
        r.voucherCode.toLowerCase().includes(q) ||
        (r.appliedBenefit || '').toLowerCase().includes(q)
      );
    });
  }, [redemptions, redemptionSearch, redemptionVoucherFilter]);

  const autoVoucherPreviewCode = useMemo(() => {
    const cleanPrefix = vPrefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    const len = Math.max(4, Math.min(16, Math.round(vCodeLength || 8)));
    const sampleRaw = '8K4M9X2P7R3N5W6Q'.slice(0, len);
    const formatted =
      len >= 8 ? `${sampleRaw.slice(0, Math.ceil(len / 2))}-${sampleRaw.slice(Math.ceil(len / 2))}` : sampleRaw;
    return cleanPrefix ? `${cleanPrefix}-${formatted}` : formatted;
  }, [vPrefix, vCodeLength]);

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

  const handleUpdateFeature = async (
    featureKey: string,
    patch: { tier?: PlanTier; enabled?: boolean; unlockableViaAd?: boolean; adUnlockMinutes?: number }
  ) => {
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

  const getDraftDurationParts = (f: FeatureFlag) => {
    const draft = adDurationDrafts[f.featureKey];
    if (draft) return draft;
    const total = Math.max(1, Math.min(10080, Math.round(Number(f.adUnlockMinutes ?? 60) || 60)));
    return {
      hours: Math.floor(total / 60),
      minutes: total % 60,
    };
  };

  const handleSaveAdDuration = async (f: FeatureFlag) => {
    const parts = getDraftDurationParts(f);
    const totalMinutes = Math.max(1, Math.min(10080, Math.round(parts.hours * 60 + parts.minutes)));
    await handleUpdateFeature(f.featureKey, {
      unlockableViaAd: f.unlockableViaAd ?? true,
      adUnlockMinutes: totalMinutes,
    });
    setAdDurationDrafts((prev) => {
      const next = { ...prev };
      delete next[f.featureKey];
      return next;
    });
  };

  const syncPlanSettingsFromPackages = async (nextPackages: PlanPackage[]) => {
    try {
      const lowest = getBaseReferencePackage(nextPackages, planForm.monthlyPriceIdr);
      const yearlyPkg = nextPackages.find((p) => p.active && p.tier === 'premium' && p.durationDays >= 360);
      const res = await apiClient.updatePlanSettings({
        ...planForm,
        monthlyPriceIdr: lowest.pricePerMonthIdr,
        yearlyPriceIdr: yearlyPkg ? yearlyPkg.priceIdr : Math.round(lowest.pricePerDayIdr * 365),
      });
      onPlanSettingsUpdated(res.planSettings);
    } catch {
      // Non-blocking background sync
    }
  };

  const handleSyncAllToLowestPackage = async () => {
    const targets = planPackages.filter((p) => p.tier === 'premium' && p.normalPriceIdr > 0);
    if (targets.length === 0) return;
    setSyncingAllToLowest(true);
    try {
      const results = await Promise.all(
        targets.map((p) => apiClient.updateAdminPackage(p.id, { normalPriceIdr: 0 }).catch(() => null))
      );
      let next = [...planPackages];
      for (const r of results) {
        if (r?.pkg) {
          next = next.map((p) => (p.id === r.pkg.id ? r.pkg : p));
        }
      }
      onPlanPackagesUpdated(next);
      await syncPlanSettingsFromPackages(next);
      onToast(`Semua paket kini otomatis menghitung hemat dari paket terendah (${baseRef.name}).`, 'success');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal menyinkronkan acuan paket.', 'error');
    } finally {
      setSyncingAllToLowest(false);
    }
  };

  const resetPackageForm = () => {
    setEditingPkgId(null);
    setPkgName('');
    setPkgTagline('');
    setPkgTier('premium');
    setPkgDurationValue(1);
    setPkgDurationUnit('month');
    const autoNormal = Math.round(baseRef.pricePerDayIdr * 30);
    setPkgPriceIdr(Math.max(0, autoNormal));
    setPkgUseManualNormal(false);
    setPkgNormalPriceIdr(0);
    setPkgBadgeText('');
    setPkgPopular(false);
    setPkgSortOrder(planPackages.length + 1);
    setPkgFeatureKeys(features.map((f) => f.featureKey));
    setPkgBenefits([
      'Akses seluruh alat edit PDF & kunci font 100% identik',
      'Penyimpanan Cloud Dashboard & berbagi tautan publik',
    ]);
    setNewBenefitInput('');
  };

  const handleStartEditPackage = (pkg: PlanPackage) => {
    setEditingPkgId(pkg.id);
    setPkgName(pkg.name || '');
    setPkgTagline(pkg.tagline || '');
    setPkgTier(pkg.tier);
    const parts = daysToDurationParts(pkg.durationDays > 0 ? pkg.durationDays : 30);
    setPkgDurationValue(parts.value);
    setPkgDurationUnit(parts.unit);
    setPkgPriceIdr(Number(pkg.priceIdr) || 0);
    setPkgUseManualNormal((Number(pkg.normalPriceIdr) || 0) > 0);
    setPkgNormalPriceIdr(Number(pkg.normalPriceIdr) || 0);
    setPkgBadgeText(pkg.badgeText || '');
    setPkgPopular(Boolean(pkg.isPopular));
    setPkgSortOrder(Number(pkg.sortOrder) || 0);
    setPkgFeatureKeys(Array.isArray(pkg.featureKeys) ? pkg.featureKeys : []);
    setPkgBenefits(Array.isArray(pkg.benefits) ? pkg.benefits : []);
    setNewBenefitInput('');
    onToast(`Mengedit paket "${pkg.name}" — form dibuka di atas.`, 'info');
    requestAnimationFrame(() => {
      pkgFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      pkgNameInputRef.current?.focus({ preventScroll: true });
    });
  };

  const handleAddBenefitItem = () => {
    const clean = newBenefitInput.trim().slice(0, 180);
    if (!clean) return;
    if (!pkgBenefits.includes(clean)) {
      setPkgBenefits((prev) => [...prev, clean]);
    }
    setNewBenefitInput('');
  };

  const handleTogglePkgFeature = (key: string) => {
    setPkgFeatureKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleSavePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = pkgName.trim();
    if (cleanName.length < 2) {
      onToast('Nama paket minimal 2 karakter.', 'warning');
      return;
    }
    const finalBenefits = newBenefitInput.trim()
      ? [...pkgBenefits, newBenefitInput.trim().slice(0, 180)]
      : pkgBenefits;

    const payload: Omit<PlanPackage, 'id' | 'createdAt' | 'updatedAt'> = {
      name: cleanName,
      tagline: pkgTagline.trim(),
      tier: pkgTier,
      durationDays: pkgTier === 'free' ? 0 : Math.max(1, Math.round(pkgDurationDays)),
      durationLabel: pkgDurationLabel,
      priceIdr: pkgTier === 'free' ? 0 : Math.max(0, Math.round(pkgPriceIdr)),
      normalPriceIdr: pkgTier === 'free' || !pkgUseManualNormal ? 0 : Math.max(0, Math.round(pkgNormalPriceIdr)),
      badgeText: pkgBadgeText.trim(),
      isPopular: pkgPopular,
      active: true,
      sortOrder: Math.max(0, Math.round(pkgSortOrder)),
      featureKeys: pkgFeatureKeys,
      benefits: finalBenefits,
    };

    setSavingPkg(true);
    try {
      if (editingPkgId) {
        const res = await apiClient.updateAdminPackage(editingPkgId, payload);
        if (res.pkg) {
          const next = planPackages
            .map((p) => (p.id === editingPkgId ? res.pkg : p))
            .sort((a, b) => a.sortOrder - b.sortOrder);
          onPlanPackagesUpdated(next);
          void syncPlanSettingsFromPackages(next);
          onToast(`Paket "${res.pkg.name}" berhasil diperbarui.`, 'success');
        }
      } else {
        const res = await apiClient.createAdminPackage(payload);
        if (res.pkg) {
          const next = [...planPackages, res.pkg].sort((a, b) => a.sortOrder - b.sortOrder);
          onPlanPackagesUpdated(next);
          void syncPlanSettingsFromPackages(next);
          onToast(`Paket baru "${res.pkg.name}" berhasil ditambahkan!`, 'success');
        }
      }
      resetPackageForm();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal menyimpan paket.', 'error');
    } finally {
      setSavingPkg(false);
    }
  };

  const handleTogglePackageActive = async (pkg: PlanPackage) => {
    setBusyPkgId(pkg.id);
    try {
      const res = await apiClient.updateAdminPackage(pkg.id, { active: !pkg.active });
      if (res.pkg) {
        const next = planPackages.map((p) => (p.id === pkg.id ? res.pkg : p));
        onPlanPackagesUpdated(next);
        void syncPlanSettingsFromPackages(next);
        onToast(`Paket "${pkg.name}" ${res.pkg.active ? 'diaktifkan' : 'dinonaktifkan'}.`, 'success');
      }
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal mengubah status paket.', 'error');
    } finally {
      setBusyPkgId(null);
    }
  };

  const handleDuplicatePackage = async (pkg: PlanPackage) => {
    setBusyPkgId(pkg.id);
    try {
      const res = await apiClient.createAdminPackage({
        name: `${pkg.name} (Salinan)`,
        tagline: pkg.tagline,
        tier: pkg.tier,
        durationDays: pkg.durationDays,
        durationLabel: pkg.durationLabel,
        priceIdr: pkg.priceIdr,
        normalPriceIdr: pkg.normalPriceIdr,
        badgeText: pkg.badgeText,
        isPopular: false,
        active: pkg.active,
        sortOrder: planPackages.length + 1,
        featureKeys: pkg.featureKeys,
        benefits: pkg.benefits,
      });
      if (res.pkg) {
        onPlanPackagesUpdated([...planPackages, res.pkg].sort((a, b) => a.sortOrder - b.sortOrder));
        onToast(`Paket "${pkg.name}" berhasil diduplikasi.`, 'success');
      }
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal menduplikasi paket.', 'error');
    } finally {
      setBusyPkgId(null);
    }
  };

  const handleDeletePackage = async (pkgId: string) => {
    setBusyPkgId(pkgId);
    try {
      await apiClient.deleteAdminPackage(pkgId);
      const next = planPackages.filter((p) => p.id !== pkgId);
      onPlanPackagesUpdated(next);
      void syncPlanSettingsFromPackages(next);
      if (editingPkgId === pkgId) resetPackageForm();
      setConfirmDeletePkgId(null);
      onToast('Paket berhasil dihapus.', 'success');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal menghapus paket.', 'error');
    } finally {
      setBusyPkgId(null);
    }
  };

  const handleSavePlanSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPlan(true);
    try {
      const yearlyPkg = planPackages.find((p) => p.tier === 'premium' && p.durationDays >= 360);
      const res = await apiClient.updatePlanSettings({
        ...planForm,
        monthlyPriceIdr: baseRef.pricePerMonthIdr,
        yearlyPriceIdr: yearlyPkg ? yearlyPkg.priceIdr : Math.round(baseRef.pricePerDayIdr * 365),
      });
      onPlanSettingsUpdated(res.planSettings);
      onToast('Pengaturan kuota file Cloud berhasil disimpan.', 'success');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal menyimpan kuota Cloud.', 'error');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    let resolvedExpiresAt: string | null = null;
    if (vExpiryMode === 'scheduled') {
      if (!vExpiresAt.trim() || Number.isNaN(Date.parse(vExpiresAt))) {
        onToast('Pilih tanggal & jam kadaluarsa yang valid, atau ubah ke Permanen (s/d kuota habis).', 'warning');
        return;
      }
      resolvedExpiresAt = new Date(vExpiresAt).toISOString();
    }

    setCreatingVoucher(true);
    try {
      if (voucherMode === 'auto') {
        const qty = Math.max(1, Math.min(50, Math.round(vQuantity || 1)));
        const res = await apiClient.generateAdminVouchers({
          prefix: vPrefix.trim(),
          codeLength: vCodeLength,
          quantity: qty,
          description: vDesc.trim() || `Voucher Promo ${vDurationLabel}`,
          voucherType: vType,
          discountValue: vType === 'free_premium' ? 100 : vDiscount,
          durationDays: vDurationDays,
          maxUses: vMaxUses,
          expiresAt: resolvedExpiresAt,
        });
        if (res.vouchers?.length) {
          setVouchers((prev) => [...res.vouchers, ...prev]);
          setLastGeneratedVouchers(res.vouchers);
        }
        setVDesc('');
        setVExpiresAt('');
        setVExpiryMode('permanent');
        onToast(`${res.count} kode voucher otomatis berhasil dibuat!`, 'success');
      } else {
        const cleanCode = vCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        if (cleanCode.length < 3) {
          onToast('Kode voucher minimal 3 karakter (huruf/angka).', 'warning');
          setCreatingVoucher(false);
          return;
        }
        const res = await apiClient.createAdminVoucher({
          code: cleanCode,
          description: vDesc.trim() || `Voucher ${cleanCode} (${vDurationLabel})`,
          voucherType: vType,
          discountValue: vType === 'free_premium' ? 100 : vDiscount,
          durationDays: vDurationDays,
          maxUses: vMaxUses,
          expiresAt: resolvedExpiresAt,
        });
        if (res.voucher) {
          setVouchers((prev) => [res.voucher, ...prev]);
        }
        setVCode('');
        setVDesc('');
        setVExpiresAt('');
        setVExpiryMode('permanent');
        onToast(`Voucher "${cleanCode}" berhasil dibuat!`, 'success');
      }
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal membuat voucher.', 'error');
    } finally {
      setCreatingVoucher(false);
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`${label} disalin ke clipboard.`, 'success');
    } catch {
      onToast('Gagal menyalin otomatis. Salin kode secara manual.', 'warning');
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

  const handleExpireVoucherNow = async (v: VoucherItem) => {
    setBusyVoucherId(v.id);
    try {
      const res = await apiClient.updateAdminVoucher(v.id, {
        active: false,
        expiresAt: new Date().toISOString(),
      });
      if (res.voucher) {
        setVouchers((prev) => prev.map((x) => (x.id === v.id ? res.voucher : x)));
        if (editingExpiryVoucherId === v.id) setEditingExpiryVoucherId(null);
        onToast(`Voucher ${v.code} langsung dikadaluarsakan.`, 'warning');
      }
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal mengkadaluarsakan voucher.', 'error');
    } finally {
      setBusyVoucherId(null);
    }
  };

  const handleMakeVoucherPermanent = async (v: VoucherItem) => {
    setBusyVoucherId(v.id);
    try {
      const res = await apiClient.updateAdminVoucher(v.id, {
        active: true,
        expiresAt: null,
      });
      if (res.voucher) {
        setVouchers((prev) => prev.map((x) => (x.id === v.id ? res.voucher : x)));
        if (editingExpiryVoucherId === v.id) setEditingExpiryVoucherId(null);
        onToast(`Voucher ${v.code} diaktifkan permanen hingga kuota habis.`, 'success');
      }
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal memperbarui masa berlaku voucher.', 'error');
    } finally {
      setBusyVoucherId(null);
    }
  };

  const handleStartEditVoucherExpiry = (v: VoucherItem) => {
    setEditingExpiryVoucherId(v.id);
    setEditingExpiryValue(v.expiresAt ? toLocalDateTimeInput(v.expiresAt) : buildFutureLocalDateTime(24 * 7));
  };

  const handleSaveVoucherExpiry = async (v: VoucherItem, nextValue: string | null) => {
    let iso: string | null = null;
    if (nextValue !== null) {
      if (!nextValue.trim() || Number.isNaN(Date.parse(nextValue))) {
        onToast('Tanggal & jam kadaluarsa tidak valid.', 'warning');
        return;
      }
      iso = new Date(nextValue).toISOString();
    }
    setBusyVoucherId(v.id);
    try {
      const isFuture = !iso || Date.parse(iso) > Date.now();
      const res = await apiClient.updateAdminVoucher(v.id, {
        expiresAt: iso,
        active: isFuture ? true : false,
      });
      if (res.voucher) {
        setVouchers((prev) => prev.map((x) => (x.id === v.id ? res.voucher : x)));
        setEditingExpiryVoucherId(null);
        onToast(
          iso
            ? `Masa berlaku voucher ${v.code} diatur hingga ${formatDateTimeId(iso)}.`
            : `Voucher ${v.code} diubah menjadi permanen sampai kuota habis.`,
          'success'
        );
      }
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Gagal menyimpan kadaluarsa voucher.', 'error');
    } finally {
      setBusyVoucherId(null);
    }
  };

  const handleViewVoucherUsers = (voucherCode: string) => {
    setRedemptionVoucherFilter(voucherCode);
    setRedemptionSearch('');
    redemptionsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
            <span>{branding.siteName}</span>
          </button>
          <button
            type="button"
            onClick={onOpenAdminLogin}
            className="px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold whitespace-nowrap"
          >
            Masuk Akun Admin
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
                Silakan masuk menggunakan akun Administrator untuk mengelola fitur, paket harga, voucher, logo, dan pengguna.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={onOpenAdminLogin}
                className="px-5 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold"
              >
                Masuk Sekarang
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
    { id: 'branding', label: 'Logo & Favicon', icon: <ImageIcon className="w-4 h-4" /> },
    { id: 'seo', label: 'SEO, AdSense & Ad Manager', icon: <Globe className="w-4 h-4" /> },
    { id: 'affiliate', label: 'Shopee Affiliate', icon: <ShoppingBag className="w-4 h-4" /> },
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
          {branding.logoUrl ? (
            <img
              src={branding.logoUrl}
              alt={branding.siteName}
              className="w-8 h-8 rounded-xl object-contain bg-white border border-slate-200/80 dark:border-slate-700/80 p-0.5 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-xl bg-slate-900 dark:bg-foxit-500 text-white flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" />
            </div>
          )}
          <span className="font-extrabold text-sm tracking-tight whitespace-nowrap truncate">
            Admin {branding.siteName}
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
                  <p className="text-xs text-slate-500 dark:text-slate-400">Paket Terendah (Acuan)</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">
                    {formatIdr(baseRef.priceIdr)}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums truncate">
                    {baseRef.name} · /{baseRef.durationLabel}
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
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold">Kontrol Fitur Free &amp; Premium</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Perubahan tier atau status aktif langsung tersimpan ke Cloudflare D1 dan diterapkan di editor.
                    </p>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {filteredFeatures.length} / {features.length} fitur
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[220px] max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={featureSearch}
                      onChange={(e) => setFeatureSearch(e.target.value)}
                      placeholder="Cari fitur, kategori, atau deskripsi..."
                      aria-label="Cari fitur Free dan Premium"
                      className="w-full pl-9 pr-8 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40 focus:border-foxit-500"
                    />
                    {featureSearch && (
                      <button
                        type="button"
                        onClick={() => setFeatureSearch('')}
                        aria-label="Hapus kata kunci pencarian"
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                    {(['all', 'free', 'premium', 'ad_unlockable', 'disabled'] as const).map((flt) => (
                      <button
                        key={flt}
                        type="button"
                        onClick={() => setFeatureFilter(flt)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          featureFilter === flt
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {flt === 'all'
                          ? 'Semua'
                          : flt === 'free'
                            ? 'Free'
                            : flt === 'premium'
                              ? 'Premium'
                              : flt === 'ad_unlockable'
                                ? 'Bisa via Iklan'
                                : 'Nonaktif'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                      <th className="py-3 px-4">Fitur</th>
                      <th className="py-3 px-3">Kategori</th>
                      <th className="py-3 px-3">Tier Paket</th>
                      <th className="py-3 px-3">Buka via Iklan &amp; Durasi</th>
                      <th className="py-3 px-4 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredFeatures.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                          <p className="font-semibold text-slate-700 dark:text-slate-300">
                            Tidak ada fitur yang cocok dengan pencarian Anda.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setFeatureSearch('');
                              setFeatureFilter('all');
                            }}
                            className="mt-2.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-foxit-600 dark:text-foxit-400"
                          >
                            Reset Pencarian
                          </button>
                        </td>
                      </tr>
                    ) : (
                      filteredFeatures.map((f) => {
                        const busy = busyFeatureKey === f.featureKey;
                        const savedMins = Math.max(1, Math.min(10080, Math.round(Number(f.adUnlockMinutes ?? 60) || 60)));
                        const draftParts = getDraftDurationParts(f);
                        const draftTotalMins = Math.max(
                          1,
                          Math.min(10080, Math.round(draftParts.hours * 60 + draftParts.minutes)),
                        );
                        const durationDirty = draftTotalMins !== savedMins;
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
                            <td className="py-3 px-3">
                              {f.tier === 'free' ? (
                                <span className="text-[11px] text-slate-400 dark:text-slate-500 whitespace-nowrap">
                                  Sudah gratis (Free)
                                </span>
                              ) : (
                                <div className="flex flex-col gap-1.5 min-w-[235px]">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        void handleUpdateFeature(f.featureKey, {
                                          unlockableViaAd: !f.unlockableViaAd,
                                        })
                                      }
                                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                                        f.unlockableViaAd
                                          ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                                          : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                      }`}
                                    >
                                      {f.unlockableViaAd ? 'Buka via Iklan: Aktif' : 'Iklan: Nonaktif'}
                                    </button>
                                    {f.unlockableViaAd && (
                                      <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 whitespace-nowrap">
                                        <Clock className="w-3 h-3" />
                                        {formatUnlockDurationText(savedMins)}
                                      </span>
                                    )}
                                  </div>

                                  {f.unlockableViaAd && (
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                                        <input
                                          type="number"
                                          min={0}
                                          max={168}
                                          value={draftParts.hours}
                                          onChange={(e) => {
                                            const hrs = Math.max(0, Math.min(168, Math.round(Number(e.target.value) || 0)));
                                            setAdDurationDrafts((prev) => ({
                                              ...prev,
                                              [f.featureKey]: {
                                                hours: hrs,
                                                minutes: draftParts.minutes,
                                              },
                                            }));
                                          }}
                                          aria-label={`Jam buka iklan untuk ${f.label}`}
                                          className="w-12 px-1.5 py-1 rounded-md text-[11px] font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                                        />
                                        <span>jam</span>
                                      </label>
                                      <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                                        <input
                                          type="number"
                                          min={0}
                                          max={59}
                                          value={draftParts.minutes}
                                          onChange={(e) => {
                                            const mins = Math.max(0, Math.min(59, Math.round(Number(e.target.value) || 0)));
                                            setAdDurationDrafts((prev) => ({
                                              ...prev,
                                              [f.featureKey]: {
                                                hours: draftParts.hours,
                                                minutes: mins,
                                              },
                                            }));
                                          }}
                                          aria-label={`Menit buka iklan untuk ${f.label}`}
                                          className="w-12 px-1.5 py-1 rounded-md text-[11px] font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                                        />
                                        <span>mnt</span>
                                      </label>
                                      <button
                                        type="button"
                                        disabled={busy || !durationDirty}
                                        onClick={() => void handleSaveAdDuration(f)}
                                        className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                          durationDirty
                                            ? 'bg-foxit-500 hover:bg-foxit-600 text-white'
                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-default'
                                        }`}
                                      >
                                        Simpan
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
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
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 3. PLANS & PACKAGES MANAGER */}
          {activeTab === 'plans' && (
            <div className="space-y-6">
              {/* Create / Edit Custom Package Form */}
              <form
                ref={pkgFormRef}
                onSubmit={(e) => void handleSavePackage(e)}
                className={`bg-white dark:bg-slate-900 border rounded-xl p-5 sm:p-6 space-y-5 scroll-mt-4 transition-all ${
                  editingPkgId
                    ? 'border-foxit-500 ring-2 ring-foxit-500/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold flex items-center gap-1.5">
                      <Crown className="w-4 h-4 text-foxit-500" />
                      <span>
                        {editingPkgId ? `Edit Paket: ${pkgName || 'Langganan'}` : 'Tambah Paket Baru & Kalkulator Hemat'}
                      </span>
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Penghematan otomatis dihitung dari paket berbayar paling rendah:{' '}
                      <strong className="text-slate-700 dark:text-slate-200">
                        {baseRef.name} ({formatIdr(baseRef.priceIdr)}/{baseRef.durationLabel})
                      </strong>
                      .
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {hasLegacyManualNormalPrices && (
                      <button
                        type="button"
                        disabled={syncingAllToLowest}
                        onClick={() => void handleSyncAllToLowestPackage()}
                        className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 disabled:opacity-50"
                      >
                        {syncingAllToLowest ? 'Menyinkronkan...' : 'Hitung Ulang Semua dari Paket Terendah'}
                      </button>
                    )}
                    {editingPkgId && (
                      <button
                        type="button"
                        onClick={resetPackageForm}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Batal Edit
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Nama Paket
                    </label>
                    <input
                      ref={pkgNameInputRef}
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={pkgName}
                      onChange={(e) => setPkgName(e.target.value)}
                      placeholder="Mis. Premium 3 Bulan, Paket 6 Bulan, Paket Tahunan Pro"
                      className="w-full px-3.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Tier Paket
                    </label>
                    <select
                      value={pkgTier}
                      onChange={(e) => {
                        const nextTier = e.target.value as PlanTier;
                        setPkgTier(nextTier);
                        if (nextTier === 'free') {
                          setPkgPriceIdr(0);
                          setPkgNormalPriceIdr(0);
                          setPkgUseManualNormal(false);
                          setPkgFeatureKeys(features.filter((f) => f.tier === 'free').map((f) => f.featureKey));
                        } else {
                          const nextDays = durationToDays(pkgDurationValue, pkgDurationUnit);
                          if (pkgPriceIdr === 0) {
                            setPkgPriceIdr(Math.round(baseRef.pricePerDayIdr * nextDays));
                          }
                          setPkgFeatureKeys(features.map((f) => f.featureKey));
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="premium">Premium (Berbayar)</option>
                      <option value="free">Free (Gratis)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Label Promo / Badge (Opsional)
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={pkgBadgeText}
                      onChange={(e) => setPkgBadgeText(e.target.value)}
                      placeholder="Mis. Paling Hemat / Terlaris"
                      className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Deskripsi Singkat / Tagline Paket
                    </label>
                    <input
                      type="text"
                      maxLength={180}
                      value={pkgTagline}
                      onChange={(e) => setPkgTagline(e.target.value)}
                      placeholder="Mis. Cocok untuk tim kantor, UMKM, dan penggunaan dokumen intensif"
                      className="w-full px-3.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Urutan Tampil
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      value={pkgSortOrder}
                      onChange={(e) => setPkgSortOrder(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>

                  {pkgTier === 'premium' && (
                    <>
                      <div className="sm:col-span-2">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            Durasi Paket
                          </label>
                          <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {pkgDurationLabel} ({pkgDurationDays} Hari)
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={1}
                            max={pkgDurationUnit === 'year' ? 10 : pkgDurationUnit === 'month' ? 120 : 3650}
                            value={pkgDurationValue}
                            onChange={(e) => {
                              const nextVal = Math.max(1, Math.round(Number(e.target.value) || 1));
                              setPkgDurationValue(nextVal);
                              if (pkgUseManualNormal) {
                                setPkgNormalPriceIdr(
                                  Math.round(baseRef.pricePerDayIdr * durationToDays(nextVal, pkgDurationUnit))
                                );
                              }
                            }}
                            placeholder="1"
                            className="w-28 sm:w-32 px-3 py-2 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                          />
                          <select
                            value={pkgDurationUnit}
                            onChange={(e) => {
                              const nextUnit = e.target.value as DurationUnit;
                              setPkgDurationUnit(nextUnit);
                              if (pkgUseManualNormal) {
                                setPkgNormalPriceIdr(
                                  Math.round(baseRef.pricePerDayIdr * durationToDays(pkgDurationValue, nextUnit))
                                );
                              }
                            }}
                            className="flex-1 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                          >
                            <option value="day">Hari</option>
                            <option value="month">Bulan</option>
                            <option value="year">Tahun</option>
                          </select>
                        </div>
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {(
                            [
                              { v: 1, u: 'day', l: '1 Hari' },
                              { v: 7, u: 'day', l: '7 Hari' },
                              { v: 1, u: 'month', l: '1 Bulan' },
                              { v: 3, u: 'month', l: '3 Bulan' },
                              { v: 6, u: 'month', l: '6 Bulan' },
                              { v: 1, u: 'year', l: '1 Tahun' },
                            ] as const
                          ).map((p) => {
                            const activePreset = pkgDurationValue === p.v && pkgDurationUnit === p.u;
                            return (
                              <button
                                key={p.l}
                                type="button"
                                onClick={() => {
                                  setPkgDurationValue(p.v);
                                  setPkgDurationUnit(p.u);
                                  if (pkgUseManualNormal) {
                                    setPkgNormalPriceIdr(
                                      Math.round(baseRef.pricePerDayIdr * durationToDays(p.v, p.u))
                                    );
                                  }
                                }}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors ${
                                  activePreset
                                    ? 'bg-foxit-500 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 hover:bg-foxit-50 dark:hover:bg-foxit-500/20 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {p.l}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Harga Paket (Rp)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step={500}
                          value={pkgPriceIdr}
                          onChange={(e) => setPkgPriceIdr(Number(e.target.value))}
                          className="w-full px-3 py-2 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            Harga Pembanding (Rp)
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              if (pkgUseManualNormal) {
                                setPkgUseManualNormal(false);
                                setPkgNormalPriceIdr(0);
                              } else {
                                setPkgUseManualNormal(true);
                                setPkgNormalPriceIdr(Math.round(baseRef.pricePerDayIdr * Math.max(1, pkgDurationDays)));
                              }
                            }}
                            className="text-[10px] font-semibold text-foxit-600 dark:text-foxit-400 hover:underline"
                          >
                            {pkgUseManualNormal ? 'Pakai otomatis' : 'Atur manual'}
                          </button>
                        </div>
                        {pkgUseManualNormal ? (
                          <input
                            type="number"
                            min={0}
                            step={500}
                            value={pkgNormalPriceIdr}
                            onChange={(e) => setPkgNormalPriceIdr(Number(e.target.value))}
                            className="w-full px-3 py-2 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                          />
                        ) : (
                          <div className="px-3 py-2 rounded-xl text-xs font-mono tabular-nums bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
                            <span className="font-bold">{formatIdr(livePkgSavings.referencePriceIdr)}</span>
                            <span className="text-[10px] font-sans text-emerald-700/80 dark:text-emerald-400/80">
                              Otomatis
                            </span>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* Live Savings Calculator Summary */}
                {pkgTier === 'premium' && (
                  <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <Calculator className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                          Kalkulator Hemat (Acuan: {baseRef.name})
                        </p>
                        <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 tabular-nums">
                          Normal {formatIdr(livePkgSavings.referencePriceIdr)} → Harga paket {formatIdr(pkgPriceIdr)}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
                      <div className="px-3 py-1.5 rounded-lg bg-white/90 dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-sans">Total Hemat</span>
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          {livePkgSavings.savingsIdr > 0
                            ? `${formatIdr(livePkgSavings.savingsIdr)} (${livePkgSavings.savingsPercent}%)`
                            : 'Rp 0 (0%)'}
                        </span>
                      </div>
                      <div className="px-3 py-1.5 rounded-lg bg-white/90 dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-sans">Biaya Efektif</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {formatIdr(livePkgSavings.pricePerMonthIdr)}/bln · {formatIdr(livePkgSavings.pricePerDayIdr)}/hr
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Feature Picker */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Fitur yang Termasuk ({pkgFeatureKeys.length}/{features.length} dipilih)
                    </label>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setPkgFeatureKeys(features.map((f) => f.featureKey))}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold text-slate-700 dark:text-slate-200"
                      >
                        Pilih Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => setPkgFeatureKeys(features.filter((f) => f.tier === 'free').map((f) => f.featureKey))}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold text-slate-700 dark:text-slate-200"
                      >
                        Hanya Free
                      </button>
                      <button
                        type="button"
                        onClick={() => setPkgFeatureKeys([])}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold text-slate-500"
                      >
                        Kosongkan
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {features.map((f) => {
                      const checked = pkgFeatureKeys.includes(f.featureKey);
                      return (
                        <button
                          key={f.featureKey}
                          type="button"
                          onClick={() => handleTogglePkgFeature(f.featureKey)}
                          className={`flex items-start gap-2 p-2.5 rounded-xl border text-left text-xs transition-colors ${
                            checked
                              ? 'border-foxit-500/60 bg-foxit-50/70 dark:bg-foxit-500/15 text-slate-900 dark:text-white'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                              checked
                                ? 'bg-foxit-500 border-foxit-500 text-white'
                                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <span className="min-w-0">
                            <span className="font-semibold block truncate">{f.label}</span>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              {f.category} · {f.tier === 'premium' ? 'Pro' : 'Free'}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Benefits List Builder */}
                <div className="space-y-2.5">
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                    Keuntungan / Benefit Utama Paket ({pkgBenefits.length})
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={180}
                      value={newBenefitInput}
                      onChange={(e) => setNewBenefitInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddBenefitItem();
                        }
                      }}
                      placeholder="Ketik keuntungan paket (mis. Dukungan prioritas 24/7, Kuota Cloud 200 file...)"
                      className="flex-1 px-3.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                    <button
                      type="button"
                      onClick={handleAddBenefitItem}
                      className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold whitespace-nowrap"
                    >
                      + Tambah Poin
                    </button>
                  </div>
                  {pkgBenefits.length > 0 && (
                    <ul className="space-y-1.5">
                      {pkgBenefits.map((b, idx) => (
                        <li
                          key={`${b}-${idx}`}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 text-xs"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span className="text-slate-700 dark:text-slate-200">{b}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setPkgBenefits((prev) => prev.filter((_, i) => i !== idx))}
                            title="Hapus keuntungan"
                            className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pkgPopular}
                      onChange={(e) => setPkgPopular(e.target.checked)}
                      className="rounded border-slate-300 accent-foxit-500"
                    />
                    <span>Tandai sebagai Paket Rekomendasi / Populer</span>
                  </label>
                  <button
                    type="submit"
                    disabled={savingPkg}
                    className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {savingPkg ? <Loader2 className="w-4 h-4 animate-spin" /> : editingPkgId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                    <span>{editingPkgId ? 'Simpan Perubahan Paket' : 'Tambah Paket Baru'}</span>
                  </button>
                </div>
              </form>

              {/* Existing Packages List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Daftar Paket Langganan ({planPackages.length})
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Paket aktif otomatis tampil di Modal Premium &amp; Dashboard Pengguna
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {planPackages.map((pkg) => {
                    const sav = calculatePackageSavings(pkg, baseRef);
                    const busy = busyPkgId === pkg.id;
                    const matchedFeatures = features.filter((f) => pkg.featureKeys.includes(f.featureKey));
                    return (
                      <div
                        key={pkg.id}
                        className={`p-5 rounded-xl bg-white dark:bg-slate-900 border flex flex-col justify-between gap-4 ${
                          sav.isBasePackage
                            ? 'border-blue-500/60 ring-1 ring-blue-500/15'
                            : pkg.isPopular
                              ? 'border-foxit-500/70 ring-1 ring-foxit-500/20'
                              : 'border-slate-200 dark:border-slate-800'
                        } ${!pkg.active ? 'opacity-65' : ''}`}
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <h4 className="text-sm font-bold text-slate-900 dark:text-white">{pkg.name}</h4>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                    pkg.tier === 'premium'
                                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {pkg.tier}
                                </span>
                                {sav.isBasePackage && (
                                  <span className="px-2 py-0.5 rounded-md bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-bold">
                                    Paket Terendah (Acuan)
                                  </span>
                                )}
                                {pkg.badgeText && pkg.badgeText.toLowerCase() !== 'paket awal' && (
                                  <span className="px-2 py-0.5 rounded-md bg-foxit-500/12 text-foxit-700 dark:text-foxit-300 text-[10px] font-bold">
                                    {pkg.badgeText}
                                  </span>
                                )}
                                {!pkg.active && (
                                  <span className="px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-500 text-[10px] font-semibold">
                                    Nonaktif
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

                          {/* Savings Pill */}
                          {pkg.tier === 'premium' && (
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                              {sav.isBasePackage && sav.savingsIdr === 0 ? (
                                <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/70 text-blue-700 dark:text-blue-300 font-semibold font-sans">
                                  Acuan harga paket lain
                                </span>
                              ) : sav.savingsIdr > 0 ? (
                                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-400 font-bold">
                                  Hemat {formatIdr(sav.savingsIdr)} ({sav.savingsPercent}%)
                                </span>
                              ) : (
                                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-sans">
                                  Tarif standar
                                </span>
                              )}
                              <span className="text-slate-500 dark:text-slate-400">
                                Setara {formatIdr(sav.pricePerMonthIdr)}/bln
                              </span>
                            </div>
                          )}

                          {/* Benefits */}
                          {pkg.benefits.length > 0 && (
                            <div className="space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
                              <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Keuntungan:</p>
                              <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                                {pkg.benefits.map((b, i) => (
                                  <li key={i} className="flex items-start gap-1.5">
                                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                    <span>{b}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Included Features */}
                          <div className="space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
                            <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                              Fitur Termasuk ({matchedFeatures.length}):
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {matchedFeatures.map((f) => (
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

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleStartEditPackage(pkg)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold transition-colors ${
                                editingPkgId === pkg.id
                                  ? 'bg-foxit-500 text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              <Pencil className="w-3 h-3" />
                              <span>{editingPkgId === pkg.id ? 'Sedang Diedit' : 'Edit'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDuplicatePackage(pkg)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Duplikat</span>
                            </button>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTogglePackageActive(pkg)}
                              className={`px-2.5 py-1.5 rounded-lg font-semibold border ${
                                pkg.active
                                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500'
                              }`}
                            >
                              {pkg.active ? 'Aktif' : 'Nonaktif'}
                            </button>
                            {confirmDeletePkgId === pkg.id ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeletePackage(pkg.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white font-semibold"
                              >
                                Hapus?
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmDeletePkgId(pkg.id)}
                                title="Hapus paket"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Cloud Quota Settings Only (Pricing now driven directly by Paket Awal above) */}
              <form
                onSubmit={(e) => void handleSavePlanSettings(e)}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5"
              >
                <div>
                  <h2 className="text-sm font-bold">Pengaturan Kuota Cloud Free &amp; Premium</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Atur batas jumlah file dan ukuran maksimal dokumen Cloud untuk pengguna Free dan Premium.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
                    className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 text-xs font-semibold disabled:opacity-50"
                  >
                    {savingPlan ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>Simpan Kuota Cloud</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* 4. VOUCHERS (MANUAL & AUTO GENERATOR) */}
          {activeTab === 'vouchers' && (
            <div className="space-y-6">
              {/* Create / Generate Voucher Form */}
              <form
                onSubmit={(e) => void handleCreateVoucher(e)}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Ticket className="w-4 h-4 text-foxit-500" />
                    <h2 className="text-sm font-bold">Buat &amp; Generate Kode Voucher</h2>
                  </div>
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs">
                    <button
                      type="button"
                      onClick={() => setVoucherMode('manual')}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition-colors flex items-center gap-1.5 ${
                        voucherMode === 'manual'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Manual</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setVoucherMode('auto');
                        if (vMaxUses === 100) setVMaxUses(1);
                      }}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition-colors flex items-center gap-1.5 ${
                        voucherMode === 'auto'
                          ? 'bg-foxit-500 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>Generate Otomatis</span>
                    </button>
                  </div>
                </div>

                {/* Manual Mode vs Auto Mode Code Inputs */}
                {voucherMode === 'manual' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Kode Voucher Manual
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          required
                          minLength={3}
                          maxLength={32}
                          value={vCode}
                          onChange={(e) => setVCode(e.target.value.toUpperCase())}
                          placeholder="PROMO2026"
                          className="flex-1 px-3 py-2 rounded-xl text-xs font-mono uppercase bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                        />
                        <button
                          type="button"
                          onClick={() => setVCode(generateRandomVoucherCode(vPrefix || 'PRO', 8))}
                          title="Isi kode acak otomatis"
                          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 whitespace-nowrap"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-foxit-500" />
                          <span>Acak</span>
                        </button>
                      </div>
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
                  </div>
                ) : (
                  <div className="space-y-3 p-4 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Prefix Kode (Opsional)
                        </label>
                        <input
                          type="text"
                          maxLength={12}
                          value={vPrefix}
                          onChange={(e) => setVPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                          placeholder="PRO / VIP / HEMAT"
                          className="w-full px-3 py-2 rounded-xl text-xs font-mono uppercase bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Jumlah Kode (1–50)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={vQuantity}
                          onChange={(e) => setVQuantity(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                          className="w-full px-3 py-2 rounded-xl text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                        <div className="flex gap-1 mt-1">
                          {[1, 5, 10, 25].map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => setVQuantity(q)}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                                vQuantity === q
                                  ? 'bg-foxit-500 text-white'
                                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {q}x
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Panjang Karakter Acak
                        </label>
                        <select
                          value={vCodeLength}
                          onChange={(e) => setVCodeLength(Number(e.target.value))}
                          className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        >
                          <option value={6}>6 karakter</option>
                          <option value={8}>8 karakter (XXXX-XXXX)</option>
                          <option value={10}>10 karakter</option>
                          <option value={12}>12 karakter</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Tipe Voucher
                        </label>
                        <select
                          value={vType}
                          onChange={(e) => setVType(e.target.value as VoucherType)}
                          className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        >
                          <option value="free_premium">Gratis Premium</option>
                          <option value="discount_percent">Diskon Persen (%)</option>
                          <option value="discount_fixed">Potongan Rupiah (Rp)</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400 pt-1">
                      <span>
                        Preview format kode:{' '}
                        <strong className="font-mono text-slate-900 dark:text-white bg-white dark:bg-slate-900 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700">
                          {autoVoucherPreviewCode}
                        </strong>
                      </span>
                      {vType !== 'free_premium' && (
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">
                            {vType === 'discount_percent' ? 'Diskon (%)' : 'Potongan (Rp)'}:
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={vType === 'discount_percent' ? 100 : 10000000}
                            value={vDiscount}
                            onChange={(e) => setVDiscount(Number(e.target.value))}
                            className="w-28 px-2.5 py-1 rounded-lg text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Shared Voucher Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
                  {/* Durasi Akses Premium ([angka] + [Hari | Bulan | Tahun | Permanen]) */}
                  <div className="sm:col-span-2 lg:col-span-5">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Durasi Akses Premium
                    </label>
                    <div className="flex items-stretch gap-1.5">
                      {vDurationUnit === 'permanent' ? (
                        <div className="flex-1 flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300">
                          <InfinityIcon className="w-4 h-4 shrink-0" />
                          <span>Tanpa Batas Waktu</span>
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={1}
                          max={vDurationUnit === 'year' ? 10 : vDurationUnit === 'month' ? 120 : 3650}
                          value={vDurationValue}
                          onChange={(e) => setVDurationValue(Math.max(1, Number(e.target.value) || 1))}
                          aria-label="Jumlah durasi voucher"
                          className="w-24 px-3 py-2 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                        />
                      )}
                      <select
                        value={vDurationUnit}
                        onChange={(e) => {
                          const nextUnit = e.target.value as VoucherDurationUnit;
                          setVDurationUnit(nextUnit);
                          if (nextUnit === 'year' && vDurationValue > 10) setVDurationValue(1);
                          if (nextUnit === 'month' && vDurationValue > 120) setVDurationValue(1);
                        }}
                        aria-label="Satuan durasi voucher"
                        className="flex-1 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                      >
                        <option value="day">Hari</option>
                        <option value="month">Bulan</option>
                        <option value="year">Tahun</option>
                        <option value="permanent">Permanen (Tanpa Batas Waktu)</option>
                      </select>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 mt-1.5">
                      {(
                        [
                          { label: '1 Hari', value: 1, unit: 'day' },
                          { label: '7 Hari', value: 7, unit: 'day' },
                          { label: '1 Bulan', value: 1, unit: 'month' },
                          { label: '3 Bulan', value: 3, unit: 'month' },
                          { label: '1 Tahun', value: 1, unit: 'year' },
                          { label: 'Permanen', value: 1, unit: 'permanent' },
                        ] as const
                      ).map((preset) => {
                        const isSelected =
                          preset.unit === 'permanent'
                            ? vDurationUnit === 'permanent'
                            : vDurationUnit === preset.unit && vDurationValue === preset.value;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setVDurationUnit(preset.unit);
                              if (preset.unit !== 'permanent') setVDurationValue(preset.value);
                            }}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors ${
                              isSelected
                                ? preset.unit === 'permanent'
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-foxit-500 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 hover:bg-foxit-50 dark:hover:bg-foxit-500/20 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                      <span className="text-[10px] text-slate-400 ml-auto font-mono tabular-nums">
                        {vDurationUnit === 'permanent' ? 'Selamanya' : `= ${vDurationDays} hari`}
                      </span>
                    </div>
                  </div>

                  {/* Kuota Pakai */}
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Kuota Pakai / Kode
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      value={vMaxUses}
                      onChange={(e) => setVMaxUses(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-3 py-2 rounded-xl text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">Batas total user penukar</p>
                  </div>

                  {/* Deskripsi Singkat */}
                  <div className="lg:col-span-5">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Deskripsi Singkat
                    </label>
                    <input
                      type="text"
                      maxLength={240}
                      value={vDesc}
                      onChange={(e) => setVDesc(e.target.value)}
                      placeholder="Mis. Voucher VIP Permanen / Promo Akhir Tahun"
                      className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>

                  {/* Masa Berlaku / Kadaluarsa Kode Voucher */}
                  <div className="sm:col-span-2 lg:col-span-12 p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        <Clock className="w-3.5 h-3.5 text-foxit-500" />
                        <span>Masa Berlaku Kode Voucher (Kadaluarsa)</span>
                      </div>
                      <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            setVExpiryMode('permanent');
                            setVExpiresAt('');
                          }}
                          className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                            vExpiryMode === 'permanent'
                              ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Permanen (Sampai Kuota Habis)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVExpiryMode('scheduled');
                            if (!vExpiresAt) setVExpiresAt(buildFutureLocalDateTime(24 * 7));
                          }}
                          className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                            vExpiryMode === 'scheduled'
                              ? 'bg-white dark:bg-slate-900 text-foxit-600 dark:text-foxit-400 shadow-xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Atur Tanggal &amp; Jam Kadaluarsa
                        </button>
                      </div>
                    </div>

                    {vExpiryMode === 'permanent' ? (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Kode tetap berlaku selamanya sampai kuota <strong className="text-slate-700 dark:text-slate-200">{vMaxUses}x</strong> habis, dan Anda tetap bisa mengkadaluarsakannya sewaktu-waktu dari daftar voucher di bawah.
                      </p>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="datetime-local"
                          required
                          value={vExpiresAt}
                          onChange={(e) => setVExpiresAt(e.target.value)}
                          className="px-3 py-1.5 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                        <div className="flex flex-wrap items-center gap-1">
                          {[
                            { label: '+1 Jam', hours: 1 },
                            { label: '+24 Jam', hours: 24 },
                            { label: '+7 Hari', hours: 24 * 7 },
                            { label: '+30 Hari', hours: 24 * 30 },
                          ].map((p) => (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => setVExpiresAt(buildFutureLocalDateTime(p.hours))}
                              className="px-2 py-1 rounded-md text-[10px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-foxit-500 hover:text-foxit-600 dark:hover:text-foxit-400"
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={creatingVoucher}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {creatingVoucher ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : voucherMode === 'auto' ? (
                      <Wand2 className="w-3.5 h-3.5" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {voucherMode === 'auto'
                        ? `Generate ${vQuantity} Voucher Otomatis`
                        : 'Tambah Voucher Manual'}
                    </span>
                  </button>
                </div>
              </form>

              {/* Newly Auto-Generated Vouchers Batch Result */}
              {lastGeneratedVouchers.length > 0 && (
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>{lastGeneratedVouchers.length} Kode Voucher Otomatis Siap Dibagikan</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            lastGeneratedVouchers.map((v) => v.code).join('\n'),
                            `${lastGeneratedVouchers.length} kode voucher`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin Semua Kode</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setLastGeneratedVouchers([])}
                        className="p-1.5 rounded-lg text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {lastGeneratedVouchers.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => void handleCopyText(v.code, `Kode ${v.code}`)}
                        title="Klik untuk menyalin kode"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-xs font-mono font-bold text-slate-900 dark:text-white hover:border-emerald-500"
                      >
                        <span>{v.code}</span>
                        <Copy className="w-3 h-3 text-slate-400" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Voucher List */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold">Daftar Voucher ({filteredVouchers.length})</h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Anda dapat mengkadaluarsakan, mengatur tanggal batas, atau mengaktifkan permanen kapan saja.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={voucherSearch}
                      onChange={(e) => setVoucherSearch(e.target.value)}
                      placeholder="Cari kode atau deskripsi..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                        <th className="py-3 px-4">Kode &amp; Deskripsi</th>
                        <th className="py-3 px-3">Nilai</th>
                        <th className="py-3 px-3">Durasi Akses</th>
                        <th className="py-3 px-3">Masa Berlaku</th>
                        <th className="py-3 px-3 text-right">Pemakai</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredVouchers.map((v) => {
                        const busy = busyVoucherId === v.id;
                        const expired = isVoucherExpired(v);
                        const exhausted = v.usedCount >= v.maxUses;
                        const editingExpiry = editingExpiryVoucherId === v.id;
                        return (
                          <tr key={v.id} className={expired ? 'bg-slate-50/60 dark:bg-slate-950/30' : ''}>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-bold text-slate-900 dark:text-white">{v.code}</span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyText(v.code, `Kode ${v.code}`)}
                                  title="Salin kode"
                                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">{v.description}</p>
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                              {v.voucherType === 'free_premium'
                                ? 'Gratis 100%'
                                : v.voucherType === 'discount_percent'
                                  ? `Diskon ${v.discountValue}%`
                                  : `Potongan ${formatIdr(v.discountValue)}`}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              {v.durationDays <= 0 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                  <InfinityIcon className="w-3 h-3" />
                                  <span>Permanen</span>
                                </span>
                              ) : (
                                <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                                  {formatVoucherDuration(v.durationDays)}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              {editingExpiry ? (
                                <div className="flex flex-col gap-1.5 min-w-[200px]">
                                  <input
                                    type="datetime-local"
                                    value={editingExpiryValue}
                                    onChange={(e) => setEditingExpiryValue(e.target.value)}
                                    className="px-2 py-1 rounded-lg text-[11px] font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                                  />
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleSaveVoucherExpiry(v, editingExpiryValue)}
                                      className="px-2 py-0.5 rounded bg-foxit-500 hover:bg-foxit-600 text-white text-[10px] font-semibold"
                                    >
                                      Simpan
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleSaveVoucherExpiry(v, null)}
                                      className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold"
                                    >
                                      Permanen
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingExpiryVoucherId(null)}
                                      className="px-1.5 py-0.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10px]"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                </div>
                              ) : v.expiresAt ? (
                                <div className="whitespace-nowrap">
                                  <p
                                    className={`text-[11px] font-mono tabular-nums font-medium ${
                                      expired
                                        ? 'text-red-600 dark:text-red-400'
                                        : 'text-slate-700 dark:text-slate-200'
                                    }`}
                                  >
                                    {formatDateTimeId(v.expiresAt)}
                                  </p>
                                  <p className="text-[10px] text-slate-400">
                                    {expired ? 'Sudah lewat batas' : 'Batas waktu aktif'}
                                  </p>
                                </div>
                              ) : (
                                <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium whitespace-nowrap">
                                  Permanen (s/d kuota habis)
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleViewVoucherUsers(v.code)}
                                title={`Lihat daftar pengguna voucher ${v.code}`}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-mono tabular-nums text-[11px] font-semibold transition-colors ${
                                  v.usedCount > 0
                                    ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200/80 dark:border-blue-800/70'
                                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                              >
                                <Users className="w-3 h-3" />
                                <span>
                                  {v.usedCount} / {v.maxUses}
                                </span>
                              </button>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              {expired ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-[11px] font-semibold text-red-700 dark:text-red-300">
                                  Kadaluarsa
                                </span>
                              ) : exhausted ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                  Kuota Habis
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleToggleVoucherActive(v)}
                                  className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold transition-colors ${
                                    v.active
                                      ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                                      : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500'
                                  }`}
                                >
                                  {v.active ? 'Aktif' : 'Nonaktif'}
                                </button>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleStartEditVoucherExpiry(v)}
                                  title="Atur tanggal & jam kadaluarsa"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-foxit-600 hover:bg-foxit-50 dark:hover:bg-foxit-500/15"
                                >
                                  <Calendar className="w-3.5 h-3.5" />
                                </button>
                                {expired ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleMakeVoucherPermanent(v)}
                                    title="Aktifkan lagi permanen sampai kuota habis"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Aktifkan</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleExpireVoucherNow(v)}
                                    title="Kadaluarsakan kode voucher ini sekarang juga"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50"
                                  >
                                    <Ban className="w-3 h-3" />
                                    <span>Kadaluarsakan</span>
                                  </button>
                                )}
                                {confirmDeleteVoucherId === v.id ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleDeleteVoucher(v.id)}
                                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-semibold"
                                  >
                                    Hapus?
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setConfirmDeleteVoucherId(v.id)}
                                    title="Hapus voucher"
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
              </div>

              {/* Redemption History (Who used which voucher) */}
              <div
                ref={redemptionsSectionRef}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-foxit-500" />
                      <span>
                        Riwayat Pengguna Voucher ({filteredRedemptions.length}
                        {filteredRedemptions.length !== redemptions.length ? ` dari ${redemptions.length}` : ''})
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Pantau siapa saja pengguna yang menukarkan kode voucher dan kode apa yang dipakai.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <div className="relative flex-1 sm:w-56">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={redemptionSearch}
                        onChange={(e) => setRedemptionSearch(e.target.value)}
                        placeholder="Cari nama, email, atau kode..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                    <select
                      value={redemptionVoucherFilter}
                      onChange={(e) => setRedemptionVoucherFilter(e.target.value)}
                      aria-label="Filter berdasarkan kode voucher"
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="all">Semua Voucher ({redemptions.length})</option>
                      {voucherFilterOptions.map(([code, count]) => (
                        <option key={code} value={code}>
                          {code} ({count} user)
                        </option>
                      ))}
                    </select>
                    {(redemptionVoucherFilter !== 'all' || redemptionSearch.trim()) && (
                      <button
                        type="button"
                        onClick={() => {
                          setRedemptionVoucherFilter('all');
                          setRedemptionSearch('');
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
                {redemptions.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500 dark:text-slate-400">
                    Belum ada pengguna yang menukarkan voucher.
                  </p>
                ) : filteredRedemptions.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500 dark:text-slate-400">
                    Tidak ditemukan riwayat penukaran untuk filter{' '}
                    <strong className="font-mono text-slate-700 dark:text-slate-200">
                      {redemptionVoucherFilter !== 'all' ? redemptionVoucherFilter : redemptionSearch}
                    </strong>
                    .
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                          <th className="py-3 px-4">Pengguna</th>
                          <th className="py-3 px-3">Voucher Dipakai</th>
                          <th className="py-3 px-3">Manfaat &amp; Durasi</th>
                          <th className="py-3 px-4 text-right">Waktu Penukaran</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {filteredRedemptions.map((r) => (
                          <tr key={r.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                            <td className="py-3 px-4">
                              <p className="font-semibold text-slate-900 dark:text-white">{r.userName || '—'}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">{r.userEmail || ''}</p>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setRedemptionVoucherFilter(r.voucherCode)}
                                title={`Filter pengguna voucher ${r.voucherCode}`}
                                className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-foxit-50 dark:hover:bg-foxit-500/20 font-mono font-bold text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700"
                              >
                                {r.voucherCode}
                              </button>
                            </td>
                            <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{r.appliedBenefit}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {formatDateTimeId(r.redeemedAt)}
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
                            {u.role === 'admin'
                              ? 'Selamanya'
                              : u.plan === 'premium' && !u.planExpiresAt
                                ? 'Permanen'
                                : formatDateId(u.planExpiresAt)}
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
          {/* 8. LOGO, FAVICON & BRANDING */}
          {activeTab === 'branding' && (
            <form onSubmit={(e) => void handleSaveBranding(e)} className="space-y-5 max-w-4xl">
              <input
                ref={logoUploadRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUploadBrandingImage(f, 'logo');
                  e.target.value = '';
                }}
              />
              <input
                ref={faviconUploadRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/x-icon,.ico"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUploadBrandingImage(f, 'favicon');
                  e.target.value = '';
                }}
              />

              {/* Brand Name & Title Card */}
              <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Identitas &amp; Judul Situs</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Perubahan nama, logo, dan favicon otomatis diterapkan ke header editor, dashboard, halaman berbagi, dan tab browser.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Nama Brand
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={brandingForm.siteName}
                      onChange={(e) => setBrandingForm((prev) => ({ ...prev, siteName: e.target.value }))}
                      placeholder="PurrPDF"
                      className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Subjudul Tab Browser
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={brandingForm.siteTagline}
                      onChange={(e) => setBrandingForm((prev) => ({ ...prev, siteTagline: e.target.value }))}
                      placeholder="Visual PDF Editor"
                      className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40"
                    />
                  </div>
                </div>

                {/* Live Browser Tab Preview */}
                <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] font-semibold text-slate-500 mb-2">Pratinjau Tab Browser</p>
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-t-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 max-w-full">
                    {brandingForm.faviconUrl ? (
                      <img
                        src={brandingForm.faviconUrl}
                        alt="Pratinjau favicon"
                        className="w-4 h-4 rounded-xs object-contain shrink-0 bg-white"
                      />
                    ) : (
                      <FileText className="w-4 h-4 text-foxit-500 shrink-0" />
                    )}
                    <span className="truncate">
                      {brandingForm.siteName || DEFAULT_SITE_BRANDING.siteName}
                      {brandingForm.siteTagline ? ` — ${brandingForm.siteTagline}` : ''}
                    </span>
                  </div>
                </div>
              </div>

              {/* Logo & Favicon Upload Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Logo Card */}
                <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">Logo Aplikasi</h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Tampil di header editor, dashboard, dan panel admin.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setBrandingForm((prev) => ({ ...prev, logoUrl: DEFAULT_SITE_BRANDING.logoUrl }))
                      }
                      className="text-[11px] font-semibold text-slate-500 hover:text-foxit-600 dark:hover:text-foxit-400 inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Default</span>
                    </button>
                  </div>

                  {/* Light & Dark Preview */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-white border border-slate-200 flex items-center gap-2">
                      {brandingForm.logoUrl ? (
                        <img
                          src={brandingForm.logoUrl}
                          alt="Logo terang"
                          className="w-9 h-9 rounded-xl object-contain bg-white border border-slate-200 p-0.5 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-foxit-500 text-white flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4" />
                        </div>
                      )}
                      <span className="text-xs font-extrabold text-slate-900 truncate">
                        {brandingForm.siteName || 'PurrPDF'}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center gap-2">
                      {brandingForm.logoUrl ? (
                        <img
                          src={brandingForm.logoUrl}
                          alt="Logo gelap"
                          className="w-9 h-9 rounded-xl object-contain bg-white border border-slate-700 p-0.5 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-foxit-500 text-white flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4" />
                        </div>
                      )}
                      <span className="text-xs font-extrabold text-white truncate">
                        {brandingForm.siteName || 'PurrPDF'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => logoUploadRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Logo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBrandingForm((prev) => ({ ...prev, logoUrl: '' }))}
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300"
                    >
                      Pakai Ikon Standar
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Atau URL Gambar Logo (HTTPS)
                    </label>
                    <input
                      type="text"
                      value={brandingForm.logoUrl.startsWith('data:') ? '' : brandingForm.logoUrl}
                      onChange={(e) => setBrandingForm((prev) => ({ ...prev, logoUrl: e.target.value }))}
                      placeholder={
                        brandingForm.logoUrl.startsWith('data:')
                          ? 'Gambar lokal sudah diunggah (ketik URL untuk mengganti)'
                          : 'https://domain-anda.com/logo.png'
                      }
                      className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                    />
                  </div>
                </div>

                {/* Favicon Card */}
                <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">Favicon Website</h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Ikon kecil pada tab browser &amp; bookmark HP/desktop.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setBrandingForm((prev) => ({ ...prev, faviconUrl: DEFAULT_SITE_BRANDING.faviconUrl }))
                      }
                      className="text-[11px] font-semibold text-slate-500 hover:text-foxit-600 dark:hover:text-foxit-400 inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Default</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center p-1 shrink-0">
                      {brandingForm.faviconUrl ? (
                        <img
                          src={brandingForm.faviconUrl}
                          alt="Favicon"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <FileText className="w-6 h-6 text-foxit-500" />
                      )}
                    </div>
                    <div className="text-xs space-y-0.5 min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white">Rekomendasi: Rasio 1:1 (Persegi)</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        File yang diunggah otomatis dioptimalkan ke ukuran 128×128 px PNG agar cepat dimuat.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => faviconUploadRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Favicon</span>
                    </button>
                    {brandingForm.logoUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setBrandingForm((prev) => ({ ...prev, faviconUrl: prev.logoUrl }))
                        }
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300"
                      >
                        Samakan dengan Logo
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Atau URL Gambar Favicon (HTTPS)
                    </label>
                    <input
                      type="text"
                      value={brandingForm.faviconUrl.startsWith('data:') ? '' : brandingForm.faviconUrl}
                      onChange={(e) => setBrandingForm((prev) => ({ ...prev, faviconUrl: e.target.value }))}
                      placeholder={
                        brandingForm.faviconUrl.startsWith('data:')
                          ? 'Favicon lokal sudah diunggah (ketik URL untuk mengganti)'
                          : 'https://domain-anda.com/favicon.png'
                      }
                      className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBrandingForm({ ...DEFAULT_SITE_BRANDING })}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset ke PurrPDF Default</span>
                </button>
                <button
                  type="submit"
                  disabled={savingBranding}
                  className="px-5 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {savingBranding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>{savingBranding ? 'Menyimpan...' : 'Simpan Logo & Branding'}</span>
                </button>
              </div>
            </form>
          )}

          {/* 9. SEO, SEARCH ENGINES, ADSENSE, META & ANALYTICS */}
          {activeTab === 'seo' && (
            <AdminSeoAdsSection
              seoAds={seoAds}
              branding={branding}
              onSeoAdsUpdated={onSeoAdsUpdated}
              onToast={onToast}
            />
          )}

          {/* 10. SHOPEE AFFILIATE ADS & 1-CLICK HTML GENERATOR */}
          {activeTab === 'affiliate' && (
            <AdminAffiliateAdsSection
              seoAds={seoAds}
              onSeoAdsUpdated={onSeoAdsUpdated}
              onToast={onToast}
            />
          )}
        </main>
      </div>
    </div>
  );
};
