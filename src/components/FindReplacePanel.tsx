import React, { useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';

interface FindReplacePanelProps {
  visible: boolean;
  query: string;
  replaceText: string;
  matchCount: number;
  currentIndex: number;
  onQueryChange: (q: string) => void;
  onReplaceTextChange: (val: string) => void;
  onNavigate: (dir: number) => void;
  onReplaceCurrent: () => void;
  onReplaceAll: () => void;
  onClose: () => void;
}

export const FindReplacePanel: React.FC<FindReplacePanelProps> = ({
  visible,
  query,
  replaceText,
  matchCount,
  currentIndex,
  onQueryChange,
  onReplaceTextChange,
  onNavigate,
  onReplaceCurrent,
  onReplaceAll,
  onClose,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (visible) {
      inputRef.current?.focus();
    }
  }, [visible]);

  if (!visible) return null;

  return (
    <div className="no-print fixed top-28 right-4 lg:right-72 z-40 w-80 max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
          <Search className="w-3.5 h-3.5 text-foxit-500" />
          Cari &amp; Ganti Teks
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Cari kata..."
          className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
        />
        <span className="text-[11px] font-mono font-semibold tabular-nums text-slate-500 min-w-[38px] text-center">
          {matchCount > 0 ? `${currentIndex + 1}/${matchCount}` : '0/0'}
        </span>
        <button
          type="button"
          onClick={() => onNavigate(-1)}
          title="Sebelumnya"
          className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate(1)}
          title="Berikutnya"
          className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={replaceText}
          onChange={(e) => onReplaceTextChange(e.target.value)}
          placeholder="Ganti dengan..."
          className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
        />
        <button
          type="button"
          onClick={onReplaceCurrent}
          className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-foxit-500 hover:text-white text-slate-800 dark:text-slate-100 font-semibold transition-colors"
        >
          Ganti
        </button>
        <button
          type="button"
          onClick={onReplaceAll}
          className="px-2.5 py-1.5 rounded-lg bg-foxit-500 hover:bg-foxit-600 text-white font-semibold transition-colors"
        >
          Semua
        </button>
      </div>
    </div>
  );
};
