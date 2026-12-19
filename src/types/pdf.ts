export type ToolType =
  | 'hand'
  | 'select'
  | 'edit'
  | 'addText'
  | 'highlight'
  | 'draw'
  | 'redact'
  | 'note'
  | 'stamp'
  | 'shape'
  | 'signature'
  | 'qrcode'
  | 'crop';

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ExportFormat = 'pdf' | 'png' | 'jpg';

export type ExportQuality = 'high' | 'balanced' | 'compact';

export interface ExportOptions {
  fileName: string;
  format: ExportFormat;
  quality: ExportQuality;
  pageScope: 'all' | 'current' | 'custom';
  customRange: string;
  currentPageIndex: number;
  applySecurityAndMetadata: boolean;
}

export interface PdfMetadataConfig {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  stripMetadata: boolean;
}

export interface PdfSecurityConfig {
  enabled: boolean;
  userPassword: string;
  ownerPassword: string;
  allowPrint: boolean;
  allowCopy: boolean;
  allowModify: boolean;
}

export type RibbonTab = 'home' | 'edit' | 'comment' | 'organize' | 'protect' | 'view';

export type LeftSidebarTab = 'thumbnails' | 'fonts' | 'qrcodes' | 'bookmarks' | 'comments';

export type ShapeKind = 'rect' | 'circle' | 'arrow' | 'line';

export type StampLabel = 'APPROVED' | 'CONFIDENTIAL' | 'DRAFT' | 'URGENT' | 'REVISED';

export type CustomStampStyle = 'line' | 'box' | 'round' | 'labeled';

export interface CustomStampConfig {
  style: CustomStampStyle;
  color: string;
  opacity: number; // 0.45..1
  rotation: number; // -25..25 deg
  distress: boolean;
  doubleBorder: boolean;
  // Round (Model Bulat - Instansi)
  topArcText: string;
  bottomArcText: string;
  centerLine1: string;
  centerLine2: string;
  showStars: boolean;
  // Name & NIP (Model Garis / Kotak / Label)
  primaryText: string;
  secondaryText: string;
  namePrefix: string;
  idPrefix: string;
  showDivider: boolean;
  dividerStyle: 'solid' | 'dashed';
  uppercase: boolean;
}

export interface SavedCustomStamp {
  id: string;
  title: string;
  config: CustomStampConfig;
  previewUrl: string;
  createdAt: number;
}

export type EraseMode = 'auto' | 'inpaint' | 'none';

export type FontMatchType = 'embedded' | 'metric';

export type QrKind = 'url' | 'email' | 'phone' | 'wifi' | 'vcard' | 'text';

export interface DetectedQrCode {
  id: string;
  pageIndex: number;
  /** Exact bounding box in logical page pixels */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Current QR payload */
  data: string;
  /** Original decoded QR payload from PDF */
  origData: string;
  kind: QrKind;
  /** Whether the user replaced/edited the QR code */
  edited: boolean;
  /** High-res PNG data URL of replacement QR code */
  replacementDataUrl?: string | null;
}

export interface DetectedFontInfo {
  /** Internal PDF.js font key (e.g. g_d0_f1) */
  pdfFontId: string;
  /** Verified PDF.js embedded @font-face loadedName (even for subset fonts when Unicode pixels match 100%) */
  embeddedFontName?: string;
  /** Raw PostScript / TrueType name from PDF commonObjs */
  rawName: string;
  /** Clean human-readable name (e.g. "Arial Bold", "Calibri", "Times New Roman") */
  displayName: string;
  /** CSS font-family stack used for rendering & editing */
  cssFontFamily: string;
  /** Exact metric-compatible fallback family without embedded loadedName */
  fallbackFontFamily: string;
  /** Whether the embedded PDF @font-face passed Unicode pixel verification */
  matchType: FontMatchType;
  /** Disable browser faux-bold/italic synthesis when using embedded glyphs */
  noSynthesis?: boolean;
  /** Pixel-calibrated CSS font-weight (100-900) */
  fontWeight: string;
  /** CSS font-style ('normal' | 'italic') */
  fontStyle: 'normal' | 'italic';
  /** Visual cap-height calibration multiplier derived from original PDF pixels */
  sizeMultiplier: number;
  /** Separate cap-height multiplier for the full-charset fallback twin (never discarded when embedded passes) */
  fallbackSizeMultiplier: number;
  /** Fine vertical baseline correction (ratio of fontSize) for primary rendering */
  topOffsetRatio: number;
  /** Separate fine vertical baseline correction (ratio of origFontSize) for the fallback twin */
  fallbackTopOffsetRatio: number;
  /** Calibrated horizontal scale ratio for the fallback twin relative to embedded/PDF width */
  fallbackScaleX: number;
  /** Calibrated CSS font-weight specifically for the fallback twin */
  fallbackFontWeight: string;
  /** Optional subtle stroke width ratio (0 = none) for exact stroke-weight fidelity */
  strokeWeightRatio: number;
  /** Typographic ascent ratio from PDF font metrics */
  ascent: number;
  /** Font category */
  category: 'sans-serif' | 'serif' | 'monospace';
  /** Number of text blocks using this font across the document */
  blockCount: number;
}

export interface PdfTextBlock {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  /** Exact tight ink-measured erase bounding box (logical px) — never cuts into neighboring lines */
  eraseX: number;
  eraseY: number;
  eraseW: number;
  eraseH: number;
  /** Baseline Y in logical page coordinates */
  baselineY: number;
  origBaselineY: number;
  /** Exact per-block horizontal ink alignment correction in logical px */
  inkOffsetX?: number;
  /** Exact per-block vertical baseline correction in logical px (measured against this block's own PDF ink) */
  baselineOffsetPx?: number;
  /** Fine calibrated baseline vertical shift (ratio of origFontSize) fallback for legacy blocks */
  baselineOffsetRatio?: number;
  /** Separate calibrated size multiplier for non-subset fallback characters */
  fallbackSizeMultiplier?: number;
  /** Exact per-block vertical baseline correction in logical px for non-subset fallback characters */
  fallbackBaselineOffsetPx?: number;
  /** Separate calibrated vertical baseline shift (ratio of origFontSize) for non-subset fallback characters */
  fallbackBaselineOffsetRatio?: number;
  /** Separate calibrated horizontal scale for non-subset fallback characters */
  fallbackScaleX?: number;
  /** Separate calibrated CSS font-weight for non-subset fallback characters */
  fallbackFontWeight?: string;
  /** Subpixel accurate calibrated font size in logical px */
  fontSize: number;
  origFontSize: number;
  /** Calibrated horizontal scale factor to match original PDF width 1:1 */
  scaleX: number;
  origScaleX: number;
  /** Rotation angle in radians (usually 0) */
  angle: number;
  /** Active CSS font family */
  fontFamily: string;
  /** Original auto-detected CSS font family */
  origFontFamily: string;
  /** Verified embedded PDF @font-face loadedName (if available & pixel-verified) */
  embeddedFontName?: string;
  /** Calibrated full-charset metric fallback font stack */
  fallbackFontFamily?: string;
  /** PDF.js internal font ID */
  pdfFontId: string;
  /** Human-readable detected PDF font name */
  detectedFontName: string;
  /** Whether embedded PDF font or pixel-calibrated metric twin is active */
  fontMatchType: FontMatchType;
  /** Prevent faux-bold on embedded PDF fonts */
  noSynthesis?: boolean;
  /** Lock font to original PDF typeface by default */
  fontLocked: boolean;
  fontWeight: string;
  origFontWeight: string;
  fontStyle: 'normal' | 'italic';
  origFontStyle: 'normal' | 'italic';
  /** Optional subtle stroke matching for intermediate/synthetic PDF bold */
  strokeWeightRatio?: number;
  textDecoration: string;
  textAlign: 'left' | 'center' | 'right';
  letterSpacing: number;
  /** Calibrated extra inter-word space in logical px (preserves wide PDF group gaps without stretching digits) */
  wordSpacing?: number;
  origWordSpacing?: number;
  /** Independent calibrated extra inter-word space for non-subset fallback channel */
  fallbackWordSpacing?: number;
  text: string;
  origText: string;
  edited: boolean;
  deleted: boolean;
  eraseMode: EraseMode;
  color: string;
  origColor: string;
}

export interface OverlayItem {
  id: string;
  type: 'text' | 'note' | 'stamp' | 'image' | 'shape';
  x: number;
  y: number;
  width?: number;
  height?: number;
  text?: string;
  color?: string;
  fontSize?: number;
  fontFamily?: string;
  label?: StampLabel;
  stampConfig?: CustomStampConfig;
  src?: string;
  shape?: ShapeKind;
  strokeWidth?: number;
  open?: boolean;
}

export type PageFilterPreset =
  | 'none'
  | 'document'
  | 'bright_color'
  | 'color_correct'
  | 'denoise'
  | 'vivid'
  | 'photo_doc'
  | 'enhanced'
  | 'lighten'
  | 'bw'
  | 'ink'
  | 'grayscale'
  | 'warm'
  | 'cool';

export interface PageFilterConfig {
  preset: PageFilterPreset;
  brightness: number; // -40..40
  contrast: number; // -40..40
  saturation: number; // -100..100
  sharpness: number; // 0..100
  denoise?: number; // 0..100
}

export interface PdfPage {
  id: string;
  isImportedPdf: boolean;
  width: number;
  height: number;
  rotation: number;
  html: string;
  bgImage: string | null;
  textBlocks: PdfTextBlock[];
  qrCodes: DetectedQrCode[];
  overlays: OverlayItem[];
  canvasData: string | null;
  pageFilter?: PageFilterConfig;
}

export interface WatermarkConfig {
  text: string;
  size: number;
  rotation: number;
  opacity: number;
  color: string;
}

export interface HeaderFooterConfig {
  header: string;
  footer: string;
  showPageNum: boolean;
}

export interface PdfDocument {
  id: string;
  name: string;
  cloudFileId?: string;
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  metadata: PdfMetadataConfig;
  security: PdfSecurityConfig;
  detectedFonts: DetectedFontInfo[];
  pages: PdfPage[];
}

export interface ToolProps {
  fontFamily: string;
  fontSize: number;
  textColor: string;
  bgHighlight: string;
  strokeColor: string;
  strokeWidth: number;
  highlightColor: string;
  opacity: number;
}

export interface ToastItem {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
}

export interface ProgressState {
  visible: boolean;
  title: string;
  subtitle: string;
  percent: number;
  status: string;
}
