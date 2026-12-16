import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Droplet, FileSearch, Hash, Loader2, PenTool, QrCode, RotateCcw, X } from 'lucide-react';
import type { HeaderFooterConfig, PdfDocument, ProgressState, WatermarkConfig } from '../types/pdf';
import { generateQrDataUrl } from '../utils/qrScanner';

/* ---------------------------------------------------------
   1. SIGNATURE MODAL (DRAW + CALLIGRAPHY + SAVED LIST)
--------------------------------------------------------- */
interface SignatureModalProps {
  open: boolean;
  savedSignatures: string[];
  onClose: () => void;
  onApply: (dataUrl: string) => void;
}

export const SignatureModal: React.FC<SignatureModalProps> = ({ open, savedSignatures, onClose, onApply }) => {
  const [mode, setMode] = useState<'draw' | 'type'>('draw');
  const [inkColor, setInkColor] = useState('#0f172a');
  const [typedName, setTypedName] = useState('Rendra Pratama');
  const [typedFont, setTypedFont] = useState('Dancing Script');
  const [typedColor, setTypedColor] = useState('#0f172a');

  const padRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const clearPad = () => {
    const pad = padRef.current;
    if (!pad) return;
    pad.getContext('2d')?.clearRect(0, 0, pad.width, pad.height);
  };

  const getPos = (clientX: number, clientY: number) => {
    const pad = padRef.current!;
    const rect = pad.getBoundingClientRect();
    return {
      x: (clientX - rect.left) * (pad.width / rect.width),
      y: (clientY - rect.top) * (pad.height / rect.height),
    };
  };

  const start = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    const ctx = pad?.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const pos = getPos(clientX, clientY);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  };

  const move = (clientX: number, clientY: number) => {
    if (!drawingRef.current || !padRef.current) return;
    const ctx = padRef.current.getContext('2d');
    if (!ctx) return;
    const pos = getPos(clientX, clientY);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const end = () => {
    drawingRef.current = false;
  };

  const handleSave = () => {
    if (mode === 'draw') {
      const pad = padRef.current;
      if (!pad) return;
      onApply(pad.toDataURL('image/png'));
    } else {
      const c = document.createElement('canvas');
      c.width = 420;
      c.height = 130;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = typedColor;
      ctx.font = `54px '${typedFont}', cursive`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(typedName || 'Tanda Tangan', 210, 65);
      onApply(c.toDataURL('image/png'));
    }
  };

  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PenTool className="w-4 h-4 text-foxit-500" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">Tanda Tangan Digital</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMode('draw')}
              className={`flex-1 py-1.5 rounded-md transition-colors ${
                mode === 'draw'
                  ? 'bg-white dark:bg-slate-700 text-foxit-600 dark:text-foxit-400 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Gambar (Draw)
            </button>
            <button
              type="button"
              onClick={() => setMode('type')}
              className={`flex-1 py-1.5 rounded-md transition-colors ${
                mode === 'type'
                  ? 'bg-white dark:bg-slate-700 text-foxit-600 dark:text-foxit-400 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Ketik Kaligrafi
            </button>
          </div>

          {mode === 'draw' ? (
            <div className="space-y-2">
              <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl bg-slate-50 overflow-hidden relative">
                <canvas
                  ref={padRef}
                  width={400}
                  height={150}
                  className="w-full h-36 cursor-crosshair touch-none"
                  onMouseDown={(e) => start(e.clientX, e.clientY)}
                  onMouseMove={(e) => move(e.clientX, e.clientY)}
                  onMouseUp={end}
                  onMouseLeave={end}
                  onTouchStart={(e) => {
                    e.preventDefault();
                    if (e.touches[0]) start(e.touches[0].clientX, e.touches[0].clientY);
                  }}
                  onTouchMove={(e) => {
                    e.preventDefault();
                    if (e.touches[0]) move(e.touches[0].clientX, e.touches[0].clientY);
                  }}
                  onTouchEnd={end}
                />
                <span className="absolute bottom-2 left-3 text-[10px] text-slate-400 pointer-events-none">
                  Gambar tanda tangan di sini
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Warna Tinta:</span>
                  <input
                    type="color"
                    value={inkColor}
                    onChange={(e) => setInkColor(e.target.value)}
                    className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent"
                  />
                </div>
                <button
                  type="button"
                  onClick={clearPad}
                  className="text-slate-500 hover:text-foxit-600 font-medium"
                >
                  Bersihkan
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <input
                type="text"
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                placeholder="Ketik nama Anda..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
              />
              <div className="flex items-center gap-2 text-xs">
                <select
                  value={typedFont}
                  onChange={(e) => setTypedFont(e.target.value)}
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                >
                  <option value="Dancing Script">Dancing Script (Kaligrafi)</option>
                  <option value="Playfair Display">Playfair Display (Formal)</option>
                  <option value="Plus Jakarta Sans">Plus Jakarta Sans (Modern)</option>
                </select>
                <input
                  type="color"
                  value={typedColor}
                  onChange={(e) => setTypedColor(e.target.value)}
                  className="w-7 h-7 rounded cursor-pointer border border-slate-300 bg-transparent"
                />
              </div>
              <div className="h-24 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden px-4">
                <span
                  className="text-4xl select-none"
                  style={{ fontFamily: `'${typedFont}', cursive`, color: typedColor }}
                >
                  {typedName || 'Tanda Tangan'}
                </span>
              </div>
            </div>
          )}

          {savedSignatures.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <span className="text-[11px] font-semibold text-slate-400">Tersimpan</span>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {savedSignatures.map((src, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onApply(src)}
                    className="shrink-0 h-12 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white hover:border-foxit-500 transition-colors"
                  >
                    <img src={src} alt={`Tanda tangan ${i + 1}`} className="h-9 w-auto object-contain" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-foxit-500 hover:bg-foxit-600 text-white"
            >
              Simpan &amp; Gunakan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------------------------------------------------------
   2. WATERMARK MODAL
--------------------------------------------------------- */
interface WatermarkModalProps {
  open: boolean;
  config: WatermarkConfig;
  onClose: () => void;
  onApply: (config: WatermarkConfig) => void;
}

export const WatermarkModal: React.FC<WatermarkModalProps> = ({ open, config, onClose, onApply }) => {
  const [draft, setDraft] = useState<WatermarkConfig>(config);

  useEffect(() => {
    if (open) setDraft(config);
  }, [open, config]);

  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Droplet className="w-4 h-4 text-foxit-500" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">Watermark Kustom</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-200">Teks Watermark</label>
            <input
              type="text"
              value={draft.text}
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              placeholder="Contoh: CONFIDENTIAL"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['CONFIDENTIAL', 'DRAFT', 'RAHASIA'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setDraft({ ...draft, text: preset })}
                className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-foxit-500/15 hover:text-foxit-600 text-slate-700 dark:text-slate-200 font-semibold transition-colors"
              >
                {preset}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setDraft({ ...draft, text: '' })}
              className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-red-500"
            >
              Hapus
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1 tabular-nums">Ukuran ({draft.size}px)</label>
              <input
                type="range"
                min={28}
                max={120}
                value={draft.size}
                onChange={(e) => setDraft({ ...draft, size: parseInt(e.target.value, 10) })}
                className="w-full accent-foxit-500"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1 tabular-nums">Rotasi ({draft.rotation}°)</label>
              <input
                type="range"
                min={-90}
                max={90}
                value={draft.rotation}
                onChange={(e) => setDraft({ ...draft, rotation: parseInt(e.target.value, 10) })}
                className="w-full accent-foxit-500"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1 tabular-nums">Opasitas ({draft.opacity}%)</label>
              <input
                type="range"
                min={5}
                max={60}
                value={draft.opacity}
                onChange={(e) => setDraft({ ...draft, opacity: parseInt(e.target.value, 10) })}
                className="w-full accent-foxit-500"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Warna</label>
              <input
                type="color"
                value={draft.color}
                onChange={(e) => setDraft({ ...draft, color: e.target.value })}
                className="w-full h-7 rounded cursor-pointer border border-slate-300 dark:border-slate-700 bg-transparent"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => onApply(draft)}
              className="px-4 py-2 rounded-lg bg-foxit-500 hover:bg-foxit-600 text-white font-semibold"
            >
              Terapkan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------------------------------------------------------
   3. HEADER / FOOTER MODAL
--------------------------------------------------------- */
interface HeaderFooterModalProps {
  open: boolean;
  config: HeaderFooterConfig;
  onClose: () => void;
  onApply: (config: HeaderFooterConfig) => void;
}

export const HeaderFooterModal: React.FC<HeaderFooterModalProps> = ({ open, config, onClose, onApply }) => {
  const [draft, setDraft] = useState<HeaderFooterConfig>(config);

  useEffect(() => {
    if (open) setDraft(config);
  }, [open, config]);

  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Hash className="w-4 h-4 text-foxit-500" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">Header, Footer &amp; Nomor Halaman</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-200">Teks Header (Atas)</label>
            <input
              type="text"
              value={draft.header}
              onChange={(e) => setDraft({ ...draft, header: e.target.value })}
              placeholder="Contoh: Dokumen Resmi Perusahaan"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Teks Footer (Bawah Kiri)
            </label>
            <input
              type="text"
              value={draft.footer}
              onChange={(e) => setDraft({ ...draft, footer: e.target.value })}
              placeholder="Contoh: Rahasia — Internal Only"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
            />
          </div>
          <label className="flex items-center gap-2 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={draft.showPageNum}
              onChange={(e) => setDraft({ ...draft, showPageNum: e.target.checked })}
              className="accent-foxit-500 w-4 h-4 rounded"
            />
            <span className="font-medium text-slate-700 dark:text-slate-200">
              Tampilkan Nomor Halaman Otomatis (Hal. X dari Y)
            </span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => onApply(draft)}
              className="px-4 py-2 rounded-lg bg-foxit-500 hover:bg-foxit-600 text-white font-semibold"
            >
              Terapkan ke Semua
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------------------------------------------------------
   4. TEXT EXTRACTOR & DIRECT INLINE EDITOR MODAL
--------------------------------------------------------- */
export interface ExtractedTextBatchEdit {
  textUpdates: Array<{ pageIndex: number; blockId: string; text: string }>;
  htmlUpdates: Array<{ pageIndex: number; elementIndex: number; text: string }>;
  qrUpdates: Array<{ pageIndex: number; qrId: string; data: string }>;
}

interface HtmlEditableRow {
  elementIndex: number;
  text: string;
}

function parseEditableHtmlRows(html: string): HtmlEditableRow[] {
  if (typeof window === 'undefined' || !html) return [];
  try {
    const parser = new DOMParser();
    const parsed = parser.parseFromString(html, 'text/html');
    const nodes = Array.from(parsed.querySelectorAll<HTMLElement>('[data-editable="true"]'));
    return nodes.map((node, idx) => ({
      elementIndex: idx,
      text: (node.innerText || node.textContent || '').trim(),
    }));
  } catch {
    return [];
  }
}

interface TextExtractorModalProps {
  open: boolean;
  doc: PdfDocument | null;
  onClose: () => void;
  onApplyEdits: (edits: ExtractedTextBatchEdit) => Promise<void> | void;
  onCopy: (text: string) => void;
}

export const TextExtractorModal: React.FC<TextExtractorModalProps> = ({
  open,
  doc,
  onClose,
  onApplyEdits,
  onCopy,
}) => {
  const [tab, setTab] = useState<'edit' | 'raw'>('edit');
  const [search, setSearch] = useState('');
  const [pageFilter, setPageFilter] = useState<'all' | number>('all');
  const [textDrafts, setTextDrafts] = useState<Record<string, string>>({});
  const [htmlDrafts, setHtmlDrafts] = useState<Record<string, string>>({});
  const [qrDrafts, setQrDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // Extract editable HTML rows per non-imported page when opened
  const htmlRowsByPage = React.useMemo(() => {
    if (!doc) return {} as Record<number, HtmlEditableRow[]>;
    const map: Record<number, HtmlEditableRow[]> = {};
    doc.pages.forEach((p, idx) => {
      if (!p.isImportedPdf) {
        map[idx] = parseEditableHtmlRows(p.html);
      }
    });
    return map;
  }, [doc]);

  // Reset draft maps cleanly whenever the modal opens
  useEffect(() => {
    if (!open || !doc) return;
    const nextText: Record<string, string> = {};
    const nextHtml: Record<string, string> = {};
    const nextQr: Record<string, string> = {};

    doc.pages.forEach((p, pageIdx) => {
      if (p.isImportedPdf) {
        p.textBlocks.forEach((b) => {
          if (!b.deleted) {
            nextText[`${pageIdx}:${b.id}`] = b.text;
          }
        });
      } else {
        (htmlRowsByPage[pageIdx] || []).forEach((row) => {
          nextHtml[`${pageIdx}:${row.elementIndex}`] = row.text;
        });
      }
      (p.qrCodes || []).forEach((q) => {
        nextQr[`${pageIdx}:${q.id}`] = q.data;
      });
    });

    setTextDrafts(nextText);
    setHtmlDrafts(nextHtml);
    setQrDrafts(nextQr);
    setSearch('');
    setPageFilter('all');
    setTab('edit');
    setSaving(false);
  }, [open, doc, htmlRowsByPage]);

  // Count pending changes relative to current document state
  const pendingSummary = React.useMemo(() => {
    if (!doc) return { textCount: 0, htmlCount: 0, qrCount: 0, total: 0 };
    let textCount = 0;
    let htmlCount = 0;
    let qrCount = 0;

    doc.pages.forEach((p, pageIdx) => {
      if (p.isImportedPdf) {
        p.textBlocks.forEach((b) => {
          if (b.deleted) return;
          const key = `${pageIdx}:${b.id}`;
          if (key in textDrafts && textDrafts[key] !== b.text) textCount++;
        });
      } else {
        (htmlRowsByPage[pageIdx] || []).forEach((row) => {
          const key = `${pageIdx}:${row.elementIndex}`;
          if (key in htmlDrafts && htmlDrafts[key] !== row.text) htmlCount++;
        });
      }
      (p.qrCodes || []).forEach((q) => {
        const key = `${pageIdx}:${q.id}`;
        if (key in qrDrafts && qrDrafts[key].trim() !== q.data) qrCount++;
      });
    });

    return { textCount, htmlCount, qrCount, total: textCount + htmlCount + qrCount };
  }, [doc, textDrafts, htmlDrafts, qrDrafts, htmlRowsByPage]);

  // Live extracted plain text reflecting current drafts (so Copy always copies latest edits!)
  const liveRawText = React.useMemo(() => {
    if (!doc) return '';
    return doc.pages
      .map((p, pageIdx) => {
        const lines: string[] = [];
        if (p.isImportedPdf) {
          p.textBlocks.forEach((b) => {
            if (b.deleted) return;
            const val = textDrafts[`${pageIdx}:${b.id}`] ?? b.text;
            if (val.trim()) lines.push(val);
          });
        } else {
          (htmlRowsByPage[pageIdx] || []).forEach((row) => {
            const val = htmlDrafts[`${pageIdx}:${row.elementIndex}`] ?? row.text;
            if (val.trim()) lines.push(val);
          });
        }
        const qrs = (p.qrCodes || []).map((q, qi) => {
          const val = qrDrafts[`${pageIdx}:${q.id}`] ?? q.data;
          return `QR #${qi + 1}: ${val}`;
        });
        const qrSection = qrs.length > 0 ? `\n[QR Code Terdeteksi]\n${qrs.join('\n')}` : '';
        return `=== HALAMAN ${pageIdx + 1} ===\n${lines.join('\n')}${qrSection}`;
      })
      .join('\n\n');
  }, [doc, textDrafts, htmlDrafts, qrDrafts, htmlRowsByPage]);

  if (!open || !doc) return null;

  const query = search.trim().toLowerCase();

  const handleSaveChanges = async () => {
    const textUpdates: ExtractedTextBatchEdit['textUpdates'] = [];
    const htmlUpdates: ExtractedTextBatchEdit['htmlUpdates'] = [];
    const qrUpdates: ExtractedTextBatchEdit['qrUpdates'] = [];

    doc.pages.forEach((p, pageIdx) => {
      if (p.isImportedPdf) {
        p.textBlocks.forEach((b) => {
          if (b.deleted) return;
          const key = `${pageIdx}:${b.id}`;
          if (key in textDrafts && textDrafts[key] !== b.text) {
            textUpdates.push({ pageIndex: pageIdx, blockId: b.id, text: textDrafts[key] });
          }
        });
      } else {
        (htmlRowsByPage[pageIdx] || []).forEach((row) => {
          const key = `${pageIdx}:${row.elementIndex}`;
          if (key in htmlDrafts && htmlDrafts[key] !== row.text) {
            htmlUpdates.push({ pageIndex: pageIdx, elementIndex: row.elementIndex, text: htmlDrafts[key] });
          }
        });
      }
      (p.qrCodes || []).forEach((q) => {
        const key = `${pageIdx}:${q.id}`;
        const trimmed = (qrDrafts[key] ?? q.data).trim();
        if (trimmed && trimmed !== q.data) {
          qrUpdates.push({ pageIndex: pageIdx, qrId: q.id, data: trimmed });
        }
      });
    });

    if (textUpdates.length === 0 && htmlUpdates.length === 0 && qrUpdates.length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    try {
      await onApplyEdits({ textUpdates, htmlUpdates, qrUpdates });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-2xl overflow-hidden flex flex-col max-h-[90dvh] sm:max-h-[86vh]">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileSearch className="w-4 h-4 text-foxit-500 shrink-0" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">
              Ekstrak &amp; Edit Teks Dokumen
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs & Filter Controls */}
        <div className="px-4 sm:px-5 pt-3 pb-2.5 border-b border-slate-200/80 dark:border-slate-800 space-y-2.5 shrink-0 bg-slate-50/70 dark:bg-slate-950/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-slate-200/75 dark:bg-slate-800 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setTab('edit')}
                className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                  tab === 'edit'
                    ? 'bg-white dark:bg-slate-700 text-foxit-600 dark:text-foxit-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Edit Langsung
              </button>
              <button
                type="button"
                onClick={() => setTab('raw')}
                className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                  tab === 'raw'
                    ? 'bg-white dark:bg-slate-700 text-foxit-600 dark:text-foxit-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Teks Mentah &amp; Salin
              </button>
            </div>

            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Font, ketebalan &amp; posisi asli PDF terkunci 100% identik
            </span>
          </div>

          {tab === 'edit' && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari baris teks atau QR..."
                className="flex-1 min-w-0 h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-foxit-500"
              />
              {doc.pages.length > 1 && (
                <select
                  value={pageFilter === 'all' ? 'all' : String(pageFilter)}
                  onChange={(e) => setPageFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                  className="h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-foxit-500 shrink-0"
                >
                  <option value="all">Semua Hal. ({doc.pages.length})</option>
                  {doc.pages.map((_, idx) => (
                    <option key={idx} value={idx}>
                      Halaman {idx + 1}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        {/* Body */}
        {tab === 'edit' ? (
          <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-5">
            {doc.pages.map((p, pageIdx) => {
              if (pageFilter !== 'all' && pageFilter !== pageIdx) return null;

              const blocks = p.isImportedPdf
                ? p.textBlocks.filter((b) => {
                    if (b.deleted) return false;
                    const val = textDrafts[`${pageIdx}:${b.id}`] ?? b.text;
                    if (!query) return true;
                    return (
                      val.toLowerCase().includes(query) ||
                      b.origText.toLowerCase().includes(query) ||
                      b.detectedFontName.toLowerCase().includes(query)
                    );
                  })
                : [];

              const htmlRows = !p.isImportedPdf
                ? (htmlRowsByPage[pageIdx] || []).filter((row) => {
                    const val = htmlDrafts[`${pageIdx}:${row.elementIndex}`] ?? row.text;
                    if (!query) return true;
                    return val.toLowerCase().includes(query) || row.text.toLowerCase().includes(query);
                  })
                : [];

              const qrs = (p.qrCodes || []).filter((q) => {
                const val = qrDrafts[`${pageIdx}:${q.id}`] ?? q.data;
                if (!query) return true;
                return val.toLowerCase().includes(query) || q.origData.toLowerCase().includes(query);
              });

              if (blocks.length === 0 && htmlRows.length === 0 && qrs.length === 0) {
                return null;
              }

              return (
                <section key={p.id} className="space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400 pb-1 border-b border-slate-200/80 dark:border-slate-800">
                    <span>Halaman {pageIdx + 1}</span>
                    <span className="tabular-nums">
                      {p.isImportedPdf ? `${blocks.length} baris teks` : `${htmlRows.length} bagian teks`}
                      {qrs.length > 0 ? ` · ${qrs.length} QR` : ''}
                    </span>
                  </div>

                  {/* Imported PDF Text Blocks */}
                  {p.isImportedPdf && (
                    <div className="space-y-2.5">
                      {blocks.map((b, bi) => {
                        const key = `${pageIdx}:${b.id}`;
                        const value = textDrafts[key] ?? b.text;
                        const isDirty = value !== b.text;
                        const isDifferentFromOriginal = value !== b.origText;
                        const useTextarea = value.length > 68 || value.includes('\n');

                        return (
                          <div key={b.id} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                              <div className="flex items-center gap-1.5 min-w-0 truncate">
                                <span className="font-mono tabular-nums text-slate-400">#{bi + 1}</span>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{b.detectedFontName}</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums shrink-0">{Math.round(b.fontSize)}px</span>
                                {isDirty && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-semibold text-foxit-600 dark:text-foxit-400 shrink-0">
                                      Diubah
                                    </span>
                                  </>
                                )}
                              </div>
                              {isDifferentFromOriginal && (
                                <button
                                  type="button"
                                  onClick={() => setTextDrafts((prev) => ({ ...prev, [key]: b.origText }))}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-foxit-600 dark:text-slate-400 dark:hover:text-foxit-400 shrink-0 py-0.5 px-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                                  title="Kembalikan ke teks asli PDF"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Asli</span>
                                </button>
                              )}
                            </div>

                            {useTextarea ? (
                              <textarea
                                rows={2}
                                value={value}
                                onChange={(e) => setTextDrafts((prev) => ({ ...prev, [key]: e.target.value }))}
                                className={`w-full px-3 py-2.5 rounded-xl border text-sm leading-snug bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-foxit-500/30 focus:border-foxit-500 transition-colors ${
                                  isDirty
                                    ? 'border-foxit-400 dark:border-foxit-500/70'
                                    : 'border-slate-300 dark:border-slate-700'
                                }`}
                              />
                            ) : (
                              <input
                                type="text"
                                value={value}
                                onChange={(e) => setTextDrafts((prev) => ({ ...prev, [key]: e.target.value }))}
                                className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-foxit-500/30 focus:border-foxit-500 transition-colors ${
                                  isDirty
                                    ? 'border-foxit-400 dark:border-foxit-500/70'
                                    : 'border-slate-300 dark:border-slate-700'
                                }`}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Non-Imported Editable HTML Blocks */}
                  {!p.isImportedPdf && htmlRows.length > 0 && (
                    <div className="space-y-2.5">
                      {htmlRows.map((row, ri) => {
                        const key = `${pageIdx}:${row.elementIndex}`;
                        const value = htmlDrafts[key] ?? row.text;
                        const isDirty = value !== row.text;
                        return (
                          <div key={key} className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="tabular-nums">
                                Bagian #{ri + 1}
                                {isDirty ? ' · Diubah' : ''}
                              </span>
                              {isDirty && (
                                <button
                                  type="button"
                                  onClick={() => setHtmlDrafts((prev) => ({ ...prev, [key]: row.text }))}
                                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-foxit-500"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Batal</span>
                                </button>
                              )}
                            </div>
                            <textarea
                              rows={value.length > 75 ? 2 : 1}
                              value={value}
                              onChange={(e) => setHtmlDrafts((prev) => ({ ...prev, [key]: e.target.value }))}
                              className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-foxit-500/30 focus:border-foxit-500 ${
                                isDirty
                                  ? 'border-foxit-400 dark:border-foxit-500/70'
                                  : 'border-slate-300 dark:border-slate-700'
                              }`}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Detected QR Codes Inline Edit */}
                  {qrs.length > 0 && (
                    <div className="pt-1 space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <QrCode className="w-3.5 h-3.5" />
                        <span>QR Code Terdeteksi (Edit Isi QR Langsung)</span>
                      </div>
                      {qrs.map((q, qi) => {
                        const key = `${pageIdx}:${q.id}`;
                        const value = qrDrafts[key] ?? q.data;
                        const isDirty = value.trim() !== q.data;
                        const isDifferentFromOriginal = value.trim() !== q.origData;

                        return (
                          <div key={q.id} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="tabular-nums">
                                QR #{qi + 1} · {q.kind.toUpperCase()}
                                {isDirty ? ' · QR akan diperbarui di posisi asli' : ''}
                              </span>
                              {isDifferentFromOriginal && (
                                <button
                                  type="button"
                                  onClick={() => setQrDrafts((prev) => ({ ...prev, [key]: q.origData }))}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-emerald-600 dark:text-slate-400"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>QR Asli</span>
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              value={value}
                              onChange={(e) => setQrDrafts((prev) => ({ ...prev, [key]: e.target.value }))}
                              className={`w-full min-h-[42px] px-3 py-2 rounded-xl border font-mono text-xs sm:text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 ${
                                isDirty
                                  ? 'border-emerald-500 dark:border-emerald-500/80'
                                  : 'border-slate-300 dark:border-slate-700'
                              }`}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <div className="p-4 sm:p-5 flex-1 flex flex-col gap-2.5 overflow-hidden">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Seluruh teks dokumen (termasuk perubahan dari tab Edit Langsung) siap disalin.
            </p>
            <textarea
              readOnly
              value={liveRawText}
              className="w-full flex-1 min-h-[240px] p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 font-mono text-xs leading-relaxed focus:outline-none resize-none"
            />
          </div>
        )}

        {/* Sticky Footer Actions */}
        <div className="px-4 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {pendingSummary.total > 0 ? (
              <span className="font-semibold text-foxit-600 dark:text-foxit-400">
                {pendingSummary.total} perubahan belum diterapkan
              </span>
            ) : (
              <span>Ketuk teks mana saja untuk mengedit</span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => onCopy(liveRawText)}
              className="h-10 px-3 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Salin</span>
            </button>
            {tab === 'edit' ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveChanges()}
                className="h-10 px-4 rounded-xl text-xs font-semibold bg-foxit-500 hover:bg-foxit-600 text-white inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{pendingSummary.total > 0 ? `Terapkan (${pendingSummary.total})` : 'Selesai'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-4 rounded-xl text-xs font-semibold bg-foxit-500 hover:bg-foxit-600 text-white whitespace-nowrap"
              >
                Tutup
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------------------------------------------------------
   5. PROGRESS MODAL
--------------------------------------------------------- */
interface ProgressModalProps {
  progress: ProgressState;
}

export const ProgressModal: React.FC<ProgressModalProps> = ({ progress }) => {
  if (!progress.visible) return null;

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-sm p-6 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-foxit-500/15 text-foxit-500 flex items-center justify-center mx-auto">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
        <div>
          <h3 className="font-bold text-sm text-slate-900 dark:text-white">{progress.title}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{progress.subtitle}</p>
        </div>
        <div className="space-y-1.5">
          <div className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-foxit-500 rounded-full transition-all duration-200"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">{progress.status}</p>
        </div>
      </div>
    </div>
  );
};

/* ---------------------------------------------------------
   6. QR CODE GENERATOR MODAL
--------------------------------------------------------- */
interface QrGeneratorModalProps {
  open: boolean;
  onClose: () => void;
  onApply: (dataUrl: string, payload: string) => void;
}

export const QrGeneratorModal: React.FC<QrGeneratorModalProps> = ({ open, onClose, onApply }) => {
  const [payload, setPayload] = useState('https://');
  const [darkColor, setDarkColor] = useState('#0f172a');
  const [previewUrl, setPreviewUrl] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void generateQrDataUrl(payload || 'https://', 320, darkColor, '#ffffff').then((url) => {
      if (!cancelled) setPreviewUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [open, payload, darkColor]);

  if (!open) return null;

  const handleConfirm = async () => {
    const text = payload.trim();
    if (!text) return;
    const highRes = await generateQrDataUrl(text, 640, darkColor, '#ffffff');
    onApply(highRes, text);
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-emerald-600" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">Buat &amp; Sisipkan QR Code</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div>
            <label className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-200">
              Teks, Tautan URL, atau Nomor ID
            </label>
            <textarea
              rows={3}
              value={payload}
              onChange={(e) => setPayload(e.target.value)}
              placeholder="Contoh: https://contoh.go.id/verifikasi/12345"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-mono text-xs focus:outline-none focus:border-foxit-500 resize-none"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-700 dark:text-slate-200">Warna QR Code</span>
            <input
              type="color"
              value={darkColor}
              onChange={(e) => setDarkColor(e.target.value)}
              className="w-8 h-8 rounded-lg cursor-pointer border border-slate-300 dark:border-slate-700 bg-transparent"
            />
          </div>

          <div className="flex items-center justify-center p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700">
            {previewUrl ? (
              <img src={previewUrl} alt="Pratinjau QR Code" className="w-36 h-36 rounded-lg bg-white p-1.5 shadow-xs" />
            ) : (
              <div className="w-36 h-36 flex items-center justify-center text-slate-400">Menyiapkan...</div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={!payload.trim()}
              className="px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white font-semibold disabled:opacity-40"
            >
              Tempel ke PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

