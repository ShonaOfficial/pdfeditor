import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertCircle,
  Download,
  Eye,
  FileText,
  Loader2,
  Lock,
  QrCode,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { SharedPdfFile, SiteBranding } from '../types/account';
import { apiClient, ApiError, formatBytes, formatDateId } from '../utils/apiClient';
import { ShareQrModal } from './ShareQrModal';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface ShareViewerProps {
  token: string;
  branding?: SiteBranding;
  onBackToEditor: () => void;
  onEditSharedFile?: (file: SharedPdfFile) => Promise<void>;
  onToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

interface RenderedPageItem {
  pageNumber: number;
  width: number;
  height: number;
  dataUrl: string;
}

export const ShareViewer: React.FC<ShareViewerProps> = ({
  token,
  branding,
  onBackToEditor,
  onToast,
}) => {
  const [file, setFile] = useState<SharedPdfFile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);

  const [renderedPages, setRenderedPages] = useState<RenderedPageItem[]>([]);
  const [renderingPdf, setRenderingPdf] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [zoomPercent, setZoomPercent] = useState(100);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setRenderedPages([]);
    setRenderError(null);
    apiClient
      .getSharedFile(token)
      .then((res) => {
        if (active) setFile(res.file);
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Tautan dokumen tidak ditemukan.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const pdfBytes = useMemo(() => {
    if (!file?.pdfDataBase64) return null;
    try {
      const bin = atob(file.pdfDataBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    } catch {
      return null;
    }
  }, [file]);

  // Render every page cleanly via PDF.js so it previews seamlessly on both Mobile & Desktop browsers
  useEffect(() => {
    if (!pdfBytes) {
      setRenderedPages([]);
      return;
    }
    let cancelled = false;
    const loadingTask = pdfjsLib.getDocument({ data: pdfBytes.slice() });
    setRenderingPdf(true);
    setRenderError(null);

    const run = async () => {
      try {
        const pdfDoc = await loadingTask.promise;
        if (cancelled) return;

        const pages: RenderedPageItem[] = [];
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        for (let num = 1; num <= pdfDoc.numPages; num++) {
          if (cancelled) return;
          const page = await pdfDoc.getPage(num);
          const baseViewport = page.getViewport({ scale: 1 });
          // Target ~1100px crisp render width for readable text on zoom & mobile retina screens
          const targetScale = Math.max(1.2, Math.min(2.2, (1050 / Math.max(300, baseViewport.width)) * Math.max(1, dpr * 0.85)));
          const viewport = page.getViewport({ scale: targetScale });

          const canvas = document.createElement('canvas');
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;

          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          if (cancelled) return;

          pages.push({
            pageNumber: num,
            width: Math.round(baseViewport.width),
            height: Math.round(baseViewport.height),
            dataUrl: canvas.toDataURL('image/png'),
          });
          // Update progressively so page 1 appears right away
          setRenderedPages([...pages]);
        }
      } catch {
        if (!cancelled) {
          setRenderError('Gagal merender pratinjau halaman PDF di browser ini.');
        }
      } finally {
        if (!cancelled) setRenderingPdf(false);
        try {
          await loadingTask.destroy();
        } catch {
          // Ignore cleanup error
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
      void loadingTask.destroy().catch(() => {});
    };
  }, [pdfBytes]);

  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/share/${encodeURIComponent(token)}` : '';

  return (
    <div className="min-h-[100dvh] h-[100dvh] flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Dedicated Read-Only Document Viewer Header */}
      <header className="h-14 px-3 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {branding?.logoUrl ? (
            <img
              src={branding.logoUrl}
              alt={branding.siteName || 'PurrPDF'}
              className="w-8 h-8 rounded-xl object-contain bg-white border border-slate-200/80 dark:border-slate-700/80 p-0.5 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-xl bg-foxit-500 text-white flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
              {file ? file.title : 'Dokumen Dibagikan'}
            </h1>
            {file && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                {file.pageCount} halaman · {formatBytes(file.sizeBytes)}
              </p>
            )}
          </div>
        </div>

        {file && (
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Zoom Controls */}
            <div className="hidden md:flex items-center gap-0.5 px-1 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.max(60, z - 15))}
                title="Perkecil"
                className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-[11px] font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200 min-w-[44px] text-center">
                {zoomPercent}%
              </span>
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.min(200, z + 15))}
                title="Perbesar"
                className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setQrOpen(true)}
              title="Bagikan tautan & QR Code"
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-foxit-300/80 dark:border-foxit-500/40 bg-foxit-50 dark:bg-foxit-500/15 hover:bg-foxit-100 dark:hover:bg-foxit-500/25 text-foxit-700 dark:text-foxit-300 text-xs font-semibold whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Bagikan &amp; QR</span>
            </button>

            {file.allowDownload ? (
              <a
                href={`/api/share/${encodeURIComponent(token)}/download`}
                className="flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh PDF</span>
              </a>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-xs font-semibold whitespace-nowrap">
                <Lock className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Lihat Saja</span>
              </span>
            )}
          </div>
        )}
      </header>

      <main className="flex-1 overflow-hidden flex flex-col">
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-xs text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-foxit-500" />
            <span>Memuat dokumen PDF...</span>
          </div>
        ) : error || !file ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="w-full max-w-md p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
              <h2 className="text-base font-bold">Dokumen Tidak Tersedia</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{error || 'Tautan tidak ditemukan atau sudah bersifat privat.'}</p>
              <button
                type="button"
                onClick={onBackToEditor}
                className="px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold"
              >
                Buka {branding?.siteName || 'PurrPDF'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Info Bar */}
            <div className="px-4 sm:px-6 py-2 bg-white dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="truncate">
                  Dibagikan oleh <strong className="text-slate-800 dark:text-slate-200">{file.ownerName}</strong>
                </span>
                <span className="hidden sm:inline">·</span>
                <span className="hidden sm:inline">Diperbarui {formatDateId(file.updatedAt)}</span>
              </div>
              <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                <span className="inline-flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5" />
                  {file.shareViews} tayangan
                </span>
              </div>
            </div>

            {/* Rendered PDF Document Pages */}
            <div
              ref={scrollContainerRef}
              className="flex-1 overflow-auto p-3 sm:p-6 bg-slate-200/75 dark:bg-slate-950"
            >
              <div className="mx-auto flex flex-col items-center gap-4 sm:gap-6 pb-8">
                {renderError ? (
                  <div className="max-w-md w-full p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3 my-8">
                    <AlertCircle className="w-7 h-7 text-amber-500 mx-auto" />
                    <p className="text-xs text-slate-600 dark:text-slate-300">{renderError}</p>
                    {file.allowDownload && (
                      <a
                        href={`/api/share/${encodeURIComponent(token)}/download`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh File PDF</span>
                      </a>
                    )}
                  </div>
                ) : renderedPages.length === 0 && renderingPdf ? (
                  <div className="py-16 flex flex-col items-center gap-2.5 text-xs text-slate-500">
                    <Loader2 className="w-6 h-6 animate-spin text-foxit-500" />
                    <span>Menyiapkan pratinjau halaman dokumen...</span>
                  </div>
                ) : (
                  renderedPages.map((pg) => {
                    const maxWidthPx = Math.round(780 * (zoomPercent / 100));
                    return (
                      <figure
                        key={pg.pageNumber}
                        className="w-full flex flex-col items-center gap-1.5"
                        style={{ maxWidth: `${maxWidthPx}px` }}
                      >
                        <div className="w-full bg-white rounded-xl shadow-md border border-slate-300/80 dark:border-slate-800 overflow-hidden">
                          <img
                            src={pg.dataUrl}
                            alt={`${file.title} — Halaman ${pg.pageNumber}`}
                            className="w-full h-auto block select-none"
                            draggable={false}
                          />
                        </div>
                        <figcaption className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          Halaman {pg.pageNumber} dari {file.pageCount}
                        </figcaption>
                      </figure>
                    );
                  })
                )}

                {renderingPdf && renderedPages.length > 0 && (
                  <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
                    <Loader2 className="w-4 h-4 animate-spin text-foxit-500" />
                    <span>Memuat halaman berikutnya...</span>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>

      {file && (
        <ShareQrModal
          open={qrOpen}
          shareUrl={shareUrl}
          title={file.title}
          allowDownload={file.allowDownload}
          onClose={() => setQrOpen(false)}
          onToast={onToast}
        />
      )}
    </div>
  );
};
