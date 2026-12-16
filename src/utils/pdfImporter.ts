import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { CropRect, DetectedFontInfo, DetectedQrCode, PdfDocument, PdfMetadataConfig, PdfPage, PdfTextBlock } from '../types/pdf';
import {
  calibrateFontAgainstPdfPixels,
  calibrateSingleBlockToPdfPixels,
  drawPdfTextBlockToCanvas,
  ensureCalibrationFontsLoaded,
  extractPageFontMetadata,
  measureTightInkBox,
  sampleTrueInkColor,
} from './pdfFontEngine';
import { scanCanvasForQrCodes } from './qrScanner';

// Configure bundled PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfCanvasEntry {
  fullCanvas: HTMLCanvasElement;
  cleanBgCanvas: HTMLCanvasElement;
  displayCanvas: HTMLCanvasElement;
  renderScale: number;
}

/**
 * Offscreen canvas store per imported page ID.
 * Keeps fullCanvas (100% original PDF), cleanBgCanvas (text-free original background),
 * and displayCanvas (live composited background for rendering & export).
 */
export const pdfCanvasStore: Record<string, PdfCanvasEntry> = {};

function regionHasTextDifference(
  fullCtx: CanvasRenderingContext2D,
  cleanCtx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  cw: number,
  ch: number
): boolean {
  const x0 = Math.max(0, Math.floor(sx));
  const y0 = Math.max(0, Math.floor(sy));
  const w = Math.max(1, Math.min(cw - x0, Math.ceil(sw)));
  const h = Math.max(1, Math.min(ch - y0, Math.ceil(sh)));
  const d1 = fullCtx.getImageData(x0, y0, w, h).data;
  const d2 = cleanCtx.getImageData(x0, y0, w, h).data;
  let diffPixels = 0;
  for (let i = 0; i < d1.length; i += 4) {
    if (
      Math.abs(d1[i] - d2[i]) +
        Math.abs(d1[i + 1] - d2[i + 1]) +
        Math.abs(d1[i + 2] - d2[i + 2]) >
      28
    ) {
      diffPixels++;
      if (diffPixels > 5) return true;
    }
  }
  return false;
}

function inpaintBoxBilinear(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  cw: number,
  ch: number
): void {
  const x0 = Math.max(1, Math.floor(sx));
  const y0 = Math.max(1, Math.floor(sy));
  const w = Math.max(1, Math.min(cw - x0 - 1, Math.ceil(sw)));
  const h = Math.max(1, Math.min(ch - y0 - 1, Math.ceil(sh)));

  const topStrip = ctx.getImageData(x0, Math.max(0, y0 - 2), w, 1).data;
  const botStrip = ctx.getImageData(x0, Math.min(ch - 1, y0 + h + 1), w, 1).data;
  const leftStrip = ctx.getImageData(Math.max(0, x0 - 2), y0, 1, h).data;
  const rightStrip = ctx.getImageData(Math.min(cw - 1, x0 + w + 1), y0, 1, h).data;

  const out = ctx.createImageData(w, h);
  const data = out.data;

  for (let y = 0; y < h; y++) {
    const ty = h > 1 ? y / (h - 1) : 0.5;
    const lIdx = y * 4;
    const rIdx = y * 4;
    for (let x = 0; x < w; x++) {
      const tx = w > 1 ? x / (w - 1) : 0.5;
      const tIdx = x * 4;
      const bIdx = x * 4;
      const oIdx = (y * w + x) * 4;

      for (let c = 0; c < 3; c++) {
        const vert = topStrip[tIdx + c] * (1 - ty) + botStrip[bIdx + c] * ty;
        const horiz = leftStrip[lIdx + c] * (1 - tx) + rightStrip[rIdx + c] * tx;
        data[oIdx + c] = Math.round(vert * 0.65 + horiz * 0.35);
      }
      data[oIdx + 3] = 255;
    }
  }
  ctx.putImageData(out, x0, y0);
}

/**
 * Redraw an imported PDF page's live displayCanvas:
 * - Unedited regions remain 100% pixel-identical to fullCanvas.
 * - Edited or deleted text blocks are surgically erased using cleanBgCanvas (or bilinear inpainting fallback),
 *   preserving underlying colors, gradients, borders, logos, and card patterns!
 * - All non-focused edited blocks are painted directly onto displayCanvas using the exact same
 *   per-character pixel-calibrated Canvas 2D renderer as PDF/PNG export (100% WYSIWYG parity!).
 */
export function redrawImportedPageCanvas(page: PdfPage, focusedBlockId: string | null = null): void {
  const store = pdfCanvasStore[page.id];
  if (!store || !store.fullCanvas || !store.displayCanvas) return;

  const { fullCanvas, cleanBgCanvas, displayCanvas } = store;
  const dCtx = displayCanvas.getContext('2d');
  const fCtx = fullCanvas.getContext('2d', { willReadFrequently: true });
  const cCtx = cleanBgCanvas.getContext('2d', { willReadFrequently: true });
  if (!dCtx || !fCtx || !cCtx) return;

  const cw = displayCanvas.width;
  const ch = displayCanvas.height;
  const scaleX = cw / (page.width || 794);
  const scaleY = ch / (page.height || 1123);

  // 1. Start from crisp fullCanvas
  dCtx.clearRect(0, 0, cw, ch);
  dCtx.drawImage(fullCanvas, 0, 0);

  // 2. Erase ONLY edited/deleted text blocks using their tight ink-measured erase boxes,
  // strictly clamped so neighboring unedited lines (above or below) are NEVER clipped or erased!
  for (const block of page.textBlocks) {
    if (!block.edited && !block.deleted) continue;
    if (block.eraseMode === 'none') continue;

    const baseX = block.eraseX ?? block.origX;
    const baseY = block.eraseY ?? block.origY;
    const baseW = block.eraseW ?? block.origW;
    const baseH = block.eraseH ?? block.origH;

    // Minimal anti-alias margin (tight ink box already includes safe ink extent)
    const padX = 0.5 * scaleX;
    const padY = 0.4 * scaleY;
    let x1 = Math.max(0, Math.floor(baseX * scaleX - padX));
    let y1 = Math.max(0, Math.floor(baseY * scaleY - padY));
    let x2 = Math.min(cw, Math.ceil((baseX + baseW) * scaleX + padX));
    let y2 = Math.min(ch, Math.ceil((baseY + baseH) * scaleY + padY));

    // Neighbor-protection guard: never intrude vertically into any horizontally-overlapping unedited block!
    const myCenterY = (y1 + y2) / 2;
    for (const other of page.textBlocks) {
      if (other.id === block.id || other.edited || other.deleted) continue;
      const ox1 = Math.floor((other.eraseX ?? other.origX) * scaleX);
      const oy1 = Math.floor((other.eraseY ?? other.origY) * scaleY);
      const ox2 = Math.ceil(((other.eraseX ?? other.origX) + (other.eraseW ?? other.origW)) * scaleX);
      const oy2 = Math.ceil(((other.eraseY ?? other.origY) + (other.eraseH ?? other.origH)) * scaleY);

      // Only guard blocks that overlap horizontally
      if (ox2 <= x1 || ox1 >= x2) continue;

      const otherCenterY = (oy1 + oy2) / 2;
      if (otherCenterY > myCenterY && y2 > oy1) {
        // Neighbor is BELOW this edited block -> stop strictly above neighbor's ink top!
        y2 = Math.max(y1, oy1);
      } else if (otherCenterY < myCenterY && y1 < oy2) {
        // Neighbor is ABOVE this edited block -> start strictly below neighbor's ink bottom!
        y1 = Math.min(y2, oy2);
      }
    }

    const sx = x1;
    const sy = y1;
    const sw = x2 - x1;
    const sh = y2 - y1;
    if (sw <= 0 || sh <= 0) continue;

    const useCleanBg =
      block.eraseMode !== 'inpaint' &&
      regionHasTextDifference(fCtx, cCtx, sx, sy, sw, sh, cw, ch);

    if (useCleanBg) {
      dCtx.drawImage(cleanBgCanvas, sx, sy, sw, sh, sx, sy, sw, sh);
    } else {
      inpaintBoxBilinear(dCtx, sx, sy, sw, sh, cw, ch);
    }
  }

  // 2.5 Paint every non-focused edited text block onto displayCanvas using the canonical
  // high-DPI per-character pixel-calibrated Canvas 2D engine (identical to exported PDF/PNG!)
  for (const block of page.textBlocks) {
    if (!block.edited || block.deleted || !block.text) continue;
    if (focusedBlockId && block.id === focusedBlockId) continue;
    drawPdfTextBlockToCanvas(dCtx, block, scaleX, scaleY);
  }

  // 3. Copy updated displayCanvas to visible DOM canvas
  const domCanvas = document.getElementById(`pdf-bg-canvas-${page.id}`) as HTMLCanvasElement | null;
  if (domCanvas) {
    const domCtx = domCanvas.getContext('2d');
    if (domCtx) {
      if (domCanvas.width !== cw || domCanvas.height !== ch) {
        domCanvas.width = cw;
        domCanvas.height = ch;
      }
      domCtx.clearRect(0, 0, cw, ch);
      domCtx.drawImage(displayCanvas, 0, 0);
    }
  }
}

/**
 * Re-scan an imported PDF page (or any page with a canvas store) for QR codes on demand.
 */
export function rescanPageQrCodes(page: PdfPage, pageIndex: number): DetectedQrCode[] {
  const store = pdfCanvasStore[page.id];
  if (!store || !store.fullCanvas) return page.qrCodes || [];
  return scanCanvasForQrCodes(store.fullCanvas, page.width || 794, page.height || 1123, pageIndex);
}

function cropCanvasRegion(
  src: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number
): HTMLCanvasElement {
  const dst = document.createElement('canvas');
  dst.width = Math.max(1, Math.round(sw));
  dst.height = Math.max(1, Math.round(sh));
  const ctx = dst.getContext('2d');
  if (ctx) {
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, dst.width, dst.height);
  }
  return dst;
}

/**
 * Crop an imported PDF page's offscreen high-DPI canvases into a brand-new page ID
 * (keeping the original page ID intact in pdfCanvasStore so Undo restores 100% losslessly!).
 */
export function cropImportedPageInStore(
  page: PdfPage,
  newPageId: string,
  rect: CropRect
): { bgImage: string | null } {
  const store = pdfCanvasStore[page.id];
  if (!store) return { bgImage: page.bgImage };

  const logicalW = page.width || 794;
  const logicalH = page.height || 1123;
  const scaleX = store.fullCanvas.width / logicalW;
  const scaleY = store.fullCanvas.height / logicalH;

  const sx = Math.max(0, Math.round(rect.x * scaleX));
  const sy = Math.max(0, Math.round(rect.y * scaleY));
  const sw = Math.max(4, Math.min(store.fullCanvas.width - sx, Math.round(rect.width * scaleX)));
  const sh = Math.max(4, Math.min(store.fullCanvas.height - sy, Math.round(rect.height * scaleY)));

  const nextFull = cropCanvasRegion(store.fullCanvas, sx, sy, sw, sh);
  const nextClean = cropCanvasRegion(store.cleanBgCanvas, sx, sy, sw, sh);
  const nextDisplay = cropCanvasRegion(store.displayCanvas, sx, sy, sw, sh);

  pdfCanvasStore[newPageId] = {
    fullCanvas: nextFull,
    cleanBgCanvas: nextClean,
    displayCanvas: nextDisplay,
    renderScale: store.renderScale,
  };

  const thumbCanvas = document.createElement('canvas');
  const thumbScale = Math.min(1, 260 / nextDisplay.width);
  thumbCanvas.width = Math.max(1, Math.round(nextDisplay.width * thumbScale));
  thumbCanvas.height = Math.max(1, Math.round(nextDisplay.height * thumbScale));
  thumbCanvas.getContext('2d')?.drawImage(nextDisplay, 0, 0, thumbCanvas.width, thumbCanvas.height);

  return { bgImage: thumbCanvas.toDataURL('image/jpeg', 0.85) };
}

interface RawTextItem {
  str: string;
  x: number;
  y: number;
  baselineY: number;
  width: number;
  fontSize: number;
  angle: number;
  pdfFontId: string;
  ascent: number;
}

/**
 * Import a PDF file with:
 * - Dual-Pass high-DPI rendering (fullCanvas + text-free cleanBgCanvas)
 * - Automatic Font Detection & Direct Pixel Calibration (exact size, weight/thickness, vertical top alignment, scaleX)
 * - Automatic Multi-Pass High-Resolution QR Code Detection
 */
export async function importPdfFileToDocument(
  file: File,
  onProgress?: (percent: number, status: string) => void
): Promise<PdfDocument> {
  onProgress?.(5, 'Membaca struktur dokumen PDF...');

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: arrayBuffer,
    useSystemFonts: true,
    disableFontFace: false,
  });
  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;

  // Read original PDF metadata if present
  const extractedMetadata: PdfMetadataConfig = {
    title: file.name.replace(/\.pdf$/i, ''),
    author: '',
    subject: '',
    keywords: '',
    creator: 'PDF Studio Pro',
    stripMetadata: false,
  };
  try {
    const meta = await pdfDoc.getMetadata();
    const info = (meta?.info || {}) as Record<string, unknown>;
    if (typeof info.Title === 'string' && info.Title.trim()) extractedMetadata.title = info.Title.trim();
    if (typeof info.Author === 'string') extractedMetadata.author = info.Author.trim();
    if (typeof info.Subject === 'string') extractedMetadata.subject = info.Subject.trim();
    if (typeof info.Keywords === 'string') extractedMetadata.keywords = info.Keywords.trim();
    if (typeof info.Creator === 'string' && info.Creator.trim()) extractedMetadata.creator = info.Creator.trim();
  } catch {
    // Non-fatal metadata fallback
  }

  const importedPages: PdfPage[] = [];
  const docFontRegistry = new Map<string, DetectedFontInfo>();

  // Explicitly download & verify ALL calibration Google Fonts BEFORE measuring any PDF pixels
  // so Canvas calibration NEVER measures an unloaded system fallback that later shifts size/weight!
  onProgress?.(7, 'Memuat font kalibrasi presisi tinggi...');
  await ensureCalibrationFontsLoaded(4000);

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    onProgress?.(
      Math.round(8 + ((pageNum - 1) / totalPages) * 86),
      `Kalibrasi font 100% & pindai QR Code halaman ${pageNum}/${totalPages}...`
    );

    const page = await pdfDoc.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const maxPtDim = Math.max(baseViewport.width, baseViewport.height, 1);
    const logicalScale = 1.333333; // 96 DPI / 72 pt
    // Automatically boost DPI up to 4.8x for compact PDFs (ID cards / NPWP / KTP / receipts)
    // so both rendering and pixel-level font calibration have ultra-crisp resolution!
    const renderScale = Number(Math.min(4.8, Math.max(2.5, 1600 / maxPtDim)).toFixed(2));
    const logicalViewport = page.getViewport({ scale: logicalScale });
    const renderViewport = page.getViewport({ scale: renderScale });

    const cw = Math.floor(renderViewport.width);
    const ch = Math.floor(renderViewport.height);

    // PASS 1: fullCanvas (graphics + background + authentic original PDF text + QR codes)
    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = cw;
    fullCanvas.height = ch;
    const fullCtx = fullCanvas.getContext('2d', { willReadFrequently: true });
    if (!fullCtx) throw new Error('Canvas 2D context unavailable');
    await page.render({ canvasContext: fullCtx, viewport: renderViewport, canvas: fullCanvas }).promise;

    // PASS 2: cleanBgCanvas (ONLY background, gradients, logos, shapes, images — NO text!)
    const cleanBgCanvas = document.createElement('canvas');
    cleanBgCanvas.width = cw;
    cleanBgCanvas.height = ch;
    const cleanBgCtx = cleanBgCanvas.getContext('2d', { willReadFrequently: true });
    if (!cleanBgCtx) throw new Error('Canvas 2D context unavailable');
    const noop = () => {};
    cleanBgCtx.fillText = noop as typeof cleanBgCtx.fillText;
    cleanBgCtx.strokeText = noop as typeof cleanBgCtx.strokeText;
    await page.render({ canvasContext: cleanBgCtx, viewport: renderViewport, canvas: cleanBgCanvas }).promise;

    // PASS 3: Live displayCanvas initialized as exact copy of fullCanvas
    const displayCanvas = document.createElement('canvas');
    displayCanvas.width = cw;
    displayCanvas.height = ch;
    const displayCtx = displayCanvas.getContext('2d');
    displayCtx?.drawImage(fullCanvas, 0, 0);

    const pageId = `p-${Date.now()}-${pageNum}`;
    pdfCanvasStore[pageId] = { fullCanvas, cleanBgCanvas, displayCanvas, renderScale };

    const logicalW = Math.round(logicalViewport.width);
    const logicalH = Math.round(logicalViewport.height);
    const scaleX = cw / logicalW;
    const scaleY = ch / logicalH;

    // Extract text content and font metadata AFTER render() so commonObjs is populated
    const textContent = await page.getTextContent();
    const styles = (textContent.styles || {}) as Record<
      string,
      { fontFamily?: string; ascent?: number; descent?: number; vertical?: boolean }
    >;

    const pageFontIds: string[] = [];
    for (const item of textContent.items) {
      if ('str' in item && item.fontName) {
        pageFontIds.push(item.fontName);
      }
    }

    // Wait for any freshly injected PDF.js embedded @font-face rules to finish loading
    // BEFORE extractPageFontMetadata inspects document.fonts status!
    if (typeof document !== 'undefined' && document.fonts) {
      try {
        await document.fonts.ready;
      } catch {
        // Non-fatal
      }
    }

    const pageFontsMap = extractPageFontMetadata(page, styles, pageFontIds);

    // Collect raw positioned text items with exact subpixel geometry
    const rawItems: RawTextItem[] = [];
    for (const item of textContent.items) {
      if (!('str' in item) || !item.str || !item.str.trim()) continue;
      const tx = pdfjsLib.Util.transform(logicalViewport.transform, item.transform);
      const fontSize = Math.max(5, Math.hypot(tx[2], tx[3]));
      const angle = Math.atan2(tx[1], tx[0]);
      const fontMeta = pageFontsMap.get(item.fontName);
      const ascent = fontMeta?.ascent ?? 0.85;
      const baselineY = tx[5];
      const x = tx[4];
      const y = baselineY - fontSize * ascent;
      const width = Math.max(4, (item.width || 0) * logicalScale);

      rawItems.push({
        str: item.str,
        x,
        y,
        baselineY,
        width,
        fontSize,
        angle: Math.abs(angle) < 0.02 ? 0 : angle,
        pdfFontId: item.fontName,
        ascent,
      });
    }

    // Sort top-to-bottom, left-to-right
    rawItems.sort((a, b) => (Math.abs(a.baselineY - b.baselineY) < 3 ? a.x - b.x : a.baselineY - b.baselineY));

    // Smart grouping: ONLY merge adjacent items sharing the EXACT same PDF font, size, angle, and baseline
    // Also track the best space-free raw PDF token inside each group so font-shape & embedded verification
    // has ZERO inter-word space-width drift!
    const pickBetterToken = (
      cur: { text: string; x: number; width: number } | undefined,
      it: RawTextItem
    ): { text: string; x: number; width: number } | undefined => {
      const trimmed = it.str.trim();
      if (!trimmed || /\s/.test(trimmed) || trimmed.length < 3 || !/[A-Za-z0-9]/.test(trimmed)) return cur;
      const score = (s: string) => Math.min(s.length, 10) + (/[A-Z0-9]/.test(s) ? 6 : 0);
      if (!cur || score(trimmed) > score(cur.text)) {
        return { text: trimmed, x: it.x, width: it.width };
      }
      return cur;
    };

    const groupedRaw: Array<RawTextItem & { text: string; cleanToken?: { text: string; x: number; width: number } }> =
      [];
    for (const it of rawItems) {
      const prev = groupedRaw[groupedRaw.length - 1];
      const sameFont = prev && prev.pdfFontId === it.pdfFontId;
      const sameLine = prev && Math.abs(prev.baselineY - it.baselineY) < Math.max(2.5, it.fontSize * 0.25);
      const sameSize = prev && Math.abs(prev.fontSize - it.fontSize) < 1.0;
      const sameAngle = prev && Math.abs(prev.angle - it.angle) < 0.02;
      const gap = prev ? it.x - (prev.x + prev.width) : Infinity;

      if (prev && sameFont && sameLine && sameSize && sameAngle && gap >= -it.fontSize * 0.35 && gap < it.fontSize * 1.45) {
        const needsSpace = gap > it.fontSize * 0.16 && !prev.text.endsWith(' ') && !it.str.startsWith(' ');
        prev.text += (needsSpace ? ' ' : '') + it.str;
        prev.width = Math.max(prev.width, it.x + it.width - prev.x);
        prev.cleanToken = pickBetterToken(prev.cleanToken, it);
      } else {
        groupedRaw.push({ ...it, text: it.str, cleanToken: pickBetterToken(undefined, it) });
      }
    }

    // Pre-compute rough vertical bounds & neighbor guard rails per grouped block BEFORE calibration
    // so neither font calibration nor tight ink erase EVER pulls pixels from adjacent lines above/below!
    const roughBounds = groupedRaw.map((g) => ({
      x1: g.x,
      x2: g.x + g.width,
      top: g.baselineY - g.fontSize * Math.min(0.95, Math.max(0.72, g.ascent)),
      bot: g.baselineY + g.fontSize * 0.2,
      centerY: g.baselineY - g.fontSize * 0.35,
    }));

    const neighborGuards = groupedRaw.map((_g, idx) => {
      const me = roughBounds[idx];
      let minAllowedY: number | undefined;
      let maxAllowedY: number | undefined;
      for (let j = 0; j < roughBounds.length; j++) {
        if (j === idx) continue;
        const nb = roughBounds[j];
        if (nb.x2 <= me.x1 - 2 || nb.x1 >= me.x2 + 2) continue;
        if (nb.centerY < me.centerY) {
          const mid = (nb.bot + me.top) / 2;
          if (minAllowedY === undefined || mid > minAllowedY) minAllowedY = mid;
        } else if (nb.centerY > me.centerY) {
          const mid = (me.bot + nb.top) / 2;
          if (maxAllowedY === undefined || mid < maxAllowedY) maxAllowedY = mid;
        }
      }
      return { minAllowedY, maxAllowedY };
    });

    // Direct Pixel-Level Calibration per PDF fontId:
    // Strongly prioritize LARGE, crisp, clean uppercase/digit blocks for family & stroke-weight detection!
    for (const [fontId, fontMeta] of pageFontsMap.entries()) {
      const candidates = groupedRaw
        .map((b, idx) => ({ b, idx }))
        .filter(({ b }) => b.pdfFontId === fontId && b.angle === 0 && b.text.trim().length >= 2)
        .sort((a, b) => {
          const scoreBlock = (item: RawTextItem & { text: string }) => {
            const trimmed = item.text.trim();
            const sizeScore = Math.min(item.fontSize, 36) * 2.6;
            const lenScore = Math.min(trimmed.length, 20);
            const tallBonus = /[A-Z0-9]/.test(trimmed) ? 14 : 0;
            const descenderPenalty = /[,.;:()[\]gjpqy]/.test(trimmed) ? -4 : 0;
            return sizeScore + lenScore + tallBonus + descenderPenalty;
          };
          return scoreBlock(b.b) - scoreBlock(a.b);
        });

      const bestEntry = candidates[0];
      if (bestEntry) {
        const guard = neighborGuards[bestEntry.idx];
        calibrateFontAgainstPdfPixels(
          fontMeta,
          { ...bestEntry.b, minAllowedY: guard.minAllowedY, maxAllowedY: guard.maxAllowedY },
          fullCtx,
          cleanBgCtx,
          cw,
          ch,
          scaleX,
          scaleY
        );
      } else {
        fontMeta.matchType = 'metric';
        fontMeta.cssFontFamily = fontMeta.fallbackFontFamily;
        fontMeta.noSynthesis = false;
      }
    }

    // Build final high-precision PdfTextBlocks with PER-BLOCK 2-pass direct pixel lock!
    const textBlocks: PdfTextBlock[] = groupedRaw.map((grp, idx) => {
      const fontMeta = pageFontsMap.get(grp.pdfFontId);
      const cssFontFamily = fontMeta?.cssFontFamily || `'Arimo', Arial, sans-serif`;
      const fallbackFontFamily = fontMeta?.fallbackFontFamily || cssFontFamily;
      const embeddedFontName = fontMeta?.embeddedFontName;
      const fontWeight = fontMeta?.fontWeight || '400';
      const fallbackFontWeight = fontMeta?.fallbackFontWeight || fontWeight;
      const fontStyle = fontMeta?.fontStyle || 'normal';
      const detectedFontName = fontMeta?.displayName || 'PDF Sans-Serif';
      const fontMatchType = fontMeta?.matchType || 'metric';
      const noSynthesis = Boolean(fontMeta?.noSynthesis);
      const strokeWeightRatio = fontMeta?.strokeWeightRatio || 0;
      const sizeMultiplier = fontMeta?.sizeMultiplier || 1;
      const rawTopOffsetRatio = fontMeta?.topOffsetRatio || 0;
      const baselineOffsetRatio = Number((rawTopOffsetRatio / Math.max(0.5, sizeMultiplier)).toFixed(4));
      const fallbackBaselineOffsetRatio = fontMeta?.fallbackTopOffsetRatio || 0;

      const x = Number(grp.x.toFixed(2));
      const baselineY = Number(grp.baselineY.toFixed(2));
      const width = Number(grp.width.toFixed(2));
      const { minAllowedY, maxAllowedY } = neighborGuards[idx];

      // Per-block 2-pass pixel lock: locks fontSize, pure-glyph scaleX, exact wordSpacing, inkOffsetX,
      // baselineOffsetPx, and DOM top directly against THIS block's own real PDF ink pixels!
      const blockLock = calibrateSingleBlockToPdfPixels(
        grp.text,
        x,
        baselineY,
        width,
        grp.fontSize,
        grp.ascent,
        fontMeta,
        fullCtx,
        cleanBgCtx,
        cw,
        ch,
        scaleX,
        scaleY,
        minAllowedY,
        maxAllowedY,
        grp.cleanToken
      );

      const finalCssFontFamily = blockLock.overrideFontFamily || cssFontFamily;
      const finalFallbackFontFamily = blockLock.overrideFallbackFontFamily || fallbackFontFamily;
      const calibratedFontSize = blockLock.fontSize;
      const bH = Number((Math.max(grp.fontSize, calibratedFontSize) * 1.08).toFixed(2));
      const exactTopY = blockLock.domTopY;

      // Measure EXACT tight ink box directly from fullCanvas vs cleanBgCanvas (zero bleed into adjacent lines!)
      const tightInk = measureTightInkBox(
        fullCtx,
        cleanBgCtx,
        x,
        baselineY,
        width,
        grp.fontSize,
        grp.ascent,
        cw,
        ch,
        scaleX,
        scaleY,
        minAllowedY,
        maxAllowedY
      );

      const sampledColor = sampleTrueInkColor(
        fullCtx,
        cleanBgCtx,
        tightInk.eraseX * scaleX,
        tightInk.eraseY * scaleY,
        tightInk.eraseW * scaleX,
        tightInk.eraseH * scaleY,
        cw,
        ch
      );

      // Update document-wide font registry
      if (fontMeta) {
        const regKey = `${fontMeta.rawName}__${fontMeta.fontWeight}__${fontMeta.fontStyle}`;
        const existing = docFontRegistry.get(regKey);
        if (existing) {
          existing.blockCount += 1;
        } else {
          docFontRegistry.set(regKey, { ...fontMeta, blockCount: 1 });
        }
      }

      const lockedFontWeight = blockLock.fontWeight || fontWeight;
      const lockedFallbackWeight = blockLock.fallbackFontWeight || fallbackFontWeight;
      const lockedStrokeRatio = blockLock.strokeWeightRatio;

      return {
        id: `tb-${pageNum}-${idx}`,
        x,
        y: exactTopY,
        width,
        height: bH,
        origX: x,
        origY: exactTopY,
        origW: width,
        origH: bH,
        eraseX: tightInk.eraseX,
        eraseY: tightInk.eraseY,
        eraseW: tightInk.eraseW,
        eraseH: tightInk.eraseH,
        baselineY,
        origBaselineY: baselineY,
        inkOffsetX: blockLock.inkOffsetX,
        baselineOffsetPx: blockLock.baselineOffsetPx,
        baselineOffsetRatio,
        fallbackSizeMultiplier: blockLock.fallbackSizeMultiplier,
        fallbackBaselineOffsetPx: blockLock.fallbackBaselineOffsetPx,
        fallbackBaselineOffsetRatio,
        fallbackScaleX: blockLock.fallbackScaleX,
        fallbackFontWeight: lockedFallbackWeight,
        fontSize: calibratedFontSize,
        origFontSize: calibratedFontSize,
        scaleX: blockLock.scaleX,
        origScaleX: blockLock.scaleX,
        angle: grp.angle,
        fontFamily: finalCssFontFamily,
        origFontFamily: finalCssFontFamily,
        embeddedFontName,
        fallbackFontFamily: finalFallbackFontFamily,
        pdfFontId: grp.pdfFontId,
        detectedFontName,
        fontMatchType,
        noSynthesis,
        fontLocked: true,
        fontWeight: lockedFontWeight,
        origFontWeight: lockedFontWeight,
        fontStyle,
        origFontStyle: fontStyle,
        strokeWeightRatio: lockedStrokeRatio,
        textDecoration: 'none',
        textAlign: 'left',
        letterSpacing: 0,
        wordSpacing: blockLock.wordSpacing,
        origWordSpacing: blockLock.wordSpacing,
        fallbackWordSpacing: blockLock.fallbackWordSpacing,
        text: grp.text,
        origText: grp.text,
        edited: false,
        deleted: false,
        eraseMode: 'auto',
        color: sampledColor,
        origColor: sampledColor,
      };
    });

    // PASS 4: Automatic Multi-Pass High-Res QR Code Detection on this page
    const detectedQrCodes = scanCanvasForQrCodes(fullCanvas, logicalW, logicalH, pageNum - 1);

    // Lightweight thumbnail preview data URL
    const thumbCanvas = document.createElement('canvas');
    const thumbScale = Math.min(1, 260 / cw);
    thumbCanvas.width = Math.max(1, Math.round(cw * thumbScale));
    thumbCanvas.height = Math.max(1, Math.round(ch * thumbScale));
    thumbCanvas.getContext('2d')?.drawImage(displayCanvas, 0, 0, thumbCanvas.width, thumbCanvas.height);

    importedPages.push({
      id: pageId,
      isImportedPdf: true,
      width: Math.round(logicalW),
      height: Math.round(logicalH),
      rotation: 0,
      bgImage: thumbCanvas.toDataURL('image/jpeg', 0.82),
      html: '',
      textBlocks,
      qrCodes: detectedQrCodes,
      overlays: [],
      canvasData: null,
    });
  }

  onProgress?.(98, 'Menyelesaikan konfigurasi editor...');

  return {
    id: `doc-${Date.now()}`,
    name: file.name,
    watermark: { text: '', size: 72, rotation: -45, opacity: 18, color: '#64748b' },
    headerFooter: { header: '', footer: '', showPageNum: false },
    metadata: extractedMetadata,
    security: {
      enabled: false,
      userPassword: '',
      ownerPassword: '',
      allowPrint: true,
      allowCopy: true,
      allowModify: true,
    },
    detectedFonts: Array.from(docFontRegistry.values()).sort((a, b) => b.blockCount - a.blockCount),
    pages: importedPages,
  };
}
