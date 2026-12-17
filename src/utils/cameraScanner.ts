import { jsPDF } from 'jspdf';

export type ScanFilterMode = 'document' | 'bw' | 'grayscale' | 'original';
export type ScanPageSizeMode = 'a4' | 'fit';

export interface ScannedPageItem {
  id: string;
  rawDataUrl: string;
  previewDataUrl: string;
  filter: ScanFilterMode;
  rotation: 0 | 90 | 180 | 270;
  width: number;
  height: number;
  capturedAt: number;
}

export const SCAN_FILTER_OPTIONS: Array<{
  id: ScanFilterMode;
  label: string;
  desc: string;
}> = [
  { id: 'document', label: 'Dokumen Cerah', desc: 'Kertas lebih putih, tulisan lebih tajam' },
  { id: 'bw', label: 'Hitam Putih', desc: 'Kontras tinggi mirip hasil fotokopi bersih' },
  { id: 'grayscale', label: 'Abu-abu', desc: 'Monokrom halus untuk teks & stempel' },
  { id: 'original', label: 'Warna Asli', desc: 'Tanpa perubahan warna kamera' },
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

/**
 * Apply document enhancement filters (Magic Document Color, High-Contrast B&W, Grayscale, or Original)
 * directly on an offscreen 2D canvas.
 */
function applyDocumentFilter(ctx: CanvasRenderingContext2D, width: number, height: number, filter: ScanFilterMode): void {
  if (filter === 'original') return;
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  if (filter === 'grayscale') {
    for (let i = 0; i < data.length; i += 4) {
      const lum = Math.round(data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722);
      // Slight contrast lift for cleaner paper background
      const lifted = clampByte(Math.round((lum - 128) * 1.18 + 138));
      data[i] = lifted;
      data[i + 1] = lifted;
      data[i + 2] = lifted;
    }
    ctx.putImageData(imgData, 0, 0);
    return;
  }

  if (filter === 'document') {
    // Magic Document Color: sample 85th-percentile paper brightness for adaptive white-balance lift
    const hist = new Uint32Array(256);
    const step = Math.max(4, Math.floor(data.length / 4 / 15000) * 4);
    let sampleCount = 0;
    for (let i = 0; i < data.length; i += step) {
      const lum = Math.round(data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722);
      hist[lum]++;
      sampleCount++;
    }
    let accum = 0;
    let whitePoint = 225;
    const targetWhiteIdx = Math.floor(sampleCount * 0.85);
    for (let b = 0; b < 256; b++) {
      accum += hist[b];
      if (accum >= targetWhiteIdx) {
        whitePoint = Math.max(150, Math.min(245, b));
        break;
      }
    }
    const blackPoint = Math.max(12, Math.round(whitePoint * 0.14));
    const span = Math.max(40, whitePoint - blackPoint);

    for (let i = 0; i < data.length; i += 4) {
      const r = clampByte(Math.round(((data[i] - blackPoint) / span) * 255));
      const g = clampByte(Math.round(((data[i + 1] - blackPoint) / span) * 255));
      const b = clampByte(Math.round(((data[i + 2] - blackPoint) / span) * 255));
      // Mild saturation & contrast boost so stamps/colored text stay vivid while paper turns crisp white
      const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
      if (lum > 224) {
        data[i] = Math.min(255, Math.round(r * 0.35 + 255 * 0.65));
        data[i + 1] = Math.min(255, Math.round(g * 0.35 + 255 * 0.65));
        data[i + 2] = Math.min(255, Math.round(b * 0.35 + 255 * 0.65));
      } else {
        data[i] = clampByte(Math.round(lum + (r - lum) * 1.15));
        data[i + 1] = clampByte(Math.round(lum + (g - lum) * 1.15));
        data[i + 2] = clampByte(Math.round(lum + (b - lum) * 1.15));
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return;
  }

  if (filter === 'bw') {
    // Adaptive threshold B&W document scan
    let sumLum = 0;
    let count = 0;
    const step = Math.max(4, Math.floor(data.length / 4 / 20000) * 4);
    for (let i = 0; i < data.length; i += step) {
      sumLum += data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
      count++;
    }
    const meanLum = count > 0 ? sumLum / count : 145;
    const threshold = Math.max(95, Math.min(185, meanLum * 0.84));
    const softBand = 24;

    for (let i = 0; i < data.length; i += 4) {
      const lum = data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
      let val: number;
      if (lum >= threshold + softBand) {
        val = 255;
      } else if (lum <= threshold - softBand) {
        val = 14;
      } else {
        const t = (lum - (threshold - softBand)) / (softBand * 2);
        val = clampByte(Math.round(14 + t * t * (3 - 2 * t) * 241));
      }
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = val;
    }
    ctx.putImageData(imgData, 0, 0);
  }
}

/**
 * Render a scanned image with rotation + filter at a bounded max dimension.
 */
export async function renderProcessedScanDataUrl(
  rawDataUrl: string,
  filter: ScanFilterMode,
  rotation: 0 | 90 | 180 | 270,
  maxDimension = 1600,
  jpegQuality = 0.88
): Promise<{ dataUrl: string; width: number; height: number }> {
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

  applyDocumentFilter(ctx, canvas.width, canvas.height, filter);

  return {
    dataUrl: canvas.toDataURL('image/jpeg', jpegQuality),
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * Capture a crisp frame directly from a live HTMLVideoElement.
 */
export function captureFrameFromVideo(video: HTMLVideoElement, maxDimension = 1800): string {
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
export async function readImageFileAsScanDataUrl(file: File, maxDimension = 1800): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
  const processed = await renderProcessedScanDataUrl(rawUrl, 'original', 0, maxDimension, 0.94);
  return processed.dataUrl;
}

function sanitizeScanFileName(name: string): string {
  const clean = name.trim().replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '_');
  return clean || `Scan_Dokumen_${new Date().toISOString().slice(0, 10)}`;
}

/**
 * Compile multiple scanned pages into a single multi-page PDF Blob & File.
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
  const quality = Math.max(0.55, Math.min(0.96, options.jpegQuality ?? 0.88));
  let pdf: jsPDF | null = null;

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    onProgress?.(
      Math.round(8 + ((i + 0.5) / pages.length) * 84),
      `Memproses halaman scan ${i + 1} dari ${pages.length}...`
    );

    const rendered = await renderProcessedScanDataUrl(
      page.rawDataUrl,
      page.filter,
      page.rotation,
      1800,
      quality
    );

    const isLandscape = rendered.width > rendered.height;
    const orient: 'p' | 'l' = isLandscape ? 'l' : 'p';

    if (options.pageSizeMode === 'a4') {
      // Standard A4 in points (595.28 x 841.89 pt)
      const pageW = isLandscape ? 841.89 : 595.28;
      const pageH = isLandscape ? 595.28 : 841.89;
      const margin = 16;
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
      // Exact photo aspect ratio scaled to A4-equivalent width (~595 pt)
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
    creator: 'PDF Studio Pro Camera Scanner',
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
