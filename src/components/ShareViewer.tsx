import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, Download, Edit3, Eye, FileText, Loader2, QrCode } from 'lucide-react';
import type { SharedPdfFile } from '../types/account';
import { apiClient, ApiError, formatBytes, formatDateId } from '../utils/apiClient';
import { ShareQrModal } from './ShareQrModal';

interface ShareViewerProps {
  token: string;
  onBackToEditor: () => void;
  onEditSharedFile: (file: SharedPdfFile) => Promise<void>;
  onToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const ShareViewer: React.FC<ShareViewerProps> = ({
  token,
  onBackToEditor,
  onEditSharedFile,
  onToast,
}) => {
  const [file, setFile] = useState<SharedPdfFile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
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

  const pdfBlobUrl = useMemo(() => {
    if (!file?.pdfDataBase64) return null;
    try {
      const bin = atob(file.pdfDataBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'application/pdf' });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }, [file]);

  useEffect(() => {
    return () => {
      if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);
    };
  }, [pdfBlobUrl]);

  return (
    <div className="h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="h-14 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToEditor}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>PDF Studio Pro</span>
          </button>
          {file && (
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
              <span>/</span>
              <span className="font-semibold text-slate-900 dark:text-white truncate">{file.title}</span>
              <span>·</span>
              <span className="tabular-nums">{file.pageCount} hal.</span>
              <span>·</span>
              <span className="tabular-nums">{formatBytes(file.sizeBytes)}</span>
            </div>
          )}
        </div>

        {file && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-foxit-300/80 dark:border-foxit-500/40 bg-foxit-50 dark:bg-foxit-500/15 hover:bg-foxit-100 dark:hover:bg-foxit-500/25 text-foxit-700 dark:text-foxit-300 text-xs font-semibold whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Bagikan &amp; QR</span>
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={async () => {
                setImporting(true);
                try {
                  await onEditSharedFile(file);
                } finally {
                  setImporting(false);
                }
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap"
            >
              {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Edit3 className="w-3.5 h-3.5" />}
              <span>Edit di Studio</span>
            </button>
            {file.allowDownload && (
              <a
                href={`/api/share/${encodeURIComponent(token)}/download`}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh PDF</span>
              </a>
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
              <h1 className="text-base font-bold">Dokumen Tidak Tersedia</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">{error || 'Tautan tidak ditemukan.'}</p>
              <button
                type="button"
                onClick={onBackToEditor}
                className="px-4 py-2 rounded-xl bg-foxit-500 text-white text-xs font-semibold"
              >
                Buka PDF Studio Pro
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="px-4 sm:px-6 py-2.5 bg-white dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-2">
                <FileText className="w-3.5 h-3.5 text-foxit-500" />
                <span>Dibagikan oleh <strong className="text-slate-800 dark:text-slate-200">{file.ownerName}</strong></span>
                <span>·</span>
                <span>Diperbarui {formatDateId(file.updatedAt)}</span>
              </div>
              <div className="flex items-center gap-1.5 font-mono tabular-nums">
                <Eye className="w-3.5 h-3.5" />
                <span>{file.shareViews} tayangan</span>
              </div>
            </div>
            <div className="flex-1 bg-slate-200/70 dark:bg-slate-950 p-3 sm:p-6">
              {pdfBlobUrl ? (
                <iframe
                  src={pdfBlobUrl}
                  title={file.title}
                  className="w-full h-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white"
                />
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  Pratinjau tidak tersedia di browser ini. Silakan unduh atau buka di Editor.
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {file && (
        <ShareQrModal
          open={qrOpen}
          shareUrl={typeof window !== 'undefined' ? `${window.location.origin}/share/${encodeURIComponent(token)}` : ''}
          title={file.title}
          allowDownload={file.allowDownload}
          onClose={() => setQrOpen(false)}
          onToast={onToast}
        />
      )}
    </div>
  );
};
