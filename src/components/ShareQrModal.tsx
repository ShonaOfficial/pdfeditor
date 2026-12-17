import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  QrCode,
  Share2,
  X,
} from 'lucide-react';
import {
  downloadShareQrPng,
  resolveShareQrImage,
  type QrEccLevel,
} from '../utils/gariskodeQr';

export interface ShareQrPanelProps {
  shareUrl: string;
  title: string;
  allowDownload?: boolean;
  onToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

const COLOR_SWATCHES: Array<{ hex: string; label: string }> = [
  { hex: '000000', label: 'Hitam' },
  { hex: 'EA580C', label: 'Oranye' },
  { hex: '1E3A8A', label: 'Biru Navy' },
  { hex: '047857', label: 'Hijau' },
];

const QR_SIZES: number[] = [240, 320, 480];
const ECC_LEVELS: QrEccLevel[] = ['L', 'M', 'Q', 'H'];

export const ShareQrPanel: React.FC<ShareQrPanelProps> = ({
  shareUrl,
  title,
  allowDownload,
  onToast,
}) => {
  const [fgHex, setFgHex] = useState('000000');
  const [qrSize, setQrSize] = useState<number>(320);
  const [ecc, setEcc] = useState<QrEccLevel>('M');
  const [qrSrc, setQrSrc] = useState<string>('');
  const [loadingQr, setLoadingQr] = useState<boolean>(true);
  const [downloadingQr, setDownloadingQr] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    if (!shareUrl) return;
    let active = true;
    let revokeFn: (() => void) | undefined;
    setLoadingQr(true);

    resolveShareQrImage(shareUrl, {
      format: 'png',
      size: qrSize,
      fg: fgHex,
      bg: 'FFFFFF',
      ecc,
    })
      .then((res) => {
        if (!active) {
          res.revoke?.();
          return;
        }
        revokeFn = res.revoke;
        setQrSrc(res.src);
      })
      .finally(() => {
        if (active) setLoadingQr(false);
      });

    return () => {
      active = false;
      revokeFn?.();
    };
  }, [shareUrl, qrSize, fgHex, ecc]);

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onToast?.('Tautan berbagi berhasil disalin ke clipboard.', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast?.('Gagal menyalin otomatis. Silakan salin tautan secara manual.', 'warning');
    }
  };

  const handleNativeShare = async () => {
    if (!shareUrl) return;
    if (canNativeShare) {
      try {
        await navigator.share({
          title: title || 'Dokumen PDF',
          text: `Buka dokumen PDF "${title || 'Dokumen PDF'}"`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    await handleCopyLink();
  };

  const handleDownloadQr = async () => {
    if (!shareUrl) return;
    setDownloadingQr(true);
    try {
      await downloadShareQrPng(shareUrl, title || 'Dokumen_PDF', {
        format: 'png',
        size: qrSize,
        fg: fgHex,
        bg: 'FFFFFF',
        ecc,
      });
      onToast?.('Gambar QR Code (PNG) berhasil diunduh.', 'success');
    } catch {
      onToast?.('Gagal mengunduh gambar QR Code.', 'error');
    } finally {
      setDownloadingQr(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* QR Code Card */}
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex flex-col items-center gap-3">
        <div className="relative w-52 h-52 sm:w-56 sm:h-56 rounded-2xl bg-white p-3 border border-slate-200 shadow-xs flex items-center justify-center overflow-hidden">
          {loadingQr && (
            <div className="absolute inset-0 bg-white/85 flex flex-col items-center justify-center gap-2 text-xs text-slate-500 z-10">
              <Loader2 className="w-5 h-5 animate-spin text-foxit-500" />
              <span>Membuat QR Code...</span>
            </div>
          )}
          {qrSrc ? (
            <img
              src={qrSrc}
              alt={`QR Code untuk ${title}`}
              className="w-full h-full object-contain"
            />
          ) : (
            <QrCode className="w-12 h-12 text-slate-300" />
          )}
        </div>

        <div className="text-center space-y-0.5">
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            Scan QR Code untuk membuka dokumen PDF
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {allowDownload === false
              ? 'Mode lihat saja (unduh dinonaktifkan)'
              : 'Pengunjung dapat melihat dan mengunduh dokumen'}
          </p>
        </div>

        {/* Customization Controls */}
        <div className="w-full pt-2 border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
          <div className="space-y-1">
            <span className="block font-semibold text-slate-500 dark:text-slate-400">Warna QR</span>
            <div className="flex items-center gap-1.5">
              {COLOR_SWATCHES.map((swatch) => {
                const active = fgHex === swatch.hex;
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    onClick={() => setFgHex(swatch.hex)}
                    title={swatch.label}
                    aria-label={`Warna ${swatch.label}`}
                    className={`w-6 h-6 rounded-lg border-2 transition-transform ${
                      active
                        ? 'border-foxit-500 scale-110 ring-2 ring-foxit-500/30'
                        : 'border-slate-300 dark:border-slate-700 hover:scale-105'
                    }`}
                    style={{ backgroundColor: `#${swatch.hex}` }}
                  />
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <span className="block font-semibold text-slate-500 dark:text-slate-400">Ukuran PNG</span>
            <div className="flex items-center gap-1">
              {QR_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setQrSize(sz)}
                  className={`flex-1 py-1 rounded-lg font-mono font-semibold border transition-colors ${
                    qrSize === sz
                      ? 'bg-foxit-500 text-white border-foxit-500'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="block font-semibold text-slate-500 dark:text-slate-400">Koreksi Error</span>
            <div className="flex items-center gap-1">
              {ECC_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setEcc(lvl)}
                  title={`Tingkat ECC ${lvl}`}
                  className={`flex-1 py-1 rounded-lg font-mono font-semibold border transition-colors ${
                    ecc === lvl
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Share Link Field */}
      <div className="space-y-1.5">
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          Tautan Berbagi Publik
        </label>
        <div className="flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={shareUrl}
            onFocus={(e) => e.currentTarget.select()}
            className="flex-1 min-w-0 px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          />
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Disalin' : 'Salin'}</span>
          </button>
        </div>
      </div>

      {/* Quick Action Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          disabled={downloadingQr}
          onClick={() => void handleDownloadQr()}
          className="px-3 py-2.5 rounded-xl bg-foxit-500 hover:bg-foxit-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
        >
          {downloadingQr ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
          <span>Unduh QR PNG</span>
        </button>

        <button
          type="button"
          onClick={() => void handleNativeShare()}
          className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
        >
          <Share2 className="w-3.5 h-3.5 text-foxit-500" />
          <span>{canNativeShare ? 'Bagikan...' : 'Salin Link'}</span>
        </button>

        <a
          href={shareUrl}
          className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Buka Tautan</span>
        </a>
      </div>
    </div>
  );
};

interface ShareQrModalProps {
  open: boolean;
  shareUrl: string;
  title: string;
  allowDownload?: boolean;
  onClose: () => void;
  onToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const ShareQrModal: React.FC<ShareQrModalProps> = ({
  open,
  shareUrl,
  title,
  allowDownload,
  onClose,
  onToast,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-qr-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[92dvh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-foxit-500/12 text-foxit-600 dark:text-foxit-400 flex items-center justify-center shrink-0">
              <QrCode className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="share-qr-modal-title" className="text-sm font-bold text-slate-900 dark:text-white">
                Bagikan Dokumen &amp; QR Code
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal berbagi"
            className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto">
          <ShareQrPanel
            shareUrl={shareUrl}
            title={title}
            allowDownload={allowDownload}
            onToast={onToast}
          />
        </div>
      </div>
    </div>
  );
};
