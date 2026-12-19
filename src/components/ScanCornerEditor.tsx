import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Loader2, Maximize2, ScanLine } from 'lucide-react';
import { cloneQuad, FULL_SCAN_QUAD, type ScanQuad } from '../utils/cameraScanner';

interface ScanCornerEditorProps {
  imageSrc: string;
  initialQuad: ScanQuad;
  detecting: boolean;
  applying: boolean;
  onAutoDetect: () => void;
  onApply: (quad: ScanQuad) => void;
  onCancel: () => void;
  onDraftChange?: (quad: ScanQuad) => void;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Bilinear point inside a quadrilateral [TL, TR, BR, BL] */
function bilerpQuad(q: ScanQuad, u: number, v: number): { x: number; y: number } {
  const topX = q[0].x + (q[1].x - q[0].x) * u;
  const topY = q[0].y + (q[1].y - q[0].y) * u;
  const botX = q[3].x + (q[2].x - q[3].x) * u;
  const botY = q[3].y + (q[2].y - q[3].y) * u;
  return {
    x: topX + (botX - topX) * v,
    y: topY + (botY - topY) * v,
  };
}

const CORNER_LABELS = ['Kiri Atas', 'Kanan Atas', 'Kanan Bawah', 'Kiri Bawah'];

export const ScanCornerEditor: React.FC<ScanCornerEditorProps> = ({
  imageSrc,
  initialQuad,
  detecting,
  applying,
  onAutoDetect,
  onApply,
  onCancel,
  onDraftChange,
}) => {
  const [draft, setDraft] = useState<ScanQuad>(() => cloneQuad(initialQuad));
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraft(cloneQuad(initialQuad));
  }, [initialQuad]);

  const updatePointFromClient = useCallback(
    (idx: number, clientX: number, clientY: number) => {
      const el = stageRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = clamp01((clientX - rect.left) / rect.width);
      const ny = clamp01((clientY - rect.top) / rect.height);
      setDraft((prev) => {
        const next = cloneQuad(prev);
        next[idx] = { x: nx, y: ny };
        onDraftChange?.(next);
        return next;
      });
    },
    [onDraftChange]
  );

  const handlePointerDown = (idx: number, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveIdx(idx);
    updatePointFromClient(idx, e.clientX, e.clientY);
  };

  const handlePointerMove = (idx: number, e: React.PointerEvent<HTMLButtonElement>) => {
    if (activeIdx !== idx) return;
    e.preventDefault();
    updatePointFromClient(idx, e.clientX, e.clientY);
  };

  const handlePointerUp = (idx: number, e: React.PointerEvent<HTMLButtonElement>) => {
    if (activeIdx === idx) {
      setActiveIdx(null);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer already released
      }
    }
  };

  const handleResetFull = () => {
    const full = cloneQuad(FULL_SCAN_QUAD);
    setDraft(full);
    onDraftChange?.(full);
  };

  // Build SVG polygon string in 0..100 viewBox space (matches stage box 1:1)
  const polyPts = draft.map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`).join(' ');
  const outerMaskPath = `M 0 0 H 100 V 100 H 0 Z M ${(draft[0].x * 100).toFixed(2)} ${(draft[0].y * 100).toFixed(2)} L ${(draft[1].x * 100).toFixed(2)} ${(draft[1].y * 100).toFixed(2)} L ${(draft[2].x * 100).toFixed(2)} ${(draft[2].y * 100).toFixed(2)} L ${(draft[3].x * 100).toFixed(2)} ${(draft[3].y * 100).toFixed(2)} Z`;

  // Perspective-aware internal guide grid (thirds)
  const gridLines: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  for (const t of [1 / 3, 2 / 3]) {
    const vStart = bilerpQuad(draft, t, 0);
    const vEnd = bilerpQuad(draft, t, 1);
    gridLines.push({ x1: vStart.x * 100, y1: vStart.y * 100, x2: vEnd.x * 100, y2: vEnd.y * 100 });
    const hStart = bilerpQuad(draft, 0, t);
    const hEnd = bilerpQuad(draft, 1, t);
    gridLines.push({ x1: hStart.x * 100, y1: hStart.y * 100, x2: hEnd.x * 100, y2: hEnd.y * 100 });
  }

  return (
    <div className="w-full flex flex-col items-center gap-2.5">
      <div className="w-full flex items-center justify-center rounded-xl bg-slate-950 p-3 sm:p-4 min-h-[250px] max-h-[380px] select-none overflow-hidden">
        <div
          ref={stageRef}
          className="relative inline-block max-w-full max-h-[340px] touch-none"
          style={
            imgSize.w > 0 && imgSize.h > 0
              ? { aspectRatio: `${imgSize.w} / ${imgSize.h}`, maxHeight: '340px' }
              : undefined
          }
        >
          <img
            src={imageSrc}
            alt="Atur 4 sudut dokumen"
            draggable={false}
            onLoad={(e) => {
              const el = e.currentTarget;
              setImgSize({ w: el.naturalWidth || 1, h: el.naturalHeight || 1 });
            }}
            className="block max-w-full max-h-[340px] w-auto h-auto rounded-sm pointer-events-none select-none"
          />

          {/* SVG Perspective Overlay */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            <path d={outerMaskPath} fill="rgba(2, 6, 23, 0.58)" fillRule="evenodd" />
            {gridLines.map((line, i) => (
              <line
                key={i}
                x1={line.x1}
                y1={line.y1}
                x2={line.x2}
                y2={line.y2}
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="0.45"
                strokeDasharray="1.8 1.4"
              />
            ))}
            <polygon
              points={polyPts}
              fill="none"
              stroke="#f97316"
              strokeWidth="0.85"
              strokeLinejoin="round"
            />
          </svg>

          {/* Draggable 4 Corner Handles */}
          {draft.map((pt, idx) => {
            const isActive = activeIdx === idx;
            return (
              <button
                key={idx}
                type="button"
                aria-label={`Geser sudut ${CORNER_LABELS[idx]}`}
                onPointerDown={(e) => handlePointerDown(idx, e)}
                onPointerMove={(e) => handlePointerMove(idx, e)}
                onPointerUp={(e) => handlePointerUp(idx, e)}
                onPointerCancel={(e) => handlePointerUp(idx, e)}
                style={{
                  left: `${pt.x * 100}%`,
                  top: `${pt.y * 100}%`,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full flex items-center justify-center touch-none cursor-grab active:cursor-grabbing z-10 transition-transform ${
                  isActive ? 'scale-115' : 'hover:scale-110'
                }`}
              >
                <span
                  className={`w-5.5 h-5.5 rounded-full border-2 border-white shadow-lg flex items-center justify-center ${
                    isActive
                      ? 'bg-emerald-500/80 ring-4 ring-emerald-400/35'
                      : 'bg-foxit-500 ring-2 ring-slate-950/40'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-white" />
                </span>
              </button>
            );
          })}

          {/* Precision Magnifying Loupe while dragging a corner (never covered by finger) */}
          {activeIdx !== null && (() => {
            const pt = draft[activeIdx];
            const loupeSize = 84;
            const zoomFactor = 2.6;
            const stageW = stageRef.current?.clientWidth || 260;
            const stageH = stageRef.current?.clientHeight || 340;
            const bgW = stageW * zoomFactor;
            const bgH = stageH * zoomFactor;
            const bgX = loupeSize / 2 - pt.x * bgW;
            const bgY = loupeSize / 2 - pt.y * bgH;
            const placeRight = pt.x < 0.45;
            const placeBottom = pt.y < 0.35;
            return (
              <div
                aria-hidden="true"
                style={{
                  width: `${loupeSize}px`,
                  height: `${loupeSize}px`,
                  left: placeRight ? undefined : '8px',
                  right: placeRight ? '8px' : undefined,
                  top: placeBottom ? undefined : '8px',
                  bottom: placeBottom ? '8px' : undefined,
                  backgroundImage: `url("${imageSrc}")`,
                  backgroundRepeat: 'no-repeat',
                  backgroundSize: `${bgW}px ${bgH}px`,
                  backgroundPosition: `${bgX}px ${bgY}px`,
                }}
                className="absolute z-30 rounded-full border-2 border-white ring-2 ring-emerald-500 shadow-2xl pointer-events-none bg-slate-900 overflow-hidden"
              >
                {/* Precision Crosshair */}
                <div className="absolute inset-x-0 top-1/2 h-px bg-emerald-400/90 -translate-y-1/2" />
                <div className="absolute inset-y-0 left-1/2 w-px bg-emerald-400/90 -translate-x-1/2" />
                <div className="absolute left-1/2 top-1/2 w-1.5 h-1.5 rounded-full bg-emerald-400 border border-white -translate-x-1/2 -translate-y-1/2" />
              </div>
            );
          })()}

          {(detecting || applying) && (
            <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-[1px] flex flex-col items-center justify-center gap-1.5 text-white text-[11px] font-semibold z-20 rounded-sm">
              <Loader2 className="w-5 h-5 animate-spin text-foxit-400" />
              <span>{detecting ? 'Mendeteksi tepi kertas...' : 'Meluruskan dokumen...'}</span>
            </div>
          )}
        </div>
      </div>

      {/* Hint + Straighten Actions */}
      <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
        Seret 4 titik sudut oranye ke tepi kertas agar hasil PDF lurus &amp; rata.
      </p>

      <div className="w-full flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={detecting || applying}
            onClick={onAutoDetect}
            className="px-2.5 py-1.5 rounded-lg bg-foxit-50 dark:bg-foxit-500/15 border border-foxit-200 dark:border-foxit-500/30 text-foxit-700 dark:text-foxit-300 hover:bg-foxit-100 dark:hover:bg-foxit-500/25 text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
          >
            <ScanLine className="w-3.5 h-3.5" />
            <span>Deteksi Otomatis</span>
          </button>
          <button
            type="button"
            disabled={detecting || applying}
            onClick={handleResetFull}
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Penuh</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 ml-auto">
          <button
            type="button"
            disabled={applying}
            onClick={onCancel}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={detecting || applying}
            onClick={() => onApply(cloneQuad(draft))}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Terapkan Lurus</span>
          </button>
        </div>
      </div>
    </div>
  );
};
