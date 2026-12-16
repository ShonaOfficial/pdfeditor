import type {
  AdminDatabaseInfo,
  AdminOverviewStats,
  AppUser,
  BootstrapResponse,
  CloudPdfFile,
  FeatureFlag,
  PlanSettings,
  PlanTier,
  SharedPdfFile,
  UserRole,
  VoucherItem,
  VoucherPreview,
  VoucherRedemption,
  VoucherType,
} from '../types/account';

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
];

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

export const apiClient = {
  // Bootstrap & Auth
  getBootstrap(): Promise<BootstrapResponse> {
    return apiRequest<BootstrapResponse>('/api/bootstrap');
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

  getAdminFeatures(): Promise<{ features: FeatureFlag[]; planSettings: PlanSettings }> {
    return apiRequest<{ features: FeatureFlag[]; planSettings: PlanSettings }>('/api/admin/features');
  },

  updateFeatureFlag(featureKey: string, patch: { tier?: PlanTier; enabled?: boolean }): Promise<{ feature: FeatureFlag }> {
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

  updateAdminVoucher(
    voucherId: string,
    patch: { active?: boolean; maxUses?: number }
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
};
