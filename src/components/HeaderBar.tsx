import React from 'react';
import {
  Download,
  FileText,
  FolderOpen,
  Menu,
  Moon,
  Plus,
  Printer,
  Redo2,
  Save,
  Search,
  Sun,
  Undo2,
  X,
} from 'lucide-react';
import type { PdfDocument } from '../types/pdf';

interface HeaderBarProps {
  documents: PdfDocument[];
  activeDocId: string;
  canUndo: boolean;
  canRedo: boolean;
  darkMode: boolean;
  onToggleLeftSidebar: () => void;
  onImportPdf: () => void;
  onSave: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleFind: () => void;
  onPrint: () => void;
  onSwitchDoc: (id: string) => void;
  onCloseDoc: (id: string) => void;
  onCreateNewDoc: () => void;
  onExportPdf: () => void;
  onToggleDarkMode: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  documents,
  activeDocId,
  canUndo,
  canRedo,
  darkMode,
  onToggleLeftSidebar,
  onImportPdf,
  onSave,
  onUndo,
  onRedo,
  onToggleFind,
  onPrint,
  onSwitchDoc,
  onCloseDoc,
  onCreateNewDoc,
  onExportPdf,
  onToggleDarkMode,
}) => {
  return (
    <div className="h-12 px-2.5 sm:px-4 flex items-center justify-between gap-2 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 select-none">
      {/* Left: Mobile Menu, Brand & Quick Actions */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleLeftSidebar}
          title="Halaman, Font & QR Code"
          className="lg:hidden p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors shrink-0"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 pr-2 sm:pr-3 sm:border-r border-slate-200 dark:border-slate-800 shrink-0">
          <div className="w-8 h-8 rounded-xl bg-foxit-500 text-white flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <span className="font-extrabold text-sm tracking-tight text-slate-900 dark:text-white whitespace-nowrap hidden sm:inline">
            PDF Studio Pro
          </span>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1">
          <button
            type="button"
            onClick={onImportPdf}
            title="Import PDF (Ctrl+O)"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-foxit-50 dark:bg-foxit-500/15 hover:bg-foxit-100 dark:hover:bg-foxit-500/25 text-foxit-600 dark:text-foxit-400 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-4 h-4" />
            <span className="hidden sm:inline">Import</span>
          </button>
          <button
            type="button"
            onClick={onSave}
            title="Simpan (Ctrl+S)"
            className="hidden sm:inline-flex p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
          >
            <Save className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors disabled:opacity-35"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors disabled:opacity-35"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleFind}
            title="Cari & Ganti (Ctrl+F)"
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onPrint}
            title="Cetak (Ctrl+P)"
            className="hidden md:inline-flex p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
          >
            <Printer className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center: Multi-Document Tabs (Desktop) */}
      <div className="hidden lg:flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-lg min-w-0 px-1">
        {documents.map((doc) => {
          const isActive = doc.id === activeDocId;
          return (
            <div
              key={doc.id}
              onClick={() => onSwitchDoc(doc.id)}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onSwitchDoc(doc.id);
              }}
              className={`group flex items-center gap-1.5 px-3 py-1 rounded-full text-xs border transition-colors max-w-[190px] cursor-pointer shrink-0 ${
                isActive
                  ? 'bg-foxit-500/12 dark:bg-foxit-500/20 border-foxit-500/40 text-foxit-700 dark:text-foxit-300 font-semibold'
                  : 'bg-slate-100/80 dark:bg-slate-800/70 border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 font-medium'
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate" title={doc.name}>
                {doc.name}
              </span>
              {documents.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseDoc(doc.id);
                  }}
                  title="Tutup tab"
                  className="p-0.5 rounded-full hover:bg-slate-300/60 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 opacity-60 group-hover:opacity-100"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={onCreateNewDoc}
          title="Dokumen Baru"
          className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-foxit-600 dark:hover:text-foxit-400 transition-colors shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Baru</span>
        </button>
      </div>

      {/* Right: Primary Download CTA & Theme Switch */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onExportPdf}
          title="Ekspor ke PDF, PNG, atau JPG"
          className="flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Ekspor / PDF</span>
          <span className="sm:hidden">Ekspor</span>
        </button>
        <button
          type="button"
          onClick={onToggleDarkMode}
          title={darkMode ? 'Mode Terang' : 'Mode Gelap'}
          className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
};
