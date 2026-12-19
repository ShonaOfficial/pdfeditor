import { jsPDF } from 'jspdf';

export type ScanFilterMode =
  | 'document'
  | 'bright_color'
  | 'color_correct'
  | 'denoise'
  | 'vivid'
  | 'photo_doc'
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
  denoise?: number; // 0..100
}

export const DEFAULT_SCAN_ADJUSTMENTS: ScanAdjustments = {
  brightness: 0,
  contrast: 0,
  sharpness: 20,
  denoise: 0,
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
    id: 'bright_color',
    label: 'Cerah Warna',
    desc: 'Mencerahkan warna dokumen & brosur agar segar',
    swatch: 'linear-gradient(135deg, #fef08a 0%, #fb7185 50%, #38bdf8 100%)',
  },
  {
    id: 'color_correct',
    label: 'Koreksi Warna',
    desc: 'White balance otomatis, hapus cahaya kuning/biru',
    swatch: 'linear-gradient(135deg, #fef3c7 0%, #ffffff 55%, #dbeafe 100%)',
  },
  {
    id: 'denoise',
    label: 'Hapus Noise',
    desc: 'Haluskan bintik foto redup, teks tetap tajam',
    swatch: 'linear-gradient(135deg, #f8fafc 0%, #94a3b8 65%, #334155 100%)',
  },
  {
    id: 'vivid',
    label: 'Warna Hidup',
    desc: 'Kontras & saturasi kuat untuk sertifikat/grafik',
    swatch: 'linear-gradient(135deg, #34d399 0%, #3b82f6 55%, #a855f7 100%)',
  },
  {
    id: 'photo_doc',
    label: 'Dokumen + Foto',
    desc: 'Kertas bersih tanpa merusak warna foto/KTP',
    swatch: 'linear-gradient(135deg, #ffffff 42%, #f59e0b 72%, #0ea5e9 100%)',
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
  const eps = 0.028;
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
 * Fast edge-preserving bilateral-like denoiser: smooths noisy flat paper grain
 * and low-light speckles while keeping sharp ink strokes & photo edges intact.
 */
export function applyEdgePreservingDenoise(canvas: HTMLCanvasElement, strength = 45): void {
  const amt = Math.max(0, Math.min(100, strength)) / 100;
  if (amt <= 0.01) return;
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || w < 4 || h < 4) return;

  const imgData = ctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(imgData.data);
  const dst = imgData.data;
  const rangeSigma = 18 + amt * 28; // higher allows slightly stronger grain blending
  const invTwoSigmaSq = 1 / (2 * rangeSigma * rangeSigma);
  const rowBytes = w * 4;

  // Compact 3x3 weighted bilateral cross+diagonal kernel (fast even on 1900px mobile exports)
  for (let y = 1; y < h - 1; y++) {
    const rowOff = y * rowBytes;
    for (let x = 1; x < w - 1; x++) {
      const i = rowOff + x * 4;
      const cr = src[i];
      const cg = src[i + 1];
      const cb = src[i + 2];

      let wr = cr * 1.4;
      let wg = cg * 1.4;
      let wb = cb * 1.4;
      let wSum = 1.4;

      const offsets = [-rowBytes - 4, -rowBytes, -rowBytes + 4, -4, 4, rowBytes - 4, rowBytes, rowBytes + 4];
      for (let k = 0; k < 8; k++) {
        const ni = i + offsets[k];
        const dr = src[ni] - cr;
        const dg = src[ni + 1] - cg;
        const db = src[ni + 2] - cb;
        const dSq = dr * dr + dg * dg + db * db;
        const weight = Math.exp(-dSq * invTwoSigmaSq) * (k === 1 || k === 3 || k === 4 || k === 6 ? 1.0 : 0.65);
        wr += src[ni] * weight;
        wg += src[ni + 1] * weight;
        wb += src[ni + 2] * weight;
        wSum += weight;
      }

      const br = wr / wSum;
      const bg = wg / wSum;
      const bb = wb / wSum;
      dst[i] = clampByte(cr * (1 - amt) + br * amt);
      dst[i + 1] = clampByte(cg * (1 - amt) + bg * amt);
      dst[i + 2] = clampByte(cb * (1 - amt) + bb * amt);
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Automatic white-balance & paper tint removal using high-percentile neutral channel scaling
 * (removes yellow warm-bulb tint or blue shadow cast cleanly).
 */
function applyAutoWhiteBalance(data: Uint8ClampedArray): void {
  const sampleStep = Math.max(4, Math.floor(data.length / 4 / 16000) * 4);
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (let i = 0; i < data.length; i += sampleStep) {
    rs.push(data[i]);
    gs.push(data[i + 1]);
    bs.push(data[i + 2]);
  }
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const hiIdx = Math.min(rs.length - 1, Math.floor(rs.length * 0.9));
  const rHi = Math.max(85, rs[hiIdx] || 220);
  const gHi = Math.max(85, gs[hiIdx] || 220);
  const bHi = Math.max(85, bs[hiIdx] || 220);
  const target = Math.max(rHi, gHi, bHi, 215);
  const gR = Math.min(1.55, target / rHi);
  const gG = Math.min(1.55, target / gHi);
  const gB = Math.min(1.55, target / bHi);

  for (let i = 0; i < data.length; i += 4) {
    data[i] = clampByte(data[i] * gR);
    data[i + 1] = clampByte(data[i + 1] * gG);
    data[i + 2] = clampByte(data[i + 2] * gB);
  }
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

  if (filter === 'denoise') {
    // Clean bilateral smoothing + subtle paper lift so grainy low-light photos look crisp
    applyEdgePreservingDenoise(canvas, 78);
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    applyAutoWhiteBalance(data);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = clampByte((data[i] - 128) * 1.12 + 134);
      data[i + 1] = clampByte((data[i + 1] - 128) * 1.12 + 134);
      data[i + 2] = clampByte((data[i + 2] - 128) * 1.12 + 134);
    }
    ctx.putImageData(imgData, 0, 0);
    return;
  }

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  if (filter === 'color_correct') {
    applyAutoWhiteBalance(data);
    // Gentle midtone gamma brighten + crisp neutral paper floor
    for (let i = 0; i < data.length; i += 4) {
      let r = Math.pow(data[i] / 255, 0.92) * 255;
      let g = Math.pow(data[i + 1] / 255, 0.92) * 255;
      let b = Math.pow(data[i + 2] / 255, 0.92) * 255;
      const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
      r = lum + (r - lum) * 1.08;
      g = lum + (g - lum) * 1.08;
      b = lum + (b - lum) * 1.08;
      data[i] = clampByte((r - 128) * 1.12 + 132);
      data[i + 1] = clampByte((g - 128) * 1.12 + 132);
      data[i + 2] = clampByte((b - 128) * 1.12 + 132);
    }
    ctx.putImageData(imgData, 0, 0);
    return;
  }

  if (filter === 'bright_color' || filter === 'vivid') {
    applyAutoWhiteBalance(data);
    const satBoost = filter === 'vivid' ? 1.42 : 1.26;
    const gamma = filter === 'bright_color' ? 0.82 : 0.92;
    const contrast = filter === 'vivid' ? 1.26 : 1.14;
    for (let i = 0; i < data.length; i += 4) {
      let r = Math.pow(data[i] / 255, gamma) * 255;
      let g = Math.pow(data[i + 1] / 255, gamma) * 255;
      let b = Math.pow(data[i + 2] / 255, gamma) * 255;
      r = (r - 128) * contrast + 132;
      g = (g - 128) * contrast + 132;
      b = (b - 128) * contrast + 132;
      const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
      data[i] = clampByte(lum + (r - lum) * satBoost);
      data[i + 1] = clampByte(lum + (g - lum) * satBoost);
      data[i + 2] = clampByte(lum + (b - lum) * satBoost);
    }
    ctx.putImageData(imgData, 0, 0);
    return;
  }

  if (filter === 'photo_doc') {
    // Hybrid: whiten low-chroma paper background while keeping photos/ID cards/stamps natural
    const bg = buildBackgroundMap(canvas);
    applyAutoWhiteBalance(data);
    for (let i = 0; i < data.length; i += 4) {
      const r0 = data[i];
      const g0 = data[i + 1];
      const b0 = data[i + 2];
      const chroma = Math.max(r0, g0, b0) - Math.min(r0, g0, b0);
      const bgLum = Math.max(72, bg[i]);
      const ratio = 248 / bgLum;

      if (chroma < 32) {
        // Likely neutral paper / text region -> flatten shadow cleanly
        const r = clampByte(r0 * ratio);
        const g = clampByte(g0 * ratio);
        const b = clampByte(b0 * ratio);
        const mix = 1 - Math.min(1, chroma / 32);
        data[i] = clampByte(r0 * (1 - mix) + r * mix);
        data[i + 1] = clampByte(g0 * (1 - mix) + g * mix);
        data[i + 2] = clampByte(b0 * (1 - mix) + b * mix);
      } else {
        // Saturated photo/stamp/ID region -> gently brighten without blowing highlights
        const lum = r0 * 0.2126 + g0 * 0.7152 + b0 * 0.0722;
        const r = clampByte(lum + (r0 - lum) * 1.12) * 1.04;
        const g = clampByte(lum + (g0 - lum) * 1.12) * 1.04;
        const b = clampByte(lum + (b0 - lum) * 1.12) * 1.04;
        data[i] = clampByte(r);
        data[i + 1] = clampByte(g);
        data[i + 2] = clampByte(b);
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return;
  }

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
  const denoise = adjustments?.denoise ?? 0;

  if (denoise > 0) {
    applyEdgePreservingDenoise(canvas, denoise);
  }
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
 * Automatic horizontal text-line skew detector using projection-profile variance maximization.
 * Returns the correction rotation angle in degrees (-12..+12) to make crooked lines perfectly level.
 */
export async function detectTextSkewAngle(
  rawDataUrl: string,
  rotation: 0 | 90 | 180 | 270,
  cropQuad?: ScanQuad | null
): Promise<number> {
  const hasCrop = Boolean(cropQuad && !isFullQuad(cropQuad));
  let { canvas } = await renderRotatedRawCanvas(rawDataUrl, rotation, hasCrop ? 700 : 380);
  if (hasCrop && cropQuad) {
    canvas = warpPerspectiveCanvas(canvas, cropQuad, 380);
  }

  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || w < 60 || h < 60) return 0;

  const data = ctx.getImageData(0, 0, w, h).data;
  const gray = new Float32Array(w * h);
  let sumLum = 0;
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    const l = data[idx] * 0.2126 + data[idx + 1] * 0.7152 + data[idx + 2] * 0.0722;
    gray[i] = l;
    sumLum += l;
  }
  const meanLum = sumLum / (w * h);
  const inkThresh = Math.max(60, meanLum * 0.74);

  // Sample sparse ink points inside the inner 84% of the page (avoid border shadows)
  const xPts: number[] = [];
  const yPts: number[] = [];
  const cx = w * 0.5;
  const cy = h * 0.5;
  const x0 = Math.floor(w * 0.08);
  const x1 = Math.floor(w * 0.92);
  const y0 = Math.floor(h * 0.08);
  const y1 = Math.floor(h * 0.92);

  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      if (gray[y * w + x] < inkThresh) {
        xPts.push(x - cx);
        yPts.push(y - cy);
      }
    }
  }
  if (xPts.length < 180) return 0;

  const diag = Math.ceil(Math.hypot(w, h));
  const bins = new Int32Array(diag + 2);
  const scoreAngle = (deg: number): number => {
    const rad = (deg * Math.PI) / 180;
    const sinA = Math.sin(rad);
    const cosA = Math.cos(rad);
    bins.fill(0);
    const half = diag >> 1;
    for (let i = 0; i < xPts.length; i++) {
      const ry = Math.round(xPts[i] * sinA + yPts[i] * cosA) + half;
      if (ry >= 0 && ry < diag) bins[ry]++;
    }
    // Variance of squared row sums peaks sharply when horizontal lines of text align
    let energy = 0;
    for (let b = 0; b < diag; b++) {
      const v = bins[b];
      energy += v * v;
    }
    return energy;
  };

  let bestAngle = 0;
  let bestEnergy = scoreAngle(0);

  // Coarse search (-12..+12 step 1.5 deg)
  for (let deg = -12; deg <= 12; deg += 1.5) {
    const e = scoreAngle(deg);
    if (e > bestEnergy) {
      bestEnergy = e;
      bestAngle = deg;
    }
  }

  // Fine search around peak (step 0.25 deg)
  const fStart = Math.max(-12, bestAngle - 1.5);
  const fEnd = Math.min(12, bestAngle + 1.5);
  for (let deg = fStart; deg <= fEnd; deg += 0.25) {
    const e = scoreAngle(deg);
    if (e > bestEnergy) {
      bestEnergy = e;
      bestAngle = deg;
    }
  }

  // Ignore negligible sub-0.4° noise
  return Math.abs(bestAngle) < 0.4 ? 0 : Math.round(bestAngle * 2) / 2;
}

/**
 * Separable box blur on a Float32Array (in-place ping-pong) to erase fine fabric/tablecloth
 * textures and small printed text while keeping sharp macro paper boundaries.
 */
function smoothField(src: Float32Array, w: number, h: number, radius: number, passes = 2): Float32Array {
  let curr = new Float32Array(src);
  let tmp = new Float32Array(w * h);
  let next = new Float32Array(w * h);

  for (let p = 0; p < passes; p++) {
    // Horizontal pass
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      let cnt = 0;
      for (let x = 0; x <= Math.min(w - 1, radius); x++) {
        sum += curr[row + x];
        cnt++;
      }
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / cnt;
        const addX = x + radius + 1;
        const subX = x - radius;
        if (addX < w) {
          sum += curr[row + addX];
          cnt++;
        }
        if (subX >= 0) {
          sum -= curr[row + subX];
          cnt--;
        }
      }
    }
    // Vertical pass
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let cnt = 0;
      for (let y = 0; y <= Math.min(h - 1, radius); y++) {
        sum += tmp[y * w + x];
        cnt++;
      }
      for (let y = 0; y < h; y++) {
        next[y * w + x] = sum / cnt;
        const addY = y + radius + 1;
        const subY = y - radius;
        if (addY < h) {
          sum += tmp[addY * w + x];
          cnt++;
        }
        if (subY >= 0) {
          sum -= tmp[subY * w + x];
          cnt--;
        }
      }
    }
    const swap = curr;
    curr = next;
    next = swap;
  }
  return curr;
}

/** Compute Otsu optimal binary threshold on a Float32Array normalized to 0..255. */
function computeOtsuThreshold(values: Float32Array): { threshold: number; minV: number; maxV: number; p85: number } {
  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const span = maxV - minV;
  if (span < 1e-3) {
    return { threshold: minV, minV, maxV, p85: maxV };
  }

  const hist = new Uint32Array(256);
  const scale = 255 / span;
  for (let i = 0; i < values.length; i++) {
    const b = Math.max(0, Math.min(255, Math.round((values[i] - minV) * scale)));
    hist[b]++;
  }

  const total = values.length;
  let sumAll = 0;
  let accP85 = 0;
  let p85Bin = 216;
  let gotP85 = false;
  for (let b = 0; b < 256; b++) {
    sumAll += b * hist[b];
    accP85 += hist[b];
    if (!gotP85 && accP85 >= total * 0.85) {
      p85Bin = b;
      gotP85 = true;
    }
  }

  let sumBg = 0;
  let wBg = 0;
  let maxVar = -1;
  let bestBin = 128;

  for (let b = 0; b < 256; b++) {
    wBg += hist[b];
    if (wBg === 0) continue;
    const wFg = total - wBg;
    if (wFg === 0) break;
    sumBg += b * hist[b];
    const mBg = sumBg / wBg;
    const mFg = (sumAll - sumBg) / wFg;
    const diff = mBg - mFg;
    const between = wBg * wFg * diff * diff;
    if (between > maxVar) {
      maxVar = between;
      bestBin = b;
    }
  }

  return {
    threshold: minV + (bestBin / 255) * span,
    minV,
    maxV,
    p85: minV + (p85Bin / 255) * span,
  };
}

/** Fast square morphological dilate or erode on binary mask (0/1). */
function morphBinary(mask: Uint8Array, w: number, h: number, radius: number, dilate: boolean): Uint8Array {
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  const target = dilate ? 1 : 0;
  const fill = dilate ? 0 : 1;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let hit = false;
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      for (let kx = x0; kx <= x1; kx++) {
        if (mask[row + kx] === target) {
          hit = true;
          break;
        }
      }
      tmp[row + x] = hit ? target : fill;
    }
  }

  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x++) {
      let hit = false;
      for (let ky = y0; ky <= y1; ky++) {
        if (tmp[ky * w + x] === target) {
          hit = true;
          break;
        }
      }
      out[y * w + x] = hit ? target : fill;
    }
  }
  return out;
}

/** Extract the best centered connected component and fill any interior text/QR holes. */
function extractLargestCenteredComponent(mask: Uint8Array, w: number, h: number): { comp: Uint8Array; area: number } | null {
  const total = w * h;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  const cx0 = Math.floor(w * 0.25);
  const cx1 = Math.floor(w * 0.75);
  const cy0 = Math.floor(h * 0.25);
  const cy1 = Math.floor(h * 0.75);

  let bestLabel = 0;
  let bestScore = 0;
  let bestArea = 0;
  const labels = new Int32Array(total);
  let nextLabel = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x;
      if (!mask[start] || visited[start]) continue;
      nextLabel++;
      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;
      labels[start] = nextLabel;

      let area = 0;
      let centerHits = 0;
      let touchesBorderCount = 0;

      while (head < tail) {
        const idx = queue[head++];
        const py = (idx / w) | 0;
        const px = idx - py * w;
        area++;
        if (px >= cx0 && px <= cx1 && py >= cy0 && py <= cy1) centerHits++;
        if (px === 0 || py === 0 || px === w - 1 || py === h - 1) touchesBorderCount++;

        if (px > 0 && mask[idx - 1] && !visited[idx - 1]) {
          visited[idx - 1] = 1;
          labels[idx - 1] = nextLabel;
          queue[tail++] = idx - 1;
        }
        if (px < w - 1 && mask[idx + 1] && !visited[idx + 1]) {
          visited[idx + 1] = 1;
          labels[idx + 1] = nextLabel;
          queue[tail++] = idx + 1;
        }
        if (py > 0 && mask[idx - w] && !visited[idx - w]) {
          visited[idx - w] = 1;
          labels[idx - w] = nextLabel;
          queue[tail++] = idx - w;
        }
        if (py < h - 1 && mask[idx + w] && !visited[idx + w]) {
          visited[idx + w] = 1;
          labels[idx + w] = nextLabel;
          queue[tail++] = idx + w;
        }
      }

      const frac = area / total;
      if (frac < 0.11 || frac > 0.94) continue;
      // Penalize background leaks that wrap along most of the image frame border
      const borderRatio = touchesBorderCount / (2 * (w + h));
      if (borderRatio > 0.58) continue;

      const centerRatio = centerHits / Math.max(1, area);
      const score = area * (0.25 + centerRatio * 0.75) * (1 - Math.min(0.65, borderRatio));
      if (score > bestScore) {
        bestScore = score;
        bestLabel = nextLabel;
        bestArea = area;
      }
    }
  }

  if (bestLabel === 0) return null;

  const comp = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (labels[i] === bestLabel) comp[i] = 1;
  }

  // Fill interior holes via exterior flood fill from border 0s
  const outside = new Uint8Array(total);
  let head = 0;
  let tail = 0;
  const pushIfZero = (idx: number) => {
    if (!comp[idx] && !outside[idx]) {
      outside[idx] = 1;
      queue[tail++] = idx;
    }
  };
  for (let x = 0; x < w; x++) {
    pushIfZero(x);
    pushIfZero((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    pushIfZero(y * w);
    pushIfZero(y * w + w - 1);
  }
  while (head < tail) {
    const idx = queue[head++];
    const py = (idx / w) | 0;
    const px = idx - py * w;
    if (px > 0) pushIfZero(idx - 1);
    if (px < w - 1) pushIfZero(idx + 1);
    if (py > 0) pushIfZero(idx - w);
    if (py < h - 1) pushIfZero(idx + w);
  }
  let filledArea = bestArea;
  for (let i = 0; i < total; i++) {
    if (!comp[i] && !outside[i]) {
      comp[i] = 1;
      filledArea++;
    }
  }

  return { comp, area: filledArea };
}

/** 2D Convex Hull using Andrew's monotone chain. */
function computeConvexHull(pts: ScanPoint[]): ScanPoint[] {
  if (pts.length <= 3) return pts.slice();
  const sorted = pts.slice().sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const cross = (o: ScanPoint, a: ScanPoint, b: ScanPoint) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: ScanPoint[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: ScanPoint[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Simplify convex polygon down to targetCount vertices by dropping smallest-area triangles. */
function simplifyHullToMaxVertices(hull: ScanPoint[], maxVerts: number): ScanPoint[] {
  const verts = hull.slice();
  while (verts.length > maxVerts) {
    let minArea = Infinity;
    let dropIdx = 0;
    const n = verts.length;
    for (let i = 0; i < n; i++) {
      const a = verts[(i - 1 + n) % n];
      const b = verts[i];
      const c = verts[(i + 1) % n];
      const area = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
      if (area < minArea) {
        minArea = area;
        dropIdx = i;
      }
    }
    verts.splice(dropIdx, 1);
  }
  return verts;
}

/** Find the maximum-area quadrilateral inscribed in a small convex hull. */
function findMaxAreaInscribedQuad(hull: ScanPoint[]): ScanQuad | null {
  const n = hull.length;
  if (n < 4) return null;
  let bestArea = -1;
  let best: [ScanPoint, ScanPoint, ScanPoint, ScanPoint] | null = null;

  for (let a = 0; a < n - 3; a++) {
    const pa = hull[a];
    for (let b = a + 1; b < n - 2; b++) {
      const pb = hull[b];
      for (let c = b + 1; c < n - 1; c++) {
        const pc = hull[c];
        const abc = Math.abs((pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x));
        for (let d = c + 1; d < n; d++) {
          const pd = hull[d];
          const acd = Math.abs((pc.x - pa.x) * (pd.y - pa.y) - (pc.y - pa.y) * (pd.x - pa.x));
          const area = abc + acd;
          if (area > bestArea) {
            bestArea = area;
            best = [pa, pb, pc, pd];
          }
        }
      }
    }
  }
  return best ? orderQuadPoints(best) : null;
}

/**
 * Total least-squares (2D PCA) line fit: returns normalized line a*x + b*y + c = 0.
 */
function fitLineTLS(pts: ScanPoint[]): { a: number; b: number; c: number } | null {
  if (pts.length < 6) return null;
  let mx = 0;
  let my = 0;
  for (const p of pts) {
    mx += p.x;
    my += p.y;
  }
  mx /= pts.length;
  my /= pts.length;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of pts) {
    const dx = p.x - mx;
    const dy = p.y - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }

  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  // Smallest variance direction (normal) is perpendicular to principal axis theta
  const nx = -Math.sin(theta);
  const ny = Math.cos(theta);
  return { a: nx, b: ny, c: -(nx * mx + ny * my) };
}

function intersectLines(
  l1: { a: number; b: number; c: number },
  l2: { a: number; b: number; c: number }
): ScanPoint | null {
  const det = l1.a * l2.b - l2.a * l1.b;
  if (Math.abs(det) < 1e-6) return null;
  return {
    x: (l1.b * l2.c - l2.b * l1.c) / det,
    y: (l2.a * l1.c - l1.a * l2.c) / det,
  };
}

/** Check whether a point lies inside a convex quad [TL, TR, BR, BL] (pixel coords). */
function pointInQuad(px: number, py: number, q: ScanQuad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const cross = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
    if (Math.abs(cross) < 1e-4) continue;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return sign !== 0;
}

/** Check all 4 interior angles lie in [minDeg, maxDeg]. */
function hasValidQuadAngles(q: ScanQuad, minDeg = 42, maxDeg = 138): boolean {
  for (let i = 0; i < 4; i++) {
    const prev = q[(i + 3) % 4];
    const curr = q[i];
    const next = q[(i + 1) % 4];
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const m1 = Math.hypot(v1x, v1y);
    const m2 = Math.hypot(v2x, v2y);
    if (m1 < 12 || m2 < 12) return false;
    const cosA = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (m1 * m2)));
    const deg = (Math.acos(cosA) * 180) / Math.PI;
    if (deg < minDeg || deg > maxDeg) return false;
  }
  return true;
}

/**
 * Refine rough quad vertices by fitting straight TLS lines to boundary pixels along each edge
 * and intersecting adjacent edges for crisp, straight document corners.
 */
function refineQuadWithEdgeLines(rough: ScanQuad, boundary: ScanPoint[], w: number, h: number): ScanQuad {
  const lines: Array<{ a: number; b: number; c: number } | null> = [];
  const distTol = Math.max(4, Math.min(w, h) * 0.03);

  for (let i = 0; i < 4; i++) {
    const A = rough[i];
    const B = rough[(i + 1) % 4];
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const len = Math.hypot(dx, dy);
    if (len < 16) {
      lines.push(null);
      continue;
    }
    const lenSq = len * len;
    const edgePts: ScanPoint[] = [];
    for (const p of boundary) {
      const t = ((p.x - A.x) * dx + (p.y - A.y) * dy) / lenSq;
      if (t < 0.1 || t > 0.9) continue; // skip rounded/shadowed corner tips
      const projX = A.x + t * dx;
      const projY = A.y + t * dy;
      if (Math.hypot(p.x - projX, p.y - projY) <= distTol) {
        edgePts.push(p);
      }
    }
    lines.push(fitLineTLS(edgePts));
  }

  if (lines.some((l) => l === null)) return rough;
  const c0 = intersectLines(lines[3]!, lines[0]!);
  const c1 = intersectLines(lines[0]!, lines[1]!);
  const c2 = intersectLines(lines[1]!, lines[2]!);
  const c3 = intersectLines(lines[2]!, lines[3]!);
  if (!c0 || !c1 || !c2 || !c3) return rough;

  const refined = orderQuadPoints([
    { x: Math.max(0, Math.min(w - 1, c0.x)), y: Math.max(0, Math.min(h - 1, c0.y)) },
    { x: Math.max(0, Math.min(w - 1, c1.x)), y: Math.max(0, Math.min(h - 1, c1.y)) },
    { x: Math.max(0, Math.min(w - 1, c2.x)), y: Math.max(0, Math.min(h - 1, c2.y)) },
    { x: Math.max(0, Math.min(w - 1, c3.x)), y: Math.max(0, Math.min(h - 1, c3.y)) },
  ]);

  if (!isConvexQuad(refined) || !hasValidQuadAngles(refined, 42, 138)) return rough;

  // Guard against wild intersections shooting far from rough hull corners
  const maxDrift = Math.min(w, h) * 0.12;
  for (let i = 0; i < 4; i++) {
    if (Math.hypot(refined[i].x - rough[i].x, refined[i].y - rough[i].y) > maxDrift) {
      return rough;
    }
  }
  return refined;
}

/**
 * Measure RGB color/luminance step contrast across all 4 edges (inside paper vs outside desk/mat).
 */
function scoreQuadEdgeContrast(q: ScanQuad, rArr: Float32Array, gArr: Float32Array, bArr: Float32Array, w: number, h: number): number {
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) * 0.25;
  const cy = (q[0].y + q[1].y + q[2].y + q[3].y) * 0.25;
  const probeDist = Math.max(4, Math.min(w, h) * 0.025);
  let totalEdgeScore = 0;

  for (let i = 0; i < 4; i++) {
    const A = q[i];
    const B = q[(i + 1) % 4];
    const ex = B.x - A.x;
    const ey = B.y - A.y;
    const len = Math.hypot(ex, ey);
    if (len < 10) return 0;

    // Outward unit normal pointing away from centroid
    let nx = -ey / len;
    let ny = ex / len;
    const midX = (A.x + B.x) * 0.5;
    const midY = (A.y + B.y) * 0.5;
    if (nx * (midX - cx) + ny * (midY - cy) < 0) {
      nx = -nx;
      ny = -ny;
    }

    let sumDiff = 0;
    let count = 0;
    for (let s = 1; s <= 10; s++) {
      const t = s / 11;
      const bx = A.x + ex * t;
      const by = A.y + ey * t;
      const ix = Math.round(bx - nx * probeDist);
      const iy = Math.round(by - ny * probeDist);
      const ox = Math.round(bx + nx * probeDist);
      const oy = Math.round(by + ny * probeDist);
      if (ix < 0 || ix >= w || iy < 0 || iy >= h || ox < 0 || ox >= w || oy < 0 || oy >= h) continue;
      const ii = iy * w + ix;
      const oi = oy * w + ox;
      const dist = Math.hypot(rArr[ii] - rArr[oi], gArr[ii] - gArr[oi], bArr[ii] - bArr[oi]);
      sumDiff += dist;
      count++;
    }
    if (count > 0) {
      totalEdgeScore += Math.min(1, sumDiff / count / 95);
    }
  }
  return totalEdgeScore / 4;
}

/**
 * Automatic CamScanner-grade document detector:
 * 1. Suppresses woven tablecloth/mat & wood grain textures via multi-pass smoothing.
 * 2. Segments the sheet using 3 complementary channels (Whiteness, Color-Distance from border, Luminance).
 * 3. Extracts the largest centered connected component and fills interior text/QR holes.
 * 4. Fits a rotated quadrilateral via Convex Hull -> Max-Area Inscribed Quad -> TLS Line Intersection.
 * 5. Validates strict IoU match, geometry angles, and 4-edge RGB step contrast (zero fake crops!).
 */
export async function detectDocumentQuad(
  rawDataUrl: string,
  rotation: 0 | 90 | 180 | 270
): Promise<ScanQuad | null> {
  const { canvas, width: w, height: h } = await renderRotatedRawCanvas(rawDataUrl, rotation, 240);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || w < 48 || h < 48) return null;

  const total = w * h;
  const imgData = ctx.getImageData(0, 0, w, h).data;
  const rRaw = new Float32Array(total);
  const gRaw = new Float32Array(total);
  const bRaw = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    rRaw[i] = imgData[idx];
    gRaw[i] = imgData[idx + 1];
    bRaw[i] = imgData[idx + 2];
  }

  // Smooth RGB heavily to dissolve patterned tablecloths, mats, wood grain & printed body text
  const rBlur = smoothField(rRaw, w, h, 2, 3);
  const gBlur = smoothField(gRaw, w, h, 2, 3);
  const bBlur = smoothField(bRaw, w, h, 2, 3);

  // Estimate border background median color
  const brR: number[] = [];
  const brG: number[] = [];
  const brB: number[] = [];
  const stepX = Math.max(1, Math.floor(w / 24));
  const stepY = Math.max(1, Math.floor(h / 24));
  for (let x = 0; x < w; x += stepX) {
    const t = x;
    const bt = (h - 1) * w + x;
    brR.push(rBlur[t], rBlur[bt]);
    brG.push(gBlur[t], gBlur[bt]);
    brB.push(bBlur[t], bBlur[bt]);
  }
  for (let y = 0; y < h; y += stepY) {
    const lf = y * w;
    const rt = y * w + (w - 1);
    brR.push(rBlur[lf], rBlur[rt]);
    brG.push(gBlur[lf], gBlur[rt]);
    brB.push(bBlur[lf], bBlur[rt]);
  }
  brR.sort((a, b) => a - b);
  brG.sort((a, b) => a - b);
  brB.sort((a, b) => a - b);
  const midIdx = Math.floor(brR.length * 0.5);
  const bgR = brR[midIdx] ?? 120;
  const bgG = brG[midIdx] ?? 120;
  const bgB = brB[midIdx] ?? 120;

  // Build 3 complementary scalar paper-likelihood maps
  const whiteness = new Float32Array(total);
  const colorDist = new Float32Array(total);
  const lum = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const r = rBlur[i];
    const g = gBlur[i];
    const b = bBlur[i];
    const l = r * 0.2126 + g * 0.7152 + b * 0.0722;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    lum[i] = l;
    // Penalize tinted/warm woven mats & wood strongly so neutral white paper pops out cleanly
    whiteness[i] = l - chroma * 1.65;
    colorDist[i] = Math.hypot(r - bgR, g - bgG, b - bgB);
  }

  // Generate candidate binary thresholds across all 3 maps
  const candidates: Uint8Array[] = [];
  const pushMask = (field: Float32Array, thresh: number) => {
    const m = new Uint8Array(total);
    let ones = 0;
    for (let i = 0; i < total; i++) {
      if (field[i] >= thresh) {
        m[i] = 1;
        ones++;
      }
    }
    const frac = ones / total;
    if (frac >= 0.13 && frac <= 0.9) candidates.push(m);
  };

  for (const field of [whiteness, colorDist, lum]) {
    const stats = computeOtsuThreshold(field);
    if (stats.maxV - stats.minV < 14) continue;
    pushMask(field, stats.threshold);
    // Stricter threshold peels off light patterned mats around bright white paper
    pushMask(field, stats.threshold + (stats.p85 - stats.threshold) * 0.28);
  }

  let bestQuad: ScanQuad | null = null;
  let bestScore = 0;

  for (const rawMask of candidates) {
    // Close ink/text gaps, then open thin bridges to bright mat patterns
    const closed = morphBinary(rawMask, w, h, 2, true);
    const closedBack = morphBinary(closed, w, h, 2, false);
    const opened = morphBinary(closedBack, w, h, 2, false);
    const clean = morphBinary(opened, w, h, 2, true);

    const extracted = extractLargestCenteredComponent(clean, w, h);
    if (!extracted) continue;
    const { comp } = extracted;

    // Extract outer boundary pixels
    const boundary: ScanPoint[] = [];
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const i = row + x;
        if (!comp[i]) continue;
        if (!comp[i - 1] || !comp[i + 1] || !comp[i - w] || !comp[i + w]) {
          boundary.push({ x, y });
        }
      }
    }
    if (boundary.length < 30) continue;

    const hull = computeConvexHull(boundary);
    if (hull.length < 4) continue;
    const simplified = simplifyHullToMaxVertices(hull, 14);
    const rough = findMaxAreaInscribedQuad(simplified);
    if (!rough) continue;
    if (!isConvexQuad(rough) || !hasValidQuadAngles(rough, 42, 138)) continue;

    const refined = refineQuadWithEdgeLines(rough, boundary, w, h);
    const normQuad: ScanQuad = [
      { x: clamp01(refined[0].x / (w - 1)), y: clamp01(refined[0].y / (h - 1)) },
      { x: clamp01(refined[1].x / (w - 1)), y: clamp01(refined[1].y / (h - 1)) },
      { x: clamp01(refined[2].x / (w - 1)), y: clamp01(refined[2].y / (h - 1)) },
      { x: clamp01(refined[3].x / (w - 1)), y: clamp01(refined[3].y / (h - 1)) },
    ];
    const areaFrac = quadArea(normQuad);
    if (areaFrac < 0.14 || areaFrac > 0.91 || isFullQuad(normQuad)) continue;

    // Compute IoU between fitted quad and connected paper blob (sampled every 3px for speed)
    let inter = 0;
    let uni = 0;
    for (let y = 0; y < h; y += 3) {
      for (let x = 0; x < w; x += 3) {
        const inComp = comp[y * w + x] === 1;
        const inQuad = pointInQuad(x, y, refined);
        if (inComp && inQuad) inter++;
        if (inComp || inQuad) uni++;
      }
    }
    const iou = uni > 0 ? inter / uni : 0;
    if (iou < 0.78) continue;

    const edgeContrast = scoreQuadEdgeContrast(refined, rBlur, gBlur, bBlur, w, h);
    if (edgeContrast < 0.16) continue;

    const score = iou * 0.56 + edgeContrast * 0.36 + (1 - Math.abs(areaFrac - 0.55) * 0.5) * 0.08;
    if (score > bestScore) {
      bestScore = score;
      bestQuad = normQuad;
    }
  }

  return bestQuad;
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
