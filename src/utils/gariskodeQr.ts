import { generateQrDataUrl } from './qrScanner';

export type QrEccLevel = 'L' | 'M' | 'Q' | 'H';

export interface GarisKodeQrOptions {
  format?: 'png' | 'svg';
  size?: number;
  fg?: string;
  bg?: string;
  ecc?: QrEccLevel;
}

function normalizeHex(hex: string | undefined, fallback: string): string {
  const clean = (hex || '').replace(/^#/, '').trim();
  return /^[0-9a-fA-F]{6}$/.test(clean) ? clean.toUpperCase() : fallback;
}

function buildQrSearchParams(data: string, opts: GarisKodeQrOptions = {}): URLSearchParams {
  const size = Math.max(120, Math.min(600, Math.round(Number(opts.size) || 320)));
  const ecc: QrEccLevel = opts.ecc === 'L' || opts.ecc === 'M' || opts.ecc === 'Q' || opts.ecc === 'H' ? opts.ecc : 'M';
  return new URLSearchParams({
    data,
    format: opts.format === 'svg' ? 'svg' : 'png',
    size: String(size),
    fg: normalizeHex(opts.fg, '000000'),
    bg: normalizeHex(opts.bg, 'FFFFFF'),
    ecc,
  });
}

/**
 * Primary QR URL routed through our Cloudflare Worker server-side proxy (/api/qr),
 * which securely attaches GARISKODE_API_KEY via X-API-Key without exposing it to the browser.
 */
export function buildGarisKodeProxyQrUrl(data: string, opts: GarisKodeQrOptions = {}): string {
  return `/api/qr?${buildQrSearchParams(data, opts).toString()}`;
}

/**
 * Public GarisKode QR URL (Cara 1 — no API key) used as graceful fallback when
 * running in local dev without the Worker proxy.
 */
export function buildGarisKodePublicQrUrl(data: string, opts: GarisKodeQrOptions = {}): string {
  return `https://gariskode.my.id/api/qr?${buildQrSearchParams(data, opts).toString()}`;
}

/**
 * Resolve a scannable QR image URL (blob/data/remote) by calling our Worker proxy first,
 * then falling back to GarisKode public API, and finally offline local QR rendering.
 */
export async function resolveShareQrImage(
  data: string,
  opts: GarisKodeQrOptions = {}
): Promise<{ src: string; revoke?: () => void; source: 'proxy' | 'public' | 'local' }> {
  const proxyUrl = buildGarisKodeProxyQrUrl(data, opts);
  try {
    const resp = await fetch(proxyUrl, { method: 'GET' });
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (resp.ok && ct.startsWith('image/')) {
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      return { src: objUrl, revoke: () => URL.revokeObjectURL(objUrl), source: 'proxy' };
    }
  } catch {
    // Fall through to public GarisKode endpoint
  }

  const publicUrl = buildGarisKodePublicQrUrl(data, opts);
  try {
    const resp = await fetch(publicUrl, { method: 'GET' });
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (resp.ok && ct.startsWith('image/')) {
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      return { src: objUrl, revoke: () => URL.revokeObjectURL(objUrl), source: 'public' };
    }
  } catch {
    // Fall through to offline local generator (or direct <img> public URL)
  }

  // Last fallback: offline crisp canvas QR via local qrcode library
  try {
    const sizePx = Math.max(120, Math.min(600, Math.round(Number(opts.size) || 320)));
    const fgHex = `#${normalizeHex(opts.fg, '000000')}`;
    const bgHex = `#${normalizeHex(opts.bg, 'FFFFFF')}`;
    const localDataUrl = await generateQrDataUrl(data, sizePx, fgHex, bgHex);
    return { src: localDataUrl, source: 'local' };
  } catch {
    return { src: publicUrl, source: 'public' };
  }
}

/**
 * Trigger a clean PNG download of the rendered QR image.
 */
export async function downloadShareQrPng(
  data: string,
  fileNameBase: string,
  opts: GarisKodeQrOptions = {}
): Promise<void> {
  const resolved = await resolveShareQrImage(data, { ...opts, format: 'png' });
  const safeBase = fileNameBase.trim().replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '_') || 'QR_PDF_Studio';
  const link = document.createElement('a');
  link.href = resolved.src;
  link.download = `${safeBase}_QR.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (resolved.revoke) {
    window.setTimeout(resolved.revoke, 4000);
  }
}
