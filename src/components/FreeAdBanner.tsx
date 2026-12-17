import React, { useEffect, useRef } from 'react';
import { Crown, ExternalLink, Megaphone } from 'lucide-react';
import type { SiteSeoAdsSettings } from '../types/account';

interface FreeAdBannerProps {
  seoAds: SiteSeoAdsSettings;
  isPremiumAdFree: boolean;
  onOpenUpgrade: () => void;
  compact?: boolean;
}

export const FreeAdBanner: React.FC<FreeAdBannerProps> = ({
  seoAds,
  isPremiumAdFree,
  onOpenUpgrade,
  compact = false,
}) => {
  const pushedRef = useRef(false);

  const hasAdsenseUnit =
    /^ca-pub-\d{10,20}$/.test(seoAds.adsensePublisherId) &&
    /^\d{6,20}$/.test(seoAds.adsenseBannerSlotId);

  const safeSponsorUrl = seoAds.rewardedVideoClickUrl.startsWith('https://')
    ? seoAds.rewardedVideoClickUrl
    : '';

  useEffect(() => {
    if (isPremiumAdFree || !seoAds.showFreeBannerAd || !hasAdsenseUnit || pushedRef.current) {
      return;
    }
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      w.adsbygoogle = w.adsbygoogle || [];
      w.adsbygoogle.push({});
      pushedRef.current = true;
    } catch {
      // AdSense script not ready or blocked by browser extension
    }
  }, [isPremiumAdFree, seoAds.showFreeBannerAd, hasAdsenseUnit]);

  // Completely hidden for Premium/Admin users when FreeAds is enabled, or when banner ads are disabled
  if (isPremiumAdFree || !seoAds.showFreeBannerAd) {
    return null;
  }

  return (
    <div
      className={`no-print shrink-0 border-t border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 ${
        compact ? 'px-3 py-1.5' : 'px-4 py-2.5'
      }`}
      aria-label="Area Iklan Pengguna Free"
    >
      {hasAdsenseUnit ? (
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex-1 w-full min-h-[50px] flex items-center justify-center overflow-hidden rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
            <ins
              className="adsbygoogle block w-full text-center"
              data-ad-client={seoAds.adsensePublisherId}
              data-ad-slot={seoAds.adsenseBannerSlotId}
              data-ad-format="horizontal"
              data-full-width-responsive="true"
            />
          </div>
          {seoAds.premiumAdFreeEnabled && (
            <button
              type="button"
              onClick={onOpenUpgrade}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[11px] font-bold transition-colors"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>Hapus Iklan</span>
            </button>
          )}
        </div>
      ) : (
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 shrink-0">
              <Megaphone className="w-3 h-3 text-foxit-500" />
              Iklan
            </span>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {seoAds.rewardedVideoSponsorName || 'Sponsor'}
              </span>
              {' — '}
              <span>Mode Gratis didukung iklan. Upgrade ke Premium untuk pengalaman 100% bebas iklan (FreeAds).</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {safeSponsorUrl && (
              <a
                href={safeSponsorUrl}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors"
              >
                <span>Kunjungi</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {seoAds.premiumAdFreeEnabled && (
              <button
                type="button"
                onClick={onOpenUpgrade}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold transition-colors"
              >
                <Crown className="w-3 h-3" />
                <span>Bebas Iklan (Premium)</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
