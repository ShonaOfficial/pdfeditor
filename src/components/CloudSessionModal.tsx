import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  FileClock,
  FolderOpen,
  Layers,
  Loader2,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { CloudSessionItem } from '../types/account';
import { formatBytes, formatDateId } from '../utils/apiClient';

interface CloudSessionModalProps {
  open: boolean;
  defaultTitle: string;
  tabCount: number;
  totalPages: number;
  activeCloudSessionId: string | null;
  saving: boolean;
  loadingList: boolean;
  restoringId: string | null;
  sessions: CloudSessionItem[];
  error: string | null;
  onClose: () => void;
  onRefresh: () => void;
  onSaveSession: (opts: { title: string; updateExisting: boolean }) => void;
  onRestoreSession: (session: CloudSessionItem) => void;
  onDeleteSession: (sessionId: string) => void;
  onOpenDashboardSessions: () => void;
}

export const CloudSessionModal: React.FC<CloudSessionModalProps> = ({
  open,
  defaultTitle,
  tabCount,
  totalPages,
  activeCloudSessionId,
  saving,
  loadingList,
  restoringId,
  sessions,
  error,
  onClose,
  onRefresh,
  onSaveSession,
  onRestoreSession,
  onDeleteSession,
  onOpenDashboardSessions,
}) => {
  const [title, setTitle] = useState(defaultTitle);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTitle(defaultTitle.replace(/\.pdf$/i, '') || 'Sesi Kerja PDF');
      setConfirmDeleteId(null);
    }
  }, [open, defaultTitle]);

  if (!open) return null;

  const activeMatch = activeCloudSessionId
    ? sessions.find((s) => s.id === activeCloudSessionId)
    : undefined;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-session-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving && !restoringId) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[92dvh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <FileClock className="w-4 h-4 text-foxit-500" />
            <h2 id="cloud-session-modal-title" className="text-sm font-bold text-slate-900 dark:text-white">
              Simpan &amp; Lanjutkan Sesi Cloud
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

        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto">
          {/* Save Current Session Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSaveSession({ title: title.trim() || 'Sesi Kerja PDF', updateExisting: Boolean(activeMatch) });
            }}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Simpan Workspace Saat Ini ke Cloud
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                  {tabCount} tab dokumen · {totalPages} total halaman · Semua teks, anotasi &amp; layout tetap bisa diedit
                </p>
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                <CheckCircle2 className="w-3 h-3" />
                Siap Edit
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                required
                maxLength={180}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Nama sesi kerja..."
                className="flex-1 px-3.5 py-2 rounded-xl text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-foxit-500/40 focus:border-foxit-500"
              />
              <div className="flex items-center gap-2 shrink-0">
                {activeMatch && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      onSaveSession({ title: title.trim() || activeMatch.title, updateExisting: false })
                    }
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    Simpan Baru
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudUpload className="w-3.5 h-3.5" />}
                  <span>
                    {saving
                      ? 'Menyimpan...'
                      : activeMatch
                        ? 'Perbarui Sesi'
                        : 'Simpan Sesi Cloud'}
                  </span>
                </button>
              </div>
            </div>
          </form>

          {error && (
            <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 p-3 rounded-xl border border-red-200 dark:border-red-900/60">
              {error}
            </p>
          )}

          {/* Saved Cloud Sessions List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-slate-500" />
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Sesi Cloud Tersimpan ({sessions.length})
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenDashboardSessions}
                  className="text-[11px] font-semibold text-foxit-600 dark:text-foxit-400 hover:underline"
                >
                  Kelola di Dashboard
                </button>
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={loadingList}
                  title="Muat ulang daftar sesi"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {loadingList && sessions.length === 0 ? (
              <div className="space-y-2">
                <div className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
                <div className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
              </div>
            ) : sessions.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-1">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Belum ada sesi kerja tersimpan di Cloud
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Klik &ldquo;Simpan Sesi Cloud&rdquo; di atas agar seluruh tab &amp; editan Anda bisa dilanjutkan dari perangkat lain.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {sessions.map((item) => {
                  const isRestoring = restoringId === item.id;
                  const isCurrent = activeCloudSessionId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                        isCurrent
                          ? 'border-foxit-400/70 bg-foxit-50/40 dark:bg-foxit-500/10'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {item.thumbnailDataUrl ? (
                          <img
                            src={item.thumbnailDataUrl}
                            alt={item.title}
                            className="w-9 h-11 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white"
                          />
                        ) : (
                          <div className="w-9 h-11 rounded bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                            <FileClock className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {item.title}
                            </p>
                            {isCurrent && (
                              <span className="px-1.5 py-0.5 rounded bg-foxit-500/15 text-foxit-700 dark:text-foxit-300 text-[9px] font-bold shrink-0">
                                Aktif
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                            {item.tabCount} tab · {item.totalPages} hal · {formatBytes(item.sizeBytes)} ·{' '}
                            {formatDateId(item.updatedAt)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={Boolean(restoringId) || saving}
                          onClick={() => onRestoreSession(item)}
                          className="px-2.5 py-1.5 rounded-lg bg-foxit-50 dark:bg-foxit-500/15 text-foxit-700 dark:text-foxit-300 hover:bg-foxit-100 dark:hover:bg-foxit-500/25 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          {isRestoring ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <FolderOpen className="w-3.5 h-3.5" />
                          )}
                          <span>Pulihkan</span>
                        </button>
                        {confirmDeleteId === item.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDeleteSession(item.id);
                            }}
                            className="px-2 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                          >
                            Hapus?
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            title="Hapus sesi"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
