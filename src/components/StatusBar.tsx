import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileEdit,
  FileSearch,
  LayoutGrid,
  Maximize,
  Minus,
  MoveHorizontal,
  PanelLeft,
  Plus,
  QrCode,
  SlidersHorizontal,
} from 'lucide-react';
import type { InfoPageKey } from '../types/account';
import type { ToolType } from '../types/pdf';

interface StatusBarProps {
  activeTool: ToolType;
  activeToolLabel: string;
  wordCount: number;
  qrCount: number;
  currentPage: number;
  totalPages: number;
  zoom: number;
  isLoading?: boolean;
  onToggleLeftSidebar: () => void;
  onToggleRightSidebar: () => void;
  onSelectEditTool: () => void;
  onOpenTextExtractor: () => void;
  onOpenQrPanel: () => void;
  onGoToPage: (pageNum: number) => void;
  onFitWidth: () => void;
  onFitPage: () => void;
  onSetZoom: (z: number) => void;
  onChangeZoom: (delta: number) => void;
  onOpenInfoPage: (page: InfoPageKey) => void;
}

interface MobileZoomBarProps {
  currentPage: number;
  totalPages: number;
  zoom: number;
  isLoading?: boolean;
  onGoToPage: (pageNum: number) => void;
  onFitWidth: () => void;
  onFitPage: () => void;
  onChangeZoom: (delta: number) => void;
}

export const MobileZoomBar: React.FC<MobileZoomBarProps> = ({
  currentPage,
  totalPages,
  zoom,
  isLoading = false,
  onGoToPage,
  onFitWidth,
  onFitPage,
  onChangeZoom,
}) => {
  if (isLoading) {
    return (
      <div
        aria-hidden="true"
        className="no-print lg:hidden shrink-0 h-9 px-3 bg-white/95 dark:bg-slate-950/95 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-2 select-none"
      >
        <div className="flex items-center gap-1.5">
          <div className="w-12 h-5 rounded-md skeleton-shimmer" />
          <div className="w-14 h-5 rounded-md skeleton-shimmer" />
        </div>
        <div className="w-28 h-6 rounded-lg skeleton-shimmer" />
      </div>
    );
  }

  return (
    <div
      aria-label="Kontrol Zoom & Tampilan"
      className="no-print lg:hidden shrink-0 h-9 px-2.5 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200/85 dark:border-slate-800/85 flex items-center justify-between gap-2 select-none z-30"
    >
      {/* Left: Fit & Page Quick Actions */}
      <div className="flex items-center gap-1 min-w-0">
        <button
          type="button"
          onClick={onFitWidth}
          className="inline-flex items-center gap-1 px-2 h-6 rounded-md text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-900 hover:bg-slate-200/70 dark:hover:bg-slate-800 active:scale-95 transition-all whitespace-nowrap"
          title="Sesuaikan Lebar Layar"
        >
          <MoveHorizontal className="w-3 h-3 text-foxit-500 shrink-0" />
          <span>Fit</span>
        </button>
        <button
          type="button"
          onClick={onFitPage}
          className="inline-flex items-center gap-1 px-2 h-6 rounded-md text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-900 hover:bg-slate-200/70 dark:hover:bg-slate-800 active:scale-95 transition-all whitespace-nowrap"
          title="Satu Halaman Penuh"
        >
          <Maximize className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
          <span>1 Hal</span>
        </button>

        {totalPages > 1 && (
          <div className="inline-flex items-center gap-0.5 ml-0.5 pl-1.5 border-l border-slate-200 dark:border-slate-800 text-[10px] font-mono font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            <button
              type="button"
              onClick={() => onGoToPage(currentPage - 1)}
              disabled={currentPage <= 1}
              aria-label="Halaman Sebelumnya"
              className="w-5 h-5 rounded flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            <span className="px-0.5 whitespace-nowrap">
              {currentPage}/{totalPages}
            </span>
            <button
              type="button"
              onClick={() => onGoToPage(currentPage + 1)}
              disabled={currentPage >= totalPages}
              aria-label="Halaman Berikutnya"
              className="w-5 h-5 rounded flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* Right: Clean Docked Zoom Control (- 47% +) */}
      <div className="inline-flex items-center rounded-lg bg-slate-100/90 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-0.5 shrink-0">
        <button
          type="button"
          onClick={() => onChangeZoom(-15)}
          aria-label="Perkecil"
          className="w-7 h-6 rounded-md flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 active:scale-95 transition-all"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onFitWidth}
          title="Ketuk untuk Fit Width"
          className="px-1.5 h-6 text-[11px] font-mono font-bold tabular-nums text-slate-800 dark:text-slate-100 min-w-[44px] text-center hover:text-foxit-600 dark:hover:text-foxit-400 transition-colors"
        >
          {zoom}%
        </button>
        <button
          type="button"
          onClick={() => onChangeZoom(15)}
          aria-label="Perbesar"
          className="w-7 h-6 rounded-md flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 active:scale-95 transition-all"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

const MOBILE_NAV_SKELETON_WIDTHS = ['w-10', 'w-12', 'w-10', 'w-12', 'w-11'];

export const StatusBar: React.FC<StatusBarProps> = ({
  activeTool,
  activeToolLabel,
  wordCount,
  qrCount,
  currentPage,
  totalPages,
  zoom,
  isLoading = false,
  onToggleLeftSidebar,
  onToggleRightSidebar,
  onSelectEditTool,
  onOpenTextExtractor,
  onOpenQrPanel,
  onGoToPage,
  onFitWidth,
  onFitPage,
  onSetZoom,
  onChangeZoom,
  onOpenInfoPage,
}) => {
  if (isLoading) {
    return (
      <>
        {/* Desktop Bottom Status Bar Skeleton */}
        <footer
          aria-busy="true"
          aria-label="Memuat footer status"
          className="no-print hidden lg:flex shrink-0 h-9 px-4 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 items-center justify-between gap-2 z-40 select-none"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-6 h-6 rounded-lg skeleton-shimmer shrink-0" />
            <div className="w-20 h-3 rounded-full skeleton-shimmer" />
            <div className="w-14 h-3 rounded-full skeleton-shimmer" />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="w-5 h-5 rounded-md skeleton-shimmer" />
            <div className="w-24 h-6 rounded-lg skeleton-shimmer" />
            <div className="w-5 h-5 rounded-md skeleton-shimmer" />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="w-16 h-6 rounded-lg skeleton-shimmer" />
            <div className="w-16 h-6 rounded-lg skeleton-shimmer" />
            <div className="w-5 h-5 rounded-md skeleton-shimmer" />
            <div className="w-24 h-2.5 rounded-full skeleton-shimmer" />
            <div className="w-5 h-5 rounded-md skeleton-shimmer" />
            <div className="w-9 h-3 rounded-full skeleton-shimmer" />
          </div>
        </footer>

        {/* Mobile Bottom Navigation Footer Skeleton (< lg) */}
        <nav
          aria-busy="true"
          aria-label="Memuat navigasi footer"
          className="no-print lg:hidden shrink-0 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 z-40 select-none pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] px-1.5"
        >
          <div className="grid grid-cols-5 items-stretch gap-0.5 max-w-xl mx-auto">
            {MOBILE_NAV_SKELETON_WIDTHS.map((labelWidth, idx) => (
              <div
                key={idx}
                className="min-h-[46px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-1.5"
              >
                <div className="w-[18px] h-[18px] rounded-md skeleton-shimmer shrink-0" />
                <div className={`${labelWidth} h-2.5 rounded-full skeleton-shimmer`} />
              </div>
            ))}
          </div>
        </nav>
      </>
    );
  }

  return (
    <>
      {/* Desktop Bottom Status Bar */}
      <footer className="no-print hidden lg:flex shrink-0 h-9 px-4 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400 z-40 select-none">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onToggleLeftSidebar}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-foxit-600 dark:hover:text-foxit-400 transition-colors"
            title="Panel Halaman, Font & QR"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span className="font-semibold text-foxit-600 dark:text-foxit-400 whitespace-nowrap">{activeToolLabel}</span>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <span className="text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">{wordCount} kata</span>
          {qrCount > 0 && (
            <>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <button
                type="button"
                onClick={onOpenQrPanel}
                className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:underline font-semibold tabular-nums whitespace-nowrap"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>{qrCount} QR</span>
              </button>
            </>
          )}
          <span className="hidden xl:inline text-slate-300 dark:text-slate-700">|</span>
          <nav aria-label="Tautan informasi" className="hidden xl:inline-flex items-center gap-2 text-[10.5px] text-slate-400 dark:text-slate-500">
            {(
              [
                ['about', 'Tentang'],
                ['faq', 'FAQ'],
                ['tos', 'TOS'],
                ['privacy', 'Privasi'],
                ['contact', 'Kontak'],
                ['disclaimer', 'Disclaimer'],
              ] as Array<[InfoPageKey, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onOpenInfoPage(key)}
                className="hover:text-foxit-600 dark:hover:text-foxit-400 hover:underline transition-colors whitespace-nowrap"
              >
                {label}
              </button>
            ))}
          </nav>
        </div>

        {/* Center: Page Navigator */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onGoToPage(currentPage - 1)}
            disabled={currentPage <= 1}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
            title="Halaman Sebelumnya"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <div className="flex items-center gap-1 tabular-nums">
            <span>Hal.</span>
            <input
              type="number"
              min={1}
              max={totalPages}
              value={currentPage}
              onChange={(e) => onGoToPage(parseInt(e.target.value, 10))}
              className="w-11 text-center py-0.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-foxit-500"
            />
            <span>
              / <strong className="font-mono text-slate-800 dark:text-slate-200">{totalPages}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => onGoToPage(currentPage + 1)}
            disabled={currentPage >= totalPages}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
            title="Halaman Berikutnya"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right: Fit & Zoom Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onFitWidth}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 font-medium whitespace-nowrap"
            title="Fit Width"
          >
            <MoveHorizontal className="w-3.5 h-3.5" />
            <span>Fit Width</span>
          </button>
          <button
            type="button"
            onClick={onFitPage}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 font-medium whitespace-nowrap"
            title="Fit Page"
          >
            <Maximize className="w-3.5 h-3.5" />
            <span>Fit Page</span>
          </button>
          <span className="text-slate-300 dark:text-slate-700 mx-0.5">|</span>
          <button
            type="button"
            onClick={() => onChangeZoom(-10)}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Perkecil"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <input
            type="range"
            min={30}
            max={350}
            step={5}
            value={zoom}
            onChange={(e) => onSetZoom(parseInt(e.target.value, 10))}
            className="w-24 accent-foxit-500 cursor-pointer"
          />
          <button
            type="button"
            onClick={() => onChangeZoom(10)}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Perbesar"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <span className="w-10 text-right font-mono font-bold tabular-nums text-slate-700 dark:text-slate-200">
            {zoom}%
          </span>
        </div>
      </footer>

      {/* Smartphone & Tablet Responsive Bottom Navigation Bar (< lg) */}
      <nav
        aria-label="Navigasi Cepat"
        className="no-print lg:hidden shrink-0 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 z-40 select-none pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] px-1.5"
      >
        <div className="grid grid-cols-5 items-stretch gap-0.5 max-w-xl mx-auto">
          <button
            type="button"
            onClick={onToggleLeftSidebar}
            className="min-h-[46px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-1 text-slate-600 dark:text-slate-300 active:bg-slate-100 dark:active:bg-slate-800 hover:text-foxit-600 dark:hover:text-foxit-400 transition-colors"
          >
            <LayoutGrid className="w-[18px] h-[18px] shrink-0" />
            <span className="text-[10px] leading-none font-semibold whitespace-nowrap truncate max-w-full tabular-nums">
              {totalPages > 1 ? `Hal ${currentPage}/${totalPages}` : 'Halaman'}
            </span>
          </button>

          <button
            type="button"
            onClick={onSelectEditTool}
            className={`min-h-[46px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTool === 'edit'
                ? 'text-foxit-600 dark:text-foxit-400 bg-foxit-500/12'
                : 'text-slate-600 dark:text-slate-300 active:bg-slate-100 dark:active:bg-slate-800 hover:text-foxit-600'
            }`}
          >
            <FileEdit className="w-[18px] h-[18px] shrink-0" />
            <span className="text-[10px] leading-none font-semibold whitespace-nowrap truncate max-w-full">
              Edit Teks
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenTextExtractor}
            className="min-h-[46px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-1 text-slate-700 dark:text-slate-200 active:bg-slate-100 dark:active:bg-slate-800 hover:text-foxit-600 dark:hover:text-foxit-400 transition-colors"
          >
            <FileSearch className="w-[18px] h-[18px] shrink-0 text-foxit-500" />
            <span className="text-[10px] leading-none font-semibold whitespace-nowrap truncate max-w-full">
              Ekstrak
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenQrPanel}
            className="min-h-[46px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-1 text-slate-600 dark:text-slate-300 active:bg-slate-100 dark:active:bg-slate-800 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
          >
            <QrCode className={`w-[18px] h-[18px] shrink-0 ${qrCount > 0 ? 'text-emerald-600 dark:text-emerald-400' : ''}`} />
            <span className="text-[10px] leading-none font-semibold whitespace-nowrap truncate max-w-full tabular-nums">
              {qrCount > 0 ? `QR (${qrCount})` : 'QR Code'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleRightSidebar}
            className="min-h-[46px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-1 text-slate-600 dark:text-slate-300 active:bg-slate-100 dark:active:bg-slate-800 hover:text-foxit-600 dark:hover:text-foxit-400 transition-colors"
          >
            <SlidersHorizontal className="w-[18px] h-[18px] shrink-0" />
            <span className="text-[10px] leading-none font-semibold whitespace-nowrap truncate max-w-full">
              Properti
            </span>
          </button>
        </div>
      </nav>
    </>
  );
};
