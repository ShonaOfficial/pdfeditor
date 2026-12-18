import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Code2,
  Copy,
  Crown,
  ExternalLink,
  FileCode2,
  Film,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Megaphone,
  Play,
  RotateCcw,
  Save,
  Search,
  Share2,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import type {
  CustomAdMode,
  GamBannerSizePreset,
  RobotsDirective,
  SiteBranding,
  SiteSeoAdsSettings,
  TwitterCardType,
} from '../types/account';
import { apiClient, ApiError, DEFAULT_SITE_SEO_ADS } from '../utils/apiClient';
import { FreeAdBanner } from './FreeAdBanner';
import {
  GoogleAdManagerSlot,
  isValidGamAdUnitPath,
  type GamDiagnosticInfo,
} from './GoogleAdManagerSlot';
import { RewardedAdDownloadModal } from './RewardedAdDownloadModal';

interface AdminSeoAdsSectionProps {
  seoAds: SiteSeoAdsSettings;
  branding: SiteBranding;
  onSeoAdsUpdated: (next: SiteSeoAdsSettings) => void;
  onToast: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

type SectionFilter = 'all' | 'seo' | 'search' | 'adsense' | 'monetization' | 'meta' | 'analytics';

/** Extracts the token value if an admin pastes a full <meta ...> HTML tag or `key=token` string. */
function extractVerificationToken(input: string): string {
  let trimmed = input.trim();
  const contentMatch = trimmed.match(/content\s*=\s*["']([^"']+)["']/i);
  if (contentMatch?.[1]) {
    trimmed = contentMatch[1].trim();
  }
  return trimmed.replace(
    /^(?:google-site-verification|msvalidate\.01|brave-site-verification|yandex-verification|baidu-site-verification|naver-site-verification|p:domain_verify|facebook-domain-verification)\s*=\s*/i,
    '',
  );
}

/** Extracts `ca-pub-XXXXXXXXXXXXXXXX` if an admin pastes an AdSense script or meta tag. */
function extractAdsenseId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/(?:ca-)?pub-\d{10,20}/i);
  if (match?.[0]) {
    const lower = match[0].toLowerCase();
    return lower.startsWith('ca-') ? lower : `ca-${lower}`;
  }
  return trimmed;
}

/** Extracts GAM Network Code & Ad Unit Path when pasting a GPT `<script>` snippet or defineSlot call. */
function extractGamTagInfo(input: string): {
  networkCode?: string;
  adUnitPath?: string;
} {
  const slotMatch = input.match(/defineSlot\s*\(\s*['"](\/[a-zA-Z0-9_.\-/]+)['"]/i);
  const pathMatch = slotMatch?.[1] || input.match(/(\/\d{4,20}\/[a-zA-Z0-9_.\-/]+)/)?.[1];
  if (!pathMatch) {
    const digitsOnly = input.trim().match(/^\d{4,20}$/)?.[0];
    return digitsOnly ? { networkCode: digitsOnly } : {};
  }
  const parts = pathMatch.split('/').filter(Boolean);
  const netCode = parts[0] && /^\d{4,20}$/.test(parts[0]) ? parts[0] : undefined;
  return {
    networkCode: netCode,
    adUnitPath: pathMatch,
  };
}

function generateIndexNowKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const AdminSeoAdsSection: React.FC<AdminSeoAdsSectionProps> = ({
  seoAds,
  branding,
  onSeoAdsUpdated,
  onToast,
}) => {
  const [form, setForm] = useState<SiteSeoAdsSettings>(seoAds);
  const [saving, setSaving] = useState(false);
  const [sectionFilter, setSectionFilter] = useState<SectionFilter>('all');
  const [previewVideoModalOpen, setPreviewVideoModalOpen] = useState(false);
  const [previewReloadTurn, setPreviewReloadTurn] = useState(0);
  const [gamTestRunId, setGamTestRunId] = useState(0);
  const [gamDiag, setGamDiag] = useState<GamDiagnosticInfo | null>(null);
  const bannerUploadRef = useRef<HTMLInputElement | null>(null);
  const posterUploadRef = useRef<HTMLInputElement | null>(null);

  const handleUploadAdImage = async (file: File, target: 'banner' | 'poster') => {
    if (!file.type.startsWith('image/')) {
      onToast('Pilih file gambar PNG, JPG, WebP, atau GIF.', 'warning');
      return;
    }
    try {
      // Preserve animated GIF directly when under 400 KB
      if (file.type === 'image/gif') {
        if (file.size > 400_000) {
          onToast('Ukuran GIF maksimal 400 KB agar cepat dimuat.', 'warning');
          return;
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Gagal membaca file GIF.'));
          reader.readAsDataURL(file);
        });
        setForm((p) =>
          target === 'banner'
            ? { ...p, customBannerImageUrl: dataUrl }
            : { ...p, rewardedVideoPosterUrl: dataUrl },
        );
        onToast(`Gambar GIF ${target === 'banner' ? 'banner' : 'poster video'} berhasil dimuat.`, 'success');
        return;
      }

      const rawUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca gambar.'));
        reader.readAsDataURL(file);
      });

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Format gambar tidak valid.'));
        el.src = rawUrl;
      });

      const maxW = target === 'banner' ? 960 : 960;
      const maxH = target === 'banner' ? 240 : 540;
      const scale = Math.min(1, maxW / img.width, maxH / img.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas tidak tersedia.');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      let outUrl = canvas.toDataURL('image/webp', 0.86);
      if (outUrl.length > 520_000) {
        outUrl = canvas.toDataURL('image/jpeg', 0.8);
      }
      if (outUrl.length > 560_000) {
        onToast('Gambar terlalu besar setelah kompresi. Gunakan gambar lebih kecil atau URL HTTPS.', 'warning');
        return;
      }

      setForm((p) =>
        target === 'banner'
          ? { ...p, customBannerImageUrl: outUrl }
          : { ...p, rewardedVideoPosterUrl: outUrl },
      );
      onToast(
        `Gambar ${target === 'banner' ? 'Banner Iklan' : 'Poster Video Iklan'} berhasil diunggah. Klik Simpan untuk menerapkan.`,
        'success',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal memproses gambar iklan.', 'error');
    }
  };

  useEffect(() => {
    setForm(seoAds);
  }, [seoAds]);

  const origin = useMemo(() => {
    if (form.canonicalUrl.trim()) return form.canonicalUrl.trim().replace(/\/+$/, '');
    if (typeof window !== 'undefined') return window.location.origin;
    return 'https://purrpdf.my.id';
  }, [form.canonicalUrl]);

  const previewAdsTxt = useMemo(() => {
    const lines: string[] = [];
    if (form.adsensePublisherId.trim()) {
      const pub = form.adsensePublisherId.trim().replace(/^ca-/, '');
      lines.push(`google.com, ${pub}, DIRECT, f08c47fec0942fa0`);
    }
    if (form.adsTxtCustomLines.trim()) {
      for (const line of form.adsTxtCustomLines.split('\n')) {
        const clean = line.trim();
        if (clean && !lines.includes(clean)) lines.push(clean);
      }
    }
    return lines.length > 0
      ? lines.join('\n')
      : '# Isi Google AdSense Publisher ID di atas untuk membuat ads.txt otomatis';
  }, [form.adsensePublisherId, form.adsTxtCustomLines]);

  const stats = useMemo(() => {
    const searchCount = [
      form.googleSiteVerification,
      form.bingSiteVerification,
      form.braveSiteVerification,
      form.yandexVerification,
      form.baiduVerification,
      form.naverVerification,
      form.pinterestVerification,
      form.indexNowKey,
    ].filter((v) => v.trim().length > 0).length;

    const metaCount = [
      form.facebookDomainVerification,
      form.facebookAppId,
      form.metaPixelId,
      form.ogImageUrl,
      form.twitterHandle,
    ].filter((v) => v.trim().length > 0).length;

    const analyticsCount = [
      form.googleAnalyticsId,
      form.googleTagManagerId,
      form.tiktokPixelId,
      form.clarityProjectId,
    ].filter((v) => v.trim().length > 0).length;

    return {
      searchCount,
      adsenseActive: Boolean(form.adsensePublisherId.trim()),
      metaCount,
      analyticsCount,
    };
  }, [form]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiClient.updateAdminSeoAds(form);
      onSeoAdsUpdated(res.seoAds);
      setForm(res.seoAds);
      onToast('Pengaturan SEO, Mesin Pencari, AdSense & Meta berhasil disimpan!', 'success');
    } catch (err) {
      onToast(
        err instanceof ApiError ? err.message : 'Gagal menyimpan pengaturan SEO & AdSense.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`${label} disalin ke clipboard.`, 'success');
    } catch {
      onToast(`Gagal menyalin ${label}.`, 'error');
    }
  };

  const showSection = (key: Exclude<SectionFilter, 'all'>) =>
    sectionFilter === 'all' || sectionFilter === key;

  const titleLen = form.metaTitle.trim().length;
  const descLen = form.metaDescription.trim().length;

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-5 max-w-5xl">
      {/* Top Status & Quick Crawler Endpoints Bar */}
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-foxit-500" />
              <span>SEO, Mesin Pencari, Google AdSense &amp; Facebook Meta</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Semua meta tag, verifikasi, JSON-LD, dan skrip iklan disuntikkan langsung dari server agar langsung terbaca oleh bot Google, DuckDuckGo, Brave Search, Bing, Facebook, dan AdSense.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Menyimpan...' : 'Simpan Semua'}</span>
          </button>
        </div>

        {/* Summary Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Verifikasi Search</p>
            <p className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
              {stats.searchCount} <span className="text-xs font-normal text-slate-400">/ 8 aktif</span>
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">AdSense &amp; Ad Manager</p>
            <p className={`text-xs font-extrabold mt-1 ${stats.adsenseActive || form.gamEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
              {stats.adsenseActive && form.gamEnabled
                ? 'AdSense + GAM Aktif'
                : form.gamEnabled
                  ? 'Google Ad Manager ON'
                  : stats.adsenseActive
                    ? form.adsenseAutoAds
                      ? 'AdSense + Auto Ads'
                      : 'AdSense Terverifikasi'
                    : 'Belum Diatur'}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">FreeAds &amp; Video Unduh</p>
            <p className={`text-xs font-extrabold mt-1 ${form.rewardedVideoDownloadEnabled ? 'text-foxit-600 dark:text-foxit-400' : form.premiumAdFreeEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
              {form.premiumAdFreeEnabled ? 'FreeAds ON' : 'FreeAds OFF'} • {form.rewardedVideoDownloadEnabled ? `Video ${form.rewardedVideoDurationSeconds}s` : 'Video OFF'}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Meta / OpenGraph</p>
            <p className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
              {stats.metaCount} <span className="text-xs font-normal text-slate-400">terhubung</span>
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Analytics &amp; Pixel</p>
            <p className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
              {stats.analyticsCount} <span className="text-xs font-normal text-slate-400">aktif</span>
            </p>
          </div>
        </div>

        {/* Dynamic Crawler File Links */}
        <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
          <span className="font-semibold text-slate-500">Endpoint Otomatis Crawler:</span>
          {[
            { path: '/robots.txt', label: 'robots.txt' },
            { path: '/sitemap.xml', label: 'sitemap.xml' },
            { path: '/ads.txt', label: 'ads.txt' },
          ].map((ep) => (
            <a
              key={ep.path}
              href={ep.path}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-foxit-500/15 hover:text-foxit-600 dark:hover:text-foxit-400 text-slate-700 dark:text-slate-300 font-mono transition-colors"
            >
              <span>{ep.label}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          ))}
          {form.indexNowKey.trim() && (
            <a
              href={`/${form.indexNowKey.trim()}.txt`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono"
            >
              <span>IndexNow Key File</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        {/* Section Filter Bar */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          {(
            [
              { id: 'all', label: 'Semua Bagian' },
              { id: 'seo', label: 'SEO & Indexing' },
              { id: 'search', label: 'Google, DuckDuckGo & Brave' },
              { id: 'adsense', label: 'AdSense & Ad Manager' },
              { id: 'monetization', label: 'FreeAds & Video Iklan' },
              { id: 'meta', label: 'Facebook / Meta & X' },
              { id: 'analytics', label: 'Analytics & Pixel' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSectionFilter(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                sectionFilter === item.id
                  ? 'bg-foxit-500 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* SECTION 1: SEO DASAR, ROBOTS, SITEMAP & JSON-LD */}
      {showSection('seo') && (
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-foxit-500" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">1. SEO Dasar, Sitemap &amp; Schema.org</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Mengatur judul, deskripsi, kata kunci, canonical URL, robots.txt, sitemap.xml, dan data terstruktur (Rich Snippets).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Meta Title (Judul di Hasil Pencarian)
                </label>
                <span className={`text-[11px] font-mono ${titleLen >= 30 && titleLen <= 60 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                  {titleLen} karakter (ideal 30–60)
                </span>
              </div>
              <input
                type="text"
                maxLength={120}
                value={form.metaTitle}
                onChange={(e) => setForm((p) => ({ ...p, metaTitle: e.target.value }))}
                placeholder="PurrPDF — Visual PDF Editor Online Gratis & Cepat"
                className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>

            <div className="md:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Meta Description
                </label>
                <span className={`text-[11px] font-mono ${descLen >= 110 && descLen <= 160 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                  {descLen} karakter (ideal 120–160)
                </span>
              </div>
              <textarea
                rows={2}
                maxLength={320}
                value={form.metaDescription}
                onChange={(e) => setForm((p) => ({ ...p, metaDescription: e.target.value }))}
                placeholder="Ringkasan fitur utama aplikasi PDF Anda untuk tampilan Google, DuckDuckGo, dan Brave Search..."
                className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Meta Keywords (dipisah koma)
              </label>
              <input
                type="text"
                maxLength={320}
                value={form.metaKeywords}
                onChange={(e) => setForm((p) => ({ ...p, metaKeywords: e.target.value }))}
                placeholder="editor pdf, kompres pdf, scan pdf, purrpdf"
                className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                URL Canonical Situs (HTTPS)
              </label>
              <input
                type="url"
                value={form.canonicalUrl}
                onChange={(e) => setForm((p) => ({ ...p, canonicalUrl: e.target.value }))}
                placeholder="https://purrpdf.my.id"
                className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Meta Robots (Izin Indexing Crawler)
              </label>
              <select
                value={form.robotsDirective}
                onChange={(e) =>
                  setForm((p) => ({ ...p, robotsDirective: e.target.value as RobotsDirective }))
                }
                className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              >
                <option value="index, follow">index, follow (Izinkan semua mesin pencari)</option>
                <option value="noindex, follow">noindex, follow (Sembunyikan dari hasil pencarian)</option>
                <option value="index, nofollow">index, nofollow (Indeks halaman, jangan ikuti tautan)</option>
                <option value="noindex, nofollow">noindex, nofollow (Blokir total indexing)</option>
              </select>
            </div>

            <div className="flex flex-col justify-center gap-2.5 pt-1">
              <label className="inline-flex items-center gap-2.5 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={form.enableJsonLd}
                  onChange={(e) => setForm((p) => ({ ...p, enableJsonLd: e.target.checked }))}
                  className="w-4 h-4 rounded accent-foxit-500"
                />
                <span>Aktifkan Schema.org JSON-LD (WebApplication Rich Snippets)</span>
              </label>
              <label className="inline-flex items-center gap-2.5 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={form.enableSitemap}
                  onChange={(e) => setForm((p) => ({ ...p, enableSitemap: e.target.checked }))}
                  className="w-4 h-4 rounded accent-foxit-500"
                />
                <span>Aktifkan Sitemap Otomatis di /sitemap.xml</span>
              </label>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Aturan Tambahan robots.txt (Opsional)
              </label>
              <textarea
                rows={2}
                maxLength={2000}
                value={form.customRobotsTxt}
                onChange={(e) => setForm((p) => ({ ...p, customRobotsTxt: e.target.value }))}
                placeholder={'Contoh:\nUser-agent: GPTBot\nDisallow: /share/'}
                className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Live Search Engine Snippet Preview */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              Pratinjau Hasil Pencarian (Google / DuckDuckGo / Brave Search)
            </p>
            <div className="flex items-center gap-2">
              {branding.faviconUrl ? (
                <img src={branding.faviconUrl} alt="" className="w-4 h-4 rounded-full object-contain bg-white" />
              ) : (
                <Globe className="w-4 h-4 text-slate-400" />
              )}
              <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">{branding.siteName}</span>
              <span className="text-[11px] text-slate-400 truncate">{origin}</span>
            </div>
            <p className="text-sm font-bold text-blue-600 dark:text-blue-400 leading-snug">
              {form.metaTitle || DEFAULT_SITE_SEO_ADS.metaTitle}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
              {form.metaDescription || DEFAULT_SITE_SEO_ADS.metaDescription}
            </p>
          </div>
        </div>
      )}

      {/* SECTION 2: VERIFIKASI MESIN PENCARI (GOOGLE, DUCKDUCKGO/BING, BRAVE, YANDEX, BAIDU, NAVER, PINTEREST, INDEXNOW) */}
      {showSection('search') && (
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-foxit-500" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  2. Verifikasi Mesin Pencari (Google, DuckDuckGo, Brave Search &amp; Lainnya)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Cukup tempel kode token atau seluruh tag <code className="font-mono">&lt;meta ...&gt;</code> — sistem akan mengekstrak kodenya secara otomatis.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Google Search Console */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Google Search Console
                </label>
                <a
                  href="https://search.google.com/search-console"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-foxit-600 dark:text-foxit-400 hover:underline inline-flex items-center gap-0.5"
                >
                  <span>Buka Console</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <input
                type="text"
                value={form.googleSiteVerification}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    googleSiteVerification: extractVerificationToken(e.target.value),
                  }))
                }
                placeholder="Tempel kode google-site-verification"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500">
                Meta tag: <code className="font-mono">google-site-verification</code>
              </p>
            </div>

            {/* Bing & DuckDuckGo */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Bing Webmaster &amp; DuckDuckGo
                </label>
                <a
                  href="https://www.bing.com/webmasters"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-foxit-600 dark:text-foxit-400 hover:underline inline-flex items-center gap-0.5"
                >
                  <span>Bing Webmaster</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <input
                type="text"
                value={form.bingSiteVerification}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    bingSiteVerification: extractVerificationToken(e.target.value),
                  }))
                }
                placeholder="Tempel kode msvalidate.01"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500">
                DuckDuckGo, Yahoo, Ecosia &amp; Bing menggunakan indeks Bing (<code className="font-mono">msvalidate.01</code>).
              </p>
            </div>

            {/* Brave Search */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Brave Search / Brave Creators
                </label>
                <a
                  href="https://search.brave.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-foxit-600 dark:text-foxit-400 hover:underline inline-flex items-center gap-0.5"
                >
                  <span>Brave Search</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <input
                type="text"
                value={form.braveSiteVerification}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    braveSiteVerification: extractVerificationToken(e.target.value),
                  }))
                }
                placeholder="Tempel kode verifikasi Brave (opsional)"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500">
                Brave Search mengindeks otomatis lewat <code className="font-mono">robots.txt</code>, <code className="font-mono">sitemap.xml</code>, dan meta <code className="font-mono">brave-site-verification</code>.
              </p>
            </div>

            {/* Yandex Webmaster */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Yandex Webmaster
                </label>
                <a
                  href="https://webmaster.yandex.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-foxit-600 dark:text-foxit-400 hover:underline inline-flex items-center gap-0.5"
                >
                  <span>Yandex</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <input
                type="text"
                value={form.yandexVerification}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    yandexVerification: extractVerificationToken(e.target.value),
                  }))
                }
                placeholder="Tempel kode yandex-verification"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500">
                Meta tag: <code className="font-mono">yandex-verification</code>
              </p>
            </div>

            {/* Baidu */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                Baidu Webmaster
              </label>
              <input
                type="text"
                value={form.baiduVerification}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    baiduVerification: extractVerificationToken(e.target.value),
                  }))
                }
                placeholder="Tempel kode baidu-site-verification"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500">
                Meta tag: <code className="font-mono">baidu-site-verification</code>
              </p>
            </div>

            {/* Naver */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                Naver Search Advisor
              </label>
              <input
                type="text"
                value={form.naverVerification}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    naverVerification: extractVerificationToken(e.target.value),
                  }))
                }
                placeholder="Tempel kode naver-site-verification"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500">
                Meta tag: <code className="font-mono">naver-site-verification</code>
              </p>
            </div>

            {/* Pinterest */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                Pinterest Domain Verification
              </label>
              <input
                type="text"
                value={form.pinterestVerification}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    pinterestVerification: extractVerificationToken(e.target.value),
                  }))
                }
                placeholder="Tempel kode p:domain_verify"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500">
                Meta tag: <code className="font-mono">p:domain_verify</code>
              </p>
            </div>

            {/* IndexNow */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  IndexNow Key (Bing, DuckDuckGo, Yandex, Naver)
                </label>
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, indexNowKey: generateIndexNowKey() }))}
                  className="text-[11px] font-semibold text-foxit-600 dark:text-foxit-400 hover:underline inline-flex items-center gap-1"
                >
                  <Wand2 className="w-3 h-3" />
                  <span>Buat Acak</span>
                </button>
              </div>
              <input
                type="text"
                value={form.indexNowKey}
                onChange={(e) => setForm((p) => ({ ...p, indexNowKey: e.target.value.trim() }))}
                placeholder="32 karakter hex atau alfanumerik"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500">
                Server otomatis melayani file verifikasi <code className="font-mono">/{form.indexNowKey || '{key}'}.txt</code> untuk indexing instan.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: GOOGLE ADSENSE & ADS.TXT */}
      {showSection('adsense') && (
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-foxit-500" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  3. Google AdSense &amp; File /ads.txt
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Otomatis memasang meta verifikasi AdSense, skrip Auto Ads resmi Google, dan menghasilkan file <code className="font-mono">/ads.txt</code>.
                </p>
              </div>
            </div>
            <a
              href="https://www.google.com/adsense"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-semibold text-foxit-600 dark:text-foxit-400 hover:underline inline-flex items-center gap-1 shrink-0"
            >
              <span>Buka AdSense</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Google AdSense Publisher ID
                </label>
                <input
                  type="text"
                  value={form.adsensePublisherId}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      adsensePublisherId: extractAdsenseId(e.target.value),
                    }))
                  }
                  placeholder="ca-pub-1234567890123456"
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Bisa langsung tempel skrip AdSense atau ID <code className="font-mono">ca-pub-...</code> — otomatis terdeteksi.
                </p>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.adsenseAutoAds}
                  disabled={!form.adsensePublisherId.trim()}
                  onChange={(e) => setForm((p) => ({ ...p, adsenseAutoAds: e.target.checked }))}
                  className="w-4 h-4 mt-0.5 rounded accent-foxit-500 disabled:opacity-40"
                />
                <div className="text-xs">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Aktifkan Google AdSense Auto Ads
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Memuat skrip <code className="font-mono">adsbygoogle.js</code> resmi di seluruh halaman. Matikan jika hanya ingin verifikasi kepemilikan situs dulu.
                  </p>
                </div>
              </label>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Baris Tambahan /ads.txt (Partner Iklan Lainnya — Opsional)
                </label>
                <textarea
                  rows={3}
                  maxLength={4000}
                  value={form.adsTxtCustomLines}
                  onChange={(e) => setForm((p) => ({ ...p, adsTxtCustomLines: e.target.value }))}
                  placeholder={'Contoh untuk jaringan iklan lain (Ezoic, MGID, dll.):\npartner-iklan.com, 12345, RESELLER, abcdef123456'}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Live ads.txt preview */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                    <FileCode2 className="w-3.5 h-3.5 text-foxit-500" />
                    <span>Pratinjau /ads.txt</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyText(previewAdsTxt, 'Isi ads.txt')}
                      className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Salin</span>
                    </button>
                    <a
                      href="/ads.txt"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-foxit-600 dark:text-foxit-400 inline-flex items-center gap-1"
                    >
                      <span>Buka</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
                <pre className="p-3 rounded-lg bg-slate-900 text-emerald-300 text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-all">
                  {previewAdsTxt}
                </pre>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  Tersedia otomatis di <code className="font-mono">{origin}/ads.txt</code> segera setelah disimpan.
                </span>
              </div>
            </div>
          </div>

          {/* Google Ad Manager (GPT) Sub-panel */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    Google Ad Manager (GAM / Google Publisher Tag)
                  </h4>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      form.gamEnabled
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    {form.gamEnabled ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pasang tag unit iklan Google Ad Manager resmi (<code className="font-mono">gpt.js</code>) untuk Banner Bawah &amp; Modal Unduh. Otomatis bersembunyi untuk pengguna Premium FreeAds dan otomatis jatuh ke Shopee / Iklan Kustom jika slot kosong.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href="https://admanager.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-semibold text-foxit-600 dark:text-foxit-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>Buka Ad Manager</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, gamEnabled: !p.gamEnabled }))}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                    form.gamEnabled
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {form.gamEnabled ? 'Aktif — Klik Matikan' : 'Nonaktif — Klik Aktifkan'}
                </button>
              </div>
            </div>

            {/* 1-Click GPT Snippet Auto-Extractor */}
            <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200/80 dark:border-blue-500/25 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-blue-900 dark:text-blue-200 inline-flex items-center gap-1.5">
                  <Wand2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Tempel Tag GPT Google Ad Manager (Deteksi Otomatis Network Code &amp; Path)</span>
                </span>
              </div>
              <textarea
                rows={2}
                placeholder="Tempel kode GPT dari Google Ad Manager, misal: googletag.defineSlot('/12345678/purrpdf_banner', [[728, 90], [320, 50]], 'div-gpt-ad-...')..."
                onChange={(e) => {
                  const val = e.target.value;
                  const info = extractGamTagInfo(val);
                  if (info.adUnitPath) {
                    setForm((p) => ({
                      ...p,
                      gamEnabled: true,
                      gamNetworkCode: info.networkCode || p.gamNetworkCode,
                      gamBannerAdUnitPath: info.adUnitPath || p.gamBannerAdUnitPath,
                    }));
                    onToast(`Tag Google Ad Manager terdeteksi: ${info.adUnitPath}`, 'success');
                  }
                }}
                className="w-full px-3 py-2 rounded-xl text-[11px] font-mono bg-white dark:bg-slate-950 border border-blue-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Network Code Google Ad Manager (Angka)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.gamNetworkCode}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      gamNetworkCode: e.target.value.replace(/\D/g, '').slice(0, 20),
                    }))
                  }
                  placeholder="Contoh: 23145678901"
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Ditemukan di Google Ad Manager → Admin → Global settings → Network code.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Ukuran Banner Google Ad Manager
                </label>
                <select
                  value={form.gamBannerSizePreset || 'responsive'}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      gamBannerSizePreset: e.target.value as GamBannerSizePreset,
                    }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                >
                  <option value="responsive">Responsif Otomatis (Desktop 728×90 • HP 320×50)</option>
                  <option value="728x90">Leaderboard Tetap (728×90)</option>
                  <option value="320x50">Mobile Banner Tetap (320×50 / 320×100)</option>
                  <option value="300x250">Medium Rectangle (300×250)</option>
                </select>
                <p className="text-[10px] text-slate-500 mt-1">
                  Mode Responsif otomatis menyesuaikan ukuran layar HP &amp; Desktop via <code className="font-mono">sizeMapping()</code>.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Ad Unit Path Banner Bawah *
                </label>
                <input
                  type="text"
                  value={form.gamBannerAdUnitPath}
                  onChange={(e) => {
                    const parsed = extractGamTagInfo(e.target.value);
                    setForm((p) => ({
                      ...p,
                      gamBannerAdUnitPath: parsed.adUnitPath || e.target.value.trim(),
                      gamNetworkCode: parsed.networkCode || p.gamNetworkCode,
                    }));
                  }}
                  placeholder="/23145678901/purrpdf_banner_bawah"
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Format wajib diawali garis miring, contoh: <code className="font-mono">/12345678/banner_bawah</code>
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Ad Unit Path Modal Unduh (Opsional — 300×250 / 336×280)
                </label>
                <input
                  type="text"
                  value={form.gamModalAdUnitPath}
                  onChange={(e) => {
                    const parsed = extractGamTagInfo(e.target.value);
                    setForm((p) => ({
                      ...p,
                      gamModalAdUnitPath: parsed.adUnitPath || e.target.value.trim(),
                    }));
                  }}
                  placeholder="/23145678901/purrpdf_modal_300x250"
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Kosongkan jika modal unduh hanya ingin memakai Shopee Affiliate / Video / Poster kustom.
                </p>
              </div>
            </div>

            {/* GAM Live Diagnostic & Strategy Check */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-foxit-500" />
                    <span>Diagnosa &amp; Uji Slot Google Ad Manager</span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Catatan: akun <strong>Admin/Premium</strong> otomatis bebas iklan di editor. Uji slot di bawah atau buka tab Incognito untuk melihat tampilan pengguna Free.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!isValidGamAdUnitPath(form.gamBannerAdUnitPath)}
                  onClick={() => {
                    setGamDiag({
                      phase: 'loading',
                      detail: 'Menjalankan permintaan iklan ke Google Ad Manager...',
                    });
                    setGamTestRunId((n) => n + 1);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-foxit-500 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Uji Slot GAM Sekarang</span>
                </button>
              </div>

              {form.adNetworkStrategy === 'shopee_first' && form.affiliateAdsEnabled && (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-200">
                  <span>
                    Strategi iklan saat ini masih <strong>Utamakan Shopee Affiliate</strong>, sehingga banner editor memprioritaskan Shopee sebelum GAM.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        adNetworkStrategy: 'alternate_per_visit',
                        affiliatePriorityOverAdsense: false,
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold whitespace-nowrap"
                  >
                    Ubah ke Bergantian (GAM + Shopee)
                  </button>
                </div>
              )}

              {gamDiag && (
                <div
                  className={`p-2.5 rounded-lg border text-[11px] leading-relaxed ${
                    gamDiag.phase === 'filled'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                      : gamDiag.phase === 'loading'
                        ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
                        : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <p className="font-bold">
                    {gamDiag.phase === 'filled'
                      ? 'GAM Berhasil Memuat Iklan'
                      : gamDiag.phase === 'loading'
                        ? 'Sedang Menguji Slot GAM...'
                        : gamDiag.phase === 'unfilled'
                          ? 'Server GAM Membalas Kosong (Unfilled)'
                          : gamDiag.phase === 'script_blocked'
                            ? 'Skrip GAM Tidak Merespons / Diblokir'
                            : 'Konfigurasi Path GAM Belum Valid'}
                  </p>
                  <p className="mt-0.5">{gamDiag.detail}</p>
                </div>
              )}

              {gamTestRunId > 0 && isValidGamAdUnitPath(form.gamBannerAdUnitPath) && (
                <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 min-h-[60px] flex items-center justify-center">
                  <GoogleAdManagerSlot
                    key={`gam-test-${gamTestRunId}`}
                    adUnitPath={form.gamBannerAdUnitPath}
                    placement="banner"
                    sizePreset={form.gamBannerSizePreset || 'responsive'}
                    onDiagnostic={setGamDiag}
                    className="w-full"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3B: FREEADS AKUN PREMIUM & VIDEO IKLAN UNDUH PDF (PENGGUNA FREE) */}
      {showSection('monetization') && (
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Crown className="w-4 h-4 text-amber-500" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  3B. FreeAds Akun Premium &amp; Video Iklan Unduh PDF (Pengguna Free)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Atur pengalaman bebas iklan khusus akun Premium, iklan banner untuk akun Free/Tamu, dan kewajiban menonton video iklan sebelum pengguna Free mengunduh PDF.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPreviewVideoModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-foxit-500 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Pratinjau Modal Video Iklan</span>
            </button>
          </div>

          {/* 3 Main ON/OFF Control Switches */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Switch 1: FreeAds for Premium */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    FreeAds Akun Premium
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      form.premiumAdFreeEnabled
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    {form.premiumAdFreeEnabled ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Akun <strong>Premium</strong> &amp; Admin bebas dari seluruh iklan (Auto Ads, banner, &amp; video unduh), sedangkan akun <strong>Free</strong> tetap melihat iklan.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setForm((p) => ({ ...p, premiumAdFreeEnabled: !p.premiumAdFreeEnabled }))
                }
                className={`w-full py-2 rounded-lg text-xs font-bold transition-colors ${
                  form.premiumAdFreeEnabled
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {form.premiumAdFreeEnabled ? 'Aktif — Klik untuk Matikan' : 'Nonaktif — Klik untuk Aktifkan'}
              </button>
            </div>

            {/* Switch 2: Free User Banner Ad */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Banner Iklan Akun Free
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      form.showFreeBannerAd
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    {form.showFreeBannerAd ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Menampilkan strip iklan di editor untuk pengguna Free &amp; Tamu (otomatis tersembunyi pada akun Premium jika FreeAds aktif).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, showFreeBannerAd: !p.showFreeBannerAd }))}
                className={`w-full py-2 rounded-lg text-xs font-bold transition-colors ${
                  form.showFreeBannerAd
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {form.showFreeBannerAd ? 'Aktif — Klik untuk Matikan' : 'Nonaktif — Klik untuk Aktifkan'}
              </button>
            </div>

            {/* Switch 3: Rewarded Video Ad Before PDF Download */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1">
                    <Film className="w-3.5 h-3.5 text-foxit-500" />
                    <span>Video Iklan Unduh PDF</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      form.rewardedVideoDownloadEnabled
                        ? 'bg-foxit-500/15 text-foxit-600 dark:text-foxit-400'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    {form.rewardedVideoDownloadEnabled ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pengguna <strong>Free</strong> wajib menonton video iklan sebelum mengunduh hasil PDF (Ekspor, Kompres, Pisah, &amp; Scan). Akun Premium tetap langsung unduh.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    rewardedVideoDownloadEnabled: !p.rewardedVideoDownloadEnabled,
                  }))
                }
                className={`w-full py-2 rounded-lg text-xs font-bold transition-colors ${
                  form.rewardedVideoDownloadEnabled
                    ? 'bg-foxit-500 hover:bg-foxit-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {form.rewardedVideoDownloadEnabled
                  ? 'Aktif — Klik untuk Matikan'
                  : 'Nonaktif — Klik untuk Aktifkan'}
              </button>
            </div>
          </div>

          {/* Rewarded Video Ad & Banner Slot Configuration Columns */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Durasi Tonton Wajib Video Iklan (Detik)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={form.rewardedVideoDurationSeconds}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      rewardedVideoDurationSeconds: Math.max(5, Math.min(120, Number(e.target.value) || 5)),
                    }))
                  }
                  className="w-28 px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <div className="flex items-center gap-1">
                  {[5, 10, 15, 30].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() =>
                        setForm((p) => ({ ...p, rewardedVideoDurationSeconds: sec }))
                      }
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                        form.rewardedVideoDurationSeconds === sec
                          ? 'bg-foxit-500 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {sec} dtk
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Minimal 5 detik, maksimal 120 detik. Timer otomatis dijeda jika pengguna berpindah tab.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Google AdSense Banner Slot ID (Opsional — Angka)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={form.adsenseBannerSlotId}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    adsenseBannerSlotId: e.target.value.replace(/\D/g, '').slice(0, 20),
                  }))
                }
                placeholder="Contoh: 1234567890 (data-ad-slot)"
                className="w-full px-3.5 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Jika diisi bersama Publisher ID AdSense, unit iklan AdSense akan tampil pada banner Free &amp; layar iklan.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Judul Modal Video Iklan Unduh PDF
              </label>
              <input
                type="text"
                maxLength={120}
                value={form.rewardedVideoTitle}
                onChange={(e) => setForm((p) => ({ ...p, rewardedVideoTitle: e.target.value }))}
                placeholder="Tonton Iklan Singkat untuk Membuka Unduhan PDF Gratis"
                className="w-full px-3.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nama Sponsor / Label Pengiklan
              </label>
              <input
                type="text"
                maxLength={60}
                value={form.rewardedVideoSponsorName}
                onChange={(e) => setForm((p) => ({ ...p, rewardedVideoSponsorName: e.target.value }))}
                placeholder="Sponsor PurrPDF"
                className="w-full px-3.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                URL Video Iklan MP4 / WebM (HTTPS — Opsional)
              </label>
              <input
                type="url"
                value={form.rewardedVideoUrl}
                onChange={(e) => setForm((p) => ({ ...p, rewardedVideoUrl: e.target.value }))}
                placeholder="https://cdn.domain-anda.com/iklan-promo.mp4"
                className="w-full px-3.5 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Kosongkan jika ingin memakai tampilan layar iklan bawaan + slot Google AdSense.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                URL Tautan Klik Sponsor Video (HTTPS — Opsional)
              </label>
              <input
                type="url"
                value={form.rewardedVideoClickUrl}
                onChange={(e) => setForm((p) => ({ ...p, rewardedVideoClickUrl: e.target.value }))}
                placeholder="https://sponsor-anda.com/promo"
                className="w-full px-3.5 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Link tujuan saat pengguna mengklik iklan/tombol CTA di modal video iklan.
              </p>
            </div>
          </div>

          {/* CUSTOM FALLBACK ADS: BANNER & VIDEO (HTML CODE, IMAGE/GIF, CLICKABLE URL) */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <input
              ref={bannerUploadRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadAdImage(f, 'banner');
                e.target.value = '';
              }}
            />
            <input
              ref={posterUploadRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadAdImage(f, 'poster');
                e.target.value = '';
              }}
            />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-foxit-500" />
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    Pengaturan Khusus Iklan Cadangan / Kustom (Jika Iklan AdSense Tidak Muncul)
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pasang iklan Banner Gambar/GIF + URL Klik, atau tempel kode HTML/embed jaringan iklan lain (Adsterra, MGID, PropellerAds, YouTube/iframe, dll.). Kode HTML otomatis berjalan di sandbox aman dengan link klik terbuka di tab baru.
                  </p>
                </div>
              </div>
            </div>

            {/* Banner Mode Selector */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                Mode Tampilan Banner Iklan Pengguna Free
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'auto',
                      title: 'Otomatis (AdSense → Kustom)',
                      desc: 'Coba AdSense dulu; jika tidak muncul/terblokir, otomatis tampilkan Iklan Kustom.',
                    },
                    {
                      id: 'image',
                      title: 'Banner Gambar + URL Klik',
                      desc: 'Langsung tampilkan gambar/GIF banner kustom atau teks promo yang bisa diklik.',
                    },
                    {
                      id: 'html',
                      title: 'Kode HTML / Embed Iklan',
                      desc: 'Langsung jalankan kode HTML/embed iklan kustom di dalam sandbox aman.',
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, customBannerMode: opt.id as CustomAdMode }))}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      form.customBannerMode === opt.id
                        ? 'bg-foxit-500/10 border-foxit-500 text-slate-900 dark:text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <p className="text-xs font-bold">{opt.title}</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {opt.desc}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Reload-Only Alternation Toggle with Shopee Affiliate & AdSense */}
            <div className="p-3.5 rounded-xl bg-gradient-to-r from-orange-50/80 via-white to-emerald-50/60 dark:from-orange-500/10 dark:via-slate-950 dark:to-emerald-500/10 border border-orange-200/80 dark:border-orange-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Bergantian dengan Shopee Affiliate &amp; AdSense Saat Reload Halaman
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      form.rotateCustomBannerOnReload !== false
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    {form.rotateCustomBannerOnReload !== false ? 'Aktif • Per Reload' : 'Nonaktif'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  Jika aktif, iklan kustom ini (Banner Gambar/URL atau Kode HTML) akan tampil bergantian secara adil
                  dengan iklan <strong>Shopee Affiliate</strong> (dan <strong>AdSense</strong> bila sudah aktif) setiap
                  kali halaman di-reload / refresh — tanpa timer auto-refresh sehingga tetap aman kebijakan Google
                  AdSense.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    rotateCustomBannerOnReload: !(p.rotateCustomBannerOnReload !== false),
                  }))
                }
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
                  form.rotateCustomBannerOnReload !== false
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {form.rotateCustomBannerOnReload !== false ? 'Aktif — Klik Matikan' : 'Nonaktif — Klik Aktifkan'}
              </button>
            </div>

            {/* Custom Banner Fields: Image/GIF + Click URL + Text + CTA */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1">
                    <ImageIcon className="w-3.5 h-3.5 text-foxit-500" />
                    <span>Gambar / GIF Banner Iklan Kustom</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => bannerUploadRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg bg-foxit-500 hover:bg-foxit-600 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Upload</span>
                    </button>
                    {form.customBannerImageUrl && (
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, customBannerImageUrl: '' }))}
                        className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 hover:text-red-500"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={form.customBannerImageUrl.startsWith('data:') ? '' : form.customBannerImageUrl}
                  onChange={(e) => setForm((p) => ({ ...p, customBannerImageUrl: e.target.value }))}
                  placeholder={
                    form.customBannerImageUrl.startsWith('data:')
                      ? 'Gambar banner lokal sudah diunggah (ketik URL HTTPS untuk mengganti)'
                      : 'https://domain-anda.com/banner-728x90.png'
                  }
                  className="w-full px-3.5 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1">
                  <Link2 className="w-3.5 h-3.5 text-foxit-500" />
                  <span>URL Tujuan Klik Banner Iklan (HTTPS)</span>
                </label>
                <input
                  type="url"
                  value={form.customBannerClickUrl}
                  onChange={(e) => setForm((p) => ({ ...p, customBannerClickUrl: e.target.value }))}
                  placeholder="https://toko-atau-sponsor-anda.com/promo"
                  className="w-full px-3.5 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Teks Promosi Banner (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={form.customBannerText}
                  onChange={(e) => setForm((p) => ({ ...p, customBannerText: e.target.value }))}
                  placeholder="Contoh: Diskon 50% Hosting & Domain Murah! Klik untuk klaim promo."
                  className="w-full px-3.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Label Tombol Klik (CTA)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={form.customBannerCtaText}
                  onChange={(e) => setForm((p) => ({ ...p, customBannerCtaText: e.target.value }))}
                  placeholder="Lihat Promo"
                  className="w-full px-3.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              {/* Custom Banner HTML Code */}
              <div className="md:col-span-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Kode HTML / Embed Iklan Banner Kustom (Opsional — Adsterra, MGID, Banner HTML, dll.)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        customBannerHtml:
                          '<a href="https://contoh-sponsor.com/promo" target="_blank" rel="noopener noreferrer sponsored" style="display:flex;align-items:center;justify-content:center;gap:10px;width:100%;height:100%;background:linear-gradient(90deg,#f97316,#ea580c);color:#fff;text-decoration:none;font-weight:700;font-size:13px;padding:0 14px;"><span>🔥 Promo Spesial Sponsor — Klik di sini untuk detail penawaran!</span></a>',
                      }))
                    }
                    className="text-[11px] font-semibold text-foxit-600 dark:text-foxit-400 hover:underline inline-flex items-center gap-1"
                  >
                    <Wand2 className="w-3 h-3" />
                    <span>Sisipkan Contoh HTML Banner Klik</span>
                  </button>
                </div>
                <textarea
                  rows={3}
                  maxLength={8000}
                  value={form.customBannerHtml}
                  onChange={(e) => setForm((p) => ({ ...p, customBannerHtml: e.target.value }))}
                  placeholder={'Tempel kode HTML banner klik (<a href="https://..."><img src="..." /></a>) atau skrip/iframe jaringan iklan...'}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              {/* Video Ad Fallback: Poster Image + Custom Video HTML/Embed */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1">
                    <ImageIcon className="w-3.5 h-3.5 text-foxit-500" />
                    <span>Poster / Banner Klik di Modal Video Iklan</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => posterUploadRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-foxit-500 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Upload</span>
                    </button>
                    {form.rewardedVideoPosterUrl && (
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, rewardedVideoPosterUrl: '' }))}
                        className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 hover:text-red-500"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={form.rewardedVideoPosterUrl.startsWith('data:') ? '' : form.rewardedVideoPosterUrl}
                  onChange={(e) => setForm((p) => ({ ...p, rewardedVideoPosterUrl: e.target.value }))}
                  placeholder={
                    form.rewardedVideoPosterUrl.startsWith('data:')
                      ? 'Poster lokal sudah diunggah (ketik URL HTTPS untuk mengganti)'
                      : 'https://domain-anda.com/poster-iklan-16x9.jpg'
                  }
                  className="w-full px-3.5 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <p className="text-[10px] text-slate-500">
                  Tampil di modal unduh PDF jika URL Video MP4 kosong/gagal, dan dapat diklik menuju URL Sponsor.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Kode HTML / Embed Video Iklan Kustom (16:9)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        rewardedVideoCustomHtml:
                          '<a href="https://contoh-sponsor.com/promo" target="_blank" rel="noopener noreferrer sponsored" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;width:100%;height:100%;background:radial-gradient(circle at top,#1e293b,#020617);color:#fff;text-decoration:none;text-align:center;padding:24px;"><span style="font-size:18px;font-weight:800;">Sponsor Resmi PurrPDF</span><span style="font-size:13px;color:#cbd5e1;max-width:360px;">Klik di sini untuk membuka penawaran spesial sponsor kami di tab baru.</span><span style="margin-top:6px;padding:8px 18px;border-radius:10px;background:#f97316;font-weight:700;font-size:12px;">Buka Promo Sekarang →</span></a>',
                      }))
                    }
                    className="text-[11px] font-semibold text-foxit-600 dark:text-foxit-400 hover:underline inline-flex items-center gap-1"
                  >
                    <Wand2 className="w-3 h-3" />
                    <span>Sisipkan Contoh HTML</span>
                  </button>
                </div>
                <textarea
                  rows={3}
                  maxLength={8000}
                  value={form.rewardedVideoCustomHtml}
                  onChange={(e) => setForm((p) => ({ ...p, rewardedVideoCustomHtml: e.target.value }))}
                  placeholder={'Tempel kode HTML iklan 16:9, embed video iframe (YouTube/Vimeo), atau skrip jaringan iklan...'}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Live Banner Preview inside Admin Panel */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  Pratinjau Langsung Banner Iklan Pengguna Free
                </span>
                <div className="flex items-center gap-2">
                  {form.showFreeBannerAd && form.rotateCustomBannerOnReload !== false && (
                    <button
                      type="button"
                      onClick={() => setPreviewReloadTurn((n) => n + 1)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-500/30 hover:border-foxit-500 text-[10px] font-bold text-foxit-600 dark:text-foxit-400 transition-colors"
                      title="Simulasikan pengunjung me-reload halaman untuk melihat giliran iklan berikutnya"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Simulasi Reload (#{previewReloadTurn + 1})</span>
                    </button>
                  )}
                  <span className="text-[10px] text-slate-400">
                    {form.showFreeBannerAd ? 'Tampil untuk Free / Tamu' : 'Banner sedang Nonaktif'}
                  </span>
                </div>
              </div>
              {form.showFreeBannerAd ? (
                <FreeAdBanner
                  seoAds={form}
                  isPremiumAdFree={false}
                  previewVisitIndexOverride={previewReloadTurn}
                  onOpenUpgrade={() => onToast('Tombol ini membuka modal Upgrade Premium.', 'info')}
                />
              ) : (
                <div className="p-4 text-center text-xs text-slate-400 bg-white dark:bg-slate-900">
                  Banner Iklan Akun Free sedang dimatikan. Aktifkan di atas untuk melihat pratinjau.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: FACEBOOK / META, OPENGRAPH & X (TWITTER) */}
      {showSection('meta') && (
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-foxit-500" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                4. Facebook / Meta, OpenGraph &amp; X (Twitter) Cards
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Verifikasi domain Meta Business, Meta Pixel (Facebook Ads), Facebook App ID, dan tampilan kartu pratinjau saat tautan dibagikan ke Facebook, WhatsApp, Instagram, Telegram, LinkedIn, atau X.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Facebook Domain Verification
              </label>
              <input
                type="text"
                value={form.facebookDomainVerification}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    facebookDomainVerification: extractVerificationToken(e.target.value),
                  }))
                }
                placeholder="Kode facebook-domain-verification"
                className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Meta Pixel ID (Facebook Pixel)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={form.metaPixelId}
                onChange={(e) =>
                  setForm((p) => ({ ...p, metaPixelId: e.target.value.replace(/\D/g, '').slice(0, 20) }))
                }
                placeholder="Contoh: 123456789012345"
                className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Facebook / Meta App ID (fb:app_id)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={form.facebookAppId}
                onChange={(e) =>
                  setForm((p) => ({ ...p, facebookAppId: e.target.value.replace(/\D/g, '').slice(0, 25) }))
                }
                placeholder="Opsional (angka)"
                className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  OpenGraph Title (og:title)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={form.ogTitle}
                  onChange={(e) => setForm((p) => ({ ...p, ogTitle: e.target.value }))}
                  placeholder="PurrPDF — Visual PDF Editor Online"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  OpenGraph Description (og:description)
                </label>
                <textarea
                  rows={2}
                  maxLength={320}
                  value={form.ogDescription}
                  onChange={(e) => setForm((p) => ({ ...p, ogDescription: e.target.value }))}
                  placeholder="Deskripsi saat link dibagikan ke Facebook, WhatsApp, dan media sosial..."
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  OpenGraph Image URL (og:image — ideal 1200×630 px HTTPS)
                </label>
                <input
                  type="text"
                  value={form.ogImageUrl}
                  onChange={(e) => setForm((p) => ({ ...p, ogImageUrl: e.target.value }))}
                  placeholder="https://domain-anda.com/og-banner.png"
                  className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Locale (og:locale)
                  </label>
                  <select
                    value={form.ogLocale}
                    onChange={(e) => setForm((p) => ({ ...p, ogLocale: e.target.value }))}
                    className="w-full px-2.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                  >
                    <option value="id_ID">id_ID (Indonesia)</option>
                    <option value="en_US">en_US (English US)</option>
                    <option value="en_GB">en_GB (English UK)</option>
                    <option value="ms_MY">ms_MY (Melayu)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Tipe X Card
                  </label>
                  <select
                    value={form.twitterCard}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, twitterCard: e.target.value as TwitterCardType }))
                    }
                    className="w-full px-2.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                  >
                    <option value="summary_large_image">Gambar Besar</option>
                    <option value="summary">Ringkas</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Akun X (@handle)
                  </label>
                  <input
                    type="text"
                    value={form.twitterHandle}
                    onChange={(e) => setForm((p) => ({ ...p, twitterHandle: e.target.value }))}
                    placeholder="@purrpdf"
                    className="w-full px-2.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            {/* Live Social Share Card Preview */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Pratinjau Kartu Berbagi Facebook / WhatsApp / X
              </p>
              <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <div className="h-36 bg-slate-100 dark:bg-slate-950 flex items-center justify-center overflow-hidden">
                  {form.ogImageUrl.startsWith('https://') || form.ogImageUrl.startsWith('/assets/') ? (
                    <img
                      src={form.ogImageUrl}
                      alt="Pratinjau OpenGraph"
                      className="max-h-full max-w-full object-contain p-3"
                    />
                  ) : (
                    <Globe className="w-10 h-10 text-slate-300" />
                  )}
                </div>
                <div className="p-3 border-t border-slate-100 dark:border-slate-800 space-y-0.5">
                  <p className="text-[10px] uppercase tracking-wide text-slate-400 truncate">
                    {origin.replace(/^https?:\/\//, '')}
                  </p>
                  <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                    {form.ogTitle || form.metaTitle || branding.siteName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                    {form.ogDescription || form.metaDescription}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 5: ANALYTICS & TRACKING PIXEL LAINNYA */}
      {showSection('analytics') && (
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-foxit-500" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                5. Analytics &amp; Tracking Pixel Lainnya
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Hubungkan Google Analytics 4, Google Tag Manager, TikTok Pixel, dan Microsoft Clarity cukup dengan memasukkan ID proyeknya.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                Google Analytics 4 (GA4 / Google Ads)
              </label>
              <input
                type="text"
                value={form.googleAnalyticsId}
                onChange={(e) =>
                  setForm((p) => ({ ...p, googleAnalyticsId: e.target.value.trim().toUpperCase() }))
                }
                placeholder="Contoh: G-XXXXXXXXXX"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500">
                Memuat <code className="font-mono">gtag.js</code> resmi secara otomatis.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                Google Tag Manager (GTM)
              </label>
              <input
                type="text"
                value={form.googleTagManagerId}
                onChange={(e) =>
                  setForm((p) => ({ ...p, googleTagManagerId: e.target.value.trim().toUpperCase() }))
                }
                placeholder="Contoh: GTM-XXXXXXX"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500">
                Kelola berbagai tag pemasaran melalui container GTM Anda.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                TikTok Pixel ID
              </label>
              <input
                type="text"
                value={form.tiktokPixelId}
                onChange={(e) =>
                  setForm((p) => ({ ...p, tiktokPixelId: e.target.value.trim().toUpperCase() }))
                }
                placeholder="Contoh: C1234567890ABCDEFG"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500">
                Melacak kunjungan halaman untuk kampanye TikTok Ads.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1">
                  <Activity className="w-3.5 h-3.5 text-sky-500" />
                  <span>Microsoft Clarity Project ID</span>
                </label>
              </div>
              <input
                type="text"
                value={form.clarityProjectId}
                onChange={(e) => setForm((p) => ({ ...p, clarityProjectId: e.target.value.trim() }))}
                placeholder="Contoh: k9x2abc1de"
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
              <p className="text-[10px] text-slate-500">
                Analisis heatmap &amp; rekaman sesi pengunjung gratis dari Microsoft.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Action Bar */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setForm({ ...DEFAULT_SITE_SEO_ADS })}
          className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Default</span>
        </button>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan SEO & Iklan'}</span>
        </button>
      </div>

      {/* Live Preview Modal for Admin Testing */}
      <RewardedAdDownloadModal
        open={previewVideoModalOpen}
        fileName="Contoh_Dokumen_PurrPDF.pdf"
        seoAds={form}
        previewMode
        onClose={() => setPreviewVideoModalOpen(false)}
        onCompleteDownload={() => {
          setPreviewVideoModalOpen(false);
          onToast('Pratinjau video iklan selesai — unduhan PDF terbuka!', 'success');
        }}
      />
    </form>
  );
};
