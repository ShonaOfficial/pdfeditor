import type { PageFilterConfig, PageFilterPreset } from '../types/pdf';
import { applyDocumentFilter, applyEdgePreservingDenoise } from './cameraScanner';

export const DEFAULT_PAGE_FILTER: PageFilterConfig = {
  preset: 'none',
  brightness: 0,
  contrast: 0,
  saturation: 0,
  sharpness: 0,
  denoise: 0,
};

export const PAGE_FILTER_OPTIONS: Array<{
  id: PageFilterPreset;
  label: string;
  desc: string;
  swatch: string;
}> = [
  {
    id: 'none',
    label: 'Asli',
    desc: 'Tanpa filter tambahan',
    swatch: 'linear-gradient(135deg, #f8fafc 0%, #94a3b8 100%)',
  },
  {
    id: 'document',
    label: 'Magic Color',
    desc: 'Hapus bayangan, kertas putih bersih',
    swatch: 'linear-gradient(135deg, #ffffff 35%, #f97316 100%)',
  },
  {
    id: 'bright_color',
    label: 'Cerah Warna',
    desc: 'Mencerahkan warna dokumen & brosur',
    swatch: 'linear-gradient(135deg, #fef08a 0%, #fb7185 50%, #38bdf8 100%)',
  },
  {
    id: 'color_correct',
    label: 'Koreksi Warna',
    desc: 'White balance otomatis & hapus kuning',
    swatch: 'linear-gradient(135deg, #fef3c7 0%, #ffffff 55%, #dbeafe 100%)',
  },
  {
    id: 'denoise',
    label: 'Hapus Noise',
    desc: 'Haluskan bintik foto, teks tetap tajam',
    swatch: 'linear-gradient(135deg, #f8fafc 0%, #94a3b8 65%, #334155 100%)',
  },
  {
    id: 'vivid',
    label: 'Warna Hidup',
    desc: 'Saturasi & kontras kuat untuk grafik',
    swatch: 'linear-gradient(135deg, #34d399 0%, #3b82f6 55%, #a855f7 100%)',
  },
  {
    id: 'photo_doc',
    label: 'Dok + Foto',
    desc: 'Kertas bersih tanpa merusak foto/KTP',
    swatch: 'linear-gradient(135deg, #ffffff 42%, #f59e0b 72%, #0ea5e9 100%)',
  },
  {
    id: 'enhanced',
    label: 'PDF Tajam',
    desc: 'Kontras tinggi seperti scan flatbed',
    swatch: 'linear-gradient(135deg, #f8fafc 38%, #0f172a 100%)',
  },
  {
    id: 'lighten',
    label: 'Cerahkan',
    desc: 'Ratakan halaman redup & bayangan',
    swatch: 'linear-gradient(135deg, #ffffff 30%, #cbd5e1 100%)',
  },
  {
    id: 'bw',
    label: 'Fotokopi H/P',
    desc: 'Hitam putih adaptif bebas bayangan',
    swatch: 'linear-gradient(135deg, #ffffff 48%, #020617 52%)',
  },
  {
    id: 'ink',
    label: 'Tinta Gelap',
    desc: 'Teks pekat di atas kertas polos',
    swatch: 'linear-gradient(135deg, #ffffff 55%, #1e293b 100%)',
  },
  {
    id: 'grayscale',
    label: 'Abu-abu',
    desc: 'Monokrom halus untuk arsip',
    swatch: 'linear-gradient(135deg, #e2e8f0 0%, #475569 100%)',
  },
  {
    id: 'warm',
    label: 'Hangat',
    desc: 'Nuansa kertas lembut nyaman dibaca',
    swatch: 'linear-gradient(135deg, #fef3c7 0%, #d97706 100%)',
  },
  {
    id: 'cool',
    label: 'Dingin',
    desc: 'Nuansa putih bersih kebiruan',
    swatch: 'linear-gradient(135deg, #eff6ff 0%, #2563eb 100%)',
  },
];

export function normalizePageFilter(cfg?: Partial<PageFilterConfig> | null): PageFilterConfig {
  return {
    preset: cfg?.preset ?? 'none',
    brightness: Number.isFinite(cfg?.brightness) ? Math.max(-40, Math.min(40, Number(cfg!.brightness))) : 0,
    contrast: Number.isFinite(cfg?.contrast) ? Math.max(-40, Math.min(40, Number(cfg!.contrast))) : 0,
    saturation: Number.isFinite(cfg?.saturation) ? Math.max(-100, Math.min(100, Number(cfg!.saturation))) : 0,
    sharpness: Number.isFinite(cfg?.sharpness) ? Math.max(0, Math.min(100, Number(cfg!.sharpness))) : 0,
    denoise: Number.isFinite(cfg?.denoise) ? Math.max(0, Math.min(100, Number(cfg!.denoise))) : 0,
  };
}

export function isDefaultPageFilter(cfg?: PageFilterConfig | null): boolean {
  if (!cfg) return true;
  return (
    cfg.preset === 'none' &&
    cfg.brightness === 0 &&
    cfg.contrast === 0 &&
    cfg.saturation === 0 &&
    cfg.sharpness === 0 &&
    (cfg.denoise ?? 0) === 0
  );
}

/**
 * Returns an instant CSS filter string for 60fps real-time preview inside the Editor canvas.
 */
export function buildCssPageFilter(cfg?: PageFilterConfig | null): string {
  if (!cfg || isDefaultPageFilter(cfg)) return 'none';

  const parts: string[] = [];
  let b = 1 + cfg.brightness / 100;
  let c = 1 + cfg.contrast / 85;
  let s = 1 + cfg.saturation / 100;

  switch (cfg.preset) {
    case 'document':
      b *= 1.09;
      c *= 1.24;
      s *= 1.18;
      break;
    case 'bright_color':
      b *= 1.16;
      c *= 1.16;
      s *= 1.28;
      break;
    case 'color_correct':
      b *= 1.07;
      c *= 1.14;
      s *= 1.08;
      break;
    case 'denoise':
      b *= 1.04;
      c *= 1.12;
      break;
    case 'vivid':
      b *= 1.05;
      c *= 1.26;
      s *= 1.42;
      break;
    case 'photo_doc':
      b *= 1.08;
      c *= 1.15;
      s *= 1.14;
      break;
    case 'enhanced':
      b *= 1.06;
      c *= 1.42;
      s *= 1.12;
      break;
    case 'lighten':
      b *= 1.16;
      c *= 1.08;
      break;
    case 'bw':
      parts.push('grayscale(1)');
      b *= 1.14;
      c *= 2.05;
      break;
    case 'ink':
      parts.push('grayscale(1)');
      b *= 1.08;
      c *= 2.45;
      break;
    case 'grayscale':
      parts.push('grayscale(1)');
      b *= 1.05;
      c *= 1.18;
      break;
    case 'warm':
      parts.push('sepia(0.28)');
      b *= 1.04;
      c *= 1.06;
      break;
    case 'cool':
      parts.push('hue-rotate(190deg) saturate(0.88) hue-rotate(-190deg)');
      b *= 1.05;
      c *= 1.1;
      break;
    default:
      break;
  }

  b = Math.max(0.4, Math.min(1.85, b));
  c = Math.max(0.4, Math.min(3.0, c));
  s = Math.max(0, Math.min(2.4, s));

  parts.push(`brightness(${b.toFixed(3)})`, `contrast(${c.toFixed(3)})`);
  if (cfg.preset !== 'bw' && cfg.preset !== 'ink' && cfg.preset !== 'grayscale' && Math.abs(s - 1) > 0.01) {
    parts.push(`saturate(${s.toFixed(3)})`);
  }

  return parts.join(' ');
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Applies pixel-accurate document filters (matching CamScanner quality + custom sliders)
 * directly onto an exported Canvas 2D page before generating PDF/PNG/JPG.
 */
export function applyPageFilterToCanvas(canvas: HTMLCanvasElement, cfg?: PageFilterConfig | null): void {
  if (!cfg || isDefaultPageFilter(cfg)) return;

  // Optional edge-preserving denoise before contrast/sharpening
  if ((cfg.denoise ?? 0) > 0 && cfg.preset !== 'denoise') {
    applyEdgePreservingDenoise(canvas, cfg.denoise);
  }

  // Run high-quality document presets (color correct / shadow removal / denoise / adaptive B&W)
  if (
    cfg.preset === 'document' ||
    cfg.preset === 'bright_color' ||
    cfg.preset === 'color_correct' ||
    cfg.preset === 'denoise' ||
    cfg.preset === 'vivid' ||
    cfg.preset === 'photo_doc' ||
    cfg.preset === 'enhanced' ||
    cfg.preset === 'lighten' ||
    cfg.preset === 'bw' ||
    cfg.preset === 'ink' ||
    cfg.preset === 'grayscale'
  ) {
    applyDocumentFilter(canvas, cfg.preset);
  }

  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const needsTonePass =
    cfg.preset === 'warm' ||
    cfg.preset === 'cool' ||
    cfg.brightness !== 0 ||
    cfg.contrast !== 0 ||
    cfg.saturation !== 0;

  if (!needsTonePass && cfg.sharpness <= 0) return;

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  if (needsTonePass) {
    const bOff = cfg.brightness * 2.15;
    const cFactor = (259 * (cfg.contrast * 1.85 + 255)) / (255 * (259 - cfg.contrast * 1.85));
    const satMul =
      cfg.preset === 'bw' || cfg.preset === 'ink' || cfg.preset === 'grayscale'
        ? 0
        : Math.max(0, 1 + cfg.saturation / 100);

    for (let i = 0; i < data.length; i += 4) {
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];

      if (cfg.preset === 'warm') {
        r = clampByte(r * 1.05 + 8);
        g = clampByte(g * 1.01 + 2);
        b = clampByte(b * 0.88 - 4);
      } else if (cfg.preset === 'cool') {
        r = clampByte(r * 0.94 - 2);
        g = clampByte(g * 1.0 + 2);
        b = clampByte(b * 1.07 + 8);
      }

      if (cfg.brightness !== 0 || cfg.contrast !== 0) {
        r = clampByte(cFactor * (r - 128) + 128 + bOff);
        g = clampByte(cFactor * (g - 128) + 128 + bOff);
        b = clampByte(cFactor * (b - 128) + 128 + bOff);
      }

      if (cfg.saturation !== 0 && satMul !== 1) {
        const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
        r = clampByte(lum + (r - lum) * satMul);
        g = clampByte(lum + (g - lum) * satMul);
        b = clampByte(lum + (b - lum) * satMul);
      }

      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
  }

  if (cfg.sharpness > 0) {
    const amount = Math.min(1, cfg.sharpness / 100) * 0.9;
    const copy = new Uint8ClampedArray(data);
    const rowBytes = w * 4;
    for (let y = 1; y < h - 1; y++) {
      const rowOff = y * rowBytes;
      for (let x = 1; x < w - 1; x++) {
        const i = rowOff + x * 4;
        for (let c = 0; c < 3; c++) {
          const center = copy[i + c];
          const avg =
            (copy[i - 4 + c] + copy[i + 4 + c] + copy[i - rowBytes + c] + copy[i + rowBytes + c]) * 0.25;
          data[i + c] = clampByte(center + (center - avg) * amount);
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}
