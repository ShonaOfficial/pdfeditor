import React, { useEffect, useRef, useState } from 'react';
import { Check, Crop, Download, MoveHorizontal, Pencil, QrCode, StickyNote, X } from 'lucide-react';
import type {
  CropRect,
  DetectedQrCode,
  HeaderFooterConfig,
  OverlayItem,
  PdfPage,
  PdfTextBlock,
  ToolProps,
  ToolType,
  WatermarkConfig,
} from '../types/pdf';
import { pdfCanvasStore, redrawImportedPageCanvas } from '../utils/pdfImporter';
import { hasFullEmbeddedGlyphCoverage } from '../utils/pdfFontEngine';
import { buildCssPageFilter } from '../utils/pageFilters';

interface PageCanvasProps {
  page: PdfPage;
  pageIndex: number;
  totalPages: number;
  zoom: number;
  activeTool: ToolType;
  toolProps: ToolProps;
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  highlightedFontId: string | null;
  selectedQrId: string | null;
  showQrOverlays: boolean;
  compareMode: boolean;
  compareSplit: number;
  isCropTarget: boolean;
  onChangeCompareSplit: (pct: number) => void;
  onApplyCrop: (pageIndex: number, rect: CropRect) => void;
  onExportCropImage: (pageIndex: number, rect: CropRect) => void;
  onCancelCrop: () => void;
  onActivatePage: (pageNum: number) => void;
  onPlaceToolAt: (pageIndex: number, x: number, y: number) => void;
  onFocusEditable: (el: HTMLElement, pdfBlockInfo?: { pageIndex: number; blockId: string }) => void;
  onEditPdfBlock: (pageIndex: number, blockId: string, patch: Partial<PdfTextBlock>) => void;
  onSelectQrCode: (pageIndex: number, qr: DetectedQrCode) => void;
  onHtmlContentChange: (pageIndex: number, newHtml: string) => void;
  onUpdateCanvasData: (pageIndex: number, dataUrl: string) => void;
  onUpdateOverlay: (pageIndex: number, itemId: string, patch: Partial<OverlayItem>) => void;
  onDeleteOverlay: (pageIndex: number, itemId: string) => void;
  onEditCustomStamp?: (pageIndex: number, item: OverlayItem) => void;
}

const STAMP_STYLES: Record<string, string> = {
  APPROVED: 'border-emerald-600 text-emerald-600 bg-emerald-50/45',
  CONFIDENTIAL: 'border-red-600 text-red-600 bg-red-50/45',
  DRAFT: 'border-amber-600 text-amber-600 bg-amber-50/45',
  URGENT: 'border-rose-700 text-rose-700 bg-rose-50/45',
  REVISED: 'border-blue-600 text-blue-600 bg-blue-50/45',
};

interface TextBlockItemProps {
  block: PdfTextBlock;
  pageIndex: number;
  isEditMode: boolean;
  isFocused: boolean;
  zoom: number;
  isFontHighlighted: boolean;
  onFocus: (el: HTMLElement) => void;
  onBlur: () => void;
  onEdit: (patch: Partial<PdfTextBlock>) => void;
}

const PdfTextBlockView: React.FC<TextBlockItemProps> = ({
  block,
  pageIndex,
  isEditMode,
  isFocused,
  zoom,
  isFontHighlighted,
  onFocus,
  onBlur,
  onEdit,
}) => {
  const elRef = useRef<HTMLDivElement | null>(null);
  const lastTextRef = useRef<string>(block.text);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    if (document.activeElement !== el || lastTextRef.current !== block.text) {
      const textNode = Array.from(el.childNodes).find((n) => n.nodeType === Node.TEXT_NODE);
      const currentText = Array.from(el.childNodes)
        .filter((n) => !(n instanceof HTMLElement && n.classList.contains('pdf-text-drag-handle')))
        .map((n) => n.textContent || '')
        .join('');
      if (currentText !== block.text) {
        Array.from(el.childNodes).forEach((n) => {
          if (!(n instanceof HTMLElement && n.classList.contains('pdf-text-drag-handle'))) {
            n.remove();
          }
        });
        el.appendChild(document.createTextNode(block.text));
      } else if (!textNode && block.text) {
        el.appendChild(document.createTextNode(block.text));
      }
      lastTextRef.current = block.text;
    }
  }, [block.text]);

  const startPointerDrag = (clientX: number, clientY: number) => {
    const startX = clientX;
    const startY = clientY;
    const origX = block.x;
    const origY = block.y;
    const sc = zoom / 100;

    if (!block.edited) {
      onEdit({ edited: true });
    }

    const onMove = (ev: MouseEvent | TouchEvent) => {
      const pt = 'touches' in ev ? ev.touches[0] : ev;
      if (!pt) return;
      if ('cancelable' in ev && ev.cancelable) ev.preventDefault();
      const nx = Number((origX + (pt.clientX - startX) / sc).toFixed(1));
      const ny = Number((origY + (pt.clientY - startY) / sc).toFixed(1));
      onEdit({ x: nx, y: ny, edited: true });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
  };

  const transforms: string[] = [];
  if (block.angle) transforms.push(`rotate(${block.angle}rad)`);
  if (block.scaleX && Math.abs(block.scaleX - 1) > 0.002) transforms.push(`scaleX(${block.scaleX})`);

  const userChangedFamily = block.fontFamily !== block.origFontFamily;
  const userChangedWeight = block.fontWeight !== block.origFontWeight;
  const userChangedStyle = block.fontStyle !== block.origFontStyle;
  const sizeRatio = block.fontSize / Math.max(4, block.origFontSize || block.fontSize);

  const usesEmbedded = Boolean(
    block.noSynthesis &&
      block.embeddedFontName &&
      !userChangedFamily &&
      !userChangedWeight &&
      !userChangedStyle &&
      block.fontFamily.includes(block.embeddedFontName)
  );
  const fullEmbeddedCoverage = usesEmbedded && hasFullEmbeddedGlyphCoverage(block.text, block.embeddedFontName);

  // When every character exists in the embedded PDF font, render at pure normal 400 (zero faux synthesis).
  // If user typed a character outside a PDF subset, set calibrated fontWeight WITH font-synthesis: none:
  // -> embedded PDF glyphs STILL render without faux bold, while fallback Google Font renders its real native weight!
  const effectiveWeight = fullEmbeddedCoverage ? '400' : block.fontWeight;
  const effectiveStyle = fullEmbeddedCoverage ? 'normal' : block.fontStyle;
  const showDomText = block.edited && isFocused;
  const microStrokePx =
    showDomText && !usesEmbedded && block.strokeWeightRatio && block.strokeWeightRatio > 0
      ? `${(block.fontSize * block.strokeWeightRatio).toFixed(2)}px ${block.color}`
      : undefined;
  const activeWordSpacing = userChangedFamily
    ? Math.max(0, block.wordSpacing || 0)
    : block.wordSpacing || 0;
  const domWordSpacingPx = activeWordSpacing ? Number((activeWordSpacing * sizeRatio).toFixed(2)) : 0;

  return (
    <div
      ref={elRef}
      className={`pdf-text-block pointer-events-auto ${
        block.edited ? 'pdf-block-edited' : 'pdf-block-unedited'
      } ${isFontHighlighted ? 'font-highlight-active' : ''}`}
      data-page-index={pageIndex}
      data-block-id={block.id}
      contentEditable={isEditMode}
      suppressContentEditableWarning
      onFocus={(e) => onFocus(e.currentTarget)}
      onBlur={onBlur}
      onInput={(e) => {
        const clone = e.currentTarget.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('.pdf-text-drag-handle').forEach((h) => h.remove());
        const newText = clone.innerText;
        lastTextRef.current = newText;
        onEdit({ text: newText, edited: true, deleted: false });
      }}
      onKeyDown={(e) => {
        if (e.altKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault();
          const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
          const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
          onEdit({ x: block.x + dx, y: block.y + dy, edited: true });
        }
      }}
      style={{
        left: `${block.x + (!userChangedFamily ? block.inkOffsetX || 0 : 0)}px`,
        top: `${block.y}px`,
        minWidth: `${Math.max(14, block.width)}px`,
        fontSize: `${block.fontSize}px`,
        fontFamily: block.fontFamily,
        fontWeight: effectiveWeight,
        fontStyle: effectiveStyle,
        fontSynthesis: block.noSynthesis ? 'none' : undefined,
        WebkitTextStroke: microStrokePx,
        textDecoration: block.textDecoration || 'none',
        textAlign: block.textAlign || 'left',
        letterSpacing: block.letterSpacing ? `${block.letterSpacing}px` : undefined,
        wordSpacing: domWordSpacingPx ? `${domWordSpacingPx}px` : undefined,
        color: showDomText ? block.color : 'transparent',
        caretColor: block.color || '#f97316',
        transform: transforms.length > 0 ? transforms.join(' ') : undefined,
      }}
    >
      <span
        className="pdf-text-drag-handle"
        contentEditable={false}
        title="Geser posisi teks (atau gunakan Alt + Panah)"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          startPointerDrag(e.clientX, e.clientY);
        }}
        onTouchStart={(e) => {
          e.stopPropagation();
          if (e.touches[0]) startPointerDrag(e.touches[0].clientX, e.touches[0].clientY);
        }}
      >
        ⋮
      </span>
      {block.text}
    </div>
  );
};

interface OverlayItemViewProps {
  item: OverlayItem;
  pageIndex: number;
  zoom: number;
  onFocusText: (el: HTMLElement) => void;
  onUpdate: (patch: Partial<OverlayItem>) => void;
  onDelete: () => void;
  onEditCustomStamp?: () => void;
}

const OverlayItemView: React.FC<OverlayItemViewProps> = ({
  item,
  pageIndex,
  zoom,
  onFocusText,
  onUpdate,
  onDelete,
  onEditCustomStamp,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const beginDrag = (clientX: number, clientY: number) => {
    const startX = clientX;
    const startY = clientY;
    const origX = item.x;
    const origY = item.y;
    const sc = zoom / 100;

    const onMove = (ev: MouseEvent | TouchEvent) => {
      const pt = 'touches' in ev ? ev.touches[0] : ev;
      if (!pt) return;
      if ('cancelable' in ev && ev.cancelable) ev.preventDefault();
      onUpdate({
        x: Math.round(origX + (pt.clientX - startX) / sc),
        y: Math.round(origY + (pt.clientY - startY) / sc),
      });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
  };

  const beginResize = (clientX: number, clientY: number) => {
    const startX = clientX;
    const startY = clientY;
    const origW = wrapRef.current?.offsetWidth || item.width || 160;
    const origH = wrapRef.current?.offsetHeight || item.height || 60;
    const sc = zoom / 100;

    const onMove = (ev: MouseEvent | TouchEvent) => {
      const pt = 'touches' in ev ? ev.touches[0] : ev;
      if (!pt) return;
      if ('cancelable' in ev && ev.cancelable) ev.preventDefault();
      const nw = Math.max(40, Math.round(origW + (pt.clientX - startX) / sc));
      const patch: Partial<OverlayItem> = { width: nw };
      if (item.type === 'shape' || item.type === 'image' || (item.type === 'stamp' && item.src)) {
        patch.height = Math.max(24, Math.round(origH + (pt.clientY - startY) / sc));
      }
      onUpdate(patch);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
  };

  return (
    <div
      ref={wrapRef}
      className="overlay-item pointer-events-auto group"
      data-page-index={pageIndex}
      data-item-id={item.id}
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).classList.contains('resize-handle')) return;
        beginDrag(e.clientX, e.clientY);
      }}
      onTouchStart={(e) => {
        if (e.touches.length !== 1) return;
        if ((e.target as HTMLElement).classList.contains('resize-handle')) return;
        if (e.touches[0]) beginDrag(e.touches[0].clientX, e.touches[0].clientY);
      }}
      style={{
        left: `${item.x}px`,
        top: `${item.y}px`,
        width: item.width ? `${item.width}px` : undefined,
        height: item.height ? `${item.height}px` : undefined,
      }}
    >
      <div className="overlay-controls absolute -top-3 -right-3 flex items-center gap-1 z-50">
        {item.type === 'stamp' && item.stampConfig && onEditCustomStamp && (
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onEditCustomStamp();
            }}
            title="Edit teks & gaya stempel"
            className="w-6 h-6 rounded-full bg-violet-600 hover:bg-violet-700 text-white flex items-center justify-center shadow-md"
          >
            <Pencil className="w-3 h-3" />
          </button>
        )}
        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          title="Hapus"
          className="w-6 h-6 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center shadow-md"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {item.type === 'text' && (
        <>
          <div
            className="overlay-text-box px-2 py-1 rounded-lg border border-dashed border-foxit-400/70 bg-transparent focus:outline-none focus:border-blue-500 cursor-text"
            contentEditable
            suppressContentEditableWarning
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onFocus={(e) => onFocusText(e.currentTarget)}
            onInput={(e) => onUpdate({ text: e.currentTarget.innerText })}
            style={{
              color: item.color || '#1e293b',
              fontSize: `${item.fontSize || 14}px`,
              fontFamily: item.fontFamily || undefined,
            }}
          >
            {item.text}
          </div>
          <div
            className="resize-handle"
            onMouseDown={(e) => {
              e.stopPropagation();
              beginResize(e.clientX, e.clientY);
            }}
            onTouchStart={(e) => {
              e.stopPropagation();
              if (e.touches[0]) beginResize(e.touches[0].clientX, e.touches[0].clientY);
            }}
          />
        </>
      )}

      {item.type === 'note' && (
        <div className="w-48 rounded-xl bg-amber-100 border border-amber-300 shadow-lg overflow-hidden text-slate-800">
          <div className="px-2.5 py-1 bg-amber-200/80 text-[10px] font-bold flex items-center justify-between">
            <span>Catatan</span>
            <StickyNote className="w-3 h-3 text-amber-700" />
          </div>
          <div
            contentEditable
            suppressContentEditableWarning
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onInput={(e) => onUpdate({ text: e.currentTarget.innerText })}
            className="p-2 text-xs leading-snug focus:outline-none min-h-[54px] cursor-text"
          >
            {item.text}
          </div>
        </div>
      )}

      {item.type === 'stamp' && item.src ? (
        <>
          <img
            src={item.src}
            alt="Stempel custom"
            onDoubleClick={(e) => {
              if (item.stampConfig && onEditCustomStamp) {
                e.stopPropagation();
                onEditCustomStamp();
              }
            }}
            title={item.stampConfig ? 'Geser untuk pindah · Klik ganda untuk edit nama stempel' : undefined}
            className="w-full h-full object-contain select-none cursor-move"
            style={{ mixBlendMode: 'multiply' }}
            draggable={false}
          />
          <div
            className="resize-handle"
            onMouseDown={(e) => {
              e.stopPropagation();
              beginResize(e.clientX, e.clientY);
            }}
            onTouchStart={(e) => {
              e.stopPropagation();
              if (e.touches[0]) beginResize(e.touches[0].clientX, e.touches[0].clientY);
            }}
          />
        </>
      ) : (
        item.type === 'stamp' &&
        item.label && (
          <div className={`stamp-badge text-sm ${STAMP_STYLES[item.label] || STAMP_STYLES.APPROVED}`}>
            {item.label}
          </div>
        )
      )}

      {item.type === 'image' && item.src && (
        <>
          <img
            src={item.src}
            alt="Sisipan gambar"
            className="w-full h-full object-contain pointer-events-none select-none"
          />
          <div
            className="resize-handle"
            onMouseDown={(e) => {
              e.stopPropagation();
              beginResize(e.clientX, e.clientY);
            }}
            onTouchStart={(e) => {
              e.stopPropagation();
              if (e.touches[0]) beginResize(e.touches[0].clientX, e.touches[0].clientY);
            }}
          />
        </>
      )}

      {item.type === 'shape' && (
        <>
          <svg className="w-full h-full overflow-visible pointer-events-none">
            {item.shape === 'rect' && (
              <rect
                x={item.strokeWidth || 3}
                y={item.strokeWidth || 3}
                width={`calc(100% - ${(item.strokeWidth || 3) * 2}px)`}
                height={`calc(100% - ${(item.strokeWidth || 3) * 2}px)`}
                rx="4"
                fill="none"
                stroke={item.color || '#ef4444'}
                strokeWidth={item.strokeWidth || 3}
              />
            )}
            {item.shape === 'circle' && (
              <ellipse
                cx="50%"
                cy="50%"
                rx="46%"
                ry="46%"
                fill="none"
                stroke={item.color || '#ef4444'}
                strokeWidth={item.strokeWidth || 3}
              />
            )}
            {item.shape === 'line' && (
              <line
                x1="4%"
                y1="50%"
                x2="96%"
                y2="50%"
                stroke={item.color || '#ef4444'}
                strokeWidth={item.strokeWidth || 3}
                strokeLinecap="round"
              />
            )}
            {item.shape === 'arrow' && (
              <>
                <defs>
                  <marker
                    id={`ah-${item.id}`}
                    markerWidth="8"
                    markerHeight="8"
                    refX="6"
                    refY="3"
                    orient="auto"
                  >
                    <path d="M0,0 L0,6 L7,3 z" fill={item.color || '#ef4444'} />
                  </marker>
                </defs>
                <line
                  x1="8%"
                  y1="85%"
                  x2="88%"
                  y2="15%"
                  stroke={item.color || '#ef4444'}
                  strokeWidth={item.strokeWidth || 3}
                  markerEnd={`url(#ah-${item.id})`}
                  strokeLinecap="round"
                />
              </>
            )}
          </svg>
          <div
            className="resize-handle"
            onMouseDown={(e) => {
              e.stopPropagation();
              beginResize(e.clientX, e.clientY);
            }}
            onTouchStart={(e) => {
              e.stopPropagation();
              if (e.touches[0]) beginResize(e.touches[0].clientX, e.touches[0].clientY);
            }}
          />
        </>
      )}
    </div>
  );
};

/* ---------------------------------------------------------
   INTERACTIVE CROP AREA OVERLAY (MOUSE & TOUCH)
--------------------------------------------------------- */
interface CropOverlayProps {
  pageW: number;
  pageH: number;
  scale: number;
  onApply: (rect: CropRect) => void;
  onExportPng: (rect: CropRect) => void;
  onCancel: () => void;
}

const PageCropOverlay: React.FC<CropOverlayProps> = ({
  pageW,
  pageH,
  scale,
  onApply,
  onExportPng,
  onCancel,
}) => {
  const [rect, setRect] = useState<CropRect>(() => ({
    x: Math.round(pageW * 0.08),
    y: Math.round(pageH * 0.08),
    width: Math.round(pageW * 0.84),
    height: Math.round(pageH * 0.84),
  }));

  useEffect(() => {
    setRect({
      x: Math.round(pageW * 0.08),
      y: Math.round(pageH * 0.08),
      width: Math.round(pageW * 0.84),
      height: Math.round(pageH * 0.84),
    });
  }, [pageW, pageH]);

  const applyAspectPreset = (ratio: number | null) => {
    if (!ratio) {
      setRect({
        x: Math.round(pageW * 0.08),
        y: Math.round(pageH * 0.08),
        width: Math.round(pageW * 0.84),
        height: Math.round(pageH * 0.84),
      });
      return;
    }
    let w = pageW * 0.78;
    let h = w / ratio;
    if (h > pageH * 0.82) {
      h = pageH * 0.82;
      w = h * ratio;
    }
    setRect({
      x: Math.round((pageW - w) / 2),
      y: Math.round((pageH - h) / 2),
      width: Math.round(w),
      height: Math.round(h),
    });
  };

  type DragMode = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

  const startDrag = (mode: DragMode, clientX: number, clientY: number) => {
    const startX = clientX;
    const startY = clientY;
    const orig = { ...rect };
    const minSize = 48;

    const onMove = (ev: MouseEvent | TouchEvent) => {
      if ('touches' in ev && ev.touches.length !== 1) return;
      const pt = 'touches' in ev ? ev.touches[0] : ev;
      if (!pt) return;
      if ('cancelable' in ev && ev.cancelable) ev.preventDefault();

      const dx = (pt.clientX - startX) / scale;
      const dy = (pt.clientY - startY) / scale;

      let { x, y, width, height } = orig;

      if (mode === 'move') {
        x = Math.max(0, Math.min(pageW - width, orig.x + dx));
        y = Math.max(0, Math.min(pageH - height, orig.y + dy));
      } else {
        if (mode.includes('w')) {
          const maxDx = orig.width - minSize;
          const clampedDx = Math.max(-orig.x, Math.min(maxDx, dx));
          x = orig.x + clampedDx;
          width = orig.width - clampedDx;
        }
        if (mode.includes('e')) {
          width = Math.max(minSize, Math.min(pageW - orig.x, orig.width + dx));
        }
        if (mode.includes('n')) {
          const maxDy = orig.height - minSize;
          const clampedDy = Math.max(-orig.y, Math.min(maxDy, dy));
          y = orig.y + clampedDy;
          height = orig.height - clampedDy;
        }
        if (mode.includes('s')) {
          height = Math.max(minSize, Math.min(pageH - orig.y, orig.height + dy));
        }
      }

      setRect({
        x: Math.round(x),
        y: Math.round(y),
        width: Math.round(width),
        height: Math.round(height),
      });
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
  };

  const invScale = 1 / Math.max(0.35, scale);
  const handles: Array<{ mode: DragMode; pos: string; cursor: string }> = [
    { mode: 'nw', pos: '-top-2 -left-2', cursor: 'nwse-resize' },
    { mode: 'n', pos: '-top-2 left-1/2 -translate-x-1/2', cursor: 'ns-resize' },
    { mode: 'ne', pos: '-top-2 -right-2', cursor: 'nesw-resize' },
    { mode: 'e', pos: 'top-1/2 -right-2 -translate-y-1/2', cursor: 'ew-resize' },
    { mode: 'se', pos: '-bottom-2 -right-2', cursor: 'nwse-resize' },
    { mode: 's', pos: '-bottom-2 left-1/2 -translate-x-1/2', cursor: 'ns-resize' },
    { mode: 'sw', pos: '-bottom-2 -left-2', cursor: 'nesw-resize' },
    { mode: 'w', pos: 'top-1/2 -left-2 -translate-y-1/2', cursor: 'ew-resize' },
  ];

  const placeToolbarAbove = rect.y > 76;

  return (
    <div
      className="no-print absolute inset-0 z-45 select-none"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Dimmed outside scrim (4 crisp masks around the crop box) */}
      <div className="absolute left-0 right-0 top-0 bg-slate-950/55 pointer-events-none" style={{ height: `${rect.y}px` }} />
      <div
        className="absolute left-0 right-0 bottom-0 bg-slate-950/55 pointer-events-none"
        style={{ top: `${rect.y + rect.height}px` }}
      />
      <div
        className="absolute left-0 bg-slate-950/55 pointer-events-none"
        style={{ top: `${rect.y}px`, height: `${rect.height}px`, width: `${rect.x}px` }}
      />
      <div
        className="absolute right-0 bg-slate-950/55 pointer-events-none"
        style={{ top: `${rect.y}px`, height: `${rect.height}px`, left: `${rect.x + rect.width}px` }}
      />

      {/* Interactive Crop Frame */}
      <div
        onMouseDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          startDrag('move', e.clientX, e.clientY);
        }}
        onTouchStart={(e) => {
          if (e.touches.length !== 1) return;
          e.stopPropagation();
          if (e.touches[0]) startDrag('move', e.touches[0].clientX, e.touches[0].clientY);
        }}
        className="absolute border-2 border-foxit-500 cursor-move touch-none"
        style={{
          left: `${rect.x}px`,
          top: `${rect.y}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
        }}
      >
        {/* Rule-of-thirds subtle guides */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/3 left-0 right-0 h-px bg-white/55" />
          <div className="absolute top-2/3 left-0 right-0 h-px bg-white/55" />
          <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/55" />
          <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/55" />
        </div>

        {/* 8 Resize Handles (with generous touch target) */}
        {handles.map((h) => (
          <div
            key={h.mode}
            onMouseDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              startDrag(h.mode, e.clientX, e.clientY);
            }}
            onTouchStart={(e) => {
              if (e.touches.length !== 1) return;
              e.stopPropagation();
              if (e.touches[0]) startDrag(h.mode, e.touches[0].clientX, e.touches[0].clientY);
            }}
            style={{ cursor: h.cursor, transform: `scale(${Math.min(1.6, Math.max(0.85, invScale))})` }}
            className={`absolute ${h.pos} w-4 h-4 rounded-full bg-white border-2 border-foxit-500 shadow-md z-10 touch-none`}
          />
        ))}

        {/* Floating Action & Preset Bar (counter-scaled so buttons stay readable at any zoom!) */}
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          style={{
            transform: `scale(${Math.min(1.8, Math.max(0.7, invScale))})`,
            transformOrigin: placeToolbarAbove ? 'bottom left' : 'top left',
            ...(placeToolbarAbove ? { bottom: 'calc(100% + 10px)' } : { top: 'calc(100% + 10px)' }),
          }}
          className="absolute left-0 z-30 flex flex-wrap items-center gap-1.5 px-2.5 py-2 rounded-2xl bg-slate-900/95 text-white shadow-2xl border border-slate-700/80 whitespace-nowrap"
        >
          <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold tabular-nums text-slate-200 pr-1.5 border-r border-slate-700">
            <Crop className="w-3.5 h-3.5 text-foxit-400" />
            {rect.width} × {rect.height}
          </span>
          <button
            type="button"
            onClick={() => applyAspectPreset(null)}
            className="px-2 py-1 rounded-lg text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            Bebas
          </button>
          <button
            type="button"
            onClick={() => applyAspectPreset(85.6 / 54)}
            className="px-2 py-1 rounded-lg text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200"
            title="Rasio Kartu NPWP / KTP (85.6 × 54 mm)"
          >
            Kartu ID
          </button>
          <button
            type="button"
            onClick={() => applyAspectPreset(1)}
            className="px-2 py-1 rounded-lg text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            1:1
          </button>
          <span className="w-px h-4 bg-slate-700 mx-0.5" />
          <button
            type="button"
            onClick={() => onApply(rect)}
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-foxit-500 hover:bg-foxit-600 text-white inline-flex items-center gap-1"
          >
            <Check className="w-3 h-3" />
            <span>Potong</span>
          </button>
          <button
            type="button"
            onClick={() => onExportPng(rect)}
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1"
          >
            <Download className="w-3 h-3" />
            <span>PNG</span>
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
            title="Batal Crop"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export const PageCanvas: React.FC<PageCanvasProps> = ({
  page,
  pageIndex,
  totalPages,
  zoom,
  activeTool,
  toolProps,
  watermark,
  headerFooter,
  highlightedFontId,
  selectedQrId,
  showQrOverlays,
  compareMode,
  compareSplit,
  isCropTarget,
  onChangeCompareSplit,
  onApplyCrop,
  onExportCropImage,
  onCancelCrop,
  onActivatePage,
  onPlaceToolAt,
  onFocusEditable,
  onEditPdfBlock,
  onSelectQrCode,
  onHtmlContentChange,
  onUpdateCanvasData,
  onUpdateOverlay,
  onDeleteOverlay,
  onEditCustomStamp,
}) => {
  const pageNum = pageIndex + 1;
  const pageW = page.width || 794;
  const pageH = page.height || 1123;
  const scale = zoom / 100;
  const isEditMode = activeTool === 'edit' && !compareMode;
  const isCanvasTool = (activeTool === 'draw' || activeTool === 'highlight' || activeTool === 'redact') && !compareMode;

  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const effectiveFocusedBlockId = compareMode || !isEditMode ? null : focusedBlockId;

  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compareCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const annCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const htmlLayerRef = useRef<HTMLDivElement | null>(null);
  const pageInnerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!page.isImportedPdf) return;
    redrawImportedPageCanvas(page, effectiveFocusedBlockId);
    const store = pdfCanvasStore[page.id];
    const domCv = bgCanvasRef.current;
    if (store && store.displayCanvas && domCv) {
      if (domCv.width !== store.displayCanvas.width || domCv.height !== store.displayCanvas.height) {
        domCv.width = store.displayCanvas.width;
        domCv.height = store.displayCanvas.height;
      }
      const ctx = domCv.getContext('2d');
      ctx?.clearRect(0, 0, domCv.width, domCv.height);
      ctx?.drawImage(store.displayCanvas, 0, 0);
    }
  }, [page, effectiveFocusedBlockId]);

  // Paint untouched 100% original fullCanvas into the Before/After comparison layer
  useEffect(() => {
    if (!compareMode || !page.isImportedPdf) return;
    const store = pdfCanvasStore[page.id];
    const cmpCv = compareCanvasRef.current;
    if (store && store.fullCanvas && cmpCv) {
      if (cmpCv.width !== store.fullCanvas.width || cmpCv.height !== store.fullCanvas.height) {
        cmpCv.width = store.fullCanvas.width;
        cmpCv.height = store.fullCanvas.height;
      }
      const ctx = cmpCv.getContext('2d');
      ctx?.clearRect(0, 0, cmpCv.width, cmpCv.height);
      ctx?.drawImage(store.fullCanvas, 0, 0);
    }
  }, [compareMode, page]);

  const startCompareDrag = (clientX: number) => {
    const updateFromClientX = (cx: number) => {
      const el = pageInnerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0) return;
      const pct = Math.max(0, Math.min(100, ((cx - r.left) / r.width) * 100));
      onChangeCompareSplit(Math.round(pct));
    };

    updateFromClientX(clientX);

    const onMove = (ev: MouseEvent | TouchEvent) => {
      if ('touches' in ev && ev.touches.length !== 1) return;
      const pt = 'touches' in ev ? ev.touches[0] : ev;
      if (!pt) return;
      if ('cancelable' in ev && ev.cancelable) ev.preventDefault();
      updateFromClientX(pt.clientX);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
  };

  useEffect(() => {
    const el = htmlLayerRef.current;
    if (!el || page.isImportedPdf) return;
    el.querySelectorAll<HTMLElement>('[data-editable="true"]').forEach((node) => {
      node.setAttribute('contenteditable', isEditMode ? 'true' : 'false');
    });
  }, [isEditMode, page.html, page.isImportedPdf]);

  useEffect(() => {
    const cv = annCanvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (page.canvasData) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0);
      img.src = page.canvasData;
    }
  }, [page.canvasData, pageW, pageH]);

  const drawingRef = useRef({ active: false, startX: 0, startY: 0 });

  const getCanvasCoords = (clientX: number, clientY: number) => {
    const cv = annCanvasRef.current!;
    const rect = cv.getBoundingClientRect();
    return {
      x: (clientX - rect.left) * (cv.width / rect.width),
      y: (clientY - rect.top) * (cv.height / rect.height),
    };
  };

  const startDraw = (clientX: number, clientY: number) => {
    if (!isCanvasTool || !annCanvasRef.current) return;
    const ctx = annCanvasRef.current.getContext('2d');
    if (!ctx) return;
    const pos = getCanvasCoords(clientX, clientY);
    drawingRef.current = { active: true, startX: pos.x, startY: pos.y };

    if (activeTool === 'draw' || activeTool === 'highlight') {
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (activeTool === 'highlight') {
        ctx.globalAlpha = toolProps.opacity;
        ctx.strokeStyle = toolProps.highlightColor;
        ctx.lineWidth = Math.max(16, toolProps.strokeWidth * 4);
      } else {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = toolProps.strokeColor;
        ctx.lineWidth = toolProps.strokeWidth;
      }
    }
  };

  const moveDraw = (clientX: number, clientY: number) => {
    if (!drawingRef.current.active || !annCanvasRef.current) return;
    const ctx = annCanvasRef.current.getContext('2d');
    if (!ctx) return;
    const pos = getCanvasCoords(clientX, clientY);
    if (activeTool === 'draw' || activeTool === 'highlight') {
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
    }
  };

  const endDraw = (clientX: number, clientY: number) => {
    if (!drawingRef.current.active || !annCanvasRef.current) return;
    drawingRef.current.active = false;
    const ctx = annCanvasRef.current.getContext('2d');
    if (!ctx) return;
    if (activeTool === 'redact') {
      const pos = getCanvasCoords(clientX, clientY);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(
        Math.min(drawingRef.current.startX, pos.x),
        Math.min(drawingRef.current.startY, pos.y),
        Math.abs(pos.x - drawingRef.current.startX),
        Math.abs(pos.y - drawingRef.current.startY)
      );
    }
    ctx.globalAlpha = 1;
    onUpdateCanvasData(pageIndex, annCanvasRef.current.toDataURL('image/png'));
  };

  const handlePageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.overlay-item, .qr-code-box')) return;
    onActivatePage(pageNum);

    if (['addText', 'note', 'stamp', 'shape', 'signature', 'qrcode'].includes(activeTool)) {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = (e.clientX - rect.left) / scale;
      const y = (e.clientY - rect.top) / scale;
      onPlaceToolAt(pageIndex, x, y);
    }
  };

  return (
    <div
      className="pdf-page-shell"
      id={`page-shell-${pageNum}`}
      style={{ width: `${pageW * scale}px`, height: `${pageH * scale}px` }}
    >
      <div
        ref={pageInnerRef}
        className="pdf-page"
        id={`pdf-page-${pageNum}`}
        onClick={handlePageClick}
        style={{
          width: `${pageW}px`,
          height: `${pageH}px`,
          transform: `scale(${scale}) rotate(${page.rotation || 0}deg)`,
        }}
      >
        {/* 1. Base Content Layer */}
        {(() => {
          const cssFilter = !compareMode ? buildCssPageFilter(page.pageFilter) : 'none';
          const filterStyle = cssFilter !== 'none' ? { filter: cssFilter } : undefined;
          return page.isImportedPdf ? (
            <div
              id={`page-content-${page.id}`}
              className="pdf-content-layer w-full h-full relative z-10"
              style={filterStyle}
            >
              <canvas
                ref={bgCanvasRef}
                id={`pdf-bg-canvas-${page.id}`}
                className="pdf-bg-canvas w-full h-full block pointer-events-none select-none"
              />
            </div>
          ) : (
            <div
              ref={htmlLayerRef}
              id={`page-content-${page.id}`}
              className="pdf-content-layer w-full h-full relative z-10"
              style={filterStyle}
              dangerouslySetInnerHTML={{ __html: page.html }}
              onFocus={(e) => {
                const target = e.target as HTMLElement;
                if (target.matches('[data-editable="true"]')) {
                  onFocusEditable(target);
                }
              }}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  onHtmlContentChange(pageIndex, e.currentTarget.innerHTML);
                }
              }}
            />
          );
        })()}

        {/* 2. Imported PDF Extracted Editable Text Layer (100% transparent, pixel-calibrated fonts) */}
        {page.textBlocks.length > 0 && (
          <div className="pdf-text-layer absolute inset-0 z-15 pointer-events-none">
            {page.textBlocks.map((block) => (
              <PdfTextBlockView
                key={block.id}
                block={block}
                pageIndex={pageIndex}
                isEditMode={isEditMode}
                isFocused={effectiveFocusedBlockId === block.id}
                zoom={zoom}
                isFontHighlighted={highlightedFontId !== null && block.pdfFontId === highlightedFontId}
                onFocus={(el) => {
                  setFocusedBlockId(block.id);
                  onFocusEditable(el, { pageIndex, blockId: block.id });
                }}
                onBlur={() => setFocusedBlockId((prev) => (prev === block.id ? null : prev))}
                onEdit={(patch) => onEditPdfBlock(pageIndex, block.id, patch)}
              />
            ))}
          </div>
        )}

        {/* 2.5 Detected QR Codes Layer (renders replacements crisply + interactive highlight frame) */}
        {page.qrCodes && page.qrCodes.length > 0 && (
          <div className="absolute inset-0 z-25 pointer-events-none">
            {page.qrCodes.map((qr) => {
              const isSelected = selectedQrId === qr.id && !compareMode;
              const visibleFrame = !compareMode && (showQrOverlays || isSelected);
              return (
                <div
                  key={qr.id}
                  id={`qr-overlay-${qr.id}`}
                  onClick={(e) => {
                    if (compareMode) return;
                    e.stopPropagation();
                    onActivatePage(pageNum);
                    onSelectQrCode(pageIndex, qr);
                  }}
                  title={`QR Code terdeteksi: ${qr.data}`}
                  className={`${compareMode ? 'pointer-events-none absolute' : 'pointer-events-auto'} ${
                    visibleFrame ? 'qr-code-box' : 'absolute cursor-pointer'
                  } ${isSelected ? 'qr-selected' : ''}`}
                  style={{
                    left: `${qr.x}px`,
                    top: `${qr.y}px`,
                    width: `${qr.width}px`,
                    height: `${qr.height}px`,
                  }}
                >
                  {qr.edited && qr.replacementDataUrl && (
                    <img
                      src={qr.replacementDataUrl}
                      alt="QR Code diperbarui"
                      className="w-full h-full object-fill block select-none pointer-events-none"
                    />
                  )}
                  {visibleFrame && (
                    <span className="qr-code-badge no-print absolute -top-5 left-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold shadow-sm whitespace-nowrap">
                      <QrCode className="w-2.5 h-2.5" />
                      <span>{qr.edited ? 'QR Diedit' : 'QR'}</span>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* 3. Watermark & Auto Header/Footer Layer */}
        <div className="watermark-layer absolute inset-0 z-18 pointer-events-none overflow-hidden">
          {watermark.text && (
            <div className="absolute inset-0 flex items-center justify-center">
              <span
                style={{
                  fontSize: `${watermark.size}px`,
                  color: watermark.color,
                  opacity: watermark.opacity / 100,
                  transform: `rotate(${watermark.rotation}deg)`,
                }}
                className="font-black uppercase tracking-widest select-none whitespace-nowrap"
              >
                {watermark.text}
              </span>
            </div>
          )}
          {headerFooter.header && (
            <div className="absolute top-3 left-10 right-10 text-center text-[11px] font-medium text-slate-500 border-b border-slate-200/70 pb-1">
              {headerFooter.header}
            </div>
          )}
          {(headerFooter.footer || headerFooter.showPageNum) && (
            <div className="absolute bottom-3 left-10 right-10 flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-200/70 pt-1">
              <span>{headerFooter.footer || ''}</span>
              <span className="tabular-nums">
                {headerFooter.showPageNum ? `Halaman ${pageNum} dari ${totalPages}` : ''}
              </span>
            </div>
          )}
        </div>

        {/* 4. Annotation Canvas Layer */}
        <canvas
          ref={annCanvasRef}
          width={pageW}
          height={pageH}
          className="annotation-canvas absolute inset-0 z-20 touch-none"
          style={{
            pointerEvents: isCanvasTool ? 'auto' : 'none',
            cursor: isCanvasTool ? 'crosshair' : 'default',
          }}
          onMouseDown={(e) => {
            e.preventDefault();
            startDraw(e.clientX, e.clientY);
          }}
          onMouseMove={(e) => moveDraw(e.clientX, e.clientY)}
          onMouseUp={(e) => endDraw(e.clientX, e.clientY)}
          onMouseLeave={(e) => {
            if (drawingRef.current.active) endDraw(e.clientX, e.clientY);
          }}
          onTouchStart={(e) => {
            if (e.touches.length !== 1) {
              drawingRef.current.active = false;
              return;
            }
            if (e.touches[0]) startDraw(e.touches[0].clientX, e.touches[0].clientY);
          }}
          onTouchMove={(e) => {
            if (e.touches.length !== 1) {
              drawingRef.current.active = false;
              return;
            }
            if (e.touches[0]) moveDraw(e.touches[0].clientX, e.touches[0].clientY);
          }}
          onTouchEnd={(e) => {
            if (e.changedTouches[0]) endDraw(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
          }}
        />

        {/* 5. Overlay Layer */}
        <div className="overlay-layer absolute inset-0 z-30 pointer-events-none">
          {page.overlays.map((item) => (
            <OverlayItemView
              key={item.id}
              item={item}
              pageIndex={pageIndex}
              zoom={zoom}
              onFocusText={(el) => onFocusEditable(el)}
              onUpdate={(patch) => onUpdateOverlay(pageIndex, item.id, patch)}
              onDelete={() => onDeleteOverlay(pageIndex, item.id)}
              onEditCustomStamp={
                onEditCustomStamp && item.stampConfig
                  ? () => onEditCustomStamp(pageIndex, item)
                  : undefined
              }
            />
          ))}
        </div>

        {/* 6. Before / After Original Comparison Curtain (Imported PDFs) */}
        {compareMode && page.isImportedPdf && (
          <div className="no-print absolute inset-0 z-40 select-none pointer-events-none">
            {/* Clipped 100% original PDF fullCanvas on left side */}
            <canvas
              ref={compareCanvasRef}
              className="absolute inset-0 w-full h-full block pointer-events-none"
              style={{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }}
            />

            {/* Corner labels */}
            {compareSplit > 12 && (
              <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-900/85 text-white text-[11px] font-bold tracking-wide shadow-md">
                Asli PDF
              </div>
            )}
            {compareSplit < 88 && (
              <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-foxit-600/90 text-white text-[11px] font-bold tracking-wide shadow-md">
                Hasil Edit
              </div>
            )}

            {/* Draggable Vertical Curtain Divider */}
            <div
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                startCompareDrag(e.clientX);
              }}
              onTouchStart={(e) => {
                if (e.touches.length !== 1) return;
                e.stopPropagation();
                if (e.touches[0]) startCompareDrag(e.touches[0].clientX);
              }}
              style={{ left: `${compareSplit}%` }}
              className="absolute top-0 bottom-0 -translate-x-1/2 w-10 cursor-ew-resize pointer-events-auto flex items-center justify-center touch-none"
              title="Geser kiri/kanan untuk membandingkan dokumen asli vs hasil edit"
            >
              <div className="w-0.5 h-full bg-foxit-500 shadow-[0_0_8px_rgba(249,115,22,0.7)]" />
              <div
                style={{ transform: `scale(${Math.min(1.6, Math.max(0.8, 1 / Math.max(0.35, scale)))})` }}
                className="absolute w-9 h-9 rounded-full bg-foxit-500 text-white shadow-xl border-2 border-white flex items-center justify-center"
              >
                <MoveHorizontal className="w-4 h-4" />
              </div>
            </div>
          </div>
        )}

        {/* 7. Interactive Crop Area Overlay */}
        {activeTool === 'crop' && isCropTarget && (
          <PageCropOverlay
            pageW={pageW}
            pageH={pageH}
            scale={scale}
            onApply={(rect) => onApplyCrop(pageIndex, rect)}
            onExportPng={(rect) => onExportCropImage(pageIndex, rect)}
            onCancel={onCancelCrop}
          />
        )}
      </div>
    </div>
  );
};
