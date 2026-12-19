import React from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  CloudUpload,
  Columns2,
  Copy,
  Crop,
  Download,
  Droplet,
  Eraser,
  FileClock,
  FileEdit,
  FilePlus2,
  FileSearch,
  FolderOpen,
  Hand,
  Hash,
  HelpCircle,
  Highlighter,
  ImagePlus,
  Layers,
  Lock,
  Maximize,
  Minimize2,
  Minus,
  Moon,
  MousePointer2,
  MoveHorizontal,
  PanelLeft,
  PanelRight,
  PenTool,
  Pencil,
  Percent,
  Printer,
  QrCode,
  Redo2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Rows3,
  Save,
  ScanLine,
  Scissors,
  Search,
  Share2,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  SquareSlash,
  Stamp,
  StickyNote,
  Sun,
  Trash2,
  Type,
  Undo2,
  Unlock,
} from 'lucide-react';
import type { InfoPageKey } from '../types/account';
import type { RibbonTab, ShapeKind, StampLabel, ToolType } from '../types/pdf';

interface RibbonBarProps {
  activeRibbon: RibbonTab;
  activeTool: ToolType;
  activeStamp: StampLabel;
  activeShape: ShapeKind;
  hasWatermark: boolean;
  hasSecurityActive: boolean;
  hasPageFilter?: boolean;
  compareMode: boolean;
  isFontLocked: boolean;
  hasImportedPdfBlocks: boolean;
  qrCount: number;
  showQrOverlays: boolean;
  zoom: number;
  viewMode: 'continuous' | 'single';
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  darkMode: boolean;
  canUndo: boolean;
  canRedo: boolean;
  saveStatusText: string;
  cloudSessionStatus?: 'idle' | 'saving' | 'saved' | 'error';
  cloudSaveStatus?: 'idle' | 'saving' | 'saved' | 'error';
  cloudAutoSaveActive?: boolean;
  isLoading?: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSwitchRibbon: (tab: RibbonTab) => void;
  onSetTool: (tool: ToolType) => void;
  onSelectStamp: (stamp: StampLabel) => void;
  onOpenCustomStamp: () => void;
  onSelectShape: (shape: ShapeKind) => void;
  onImportPdf: () => void;
  onSave: () => void;
  onOpenCloudSession: () => void;
  onOpenCloudSave: () => void;
  onOpenPageFilter: () => void;
  onOpenExportModal: () => void;
  onPrint: () => void;
  onOpenShareModal: () => void;
  onOpenCompressModal: () => void;
  onToggleCompareMode: () => void;
  onToggleGlobalFontLock: () => void;
  onOpenSignature: () => void;
  onScanQrCodes: () => void;
  onOpenQrGenerator: () => void;
  onToggleQrOverlays: () => void;
  onToggleFind: () => void;
  onOpenTextExtractor: () => void;
  onUploadImage: () => void;
  onClearCanvas: () => void;
  onAddPage: () => void;
  onDuplicatePage: () => void;
  onOpenMergeModal: () => void;
  onOpenSplitModal: () => void;
  onRotatePage: (deg: number) => void;
  onMovePage: (dir: number) => void;
  onOpenHeaderFooter: () => void;
  onDeletePage: () => void;
  onOpenWatermark: () => void;
  onOpenSecurityModal: () => void;
  onFitWidth: () => void;
  onFitPage: () => void;
  onSetZoom: (z: number) => void;
  onSetViewMode: (m: 'continuous' | 'single') => void;
  onToggleLeftSidebar: () => void;
  onToggleRightSidebar: () => void;
  onToggleDarkMode: () => void;
  onOpenInfoPage: (page: InfoPageKey) => void;
}

const TABS: Array<{ id: RibbonTab; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'edit', label: 'Edit' },
  { id: 'comment', label: 'Comment' },
  { id: 'organize', label: 'Organize' },
  { id: 'protect', label: 'Protect' },
  { id: 'view', label: 'View' },
];

const SKELETON_TAB_WIDTHS = ['w-16', 'w-12', 'w-20', 'w-20', 'w-16', 'w-14'];
const SKELETON_TOOL_GROUPS: string[][] = [
  ['w-16', 'w-11', 'w-18', 'w-15'],
  ['w-10', 'w-12', 'w-14', 'w-14'],
  ['w-14', 'w-16'],
  ['w-14', 'w-10', 'w-20'],
  ['w-16', 'w-18'],
];

interface RBtnProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
  accent?: boolean;
  emerald?: boolean;
  danger?: boolean;
  extraClassName?: string;
  title?: string;
}

const RibbonBtn: React.FC<RBtnProps> = ({
  icon,
  label,
  onClick,
  active,
  accent,
  emerald,
  danger,
  extraClassName = '',
  title,
}) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    className={`flex items-center sm:flex-col justify-center gap-1.5 sm:gap-1 min-h-[36px] sm:min-w-[62px] px-3 sm:px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition-all duration-200 shrink-0 whitespace-nowrap ${
      active && emerald
        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-500/45'
        : active
          ? 'bg-foxit-500/15 text-foxit-600 dark:text-foxit-400 ring-1 ring-foxit-500/40'
          : accent
            ? 'text-foxit-600 dark:text-foxit-400 bg-foxit-50/70 sm:bg-transparent dark:bg-foxit-500/10 sm:dark:bg-transparent hover:bg-foxit-500/10'
            : emerald
              ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 sm:bg-transparent dark:bg-emerald-500/10 sm:dark:bg-transparent hover:bg-emerald-500/15'
              : danger
                ? 'text-slate-700 dark:text-slate-300 bg-slate-100/70 sm:bg-transparent dark:bg-slate-900/80 sm:dark:bg-transparent hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400'
                : 'text-slate-700 dark:text-slate-300 bg-slate-100/70 sm:bg-transparent dark:bg-slate-900/80 sm:dark:bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800/90'
    } ${extraClassName}`}
  >
    <span className="shrink-0">{icon}</span>
    <span className="leading-none">{label}</span>
  </button>
);

const Divider = () => <div className="h-7 sm:h-9 w-px bg-slate-200 dark:bg-slate-800 mx-0.5 sm:mx-1 shrink-0" />;

export const RibbonBar: React.FC<RibbonBarProps> = (props) => {
  const { activeRibbon, activeTool, activeStamp, activeShape, isLoading = false } = props;

  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Memuat menu tool"
        className="no-print bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 select-none"
      >
        {/* Skeleton Ribbon Tab Row */}
        <div className="flex items-center justify-between gap-2 px-2.5 sm:px-4 py-1.5 bg-slate-50/80 dark:bg-slate-900/80 border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0 flex-1">
            {SKELETON_TAB_WIDTHS.map((widthClass, idx) => (
              <div
                key={idx}
                className={`${widthClass} h-6 rounded-full skeleton-shimmer shrink-0`}
              />
            ))}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="w-7 h-6 rounded-lg skeleton-shimmer shrink-0" />
            <div className="w-7 h-6 rounded-lg skeleton-shimmer shrink-0" />
            <div className="hidden xl:block w-48 h-3.5 rounded-full skeleton-shimmer shrink-0 ml-1" />
          </div>
        </div>

        {/* Skeleton Tool Icons & Tool Names Strip */}
        <div className="px-2.5 sm:px-4 py-2 bg-white dark:bg-slate-950 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {SKELETON_TOOL_GROUPS.map((group, gIdx) => (
            <React.Fragment key={gIdx}>
              {gIdx > 0 && <Divider />}
              {group.map((labelWidth, tIdx) => (
                <div
                  key={`${gIdx}-${tIdx}`}
                  className="flex items-center sm:flex-col justify-center gap-1.5 sm:gap-1.5 min-h-[36px] sm:min-w-[62px] px-3 sm:px-2.5 py-1.5 rounded-xl bg-slate-100/70 sm:bg-transparent dark:bg-slate-900/70 sm:dark:bg-transparent shrink-0"
                >
                  <div className="w-4 h-4 rounded-md skeleton-shimmer shrink-0" />
                  <div className={`${labelWidth} h-2.5 rounded-full skeleton-shimmer`} />
                </div>
              ))}
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="no-print bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 select-none">
      {/* Modern Pill Ribbon Tab Row + Undo/Redo Controls */}
      <div className="flex items-center justify-between gap-2 px-2.5 sm:px-4 py-1.5 bg-slate-50/80 dark:bg-slate-900/80 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0 flex-1">
          {TABS.map((tab) => {
            const isActive = activeRibbon === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => props.onSwitchRibbon(tab.id)}
                className={`px-3.5 py-1 text-xs rounded-full transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'font-bold bg-foxit-500 text-white'
                    : 'font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-slate-200/80 dark:border-slate-800">
          <button
            type="button"
            onClick={props.onUndo}
            disabled={!props.canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold transition-colors disabled:opacity-35 disabled:pointer-events-none"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Undo</span>
          </button>
          <button
            type="button"
            onClick={props.onRedo}
            disabled={!props.canRedo}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold transition-colors disabled:opacity-35 disabled:pointer-events-none"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Redo</span>
          </button>
          <span className="hidden xl:inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap pl-2 border-l border-slate-200/80 dark:border-slate-800">
            {props.cloudSessionStatus === 'saving' || props.cloudSaveStatus === 'saving' ? (
              <span className="w-2 h-2 rounded-full bg-emerald-500 cloud-radar-dot text-emerald-500 shrink-0" />
            ) : props.cloudSessionStatus === 'saved' || props.cloudSaveStatus === 'saved' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 cloud-saved-pop shrink-0" />
            ) : props.cloudAutoSaveActive ? (
              <span
                title="Auto-simpan Sesi Cloud aktif (setiap 2 menit)"
                className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
              />
            ) : null}
            <span>{props.saveStatusText}</span>
          </span>
        </div>
      </div>

      {/* Touch-Friendly Horizontal Scroll Tool Strip */}
      <div className="px-2.5 sm:px-4 py-2 bg-white dark:bg-slate-950 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {activeRibbon === 'home' && (
          <>
            <RibbonBtn
              icon={<FolderOpen className="w-4 h-4" />}
              label="Import PDF"
              onClick={props.onImportPdf}
              accent
            />
            <RibbonBtn
              icon={<Save className="w-4 h-4" />}
              label="Simpan Sesi"
              onClick={props.onSave}
            />
            <RibbonBtn
              icon={
                props.cloudSessionStatus === 'saving' ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : props.cloudSessionStatus === 'saved' ? (
                  <CheckCircle2 className="w-4 h-4 cloud-saved-pop" />
                ) : (
                  <span className="relative inline-flex">
                    <FileClock className="w-4 h-4 cloud-icon-target" />
                    {props.cloudAutoSaveActive && (
                      <span
                        className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-emerald-500 text-emerald-500 ring-2 ring-white dark:ring-slate-950 cloud-radar-dot"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                )
              }
              label={
                props.cloudSessionStatus === 'saving'
                  ? 'Sinkron...'
                  : props.cloudSessionStatus === 'saved'
                    ? 'Tersimpan'
                    : 'Sesi Cloud'
              }
              onClick={props.onOpenCloudSession}
              emerald
              active={props.cloudSessionStatus === 'saving' || props.cloudSessionStatus === 'saved'}
              title={
                props.cloudAutoSaveActive
                  ? 'Sesi Cloud — Auto-simpan aktif setiap 2 menit'
                  : 'Simpan & Lanjutkan Sesi Cloud'
              }
              extraClassName={
                props.cloudSessionStatus === 'saving'
                  ? 'cloud-session-pulse cloud-shimmer-track'
                  : props.cloudSessionStatus === 'saved'
                    ? 'cloud-saved-pop'
                    : 'cloud-hover-lift'
              }
            />
            <RibbonBtn
              icon={
                props.cloudSaveStatus === 'saving' ? (
                  <CloudUpload className="w-4 h-4 cloud-upload-anim" />
                ) : props.cloudSaveStatus === 'saved' ? (
                  <CheckCircle2 className="w-4 h-4 cloud-saved-pop" />
                ) : (
                  <CloudUpload className="w-4 h-4 cloud-icon-target" />
                )
              }
              label={
                props.cloudSaveStatus === 'saving'
                  ? 'Mengunggah...'
                  : props.cloudSaveStatus === 'saved'
                    ? 'Tersimpan'
                    : 'Simpan Cloud'
              }
              onClick={props.onOpenCloudSave}
              accent
              active={props.cloudSaveStatus === 'saving' || props.cloudSaveStatus === 'saved'}
              title="Simpan dokumen PDF ke Cloud Dashboard"
              extraClassName={
                props.cloudSaveStatus === 'saving'
                  ? 'cloud-save-pulse cloud-shimmer-track'
                  : props.cloudSaveStatus === 'saved'
                    ? 'cloud-saved-pop'
                    : 'cloud-hover-lift'
              }
            />
            <RibbonBtn
              icon={<Download className="w-4 h-4" />}
              label="Ekspor"
              onClick={props.onOpenExportModal}
            />
            <RibbonBtn
              icon={<Printer className="w-4 h-4" />}
              label="Cetak"
              onClick={props.onPrint}
            />
            <RibbonBtn
              icon={<Share2 className="w-4 h-4" />}
              label="Bagikan & QR"
              onClick={props.onOpenShareModal}
              accent
            />
            <RibbonBtn
              icon={<Minimize2 className="w-4 h-4" />}
              label="Kompres PDF"
              onClick={props.onOpenCompressModal}
            />
            <RibbonBtn
              icon={<Columns2 className="w-4 h-4" />}
              label="Bandingkan"
              onClick={props.onToggleCompareMode}
              active={props.compareMode}
            />
            <RibbonBtn
              icon={props.isFontLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
              label={props.isFontLocked ? 'Lock Font' : 'Font Bebas'}
              onClick={props.onToggleGlobalFontLock}
              active={props.isFontLocked}
              emerald={props.isFontLocked}
            />
            <Divider />
            <RibbonBtn
              icon={<Hand className="w-4 h-4" />}
              label="Hand"
              onClick={() => props.onSetTool('hand')}
              active={activeTool === 'hand'}
            />
            <RibbonBtn
              icon={<MousePointer2 className="w-4 h-4" />}
              label="Select"
              onClick={() => props.onSetTool('select')}
              active={activeTool === 'select'}
            />
            <RibbonBtn
              icon={<FileEdit className="w-4 h-4" />}
              label="Edit Text"
              onClick={() => props.onSetTool('edit')}
              active={activeTool === 'edit'}
            />
            <RibbonBtn
              icon={<Type className="w-4 h-4" />}
              label="Add Text"
              onClick={() => props.onSetTool('addText')}
              active={activeTool === 'addText'}
            />
            <Divider />
            <RibbonBtn
              icon={<ScanLine className="w-4 h-4" />}
              label={props.qrCount > 0 ? `QR (${props.qrCount})` : 'Scan QR'}
              onClick={props.onScanQrCodes}
              emerald
            />
            <RibbonBtn
              icon={<QrCode className="w-4 h-4" />}
              label="Tambah QR"
              onClick={props.onOpenQrGenerator}
              active={activeTool === 'qrcode'}
            />
            <Divider />
            <RibbonBtn
              icon={<Highlighter className="w-4 h-4" />}
              label="Highlight"
              onClick={() => props.onSetTool('highlight')}
              active={activeTool === 'highlight'}
            />
            <RibbonBtn
              icon={<StickyNote className="w-4 h-4" />}
              label="Note"
              onClick={() => props.onSetTool('note')}
              active={activeTool === 'note'}
            />
            <RibbonBtn
              icon={<PenTool className="w-4 h-4" />}
              label="Tanda Tangan"
              onClick={props.onOpenSignature}
              active={activeTool === 'signature'}
            />
            <Divider />
            <RibbonBtn icon={<Search className="w-4 h-4" />} label="Cari & Ganti" onClick={props.onToggleFind} />
            <RibbonBtn
              icon={<FileSearch className="w-4 h-4" />}
              label="Ekstrak Teks"
              onClick={props.onOpenTextExtractor}
            />
          </>
        )}

        {activeRibbon === 'edit' && (
          <>
            <RibbonBtn
              icon={<FileEdit className="w-4 h-4" />}
              label="Edit Text"
              onClick={() => props.onSetTool('edit')}
              active={activeTool === 'edit'}
            />
            <RibbonBtn
              icon={props.isFontLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
              label={props.isFontLocked ? 'Lock Font' : 'Font Bebas'}
              onClick={props.onToggleGlobalFontLock}
              active={props.isFontLocked}
              emerald={props.isFontLocked}
            />
            <RibbonBtn
              icon={<Type className="w-4 h-4" />}
              label="Add Text Box"
              onClick={() => props.onSetTool('addText')}
              active={activeTool === 'addText'}
            />
            <RibbonBtn icon={<ImagePlus className="w-4 h-4" />} label="Add Image" onClick={props.onUploadImage} />
            <RibbonBtn
              icon={<Crop className="w-4 h-4" />}
              label="Crop Area"
              onClick={() => props.onSetTool('crop')}
              active={activeTool === 'crop'}
            />
            <RibbonBtn
              icon={<SlidersHorizontal className="w-4 h-4" />}
              label="Filter"
              onClick={props.onOpenPageFilter}
              active={Boolean(props.hasPageFilter)}
              emerald={Boolean(props.hasPageFilter)}
            />
            <Divider />
            <RibbonBtn
              icon={<ScanLine className="w-4 h-4" />}
              label="Scan QR"
              onClick={props.onScanQrCodes}
              emerald
            />
            <RibbonBtn
              icon={<QrCode className="w-4 h-4" />}
              label="Tambah QR"
              onClick={props.onOpenQrGenerator}
              active={activeTool === 'qrcode'}
            />
            <RibbonBtn
              icon={<Stamp className="w-4 h-4" />}
              label="Stempel"
              onClick={props.onOpenCustomStamp}
              accent
            />
            <Divider />
            <RibbonBtn icon={<Search className="w-4 h-4" />} label="Cari & Ganti" onClick={props.onToggleFind} />
            <RibbonBtn
              icon={<FileSearch className="w-4 h-4" />}
              label="Ekstrak Teks"
              onClick={props.onOpenTextExtractor}
            />
            <Divider />
            <RibbonBtn icon={<Eraser className="w-4 h-4" />} label="Reset Coretan" onClick={props.onClearCanvas} />
          </>
        )}

        {activeRibbon === 'comment' && (
          <>
            <RibbonBtn
              icon={<Highlighter className="w-4 h-4" />}
              label="Highlight"
              onClick={() => props.onSetTool('highlight')}
              active={activeTool === 'highlight'}
            />
            <RibbonBtn
              icon={<Pencil className="w-4 h-4" />}
              label="Freehand"
              onClick={() => props.onSetTool('draw')}
              active={activeTool === 'draw'}
            />
            <RibbonBtn
              icon={<StickyNote className="w-4 h-4" />}
              label="Sticky Note"
              onClick={() => props.onSetTool('note')}
              active={activeTool === 'note'}
            />
            <Divider />
            <RibbonBtn
              icon={<Square className="w-4 h-4" />}
              label="Persegi"
              onClick={() => props.onSelectShape('rect')}
              active={activeTool === 'shape' && activeShape === 'rect'}
            />
            <RibbonBtn
              icon={<Circle className="w-4 h-4" />}
              label="Lingkaran"
              onClick={() => props.onSelectShape('circle')}
              active={activeTool === 'shape' && activeShape === 'circle'}
            />
            <RibbonBtn
              icon={<ArrowUpRight className="w-4 h-4" />}
              label="Panah"
              onClick={() => props.onSelectShape('arrow')}
              active={activeTool === 'shape' && activeShape === 'arrow'}
            />
            <RibbonBtn
              icon={<Minus className="w-4 h-4" />}
              label="Garis"
              onClick={() => props.onSelectShape('line')}
              active={activeTool === 'shape' && activeShape === 'line'}
            />
            <Divider />
            <RibbonBtn
              icon={<Stamp className="w-4 h-4" />}
              label="Buat Stempel"
              onClick={props.onOpenCustomStamp}
              accent
              title="Buat stempel custom Bulat, Kotak Nama & NIP, Garis Putus-Putus, atau Label"
            />
            <RibbonBtn
              icon={<Stamp className="w-4 h-4" />}
              label="APPROVED"
              onClick={() => props.onSelectStamp('APPROVED')}
              active={activeTool === 'stamp' && activeStamp === 'APPROVED'}
            />
            <RibbonBtn
              icon={<ShieldAlert className="w-4 h-4" />}
              label="CONFIDENTIAL"
              onClick={() => props.onSelectStamp('CONFIDENTIAL')}
              active={activeTool === 'stamp' && activeStamp === 'CONFIDENTIAL'}
            />
            <RibbonBtn
              icon={<FileClock className="w-4 h-4" />}
              label="DRAFT"
              onClick={() => props.onSelectStamp('DRAFT')}
              active={activeTool === 'stamp' && activeStamp === 'DRAFT'}
            />
            <RibbonBtn
              icon={<AlertTriangle className="w-4 h-4" />}
              label="URGENT"
              onClick={() => props.onSelectStamp('URGENT')}
              active={activeTool === 'stamp' && activeStamp === 'URGENT'}
            />
            <RibbonBtn
              icon={<RefreshCw className="w-4 h-4" />}
              label="REVISED"
              onClick={() => props.onSelectStamp('REVISED')}
              active={activeTool === 'stamp' && activeStamp === 'REVISED'}
            />
          </>
        )}

        {activeRibbon === 'organize' && (
          <>
            <RibbonBtn icon={<Layers className="w-4 h-4" />} label="Gabung PDF" onClick={props.onOpenMergeModal} accent />
            <RibbonBtn icon={<Scissors className="w-4 h-4" />} label="Pisah PDF" onClick={props.onOpenSplitModal} />
            <RibbonBtn icon={<Minimize2 className="w-4 h-4" />} label="Kompres PDF" onClick={props.onOpenCompressModal} />
            <RibbonBtn
              icon={<Crop className="w-4 h-4" />}
              label="Crop Area"
              onClick={() => props.onSetTool('crop')}
              active={activeTool === 'crop'}
            />
            <Divider />
            <RibbonBtn icon={<FilePlus2 className="w-4 h-4" />} label="Tambah Hal." onClick={props.onAddPage} />
            <RibbonBtn icon={<Copy className="w-4 h-4" />} label="Duplikat" onClick={props.onDuplicatePage} />
            <Divider />
            <RibbonBtn
              icon={<RotateCcw className="w-4 h-4" />}
              label="Putar Kiri"
              onClick={() => props.onRotatePage(-90)}
            />
            <RibbonBtn
              icon={<RotateCw className="w-4 h-4" />}
              label="Putar Kanan"
              onClick={() => props.onRotatePage(90)}
            />
            <RibbonBtn icon={<ArrowUp className="w-4 h-4" />} label="Geser Naik" onClick={() => props.onMovePage(-1)} />
            <RibbonBtn
              icon={<ArrowDown className="w-4 h-4" />}
              label="Geser Turun"
              onClick={() => props.onMovePage(1)}
            />
            <Divider />
            <RibbonBtn icon={<Hash className="w-4 h-4" />} label="Header/Footer" onClick={props.onOpenHeaderFooter} />
            <RibbonBtn icon={<Trash2 className="w-4 h-4" />} label="Hapus Hal." onClick={props.onDeletePage} danger />
          </>
        )}

        {activeRibbon === 'protect' && (
          <>
            <RibbonBtn
              icon={<PenTool className="w-4 h-4" />}
              label="Tanda Tangan"
              onClick={props.onOpenSignature}
              active={activeTool === 'signature'}
            />
            <RibbonBtn
              icon={<SquareSlash className="w-4 h-4" />}
              label="Redact (Sensor)"
              onClick={() => props.onSetTool('redact')}
              active={activeTool === 'redact'}
            />
            <Divider />
            <RibbonBtn
              icon={<Droplet className="w-4 h-4" />}
              label="Watermark"
              onClick={props.onOpenWatermark}
              active={props.hasWatermark}
            />
            <RibbonBtn
              icon={<Lock className="w-4 h-4" />}
              label="Keamanan & Meta"
              onClick={props.onOpenSecurityModal}
              active={props.hasSecurityActive}
            />
          </>
        )}

        {activeRibbon === 'view' && (
          <>
            <RibbonBtn
              icon={<Columns2 className="w-4 h-4" />}
              label="Bandingkan"
              onClick={props.onToggleCompareMode}
              active={props.compareMode}
            />
            <Divider />
            <RibbonBtn icon={<MoveHorizontal className="w-4 h-4" />} label="Fit Width" onClick={props.onFitWidth} />
            <RibbonBtn icon={<Maximize className="w-4 h-4" />} label="Fit Page" onClick={props.onFitPage} />
            <RibbonBtn
              icon={<Percent className="w-4 h-4" />}
              label="Zoom 100%"
              onClick={() => props.onSetZoom(100)}
              active={props.zoom === 100}
            />
            <Divider />
            <RibbonBtn
              icon={<QrCode className="w-4 h-4" />}
              label="Bingkai QR"
              onClick={props.onToggleQrOverlays}
              active={props.showQrOverlays}
            />
            <RibbonBtn
              icon={<Rows3 className="w-4 h-4" />}
              label="Continuous"
              onClick={() => props.onSetViewMode('continuous')}
              active={props.viewMode === 'continuous'}
            />
            <RibbonBtn
              icon={<Square className="w-4 h-4" />}
              label="Single Page"
              onClick={() => props.onSetViewMode('single')}
              active={props.viewMode === 'single'}
            />
            <Divider />
            <RibbonBtn
              icon={<PanelLeft className="w-4 h-4" />}
              label="Panel Kiri"
              onClick={props.onToggleLeftSidebar}
              active={props.leftSidebarOpen}
            />
            <RibbonBtn
              icon={<PanelRight className="w-4 h-4" />}
              label="Properti"
              onClick={props.onToggleRightSidebar}
              active={props.rightSidebarOpen}
            />
            <RibbonBtn
              icon={props.darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              label={props.darkMode ? 'Light' : 'Dark'}
              onClick={props.onToggleDarkMode}
              active={props.darkMode}
            />
            <Divider />
            <RibbonBtn
              icon={<HelpCircle className="w-4 h-4" />}
              label="FAQ & Info"
              onClick={() => props.onOpenInfoPage('faq')}
            />
          </>
        )}
      </div>
    </div>
  );
};
