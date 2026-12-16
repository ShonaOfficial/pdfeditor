import { jsPDF } from 'jspdf';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PdfDocument } from '../types/pdf';
import { renderPageToExportCanvas } from './pdfExporter';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type CompressionLevel = 'small' | 'normal' | 'high';

export interface CompressionPresetConfig {
  id: CompressionLevel;
  label: string;
  badge: string;
  description: string;
  quality: number; // 15..100 (%)
  dpi: number; // 72..240 DPI
}

export const COMPRESSION_PRESETS: Record<CompressionLevel, CompressionPresetConfig> = {
  small: {
    id: 'small',
    label: 'Small',
    badge: 'Ukuran Terkecil',
    description: 'Kompresi tinggi — paling ringan untuk WhatsApp, email, & unggah cepat.',
    quality: 45,
    dpi: 96,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    badge: 'Seimbang',
    description: 'Keseimbangan ideal antara ukuran file hemat dan teks tetap tajam.',
    quality: 72,
    dpi: 135,
  },
  high: {
    id: 'high',
    label: 'High',
    badge: 'Kualitas Tinggi',
    description: 'Detail gambar & teks tetap sangat jernih dengan optimasi ukuran aman.',
    quality: 90,
    dpi: 185,
  },
};

export interface CompressPdfOptions {
  level: CompressionLevel;
  /** JPEG image quality percentage (15 - 100) */
  quality: number;
  /** Target rendering resolution in DPI (72 - 240) */
  dpi: number;
  /** Optional grayscale conversion for extra size reduction */
  grayscale?: boolean;
  /** Remove document metadata fields to save bytes & protect privacy */
  stripMetadata?: boolean;
  /** Desired output base filename */
  fileName?: string;
}

export interface CompressPdfResult {
  blob: Blob;
  fileName: string;
  pageCount: number;
  originalBytes: number;
  compressedBytes: number;
  savedBytes: number;
  savedPercent: number;
  level: CompressionLevel;
  quality: number;
  dpi: number;
  grayscale: boolean;
  isEstimatedOriginal: boolean;
}

function sanitizeOutputName(name: string): string {
  const stripped = name.trim().replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '_');
  return stripped || 'Dokumen_Terkompresi';
}

function clampQuality(q: number): number {
  if (!Number.isFinite(q)) return 72;
  return Math.max(15, Math.min(100, Math.round(q)));
}

function clampDpi(dpi: number): number {
  if (!Number.isFinite(dpi)) return 135;
  return Math.max(72, Math.min(240, Math.round(dpi)));
}

function applyGrayscaleToCanvas(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    // Rec. 709 luminance formula
    const lum = Math.round(data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722);
    data[i] = lum;
    data[i + 1] = lum;
    data[i + 2] = lum;
  }
  ctx.putImageData(imgData, 0, 0);
}

function resampleCanvasToTarget(
  source: HTMLCanvasElement,
  targetW: number,
  targetH: number,
  grayscale: boolean
): HTMLCanvasElement {
  const w = Math.max(64, Math.min(source.width, Math.round(targetW)));
  const h = Math.max(64, Math.min(source.height, Math.round(targetH)));

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return source;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);

  if (grayscale) {
    applyGrayscaleToCanvas(out);
  }
  return out;
}

function estimateDataUrlByteLength(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl.length;
  const b64Len = dataUrl.length - commaIdx - 1;
  return Math.floor((b64Len * 3) / 4);
}

/**
 * Compress the active PdfDocument in the editor with customizable level, quality (%),
 * target DPI, optional grayscale, and metadata scrubbing.
 */
export async function compressActiveDocument(
  doc: PdfDocument,
  options: CompressPdfOptions,
  onProgress?: (percent: number, status: string) => void
): Promise<CompressPdfResult> {
  const quality = clampQuality(options.quality);
  const dpi = clampDpi(options.dpi);
  const grayscale = Boolean(options.grayscale);
  const stripMetadata = options.stripMetadata !== false;
  const baseName = sanitizeOutputName(options.fileName || `${doc.name.replace(/\.pdf$/i, '')}_compressed`);

  const totalPages = doc.pages.length;
  if (totalPages === 0) {
    throw new Error('Dokumen tidak memiliki halaman untuk dikompres.');
  }

  onProgress?.(5, 'Menyiapkan mesin kompresi PDF...');

  let pdf: jsPDF | null = null;
  let baselineBytesAccum = 6_500; // PDF header/xref overhead estimate for standard export

  for (let i = 0; i < totalPages; i++) {
    const page = doc.pages[i];
    onProgress?.(
      Math.round(8 + ((i + 0.5) / totalPages) * 82),
      `Mengompres halaman ${i + 1} dari ${totalPages} (${dpi} DPI · ${quality}%)...`
    );

    const { canvas: fullCanvas, outW, outH } = await renderPageToExportCanvas(
      page,
      i,
      totalPages,
      doc.watermark,
      doc.headerFooter,
      1
    );

    // Measure high-quality unoptimized baseline byte size on the exact same rendered canvas
    const baselineSample = fullCanvas.toDataURL('image/jpeg', 0.96);
    baselineBytesAccum += estimateDataUrlByteLength(baselineSample) + 1_200;

    // Logical canvas uses 96px/inch basis (A4 = 794x1123 px)
    const targetW = Math.round((outW / 96) * dpi);
    const targetH = Math.round((outH / 96) * dpi);
    const compressedCanvas = resampleCanvasToTarget(fullCanvas, targetW, targetH, grayscale);
    const imgData = compressedCanvas.toDataURL('image/jpeg', quality / 100);
    const orient = outW > outH ? 'l' : 'p';

    if (i === 0) {
      pdf = new jsPDF({
        orientation: orient,
        unit: 'px',
        format: [outW, outH],
        hotfixes: ['px_scaling'],
        compress: true,
      });
    } else {
      pdf!.addPage([outW, outH], orient);
    }

    pdf!.addImage(imgData, 'JPEG', 0, 0, outW, outH, undefined, 'SLOW');
  }

  if (!pdf) {
    throw new Error('Gagal menyusun file PDF hasil kompresi.');
  }

  if (stripMetadata) {
    pdf.setProperties({
      title: '',
      subject: '',
      author: '',
      keywords: '',
      creator: '',
    });
  } else {
    pdf.setProperties({
      title: doc.metadata?.title || baseName,
      subject: doc.metadata?.subject || '',
      author: doc.metadata?.author || '',
      keywords: doc.metadata?.keywords || '',
      creator: doc.metadata?.creator || 'PDF Studio Pro',
    });
  }

  onProgress?.(95, 'Menyusun arsip PDF terkompresi...');
  const arrayBuf = pdf.output('arraybuffer');
  const blob = new Blob([arrayBuf], { type: 'application/pdf' });
  const compressedBytes = blob.size;
  const originalBytes = Math.max(baselineBytesAccum, compressedBytes);
  const savedBytes = Math.max(0, originalBytes - compressedBytes);
  const savedPercent = originalBytes > 0 ? Math.round((savedBytes / originalBytes) * 100) : 0;

  onProgress?.(100, 'Kompresi PDF selesai!');

  return {
    blob,
    fileName: `${baseName}.pdf`,
    pageCount: totalPages,
    originalBytes,
    compressedBytes,
    savedBytes,
    savedPercent,
    level: options.level,
    quality,
    dpi,
    grayscale,
    isEstimatedOriginal: true,
  };
}

/**
 * Compress an external PDF File uploaded directly from the user's device.
 * Measures exact original File.size vs compressed output Blob.size.
 */
export async function compressExternalPdfFile(
  file: File,
  options: CompressPdfOptions,
  onProgress?: (percent: number, status: string) => void
): Promise<CompressPdfResult> {
  const quality = clampQuality(options.quality);
  const dpi = clampDpi(options.dpi);
  const grayscale = Boolean(options.grayscale);
  const stripMetadata = options.stripMetadata !== false;
  const baseName = sanitizeOutputName(options.fileName || `${file.name.replace(/\.pdf$/i, '')}_compressed`);

  onProgress?.(4, 'Membaca file PDF sumber...');
  const rawBuffer = await file.arrayBuffer();
  const originalBytes = file.size || rawBuffer.byteLength;

  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(rawBuffer) });
  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;

  if (totalPages === 0) {
    throw new Error('File PDF tidak memiliki halaman.');
  }

  let outPdf: jsPDF | null = null;
  const renderScale = dpi / 72; // PDF user space is 72 points per inch

  try {
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      onProgress?.(
        Math.round(8 + ((pageNum - 0.3) / totalPages) * 84),
        `Mengompres halaman ${pageNum} dari ${totalPages} (${dpi} DPI · ${quality}%)...`
      );

      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const scaledViewport = page.getViewport({ scale: renderScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(scaledViewport.width));
      canvas.height = Math.max(1, Math.round(scaledViewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Kanvas browser tidak tersedia.');

      // Fill solid white background before rendering PDF page (prevents black alpha artifacts in JPEG)
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport: scaledViewport, canvas }).promise;

      if (grayscale) {
        applyGrayscaleToCanvas(canvas);
      }

      const imgData = canvas.toDataURL('image/jpeg', quality / 100);
      const ptW = baseViewport.width;
      const ptH = baseViewport.height;
      const orient = ptW > ptH ? 'l' : 'p';

      if (pageNum === 1) {
        outPdf = new jsPDF({
          orientation: orient,
          unit: 'pt',
          format: [ptW, ptH],
          compress: true,
        });
      } else {
        outPdf!.addPage([ptW, ptH], orient);
      }

      outPdf!.addImage(imgData, 'JPEG', 0, 0, ptW, ptH, undefined, 'SLOW');

      // Help GC release page memory on large multi-page PDFs
      canvas.width = 1;
      canvas.height = 1;
      page.cleanup();
    }
  } finally {
    await loadingTask.destroy();
  }

  if (!outPdf) {
    throw new Error('Gagal menghasilkan PDF terkompresi.');
  }

  if (stripMetadata) {
    outPdf.setProperties({
      title: '',
      subject: '',
      author: '',
      keywords: '',
      creator: '',
    });
  } else {
    outPdf.setProperties({
      title: baseName,
      creator: 'PDF Studio Pro',
    });
  }

  onProgress?.(96, 'Menyelesaikan file PDF...');
  const arrayBuf = outPdf.output('arraybuffer');
  const blob = new Blob([arrayBuf], { type: 'application/pdf' });
  const compressedBytes = blob.size;
  const savedBytes = originalBytes - compressedBytes;
  const savedPercent = originalBytes > 0 ? Math.round((savedBytes / originalBytes) * 100) : 0;

  onProgress?.(100, 'Kompresi PDF selesai!');

  return {
    blob,
    fileName: `${baseName}.pdf`,
    pageCount: totalPages,
    originalBytes,
    compressedBytes,
    savedBytes,
    savedPercent,
    level: options.level,
    quality,
    dpi,
    grayscale,
    isEstimatedOriginal: false,
  };
}

export function downloadCompressedPdf(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
