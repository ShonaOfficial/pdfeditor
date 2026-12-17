import React, { useEffect, useRef, useState } from 'react';
import { Crown, ExternalLink, Megaphone } from 'lucide-react';
import type { SiteSeoAdsSettings } from '../types/account';
import { SandboxedAdFrame } from './SandboxedAdFrame';

interface FreeAdBannerProps {
  seoAds: SiteSeoAdsSettings;
  isPremiumAdFree: boolean;
  onOpenUpgrade: () => void;
  compact?: boolean;
}

function isSafeImageSrc(url: string): boolean {
  const v = url.trim();
  if (!v) return false;
  if (v.startsWith('https://')) return true;
  if (v.startsWith('/assets/') && !v.includes('..') && !v.startsWith('//')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(v)) return true;
  return false;
}

export const FreeAdBanner: React.FC<FreeAdBannerProps> = ({
  seoAds,
  isPremiumAdFree,
  onOpenUpgrade,
  compact = false,
}) => {
  const pushedRef = useRef(false);
  const insRef = useRef<HTMLModElement | null>(null);
  const [adsenseUnfilled, setAdsenseUnfilled] = useState(false);

  const hasAdsenseUnit =
    /^ca-pub-\d{10,20}$/.test(seoAds.adsensePublisherId) &&
    /^\d{6,20}$/.test(seoAds.adsenseBannerSlotId);

  const customHtml = (seoAds.customBannerHtml || '').trim();
  const safeBannerImage = isSafeImageSrc(seoAds.customBannerImageUrl || '')
    ? seoAds.customBannerImageUrl.trim()
    : '';
  const safeClickUrl = (seoAds.customBannerClickUrl || '').startsWith('https://')
    ? seoAds.customBannerClickUrl.trim()
    : (seoAds.rewardedVideoClickUrl || '').startsWith('https://')
      ? seoAds.rewardedVideoClickUrl.trim()
      : '';

  const mode = seoAds.customBannerMode || 'auto';
  const tryAdsense = mode === 'auto' && hasAdsenseUnit && !adsenseUnfilled;

  useEffect(() => {
    setAdsenseUnfilled(false);
    pushedRef.current = false;
  }, [seoAds.adsensePublisherId, seoAds.adsenseBannerSlotId, mode]);

  useEffect(() => {
    if (isPremiumAdFree || !seoAds.showFreeBannerAd || !tryAdsense || pushedRef.current) {
      return;
    }
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      w.adsbygoogle = w.adsbygoogle || [];
      w.adsbygoogle.push({});
      pushedRef.current = true;
    } catch {
      setAdsenseUnfilled(true);
      return;
    }

    // Automatically fall back to custom banner/HTML if AdSense is blocked or unfilled
    const checkTimer = window.setTimeout(() => {
      const el = insRef.current;
      if (!el) return;
      const status = el.getAttribute('data-ad-status');
      const rect = el.getBoundingClientRect();
      if (status === 'unfilled' || rect.height < 20) {
        setAdsenseUnfilled(true);
      }
    }, 2600);

    return () => window.clearTimeout(checkTimer);
  }, [isPremiumAdFree, seoAds.showFreeBannerAd, tryAdsense]);

  // Completely hidden for Premium/Admin users when FreeAds is enabled, or when banner ads are disabled
  if (isPremiumAdFree || !seoAds.showFreeBannerAd) {
    return null;
  }

  // Decide which fallback view to render when AdSense is not used or unfilled
  const showCustomHtml =
    !tryAdsense && ((mode === 'html' && Boolean(customHtml)) || (mode === 'auto' && Boolean(customHtml)));
  const showCustomImage =
    !tryAdsense &&
    !showCustomHtml &&
    Boolean(safeBannerImage);

  const ctaLabel = seoAds.customBannerCtaText?.trim() || 'Lihat Promo';
  const bannerText =
    seoAds.customBannerText?.trim() ||
    'Mode Gratis didukung iklan. Upgrade ke Premium untuk pengalaman 100% bebas iklan (FreeAds).';

  const upgradeBtn = seoAds.premiumAdFreeEnabled ? (
    <button
      type="button"
      onClick={onOpenUpgrade}
      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold transition-colors"
    >
      <Crown className="w-3 h-3" />
      <span className="hidden sm:inline">Bebas Iklan (Premium)</span>
      <span className="sm:hidden">FreeAds</span>
    </button>
  ) : null;

  return (
    <div
      className={`no-print shrink-0 border-t border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 ${
        compact ? 'px-3 py-1.5' : 'px-4 py-2.5'
      }`}
      aria-label="Area Iklan Pengguna Free"
    >
      {tryAdsense ? (
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex-1 w-full min-h-[50px] flex items-center justify-center overflow-hidden rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
            <ins
              ref={insRef}
              className="adsbygoogle block w-full text-center"
              data-ad-client={seoAds.adsensePublisherId}
              data-ad-slot={seoAds.adsenseBannerSlotId}
              data-ad-format="horizontal"
              data-full-width-responsive="true"
            />
          </div>
          {upgradeBtn}
        </div>
      ) : showCustomHtml ? (
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <div className="flex-1 min-w-0 rounded-lg overflow-hidden bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
            <SandboxedAdFrame
              html={customHtml}
              title="Iklan Banner Kustom"
              heightClassName={compact ? 'h-[54px]' : 'h-[72px]'}
            />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {safeClickUrl && (
              <a
                href={safeClickUrl}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors"
              >
                <span>{ctaLabel}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {upgradeBtn}
          </div>
        </div>
      ) : showCustomImage ? (
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          {safeClickUrl ? (
            <a
              href={safeClickUrl}
              target="_blank"
              rel="noopener noreferrer sponsored"
              className="flex-1 min-w-0 flex items-center gap-2.5 rounded-lg overflow-hidden bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-foxit-400 px-2 py-1 transition-colors group"
            >
              <img
                src={safeBannerImage}
                alt={seoAds.rewardedVideoSponsorName || 'Banner Iklan'}
                className={`${compact ? 'h-9' : 'h-12'} max-w-[260px] sm:max-w-[420px] w-auto object-contain rounded shrink-0`}
              />
              {seoAds.customBannerText && (
                <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate hidden md:inline">
                  {seoAds.customBannerText}
                </span>
              )}
              <span className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-md bg-foxit-500/10 text-foxit-600 dark:text-foxit-400 text-[11px] font-bold shrink-0 group-hover:bg-foxit-500 group-hover:text-white transition-colors">
                <span>{ctaLabel}</span>
                <ExternalLink className="w-3 h-3" />
              </span>
            </a>
          ) : (
            <div className="flex-1 min-w-0 flex items-center gap-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-2 py-1">
              <img
                src={safeBannerImage}
                alt={seoAds.rewardedVideoSponsorName || 'Banner Iklan'}
                className={`${compact ? 'h-9' : 'h-12'} max-w-[260px] sm:max-w-[420px] w-auto object-contain rounded shrink-0`}
              />
              {seoAds.customBannerText && (
                <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">
                  {seoAds.customBannerText}
                </span>
              )}
            </div>
          )}
          {upgradeBtn}
        </div>
      ) : (
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 shrink-0">
              <Megaphone className="w-3 h-3 text-foxit-500" />
              Iklan
            </span>
            {safeClickUrl ? (
              <a
                href={safeClickUrl}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="text-[11px] text-slate-600 dark:text-slate-300 hover:text-foxit-600 dark:hover:text-foxit-400 truncate transition-colors"
              >
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {seoAds.rewardedVideoSponsorName || 'Sponsor'}
                </span>
                {' — '}
                <span>{bannerText}</span>
              </a>
            ) : (
              <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {seoAds.rewardedVideoSponsorName || 'Sponsor'}
                </span>
                {' — '}
                <span>{bannerText}</span>
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {safeClickUrl && (
              <a
                href={safeClickUrl}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors"
              >
                <span>{ctaLabel}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {upgradeBtn}
          </div>
        </div>
      )}
    </div>
  );
};
