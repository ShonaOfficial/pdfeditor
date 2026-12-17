import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crown, ExternalLink, Megaphone, ShoppingBag } from 'lucide-react';
import type { SiteSeoAdsSettings } from '../types/account';
import { SandboxedAdFrame } from './SandboxedAdFrame';

interface FreeAdBannerProps {
  seoAds: SiteSeoAdsSettings;
  isPremiumAdFree: boolean;
  onOpenUpgrade: () => void;
  compact?: boolean;
  replayTrigger?: number;
}

function isSafeImageSrc(url: string): boolean {
  const v = url.trim();
  if (!v) return false;
  if (v.startsWith('https://')) return true;
  if (v.startsWith('/assets/') && !v.includes('..') && !v.startsWith('//')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(v)) return true;
  return false;
}

const BANNER_EXIT_MS = 310;

// Computed once per page load so AdSense is NEVER swapped or refreshed mid-visit by timers/re-renders
let cachedVisitParity: 0 | 1 | null = null;
function getPageVisitAdParity(): 0 | 1 {
  if (cachedVisitParity !== null) return cachedVisitParity;
  try {
    const key = 'purrpdf_ad_visit_counter';
    const prev = Number(window.sessionStorage.getItem(key) || '0');
    const next = Number.isFinite(prev) ? prev + 1 : 1;
    window.sessionStorage.setItem(key, String(next));
    cachedVisitParity = (next % 2) as 0 | 1;
  } catch {
    cachedVisitParity = 0;
  }
  return cachedVisitParity;
}

export const FreeAdBanner: React.FC<FreeAdBannerProps> = ({
  seoAds,
  isPremiumAdFree,
  onOpenUpgrade,
  compact = false,
  replayTrigger = 0,
}) => {
  const pushedRef = useRef(false);
  const insRef = useRef<HTMLModElement | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const [adsenseUnfilled, setAdsenseUnfilled] = useState(false);
  const [affiliateIndex, setAffiliateIndex] = useState(0);
  const [transitionPhase, setTransitionPhase] = useState<'in' | 'out'>('in');
  const [cycleKey, setCycleKey] = useState(0);
  const [hoverPaused, setHoverPaused] = useState(false);

  const activeAffiliateItems = useMemo(() => {
    if (!seoAds.affiliateAdsEnabled || !Array.isArray(seoAds.affiliateItems)) return [];
    return seoAds.affiliateItems.filter(
      (item) =>
        item.active &&
        (item.placement === 'both' || item.placement === 'banner') &&
        item.affiliateUrl.startsWith('https://'),
    );
  }, [seoAds.affiliateAdsEnabled, seoAds.affiliateItems]);

  const rotateSeconds = Math.max(5, Math.min(120, Math.round(seoAds.affiliateRotateSeconds || 12)));

  // Cleanup exit timer on unmount
  useEffect(() => {
    return () => {
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    };
  }, []);

  // Reset index when active items change length
  useEffect(() => {
    if (activeAffiliateItems.length <= 1) {
      setAffiliateIndex(0);
      setTransitionPhase('in');
    }
  }, [activeAffiliateItems.length]);

  // Two-phase smooth Exit -> Switch -> Enter auto-rotation
  useEffect(() => {
    if (activeAffiliateItems.length <= 1 || hoverPaused) return;
    const waitMs = Math.max(1200, rotateSeconds * 1000 - BANNER_EXIT_MS);
    const holdTimer = window.setTimeout(() => {
      setTransitionPhase('out');
      exitTimerRef.current = window.setTimeout(() => {
        setAffiliateIndex((prev) => (prev + 1) % activeAffiliateItems.length);
        setCycleKey((k) => k + 1);
        setTransitionPhase('in');
      }, BANNER_EXIT_MS);
    }, waitMs);

    return () => {
      window.clearTimeout(holdTimer);
      if (exitTimerRef.current) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, [activeAffiliateItems.length, rotateSeconds, hoverPaused, cycleKey]);

  // Allow Admin Preview "Uji Animasi" button to replay the full Exit -> Enter swap on demand
  useEffect(() => {
    if (!replayTrigger) return;
    if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    setTransitionPhase('out');
    exitTimerRef.current = window.setTimeout(() => {
      if (activeAffiliateItems.length > 1) {
        setAffiliateIndex((prev) => (prev + 1) % activeAffiliateItems.length);
      }
      setCycleKey((k) => k + 1);
      setTransitionPhase('in');
    }, BANNER_EXIT_MS);
  }, [replayTrigger, activeAffiliateItems.length]);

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
  const strategy =
    seoAds.adNetworkStrategy || (seoAds.affiliatePriorityOverAdsense ? 'shopee_first' : 'adsense_first');
  const visitParity = useMemo(() => getPageVisitAdParity(), []);

  // AdSense-safe strategy resolution (never auto-refreshes an AdSense unit with a timer):
  // - split_slots: Banner uses AdSense (falls back to Shopee if AdSense not approved/unfilled); Modal uses Shopee.
  // - alternate_per_visit: Odd page visits show AdSense (with Shopee fallback), even page visits show Shopee.
  // - shopee_first: Banner prioritizes Shopee Affiliate catalog.
  // - adsense_first: Banner prioritizes AdSense, falls back to Shopee only if unfilled/blocked.
  const bannerPrefersShopee =
    strategy === 'shopee_first' || (strategy === 'alternate_per_visit' && visitParity === 0);

  const showAffiliateFirst = Boolean(currentAffiliate && bannerPrefersShopee);
  const tryAdsense = !showAffiliateFirst && mode === 'auto' && hasAdsenseUnit && !adsenseUnfilled;

  useEffect(() => {
    setAdsenseUnfilled(false);
    pushedRef.current = false;
  }, [seoAds.adsensePublisherId, seoAds.adsenseBannerSlotId, mode, showAffiliateFirst, strategy]);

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
      title="Upgrade ke Premium (Bebas Iklan)"
      className="absolute -top-2 right-2 sm:right-3 z-20 inline-flex items-center gap-0.5 px-1.5 py-[2px] rounded-full bg-amber-500 hover:bg-amber-600 text-white text-[9px] font-bold leading-none shadow-sm border border-white dark:border-slate-900 transition-colors"
    >
      <Crown className="w-2.5 h-2.5 shrink-0" />
      <span className="hidden sm:inline">Bebas Iklan</span>
      <span className="sm:hidden">FreeAds</span>
    </button>
  ) : null;

  return (
    <div
      className={`no-print relative shrink-0 border-t border-orange-200/70 dark:border-slate-800 bg-gradient-to-r from-orange-50/70 via-slate-50 to-orange-50/50 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 ${
        compact ? 'px-2 sm:px-3 pt-2 pb-1.5' : 'px-4 pt-2.5 pb-2.5'
      }`}
      aria-label="Area Iklan Pengguna Free"
    >
      <div className="relative max-w-6xl mx-auto">
        {upgradeBtn}

        {showAffiliateCard && currentAffiliate ? (
          <div
            className="w-full overflow-hidden rounded-xl"
            onMouseEnter={() => setHoverPaused(true)}
            onMouseLeave={() => setHoverPaused(false)}
            onTouchStart={() => setHoverPaused(true)}
            onTouchEnd={() => setHoverPaused(false)}
          >
            <div
              key={`${currentAffiliate.id}-${cycleKey}`}
              className={`${transitionPhase === 'out' ? 'ad-swap-out' : 'ad-swap-in'} w-full relative`}
            >
              <a
                href={currentAffiliate.affiliateUrl}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="relative w-full min-w-0 flex items-center gap-2 rounded-xl overflow-hidden bg-gradient-to-r from-orange-50 via-white to-orange-50/50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 border border-orange-200/90 dark:border-orange-500/35 hover:border-[#ee4d2d] px-2 py-1.5 shadow-xs transition-all group"
              >
                {isSafeImageSrc(currentAffiliate.imageUrl) ? (
                  <div
                    className={`ad-thumb-pop ${compact ? 'w-10 h-10' : 'w-12 h-12'} rounded-lg bg-white border border-orange-200/80 p-0.5 shrink-0 flex items-center justify-center shadow-xs overflow-hidden group-hover:scale-105 transition-transform`}
                  >
                    <img
                      src={currentAffiliate.imageUrl}
                      alt={currentAffiliate.title}
                      className="w-full h-full object-contain rounded"
                    />
                  </div>
                ) : (
                  <div
                    className={`ad-thumb-pop ${compact ? 'w-10 h-10' : 'w-12 h-12'} rounded-lg bg-gradient-to-br from-[#f97316] to-[#ee4d2d] text-white flex items-center justify-center shrink-0 shadow-xs`}
                  >
                    <ShoppingBag className="w-4 h-4" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="ad-badge-pulse px-1 py-[1px] rounded bg-[#ee4d2d] text-white text-[8px] leading-tight font-extrabold uppercase tracking-tight shrink-0">
                      {currentAffiliate.badgeText || 'Promo'}
                    </span>
                    <p className="text-[11px] sm:text-xs font-extrabold text-slate-900 dark:text-white truncate">
                      {currentAffiliate.title}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 min-w-0">
                    {currentAffiliate.priceText && (
                      <span className="px-1.5 py-[1px] rounded bg-orange-100/95 dark:bg-orange-500/20 text-[10.5px] sm:text-[11px] font-black text-[#ee4d2d] dark:text-orange-300 shrink-0 tabular-nums">
                        {currentAffiliate.priceText}
                      </span>
                    )}
                    {currentAffiliate.originalPriceText && (
                      <span className="text-[9.5px] text-slate-400 line-through shrink-0 hidden sm:inline tabular-nums">
                        {currentAffiliate.originalPriceText}
                      </span>
                    )}
                    <p className="text-[10px] sm:text-[11px] text-slate-600 dark:text-slate-300 truncate min-w-0">
                      {(() => {
                        const rawDesc =
                          currentAffiliate.description?.trim() ||
                          'Promo spesial terbatas — dapatkan langsung di Shopee sekarang!';
                        if (!currentAffiliate.priceText) return rawDesc;
                        const stripped = rawDesc
                          .replace(/^harga\s+spesial\s+rp\.?\s*[\d.,]+\s*[•\-–—|:]?\s*/i, '')
                          .trim();
                        return stripped || rawDesc;
                      })()}
                    </p>
                    {activeAffiliateItems.length > 1 && (
                      <span className="hidden md:inline text-[10px] text-slate-400 shrink-0 ml-1 tabular-nums">
                        ({(affiliateIndex % activeAffiliateItems.length) + 1}/{activeAffiliateItems.length})
                      </span>
                    )}
                  </div>
                </div>

                <span className="ad-cta-shine inline-flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#f97316] to-[#ee4d2d] group-hover:from-[#ea580c] group-hover:to-[#d73d1f] text-white text-[10px] sm:text-[11px] font-extrabold shrink-0 transition-all">
                  <span className="whitespace-nowrap">{currentAffiliate.ctaText || 'Beli di Shopee'}</span>
                  <ExternalLink className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                </span>

                {/* Subtle hairline rotation timer bar when rotating across multiple products */}
                {activeAffiliateItems.length > 1 && (
                  <span
                    key={`bar-${cycleKey}`}
                    aria-hidden="true"
                    className="ad-rotate-progress absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[#f97316] via-[#ee4d2d] to-amber-400 pointer-events-none"
                    style={{
                      animationDuration: `${rotateSeconds}s`,
                      animationPlayState: hoverPaused || transitionPhase === 'out' ? 'paused' : 'running',
                    }}
                  />
                )}
              </a>
            </div>
          </div>
        ) : tryAdsense ? (
          <div className="w-full pt-2.5">
            <div className="w-full min-h-[54px] flex items-center justify-center overflow-hidden rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
              <ins
                ref={insRef}
                className="adsbygoogle block w-full text-center"
                data-ad-client={seoAds.adsensePublisherId}
                data-ad-slot={seoAds.adsenseBannerSlotId}
                data-ad-format="horizontal"
                data-full-width-responsive="true"
              />
            </div>
          </div>
        ) : showCustomHtml ? (
          <div className="ad-card-enter w-full rounded-xl overflow-hidden bg-white dark:bg-slate-950 border border-orange-200/80 dark:border-slate-800 shadow-xs">
            <SandboxedAdFrame
              html={customHtml}
              title="Iklan Banner Kustom"
              heightClassName={compact ? 'h-[60px]' : 'h-[74px]'}
            />
          </div>
        ) : showCustomImage ? (
          <div className="ad-card-enter w-full">
            {safeClickUrl ? (
              <a
                href={safeClickUrl}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="w-full min-w-0 flex items-center gap-2 rounded-xl overflow-hidden bg-gradient-to-r from-orange-50 via-white to-orange-50/40 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 border border-orange-200/90 dark:border-orange-500/30 hover:border-[#ee4d2d] px-2 py-1.5 shadow-xs transition-all group"
              >
                <div
                  className={`${compact ? 'w-10 h-10' : 'w-12 h-12'} rounded-lg bg-white border border-orange-100 p-0.5 shrink-0 flex items-center justify-center overflow-hidden group-hover:scale-105 transition-transform`}
                >
                  <img
                    src={safeBannerImage}
                    alt={bannerSponsorTitle}
                    className="w-full h-full object-contain rounded"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="ad-badge-pulse px-1 py-[1px] rounded bg-[#ee4d2d] text-white text-[8px] leading-tight font-extrabold uppercase tracking-tight shrink-0">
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

                <span className="ad-cta-shine inline-flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#f97316] to-[#ee4d2d] text-white text-[10px] sm:text-[11px] font-extrabold shrink-0 transition-all">
                  <span className="whitespace-nowrap">{ctaLabel}</span>
                  <ExternalLink className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                </span>
              </a>
            ) : (
              <div className="w-full min-w-0 flex items-center gap-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-2 py-1.5">
                <div
                  className={`${compact ? 'w-10 h-10' : 'w-12 h-12'} rounded-lg bg-white border border-slate-100 p-0.5 shrink-0 flex items-center justify-center overflow-hidden`}
                >
                  <img
                    src={safeBannerImage}
                    alt={bannerSponsorTitle}
                    className="w-full h-full object-contain rounded"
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
          </div>
        ) : (
          <div className="ad-card-enter w-full flex items-center justify-between gap-2 text-xs rounded-xl bg-white/80 dark:bg-slate-950/70 border border-orange-200/70 dark:border-slate-800 px-2.5 py-1.5">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="ad-badge-pulse inline-flex items-center gap-0.5 px-1 py-[1px] rounded bg-[#ee4d2d] text-[8px] leading-tight font-extrabold uppercase tracking-tight text-white shrink-0">
                <Megaphone className="w-2.5 h-2.5" />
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
            {safeClickUrl && (
              <a
                href={safeClickUrl}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="ad-cta-shine inline-flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#f97316] to-[#ee4d2d] text-white text-[10px] sm:text-[11px] font-extrabold shrink-0 transition-all"
              >
                <span>{ctaLabel}</span>
                <ExternalLink className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
