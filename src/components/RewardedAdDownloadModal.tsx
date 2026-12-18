import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
  Download,
  ExternalLink,
  Film,
  Lock,
  Play,
  ShoppingBag,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { SiteSeoAdsSettings } from '../types/account';
import { getPageReloadVisitIndex } from '../utils/adReloadVisit';
import { GoogleAdManagerSlot, isValidGamAdUnitPath } from './GoogleAdManagerSlot';
import { SandboxedAdFrame } from './SandboxedAdFrame';

interface RewardedAdDownloadModalProps {
  open: boolean;
  fileName: string;
  seoAds: SiteSeoAdsSettings;
  previewMode?: boolean;
  mode?: 'download' | 'unlock_feature';
  featureLabel?: string;
  unlockDurationText?: string;
  onClose: () => void;
  onCompleteDownload: () => void;
  onOpenUpgrade?: () => void;
}

function isSafeImageSrc(url: string): boolean {
  const v = url.trim();
  if (!v) return false;
  if (v.startsWith('https://')) return true;
  if (v.startsWith('/assets/') && !v.includes('..') && !v.startsWith('//')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(v)) return true;
  return false;
}

export const RewardedAdDownloadModal: React.FC<RewardedAdDownloadModalProps> = ({
  open,
  fileName,
  seoAds,
  previewMode = false,
  mode = 'download',
  featureLabel,
  unlockDurationText,
  onClose,
  onCompleteDownload,
  onOpenUpgrade,
}) => {
  const totalSeconds = Math.max(5, Math.min(120, Math.round(seoAds.rewardedVideoDurationSeconds || 15)));
  const [remaining, setRemaining] = useState<number>(totalSeconds);
  const [started, setStarted] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(true);
  const [tabPaused, setTabPaused] = useState<boolean>(false);
  const [videoFailed, setVideoFailed] = useState<boolean>(false);
  const [adsenseUnfilled, setAdsenseUnfilled] = useState<boolean>(false);
  const [gamUnfilled, setGamUnfilled] = useState<boolean>(false);
  const [affiliateIdx, setAffiliateIdx] = useState<number>(0);
  const [slidePhase, setSlidePhase] = useState<'in' | 'out'>('in');
  const [slideDir, setSlideDir] = useState<'next' | 'prev'>('next');
  const [slideKey, setSlideKey] = useState<number>(0);
  const [adHoverPaused, setAdHoverPaused] = useState<boolean>(false);
  const swapTimerRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const insRef = useRef<HTMLModElement | null>(null);
  const adPushedRef = useRef<boolean>(false);

  const activeModalAffiliates = useMemo(() => {
    if (!seoAds.affiliateAdsEnabled || !Array.isArray(seoAds.affiliateItems)) return [];
    return seoAds.affiliateItems.filter(
      (item) =>
        item.active &&
        (item.placement === 'both' || item.placement === 'video_modal') &&
        item.affiliateUrl.startsWith('https://'),
    );
  }, [seoAds.affiliateAdsEnabled, seoAds.affiliateItems]);

  const currentAffiliate =
    activeModalAffiliates.length > 0
      ? activeModalAffiliates[affiliateIdx % activeModalAffiliates.length]
      : null;

  const safeVideoUrl = (seoAds.rewardedVideoUrl || '').startsWith('https://')
    ? seoAds.rewardedVideoUrl.trim()
    : '';
  const safeClickUrl = (seoAds.rewardedVideoClickUrl || '').startsWith('https://')
    ? seoAds.rewardedVideoClickUrl.trim()
    : (seoAds.customBannerClickUrl || '').startsWith('https://')
      ? seoAds.customBannerClickUrl.trim()
      : '';
  const customVideoHtml = (seoAds.rewardedVideoCustomHtml || '').trim();
  const fallbackBannerHtml = (seoAds.customBannerHtml || '').trim();
  const safePosterImage = isSafeImageSrc(seoAds.rewardedVideoPosterUrl || '')
    ? seoAds.rewardedVideoPosterUrl.trim()
    : isSafeImageSrc(seoAds.customBannerImageUrl || '')
      ? seoAds.customBannerImageUrl.trim()
      : '';
  const hasAdsenseSlot =
    /^ca-pub-\d{10,20}$/.test(seoAds.adsensePublisherId) &&
    /^\d{6,20}$/.test(seoAds.adsenseBannerSlotId);

  const strategy =
    seoAds.adNetworkStrategy || (seoAds.affiliatePriorityOverAdsense ? 'shopee_first' : 'adsense_first');
  const modalPrefersShopee = strategy !== 'adsense_first' || seoAds.affiliatePriorityOverAdsense;
  const rotateCustom = seoAds.rotateCustomBannerOnReload !== false;
  const visitIndex = useMemo(() => getPageReloadVisitIndex(), []);

  const gamModalPath = (seoAds.gamModalAdUnitPath || '').trim();
  const canUseGamModal = Boolean(seoAds.gamEnabled && isValidGamAdUnitPath(gamModalPath) && !gamUnfilled);

  const hasCustomModalAd = Boolean(
    (safeVideoUrl && !videoFailed) || customVideoHtml || safePosterImage || fallbackBannerHtml,
  );

  // Build policy-safe modal pool for reload alternation
  const modalPool: Array<'shopee' | 'gam' | 'custom'> = [];
  if (currentAffiliate) modalPool.push('shopee');
  if (canUseGamModal) modalPool.push('gam');
  if (hasCustomModalAd && rotateCustom) modalPool.push('custom');

  const chosenModalKind =
    modalPool.length > 1 && (rotateCustom || canUseGamModal)
      ? modalPool[visitIndex % modalPool.length]
      : null;

  const preferCustomThisVisit =
    chosenModalKind === 'custom' ||
    (rotateCustom && hasCustomModalAd && Boolean(currentAffiliate) && !canUseGamModal && visitIndex % 2 === 1);
  const tryGamInModal =
    canUseGamModal &&
    (chosenModalKind === 'gam' ||
      (!currentAffiliate && !hasCustomModalAd));

  const showVideoPlayer =
    Boolean(safeVideoUrl && !videoFailed) &&
    !tryGamInModal &&
    (!rotateCustom || !currentAffiliate || preferCustomThisVisit);
  const showAffiliateShowcase =
    !showVideoPlayer &&
    !tryGamInModal &&
    !preferCustomThisVisit &&
    Boolean(currentAffiliate) &&
    (modalPrefersShopee || !customVideoHtml);
  const showCustomVideoHtml =
    !showVideoPlayer && !tryGamInModal && !showAffiliateShowcase && Boolean(customVideoHtml);
  const showPosterBanner =
    !showVideoPlayer && !tryGamInModal && !showAffiliateShowcase && !showCustomVideoHtml && Boolean(safePosterImage);
  // Google AdSense policy compliance: never inject AdSense display units inside gated popup modals
  // when using split_slots, alternate_per_visit, or shopee_first.
  const tryAdsenseInModal =
    strategy === 'adsense_first' &&
    !showVideoPlayer &&
    !tryGamInModal &&
    !showAffiliateShowcase &&
    !showCustomVideoHtml &&
    !showPosterBanner &&
    hasAdsenseSlot &&
    !adsenseUnfilled;
  const showFallbackBannerHtml =
    !showVideoPlayer &&
    !tryGamInModal &&
    !showAffiliateShowcase &&
    !showCustomVideoHtml &&
    !showPosterBanner &&
    !tryAdsenseInModal &&
    Boolean(fallbackBannerHtml);

  const ctaLabel = seoAds.customBannerCtaText?.trim() || 'Kunjungi Sponsor';

  const modalRotateSeconds = Math.max(5, Math.min(12, Math.round(seoAds.affiliateRotateSeconds || 8)));

  const triggerAffiliateSwap = (dir: 'next' | 'prev') => {
    if (activeModalAffiliates.length <= 1) return;
    if (swapTimerRef.current) window.clearTimeout(swapTimerRef.current);
    setSlideDir(dir);
    setSlidePhase('out');
    swapTimerRef.current = window.setTimeout(() => {
      setAffiliateIdx((prev) =>
        dir === 'next'
          ? (prev + 1) % activeModalAffiliates.length
          : (prev - 1 + activeModalAffiliates.length) % activeModalAffiliates.length,
      );
      setSlideKey((k) => k + 1);
      setSlidePhase('in');
    }, 280);
  };

  useEffect(() => {
    return () => {
      if (swapTimerRef.current) window.clearTimeout(swapTimerRef.current);
    };
  }, []);

  // Reset countdown and pick a random active Shopee product each time modal opens
  useEffect(() => {
    if (!open) return;
    setRemaining(totalSeconds);
    setStarted(true);
    setVideoFailed(false);
    setAdsenseUnfilled(false);
    setGamUnfilled(false);
    setTabPaused(false);
    setSlidePhase('in');
    setSlideDir('next');
    setAdHoverPaused(false);
    adPushedRef.current = false;
    if (activeModalAffiliates.length > 1) {
      setAffiliateIdx(Math.floor(Math.random() * activeModalAffiliates.length));
    } else {
      setAffiliateIdx(0);
    }
    setSlideKey((k) => k + 1);
  }, [open, totalSeconds, activeModalAffiliates.length]);

  // Smooth auto-rotate between multiple Shopee Affiliate products inside the download modal
  useEffect(() => {
    if (!open || !showAffiliateShowcase || activeModalAffiliates.length <= 1 || tabPaused || adHoverPaused) {
      return;
    }
    const waitMs = Math.max(2500, modalRotateSeconds * 1000 - 280);
    const holdTimer = window.setTimeout(() => {
      setSlideDir('next');
      setSlidePhase('out');
      swapTimerRef.current = window.setTimeout(() => {
        setAffiliateIdx((prev) => (prev + 1) % activeModalAffiliates.length);
        setSlideKey((k) => k + 1);
        setSlidePhase('in');
      }, 280);
    }, waitMs);

    return () => {
      window.clearTimeout(holdTimer);
      if (swapTimerRef.current) {
        window.clearTimeout(swapTimerRef.current);
        swapTimerRef.current = null;
      }
    };
  }, [open, showAffiliateShowcase, activeModalAffiliates.length, tabPaused, adHoverPaused, modalRotateSeconds, slideKey]);

  // Pause countdown if user switches browser tab
  useEffect(() => {
    if (!open) return;
    const handleVisibility = () => {
      const hidden = document.visibilityState === 'hidden';
      setTabPaused(hidden);
      if (videoRef.current) {
        if (hidden) videoRef.current.pause();
        else void videoRef.current.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [open]);

  // Countdown tick
  useEffect(() => {
    if (!open || !started || tabPaused || remaining <= 0) return;
    const timer = window.setInterval(() => {
      setRemaining((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, started, tabPaused, remaining]);

  // Push optional AdSense slot inside modal and detect unfilled state
  useEffect(() => {
    if (!open || !tryAdsenseInModal || adPushedRef.current) return;
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      w.adsbygoogle = w.adsbygoogle || [];
      w.adsbygoogle.push({});
      adPushedRef.current = true;
    } catch {
      setAdsenseUnfilled(true);
      return;
    }
    const timer = window.setTimeout(() => {
      const el = insRef.current;
      if (!el) return;
      const status = el.getAttribute('data-ad-status');
      const rect = el.getBoundingClientRect();
      if (status === 'unfilled' || rect.height < 20) {
        setAdsenseUnfilled(true);
      }
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [open, tryAdsenseInModal]);

  if (!open) return null;

  const unlocked = remaining === 0;
  const elapsed = totalSeconds - remaining;
  const progressPercent = Math.min(100, Math.round((elapsed / totalSeconds) * 100));

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      if (videoRef.current) videoRef.current.muted = next;
      return next;
    });
  };

  return (
    <div
      className="no-print fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rewarded-ad-title"
    >
      <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-foxit-500/15 text-foxit-600 dark:text-foxit-400 flex items-center justify-center shrink-0">
              {showAffiliateShowcase ? <ShoppingBag className="w-4 h-4" /> : <Film className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h3 id="rewarded-ad-title" className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                {mode === 'unlock_feature'
                  ? `Tonton Iklan untuk Buka Fitur${featureLabel ? `: ${featureLabel}` : ''}`
                  : seoAds.rewardedVideoTitle || 'Tonton Video Iklan untuk Unduh PDF'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {previewMode ? 'Mode Pratinjau Admin — ' : ''}
                {mode === 'unlock_feature' ? (
                  <>
                    Akses gratis selama{' '}
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {unlockDurationText || 'sementara'}
                    </span>
                  </>
                ) : (
                  <>
                    File: <span className="font-medium text-slate-700 dark:text-slate-200">{fileName}</span>
                  </>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
            title={mode === 'unlock_feature' ? 'Tutup' : 'Batalkan unduhan'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Video / Shopee Affiliate / Custom Ad Stage */}
        <div className="p-4 space-y-3 overflow-y-auto">
          <div className="relative w-full min-h-[220px] sm:aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center">
            {/* Top-left Sponsor Badge */}
            <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950/80 backdrop-blur-xs border border-white/15 text-[10px] sm:text-[11px] font-semibold text-white pointer-events-none">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              <span>
                {showAffiliateShowcase && currentAffiliate
                  ? `Iklan • ${currentAffiliate.badgeText || 'Shopee Affiliate'}`
                  : `Iklan • ${seoAds.rewardedVideoSponsorName || 'Sponsor'}`}
              </span>
            </div>

            {/* Top-right Countdown Badge */}
            <div
              className={`absolute top-2.5 right-2.5 z-20 px-2.5 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold backdrop-blur-xs border pointer-events-none ${
                unlocked
                  ? 'bg-emerald-500/95 text-white border-emerald-400/50'
                  : 'bg-slate-950/85 text-amber-300 border-white/15'
              }`}
            >
              {unlocked
                ? 'Iklan Selesai ✓'
                : tabPaused
                  ? `Dijeda (${remaining} dtk)`
                  : `Sisa ${remaining} detik`}
            </div>

            {showVideoPlayer ? (
              <>
                <video
                  ref={videoRef}
                  src={safeVideoUrl}
                  autoPlay
                  playsInline
                  muted={muted}
                  loop
                  onError={() => setVideoFailed(true)}
                  className="w-full h-full object-contain bg-black"
                />
                {safeClickUrl && (
                  <a
                    href={safeClickUrl}
                    target="_blank"
                    rel="noopener noreferrer sponsored"
                    className="absolute bottom-3 left-3 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-bold shadow-lg transition-colors"
                  >
                    <span>{ctaLabel}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={toggleMute}
                  className="absolute bottom-3 right-3 z-20 p-2 rounded-lg bg-slate-950/75 hover:bg-slate-900 text-white border border-white/15"
                  title={muted ? 'Nyalakan suara' : 'Bisukan suara'}
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </>
            ) : showAffiliateShowcase && currentAffiliate ? (
              <div
                className="w-full h-full bg-gradient-to-br from-[#b91c1c] via-[#ee4d2d] to-[#f97316] relative overflow-hidden"
                onMouseEnter={() => setAdHoverPaused(true)}
                onMouseLeave={() => setAdHoverPaused(false)}
                onTouchStart={() => setAdHoverPaused(true)}
                onTouchEnd={() => setAdHoverPaused(false)}
              >
                <div
                  key={`${currentAffiliate.id}-${slideKey}`}
                  className={`${
                    slidePhase === 'out'
                      ? slideDir === 'next'
                        ? 'ad-modal-out-next'
                        : 'ad-modal-out-prev'
                      : slideDir === 'next'
                        ? 'ad-modal-in-next'
                        : 'ad-modal-in-prev'
                  } w-full h-full p-4 pt-12 pb-5 flex flex-col sm:flex-row items-center justify-center gap-4`}
                >
                  {isSafeImageSrc(currentAffiliate.imageUrl) ? (
                    <a
                      href={currentAffiliate.affiliateUrl}
                      target="_blank"
                      rel="noopener noreferrer sponsored"
                      className="ad-img-float w-36 h-36 sm:w-44 sm:h-44 rounded-2xl bg-white p-2 shadow-xl flex items-center justify-center shrink-0 hover:scale-[1.03] transition-transform"
                    >
                      <img
                        src={currentAffiliate.imageUrl}
                        alt={currentAffiliate.title}
                        className="w-full h-full object-contain rounded-lg"
                      />
                    </a>
                  ) : (
                    <div className="ad-img-float w-32 h-32 rounded-2xl bg-white/15 border border-white/25 text-white flex items-center justify-center shrink-0">
                      <ShoppingBag className="w-12 h-12" />
                    </div>
                  )}

                  <div className="flex-1 min-w-0 text-center sm:text-left space-y-1.5">
                    <span className="ad-badge-pulse inline-block px-2 py-0.5 rounded-md bg-white/20 border border-white/30 text-[10px] font-extrabold uppercase tracking-wider text-white">
                      {currentAffiliate.badgeText || 'Promo Shopee'}
                    </span>
                    <h4 className="text-sm sm:text-base font-black text-white leading-snug line-clamp-2">
                      {currentAffiliate.title}
                    </h4>
                    <p className="text-[11px] sm:text-xs text-orange-100 leading-relaxed line-clamp-2">
                      {currentAffiliate.description?.trim() ||
                        'Penawaran spesial hari ini — dapatkan produk pilihan langsung di Shopee sekarang!'}
                    </p>
                    {(currentAffiliate.priceText || currentAffiliate.originalPriceText) && (
                      <div className="flex items-baseline justify-center sm:justify-start gap-2 flex-wrap pt-0.5">
                        {currentAffiliate.priceText && (
                          <span className="text-lg sm:text-xl font-black text-amber-200 drop-shadow-xs">
                            {currentAffiliate.priceText}
                          </span>
                        )}
                        {currentAffiliate.originalPriceText && (
                          <span className="text-xs text-orange-100/80 line-through">
                            {currentAffiliate.originalPriceText}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="pt-1 flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                      <a
                        href={currentAffiliate.affiliateUrl}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className="ad-cta-shine inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-orange-50 text-[#ee4d2d] text-xs font-extrabold shadow-lg transition-colors"
                      >
                        <span>{currentAffiliate.ctaText || 'Beli di Shopee'}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      {activeModalAffiliates.length > 1 && (
                        <div className="inline-flex items-center gap-1 bg-black/25 rounded-lg p-0.5">
                          <button
                            type="button"
                            onClick={() => triggerAffiliateSwap('prev')}
                            className="p-1.5 rounded-md hover:bg-white/20 text-white"
                            title="Produk sebelumnya"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-[10px] font-mono text-white/90 px-1 tabular-nums">
                            {(affiliateIdx % activeModalAffiliates.length) + 1}/{activeModalAffiliates.length}
                          </span>
                          <button
                            type="button"
                            onClick={() => triggerAffiliateSwap('next')}
                            className="p-1.5 rounded-md hover:bg-white/20 text-white"
                            title="Produk berikutnya"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Subtle hairline showing next-product rotation cadence */}
                {activeModalAffiliates.length > 1 && (
                  <span
                    key={`mbar-${slideKey}`}
                    aria-hidden="true"
                    className="ad-rotate-progress absolute bottom-0 left-0 right-0 h-[3px] bg-amber-300/90 pointer-events-none"
                    style={{
                      animationDuration: `${modalRotateSeconds}s`,
                      animationPlayState:
                        tabPaused || adHoverPaused || slidePhase === 'out' ? 'paused' : 'running',
                    }}
                  />
                )}
              </div>
            ) : showCustomVideoHtml ? (
              <div className="ad-card-enter w-full h-full min-h-[220px] relative">
                <SandboxedAdFrame
                  html={customVideoHtml}
                  title="Iklan Video / HTML Kustom"
                  heightClassName="h-full min-h-[220px]"
                  darkBg
                />
              </div>
            ) : showPosterBanner ? (
              <div className="ad-card-enter w-full h-full bg-gradient-to-br from-[#b91c1c] via-[#ee4d2d] to-[#f97316] p-4 pt-12 pb-5 flex flex-col sm:flex-row items-center justify-center gap-4">
                <a
                  href={safeClickUrl || '#'}
                  target={safeClickUrl ? '_blank' : undefined}
                  rel={safeClickUrl ? 'noopener noreferrer sponsored' : undefined}
                  onClick={(e) => {
                    if (!safeClickUrl) e.preventDefault();
                  }}
                  className="ad-img-float w-36 h-36 sm:w-44 sm:h-44 rounded-2xl bg-white p-2 shadow-xl flex items-center justify-center overflow-hidden shrink-0"
                >
                  <img
                    src={safePosterImage}
                    alt={seoAds.rewardedVideoSponsorName || 'Banner Iklan'}
                    className="w-full h-full object-contain rounded-lg"
                  />
                </a>
                <div className="text-center sm:text-left space-y-2 flex-1 min-w-0">
                  <span className="ad-badge-pulse inline-block px-2 py-0.5 rounded-md bg-white/20 border border-white/30 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    Promo Pilihan
                  </span>
                  <p className="text-sm sm:text-base font-black text-white leading-snug line-clamp-2">
                    {seoAds.rewardedVideoSponsorName || 'Promo Spesial Shopee'}
                  </p>
                  <p className="text-[11px] sm:text-xs text-orange-100 line-clamp-3 leading-relaxed">
                    {seoAds.customBannerText?.trim() ||
                      'Penawaran spesial pilihan hari ini — klik tombol di bawah untuk lihat detail & harga terbaik!'}
                  </p>
                  {safeClickUrl && (
                    <a
                      href={safeClickUrl}
                      target="_blank"
                      rel="noopener noreferrer sponsored"
                      className="ad-cta-shine inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-orange-50 text-[#ee4d2d] text-xs font-extrabold shadow-lg transition-colors"
                    >
                      <span>{ctaLabel}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            ) : tryGamInModal ? (
              <div className="w-full h-full flex flex-col items-center justify-center p-5 pt-12 text-center bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900">
                <div className="w-full max-w-md min-h-[220px] flex items-center justify-center rounded-xl bg-white/5 border border-white/10 p-2">
                  <GoogleAdManagerSlot
                    adUnitPath={gamModalPath}
                    placement="modal"
                    onUnfilled={() => setGamUnfilled(true)}
                  />
                </div>
              </div>
            ) : tryAdsenseInModal ? (
              <div className="w-full h-full flex flex-col items-center justify-center p-5 text-center bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900">
                <div className="w-full max-w-md min-h-[140px] flex items-center justify-center rounded-xl bg-white/5 border border-white/10 p-2">
                  <ins
                    ref={insRef}
                    className="adsbygoogle block w-full"
                    data-ad-client={seoAds.adsensePublisherId}
                    data-ad-slot={seoAds.adsenseBannerSlotId}
                    data-ad-format="auto"
                    data-full-width-responsive="true"
                  />
                </div>
                {safeClickUrl && (
                  <a
                    href={safeClickUrl}
                    target="_blank"
                    rel="noopener noreferrer sponsored"
                    className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/15 transition-colors"
                  >
                    <span>{ctaLabel}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            ) : showFallbackBannerHtml ? (
              <div className="w-full h-full min-h-[220px] relative">
                <SandboxedAdFrame
                  html={fallbackBannerHtml}
                  title="Iklan Fallback HTML"
                  heightClassName="h-full min-h-[220px]"
                  darkBg
                />
                {safeClickUrl && (
                  <a
                    href={safeClickUrl}
                    target="_blank"
                    rel="noopener noreferrer sponsored"
                    className="absolute bottom-3 left-3 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-foxit-500/95 hover:bg-foxit-600 text-white text-xs font-bold shadow-lg transition-colors"
                  >
                    <span>{ctaLabel}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-5 text-center relative bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900">
                <div className="w-14 h-14 rounded-2xl bg-foxit-500/20 border border-foxit-400/30 text-foxit-400 flex items-center justify-center mb-3">
                  {unlocked ? (
                    <CheckCircle2 className="w-7 h-7 text-emerald-400" />
                  ) : (
                    <Play className="w-7 h-7 fill-current" />
                  )}
                </div>

                <p className="text-sm sm:text-base font-bold text-white max-w-md">
                  {unlocked
                    ? mode === 'unlock_feature'
                      ? `Terima kasih! Fitur "${featureLabel || 'Premium'}" siap dibuka.`
                      : 'Terima kasih! File PDF Anda siap diunduh.'
                    : seoAds.rewardedVideoSponsorName || 'Sponsor PurrPDF'}
                </p>
                <p className="text-xs text-slate-300 mt-1 max-w-sm">
                  {unlocked
                    ? mode === 'unlock_feature'
                      ? `Klik tombol di bawah untuk mengaktifkan fitur selama ${unlockDurationText || 'durasi promo'}.`
                      : 'Klik tombol Unduh PDF Sekarang di bawah untuk menyimpan dokumen ke perangkat Anda.'
                    : seoAds.customBannerText ||
                      'Iklan singkat ini membantu kami menjaga editor PDF tetap gratis untuk semua pengguna.'}
                </p>

                {safeClickUrl && (
                  <a
                    href={safeClickUrl}
                    target="_blank"
                    rel="noopener noreferrer sponsored"
                    className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-bold shadow-md transition-colors"
                  >
                    <span>{ctaLabel}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}

            {/* Bottom Progress Bar */}
            <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-black/25 z-20 pointer-events-none">
              <div
                className={`h-full transition-all duration-500 ${
                  unlocked ? 'bg-emerald-400' : 'bg-amber-300'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Status Message */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs px-1">
            <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              {unlocked ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    {mode === 'unlock_feature'
                      ? `Fitur "${featureLabel || 'Premium'}" telah terbuka (${unlockDurationText || 'aktif'})!`
                      : 'Unduhan PDF telah terbuka!'}
                  </span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>
                    {mode === 'unlock_feature' ? (
                      <>
                        Tetap di halaman ini selama <strong>{remaining} detik</strong> lagi untuk membuka fitur.
                      </>
                    ) : (
                      <>
                        Tetap di halaman ini selama <strong>{remaining} detik</strong> lagi untuk membuka unduhan.
                      </>
                    )}
                  </span>
                </>
              )}
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              {progressPercent}%
            </span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
          {seoAds.premiumAdFreeEnabled && onOpenUpgrade ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenUpgrade();
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>Upgrade Premium (Bebas Iklan)</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Batal
            </button>
          )}

          <button
            type="button"
            disabled={!unlocked}
            onClick={() => {
              if (!unlocked) return;
              onCompleteDownload();
            }}
            className="px-4 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            {unlocked ? (
              mode === 'unlock_feature' ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Download className="w-4 h-4" />
              )
            ) : (
              <Lock className="w-3.5 h-3.5" />
            )}
            <span>
              {unlocked
                ? previewMode
                  ? 'Selesai Pratinjau'
                  : mode === 'unlock_feature'
                    ? `Buka Fitur (${unlockDurationText || 'Aktif'})`
                    : 'Unduh PDF Sekarang'
                : `Tunggu ${remaining} Detik...`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
