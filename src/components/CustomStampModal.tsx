import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Circle,
  List,
  Minus,
  Square,
  Stamp,
  Trash2,
  X,
} from 'lucide-react';
import type { CustomStampConfig, CustomStampStyle, SavedCustomStamp } from '../types/pdf';
import {
  DEFAULT_CUSTOM_STAMP_BASE,
  renderCustomStampDataUrl,
  STAMP_INK_COLORS,
  STAMP_QUICK_PRESETS,
  summarizeCustomStampTitle,
} from '../utils/customStampRenderer';

interface CustomStampModalProps {
  open: boolean;
  editingConfig: CustomStampConfig | null;
  savedStamps: SavedCustomStamp[];
  onClose: () => void;
  onApply: (config: CustomStampConfig, rendered: { dataUrl: string; aspectRatio: number }) => void;
  onSavePreset: (config: CustomStampConfig, previewUrl: string, title: string) => void;
  onDeletePreset: (id: string) => void;
}

const STYLE_OPTIONS: Array<{
  id: CustomStampStyle;
  label: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'box', label: 'Kotak', desc: 'Bingkai SHONA & NIP', icon: Square },
  { id: 'line', label: 'Garis', desc: 'SHONA / ---- / NIP', icon: Minus },
  { id: 'round', label: 'Bulat', desc: 'Instansi & Dinas', icon: Circle },
  { id: 'labeled', label: 'Label', desc: 'NAMA : / NIP :', icon: List },
];

export const CustomStampModal: React.FC<CustomStampModalProps> = ({
  open,
  editingConfig,
  savedStamps,
  onClose,
  onApply,
  onSavePreset,
  onDeletePreset,
}) => {
  const [config, setConfig] = useState<CustomStampConfig>({ ...DEFAULT_CUSTOM_STAMP_BASE });
  const [justSavedId, setJustSavedId] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfig(editingConfig ? { ...editingConfig } : { ...DEFAULT_CUSTOM_STAMP_BASE });
    setJustSavedId(false);
  }, [open, editingConfig]);

  const rendered = useMemo(() => {
    if (!open) return null;
    return renderCustomStampDataUrl(config);
  }, [open, config]);

  if (!open || !rendered) return null;

  const update = (patch: Partial<CustomStampConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const isEditingExisting = Boolean(editingConfig);

  const handleSaveToLibrary = () => {
    const title = summarizeCustomStampTitle(config);
    onSavePreset({ ...config }, rendered.dataUrl, title);
    setJustSavedId(true);
    window.setTimeout(() => setJustSavedId(false), 1600);
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-stamp-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-3xl max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
              <Stamp className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <h2
                id="custom-stamp-modal-title"
                className="text-sm font-bold text-slate-900 dark:text-white truncate"
              >
                {isEditingExisting ? 'Edit Stempel' : 'Buat Stempel Custom'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Model Bulat Instansi, Kotak Nama &amp; NIP, Garis Putus-Putus, atau Label
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal stempel"
            className="w-8 h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5 text-xs">
          {/* Left Column: Live Preview + Saved Stamps */}
          <div className="md:col-span-5 space-y-3.5">
            {/* Realistic Cream Paper Preview */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-[#F7F4EC] p-4 min-h-[190px] flex flex-col items-center justify-center relative overflow-hidden shadow-inner">
              <span className="absolute top-2.5 left-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Pratinjau Stempel
              </span>
              <img
                src={rendered.dataUrl}
                alt="Pratinjau stempel"
                className="max-h-[185px] max-w-full object-contain select-none"
                style={{ mixBlendMode: 'multiply' }}
              />
            </div>

            {/* Quick Example Templates */}
            <div className="space-y-1.5">
              <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Contoh Cepat
              </span>
              <div className="flex flex-wrap gap-1.5">
                {STAMP_QUICK_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => update(preset.patch)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-violet-400 dark:hover:border-violet-500 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Saved Custom Stamps Library */}
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Stempel Tersimpan ({savedStamps.length})
                </span>
                <button
                  type="button"
                  onClick={handleSaveToLibrary}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-600 dark:text-violet-400 hover:underline"
                >
                  {justSavedId ? <Check className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                  <span>{justSavedId ? 'Tersimpan!' : 'Simpan Favorit'}</span>
                </button>
              </div>

              {savedStamps.length === 0 ? (
                <p className="text-[11px] text-slate-400 dark:text-slate-500 italic py-1">
                  Simpan stempel yang sering dipakai agar bisa digunakan lagi kapan saja.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-0.5">
                  {savedStamps.map((saved) => (
                    <div
                      key={saved.id}
                      className="group relative rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F4EC] p-2 hover:border-violet-500 transition-colors cursor-pointer"
                      onClick={() => setConfig({ ...saved.config })}
                      title={`Gunakan "${saved.title}"`}
                    >
                      <img
                        src={saved.previewUrl}
                        alt={saved.title}
                        className="w-full h-11 object-contain"
                        style={{ mixBlendMode: 'multiply' }}
                      />
                      <p className="text-[10px] font-semibold text-slate-700 truncate text-center mt-1">
                        {saved.title}
                      </p>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeletePreset(saved.id);
                        }}
                        title="Hapus dari favorit"
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-red-500 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Model Picker & Editable Fields */}
          <div className="md:col-span-7 space-y-3.5">
            {/* Style Selector */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Model Stempel
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {STYLE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = config.style === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        const patch: Partial<CustomStampConfig> = { style: opt.id };
                        if (opt.id === 'round') {
                          patch.doubleBorder = true;
                          patch.color = config.color === '#2B246E' ? '#522682' : config.color;
                        } else if (opt.id === 'box') {
                          patch.showDivider = true;
                          patch.dividerStyle = 'solid';
                          patch.color = config.color === '#522682' ? '#2B246E' : config.color;
                        } else if (opt.id === 'line') {
                          patch.showDivider = true;
                          patch.dividerStyle = 'dashed';
                        } else if (opt.id === 'labeled') {
                          patch.showDivider = false;
                        }
                        update(patch);
                      }}
                      className={`p-2 rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-violet-500 bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold text-[11px]">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{opt.label}</span>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Editable Text Fields */}
            {config.style === 'round' ? (
              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Teks Lengkung Atas
                  </label>
                  <input
                    type="text"
                    value={config.topArcText}
                    onChange={(e) => update({ topArcText: e.target.value })}
                    placeholder="PEMERINTAH KABUPATEN NUSANTARA"
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/35 focus:border-violet-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Teks Tengah Baris 1
                    </label>
                    <input
                      type="text"
                      value={config.centerLine1}
                      onChange={(e) => update({ centerLine1: e.target.value })}
                      placeholder="SEKRETARIAT"
                      className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/35 focus:border-violet-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Teks Tengah Baris 2
                    </label>
                    <input
                      type="text"
                      value={config.centerLine2}
                      onChange={(e) => update({ centerLine2: e.target.value })}
                      placeholder="KABUPATEN"
                      className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/35 focus:border-violet-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Teks Lengkung Bawah
                  </label>
                  <input
                    type="text"
                    value={config.bottomArcText}
                    onChange={(e) => update({ bottomArcText: e.target.value })}
                    placeholder="DINAS ADMINISTRASI DAN KEPEGAWAIAN"
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/35 focus:border-violet-500"
                  />
                </div>
                <div className="flex flex-wrap gap-3 pt-0.5">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={config.showStars}
                      onChange={(e) => update({ showStars: e.target.checked })}
                      className="accent-violet-600 rounded"
                    />
                    <span>Bintang Kiri &amp; Kanan (★)</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={config.doubleBorder}
                      onChange={(e) => update({ doubleBorder: e.target.checked })}
                      className="accent-violet-600 rounded"
                    />
                    <span>Ring Luar Ganda</span>
                  </label>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {config.style === 'labeled' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                        Label Baris 1
                      </label>
                      <input
                        type="text"
                        value={config.namePrefix}
                        onChange={(e) => update({ namePrefix: e.target.value })}
                        placeholder="NAMA :"
                        className="w-full h-8 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:outline-none focus:border-violet-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                        Label Baris 2
                      </label>
                      <input
                        type="text"
                        value={config.idPrefix}
                        onChange={(e) => update({ idPrefix: e.target.value })}
                        placeholder="NIP  :"
                        className="w-full h-8 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:outline-none focus:border-violet-500"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Nama / Teks Atas
                  </label>
                  <input
                    type="text"
                    value={config.primaryText}
                    onChange={(e) => update({ primaryText: e.target.value })}
                    placeholder="SHONA"
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500/35 focus:border-violet-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Nomor / NIP / Teks Bawah
                  </label>
                  <input
                    type="text"
                    value={config.secondaryText}
                    onChange={(e) => update({ secondaryText: e.target.value })}
                    placeholder="NIP. 1234567890"
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-violet-500/35 focus:border-violet-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-0.5">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={config.showDivider}
                      onChange={(e) => update({ showDivider: e.target.checked })}
                      className="accent-violet-600 rounded"
                    />
                    <span>Garis Pemisah</span>
                  </label>

                  {config.showDivider && (
                    <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px]">
                      <button
                        type="button"
                        onClick={() => update({ dividerStyle: 'dashed' })}
                        className={`px-2 py-1 rounded-md font-semibold ${
                          config.dividerStyle === 'dashed'
                            ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-xs'
                            : 'text-slate-500'
                        }`}
                      >
                        Putus-putus (----)
                      </button>
                      <button
                        type="button"
                        onClick={() => update({ dividerStyle: 'solid' })}
                        className={`px-2 py-1 rounded-md font-semibold ${
                          config.dividerStyle === 'solid'
                            ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-xs'
                            : 'text-slate-500'
                        }`}
                      >
                        Lurus (——)
                      </button>
                    </div>
                  )}

                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={config.uppercase}
                      onChange={(e) => update({ uppercase: e.target.checked })}
                      className="accent-violet-600 rounded"
                    />
                    <span>HURUF KAPITAL</span>
                  </label>

                  {config.style === 'box' && (
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={config.doubleBorder}
                        onChange={(e) => update({ doubleBorder: e.target.checked })}
                        className="accent-violet-600 rounded"
                      />
                      <span>Bingkai Ganda</span>
                    </label>
                  )}
                </div>
              </div>
            )}

            {/* Ink Color Picker */}
            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Warna Tinta Stempel
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {STAMP_INK_COLORS.map((swatch) => {
                  const active = config.color.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      title={swatch.label}
                      onClick={() => update({ color: swatch.hex })}
                      className={`w-7 h-7 rounded-full border-2 flex items-center justify-center transition-transform ${
                        active ? 'scale-110 border-slate-900 dark:border-white' : 'border-white dark:border-slate-800 shadow-xs'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-white" />}
                    </button>
                  );
                })}
                <label
                  title="Pilih warna tinta bebas"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer text-[11px] font-mono text-slate-600 dark:text-slate-300"
                >
                  <input
                    type="color"
                    value={config.color}
                    onChange={(e) => update({ color: e.target.value })}
                    className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span>{config.color.toUpperCase()}</span>
                </label>
              </div>
            </div>

            {/* Opacity, Rotation & Ink Texture */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Kepekatan Tinta</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {Math.round(config.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.45}
                  max={1}
                  step={0.05}
                  value={config.opacity}
                  onChange={(e) => update({ opacity: parseFloat(e.target.value) })}
                  className="w-full accent-violet-600"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Kemiringan</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {config.rotation > 0 ? `+${config.rotation}°` : `${config.rotation}°`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-20}
                  max={20}
                  step={1}
                  value={config.rotation}
                  onChange={(e) => update({ rotation: parseInt(e.target.value, 10) })}
                  className="w-full accent-violet-600"
                />
              </label>
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={config.distress}
                onChange={(e) => update({ distress: e.target.checked })}
                className="accent-violet-600 rounded"
              />
              <span>Tekstur Tinta Cap Asli (sedikit berserat seperti cap basah)</span>
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Tip: Setelah ditempel, klik ganda atau tekan ikon pensil pada stempel untuk mengedit ulang.
          </p>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() =>
                onApply(
                  { ...config },
                  { dataUrl: rendered.dataUrl, aspectRatio: rendered.aspectRatio }
                )
              }
              className="h-9 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
            >
              <Stamp className="w-3.5 h-3.5" />
              <span>{isEditingExisting ? 'Perbarui Stempel' : 'Tempel ke PDF'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
