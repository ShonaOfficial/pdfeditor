import { jsPDF, type jsPDFOptions } from 'jspdf';
import type { HeaderFooterConfig, OverlayItem, PdfDocument, PdfPage, WatermarkConfig } from '../types/pdf';
import { pdfCanvasStore, redrawImportedPageCanvas } from './pdfImporter';
import { applyPageFilterToCanvas } from './pageFilters';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function applyCssTextTransform(text: string, transform: string): string {
  if (transform === 'uppercase') return text.toUpperCase();
  if (transform === 'lowercase') return text.toLowerCase();
  if (transform === 'capitalize') {
    return text.replace(/(^|\s)(\S)/g, (_, sp: string, ch: string) => sp + ch.toUpperCase());
  }
  return text;
}

function getBorderRadii(cs: CSSStyleDeclaration, ratioX: number, w: number, h: number): [number, number, number, number] {
  const cap = (v: number) => Math.max(0, Math.min(v, w / 2, h / 2));
  return [
    cap((parseFloat(cs.borderTopLeftRadius) || 0) * ratioX),
    cap((parseFloat(cs.borderTopRightRadius) || 0) * ratioX),
    cap((parseFloat(cs.borderBottomRightRadius) || 0) * ratioX),
    cap((parseFloat(cs.borderBottomLeftRadius) || 0) * ratioX),
  ];
}

function findFirstLineRect(el: HTMLElement): DOMRect | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let n: Node | null = walker.nextNode();
  while (n) {
    const val = n.textContent || '';
    const idx = val.search(/\S/);
    if (idx >= 0) {
      const range = document.createRange();
      range.setStart(n, idx);
      range.setEnd(n, idx + 1);
      const rects = range.getClientRects();
      if (rects.length > 0) return rects[0];
    }
    n = walker.nextNode();
  }
  return null;
}

/**
 * Render an HTML template page (non-imported) cleanly to a high-DPI 2D canvas
 * inside an isolated, unscaled, unrotated offscreen container so viewport zoom,
 * page rotation, and Single Page view never distort font sizes or skip hidden pages.
 */
async function renderHtmlDomPageToCanvas(
  page: PdfPage,
  ctx: CanvasRenderingContext2D,
  logicalW: number,
  logicalH: number
): Promise<void> {
  try {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }
  } catch {
    // Continue if FontFaceSet check fails
  }

  const liveEl = document.getElementById(`page-content-${page.id}`);
  const htmlSource = liveEl ? liveEl.innerHTML : page.html || '';

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-100000px';
  host.style.top = '0px';
  host.style.width = `${logicalW}px`;
  host.style.height = `${logicalH}px`;
  host.style.background = '#ffffff';
  host.style.color = '#1e293b';
  host.style.margin = '0';
  host.style.padding = '0';
  host.style.overflow = 'hidden';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-9999';
  host.style.transform = 'none';

  const layer = document.createElement('div');
  layer.className = 'pdf-content-layer w-full h-full relative';
  layer.innerHTML = htmlSource;
  layer.querySelectorAll('.search-match-highlight, .search-match-active').forEach((node) => {
    node.classList.remove('search-match-highlight', 'search-match-active');
  });
  host.appendChild(layer);
  document.body.appendChild(host);

  try {
    const pageRect = layer.getBoundingClientRect();
    if (pageRect.width <= 0 || pageRect.height <= 0) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      return;
    }

    const domToCanvasX = (v: number) => ((v - pageRect.left) / pageRect.width) * ctx.canvas.width;
    const domToCanvasY = (v: number) => ((v - pageRect.top) / pageRect.height) * ctx.canvas.height;
    const ratioX = ctx.canvas.width / pageRect.width;
    const ratioY = ctx.canvas.height / pageRect.height;

    // Draw white sheet background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    // 1. Draw container backgrounds, rounded borders, embedded images, and list markers
    const elements = layer.querySelectorAll<HTMLElement>('*');
    elements.forEach((el) => {
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.01) return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;

      const x = domToCanvasX(r.left);
      const y = domToCanvasY(r.top);
      const w = r.width * ratioX;
      const h = r.height * ratioY;
      const radii = getBorderRadii(cs, ratioX, w, h);
      const hasRadius = radii.some((rv) => rv > 0.5);

      // Background fill
      if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') {
        ctx.save();
        ctx.fillStyle = cs.backgroundColor;
        if (hasRadius) {
          ctx.beginPath();
          ctx.roundRect(x, y, w, h, radii);
          ctx.fill();
        } else {
          ctx.fillRect(x, y, w, h);
        }
        ctx.restore();
      }

      // Embedded <img> inside HTML page
      if (el.tagName === 'IMG') {
        const imgEl = el as HTMLImageElement;
        if (imgEl.complete && imgEl.naturalWidth > 0) {
          try {
            ctx.save();
            if (hasRadius) {
              ctx.beginPath();
              ctx.roundRect(x, y, w, h, radii);
              ctx.clip();
            }
            ctx.drawImage(imgEl, x, y, w, h);
            ctx.restore();
          } catch {
            // Skip tainted/unreadable images cleanly
          }
        }
      }

      // Borders (smooth rounded stroke when uniform, per-side otherwise)
      const bwT = parseFloat(cs.borderTopWidth) || 0;
      const bwB = parseFloat(cs.borderBottomWidth) || 0;
      const bwL = parseFloat(cs.borderLeftWidth) || 0;
      const bwR = parseFloat(cs.borderRightWidth) || 0;
      const uniformWidth =
        bwT > 0 && Math.abs(bwT - bwB) < 0.25 && Math.abs(bwT - bwL) < 0.25 && Math.abs(bwT - bwR) < 0.25;
      const uniformColor =
        cs.borderTopColor === cs.borderBottomColor &&
        cs.borderTopColor === cs.borderLeftColor &&
        cs.borderTopColor === cs.borderRightColor;

      if (
        uniformWidth &&
        uniformColor &&
        hasRadius &&
        cs.borderTopColor !== 'rgba(0, 0, 0, 0)' &&
        cs.borderTopColor !== 'transparent'
      ) {
        const bw = bwT * ratioX;
        ctx.save();
        ctx.strokeStyle = cs.borderTopColor;
        ctx.lineWidth = bw;
        ctx.beginPath();
        ctx.roundRect(x + bw / 2, y + bw / 2, Math.max(0, w - bw), Math.max(0, h - bw), radii);
        ctx.stroke();
        ctx.restore();
      } else {
        const drawSide = (bw: number, bc: string, x1: number, y1: number, x2: number, y2: number) => {
          if (bw > 0 && bc && bc !== 'rgba(0, 0, 0, 0)' && bc !== 'transparent') {
            ctx.save();
            ctx.strokeStyle = bc;
            ctx.lineWidth = bw * ratioX;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.restore();
          }
        };
        drawSide(bwT, cs.borderTopColor, x, y, x + w, y);
        drawSide(bwB, cs.borderBottomColor, x, y + h, x + w, y + h);
        drawSide(bwL, cs.borderLeftColor, x, y, x, y + h);
        drawSide(bwR, cs.borderRightColor, x + w, y, x + w, y + h);
      }

      // List item markers (<ul> disc/circle/square & <ol> decimal)
      if (el.tagName === 'LI' && cs.display === 'list-item' && cs.listStyleType !== 'none') {
        const firstRect = findFirstLineRect(el);
        const fsPx = parseFloat(cs.fontSize) * ratioY;
        const markerY = firstRect
          ? domToCanvasY(firstRect.top + firstRect.height * 0.5)
          : y + fsPx * 0.65;
        const markerX = (firstRect ? domToCanvasX(firstRect.left) : x) - fsPx * 0.72;

        ctx.save();
        ctx.fillStyle = cs.color || '#1e293b';
        ctx.strokeStyle = cs.color || '#1e293b';
        if (cs.listStyleType === 'decimal' && el.parentElement) {
          const items = Array.from(el.parentElement.children).filter((c) => c.tagName === 'LI');
          const idx = Math.max(1, items.indexOf(el) + 1);
          ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${fsPx.toFixed(2)}px ${cs.fontFamily}`;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${idx}.`, markerX + fsPx * 0.35, markerY);
        } else if (cs.listStyleType === 'square') {
          const sz = Math.max(3, fsPx * 0.3);
          ctx.fillRect(markerX - sz / 2, markerY - sz / 2, sz, sz);
        } else if (cs.listStyleType === 'circle') {
          ctx.lineWidth = Math.max(1, ratioX);
          ctx.beginPath();
          ctx.arc(markerX, markerY, Math.max(2, fsPx * 0.16), 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(markerX, markerY, Math.max(2, fsPx * 0.17), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    });

    // 2. Draw all visible text nodes at their exact 1:1 browser-laid-out line positions
    const hasLetterSpacingProp = 'letterSpacing' in ctx;
    const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
    let node: Node | null = walker.nextNode();
    while (node) {
      const textVal = node.textContent || '';
      if (textVal.trim().length > 0 && node.parentElement) {
        const parent = node.parentElement;
        const cs = window.getComputedStyle(parent);
        if (cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) >= 0.01) {
          const range = document.createRange();
          const words = textVal.split(/(\s+)/);
          let offset = 0;

          ctx.save();
          const fs = parseFloat(cs.fontSize) * ratioY;
          ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${fs.toFixed(2)}px ${cs.fontFamily}`;
          ctx.fillStyle = cs.color || '#1e293b';
          ctx.textBaseline = 'top';
          ctx.textAlign = 'left';

          const lsPx = parseFloat(cs.letterSpacing);
          if (hasLetterSpacingProp) {
            (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = Number.isFinite(lsPx)
              ? `${(lsPx * ratioX).toFixed(2)}px`
              : '0px';
          }

          const hasUnderline = cs.textDecorationLine.includes('underline');
          const hasStrike = cs.textDecorationLine.includes('line-through');

          const paintSegment = (segText: string, rect: DOMRect) => {
            if (!segText || rect.width <= 0 || rect.height <= 0) return;
            const tx = domToCanvasX(rect.left);
            const ty = domToCanvasY(rect.top);
            const targetW = rect.width * ratioX;
            const measuredW = ctx.measureText(segText).width;

            if (targetW > 1 && measuredW > targetW * 1.01) {
              ctx.save();
              ctx.translate(tx, ty);
              ctx.scale(targetW / measuredW, 1);
              ctx.fillText(segText, 0, 0);
              ctx.restore();
            } else {
              ctx.fillText(segText, tx, ty);
            }

            if (hasUnderline || hasStrike) {
              ctx.save();
              ctx.strokeStyle = cs.textDecorationColor || cs.color || '#1e293b';
              ctx.lineWidth = Math.max(1, fs * 0.075);
              const lineY = hasStrike ? ty + fs * 0.55 : ty + fs * 1.06;
              ctx.beginPath();
              ctx.moveTo(tx, lineY);
              ctx.lineTo(tx + targetW, lineY);
              ctx.stroke();
              ctx.restore();
            }
          };

          for (const token of words) {
            const len = token.length;
            if (token.trim().length > 0) {
              range.setStart(node, offset);
              range.setEnd(node, offset + len);
              const rects = range.getClientRects();
              if (rects.length === 1) {
                paintSegment(applyCssTextTransform(token, cs.textTransform), rects[0]);
              } else if (rects.length > 1) {
                for (let ci = 0; ci < len; ci++) {
                  const ch = token[ci];
                  if (!ch.trim()) continue;
                  range.setStart(node, offset + ci);
                  range.setEnd(node, offset + ci + 1);
                  const charRects = range.getClientRects();
                  if (charRects.length > 0) {
                    paintSegment(applyCssTextTransform(ch, cs.textTransform), charRects[0]);
                  }
                }
              }
            }
            offset += len;
          }
          ctx.restore();
        }
      }
      node = walker.nextNode();
    }
  } finally {
    host.remove();
  }
}

async function drawOverlaysAndDecorations(
  ctx: CanvasRenderingContext2D,
  page: PdfPage,
  pageIndex: number,
  totalPages: number,
  watermark: WatermarkConfig,
  headerFooter: HeaderFooterConfig,
  scaleX: number,
  scaleY: number
): Promise<void> {
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;

  // 1. Watermark
  if (watermark.text.trim()) {
    ctx.save();
    ctx.translate(cw / 2, ch / 2);
    ctx.rotate((watermark.rotation * Math.PI) / 180);
    ctx.globalAlpha = Math.max(0.02, Math.min(1, watermark.opacity / 100));
    ctx.fillStyle = watermark.color || '#64748b';
    ctx.font = `900 ${(watermark.size * scaleY).toFixed(1)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(watermark.text.toUpperCase(), 0, 0);
    ctx.restore();
  }

  // 2. Header & Footer
  if (headerFooter.header) {
    ctx.save();
    ctx.fillStyle = '#64748b';
    ctx.font = `500 ${(11 * scaleY).toFixed(1)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(headerFooter.header, cw / 2, 12 * scaleY);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.7)';
    ctx.lineWidth = scaleY;
    ctx.beginPath();
    ctx.moveTo(40 * scaleX, 28 * scaleY);
    ctx.lineTo(cw - 40 * scaleX, 28 * scaleY);
    ctx.stroke();
    ctx.restore();
  }

  if (headerFooter.footer || headerFooter.showPageNum) {
    ctx.save();
    ctx.fillStyle = '#64748b';
    ctx.font = `500 ${(11 * scaleY).toFixed(1)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = 'bottom';
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.7)';
    ctx.lineWidth = scaleY;
    ctx.beginPath();
    ctx.moveTo(40 * scaleX, ch - 28 * scaleY);
    ctx.lineTo(cw - 40 * scaleX, ch - 28 * scaleY);
    ctx.stroke();

    if (headerFooter.footer) {
      ctx.textAlign = 'left';
      ctx.fillText(headerFooter.footer, 40 * scaleX, ch - 12 * scaleY);
    }
    if (headerFooter.showPageNum) {
      ctx.textAlign = 'right';
      ctx.fillText(`Halaman ${pageIndex + 1} dari ${totalPages}`, cw - 40 * scaleX, ch - 12 * scaleY);
    }
    ctx.restore();
  }

  // 3. Freehand / Highlight / Redact Annotation Canvas
  if (page.canvasData) {
    try {
      const annImg = await loadImage(page.canvasData);
      ctx.drawImage(annImg, 0, 0, cw, ch);
    } catch {
      // Skip if invalid
    }
  }

  // 4. Overlays (Text Box, Sticky Note, Stamp, Image/Signature, Shape)
  for (const item of page.overlays) {
    await drawOverlayItem(ctx, item, scaleX, scaleY);
  }
}

async function drawOverlayItem(
  ctx: CanvasRenderingContext2D,
  item: OverlayItem,
  scaleX: number,
  scaleY: number
): Promise<void> {
  const x = item.x * scaleX;
  const y = item.y * scaleY;
  const w = (item.width || 160) * scaleX;
  const h = (item.height || 60) * scaleY;

  if (item.type === 'text' && item.text) {
    ctx.save();
    const fs = (item.fontSize || 14) * scaleY;
    ctx.font = `400 ${fs.toFixed(1)}px ${item.fontFamily || '"Plus Jakarta Sans", sans-serif'}`;
    ctx.fillStyle = item.color || '#1e293b';
    ctx.textBaseline = 'top';
    const lines = item.text.split('\n');
    lines.forEach((line, idx) => {
      ctx.fillText(line, x + 8 * scaleX, y + 4 * scaleY + idx * fs * 1.35);
    });
    ctx.restore();
  } else if (item.type === 'note') {
    const nw = 192 * scaleX;
    const nh = 84 * scaleY;
    ctx.save();
    ctx.fillStyle = '#fef3c7';
    ctx.strokeStyle = '#fcd34d';
    ctx.lineWidth = scaleX;
    ctx.beginPath();
    ctx.roundRect(x, y, nw, nh, 10 * scaleX);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.fillRect(x + scaleX, y + scaleY, nw - 2 * scaleX, 22 * scaleY);
    ctx.fillStyle = '#78350f';
    ctx.font = `700 ${(10 * scaleY).toFixed(1)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText('Catatan', x + 10 * scaleX, y + 6 * scaleY);

    ctx.fillStyle = '#1e293b';
    ctx.font = `400 ${(11.5 * scaleY).toFixed(1)}px "Plus Jakarta Sans", sans-serif`;
    const noteText = item.text || '';
    ctx.fillText(noteText.slice(0, 42), x + 10 * scaleX, y + 30 * scaleY, nw - 20 * scaleX);
    if (noteText.length > 42) {
      ctx.fillText(noteText.slice(42, 84), x + 10 * scaleX, y + 48 * scaleY, nw - 20 * scaleX);
    }
    ctx.restore();
  } else if (item.type === 'stamp' && item.src) {
    try {
      const img = await loadImage(item.src);
      const ratio = img.naturalWidth / (img.naturalHeight || 1);
      const drawW = w;
      const drawH = item.height ? h : drawW / ratio;
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      // Fit image inside (drawW, drawH) preserving aspect ratio (mirrors object-contain)
      const scaleFit = Math.min(drawW / Math.max(1, img.naturalWidth), drawH / Math.max(1, img.naturalHeight));
      const fw = img.naturalWidth * scaleFit;
      const fh = img.naturalHeight * scaleFit;
      ctx.drawImage(img, x + (drawW - fw) / 2, y + (drawH - fh) / 2, fw, fh);
      ctx.restore();
    } catch {
      // Skip broken custom stamp image
    }
  } else if (item.type === 'stamp' && item.label) {
    const stampColors: Record<string, { border: string; text: string; bg: string }> = {
      APPROVED: { border: '#059669', text: '#059669', bg: 'rgba(236, 253, 245, 0.5)' },
      CONFIDENTIAL: { border: '#dc2626', text: '#dc2626', bg: 'rgba(254, 242, 242, 0.5)' },
      DRAFT: { border: '#d97706', text: '#d97706', bg: 'rgba(255, 251, 235, 0.5)' },
      URGENT: { border: '#be123c', text: '#be123c', bg: 'rgba(255, 241, 242, 0.5)' },
      REVISED: { border: '#2563eb', text: '#2563eb', bg: 'rgba(239, 246, 255, 0.5)' },
    };
    const st = stampColors[item.label] || stampColors.APPROVED;
    ctx.save();
    ctx.font = `800 ${(14 * scaleY).toFixed(1)}px "Plus Jakarta Sans", sans-serif`;
    const tw = ctx.measureText(item.label).width;
    const bw = tw + 34 * scaleX;
    const bh = 34 * scaleY;
    ctx.translate(x + bw / 2, y + bh / 2);
    ctx.rotate((-8 * Math.PI) / 180);
    ctx.fillStyle = st.bg;
    ctx.strokeStyle = st.border;
    ctx.lineWidth = 3 * scaleX;
    ctx.beginPath();
    ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 6 * scaleX);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = st.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.label, 0, 0);
    ctx.restore();
  } else if (item.type === 'image' && item.src) {
    try {
      const img = await loadImage(item.src);
      const ratio = img.naturalWidth / (img.naturalHeight || 1);
      const drawW = w;
      const drawH = item.height ? h : drawW / ratio;
      ctx.drawImage(img, x, y, drawW, drawH);
    } catch {
      // Skip broken image
    }
  } else if (item.type === 'shape') {
    const sw = (item.strokeWidth || 3) * scaleX;
    ctx.save();
    ctx.strokeStyle = item.color || '#ef4444';
    ctx.fillStyle = item.color || '#ef4444';
    ctx.lineWidth = sw;
    ctx.lineCap = 'round';
    if (item.shape === 'rect') {
      ctx.beginPath();
      ctx.roundRect(x + sw / 2, y + sw / 2, Math.max(4, w - sw), Math.max(4, h - sw), 4 * scaleX);
      ctx.stroke();
    } else if (item.shape === 'circle') {
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2, Math.max(2, w / 2 - sw), Math.max(2, h / 2 - sw), 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (item.shape === 'line') {
      ctx.beginPath();
      ctx.moveTo(x + w * 0.04, y + h / 2);
      ctx.lineTo(x + w * 0.96, y + h / 2);
      ctx.stroke();
    } else if (item.shape === 'arrow') {
      const x1 = x + w * 0.08;
      const y1 = y + h * 0.85;
      const x2 = x + w * 0.88;
      const y2 = y + h * 0.15;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const headLen = 12 * scaleX;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(ang - Math.PI / 6), y2 - headLen * Math.sin(ang - Math.PI / 6));
      ctx.lineTo(x2 - headLen * Math.cos(ang + Math.PI / 6), y2 - headLen * Math.sin(ang + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Parse a 1-based page range string such as "1-3, 5, 7-8" into sorted unique 0-based page indices.
 */
export function parsePageRange(input: string, totalPages: number): number[] {
  if (totalPages <= 0) return [];
  const trimmed = input.trim();
  if (!trimmed) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const indices = new Set<number>();
  const parts = trimmed.split(/[,;\s]+/).filter(Boolean);
  for (const part of parts) {
    const match = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) continue;
    const start = Math.max(1, Math.min(totalPages, parseInt(match[1], 10)));
    const end = match[2] ? Math.max(1, Math.min(totalPages, parseInt(match[2], 10))) : start;
    const lo = Math.min(start, end);
    const hi = Math.max(start, end);
    for (let p = lo; p <= hi; p++) {
      indices.add(p - 1);
    }
  }
  return Array.from(indices).sort((a, b) => a - b);
}

/**
 * Render a single PdfPage (imported or template) onto a crisp high-DPI canvas with
 * 100% identical fonts, tight ink erase, replaced QR codes, overlays, watermarks, and rotation.
 */
export async function renderPageToExportCanvas(
  page: PdfPage,
  pageIndex: number,
  totalPages: number,
  watermark: WatermarkConfig,
  headerFooter: HeaderFooterConfig,
  resolutionScale = 1
): Promise<{ canvas: HTMLCanvasElement; outW: number; outH: number }> {
  const logicalW = page.width || 794;
  const logicalH = page.height || 1123;

  let exportCanvas: HTMLCanvasElement;
  let scaleX: number;
  let scaleY: number;

  if (page.isImportedPdf && pdfCanvasStore[page.id]) {
    // Render ALL edited text blocks cleanly onto displayCanvas (focusedBlockId = null)
    // using the exact same pixel-calibrated Canvas 2D engine shown live & in Before/After Compare!
    redrawImportedPageCanvas(page, null);
    const store = pdfCanvasStore[page.id];
    exportCanvas = document.createElement('canvas');
    exportCanvas.width = store.displayCanvas.width;
    exportCanvas.height = store.displayCanvas.height;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) throw new Error('Export canvas context unavailable');

    scaleX = exportCanvas.width / logicalW;
    scaleY = exportCanvas.height / logicalH;

    // 1. Paint crisp displayCanvas (unedited original PDF + intact background + pixel-calibrated edited text!)
    ctx.drawImage(store.displayCanvas, 0, 0);

    // 2.5 Paint any replaced/edited QR Codes crisply at their exact bounding boxes
    for (const qr of page.qrCodes || []) {
      if (!qr.edited || !qr.replacementDataUrl) continue;
      try {
        const qrImg = await loadImage(qr.replacementDataUrl);
        ctx.drawImage(qrImg, qr.x * scaleX, qr.y * scaleY, qr.width * scaleX, qr.height * scaleY);
      } catch {
        // Skip invalid replacement image
      }
    }

    // 3. Paint watermark, header/footer, annotations, and overlays
    await drawOverlaysAndDecorations(ctx, page, pageIndex, totalPages, watermark, headerFooter, scaleX, scaleY);
  } else {
    const dpiScale = 2.2;
    exportCanvas = document.createElement('canvas');
    exportCanvas.width = Math.round(logicalW * dpiScale);
    exportCanvas.height = Math.round(logicalH * dpiScale);
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) throw new Error('Export canvas context unavailable');

    scaleX = dpiScale;
    scaleY = dpiScale;

    await renderHtmlDomPageToCanvas(page, ctx, logicalW, logicalH);

    await drawOverlaysAndDecorations(ctx, page, pageIndex, totalPages, watermark, headerFooter, scaleX, scaleY);
  }

  // Apply non-destructive page filter (Magic Color, PDF Tajam, B&W, Ink, Warm/Cool, sliders)
  if (page.pageFilter) {
    applyPageFilterToCanvas(exportCanvas, page.pageFilter);
  }

  // Handle explicit page rotation (90 / 180 / 270 deg)
  const normRot = ((page.rotation % 360) + 360) % 360;
  let finalCanvas = exportCanvas;
  let outW = logicalW;
  let outH = logicalH;

  if (normRot !== 0) {
    const rotCanvas = document.createElement('canvas');
    if (normRot === 90 || normRot === 270) {
      rotCanvas.width = exportCanvas.height;
      rotCanvas.height = exportCanvas.width;
      outW = logicalH;
      outH = logicalW;
    } else {
      rotCanvas.width = exportCanvas.width;
      rotCanvas.height = exportCanvas.height;
    }
    const rCtx = rotCanvas.getContext('2d');
    if (rCtx) {
      rCtx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
      rCtx.rotate((normRot * Math.PI) / 180);
      rCtx.drawImage(exportCanvas, -exportCanvas.width / 2, -exportCanvas.height / 2);
    }
    finalCanvas = rotCanvas;
  }

  // Apply optional resolution downscale for compact export preset
  if (resolutionScale < 0.99 && resolutionScale > 0.25) {
    const scaled = document.createElement('canvas');
    scaled.width = Math.max(1, Math.round(finalCanvas.width * resolutionScale));
    scaled.height = Math.max(1, Math.round(finalCanvas.height * resolutionScale));
    const sCtx = scaled.getContext('2d');
    if (sCtx) {
      sCtx.imageSmoothingEnabled = true;
      sCtx.imageSmoothingQuality = 'high';
      sCtx.drawImage(finalCanvas, 0, 0, scaled.width, scaled.height);
      finalCanvas = scaled;
    }
  }

  return { canvas: finalCanvas, outW, outH };
}

function triggerBlobOrDataUrlDownload(dataUrl: string, fileName: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function sanitizeBaseName(name: string): string {
  const stripped = name.trim().replace(/\.(pdf|png|jpe?g)$/i, '').replace(/[\\/:*?"<>|]+/g, '_');
  return stripped || 'Dokumen_PDF_Studio';
}

/**
 * Export active PdfDocument to PDF, PNG, or JPG with custom filename, page selection,
 * quality preset, real PDF password encryption, and metadata control.
 */
export async function exportDocumentWithOptions(
  doc: PdfDocument,
  options: {
    fileName: string;
    format: 'pdf' | 'png' | 'jpg';
    quality: 'high' | 'balanced' | 'compact';
    pageIndices?: number[];
    applySecurityAndMetadata?: boolean;
  },
  onProgress?: (percent: number, status: string) => void
): Promise<{ exportedFiles: string[]; pageCount: number }> {
  const selectedIndices =
    options.pageIndices && options.pageIndices.length > 0
      ? options.pageIndices.filter((i) => i >= 0 && i < doc.pages.length)
      : doc.pages.map((_, i) => i);

  if (selectedIndices.length === 0) {
    throw new Error('Tidak ada halaman valid untuk diekspor.');
  }

  const baseName = sanitizeBaseName(options.fileName || doc.name);
  const resScale = options.quality === 'compact' ? 0.72 : options.quality === 'balanced' ? 0.92 : 1;

  onProgress?.(5, 'Menyiapkan mesin ekspor resolusi tinggi...');

  // IMAGE EXPORT (PNG or JPG)
  if (options.format === 'png' || options.format === 'jpg') {
    const mime = options.format === 'png' ? 'image/png' : 'image/jpeg';
    const jpgQuality = options.quality === 'high' ? 0.97 : options.quality === 'balanced' ? 0.88 : 0.74;
    const ext = options.format === 'png' ? 'png' : 'jpg';
    const exportedFiles: string[] = [];

    for (let idx = 0; idx < selectedIndices.length; idx++) {
      const pageIndex = selectedIndices[idx];
      const page = doc.pages[pageIndex];
      onProgress?.(
        Math.round(10 + ((idx + 1) / selectedIndices.length) * 85),
        `Merender gambar halaman ${pageIndex + 1} (${idx + 1}/${selectedIndices.length})...`
      );

      const { canvas } = await renderPageToExportCanvas(
        page,
        pageIndex,
        doc.pages.length,
        doc.watermark,
        doc.headerFooter,
        resScale
      );

      const dataUrl = options.format === 'png' ? canvas.toDataURL(mime) : canvas.toDataURL(mime, jpgQuality);
      const outFile =
        selectedIndices.length === 1 ? `${baseName}.${ext}` : `${baseName}_hal${pageIndex + 1}.${ext}`;

      triggerBlobOrDataUrlDownload(dataUrl, outFile);
      exportedFiles.push(outFile);

      if (selectedIndices.length > 1) {
        await new Promise((r) => window.setTimeout(r, 180));
      }
    }

    onProgress?.(100, 'Gambar berhasil diunduh');
    return { exportedFiles, pageCount: selectedIndices.length };
  }

  // PDF EXPORT (with real jsPDF encryption & metadata control)
  const useSec = options.applySecurityAndMetadata !== false && doc.security?.enabled;
  const userPermissions: Array<'print' | 'modify' | 'copy' | 'annot-forms'> = [];
  if (useSec) {
    if (doc.security.allowPrint) userPermissions.push('print');
    if (doc.security.allowCopy) userPermissions.push('copy');
    if (doc.security.allowModify) {
      userPermissions.push('modify');
      userPermissions.push('annot-forms');
    }
  }

  let pdf: jsPDF | null = null;

  for (let idx = 0; idx < selectedIndices.length; idx++) {
    const pageIndex = selectedIndices[idx];
    const page = doc.pages[pageIndex];
    onProgress?.(
      Math.round(10 + ((idx + 1) / selectedIndices.length) * 84),
      `Merender halaman ${pageIndex + 1} (${idx + 1}/${selectedIndices.length})...`
    );

    const { canvas: finalCanvas, outW, outH } = await renderPageToExportCanvas(
      page,
      pageIndex,
      doc.pages.length,
      doc.watermark,
      doc.headerFooter,
      resScale
    );

    const usePng =
      options.quality === 'high' && finalCanvas.width * finalCanvas.height < 6_800_000;
    const jpgQ = options.quality === 'high' ? 0.96 : options.quality === 'balanced' ? 0.9 : 0.72;
    const imgFormat = usePng ? 'PNG' : 'JPEG';
    const imgData = usePng ? finalCanvas.toDataURL('image/png') : finalCanvas.toDataURL('image/jpeg', jpgQ);
    const orient = outW > outH ? 'l' : 'p';

    if (idx === 0) {
      const pdfInit: jsPDFOptions = {
        orientation: orient,
        unit: 'px',
        format: [outW, outH],
        hotfixes: ['px_scaling'],
      };
      if (useSec && (doc.security.userPassword || doc.security.ownerPassword)) {
        pdfInit.encryption = {
          userPassword: doc.security.userPassword || '',
          ownerPassword: doc.security.ownerPassword || doc.security.userPassword || 'pdf-studio-owner',
          userPermissions,
        };
      }
      pdf = new jsPDF(pdfInit);
    } else {
      pdf!.addPage([outW, outH], orient);
    }

    pdf!.addImage(imgData, imgFormat, 0, 0, outW, outH, undefined, 'FAST');
  }

  // Apply or scrub PDF document metadata
  if (pdf && options.applySecurityAndMetadata !== false && doc.metadata) {
    if (doc.metadata.stripMetadata) {
      pdf.setProperties({
        title: '',
        subject: '',
        author: '',
        keywords: '',
        creator: '',
      });
    } else {
      pdf.setProperties({
        title: doc.metadata.title || baseName,
        subject: doc.metadata.subject || '',
        author: doc.metadata.author || '',
        keywords: doc.metadata.keywords || '',
        creator: doc.metadata.creator || 'PurrPDF',
      });
    }
  }

  const outName = `${baseName}.pdf`;
  onProgress?.(99, 'Menyimpan file PDF...');
  pdf?.save(outName);
  return { exportedFiles: [outName], pageCount: selectedIndices.length };
}

/**
 * Render and immediately download a cropped area of a page as a crisp PNG image.
 */
export async function exportPageCropToImage(
  doc: PdfDocument,
  pageIndex: number,
  rect: { x: number; y: number; width: number; height: number }
): Promise<string> {
  const page = doc.pages[pageIndex];
  if (!page) throw new Error('Halaman tidak ditemukan');

  const { canvas } = await renderPageToExportCanvas(
    page,
    pageIndex,
    doc.pages.length,
    doc.watermark,
    doc.headerFooter,
    1
  );

  const logicalW = page.width || 794;
  const logicalH = page.height || 1123;
  const scaleX = canvas.width / logicalW;
  const scaleY = canvas.height / logicalH;

  const sx = Math.max(0, Math.round(rect.x * scaleX));
  const sy = Math.max(0, Math.round(rect.y * scaleY));
  const sw = Math.max(4, Math.min(canvas.width - sx, Math.round(rect.width * scaleX)));
  const sh = Math.max(4, Math.min(canvas.height - sy, Math.round(rect.height * scaleY)));

  const cropped = document.createElement('canvas');
  cropped.width = sw;
  cropped.height = sh;
  const ctx = cropped.getContext('2d');
  if (ctx) {
    ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
  }

  const outName = `${sanitizeBaseName(doc.name)}_crop_hal${pageIndex + 1}.png`;
  triggerBlobOrDataUrlDownload(cropped.toDataURL('image/png'), outName);
  return outName;
}

/**
 * Convenience wrapper for default full PDF export.
 */
export async function exportDocumentToRealPdf(
  doc: PdfDocument,
  onProgress?: (percent: number, status: string) => void
): Promise<string> {
  const res = await exportDocumentWithOptions(
    doc,
    {
      fileName: doc.name,
      format: 'pdf',
      quality: 'high',
      applySecurityAndMetadata: true,
    },
    onProgress
  );
  return res.exportedFiles[0] || doc.name;
}

/**
 * Render the active PdfDocument into a base64 PDF payload + compact JPEG thumbnail
 * for saving directly to the user's Cloud Dashboard (/api/files).
 */
export async function exportDocumentToBase64(
  doc: PdfDocument,
  onProgress?: (percent: number, status: string) => void
): Promise<{ pdfDataBase64: string; thumbnailDataUrl: string; pageCount: number; fileName: string }> {
  const baseName = sanitizeBaseName(doc.name);
  let pdf: jsPDF | null = null;
  let thumbnailDataUrl = '';

  for (let pageIndex = 0; pageIndex < doc.pages.length; pageIndex++) {
    const page = doc.pages[pageIndex];
    onProgress?.(
      Math.round(10 + ((pageIndex + 1) / Math.max(1, doc.pages.length)) * 80),
      `Menyiapkan halaman ${pageIndex + 1}/${doc.pages.length} untuk Cloud...`
    );

    const { canvas: finalCanvas, outW, outH } = await renderPageToExportCanvas(
      page,
      pageIndex,
      doc.pages.length,
      doc.watermark,
      doc.headerFooter,
      0.92
    );

    if (pageIndex === 0) {
      const thumbCanvas = document.createElement('canvas');
      const thumbW = 240;
      const thumbH = Math.max(120, Math.round((finalCanvas.height / Math.max(1, finalCanvas.width)) * thumbW));
      thumbCanvas.width = thumbW;
      thumbCanvas.height = thumbH;
      const tCtx = thumbCanvas.getContext('2d');
      if (tCtx) {
        tCtx.fillStyle = '#ffffff';
        tCtx.fillRect(0, 0, thumbW, thumbH);
        tCtx.drawImage(finalCanvas, 0, 0, thumbW, thumbH);
        thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.78);
      }
    }

    const imgData = finalCanvas.toDataURL('image/jpeg', 0.93);
    const orient = outW > outH ? 'l' : 'p';

    if (pageIndex === 0) {
      pdf = new jsPDF({
        orientation: orient,
        unit: 'px',
        format: [outW, outH],
        hotfixes: ['px_scaling'],
      });
    } else {
      pdf!.addPage([outW, outH], orient);
    }

    pdf!.addImage(imgData, 'JPEG', 0, 0, outW, outH, undefined, 'FAST');
  }

  onProgress?.(95, 'Mengompresi payload PDF...');
  const dataUri = pdf ? pdf.output('datauristring') : '';
  const commaIdx = dataUri.indexOf(',');
  const pdfDataBase64 = commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : '';
  onProgress?.(100, 'Siap disimpan ke Cloud');

  return {
    pdfDataBase64,
    thumbnailDataUrl,
    pageCount: doc.pages.length,
    fileName: `${baseName}.pdf`,
  };
}

