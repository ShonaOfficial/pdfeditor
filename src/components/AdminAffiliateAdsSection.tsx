import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import type {
  AdNetworkStrategy,
  AffiliateAdItem,
  AffiliateAdPlacement,
  SiteSeoAdsSettings,
} from '../types/account';
import { apiClient, ApiError } from '../utils/apiClient';
import {
  buildAffiliateBannerHtml,
  buildAffiliateVideoCardHtml,
  parseShopeeShareText,
} from '../utils/affiliateHtmlGenerator';
import { FreeAdBanner } from './FreeAdBanner';
import { RewardedAdDownloadModal } from './RewardedAdDownloadModal';
import { SandboxedAdFrame } from './SandboxedAdFrame';

interface AdminAffiliateAdsSectionProps {
  seoAds: SiteSeoAdsSettings;
  onSeoAdsUpdated: (next: SiteSeoAdsSettings) => void;
  onToast: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

interface ProductDraft {
  id: string | null;
  title: string;
  description: string;
  priceText: string;
  originalPriceText: string;
  badgeText: string;
  ctaText: string;
  imageUrl: string;
  affiliateUrl: string;
  placement: AffiliateAdPlacement;
  active: boolean;
}

const EMPTY_DRAFT: ProductDraft = {
  id: null,
  title: '',
  description: '',
  priceText: '',
  originalPriceText: '',
  badgeText: 'Promo Shopee',
  ctaText: 'Beli di Shopee',
  imageUrl: '',
  affiliateUrl: '',
  placement: 'both',
  active: true,
};

function isValidHttpsUrl(url: string): boolean {
  const v = url.trim();
  if (!v.startsWith('https://')) return false;
  try {
    const parsed = new URL(v);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function createItemId(): string {
  return `aff_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

async function compressProductImageToDataUrl(file: File): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  if (!allowed.includes(file.type)) {
    throw new Error('Format gambar harus PNG, JPG, WebP, atau GIF.');
  }
  if (file.size > 4 * 1024 * 1024) {
    throw new Error('Ukuran file terlalu besar (maksimal 4 MB sebelum kompresi).');
  }

  if (file.type === 'image/gif' && file.size <= 300 * 1024) {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.readAsDataURL(file);
    });
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal memuat gambar. Pastikan file tidak rusak.'));
      el.src = bitmapUrl;
    });

    const maxSide = 560;
    const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas tidak tersedia di browser ini.');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/webp', 0.84);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    }
    if (dataUrl.length > 420_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    }
    if (dataUrl.length > 460_000) {
      throw new Error('Gambar masih terlalu besar setelah kompresi. Gunakan gambar lebih kecil atau URL HTTPS.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export const AdminAffiliateAdsSection: React.FC<AdminAffiliateAdsSectionProps> = ({
  seoAds,
  onSeoAdsUpdated,
  onToast,
}) => {
  const [draft, setDraft] = useState<ProductDraft>(EMPTY_DRAFT);
  const [rawShareText, setRawShareText] = useState<string>('');
  const [lastDetected, setLastDetected] = useState<Array<'title' | 'description' | 'price' | 'url'>>([]);
  const [previewModeTab, setPreviewModeTab] = useState<'banner' | 'video'>('banner');
  const [showCodeBox, setShowCodeBox] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [uploadingImage, setUploadingImage] = useState<boolean>(false);
  const [modalPreviewOpen, setModalPreviewOpen] = useState<boolean>(false);
  const [previewReplayKey, setPreviewReplayKey] = useState<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const items = useMemo(() => seoAds.affiliateItems || [], [seoAds.affiliateItems]);
  const activeCount = useMemo(() => items.filter((it) => it.active).length, [items]);

  const generatedBannerHtml = useMemo(
    () =>
      buildAffiliateBannerHtml({
        title: draft.title || 'TEKIRO SOLDER 60 WATT / SOLDERING / TOOLS / PERKAKAS',
        description:
          draft.description || 'Harga spesial Rp85.555 • Dapatkan di Shopee sekarang!',
        priceText: draft.priceText || 'Rp85.555',
        originalPriceText: draft.originalPriceText,
        badgeText: draft.badgeText || 'Shopee Pilihan',
        ctaText: draft.ctaText || 'Beli di Shopee',
        imageUrl: draft.imageUrl,
        affiliateUrl: draft.affiliateUrl || 'https://shopee.co.id',
      }),
    [draft],
  );

  const generatedVideoHtml = useMemo(
    () =>
      buildAffiliateVideoCardHtml({
        title: draft.title || 'TEKIRO SOLDER 60 WATT / SOLDERING / TOOLS / PERKAKAS',
        description:
          draft.description || 'Harga spesial Rp85.555 • Dapatkan di Shopee sekarang!',
        priceText: draft.priceText || 'Rp85.555',
        originalPriceText: draft.originalPriceText,
        badgeText: draft.badgeText || 'Shopee Pilihan',
        ctaText: draft.ctaText || 'Cek Promo di Shopee',
        imageUrl: draft.imageUrl,
        affiliateUrl: draft.affiliateUrl || 'https://shopee.co.id',
      }),
    [draft],
  );

  const activeGeneratedHtml = previewModeTab === 'banner' ? generatedBannerHtml : generatedVideoHtml;

  const applyParsedShareText = (input: string) => {
    const clean = input.trim();
    if (!clean) {
      onToast('Tempel teks share Shopee terlebih dahulu.', 'warning');
      return;
    }
    const parsed = parseShopeeShareText(clean);
    if (parsed.detectedFields.length === 0) {
      onToast('Tidak menemukan judul, harga, atau tautan dari teks tersebut.', 'warning');
      return;
    }

    setDraft((prev) => ({
      ...prev,
      title: parsed.title || prev.title,
      description: parsed.description || prev.description,
      priceText: parsed.priceText || prev.priceText,
      originalPriceText: parsed.originalPriceText || prev.originalPriceText,
      affiliateUrl: parsed.affiliateUrl || prev.affiliateUrl,
      badgeText: parsed.badgeText || prev.badgeText,
      ctaText: parsed.ctaText || prev.ctaText,
    }));
    setLastDetected(parsed.detectedFields);

    const summary = [
      parsed.title ? 'Judul' : '',
      parsed.description ? 'Deskripsi' : '',
      parsed.priceText ? `Harga (${parsed.priceText})` : '',
      parsed.affiliateUrl ? 'Link Shopee' : '',
    ]
      .filter(Boolean)
      .join(', ');

    onToast(`Berhasil deteksi otomatis: ${summary}!`, 'success');
  };

  const handlePasteFromClipboardAndDetect = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        onToast('Clipboard kosong. Salin dulu teks bagikan dari aplikasi Shopee.', 'warning');
        return;
      }
      setRawShareText(text);
      applyParsedShareText(text);
    } catch {
      onToast('Browser memblokir baca clipboard otomatis. Tempel teks di kotak lalu klik Deteksi.', 'info');
    }
  };

  const persistSeoAds = async (nextSettings: SiteSeoAdsSettings, successMsg: string) => {
    setSaving(true);
    try {
      const res = await apiClient.updateAdminSeoAds(nextSettings);
      onSeoAdsUpdated(res.seoAds);
      onToast(successMsg, 'success');
      return res.seoAds;
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Gagal menyimpan pengaturan Shopee Affiliate.';
      onToast(msg, 'error');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const activeStrategy: AdNetworkStrategy =
    seoAds.adNetworkStrategy || (seoAds.affiliatePriorityOverAdsense ? 'shopee_first' : 'adsense_first');

  const handleToggleAffiliateEnabled = async (value: boolean) => {
    const next: SiteSeoAdsSettings = { ...seoAds, affiliateAdsEnabled: value };
    await persistSeoAds(
      next,
      value ? 'Katalog Shopee Affiliate diaktifkan.' : 'Katalog Shopee Affiliate dinonaktifkan.',
    );
  };

  const handleChangeStrategy = async (strategy: AdNetworkStrategy) => {
    const next: SiteSeoAdsSettings = {
      ...seoAds,
      adNetworkStrategy: strategy,
      affiliatePriorityOverAdsense: strategy === 'shopee_first',
    };
    const labels: Record<AdNetworkStrategy, string> = {
      split_slots: 'Mode Pisah Slot aktif: Banner = AdSense (cadangan Shopee), Modal Unduh = Shopee Affiliate.',
      alternate_per_visit: 'Mode Bergantian per Kunjungan aktif (aman tanpa auto-refresh AdSense).',
      shopee_first: 'Mode Utamakan Shopee Affiliate aktif di Banner & Modal Unduh.',
      adsense_first: 'Mode Utamakan AdSense aktif (Shopee tampil sebagai cadangan bila AdSense kosong).',
    };
    await persistSeoAds(next, labels[strategy]);
  };

  const handleToggleRotateCustomOnReload = async (value: boolean) => {
    const next: SiteSeoAdsSettings = {
      ...seoAds,
      rotateCustomBannerOnReload: value,
    };
    await persistSeoAds(
      next,
      value
        ? 'Iklan Kustom aktif bergantian dengan Shopee & AdSense saat halaman di-reload.'
        : 'Rotasi Iklan Kustom saat reload dimatikan.',
    );
  };

  const handleChangeRotateSeconds = async (seconds: number) => {
    const next: SiteSeoAdsSettings = { ...seoAds, affiliateRotateSeconds: seconds };
    await persistSeoAds(next, `Rotasi iklan produk diatur setiap ${seconds} detik.`);
  };

  const handleUploadProductImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    try {
      const dataUrl = await compressProductImageToDataUrl(file);
      setDraft((prev) => ({ ...prev, imageUrl: dataUrl }));
      onToast('Gambar produk berhasil diunggah & dioptimalkan.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal memproses gambar.', 'error');
    } finally {
      setUploadingImage(false);
    }
  };

  const validateDraft = (): boolean => {
    if (!draft.title.trim()) {
      onToast('Masukkan nama produk Shopee terlebih dahulu.', 'warning');
      return false;
    }
    if (!isValidHttpsUrl(draft.affiliateUrl)) {
      onToast('Link Shopee Affiliate harus berupa URL HTTPS yang valid (contoh: https://s.shopee.co.id/...).', 'warning');
      return false;
    }
    return true;
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateDraft()) return;

    const autoDesc =
      draft.description.trim() ||
      (draft.priceText.trim()
        ? `Promo spesial harga ${draft.priceText.trim()} • Dapatkan langsung di Shopee sekarang!`
        : 'Promo produk pilihan — cek penawaran menarik di Shopee sekarang!');

    const cleanItem: AffiliateAdItem = {
      id: draft.id || createItemId(),
      title: draft.title.trim().slice(0, 140),
      description: autoDesc.slice(0, 220),
      priceText: draft.priceText.trim().slice(0, 40),
      originalPriceText: draft.originalPriceText.trim().slice(0, 40),
      badgeText: (draft.badgeText.trim() || 'Promo Shopee').slice(0, 32),
      ctaText: (draft.ctaText.trim() || 'Beli di Shopee').slice(0, 40),
      imageUrl: draft.imageUrl.trim(),
      affiliateUrl: draft.affiliateUrl.trim(),
      placement: draft.placement,
      active: draft.active,
    };

    const exists = items.some((it) => it.id === cleanItem.id);
    if (!exists && items.length >= 30) {
      onToast('Maksimal 30 produk affiliate. Hapus produk lama terlebih dahulu.', 'warning');
      return;
    }

    const nextItems = exists
      ? items.map((it) => (it.id === cleanItem.id ? cleanItem : it))
      : [cleanItem, ...items];

    const nextSettings: SiteSeoAdsSettings = {
      ...seoAds,
      affiliateAdsEnabled: true,
      affiliatePriorityOverAdsense: true,
      showFreeBannerAd: true,
      affiliateItems: nextItems,
    };

    const saved = await persistSeoAds(
      nextSettings,
      exists ? 'Produk Shopee Affiliate diperbarui.' : 'Produk Shopee Affiliate ditambahkan & langsung tayang!',
    );
    if (saved) {
      setDraft(EMPTY_DRAFT);
      setRawShareText('');
      setLastDetected([]);
    }
  };

  const handleApplyOneClickHtml = async (
    target: 'banner' | 'video' | 'both',
    sourceItem?: Partial<AffiliateAdItem>,
  ) => {
    const src: Partial<AffiliateAdItem> = sourceItem || {
      title: draft.title,
      description: draft.description,
      priceText: draft.priceText,
      originalPriceText: draft.originalPriceText,
      badgeText: draft.badgeText,
      ctaText: draft.ctaText,
      imageUrl: draft.imageUrl,
      affiliateUrl: draft.affiliateUrl,
      placement: draft.placement,
      active: draft.active,
    };
    if (!src.title?.trim()) {
      onToast('Isi nama produk (atau tempel teks share Shopee) terlebih dahulu.', 'warning');
      return;
    }
    if (!isValidHttpsUrl(src.affiliateUrl || '')) {
      onToast('Isi link Shopee Affiliate (https://...) yang valid terlebih dahulu.', 'warning');
      return;
    }

    const bannerHtml = buildAffiliateBannerHtml(src);
    const videoHtml = buildAffiliateVideoCardHtml(src);
    const composedDesc = [src.priceText, src.description || 'Dapatkan di Shopee sekarang!']
      .filter(Boolean)
      .join(' • ')
      .slice(0, 180);

    const nextSettings: SiteSeoAdsSettings = {
      ...seoAds,
      ...(target === 'banner' || target === 'both'
        ? {
            showFreeBannerAd: true,
            customBannerHtml: bannerHtml,
            customBannerImageUrl: src.imageUrl || seoAds.customBannerImageUrl,
            customBannerClickUrl: src.affiliateUrl || seoAds.customBannerClickUrl,
            customBannerText: composedDesc,
            customBannerCtaText: (src.ctaText || 'Beli di Shopee').slice(0, 40),
            rewardedVideoSponsorName: (src.title || 'Promo Shopee').slice(0, 60),
          }
        : {}),
      ...(target === 'video' || target === 'both'
        ? {
            rewardedVideoDownloadEnabled: true,
            rewardedVideoCustomHtml: videoHtml,
            rewardedVideoClickUrl: src.affiliateUrl || seoAds.rewardedVideoClickUrl,
            rewardedVideoSponsorName: (src.title || src.badgeText || 'Promo Shopee').slice(0, 60),
          }
        : {}),
    };

    const label =
      target === 'both'
        ? 'HTML Banner & Modal Unduh (beranimasi + deskripsi) berhasil dibuat & langsung terpasang!'
        : target === 'banner'
          ? 'HTML Banner Shopee beranimasi berhasil dibuat otomatis & terpasang!'
          : 'HTML Kartu Modal Unduh Shopee beranimasi berhasil dibuat otomatis & terpasang!';

    await persistSeoAds(nextSettings, label);
    setShowCodeBox(true);
  };

  const handleCopyHtml = async (html: string, key: string) => {
    try {
      await navigator.clipboard.writeText(html);
      setCopiedKey(key);
      onToast('Kode HTML promosi berhasil disalin.', 'success');
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      onToast('Gagal menyalin otomatis. Salin manual dari kotak kode.', 'warning');
      setShowCodeBox(true);
    }
  };

  const handleToggleItemActive = async (id: string) => {
    const nextItems = items.map((it) => (it.id === id ? { ...it, active: !it.active } : it));
    await persistSeoAds({ ...seoAds, affiliateItems: nextItems }, 'Status tayang produk diperbarui.');
  };

  const handleDeleteItem = async (id: string) => {
    const nextItems = items.filter((it) => it.id !== id);
    const saved = await persistSeoAds({ ...seoAds, affiliateItems: nextItems }, 'Produk dihapus dari katalog.');
    if (saved && draft.id === id) {
      setDraft(EMPTY_DRAFT);
    }
  };

  const handleEditItem = (item: AffiliateAdItem) => {
    setDraft({
      id: item.id,
      title: item.title,
      description: item.description || '',
      priceText: item.priceText,
      originalPriceText: item.originalPriceText,
      badgeText: item.badgeText,
      ctaText: item.ctaText,
      imageUrl: item.imageUrl,
      affiliateUrl: item.affiliateUrl,
      placement: item.placement,
      active: item.active,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const previewSeoAds = useMemo<SiteSeoAdsSettings>(
    () => ({
      ...seoAds,
      adNetworkStrategy: 'shopee_first',
      affiliateAdsEnabled: true,
      affiliatePriorityOverAdsense: true,
      showFreeBannerAd: true,
      customBannerMode: 'auto',
    }),
    [seoAds],
  );

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header & Master Controls */}
      <div className="rounded-2xl bg-gradient-to-br from-[#ee4d2d]/10 via-white to-orange-50/70 dark:from-[#ee4d2d]/15 dark:via-slate-900 dark:to-slate-900 border border-orange-200/80 dark:border-orange-500/25 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#ee4d2d] text-white flex items-center justify-center shadow-md shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                <span>Kontrol Iklan Shopee Affiliate</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-orange-500/15 text-[#ee4d2d] dark:text-orange-300">
                  {activeCount} / {items.length} Produk Aktif
                </span>
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                Tempel teks share dari aplikasi Shopee — <strong>1x klik otomatis mendeteksi</strong> Judul, Deskripsi,
                Harga, &amp; Link Affiliate, lengkap dengan tampilan beranimasi menarik di Banner Bawah &amp; Modal Unduh.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setModalPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold transition-colors shrink-0"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Pratinjau Modal Unduh</span>
          </button>
        </div>

        {/* Master Switch Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100">Aktifkan Katalog Shopee</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Tampilkan kartu produk otomatis ke user Free
              </div>
            </div>
            <input
              type="checkbox"
              checked={seoAds.affiliateAdsEnabled}
              disabled={saving}
              onChange={(e) => void handleToggleAffiliateEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#ee4d2d] rounded cursor-pointer shrink-0"
            />
          </label>

          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1">
                <RefreshCw className="w-3.5 h-3.5 text-[#ee4d2d]" />
                <span>Rotasi Produk Shopee</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Animasi ganti antar produk Shopee (tidak me-refresh AdSense)
              </div>
            </div>
            <select
              value={seoAds.affiliateRotateSeconds || 12}
              disabled={saving}
              onChange={(e) => void handleChangeRotateSeconds(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
            >
              <option value={8}>8 detik</option>
              <option value={12}>12 detik</option>
              <option value={20}>20 detik</option>
              <option value={30}>30 detik</option>
              <option value={60}>60 detik</option>
            </select>
          </div>
        </div>

        {/* AdSense-Policy-Safe Co-Display Strategy */}
        <div className="rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                Strategi Gabungan Google AdSense &amp; Shopee Affiliate
              </span>
            </div>
            <span className="px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
              Aman Kebijakan Google AdSense
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {(
              [
                {
                  id: 'split_slots',
                  title: 'Pisah Slot (Rekomendasi)',
                  desc: 'Banner = AdSense / Google Ad Manager (otomatis Shopee bila belum aktif/kosong). Modal Unduh = Shopee Affiliate.',
                  badge: 'Paling Aman',
                },
                {
                  id: 'alternate_per_visit',
                  title: 'Bergantian per Kunjungan',
                  desc: 'Setiap reload bergantian antar AdSense, Google Ad Manager, Shopee & Iklan Kustom (tanpa auto-refresh timer).',
                  badge: 'Aman AdSense',
                },
                {
                  id: 'shopee_first',
                  title: 'Utamakan Shopee',
                  desc: 'Banner & Modal tampilkan produk Shopee Affiliate. AdSense Auto Ads tetap bisa di area lain.',
                },
                {
                  id: 'adsense_first',
                  title: 'Utamakan AdSense',
                  desc: 'AdSense tampil utama; Shopee hanya muncul sebagai cadangan saat AdSense kosong/AdBlock.',
                },
              ] as Array<{ id: AdNetworkStrategy; title: string; desc: string; badge?: string }>
            ).map((opt) => {
              const selected = activeStrategy === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={saving}
                  onClick={() => void handleChangeStrategy(opt.id)}
                  className={`text-left p-3 rounded-xl border transition-all flex flex-col justify-between gap-1.5 ${
                    selected
                      ? 'bg-orange-50/90 dark:bg-[#ee4d2d]/15 border-[#ee4d2d] ring-1 ring-[#ee4d2d]/30'
                      : 'bg-slate-50/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-orange-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`text-[11px] font-extrabold ${
                        selected ? 'text-[#c2410c] dark:text-orange-300' : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {opt.title}
                    </span>
                    {opt.badge && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold shrink-0">
                        {opt.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-[10.5px] leading-relaxed text-slate-600 dark:text-slate-400">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 cursor-pointer">
            <div className="min-w-0">
              <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                Ikutkan Iklan Kustom (Banner Gambar / HTML) Bergantian Saat Reload
              </div>
              <div className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                Iklan kustom yang diatur di tab <strong>SEO, Search &amp; AdSense</strong> ikut bergantian dengan Shopee
                &amp; AdSense setiap halaman di-refresh / reload (tanpa timer auto-refresh).
              </div>
            </div>
            <input
              type="checkbox"
              checked={seoAds.rotateCustomBannerOnReload !== false}
              disabled={saving}
              onChange={(e) => void handleToggleRotateCustomOnReload(e.target.checked)}
              className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
            />
          </label>

          <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
            <strong>Perlindungan Kebijakan AdSense:</strong> Unit iklan AdSense tidak pernah di-refresh otomatis memakai
            timer, tidak ditumpuk tombol di atas iklan, dan pada mode <strong>Pisah Slot</strong> maupun{' '}
            <strong>Bergantian per Kunjungan</strong> tidak dipasang di dalam jendela popup unduhan.
          </p>
        </div>
      </div>

      {/* Main Split: Form Tambah/Edit Produk + 1x Klik Generator HTML */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Smart Auto-Fill + Product Form */}
        <form
          onSubmit={(e) => void handleSaveProduct(e)}
          className="xl:col-span-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
        >
          {/* 1-Click Smart Shopee Share-Text Detector */}
          <div className="p-3.5 rounded-2xl bg-gradient-to-br from-orange-50 to-amber-50/70 dark:from-[#ee4d2d]/15 dark:to-slate-950 border border-orange-200 dark:border-orange-500/30 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#c2410c] dark:text-orange-300">
                <Zap className="w-4 h-4 text-[#ee4d2d]" />
                <span>1x Klik Isi Otomatis dari Teks Share Shopee</span>
              </div>
              <button
                type="button"
                onClick={() => void handlePasteFromClipboardAndDetect()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-500/30 hover:border-[#ee4d2d] text-[11px] font-bold text-[#ee4d2d] dark:text-orange-300 shadow-xs transition-colors"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Tempel &amp; Deteksi</span>
              </button>
            </div>

            <textarea
              rows={3}
              value={rawShareText}
              onChange={(e) => setRawShareText(e.target.value)}
              placeholder="Tempel teks bagikan dari Shopee, contoh: Cek TEKIRO SOLDER 60 WATT / SOLDERING / TOOLS / PERKAKAS dengan harga Rp85.555. Dapatkan di Shopee sekarang! https://s.shopee.co.id/4VfCu4lnOt"
              className="w-full px-3 py-2 rounded-xl text-[11px] leading-relaxed bg-white dark:bg-slate-950 border border-orange-200/90 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#ee4d2d]"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {lastDetected.length > 0 ? (
                  <>
                    {lastDetected.includes('title') && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                        ✓ Judul
                      </span>
                    )}
                    {lastDetected.includes('description') && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                        ✓ Deskripsi
                      </span>
                    )}
                    {lastDetected.includes('price') && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                        ✓ Harga
                      </span>
                    )}
                    {lastDetected.includes('url') && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                        ✓ Link Shopee
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    Deteksi otomatis judul, deskripsi, harga Rp &amp; tautan.
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => applyParsedShareText(rawShareText)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#ee4d2d] hover:bg-[#d73d1f] text-white text-[11px] font-extrabold shadow-xs transition-colors"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Deteksi &amp; Isi Semua</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#ee4d2d]" />
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {draft.id ? 'Edit Produk Shopee Affiliate' : 'Detail Produk Promosi'}
              </h3>
            </div>
            {draft.id && (
              <button
                type="button"
                onClick={() => setDraft(EMPTY_DRAFT)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
                <span>Batal Edit</span>
              </button>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Judul Produk Promosi *
              </label>
              <input
                type="text"
                value={draft.title}
                onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Contoh: TEKIRO SOLDER 60 WATT / SOLDERING / TOOLS / PERKAKAS"
                maxLength={140}
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#ee4d2d]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Teks Deskriptif / Kalimat Promosi
              </label>
              <input
                type="text"
                value={draft.description}
                onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="Contoh: Harga spesial Rp85.555 • Dapatkan di Shopee sekarang!"
                maxLength={220}
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#ee4d2d]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Link Shopee Affiliate (HTTPS) *
              </label>
              <input
                type="url"
                value={draft.affiliateUrl}
                onChange={(e) => setDraft((prev) => ({ ...prev, affiliateUrl: e.target.value }))}
                placeholder="https://s.shopee.co.id/4VfCu4lnOt"
                className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#ee4d2d]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Harga Promo
                </label>
                <input
                  type="text"
                  value={draft.priceText}
                  onChange={(e) => setDraft((prev) => ({ ...prev, priceText: e.target.value }))}
                  placeholder="Rp85.555"
                  maxLength={40}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#ee4d2d]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Harga Coret (Opsional)
                </label>
                <input
                  type="text"
                  value={draft.originalPriceText}
                  onChange={(e) => setDraft((prev) => ({ ...prev, originalPriceText: e.target.value }))}
                  placeholder="Rp120.000"
                  maxLength={40}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#ee4d2d]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Label Badge
                </label>
                <input
                  type="text"
                  value={draft.badgeText}
                  onChange={(e) => setDraft((prev) => ({ ...prev, badgeText: e.target.value }))}
                  placeholder="Promo Shopee"
                  maxLength={32}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#ee4d2d]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Teks Tombol CTA
                </label>
                <input
                  type="text"
                  value={draft.ctaText}
                  onChange={(e) => setDraft((prev) => ({ ...prev, ctaText: e.target.value }))}
                  placeholder="Beli di Shopee"
                  maxLength={40}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#ee4d2d]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Lokasi Tayang Produk
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'both', label: 'Banner & Modal' },
                    { id: 'banner', label: 'Banner Saja' },
                    { id: 'video_modal', label: 'Modal Unduh' },
                  ] as Array<{ id: AffiliateAdPlacement; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, placement: opt.id }))}
                    className={`py-2 px-2 rounded-xl text-[11px] font-semibold border transition-colors ${
                      draft.placement === opt.id
                        ? 'bg-[#ee4d2d] text-white border-[#ee4d2d]'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-orange-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Product Image Upload or HTTPS URL */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#ee4d2d]" />
                  <span>Gambar Produk</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={(e) => void handleUploadProductImage(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#ee4d2d] text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {uploadingImage ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                    <span>Unggah Gambar</span>
                  </button>
                  {draft.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, imageUrl: '' }))}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10"
                      title="Hapus gambar"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-xl bg-white border border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden shrink-0 p-1">
                  {draft.imageUrl ? (
                    <img src={draft.imageUrl} alt="Preview" className="w-full h-full object-contain" />
                  ) : (
                    <ShoppingBag className="w-5 h-5 text-slate-300" />
                  )}
                </div>
                <input
                  type="text"
                  value={draft.imageUrl.startsWith('data:') ? '' : draft.imageUrl}
                  onChange={(e) => setDraft((prev) => ({ ...prev, imageUrl: e.target.value }))}
                  placeholder={
                    draft.imageUrl.startsWith('data:')
                      ? 'Gambar lokal sudah diunggah (tempel URL HTTPS untuk mengganti)'
                      : 'Atau tempel URL gambar produk https://...'
                  }
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl text-[11px] font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#ee4d2d] hover:bg-[#d94122] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{draft.id ? 'Simpan Perubahan Produk' : 'Tambah ke Katalog & Tayangkan'}</span>
            </button>
          </div>
        </form>

        {/* Right: 1-Click Automatic Animated HTML Generator */}
        <div className="xl:col-span-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <Wand2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Generator HTML Beranimasi (1x Klik)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Otomatis membuat HTML promosi lengkap: Gambar, Judul, Deskripsi, Harga, Link &amp; CTA berkilau.
                  </p>
                </div>
              </div>

              <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setPreviewModeTab('banner')}
                  className={`px-2.5 py-1 rounded-lg transition-colors ${
                    previewModeTab === 'banner'
                      ? 'bg-white dark:bg-slate-950 text-[#ee4d2d] shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Banner
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewModeTab('video')}
                  className={`px-2.5 py-1 rounded-lg transition-colors ${
                    previewModeTab === 'video'
                      ? 'bg-white dark:bg-slate-950 text-[#ee4d2d] shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Modal 16:9
                </button>
              </div>
            </div>

            {/* Live Sandboxed Preview */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-100 dark:bg-slate-950">
              <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span>
                  Pratinjau Langsung ({previewModeTab === 'banner' ? 'Banner Bawah' : 'Kartu Modal Unduh 16:9'})
                </span>
                <span className="text-emerald-600 dark:text-emerald-400">Animasi &amp; Klik Aktif</span>
              </div>
              {previewModeTab === 'banner' ? (
                <div className="p-2 bg-white dark:bg-slate-950">
                  <div className="rounded-xl overflow-hidden border border-orange-200/80 dark:border-orange-500/25">
                    <SandboxedAdFrame
                      html={generatedBannerHtml}
                      title="Pratinjau HTML Banner Shopee"
                      heightClassName="h-[66px]"
                    />
                  </div>
                </div>
              ) : (
                <div className="aspect-video w-full">
                  <SandboxedAdFrame
                    html={generatedVideoHtml}
                    title="Pratinjau HTML Modal Shopee"
                    heightClassName="h-full"
                    darkBg
                  />
                </div>
              )}
            </div>

            {/* 1-Click Apply Buttons */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#ee4d2d]" />
                <span>Buat &amp; Pasang HTML Sekali Klik ke Iklan Cadangan</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleApplyOneClickHtml('banner')}
                  className="px-3 py-2.5 rounded-xl bg-orange-50 hover:bg-orange-100 dark:bg-orange-500/15 dark:hover:bg-orange-500/25 border border-orange-200 dark:border-orange-500/30 text-[#ee4d2d] dark:text-orange-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>1x Klik HTML Banner</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleApplyOneClickHtml('video')}
                  className="px-3 py-2.5 rounded-xl bg-orange-50 hover:bg-orange-100 dark:bg-orange-500/15 dark:hover:bg-orange-500/25 border border-orange-200 dark:border-orange-500/30 text-[#ee4d2d] dark:text-orange-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>1x Klik HTML Modal Unduh</span>
                </button>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleApplyOneClickHtml('both')}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>1x Klik Buat &amp; Pasang Keduanya (Banner + Modal Unduh)</span>
              </button>
            </div>
          </div>

          {/* Copy / View Generated HTML Code */}
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowCodeBox((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-[#ee4d2d]"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>{showCodeBox ? 'Sembunyikan Kode HTML' : 'Lihat Kode HTML Otomatis'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyHtml(activeGeneratedHtml, previewModeTab)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                {copiedKey === previewModeTab ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Kode HTML {previewModeTab === 'banner' ? 'Banner' : 'Modal'}</span>
                  </>
                )}
              </button>
            </div>

            {showCodeBox && (
              <textarea
                readOnly
                rows={5}
                value={activeGeneratedHtml}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full p-3 rounded-xl font-mono text-[10px] leading-relaxed bg-slate-950 text-emerald-300 border border-slate-800 focus:outline-none"
              />
            )}
          </div>
        </div>
      </div>

      {/* Saved Catalog List */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Daftar Produk Shopee Affiliate ({items.length}/30)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Semua produk berstatus <strong>Aktif</strong> akan bergantian otomatis dengan animasi halus di Banner
              Bawah &amp; Modal Unduh PDF.
            </p>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="py-10 px-4 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
            <ShoppingBag className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Belum ada produk Shopee Affiliate di katalog.
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Tempel teks bagikan dari aplikasi Shopee di kotak deteksi otomatis atas, unggah foto produk, lalu klik
              <strong> Tambah ke Katalog &amp; Tayangkan</strong>.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {items.map((item) => (
              <div
                key={item.id}
                className={`p-3.5 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                  item.active
                    ? 'bg-white dark:bg-slate-950 border-orange-200/80 dark:border-orange-500/25 shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-950/50 border-slate-200 dark:border-slate-800 opacity-70'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 dark:border-slate-700 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt={item.title} className="w-full h-full object-contain" />
                    ) : (
                      <ShoppingBag className="w-6 h-6 text-[#ee4d2d]" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded bg-[#ee4d2d] text-white text-[9px] font-extrabold uppercase">
                        {item.badgeText || 'Promo Shopee'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[9px] font-bold">
                        {item.placement === 'both'
                          ? 'Banner & Modal'
                          : item.placement === 'banner'
                            ? 'Banner Saja'
                            : 'Modal Unduh'}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                          item.active
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {item.active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>

                    <div className="text-xs font-extrabold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                      {item.title}
                    </div>

                    {item.description && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
                        {item.description}
                      </p>
                    )}

                    {(item.priceText || item.originalPriceText) && (
                      <div className="flex items-baseline gap-1.5">
                        {item.priceText && (
                          <span className="text-xs font-black text-[#ee4d2d]">{item.priceText}</span>
                        )}
                        {item.originalPriceText && (
                          <span className="text-[10px] text-slate-400 line-through">{item.originalPriceText}</span>
                        )}
                      </div>
                    )}

                    <a
                      href={item.affiliateUrl}
                      target="_blank"
                      rel="noopener noreferrer sponsored"
                      className="inline-flex items-center gap-1 text-[10px] font-mono text-sky-600 dark:text-sky-400 hover:underline max-w-full truncate"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{item.affiliateUrl}</span>
                    </a>
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleApplyOneClickHtml('banner', item)}
                      className="px-2 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 dark:bg-orange-500/15 text-[#ee4d2d] dark:text-orange-300 text-[10px] font-bold inline-flex items-center gap-1"
                      title="Buat HTML Banner beranimasi dari produk ini & langsung terapkan"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>HTML Banner</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleApplyOneClickHtml('video', item)}
                      className="px-2 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 dark:bg-orange-500/15 text-[#ee4d2d] dark:text-orange-300 text-[10px] font-bold inline-flex items-center gap-1"
                      title="Buat HTML Modal Unduh beranimasi dari produk ini & langsung terapkan"
                    >
                      <Film className="w-3 h-3" />
                      <span>HTML Modal</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleToggleItemActive(item.id)}
                      className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10px] font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {item.active ? 'Matikan' : 'Aktifkan'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditItem(item)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-foxit-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                      title="Edit produk"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDeleteItem(item.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10"
                      title="Hapus produk"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Rotating Banner Preview */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-800 dark:text-slate-100">
            Pratinjau Banner Bawah (Tampilan Pengguna Free)
          </span>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {activeCount > 1 ? `Rotasi tiap ${seoAds.affiliateRotateSeconds || 12} detik` : 'Tampilan aktif'}
            </span>
            <button
              type="button"
              onClick={() => setPreviewReplayKey((k) => k + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 dark:bg-orange-500/15 text-[#ee4d2d] dark:text-orange-300 text-[10px] font-bold transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Uji Animasi</span>
            </button>
          </div>
        </div>
        <div className="p-3 bg-slate-50 dark:bg-slate-950">
          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
            <FreeAdBanner
              seoAds={previewSeoAds}
              isPremiumAdFree={false}
              compact
              forcePreviewSource="shopee"
              replayTrigger={previewReplayKey}
              onOpenUpgrade={() => {}}
            />
          </div>
        </div>
      </div>

      {/* Live Download Modal Preview */}
      <RewardedAdDownloadModal
        open={modalPreviewOpen}
        fileName="Contoh_Dokumen_PurrPDF.pdf"
        seoAds={previewSeoAds}
        previewMode
        onClose={() => setModalPreviewOpen(false)}
        onCompleteDownload={() => {
          setModalPreviewOpen(false);
          onToast('Pratinjau unduhan selesai.', 'info');
        }}
      />
    </div>
  );
};
