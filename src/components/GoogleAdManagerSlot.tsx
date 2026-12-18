import React, { useEffect, useRef } from 'react';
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
    listener: (event: { slot: GptSlot; isEmpty: boolean; size?: [number, number] | number[] | null }) => void,
  ) => void;
  removeEventListener?: (
    eventType: string,
    listener: (event: { slot: GptSlot; isEmpty: boolean; size?: [number, number] | number[] | null }) => void,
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

let globalGptMountSeq = 0;

function ensureGptScriptLoaded(onScriptError?: () => void): void {
  if (typeof document === 'undefined') return;
  const src = 'https://securepubads.g.doubleclick.net/tag/js/gpt.js';
  const existing =
    document.getElementById('purrpdf-gpt-js') ||
    Array.from(document.head.querySelectorAll('script')).find((s) =>
      s.src.includes('securepubads.g.doubleclick.net/tag/js/gpt.js'),
    );
  if (existing) {
    if (onScriptError) {
      existing.addEventListener('error', onScriptError, { once: true });
    }
    return;
  }
  const script = document.createElement('script');
  script.id = 'purrpdf-gpt-js';
  script.async = true;
  script.src = src;
  if (onScriptError) {
    script.addEventListener('error', onScriptError, { once: true });
  }
  document.head.appendChild(script);
}

export function isValidGamAdUnitPath(path: string | undefined | null): boolean {
  const clean = (path || '').trim();
  return /^\/[a-zA-Z0-9_.\-/]{2,150}$/.test(clean) && !clean.includes('..') && !clean.includes('//');
}

export interface GamDiagnosticInfo {
  phase: 'loading' | 'script_blocked' | 'filled' | 'unfilled' | 'invalid';
  detail: string;
  size?: [number, number] | null;
}

interface GoogleAdManagerSlotProps {
  adUnitPath: string;
  placement: 'banner' | 'modal';
  sizePreset?: GamBannerSizePreset;
  onUnfilled?: () => void;
  onDiagnostic?: (diag: GamDiagnosticInfo) => void;
  className?: string;
}

export const GoogleAdManagerSlot: React.FC<GoogleAdManagerSlotProps> = ({
  adUnitPath,
  placement,
  sizePreset = 'responsive',
  onUnfilled,
  onDiagnostic,
  className = '',
}) => {
  const [slotDivId] = React.useState(() => {
    globalGptMountSeq += 1;
    return `div-gpt-ad-purr-${globalGptMountSeq}-${Math.random().toString(36).slice(2, 7)}`;
  });
  const onUnfilledRef = useRef(onUnfilled);
  onUnfilledRef.current = onUnfilled;
  const onDiagnosticRef = useRef(onDiagnostic);
  onDiagnosticRef.current = onDiagnostic;

  useEffect(() => {
    const cleanPath = adUnitPath.trim();
    if (!isValidGamAdUnitPath(cleanPath)) {
      onDiagnosticRef.current?.({
        phase: 'invalid',
        detail: 'Format Ad Unit Path tidak valid (harus diawali "/", contoh: /23412288402/nama_unit).',
      });
      onUnfilledRef.current?.();
      return;
    }

    onDiagnosticRef.current?.({
      phase: 'loading',
      detail: `Memuat gpt.js & meminta iklan untuk ${cleanPath}...`,
    });

    let cancelled = false;
    let definedSlot: GptSlot | null = null;
    let settled = false;
    let renderListener:
      | ((event: { slot: GptSlot; isEmpty: boolean; size?: [number, number] | number[] | null }) => void)
      | null = null;

    const handleScriptError = () => {
      if (cancelled || settled) return;
      settled = true;
      window.clearTimeout(fallbackTimer);
      onDiagnosticRef.current?.({
        phase: 'script_blocked',
        detail: 'Skrip Google Publisher Tag (gpt.js) diblokir oleh AdBlocker / perisai browser atau jaringan.',
      });
      onUnfilledRef.current?.();
    };

    ensureGptScriptLoaded(handleScriptError);
    window.googletag = window.googletag || ({ cmd: [] } as unknown as GoogleTagApi);

    const fallbackTimer = window.setTimeout(() => {
      if (!cancelled && !settled) {
        settled = true;
        onDiagnosticRef.current?.({
          phase: 'script_blocked',
          detail:
            'Tidak ada respons dari server Google Ad Manager dalam 6,5 detik (kemungkinan diblokir AdBlocker/DNS atau gpt.js belum termuat).',
        });
        onUnfilledRef.current?.();
      }
    }, 6500);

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
        settled = true;
        window.clearTimeout(fallbackTimer);
        onDiagnosticRef.current?.({
          phase: 'invalid',
          detail: `Gagal mendefinisikan slot GAM untuk ${cleanPath}. Periksa kembali Ad Unit Path.`,
        });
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

      renderListener = (event: { slot: GptSlot; isEmpty: boolean; size?: [number, number] | number[] | null }) => {
        if (event.slot !== slot) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
        if (event.isEmpty) {
          if (!cancelled) {
            onDiagnosticRef.current?.({
              phase: 'unfilled',
              detail:
                'Terhubung ke Google Ad Manager, tetapi server GAM membalas KOSONG (isEmpty: true). Pastikan di GAM sudah ada Pesanan + Item Baris + Materi Iklan aktif atau fitur AdSense Backfill sudah aktif & disetujui.',
            });
            onUnfilledRef.current?.();
          }
        } else if (!cancelled) {
          const sz =
            Array.isArray(event.size) && event.size.length >= 2
              ? ([Number(event.size[0]), Number(event.size[1])] as [number, number])
              : null;
          onDiagnosticRef.current?.({
            phase: 'filled',
            detail: sz
              ? `Iklan Google Ad Manager berhasil dimuat (${sz[0]}×${sz[1]}).`
              : 'Iklan Google Ad Manager berhasil dimuat.',
            size: sz,
          });
        }
      };
      pubads.addEventListener('slotRenderEnded', renderListener);

      if (!window.__purrGptInitialized) {
        window.__purrGptInitialized = true;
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
