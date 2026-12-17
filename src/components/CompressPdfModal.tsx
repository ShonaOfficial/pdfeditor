import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  FolderOpen,
  Loader2,
  Minimize2,
  RotateCcw,
  Sliders,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { PdfDocument } from '../types/pdf';
import { formatBytes } from '../utils/apiClient';
import {
  COMPRESSION_PRESETS,
  compressActiveDocument,
  compressExternalPdfFile,
  downloadCompressedPdf,
  type CompressionLevel,
  type CompressPdfResult,
} from '../utils/pdfCompressor';

interface CompressPdfModalProps {
  open: boolean;
  doc: PdfDocument | null;
  onClose: () => void;
  onOpenCompressedInEditor?: (file: File) => void;
  onRequestDownload?: (fileName: string, proceed: () => void) => void;
  onToast: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

const LEVELS: CompressionLevel[] = ['small', 'normal', 'high'];

export const CompressPdfModal: React.FC<CompressPdfModalProps> = ({
  open,
  doc,
  onClose,
  onOpenCompressedInEditor,
  onRequestDownload,
  onToast,
}) => {
  const [sourceMode, setSourceMode] = useState<'active' | 'file'>('active');
  const [externalFile, setExternalFile] = useState<File | null>(null);
  const [level, setLevel] = useState<CompressionLevel>('normal');
  const [quality, setQuality] = useState<number>(COMPRESSION_PRESETS.normal.quality);
  const [dpi, setDpi] = useState<number>(COMPRESSION_PRESETS.normal.dpi);
  const [grayscale, setGrayscale] = useState(false);
  const [stripMetadata, setStripMetadata] = useState(true);
  const [fileName, setFileName] = useState('');

  const [compressing, setCompressing] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [progressText, setProgressText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<CompressPdfResult | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setSourceMode(doc ? 'active' : 'file');
    setExternalFile(null);
    setLevel('normal');
    setQuality(COMPRESSION_PRESETS.normal.quality);
    setDpi(COMPRESSION_PRESETS.normal.dpi);
    setGrayscale(false);
    setStripMetadata(true);
    setFileName(doc ? `${doc.name.replace(/\.pdf$/i, '')}_compressed` : 'Dokumen_compressed');
    setCompressing(false);
    setProgressPercent(0);
    setProgressText('');
    setErrorMsg(null);
    setResult(null);
  }, [open, doc]);

  if (!open) return null;

  const activePreset = COMPRESSION_PRESETS[level];
  const isCustomTuned = quality !== activePreset.quality || dpi !== activePreset.dpi || grayscale;

  const handleSelectLevel = (nextLevel: CompressionLevel) => {
    setLevel(nextLevel);
    setQuality(COMPRESSION_PRESETS[nextLevel].quality);
    setDpi(COMPRESSION_PRESETS[nextLevel].dpi);
    setResult(null);
    setErrorMsg(null);
  };

  const handleResetToPreset = () => {
    setQuality(activePreset.quality);
    setDpi(activePreset.dpi);
    setGrayscale(false);
    setResult(null);
  };

  const handlePickFile = (file: File | null | undefined) => {
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setErrorMsg('Pilih file berformat .pdf yang valid.');
      return;
    }
    setExternalFile(file);
    setSourceMode('file');
    setFileName(`${file.name.replace(/\.pdf$/i, '')}_compressed`);
    setResult(null);
    setErrorMsg(null);
  };

  const canCompress =
    !compressing &&
    ((sourceMode === 'active' && Boolean(doc && doc.pages.length > 0)) ||
      (sourceMode === 'file' && Boolean(externalFile)));

  const handleCompress = async () => {
    if (!canCompress) return;
    setCompressing(true);
    setErrorMsg(null);
    setResult(null);
    setProgressPercent(4);
    setProgressText('Memulai kompresi PDF...');

    try {
      const options = {
        level,
        quality,
        dpi,
        grayscale,
        stripMetadata,
        fileName: fileName.trim() || undefined,
      };

      const res =
        sourceMode === 'file' && externalFile
          ? await compressExternalPdfFile(externalFile, options, (pct, status) => {
              setProgressPercent(pct);
              setProgressText(status);
            })
          : await compressActiveDocument(doc!, options, (pct, status) => {
              setProgressPercent(pct);
              setProgressText(status);
            });

      setResult(res);
      if (res.savedPercent > 0) {
        onToast(
          `PDF berhasil dikompres (${formatBytes(res.compressedBytes)}, hemat ${res.savedPercent}%).`,
          'success'
        );
      } else {
        onToast(`PDF selesai diproses (${formatBytes(res.compressedBytes)}).`, 'info');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengompres file PDF.';
      setErrorMsg(msg);
      onToast(msg, 'error');
    } finally {
      setCompressing(false);
    }
  };

  const handleDownloadResult = () => {
    if (!result) return;
    const doDownload = () => {
      downloadCompressedPdf(result.blob, result.fileName);
      onToast(`Mengunduh ${result.fileName}`, 'success');
    };
    if (onRequestDownload) {
      onRequestDownload(result.fileName, doDownload);
    } else {
      doDownload();
    }
  };

  const handleOpenInEditor = () => {
    if (!result || !onOpenCompressedInEditor) return;
    const compressedFile = new File([result.blob], result.fileName, { type: 'application/pdf' });
    onOpenCompressedInEditor(compressedFile);
    onClose();
  };

  const qualityCategoryLabel =
    quality <= 50 ? 'Sangat Ringan' : quality <= 78 ? 'Seimbang' : 'Sangat Tajam';

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compress-pdf-title"
    >
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-xl overflow-hidden flex flex-col max-h-[92dvh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-foxit-500/12 text-foxit-600 dark:text-foxit-400 flex items-center justify-center shrink-0">
              <Minimize2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 id="compress-pdf-title" className="font-bold text-sm text-slate-900 dark:text-white truncate">
                Kompres PDF
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Pilih level Small, Normal, High atau atur kualitas &amp; DPI sesuai kebutuhan
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={compressing}
            onClick={onClose}
            aria-label="Tutup"
            className="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Source Switcher */}
          <div className="space-y-2">
            <label className="block font-semibold text-slate-700 dark:text-slate-200">Sumber PDF</label>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                disabled={!doc || compressing}
                onClick={() => {
                  setSourceMode('active');
                  setResult(null);
                  setErrorMsg(null);
                  if (doc) setFileName(`${doc.name.replace(/\.pdf$/i, '')}_compressed`);
                }}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 ${
                  sourceMode === 'active'
                    ? 'bg-white dark:bg-slate-700 text-foxit-600 dark:text-foxit-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Dokumen Aktif</span>
              </button>
              <button
                type="button"
                disabled={compressing}
                onClick={() => {
                  setSourceMode('file');
                  setResult(null);
                  setErrorMsg(null);
                  if (externalFile) setFileName(`${externalFile.name.replace(/\.pdf$/i, '')}_compressed`);
                }}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 ${
                  sourceMode === 'file'
                    ? 'bg-white dark:bg-slate-700 text-foxit-600 dark:text-foxit-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Upload File PDF</span>
              </button>
            </div>

            {sourceMode === 'active' && doc ? (
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-foxit-500 shrink-0" />
                  <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">{doc.name}</span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                  {doc.pages.length} halaman
                </span>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  handlePickFile(e.dataTransfer.files?.[0]);
                }}
                onClick={() => !compressing && fileInputRef.current?.click()}
                className={`cursor-pointer px-4 py-4 rounded-xl border-2 border-dashed transition-colors text-center space-y-1.5 ${
                  dragOver
                    ? 'border-foxit-500 bg-foxit-50/70 dark:bg-foxit-500/15'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 hover:border-foxit-400'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    handlePickFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                {externalFile ? (
                  <div className="flex items-center justify-between gap-2 text-left">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-foxit-500 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">{externalFile.name}</p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          Ukuran asli: {formatBytes(externalFile.size)}
                        </p>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                      Ganti File
                    </span>
                  </div>
                ) : (
                  <>
                    <FolderOpen className="w-5 h-5 text-foxit-500 mx-auto" />
                    <p className="font-semibold text-slate-700 dark:text-slate-200">
                      Klik atau seret file .PDF ke sini
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Proses 100% lokal di browser — file aman &amp; langsung ukur penghematan
                    </p>
                  </>
                )}
              </div>
            )}
          </div>

          {/* 3 Compression Levels: Small / Normal / High */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-700 dark:text-slate-200">Level Kompresi</label>
              {isCustomTuned && (
                <button
                  type="button"
                  disabled={compressing}
                  onClick={handleResetToPreset}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-foxit-600 dark:text-foxit-400 hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset ke preset {activePreset.label}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {LEVELS.map((lvl) => {
                const preset = COMPRESSION_PRESETS[lvl];
                const isSelected = level === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    disabled={compressing}
                    onClick={() => handleSelectLevel(lvl)}
                    className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-1.5 ${
                      isSelected
                        ? 'border-foxit-500 bg-foxit-50/80 dark:bg-foxit-500/15 ring-1 ring-foxit-500/40'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`font-bold text-xs ${
                            isSelected ? 'text-foxit-700 dark:text-foxit-300' : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {preset.label}
                        </span>
                        {lvl === 'normal' && (
                          <span className="px-1.5 py-0.5 rounded bg-foxit-500/15 text-foxit-700 dark:text-foxit-300 text-[9px] font-bold">
                            Auto
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-tight">
                        {preset.badge}
                      </p>
                    </div>
                    <p className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                      {preset.quality}% · {preset.dpi} DPI
                    </p>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{activePreset.description}</p>
          </div>

          {/* Custom Quality & DPI Tuning */}
          <div className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
                <Sliders className="w-3.5 h-3.5 text-foxit-500" />
                <span>Pengaturan Kualitas Kustom</span>
              </span>
              {isCustomTuned && (
                <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                  Kustom Aktif
                </span>
              )}
            </div>

            {/* Quality % Slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="compress-quality-range" className="font-semibold text-slate-700 dark:text-slate-300">
                  Kualitas Gambar
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">{qualityCategoryLabel}</span>
                  <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {quality}%
                  </span>
                </div>
              </div>
              <input
                id="compress-quality-range"
                type="range"
                min={15}
                max={100}
                step={1}
                disabled={compressing}
                value={quality}
                onChange={(e) => {
                  setQuality(Number(e.target.value));
                  setResult(null);
                }}
                className="w-full accent-foxit-500 cursor-pointer"
              />
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                <span>15% (Super Kecil)</span>
                <span>55%</span>
                <span>75%</span>
                <span>100% (Maksimal)</span>
              </div>
            </div>

            {/* Resolution DPI Slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="compress-dpi-range" className="font-semibold text-slate-700 dark:text-slate-300">
                  Resolusi Halaman (DPI)
                </label>
                <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {dpi} DPI
                </span>
              </div>
              <input
                id="compress-dpi-range"
                type="range"
                min={72}
                max={240}
                step={4}
                disabled={compressing}
                value={dpi}
                onChange={(e) => {
                  setDpi(Number(e.target.value));
                  setResult(null);
                }}
                className="w-full accent-foxit-500 cursor-pointer"
              />
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                {[
                  { label: '72 DPI (Web)', val: 72 },
                  { label: '96 DPI (Small)', val: 96 },
                  { label: '135 DPI (Normal)', val: 135 },
                  { label: '185 DPI (High)', val: 185 },
                  { label: '220 DPI (Cetak)', val: 220 },
                ].map((chip) => (
                  <button
                    key={chip.val}
                    type="button"
                    disabled={compressing}
                    onClick={() => {
                      setDpi(chip.val);
                      setResult(null);
                    }}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors ${
                      dpi === chip.val
                        ? 'bg-foxit-500 text-white'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-foxit-400'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Extra Options */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  disabled={compressing}
                  checked={stripMetadata}
                  onChange={(e) => {
                    setStripMetadata(e.target.checked);
                    setResult(null);
                  }}
                  className="w-4 h-4 accent-foxit-500 rounded shrink-0"
                />
                <span>Hapus metadata PDF (lebih ringan)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  disabled={compressing}
                  checked={grayscale}
                  onChange={(e) => {
                    setGrayscale(e.target.checked);
                    setResult(null);
                  }}
                  className="w-4 h-4 accent-foxit-500 rounded shrink-0"
                />
                <span>Mode Hitam Putih (Grayscale)</span>
              </label>
            </div>
          </div>

          {/* Output File Name */}
          <div className="space-y-1.5">
            <label className="block font-semibold text-slate-700 dark:text-slate-200">Nama File Hasil Kompresi</label>
            <div className="flex items-center rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus-within:border-foxit-500 focus-within:ring-2 focus-within:ring-foxit-500/25 overflow-hidden">
              <input
                type="text"
                disabled={compressing}
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                placeholder="Nama file hasil kompresi..."
                className="flex-1 min-w-0 h-10 px-3 bg-transparent text-slate-900 dark:text-slate-100 text-xs focus:outline-none"
              />
              <span className="px-3 py-2 text-xs font-mono font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shrink-0">
                .pdf
              </span>
            </div>
          </div>

          {/* Progress Bar */}
          {compressing && (
            <div className="p-3.5 rounded-xl bg-foxit-50/70 dark:bg-foxit-500/10 border border-foxit-200 dark:border-foxit-500/30 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-foxit-700 dark:text-foxit-300">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="truncate">{progressText}</span>
                </span>
                <span className="font-mono tabular-nums shrink-0">{progressPercent}%</span>
              </div>
              <div className="h-2 rounded-full bg-foxit-200/70 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-foxit-500 rounded-full transition-all duration-200"
                  style={{ width: `${Math.max(4, Math.min(100, progressPercent))}%` }}
                />
              </div>
            </div>
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-center gap-2 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Compression Result Comparison Card */}
          {result && (
            <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Kompresi Selesai ({result.pageCount} halaman)</span>
                </span>
                {result.savedPercent > 0 ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold font-mono tabular-nums">
                    Hemat {result.savedPercent}% ({formatBytes(result.savedBytes)})
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[11px] font-semibold">
                    File sumber sudah sangat padat
                  </span>
                )}
              </div>

              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/60">
                <div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {result.isEstimatedOriginal ? 'Estimasi Standar' : 'Ukuran Asli'}
                  </p>
                  <p className="text-sm font-bold font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    {formatBytes(result.originalBytes)}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <div className="text-right">
                  <p className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">Hasil Kompresi</p>
                  <p className="text-sm font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                    {formatBytes(result.compressedBytes)}
                  </p>
                </div>
              </div>

              {result.savedPercent <= 0 && (
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  Tips: Pilih level <strong>Small</strong>, turunkan slider <strong>Kualitas</strong> / <strong>DPI</strong>, atau aktifkan <strong>Grayscale</strong> untuk ukuran yang lebih kecil lagi.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadResult}
                  className="flex-1 min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>Unduh PDF ({formatBytes(result.compressedBytes)})</span>
                </button>
                {onOpenCompressedInEditor && (
                  <button
                    type="button"
                    onClick={handleOpenInEditor}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Buka di Editor</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0 bg-white dark:bg-slate-900">
          <button
            type="button"
            disabled={compressing}
            onClick={onClose}
            className="h-10 px-4 rounded-xl text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            Tutup
          </button>
          <button
            type="button"
            disabled={!canCompress}
            onClick={() => void handleCompress()}
            className="h-10 px-4 rounded-xl text-xs font-semibold bg-foxit-500 hover:bg-foxit-600 text-white inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
          >
            {compressing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Minimize2 className="w-3.5 h-3.5" />}
            <span>{result ? 'Kompres Ulang' : 'Kompres PDF Sekarang'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
