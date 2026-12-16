import jsQR from 'jsqr';
import QRCode from 'qrcode';
import type { DetectedQrCode, QrKind } from '../types/pdf';

export function classifyQrKind(data: string): QrKind {
  const trimmed = data.trim();
  if (/^https?:\/\//i.test(trimmed) || /^www\./i.test(trimmed)) return 'url';
  if (/^mailto:/i.test(trimmed) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return 'email';
  if (/^tel:/i.test(trimmed) || /^\+?[\d\s\-()]{8,}$/.test(trimmed)) return 'phone';
  if (/^WIFI:/i.test(trimmed)) return 'wifi';
  if (/^BEGIN:VCARD/i.test(trimmed)) return 'vcard';
  return 'text';
}

export function formatQrKindLabel(kind: QrKind): string {
  switch (kind) {
    case 'url':
      return 'Tautan URL';
    case 'email':
      return 'Email';
    case 'phone':
      return 'Telepon';
    case 'wifi':
      return 'Wi-Fi';
    case 'vcard':
      return 'Kartu Kontak';
    default:
      return 'Teks / ID';
  }
}

interface RawQrHit {
  x: number;
  y: number;
  w: number;
  h: number;
  data: string;
}

function scanRegion(
  srcCanvas: HTMLCanvasElement,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  maxHitsInRegion: number
): RawQrHit[] {
  const hits: RawQrHit[] = [];
  if (rw < 32 || rh < 32) return hits;

  const work = document.createElement('canvas');
  work.width = rw;
  work.height = rh;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) return hits;

  ctx.drawImage(srcCanvas, rx, ry, rw, rh, 0, 0, rw, rh);

  for (let pass = 0; pass < maxHitsInRegion; pass++) {
    const imgData = ctx.getImageData(0, 0, rw, rh);
    const code = jsQR(imgData.data, rw, rh, { inversionAttempts: 'attemptBoth' });
    if (!code || !code.data) break;

    const { topLeftCorner, topRightCorner, bottomLeftCorner, bottomRightCorner } = code.location;
    const minX = Math.min(topLeftCorner.x, topRightCorner.x, bottomLeftCorner.x, bottomRightCorner.x);
    const maxX = Math.max(topLeftCorner.x, topRightCorner.x, bottomLeftCorner.x, bottomRightCorner.x);
    const minY = Math.min(topLeftCorner.y, topRightCorner.y, bottomLeftCorner.y, bottomRightCorner.y);
    const maxY = Math.max(topLeftCorner.y, topRightCorner.y, bottomLeftCorner.y, bottomRightCorner.y);

    const bw = Math.max(12, maxX - minX);
    const bh = Math.max(12, maxY - minY);

    // Expand slightly to cover the quiet zone around the QR finder squares
    const padX = bw * 0.05;
    const padY = bh * 0.05;
    const gx = Math.max(0, rx + minX - padX);
    const gy = Math.max(0, ry + minY - padY);
    const gw = bw + padX * 2;
    const gh = bh + padY * 2;

    hits.push({ x: gx, y: gy, w: gw, h: gh, data: code.data });

    // Mask out the found QR code on the working canvas so subsequent passes detect any other QR codes
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.max(0, minX - 6), Math.max(0, minY - 6), bw + 12, bh + 12);
  }

  return hits;
}

function boxesOverlapSignificantly(a: RawQrHit, b: RawQrHit): boolean {
  const xOverlap = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const yOverlap = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const interArea = xOverlap * yOverlap;
  if (interArea <= 0) return false;
  const minArea = Math.min(a.w * a.h, b.w * b.h);
  return interArea / Math.max(1, minArea) > 0.3;
}

/**
 * Multi-Pass High-Resolution QR Code Scanner:
 * 1. Scans full page canvas (catches medium & large QR codes, multiple per page).
 * 2. Scans overlapping 2x2 and 3x3 high-res tiles (catches small QR codes on dense A4 invoices/ID cards/certificates).
 * 3. Supports both dark-on-light and inverted light-on-dark QR codes.
 */
export function scanCanvasForQrCodes(
  canvas: HTMLCanvasElement,
  logicalWidth: number,
  logicalHeight: number,
  pageIndex: number
): DetectedQrCode[] {
  const cw = canvas.width;
  const ch = canvas.height;
  if (cw < 40 || ch < 40) return [];

  const allHits: RawQrHit[] = [];

  // Pass 1: Full canvas scan (up to 4 QR codes)
  allHits.push(...scanRegion(canvas, 0, 0, cw, ch, 4));

  // Pass 2: Overlapping 2x2 grid tiles (60% tile size, 20% overlap) — great for corner QR codes
  const tile2W = Math.round(cw * 0.6);
  const tile2H = Math.round(ch * 0.6);
  const xs2 = [0, Math.max(0, cw - tile2W)];
  const ys2 = [0, Math.max(0, ch - tile2H)];
  for (const ty of ys2) {
    for (const tx of xs2) {
      allHits.push(...scanRegion(canvas, tx, ty, Math.min(tile2W, cw - tx), Math.min(tile2H, ch - ty), 2));
    }
  }

  // Pass 3: Overlapping 3x3 grid tiles for very small QR codes on large A4 sheets
  if (cw >= 900 && ch >= 900) {
    const tile3W = Math.round(cw * 0.42);
    const tile3H = Math.round(ch * 0.42);
    const xs3 = [0, Math.round((cw - tile3W) / 2), Math.max(0, cw - tile3W)];
    const ys3 = [0, Math.round((ch - tile3H) / 2), Math.max(0, ch - tile3H)];
    for (const ty of ys3) {
      for (const tx of xs3) {
        allHits.push(...scanRegion(canvas, tx, ty, Math.min(tile3W, cw - tx), Math.min(tile3H, ch - ty), 1));
      }
    }
  }

  // Deduplicate overlapping detections
  const uniqueHits: RawQrHit[] = [];
  for (const hit of allHits) {
    const dup = uniqueHits.find(
      (u) => boxesOverlapSignificantly(u, hit) || (u.data === hit.data && Math.hypot(u.x - hit.x, u.y - hit.y) < 35)
    );
    if (!dup) {
      uniqueHits.push(hit);
    }
  }

  const scaleX = logicalWidth / cw;
  const scaleY = logicalHeight / ch;

  return uniqueHits.map((hit, idx) => ({
    id: `qr-p${pageIndex + 1}-${idx}-${Date.now().toString(36).slice(-4)}`,
    pageIndex,
    x: Number((hit.x * scaleX).toFixed(2)),
    y: Number((hit.y * scaleY).toFixed(2)),
    width: Number((hit.w * scaleX).toFixed(2)),
    height: Number((hit.h * scaleY).toFixed(2)),
    data: hit.data,
    origData: hit.data,
    kind: classifyQrKind(hit.data),
    edited: false,
    replacementDataUrl: null,
  }));
}

/**
 * Generate a crisp high-resolution QR Code PNG data URL for replacing a detected QR or inserting a new one.
 */
export async function generateQrDataUrl(
  text: string,
  sizePx = 512,
  darkColor = '#0f172a',
  lightColor = '#ffffff'
): Promise<string> {
  return QRCode.toDataURL(text.trim() || 'https://pdfstudiopro.app', {
    width: sizePx,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: darkColor,
      light: lightColor,
    },
  });
}
