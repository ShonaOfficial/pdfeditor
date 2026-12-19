// Cloudflare Workers entry point for PDF Studio Pro
// Supports native Cloudflare D1 binding (`env.DB`) or D1 REST API secrets,
// plus full SPA fallback via Cloudflare Workers Static Assets (`env.ASSETS`).

type SqlParam = string | number | null;

interface D1PreparedStatement {
  bind(...values: SqlParam[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[]; success: boolean; meta?: { changes?: number } }>;
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface WorkerEnv {
  ASSETS?: Fetcher;
  DB?: D1Database;
  APP_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  ADMIN_EMAIL?: string;
  ADMIN_PASSCODE?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_D1_DATABASE_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  GARISKODE_API_KEY?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  SERVER_VERIFY_EMAIL?: string;
}

interface DbUserRow {
  id: string;
  google_id: string | null;
  email: string;
  name: string;
  avatar_url: string | null;
  password_hash: string | null;
  role: 'user' | 'admin';
  plan: 'free' | 'premium';
  plan_expires_at: string | null;
  created_at: string;
  updated_at: string;
}

interface FeatureFlagRow {
  feature_key: string;
  label: string;
  description: string;
  category: string;
  tier: 'free' | 'premium';
  enabled: number;
  unlockable_via_ad?: number;
  ad_unlock_minutes?: number;
  sort_order: number;
  updated_at: string;
}

interface PlanSettingsRow {
  monthly_price_idr: number;
  yearly_price_idr: number;
  free_max_files: number;
  premium_max_files: number;
  free_max_file_mb: number;
  premium_max_file_mb: number;
}

interface PlanPackageRow {
  id: string;
  name: string;
  tagline: string;
  tier: 'free' | 'premium';
  duration_days: number;
  duration_label: string;
  price_idr: number;
  normal_price_idr: number;
  badge_text: string;
  is_popular: number;
  active: number;
  sort_order: number;
  feature_keys_json: string;
  benefits_json: string;
  created_at: string;
  updated_at: string;
}

interface PdfFileRow {
  id: string;
  user_id: string;
  owner_name?: string;
  owner_email?: string;
  title: string;
  file_name: string;
  page_count: number;
  size_bytes: number;
  pdf_data_base64?: string;
  session_json?: string;
  has_editable_session?: number;
  thumbnail_data_url: string | null;
  share_token: string;
  is_public: number;
  allow_download: number;
  share_views: number;
  created_at: string;
  updated_at: string;
}

interface CloudSessionRow {
  id: string;
  user_id: string;
  title: string;
  tab_count: number;
  total_pages: number;
  size_bytes: number;
  thumbnail_data_url: string | null;
  session_json?: string;
  created_at: string;
  updated_at: string;
}

interface VoucherRow {
  id: string;
  code: string;
  description: string;
  voucher_type: 'discount_percent' | 'discount_fixed' | 'free_premium';
  discount_value: number;
  duration_days: number;
  max_uses: number;
  used_count: number;
  active: number;
  expires_at: string | null;
  created_at: string;
}

const STATE_COOKIE_NAME = 'oauth_state_nonce';
const SESSION_COOKIE_NAME = 'pdfstudio_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const STATE_TTL_MS = 10 * 60 * 1000;

const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';
const CLOUDFLARE_DASHBOARD_URL = 'https://dash.cloudflare.com/?to=/:account/workers/d1';
const CLOUDFLARE_DOCS_URL = 'https://developers.cloudflare.com/d1/';
const GOOGLE_CONSOLE_URL = 'https://console.cloud.google.com/apis/credentials';

const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    google_id TEXT UNIQUE,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    avatar_url TEXT DEFAULT '',
    password_hash TEXT DEFAULT '',
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'premium')),
    plan_expires_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at)`,
  `CREATE TABLE IF NOT EXISTS pdf_files (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    file_name TEXT NOT NULL,
    page_count INTEGER NOT NULL DEFAULT 1,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    pdf_data_base64 TEXT NOT NULL,
    session_json TEXT DEFAULT '',
    thumbnail_data_url TEXT DEFAULT '',
    share_token TEXT NOT NULL UNIQUE,
    is_public INTEGER NOT NULL DEFAULT 0,
    allow_download INTEGER NOT NULL DEFAULT 1,
    share_views INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pdf_files_user_id ON pdf_files(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_pdf_files_share_token ON pdf_files(share_token)`,
  `CREATE TABLE IF NOT EXISTS cloud_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    tab_count INTEGER NOT NULL DEFAULT 1,
    total_pages INTEGER NOT NULL DEFAULT 1,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    thumbnail_data_url TEXT DEFAULT '',
    session_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cloud_sessions_user_id ON cloud_sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS feature_flags (
    feature_key TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'editor',
    tier TEXT NOT NULL DEFAULT 'free' CHECK (tier IN ('free', 'premium')),
    enabled INTEGER NOT NULL DEFAULT 1,
    unlockable_via_ad INTEGER NOT NULL DEFAULT 0,
    ad_unlock_minutes INTEGER NOT NULL DEFAULT 60,
    sort_order INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS ad_feature_unlocks (
    user_id TEXT NOT NULL,
    feature_key TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    unlocked_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, feature_key),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ad_feature_unlocks_exp ON ad_feature_unlocks(expires_at)`,
  `CREATE TABLE IF NOT EXISTS vouchers (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    voucher_type TEXT NOT NULL CHECK (voucher_type IN ('discount_percent', 'discount_fixed', 'free_premium')),
    discount_value INTEGER NOT NULL DEFAULT 0,
    duration_days INTEGER NOT NULL DEFAULT 30,
    max_uses INTEGER NOT NULL DEFAULT 100,
    used_count INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    expires_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS voucher_redemptions (
    id TEXT PRIMARY KEY,
    voucher_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    voucher_code TEXT NOT NULL,
    applied_benefit TEXT NOT NULL,
    redeemed_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (voucher_id) REFERENCES vouchers(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_voucher_redemptions_user_id ON voucher_redemptions(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_voucher_redemptions_voucher_id ON voucher_redemptions(voucher_id)`,
  `CREATE TABLE IF NOT EXISTS plan_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    monthly_price_idr INTEGER NOT NULL DEFAULT 49000,
    yearly_price_idr INTEGER NOT NULL DEFAULT 399000,
    free_max_files INTEGER NOT NULL DEFAULT 5,
    premium_max_files INTEGER NOT NULL DEFAULT 200,
    free_max_file_mb INTEGER NOT NULL DEFAULT 10,
    premium_max_file_mb INTEGER NOT NULL DEFAULT 50,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS plan_packages (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    tagline TEXT NOT NULL DEFAULT '',
    tier TEXT NOT NULL DEFAULT 'premium' CHECK (tier IN ('free', 'premium')),
    duration_days INTEGER NOT NULL DEFAULT 30,
    duration_label TEXT NOT NULL DEFAULT '30 Hari',
    price_idr INTEGER NOT NULL DEFAULT 0,
    normal_price_idr INTEGER NOT NULL DEFAULT 0,
    badge_text TEXT NOT NULL DEFAULT '',
    is_popular INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    feature_keys_json TEXT NOT NULL DEFAULT '[]',
    benefits_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS app_config (
    config_key TEXT PRIMARY KEY,
    config_value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS contact_messages (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    topic TEXT NOT NULL DEFAULT 'general',
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS password_verification_codes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    email TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('forgot_password', 'change_password')),
    code_hash TEXT NOT NULL,
    reset_token_hash TEXT DEFAULT '',
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL,
    verified_at INTEGER,
    used_at INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pwd_verif_email_purpose ON password_verification_codes(email, purpose)`,
  `CREATE INDEX IF NOT EXISTS idx_pwd_verif_expires ON password_verification_codes(expires_at)`,
];

const DEFAULT_FEATURES: Array<[string, string, string, string, 'free' | 'premium', number]> = [
  ['edit_text', 'Edit Teks PDF Langsung', 'Mengedit teks asli PDF dengan deteksi font 100% identik', 'Editor', 'free', 1],
  ['export_pdf', 'Ekspor & Unduh PDF', 'Menyimpan hasil edit menjadi file PDF baru', 'Ekspor', 'free', 2],
  ['cloud_save', 'Simpan PDF ke Cloud Dashboard', 'Menyimpan file PDF ke penyimpanan akun di /dashboard', 'Cloud & Berbagi', 'free', 3],
  ['share_pdf', 'Berbagi File PDF via Link', 'Membuat tautan publik untuk melihat dan mengunduh file PDF', 'Cloud & Berbagi', 'free', 4],
  ['extract_text', 'Ekstrak & Edit Teks Massal', 'Menyalin dan mengedit seluruh teks dokumen dalam satu daftar', 'Editor', 'free', 5],
  ['export_image', 'Ekspor Halaman PNG / JPG', 'Mengonversi halaman PDF menjadi gambar resolusi tinggi', 'Ekspor', 'premium', 6],
  ['qr_tools', 'Pindai & Ganti QR Code', 'Mendeteksi QR Code otomatis di PDF dan mengganti isinya', 'Alat Pro', 'premium', 7],
  ['merge_split', 'Gabung & Pisah PDF', 'Menggabungkan banyak PDF atau memisahkan rentang halaman', 'Organisasi', 'premium', 8],
  ['signature', 'Tanda Tangan Digital', 'Membuat, menyimpan, dan menempel tanda tangan di dokumen', 'Proteksi', 'premium', 9],
  ['watermark', 'Watermark Dokumen', 'Menambahkan tanda air kustom di seluruh halaman PDF', 'Proteksi', 'premium', 10],
  ['security_encrypt', 'Enkripsi Password & Metadata', 'Melindungi PDF dengan kata sandi buka & izin cetak/salin', 'Proteksi', 'premium', 11],
  ['redact_crop', 'Sensor (Redact) & Crop Area', 'Menyensor informasi sensitif atau memotong area halaman', 'Alat Pro', 'premium', 12],
  ['compare_mode', 'Bandingkan Asli vs Hasil Edit', 'Slider perbandingan sebelum dan sesudah penyuntingan PDF', 'Alat Pro', 'premium', 13],
  ['compress_pdf', 'Kompres PDF (Small / Normal / High)', 'Memperkecil ukuran file PDF dengan 3 level kompresi & pengaturan kualitas kustom', 'Ekspor', 'free', 14],
  ['camera_scanner', 'Scanner Kamera Multi-Halaman', 'Memindai banyak halaman dokumen dari kamera HP/laptop menjadi satu file PDF', 'Editor', 'free', 15],
  ['ad_free', 'Bebas Iklan (FreeAds)', 'Menghilangkan seluruh iklan banner, Auto Ads, dan video iklan sebelum unduh PDF', 'Monetisasi', 'premium', 16],
];

const DEFAULT_VOUCHERS: Array<[string, string, string, 'discount_percent' | 'discount_fixed' | 'free_premium', number, number, number]> = [
  ['vch-gratispro', 'GRATISPRO', 'Voucher Paket Premium Gratis 30 Hari penuh untuk mencoba semua fitur Pro', 'free_premium', 100, 30, 500],
  ['vch-diskon50', 'DISKON50', 'Potongan harga 50% untuk upgrade ke paket Premium bulanan', 'discount_percent', 50, 30, 200],
  ['vch-hemat20k', 'HEMAT20K', 'Potongan langsung Rp 20.000 untuk langganan Premium', 'discount_fixed', 20000, 30, 200],
];

const ALL_DEFAULT_FEATURE_KEYS = DEFAULT_FEATURES.map((f) => f[0]);
const FREE_DEFAULT_FEATURE_KEYS = DEFAULT_FEATURES.filter((f) => f[4] === 'free').map((f) => f[0]);

const DEFAULT_PLAN_PACKAGES: Array<{
  id: string;
  name: string;
  tagline: string;
  tier: 'free' | 'premium';
  durationDays: number;
  durationLabel: string;
  priceIdr: number;
  normalPriceIdr: number;
  badgeText: string;
  isPopular: number;
  sortOrder: number;
  featureKeys: string[];
  benefits: string[];
}> = [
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
    isPopular: 0,
    sortOrder: 1,
    featureKeys: FREE_DEFAULT_FEATURE_KEYS,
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
    isPopular: 0,
    sortOrder: 2,
    featureKeys: ALL_DEFAULT_FEATURE_KEYS,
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
    isPopular: 0,
    sortOrder: 3,
    featureKeys: ALL_DEFAULT_FEATURE_KEYS,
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
    isPopular: 1,
    sortOrder: 4,
    featureKeys: ALL_DEFAULT_FEATURE_KEYS,
    benefits: [
      'Seluruh fitur Pro & pembaruan fitur sepanjang tahun',
      'Kuota maksimal 200 file Cloud (hingga 50 MB/file)',
      'Hemat besar dibanding langganan bulanan biasa',
    ],
  },
];

let schemaReady = false;

function cleanEnv(val: string | undefined): string {
  const t = (val || '').trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1).trim();
  }
  return t;
}

function getD1RestConfig(env: WorkerEnv): { accountId: string; databaseId: string; apiToken: string } | null {
  const accountId = cleanEnv(env.CLOUDFLARE_ACCOUNT_ID);
  const databaseId = cleanEnv(env.CLOUDFLARE_D1_DATABASE_ID);
  const apiToken = cleanEnv(env.CLOUDFLARE_API_TOKEN).replace(/^Bearer\s+/i, '').trim();
  if (!accountId || !databaseId || !apiToken) return null;
  return { accountId, databaseId, apiToken };
}

async function rawQuery<T>(env: WorkerEnv, sql: string, params: SqlParam[] = []): Promise<{ rows: T[]; changes: number }> {
  if (env.DB) {
    const stmt = env.DB.prepare(sql).bind(...params);
    const res = await stmt.all<T>();
    return {
      rows: (res.results || []) as T[],
      changes: Number(res.meta?.changes || 0),
    };
  }

  const cf = getD1RestConfig(env);
  if (!cf) {
    throw new Error(
      'Database D1 belum terhubung. Tambahkan D1 Binding bernama "DB" di Cloudflare Workers > Settings > Bindings.',
    );
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cf.accountId)}/d1/database/${encodeURIComponent(cf.databaseId)}/query`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cf.apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sql, params }),
  });

  const payload = (await resp.json().catch(() => null)) as {
    success?: boolean;
    errors?: Array<{ code?: number; message?: string }>;
    result?: Array<{ results?: T[]; meta?: { changes?: number } }>;
  } | null;

  if (!resp.ok || !payload?.success) {
    const msg = payload?.errors?.[0]?.message || `HTTP ${resp.status}`;
    throw new Error(`Cloudflare D1 error: ${msg}`);
  }
  const first = payload.result?.[0];
  return {
    rows: (first?.results || []) as T[],
    changes: Number(first?.meta?.changes || 0),
  };
}

async function ensureSchema(env: WorkerEnv): Promise<void> {
  if (schemaReady) return;
  for (const ddl of SCHEMA_STATEMENTS) {
    await rawQuery(env, ddl);
  }
  const featureColsRes = await rawQuery<{ name: string }>(env, `PRAGMA table_info(feature_flags)`);
  const featureColNames = new Set((featureColsRes.rows || []).map((c) => c.name));
  if (!featureColNames.has('unlockable_via_ad')) {
    await rawQuery(env, `ALTER TABLE feature_flags ADD COLUMN unlockable_via_ad INTEGER NOT NULL DEFAULT 0`);
  }
  if (!featureColNames.has('ad_unlock_minutes')) {
    await rawQuery(env, `ALTER TABLE feature_flags ADD COLUMN ad_unlock_minutes INTEGER NOT NULL DEFAULT 60`);
  }
  const pdfColsRes = await rawQuery<{ name: string }>(env, `PRAGMA table_info(pdf_files)`);
  const pdfColNames = new Set((pdfColsRes.rows || []).map((c) => c.name));
  if (!pdfColNames.has('session_json')) {
    await rawQuery(env, `ALTER TABLE pdf_files ADD COLUMN session_json TEXT DEFAULT ''`);
  }
  await rawQuery(
    env,
    `INSERT OR IGNORE INTO plan_settings (id, monthly_price_idr, yearly_price_idr, free_max_files, premium_max_files, free_max_file_mb, premium_max_file_mb)
     VALUES (1, 49000, 399000, 5, 200, 10, 50)`,
  );
  for (const [key, label, desc, cat, tier, sortOrder] of DEFAULT_FEATURES) {
    await rawQuery(
      env,
      `INSERT OR IGNORE INTO feature_flags (feature_key, label, description, category, tier, enabled, sort_order)
       VALUES (?, ?, ?, ?, ?, 1, ?)`,
      [key, label, desc, cat, tier, sortOrder],
    );
  }
  for (const [id, code, desc, vType, dVal, days, maxUses] of DEFAULT_VOUCHERS) {
    await rawQuery(
      env,
      `INSERT OR IGNORE INTO vouchers (id, code, description, voucher_type, discount_value, duration_days, max_uses, used_count, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1)`,
      [id, code, desc, vType, dVal, days, maxUses],
    );
  }
  const existingPkgCount = await rawQuery<{ total: number }>(env, `SELECT COUNT(*) AS total FROM plan_packages`);
  if (Number(existingPkgCount.rows[0]?.total || 0) === 0) {
    for (const pkg of DEFAULT_PLAN_PACKAGES) {
      await rawQuery(
        env,
        `INSERT OR IGNORE INTO plan_packages
          (id, name, tagline, tier, duration_days, duration_label, price_idr, normal_price_idr, badge_text, is_popular, active, sort_order, feature_keys_json, benefits_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [
          pkg.id,
          pkg.name,
          pkg.tagline,
          pkg.tier,
          pkg.durationDays,
          pkg.durationLabel,
          pkg.priceIdr,
          pkg.normalPriceIdr,
          pkg.badgeText,
          pkg.isPopular,
          pkg.sortOrder,
          JSON.stringify(pkg.featureKeys),
          JSON.stringify(pkg.benefits),
        ],
      );
    }
  }
  schemaReady = true;
}

async function sqlQuery<T>(env: WorkerEnv, sql: string, params: SqlParam[] = []): Promise<T[]> {
  await ensureSchema(env);
  const res = await rawQuery<T>(env, sql, params);
  return res.rows;
}

async function sqlQueryOne<T>(env: WorkerEnv, sql: string, params: SqlParam[] = []): Promise<T | null> {
  const rows = await sqlQuery<T>(env, sql, params);
  return rows[0] ?? null;
}

async function sqlExecute(env: WorkerEnv, sql: string, params: SqlParam[] = []): Promise<{ changes: number }> {
  await ensureSchema(env);
  const res = await rawQuery(env, sql, params);
  return { changes: res.changes };
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function randomHex(byteLength: number): string {
  const arr = new Uint8Array(byteLength);
  crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

function randomBase64Url(byteLength: number): string {
  const arr = new Uint8Array(byteLength);
  crypto.getRandomValues(arr);
  let bin = '';
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return bytesToHex(new Uint8Array(digest));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomHex(16);
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: new TextEncoder().encode(salt),
      iterations: 100000,
      hash: 'SHA-256',
    },
    baseKey,
    256,
  );
  return `pbkdf2$${salt}$${bytesToHex(new Uint8Array(derived))}`;
}

async function verifyPassword(password: string, storedHash: string | null | undefined): Promise<boolean> {
  if (!storedHash) return false;
  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const baseKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const derived = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: new TextEncoder().encode(salt),
        iterations: 100000,
        hash: 'SHA-256',
      },
      baseKey,
      256,
    );
    return timingSafeEqual(bytesToHex(new Uint8Array(derived)), expectedHex);
  }
  return false;
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const map: Record<string, string> = {};
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      map[k] = decodeURIComponent(v);
    } catch {
      map[k] = v;
    }
  }
  return map;
}

function buildCookie(name: string, value: string, opts: { maxAge?: number; path?: string } = {}): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${opts.path || '/'}`, 'HttpOnly', 'Secure', 'SameSite=None', 'Partitioned'];
  if (opts.maxAge !== undefined) parts.push(`Max-Age=${opts.maxAge}`);
  return parts.join('; ');
}

function jsonResponse(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders });
  return new Response(JSON.stringify(data), { status, headers });
}

function getAppOrigin(request: Request, env: WorkerEnv): string {
  const configured = cleanEnv(env.APP_URL);
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through
    }
  }
  return new URL(request.url).origin;
}

function getRedirectUri(request: Request, env: WorkerEnv): string {
  return `${getAppOrigin(request, env)}/auth/callback`;
}

function isAllowedOrigin(request: Request, env: WorkerEnv): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  return origin === new URL(request.url).origin || origin === getAppOrigin(request, env);
}

function normalizeEffectivePlan(user: DbUserRow): 'free' | 'premium' {
  if (user.role === 'admin') return 'premium';
  if (user.plan !== 'premium') return 'free';
  if (!user.plan_expires_at) return 'premium';
  const expMs = Date.parse(user.plan_expires_at);
  if (Number.isNaN(expMs) || expMs > Date.now()) return 'premium';
  return 'free';
}

function serializeUser(user: DbUserRow) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatar_url || '',
    role: user.role,
    plan: normalizeEffectivePlan(user),
    planExpiresAt: user.plan_expires_at || null,
    googleLinked: Boolean(user.google_id),
    hasPassword: Boolean(user.password_hash),
    createdAt: user.created_at,
  };
}

const PASSWORD_OTP_TTL_MS = 15 * 60 * 1000;
const PASSWORD_TOKEN_TTL_MS = 10 * 60 * 1000;
const PASSWORD_OTP_COOLDOWN_MS = 60 * 1000;
const PASSWORD_OTP_MAX_ATTEMPTS = 5;
const EMAIL_ADDRESS_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface PasswordVerificationRow {
  id: string;
  user_id: string;
  email: string;
  purpose: 'forgot_password' | 'change_password';
  code_hash: string;
  reset_token_hash: string | null;
  attempts: number;
  expires_at: number;
  verified_at: number | null;
  used_at: number | null;
  created_at: string;
}

function generateOtp6(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(bytes[0] % 1000000).padStart(6, '0');
}

function isEmailDeliveryConfigured(env: WorkerEnv): boolean {
  return Boolean(cleanEnv(env.RESEND_API_KEY) && cleanEnv(env.MAIL_FROM));
}

function getServerVerifyEmail(env: WorkerEnv): string {
  const candidate = cleanEnv(env.SERVER_VERIFY_EMAIL) || cleanEnv(env.ADMIN_EMAIL);
  return EMAIL_ADDRESS_REGEX.test(candidate) ? candidate : '';
}

async function sendEmailViaResend(
  env: WorkerEnv,
  payload: { to: string; subject: string; html: string; text: string; replyTo?: string },
): Promise<{ sent: boolean; error?: string }> {
  const apiKey = cleanEnv(env.RESEND_API_KEY);
  const from = cleanEnv(env.MAIL_FROM);
  if (!apiKey || !from) {
    return { sent: false, error: 'RESEND_API_KEY atau MAIL_FROM belum diatur di server.' };
  }
  const body: Record<string, unknown> = {
    from,
    to: [payload.to],
    subject: payload.subject,
    html: payload.html,
    text: payload.text,
  };
  if (payload.replyTo && EMAIL_ADDRESS_REGEX.test(payload.replyTo)) {
    body.reply_to = payload.replyTo;
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      return { sent: false, error: `Layanan email mengembalikan status ${res.status}.` };
    }
    return { sent: true };
  } catch {
    return { sent: false, error: 'Gagal menghubungi server email.' };
  }
}

async function sendPasswordVerificationEmails(
  env: WorkerEnv,
  opts: {
    userEmail: string;
    userName: string;
    code: string;
    purpose: 'forgot_password' | 'change_password';
    requestId: string;
    siteName: string;
  },
): Promise<{ sent: boolean; error?: string }> {
  const serverEmail = getServerVerifyEmail(env);
  const purposeLabel =
    opts.purpose === 'forgot_password' ? 'Reset Kata Sandi (Lupa Password)' : 'Verifikasi Email Lama untuk Ganti Password';
  const safeName = escapeHtmlAttr(opts.userName || 'Pengguna');
  const safeEmail = escapeHtmlAttr(opts.userEmail);
  const safeSite = escapeHtmlAttr(opts.siteName || 'PurrPDF');
  const safePurpose = escapeHtmlAttr(purposeLabel);
  const safeCode = escapeHtmlAttr(opts.code);
  const safeReqId = escapeHtmlAttr(opts.requestId);
  const timestamp = new Date().toISOString();

  // 1) Send verification OTP to the user's email (reply-to server verify email when configured)
  const userMailResult = await sendEmailViaResend(env, {
    to: opts.userEmail,
    replyTo: serverEmail || undefined,
    subject: `[${opts.siteName || 'PurrPDF'}] Kode Verifikasi: ${purposeLabel}`,
    text:
      `Halo ${opts.userName || 'Pengguna'},\n\n` +
      `Kode verifikasi Anda untuk ${purposeLabel} adalah: ${opts.code}\n` +
      `Kode berlaku selama 15 menit dan hanya dapat digunakan satu kali.\n\n` +
      `Jika Anda tidak meminta perubahan ini, abaikan email ini.\n` +
      `ID Permintaan: ${opts.requestId}\n`,
    html:
      `<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;color:#0f172a;">` +
      `<h2 style="margin:0 0 8px;font-size:18px;">${safeSite}</h2>` +
      `<p style="margin:0 0 16px;font-size:13px;color:#475569;">Halo <strong>${safeName}</strong>, gunakan kode berikut untuk <strong>${safePurpose}</strong>:</p>` +
      `<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:16px;text-align:center;font-size:28px;font-weight:800;letter-spacing:6px;font-family:monospace;color:#0f172a;">${safeCode}</div>` +
      `<p style="margin:16px 0 6px;font-size:12px;color:#64748b;">Kode ini berlaku selama <strong>15 menit</strong> dan hanya bisa digunakan sekali. Jangan bagikan kode ini kepada siapa pun.</p>` +
      `<p style="margin:0;font-size:11px;color:#94a3b8;">Jika Anda tidak meminta proses ini, Anda dapat membalas email ini atau mengabaikannya. ID: ${safeReqId}</p>` +
      `</div>`,
  });

  if (!userMailResult.sent) {
    return userMailResult;
  }

  // 2) Send audit notice to server verification email (without OTP code or passwords), reply-to user email
  if (serverEmail && serverEmail.toLowerCase() !== opts.userEmail.toLowerCase()) {
    await sendEmailViaResend(env, {
      to: serverEmail,
      replyTo: opts.userEmail,
      subject: `[Verifikasi Server - ${opts.siteName || 'PurrPDF'}] ${purposeLabel} (${opts.userEmail})`,
      text:
        `Notifikasi permintaan verifikasi kata sandi.\n\n` +
        `Email Pengguna: ${opts.userEmail}\n` +
        `Nama: ${opts.userName || '-'}\n` +
        `Keperluan: ${purposeLabel}\n` +
        `ID Permintaan: ${opts.requestId}\n` +
        `Waktu (UTC): ${timestamp}\n\n` +
        `Balas email ini untuk menghubungi pengguna secara langsung.`,
      html:
        `<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;color:#0f172a;">` +
        `<h3 style="margin:0 0 10px;font-size:15px;">Notifikasi Verifikasi Password</h3>` +
        `<p style="margin:0 0 8px;font-size:13px;color:#334155;"><strong>Keperluan:</strong> ${safePurpose}</p>` +
        `<p style="margin:0 0 8px;font-size:13px;color:#334155;"><strong>Email Pengguna:</strong> ${safeEmail}</p>` +
        `<p style="margin:0 0 8px;font-size:13px;color:#334155;"><strong>Nama:</strong> ${safeName}</p>` +
        `<p style="margin:0 0 8px;font-size:12px;color:#64748b;"><strong>ID Permintaan:</strong> ${safeReqId}</p>` +
        `<p style="margin:0;font-size:12px;color:#64748b;"><strong>Waktu (UTC):</strong> ${escapeHtmlAttr(timestamp)}</p>` +
        `</div>`,
    }).catch(() => undefined);
  }

  return { sent: true };
}

function mapFeatureRow(r: FeatureFlagRow) {
  return {
    featureKey: r.feature_key,
    label: r.label,
    description: r.description,
    category: r.category,
    tier: r.tier,
    enabled: Boolean(r.enabled),
    unlockableViaAd: Boolean(r.unlockable_via_ad),
    adUnlockMinutes: Math.max(1, Math.min(10080, Math.round(Number(r.ad_unlock_minutes ?? 60) || 60))),
    sortOrder: Number(r.sort_order),
    updatedAt: r.updated_at,
  };
}

function mapPlanSettings(r: PlanSettingsRow | null) {
  return {
    monthlyPriceIdr: Number(r?.monthly_price_idr ?? 49000),
    yearlyPriceIdr: Number(r?.yearly_price_idr ?? 399000),
    freeMaxFiles: Number(r?.free_max_files ?? 5),
    premiumMaxFiles: Number(r?.premium_max_files ?? 200),
    freeMaxFileMb: Number(r?.free_max_file_mb ?? 10),
    premiumMaxFileMb: Number(r?.premium_max_file_mb ?? 50),
  };
}

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string')
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function mapPlanPackage(r: PlanPackageRow) {
  return {
    id: r.id,
    name: r.name,
    tagline: r.tagline || '',
    tier: r.tier === 'free' ? ('free' as const) : ('premium' as const),
    durationDays: Number(r.duration_days || 0),
    durationLabel: r.duration_label || (Number(r.duration_days) > 0 ? `${Number(r.duration_days)} Hari` : 'Selamanya'),
    priceIdr: Number(r.price_idr || 0),
    normalPriceIdr: Number(r.normal_price_idr || 0),
    badgeText: r.badge_text || '',
    isPopular: Boolean(r.is_popular),
    active: Boolean(r.active),
    sortOrder: Number(r.sort_order || 0),
    featureKeys: parseJsonStringArray(r.feature_keys_json),
    benefits: parseJsonStringArray(r.benefits_json),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function sanitizeStringList(input: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, maxLen);
    if (clean && !out.includes(clean)) {
      out.push(clean);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

const VOUCHER_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateSecureVoucherCode(prefixRaw: string, randomLengthRaw: number): string {
  const prefix = prefixRaw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  const len = Math.max(4, Math.min(16, Math.round(randomLengthRaw || 8)));
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let rand = '';
  for (let i = 0; i < len; i++) {
    rand += VOUCHER_CHARSET[bytes[i] % VOUCHER_CHARSET.length];
  }
  const formatted = len >= 8 ? `${rand.slice(0, Math.ceil(len / 2))}-${rand.slice(Math.ceil(len / 2))}` : rand;
  const full = prefix ? `${prefix}-${formatted}` : formatted;
  return full.slice(0, 32);
}

function mapPdfMeta(r: PdfFileRow) {
  return {
    id: r.id,
    userId: r.user_id,
    ownerName: r.owner_name,
    ownerEmail: r.owner_email,
    title: r.title,
    fileName: r.file_name,
    pageCount: Number(r.page_count),
    sizeBytes: Number(r.size_bytes),
    thumbnailDataUrl: r.thumbnail_data_url || '',
    shareToken: r.share_token,
    isPublic: Boolean(r.is_public),
    allowDownload: Boolean(r.allow_download),
    shareViews: Number(r.share_views),
    hasEditableSession: Boolean(r.has_editable_session ?? (r.session_json && r.session_json.length > 2)),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapCloudSessionMeta(r: CloudSessionRow) {
  return {
    id: r.id,
    userId: r.user_id,
    title: r.title,
    tabCount: Number(r.tab_count),
    totalPages: Number(r.total_pages),
    sizeBytes: Number(r.size_bytes),
    thumbnailDataUrl: r.thumbnail_data_url || '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapVoucher(r: VoucherRow) {
  return {
    id: r.id,
    code: r.code,
    description: r.description,
    voucherType: r.voucher_type,
    discountValue: Number(r.discount_value),
    durationDays: Number(r.duration_days),
    maxUses: Number(r.max_uses),
    usedCount: Number(r.used_count),
    active: Boolean(r.active),
    expiresAt: r.expires_at || null,
    createdAt: r.created_at,
  };
}

function computeFutureIso(baseIso: string | null, addDays: number): string {
  const now = Date.now();
  const baseMs = baseIso ? Date.parse(baseIso) : NaN;
  const start = !Number.isNaN(baseMs) && baseMs > now ? baseMs : now;
  return new Date(start + addDays * 24 * 60 * 60 * 1000).toISOString();
}

function sanitizeFilenameForHeader(name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9._ -]/g, '_').trim();
  if (!clean) return 'document.pdf';
  return clean.toLowerCase().endsWith('.pdf') ? clean : `${clean}.pdf`;
}

interface SiteBranding {
  siteName: string;
  siteTagline: string;
  logoUrl: string;
  faviconUrl: string;
}

const DEFAULT_SITE_BRANDING: SiteBranding = {
  siteName: 'PurrPDF',
  siteTagline: 'Visual PDF Editor',
  logoUrl: '/assets/aistudio/1797503474914_cd2d7011.png',
  faviconUrl: '/assets/aistudio/1797503474914_cd2d7011.png',
};

const MAX_BRANDING_IMAGE_CHARS = 600_000;

function sanitizeBrandingImageUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const val = raw.trim();
  if (!val) return '';
  if (val.length > MAX_BRANDING_IMAGE_CHARS) return fallback;
  // Allow safe local asset paths (no directory traversal or protocol-relative //)
  if (val.startsWith('/assets/') && !val.includes('..') && !val.startsWith('//')) {
    return val;
  }
  // Allow strictly raster data URLs (block SVG/HTML/JS schemes)
  if (/^data:image\/(png|jpeg|jpg|webp|gif|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+$/i.test(val)) {
    return val;
  }
  // Allow strictly HTTPS URLs
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed URLs
  }
  return fallback;
}

async function getSiteBranding(env: WorkerEnv): Promise<SiteBranding> {
  try {
    const row = await sqlQueryOne<{ config_value: string }>(
      env,
      `SELECT config_value FROM app_config WHERE config_key = ?`,
      ['site_branding'],
    );
    if (!row?.config_value) return { ...DEFAULT_SITE_BRANDING };
    const parsed = JSON.parse(row.config_value) as Record<string, unknown>;
    const siteName =
      typeof parsed.siteName === 'string' && parsed.siteName.trim()
        ? parsed.siteName.trim().slice(0, 60)
        : DEFAULT_SITE_BRANDING.siteName;
    const siteTagline =
      typeof parsed.siteTagline === 'string'
        ? parsed.siteTagline.trim().slice(0, 120)
        : DEFAULT_SITE_BRANDING.siteTagline;
    const logoUrl =
      parsed.logoUrl === ''
        ? ''
        : sanitizeBrandingImageUrl(parsed.logoUrl, DEFAULT_SITE_BRANDING.logoUrl);
    const faviconUrl =
      parsed.faviconUrl === ''
        ? DEFAULT_SITE_BRANDING.faviconUrl
        : sanitizeBrandingImageUrl(parsed.faviconUrl, DEFAULT_SITE_BRANDING.faviconUrl);
    return { siteName, siteTagline, logoUrl, faviconUrl };
  } catch {
    return { ...DEFAULT_SITE_BRANDING };
  }
}

type RobotsDirective = 'index, follow' | 'noindex, follow' | 'index, nofollow' | 'noindex, nofollow';
type TwitterCardType = 'summary_large_image' | 'summary';

interface SiteSeoAdsSettings {
  metaTitle: string;
  metaDescription: string;
  metaKeywords: string;
  canonicalUrl: string;
  robotsDirective: RobotsDirective;
  enableJsonLd: boolean;
  enableSitemap: boolean;
  customRobotsTxt: string;

  googleSiteVerification: string;
  bingSiteVerification: string;
  braveSiteVerification: string;
  yandexVerification: string;
  baiduVerification: string;
  naverVerification: string;
  pinterestVerification: string;
  indexNowKey: string;

  adsensePublisherId: string;
  adsenseAutoAds: boolean;
  adsTxtCustomLines: string;

  gamEnabled: boolean;
  gamNetworkCode: string;
  gamBannerAdUnitPath: string;
  gamModalAdUnitPath: string;
  gamBannerSizePreset: 'responsive' | '728x90' | '320x50' | '300x250';

  premiumAdFreeEnabled: boolean;
  showFreeBannerAd: boolean;
  adsenseBannerSlotId: string;
  rewardedVideoDownloadEnabled: boolean;
  rewardedVideoDurationSeconds: number;
  rewardedVideoUrl: string;
  rewardedVideoClickUrl: string;
  rewardedVideoTitle: string;
  rewardedVideoSponsorName: string;

  customBannerMode: 'auto' | 'image' | 'html';
  customBannerImageUrl: string;
  customBannerClickUrl: string;
  customBannerText: string;
  customBannerCtaText: string;
  customBannerHtml: string;
  rewardedVideoPosterUrl: string;
  rewardedVideoCustomHtml: string;

  adNetworkStrategy: 'split_slots' | 'alternate_per_visit' | 'shopee_first' | 'adsense_first';
  rotateCustomBannerOnReload: boolean;
  affiliateAdsEnabled: boolean;
  affiliatePriorityOverAdsense: boolean;
  affiliateRotateSeconds: number;
  affiliateItems: Array<{
    id: string;
    title: string;
    description: string;
    priceText: string;
    originalPriceText: string;
    badgeText: string;
    ctaText: string;
    imageUrl: string;
    affiliateUrl: string;
    placement: 'both' | 'banner' | 'video_modal';
    active: boolean;
  }>;

  facebookDomainVerification: string;
  facebookAppId: string;
  metaPixelId: string;
  ogTitle: string;
  ogDescription: string;
  ogImageUrl: string;
  ogLocale: string;
  twitterCard: TwitterCardType;
  twitterHandle: string;

  googleAnalyticsId: string;
  googleTagManagerId: string;
  tiktokPixelId: string;
  clarityProjectId: string;
}

const DEFAULT_SITE_SEO_ADS: SiteSeoAdsSettings = {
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

const VALID_ROBOTS_DIRECTIVES = new Set<RobotsDirective>([
  'index, follow',
  'noindex, follow',
  'index, nofollow',
  'noindex, nofollow',
]);

function cleanPlainLine(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ').trim().slice(0, maxLen);
}

function cleanMultiLineText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]+/g, '')
    .trim()
    .slice(0, maxLen);
}

function cleanVerificationToken(raw: unknown, maxLen = 160): string {
  let s = cleanPlainLine(raw, maxLen + 80);
  if (!s) return '';
  const contentMatch = s.match(/content\s*=\s*["']([^"']+)["']/i);
  if (contentMatch?.[1]) {
    s = contentMatch[1].trim();
  }
  s = s.replace(
    /^(?:google-site-verification|msvalidate\.01|brave-site-verification|yandex-verification|baidu-site-verification|naver-site-verification|p:domain_verify|facebook-domain-verification)\s*=\s*/i,
    '',
  );
  s = s.slice(0, maxLen).trim();
  if (!s) return '';
  return /^[a-zA-Z0-9._:=+/-]{2,160}$/.test(s) ? s : '__INVALID__';
}

function sanitizeHttpsUrl(raw: unknown, allowLocalAssets = false): string {
  if (typeof raw !== 'string') return '';
  const val = raw.trim();
  if (!val) return '';
  if (val.length > 500) return '__INVALID__';
  if (allowLocalAssets && val.startsWith('/assets/') && !val.includes('..') && !val.startsWith('//')) {
    return val;
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // invalid URL
  }
  return '__INVALID__';
}

function normalizeSeoAdsPayload(
  raw: Record<string, unknown>,
  strict: boolean,
): { value: SiteSeoAdsSettings; error?: string } {
  const metaTitle = cleanPlainLine(raw.metaTitle, 120) || DEFAULT_SITE_SEO_ADS.metaTitle;
  const metaDescription = cleanPlainLine(raw.metaDescription, 320);
  const metaKeywords = cleanPlainLine(raw.metaKeywords, 320);

  const canonicalUrl = sanitizeHttpsUrl(raw.canonicalUrl, false);
  if (canonicalUrl === '__INVALID__') {
    if (strict) return { value: DEFAULT_SITE_SEO_ADS, error: 'URL Canonical harus berupa tautan HTTPS yang valid (mis. https://purrpdf.my.id).' };
  }

  const rawRobots = typeof raw.robotsDirective === 'string' ? raw.robotsDirective.trim() : '';
  const robotsDirective: RobotsDirective = VALID_ROBOTS_DIRECTIVES.has(rawRobots as RobotsDirective)
    ? (rawRobots as RobotsDirective)
    : 'index, follow';

  const enableJsonLd = typeof raw.enableJsonLd === 'boolean' ? raw.enableJsonLd : DEFAULT_SITE_SEO_ADS.enableJsonLd;
  const enableSitemap = typeof raw.enableSitemap === 'boolean' ? raw.enableSitemap : DEFAULT_SITE_SEO_ADS.enableSitemap;
  const customRobotsTxt = cleanMultiLineText(raw.customRobotsTxt, 2000);

  const checkToken = (field: unknown, label: string): { val: string; err?: string } => {
    const t = cleanVerificationToken(field);
    if (t === '__INVALID__') {
      if (strict) return { val: '', err: `Kode verifikasi ${label} mengandung karakter tidak valid. Masukkan kode token-nya saja (bukan tag HTML).` };
      return { val: '' };
    }
    return { val: t };
  };

  const gVer = checkToken(raw.googleSiteVerification, 'Google Search Console');
  if (gVer.err) return { value: DEFAULT_SITE_SEO_ADS, error: gVer.err };
  const bVer = checkToken(raw.bingSiteVerification, 'Bing / DuckDuckGo');
  if (bVer.err) return { value: DEFAULT_SITE_SEO_ADS, error: bVer.err };
  const brVer = checkToken(raw.braveSiteVerification, 'Brave Search');
  if (brVer.err) return { value: DEFAULT_SITE_SEO_ADS, error: brVer.err };
  const yVer = checkToken(raw.yandexVerification, 'Yandex');
  if (yVer.err) return { value: DEFAULT_SITE_SEO_ADS, error: yVer.err };
  const bdVer = checkToken(raw.baiduVerification, 'Baidu');
  if (bdVer.err) return { value: DEFAULT_SITE_SEO_ADS, error: bdVer.err };
  const nVer = checkToken(raw.naverVerification, 'Naver');
  if (nVer.err) return { value: DEFAULT_SITE_SEO_ADS, error: nVer.err };
  const pVer = checkToken(raw.pinterestVerification, 'Pinterest');
  if (pVer.err) return { value: DEFAULT_SITE_SEO_ADS, error: pVer.err };
  const fbDomVer = checkToken(raw.facebookDomainVerification, 'Facebook Domain');
  if (fbDomVer.err) return { value: DEFAULT_SITE_SEO_ADS, error: fbDomVer.err };

  const rawIndexNow = cleanPlainLine(raw.indexNowKey, 128);
  let indexNowKey = '';
  if (rawIndexNow) {
    if (/^[a-zA-Z0-9-]{8,128}$/.test(rawIndexNow)) {
      indexNowKey = rawIndexNow;
    } else if (strict) {
      return { value: DEFAULT_SITE_SEO_ADS, error: 'IndexNow Key harus 8–128 karakter huruf, angka, atau tanda hubung (-).' };
    }
  }

  let adsensePublisherId = cleanPlainLine(raw.adsensePublisherId, 40);
  if (adsensePublisherId) {
    if (/^pub-\d{10,20}$/.test(adsensePublisherId)) {
      adsensePublisherId = `ca-${adsensePublisherId}`;
    }
    if (!/^ca-pub-\d{10,20}$/.test(adsensePublisherId)) {
      if (strict) {
        return { value: DEFAULT_SITE_SEO_ADS, error: 'Format Google AdSense Publisher ID tidak valid. Contoh: ca-pub-1234567890123456' };
      }
      adsensePublisherId = '';
    }
  }
  const adsenseAutoAds = Boolean(raw.adsenseAutoAds) && Boolean(adsensePublisherId);
  const adsTxtCustomLines = cleanMultiLineText(raw.adsTxtCustomLines, 4000);

  const rawGamNet = cleanPlainLine(raw.gamNetworkCode, 24);
  let gamNetworkCode = '';
  if (rawGamNet) {
    if (/^\d{4,20}$/.test(rawGamNet)) {
      gamNetworkCode = rawGamNet;
    } else if (strict) {
      return {
        value: DEFAULT_SITE_SEO_ADS,
        error: 'Network Code Google Ad Manager harus berupa angka (contoh: 12345678).',
      };
    }
  }

  const normalizeGamPath = (val: unknown, label: string): { path: string; err?: string } => {
    let clean = cleanPlainLine(val, 160);
    if (!clean) return { path: '' };
    if (!clean.startsWith('/') && gamNetworkCode && !clean.includes('/')) {
      clean = `/${gamNetworkCode}/${clean}`;
    }
    if (!/^\/[a-zA-Z0-9_.\-/]{2,150}$/.test(clean) || clean.includes('..') || clean.includes('//')) {
      if (strict) {
        return {
          path: '',
          err: `Format ${label} tidak valid. Contoh: /12345678/banner_bawah`,
        };
      }
      return { path: '' };
    }
    return { path: clean };
  };

  const gamBannerPathCheck = normalizeGamPath(raw.gamBannerAdUnitPath, 'Ad Unit Path Banner Google Ad Manager');
  if (gamBannerPathCheck.err) return { value: DEFAULT_SITE_SEO_ADS, error: gamBannerPathCheck.err };
  const gamModalPathCheck = normalizeGamPath(raw.gamModalAdUnitPath, 'Ad Unit Path Modal Google Ad Manager');
  if (gamModalPathCheck.err) return { value: DEFAULT_SITE_SEO_ADS, error: gamModalPathCheck.err };

  const gamBannerAdUnitPath = gamBannerPathCheck.path;
  const gamModalAdUnitPath = gamModalPathCheck.path;

  if (!gamNetworkCode && gamBannerAdUnitPath) {
    const inferredNet = gamBannerAdUnitPath.split('/')[1] || '';
    if (/^\d{4,20}$/.test(inferredNet)) gamNetworkCode = inferredNet;
  }

  const rawGamPreset = typeof raw.gamBannerSizePreset === 'string' ? raw.gamBannerSizePreset.trim() : '';
  const gamBannerSizePreset: SiteSeoAdsSettings['gamBannerSizePreset'] =
    rawGamPreset === '728x90' || rawGamPreset === '320x50' || rawGamPreset === '300x250'
      ? rawGamPreset
      : 'responsive';

  const gamEnabled =
    Boolean(raw.gamEnabled) && Boolean(gamBannerAdUnitPath || gamModalAdUnitPath);

  const premiumAdFreeEnabled =
    typeof raw.premiumAdFreeEnabled === 'boolean'
      ? raw.premiumAdFreeEnabled
      : DEFAULT_SITE_SEO_ADS.premiumAdFreeEnabled;
  const showFreeBannerAd =
    typeof raw.showFreeBannerAd === 'boolean'
      ? raw.showFreeBannerAd
      : DEFAULT_SITE_SEO_ADS.showFreeBannerAd;

  const rawBannerSlot = cleanPlainLine(raw.adsenseBannerSlotId, 24);
  let adsenseBannerSlotId = '';
  if (rawBannerSlot) {
    if (/^\d{6,20}$/.test(rawBannerSlot)) adsenseBannerSlotId = rawBannerSlot;
    else if (strict) {
      return { value: DEFAULT_SITE_SEO_ADS, error: 'Google AdSense Banner Slot ID harus berupa angka (6–20 digit).' };
    }
  }

  const rewardedVideoDownloadEnabled =
    typeof raw.rewardedVideoDownloadEnabled === 'boolean'
      ? raw.rewardedVideoDownloadEnabled
      : DEFAULT_SITE_SEO_ADS.rewardedVideoDownloadEnabled;

  const rawDuration = Number(raw.rewardedVideoDurationSeconds ?? DEFAULT_SITE_SEO_ADS.rewardedVideoDurationSeconds);
  const rewardedVideoDurationSeconds = Number.isFinite(rawDuration)
    ? Math.max(5, Math.min(120, Math.round(rawDuration)))
    : DEFAULT_SITE_SEO_ADS.rewardedVideoDurationSeconds;

  const rawVideoUrl = sanitizeHttpsUrl(raw.rewardedVideoUrl, false);
  if (rawVideoUrl === '__INVALID__' && strict) {
    return {
      value: DEFAULT_SITE_SEO_ADS,
      error: 'URL Video Iklan harus berupa tautan HTTPS yang valid (mis. https://cdn.domain.com/iklan.mp4).',
    };
  }
  const rewardedVideoUrl = rawVideoUrl === '__INVALID__' ? '' : rawVideoUrl;

  const rawClickUrl = sanitizeHttpsUrl(raw.rewardedVideoClickUrl, false);
  if (rawClickUrl === '__INVALID__' && strict) {
    return {
      value: DEFAULT_SITE_SEO_ADS,
      error: 'URL Tautan Klik Sponsor harus berupa tautan HTTPS yang valid.',
    };
  }
  const rewardedVideoClickUrl = rawClickUrl === '__INVALID__' ? '' : rawClickUrl;

  const rewardedVideoTitle =
    cleanPlainLine(raw.rewardedVideoTitle, 120) || DEFAULT_SITE_SEO_ADS.rewardedVideoTitle;
  const rewardedVideoSponsorName =
    cleanPlainLine(raw.rewardedVideoSponsorName, 60) || DEFAULT_SITE_SEO_ADS.rewardedVideoSponsorName;

  const rawCustomMode = typeof raw.customBannerMode === 'string' ? raw.customBannerMode.trim() : '';
  const customBannerMode: 'auto' | 'image' | 'html' =
    rawCustomMode === 'image' || rawCustomMode === 'html' ? rawCustomMode : 'auto';

  const rawBannerImg = typeof raw.customBannerImageUrl === 'string' ? raw.customBannerImageUrl.trim() : '';
  if (rawBannerImg.length > MAX_BRANDING_IMAGE_CHARS && strict) {
    return { value: DEFAULT_SITE_SEO_ADS, error: 'Ukuran gambar Banner Iklan terlalu besar (maksimal ~450 KB).' };
  }
  const customBannerImageUrl = rawBannerImg === '' ? '' : sanitizeBrandingImageUrl(rawBannerImg, '__INVALID__');
  if (customBannerImageUrl === '__INVALID__' && strict) {
    return {
      value: DEFAULT_SITE_SEO_ADS,
      error: 'URL/format Gambar Banner Iklan tidak valid. Gunakan upload PNG/JPG/WebP/GIF atau tautan HTTPS.',
    };
  }

  const rawBannerClickUrl = sanitizeHttpsUrl(raw.customBannerClickUrl, false);
  if (rawBannerClickUrl === '__INVALID__' && strict) {
    return { value: DEFAULT_SITE_SEO_ADS, error: 'URL Tujuan Klik Banner Iklan harus berupa tautan HTTPS yang valid.' };
  }
  const customBannerClickUrl = rawBannerClickUrl === '__INVALID__' ? '' : rawBannerClickUrl;

  const customBannerText = cleanPlainLine(raw.customBannerText, 160);
  const customBannerCtaText = cleanPlainLine(raw.customBannerCtaText, 40) || 'Lihat Promo';
  const customBannerHtml = cleanMultiLineText(raw.customBannerHtml, 8000);

  const rawPosterImg = typeof raw.rewardedVideoPosterUrl === 'string' ? raw.rewardedVideoPosterUrl.trim() : '';
  if (rawPosterImg.length > MAX_BRANDING_IMAGE_CHARS && strict) {
    return { value: DEFAULT_SITE_SEO_ADS, error: 'Ukuran gambar Poster Video Iklan terlalu besar (maksimal ~450 KB).' };
  }
  const rewardedVideoPosterUrl = rawPosterImg === '' ? '' : sanitizeBrandingImageUrl(rawPosterImg, '__INVALID__');
  if (rewardedVideoPosterUrl === '__INVALID__' && strict) {
    return {
      value: DEFAULT_SITE_SEO_ADS,
      error: 'URL/format Gambar Poster Video Iklan tidak valid. Gunakan upload PNG/JPG/WebP/GIF atau tautan HTTPS.',
    };
  }

  const rewardedVideoCustomHtml = cleanMultiLineText(raw.rewardedVideoCustomHtml, 8000);

  const affiliateAdsEnabled =
    typeof raw.affiliateAdsEnabled === 'boolean'
      ? raw.affiliateAdsEnabled
      : DEFAULT_SITE_SEO_ADS.affiliateAdsEnabled;
  const affiliatePriorityOverAdsense =
    typeof raw.affiliatePriorityOverAdsense === 'boolean'
      ? raw.affiliatePriorityOverAdsense
      : DEFAULT_SITE_SEO_ADS.affiliatePriorityOverAdsense;
  const rawStrategy = typeof raw.adNetworkStrategy === 'string' ? raw.adNetworkStrategy.trim() : '';
  const adNetworkStrategy: SiteSeoAdsSettings['adNetworkStrategy'] =
    rawStrategy === 'split_slots' ||
    rawStrategy === 'alternate_per_visit' ||
    rawStrategy === 'shopee_first' ||
    rawStrategy === 'adsense_first'
      ? rawStrategy
      : typeof raw.affiliatePriorityOverAdsense === 'boolean'
        ? raw.affiliatePriorityOverAdsense
          ? 'shopee_first'
          : 'adsense_first'
        : DEFAULT_SITE_SEO_ADS.adNetworkStrategy;
  const rotateCustomBannerOnReload =
    typeof raw.rotateCustomBannerOnReload === 'boolean'
      ? raw.rotateCustomBannerOnReload
      : DEFAULT_SITE_SEO_ADS.rotateCustomBannerOnReload;
  const rawRotate = Number(raw.affiliateRotateSeconds ?? DEFAULT_SITE_SEO_ADS.affiliateRotateSeconds);
  const affiliateRotateSeconds = Number.isFinite(rawRotate)
    ? Math.max(5, Math.min(120, Math.round(rawRotate)))
    : DEFAULT_SITE_SEO_ADS.affiliateRotateSeconds;

  const affiliateItems: SiteSeoAdsSettings['affiliateItems'] = [];
  if (Array.isArray(raw.affiliateItems)) {
    const sliced = raw.affiliateItems.slice(0, 30);
    for (let i = 0; i < sliced.length; i++) {
      const item = sliced[i] as Record<string, unknown>;
      if (!item || typeof item !== 'object') continue;
      const title = cleanPlainLine(item.title, 120);
      if (!title) {
        if (strict) {
          return { value: DEFAULT_SITE_SEO_ADS, error: `Nama produk Shopee Affiliate #${i + 1} wajib diisi.` };
        }
        continue;
      }
      const affUrl = sanitizeHttpsUrl(item.affiliateUrl, false);
      if (!affUrl || affUrl === '__INVALID__') {
        if (strict) {
          return {
            value: DEFAULT_SITE_SEO_ADS,
            error: `Link Shopee Affiliate untuk "${title}" harus berupa tautan HTTPS yang valid (mis. https://s.shopee.co.id/...).`,
          };
        }
        continue;
      }
      const rawImg = typeof item.imageUrl === 'string' ? item.imageUrl.trim() : '';
      if (rawImg.length > MAX_BRANDING_IMAGE_CHARS && strict) {
        return {
          value: DEFAULT_SITE_SEO_ADS,
          error: `Ukuran gambar produk "${title}" terlalu besar (maksimal ~450 KB).`,
        };
      }
      const imgUrl = rawImg === '' ? '' : sanitizeBrandingImageUrl(rawImg, '__INVALID__');
      if (imgUrl === '__INVALID__' && strict) {
        return {
          value: DEFAULT_SITE_SEO_ADS,
          error: `Format gambar produk "${title}" tidak valid. Gunakan upload PNG/JPG/WebP/GIF atau tautan HTTPS.`,
        };
      }
      const rawId = cleanPlainLine(item.id, 60).replace(/[^a-zA-Z0-9_-]/g, '');
      const rawPlacement = typeof item.placement === 'string' ? item.placement.trim() : 'both';
      const placement: 'both' | 'banner' | 'video_modal' =
        rawPlacement === 'banner' || rawPlacement === 'video_modal' ? rawPlacement : 'both';

      affiliateItems.push({
        id: rawId || `aff-${i + 1}-${Date.now()}`,
        title,
        description: cleanPlainLine(item.description, 220),
        priceText: cleanPlainLine(item.priceText, 40),
        originalPriceText: cleanPlainLine(item.originalPriceText, 40),
        badgeText: cleanPlainLine(item.badgeText, 30) || 'Promo Shopee',
        ctaText: cleanPlainLine(item.ctaText, 32) || 'Beli di Shopee',
        imageUrl: imgUrl === '__INVALID__' ? '' : imgUrl,
        affiliateUrl: affUrl,
        placement,
        active: typeof item.active === 'boolean' ? item.active : true,
      });
    }
  }

  const rawFbAppId = cleanPlainLine(raw.facebookAppId, 30);
  let facebookAppId = '';
  if (rawFbAppId) {
    if (/^\d{6,25}$/.test(rawFbAppId)) facebookAppId = rawFbAppId;
    else if (strict) return { value: DEFAULT_SITE_SEO_ADS, error: 'Facebook / Meta App ID harus berupa angka (6–25 digit).' };
  }

  const rawMetaPixel = cleanPlainLine(raw.metaPixelId, 30);
  let metaPixelId = '';
  if (rawMetaPixel) {
    if (/^\d{8,20}$/.test(rawMetaPixel)) metaPixelId = rawMetaPixel;
    else if (strict) return { value: DEFAULT_SITE_SEO_ADS, error: 'Meta Pixel ID (Facebook Pixel) harus berupa angka (8–20 digit).' };
  }

  const ogTitle = cleanPlainLine(raw.ogTitle, 120);
  const ogDescription = cleanPlainLine(raw.ogDescription, 320);
  const ogImageUrlRaw = sanitizeHttpsUrl(raw.ogImageUrl, true);
  if (ogImageUrlRaw === '__INVALID__' && strict) {
    return { value: DEFAULT_SITE_SEO_ADS, error: 'URL Gambar OpenGraph (og:image) harus berupa tautan HTTPS yang valid.' };
  }
  const ogImageUrl = ogImageUrlRaw === '__INVALID__' ? DEFAULT_SITE_SEO_ADS.ogImageUrl : ogImageUrlRaw;

  const rawLocale = cleanPlainLine(raw.ogLocale, 15);
  const ogLocale = /^[a-z]{2}_[A-Z]{2}$/.test(rawLocale) ? rawLocale : 'id_ID';

  const twitterCard: TwitterCardType = raw.twitterCard === 'summary' ? 'summary' : 'summary_large_image';
  const rawTwitter = cleanPlainLine(raw.twitterHandle, 40).replace(/^@+/, '');
  let twitterHandle = '';
  if (rawTwitter) {
    if (/^[a-zA-Z0-9_]{1,30}$/.test(rawTwitter)) twitterHandle = `@${rawTwitter}`;
    else if (strict) return { value: DEFAULT_SITE_SEO_ADS, error: 'Username X / Twitter tidak valid (hanya huruf, angka, dan underscore).' };
  }

  const rawGa4 = cleanPlainLine(raw.googleAnalyticsId, 30).toUpperCase();
  let googleAnalyticsId = '';
  if (rawGa4) {
    if (/^(G-[A-Z0-9]{6,20}|AW-\d{6,20})$/.test(rawGa4)) googleAnalyticsId = rawGa4;
    else if (strict) return { value: DEFAULT_SITE_SEO_ADS, error: 'Format Google Analytics 4 tidak valid. Contoh: G-XXXXXXXXXX' };
  }

  const rawGtm = cleanPlainLine(raw.googleTagManagerId, 30).toUpperCase();
  let googleTagManagerId = '';
  if (rawGtm) {
    if (/^GTM-[A-Z0-9]{4,16}$/.test(rawGtm)) googleTagManagerId = rawGtm;
    else if (strict) return { value: DEFAULT_SITE_SEO_ADS, error: 'Format Google Tag Manager tidak valid. Contoh: GTM-XXXXXXX' };
  }

  const rawTiktok = cleanPlainLine(raw.tiktokPixelId, 35).toUpperCase();
  let tiktokPixelId = '';
  if (rawTiktok) {
    if (/^[A-Z0-9]{10,30}$/.test(rawTiktok)) tiktokPixelId = rawTiktok;
    else if (strict) return { value: DEFAULT_SITE_SEO_ADS, error: 'Format TikTok Pixel ID tidak valid (10–30 karakter huruf/angka).' };
  }

  const rawClarity = cleanPlainLine(raw.clarityProjectId, 30);
  let clarityProjectId = '';
  if (rawClarity) {
    if (/^[a-zA-Z0-9]{6,20}$/.test(rawClarity)) clarityProjectId = rawClarity;
    else if (strict) return { value: DEFAULT_SITE_SEO_ADS, error: 'Format Microsoft Clarity Project ID tidak valid (6–20 karakter huruf/angka).' };
  }

  return {
    value: {
      metaTitle,
      metaDescription,
      metaKeywords,
      canonicalUrl: canonicalUrl === '__INVALID__' ? '' : canonicalUrl,
      robotsDirective,
      enableJsonLd,
      enableSitemap,
      customRobotsTxt,

      googleSiteVerification: gVer.val,
      bingSiteVerification: bVer.val,
      braveSiteVerification: brVer.val,
      yandexVerification: yVer.val,
      baiduVerification: bdVer.val,
      naverVerification: nVer.val,
      pinterestVerification: pVer.val,
      indexNowKey,

      adsensePublisherId,
      adsenseAutoAds,
      adsTxtCustomLines,

      gamEnabled,
      gamNetworkCode,
      gamBannerAdUnitPath,
      gamModalAdUnitPath,
      gamBannerSizePreset,

      premiumAdFreeEnabled,
      showFreeBannerAd,
      adsenseBannerSlotId,
      rewardedVideoDownloadEnabled,
      rewardedVideoDurationSeconds,
      rewardedVideoUrl,
      rewardedVideoClickUrl,
      rewardedVideoTitle,
      rewardedVideoSponsorName,

      customBannerMode,
      customBannerImageUrl: customBannerImageUrl === '__INVALID__' ? '' : customBannerImageUrl,
      customBannerClickUrl,
      customBannerText,
      customBannerCtaText,
      customBannerHtml,
      rewardedVideoPosterUrl: rewardedVideoPosterUrl === '__INVALID__' ? '' : rewardedVideoPosterUrl,
      rewardedVideoCustomHtml,

      adNetworkStrategy,
      rotateCustomBannerOnReload,
      affiliateAdsEnabled,
      affiliatePriorityOverAdsense,
      affiliateRotateSeconds,
      affiliateItems,

      facebookDomainVerification: fbDomVer.val,
      facebookAppId,
      metaPixelId,
      ogTitle,
      ogDescription,
      ogImageUrl,
      ogLocale,
      twitterCard,
      twitterHandle,

      googleAnalyticsId,
      googleTagManagerId,
      tiktokPixelId,
      clarityProjectId,
    },
  };
}

async function getSiteSeoAds(env: WorkerEnv): Promise<SiteSeoAdsSettings> {
  try {
    const row = await sqlQueryOne<{ config_value: string }>(
      env,
      `SELECT config_value FROM app_config WHERE config_key = ?`,
      ['site_seo_ads'],
    );
    if (!row?.config_value) return { ...DEFAULT_SITE_SEO_ADS };
    const parsed = JSON.parse(row.config_value) as Record<string, unknown>;
    return normalizeSeoAdsPayload(parsed, false).value;
  } catch {
    return { ...DEFAULT_SITE_SEO_ADS };
  }
}

function escapeHtmlAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildAdsTxtContent(seoAds: SiteSeoAdsSettings): string {
  const lines: string[] = [];
  if (seoAds.adsensePublisherId) {
    const pubId = seoAds.adsensePublisherId.replace(/^ca-/, '');
    lines.push(`google.com, ${pubId}, DIRECT, f08c47fec0942fa0`);
  }
  if (seoAds.adsTxtCustomLines) {
    for (const rawLine of seoAds.adsTxtCustomLines.split('\n')) {
      const line = rawLine.trim();
      if (!line) continue;
      if (!lines.includes(line)) lines.push(line);
    }
  }
  if (lines.length === 0) {
    return '# ads.txt belum dikonfigurasi. Atur Google AdSense Publisher ID di Admin Panel -> SEO, Search & AdSense.\n';
  }
  return `${lines.join('\n')}\n`;
}

function buildRobotsTxtContent(seoAds: SiteSeoAdsSettings, origin: string): string {
  const baseOrigin = seoAds.canonicalUrl ? seoAds.canonicalUrl.replace(/\/+$/, '') : origin.replace(/\/+$/, '');
  const disallowAll = seoAds.robotsDirective.startsWith('noindex');
  const lines: string[] = [
    'User-agent: *',
    disallowAll ? 'Disallow: /' : 'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
  ];
  if (seoAds.customRobotsTxt) {
    lines.push('');
    lines.push(seoAds.customRobotsTxt);
  }
  if (seoAds.enableSitemap && !disallowAll) {
    lines.push('');
    lines.push(`Sitemap: ${baseOrigin}/sitemap.xml`);
  }
  return `${lines.join('\n')}\n`;
}

function buildSitemapXmlContent(seoAds: SiteSeoAdsSettings, origin: string): string {
  const baseOrigin = seoAds.canonicalUrl ? seoAds.canonicalUrl.replace(/\/+$/, '') : origin.replace(/\/+$/, '');
  const today = new Date().toISOString().slice(0, 10);
  const routes: Array<{ path: string; changefreq: string; priority: string }> = [
    { path: '/', changefreq: 'weekly', priority: '1.0' },
    { path: '/about', changefreq: 'monthly', priority: '0.7' },
    { path: '/faq', changefreq: 'weekly', priority: '0.8' },
    { path: '/contact', changefreq: 'monthly', priority: '0.7' },
    { path: '/tos', changefreq: 'monthly', priority: '0.6' },
    { path: '/privacy', changefreq: 'monthly', priority: '0.6' },
    { path: '/disclaimer', changefreq: 'monthly', priority: '0.5' },
  ];
  const urlNodes = routes
    .map(
      (r) => `  <url>
    <loc>${escapeXml(`${baseOrigin}${r.path}`)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${r.changefreq}</changefreq>
    <priority>${r.priority}</priority>
  </url>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlNodes}
</urlset>
`;
}

function injectSeoAndAdsIntoHtml(
  html: string,
  branding: SiteBranding,
  seoAds: SiteSeoAdsSettings,
  requestUrl: URL,
  suppressAds = false,
): string {
  const brandName = branding.siteName || DEFAULT_SITE_BRANDING.siteName;
  const pageTitle = seoAds.metaTitle || (branding.siteTagline ? `${brandName} — ${branding.siteTagline}` : brandName);
  const description = seoAds.metaDescription || DEFAULT_SITE_SEO_ADS.metaDescription;
  const ogTitle = seoAds.ogTitle || pageTitle;
  const ogDescription = seoAds.ogDescription || description;
  const origin = seoAds.canonicalUrl ? seoAds.canonicalUrl.replace(/\/+$/, '') : requestUrl.origin;
  const canonicalHref = seoAds.canonicalUrl
    ? `${origin}${requestUrl.pathname === '/' ? '/' : requestUrl.pathname}`
    : `${requestUrl.origin}${requestUrl.pathname}`;
  const rawOgImg = seoAds.ogImageUrl || branding.logoUrl || DEFAULT_SITE_BRANDING.logoUrl;
  const ogImageHref = rawOgImg.startsWith('/') ? `${origin}${rawOgImg}` : rawOgImg;

  // Strip static default SEO tags so server-injected dynamic tags do not duplicate
  let out = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlAttr(pageTitle)}</title>`)
    .replace(/<meta\s+name="robots"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="description"[^>]*>\s*/gi, '')
    .replace(/<meta\s+property="og:[^"]+"[^>]*>\s*/gi, '')
    .replace(/<meta\s+name="twitter:[^"]+"[^>]*>\s*/gi, '')
    .replace(/<script\s+type="application\/ld\+json"\s+id="purrpdf-jsonld"[\s\S]*?<\/script>\s*/gi, '');

  const headTags: string[] = [];
  headTags.push(`<meta name="robots" content="${escapeHtmlAttr(seoAds.robotsDirective)}" />`);
  if (description) {
    headTags.push(`<meta name="description" content="${escapeHtmlAttr(description)}" />`);
  }
  if (seoAds.metaKeywords) {
    headTags.push(`<meta name="keywords" content="${escapeHtmlAttr(seoAds.metaKeywords)}" />`);
  }
  headTags.push(`<link rel="canonical" href="${escapeHtmlAttr(canonicalHref)}" />`);

  // Search engine & domain verifications
  if (seoAds.googleSiteVerification) {
    headTags.push(`<meta name="google-site-verification" content="${escapeHtmlAttr(seoAds.googleSiteVerification)}" />`);
  }
  if (seoAds.bingSiteVerification) {
    headTags.push(`<meta name="msvalidate.01" content="${escapeHtmlAttr(seoAds.bingSiteVerification)}" />`);
  }
  if (seoAds.braveSiteVerification) {
    headTags.push(`<meta name="brave-site-verification" content="${escapeHtmlAttr(seoAds.braveSiteVerification)}" />`);
  }
  if (seoAds.yandexVerification) {
    headTags.push(`<meta name="yandex-verification" content="${escapeHtmlAttr(seoAds.yandexVerification)}" />`);
  }
  if (seoAds.baiduVerification) {
    headTags.push(`<meta name="baidu-site-verification" content="${escapeHtmlAttr(seoAds.baiduVerification)}" />`);
  }
  if (seoAds.naverVerification) {
    headTags.push(`<meta name="naver-site-verification" content="${escapeHtmlAttr(seoAds.naverVerification)}" />`);
  }
  if (seoAds.pinterestVerification) {
    headTags.push(`<meta name="p:domain_verify" content="${escapeHtmlAttr(seoAds.pinterestVerification)}" />`);
  }
  if (seoAds.facebookDomainVerification) {
    headTags.push(`<meta name="facebook-domain-verification" content="${escapeHtmlAttr(seoAds.facebookDomainVerification)}" />`);
  }

  // OpenGraph (Facebook / Meta / WhatsApp / LinkedIn / Discord)
  headTags.push(`<meta property="og:type" content="website" />`);
  headTags.push(`<meta property="og:site_name" content="${escapeHtmlAttr(brandName)}" />`);
  headTags.push(`<meta property="og:locale" content="${escapeHtmlAttr(seoAds.ogLocale)}" />`);
  headTags.push(`<meta property="og:url" content="${escapeHtmlAttr(canonicalHref)}" />`);
  headTags.push(`<meta property="og:title" content="${escapeHtmlAttr(ogTitle)}" />`);
  if (ogDescription) {
    headTags.push(`<meta property="og:description" content="${escapeHtmlAttr(ogDescription)}" />`);
  }
  if (ogImageHref && !ogImageHref.startsWith('data:')) {
    headTags.push(`<meta property="og:image" content="${escapeHtmlAttr(ogImageHref)}" />`);
  }
  if (seoAds.facebookAppId) {
    headTags.push(`<meta property="fb:app_id" content="${escapeHtmlAttr(seoAds.facebookAppId)}" />`);
  }

  // Twitter / X Cards
  headTags.push(`<meta name="twitter:card" content="${escapeHtmlAttr(seoAds.twitterCard)}" />`);
  headTags.push(`<meta name="twitter:title" content="${escapeHtmlAttr(ogTitle)}" />`);
  if (ogDescription) {
    headTags.push(`<meta name="twitter:description" content="${escapeHtmlAttr(ogDescription)}" />`);
  }
  if (ogImageHref && !ogImageHref.startsWith('data:')) {
    headTags.push(`<meta name="twitter:image" content="${escapeHtmlAttr(ogImageHref)}" />`);
  }
  if (seoAds.twitterHandle) {
    headTags.push(`<meta name="twitter:site" content="${escapeHtmlAttr(seoAds.twitterHandle)}" />`);
  }

  // Schema.org WebApplication JSON-LD
  if (seoAds.enableJsonLd) {
    const jsonLdObj = {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: brandName,
      url: origin,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'All',
      description,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'IDR',
      },
    };
    const safeJsonLd = JSON.stringify(jsonLdObj).replace(/</g, '\\u003c');
    headTags.push(`<script type="application/ld+json" id="purrpdf-jsonld">${safeJsonLd}</script>`);
  }

  // Google AdSense (validated ca-pub-... only; skip Auto Ads script when Premium FreeAds applies)
  if (seoAds.adsensePublisherId) {
    headTags.push(`<meta name="google-adsense-account" content="${escapeHtmlAttr(seoAds.adsensePublisherId)}" />`);
    if (seoAds.adsenseAutoAds && !suppressAds) {
      headTags.push(
        `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(seoAds.adsensePublisherId)}" crossorigin="anonymous"></script>`,
      );
    }
  }

  // Google Ad Manager / GPT (skip when Premium FreeAds applies)
  if (seoAds.gamEnabled && (seoAds.gamBannerAdUnitPath || seoAds.gamModalAdUnitPath) && !suppressAds) {
    headTags.push('<script async src="https://securepubads.g.doubleclick.net/tag/js/gpt.js"></script>');
  }

  // Google Analytics 4 (validated G-... / AW-... only)
  if (seoAds.googleAnalyticsId) {
    const gaId = seoAds.googleAnalyticsId;
    headTags.push(`<script async src="https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}"></script>`);
    headTags.push(
      `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${JSON.stringify(gaId)});</script>`,
    );
  }

  // Google Tag Manager (validated GTM-... only)
  if (seoAds.googleTagManagerId) {
    const gtmId = seoAds.googleTagManagerId;
    headTags.push(
      `<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer',${JSON.stringify(gtmId)});</script>`,
    );
  }

  // Meta Pixel / Facebook Pixel (validated digits only)
  if (seoAds.metaPixelId) {
    const pxId = seoAds.metaPixelId;
    headTags.push(
      `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${JSON.stringify(pxId)});fbq('track','PageView');</script>`,
    );
  }

  // TikTok Pixel (validated alphanumeric only)
  if (seoAds.tiktokPixelId) {
    const ttId = seoAds.tiktokPixelId;
    headTags.push(
      `<script>!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=['page','track','identify','instances','debug','on','off','once','ready','alias','group','enableCookie','disableCookie'];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e){var n='https://analytics.tiktok.com/i18n/pixel/events.js';ttq._i=ttq._i||{};ttq._i[e]=[];ttq._t=ttq._t||{};ttq._t[e]=+new Date;var a=d.createElement('script');a.type='text/javascript';a.async=!0;a.src=n+'?sdkid='+e+'&lib='+t;var s=d.getElementsByTagName('script')[0];s.parentNode.insertBefore(a,s)};ttq.load(${JSON.stringify(ttId)});ttq.page();}(window,document,'ttq');</script>`,
    );
  }

  // Microsoft Clarity (validated alphanumeric only)
  if (seoAds.clarityProjectId) {
    const clId = seoAds.clarityProjectId;
    headTags.push(
      `<script>(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src='https://www.clarity.ms/tag/'+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,'clarity','script',${JSON.stringify(clId)});</script>`,
    );
  }

  const injectedBlock = `\n    <!-- Dynamic SEO, Search Engine, AdSense & Meta Tags -->\n    ${headTags.join('\n    ')}\n  </head>`;
  if (out.includes('</head>')) {
    out = out.replace('</head>', injectedBlock);
  }
  return out;
}

function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): Response {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Autentikasi Google gagal' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Login Google berhasil. Jendela ini akan tertutup otomatis...'
    : 'Login Google gagal. Silakan tutup jendela ini dan coba lagi.';

  const html = `<!doctype html>
<html lang="id">
  <head><meta charset="utf-8" /><title>PurrPDF — Login Google</title></head>
  <body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#0f172a;color:#f8fafc;">
    <div style="text-align:center;padding:24px;"><p style="font-size:15px;font-weight:600;">${statusText}</p></div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/dashboard';
        }
      })();
    </script>
  </body>
</html>`;
  return new Response(html, {
    status: success ? 200 : 400,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

async function createSession(env: WorkerEnv, userId: string): Promise<string> {
  const rawToken = randomHex(32);
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  await sqlExecute(env, `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)`, [
    tokenHash,
    userId,
    expiresAt,
  ]);
  await sqlExecute(env, `DELETE FROM sessions WHERE expires_at < ?`, [Date.now()]);
  return rawToken;
}

async function resolveAuth(
  request: Request,
  env: WorkerEnv,
): Promise<{ user: DbUserRow | null; viaCookieOnly: boolean; rawToken: string | null }> {
  const authHeader = request.headers.get('authorization');
  let token: string | null = null;
  let viaCookieOnly = false;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim() || null;
  } else {
    const cookies = parseCookies(request.headers.get('cookie'));
    if (cookies[SESSION_COOKIE_NAME]) {
      token = cookies[SESSION_COOKIE_NAME];
      viaCookieOnly = true;
    }
  }
  if (!token) return { user: null, viaCookieOnly: false, rawToken: null };

  const tokenHash = await sha256Hex(token);
  const row = await sqlQueryOne<DbUserRow & { session_expires_at: number }>(
    env,
    `SELECT u.*, s.expires_at AS session_expires_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [tokenHash],
  );
  if (!row) return { user: null, viaCookieOnly: false, rawToken: null };
  if (row.session_expires_at <= Date.now()) {
    await sqlExecute(env, `DELETE FROM sessions WHERE token_hash = ?`, [tokenHash]);
    return { user: null, viaCookieOnly: false, rawToken: null };
  }
  return { user: row, viaCookieOnly, rawToken: token };
}

function checkAuthAndOrigin(
  request: Request,
  env: WorkerEnv,
  auth: { user: DbUserRow | null; viaCookieOnly: boolean },
  requireAdminRole = false,
): Response | null {
  if (!auth.user) return jsonResponse({ error: 'Silakan login terlebih dahulu.' }, 401);
  if (
    auth.viaCookieOnly &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method.toUpperCase()) &&
    !isAllowedOrigin(request, env)
  ) {
    return jsonResponse({ error: 'Origin tidak diizinkan.' }, 403);
  }
  if (requireAdminRole && auth.user.role !== 'admin') {
    return jsonResponse({ error: 'Akses ditolak: khusus Admin.' }, 403);
  }
  return null;
}

async function checkFeatureAllowed(
  env: WorkerEnv,
  user: DbUserRow,
  featureKey: string,
): Promise<{ allowed: boolean; reason?: string }> {
  const flag = await sqlQueryOne<FeatureFlagRow>(
    env,
    `SELECT * FROM feature_flags WHERE feature_key = ?`,
    [featureKey],
  );
  if (!flag) return { allowed: true };
  if (!flag.enabled && user.role !== 'admin') {
    return { allowed: false, reason: `Fitur "${flag.label}" sedang dinonaktifkan oleh Admin.` };
  }
  if (flag.tier === 'premium' && normalizeEffectivePlan(user) !== 'premium' && user.role !== 'admin') {
    if (Boolean(flag.unlockable_via_ad)) {
      const activeUnlock = await sqlQueryOne<{ expires_at: number }>(
        env,
        `SELECT expires_at FROM ad_feature_unlocks WHERE user_id = ? AND feature_key = ? AND expires_at > ?`,
        [user.id, featureKey, Date.now()],
      );
      if (activeUnlock) {
        return { allowed: true };
      }
    }
    return {
      allowed: false,
      reason: `Fitur "${flag.label}" hanya tersedia untuk paket Premium. Upgrade, gunakan voucher, atau buka sementara dengan menonton iklan.`,
    };
  }
  return { allowed: true };
}

async function validateVoucher(env: WorkerEnv, codeRaw: string, userId: string) {
  const code = codeRaw.trim().toUpperCase();
  if (!code) return { ok: false as const, error: 'Masukkan kode voucher terlebih dahulu.' };
  const voucher = await sqlQueryOne<VoucherRow>(env, `SELECT * FROM vouchers WHERE code = ?`, [code]);
  if (!voucher) return { ok: false as const, error: 'Kode voucher tidak ditemukan.' };
  if (!voucher.active) return { ok: false as const, error: 'Kode voucher sudah tidak aktif.' };
  if (voucher.expires_at && Date.parse(voucher.expires_at) <= Date.now()) {
    return { ok: false as const, error: 'Kode voucher sudah kedaluwarsa.' };
  }
  if (Number(voucher.used_count) >= Number(voucher.max_uses)) {
    return { ok: false as const, error: 'Kuota penggunaan voucher ini sudah habis.' };
  }
  const already = await sqlQueryOne<{ id: string }>(
    env,
    `SELECT id FROM voucher_redemptions WHERE voucher_id = ? AND user_id = ?`,
    [voucher.id, userId],
  );
  if (already) return { ok: false as const, error: 'Anda sudah pernah menukarkan kode voucher ini.' };

  const [planRow, paidPackages] = await Promise.all([
    sqlQueryOne<PlanSettingsRow>(env, `SELECT * FROM plan_settings WHERE id = 1`),
    sqlQuery<PlanPackageRow>(
      env,
      `SELECT * FROM plan_packages WHERE active = 1 AND tier = 'premium' AND duration_days > 0 AND price_idr > 0 ORDER BY price_idr ASC, duration_days ASC, sort_order ASC`,
    ),
  ]);
  const settings = mapPlanSettings(planRow);
  const vDays = Math.max(0, Math.round(Number(voucher.duration_days ?? 30)));
  const isPermanent = vDays === 0;
  const formatDurText = (d: number) => {
    if (d === 0) return 'Permanen (Tanpa Batas Waktu)';
    if (d >= 365 && d % 365 === 0) return `${d / 365} Tahun`;
    if (d >= 30 && d % 30 === 0) return `${d / 30} Bulan`;
    return `${d} Hari`;
  };
  const durText = formatDurText(vDays);
  const exactPkg = !isPermanent ? paidPackages.find((p) => Number(p.duration_days) === vDays) : null;
  const basePkg = paidPackages[0] || null;
  const highestPkg = paidPackages.length > 0 ? paidPackages[paidPackages.length - 1] : null;
  const basePriceIdr = isPermanent
    ? Number(highestPkg?.price_idr || settings.yearlyPriceIdr || settings.monthlyPriceIdr)
    : exactPkg
      ? Number(exactPkg.price_idr)
      : basePkg
        ? Math.round((Number(basePkg.price_idr) / Math.max(1, Number(basePkg.duration_days))) * vDays)
        : settings.monthlyPriceIdr;

  let discountAmountIdr = 0;
  let finalPriceIdr = basePriceIdr;
  let benefitLabel = '';
  if (voucher.voucher_type === 'free_premium') {
    discountAmountIdr = basePriceIdr;
    finalPriceIdr = 0;
    benefitLabel = isPermanent
      ? 'Paket Premium Permanen (Tanpa Batas Waktu)'
      : `Paket Premium Gratis ${durText}`;
  } else if (voucher.voucher_type === 'discount_percent') {
    const pct = Math.max(0, Math.min(100, Number(voucher.discount_value)));
    discountAmountIdr = Math.round((basePriceIdr * pct) / 100);
    finalPriceIdr = Math.max(0, basePriceIdr - discountAmountIdr);
    benefitLabel = `Potongan ${pct}% — Aktivasi Premium ${durText} (Rp ${finalPriceIdr.toLocaleString('id-ID')})`;
  } else {
    discountAmountIdr = Math.min(basePriceIdr, Math.max(0, Number(voucher.discount_value)));
    finalPriceIdr = Math.max(0, basePriceIdr - discountAmountIdr);
    benefitLabel = `Potongan Rp ${discountAmountIdr.toLocaleString('id-ID')} — Aktivasi Premium ${durText} (Rp ${finalPriceIdr.toLocaleString('id-ID')})`;
  }

  return {
    ok: true as const,
    voucher,
    originalPriceIdr: basePriceIdr,
    discountAmountIdr,
    finalPriceIdr,
    benefitLabel,
  };
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = (await request.json()) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function handleApiRequest(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const googleConfigured = Boolean(cleanEnv(env.GOOGLE_CLIENT_ID) && cleanEnv(env.GOOGLE_CLIENT_SECRET));

  try {
    // 0. Server-side QR Code Proxy via GarisKode API (keeps GARISKODE_API_KEY strictly on server)
    if (method === 'GET' && path === '/api/qr') {
      const rawData = (url.searchParams.get('data') || '').trim();
      if (!rawData || rawData.length > 1500) {
        return jsonResponse({ error: 'Parameter data QR harus 1–1500 karakter.' }, 400);
      }
      const rawFormat = (url.searchParams.get('format') || 'png').toLowerCase();
      const format = rawFormat === 'svg' ? 'svg' : 'png';
      const rawSize = Number(url.searchParams.get('size') || 320);
      const size = Math.max(120, Math.min(600, Math.round(Number.isFinite(rawSize) ? rawSize : 320)));
      const rawFg = (url.searchParams.get('fg') || '000000').replace(/^#/, '');
      const fg = /^[0-9a-fA-F]{6}$/.test(rawFg) ? rawFg.toUpperCase() : '000000';
      const rawBg = (url.searchParams.get('bg') || 'FFFFFF').replace(/^#/, '');
      const bg = /^[0-9a-fA-F]{6}$/.test(rawBg) ? rawBg.toUpperCase() : 'FFFFFF';
      const rawEcc = (url.searchParams.get('ecc') || 'M').toUpperCase();
      const ecc = rawEcc === 'L' || rawEcc === 'M' || rawEcc === 'Q' || rawEcc === 'H' ? rawEcc : 'M';

      const upstreamParams = new URLSearchParams({
        data: rawData,
        format,
        size: String(size),
        fg,
        bg,
        ecc,
      });

      const upstreamHeaders: Record<string, string> = {
        Accept: format === 'svg' ? 'image/svg+xml' : 'image/png',
      };
      const garisKodeKey = cleanEnv(env.GARISKODE_API_KEY);
      if (garisKodeKey) {
        upstreamHeaders['X-API-Key'] = garisKodeKey;
      }

      const upstream = await fetch(`https://gariskode.my.id/api/qr?${upstreamParams.toString()}`, {
        method: 'GET',
        headers: upstreamHeaders,
      });

      if (!upstream.ok) {
        return jsonResponse({ error: `Gagal membuat QR Code dari layanan GarisKode (HTTP ${upstream.status}).` }, 502);
      }

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      const expectedMime = format === 'svg' ? 'image/svg+xml' : 'image/png';
      if (!contentType.startsWith('image/')) {
        return jsonResponse({ error: 'Respons layanan QR tidak berupa gambar yang valid.' }, 502);
      }

      const imgBytes = await upstream.arrayBuffer();
      return new Response(imgBytes, {
        status: 200,
        headers: {
          'Content-Type': contentType.includes('svg') ? 'image/svg+xml' : expectedMime,
          'Cache-Control': 'public, max-age=3600',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    // 0b. Public Contact Inquiry Submission
    if (method === 'POST' && path === '/api/contact') {
      const body = await readJsonBody(request);
      if (!body || typeof body !== 'object') {
        return jsonResponse({ error: 'Format permintaan tidak valid.' }, 400);
      }
      const name = String(body.name || '').trim().slice(0, 100);
      const email = String(body.email || '').trim().toLowerCase().slice(0, 160);
      const topic = String(body.topic || 'general').trim().slice(0, 60) || 'general';
      const message = String(body.message || '').trim().slice(0, 3000);
      if (name.length < 2) {
        return jsonResponse({ error: 'Nama minimal 2 karakter.' }, 400);
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return jsonResponse({ error: 'Alamat email tidak valid.' }, 400);
      }
      if (message.length < 10) {
        return jsonResponse({ error: 'Pesan minimal 10 karakter agar tim kami dapat membantu dengan jelas.' }, 400);
      }
      const id = crypto.randomUUID();
      if (env.DB) {
        await sqlExecute(
          env,
          `INSERT INTO contact_messages (id, name, email, topic, message) VALUES (?, ?, ?, ?, ?)`,
          [id, name, email, topic, message],
        );
      }
      return jsonResponse({ ok: true, id, message: 'Pesan Anda telah diterima. Tim kami akan segera menindaklanjuti melalui email.' });
    }

    // 1. Bootstrap
    if (method === 'GET' && path === '/api/bootstrap') {
      const auth = await resolveAuth(request, env).catch(() => ({ user: null, viaCookieOnly: false, rawToken: null }));
      const nowMs = Date.now();
      const [featureRows, planRow, packageRows, adminCountRow, branding, seoAds, unlockRows] = await Promise.all([
        sqlQuery<FeatureFlagRow>(env, `SELECT * FROM feature_flags ORDER BY sort_order ASC, feature_key ASC`),
        sqlQueryOne<PlanSettingsRow>(env, `SELECT * FROM plan_settings WHERE id = 1`),
        sqlQuery<PlanPackageRow>(env, `SELECT * FROM plan_packages WHERE active = 1 ORDER BY sort_order ASC, created_at ASC`),
        sqlQueryOne<{ total: number }>(env, `SELECT COUNT(*) AS total FROM users WHERE role = 'admin'`),
        getSiteBranding(env),
        getSiteSeoAds(env),
        auth.user
          ? sqlQuery<{ feature_key: string; expires_at: number }>(
              env,
              `SELECT feature_key, expires_at FROM ad_feature_unlocks WHERE user_id = ? AND expires_at > ?`,
              [auth.user.id, nowMs],
            )
          : Promise.resolve([]),
      ]);
      const featureUnlocks: Record<string, number> = {};
      for (const row of unlockRows) {
        featureUnlocks[row.feature_key] = Number(row.expires_at);
      }
      return jsonResponse({
        user: auth.user ? serializeUser(auth.user) : null,
        features: featureRows.map(mapFeatureRow),
        featureUnlocks,
        planSettings: mapPlanSettings(planRow),
        planPackages: packageRows.map(mapPlanPackage),
        branding,
        seoAds,
        googleOAuthConfigured: googleConfigured,
        emailDeliveryConfigured: isEmailDeliveryConfigured(env),
        serverVerifyEmailConfigured: Boolean(getServerVerifyEmail(env)),
        hasAdmin: Number(adminCountRow?.total || 0) > 0,
        adminPasscodeConfigured: Boolean(cleanEnv(env.ADMIN_PASSCODE)),
        callbackUrl: getRedirectUri(request, env),
      });
    }

    // 1b. Unlock a Premium feature temporarily after watching an ad
    const unlockFeatureMatch = path.match(/^\/api\/features\/([^/]+)\/unlock-ad$/);
    if (method === 'POST' && unlockFeatureMatch) {
      if (!isAllowedOrigin(request, env)) {
        return jsonResponse({ error: 'Origin tidak diizinkan.' }, 403);
      }
      const key = decodeURIComponent(unlockFeatureMatch[1]);
      const flag = await sqlQueryOne<FeatureFlagRow>(env, `SELECT * FROM feature_flags WHERE feature_key = ?`, [key]);
      if (!flag) return jsonResponse({ error: 'Fitur tidak ditemukan.' }, 404);
      if (!flag.enabled) {
        return jsonResponse({ error: `Fitur "${flag.label}" sedang dinonaktifkan oleh Admin.` }, 400);
      }
      if (flag.tier !== 'premium') {
        return jsonResponse({ error: `Fitur "${flag.label}" sudah gratis untuk semua pengguna.` }, 400);
      }
      if (!flag.unlockable_via_ad) {
        return jsonResponse({ error: `Fitur "${flag.label}" tidak diizinkan dibuka lewat iklan.` }, 403);
      }
      const durationMinutes = Math.max(1, Math.min(10080, Math.round(Number(flag.ad_unlock_minutes ?? 60) || 60)));
      const expiresAt = Date.now() + durationMinutes * 60_000;
      const auth = await resolveAuth(request, env).catch(() => ({ user: null, viaCookieOnly: false, rawToken: null }));
      if (auth.user) {
        await sqlExecute(
          env,
          `INSERT OR REPLACE INTO ad_feature_unlocks (user_id, feature_key, expires_at, unlocked_at)
           VALUES (?, ?, ?, datetime('now'))`,
          [auth.user.id, key, expiresAt],
        );
      }
      return jsonResponse({
        featureKey: key,
        expiresAt,
        durationMinutes,
        label: flag.label,
      });
    }

    // 2. Google OAuth URL
    if (method === 'GET' && path === '/api/auth/google/url') {
      if (!googleConfigured) {
        return jsonResponse(
          {
            error: 'GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET belum diatur di Cloudflare Workers Secrets.',
            callbackUrl: getRedirectUri(request, env),
            googleConsoleUrl: GOOGLE_CONSOLE_URL,
          },
          400,
        );
      }
      const state = randomHex(32);
      const nonce = randomHex(32);
      const nonceHash = await sha256Hex(nonce);
      await sqlExecute(
        env,
        `INSERT OR REPLACE INTO app_config (config_key, config_value, updated_at) VALUES (?, ?, datetime('now'))`,
        [`oauth_state:${state}`, JSON.stringify({ nonceHash, expiresAt: Date.now() + STATE_TTL_MS })],
      );
      const params = new URLSearchParams({
        client_id: cleanEnv(env.GOOGLE_CLIENT_ID),
        redirect_uri: getRedirectUri(request, env),
        response_type: 'code',
        scope: 'openid email profile',
        access_type: 'online',
        prompt: 'select_account',
        state,
      });
      return jsonResponse(
        { url: `${GOOGLE_AUTHORIZE_URL}?${params.toString()}` },
        200,
        { 'Set-Cookie': buildCookie(STATE_COOKIE_NAME, nonce, { maxAge: 600, path: '/auth/callback' }) },
      );
    }

    // 3. Google OAuth Callback
    if (method === 'GET' && (path === '/auth/callback' || path === '/auth/callback/')) {
      const oauthError = url.searchParams.get('error');
      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');
      const cookies = parseCookies(request.headers.get('cookie'));
      const cookieNonce = cookies[STATE_COOKIE_NAME];
      const clearStateCookie = buildCookie(STATE_COOKIE_NAME, '', { maxAge: 0, path: '/auth/callback' });

      if (oauthError || !code || !state || !cookieNonce) {
        const res = renderOAuthCallbackHtml(false, oauthError || 'Sesi OAuth tidak valid atau kedaluwarsa.');
        res.headers.append('Set-Cookie', clearStateCookie);
        return res;
      }

      const stateRow = await sqlQueryOne<{ config_value: string }>(
        env,
        `SELECT config_value FROM app_config WHERE config_key = ?`,
        [`oauth_state:${state}`],
      );
      await sqlExecute(env, `DELETE FROM app_config WHERE config_key = ?`, [`oauth_state:${state}`]);

      let stateValid = false;
      if (stateRow?.config_value) {
        try {
          const parsed = JSON.parse(stateRow.config_value) as { nonceHash?: string; expiresAt?: number };
          if (parsed.nonceHash && parsed.expiresAt && parsed.expiresAt > Date.now()) {
            stateValid = timingSafeEqual(parsed.nonceHash, await sha256Hex(cookieNonce));
          }
        } catch {
          stateValid = false;
        }
      }

      if (!stateValid) {
        const res = renderOAuthCallbackHtml(false, 'Sesi OAuth tidak valid atau sudah digunakan.');
        res.headers.append('Set-Cookie', clearStateCookie);
        return res;
      }

      const tokenResp = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: cleanEnv(env.GOOGLE_CLIENT_ID),
          client_secret: cleanEnv(env.GOOGLE_CLIENT_SECRET),
          code,
          redirect_uri: getRedirectUri(request, env),
        }),
      });
      const tokenData = (await tokenResp.json()) as { access_token?: string };
      if (!tokenResp.ok || !tokenData.access_token) {
        const res = renderOAuthCallbackHtml(false, 'Gagal menukar kode OAuth Google.');
        res.headers.append('Set-Cookie', clearStateCookie);
        return res;
      }

      const infoResp = await fetch(GOOGLE_USERINFO_URL, {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const profile = (await infoResp.json()) as { sub?: string; email?: string; name?: string; picture?: string };
      if (!infoResp.ok || !profile.sub || !profile.email) {
        const res = renderOAuthCallbackHtml(false, 'Gagal membaca profil akun Google.');
        res.headers.append('Set-Cookie', clearStateCookie);
        return res;
      }

      const email = profile.email.trim().toLowerCase();
      const displayName = (profile.name || email.split('@')[0] || 'Pengguna').slice(0, 120);
      const avatarUrl = (profile.picture || '').slice(0, 500);
      const existing = await sqlQueryOne<DbUserRow>(
        env,
        `SELECT * FROM users WHERE google_id = ? OR email = ? LIMIT 1`,
        [profile.sub, email],
      );
      const adminEmail = cleanEnv(env.ADMIN_EMAIL).toLowerCase();
      const adminCount = await sqlQueryOne<{ total: number }>(
        env,
        `SELECT COUNT(*) AS total FROM users WHERE role = 'admin'`,
      );
      const shouldBeAdmin = (adminEmail && email === adminEmail) || Number(adminCount?.total || 0) === 0;

      let userId: string;
      if (existing) {
        userId = existing.id;
        const nextRole = existing.role === 'admin' || shouldBeAdmin ? 'admin' : 'user';
        await sqlExecute(
          env,
          `UPDATE users SET google_id = ?, name = ?, avatar_url = ?, role = ?, updated_at = datetime('now') WHERE id = ?`,
          [profile.sub, displayName, avatarUrl, nextRole, existing.id],
        );
      } else {
        userId = `usr_${crypto.randomUUID()}`;
        const role = shouldBeAdmin ? 'admin' : 'user';
        const plan = role === 'admin' ? 'premium' : 'free';
        await sqlExecute(
          env,
          `INSERT INTO users (id, google_id, email, name, avatar_url, role, plan) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [userId, profile.sub, email, displayName, avatarUrl, role, plan],
        );
      }

      const sessionToken = await createSession(env, userId);
      const res = renderOAuthCallbackHtml(true);
      res.headers.append('Set-Cookie', clearStateCookie);
      res.headers.append('Set-Cookie', buildCookie(SESSION_COOKIE_NAME, sessionToken, { maxAge: 7 * 86400 }));
      return res;
    }

    // 4. Auth endpoints
    if (method === 'GET' && path === '/api/auth/me') {
      const auth = await resolveAuth(request, env);
      return jsonResponse({ user: auth.user ? serializeUser(auth.user) : null });
    }

    if (method === 'POST' && path === '/api/auth/register') {
      const body = await readJsonBody(request);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonResponse({ error: 'Format email tidak valid.' }, 400);
      if (name.length < 2 || name.length > 100) return jsonResponse({ error: 'Nama harus antara 2 hingga 100 karakter.' }, 400);
      if (password.length < 6 || password.length > 128) return jsonResponse({ error: 'Kata sandi minimal 6 karakter.' }, 400);

      const existing = await sqlQueryOne<{ id: string }>(env, `SELECT id FROM users WHERE email = ?`, [email]);
      if (existing) return jsonResponse({ error: 'Email sudah terdaftar. Silakan masuk.' }, 409);

      const userId = `usr_${crypto.randomUUID()}`;
      const pwdHash = await hashPassword(password);
      await sqlExecute(
        env,
        `INSERT INTO users (id, email, name, password_hash, role, plan) VALUES (?, ?, ?, ?, 'user', 'free')`,
        [userId, email, name, pwdHash],
      );
      const created = await sqlQueryOne<DbUserRow>(env, `SELECT * FROM users WHERE id = ?`, [userId]);
      const token = await createSession(env, userId);
      return jsonResponse(
        { user: created ? serializeUser(created) : null, token },
        201,
        { 'Set-Cookie': buildCookie(SESSION_COOKIE_NAME, token, { maxAge: 7 * 86400 }) },
      );
    }

    if (method === 'POST' && path === '/api/auth/login') {
      const body = await readJsonBody(request);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (!email || !password) return jsonResponse({ error: 'Email dan kata sandi wajib diisi.' }, 400);
      const user = await sqlQueryOne<DbUserRow>(env, `SELECT * FROM users WHERE email = ?`, [email]);
      if (!user || !(await verifyPassword(password, user.password_hash))) {
        return jsonResponse({ error: 'Email atau kata sandi salah.' }, 401);
      }
      const token = await createSession(env, user.id);
      return jsonResponse(
        { user: serializeUser(user), token },
        200,
        { 'Set-Cookie': buildCookie(SESSION_COOKIE_NAME, token, { maxAge: 7 * 86400 }) },
      );
    }

    if (method === 'POST' && path === '/api/auth/claim-admin') {
      const auth = await resolveAuth(request, env);
      const body = await readJsonBody(request);
      const envPasscode = cleanEnv(env.ADMIN_PASSCODE);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const name = typeof body.name === 'string' ? body.name.trim() : 'Admin Studio';
      const password = typeof body.password === 'string' ? body.password : '';
      const passcode = typeof body.passcode === 'string' ? body.passcode : '';

      if (envPasscode) {
        if (!passcode || !timingSafeEqual(passcode, envPasscode)) {
          return jsonResponse({ error: 'Kode sandi Admin (ADMIN_PASSCODE) tidak sesuai.' }, 403);
        }
        if (auth.user) {
          await sqlExecute(
            env,
            `UPDATE users SET role = 'admin', plan = 'premium', updated_at = datetime('now') WHERE id = ?`,
            [auth.user.id],
          );
          const updated = await sqlQueryOne<DbUserRow>(env, `SELECT * FROM users WHERE id = ?`, [auth.user.id]);
          return jsonResponse({ user: updated ? serializeUser(updated) : null });
        }
      } else {
        const adminCount = await sqlQueryOne<{ total: number }>(
          env,
          `SELECT COUNT(*) AS total FROM users WHERE role = 'admin'`,
        );
        if (Number(adminCount?.total || 0) > 0) {
          return jsonResponse({ error: 'Akun Admin sudah diklaim. Silakan login menggunakan akun Admin Anda.' }, 403);
        }
      }

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonResponse({ error: 'Masukkan email Admin yang valid.' }, 400);
      if (password.length < 6 || password.length > 128) return jsonResponse({ error: 'Kata sandi Admin minimal 6 karakter.' }, 400);

      const existing = await sqlQueryOne<DbUserRow>(env, `SELECT * FROM users WHERE email = ?`, [email]);
      const pwdHash = await hashPassword(password);
      let userId: string;
      if (existing) {
        userId = existing.id;
        await sqlExecute(
          env,
          `UPDATE users SET name = ?, password_hash = ?, role = 'admin', plan = 'premium', updated_at = datetime('now') WHERE id = ?`,
          [name || existing.name, pwdHash, existing.id],
        );
      } else {
        userId = `usr_${crypto.randomUUID()}`;
        await sqlExecute(
          env,
          `INSERT INTO users (id, email, name, password_hash, role, plan) VALUES (?, ?, ?, ?, 'admin', 'premium')`,
          [userId, email, name || 'Admin Studio', pwdHash],
        );
      }
      const adminUser = await sqlQueryOne<DbUserRow>(env, `SELECT * FROM users WHERE id = ?`, [userId]);
      const token = await createSession(env, userId);
      return jsonResponse(
        { user: adminUser ? serializeUser(adminUser) : null, token },
        201,
        { 'Set-Cookie': buildCookie(SESSION_COOKIE_NAME, token, { maxAge: 7 * 86400 }) },
      );
    }

    if (method === 'POST' && path === '/api/auth/logout') {
      const auth = await resolveAuth(request, env);
      if (auth.viaCookieOnly && !isAllowedOrigin(request, env)) {
        return jsonResponse({ error: 'Origin tidak diizinkan.' }, 403);
      }
      if (auth.rawToken) {
        await sqlExecute(env, `DELETE FROM sessions WHERE token_hash = ?`, [await sha256Hex(auth.rawToken)]);
      }
      return jsonResponse({ ok: true }, 200, { 'Set-Cookie': buildCookie(SESSION_COOKIE_NAME, '', { maxAge: 0 }) });
    }

    // 4b. Forgot password (send 6-digit OTP to user email + notice to server verification email)
    if (method === 'POST' && path === '/api/auth/forgot-password') {
      if (request.headers.get('origin') && !isAllowedOrigin(request, env)) {
        return jsonResponse({ error: 'Origin tidak diizinkan.' }, 403);
      }
      if (!isEmailDeliveryConfigured(env)) {
        return jsonResponse(
          {
            error:
              'Layanan pengiriman email verifikasi belum aktif di server. Admin perlu mengatur RESEND_API_KEY, MAIL_FROM, dan SERVER_VERIFY_EMAIL di environment secrets.',
          },
          503,
        );
      }
      const body = await readJsonBody(request);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!EMAIL_ADDRESS_REGEX.test(email)) {
        return jsonResponse({ error: 'Masukkan alamat email yang valid.' }, 400);
      }

      const nowMs = Date.now();
      await sqlExecute(env, `DELETE FROM password_verification_codes WHERE expires_at < ?`, [nowMs - 24 * 60 * 60 * 1000]);

      const recent = await sqlQueryOne<{ expires_at: number }>(
        env,
        `SELECT expires_at FROM password_verification_codes
         WHERE email = ? AND purpose = 'forgot_password' AND used_at IS NULL
         ORDER BY created_at DESC LIMIT 1`,
        [email],
      );
      if (recent && recent.expires_at - PASSWORD_OTP_TTL_MS > nowMs - PASSWORD_OTP_COOLDOWN_MS) {
        return jsonResponse({ error: 'Mohon tunggu sekitar 1 menit sebelum meminta kode verifikasi baru.' }, 429);
      }

      const user = await sqlQueryOne<DbUserRow>(env, `SELECT * FROM users WHERE email = ?`, [email]);
      if (user) {
        const code = generateOtp6();
        const codeHash = await sha256Hex(code);
        const reqId = `pwd_${crypto.randomUUID()}`;
        const branding = await getSiteBranding(env);
        await sqlExecute(
          env,
          `UPDATE password_verification_codes SET used_at = ? WHERE user_id = ? AND purpose = 'forgot_password' AND used_at IS NULL`,
          [nowMs, user.id],
        );
        await sqlExecute(
          env,
          `INSERT INTO password_verification_codes (id, user_id, email, purpose, code_hash, expires_at)
           VALUES (?, ?, ?, 'forgot_password', ?, ?)`,
          [reqId, user.id, user.email.toLowerCase(), codeHash, nowMs + PASSWORD_OTP_TTL_MS],
        );
        const mailRes = await sendPasswordVerificationEmails(env, {
          userEmail: user.email,
          userName: user.name,
          code,
          purpose: 'forgot_password',
          requestId: reqId,
          siteName: branding.siteName,
        });
        if (!mailRes.sent) {
          return jsonResponse({ error: mailRes.error || 'Gagal mengirim email verifikasi.' }, 502);
        }
      }

      return jsonResponse({
        ok: true,
        message:
          'Jika email terdaftar, kode verifikasi 6 digit telah dikirim ke email Anda dan pemberitahuan telah diteruskan ke email server verifikasi.',
      });
    }

    if (method === 'POST' && path === '/api/auth/verify-reset-code') {
      if (request.headers.get('origin') && !isAllowedOrigin(request, env)) {
        return jsonResponse({ error: 'Origin tidak diizinkan.' }, 403);
      }
      const body = await readJsonBody(request);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const code = typeof body.code === 'string' ? body.code.replace(/\D/g, '') : '';
      if (!EMAIL_ADDRESS_REGEX.test(email) || code.length !== 6) {
        return jsonResponse({ error: 'Email dan kode verifikasi 6 digit wajib diisi.' }, 400);
      }

      const nowMs = Date.now();
      const row = await sqlQueryOne<PasswordVerificationRow>(
        env,
        `SELECT * FROM password_verification_codes
         WHERE email = ? AND purpose = 'forgot_password' AND used_at IS NULL
         ORDER BY created_at DESC LIMIT 1`,
        [email],
      );
      if (!row || Number(row.expires_at) < nowMs) {
        return jsonResponse({ error: 'Kode verifikasi tidak valid atau sudah kedaluwarsa.' }, 400);
      }
      if (Number(row.attempts) >= PASSWORD_OTP_MAX_ATTEMPTS) {
        return jsonResponse({ error: 'Terlalu banyak percobaan salah. Silakan minta kode verifikasi baru.' }, 429);
      }
      const providedHash = await sha256Hex(code);
      if (!timingSafeEqual(providedHash, row.code_hash)) {
        await sqlExecute(env, `UPDATE password_verification_codes SET attempts = attempts + 1 WHERE id = ?`, [row.id]);
        return jsonResponse({ error: 'Kode verifikasi tidak sesuai.' }, 400);
      }

      const resetToken = randomHex(24);
      const resetTokenHash = await sha256Hex(resetToken);
      await sqlExecute(
        env,
        `UPDATE password_verification_codes SET verified_at = ?, reset_token_hash = ?, expires_at = ? WHERE id = ?`,
        [nowMs, resetTokenHash, nowMs + PASSWORD_TOKEN_TTL_MS, row.id],
      );
      return jsonResponse({ ok: true, resetToken });
    }

    if (method === 'POST' && path === '/api/auth/reset-password') {
      if (request.headers.get('origin') && !isAllowedOrigin(request, env)) {
        return jsonResponse({ error: 'Origin tidak diizinkan.' }, 403);
      }
      const body = await readJsonBody(request);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const resetToken = typeof body.resetToken === 'string' ? body.resetToken.trim() : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
      if (!EMAIL_ADDRESS_REGEX.test(email) || !resetToken) {
        return jsonResponse({ error: 'Sesi verifikasi reset password tidak valid.' }, 400);
      }
      if (newPassword.length < 6 || newPassword.length > 128) {
        return jsonResponse({ error: 'Kata sandi baru harus antara 6 hingga 128 karakter.' }, 400);
      }
      if (newPassword !== confirmPassword) {
        return jsonResponse({ error: 'Konfirmasi kata sandi baru tidak cocok.' }, 400);
      }

      const nowMs = Date.now();
      const tokenHash = await sha256Hex(resetToken);
      const row = await sqlQueryOne<PasswordVerificationRow>(
        env,
        `SELECT * FROM password_verification_codes
         WHERE email = ? AND purpose = 'forgot_password' AND used_at IS NULL AND verified_at IS NOT NULL
         ORDER BY created_at DESC LIMIT 1`,
        [email],
      );
      if (!row || Number(row.expires_at) < nowMs || !row.reset_token_hash || !timingSafeEqual(tokenHash, row.reset_token_hash)) {
        return jsonResponse({ error: 'Token reset password tidak valid atau sudah kedaluwarsa.' }, 400);
      }

      const pwdHash = await hashPassword(newPassword);
      await sqlExecute(
        env,
        `UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`,
        [pwdHash, row.user_id],
      );
      await sqlExecute(env, `UPDATE password_verification_codes SET used_at = ? WHERE id = ?`, [nowMs, row.id]);
      await sqlExecute(env, `DELETE FROM sessions WHERE user_id = ?`, [row.user_id]);
      return jsonResponse({ ok: true, message: 'Kata sandi berhasil diatur ulang. Silakan masuk dengan kata sandi baru Anda.' });
    }

    // 4c. Authenticated password setup right after Google sign-in (ONLY when account is Google-linked and has no password yet)
    if (method === 'POST' && path === '/api/auth/password/google-setup') {
      const auth = await resolveAuth(request, env);
      if (!auth.user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
      if (auth.viaCookieOnly && !isAllowedOrigin(request, env)) {
        return jsonResponse({ error: 'Origin tidak diizinkan.' }, 403);
      }
      if (!auth.user.google_id) {
        return jsonResponse({ error: 'Fitur ini hanya untuk akun yang terhubung dengan Google.' }, 403);
      }
      if (auth.user.password_hash) {
        return jsonResponse({ error: 'Akun Anda sudah memiliki kata sandi. Gunakan verifikasi email lama untuk menggantinya.' }, 409);
      }
      const body = await readJsonBody(request);
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
      if (newPassword.length < 6 || newPassword.length > 128) {
        return jsonResponse({ error: 'Kata sandi baru harus antara 6 hingga 128 karakter.' }, 400);
      }
      if (newPassword !== confirmPassword) {
        return jsonResponse({ error: 'Konfirmasi kata sandi baru tidak cocok.' }, 400);
      }

      const pwdHash = await hashPassword(newPassword);
      await sqlExecute(
        env,
        `UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`,
        [pwdHash, auth.user.id],
      );
      const updated = await sqlQueryOne<DbUserRow>(env, `SELECT * FROM users WHERE id = ?`, [auth.user.id]);
      return jsonResponse({
        ok: true,
        user: updated ? serializeUser(updated) : null,
        message: 'Kata sandi berhasil dibuat. Sekarang Anda dapat masuk dengan email dan kata sandi.',
      });
    }

    // 4d. Authenticated change password (must verify OLD email first via 6-digit OTP)
    if (method === 'POST' && path === '/api/auth/password/request-change-code') {
      const auth = await resolveAuth(request, env);
      if (!auth.user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
      if (auth.viaCookieOnly && !isAllowedOrigin(request, env)) {
        return jsonResponse({ error: 'Origin tidak diizinkan.' }, 403);
      }
      if (!isEmailDeliveryConfigured(env)) {
        return jsonResponse(
          {
            error:
              'Layanan pengiriman email verifikasi belum aktif di server. Admin perlu mengatur RESEND_API_KEY, MAIL_FROM, dan SERVER_VERIFY_EMAIL di environment secrets.',
          },
          503,
        );
      }
      const body = await readJsonBody(request);
      const oldEmail = typeof body.oldEmail === 'string' ? body.oldEmail.trim().toLowerCase() : '';
      if (!EMAIL_ADDRESS_REGEX.test(oldEmail)) {
        return jsonResponse({ error: 'Masukkan alamat email lama akun Anda dengan format yang valid.' }, 400);
      }
      if (oldEmail !== auth.user.email.trim().toLowerCase()) {
        return jsonResponse({ error: 'Email lama tidak cocok dengan email akun yang sedang aktif.' }, 400);
      }

      const nowMs = Date.now();
      const recent = await sqlQueryOne<{ expires_at: number }>(
        env,
        `SELECT expires_at FROM password_verification_codes
         WHERE user_id = ? AND purpose = 'change_password' AND used_at IS NULL
         ORDER BY created_at DESC LIMIT 1`,
        [auth.user.id],
      );
      if (recent && recent.expires_at - PASSWORD_OTP_TTL_MS > nowMs - PASSWORD_OTP_COOLDOWN_MS) {
        return jsonResponse({ error: 'Mohon tunggu sekitar 1 menit sebelum meminta kode verifikasi baru.' }, 429);
      }

      const code = generateOtp6();
      const codeHash = await sha256Hex(code);
      const reqId = `chg_${crypto.randomUUID()}`;
      const branding = await getSiteBranding(env);
      await sqlExecute(
        env,
        `UPDATE password_verification_codes SET used_at = ? WHERE user_id = ? AND purpose = 'change_password' AND used_at IS NULL`,
        [nowMs, auth.user.id],
      );
      await sqlExecute(
        env,
        `INSERT INTO password_verification_codes (id, user_id, email, purpose, code_hash, expires_at)
         VALUES (?, ?, ?, 'change_password', ?, ?)`,
        [reqId, auth.user.id, auth.user.email.toLowerCase(), codeHash, nowMs + PASSWORD_OTP_TTL_MS],
      );

      const mailRes = await sendPasswordVerificationEmails(env, {
        userEmail: auth.user.email,
        userName: auth.user.name,
        code,
        purpose: 'change_password',
        requestId: reqId,
        siteName: branding.siteName,
      });
      if (!mailRes.sent) {
        return jsonResponse({ error: mailRes.error || 'Gagal mengirim email verifikasi.' }, 502);
      }

      return jsonResponse({
        ok: true,
        message: 'Kode verifikasi 6 digit telah dikirim ke email lama Anda dan pemberitahuan telah dikirim ke server verifikasi.',
      });
    }

    if (method === 'POST' && path === '/api/auth/password/verify-change-code') {
      const auth = await resolveAuth(request, env);
      if (!auth.user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
      if (auth.viaCookieOnly && !isAllowedOrigin(request, env)) {
        return jsonResponse({ error: 'Origin tidak diizinkan.' }, 403);
      }
      const body = await readJsonBody(request);
      const code = typeof body.code === 'string' ? body.code.replace(/\D/g, '') : '';
      if (code.length !== 6) {
        return jsonResponse({ error: 'Masukkan kode verifikasi 6 digit.' }, 400);
      }

      const nowMs = Date.now();
      const row = await sqlQueryOne<PasswordVerificationRow>(
        env,
        `SELECT * FROM password_verification_codes
         WHERE user_id = ? AND purpose = 'change_password' AND used_at IS NULL
         ORDER BY created_at DESC LIMIT 1`,
        [auth.user.id],
      );
      if (!row || Number(row.expires_at) < nowMs) {
        return jsonResponse({ error: 'Kode verifikasi tidak valid atau sudah kedaluwarsa.' }, 400);
      }
      if (Number(row.attempts) >= PASSWORD_OTP_MAX_ATTEMPTS) {
        return jsonResponse({ error: 'Terlalu banyak percobaan salah. Silakan kirim ulang kode verifikasi baru.' }, 429);
      }
      const providedHash = await sha256Hex(code);
      if (!timingSafeEqual(providedHash, row.code_hash)) {
        await sqlExecute(env, `UPDATE password_verification_codes SET attempts = attempts + 1 WHERE id = ?`, [row.id]);
        return jsonResponse({ error: 'Kode verifikasi tidak sesuai.' }, 400);
      }

      const changeToken = randomHex(24);
      const changeTokenHash = await sha256Hex(changeToken);
      await sqlExecute(
        env,
        `UPDATE password_verification_codes SET verified_at = ?, reset_token_hash = ?, expires_at = ? WHERE id = ?`,
        [nowMs, changeTokenHash, nowMs + PASSWORD_TOKEN_TTL_MS, row.id],
      );
      return jsonResponse({ ok: true, changeToken });
    }

    if (method === 'POST' && path === '/api/auth/password/change') {
      const auth = await resolveAuth(request, env);
      if (!auth.user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
      if (auth.viaCookieOnly && !isAllowedOrigin(request, env)) {
        return jsonResponse({ error: 'Origin tidak diizinkan.' }, 403);
      }
      const body = await readJsonBody(request);
      const changeToken = typeof body.changeToken === 'string' ? body.changeToken.trim() : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
      if (!changeToken) {
        return jsonResponse({ error: 'Verifikasi email lama wajib diselesaikan terlebih dahulu.' }, 400);
      }
      if (newPassword.length < 6 || newPassword.length > 128) {
        return jsonResponse({ error: 'Kata sandi baru harus antara 6 hingga 128 karakter.' }, 400);
      }
      if (newPassword !== confirmPassword) {
        return jsonResponse({ error: 'Konfirmasi kata sandi baru tidak cocok.' }, 400);
      }

      const nowMs = Date.now();
      const tokenHash = await sha256Hex(changeToken);
      const row = await sqlQueryOne<PasswordVerificationRow>(
        env,
        `SELECT * FROM password_verification_codes
         WHERE user_id = ? AND purpose = 'change_password' AND used_at IS NULL AND verified_at IS NOT NULL
         ORDER BY created_at DESC LIMIT 1`,
        [auth.user.id],
      );
      if (!row || Number(row.expires_at) < nowMs || !row.reset_token_hash || !timingSafeEqual(tokenHash, row.reset_token_hash)) {
        return jsonResponse({ error: 'Sesi verifikasi email lama sudah kedaluwarsa. Silakan ulangi verifikasi.' }, 400);
      }

      const pwdHash = await hashPassword(newPassword);
      await sqlExecute(
        env,
        `UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`,
        [pwdHash, auth.user.id],
      );
      await sqlExecute(env, `UPDATE password_verification_codes SET used_at = ? WHERE id = ?`, [nowMs, row.id]);
      if (auth.rawToken) {
        const currentSessionHash = await sha256Hex(auth.rawToken);
        await sqlExecute(env, `DELETE FROM sessions WHERE user_id = ? AND token_hash != ?`, [auth.user.id, currentSessionHash]);
      }
      const updated = await sqlQueryOne<DbUserRow>(env, `SELECT * FROM users WHERE id = ?`, [auth.user.id]);
      return jsonResponse({
        ok: true,
        user: updated ? serializeUser(updated) : null,
        message: 'Kata sandi berhasil diperbarui. Sesi perangkat lain telah dikeluarkan untuk keamanan akun.',
      });
    }

    // 5. Public PDF Share
    const shareDownloadMatch = path.match(/^\/api\/share\/([^/]+)\/download$/);
    if (method === 'GET' && shareDownloadMatch) {
      const token = decodeURIComponent(shareDownloadMatch[1]).trim();
      const row = await sqlQueryOne<PdfFileRow>(
        env,
        `SELECT file_name, pdf_data_base64, is_public, allow_download FROM pdf_files WHERE share_token = ?`,
        [token],
      );
      if (!row || !row.is_public) return jsonResponse({ error: 'File tidak ditemukan.' }, 404);
      if (!row.allow_download) return jsonResponse({ error: 'Pemilik dokumen menonaktifkan unduhan untuk file ini.' }, 403);
      const bin = atob(row.pdf_data_base64 || '');
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Response(bytes, {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${sanitizeFilenameForHeader(row.file_name)}"`,
        },
      });
    }

    const shareMatch = path.match(/^\/api\/share\/([^/]+)$/);
    if (method === 'GET' && shareMatch) {
      const token = decodeURIComponent(shareMatch[1]).trim();
      const row = await sqlQueryOne<PdfFileRow & { owner_name: string }>(
        env,
        `SELECT f.*, u.name AS owner_name FROM pdf_files f INNER JOIN users u ON u.id = f.user_id WHERE f.share_token = ? AND f.is_public = 1`,
        [token],
      );
      if (!row) return jsonResponse({ error: 'Tautan berbagi PDF tidak ditemukan atau sudah bersifat privat.' }, 404);
      await sqlExecute(env, `UPDATE pdf_files SET share_views = share_views + 1 WHERE id = ?`, [row.id]);
      return jsonResponse({
        file: {
          id: row.id,
          title: row.title,
          fileName: row.file_name,
          ownerName: row.owner_name,
          pageCount: Number(row.page_count),
          sizeBytes: Number(row.size_bytes),
          allowDownload: Boolean(row.allow_download),
          shareViews: Number(row.share_views) + 1,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          pdfDataBase64: row.pdf_data_base64 || '',
        },
      });
    }

    // Authenticated routes below
    const auth = await resolveAuth(request, env);

    // 6. User Files (/api/files)
    if (path === '/api/files' && method === 'GET') {
      const err = checkAuthAndOrigin(request, env, auth);
      if (err) return err;
      const rows = await sqlQuery<PdfFileRow>(
        env,
        `SELECT id, user_id, title, file_name, page_count, size_bytes, thumbnail_data_url,
                share_token, is_public, allow_download, share_views,
                CASE WHEN LENGTH(COALESCE(session_json, '')) > 2 THEN 1 ELSE 0 END AS has_editable_session,
                created_at, updated_at
         FROM pdf_files WHERE user_id = ? ORDER BY updated_at DESC`,
        [auth.user!.id],
      );
      return jsonResponse({ files: rows.map(mapPdfMeta) });
    }

    if (path === '/api/files' && method === 'POST') {
      const err = checkAuthAndOrigin(request, env, auth);
      if (err) return err;
      const user = auth.user!;
      const access = await checkFeatureAllowed(env, user, 'cloud_save');
      if (!access.allowed) return jsonResponse({ error: access.reason, requiresPremium: true, featureKey: 'cloud_save' }, 403);

      const body = await readJsonBody(request);
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 180) : 'Dokumen PDF';
      const fileName = sanitizeFilenameForHeader(typeof body.fileName === 'string' ? body.fileName : `${title}.pdf`);
      const pageCount = Math.max(1, Math.min(500, Number(body.pageCount || 1)));
      const pdfDataBase64 = typeof body.pdfDataBase64 === 'string' ? body.pdfDataBase64.trim() : '';
      const rawSessionJson = typeof body.sessionJson === 'string' ? body.sessionJson.trim() : '';
      const sessionJson = rawSessionJson.length <= 8_000_000 ? rawSessionJson : '';
      const thumbnailDataUrl =
        typeof body.thumbnailDataUrl === 'string' && body.thumbnailDataUrl.startsWith('data:image/')
          ? body.thumbnailDataUrl.slice(0, 250_000)
          : '';
      const isPublic = Boolean(body.isPublic);
      const allowDownload = body.allowDownload === undefined ? true : Boolean(body.allowDownload);
      const existingId = typeof body.fileId === 'string' ? body.fileId.trim() : '';

      if (!pdfDataBase64 || pdfDataBase64.length < 32) return jsonResponse({ error: 'Data file PDF tidak valid.' }, 400);
      if (isPublic) {
        const shareAccess = await checkFeatureAllowed(env, user, 'share_pdf');
        if (!shareAccess.allowed) return jsonResponse({ error: shareAccess.reason, requiresPremium: true, featureKey: 'share_pdf' }, 403);
      }

      const sizeBytes = Math.floor((pdfDataBase64.length * 3) / 4);
      const settings = mapPlanSettings(await sqlQueryOne<PlanSettingsRow>(env, `SELECT * FROM plan_settings WHERE id = 1`));
      const effectivePlan = normalizeEffectivePlan(user);
      const maxFileMb = effectivePlan === 'premium' ? settings.premiumMaxFileMb : settings.freeMaxFileMb;
      const maxFiles = effectivePlan === 'premium' ? settings.premiumMaxFiles : settings.freeMaxFiles;
      if (sizeBytes > maxFileMb * 1024 * 1024) {
        return jsonResponse(
          {
            error: `Ukuran file melebihi batas paket ${effectivePlan === 'premium' ? 'Premium' : 'Free'} (${maxFileMb} MB).`,
            requiresPremium: effectivePlan === 'free',
          },
          413,
        );
      }

      if (existingId) {
        const owned = await sqlQueryOne<PdfFileRow>(env, `SELECT id, user_id FROM pdf_files WHERE id = ?`, [existingId]);
        if (owned && (owned.user_id === user.id || user.role === 'admin')) {
          await sqlExecute(
            env,
            `UPDATE pdf_files
             SET title = ?, file_name = ?, page_count = ?, size_bytes = ?, pdf_data_base64 = ?,
                 session_json = ?, thumbnail_data_url = ?, is_public = ?, allow_download = ?, updated_at = datetime('now')
             WHERE id = ?`,
            [title, fileName, pageCount, sizeBytes, pdfDataBase64, sessionJson, thumbnailDataUrl, isPublic ? 1 : 0, allowDownload ? 1 : 0, owned.id],
          );
          const updated = await sqlQueryOne<PdfFileRow>(
            env,
            `SELECT id, user_id, title, file_name, page_count, size_bytes, thumbnail_data_url,
                    share_token, is_public, allow_download, share_views,
                    CASE WHEN LENGTH(COALESCE(session_json, '')) > 2 THEN 1 ELSE 0 END AS has_editable_session,
                    created_at, updated_at
             FROM pdf_files WHERE id = ?`,
            [owned.id],
          );
          return jsonResponse({ file: updated ? mapPdfMeta(updated) : null });
        }
      }

      const countRow = await sqlQueryOne<{ total: number }>(env, `SELECT COUNT(*) AS total FROM pdf_files WHERE user_id = ?`, [user.id]);
      if (Number(countRow?.total || 0) >= maxFiles && user.role !== 'admin') {
        return jsonResponse(
          {
            error: `Kuota penyimpanan paket ${effectivePlan === 'premium' ? 'Premium' : 'Free'} penuh (${maxFiles} file).`,
            requiresPremium: effectivePlan === 'free',
          },
          403,
        );
      }

      const fileId = `pdf_${crypto.randomUUID()}`;
      const shareToken = randomBase64Url(12);
      await sqlExecute(
        env,
        `INSERT INTO pdf_files (id, user_id, title, file_name, page_count, size_bytes, pdf_data_base64, session_json, thumbnail_data_url, share_token, is_public, allow_download)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [fileId, user.id, title || 'Dokumen PDF', fileName, pageCount, sizeBytes, pdfDataBase64, sessionJson, thumbnailDataUrl, shareToken, isPublic ? 1 : 0, allowDownload ? 1 : 0],
      );
      const created = await sqlQueryOne<PdfFileRow>(
        env,
        `SELECT id, user_id, title, file_name, page_count, size_bytes, thumbnail_data_url,
                share_token, is_public, allow_download, share_views,
                CASE WHEN LENGTH(COALESCE(session_json, '')) > 2 THEN 1 ELSE 0 END AS has_editable_session,
                created_at, updated_at
         FROM pdf_files WHERE id = ?`,
        [fileId],
      );
      return jsonResponse({ file: created ? mapPdfMeta(created) : null }, 201);
    }

    const fileIdMatch = path.match(/^\/api\/files\/([^/]+)$/);
    if (fileIdMatch) {
      const err = checkAuthAndOrigin(request, env, auth);
      if (err) return err;
      const user = auth.user!;
      const fileId = decodeURIComponent(fileIdMatch[1]);
      const row = await sqlQueryOne<PdfFileRow>(env, `SELECT * FROM pdf_files WHERE id = ?`, [fileId]);
      if (!row) return jsonResponse({ error: 'File PDF tidak ditemukan.' }, 404);
      if (row.user_id !== user.id && user.role !== 'admin') return jsonResponse({ error: 'Anda tidak memiliki akses ke file ini.' }, 403);

      if (method === 'GET') {
        return jsonResponse({
          file: {
            ...mapPdfMeta(row),
            pdfDataBase64: row.pdf_data_base64 || '',
            sessionJson: row.session_json || '',
          },
        });
      }
      if (method === 'PATCH') {
        const body = await readJsonBody(request);
        const nextTitle = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 180) : row.title;
        const nextIsPublic = body.isPublic === undefined ? Boolean(row.is_public) : Boolean(body.isPublic);
        const nextAllowDownload = body.allowDownload === undefined ? Boolean(row.allow_download) : Boolean(body.allowDownload);
        const nextToken = body.regenerateShareToken ? randomBase64Url(12) : row.share_token;
        if (nextIsPublic && !row.is_public) {
          const shareAccess = await checkFeatureAllowed(env, user, 'share_pdf');
          if (!shareAccess.allowed) return jsonResponse({ error: shareAccess.reason, requiresPremium: true, featureKey: 'share_pdf' }, 403);
        }
        await sqlExecute(
          env,
          `UPDATE pdf_files SET title = ?, is_public = ?, allow_download = ?, share_token = ?, updated_at = datetime('now') WHERE id = ?`,
          [nextTitle, nextIsPublic ? 1 : 0, nextAllowDownload ? 1 : 0, nextToken, fileId],
        );
        const updated = await sqlQueryOne<PdfFileRow>(
          env,
          `SELECT id, user_id, title, file_name, page_count, size_bytes, thumbnail_data_url,
                  share_token, is_public, allow_download, share_views,
                  CASE WHEN LENGTH(COALESCE(session_json, '')) > 2 THEN 1 ELSE 0 END AS has_editable_session,
                  created_at, updated_at
           FROM pdf_files WHERE id = ?`,
          [fileId],
        );
        return jsonResponse({ file: updated ? mapPdfMeta(updated) : null });
      }
      if (method === 'DELETE') {
        await sqlExecute(env, `DELETE FROM pdf_files WHERE id = ?`, [fileId]);
        return jsonResponse({ ok: true });
      }
    }

    // 6b. User Cloud Workspace Sessions (/api/sessions)
    if (path === '/api/sessions' && method === 'GET') {
      const err = checkAuthAndOrigin(request, env, auth);
      if (err) return err;
      const rows = await sqlQuery<CloudSessionRow>(
        env,
        `SELECT id, user_id, title, tab_count, total_pages, size_bytes, thumbnail_data_url, created_at, updated_at
         FROM cloud_sessions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100`,
        [auth.user!.id],
      );
      return jsonResponse({ sessions: rows.map(mapCloudSessionMeta) });
    }

    if (path === '/api/sessions' && method === 'POST') {
      const err = checkAuthAndOrigin(request, env, auth);
      if (err) return err;
      const user = auth.user!;
      const access = await checkFeatureAllowed(env, user, 'cloud_save');
      if (!access.allowed) return jsonResponse({ error: access.reason, requiresPremium: true, featureKey: 'cloud_save' }, 403);

      const body = await readJsonBody(request);
      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 180) : 'Sesi Kerja PDF';
      const tabCount = Math.max(1, Math.min(50, Number(body.tabCount || 1)));
      const totalPages = Math.max(1, Math.min(500, Number(body.totalPages || 1)));
      const sessionJson = typeof body.sessionJson === 'string' ? body.sessionJson.trim() : '';
      const thumbnailDataUrl =
        typeof body.thumbnailDataUrl === 'string' && body.thumbnailDataUrl.startsWith('data:image/')
          ? body.thumbnailDataUrl.slice(0, 250_000)
          : '';
      const existingId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';

      if (!sessionJson || sessionJson.length < 16) {
        return jsonResponse({ error: 'Data sesi kerja tidak valid.' }, 400);
      }

      const sizeBytes = new TextEncoder().encode(sessionJson).length;
      const settings = mapPlanSettings(await sqlQueryOne<PlanSettingsRow>(env, `SELECT * FROM plan_settings WHERE id = 1`));
      const effectivePlan = normalizeEffectivePlan(user);
      const maxFileMb = effectivePlan === 'premium' ? settings.premiumMaxFileMb : settings.freeMaxFileMb;
      const maxSessions = effectivePlan === 'premium' ? Math.max(30, settings.premiumMaxFiles) : Math.max(5, settings.freeMaxFiles);
      if (sizeBytes > maxFileMb * 1024 * 1024) {
        return jsonResponse(
          {
            error: `Ukuran sesi melebihi batas paket ${effectivePlan === 'premium' ? 'Premium' : 'Free'} (${maxFileMb} MB).`,
            requiresPremium: effectivePlan === 'free',
          },
          413,
        );
      }

      if (existingId) {
        const owned = await sqlQueryOne<CloudSessionRow>(env, `SELECT id, user_id FROM cloud_sessions WHERE id = ?`, [existingId]);
        if (owned && (owned.user_id === user.id || user.role === 'admin')) {
          await sqlExecute(
            env,
            `UPDATE cloud_sessions
             SET title = ?, tab_count = ?, total_pages = ?, size_bytes = ?, thumbnail_data_url = ?, session_json = ?, updated_at = datetime('now')
             WHERE id = ?`,
            [title, tabCount, totalPages, sizeBytes, thumbnailDataUrl, sessionJson, owned.id],
          );
          const updated = await sqlQueryOne<CloudSessionRow>(
            env,
            `SELECT id, user_id, title, tab_count, total_pages, size_bytes, thumbnail_data_url, created_at, updated_at
             FROM cloud_sessions WHERE id = ?`,
            [owned.id],
          );
          return jsonResponse({ session: updated ? mapCloudSessionMeta(updated) : null });
        }
      }

      const countRow = await sqlQueryOne<{ total: number }>(env, `SELECT COUNT(*) AS total FROM cloud_sessions WHERE user_id = ?`, [user.id]);
      if (Number(countRow?.total || 0) >= maxSessions && user.role !== 'admin') {
        return jsonResponse(
          {
            error: `Kuota Sesi Cloud penuh (${maxSessions} sesi). Hapus sesi lama atau perbarui sesi yang sudah ada.`,
            requiresPremium: effectivePlan === 'free',
          },
          403,
        );
      }

      const sessionId = `ses_${crypto.randomUUID()}`;
      await sqlExecute(
        env,
        `INSERT INTO cloud_sessions (id, user_id, title, tab_count, total_pages, size_bytes, thumbnail_data_url, session_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [sessionId, user.id, title, tabCount, totalPages, sizeBytes, thumbnailDataUrl, sessionJson],
      );
      const created = await sqlQueryOne<CloudSessionRow>(
        env,
        `SELECT id, user_id, title, tab_count, total_pages, size_bytes, thumbnail_data_url, created_at, updated_at
         FROM cloud_sessions WHERE id = ?`,
        [sessionId],
      );
      return jsonResponse({ session: created ? mapCloudSessionMeta(created) : null }, 201);
    }

    const sessionIdMatch = path.match(/^\/api\/sessions\/([^/]+)$/);
    if (sessionIdMatch) {
      const err = checkAuthAndOrigin(request, env, auth);
      if (err) return err;
      const user = auth.user!;
      const sessionId = decodeURIComponent(sessionIdMatch[1]);
      const row = await sqlQueryOne<CloudSessionRow>(env, `SELECT * FROM cloud_sessions WHERE id = ?`, [sessionId]);
      if (!row) return jsonResponse({ error: 'Sesi Cloud tidak ditemukan.' }, 404);
      if (row.user_id !== user.id && user.role !== 'admin') return jsonResponse({ error: 'Anda tidak memiliki akses ke sesi ini.' }, 403);

      if (method === 'GET') {
        return jsonResponse({
          session: {
            ...mapCloudSessionMeta(row),
            sessionJson: row.session_json || '',
          },
        });
      }
      if (method === 'DELETE') {
        await sqlExecute(env, `DELETE FROM cloud_sessions WHERE id = ?`, [sessionId]);
        return jsonResponse({ ok: true });
      }
    }

    // 7. Vouchers & Redemptions
    if (method === 'GET' && path === '/api/vouchers/preview') {
      const err = checkAuthAndOrigin(request, env, auth);
      if (err) return err;
      const check = await validateVoucher(env, url.searchParams.get('code') || '', auth.user!.id);
      if (!check.ok) return jsonResponse({ error: check.error }, 400);
      return jsonResponse({
        voucher: mapVoucher(check.voucher),
        originalPriceIdr: check.originalPriceIdr,
        discountAmountIdr: check.discountAmountIdr,
        finalPriceIdr: check.finalPriceIdr,
        benefitLabel: check.benefitLabel,
      });
    }

    if (method === 'POST' && path === '/api/vouchers/redeem') {
      const err = checkAuthAndOrigin(request, env, auth);
      if (err) return err;
      const user = auth.user!;
      const body = await readJsonBody(request);
      const check = await validateVoucher(env, typeof body.code === 'string' ? body.code : '', user.id);
      if (!check.ok) return jsonResponse({ error: check.error }, 400);

      const { voucher, benefitLabel, finalPriceIdr, discountAmountIdr } = check;
      const vDays = Math.max(0, Math.round(Number(voucher.duration_days ?? 30)));
      const alreadyPermanent = user.plan === 'premium' && !user.plan_expires_at;
      const nextExpiry = vDays === 0 || alreadyPermanent ? null : computeFutureIso(user.plan_expires_at, vDays);
      const upd = await sqlExecute(
        env,
        `UPDATE vouchers SET used_count = used_count + 1 WHERE id = ? AND active = 1 AND used_count < max_uses`,
        [voucher.id],
      );
      if (upd.changes === 0) return jsonResponse({ error: 'Kuota voucher baru saja habis.' }, 409);

      await sqlExecute(
        env,
        `INSERT INTO voucher_redemptions (id, voucher_id, user_id, voucher_code, applied_benefit) VALUES (?, ?, ?, ?, ?)`,
        [`rdm_${crypto.randomUUID()}`, voucher.id, user.id, voucher.code, benefitLabel],
      );
      await sqlExecute(
        env,
        `UPDATE users SET plan = 'premium', plan_expires_at = ?, updated_at = datetime('now') WHERE id = ?`,
        [nextExpiry, user.id],
      );
      const updatedUser = await sqlQueryOne<DbUserRow>(env, `SELECT * FROM users WHERE id = ?`, [user.id]);
      return jsonResponse({
        ok: true,
        message: `Voucher ${voucher.code} berhasil diterapkan! ${benefitLabel}`,
        benefitLabel,
        discountAmountIdr,
        finalPriceIdr,
        user: updatedUser ? serializeUser(updatedUser) : serializeUser(user),
      });
    }

    if (method === 'GET' && path === '/api/my/redemptions') {
      const err = checkAuthAndOrigin(request, env, auth);
      if (err) return err;
      const rows = await sqlQuery<{ id: string; voucher_id: string; voucher_code: string; applied_benefit: string; redeemed_at: string }>(
        env,
        `SELECT id, voucher_id, voucher_code, applied_benefit, redeemed_at FROM voucher_redemptions WHERE user_id = ? ORDER BY redeemed_at DESC LIMIT 30`,
        [auth.user!.id],
      );
      return jsonResponse({
        redemptions: rows.map((r) => ({
          id: r.id,
          voucherId: r.voucher_id,
          voucherCode: r.voucher_code,
          appliedBenefit: r.applied_benefit,
          redeemedAt: r.redeemed_at,
        })),
      });
    }

    // 8. Admin Panel Routes
    if (path.startsWith('/api/admin/')) {
      const err = checkAuthAndOrigin(request, env, auth, true);
      if (err) return err;

      if (method === 'GET' && path === '/api/admin/overview') {
        const [uStats, fStats, vStats, rStats] = await Promise.all([
          sqlQueryOne<{ total: number; premium: number }>(
            env,
            `SELECT COUNT(*) AS total, SUM(CASE WHEN plan = 'premium' OR role = 'admin' THEN 1 ELSE 0 END) AS premium FROM users`,
          ),
          sqlQueryOne<{ total: number; shared: number; views: number }>(
            env,
            `SELECT COUNT(*) AS total, SUM(CASE WHEN is_public = 1 THEN 1 ELSE 0 END) AS shared, COALESCE(SUM(share_views), 0) AS views FROM pdf_files`,
          ),
          sqlQueryOne<{ total: number; active: number }>(
            env,
            `SELECT COUNT(*) AS total, SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS active FROM vouchers`,
          ),
          sqlQueryOne<{ total: number }>(env, `SELECT COUNT(*) AS total FROM voucher_redemptions`),
        ]);
        const totalUsers = Number(uStats?.total || 0);
        const premiumUsers = Number(uStats?.premium || 0);
        return jsonResponse({
          stats: {
            totalUsers,
            premiumUsers,
            freeUsers: Math.max(0, totalUsers - premiumUsers),
            totalFiles: Number(fStats?.total || 0),
            sharedFiles: Number(fStats?.shared || 0),
            totalShareViews: Number(fStats?.views || 0),
            totalVouchers: Number(vStats?.total || 0),
            activeVouchers: Number(vStats?.active || 0),
            totalRedemptions: Number(rStats?.total || 0),
          },
        });
      }

      if (method === 'GET' && path === '/api/admin/features') {
        const [rows, planRow, packageRows] = await Promise.all([
          sqlQuery<FeatureFlagRow>(env, `SELECT * FROM feature_flags ORDER BY sort_order ASC, feature_key ASC`),
          sqlQueryOne<PlanSettingsRow>(env, `SELECT * FROM plan_settings WHERE id = 1`),
          sqlQuery<PlanPackageRow>(env, `SELECT * FROM plan_packages ORDER BY sort_order ASC, created_at ASC`),
        ]);
        return jsonResponse({
          features: rows.map(mapFeatureRow),
          planSettings: mapPlanSettings(planRow),
          planPackages: packageRows.map(mapPlanPackage),
        });
      }

      const featureMatch = path.match(/^\/api\/admin\/features\/([^/]+)$/);
      if (method === 'PATCH' && featureMatch) {
        const key = decodeURIComponent(featureMatch[1]);
        const existing = await sqlQueryOne<FeatureFlagRow>(env, `SELECT * FROM feature_flags WHERE feature_key = ?`, [key]);
        if (!existing) return jsonResponse({ error: 'Fitur tidak ditemukan.' }, 404);
        const body = await readJsonBody(request);
        const nextTier = body.tier === 'free' || body.tier === 'premium' ? body.tier : existing.tier;
        const nextEnabled = body.enabled === undefined ? existing.enabled : body.enabled ? 1 : 0;
        const nextUnlockableViaAd =
          body.unlockableViaAd === undefined
            ? Number(existing.unlockable_via_ad ?? 0)
            : body.unlockableViaAd
              ? 1
              : 0;
        const rawMinutes =
          body.adUnlockMinutes === undefined
            ? Number(existing.ad_unlock_minutes ?? 60)
            : Math.round(Number(body.adUnlockMinutes));
        const nextAdUnlockMinutes = Math.max(
          1,
          Math.min(10080, Number.isFinite(rawMinutes) ? rawMinutes : 60),
        );
        await sqlExecute(
          env,
          `UPDATE feature_flags
           SET tier = ?, enabled = ?, unlockable_via_ad = ?, ad_unlock_minutes = ?, updated_at = datetime('now')
           WHERE feature_key = ?`,
          [nextTier, nextEnabled, nextUnlockableViaAd, nextAdUnlockMinutes, key],
        );
        const updated = await sqlQueryOne<FeatureFlagRow>(env, `SELECT * FROM feature_flags WHERE feature_key = ?`, [key]);
        return jsonResponse({ feature: updated ? mapFeatureRow(updated) : null });
      }

      if (method === 'PUT' && path === '/api/admin/plan-settings') {
        const body = await readJsonBody(request);
        await sqlExecute(
          env,
          `UPDATE plan_settings SET monthly_price_idr = ?, yearly_price_idr = ?, free_max_files = ?, premium_max_files = ?, free_max_file_mb = ?, premium_max_file_mb = ?, updated_at = datetime('now') WHERE id = 1`,
          [
            Math.max(0, Math.min(100_000_000, Math.round(Number(body.monthlyPriceIdr ?? 49000)))),
            Math.max(0, Math.min(1_000_000_000, Math.round(Number(body.yearlyPriceIdr ?? 399000)))),
            Math.max(1, Math.min(1000, Math.round(Number(body.freeMaxFiles ?? 5)))),
            Math.max(1, Math.min(10000, Math.round(Number(body.premiumMaxFiles ?? 200)))),
            Math.max(1, Math.min(50, Math.round(Number(body.freeMaxFileMb ?? 10)))),
            Math.max(1, Math.min(100, Math.round(Number(body.premiumMaxFileMb ?? 50)))),
          ],
        );
        const updated = await sqlQueryOne<PlanSettingsRow>(env, `SELECT * FROM plan_settings WHERE id = 1`);
        return jsonResponse({ planSettings: mapPlanSettings(updated) });
      }

      // Admin Site Branding (Name, Tagline, Logo, Favicon)
      if (method === 'PUT' && path === '/api/admin/branding') {
        const body = await readJsonBody(request);
        const siteName =
          typeof body.siteName === 'string' && body.siteName.trim()
            ? body.siteName.trim().slice(0, 60)
            : DEFAULT_SITE_BRANDING.siteName;
        const siteTagline =
          typeof body.siteTagline === 'string'
            ? body.siteTagline.trim().slice(0, 120)
            : DEFAULT_SITE_BRANDING.siteTagline;

        const rawLogo = typeof body.logoUrl === 'string' ? body.logoUrl.trim() : '';
        const rawFavicon = typeof body.faviconUrl === 'string' ? body.faviconUrl.trim() : '';

        if (rawLogo.length > MAX_BRANDING_IMAGE_CHARS || rawFavicon.length > MAX_BRANDING_IMAGE_CHARS) {
          return jsonResponse({ error: 'Ukuran gambar logo/favicon terlalu besar (maksimal ~450 KB).' }, 400);
        }

        const logoUrl = rawLogo === '' ? '' : sanitizeBrandingImageUrl(rawLogo, '__INVALID__');
        if (logoUrl === '__INVALID__') {
          return jsonResponse(
            { error: 'URL/format Logo tidak valid. Gunakan upload PNG/JPG/WebP atau tautan HTTPS yang aman.' },
            400,
          );
        }

        const faviconUrl = rawFavicon === '' ? DEFAULT_SITE_BRANDING.faviconUrl : sanitizeBrandingImageUrl(rawFavicon, '__INVALID__');
        if (faviconUrl === '__INVALID__') {
          return jsonResponse(
            { error: 'URL/format Favicon tidak valid. Gunakan upload PNG/JPG/WebP/ICO atau tautan HTTPS yang aman.' },
            400,
          );
        }

        const nextBranding: SiteBranding = { siteName, siteTagline, logoUrl, faviconUrl };
        await sqlExecute(
          env,
          `INSERT OR REPLACE INTO app_config (config_key, config_value, updated_at) VALUES (?, ?, datetime('now'))`,
          ['site_branding', JSON.stringify(nextBranding)],
        );
        return jsonResponse({ branding: nextBranding });
      }

      // Admin SEO, Search Engines, AdSense, Meta/OpenGraph & Analytics
      if (method === 'PUT' && path === '/api/admin/seo-ads') {
        const body = await readJsonBody(request);
        const normalized = normalizeSeoAdsPayload(body, true);
        if (normalized.error) {
          return jsonResponse({ error: normalized.error }, 400);
        }
        await sqlExecute(
          env,
          `INSERT OR REPLACE INTO app_config (config_key, config_value, updated_at) VALUES (?, ?, datetime('now'))`,
          ['site_seo_ads', JSON.stringify(normalized.value)],
        );
        return jsonResponse({ seoAds: normalized.value });
      }

      // Admin Plan Packages CRUD
      if (method === 'GET' && path === '/api/admin/packages') {
        const rows = await sqlQuery<PlanPackageRow>(env, `SELECT * FROM plan_packages ORDER BY sort_order ASC, created_at ASC`);
        return jsonResponse({ packages: rows.map(mapPlanPackage) });
      }

      if (method === 'POST' && path === '/api/admin/packages') {
        const body = await readJsonBody(request);
        const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
        if (name.length < 2) return jsonResponse({ error: 'Nama paket minimal 2 karakter.' }, 400);

        const tagline = typeof body.tagline === 'string' ? body.tagline.trim().slice(0, 180) : '';
        const tier: 'free' | 'premium' = body.tier === 'free' ? 'free' : 'premium';
        const rawDuration = Number(body.durationDays ?? (tier === 'free' ? 0 : 30));
        const durationDays = Math.max(0, Math.min(3650, Math.round(Number.isFinite(rawDuration) ? rawDuration : (tier === 'free' ? 0 : 30))));
        const durationLabel =
          typeof body.durationLabel === 'string' && body.durationLabel.trim()
            ? body.durationLabel.trim().slice(0, 40)
            : durationDays === 0
              ? 'Selamanya'
              : `${durationDays} Hari`;
        const rawPrice = Number(body.priceIdr ?? 0);
        const rawNormalPrice = Number(body.normalPriceIdr ?? 0);
        const priceIdr = tier === 'free' ? 0 : Math.max(0, Math.min(1_000_000_000, Math.round(Number.isFinite(rawPrice) ? rawPrice : 0)));
        const normalPriceIdr = tier === 'free' ? 0 : Math.max(0, Math.min(1_000_000_000, Math.round(Number.isFinite(rawNormalPrice) ? rawNormalPrice : 0)));
        const badgeText = typeof body.badgeText === 'string' ? body.badgeText.trim().slice(0, 40) : '';
        const isPopular = body.isPopular ? 1 : 0;
        const active = body.active === false ? 0 : 1;
        const rawSort = Number(body.sortOrder ?? 10);
        const sortOrder = Math.max(0, Math.min(999, Math.round(Number.isFinite(rawSort) ? rawSort : 10)));
        const featureKeys = sanitizeStringList(body.featureKeys, 50, 64);
        const benefits = sanitizeStringList(body.benefits, 20, 180);

        const id = `pkg_${crypto.randomUUID()}`;
        await sqlExecute(
          env,
          `INSERT INTO plan_packages
            (id, name, tagline, tier, duration_days, duration_label, price_idr, normal_price_idr, badge_text, is_popular, active, sort_order, feature_keys_json, benefits_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            name,
            tagline,
            tier,
            durationDays,
            durationLabel,
            priceIdr,
            normalPriceIdr,
            badgeText,
            isPopular,
            active,
            sortOrder,
            JSON.stringify(featureKeys),
            JSON.stringify(benefits),
          ],
        );
        const created = await sqlQueryOne<PlanPackageRow>(env, `SELECT * FROM plan_packages WHERE id = ?`, [id]);
        return jsonResponse({ pkg: created ? mapPlanPackage(created) : null }, 201);
      }

      const packageMatch = path.match(/^\/api\/admin\/packages\/([^/]+)$/);
      if (packageMatch) {
        const id = decodeURIComponent(packageMatch[1]);
        if (method === 'PATCH') {
          const existing = await sqlQueryOne<PlanPackageRow>(env, `SELECT * FROM plan_packages WHERE id = ?`, [id]);
          if (!existing) return jsonResponse({ error: 'Paket tidak ditemukan.' }, 404);
          const body = await readJsonBody(request);

          const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : existing.name;
          if (name.length < 2) return jsonResponse({ error: 'Nama paket minimal 2 karakter.' }, 400);

          const tagline = typeof body.tagline === 'string' ? body.tagline.trim().slice(0, 180) : existing.tagline;
          const tier: 'free' | 'premium' =
            body.tier === 'free' || body.tier === 'premium' ? body.tier : existing.tier;
          const durationDays =
            body.durationDays !== undefined && Number.isFinite(Number(body.durationDays))
              ? Math.max(0, Math.min(3650, Math.round(Number(body.durationDays))))
              : Number(existing.duration_days);
          const durationLabel =
            typeof body.durationLabel === 'string' && body.durationLabel.trim()
              ? body.durationLabel.trim().slice(0, 40)
              : existing.duration_label;
          const priceIdr =
            tier === 'free'
              ? 0
              : body.priceIdr !== undefined && Number.isFinite(Number(body.priceIdr))
                ? Math.max(0, Math.min(1_000_000_000, Math.round(Number(body.priceIdr))))
                : Number(existing.price_idr);
          const normalPriceIdr =
            tier === 'free'
              ? 0
              : body.normalPriceIdr !== undefined && Number.isFinite(Number(body.normalPriceIdr))
                ? Math.max(0, Math.min(1_000_000_000, Math.round(Number(body.normalPriceIdr))))
                : Number(existing.normal_price_idr);
          const badgeText = typeof body.badgeText === 'string' ? body.badgeText.trim().slice(0, 40) : existing.badge_text;
          const isPopular = body.isPopular !== undefined ? (body.isPopular ? 1 : 0) : existing.is_popular;
          const active = body.active !== undefined ? (body.active ? 1 : 0) : existing.active;
          const sortOrder =
            body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))
              ? Math.max(0, Math.min(999, Math.round(Number(body.sortOrder))))
              : Number(existing.sort_order);
          const featureKeysJson =
            body.featureKeys !== undefined
              ? JSON.stringify(sanitizeStringList(body.featureKeys, 50, 64))
              : existing.feature_keys_json;
          const benefitsJson =
            body.benefits !== undefined
              ? JSON.stringify(sanitizeStringList(body.benefits, 20, 180))
              : existing.benefits_json;

          await sqlExecute(
            env,
            `UPDATE plan_packages
             SET name = ?, tagline = ?, tier = ?, duration_days = ?, duration_label = ?, price_idr = ?, normal_price_idr = ?,
                 badge_text = ?, is_popular = ?, active = ?, sort_order = ?, feature_keys_json = ?, benefits_json = ?, updated_at = datetime('now')
             WHERE id = ?`,
            [
              name,
              tagline,
              tier,
              durationDays,
              durationLabel,
              priceIdr,
              normalPriceIdr,
              badgeText,
              isPopular,
              active,
              sortOrder,
              featureKeysJson,
              benefitsJson,
              id,
            ],
          );
          const updated = await sqlQueryOne<PlanPackageRow>(env, `SELECT * FROM plan_packages WHERE id = ?`, [id]);
          return jsonResponse({ pkg: updated ? mapPlanPackage(updated) : null });
        }

        if (method === 'DELETE') {
          await sqlExecute(env, `DELETE FROM plan_packages WHERE id = ?`, [id]);
          return jsonResponse({ ok: true });
        }
      }

      if (method === 'GET' && path === '/api/admin/users') {
        const rows = await sqlQuery<DbUserRow & { file_count: number }>(
          env,
          `SELECT u.*, (SELECT COUNT(*) FROM pdf_files f WHERE f.user_id = u.id) AS file_count FROM users u ORDER BY u.created_at DESC LIMIT 200`,
        );
        return jsonResponse({ users: rows.map((u) => ({ ...serializeUser(u), fileCount: Number(u.file_count || 0) })) });
      }

      const userMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
      if (method === 'PATCH' && userMatch) {
        const targetId = decodeURIComponent(userMatch[1]);
        const existing = await sqlQueryOne<DbUserRow>(env, `SELECT * FROM users WHERE id = ?`, [targetId]);
        if (!existing) return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);
        const body = await readJsonBody(request);
        const nextRole: 'user' | 'admin' = body.role === 'admin' || body.role === 'user' ? body.role : existing.role;
        const nextPlan: 'free' | 'premium' = body.plan === 'premium' || body.plan === 'free' ? body.plan : existing.plan;
        if (existing.role === 'admin' && nextRole === 'user') {
          const adminCount = await sqlQueryOne<{ total: number }>(env, `SELECT COUNT(*) AS total FROM users WHERE role = 'admin'`);
          if (Number(adminCount?.total || 0) <= 1) return jsonResponse({ error: 'Minimal harus ada 1 akun Admin aktif.' }, 400);
        }
        let nextExpiry = existing.plan_expires_at;
        if (nextPlan === 'free') nextExpiry = null;
        else if (typeof body.durationDays === 'number' && body.durationDays > 0) nextExpiry = computeFutureIso(null, Math.min(3650, Math.round(body.durationDays)));
        else if (body.plan === 'premium' && existing.plan !== 'premium') nextExpiry = computeFutureIso(null, 30);

        await sqlExecute(
          env,
          `UPDATE users SET role = ?, plan = ?, plan_expires_at = ?, updated_at = datetime('now') WHERE id = ?`,
          [nextRole, nextPlan, nextExpiry, targetId],
        );
        const updated = await sqlQueryOne<DbUserRow>(env, `SELECT * FROM users WHERE id = ?`, [targetId]);
        return jsonResponse({ user: updated ? serializeUser(updated) : null });
      }

      if (method === 'GET' && path === '/api/admin/vouchers') {
        const [voucherRows, redemptionRows] = await Promise.all([
          sqlQuery<VoucherRow>(env, `SELECT * FROM vouchers ORDER BY created_at DESC`),
          sqlQuery<{
            id: string;
            voucher_id: string;
            voucher_code: string;
            user_id: string;
            user_email: string;
            user_name: string;
            applied_benefit: string;
            redeemed_at: string;
          }>(
            env,
            `SELECT r.id, r.voucher_id, r.voucher_code, r.user_id, u.email AS user_email, u.name AS user_name,
                    r.applied_benefit, r.redeemed_at
             FROM voucher_redemptions r
             INNER JOIN users u ON u.id = r.user_id
             ORDER BY r.redeemed_at DESC LIMIT 500`,
          ),
        ]);
        return jsonResponse({
          vouchers: voucherRows.map(mapVoucher),
          redemptions: redemptionRows.map((r) => ({
            id: r.id,
            voucherId: r.voucher_id,
            voucherCode: r.voucher_code,
            userId: r.user_id,
            userEmail: r.user_email,
            userName: r.user_name,
            appliedBenefit: r.applied_benefit,
            redeemedAt: r.redeemed_at,
          })),
        });
      }

      const parseValidIsoDate = (val: unknown): string | null => {
        if (typeof val !== 'string' || !val.trim()) return null;
        const parsed = Date.parse(val.trim());
        if (!Number.isFinite(parsed)) return null;
        return new Date(parsed).toISOString();
      };

      if (method === 'POST' && path === '/api/admin/vouchers/generate') {
        const body = await readJsonBody(request);
        const prefix = typeof body.prefix === 'string' ? body.prefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) : '';
        const rawLen = Number(body.codeLength ?? 8);
        const codeLength = Math.max(4, Math.min(16, Math.round(Number.isFinite(rawLen) ? rawLen : 8)));
        const rawQty = Number(body.quantity ?? 1);
        const quantity = Math.max(1, Math.min(50, Math.round(Number.isFinite(rawQty) ? rawQty : 1)));
        const description = typeof body.description === 'string' ? body.description.trim().slice(0, 240) : '';
        const voucherType = body.voucherType;
        const rawDiscount = Number(body.discountValue ?? 0);
        const rawDuration = Number(body.durationDays ?? 30);
        const rawMaxUses = Number(body.maxUses ?? 1);
        const durationDays = Math.max(0, Math.min(3650, Math.round(Number.isFinite(rawDuration) ? rawDuration : 30)));
        const maxUses = Math.max(1, Math.min(100000, Math.round(Number.isFinite(rawMaxUses) ? rawMaxUses : 1)));
        const expiresAt = parseValidIsoDate(body.expiresAt);

        if (voucherType !== 'discount_percent' && voucherType !== 'discount_fixed' && voucherType !== 'free_premium') {
          return jsonResponse({ error: 'Tipe voucher tidak valid.' }, 400);
        }
        const discountValue =
          voucherType === 'discount_percent'
            ? Math.max(1, Math.min(100, Math.round(Number.isFinite(rawDiscount) ? rawDiscount : 10)))
            : Math.max(0, Math.min(1_000_000_000, Math.round(Number.isFinite(rawDiscount) ? rawDiscount : 0)));

        const createdList: ReturnType<typeof mapVoucher>[] = [];
        const generatedSet = new Set<string>();

        for (let i = 0; i < quantity; i++) {
          let code = '';
          for (let attempt = 0; attempt < 12; attempt++) {
            const candidate = generateSecureVoucherCode(prefix, codeLength);
            if (generatedSet.has(candidate)) continue;
            const dup = await sqlQueryOne<{ id: string }>(env, `SELECT id FROM vouchers WHERE code = ?`, [candidate]);
            if (!dup) {
              code = candidate;
              generatedSet.add(candidate);
              break;
            }
          }
          if (!code) continue;

          const id = `vch_${crypto.randomUUID()}`;
          await sqlExecute(
            env,
            `INSERT INTO vouchers (id, code, description, voucher_type, discount_value, duration_days, max_uses, used_count, active, expires_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?)`,
            [
              id,
              code,
              description || `Voucher Otomatis ${code}`,
              voucherType,
              voucherType === 'free_premium' ? 100 : discountValue,
              durationDays,
              maxUses,
              expiresAt,
            ],
          );
          const created = await sqlQueryOne<VoucherRow>(env, `SELECT * FROM vouchers WHERE id = ?`, [id]);
          if (created) createdList.push(mapVoucher(created));
        }

        return jsonResponse({ vouchers: createdList, count: createdList.length }, 201);
      }

      if (method === 'POST' && path === '/api/admin/vouchers') {
        const body = await readJsonBody(request);
        const code = typeof body.code === 'string' ? body.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') : '';
        const description = typeof body.description === 'string' ? body.description.trim().slice(0, 240) : '';
        const voucherType = body.voucherType;
        const rawDiscount = Number(body.discountValue ?? 0);
        const rawDuration = Number(body.durationDays ?? 30);
        const rawMaxUses = Number(body.maxUses ?? 100);
        const durationDays = Math.max(0, Math.min(3650, Math.round(Number.isFinite(rawDuration) ? rawDuration : 30)));
        const maxUses = Math.max(1, Math.min(100000, Math.round(Number.isFinite(rawMaxUses) ? rawMaxUses : 100)));
        const expiresAt = parseValidIsoDate(body.expiresAt);

        if (code.length < 3 || code.length > 32) return jsonResponse({ error: 'Kode voucher harus 3–32 karakter.' }, 400);
        if (voucherType !== 'discount_percent' && voucherType !== 'discount_fixed' && voucherType !== 'free_premium') {
          return jsonResponse({ error: 'Tipe voucher tidak valid.' }, 400);
        }
        const discountValue =
          voucherType === 'discount_percent'
            ? Math.max(1, Math.min(100, Math.round(Number.isFinite(rawDiscount) ? rawDiscount : 10)))
            : Math.max(0, Math.min(1_000_000_000, Math.round(Number.isFinite(rawDiscount) ? rawDiscount : 0)));

        const dup = await sqlQueryOne<{ id: string }>(env, `SELECT id FROM vouchers WHERE code = ?`, [code]);
        if (dup) return jsonResponse({ error: `Kode voucher "${code}" sudah ada.` }, 409);

        const id = `vch_${crypto.randomUUID()}`;
        await sqlExecute(
          env,
          `INSERT INTO vouchers (id, code, description, voucher_type, discount_value, duration_days, max_uses, used_count, active, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?)`,
          [id, code, description || `Voucher ${code}`, voucherType, voucherType === 'free_premium' ? 100 : discountValue, durationDays, maxUses, expiresAt],
        );
        const created = await sqlQueryOne<VoucherRow>(env, `SELECT * FROM vouchers WHERE id = ?`, [id]);
        return jsonResponse({ voucher: created ? mapVoucher(created) : null }, 201);
      }

      const voucherMatch = path.match(/^\/api\/admin\/vouchers\/([^/]+)$/);
      if (voucherMatch) {
        const id = decodeURIComponent(voucherMatch[1]);
        if (method === 'PATCH') {
          const existing = await sqlQueryOne<VoucherRow>(env, `SELECT * FROM vouchers WHERE id = ?`, [id]);
          if (!existing) return jsonResponse({ error: 'Voucher tidak ditemukan.' }, 404);
          const body = await readJsonBody(request);
          const active = body.active === undefined ? existing.active : body.active ? 1 : 0;
          const rawMax = Number(body.maxUses);
          const maxUses =
            body.maxUses === undefined || !Number.isFinite(rawMax)
              ? existing.max_uses
              : Math.max(1, Math.min(100000, Math.round(rawMax)));
          const expiresAt =
            body.expiresAt === undefined
              ? existing.expires_at
              : body.expiresAt === null || body.expiresAt === ''
                ? null
                : parseValidIsoDate(body.expiresAt) ?? existing.expires_at;
          await sqlExecute(
            env,
            `UPDATE vouchers SET active = ?, max_uses = ?, expires_at = ? WHERE id = ?`,
            [active, maxUses, expiresAt, id],
          );
          const updated = await sqlQueryOne<VoucherRow>(env, `SELECT * FROM vouchers WHERE id = ?`, [id]);
          return jsonResponse({ voucher: updated ? mapVoucher(updated) : null });
        }
        if (method === 'DELETE') {
          await sqlExecute(env, `DELETE FROM vouchers WHERE id = ?`, [id]);
          return jsonResponse({ ok: true });
        }
      }

      if (method === 'GET' && path === '/api/admin/files') {
        const rows = await sqlQuery<PdfFileRow>(
          env,
          `SELECT f.id, f.user_id, u.name AS owner_name, u.email AS owner_email,
                  f.title, f.file_name, f.page_count, f.size_bytes, f.thumbnail_data_url,
                  f.share_token, f.is_public, f.allow_download, f.share_views, f.created_at, f.updated_at
           FROM pdf_files f INNER JOIN users u ON u.id = f.user_id ORDER BY f.updated_at DESC LIMIT 200`,
        );
        return jsonResponse({ files: rows.map(mapPdfMeta) });
      }

      if (method === 'GET' && path === '/api/admin/database') {
        const tableNames = ['users', 'sessions', 'pdf_files', 'cloud_sessions', 'feature_flags', 'vouchers', 'voucher_redemptions', 'plan_settings', 'plan_packages', 'contact_messages'];
        const tables: Array<{ name: string; count: number }> = [];
        for (const name of tableNames) {
          const row = await sqlQueryOne<{ total: number }>(env, `SELECT COUNT(*) AS total FROM ${name}`);
          tables.push({ name, count: Number(row?.total || 0) });
        }
        return jsonResponse({
          driver: 'cloudflare-d1',
          cloudflareConfigured: true,
          cloudflareConnected: true,
          cloudflareError: null,
          cloudflareDashboardUrl: CLOUDFLARE_DASHBOARD_URL,
          cloudflareDocsUrl: CLOUDFLARE_DOCS_URL,
          googleConsoleUrl: GOOGLE_CONSOLE_URL,
          googleOAuthConfigured: googleConfigured,
          callbackUrl: getRedirectUri(request, env),
          schemaSql: SCHEMA_STATEMENTS.join(';\n\n') + ';',
          wranglerToml: `name = "pdf-editor"\nmain = "worker/index.ts"\ncompatibility_date = "2026-01-01"\nkeep_vars = true\n\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "pdf-editor-db"\ndatabase_id = "14422803-8459-42c9-8e99-d772cf519ea3"\n`,
          tables,
        });
      }
    }

    return jsonResponse({ error: 'Endpoint tidak ditemukan.' }, 404);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan server.';
    return jsonResponse({ error: message }, 500);
  }
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname === '/auth/callback' || url.pathname === '/auth/callback/') {
      return handleApiRequest(request, env);
    }

    // Dynamic crawler endpoints: /ads.txt, /robots.txt, /sitemap.xml, /{indexNowKey}.txt
    if (request.method === 'GET' || request.method === 'HEAD') {
      if (url.pathname === '/ads.txt') {
        await ensureSchema(env).catch(() => {});
        const seoAds = await getSiteSeoAds(env);
        return new Response(request.method === 'HEAD' ? null : buildAdsTxtContent(seoAds), {
          status: 200,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }

      if (url.pathname === '/robots.txt') {
        await ensureSchema(env).catch(() => {});
        const seoAds = await getSiteSeoAds(env);
        return new Response(request.method === 'HEAD' ? null : buildRobotsTxtContent(seoAds, url.origin), {
          status: 200,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }

      if (url.pathname === '/sitemap.xml') {
        await ensureSchema(env).catch(() => {});
        const seoAds = await getSiteSeoAds(env);
        if (!seoAds.enableSitemap) {
          return new Response('Sitemap disabled', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
        }
        return new Response(request.method === 'HEAD' ? null : buildSitemapXmlContent(seoAds, url.origin), {
          status: 200,
          headers: {
            'Content-Type': 'application/xml; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }

      if (/^\/[a-zA-Z0-9-]{8,128}\.txt$/.test(url.pathname)) {
        await ensureSchema(env).catch(() => {});
        const seoAds = await getSiteSeoAds(env);
        if (seoAds.indexNowKey && url.pathname === `/${seoAds.indexNowKey}.txt`) {
          return new Response(request.method === 'HEAD' ? null : `${seoAds.indexNowKey}\n`, {
            status: 200,
            headers: {
              'Content-Type': 'text/plain; charset=utf-8',
              'Cache-Control': 'public, max-age=300',
              'X-Content-Type-Options': 'nosniff',
            },
          });
        }
      }
    }

    if (env.ASSETS) {
      let targetResp = await env.ASSETS.fetch(request);
      if (
        targetResp.status === 404 ||
        (targetResp.status >= 300 && targetResp.status < 400 && url.pathname === '/index.html')
      ) {
        // SPA fallback for /dashboard, /admin, /share/:token & /index.html
        // Fetch '/' (not '/index.html') because Cloudflare Static Assets redirects
        // '/index.html' -> '/' with HTTP 307, which overwrote /share/:token in the browser!
        const spaUrl = new URL('/', request.url);
        const spaInit: RequestInit = {
          method: request.method === 'HEAD' ? 'HEAD' : 'GET',
        };
        let spaResp = await env.ASSETS.fetch(new Request(spaUrl.toString(), spaInit));
        if (spaResp.status >= 300 && spaResp.status < 400) {
          const loc = spaResp.headers.get('location');
          if (loc) {
            spaResp = await env.ASSETS.fetch(new Request(new URL(loc, request.url).toString(), spaInit));
          }
        }
        const headers = new Headers(spaResp.headers);
        headers.delete('location');
        targetResp = new Response(spaResp.body, {
          status: spaResp.ok ? 200 : spaResp.status,
          headers,
        });
      }

      const contentType = targetResp.headers.get('content-type') || '';
      if (request.method === 'GET' && targetResp.ok && contentType.includes('text/html')) {
        try {
          await ensureSchema(env).catch(() => {});
          const [branding, seoAds, auth] = await Promise.all([
            getSiteBranding(env),
            getSiteSeoAds(env),
            resolveAuth(request, env).catch(() => ({ user: null, viaCookieOnly: false, rawToken: null })),
          ]);
          const isPremiumOrAdmin = Boolean(
            auth.user && (auth.user.role === 'admin' || auth.user.plan === 'premium'),
          );
          const suppressAds = Boolean(seoAds.premiumAdFreeEnabled && isPremiumOrAdmin);
          const rawHtml = await targetResp.text();
          const enrichedHtml = injectSeoAndAdsIntoHtml(rawHtml, branding, seoAds, url, suppressAds);
          const headers = new Headers(targetResp.headers);
          headers.delete('content-length');
          headers.delete('etag');
          headers.set(
            'Cache-Control',
            auth.user ? 'private, no-cache, must-revalidate' : 'public, max-age=0, must-revalidate',
          );
          return new Response(enrichedHtml, {
            status: targetResp.status,
            headers,
          });
        } catch {
          return targetResp;
        }
      }

      return targetResp;
    }

    return new Response('PurrPDF Worker active', { status: 200 });
  },
};
