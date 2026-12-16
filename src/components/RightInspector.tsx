import React, { useEffect, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  CheckCircle2,
  Copy,
  Italic,
  Lock,
  PanelRightClose,
  PenLine,
  QrCode,
  RotateCcw,
  SlidersHorizontal,
  Strikethrough,
  Type,
  Underline,
  Unlock,
  X,
} from 'lucide-react';
import type { DetectedQrCode, EraseMode, PdfDocument, PdfTextBlock, ToolProps } from '../types/pdf';
import { formatQrKindLabel } from '../utils/qrScanner';

interface RightInspectorProps {
  doc: PdfDocument;
  currentPage: number;
  isOpen: boolean;
  toolProps: ToolProps;
  activePdfBlock: { pageIndex: number; block: PdfTextBlock } | null;
  selectedQrCode: { pageIndex: number; qr: DetectedQrCode } | null;
  isDocFontLocked: boolean;
  onClose: () => void;
  onUpdateToolProps: (patch: Partial<ToolProps>) => void;
  onApplyTextFormat: (cmd: string, value?: string) => void;
  onSetActiveFontSize: (size: number) => void;
  onSetActiveLetterSpacing: (spacing: number) => void;
  onSetActiveScaleX: (scaleX: number) => void;
  onToggleFontLock: () => void;
  onToggleGlobalFontLock: () => void;
  onResetOriginalFont: () => void;
  onSetEraseMode: (mode: EraseMode) => void;
  onRevertPdfBlock: () => void;
  onUpdateQrCodeData: (pageIndex: number, qrId: string, newData: string) => void;
  onRevertQrCode: (pageIndex: number, qrId: string) => void;
  onCopyQrData: (data: string) => void;
}

const FONT_OVERRIDE_OPTIONS = [
  { label: 'Arimo (Arial / Helvetica)', value: `'Arimo', 'Helvetica Neue', Arial, Helvetica, sans-serif` },
  { label: 'Carlito (Calibri)', value: `'Carlito', 'Calibri', 'Noto Sans', sans-serif` },
  { label: 'Tinos (Times New Roman)', value: `'Tinos', 'Times New Roman', Times, serif` },
  { label: 'Caladea (Cambria)', value: `'Caladea', 'Cambria', 'Noto Serif', serif` },
  { label: 'Gelasio (Georgia)', value: `'Gelasio', Georgia, serif` },
  { label: 'Cousine (Courier New)', value: `'Cousine', 'Courier New', monospace` },
  { label: 'Inter', value: `'Inter', 'Arimo', sans-serif` },
  { label: 'Roboto', value: `'Roboto', 'Arimo', sans-serif` },
  { label: 'Open Sans', value: `'Open Sans', 'Noto Sans', sans-serif` },
  { label: 'Lato', value: `'Lato', 'Noto Sans', sans-serif` },
  { label: 'Montserrat', value: `'Montserrat', 'Inter', sans-serif` },
  { label: 'Source Sans 3', value: `'Source Sans 3', 'Noto Sans', sans-serif` },
  { label: 'Noto Sans', value: `'Noto Sans', sans-serif` },
  { label: 'Noto Serif', value: `'Noto Serif', serif` },
  { label: 'Playfair Display', value: `'Playfair Display', serif` },
  { label: 'JetBrains Mono', value: `'JetBrains Mono', monospace` },
];

const HIGHLIGHT_SWATCHES = ['#fde047', '#86efac', '#93c5fd', '#fda4af'];

export const RightInspector: React.FC<RightInspectorProps> = ({
  doc,
  currentPage,
  isOpen,
  toolProps,
  activePdfBlock,
  selectedQrCode,
  isDocFontLocked,
  onClose,
  onUpdateToolProps,
  onApplyTextFormat,
  onSetActiveFontSize,
  onSetActiveLetterSpacing,
  onSetActiveScaleX,
  onToggleFontLock,
  onToggleGlobalFontLock,
  onResetOriginalFont,
  onSetEraseMode,
  onRevertPdfBlock,
  onUpdateQrCodeData,
  onRevertQrCode,
  onCopyQrData,
}) => {
  const curPage = doc.pages[currentPage - 1];
  const block = activePdfBlock?.block || null;
  const qr = selectedQrCode?.qr || null;
  const isFontLocked = block ? block.fontLocked : false;
  const hasImportedBlocks = doc.pages.some((p) => p.isImportedPdf && p.textBlocks.length > 0);
  const ptSize = block ? (block.fontSize * 0.75).toFixed(1) : (toolProps.fontSize * 0.75).toFixed(1);
  const totalQrCount = doc.pages.reduce((sum, p) => sum + (p.qrCodes?.length || 0), 0);

  const [qrDraft, setQrDraft] = useState(qr?.data || '');
  useEffect(() => {
    setQrDraft(qr?.data || '');
  }, [qr?.id, qr?.data]);

  const inspectorBody = (
    <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
      {/* Selected QR Code Editor Card */}
      {qr && selectedQrCode && (
        <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <QrCode className="w-4 h-4 shrink-0" />
              QR Code Terdeteksi
            </span>
            <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
              {formatQrKindLabel(qr.kind)} · Hal. {selectedQrCode.pageIndex + 1}
            </span>
          </div>

          <textarea
            rows={3}
            value={qrDraft}
            onChange={(e) => setQrDraft(e.target.value)}
            placeholder="Isi teks atau tautan QR Code..."
            className="w-full p-2.5 rounded-xl border border-emerald-300/80 dark:border-emerald-700 bg-white dark:bg-slate-900 text-[11px] font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-foxit-500 resize-none"
          />

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onCopyQrData(qrDraft)}
              className="py-1.5 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold flex items-center justify-center gap-1 transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
              Salin
            </button>
            <button
              type="button"
              onClick={() => onUpdateQrCodeData(selectedQrCode.pageIndex, qr.id, qrDraft)}
              className="py-1.5 px-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white font-semibold transition-colors"
            >
              Ganti QR
            </button>
          </div>

          {qr.edited && (
            <button
              type="button"
              onClick={() => onRevertQrCode(selectedQrCode.pageIndex, qr.id)}
              className="w-full py-1.5 px-2.5 rounded-xl bg-amber-100/80 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold flex items-center justify-center gap-1.5 hover:bg-amber-100 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Kembalikan QR Asli PDF
            </button>
          )}
        </div>
      )}

      {/* Document-wide Lock Font Card when an imported PDF is open and no single block is selected */}
      {!block && hasImportedBlocks && (
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              {isDocFontLocked ? (
                <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <Unlock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              )}
              Lock Font Dokumen
            </span>
            <button
              type="button"
              onClick={onToggleGlobalFontLock}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                isDocFontLocked
                  ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {isDocFontLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              <span>{isDocFontLocked ? 'Terkunci 100%' : 'Bebas'}</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {isDocFontLocked
              ? 'Jenis font, ukuran, skala, dan ketebalan asli PDF dikunci 100% pada seluruh dokumen agar tidak berubah saat diedit.'
              : 'Kunci font sedang terbuka. Aktifkan kembali untuk mengunci & mengembalikan seluruh font ke bentuk asli PDF.'}
          </p>
        </div>
      )}

      {/* Detected PDF Font Card when a PDF text block is selected */}
      {block && (
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              Lock Font 100%
            </span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onToggleFontLock}
              title={
                isFontLocked
                  ? 'Jenis, ukuran & tebal font asli terkunci (klik untuk buka kunci)'
                  : 'Font bebas diubah (klik untuk kunci & kembalikan 100% ke font asli PDF)'
              }
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                isFontLocked
                  ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {isFontLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              <span>{isFontLocked ? 'Terkunci' : 'Bebas'}</span>
            </button>
          </div>

          <div className="space-y-1">
            <p
              className="text-sm font-semibold text-slate-900 dark:text-white truncate"
              style={{
                fontFamily: block.origFontFamily,
                fontWeight: block.noSynthesis ? '400' : block.origFontWeight,
                fontStyle: block.noSynthesis ? 'normal' : block.origFontStyle,
              }}
              title={block.detectedFontName}
            >
              {block.detectedFontName}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {block.fontMatchType === 'embedded' ? 'Font Asli PDF' : 'Kalibrasi Piksel'} · {ptSize} pt · Tebal{' '}
              {block.origFontWeight}
              {block.origFontStyle === 'italic' ? ' · Italic' : ''}
            </p>
            {isFontLocked && (
              <p className="text-[10.5px] text-emerald-700 dark:text-emerald-400 font-medium pt-0.5">
                Jenis, ukuran, skala &amp; tebal font dikunci agar tetap identik 100%.
              </p>
            )}
          </div>

          {!isFontLocked && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onResetOriginalFont}
              className="w-full py-1.5 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium flex items-center justify-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              Kunci &amp; Kembalikan Font Asli PDF
            </button>
          )}
        </div>
      )}

      {/* Text Formatting */}
      <div className="space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <span className="font-bold text-[11px] uppercase tracking-wider text-slate-500">Format Teks</span>
          <Type className="w-3.5 h-3.5 text-slate-400" />
        </div>

        <select
          disabled={isFontLocked}
          value={block ? (isFontLocked ? '__orig__' : block.fontFamily) : toolProps.fontFamily}
          onChange={(e) => {
            if (e.target.value === '__orig__') return;
            onUpdateToolProps({ fontFamily: e.target.value });
            onApplyTextFormat('fontName', e.target.value);
          }}
          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-foxit-500 disabled:opacity-65 disabled:cursor-not-allowed"
        >
          {block && (
            <option value="__orig__">
              {block.detectedFontName} (Asli PDF)
            </option>
          )}
          {FONT_OVERRIDE_OPTIONS.map((opt) => (
            <option key={opt.label} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5">
          <div
            className={`flex-1 flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 ${
              isFontLocked ? 'opacity-65' : ''
            }`}
          >
            <span className="text-[11px] text-slate-400 flex items-center gap-1">
              {isFontLocked && <Lock className="w-2.5 h-2.5 text-emerald-500" />}
              Size
            </span>
            <input
              type="number"
              min={5}
              max={96}
              step={0.5}
              disabled={isFontLocked}
              value={block ? Number(block.fontSize.toFixed(1)) : toolProps.fontSize}
              onChange={(e) => onSetActiveFontSize(parseFloat(e.target.value))}
              className="w-full bg-transparent text-right font-mono font-semibold tabular-nums focus:outline-none text-slate-800 dark:text-slate-100 disabled:cursor-not-allowed"
            />
          </div>
          <label
            title="Warna Teks"
            className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 cursor-pointer flex items-center"
          >
            <input
              type="color"
              value={block ? block.color : toolProps.textColor}
              onChange={(e) => {
                onUpdateToolProps({ textColor: e.target.value });
                onApplyTextFormat('foreColor', e.target.value);
              }}
              className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0"
            />
          </label>
          <label
            title="Latar Stabilo Teks"
            className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 cursor-pointer flex items-center"
          >
            <input
              type="color"
              value={toolProps.bgHighlight}
              onChange={(e) => {
                onUpdateToolProps({ bgHighlight: e.target.value });
                onApplyTextFormat('hiliteColor', e.target.value);
              }}
              className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0"
            />
          </label>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">Spasi Huruf</span>
            <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
              {block ? `${block.letterSpacing.toFixed(1)}px` : '0.0px'}
            </span>
          </div>
          <input
            type="range"
            min={-2}
            max={10}
            step={0.2}
            value={block ? block.letterSpacing : 0}
            onChange={(e) => onSetActiveLetterSpacing(parseFloat(e.target.value))}
            className="w-full accent-foxit-500 cursor-pointer"
          />
        </div>

        {block && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500 dark:text-slate-400">Skala Lebar (Kalibrasi PDF)</span>
              <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
                {Math.round(block.scaleX * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={75}
              max={130}
              step={1}
              disabled={isFontLocked}
              value={Math.round(block.scaleX * 100)}
              onChange={(e) => onSetActiveScaleX(parseInt(e.target.value, 10) / 100)}
              className="w-full accent-foxit-500 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            />
          </div>
        )}

        <div className="grid grid-cols-4 gap-1.5 pt-1">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyTextFormat('bold')}
            title={isFontLocked ? 'Ketebalan terkunci (Lock Font 100%)' : 'Bold'}
            className={`p-2 rounded-xl flex justify-center transition-colors ${
              isFontLocked
                ? 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 opacity-55 cursor-not-allowed'
                : block && Number(block.fontWeight) >= 600
                  ? 'bg-foxit-500/15 text-foxit-600 dark:text-foxit-400'
                  : 'bg-slate-100 dark:bg-slate-800 hover:bg-foxit-500/15 hover:text-foxit-600 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyTextFormat('italic')}
            title={isFontLocked ? 'Gaya miring terkunci (Lock Font 100%)' : 'Italic'}
            className={`p-2 rounded-xl flex justify-center transition-colors ${
              isFontLocked
                ? 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 opacity-55 cursor-not-allowed'
                : block && block.fontStyle === 'italic'
                  ? 'bg-foxit-500/15 text-foxit-600 dark:text-foxit-400'
                  : 'bg-slate-100 dark:bg-slate-800 hover:bg-foxit-500/15 hover:text-foxit-600 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyTextFormat('underline')}
            title="Underline"
            className={`p-2 rounded-xl flex justify-center transition-colors ${
              block && block.textDecoration.includes('underline')
                ? 'bg-foxit-500/15 text-foxit-600 dark:text-foxit-400'
                : 'bg-slate-100 dark:bg-slate-800 hover:bg-foxit-500/15 hover:text-foxit-600 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyTextFormat('strikeThrough')}
            title="Strikethrough"
            className={`p-2 rounded-xl flex justify-center transition-colors ${
              block && block.textDecoration.includes('line-through')
                ? 'bg-foxit-500/15 text-foxit-600 dark:text-foxit-400'
                : 'bg-slate-100 dark:bg-slate-800 hover:bg-foxit-500/15 hover:text-foxit-600 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyTextFormat('justifyLeft')}
            title="Rata Kiri"
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-foxit-500/15 hover:text-foxit-600 text-slate-700 dark:text-slate-200 flex justify-center transition-colors"
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyTextFormat('justifyCenter')}
            title="Rata Tengah"
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-foxit-500/15 hover:text-foxit-600 text-slate-700 dark:text-slate-200 flex justify-center transition-colors"
          >
            <AlignCenter className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyTextFormat('justifyRight')}
            title="Rata Kanan"
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-foxit-500/15 hover:text-foxit-600 text-slate-700 dark:text-slate-200 flex justify-center transition-colors"
          >
            <AlignRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {block && (
          <div className="pt-3 mt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <span className="font-bold text-[10px] uppercase tracking-wider text-foxit-600 dark:text-foxit-400">
              Layer Background PDF
            </span>
            <select
              value={block.eraseMode}
              onChange={(e) => onSetEraseMode(e.target.value as EraseMode)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] text-slate-800 dark:text-slate-200 focus:outline-none focus:border-foxit-500"
            >
              <option value="auto">Pertahankan Background (Otomatis)</option>
              <option value="inpaint">Inpainting Gradien</option>
              <option value="none">Hapus Transparan (Tanpa Tambal)</option>
            </select>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onRevertPdfBlock}
              className="w-full py-2 px-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-700 dark:text-amber-300 font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Kembalikan Teks Asli
            </button>
          </div>
        )}
      </div>

      {/* Pen, Shape & Highlight */}
      <div className="space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <span className="font-bold text-[11px] uppercase tracking-wider text-slate-500">
            Pena, Bentuk &amp; Stabilo
          </span>
          <PenLine className="w-3.5 h-3.5 text-slate-400" />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-600 dark:text-slate-300">Warna Garis / Bentuk</span>
          <input
            type="color"
            value={toolProps.strokeColor}
            onChange={(e) => onUpdateToolProps({ strokeColor: e.target.value })}
            className="w-7 h-7 rounded-lg cursor-pointer border border-slate-300 dark:border-slate-700 bg-transparent"
          />
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">Ketebalan</span>
            <span className="font-mono font-semibold tabular-nums">{toolProps.strokeWidth}px</span>
          </div>
          <input
            type="range"
            min={1}
            max={14}
            value={toolProps.strokeWidth}
            onChange={(e) => onUpdateToolProps({ strokeWidth: parseInt(e.target.value, 10) })}
            className="w-full accent-foxit-500 cursor-pointer"
          />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-600 dark:text-slate-300">Warna Stabilo</span>
          <div className="flex gap-1.5">
            {HIGHLIGHT_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onUpdateToolProps({ highlightColor: c })}
                aria-label={`Stabilo ${c}`}
                className={`w-6 h-6 rounded-full border-2 transition-transform ${
                  toolProps.highlightColor === c
                    ? 'border-slate-900 dark:border-white scale-110'
                    : 'border-transparent'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">Opasitas Stabilo</span>
            <span className="font-mono font-semibold tabular-nums">{Math.round(toolProps.opacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={15}
            max={80}
            value={Math.round(toolProps.opacity * 100)}
            onChange={(e) => onUpdateToolProps({ opacity: parseInt(e.target.value, 10) / 100 })}
            className="w-full accent-foxit-500 cursor-pointer"
          />
        </div>
      </div>

      {/* Document Info */}
      <div className="space-y-2 pb-4">
        <span className="font-bold text-[11px] uppercase tracking-wider text-slate-500">Info Dokumen</span>
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-[11px]">
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">File</span>
            <span className="font-semibold truncate max-w-[140px] text-slate-800 dark:text-slate-200" title={doc.name}>
              {doc.name}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Halaman</span>
            <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
              {doc.pages.length} hal
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Dimensi</span>
            <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
              {curPage?.width || 794} × {curPage?.height || 1123}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Font Terdeteksi</span>
            <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {doc.detectedFonts.length > 0 ? `${doc.detectedFonts.length} jenis` : 'Standar'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">QR Code</span>
            <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {totalQrCount > 0 ? `${totalQrCount} terdeteksi` : 'Tidak ada'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Watermark</span>
            <span className="font-semibold text-foxit-600 dark:text-foxit-400 truncate max-w-[120px]">
              {doc.watermark.text || 'Tidak ada'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Docked Inspector */}
      {isOpen && (
        <aside
          id="right-sidebar-panel"
          className="no-print hidden lg:flex w-68 h-full bg-white dark:bg-slate-950 border-l border-slate-200 dark:border-slate-800 flex-col z-30 select-none shrink-0"
        >
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-foxit-500" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Properti &amp; Format
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              title="Tutup Panel"
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
          </div>
          {inspectorBody}
        </aside>
      )}

      {/* Mobile / Tablet Bottom Sheet Inspector */}
      {isOpen && (
        <div className="no-print lg:hidden fixed inset-0 z-50 flex flex-col justify-end">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs" onClick={onClose} />
          <div
            id="right-sidebar-panel-mobile"
            className="relative w-full h-[74vh] bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 rounded-t-3xl flex flex-col shadow-2xl z-10"
          >
            <div className="flex justify-center pt-2.5 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-foxit-500" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-white">
                  Properti &amp; Format
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {inspectorBody}
          </div>
        </div>
      )}
    </>
  );
};
