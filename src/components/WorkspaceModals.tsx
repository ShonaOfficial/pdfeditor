import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  Eye,
  EyeOff,
  FileImage,
  FilePlus2,
  FileText,
  FolderPlus,
  Layers,
  Lock,
  Scissors,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ExportFormat,
  ExportOptions,
  ExportQuality,
  PdfDocument,
  PdfMetadataConfig,
  PdfSecurityConfig,
} from '../types/pdf';
import { parsePageRange } from '../utils/pdfExporter';

/* ---------------------------------------------------------
   1. EXPORT MODAL (PDF / PNG / JPG + RENAME + QUALITY + RANGE)
--------------------------------------------------------- */
interface ExportModalProps {
  open: boolean;
  doc: PdfDocument | null;
  currentPage: number;
  onClose: () => void;
  onExport: (options: ExportOptions) => Promise<void> | void;
  onOpenSecurityModal: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  doc,
  currentPage,
  onClose,
  onExport,
  onOpenSecurityModal,
}) => {
  const [fileName, setFileName] = useState('');
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [quality, setQuality] = useState<ExportQuality>('high');
  const [pageScope, setPageScope] = useState<'all' | 'current' | 'custom'>('all');
  const [customRange, setCustomRange] = useState('');
  const [applySecurityAndMetadata, setApplySecurityAndMetadata] = useState(true);

  useEffect(() => {
    if (!open || !doc) return;
    setFileName(doc.name.replace(/\.pdf$/i, ''));
    setFormat('pdf');
    setQuality('high');
    setPageScope('all');
    setCustomRange(`1-${doc.pages.length}`);
    setApplySecurityAndMetadata(true);
  }, [open, doc]);

  const resolvedIndices = useMemo(() => {
    if (!doc) return [];
    if (pageScope === 'all') return doc.pages.map((_, i) => i);
    if (pageScope === 'current') return [Math.max(0, Math.min(doc.pages.length - 1, currentPage - 1))];
    return parsePageRange(customRange, doc.pages.length);
  }, [doc, pageScope, customRange, currentPage]);

  if (!open || !doc) return null;

  const hasPassword = Boolean(doc.security?.enabled && (doc.security.userPassword || doc.security.ownerPassword));
  const hasScrub = Boolean(doc.metadata?.stripMetadata);
  const ext = format === 'pdf' ? '.pdf' : format === 'png' ? '.png' : '.jpg';

  const handleSubmit = () => {
    if (resolvedIndices.length === 0) return;
    void onExport({
      fileName: fileName.trim() || doc.name.replace(/\.pdf$/i, ''),
      format,
      quality,
      pageScope,
      customRange,
      currentPageIndex: Math.max(0, Math.min(doc.pages.length - 1, currentPage - 1)),
      applySecurityAndMetadata,
    });
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-lg overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Download className="w-4 h-4 text-foxit-500 shrink-0" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">Ekspor &amp; Unduh Dokumen</h3>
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

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* File Name */}
          <div className="space-y-1.5">
            <label className="block font-semibold text-slate-700 dark:text-slate-200">Nama File Output</label>
            <div className="flex items-center rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus-within:border-foxit-500 focus-within:ring-2 focus-within:ring-foxit-500/25 overflow-hidden">
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                placeholder="Nama dokumen..."
                className="flex-1 min-w-0 h-10 px-3 bg-transparent text-slate-900 dark:text-slate-100 text-xs sm:text-sm focus:outline-none"
              />
              <span className="px-3 py-2 text-xs font-mono font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shrink-0">
                {ext}
              </span>
            </div>
          </div>

          {/* Format Segmented Control */}
          <div className="space-y-1.5">
            <label className="block font-semibold text-slate-700 dark:text-slate-200">Format File</label>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { id: 'pdf', label: 'PDF', desc: 'Dokumen Asli', icon: FileText },
                  { id: 'png', label: 'PNG', desc: 'Tajam / Lossless', icon: FileImage },
                  { id: 'jpg', label: 'JPG', desc: 'Ringan / Foto', icon: FileImage },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = format === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFormat(item.id)}
                    className={`min-h-[44px] px-2.5 py-2 rounded-lg text-left transition-colors flex flex-col justify-center ${
                      active
                        ? 'bg-white dark:bg-slate-700 text-foxit-600 dark:text-foxit-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 font-bold text-xs">
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{item.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quality Preset */}
          <div className="space-y-1.5">
            <label className="block font-semibold text-slate-700 dark:text-slate-200">Kualitas &amp; Ukuran File</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'high', label: 'Tajam (100%)', note: 'Terbaik untuk cetak' },
                  { id: 'balanced', label: 'Seimbang', note: 'Jernih & efisien' },
                  { id: 'compact', label: 'Ringan', note: 'Cepat dikirim WA' },
                ] as const
              ).map((q) => {
                const active = quality === q.id;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setQuality(q.id)}
                    className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-left transition-colors ${
                      active
                        ? 'border-foxit-500 bg-foxit-50/70 dark:bg-foxit-500/15 text-foxit-700 dark:text-foxit-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="font-semibold text-xs whitespace-nowrap">{q.label}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{q.note}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Page Scope */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-700 dark:text-slate-200">Halaman yang Diekspor</label>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {resolvedIndices.length} dari {doc.pages.length} halaman
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setPageScope('all')}
                className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border font-semibold transition-colors whitespace-nowrap ${
                  pageScope === 'all'
                    ? 'border-foxit-500 bg-foxit-50/70 dark:bg-foxit-500/15 text-foxit-700 dark:text-foxit-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Semua ({doc.pages.length})
              </button>
              <button
                type="button"
                onClick={() => setPageScope('current')}
                className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border font-semibold transition-colors whitespace-nowrap tabular-nums ${
                  pageScope === 'current'
                    ? 'border-foxit-500 bg-foxit-50/70 dark:bg-foxit-500/15 text-foxit-700 dark:text-foxit-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Hal. Aktif ({currentPage})
              </button>
              <button
                type="button"
                onClick={() => setPageScope('custom')}
                className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border font-semibold transition-colors whitespace-nowrap ${
                  pageScope === 'custom'
                    ? 'border-foxit-500 bg-foxit-50/70 dark:bg-foxit-500/15 text-foxit-700 dark:text-foxit-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Rentang
              </button>
            </div>

            {pageScope === 'custom' && (
              <input
                type="text"
                value={customRange}
                onChange={(e) => setCustomRange(e.target.value)}
                placeholder="Contoh: 1-3, 5"
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
              />
            )}
          </div>

          {/* Security & Metadata status line (PDF only) */}
          {format === 'pdf' && (
            <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 cursor-pointer min-w-0">
                <input
                  type="checkbox"
                  checked={applySecurityAndMetadata}
                  onChange={(e) => setApplySecurityAndMetadata(e.target.checked)}
                  className="w-4 h-4 accent-foxit-500 rounded shrink-0"
                />
                <span className="text-slate-600 dark:text-slate-300 truncate">
                  {hasPassword
                    ? 'Enkripsi password PDF aktif'
                    : hasScrub
                      ? 'Bersihkan metadata privasi aktif'
                      : 'Sertakan metadata & izin PDF'}
                </span>
              </label>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSecurityModal();
                }}
                className="text-foxit-600 dark:text-foxit-400 hover:underline font-semibold whitespace-nowrap shrink-0"
              >
                Atur Keamanan
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0 bg-white dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={resolvedIndices.length === 0}
            onClick={handleSubmit}
            className="h-10 px-4 rounded-xl text-xs font-semibold bg-foxit-500 hover:bg-foxit-600 text-white inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              Unduh {format.toUpperCase()}
              {resolvedIndices.length > 1 && format !== 'pdf' ? ` (${resolvedIndices.length} file)` : ''}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------------------------------------------------------
   2. MERGE PDF MODAL (ADD EXTERNAL FILES OR OPEN TABS)
--------------------------------------------------------- */
export type MergeQueueItem =
  | { id: string; source: 'file'; file: File; label: string; meta: string }
  | { id: string; source: 'tab'; docId: string; label: string; meta: string };

interface MergePdfModalProps {
  open: boolean;
  activeDoc: PdfDocument | null;
  allDocuments: PdfDocument[];
  currentPage: number;
  onClose: () => void;
  onMerge: (items: MergeQueueItem[], insertPosition: 'end' | 'afterCurrent') => Promise<void> | void;
}

export const MergePdfModal: React.FC<MergePdfModalProps> = ({
  open,
  activeDoc,
  allDocuments,
  currentPage,
  onClose,
  onMerge,
}) => {
  const [queue, setQueue] = useState<MergeQueueItem[]>([]);
  const [insertPosition, setInsertPosition] = useState<'end' | 'afterCurrent'>('end');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQueue([]);
      setInsertPosition('end');
    }
  }, [open]);

  if (!open || !activeDoc) return null;

  const otherDocs = allDocuments.filter((d) => d.id !== activeDoc.id);

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const next: MergeQueueItem[] = [];
    Array.from(files).forEach((f, idx) => {
      if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
        const kb = Math.max(1, Math.round(f.size / 1024));
        next.push({
          id: `mf-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          source: 'file',
          file: f,
          label: f.name,
          meta: kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`,
        });
      }
    });
    if (next.length > 0) {
      setQueue((prev) => [...prev, ...next]);
    }
  };

  const addTabDoc = (doc: PdfDocument) => {
    setQueue((prev) => [
      ...prev,
      {
        id: `mt-${Date.now()}-${doc.id}`,
        source: 'tab',
        docId: doc.id,
        label: doc.name,
        meta: `${doc.pages.length} halaman`,
      },
    ]);
  };

  const moveItem = (index: number, dir: number) => {
    const target = index + dir;
    if (target < 0 || target >= queue.length) return;
    setQueue((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-lg overflow-hidden flex flex-col max-h-[90dvh]">
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = '';
          }}
        />

        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-foxit-500 shrink-0" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">Gabung Dokumen PDF (Merge)</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
            Tambahkan halaman dari file PDF lain ke <strong className="text-slate-800 dark:text-slate-100">{activeDoc.name}</strong>. Semua halaman yang digabung tetap melalui kalibrasi font 100% dan deteksi QR otomatis.
          </p>

          {/* Add source actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-10 px-3.5 rounded-xl bg-foxit-50 dark:bg-foxit-500/15 hover:bg-foxit-100 dark:hover:bg-foxit-500/25 text-foxit-700 dark:text-foxit-300 font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4" />
              <span>Pilih File PDF</span>
            </button>

            {otherDocs.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {otherDocs.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => addTabDoc(d)}
                    className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-foxit-400 text-slate-700 dark:text-slate-200 font-medium inline-flex items-center gap-1.5 max-w-[190px]"
                    title={`Tambahkan dari tab: ${d.name}`}
                  >
                    <FilePlus2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{d.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Queue list */}
          {queue.length === 0 ? (
            <div className="py-8 px-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-1.5">
              <p className="font-semibold text-slate-700 dark:text-slate-200">Belum ada file PDF dipilih</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Klik &ldquo;Pilih File PDF&rdquo; di atas untuk menambahkan satu atau beberapa dokumen.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {queue.map((item, idx) => (
                <div
                  key={item.id}
                  className="px-3 py-2.5 flex items-center justify-between gap-2 bg-white dark:bg-slate-950"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">{idx + 1}.</span>
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">{item.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {item.source === 'file' ? 'File PDF' : 'Tab Terbuka'} · {item.meta}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-30"
                      title="Naikkan urutan"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === queue.length - 1}
                      onClick={() => moveItem(idx, 1)}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-30"
                      title="Turunkan urutan"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setQueue((prev) => prev.filter((x) => x.id !== item.id))}
                      className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 text-slate-400 hover:text-red-600"
                      title="Hapus dari daftar"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Insert position */}
          <div className="space-y-1.5">
            <label className="block font-semibold text-slate-700 dark:text-slate-200">Posisi Penyisipan</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setInsertPosition('end')}
                className={`min-h-[40px] px-3 py-2 rounded-xl border font-semibold text-left transition-colors ${
                  insertPosition === 'end'
                    ? 'border-foxit-500 bg-foxit-50/70 dark:bg-foxit-500/15 text-foxit-700 dark:text-foxit-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Di Akhir Dokumen (Hal. {activeDoc.pages.length + 1})
              </button>
              <button
                type="button"
                onClick={() => setInsertPosition('afterCurrent')}
                className={`min-h-[40px] px-3 py-2 rounded-xl border font-semibold text-left transition-colors ${
                  insertPosition === 'afterCurrent'
                    ? 'border-foxit-500 bg-foxit-50/70 dark:bg-foxit-500/15 text-foxit-700 dark:text-foxit-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Setelah Halaman Aktif (Hal. {currentPage})
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0 bg-white dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={queue.length === 0}
            onClick={() => void onMerge(queue, insertPosition)}
            className="h-10 px-4 rounded-xl text-xs font-semibold bg-foxit-500 hover:bg-foxit-600 text-white inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Gabung ({queue.length})</span>
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------------------------------------------------------
   3. SPLIT PDF MODAL (SELECT PAGES -> NEW TAB OR DOWNLOAD PDF)
--------------------------------------------------------- */
interface SplitPdfModalProps {
  open: boolean;
  doc: PdfDocument | null;
  currentPage: number;
  onClose: () => void;
  onSplitToTab: (pageIndices: number[], newTitle: string) => void;
  onSplitToDownload: (pageIndices: number[], newTitle: string) => Promise<void> | void;
}

export const SplitPdfModal: React.FC<SplitPdfModalProps> = ({
  open,
  doc,
  currentPage,
  onClose,
  onSplitToTab,
  onSplitToDownload,
}) => {
  const [selectedSet, setSelectedSet] = useState<Set<number>>(new Set());
  const [rangeInput, setRangeInput] = useState('');
  const [outputName, setOutputName] = useState('');

  useEffect(() => {
    if (!open || !doc) return;
    const curIdx = Math.max(0, Math.min(doc.pages.length - 1, currentPage - 1));
    setSelectedSet(new Set([curIdx]));
    setRangeInput(String(curIdx + 1));
    setOutputName(`${doc.name.replace(/\.pdf$/i, '')}_pisah`);
  }, [open, doc, currentPage]);

  if (!open || !doc) return null;

  const sortedSelected = Array.from(selectedSet).sort((a, b) => a - b);

  const syncRangeFromSet = (nextSet: Set<number>) => {
    const arr = Array.from(nextSet)
      .sort((a, b) => a - b)
      .map((i) => i + 1);
    setRangeInput(arr.join(', '));
  };

  const togglePage = (idx: number) => {
    const next = new Set(selectedSet);
    if (next.has(idx)) next.delete(idx);
    else next.add(idx);
    setSelectedSet(next);
    syncRangeFromSet(next);
  };

  const applyPreset = (mode: 'all' | 'odd' | 'even' | 'current') => {
    const next = new Set<number>();
    if (mode === 'all') doc.pages.forEach((_, i) => next.add(i));
    if (mode === 'odd') doc.pages.forEach((_, i) => { if ((i + 1) % 2 === 1) next.add(i); });
    if (mode === 'even') doc.pages.forEach((_, i) => { if ((i + 1) % 2 === 0) next.add(i); });
    if (mode === 'current') next.add(Math.max(0, Math.min(doc.pages.length - 1, currentPage - 1)));
    setSelectedSet(next);
    syncRangeFromSet(next);
  };

  const handleRangeChange = (val: string) => {
    setRangeInput(val);
    if (!val.trim()) {
      setSelectedSet(new Set());
      return;
    }
    const parsed = parsePageRange(val, doc.pages.length);
    setSelectedSet(new Set(parsed));
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-xl overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Scissors className="w-4 h-4 text-foxit-500 shrink-0" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">Pisah Halaman PDF (Split)</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Output name + range input */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700 dark:text-slate-200">Nama File Baru</label>
              <input
                type="text"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                placeholder="Nama hasil pisah..."
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-semibold text-slate-700 dark:text-slate-200">Rentang Halaman</label>
              <input
                type="text"
                value={rangeInput}
                onChange={(e) => handleRangeChange(e.target.value)}
                placeholder="Contoh: 1-2, 4"
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
              />
            </div>
          </div>

          {/* Quick Selection Presets */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset('current')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-foxit-500/15 hover:text-foxit-600 font-semibold"
              >
                Hal. Aktif ({currentPage})
              </button>
              <button
                type="button"
                onClick={() => applyPreset('odd')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-foxit-500/15 hover:text-foxit-600 font-semibold"
              >
                Ganjil
              </button>
              <button
                type="button"
                onClick={() => applyPreset('even')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-foxit-500/15 hover:text-foxit-600 font-semibold"
              >
                Genap
              </button>
              <button
                type="button"
                onClick={() => applyPreset('all')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-foxit-500/15 hover:text-foxit-600 font-semibold"
              >
                Semua
              </button>
            </div>
            <span className="text-[11px] font-semibold text-foxit-600 dark:text-foxit-400 tabular-nums">
              {sortedSelected.length} halaman dipilih
            </span>
          </div>

          {/* Visual Page Selection Grid */}
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-[260px] overflow-y-auto pr-1">
            {doc.pages.map((p, idx) => {
              const checked = selectedSet.has(idx);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => togglePage(idx)}
                  className={`relative p-2 rounded-xl border text-left transition-colors flex flex-col gap-1.5 ${
                    checked
                      ? 'border-foxit-500 bg-foxit-50/70 dark:bg-foxit-500/15 ring-1 ring-foxit-500/35'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="aspect-[3/4] w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden flex items-center justify-center">
                    {p.bgImage ? (
                      <img src={p.bgImage} alt={`Halaman ${idx + 1}`} className="w-full h-full object-contain" />
                    ) : (
                      <FileText className="w-5 h-5 text-slate-300 dark:text-slate-600" />
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold tabular-nums text-slate-700 dark:text-slate-200">
                      Hal. {idx + 1}
                    </span>
                    <span
                      className={`w-4 h-4 rounded-md flex items-center justify-center border ${
                        checked
                          ? 'bg-foxit-500 border-foxit-500 text-white'
                          : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2 shrink-0 bg-white dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-3.5 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={sortedSelected.length === 0}
            onClick={() => onSplitToTab(sortedSelected, outputName.trim() || `${doc.name}_pisah`)}
            className="h-10 px-3.5 rounded-xl text-xs font-semibold border border-foxit-500 text-foxit-600 dark:text-foxit-400 hover:bg-foxit-50 dark:hover:bg-foxit-500/15 disabled:opacity-40 whitespace-nowrap"
          >
            Buka Tab Baru
          </button>
          <button
            type="button"
            disabled={sortedSelected.length === 0}
            onClick={() => void onSplitToDownload(sortedSelected, outputName.trim() || `${doc.name}_pisah`)}
            className="h-10 px-4 rounded-xl text-xs font-semibold bg-foxit-500 hover:bg-foxit-600 text-white inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh PDF ({sortedSelected.length})</span>
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------------------------------------------------------
   4. SECURITY & METADATA MODAL (REAL PDF ENCRYPTION + METADATA)
--------------------------------------------------------- */
interface SecurityMetadataModalProps {
  open: boolean;
  metadata: PdfMetadataConfig;
  security: PdfSecurityConfig;
  onClose: () => void;
  onSave: (metadata: PdfMetadataConfig, security: PdfSecurityConfig) => void;
}

export const SecurityMetadataModal: React.FC<SecurityMetadataModalProps> = ({
  open,
  metadata,
  security,
  onClose,
  onSave,
}) => {
  const [tab, setTab] = useState<'security' | 'metadata'>('security');
  const [secDraft, setSecDraft] = useState<PdfSecurityConfig>(security);
  const [metaDraft, setMetaDraft] = useState<PdfMetadataConfig>(metadata);
  const [showUserPwd, setShowUserPwd] = useState(false);
  const [showOwnerPwd, setShowOwnerPwd] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSecDraft(security);
    setMetaDraft(metadata);
    setShowUserPwd(false);
    setShowOwnerPwd(false);
    setTab('security');
  }, [open, metadata, security]);

  if (!open) return null;

  const handleSave = () => {
    onSave(metaDraft, secDraft);
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-lg overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-foxit-500 shrink-0" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">
              Keamanan Password &amp; Metadata PDF
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="px-5 pt-3 pb-2.5 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 shrink-0">
          <div className="inline-flex rounded-xl bg-slate-200/75 dark:bg-slate-800 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab('security')}
              className={`px-3.5 py-1.5 rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                tab === 'security'
                  ? 'bg-white dark:bg-slate-700 text-foxit-600 dark:text-foxit-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Password &amp; Izin</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('metadata')}
              className={`px-3.5 py-1.5 rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                tab === 'metadata'
                  ? 'bg-white dark:bg-slate-700 text-foxit-600 dark:text-foxit-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Metadata Dokumen</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {tab === 'security' ? (
            <>
              <label className="flex items-start gap-2.5 cursor-pointer p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                <input
                  type="checkbox"
                  checked={secDraft.enabled}
                  onChange={(e) => setSecDraft({ ...secDraft, enabled: e.target.checked })}
                  className="w-4 h-4 accent-foxit-500 rounded mt-0.5 shrink-0"
                />
                <div className="space-y-0.5">
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    Aktifkan Proteksi Enkripsi PDF saat Ekspor
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Mengunci file PDF hasil unduhan dengan kata sandi buka &amp; pembatasan izin cetak/salin.
                  </div>
                </div>
              </label>

              <div className={`space-y-3.5 transition-opacity ${secDraft.enabled ? 'opacity-100' : 'opacity-45 pointer-events-none'}`}>
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200">
                    Password Buka Dokumen (User Password)
                  </label>
                  <div className="relative">
                    <input
                      type={showUserPwd ? 'text' : 'password'}
                      value={secDraft.userPassword}
                      onChange={(e) => setSecDraft({ ...secDraft, userPassword: e.target.value })}
                      placeholder="Kosongkan jika bebas dibuka tanpa password"
                      className="w-full h-10 pl-3 pr-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowUserPwd((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600"
                    >
                      {showUserPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200">
                    Password Pemilik / Izin (Owner Password)
                  </label>
                  <div className="relative">
                    <input
                      type={showOwnerPwd ? 'text' : 'password'}
                      value={secDraft.ownerPassword}
                      onChange={(e) => setSecDraft({ ...secDraft, ownerPassword: e.target.value })}
                      placeholder="Password untuk membuka pembatasan izin"
                      className="w-full h-10 pl-3 pr-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowOwnerPwd((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600"
                    >
                      {showOwnerPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <div className="font-semibold text-slate-700 dark:text-slate-200">Izin Pembaca PDF</div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={secDraft.allowPrint}
                      onChange={(e) => setSecDraft({ ...secDraft, allowPrint: e.target.checked })}
                      className="w-4 h-4 accent-foxit-500 rounded"
                    />
                    <span className="text-slate-700 dark:text-slate-200">Izinkan Cetak (Print)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={secDraft.allowCopy}
                      onChange={(e) => setSecDraft({ ...secDraft, allowCopy: e.target.checked })}
                      className="w-4 h-4 accent-foxit-500 rounded"
                    />
                    <span className="text-slate-700 dark:text-slate-200">Izinkan Salin Teks &amp; Gambar</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={secDraft.allowModify}
                      onChange={(e) => setSecDraft({ ...secDraft, allowModify: e.target.checked })}
                      className="w-4 h-4 accent-foxit-500 rounded"
                    />
                    <span className="text-slate-700 dark:text-slate-200">Izinkan Modifikasi &amp; Anotasi</span>
                  </label>
                </div>
              </div>
            </>
          ) : (
            <>
              <label className="flex items-start gap-2.5 cursor-pointer p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                <input
                  type="checkbox"
                  checked={metaDraft.stripMetadata}
                  onChange={(e) => setMetaDraft({ ...metaDraft, stripMetadata: e.target.checked })}
                  className="w-4 h-4 accent-foxit-500 rounded mt-0.5 shrink-0"
                />
                <div className="space-y-0.5">
                  <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-foxit-500" />
                    <span>Bersihkan Semua Metadata (Mode Privasi)</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Menghapus judul, nama penulis, kata kunci, dan jejak aplikasi pembuat pada file PDF hasil ekspor.
                  </div>
                </div>
              </label>

              <div className={`space-y-3 transition-opacity ${metaDraft.stripMetadata ? 'opacity-45 pointer-events-none' : 'opacity-100'}`}>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-200">Judul (Title)</label>
                  <input
                    type="text"
                    value={metaDraft.title}
                    onChange={(e) => setMetaDraft({ ...metaDraft, title: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-200">Penulis (Author)</label>
                    <input
                      type="text"
                      value={metaDraft.author}
                      onChange={(e) => setMetaDraft({ ...metaDraft, author: e.target.value })}
                      placeholder="Nama penulis / instansi"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-200">Pembuat (Creator)</label>
                    <input
                      type="text"
                      value={metaDraft.creator}
                      onChange={(e) => setMetaDraft({ ...metaDraft, creator: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-200">Subjek (Subject)</label>
                  <input
                    type="text"
                    value={metaDraft.subject}
                    onChange={(e) => setMetaDraft({ ...metaDraft, subject: e.target.value })}
                    placeholder="Topik singkat dokumen"
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-200">Kata Kunci (Keywords)</label>
                  <input
                    type="text"
                    value={metaDraft.keywords}
                    onChange={(e) => setMetaDraft({ ...metaDraft, keywords: e.target.value })}
                    placeholder="Pisahkan dengan koma"
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-foxit-500"
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0 bg-white dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="h-10 px-4 rounded-xl text-xs font-semibold bg-foxit-500 hover:bg-foxit-600 text-white inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Simpan Pengaturan</span>
          </button>
        </div>
      </div>
    </div>
  );
};
