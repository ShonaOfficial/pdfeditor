import React from 'react';
import { Bold, Italic, Lock, RotateCcw, Trash2, Underline, Unlock } from 'lucide-react';
import type { PdfTextBlock } from '../types/pdf';

interface FloatingTextToolbarProps {
  visible: boolean;
  position: { left: number; top: number };
  activePdfBlock: PdfTextBlock | null;
  onApplyFormat: (cmd: string, value?: string) => void;
  onNudgeFontSize: (delta: number) => void;
  onToggleFontLock: () => void;
  onRevertPdfBlock: () => void;
  onDeleteBlock: () => void;
}

export const FloatingTextToolbar: React.FC<FloatingTextToolbarProps> = ({
  visible,
  position,
  activePdfBlock,
  onApplyFormat,
  onNudgeFontSize,
  onToggleFontLock,
  onRevertPdfBlock,
  onDeleteBlock,
}) => {
  if (!visible) return null;

  const isLocked = Boolean(activePdfBlock?.fontLocked);

  return (
    <div
      id="floating-text-toolbar"
      onMouseDown={(e) => e.preventDefault()}
      style={{ left: `${position.left}px`, top: `${position.top}px` }}
      className="no-print fixed z-50 bg-slate-900 dark:bg-slate-800 text-white px-2 py-1.5 rounded-xl shadow-2xl border border-slate-700 flex items-center gap-1 text-xs max-w-[94vw] overflow-x-auto"
    >
      {activePdfBlock && (
        <>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onToggleFontLock}
            title={
              isLocked
                ? `Lock Font 100% Aktif (${activePdfBlock.detectedFontName}) — klik untuk buka kunci`
                : 'Kunci font terbuka — klik untuk kunci & kembalikan 100% ke font asli PDF'
            }
            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors shrink-0 ${
              isLocked
                ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 ring-1 ring-emerald-500/40'
                : 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 ring-1 ring-amber-500/40'
            }`}
          >
            {isLocked ? <Lock className="w-3 h-3 shrink-0" /> : <Unlock className="w-3 h-3 shrink-0" />}
            <span>{isLocked ? 'Lock Font' : 'Bebas'}</span>
          </button>
          <div
            title={`Font Asli PDF: ${activePdfBlock.detectedFontName}`}
            className="hidden sm:flex items-center px-1 text-[11px] text-slate-300 max-w-[120px] shrink-0"
          >
            <span className="truncate font-medium">{activePdfBlock.detectedFontName}</span>
          </div>
          <div className="w-px h-4 bg-slate-700 mx-0.5 shrink-0" />
        </>
      )}

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onApplyFormat('bold')}
        title={isLocked ? 'Ketebalan terkunci (Lock Font aktif)' : 'Bold'}
        className={`p-1.5 rounded transition-colors shrink-0 ${
          isLocked ? 'opacity-45 hover:bg-slate-800' : 'hover:bg-slate-700'
        }`}
      >
        <Bold className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onApplyFormat('italic')}
        title={isLocked ? 'Gaya miring terkunci (Lock Font aktif)' : 'Italic'}
        className={`p-1.5 rounded transition-colors shrink-0 ${
          isLocked ? 'opacity-45 hover:bg-slate-800' : 'hover:bg-slate-700'
        }`}
      >
        <Italic className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onApplyFormat('underline')}
        title="Underline"
        className="p-1.5 rounded hover:bg-slate-700 transition-colors shrink-0"
      >
        <Underline className="w-3.5 h-3.5" />
      </button>

      <div className="w-px h-4 bg-slate-700 mx-0.5 shrink-0" />

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onNudgeFontSize(-1)}
        title={isLocked ? 'Ukuran terkunci (Lock Font aktif)' : 'Perkecil Font'}
        className={`px-1.5 py-1 rounded font-bold text-[11px] shrink-0 ${
          isLocked ? 'opacity-45 hover:bg-slate-800' : 'hover:bg-slate-700'
        }`}
      >
        A-
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onNudgeFontSize(1)}
        title={isLocked ? 'Ukuran terkunci (Lock Font aktif)' : 'Perbesar Font'}
        className={`px-1.5 py-1 rounded font-bold text-[11px] shrink-0 ${
          isLocked ? 'opacity-45 hover:bg-slate-800' : 'hover:bg-slate-700'
        }`}
      >
        A+
      </button>

      <div className="w-px h-4 bg-slate-700 mx-0.5 shrink-0" />

      <label title="Warna Teks" className="p-1 rounded hover:bg-slate-700 cursor-pointer flex items-center shrink-0">
        <input
          type="color"
          value={activePdfBlock?.color || '#1e293b'}
          onChange={(e) => onApplyFormat('foreColor', e.target.value)}
          className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0"
        />
      </label>

      {activePdfBlock && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onRevertPdfBlock}
          title="Kembalikan Teks Asli"
          className="p-1.5 rounded hover:bg-amber-600/80 text-amber-300 hover:text-white transition-colors shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      )}

      <div className="w-px h-4 bg-slate-700 mx-0.5 shrink-0" />

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onDeleteBlock}
        title="Hapus Blok Teks"
        className="p-1.5 rounded hover:bg-red-600/80 text-red-400 hover:text-white transition-colors shrink-0"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
