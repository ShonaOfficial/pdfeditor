import React from 'react';
import { Check, Layers, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { PageFilterConfig } from '../types/pdf';
import {
  DEFAULT_PAGE_FILTER,
  isDefaultPageFilter,
  normalizePageFilter,
  PAGE_FILTER_OPTIONS,
} from '../utils/pageFilters';

interface PageFilterModalProps {
  open: boolean;
  pageNumber: number;
  totalPages: number;
  filter: PageFilterConfig | undefined;
  onChangeCurrent: (next: PageFilterConfig) => void;
  onApplyToAll: (next: PageFilterConfig) => void;
  onClose: () => void;
}

export const PageFilterModal: React.FC<PageFilterModalProps> = ({
  open,
  pageNumber,
  totalPages,
  filter,
  onChangeCurrent,
  onApplyToAll,
  onClose,
}) => {
  if (!open) return null;

  const current = normalizePageFilter(filter);
  const isDefault = isDefaultPageFilter(current);

  const update = (patch: Partial<PageFilterConfig>) => {
    onChangeCurrent({ ...current, ...patch });
  };

  return (
    <div
      className="no-print fixed inset-x-0 bottom-0 sm:inset-x-auto sm:bottom-auto sm:top-[116px] sm:right-4 z-40 pointer-events-auto"
      role="dialog"
      aria-label="Filter Halaman Dokumen"
    >
      <div className="w-full sm:w-[320px] max-h-[70dvh] sm:max-h-[calc(100dvh-140px)] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden cloud-modal-panel">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-foxit-500/12 text-foxit-600 dark:text-foxit-400 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                Filter Halaman {pageNumber}
              </h3>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                Pratinjau langsung · tersimpan saat ekspor PDF
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel filter"
            className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 space-y-3.5 overflow-y-auto text-xs">
          {/* Preset Grid */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700 dark:text-slate-200 text-[11px]">
                Preset Filter
              </span>
              {!isDefault && (
                <button
                  type="button"
                  onClick={() => onChangeCurrent({ ...DEFAULT_PAGE_FILTER })}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 hover:text-foxit-600 dark:hover:text-foxit-400"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {PAGE_FILTER_OPTIONS.map((opt) => {
                const active = current.preset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.desc}
                    onClick={() => update({ preset: opt.id })}
                    className={`p-2 rounded-xl border text-left transition-all ${
                      active
                        ? 'border-foxit-500 bg-foxit-50/80 dark:bg-foxit-500/15 ring-1 ring-foxit-500/30'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span
                        className="w-5 h-5 rounded-md border border-slate-300/80 dark:border-slate-600 shadow-inner shrink-0"
                        style={{ background: opt.swatch }}
                      />
                      {active && <Check className="w-3 h-3 text-foxit-600 dark:text-foxit-400 shrink-0" />}
                    </div>
                    <p
                      className={`text-[10px] font-bold leading-tight truncate ${
                        active
                          ? 'text-foxit-700 dark:text-foxit-300'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fine Sliders */}
          <div className="space-y-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-800">
            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Kecerahan</span>
                <span className="font-mono tabular-nums text-slate-500">
                  {current.brightness > 0 ? `+${current.brightness}` : current.brightness}
                </span>
              </div>
              <input
                type="range"
                min={-40}
                max={40}
                step={2}
                value={current.brightness}
                onChange={(e) => update({ brightness: parseInt(e.target.value, 10) })}
                className="w-full accent-foxit-500"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Kontras</span>
                <span className="font-mono tabular-nums text-slate-500">
                  {current.contrast > 0 ? `+${current.contrast}` : current.contrast}
                </span>
              </div>
              <input
                type="range"
                min={-40}
                max={40}
                step={2}
                value={current.contrast}
                onChange={(e) => update({ contrast: parseInt(e.target.value, 10) })}
                className="w-full accent-foxit-500"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Saturasi Warna</span>
                <span className="font-mono tabular-nums text-slate-500">
                  {current.saturation > 0 ? `+${current.saturation}%` : `${current.saturation}%`}
                </span>
              </div>
              <input
                type="range"
                min={-100}
                max={100}
                step={5}
                value={current.saturation}
                onChange={(e) => update({ saturation: parseInt(e.target.value, 10) })}
                className="w-full accent-foxit-500"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Ketajaman Teks (Ekspor)
                </span>
                <span className="font-mono tabular-nums text-slate-500">{current.sharpness}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={current.sharpness}
                onChange={(e) => update({ sharpness: parseInt(e.target.value, 10) })}
                className="w-full accent-foxit-500"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Hapus Noise (Ekspor)
                </span>
                <span className="font-mono tabular-nums text-slate-500">{current.denoise ?? 0}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={current.denoise ?? 0}
                onChange={(e) => update({ denoise: parseInt(e.target.value, 10) })}
                className="w-full accent-foxit-500"
              />
            </label>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-3.5 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 flex items-center justify-between gap-2 shrink-0">
          {totalPages > 1 ? (
            <button
              type="button"
              onClick={() => onApplyToAll(current)}
              className="flex-1 h-8 px-2.5 rounded-lg border border-foxit-200 dark:border-foxit-500/35 bg-foxit-50/80 dark:bg-foxit-500/15 text-foxit-700 dark:text-foxit-300 hover:bg-foxit-100 dark:hover:bg-foxit-500/25 text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>Terapkan ke Semua ({totalPages})</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isDefault}
              onClick={() => onChangeCurrent({ ...DEFAULT_PAGE_FILTER })}
              className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold disabled:opacity-40"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3.5 rounded-lg bg-foxit-500 hover:bg-foxit-600 text-white text-[11px] font-semibold shrink-0"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
