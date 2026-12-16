import React, { useEffect, useState } from 'react';
import { CheckCircle2, CloudUpload, Copy, Globe, Loader2, Lock, X } from 'lucide-react';
import type { CloudPdfFile } from '../types/account';

interface CloudSaveModalProps {
  open: boolean;
  defaultTitle: string;
  pageCount: number;
  saving: boolean;
  savedFile: CloudPdfFile | null;
  error: string | null;
  onClose: () => void;
  onSave: (opts: { title: string; isPublic: boolean; allowDownload: boolean }) => void;
  onOpenDashboard: () => void;
}

export const CloudSaveModal: React.FC<CloudSaveModalProps> = ({
  open,
  defaultTitle,
  pageCount,
  saving,
  savedFile,
  error,
  onClose,
  onSave,
  onOpenDashboard,
}) => {
  const [title, setTitle] = useState(defaultTitle);
  const [isPublic, setIsPublic] = useState(false);
  const [allowDownload, setAllowDownload] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle(defaultTitle.replace(/\.pdf$/i, ''));
      setIsPublic(false);
      setAllowDownload(true);
      setCopied(false);
    }
  }, [open, defaultTitle]);

  if (!open) return null;

  const shareUrl = savedFile ? `${window.location.origin}/share/${savedFile.shareToken}` : '';

  const handleCopyShare = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-save-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <CloudUpload className="w-4 h-4 text-foxit-500" />
            <h2 id="cloud-save-title" className="text-sm font-bold text-slate-900 dark:text-white">
              Simpan Dokumen ke Cloud
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {savedFile ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Dokumen "{savedFile.title}" berhasil disimpan ke Cloud!</p>
                  <p className="text-emerald-800/80 dark:text-emerald-300/80 mt-0.5 tabular-nums">
                    {savedFile.pageCount} halaman · {savedFile.isPublic ? 'Tautan publik aktif' : 'Tersimpan privat di Dashboard'}
                  </p>
                </div>
              </div>

              {savedFile.isPublic && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Tautan Berbagi Publik
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={shareUrl}
                      className="flex-1 px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyShare()}
                      className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copied ? 'Disalin' : 'Salin'}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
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
                onSave({ title: title.trim() || 'Dokumen PDF', isPublic, allowDownload });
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
                      Aktifkan Tautan Berbagi Publik
                    </span>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                      Siapa pun yang memiliki tautan /share dapat melihat dokumen ini.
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
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudUpload className="w-3.5 h-3.5" />}
                  <span>{saving ? 'Menyimpan...' : 'Simpan ke Cloud'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
