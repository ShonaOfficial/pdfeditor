import type {
  AdminDatabaseInfo,
  AdminOverviewStats,
  AppUser,
  BaseReferencePackageInfo,
  BootstrapResponse,
  CloudPdfFile,
  CloudSessionItem,
  FeatureFlag,
  PackageSavingsInfo,
  PlanPackage,
  PlanSettings,
  PlanTier,
  SharedPdfFile,
  SiteBranding,
  SiteSeoAdsSettings,
  UserRole,
  VoucherItem,
  VoucherPreview,
  VoucherRedemption,
  VoucherType,
} from '../types/account';

export const DEFAULT_SITE_BRANDING: SiteBranding = {
  siteName: 'PurrPDF',
  siteTagline: 'Visual PDF Editor',
  logoUrl: '/assets/aistudio/1797503474914_cd2d7011.png',
  faviconUrl: '/assets/aistudio/1797503474914_cd2d7011.png',
};

export const DEFAULT_SITE_SEO_ADS: SiteSeoAdsSettings = {
  metaTitle: 'PurrPDF — Visual PDF Editor Online Gratis & Cepat',
  metaDescription:
    'Edit teks PDF langsung, kompres ukuran PDF, scan dokumen kamera multi-halaman, gabung/pisah PDF, dan bagikan via QR Code dengan PurrPDF.',
  metaKeywords: 'editor pdf online, edit pdf gratis, kompres pdf, scan pdf kamera, gabung pdf, purrpdf',
  canonicalUrl: '',
  robotsDirective: 'index, follow',
  enableJsonLd: true,
  enableSitemap: true,
  customRobotsTxt: '',

  googleSiteVerification: '',
  bingSiteVerification: '',
  braveSiteVerification: '',
  yandexVerification: '',
  baiduVerification: '',
  naverVerification: '',
  pinterestVerification: '',
  indexNowKey: '',

  adsensePublisherId: '',
  adsenseAutoAds: false,
  adsTxtCustomLines: '',

  gamEnabled: false,
  gamNetworkCode: '',
  gamBannerAdUnitPath: '',
  gamModalAdUnitPath: '',
  gamBannerSizePreset: 'responsive',

  premiumAdFreeEnabled: true,
  showFreeBannerAd: true,
  adsenseBannerSlotId: '',
  rewardedVideoDownloadEnabled: false,
  rewardedVideoDurationSeconds: 15,
  rewardedVideoUrl: '',
  rewardedVideoClickUrl: '',
  rewardedVideoTitle: 'Tonton Iklan Singkat untuk Membuka Unduhan PDF Gratis',
  rewardedVideoSponsorName: 'Sponsor PurrPDF',

  customBannerMode: 'auto',
  customBannerImageUrl: '',
  customBannerClickUrl: '',
  customBannerText: '',
  customBannerCtaText: 'Lihat Promo',
  customBannerHtml: '',
  rewardedVideoPosterUrl: '',
  rewardedVideoCustomHtml: '',

  adNetworkStrategy: 'split_slots',
  rotateCustomBannerOnReload: true,
  affiliateAdsEnabled: true,
  affiliatePriorityOverAdsense: true,
  affiliateRotateSeconds: 12,
  affiliateItems: [],

  facebookDomainVerification: '',
  facebookAppId: '',
  metaPixelId: '',
  ogTitle: 'PurrPDF — Visual PDF Editor Online',
  ogDescription:
    'Edit teks PDF dengan font identik, kompres PDF, scan kamera multi-halaman, dan bagikan dokumen via link atau QR Code.',
  ogImageUrl: '/assets/aistudio/1797503474914_cd2d7011.png',
  ogLocale: 'id_ID',
  twitterCard: 'summary_large_image',
  twitterHandle: '',

  googleAnalyticsId: '',
  googleTagManagerId: '',
  tiktokPixelId: '',
  clarityProjectId: '',
};

export const DEFAULT_PLAN_SETTINGS: PlanSettings = {
  monthlyPriceIdr: 49000,
  yearlyPriceIdr: 399000,
  freeMaxFiles: 5,
  premiumMaxFiles: 200,
  freeMaxFileMb: 10,
  premiumMaxFileMb: 50,
};

export const DEFAULT_FEATURE_FLAGS: FeatureFlag[] = [
  {
    featureKey: 'edit_text',
    label: 'Edit Teks PDF Langsung',
    description: 'Mengedit teks asli PDF dengan deteksi font 100% identik',
    category: 'Editor',
    tier: 'free',
    enabled: true,
    sortOrder: 1,
  },
  {
    featureKey: 'export_pdf',
    label: 'Ekspor & Unduh PDF',
    description: 'Menyimpan hasil edit menjadi file PDF baru',
    category: 'Ekspor',
    tier: 'free',
    enabled: true,
    sortOrder: 2,
  },
  {
    featureKey: 'cloud_save',
    label: 'Simpan PDF ke Cloud Dashboard',
    description: 'Menyimpan file PDF ke penyimpanan akun di /dashboard',
    category: 'Cloud & Berbagi',
    tier: 'free',
    enabled: true,
    sortOrder: 3,
  },
  {
    featureKey: 'share_pdf',
    label: 'Berbagi File PDF via Link',
    description: 'Membuat tautan publik untuk melihat dan mengunduh file PDF',
    category: 'Cloud & Berbagi',
    tier: 'free',
    enabled: true,
    sortOrder: 4,
  },
  {
    featureKey: 'extract_text',
    label: 'Ekstrak & Edit Teks Massal',
    description: 'Menyalin dan mengedit seluruh teks dokumen dalam satu daftar',
    category: 'Editor',
    tier: 'free',
    enabled: true,
    sortOrder: 5,
  },
  {
    featureKey: 'export_image',
    label: 'Ekspor Halaman PNG / JPG',
    description: 'Mengonversi halaman PDF menjadi gambar resolusi tinggi',
    category: 'Ekspor',
    tier: 'premium',
    enabled: true,
    sortOrder: 6,
  },
  {
    featureKey: 'qr_tools',
    label: 'Pindai & Ganti QR Code',
    description: 'Mendeteksi QR Code otomatis di PDF dan mengganti isinya',
    category: 'Alat Pro',
    tier: 'premium',
    enabled: true,
    sortOrder: 7,
  },
  {
    featureKey: 'merge_split',
    label: 'Gabung & Pisah PDF',
    description: 'Menggabungkan banyak PDF atau memisahkan rentang halaman',
    category: 'Organisasi',
    tier: 'premium',
    enabled: true,
    sortOrder: 8,
  },
  {
    featureKey: 'signature',
    label: 'Tanda Tangan Digital',
    description: 'Membuat, menyimpan, dan menempel tanda tangan di dokumen',
    category: 'Proteksi',
    tier: 'premium',
    enabled: true,
    sortOrder: 9,
  },
  {
    featureKey: 'watermark',
    label: 'Watermark Dokumen',
    description: 'Menambahkan tanda air kustom di seluruh halaman PDF',
    category: 'Proteksi',
    tier: 'premium',
    enabled: true,
    sortOrder: 10,
  },
  {
    featureKey: 'security_encrypt',
    label: 'Enkripsi Password & Metadata',
    description: 'Melindungi PDF dengan kata sandi buka & izin cetak/salin',
    category: 'Proteksi',
    tier: 'premium',
    enabled: true,
    sortOrder: 11,
  },
  {
    featureKey: 'redact_crop',
    label: 'Sensor (Redact) & Crop Area',
    description: 'Menyensor informasi sensitif atau memotong area halaman',
    category: 'Alat Pro',
    tier: 'premium',
    enabled: true,
    sortOrder: 12,
  },
  {
    featureKey: 'compare_mode',
    label: 'Bandingkan Asli vs Hasil Edit',
    description: 'Slider perbandingan sebelum dan sesudah penyuntingan PDF',
    category: 'Alat Pro',
    tier: 'premium',
    enabled: true,
    sortOrder: 13,
  },
  {
    featureKey: 'compress_pdf',
    label: 'Kompres PDF (Small / Normal / High)',
    description: 'Memperkecil ukuran file PDF dengan 3 level kompresi & pengaturan kualitas kustom',
    category: 'Ekspor',
    tier: 'free',
    enabled: true,
    sortOrder: 14,
  },
  {
    featureKey: 'camera_scanner',
    label: 'Scanner Kamera Multi-Halaman',
    description: 'Memindai banyak halaman dokumen dari kamera HP/laptop menjadi satu file PDF',
    category: 'Editor',
    tier: 'free',
    enabled: true,
    sortOrder: 15,
  },
  {
    featureKey: 'ad_free',
    label: 'Bebas Iklan (FreeAds)',
    description: 'Menghilangkan seluruh iklan banner, Auto Ads, dan video iklan sebelum unduh PDF',
    category: 'Monetisasi',
    tier: 'premium',
    enabled: true,
    sortOrder: 16,
  },
];

export const DEFAULT_PLAN_PACKAGES: PlanPackage[] = [
  {
    id: 'pkg-free',
    name: 'Paket Free',
    tagline: 'Untuk kebutuhan edit PDF harian tanpa biaya',
    tier: 'free',
    durationDays: 0,
    durationLabel: 'Selamanya',
    priceIdr: 0,
    normalPriceIdr: 0,
    badgeText: 'Gratis',
    isPopular: false,
    active: true,
    sortOrder: 1,
    featureKeys: ['edit_text', 'export_pdf', 'cloud_save', 'share_pdf', 'extract_text', 'compress_pdf', 'camera_scanner'],
    benefits: [
      'Edit teks PDF langsung dengan kunci font 100% identik',
      'Simpan hingga 5 dokumen di Cloud Dashboard (maks. 10 MB/file)',
      'Ekspor PDF bersih & bagikan tautan publik',
    ],
  },
  {
    id: 'pkg-pro-monthly',
    name: 'Premium Bulanan',
    tagline: 'Fleksibel untuk kebutuhan profesional & kantor',
    tier: 'premium',
    durationDays: 30,
    durationLabel: '30 Hari',
    priceIdr: 49000,
    normalPriceIdr: 0,
    badgeText: '',
    isPopular: false,
    active: true,
    sortOrder: 2,
    featureKeys: DEFAULT_FEATURE_FLAGS.map((f) => f.featureKey),
    benefits: [
      'Semua fitur Free + seluruh 8 alat Premium terbuka',
      'Kuota Cloud hingga 200 file (maks. 50 MB/file)',
      'Pindai & ganti QR Code otomatis, gabung/pisah PDF & tanda tangan',
    ],
  },
  {
    id: 'pkg-pro-quarterly',
    name: 'Premium 3 Bulan',
    tagline: 'Pilihan hemat untuk proyek dan bisnis aktif',
    tier: 'premium',
    durationDays: 90,
    durationLabel: '90 Hari',
    priceIdr: 119000,
    normalPriceIdr: 0,
    badgeText: 'Hemat',
    isPopular: false,
    active: true,
    sortOrder: 3,
    featureKeys: DEFAULT_FEATURE_FLAGS.map((f) => f.featureKey),
    benefits: [
      'Akses penuh seluruh fitur Premium selama 90 hari',
      'Kuota Cloud 200 file + berbagi tautan tanpa batas',
      'Lebih hemat dibanding perpanjangan bulanan',
    ],
  },
  {
    id: 'pkg-pro-yearly',
    name: 'Premium Tahunan',
    tagline: 'Nilai terbaik untuk profesional, UMKM & tim dokumen',
    tier: 'premium',
    durationDays: 365,
    durationLabel: '1 Tahun',
    priceIdr: 399000,
    normalPriceIdr: 0,
    badgeText: 'Paling Hemat',
    isPopular: true,
    active: true,
    sortOrder: 4,
    featureKeys: DEFAULT_FEATURE_FLAGS.map((f) => f.featureKey),
    benefits: [
      'Seluruh fitur Pro & pembaruan fitur sepanjang tahun',
      'Kuota maksimal 200 file Cloud (hingga 50 MB/file)',
      'Hemat besar dibanding langganan bulanan biasa',
    ],
  },
];

export function getBaseReferencePackage(
  packages: PlanPackage[],
  fallbackMonthlyPriceIdr = 49000
): BaseReferencePackageInfo {
  const paidActive = packages.filter((p) => p.active && p.tier === 'premium' && p.durationDays > 0 && p.priceIdr > 0);
  const candidates =
    paidActive.length > 0
      ? paidActive
      : packages.filter((p) => p.tier === 'premium' && p.durationDays > 0 && p.priceIdr > 0);

  if (candidates.length > 0) {
    const sorted = [...candidates].sort((a, b) => {
      if (a.priceIdr !== b.priceIdr) return a.priceIdr - b.priceIdr;
      if (a.durationDays !== b.durationDays) return a.durationDays - b.durationDays;
      return a.sortOrder - b.sortOrder;
    });
    const base = sorted[0];
    const pricePerDayIdr = base.priceIdr / base.durationDays;
    return {
      pkgId: base.id,
      name: base.name,
      durationDays: base.durationDays,
      durationLabel: base.durationLabel || `${base.durationDays} Hari`,
      priceIdr: base.priceIdr,
      pricePerDayIdr,
      pricePerMonthIdr: Math.round(pricePerDayIdr * 30),
    };
  }

  const fallbackPrice = Math.max(0, Math.round(Number(fallbackMonthlyPriceIdr) || 49000));
  return {
    pkgId: null,
    name: 'Paket Terendah',
    durationDays: 30,
    durationLabel: '30 Hari',
    priceIdr: fallbackPrice,
    pricePerDayIdr: fallbackPrice / 30,
    pricePerMonthIdr: fallbackPrice,
  };
}

export function calculatePackageSavings(
  pkg: Pick<PlanPackage, 'tier' | 'priceIdr' | 'normalPriceIdr' | 'durationDays'> & { id?: string },
  baseRefOrMonthlyPrice: BaseReferencePackageInfo | number = 49000
): PackageSavingsInfo {
  const price = Math.max(0, Math.round(Number(pkg.priceIdr) || 0));
  const explicitNormal = Math.max(0, Math.round(Number(pkg.normalPriceIdr) || 0));
  const days = Math.max(0, Math.round(Number(pkg.durationDays) || 0));

  const baseRef: BaseReferencePackageInfo =
    typeof baseRefOrMonthlyPrice === 'number'
      ? {
          pkgId: null,
          name: 'Paket Awal',
          durationDays: 30,
          durationLabel: '30 Hari',
          priceIdr: baseRefOrMonthlyPrice,
          pricePerDayIdr: baseRefOrMonthlyPrice / 30,
          pricePerMonthIdr: baseRefOrMonthlyPrice,
        }
      : baseRefOrMonthlyPrice;

  const isBasePackage = Boolean(pkg.id && baseRef.pkgId && pkg.id === baseRef.pkgId);
  let referencePriceIdr = price;
  let usingAutoBaseRef = false;

  if (pkg.tier === 'premium') {
    if (explicitNormal > 0) {
      referencePriceIdr = explicitNormal;
    } else if (!isBasePackage && days > 0 && baseRef.pricePerDayIdr > 0) {
      referencePriceIdr = Math.round(baseRef.pricePerDayIdr * days);
      usingAutoBaseRef = true;
    }
  }

  if (referencePriceIdr < price) {
    referencePriceIdr = price;
  }

  const savingsIdr = Math.max(0, referencePriceIdr - price);
  const savingsPercent = referencePriceIdr > 0 ? Math.round((savingsIdr / referencePriceIdr) * 100) : 0;
  const pricePerMonthIdr = days > 0 ? Math.round((price / days) * 30) : price;
  const pricePerDayIdr = days > 0 ? Math.round(price / days) : 0;

  return {
    referencePriceIdr,
    savingsIdr,
    savingsPercent,
    pricePerMonthIdr,
    pricePerDayIdr,
    isBasePackage,
    usingAutoBaseRef,
    basePackageName: baseRef.name,
  };
}

const VOUCHER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRandomVoucherCode(prefix = '', randomLength = 8): string {
  const cleanPrefix = prefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  const len = Math.max(4, Math.min(16, Math.round(randomLength)));
  const bytes = new Uint8Array(len);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let raw = '';
  for (let i = 0; i < len; i++) {
    raw += VOUCHER_ALPHABET[bytes[i] % VOUCHER_ALPHABET.length];
  }
  const formatted = len >= 8 ? `${raw.slice(0, Math.ceil(len / 2))}-${raw.slice(Math.ceil(len / 2))}` : raw;
  return cleanPrefix ? `${cleanPrefix}-${formatted}` : formatted;
}

// Keep session token strictly in memory (never localStorage/sessionStorage);
// HttpOnly cookie on the Worker maintains persistence across browser reloads.
let inMemoryAuthToken: string | null = null;

export function setInMemoryAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export class ApiError extends Error {
  status: number;
  requiresPremium?: boolean;
  featureKey?: string;

  constructor(message: string, status: number, extra?: { requiresPremium?: boolean; featureKey?: string }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.requiresPremium = extra?.requiresPremium;
    this.featureKey = extra?.featureKey;
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers || {});
  if (!headers.has('Content-Type') && init.body && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError('Tidak dapat terhubung ke server API. Pastikan aplikasi dijalankan dengan Cloudflare Worker.', 0);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new ApiError(
      'Backend API Cloudflare Worker belum aktif di lingkungan lokal ini. Jalankan melalui deploy Cloudflare Workers untuk mengaktifkan akun & database D1.',
      response.status || 503
    );
  }

  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    const errMsg =
      typeof data?.error === 'string' && data.error.trim()
        ? data.error
        : `Permintaan gagal (HTTP ${response.status})`;
    throw new ApiError(errMsg, response.status, {
      requiresPremium: Boolean(data?.requiresPremium),
      featureKey: typeof data?.featureKey === 'string' ? data.featureKey : undefined,
    });
  }

  return data as T;
}

export function formatIdr(amount: number): string {
  return `Rp ${Math.max(0, Math.round(amount)).toLocaleString('id-ID')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateId(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTimeId(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatUnlockDurationText(totalMinutes: number | null | undefined): string {
  const safe = Math.max(1, Math.min(10080, Math.round(Number(totalMinutes) || 60)));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours > 0 && mins > 0) return `${hours} jam ${mins} menit`;
  if (hours > 0) return `${hours} jam`;
  return `${mins} menit`;
}

export function formatRemainingCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

export const apiClient = {
  // Bootstrap & Auth
  getBootstrap(): Promise<BootstrapResponse> {
    return apiRequest<BootstrapResponse>('/api/bootstrap');
  },

  unlockFeatureViaAd(
    featureKey: string
  ): Promise<{ featureKey: string; expiresAt: number; durationMinutes: number; label?: string }> {
    return apiRequest<{ featureKey: string; expiresAt: number; durationMinutes: number; label?: string }>(
      `/api/features/${encodeURIComponent(featureKey)}/unlock-ad`,
      {
        method: 'POST',
      }
    );
  },

  async login(email: string, password: string): Promise<{ user: AppUser; token?: string }> {
    const res = await apiRequest<{ user: AppUser; token?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (res.token) setInMemoryAuthToken(res.token);
    return res;
  },

  async register(name: string, email: string, password: string): Promise<{ user: AppUser; token?: string }> {
    const res = await apiRequest<{ user: AppUser; token?: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    if (res.token) setInMemoryAuthToken(res.token);
    return res;
  },

  async claimAdmin(payload: {
    email?: string;
    name?: string;
    password?: string;
    passcode?: string;
  }): Promise<{ user: AppUser; token?: string }> {
    const res = await apiRequest<{ user: AppUser; token?: string }>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.token) setInMemoryAuthToken(res.token);
    return res;
  },

  getGoogleAuthUrl(): Promise<{ url: string }> {
    return apiRequest<{ url: string }>('/api/auth/google/url');
  },

  async logout(): Promise<void> {
    try {
      await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } finally {
      setInMemoryAuthToken(null);
    }
  },

  requestForgotPassword(email: string): Promise<{ ok: boolean; message: string }> {
    return apiRequest<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  verifyResetCode(email: string, code: string): Promise<{ ok: boolean; resetToken: string }> {
    return apiRequest<{ ok: boolean; resetToken: string }>('/api/auth/verify-reset-code', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    });
  },

  resetPassword(payload: {
    email: string;
    resetToken: string;
    newPassword: string;
    confirmPassword: string;
  }): Promise<{ ok: boolean; message: string }> {
    return apiRequest<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  setupGooglePassword(payload: {
    newPassword: string;
    confirmPassword: string;
  }): Promise<{ ok: boolean; user: AppUser | null; message: string }> {
    return apiRequest<{ ok: boolean; user: AppUser | null; message: string }>('/api/auth/password/google-setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  requestChangePasswordCode(oldEmail: string): Promise<{ ok: boolean; message: string }> {
    return apiRequest<{ ok: boolean; message: string }>('/api/auth/password/request-change-code', {
      method: 'POST',
      body: JSON.stringify({ oldEmail }),
    });
  },

  verifyChangePasswordCode(code: string): Promise<{ ok: boolean; changeToken: string }> {
    return apiRequest<{ ok: boolean; changeToken: string }>('/api/auth/password/verify-change-code', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  },

  changePassword(payload: {
    changeToken: string;
    newPassword: string;
    confirmPassword: string;
  }): Promise<{ ok: boolean; user: AppUser | null; message: string }> {
    return apiRequest<{ ok: boolean; user: AppUser | null; message: string }>('/api/auth/password/change', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // User Cloud Files
  listMyFiles(): Promise<{ files: CloudPdfFile[] }> {
    return apiRequest<{ files: CloudPdfFile[] }>('/api/files');
  },

  getFileWithData(fileId: string): Promise<{ file: CloudPdfFile }> {
    return apiRequest<{ file: CloudPdfFile }>(`/api/files/${encodeURIComponent(fileId)}`);
  },

  saveCloudFile(payload: {
    title: string;
    fileName: string;
    pageCount: number;
    pdfDataBase64: string;
    sessionJson?: string;
    thumbnailDataUrl?: string;
    isPublic: boolean;
    allowDownload: boolean;
    fileId?: string;
  }): Promise<{ file: CloudPdfFile }> {
    return apiRequest<{ file: CloudPdfFile }>('/api/files', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateCloudFile(
    fileId: string,
    patch: { title?: string; isPublic?: boolean; allowDownload?: boolean; regenerateShareToken?: boolean }
  ): Promise<{ file: CloudPdfFile }> {
    return apiRequest<{ file: CloudPdfFile }>(`/api/files/${encodeURIComponent(fileId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteCloudFile(fileId: string): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>(`/api/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
    });
  },

  // User Cloud Workspace Sessions
  listCloudSessions(): Promise<{ sessions: CloudSessionItem[] }> {
    return apiRequest<{ sessions: CloudSessionItem[] }>('/api/sessions');
  },

  getCloudSessionWithData(sessionId: string): Promise<{ session: CloudSessionItem }> {
    return apiRequest<{ session: CloudSessionItem }>(`/api/sessions/${encodeURIComponent(sessionId)}`);
  },

  saveCloudSession(payload: {
    sessionId?: string;
    title: string;
    tabCount: number;
    totalPages: number;
    thumbnailDataUrl?: string;
    sessionJson: string;
  }): Promise<{ session: CloudSessionItem }> {
    return apiRequest<{ session: CloudSessionItem }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteCloudSession(sessionId: string): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>(`/api/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    });
  },

  // Public Share
  getSharedFile(token: string): Promise<{ file: SharedPdfFile }> {
    return apiRequest<{ file: SharedPdfFile }>(`/api/share/${encodeURIComponent(token)}`);
  },

  // Vouchers
  previewVoucher(code: string): Promise<VoucherPreview> {
    return apiRequest<VoucherPreview>(`/api/vouchers/preview?code=${encodeURIComponent(code.trim())}`);
  },

  redeemVoucher(code: string): Promise<{
    ok: boolean;
    message: string;
    benefitLabel: string;
    discountAmountIdr: number;
    finalPriceIdr: number;
    user: AppUser;
  }> {
    return apiRequest('/api/vouchers/redeem', {
      method: 'POST',
      body: JSON.stringify({ code: code.trim() }),
    });
  },

  getMyRedemptions(): Promise<{ redemptions: VoucherRedemption[] }> {
    return apiRequest<{ redemptions: VoucherRedemption[] }>('/api/my/redemptions');
  },

  // Admin
  getAdminOverview(): Promise<{ stats: AdminOverviewStats }> {
    return apiRequest<{ stats: AdminOverviewStats }>('/api/admin/overview');
  },

  getAdminFeatures(): Promise<{ features: FeatureFlag[]; planSettings: PlanSettings; planPackages?: PlanPackage[] }> {
    return apiRequest<{ features: FeatureFlag[]; planSettings: PlanSettings; planPackages?: PlanPackage[] }>('/api/admin/features');
  },

  updateFeatureFlag(
    featureKey: string,
    patch: { tier?: PlanTier; enabled?: boolean; unlockableViaAd?: boolean; adUnlockMinutes?: number }
  ): Promise<{ feature: FeatureFlag }> {
    return apiRequest<{ feature: FeatureFlag }>(`/api/admin/features/${encodeURIComponent(featureKey)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  updatePlanSettings(settings: PlanSettings): Promise<{ planSettings: PlanSettings }> {
    return apiRequest<{ planSettings: PlanSettings }>('/api/admin/plan-settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  },

  // Admin Plan Packages
  getAdminPackages(): Promise<{ packages: PlanPackage[] }> {
    return apiRequest<{ packages: PlanPackage[] }>('/api/admin/packages');
  },

  createAdminPackage(payload: Omit<PlanPackage, 'id' | 'createdAt' | 'updatedAt'>): Promise<{ pkg: PlanPackage }> {
    return apiRequest<{ pkg: PlanPackage }>('/api/admin/packages', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateAdminPackage(
    packageId: string,
    patch: Partial<Omit<PlanPackage, 'id' | 'createdAt' | 'updatedAt'>>
  ): Promise<{ pkg: PlanPackage }> {
    return apiRequest<{ pkg: PlanPackage }>(`/api/admin/packages/${encodeURIComponent(packageId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteAdminPackage(packageId: string): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>(`/api/admin/packages/${encodeURIComponent(packageId)}`, {
      method: 'DELETE',
    });
  },

  getAdminUsers(): Promise<{ users: AppUser[] }> {
    return apiRequest<{ users: AppUser[] }>('/api/admin/users');
  },

  updateAdminUser(
    userId: string,
    patch: { role?: UserRole; plan?: PlanTier; durationDays?: number }
  ): Promise<{ user: AppUser }> {
    return apiRequest<{ user: AppUser }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  getAdminVouchers(): Promise<{ vouchers: VoucherItem[]; redemptions: VoucherRedemption[] }> {
    return apiRequest<{ vouchers: VoucherItem[]; redemptions: VoucherRedemption[] }>('/api/admin/vouchers');
  },

  createAdminVoucher(payload: {
    code: string;
    description: string;
    voucherType: VoucherType;
    discountValue: number;
    durationDays: number;
    maxUses: number;
    expiresAt?: string | null;
  }): Promise<{ voucher: VoucherItem }> {
    return apiRequest<{ voucher: VoucherItem }>('/api/admin/vouchers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  generateAdminVouchers(payload: {
    prefix?: string;
    codeLength?: number;
    quantity: number;
    description: string;
    voucherType: VoucherType;
    discountValue: number;
    durationDays: number;
    maxUses: number;
    expiresAt?: string | null;
  }): Promise<{ vouchers: VoucherItem[]; count: number }> {
    return apiRequest<{ vouchers: VoucherItem[]; count: number }>('/api/admin/vouchers/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateAdminVoucher(
    voucherId: string,
    patch: { active?: boolean; maxUses?: number; expiresAt?: string | null }
  ): Promise<{ voucher: VoucherItem }> {
    return apiRequest<{ voucher: VoucherItem }>(`/api/admin/vouchers/${encodeURIComponent(voucherId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteAdminVoucher(voucherId: string): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>(`/api/admin/vouchers/${encodeURIComponent(voucherId)}`, {
      method: 'DELETE',
    });
  },

  getAdminFiles(): Promise<{ files: CloudPdfFile[] }> {
    return apiRequest<{ files: CloudPdfFile[] }>('/api/admin/files');
  },

  getAdminDatabase(): Promise<AdminDatabaseInfo> {
    return apiRequest<AdminDatabaseInfo>('/api/admin/database');
  },

  updateAdminBranding(branding: SiteBranding): Promise<{ branding: SiteBranding }> {
    return apiRequest<{ branding: SiteBranding }>('/api/admin/branding', {
      method: 'PUT',
      body: JSON.stringify(branding),
    });
  },

  updateAdminSeoAds(seoAds: SiteSeoAdsSettings): Promise<{ seoAds: SiteSeoAdsSettings }> {
    return apiRequest<{ seoAds: SiteSeoAdsSettings }>('/api/admin/seo-ads', {
      method: 'PUT',
      body: JSON.stringify(seoAds),
    });
  },

  submitContactMessage(payload: {
    name: string;
    email: string;
    topic: string;
    message: string;
  }): Promise<{ ok: boolean; id?: string; message?: string }> {
    return apiRequest<{ ok: boolean; id?: string; message?: string }>('/api/contact', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
