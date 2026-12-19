import { jsPDF } from 'jspdf';

export type ScanFilterMode =
  | 'document'
  | 'enhanced'
  | 'lighten'
  | 'bw'
  | 'ink'
  | 'grayscale'
  | 'original';

export type ScanPageSizeMode = 'a4' | 'fit';

export interface ScanPoint {
  x: number; // normalized 0..1 in rotated source coordinates
  y: number; // normalized 0..1 in rotated source coordinates
}

/** Ordered [Top-Left, Top-Right, Bottom-Right, Bottom-Left] */
export type ScanQuad = [ScanPoint, ScanPoint, ScanPoint, ScanPoint];

export interface ScanAdjustments {
  brightness: number; // -40..40
  contrast: number; // -40..40
  sharpness: number; // 0..100
}

export const DEFAULT_SCAN_ADJUSTMENTS: ScanAdjustments = {
  brightness: 0,
  contrast: 0,
  sharpness: 20,
};

export const FULL_SCAN_QUAD: ScanQuad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export interface ScannedPageItem {
  id: string;
  rawDataUrl: string;
  previewDataUrl: string;
  filter: ScanFilterMode;
  rotation: 0 | 90 | 180 | 270;
  cropQuad?: ScanQuad | null;
  skewAngle?: number; // -15..15 degrees
  adjustments?: ScanAdjustments;
  width: number;
  height: number;
  capturedAt: number;
}

export const SCAN_FILTER_OPTIONS: Array<{
  id: ScanFilterMode;
  label: string;
  desc: string;
  swatch: string;
}> = [
  {
    id: 'document',
    label: 'Magic Color',
    desc: 'Hapus bayangan, kertas putih, stempel hidup',
    swatch: 'linear-gradient(135deg, #ffffff 35%, #f97316 100%)',
  },
  {
    id: 'enhanced',
    label: 'PDF Tajam',
    desc: 'Hasil flatbed kontras tinggi & teks sangat jelas',
    swatch: 'linear-gradient(135deg, #f8fafc 40%, #0f172a 100%)',
  },
  {
    id: 'lighten',
    label: 'Cerahkan',
    desc: 'Ratakan foto redup atau tertutup bayangan lampu',
    swatch: 'linear-gradient(135deg, #ffffff 30%, #cbd5e1 100%)',
  },
  {
    id: 'bw',
    label: 'Fotokopi H/P',
    desc: 'Hitam putih adaptif bebas bayangan gelap',
    swatch: 'linear-gradient(135deg, #ffffff 48%, #020617 52%)',
  },
  {
    id: 'ink',
    label: 'Tinta Gelap',
    desc: 'Teks hitam pekat di kertas bersih untuk cetak',
    swatch: 'linear-gradient(135deg, #ffffff 55%, #1e293b 100%)',
  },
  {
    id: 'grayscale',
    label: 'Abu-abu',
    desc: 'Monokrom halus untuk arsip & tanda tangan',
    swatch: 'linear-gradient(135deg, #e2e8f0 0%, #64748b 100%)',
  },
  {
    id: 'original',
    label: 'Asli',
    desc: 'Warna asli kamera (tetap lurus & rapi)',
    swatch: 'linear-gradient(135deg, #fef3c7 0%, #60a5fa 100%)',
  },
];

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar hasil scan.'));
    img.src = src;
  });
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function cloneQuad(quad: ScanQuad): ScanQuad {
  return [
    { x: quad[0].x, y: quad[0].y },
    { x: quad[1].x, y: quad[1].y },
    { x: quad[2].x, y: quad[2].y },
    { x: quad[3].x, y: quad[3].y },
  ];
}

export function isFullQuad(quad?: ScanQuad | null): boolean {
  if (!quad) return true;
  const eps = 0.008;
  return (
    quad[0].x <= eps &&
    quad[0].y <= eps &&
    quad[1].x >= 1 - eps &&
    quad[1].y <= eps &&
    quad[2].x >= 1 - eps &&
    quad[2].y >= 1 - eps &&
    quad[3].x <= eps &&
    quad[3].y >= 1 - eps
  );
}

/**
 * Rotate normalized corner coordinates along with a 90° CW or CCW page rotation
 * so pins stay locked to the exact same physical paper corners.
 */
export function rotateQuad(quad: ScanQuad, delta: 90 | -90): ScanQuad {
  if (delta === 90) {
    const [tl, tr, br, bl] = quad;
    return [
      { x: 1 - bl.y, y: bl.x },
      { x: 1 - tl.y, y: tl.x },
      { x: 1 - tr.y, y: tr.x },
      { x: 1 - br.y, y: br.x },
    ];
  }
  const [tl, tr, br, bl] = quad;
  return [
    { x: tr.y, y: 1 - tr.x },
    { x: br.y, y: 1 - br.x },
    { x: bl.y, y: 1 - bl.x },
    { x: tl.y, y: 1 - tl.x },
  ];
}

function quadArea(q: ScanQuad): number {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function isConvexQuad(q: ScanQuad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) return false;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/** Order 4 arbitrary points into [TL, TR, BR, BL]. */
export function orderQuadPoints(pts: [ScanPoint, ScanPoint, ScanPoint, ScanPoint]): ScanQuad {
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25;
  const sorted = [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  // Find TL as the vertex with smallest (x + y)
  let tlIdx = 0;
  let bestSum = Infinity;
  for (let i = 0; i < 4; i++) {
    const s = sorted[i].x + sorted[i].y;
    if (s < bestSum) {
      bestSum = s;
      tlIdx = i;
    }
  }
  return [
    { x: clamp01(sorted[tlIdx].x), y: clamp01(sorted[tlIdx].y) },
    { x: clamp01(sorted[(tlIdx + 1) % 4].x), y: clamp01(sorted[(tlIdx + 1) % 4].y) },
    { x: clamp01(sorted[(tlIdx + 2) % 4].x), y: clamp01(sorted[(tlIdx + 2) % 4].y) },
    { x: clamp01(sorted[(tlIdx + 3) % 4].x), y: clamp01(sorted[(tlIdx + 3) % 4].y) },
  ];
}

/** Render the rotated raw image onto a fresh canvas at a bounded max dimension. */
export async function renderRotatedRawCanvas(
  rawDataUrl: string,
  rotation: 0 | 90 | 180 | 270,
  maxDimension = 1600
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  const img = await loadImageElement(rawDataUrl);
  const srcW = img.naturalWidth || img.width || 1000;
  const srcH = img.naturalHeight || img.height || 1400;

  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  const drawW = Math.max(1, Math.round(srcW * scale));
  const drawH = Math.max(1, Math.round(srcH * scale));
  const rotated90 = rotation === 90 || rotation === 270;

  const canvas = document.createElement('canvas');
  canvas.width = rotated90 ? drawH : drawW;
  canvas.height = rotated90 ? drawW : drawH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Kanvas pemrosesan gambar tidak tersedia.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  return { canvas, width: canvas.width, height: canvas.height };
}

/**
 * Convenience data URL of the rotated raw photo (used in the 4-corner straighten editor
 * and Before/After comparison).
 */
export async function renderRotatedRawPreviewUrl(
  rawDataUrl: string,
  rotation: 0 | 90 | 180 | 270,
  maxDimension = 1100
): Promise<{ dataUrl: string; width: number; height: number }> {
  const { canvas, width, height } = await renderRotatedRawCanvas(rawDataUrl, rotation, maxDimension);
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.88),
    width,
    height,
  };
}

/**
 * Solve an 8x8 linear system (A * x = b) using Gaussian elimination with partial pivoting.
 */
function solve8x8(A: number[][], b: number[]): number[] | null {
  const n = 8;
  const M = A.map((row, idx) => [...row, b[idx]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-10) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const diag = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / diag;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = M[r][n];
    for (let c = r + 1; c < n; c++) {
      sum -= M[r][c] * x[c];
    }
    x[r] = sum / M[r][r];
  }
  return x;
}

/**
 * Compute homography matrix mapping destination rectangle (dstW x dstH)
 * to source quadrilateral pixels [TL, TR, BR, BL].
 */
function computeHomography(
  dstW: number,
  dstH: number,
  srcQuadPx: [ScanPoint, ScanPoint, ScanPoint, ScanPoint]
): number[] | null {
  const dstPts: ScanPoint[] = [
    { x: 0, y: 0 },
    { x: dstW, y: 0 },
    { x: dstW, y: dstH },
    { x: 0, y: dstH },
  ];
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const u = dstPts[i].x;
    const v = dstPts[i].y;
    const x = srcQuadPx[i].x;
    const y = srcQuadPx[i].y;
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }
  return solve8x8(A, b);
}

/**
 * Perform true perspective flattening (homography + bilinear interpolation)
 * so tilted photos become straight, rectangular PDF pages.
 */
function warpPerspectiveCanvas(
  srcCanvas: HTMLCanvasElement,
  quad: ScanQuad,
  maxDimension: number
): HTMLCanvasElement {
  const sw = srcCanvas.width;
  const sh = srcCanvas.height;
  const srcQuadPx: [ScanPoint, ScanPoint, ScanPoint, ScanPoint] = [
    { x: quad[0].x * (sw - 1), y: quad[0].y * (sh - 1) },
    { x: quad[1].x * (sw - 1), y: quad[1].y * (sh - 1) },
    { x: quad[2].x * (sw - 1), y: quad[2].y * (sh - 1) },
    { x: quad[3].x * (sw - 1), y: quad[3].y * (sh - 1) },
  ];

  const topW = Math.hypot(srcQuadPx[1].x - srcQuadPx[0].x, srcQuadPx[1].y - srcQuadPx[0].y);
  const botW = Math.hypot(srcQuadPx[2].x - srcQuadPx[3].x, srcQuadPx[2].y - srcQuadPx[3].y);
  const leftH = Math.hypot(srcQuadPx[3].x - srcQuadPx[0].x, srcQuadPx[3].y - srcQuadPx[0].y);
  const rightH = Math.hypot(srcQuadPx[2].x - srcQuadPx[1].x, srcQuadPx[2].y - srcQuadPx[1].y);

  // Bias slightly toward the longer opposing edge so small distant text stays crisp
  let outW = Math.max(40, Math.round(Math.max(topW, botW) * 0.65 + ((topW + botW) * 0.5) * 0.35));
  let outH = Math.max(40, Math.round(Math.max(leftH, rightH) * 0.65 + ((leftH + rightH) * 0.5) * 0.35));

  const scale = Math.min(1, maxDimension / Math.max(outW, outH));
  if (scale < 1) {
    outW = Math.max(40, Math.round(outW * scale));
    outH = Math.max(40, Math.round(outH * scale));
  }

  const h = computeHomography(outW - 1, outH - 1, srcQuadPx);
  if (!h) return srcCanvas;

  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return srcCanvas;
  const srcImg = srcCtx.getImageData(0, 0, sw, sh);
  const sData = srcImg.data;

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = outW;
  dstCanvas.height = outH;
  const dstCtx = dstCanvas.getContext('2d', { willReadFrequently: true });
  if (!dstCtx) return srcCanvas;
  const dstImg = dstCtx.createImageData(outW, outH);
  const dData = dstImg.data;

  const [h0, h1, h2, h3, h4, h5, h6, h7] = h;
  const maxX = sw - 1;
  const maxY = sh - 1;

  let outIdx = 0;
  for (let y = 0; y < outH; y++) {
    const h1y = h1 * y + h2;
    const h4y = h4 * y + h5;
    const h7y = h7 * y + 1;

    for (let x = 0; x < outW; x++) {
      const denom = h6 * x + h7y;
      const sx = (h0 * x + h1y) / denom;
      const sy = (h3 * x + h4y) / denom;

      if (sx < 0 || sy < 0 || sx > maxX || sy > maxY) {
        dData[outIdx] = 255;
        dData[outIdx + 1] = 255;
        dData[outIdx + 2] = 255;
        dData[outIdx + 3] = 255;
        outIdx += 4;
        continue;
      }

      const x0 = sx | 0;
      const y0 = sy | 0;
      const x1 = x0 < maxX ? x0 + 1 : x0;
      const y1 = y0 < maxY ? y0 + 1 : y0;
      const fx = sx - x0;
      const fy = sy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * sw + x0) << 2;
      const i10 = (y0 * sw + x1) << 2;
      const i01 = (y1 * sw + x0) << 2;
      const i11 = (y1 * sw + x1) << 2;

      dData[outIdx] = sData[i00] * w00 + sData[i10] * w10 + sData[i01] * w01 + sData[i11] * w11;
      dData[outIdx + 1] =
        sData[i00 + 1] * w00 + sData[i10 + 1] * w10 + sData[i01 + 1] * w01 + sData[i11 + 1] * w11;
      dData[outIdx + 2] =
        sData[i00 + 2] * w00 + sData[i10 + 2] * w10 + sData[i01 + 2] * w01 + sData[i11 + 2] * w11;
      dData[outIdx + 3] = 255;
      outIdx += 4;
    }
  }

  dstCtx.putImageData(dstImg, 0, 0);
  return dstCanvas;
}

/**
 * Apply subtle fine deskew rotation (-15°..+15°) on white paper background.
 */
function applyFineSkew(canvas: HTMLCanvasElement, skewDeg: number): HTMLCanvasElement {
  if (Math.abs(skewDeg) < 0.08) return canvas;
  const rad = (skewDeg * Math.PI) / 180;
  const w = canvas.width;
  const h = canvas.height;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));
  // Keep original bounding frame & slightly shrink inside white canvas so text is never clipped
  const fitScale = Math.min(w / (w * absCos + h * absSin), h / (w * absSin + h * absCos));

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(rad);
  ctx.scale(fitScale, fitScale);
  ctx.drawImage(canvas, -w / 2, -h / 2);
  ctx.restore();
  return out;
}

/**
 * Build a smooth illumination/background map using a fast multi-pass downsampled blur.
 * Greatly removes phone shadows and uneven desk lamp gradients.
 */
function buildBackgroundMap(srcCanvas: HTMLCanvasElement): Uint8ClampedArray {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const gridW = Math.max(12, Math.min(44, Math.round(w / 28)));
  const gridH = Math.max(12, Math.min(44, Math.round(h / 28)));

  const tiny = document.createElement('canvas');
  tiny.width = gridW;
  tiny.height = gridH;
  const tCtx = tiny.getContext('2d', { willReadFrequently: true })!;
  tCtx.imageSmoothingEnabled = true;
  tCtx.drawImage(srcCanvas, 0, 0, gridW, gridH);
  const tImg = tCtx.getImageData(0, 0, gridW, gridH);
  const td = tImg.data;

  // Gentle 2-pass morphological dilation (bright-paper estimation) so dark text doesn't drag down bg estimate
  const srcLum = new Float32Array(gridW * gridH);
  for (let i = 0; i < gridW * gridH; i++) {
    const idx = i * 4;
    srcLum[i] = td[idx] * 0.2126 + td[idx + 1] * 0.7152 + td[idx + 2] * 0.0722;
  }

  let curr = srcLum;
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(gridW * gridH);
    for (let y = 0; y < gridH; y++) {
      for (let x = 0; x < gridW; x++) {
        // Take upper-quartile neighbor to estimate local paper white without letting text darken it
        const vals: number[] = [];
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= gridH) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= gridW) continue;
            vals.push(curr[ny * gridW + nx]);
          }
        }
        vals.sort((a, b) => a - b);
        const pick = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.72))];
        next[y * gridW + x] = pick;
      }
    }
    curr = next;
  }

  // Smooth the illumination map back into RGB tiny canvas
  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW; x++) {
      let sum = 0;
      let cnt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= gridH) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= gridW) continue;
          sum += curr[ny * gridW + nx];
          cnt++;
        }
      }
      const v = clampByte(Math.round(Math.max(70, sum / cnt)));
      const idx = (y * gridW + x) * 4;
      td[idx] = v;
      td[idx + 1] = v;
      td[idx + 2] = v;
      td[idx + 3] = 255;
    }
  }
  tCtx.putImageData(tImg, 0, 0);

  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = w;
  bgCanvas.height = h;
  const bCtx = bgCanvas.getContext('2d', { willReadFrequently: true })!;
  bCtx.imageSmoothingEnabled = true;
  bCtx.imageSmoothingQuality = 'high';
  bCtx.drawImage(tiny, 0, 0, w, h);
  return bCtx.getImageData(0, 0, w, h).data;
}

/**
 * Compute summed-area table (integral image) for fast O(1) adaptive thresholding.
 */
function buildGrayIntegral(data: Uint8ClampedArray, w: number, h: number): { gray: Uint8Array; sat: Float64Array } {
  const gray = new Uint8Array(w * h);
  const sat = new Float64Array((w + 1) * (h + 1));
  const stride = w + 1;

  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    const rowOff = y * w;
    const satRow = (y + 1) * stride;
    const satPrev = y * stride;
    for (let x = 0; x < w; x++) {
      const i = (rowOff + x) * 4;
      const lum = Math.round(data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722);
      gray[rowOff + x] = lum;
      rowSum += lum;
      sat[satRow + x + 1] = sat[satPrev + x + 1] + rowSum;
    }
  }
  return { gray, sat };
}

/**
 * Apply CamScanner-grade document enhancement filters directly on the 2D canvas.
 */
export function applyDocumentFilter(
  canvas: HTMLCanvasElement,
  filter: ScanFilterMode
): void {
  if (filter === 'original') return;
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  if (filter === 'lighten' || filter === 'document' || filter === 'enhanced') {
    const bg = buildBackgroundMap(canvas);

    for (let i = 0; i < data.length; i += 4) {
      const bgLum = Math.max(68, bg[i]);
      const ratio = 248 / bgLum;
      // Illumination flattening removes lamp gradients & phone shadows
      let r = clampByte(data[i] * ratio);
      let g = clampByte(data[i + 1] * ratio);
      let b = clampByte(data[i + 2] * ratio);

      if (filter === 'lighten') {
        // Gentle white lift while staying natural
        if (r > 218 && g > 218 && b > 218) {
          r = clampByte(r * 0.65 + 255 * 0.35);
          g = clampByte(g * 0.65 + 255 * 0.35);
          b = clampByte(b * 0.65 + 255 * 0.35);
        }
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        continue;
      }

      // Contrast curve for Magic Color / PDF Tajam
      const blackPt = filter === 'enhanced' ? 42 : 28;
      const whitePt = filter === 'enhanced' ? 226 : 236;
      const span = Math.max(40, whitePt - blackPt);

      r = clampByte(((r - blackPt) / span) * 255);
      g = clampByte(((g - blackPt) / span) * 255);
      b = clampByte(((b - blackPt) / span) * 255);

      const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
      if (lum > 228) {
        // Snap near-white paper cleanly to pure white
        const blend = filter === 'enhanced' ? 0.85 : 0.72;
        data[i] = clampByte(r * (1 - blend) + 255 * blend);
        data[i + 1] = clampByte(g * (1 - blend) + 255 * blend);
        data[i + 2] = clampByte(b * (1 - blend) + 255 * blend);
      } else {
        // Keep colored stamps, signatures, logos crisp and vivid
        const satBoost = filter === 'enhanced' ? 1.24 : 1.18;
        let nr = lum + (r - lum) * satBoost;
        let ng = lum + (g - lum) * satBoost;
        let nb = lum + (b - lum) * satBoost;
        if (filter === 'enhanced' && lum < 125) {
          // Deepen dark ink slightly for flatbed-like legibility
          nr *= 0.84;
          ng *= 0.84;
          nb *= 0.84;
        }
        data[i] = clampByte(nr);
        data[i + 1] = clampByte(ng);
        data[i + 2] = clampByte(nb);
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return;
  }

  if (filter === 'grayscale') {
    const bg = buildBackgroundMap(canvas);
    for (let i = 0; i < data.length; i += 4) {
      const lum = data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
      const bgLum = Math.max(68, bg[i]);
      const flat = clampByte((lum / bgLum) * 246);
      // Slight S-curve contrast for crisp paper & readable stamps
      const lifted = clampByte((flat - 128) * 1.22 + 136);
      data[i] = lifted;
      data[i + 1] = lifted;
      data[i + 2] = lifted;
    }
    ctx.putImageData(imgData, 0, 0);
    return;
  }

  if (filter === 'bw' || filter === 'ink') {
    // True local adaptive thresholding using summed-area table (shadow-proof!)
    const { gray, sat } = buildGrayIntegral(data, w, h);
    const radius = Math.max(10, Math.min(34, Math.round(Math.min(w, h) * 0.032)));
    const stride = w + 1;
    const sens = filter === 'ink' ? 0.87 : 0.84;
    const softBand = filter === 'ink' ? 14 : 18;
    const darkFloor = filter === 'ink' ? 6 : 16;

    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(h - 1, y + radius);
      const r0 = y0 * stride;
      const r1 = (y1 + 1) * stride;
      const rowOff = y * w;

      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(w - 1, x + radius);
        const area = (x1 - x0 + 1) * (y1 - y0 + 1);
        const sum = sat[r1 + x1 + 1] - sat[r0 + x1 + 1] - sat[r1 + x0] + sat[r0 + x0];
        const localMean = sum / area;
        const threshold = localMean * sens;
        const lum = gray[rowOff + x];

        let val: number;
        if (lum >= threshold + softBand || lum >= localMean - 4) {
          val = 255;
        } else if (lum <= threshold - softBand) {
          val = darkFloor;
        } else {
          const t = (lum - (threshold - softBand)) / (softBand * 2);
          val = clampByte(Math.round(darkFloor + t * t * (3 - 2 * t) * (255 - darkFloor)));
        }

        const di = (rowOff + x) * 4;
        data[di] = val;
        data[di + 1] = val;
        data[di + 2] = val;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }
}

/**
 * Apply fine brightness/contrast adjustment and optional fast 3x3 sharpening.
 */
function applyAdjustments(
  canvas: HTMLCanvasElement,
  adjustments?: ScanAdjustments
): void {
  const brightness = adjustments?.brightness ?? 0;
  const contrast = adjustments?.contrast ?? 0;
  const sharpness = adjustments?.sharpness ?? 0;
  if (brightness === 0 && contrast === 0 && sharpness <= 0) return;

  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  if (brightness !== 0 || contrast !== 0) {
    const bOff = brightness * 2.1;
    const cFactor = (259 * (contrast * 1.9 + 255)) / (255 * (259 - contrast * 1.9));
    for (let i = 0; i < data.length; i += 4) {
      data[i] = clampByte(cFactor * (data[i] - 128) + 128 + bOff);
      data[i + 1] = clampByte(cFactor * (data[i + 1] - 128) + 128 + bOff);
      data[i + 2] = clampByte(cFactor * (data[i + 2] - 128) + 128 + bOff);
    }
  }

  if (sharpness > 0) {
    const amount = Math.min(1, sharpness / 100) * 0.95;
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

/**
 * Automatic document edge detector: finds the most probable quadrilateral sheet
 * of paper in the rotated image using bright-paper segmentation + Sobel edge refinement.
 */
export async function detectDocumentQuad(
  rawDataUrl: string,
  rotation: 0 | 90 | 180 | 270
): Promise<ScanQuad | null> {
  const { canvas, width: w, height: h } = await renderRotatedRawCanvas(rawDataUrl, rotation, 280);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || w < 40 || h < 40) return null;

  const data = ctx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    lum[i] = data[idx] * 0.2126 + data[idx + 1] * 0.7152 + data[idx + 2] * 0.0722;
  }

  // Compute Sobel gradient magnitude
  const grad = new Float32Array(w * h);
  let maxGrad = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx =
        -lum[i - w - 1] +
        lum[i - w + 1] -
        2 * lum[i - 1] +
        2 * lum[i + 1] -
        lum[i + w - 1] +
        lum[i + w + 1];
      const gy =
        -lum[i - w - 1] -
        2 * lum[i - w] -
        lum[i - w + 1] +
        lum[i + w - 1] +
        2 * lum[i + w] +
        lum[i + w + 1];
      const mag = Math.hypot(gx, gy);
      grad[i] = mag;
      if (mag > maxGrad) maxGrad = mag;
    }
  }

  // Strategy A: Bright paper mask vs darker background
  const borderSamples: number[] = [];
  const stepX = Math.max(1, Math.floor(w / 24));
  const stepY = Math.max(1, Math.floor(h / 24));
  for (let x = 0; x < w; x += stepX) {
    borderSamples.push(lum[x], lum[(h - 1) * w + x]);
  }
  for (let y = 0; y < h; y += stepY) {
    borderSamples.push(lum[y * w], lum[y * w + w - 1]);
  }
  borderSamples.sort((a, b) => a - b);
  const borderMed = borderSamples[Math.floor(borderSamples.length * 0.5)] || 80;

  const centerSamples: number[] = [];
  const cx0 = Math.floor(w * 0.3);
  const cx1 = Math.floor(w * 0.7);
  const cy0 = Math.floor(h * 0.3);
  const cy1 = Math.floor(h * 0.7);
  for (let y = cy0; y < cy1; y += 3) {
    for (let x = cx0; x < cx1; x += 3) {
      centerSamples.push(lum[y * w + x]);
    }
  }
  centerSamples.sort((a, b) => a - b);
  const centerHi = centerSamples[Math.floor(centerSamples.length * 0.7)] || 200;

  const extractQuadFromMask = (mask: Uint8Array): ScanQuad | null => {
    let minSum = Infinity;
    let maxSum = -Infinity;
    let minDiff = Infinity;
    let maxDiff = -Infinity;
    let tl: ScanPoint | null = null;
    let br: ScanPoint | null = null;
    let tr: ScanPoint | null = null;
    let bl: ScanPoint | null = null;

    // Require pixel to have neighbors so stray dust specks don't pull corners
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const i = y * w + x;
        if (!mask[i]) continue;
        const nCount =
          mask[i - 1] + mask[i + 1] + mask[i - w] + mask[i + w];
        if (nCount < 2) continue;
        const sum = x + y;
        const diff = x - y;
        if (sum < minSum) {
          minSum = sum;
          tl = { x: x / (w - 1), y: y / (h - 1) };
        }
        if (sum > maxSum) {
          maxSum = sum;
          br = { x: x / (w - 1), y: y / (h - 1) };
        }
        if (diff > maxDiff) {
          maxDiff = diff;
          tr = { x: x / (w - 1), y: y / (h - 1) };
        }
        if (diff < minDiff) {
          minDiff = diff;
          bl = { x: x / (w - 1), y: y / (h - 1) };
        }
      }
    }

    if (!tl || !tr || !br || !bl) return null;
    const candidate = orderQuadPoints([tl, tr, br, bl]);
    const area = quadArea(candidate);
    if (area < 0.16 || area > 0.96 || !isConvexQuad(candidate)) return null;
    return candidate;
  };

  if (centerHi - borderMed > 18) {
    const thresh = borderMed + (centerHi - borderMed) * 0.42;
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      mask[i] = lum[i] >= thresh ? 1 : 0;
    }
    const qA = extractQuadFromMask(mask);
    if (qA) return qA;
  }

  // Strategy B: Strong Sobel gradient envelope fallback
  if (maxGrad > 40) {
    const gThresh = maxGrad * 0.24;
    const mask = new Uint8Array(w * h);
    const padX = Math.max(3, Math.floor(w * 0.025));
    const padY = Math.max(3, Math.floor(h * 0.025));
    for (let y = padY; y < h - padY; y++) {
      for (let x = padX; x < w - padX; x++) {
        const i = y * w + x;
        mask[i] = grad[i] >= gThresh ? 1 : 0;
      }
    }
    // Use relaxed extreme search directly on edge pixels
    let minSum = Infinity;
    let maxSum = -Infinity;
    let minDiff = Infinity;
    let maxDiff = -Infinity;
    let tl: ScanPoint | null = null;
    let br: ScanPoint | null = null;
    let tr: ScanPoint | null = null;
    let bl: ScanPoint | null = null;
    for (let y = padY; y < h - padY; y++) {
      for (let x = padX; x < w - padX; x++) {
        if (!mask[y * w + x]) continue;
        const sum = x + y;
        const diff = x - y;
        if (sum < minSum) {
          minSum = sum;
          tl = { x: x / (w - 1), y: y / (h - 1) };
        }
        if (sum > maxSum) {
          maxSum = sum;
          br = { x: x / (w - 1), y: y / (h - 1) };
        }
        if (diff > maxDiff) {
          maxDiff = diff;
          tr = { x: x / (w - 1), y: y / (h - 1) };
        }
        if (diff < minDiff) {
          minDiff = diff;
          bl = { x: x / (w - 1), y: y / (h - 1) };
        }
      }
    }
    if (tl && tr && br && bl) {
      const candidate = orderQuadPoints([tl, tr, br, bl]);
      const area = quadArea(candidate);
      if (area >= 0.16 && area <= 0.94 && isConvexQuad(candidate)) {
        return candidate;
      }
    }
  }

  return null;
}

/**
 * Render a scanned image with rotation + optional 4-corner perspective warp +
 * fine deskew + CamScanner filter + brightness/contrast/sharpness adjustments.
 */
export async function renderProcessedScanDataUrl(
  rawDataUrl: string,
  filter: ScanFilterMode,
  rotation: 0 | 90 | 180 | 270,
  maxDimension = 1600,
  jpegQuality = 0.88,
  options?: {
    cropQuad?: ScanQuad | null;
    skewAngle?: number;
    adjustments?: ScanAdjustments;
  }
): Promise<{ dataUrl: string; width: number; height: number }> {
  // Keep higher source resolution when cropping/warping so text stays ultra crisp
  const hasCrop = Boolean(options?.cropQuad && !isFullQuad(options.cropQuad));
  const sourceMax = hasCrop ? Math.min(2400, Math.round(maxDimension * 1.45)) : maxDimension;
  let { canvas } = await renderRotatedRawCanvas(rawDataUrl, rotation, sourceMax);

  if (hasCrop && options?.cropQuad) {
    canvas = warpPerspectiveCanvas(canvas, options.cropQuad, maxDimension);
  }

  if (options?.skewAngle && Math.abs(options.skewAngle) >= 0.08) {
    canvas = applyFineSkew(canvas, options.skewAngle);
  }

  applyDocumentFilter(canvas, filter);
  applyAdjustments(canvas, options?.adjustments);

  return {
    dataUrl: canvas.toDataURL('image/jpeg', jpegQuality),
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * Capture a crisp frame directly from a live HTMLVideoElement.
 */
export function captureFrameFromVideo(video: HTMLVideoElement, maxDimension = 1920): string {
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;
  const scale = Math.min(1, maxDimension / Math.max(vw, vh));
  const cw = Math.max(1, Math.round(vw * scale));
  const ch = Math.max(1, Math.round(vh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Tidak dapat mengambil gambar dari kamera.');
  ctx.drawImage(video, 0, 0, cw, ch);
  return canvas.toDataURL('image/jpeg', 0.94);
}

/**
 * Read an uploaded/captured image File into a bounded JPEG data URL.
 */
export async function readImageFileAsScanDataUrl(file: File, maxDimension = 1920): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
  const { canvas } = await renderRotatedRawCanvas(rawUrl, 0, maxDimension);
  return canvas.toDataURL('image/jpeg', 0.94);
}

function sanitizeScanFileName(name: string): string {
  const clean = name.trim().replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '_');
  return clean || `Scan_Dokumen_${new Date().toISOString().slice(0, 10)}`;
}

/**
 * Compile multiple scanned pages into a single crisp multi-page PDF Blob & File,
 * applying each page's perspective crop, skew, filter, and adjustments at high resolution.
 */
export async function buildPdfFromScannedPages(
  pages: ScannedPageItem[],
  options: {
    fileName?: string;
    pageSizeMode: ScanPageSizeMode;
    jpegQuality?: number;
  },
  onProgress?: (percent: number, status: string) => void
): Promise<{ blob: Blob; file: File; fileName: string; pageCount: number }> {
  if (pages.length === 0) {
    throw new Error('Belum ada halaman hasil scan untuk dijadikan PDF.');
  }

  const baseName = sanitizeScanFileName(options.fileName || '');
  const quality = Math.max(0.55, Math.min(0.96, options.jpegQuality ?? 0.9));
  let pdf: jsPDF | null = null;

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    onProgress?.(
      Math.round(8 + ((i + 0.5) / pages.length) * 84),
      `Meluruskan & memproses halaman ${i + 1} dari ${pages.length}...`
    );

    const rendered = await renderProcessedScanDataUrl(
      page.rawDataUrl,
      page.filter,
      page.rotation,
      1900,
      quality,
      {
        cropQuad: page.cropQuad,
        skewAngle: page.skewAngle,
        adjustments: page.adjustments,
      }
    );

    const isLandscape = rendered.width > rendered.height;
    const orient: 'p' | 'l' = isLandscape ? 'l' : 'p';

    if (options.pageSizeMode === 'a4') {
      // Standard A4 in points (595.28 x 841.89 pt)
      const pageW = isLandscape ? 841.89 : 595.28;
      const pageH = isLandscape ? 595.28 : 841.89;
      const margin = 12;
      const availW = pageW - margin * 2;
      const availH = pageH - margin * 2;
      const fitScale = Math.min(availW / rendered.width, availH / rendered.height);
      const drawW = rendered.width * fitScale;
      const drawH = rendered.height * fitScale;
      const offsetX = (pageW - drawW) / 2;
      const offsetY = (pageH - drawH) / 2;

      if (i === 0) {
        pdf = new jsPDF({
          orientation: orient,
          unit: 'pt',
          format: [pageW, pageH],
          compress: true,
        });
      } else {
        pdf!.addPage([pageW, pageH], orient);
      }

      pdf!.setFillColor(255, 255, 255);
      pdf!.rect(0, 0, pageW, pageH, 'F');
      pdf!.addImage(rendered.dataUrl, 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'MEDIUM');
    } else {
      // Exact flattened document aspect ratio scaled to A4-equivalent short edge (~595 pt)
      const scalePt = 595.28 / Math.max(1, Math.min(rendered.width, rendered.height));
      const pageW = rendered.width * scalePt;
      const pageH = rendered.height * scalePt;

      if (i === 0) {
        pdf = new jsPDF({
          orientation: orient,
          unit: 'pt',
          format: [pageW, pageH],
          compress: true,
        });
      } else {
        pdf!.addPage([pageW, pageH], orient);
      }
      pdf!.addImage(rendered.dataUrl, 'JPEG', 0, 0, pageW, pageH, undefined, 'MEDIUM');
    }
  }

  if (!pdf) {
    throw new Error('Gagal membuat dokumen PDF dari hasil scan.');
  }

  pdf.setProperties({
    title: baseName,
    creator: 'PurrPDF Camera Scanner',
  });

  onProgress?.(96, 'Menyusun file PDF multi-halaman...');
  const arrayBuf = pdf.output('arraybuffer');
  const fullFileName = `${baseName}.pdf`;
  const blob = new Blob([arrayBuf], { type: 'application/pdf' });
  const file = new File([blob], fullFileName, { type: 'application/pdf' });

  onProgress?.(100, 'PDF hasil scan siap!');
  return {
    blob,
    file,
    fileName: fullFileName,
    pageCount: pages.length,
  };
}
