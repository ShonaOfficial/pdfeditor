import React, { useEffect, useId, useRef } from 'react';
import type { GamBannerSizePreset } from '../types/account';

interface GptSizeMappingBuilder {
  addSize: (viewportSize: [number, number], slotSize: Array<[number, number]>) => GptSizeMappingBuilder;
  build: () => unknown;
}

interface GptSlot {
  addService: (service: unknown) => GptSlot;
  defineSizeMapping: (mapping: unknown) => GptSlot;
  getSlotElementId?: () => string;
}

interface GptPubAdsService {
  enableSingleRequest: () => void;
  collapseEmptyDivs: () => void;
  addEventListener: (
    eventType: string,
    listener: (event: { slot: GptSlot; isEmpty: boolean }) => void,
  ) => void;
  removeEventListener?: (
    eventType: string,
    listener: (event: { slot: GptSlot; isEmpty: boolean }) => void,
  ) => void;
}

interface GoogleTagApi {
  cmd: Array<() => void>;
  apiReady?: boolean;
  defineSlot: (
    adUnitPath: string,
    sizes: Array<[number, number]>,
    optDiv: string,
  ) => GptSlot | null;
  sizeMapping: () => GptSizeMappingBuilder;
  pubads: () => GptPubAdsService;
  enableServices: () => void;
  display: (divOrSlot: string) => void;
  destroySlots: (slots?: GptSlot[]) => boolean;
}

declare global {
  interface Window {
    googletag?: GoogleTagApi;
    __purrGptInitialized?: boolean;
  }
}

function ensureGptScriptLoaded(): void {
  if (typeof document === 'undefined') return;
  const src = 'https://securepubads.g.doubleclick.net/tag/js/gpt.js';
  if (document.getElementById('purrpdf-gpt-js')) return;
  const exists = Array.from(document.head.querySelectorAll('script')).some((s) =>
    s.src.includes('securepubads.g.doubleclick.net/tag/js/gpt.js'),
  );
  if (!exists) {
    const script = document.createElement('script');
    script.id = 'purrpdf-gpt-js';
    script.async = true;
    script.src = src;
    script.crossOrigin = 'anonymous';
    document.head.appendChild(script);
  }
}

export function isValidGamAdUnitPath(path: string | undefined | null): boolean {
  const clean = (path || '').trim();
  return /^\/[a-zA-Z0-9_.\-/]{2,150}$/.test(clean) && !clean.includes('..') && !clean.includes('//');
}

interface GoogleAdManagerSlotProps {
  adUnitPath: string;
  placement: 'banner' | 'modal';
  sizePreset?: GamBannerSizePreset;
  onUnfilled?: () => void;
  className?: string;
}

export const GoogleAdManagerSlot: React.FC<GoogleAdManagerSlotProps> = ({
  adUnitPath,
  placement,
  sizePreset = 'responsive',
  onUnfilled,
  className = '',
}) => {
  const rawId = useId();
  const slotDivId = `div-gpt-ad-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const onUnfilledRef = useRef(onUnfilled);
  onUnfilledRef.current = onUnfilled;

  useEffect(() => {
    const cleanPath = adUnitPath.trim();
    if (!isValidGamAdUnitPath(cleanPath)) {
      onUnfilledRef.current?.();
      return;
    }

    ensureGptScriptLoaded();
    window.googletag = window.googletag || ({ cmd: [] } as unknown as GoogleTagApi);

    let cancelled = false;
    let definedSlot: GptSlot | null = null;
    let settled = false;
    let renderListener: ((event: { slot: GptSlot; isEmpty: boolean }) => void) | null = null;

    const fallbackTimer = window.setTimeout(() => {
      if (!cancelled && !settled) {
        onUnfilledRef.current?.();
      }
    }, 3200);

    window.googletag.cmd.push(() => {
      if (cancelled || !window.googletag) return;
      const gt = window.googletag;

      let defaultSizes: Array<[number, number]>;
      if (placement === 'modal') {
        defaultSizes = [
          [336, 280],
          [300, 250],
        ];
      } else if (sizePreset === '728x90') {
        defaultSizes = [[728, 90]];
      } else if (sizePreset === '320x50') {
        defaultSizes = [
          [320, 50],
          [320, 100],
        ];
      } else if (sizePreset === '300x250') {
        defaultSizes = [[300, 250]];
      } else {
        defaultSizes = [
          [728, 90],
          [468, 60],
          [320, 50],
          [320, 100],
        ];
      }

      const slot = gt.defineSlot(cleanPath, defaultSizes, slotDivId);
      if (!slot) {
        onUnfilledRef.current?.();
        return;
      }

      if (placement === 'banner' && sizePreset === 'responsive') {
        const mapping = gt
          .sizeMapping()
          .addSize(
            [768, 0],
            [
              [728, 90],
              [468, 60],
            ],
          )
          .addSize(
            [0, 0],
            [
              [320, 50],
              [320, 100],
            ],
          )
          .build();
        slot.defineSizeMapping(mapping);
      }

      const pubads = gt.pubads();
      slot.addService(pubads);

      renderListener = (event: { slot: GptSlot; isEmpty: boolean }) => {
        if (event.slot !== slot) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
        if (event.isEmpty && !cancelled) {
          onUnfilledRef.current?.();
        }
      };
      pubads.addEventListener('slotRenderEnded', renderListener);

      if (!window.__purrGptInitialized) {
        window.__purrGptInitialized = true;
        pubads.collapseEmptyDivs();
        gt.enableServices();
      }

      definedSlot = slot;
      gt.display(slotDivId);
    });

    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
      const gt = window.googletag;
      if (gt?.cmd) {
        gt.cmd.push(() => {
          if (renderListener) {
            gt.pubads().removeEventListener?.('slotRenderEnded', renderListener);
          }
          if (definedSlot) {
            gt.destroySlots([definedSlot]);
            definedSlot = null;
          }
        });
      }
    };
  }, [adUnitPath, placement, sizePreset, slotDivId]);

  return (
    <div
      id={slotDivId}
      className={`flex items-center justify-center overflow-hidden ${className}`}
    />
  );
};
