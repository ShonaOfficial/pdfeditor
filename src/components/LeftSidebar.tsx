import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  CheckCircle2,
  Copy,
  LayoutGrid,
  MessageSquare,
  PanelLeftClose,
  QrCode,
  RefreshCw,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import type { InfoPageKey } from '../types/account';
import type { DetectedQrCode, LeftSidebarTab, PdfDocument } from '../types/pdf';
import { formatQrKindLabel } from '../utils/qrScanner';

interface LeftSidebarProps {
  doc: PdfDocument;
  isOpen: boolean;
  activeTab: LeftSidebarTab;
  currentPage: number;
  highlightedFontId: string | null;
  selectedQrId: string | null;
  onSelectTab: (tab: LeftSidebarTab) => void;
  onClose: () => void;
  onGoToPage: (pageNum: number) => void;
  onMovePage: (index: number, dir: number) => void;
  onDeleteOverlay: (pageIndex: number, itemId: string) => void;
  onHighlightFont: (pdfFontId: string | null) => void;
  onSelectQrCode: (pageIndex: number, qr: DetectedQrCode) => void;
  onCopyQrData: (data: string) => void;
  onRescanQr: () => void;
  onOpenInfoPage: (page: InfoPageKey) => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  doc,
  isOpen,
  activeTab,
  currentPage,
  highlightedFontId,
  selectedQrId,
  onSelectTab,
  onClose,
  onGoToPage,
  onMovePage,
  onDeleteOverlay,
  onHighlightFont,
  onSelectQrCode,
  onCopyQrData,
  onRescanQr,
  onOpenInfoPage,
}) => {
  const allAnnotations = doc.pages.flatMap((p, pIdx) =>
    p.overlays.map((ov) => ({ ...ov, pageNum: pIdx + 1, pageIndex: pIdx }))
  );

  const allQrCodes = doc.pages.flatMap((p, pIdx) =>
    (p.qrCodes || []).map((qr) => ({ ...qr, pageIndex: pIdx, pageNum: pIdx + 1 }))
  );

  const panelTitle =
    activeTab === 'thumbnails'
      ? `Thumbnails (${doc.pages.length})`
      : activeTab === 'fonts'
        ? `Font PDF (${doc.detectedFonts.length})`
        : activeTab === 'qrcodes'
          ? `QR Code (${allQrCodes.length})`
          : activeTab === 'bookmarks'
            ? 'Bookmarks'
            : `Anotasi (${allAnnotations.length})`;

  const panelContent = (
    <div className="flex-1 overflow-y-auto p-3 space-y-3">
      {activeTab === 'thumbnails' &&
        doc.pages.map((p, idx) => {
          const num = idx + 1;
          const isCurrent = num === currentPage;
          const isLandscape = (p.width || 794) > (p.height || 1123);
          return (
            <div
              key={p.id}
              onClick={() => onGoToPage(num)}
              className={`cursor-pointer group flex flex-col items-center p-2 rounded-2xl transition-colors ${
                isCurrent ? 'bg-foxit-500/12 ring-1 ring-foxit-500/30' : 'hover:bg-slate-100 dark:hover:bg-slate-900'
              }`}
            >
              <div
                className={`${
                  isLandscape ? 'w-36 h-24' : 'w-32 h-44'
                } rounded-xl bg-white border-2 transition-colors overflow-hidden relative shadow-xs ${
                  isCurrent ? 'border-foxit-500' : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                {p.bgImage ? (
                  <img
                    src={p.bgImage}
                    alt={`Halaman ${num}`}
                    className="w-full h-full object-contain pointer-events-none"
                  />
                ) : (
                  <div className="p-2.5 pointer-events-none select-none">
                    <div className="h-1.5 w-16 bg-foxit-500/70 rounded mb-2" />
                    <div className="h-1 w-full bg-slate-200 rounded mb-1" />
                    <div className="h-1 w-5/6 bg-slate-200 rounded mb-1" />
                    <div className="h-1 w-4/6 bg-slate-200 rounded mb-2.5" />
                    <div className="grid grid-cols-2 gap-1 mb-2">
                      <div className="h-8 bg-slate-100 rounded" />
                      <div className="h-8 bg-slate-100 rounded" />
                    </div>
                    <div className="h-1 w-full bg-slate-200 rounded mb-1" />
                    <div className="h-1 w-3/4 bg-slate-200 rounded" />
                  </div>
                )}
                {p.rotation !== 0 && (
                  <span className="absolute top-1.5 right-1.5 text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-900/80 text-white">
                    {p.rotation}°
                  </span>
                )}
                {(p.qrCodes?.length || 0) > 0 && (
                  <span className="absolute bottom-1.5 left-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-600/90 text-white flex items-center gap-0.5">
                    <QrCode className="w-2.5 h-2.5" />
                    {p.qrCodes.length}
                  </span>
                )}
              </div>
              <div className="mt-1.5 w-full flex items-center justify-between px-1.5">
                <span
                  className={`text-[11px] font-bold tabular-nums ${
                    isCurrent ? 'text-foxit-600 dark:text-foxit-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Hal. {num}
                </span>
                <div className="flex items-center gap-0.5 opacity-80 lg:opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onMovePage(idx, -1);
                    }}
                    title="Geser Naik"
                    className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onMovePage(idx, 1);
                    }}
                    title="Geser Turun"
                    className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

      {activeTab === 'fonts' && (
        <div className="space-y-2.5">
          {doc.detectedFonts.length === 0 ? (
            <div className="text-center py-8 px-2 space-y-2">
              <Type className="w-6 h-6 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Belum ada font PDF terdeteksi</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Import file PDF untuk mendeteksi jenis font, ketebalan (weight), dan ukuran asli secara otomatis 100%.
              </p>
            </div>
          ) : (
            <>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Klik font di bawah untuk menyorot seluruh blok teks yang memakai jenis huruf tersebut.
              </p>
              {doc.detectedFonts.map((font) => {
                const isSelected = highlightedFontId === font.pdfFontId;
                return (
                  <button
                    key={`${font.pdfFontId}-${font.fontWeight}-${font.fontStyle}`}
                    type="button"
                    onClick={() => onHighlightFont(isSelected ? null : font.pdfFontId)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-colors space-y-1 ${
                      isSelected
                        ? 'border-foxit-500 bg-foxit-500/10'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <span
                        className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate"
                        style={{
                          fontFamily: font.cssFontFamily,
                          fontWeight: font.noSynthesis ? '400' : font.fontWeight,
                          fontStyle: font.noSynthesis ? 'normal' : font.fontStyle,
                        }}
                        title={font.rawName}
                      >
                        {font.displayName}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
                        {font.blockCount} blok
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>
                        {font.matchType === 'embedded' ? 'Font Asli PDF' : 'Kalibrasi Piksel'} · w{font.fontWeight}
                        {font.fontStyle === 'italic' ? ' · Italic' : ''}
                      </span>
                    </div>
                  </button>
                );
              })}
            </>
          )}
        </div>
      )}

      {activeTab === 'qrcodes' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Deteksi QR Code otomatis di seluruh halaman PDF.
            </p>
            <button
              type="button"
              onClick={onRescanQr}
              title="Pindai Ulang QR Code"
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-foxit-500/15 hover:text-foxit-600 text-slate-600 dark:text-slate-300 transition-colors shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {allQrCodes.length === 0 ? (
            <div className="text-center py-8 px-2 space-y-2">
              <QrCode className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Belum ada QR Code terdeteksi</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Import dokumen PDF yang memuat QR Code (seperti e-Faktur, NPWP, sertifikat, atau tiket) untuk memindai &amp; mengeditnya secara otomatis.
              </p>
            </div>
          ) : (
            allQrCodes.map((qr, i) => {
              const isSelected = selectedQrId === qr.id;
              return (
                <div
                  key={qr.id}
                  onClick={() => onSelectQrCode(qr.pageIndex, qr)}
                  className={`p-2.5 rounded-xl border transition-colors cursor-pointer space-y-2 ${
                    isSelected
                      ? 'border-foxit-500 bg-foxit-500/10'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-emerald-500/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 text-[11px]">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                      <QrCode className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        QR #{i + 1} · {formatQrKindLabel(qr.kind)}
                      </span>
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-slate-400">Hal. {qr.pageNum}</span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-700 dark:text-slate-200 break-all line-clamp-3 bg-white dark:bg-slate-950 p-2 rounded-lg border border-slate-200/80 dark:border-slate-800">
                    {qr.data}
                  </p>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      {qr.edited ? 'Sudah diperbarui' : 'Klik untuk edit di Properti'}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopyQrData(qr.data);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-foxit-500 text-[10px] font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      <Copy className="w-3 h-3" />
                      Salin
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === 'bookmarks' && (
        <div className="space-y-1">
          {doc.pages.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onGoToPage(idx + 1)}
              className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-xs font-semibold transition-colors ${
                currentPage === idx + 1
                  ? 'bg-foxit-500/12 text-foxit-600 dark:text-foxit-400'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5 text-foxit-500 shrink-0" />
              <span className="tabular-nums">Halaman {idx + 1}</span>
            </button>
          ))}
        </div>
      )}

      {activeTab === 'comments' && (
        <div className="space-y-2">
          {allAnnotations.length === 0 ? (
            <div className="text-center py-10 text-slate-400 text-xs">Belum ada anotasi pada dokumen ini.</div>
          ) : (
            allAnnotations.map((item) => (
              <div
                key={item.id}
                onClick={() => onGoToPage(item.pageNum)}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-foxit-400 cursor-pointer space-y-1 transition-colors"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-foxit-600 dark:text-foxit-400 capitalize">{item.type}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-400 tabular-nums">Hal. {item.pageNum}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteOverlay(item.pageIndex, item.id);
                      }}
                      className="p-0.5 text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 truncate">
                  {item.text || item.label || item.shape || 'Gambar / Tanda Tangan'}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );

  const infoFooterLinks = (
    <div className="px-3 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 shrink-0">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
        {(
          [
            ['about', 'Tentang'],
            ['faq', 'FAQ'],
            ['contact', 'Kontak'],
            ['tos', 'TOS'],
            ['privacy', 'Privasi'],
            ['disclaimer', 'Disclaimer'],
          ] as Array<[InfoPageKey, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              onClose();
              onOpenInfoPage(key);
            }}
            className="hover:text-foxit-600 dark:hover:text-foxit-400 hover:underline transition-colors"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Rail + Collapsible Panel */}
      <aside className="no-print hidden lg:flex h-full z-30 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 select-none shrink-0">
        <div className="w-12 flex flex-col items-center py-3 gap-2 bg-slate-50/90 dark:bg-slate-900/90 border-r border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onSelectTab('thumbnails')}
            title="Thumbnails Halaman"
            className={`p-2.5 rounded-xl transition-colors ${
              isOpen && activeTab === 'thumbnails'
                ? 'bg-foxit-500/15 text-foxit-600 dark:text-foxit-400'
                : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('fonts')}
            title="Font Terdeteksi di PDF"
            className={`p-2.5 rounded-xl transition-colors relative ${
              isOpen && activeTab === 'fonts'
                ? 'bg-foxit-500/15 text-foxit-600 dark:text-foxit-400'
                : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <Type className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('qrcodes')}
            title={`QR Code Terdeteksi (${allQrCodes.length})`}
            className={`p-2.5 rounded-xl transition-colors relative ${
              isOpen && activeTab === 'qrcodes'
                ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <QrCode className="w-4 h-4" />
            {allQrCodes.length > 0 && (
              <span className="absolute top-1 right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                {allQrCodes.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('bookmarks')}
            title="Bookmarks"
            className={`p-2.5 rounded-xl transition-colors ${
              isOpen && activeTab === 'bookmarks'
                ? 'bg-foxit-500/15 text-foxit-600 dark:text-foxit-400'
                : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <Bookmark className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('comments')}
            title="Daftar Anotasi"
            className={`p-2.5 rounded-xl transition-colors relative ${
              isOpen && activeTab === 'comments'
                ? 'bg-foxit-500/15 text-foxit-600 dark:text-foxit-400'
                : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
          </button>
        </div>

        {isOpen && (
          <div className="w-60 flex flex-col h-full bg-white dark:bg-slate-950">
            <div className="px-3.5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">{panelTitle}</h3>
              <button
                type="button"
                onClick={onClose}
                title="Tutup Panel"
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
            </div>
            {panelContent}
            {infoFooterLinks}
          </div>
        )}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {isOpen && (
        <div className="no-print lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs" onClick={onClose} />
          <div className="relative w-80 max-w-[84vw] h-full bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl z-10">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-white">{panelTitle}</span>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-5 gap-1 p-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-[10px] font-semibold">
              {(
                [
                  ['thumbnails', 'Hal.'],
                  ['fonts', 'Font'],
                  ['qrcodes', `QR (${allQrCodes.length})`],
                  ['bookmarks', 'Markah'],
                  ['comments', 'Anotasi'],
                ] as const
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => onSelectTab(tabKey)}
                  className={`py-1.5 rounded-lg transition-colors truncate px-1 ${
                    activeTab === tabKey
                      ? 'bg-white dark:bg-slate-800 text-foxit-600 dark:text-foxit-400 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {panelContent}
            {infoFooterLinks}
          </div>
        </div>
      )}
    </>
  );
};
