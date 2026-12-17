import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crown, ExternalLink, Megaphone, ShoppingBag } from 'lucide-react';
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
  const [affiliateIndex, setAffiliateIndex] = useState(0);

  const activeAffiliateItems = useMemo(() => {
    if (!seoAds.affiliateAdsEnabled || !Array.isArray(seoAds.affiliateItems)) return [];
    return seoAds.affiliateItems.filter(
      (item) =>
        item.active &&
        (item.placement === 'both' || item.placement === 'banner') &&
        item.affiliateUrl.startsWith('https://'),
    );
  }, [seoAds.affiliateAdsEnabled, seoAds.affiliateItems]);

  // Rotate Shopee Affiliate products smoothly
  useEffect(() => {
    if (activeAffiliateItems.length <= 1) {
      setAffiliateIndex(0);
      return;
    }
    const sec = Math.max(5, Math.min(120, Math.round(seoAds.affiliateRotateSeconds || 12)));
    const timer = window.setInterval(() => {
      setAffiliateIndex((prev) => (prev + 1) % activeAffiliateItems.length);
    }, sec * 1000);
    return () => window.clearInterval(timer);
  }, [activeAffiliateItems.length, seoAds.affiliateRotateSeconds]);

  const currentAffiliate =
    activeAffiliateItems.length > 0
      ? activeAffiliateItems[affiliateIndex % activeAffiliateItems.length]
      : null;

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
  const showAffiliateFirst = Boolean(currentAffiliate && seoAds.affiliatePriorityOverAdsense && mode === 'auto');
  const tryAdsense = !showAffiliateFirst && mode === 'auto' && hasAdsenseUnit && !adsenseUnfilled;

  useEffect(() => {
    setAdsenseUnfilled(false);
    pushedRef.current = false;
  }, [seoAds.adsensePublisherId, seoAds.adsenseBannerSlotId, mode, showAffiliateFirst]);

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

    // Automatically fall back to Shopee Affiliate / Custom Banner if AdSense is blocked or unfilled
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

  const showAffiliateCard =
    Boolean(currentAffiliate) && (showAffiliateFirst || (!tryAdsense && mode === 'auto'));
  const showCustomHtml =
    !tryAdsense &&
    !showAffiliateCard &&
    ((mode === 'html' && Boolean(customHtml)) || (mode === 'auto' && Boolean(customHtml)));
  const showCustomImage =
    !tryAdsense &&
    !showAffiliateCard &&
    !showCustomHtml &&
    Boolean(safeBannerImage);

  const ctaLabel = seoAds.customBannerCtaText?.trim() || 'Beli di Shopee';
  const bannerSponsorTitle = seoAds.rewardedVideoSponsorName?.trim() || 'Promo Pilihan Shopee';
  const bannerText =
    seoAds.customBannerText?.trim() ||
    'Penawaran spesial hari ini — klik untuk cek harga & detail produk di Shopee sekarang!';

  const upgradeBtn = seoAds.premiumAdFreeEnabled ? (
    <button
      type="button"
      onClick={onOpenUpgrade}
      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold transition-colors shadow-xs"
    >
      <Crown className="w-3.5 h-3.5" />
      <span className="hidden sm:inline">Bebas Iklan</span>
      <span className="sm:hidden">FreeAds</span>
    </button>
  ) : null;

  return (
    <div
      className={`no-print shrink-0 border-t border-orange-200/70 dark:border-slate-800 bg-gradient-to-r from-orange-50/70 via-slate-50 to-orange-50/50 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 ${
        compact ? 'px-2 sm:px-3 py-1.5' : 'px-4 py-2.5'
      }`}
      aria-label="Area Iklan Pengguna Free"
    >
      {showAffiliateCard && currentAffiliate ? (
        <div
          key={currentAffiliate.id}
          className="ad-card-enter max-w-6xl mx-auto flex items-center justify-between gap-2"
        >
          <a
            href={currentAffiliate.affiliateUrl}
            target="_blank"
            rel="noopener noreferrer sponsored"
            className="flex-1 min-w-0 flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-orange-50 via-white to-orange-50/50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 border border-orange-200/90 dark:border-orange-500/35 hover:border-[#ee4d2d] px-2 py-1.5 shadow-xs transition-all group"
          >
            {isSafeImageSrc(currentAffiliate.imageUrl) ? (
              <div
                className={`${compact ? 'w-11 h-11' : 'w-12 h-12'} rounded-xl bg-white border border-orange-200/80 p-0.5 shrink-0 flex items-center justify-center shadow-xs overflow-hidden group-hover:scale-105 transition-transform`}
              >
                <img
                  src={currentAffiliate.imageUrl}
                  alt={currentAffiliate.title}
                  className="w-full h-full object-contain rounded-lg"
                />
              </div>
            ) : (
              <div
                className={`${compact ? 'w-11 h-11' : 'w-12 h-12'} rounded-xl bg-gradient-to-br from-[#f97316] to-[#ee4d2d] text-white flex items-center justify-center shrink-0 shadow-xs`}
              >
                <ShoppingBag className="w-5 h-5" />
              </div>
            )}

            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="ad-badge-pulse px-1.5 py-0.5 rounded bg-[#ee4d2d] text-white text-[9px] font-extrabold uppercase tracking-wide shrink-0">
                  {currentAffiliate.badgeText || 'Promo'}
                </span>
                <p className="text-[11px] sm:text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {currentAffiliate.title}
                </p>
              </div>

              <div className="flex items-center gap-1.5 min-w-0">
                {currentAffiliate.priceText && (
                  <span className="text-[11px] font-black text-[#ee4d2d] dark:text-orange-400 shrink-0">
                    {currentAffiliate.priceText}
                  </span>
                )}
                {currentAffiliate.originalPriceText && (
                  <span className="text-[10px] text-slate-400 line-through shrink-0 hidden xs:inline sm:inline">
                    {currentAffiliate.originalPriceText}
                  </span>
                )}
                <p className="text-[10px] sm:text-[11px] text-slate-600 dark:text-slate-300 truncate min-w-0">
                  {currentAffiliate.description?.trim() ||
                    'Promo spesial terbatas — dapatkan langsung di Shopee sekarang!'}
                </p>
                {activeAffiliateItems.length > 1 && (
                  <span className="hidden md:inline text-[10px] text-slate-400 shrink-0 ml-1 tabular-nums">
                    ({(affiliateIndex % activeAffiliateItems.length) + 1}/{activeAffiliateItems.length})
                  </span>
                )}
              </div>
            </div>

            <span className="ad-cta-shine inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-xl bg-gradient-to-r from-[#f97316] to-[#ee4d2d] group-hover:from-[#ea580c] group-hover:to-[#d73d1f] text-white text-[11px] font-extrabold shrink-0 transition-all">
              <span className="whitespace-nowrap">{currentAffiliate.ctaText || 'Beli di Shopee'}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </span>
          </a>
          {upgradeBtn}
        </div>
      ) : tryAdsense ? (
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
        <div className="ad-card-enter max-w-6xl mx-auto flex items-center justify-between gap-2">
          <div className="flex-1 min-w-0 rounded-xl overflow-hidden bg-white dark:bg-slate-950 border border-orange-200/80 dark:border-slate-800 shadow-xs">
            <SandboxedAdFrame
              html={customHtml}
              title="Iklan Banner Kustom"
              heightClassName={compact ? 'h-[62px]' : 'h-[76px]'}
            />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">{upgradeBtn}</div>
        </div>
      ) : showCustomImage ? (
        <div className="ad-card-enter max-w-6xl mx-auto flex items-center justify-between gap-2">
          {safeClickUrl ? (
            <a
              href={safeClickUrl}
              target="_blank"
              rel="noopener noreferrer sponsored"
              className="flex-1 min-w-0 flex items-center gap-2.5 rounded-xl overflow-hidden bg-gradient-to-r from-orange-50 via-white to-orange-50/40 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 border border-orange-200/90 dark:border-orange-500/30 hover:border-[#ee4d2d] px-2 py-1.5 shadow-xs transition-all group"
            >
              <div
                className={`${compact ? 'w-11 h-11' : 'w-12 h-12'} rounded-xl bg-white border border-orange-100 p-0.5 shrink-0 flex items-center justify-center overflow-hidden group-hover:scale-105 transition-transform`}
              >
                <img
                  src={safeBannerImage}
                  alt={bannerSponsorTitle}
                  className="w-full h-full object-contain rounded-lg"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="ad-badge-pulse px-1.5 py-0.5 rounded bg-[#ee4d2d] text-white text-[9px] font-extrabold uppercase tracking-wide shrink-0">
                    Promo
                  </span>
                  <p className="text-[11px] sm:text-xs font-extrabold text-slate-900 dark:text-white truncate">
                    {bannerSponsorTitle}
                  </p>
                </div>
                <p className="text-[10px] sm:text-[11px] text-slate-600 dark:text-slate-300 truncate">
                  {bannerText}
                </p>
              </div>

              <span className="ad-cta-shine inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-xl bg-gradient-to-r from-[#f97316] to-[#ee4d2d] text-white text-[11px] font-extrabold shrink-0 transition-all">
                <span className="whitespace-nowrap">{ctaLabel}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </span>
            </a>
          ) : (
            <div className="flex-1 min-w-0 flex items-center gap-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-2 py-1.5">
              <div
                className={`${compact ? 'w-11 h-11' : 'w-12 h-12'} rounded-xl bg-white border border-slate-100 p-0.5 shrink-0 flex items-center justify-center overflow-hidden`}
              >
                <img
                  src={safeBannerImage}
                  alt={bannerSponsorTitle}
                  className="w-full h-full object-contain rounded-lg"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-[11px] sm:text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {bannerSponsorTitle}
                </p>
                <p className="text-[10px] sm:text-[11px] text-slate-600 dark:text-slate-300 truncate">
                  {bannerText}
                </p>
              </div>
            </div>
          )}
          {upgradeBtn}
        </div>
      ) : (
        <div className="ad-card-enter max-w-6xl mx-auto flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="ad-badge-pulse inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#ee4d2d] text-[10px] font-extrabold uppercase tracking-wide text-white shrink-0">
              <Megaphone className="w-3 h-3" />
              Promo
            </span>
            {safeClickUrl ? (
              <a
                href={safeClickUrl}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="min-w-0 flex-1 group"
              >
                <p className="text-[11px] font-extrabold text-slate-900 dark:text-white group-hover:text-[#ee4d2d] truncate transition-colors">
                  {bannerSponsorTitle}
                </p>
                <p className="text-[10px] text-slate-600 dark:text-slate-300 truncate">{bannerText}</p>
              </a>
            ) : (
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-extrabold text-slate-900 dark:text-white truncate">
                  {bannerSponsorTitle}
                </p>
                <p className="text-[10px] text-slate-600 dark:text-slate-300 truncate">{bannerText}</p>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {safeClickUrl && (
              <a
                href={safeClickUrl}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="ad-cta-shine inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#ee4d2d] text-white text-[11px] font-extrabold transition-all"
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
