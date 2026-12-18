import React, { useEffect, useState } from 'react';
import { CheckCircle2, CloudUpload, Globe, Loader2, Lock, QrCode, Share2, X } from 'lucide-react';
import type { CloudPdfFile } from '../types/account';
import { ShareQrPanel } from './ShareQrModal';

interface CloudSaveModalProps {
  open: boolean;
  defaultTitle: string;
  defaultPublic?: boolean;
  existingCloudFileId?: string | null;
  pageCount: number;
  saving: boolean;
  savedFile: CloudPdfFile | null;
  error: string | null;
  onClose: () => void;
  onSave: (opts: { title: string; isPublic: boolean; allowDownload: boolean; overwriteExisting?: boolean }) => void;
  onOpenDashboard: () => void;
  onToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const CloudSaveModal: React.FC<CloudSaveModalProps> = ({
  open,
  defaultTitle,
  defaultPublic = false,
  existingCloudFileId = null,
  pageCount,
  saving,
  savedFile,
  error,
  onClose,
  onSave,
  onOpenDashboard,
  onToast,
}) => {
  const [title, setTitle] = useState(defaultTitle);
  const [isPublic, setIsPublic] = useState(defaultPublic);
  const [allowDownload, setAllowDownload] = useState(true);
  const [overwriteExisting, setOverwriteExisting] = useState(Boolean(existingCloudFileId));

  useEffect(() => {
    if (open) {
      setTitle(defaultTitle.replace(/\.pdf$/i, ''));
      setIsPublic(Boolean(defaultPublic));
      setAllowDownload(true);
      setOverwriteExisting(Boolean(existingCloudFileId));
    }
  }, [open, defaultTitle, defaultPublic, existingCloudFileId]);

  if (!open) return null;

  const shareUrl = savedFile ? `${window.location.origin}/share/${savedFile.shareToken}` : '';
  const isShareIntent = defaultPublic || isPublic;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-save-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[92dvh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            {isShareIntent ? (
              <Share2 className="w-4 h-4 text-foxit-500" />
            ) : (
              <CloudUpload className="w-4 h-4 text-foxit-500" />
            )}
            <h2 id="cloud-save-title" className="text-sm font-bold text-slate-900 dark:text-white">
              {isShareIntent ? 'Bagikan Dokumen & QR Code' : 'Simpan Dokumen ke Cloud'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
          {savedFile ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {savedFile.isPublic
                      ? `Tautan & QR Code untuk "${savedFile.title}" siap dibagikan!`
                      : `Dokumen "${savedFile.title}" berhasil disimpan ke Cloud!`}
                  </p>
                  <p className="text-emerald-800/80 dark:text-emerald-300/80 mt-0.5 tabular-nums">
                    {savedFile.pageCount} halaman · {savedFile.isPublic ? 'Tautan publik & QR aktif' : 'Tersimpan privat di Dashboard'}
                  </p>
                </div>
              </div>

              {savedFile.isPublic && (
                <ShareQrPanel
                  shareUrl={shareUrl}
                  title={savedFile.title}
                  allowDownload={savedFile.allowDownload}
                  onToast={onToast}
                />
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Lanjut Edit
                </button>
                <button
                  type="button"
                  onClick={onOpenDashboard}
                  className="px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold"
                >
                  Buka Dashboard
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSave({
                  title: title.trim() || 'Dokumen PDF',
                  isPublic,
                  allowDownload,
                  overwriteExisting: Boolean(existingCloudFileId && overwriteExisting),
                });
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Judul Dokumen ({pageCount} halaman)
                </label>
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40 focus:border-foxit-500"
                />
              </div>

              <div className="space-y-2.5 pt-1">
                {existingCloudFileId && (
                  <label className="flex items-start gap-3 p-3 rounded-xl border border-foxit-200 dark:border-foxit-500/30 bg-foxit-50/40 dark:bg-foxit-500/10 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overwriteExisting}
                      onChange={(e) => setOverwriteExisting(e.target.checked)}
                      className="mt-0.5 accent-foxit-500"
                    />
                    <div className="text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        Perbarui File Cloud yang Sedang Diedit
                      </span>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        Matikan centang jika ingin menyimpan sebagai file PDF baru di Cloud Dashboard.
                      </p>
                    </div>
                  </label>
                )}

                <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                  <input
                    type="checkbox"
                    checked={isPublic}
                    onChange={(e) => setIsPublic(e.target.checked)}
                    className="mt-0.5 accent-foxit-500"
                  />
                  <div className="text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      {isPublic ? <Globe className="w-3.5 h-3.5 text-emerald-500" /> : <Lock className="w-3.5 h-3.5 text-slate-400" />}
                      Aktifkan Tautan Berbagi Publik &amp; QR Code
                    </span>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                      Otomatis membuat tautan /share dan QR Code siap pindai untuk dibagikan ke siapa saja.
                    </p>
                  </div>
                </label>

                {isPublic && (
                  <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                    <input
                      type="checkbox"
                      checked={allowDownload}
                      onChange={(e) => setAllowDownload(e.target.checked)}
                      className="mt-0.5 accent-foxit-500"
                    />
                    <div className="text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        Izinkan Pengunjung Mengunduh PDF
                      </span>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        Nonaktifkan jika ingin dokumen hanya bisa dilihat tanpa tombol unduh.
                      </p>
                    </div>
                  </label>
                )}
              </div>

              {error && (
                <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 p-3 rounded-xl border border-red-200 dark:border-red-900/60">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={saving}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isPublic ? (
                    <QrCode className="w-3.5 h-3.5" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {saving
                      ? isPublic
                        ? 'Membuat Link & QR...'
                        : 'Menyimpan...'
                      : isPublic
                      ? 'Buat Link & QR Code'
                      : 'Simpan ke Cloud'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
