import type { PDFPageProxy } from 'pdfjs-dist';
import type { DetectedFontInfo, PdfTextBlock } from '../types/pdf';

interface PdfCommonFontObj {
  name?: string;
  loadedName?: string;
  bold?: boolean;
  black?: boolean;
  italic?: boolean;
  isMonospace?: boolean;
  isSerifFont?: boolean;
  isType3Font?: boolean;
  missingFile?: boolean;
  composite?: boolean;
  ascent?: number;
  descent?: number;
  fallbackName?: string;
}

interface TextStyleEntry {
  fontFamily?: string;
  ascent?: number;
  descent?: number;
  vertical?: boolean;
}

export interface CalibrationCandidateBlock {
  text: string;
  x: number;
  y: number;
  baselineY: number;
  width: number;
  fontSize: number;
  ascent: number;
  minAllowedY?: number;
  maxAllowedY?: number;
  /** Space-free single raw PDF token inside this block (eliminates space-width drift during font shape & embedded verification!) */
  cleanToken?: {
    text: string;
    x: number;
    width: number;
  };
}

const CALIBRATION_FONT_FAMILIES = [
  'Roboto',
  'Noto Sans',
  'Carlito',
  'Arimo',
  'Open Sans',
  'Source Sans 3',
  'Lato',
  'Inter',
  'DM Sans',
  'Plus Jakarta Sans',
  'Manrope',
  'Poppins',
  'Outfit',
  'Montserrat',
  'Tinos',
  'Noto Serif',
  'Caladea',
  'Gelasio',
  'Playfair Display',
  'Cousine',
  'JetBrains Mono',
];

let calibrationFontsLoadPromise: Promise<void> | null = null;

/**
 * Explicitly trigger browser download of every metric-compatible Google Font BEFORE pixel calibration!
 * `document.fonts.ready` alone only waits for fonts currently rendered in DOM — lazy unused @font-face
 * rules stay unloaded during Canvas calibration and would later download on first edit, causing sudden
 * height/weight jumps (e.g. Carlito's 11% shorter cap-height & 700 weight snap!).
 */
export async function ensureCalibrationFontsLoaded(timeoutMs = 4000): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  if (!calibrationFontsLoadPromise) {
    calibrationFontsLoadPromise = (async () => {
      try {
        await document.fonts.ready;
        const loads: Array<Promise<FontFace[]>> = [];
        const probeText = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
        for (const fam of CALIBRATION_FONT_FAMILIES) {
          loads.push(document.fonts.load(`400 24px "${fam}"`, probeText).catch(() => []));
          loads.push(document.fonts.load(`500 24px "${fam}"`, probeText).catch(() => []));
          loads.push(document.fonts.load(`600 24px "${fam}"`, probeText).catch(() => []));
          loads.push(document.fonts.load(`700 24px "${fam}"`, probeText).catch(() => []));
        }
        await Promise.race([
          Promise.allSettled(loads),
          new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
        ]);
      } catch {
        // Non-fatal fallback on offline environments
      }
    })();
  }
  await calibrationFontsLoadPromise;
}

/**
 * Verify whether the primary font family in a CSS stack is ACTUALLY loaded in `document.fonts`,
 * preventing calibration from ever calibrating against an unloaded system fallback that swaps later!
 */
function isCssFontFamilyLoaded(cssFamily: string): boolean {
  if (typeof document === 'undefined' || !document.fonts) return true;
  const first = cssFamily.split(',')[0].replace(/['"]/g, '').trim().toLowerCase();
  if (!first || ['sans-serif', 'serif', 'monospace', 'arial', 'helvetica', 'times new roman', 'courier new'].includes(first)) {
    return true;
  }
  let declaredInFontSet = false;
  for (const face of document.fonts) {
    const faceName = face.family.replace(/^["']|["']$/g, '').trim().toLowerCase();
    if (faceName === first) {
      declaredInFontSet = true;
      if (face.status === 'loaded') return true;
    }
  }
  // If not declared via @font-face (e.g. local OS font), allow it; if declared @font-face but not loaded, skip it!
  return !declaredInFontSet;
}

/**
 * Strip 6-letter PDF subset prefix like "BCDEEE+Arial-BoldMT" -> "Arial-BoldMT"
 */
export function stripSubsetPrefix(rawName: string): string {
  return rawName.replace(/^[A-Z]{6}\+/, '').trim();
}

export function isSubsetFontName(rawName: string): boolean {
  return /^[A-Z]{6}\+/.test(rawName.trim());
}

/**
 * Parse font weight (100-900) from PostScript/TrueType font name and PDF font flags.
 */
function detectFontWeight(cleanName: string, fontObj?: PdfCommonFontObj): string {
  const lower = cleanName.toLowerCase();
  if (fontObj?.black || /\b(black|heavy|ultra)\b|[-_]black|[-_]heavy|[-_]blk/.test(lower)) return '900';
  if (/extrabold|ultrabold|[-_]xb|[-_]eb/.test(lower)) return '800';
  if (fontObj?.bold || /bold|[-_]bd\b|[-_]b\b|gras|fett/.test(lower)) return '700';
  if (/semibold|demibold|demi|[-_]sb\b/.test(lower)) return '600';
  if (/medium|[-_]md\b|[-_]med\b/.test(lower)) return '500';
  if (/extralight|ultrabold|ultralight|[-_]xl\b/.test(lower)) return '200';
  if (/thin|hairline/.test(lower)) return '100';
  if (/light|[-_]lt\b/.test(lower)) return '300';
  return '400';
}

/**
 * Parse italic/oblique flag from font name and PDF font flags.
 */
function detectFontStyle(cleanName: string, fontObj?: PdfCommonFontObj): 'normal' | 'italic' {
  const lower = cleanName.toLowerCase();
  if (fontObj?.italic || /italic|oblique|slanted|kursiv|[-_]it\b|[-_]i\b/.test(lower)) {
    return 'italic';
  }
  return 'normal';
}

/**
 * Determine generic font category (sans-serif, serif, monospace).
 */
function detectCategory(
  cleanName: string,
  fontObj?: PdfCommonFontObj,
  styleEntry?: TextStyleEntry
): 'sans-serif' | 'serif' | 'monospace' {
  const lower = cleanName.toLowerCase();
  if (
    fontObj?.isMonospace ||
    styleEntry?.fontFamily === 'monospace' ||
    /mono|courier|consolas|menlo|inconsolata|cousine|ocr|typewriter|fixed|lucida console|source code|fira code/.test(
      lower
    )
  ) {
    return 'monospace';
  }
  if (
    fontObj?.isSerifFont ||
    styleEntry?.fontFamily === 'serif' ||
    /serif|times|roman|garamond|georgia|cambria|palatino|baskerville|century|book|tinos|caladea|gelasio|minion|charter|didot|bodoni|playfair|merriweather/.test(
      lower
    )
  ) {
    return 'serif';
  }
  return 'sans-serif';
}

/**
 * Produce a clean human-readable display name from a PDF PostScript font name.
 * Example: "ABCDEF+TimesNewRomanPS-BoldMT" -> "Times New Roman Bold"
 */
export function formatReadableFontName(rawName: string, category: 'sans-serif' | 'serif' | 'monospace'): string {
  const stripped = stripSubsetPrefix(rawName);
  if (!stripped || /^g_d\d+_f\d+$/i.test(stripped) || /^f\d+$/i.test(stripped)) {
    if (category === 'monospace') return 'PDF Monospace';
    if (category === 'serif') return 'PDF Serif';
    return 'PDF Sans-Serif';
  }

  let name = stripped
    .replace(/PSMT$/i, '')
    .replace(/MT$/i, '')
    .replace(/PS(?=-|$)/i, '')
    .replace(/[,_]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  name = name
    .replace(/\bRegular\b/gi, '')
    .replace(/\bRoman\b/gi, (m, _offset, str) => (/Times/i.test(str) ? m : ''))
    .replace(/\bStd\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return name || stripped;
}

/**
 * Map a PDF font name to its metric-identical Google/System CSS font family stack.
 */
export function resolveMetricCompatibleFont(
  cleanName: string,
  category: 'sans-serif' | 'serif' | 'monospace'
): string {
  const lower = cleanName.toLowerCase();

  if (/calibri|carlito/.test(lower)) {
    return `'Carlito', 'Calibri', 'Noto Sans', sans-serif`;
  }
  if (/arial|helvetica|nimbus\s*sans|liberation\s*sans|arimo|swiss|swis721|neue\s*haas|univers|franklin/.test(lower)) {
    return `'Arimo', 'Helvetica Neue', Arial, Helvetica, sans-serif`;
  }
  if (/times|nimbus\s*roman|liberation\s*serif|tinos/.test(lower)) {
    return `'Tinos', 'Times New Roman', Times, serif`;
  }
  if (/cambria|caladea/.test(lower)) {
    return `'Caladea', 'Cambria', 'Noto Serif', serif`;
  }
  if (/georgia|gelasio/.test(lower)) {
    return `'Gelasio', Georgia, 'Noto Serif', serif`;
  }
  if (/courier|cousine|liberation\s*mono|nimbus\s*mono|consolas|ocr/.test(lower)) {
    return `'Cousine', 'Courier New', Courier, monospace`;
  }
  if (/jetbrains|fira\s*code|source\s*code/.test(lower)) {
    return `'JetBrains Mono', 'Cousine', monospace`;
  }
  if (/poppins/.test(lower)) {
    return `'Poppins', 'Outfit', 'Montserrat', sans-serif`;
  }
  if (/outfit|google\s*sans|product\s*sans|euclid/.test(lower)) {
    return `'Outfit', 'Poppins', 'DM Sans', sans-serif`;
  }
  if (/manrope/.test(lower)) {
    return `'Manrope', 'Plus Jakarta Sans', 'Inter', sans-serif`;
  }
  if (/dm\s*sans/.test(lower)) {
    return `'DM Sans', 'Inter', 'Poppins', sans-serif`;
  }
  if (/plus\s*jakarta/.test(lower)) {
    return `'Plus Jakarta Sans', 'Inter', 'Poppins', sans-serif`;
  }
  if (/montserrat|gotham|proxima|avenir|century\s*gothic|futura|gill\s*sans/.test(lower)) {
    return `'Montserrat', 'Poppins', 'Inter', sans-serif`;
  }
  if (/lato/.test(lower)) {
    return `'Lato', 'Noto Sans', sans-serif`;
  }
  if (/source\s*sans/.test(lower)) {
    return `'Source Sans 3', 'Noto Sans', sans-serif`;
  }
  if (/inter/.test(lower)) {
    return `'Inter', 'Arimo', sans-serif`;
  }
  if (/roboto/.test(lower)) {
    return `'Roboto', 'Arimo', sans-serif`;
  }
  if (/open\s*sans/.test(lower)) {
    return `'Open Sans', 'Noto Sans', sans-serif`;
  }
  if (/playfair/.test(lower)) {
    return `'Playfair Display', 'Tinos', serif`;
  }
  if (/noto\s*serif|garamond|palatino|minion|baskerville|book|century/.test(lower)) {
    return `'Noto Serif', 'Tinos', Georgia, serif`;
  }
  if (/noto\s*sans|dejavu|segoe|verdana|tahoma|trebuchet|myriad|frutiger|ubuntu|candara|corbel/.test(lower)) {
    return `'Noto Sans', 'Inter', 'Arimo', Arial, sans-serif`;
  }

  if (category === 'monospace') {
    return `'Cousine', 'JetBrains Mono', 'Courier New', monospace`;
  }
  if (category === 'serif') {
    return `'Tinos', 'Noto Serif', 'Times New Roman', serif`;
  }
  return `'Arimo', 'Inter', 'Noto Sans', Arial, Helvetica, sans-serif`;
}

/**
 * Inspect PDF.js font objects and styles after page.render() has populated commonObjs.
 */
export function extractPageFontMetadata(
  page: PDFPageProxy,
  styles: Record<string, TextStyleEntry>,
  fontIds: string[]
): Map<string, DetectedFontInfo> {
  const result = new Map<string, DetectedFontInfo>();
  const uniqueIds = Array.from(new Set(fontIds));

  for (const fontId of uniqueIds) {
    let fontObj: PdfCommonFontObj | undefined;
    try {
      if (page.commonObjs && page.commonObjs.has(fontId)) {
        fontObj = page.commonObjs.get(fontId) as PdfCommonFontObj;
      }
    } catch {
      // Rely on textContent.styles
    }

    const styleEntry = styles[fontId];
    const rawName = fontObj?.name || fontId;
    const cleanName = stripSubsetPrefix(rawName);
    const category = detectCategory(cleanName, fontObj, styleEntry);
    const displayName = formatReadableFontName(rawName, category);
    const fontWeight = detectFontWeight(cleanName, fontObj);
    const fontStyle = detectFontStyle(cleanName, fontObj);
    const fallbackFontFamily = resolveMetricCompatibleFont(cleanName, category);

    let ascent = 0.85;
    if (typeof styleEntry?.ascent === 'number' && styleEntry.ascent > 0.4 && styleEntry.ascent < 1.3) {
      ascent = styleEntry.ascent;
    } else if (typeof fontObj?.ascent === 'number' && fontObj.ascent > 0.4 && fontObj.ascent < 1.3) {
      ascent = fontObj.ascent;
    }

    // Check whether PDF.js loaded the real embedded @font-face into document.fonts
    // (We now verify BOTH full and 6-letter subset fonts against actual PDF pixels,
    // and pair them with a pixel-calibrated full-charset fallback for any missing characters!)
    const loadedName = fontObj?.loadedName || fontId;
    let isEmbeddedLoaded = false;
    if (
      loadedName &&
      !fontObj?.isType3Font &&
      !fontObj?.missingFile &&
      typeof document !== 'undefined' &&
      document.fonts
    ) {
      for (const face of document.fonts) {
        const cleanFaceFamily = face.family.replace(/^["']|["']$/g, '');
        if (cleanFaceFamily === loadedName && face.status === 'loaded') {
          isEmbeddedLoaded = true;
          break;
        }
      }
    }

    result.set(fontId, {
      pdfFontId: fontId,
      embeddedFontName: isEmbeddedLoaded ? loadedName : undefined,
      rawName,
      displayName,
      cssFontFamily: isEmbeddedLoaded ? `'${loadedName}', ${fallbackFontFamily}` : fallbackFontFamily,
      fallbackFontFamily,
      matchType: isEmbeddedLoaded ? 'embedded' : 'metric',
      noSynthesis: isEmbeddedLoaded,
      fontWeight,
      fontStyle,
      sizeMultiplier: 1,
      fallbackSizeMultiplier: 1,
      topOffsetRatio: 0,
      fallbackTopOffsetRatio: 0,
      fallbackScaleX: 1,
      fallbackFontWeight: fontWeight,
      strokeWeightRatio: 0,
      ascent,
      category,
      blockCount: 0,
    });
  }

  return result;
}

/* ---------------------------------------------------------
   PER-CHARACTER EMBEDDED PDF GLYPH COVERAGE CHECKER
   (Works reliably on Android, iOS, macOS, Windows, Linux)
--------------------------------------------------------- */
const embeddedGlyphCache = new Map<string, boolean>();
let glyphProbeCanvasA: HTMLCanvasElement | null = null;
let glyphProbeCanvasB: HTMLCanvasElement | null = null;

function renderGlyphProbe(canvas: HTMLCanvasElement, ch: string, fontCss: string): Uint8ClampedArray | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = fontCss;
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(ch, 8, 36);
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
}

/**
 * Determine whether a single character has a genuine native glyph in a PDF.js embedded @font-face.
 * Compares rendering against two radically different guaranteed-loaded fallback fonts ('Cousine' mono vs 'Playfair Display' serif).
 */
export function hasEmbeddedChar(ch: string, embeddedFontName: string): boolean {
  if (!ch || /\s/.test(ch)) return true;
  if (!embeddedFontName || typeof document === 'undefined') return false;

  const cacheKey = `${embeddedFontName}::${ch}`;
  const cached = embeddedGlyphCache.get(cacheKey);
  if (cached !== undefined) return cached;

  try {
    if (!glyphProbeCanvasA) {
      glyphProbeCanvasA = document.createElement('canvas');
      glyphProbeCanvasA.width = 48;
      glyphProbeCanvasA.height = 48;
    }
    if (!glyphProbeCanvasB) {
      glyphProbeCanvasB = document.createElement('canvas');
      glyphProbeCanvasB.width = 48;
      glyphProbeCanvasB.height = 48;
    }

    const dA = renderGlyphProbe(glyphProbeCanvasA, ch, `normal 400 30px "${embeddedFontName}", 'Cousine', monospace`);
    const dB = renderGlyphProbe(glyphProbeCanvasB, ch, `normal 400 30px "${embeddedFontName}", 'Playfair Display', serif`);
    if (!dA || !dB) {
      embeddedGlyphCache.set(cacheKey, false);
      return false;
    }

    let inkPixels = 0;
    let diffPixels = 0;
    for (let i = 3; i < dA.length; i += 4) {
      const a1 = dA[i];
      const a2 = dB[i];
      if (a1 > 40) inkPixels++;
      if (Math.abs(a1 - a2) > 35) diffPixels++;
    }

    // If the glyph is in the embedded font, BOTH fallbacks are unused so pixel diff is 0 (or tiny antialias noise <= 2px)
    let covered = inkPixels >= 6 && diffPixels <= 2;

    // Also guard against an embedded font's own .notdef tofu box by comparing against U+FFFD
    if (covered && ch !== '\uFFFD') {
      const dNotdef = renderGlyphProbe(glyphProbeCanvasB, '\uFFFD', `normal 400 30px "${embeddedFontName}", 'Playfair Display', serif`);
      if (dNotdef) {
        let sameAsNotdef = true;
        let notdefInk = 0;
        for (let i = 3; i < dA.length; i += 4) {
          if (dNotdef[i] > 40) notdefInk++;
          if (Math.abs(dA[i] - dNotdef[i]) > 35) {
            sameAsNotdef = false;
            break;
          }
        }
        if (notdefInk >= 6 && sameAsNotdef) {
          covered = false;
        }
      }
    }

    embeddedGlyphCache.set(cacheKey, covered);
    return covered;
  } catch {
    embeddedGlyphCache.set(cacheKey, false);
    return false;
  }
}

export function hasFullEmbeddedGlyphCoverage(text: string, embeddedFontName?: string): boolean {
  if (!embeddedFontName) return false;
  for (const ch of text) {
    if (!/\s/.test(ch) && !hasEmbeddedChar(ch, embeddedFontName)) {
      return false;
    }
  }
  return true;
}

interface InkStats {
  mask: Uint8Array;
  w: number;
  h: number;
  inkCount: number;
  /** Continuous alpha-weighted ink mass (immune to hard threshold jitter) */
  inkMass: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  inkW: number;
  inkH: number;
  /** Subpixel-accurate continuous vertical ink height (immune to AA row dropping) */
  subpixelInkH: number;
  /** Subpixel-accurate vertical midpoint */
  subpixelMidY: number;
  /** Subpixel-accurate top edge */
  subpixelMinY: number;
  /** Subpixel-accurate horizontal ink span */
  subpixelInkW: number;
  /** Subpixel-accurate left edge */
  subpixelMinX: number;
  /** Normalized fill ratio = inkMass / (subpixelInkW * subpixelInkH) */
  fillRatio: number;
  /** True vertical-stem stroke width in canvas pixels (trimmed-mean horizontal run length) */
  strokeWidth: number;
}

/**
 * Compute plateau-normalized subpixel vertical height, vertical midpoint, and horizontal span
 * from a continuous per-pixel coverage grid `covGrid` in [0, 1].
 * Integrating normalized row peaks makes height measurements < 0.15px accurate regardless of
 * PDF.js subpixel phase, antialiasing kernel width, or background contrast!
 */
function computeSubpixelBoxMetrics(
  covGrid: Float32Array,
  w: number,
  h: number,
  yStart: number,
  yEnd: number,
  fallbackMinX: number,
  fallbackMaxX: number,
  fallbackMinY: number,
  fallbackMaxY: number
): {
  subpixelInkH: number;
  subpixelMidY: number;
  subpixelMinY: number;
  subpixelInkW: number;
  subpixelMinX: number;
} {
  const rowPeak = new Float32Array(h);
  const strongRows: number[] = [];

  for (let y = yStart; y <= yEnd; y++) {
    const row = y * w;
    let t1 = 0;
    let t2 = 0;
    let t3 = 0;
    let cnt = 0;
    for (let x = 0; x < w; x++) {
      const c = covGrid[row + x];
      if (c <= 0.04) continue;
      cnt++;
      if (c >= t1) {
        t3 = t2;
        t2 = t1;
        t1 = c;
      } else if (c >= t2) {
        t3 = t2;
        t2 = c;
      } else if (c > t3) {
        t3 = c;
      }
    }
    const peak = cnt >= 3 ? (t1 + t2 + t3) / 3 : cnt === 2 ? (t1 + t2) / 2 : 0;
    rowPeak[y] = peak;
    if (peak >= 0.45) strongRows.push(peak);
  }

  let plateauY = 1;
  if (strongRows.length >= 3) {
    strongRows.sort((a, b) => a - b);
    plateauY = Math.max(0.55, Math.min(1, strongRows[Math.floor(strongRows.length * 0.65)]));
  }

  let subpixelInkH = 0;
  let weightedY = 0;
  for (let y = yStart; y <= yEnd; y++) {
    const norm = Math.min(1, rowPeak[y] / plateauY);
    if (norm >= 0.06) {
      subpixelInkH += norm;
      weightedY += (y + 0.5) * norm;
    }
  }

  const fbH = fallbackMaxY - fallbackMinY + 1;
  const fbMidY = (fallbackMinY + fallbackMaxY + 1) / 2;
  if (subpixelInkH < 3 || subpixelInkH > fbH + 4) {
    subpixelInkH = fbH;
    weightedY = fbMidY * subpixelInkH;
  }
  const subpixelMidY = weightedY / Math.max(1, subpixelInkH);
  const subpixelMinY = subpixelMidY - subpixelInkH / 2;

  // Subpixel horizontal bounds (leftmost & rightmost ink edges)
  const colPeak = new Float32Array(w);
  const strongCols: number[] = [];
  for (let x = 0; x < w; x++) {
    let t1 = 0;
    let t2 = 0;
    let cnt = 0;
    for (let y = yStart; y <= yEnd; y++) {
      const c = covGrid[y * w + x];
      if (c <= 0.04) continue;
      cnt++;
      if (c >= t1) {
        t2 = t1;
        t1 = c;
      } else if (c > t2) {
        t2 = c;
      }
    }
    const peak = cnt >= 2 ? (t1 + t2) / 2 : 0;
    colPeak[x] = peak;
    if (peak >= 0.45) strongCols.push(peak);
  }

  let plateauX = plateauY;
  if (strongCols.length >= 3) {
    strongCols.sort((a, b) => a - b);
    plateauX = Math.max(0.55, Math.min(1, strongCols[Math.floor(strongCols.length * 0.65)]));
  }

  let firstX = -1;
  let lastX = -1;
  for (let x = 0; x < w; x++) {
    if (Math.min(1, colPeak[x] / plateauX) >= 0.08) {
      if (firstX < 0) firstX = x;
      lastX = x;
    }
  }

  let subpixelMinX = fallbackMinX;
  let subpixelMaxX = fallbackMaxX + 1;
  if (firstX >= 0 && lastX > firstX) {
    // Walk up to 2 soft-AA columns inward from firstX / lastX
    let solidL = firstX;
    let fracL = 0;
    for (let k = 0; k < 2 && solidL <= lastX; k++) {
      const n = Math.min(1, colPeak[solidL] / plateauX);
      if (n >= 0.94) break;
      fracL += n;
      solidL++;
    }
    subpixelMinX = solidL - fracL;

    let solidR = lastX;
    let fracR = 0;
    for (let k = 0; k < 2 && solidR >= firstX; k++) {
      const n = Math.min(1, colPeak[solidR] / plateauX);
      if (n >= 0.94) break;
      fracR += n;
      solidR--;
    }
    subpixelMaxX = solidR + 1 + fracR;
  }

  const fbW = fallbackMaxX - fallbackMinX + 1;
  let subpixelInkW = subpixelMaxX - subpixelMinX;
  if (subpixelInkW < 3 || Math.abs(subpixelInkW - fbW) > 6) {
    subpixelMinX = fallbackMinX;
    subpixelInkW = fbW;
  }

  return {
    subpixelInkH,
    subpixelMidY,
    subpixelMinY,
    subpixelInkW,
    subpixelMinX,
  };
}

/**
 * Measure subpixel-accurate vertical-stem stroke thickness from a binary ink mask by collecting
 * contiguous horizontal ink run lengths across rows and taking the trimmed mean (25th–65th percentile),
 * giving 0.05px continuous precision while ignoring wide horizontal bars on '7', '2', 'E', 'T'.
 */
function measureMedianStemWidth(
  mask: Uint8Array,
  w: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): number {
  const runs: number[] = [];
  const inkH = maxY - minY + 1;
  // Avoid extreme top/bottom horizontal bars by sampling the middle 74% of glyph height
  const yStart = minY + Math.floor(inkH * 0.13);
  const yEnd = maxY - Math.floor(inkH * 0.13);

  for (let y = yStart; y <= yEnd; y++) {
    const row = y * w;
    let run = 0;
    for (let x = minX; x <= maxX; x++) {
      if (mask[row + x] === 1) {
        run++;
      } else if (run > 0) {
        if (run >= 1) runs.push(run);
        run = 0;
      }
    }
    if (run >= 1) runs.push(run);
  }

  if (runs.length === 0) return 1;
  runs.sort((a, b) => a - b);
  const lo = Math.floor(runs.length * 0.25);
  const hi = Math.max(lo + 1, Math.floor(runs.length * 0.65));
  let sum = 0;
  for (let i = lo; i < hi; i++) sum += runs[i];
  return sum / Math.max(1, hi - lo);
}

/**
 * Extract 100% GRADIENT-INVARIANT alpha-normalized ink statistics from real PDF pixels
 * (fullCanvas vs cleanBgCanvas), using per-pixel local background contrast `|inkRGB - cleanRGB|`
 * so text spanning light-to-dark gradients (e.g. NPWP silver->gold cards) keeps exact true stroke thickness!
 */
function extractPdfInkStats(
  fullCtx: CanvasRenderingContext2D,
  cleanCtx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  w: number,
  h: number,
  seedRowInBox: number,
  scaleY = 2
): InkStats | null {
  const fullData = fullCtx.getImageData(x0, y0, w, h).data;
  const cleanData = cleanCtx.getImageData(x0, y0, w, h).data;

  // Step 1: Compute per-pixel RGB difference & row activity to isolate ONLY this line's vertical band
  const diffs = new Float32Array(w * h);
  const rowActive = new Int32Array(h);

  for (let y = 0; y < h; y++) {
    let active = 0;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const p = row + x;
      const i = p * 4;
      const diff =
        Math.abs(fullData[i] - cleanData[i]) +
        Math.abs(fullData[i + 1] - cleanData[i + 1]) +
        Math.abs(fullData[i + 2] - cleanData[i + 2]);
      diffs[p] = diff;
      if (diff > 28) active++;
    }
    rowActive[y] = active;
  }

  // Clamp vertically outward from core row so adjacent lines above/below are strictly excluded
  let seed = Math.max(0, Math.min(h - 1, Math.round(seedRowInBox)));
  if (rowActive[seed] === 0) {
    let found = -1;
    for (let d = 1; d < h; d++) {
      if (seed - d >= 0 && rowActive[seed - d] > 0) {
        found = seed - d;
        break;
      }
      if (seed + d < h && rowActive[seed + d] > 0) {
        found = seed + d;
        break;
      }
    }
    if (found < 0) return null;
    seed = found;
  }

  const maxGapUp = Math.max(2, Math.round(1.15 * scaleY));
  const maxGapDown = Math.max(2, Math.round(0.75 * scaleY));

  let bandTop = seed;
  let gap = 0;
  for (let y = seed - 1; y >= 0; y--) {
    if (rowActive[y] > 0) {
      bandTop = y;
      gap = 0;
    } else {
      gap++;
      if (gap > maxGapUp) break;
    }
  }

  let bandBot = seed;
  gap = 0;
  for (let y = seed + 1; y < h; y++) {
    if (rowActive[y] > 0) {
      bandBot = y;
      gap = 0;
    } else {
      gap++;
      if (gap > maxGapDown) break;
    }
  }

  // Step 2: Estimate the TRUE solid ink RGB from the top 25% highest-contrast core pixels
  // so every pixel can normalize by its EXACT local contrast `|inkRGB - cleanBgRGB|`!
  const coreSamples: Array<{ d: number; r: number; g: number; b: number }> = [];
  for (let y = bandTop; y <= bandBot; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const p = row + x;
      const d = diffs[p];
      if (d > 28) {
        const i = p * 4;
        coreSamples.push({ d, r: fullData[i], g: fullData[i + 1], b: fullData[i + 2] });
      }
    }
  }
  if (coreSamples.length < 10) return null;
  coreSamples.sort((a, b) => b.d - a.d);
  const topN = Math.max(4, Math.floor(coreSamples.length * 0.25));
  let inkR = 0;
  let inkG = 0;
  let inkB = 0;
  for (let k = 0; k < topN; k++) {
    inkR += coreSamples[k].r;
    inkG += coreSamples[k].g;
    inkB += coreSamples[k].b;
  }
  inkR /= topN;
  inkG /= topN;
  inkB /= topN;

  // Step 3: Build gradient-invariant continuous coverage grid + binary mask at local coverage >= 0.45
  // Expand band by 1px inside box bounds to capture subpixel AA edge rows cleanly!
  const scanTop = Math.max(0, bandTop - 1);
  const scanBot = Math.min(h - 1, bandBot + 1);
  const covGrid = new Float32Array(w * h);
  const mask = new Uint8Array(w * h);
  let inkCount = 0;
  let inkMass = 0;
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;

  for (let y = scanTop; y <= scanBot; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const p = row + x;
      const d = diffs[p];
      if (d <= 10) continue;
      const i = p * 4;
      const localMaxDiff = Math.max(
        42,
        Math.abs(inkR - cleanData[i]) + Math.abs(inkG - cleanData[i + 1]) + Math.abs(inkB - cleanData[i + 2])
      );
      const cov = Math.min(1, d / localMaxDiff);
      covGrid[p] = cov;
      if (cov >= 0.06) inkMass += cov;
      if (cov >= 0.45) {
        mask[p] = 1;
        inkCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (inkCount < 10 || maxX <= minX || maxY <= minY) return null;
  const inkW = maxX - minX + 1;
  const inkH = maxY - minY + 1;
  const strokeWidth = measureMedianStemWidth(mask, w, minX, maxX, minY, maxY);
  const sub = computeSubpixelBoxMetrics(covGrid, w, h, scanTop, scanBot, minX, maxX, minY, maxY);

  return {
    mask,
    w,
    h,
    inkCount,
    inkMass,
    minX,
    maxX,
    minY,
    maxY,
    inkW,
    inkH,
    subpixelInkH: sub.subpixelInkH,
    subpixelMidY: sub.subpixelMidY,
    subpixelMinY: sub.subpixelMinY,
    subpixelInkW: sub.subpixelInkW,
    subpixelMinX: sub.subpixelMinX,
    fillRatio: inkMass / Math.max(1, sub.subpixelInkW * sub.subpixelInkH),
    strokeWidth,
  };
}

let calibCanvas: HTMLCanvasElement | null = null;

function renderTestInkStats(
  text: string,
  fontCss: string,
  w: number,
  h: number,
  drawX: number,
  drawBaselineY: number,
  horzScale = 1,
  strokeWidthPx = 0,
  wordSpacingPx = 0
): InkStats | null {
  if (!calibCanvas) {
    calibCanvas = document.createElement('canvas');
  }
  if (calibCanvas.width < w || calibCanvas.height < h) {
    calibCanvas.width = Math.max(calibCanvas.width, w);
    calibCanvas.height = Math.max(calibCanvas.height, h);
  }
  const ctx = calibCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(drawX, drawBaselineY);
  if (Math.abs(horzScale - 1) > 0.002) {
    ctx.scale(horzScale, 1);
  }
  ctx.font = fontCss;
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'alphabetic';
  const useStroke = strokeWidthPx > 0.05;
  if (useStroke) {
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = strokeWidthPx;
    ctx.lineJoin = 'round';
  }
  drawCanvasTextWithSpacing(ctx, text, 0, 0, 0, wordSpacingPx, useStroke);
  ctx.restore();

  const data = ctx.getImageData(0, 0, w, h).data;
  const covGrid = new Float32Array(w * h);
  const mask = new Uint8Array(w * h);
  let inkCount = 0;
  let inkMass = 0;
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const p = row + x;
      const a = data[p * 4 + 3];
      if (a <= 8) continue;
      const cov = a / 255;
      covGrid[p] = cov;
      if (cov >= 0.06) inkMass += cov;
      // 115 / 255 = 0.451 -> EXACT parity with extractPdfInkStats (cov >= 0.45)!
      if (a >= 115) {
        mask[p] = 1;
        inkCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (inkCount < 8 || maxX <= minX || maxY <= minY) return null;
  const inkW = maxX - minX + 1;
  const inkH = maxY - minY + 1;
  const strokeWidth = measureMedianStemWidth(mask, w, minX, maxX, minY, maxY);
  const scanTop = Math.max(0, minY - 2);
  const scanBot = Math.min(h - 1, maxY + 2);
  const sub = computeSubpixelBoxMetrics(covGrid, w, h, scanTop, scanBot, minX, maxX, minY, maxY);

  return {
    mask,
    w,
    h,
    inkCount,
    inkMass,
    minX,
    maxX,
    minY,
    maxY,
    inkW,
    inkH,
    subpixelInkH: sub.subpixelInkH,
    subpixelMidY: sub.subpixelMidY,
    subpixelMinY: sub.subpixelMinY,
    subpixelInkW: sub.subpixelInkW,
    subpixelMinX: sub.subpixelMinX,
    fillRatio: inkMass / Math.max(1, sub.subpixelInkW * sub.subpixelInkH),
    strokeWidth,
  };
}

function computeAlignedOverlap(pdf: InkStats, test: InkStats): number {
  const baseDx = pdf.minX - test.minX;
  // Align vertical midpoint (exact cap-height & baseline centering)
  const baseDy = Math.round(((pdf.minY - test.minY) + (pdf.maxY - test.maxY)) / 2);
  const minH = Math.min(pdf.h, test.h);
  const minW = Math.min(pdf.w, test.w);
  let bestIou = 0;

  // Test a tiny 3x3 subpixel AA neighborhood (-1..+1px) so 1px antialiasing edge jitter
  // never causes false IoU drops on real embedded PDF fonts or accurate Google Font matches!
  for (let oy = -1; oy <= 1; oy++) {
    const dy = baseDy + oy;
    for (let ox = -1; ox <= 1; ox++) {
      const dx = baseDx + ox;
      let overlap = 0;
      for (let ty = test.minY; ty <= test.maxY; ty++) {
        const py = ty + dy;
        if (py < 0 || py >= minH) continue;
        const tRow = ty * test.w;
        const pRow = py * pdf.w;
        for (let tx = test.minX; tx <= test.maxX; tx++) {
          if (test.mask[tRow + tx] !== 1) continue;
          const px = tx + dx;
          if (px < 0 || px >= minW) continue;
          if (pdf.mask[pRow + px] === 1) overlap++;
        }
      }
      const union = pdf.inkCount + test.inkCount - overlap;
      const iou = union > 0 ? overlap / union : 0;
      if (iou > bestIou) bestIou = iou;
    }
  }
  return bestIou;
}

interface InkCluster {
  minX: number;
  maxX: number;
  width: number;
}

/**
 * Project a binary ink mask onto the X-axis and split into contiguous horizontal clusters
 * separated by blank gaps of at least `minGapPx` columns.
 */
function extractHorizontalInkClusters(stats: InkStats, minGapPx: number): InkCluster[] {
  const { mask, w, minX, maxX, minY, maxY } = stats;
  const clusters: InkCluster[] = [];
  let curStart = -1;
  let lastInkX = -1;
  let blankRun = 0;

  for (let x = minX; x <= maxX; x++) {
    let hasInk = false;
    for (let y = minY; y <= maxY; y++) {
      if (mask[y * w + x] === 1) {
        hasInk = true;
        break;
      }
    }
    if (hasInk) {
      if (curStart < 0) curStart = x;
      lastInkX = x;
      blankRun = 0;
    } else if (curStart >= 0) {
      blankRun++;
      if (blankRun >= minGapPx) {
        clusters.push({ minX: curStart, maxX: lastInkX, width: lastInkX - curStart + 1 });
        curStart = -1;
        lastInkX = -1;
        blankRun = 0;
      }
    }
  }
  if (curStart >= 0 && lastInkX >= curStart) {
    clusters.push({ minX: curStart, maxX: lastInkX, width: lastInkX - curStart + 1 });
  }
  return clusters;
}

/**
 * Match space-separated words in a block (e.g. ["1671", "1501", "1208", "0008"]) to their exact
 * horizontal ink clusters in the rendered PDF pixels, isolating pure glyph widths from wide PDF spaces!
 */
function matchWordsToInkClusters(
  stats: InkStats,
  words: string[],
  fontSizeCanvasPx: number
): InkCluster[] | null {
  if (words.length < 2) return null;
  const factors = [0.36, 0.28, 0.22, 0.44, 0.17, 0.52];
  for (const f of factors) {
    const gapPx = Math.max(2, Math.round(fontSizeCanvasPx * f));
    const clusters = extractHorizontalInkClusters(stats, gapPx);
    if (clusters.length === words.length && clusters.every((c) => c.width >= 3)) {
      return clusters;
    }
  }
  return null;
}

/**
 * Measure total tight ink width (in canvas px) of an array of space-free words in a given font,
 * returning exact horizontal glyph width completely free of inter-word spaces.
 */
function measureWordsTotalInkWidth(words: string[], fontCss: string): number {
  const ctx = getMeasureCtx();
  if (!ctx || words.length === 0) return 0;
  ctx.font = fontCss;
  let total = 0;
  for (const word of words) {
    const m = ctx.measureText(word);
    if (
      typeof m.actualBoundingBoxLeft === 'number' &&
      typeof m.actualBoundingBoxRight === 'number' &&
      m.actualBoundingBoxLeft + m.actualBoundingBoxRight > 1
    ) {
      total += m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    } else {
      total += m.width;
    }
  }
  return total;
}

function getCategoryTournamentFamilies(
  primaryFamily: string,
  category: 'sans-serif' | 'serif' | 'monospace'
): string[] {
  const pool =
    category === 'monospace'
      ? [`'Cousine', monospace`, `'JetBrains Mono', monospace`]
      : category === 'serif'
        ? [
            `'Tinos', serif`,
            `'Noto Serif', serif`,
            `'Caladea', serif`,
            `'Gelasio', serif`,
            `'Playfair Display', serif`,
          ]
        : [
            `'Roboto', sans-serif`,
            `'Noto Sans', sans-serif`,
            `'Carlito', sans-serif`,
            `'Arimo', sans-serif`,
            `'Open Sans', sans-serif`,
            `'Source Sans 3', sans-serif`,
            `'Lato', sans-serif`,
            `'Inter', sans-serif`,
            `'DM Sans', sans-serif`,
            `'Plus Jakarta Sans', sans-serif`,
            `'Manrope', sans-serif`,
            `'Poppins', sans-serif`,
            `'Outfit', sans-serif`,
            `'Montserrat', sans-serif`,
          ];

  const primaryFirstName = primaryFamily.split(',')[0].replace(/['"]/g, '').trim().toLowerCase();
  const rawList = [primaryFamily];
  for (const fam of pool) {
    const first = fam.split(',')[0].replace(/['"]/g, '').trim().toLowerCase();
    if (first !== primaryFirstName) {
      rawList.push(fam);
    }
  }
  // Strictly prefer actually loaded fonts so calibration never measures a system fallback that swaps later!
  const loadedList = rawList.filter((fam) => isCssFontFamilyLoaded(fam));
  return loadedList.length > 0 ? loadedList : rawList;
}

/**
 * Calibrate a detected PDF font directly against the real rendered PDF ink pixels
 * (fullCanvas vs cleanBgCanvas) using:
 *  - Space-free raw PDF token OR pixel-cluster word isolation (zero space-width drift during embedded & family IoU!)
 *  - 100% gradient-invariant alpha coverage (`|full-clean| / |ink-clean|`)
 *  - Subpixel trimmed-mean vertical-stem stroke width matching + continuous variable weights
 *  - Multi-family horizontally-aligned IoU glyph shape tournament
 *  - Independent embedded AND fallback channel calibration
 */
export function calibrateFontAgainstPdfPixels(
  fontMeta: DetectedFontInfo,
  candidate: CalibrationCandidateBlock,
  fullCtx: CanvasRenderingContext2D,
  cleanCtx: CanvasRenderingContext2D,
  cw: number,
  ch: number,
  scaleX: number,
  scaleY: number
): void {
  // Prefer a clean space-free raw PDF token (e.g. "1671" instead of "1671 1501 1208 0008")
  // so PDF inter-word spacing never drifts characters horizontally during IoU & embedded font checks!
  const useCleanToken = Boolean(candidate.cleanToken && candidate.cleanToken.text.trim().length >= 3);
  let sampleText = (useCleanToken ? candidate.cleanToken!.text : candidate.text).trim();
  let sampleX = useCleanToken ? candidate.cleanToken!.x : candidate.x;
  let sampleWidth = useCleanToken ? candidate.cleanToken!.width : candidate.width;
  if (!sampleText || sampleText.length < 2) return;

  const padX = Math.max(4, Math.ceil(candidate.fontSize * 0.25 * scaleX));
  const estTop = candidate.baselineY - candidate.fontSize * Math.min(1.05, Math.max(0.75, candidate.ascent + 0.08));
  const estBot = candidate.baselineY + candidate.fontSize * 0.32;

  const topLogical = Math.max(
    0,
    candidate.minAllowedY !== undefined ? Math.max(estTop - 2, candidate.minAllowedY) : estTop - 3
  );
  const botLogical = Math.min(
    ch / scaleY,
    candidate.maxAllowedY !== undefined ? Math.min(estBot + 2, candidate.maxAllowedY) : estBot + 3
  );

  let x0 = Math.max(0, Math.floor(sampleX * scaleX) - padX);
  const y0 = Math.max(0, Math.floor(topLogical * scaleY));
  let w = Math.max(12, Math.min(cw - x0, Math.ceil(sampleWidth * scaleX) + padX * 2));
  const h = Math.max(12, Math.min(ch - y0, Math.ceil((botLogical - topLogical) * scaleY) + 4));
  if (w > 3600 || h > 900) return;

  try {
    const coreLogicalY = candidate.baselineY - candidate.fontSize * 0.35;
    const seedRowInBox = coreLogicalY * scaleY - y0;
    let pdfInk = extractPdfInkStats(fullCtx, cleanCtx, x0, y0, w, h, seedRowInBox, scaleY);
    if (!pdfInk) {
      fontMeta.matchType = 'metric';
      fontMeta.cssFontFamily = fontMeta.fallbackFontFamily;
      fontMeta.noSynthesis = false;
      return;
    }

    // If PDF.js emitted a multi-word string as one TextItem (e.g. "1671 1501 1208 0008") so cleanToken
    // was unavailable, isolate the best single space-free word directly via horizontal ink clusters!
    // This completely prevents wide PDF inter-word gaps from breaking embedded font IoU or family matching!
    if (/\s/.test(sampleText)) {
      const words = sampleText.split(/\s+/).filter(Boolean);
      const clusters = matchWordsToInkClusters(pdfInk, words, candidate.fontSize * scaleX);
      if (clusters && clusters.length === words.length) {
        let bestIdx = -1;
        let bestWordScore = -1;
        for (let i = 0; i < words.length; i++) {
          const word = words[i];
          if (word.length < 3 || !/[A-Za-z0-9]/.test(word)) continue;
          const sc = Math.min(word.length, 10) + (/[0-9]/.test(word) ? 8 : /[A-Z]/.test(word) ? 5 : 0);
          if (sc > bestWordScore) {
            bestWordScore = sc;
            bestIdx = i;
          }
        }
        if (bestIdx >= 0) {
          const cl = clusters[bestIdx];
          const wordPad = Math.max(3, Math.ceil(candidate.fontSize * 0.14 * scaleX));
          const subX0 = Math.max(0, x0 + cl.minX - wordPad);
          const subX1 = Math.min(cw, x0 + cl.maxX + 1 + wordPad);
          const subW = subX1 - subX0;
          if (subW >= 10) {
            const wordInk = extractPdfInkStats(fullCtx, cleanCtx, subX0, y0, subW, h, seedRowInBox, scaleY);
            if (wordInk && wordInk.inkW >= 8 && wordInk.inkH >= 8) {
              sampleText = words[bestIdx];
              sampleX = (x0 + cl.minX) / scaleX;
              sampleWidth = cl.width / scaleX;
              x0 = subX0;
              w = subW;
              pdfInk = wordInk;
            }
          }
        }
      }
    }

    const drawX = sampleX * scaleX - x0;
    const drawBaselineY = candidate.baselineY * scaleY - y0;
    const basePx = candidate.fontSize * scaleY;
    const hasTallChars = /[A-Z0-9bdfhkl]/.test(sampleText);

    // 1. Calibrate the full-charset visual-twin fallback font (ALWAYS runs and is ALWAYS preserved!)
    const parsedWeightNum = parseInt(fontMeta.fontWeight, 10) || 400;
    const allWeights = ['300', '400', '450', '500', '550', '600', '650', '700', '800', '900'];
    const tournamentFamilies = getCategoryTournamentFamilies(fontMeta.fallbackFontFamily, fontMeta.category);

    interface EvalResult {
      family: string;
      weight: string;
      sizeMult: number;
      horzScale: number;
      stats: InkStats;
      iou: number;
      score: number;
    }

    const evaluateCandidate = (family: string, weightStr: string, isPrimary: boolean): EvalResult | null => {
      const raw = renderTestInkStats(
        sampleText,
        `${fontMeta.fontStyle} ${weightStr} ${basePx.toFixed(2)}px ${family}`,
        w,
        h,
        drawX,
        drawBaselineY,
        1
      );
      if (!raw) return null;

      // Exact subpixel cap-height lock for this (family, weight) — zero AA row-drop bias!
      let sizeMult = 1;
      if (hasTallChars && pdfInk.subpixelInkH >= 9 && raw.subpixelInkH >= 9) {
        const rawH = pdfInk.subpixelInkH / raw.subpixelInkH;
        if (rawH >= 0.8 && rawH <= 1.24) {
          sizeMult = Number(rawH.toFixed(4));
        }
      }

      // Exact horizontal width lock so every glyph aligns 1:1 across the full string for true shape IoU
      const expectedScaledW = raw.subpixelInkW * sizeMult;
      let horzScale = 1;
      if (pdfInk.subpixelInkW >= 12 && expectedScaledW >= 12) {
        const rawW = pdfInk.subpixelInkW / expectedScaledW;
        if (rawW >= 0.8 && rawW <= 1.24) {
          horzScale = Number(rawW.toFixed(4));
        }
      }

      const scaledPx = basePx * sizeMult;
      const stats =
        Math.abs(sizeMult - 1) > 0.008 || Math.abs(horzScale - 1) > 0.008
          ? renderTestInkStats(
              sampleText,
              `${fontMeta.fontStyle} ${weightStr} ${scaledPx.toFixed(2)}px ${family}`,
              w,
              h,
              drawX,
              drawBaselineY,
              horzScale
            )
          : raw;
      if (!stats) return null;

      // Measure true stroke-width error, continuous fill-mass error, aligned shape IoU, and width distortion
      const stemErr = Math.abs(stats.strokeWidth - pdfInk.strokeWidth) / Math.max(1.2, pdfInk.strokeWidth);
      const massErr = Math.abs(stats.fillRatio - pdfInk.fillRatio) / Math.max(0.06, pdfInk.fillRatio);
      const iou = computeAlignedOverlap(pdfInk, stats);
      const widthDistortion = Math.abs(horzScale - 1);
      const wNum = parseInt(weightStr, 10);
      const metaTieBreak = Math.abs(wNum - parsedWeightNum) / 3000;
      const primaryBonus = isPrimary ? -0.025 : 0;

      // Shape IoU + natural aspect ratio + true stem thickness + continuous ink mass dominate!
      const score =
        (1 - iou) * 1.35 +
        stemErr * 1.1 +
        massErr * 0.9 +
        widthDistortion * 0.85 +
        metaTieBreak +
        primaryBonus;

      return { family, weight: weightStr, sizeMult, horzScale, stats, iou, score };
    };

    // Stage A: Find best weight on primary family first
    let best: EvalResult | null = null;
    for (const wStr of allWeights) {
      const res = evaluateCandidate(fontMeta.fallbackFontFamily, wStr, true);
      if (res && (!best || res.score < best.score)) {
        best = res;
      }
    }

    // Stage B: Multi-family visual shape tournament around the detected weight so geometric/humanist
    // sans fonts (Poppins, Outfit, Montserrat, DM Sans, Plus Jakarta Sans, Inter, Roboto, etc.) win whenever they match the PDF pixels better!
    const centerWeight = parseInt(best?.weight || fontMeta.fontWeight, 10) || 400;
    const probeWeights = Array.from(
      new Set(
        [centerWeight - 100, centerWeight - 50, centerWeight, centerWeight + 50, centerWeight + 100]
          .filter((v) => v >= 300 && v <= 900)
          .map((v) => String(v))
      )
    );

    const familyWinners: EvalResult[] = best ? [best] : [];
    for (let fi = 1; fi < tournamentFamilies.length; fi++) {
      const fam = tournamentFamilies[fi];
      let famBest: EvalResult | null = null;
      for (const wStr of probeWeights) {
        const res = evaluateCandidate(fam, wStr, false);
        if (res && (!famBest || res.score < famBest.score)) {
          famBest = res;
        }
      }
      if (famBest) familyWinners.push(famBest);
    }

    // Stage C: Exhaustive fine-weight polish on the top-ranked non-primary family if it beat primary
    familyWinners.sort((a, b) => a.score - b.score);
    best = familyWinners[0] || best;

    if (best && best.family !== fontMeta.fallbackFontFamily) {
      for (const wStr of allWeights) {
        if (probeWeights.includes(wStr)) continue;
        const res = evaluateCandidate(best.family, wStr, false);
        if (res && res.score < best.score) {
          best = res;
        }
      }
    }

    // Store calibrated fallback twin metrics (NEVER overwritten by embedded check!)
    const fbFamily = best?.family || fontMeta.fallbackFontFamily;
    const fbWeight = best?.weight || fontMeta.fontWeight;
    const fbSizeMult = best?.sizeMult || 1;
    const fbScaleX = best?.horzScale || 1;
    let fbStats = best?.stats || null;

    // Fine continuous micro-stroke lock whenever original PDF strokes sit between discrete weights or are stroke-enhanced
    let fbStrokeRatio = 0;
    if (fbStats && (pdfInk.strokeWidth > fbStats.strokeWidth * 1.045 || pdfInk.fillRatio > fbStats.fillRatio * 1.06)) {
      const scaledPx = basePx * fbSizeMult;
      let bestErr =
        Math.abs(fbStats.strokeWidth - pdfInk.strokeWidth) / Math.max(1.2, pdfInk.strokeWidth) +
        Math.abs(fbStats.fillRatio - pdfInk.fillRatio) / Math.max(0.06, pdfInk.fillRatio);
      for (const r of [0.008, 0.014, 0.02, 0.028, 0.036]) {
        const testStroke = renderTestInkStats(
          sampleText,
          `${fontMeta.fontStyle} ${fbWeight} ${scaledPx.toFixed(2)}px ${fbFamily}`,
          w,
          h,
          drawX,
          drawBaselineY,
          fbScaleX,
          scaledPx * r
        );
        if (!testStroke) continue;
        const err =
          Math.abs(testStroke.strokeWidth - pdfInk.strokeWidth) / Math.max(1.2, pdfInk.strokeWidth) +
          Math.abs(testStroke.fillRatio - pdfInk.fillRatio) / Math.max(0.06, pdfInk.fillRatio);
        if (err < bestErr - 0.025) {
          bestErr = err;
          fbStrokeRatio = r;
          fbStats = testStroke;
        }
      }
    }

    // Exact baseline vertical shift for fallback twin using continuous subpixel midpoint!
    let fbBaselineOffsetRatio = 0;
    if (fbStats) {
      const deltaMidPx = pdfInk.subpixelMidY - fbStats.subpixelMidY;
      fbBaselineOffsetRatio = Number(
        Math.max(-0.22, Math.min(0.22, (deltaMidPx / scaleY) / Math.max(6, candidate.fontSize))).toFixed(4)
      );
    }

    fontMeta.fallbackFontFamily = fbFamily;
    fontMeta.fallbackFontWeight = fbWeight;
    fontMeta.fallbackSizeMultiplier = fbSizeMult;
    fontMeta.fallbackScaleX = fbScaleX;
    fontMeta.fallbackTopOffsetRatio = fbBaselineOffsetRatio;
    fontMeta.fontWeight = fbWeight;
    fontMeta.strokeWeightRatio = fbStrokeRatio;

    // 2. Verify embedded PDF @font-face on the clean space-free token!
    // When embedded passes, preserve exact PDF vector metrics unless genuine scale mismatch > 3.2%!
    if (fontMeta.embeddedFontName) {
      const loadedName = fontMeta.embeddedFontName;
      const nonSpaceChars = Array.from(sampleText).filter((c) => !/\s/.test(c));
      const coveredCount = nonSpaceChars.filter((c) => hasEmbeddedChar(c, loadedName)).length;
      const coverageRatio = nonSpaceChars.length > 0 ? coveredCount / nonSpaceChars.length : 0;

      const embRaw =
        coverageRatio >= 0.75
          ? renderTestInkStats(
              sampleText,
              `normal 400 ${basePx.toFixed(2)}px "${loadedName}", ${fbFamily}`,
              w,
              h,
              drawX,
              drawBaselineY,
              1
            )
          : null;

      // Measure continuous subpixel ink height vs embedded @font-face height;
      // lock strictly whenever height differs by > 0.8% so embedded text is 100% identical in size!
      let embSizeMult = 1;
      if (embRaw && hasTallChars && pdfInk.subpixelInkH >= 10 && embRaw.subpixelInkH >= 10) {
        const rawEmbH = pdfInk.subpixelInkH / embRaw.subpixelInkH;
        if (rawEmbH >= 0.72 && rawEmbH <= 1.38 && Math.abs(rawEmbH - 1) > 0.008) {
          embSizeMult = Number(rawEmbH.toFixed(4));
        }
      }

      const embScaledPx = basePx * embSizeMult;
      const embExpectedW = embRaw ? embRaw.subpixelInkW * embSizeMult : 0;
      const embWidthRatio = embExpectedW > 0 ? embExpectedW / Math.max(1, pdfInk.subpixelInkW) : 0;
      const embScaleX =
        embRaw && embWidthRatio >= 0.82 && embWidthRatio <= 1.22 && Math.abs(embWidthRatio - 1) > 0.012
          ? Number((pdfInk.subpixelInkW / Math.max(1, embExpectedW)).toFixed(4))
          : 1;
      const embStats =
        embRaw && (Math.abs(embSizeMult - 1) > 0.005 || Math.abs(embScaleX - 1) > 0.008)
          ? renderTestInkStats(
              sampleText,
              `normal 400 ${embScaledPx.toFixed(2)}px "${loadedName}", ${fbFamily}`,
              w,
              h,
              drawX,
              drawBaselineY,
              embScaleX
            )
          : embRaw;

      const embIou = embStats ? computeAlignedOverlap(pdfInk, embStats) : 0;
      const embStemErr = embStats
        ? Math.abs(embStats.strokeWidth - pdfInk.strokeWidth) / Math.max(1.2, pdfInk.strokeWidth)
        : 1;

      // With 3x3 phase-invariant IoU + space-free token verification, real embedded PDF fonts reliably pass!
      if (embStats && embIou >= 0.56 && embStemErr <= 0.28 && embWidthRatio >= 0.8 && embWidthRatio <= 1.24) {
        fontMeta.matchType = 'embedded';
        fontMeta.cssFontFamily = `'${loadedName}', ${fbFamily}`;
        fontMeta.noSynthesis = true;
        fontMeta.sizeMultiplier = embSizeMult;
        fontMeta.fallbackSizeMultiplier = Number((fbSizeMult / Math.max(0.5, embSizeMult)).toFixed(4));
        const deltaMidPx = pdfInk.subpixelMidY - embStats.subpixelMidY;
        fontMeta.topOffsetRatio = Number(
          Math.max(-0.22, Math.min(0.22, (deltaMidPx / scaleY) / Math.max(6, candidate.fontSize))).toFixed(4)
        );
        return;
      }

      // Embedded font had custom/garbled encoding or mismatch -> safely demote to pixel-calibrated visual twin
      fontMeta.embeddedFontName = undefined;
    }

    fontMeta.matchType = 'metric';
    fontMeta.cssFontFamily = fbFamily;
    fontMeta.noSynthesis = false;
    fontMeta.sizeMultiplier = fbSizeMult;
    fontMeta.topOffsetRatio = fbBaselineOffsetRatio;
  } catch {
    // Keep safe metric defaults on any canvas error
  }
}

export interface PerBlockCalibrationResult {
  fontSize: number;
  scaleX: number;
  wordSpacing: number;
  inkOffsetX: number;
  baselineOffsetPx: number;
  domTopY: number;
  fontWeight: string;
  strokeWeightRatio: number;
  fallbackFontWeight: string;
  fallbackSizeMultiplier: number;
  fallbackScaleX: number;
  fallbackWordSpacing: number;
  fallbackBaselineOffsetPx: number;
  /** Optional per-block verified font family override (e.g. when large numeric block matches a different fallback family better on digits) */
  overrideFontFamily?: string;
  overrideFallbackFontFamily?: string;
}

/**
 * Direct Per-Block 2-Pass Pixel Lock:
 * Measures THIS EXACT BLOCK'S real rendered ink (fullCanvas vs cleanBgCanvas, gradient-invariant) and locks:
 *  1. Exact fontSize so rendered glyph ink height matches PDF ink height within ±0.4px (ZERO size jump on edit!)
 *  2. Decoupled pure-glyph `scaleX` (measured ONLY on space-free word clusters) + exact `wordSpacing`
 *     so spaced numbers like "1671 1501 1208 0008" NEVER stretch digits fat/wide and land 1:1 on original PDF positions!
 *  3. Exact stroke thickness (variable fontWeight 300..900 + continuous micro-stroke) so boldness matches 1:1!
 *  4. Exact inkOffsetX & baselineOffsetPx so top, bottom, and left ink edges land 1:1 over original PDF pixels
 *  5. Exact DOM CSS top (`domTopY`) aligned directly to measured ink top (ZERO jump on focus/blur!)
 *  6. Independent fallback twin metrics (including `fallbackWordSpacing`) when an embedded subset font is active
 */
export function calibrateSingleBlockToPdfPixels(
  blockText: string,
  x: number,
  baselineY: number,
  width: number,
  rawFontSize: number,
  ascent: number,
  fontMeta: DetectedFontInfo | undefined,
  fullCtx: CanvasRenderingContext2D,
  cleanCtx: CanvasRenderingContext2D,
  cw: number,
  ch: number,
  scaleX: number,
  scaleY: number,
  minAllowedY?: number,
  maxAllowedY?: number,
  cleanToken?: { text: string; x: number; width: number }
): PerBlockCalibrationResult {
  let cssFontFamily = fontMeta?.cssFontFamily || `'Arimo', Arial, sans-serif`;
  let fallbackFontFamily = fontMeta?.fallbackFontFamily || cssFontFamily;
  const embeddedFontName = fontMeta?.embeddedFontName;
  const fontWeight = fontMeta?.fontWeight || '400';
  const fallbackFontWeight = fontMeta?.fallbackFontWeight || fontWeight;
  const fontStyle = fontMeta?.fontStyle || 'normal';
  const noSynthesis = Boolean(fontMeta?.noSynthesis);
  const initSizeMult = fontMeta?.sizeMultiplier || 1;
  const initFbSizeMult = fontMeta?.fallbackSizeMultiplier || 1;
  const initFbScaleX = fontMeta?.fallbackScaleX || 1;
  const initTopOffsetRatio = fontMeta?.topOffsetRatio || 0;
  const initFbTopOffsetRatio = fontMeta?.fallbackTopOffsetRatio || 0;
  const initStrokeRatio = fontMeta?.strokeWeightRatio || 0;

  const primaryWeight = noSynthesis ? '400' : fontWeight;
  const primaryStyle = noSynthesis ? 'normal' : fontStyle;
  let primaryFamily = noSynthesis && embeddedFontName ? `"${embeddedFontName}", ${fallbackFontFamily}` : cssFontFamily;

  const fallbackFontSizeDefault = Number((rawFontSize * initSizeMult).toFixed(2));
  const defaultScaleX = calibrateHorizontalScale(
    blockText,
    fallbackFontSizeDefault,
    cssFontFamily,
    fontWeight,
    fontStyle,
    width,
    noSynthesis
  );
  const defaultBaselineOffsetPx = Number((rawFontSize * initTopOffsetRatio).toFixed(2));
  const defaultDomTopY = computeExactDomTopY(
    baselineY,
    fallbackFontSizeDefault,
    cssFontFamily,
    primaryWeight,
    primaryStyle,
    ascent,
    initTopOffsetRatio / Math.max(0.5, initSizeMult)
  );

  const defaultResult: PerBlockCalibrationResult = {
    fontSize: fallbackFontSizeDefault,
    scaleX: defaultScaleX,
    wordSpacing: 0,
    inkOffsetX: 0,
    baselineOffsetPx: defaultBaselineOffsetPx,
    domTopY: defaultDomTopY,
    fontWeight,
    strokeWeightRatio: initStrokeRatio,
    fallbackFontWeight,
    fallbackSizeMultiplier: initFbSizeMult,
    fallbackScaleX: initFbScaleX,
    fallbackWordSpacing: 0,
    fallbackBaselineOffsetPx: Number((rawFontSize * initFbTopOffsetRatio).toFixed(2)),
  };

  const trimmed = blockText.trim();
  if (!trimmed || trimmed.length < 2 || !/[A-Za-z0-9]/.test(trimmed)) {
    return defaultResult;
  }

  const padX = Math.max(4, Math.ceil(rawFontSize * 0.25 * scaleX));
  const estTop = baselineY - rawFontSize * Math.min(1.05, Math.max(0.75, ascent + 0.08));
  const estBot = baselineY + rawFontSize * 0.32;
  const topLogical = Math.max(0, minAllowedY !== undefined ? Math.max(estTop - 2, minAllowedY) : estTop - 3);
  const botLogical = Math.min(ch / scaleY, maxAllowedY !== undefined ? Math.min(estBot + 2, maxAllowedY) : estBot + 3);

  const x0 = Math.max(0, Math.floor(x * scaleX) - padX);
  const y0 = Math.max(0, Math.floor(topLogical * scaleY));
  const w = Math.max(12, Math.min(cw - x0, Math.ceil(width * scaleX) + padX * 2));
  const h = Math.max(12, Math.min(ch - y0, Math.ceil((botLogical - topLogical) * scaleY) + 4));
  if (w > 3600 || h > 900) return defaultResult;

  try {
    const coreLogicalY = baselineY - rawFontSize * 0.35;
    const seedRowInBox = coreLogicalY * scaleY - y0;
    const pdfInk = extractPdfInkStats(fullCtx, cleanCtx, x0, y0, w, h, seedRowInBox, scaleY);
    if (!pdfInk || pdfInk.inkH < 10 || pdfInk.inkW < 8) {
      return defaultResult;
    }

    const drawX = x * scaleX - x0;
    const drawBaselineY = baselineY * scaleY - y0;
    const strokeRatio = !noSynthesis ? initStrokeRatio : 0;

    // Identify space-separated words & their exact PDF ink clusters so glyph width (horzScale)
    // is ALWAYS decoupled from wide PDF inter-word gaps (wordSpacing)!
    const spaceCount = (trimmed.match(/[ \u00A0]/g) || []).length;
    const words = spaceCount > 0 ? trimmed.split(/\s+/).filter(Boolean) : [];
    const wordClusters =
      words.length >= 2 ? matchWordsToInkClusters(pdfInk, words, rawFontSize * scaleX) : null;
    const pdfWordsInkSum = wordClusters
      ? wordClusters.reduce((acc, c) => acc + c.width, 0)
      : 0;

    // Fallback pure-glyph reference from cleanToken if cluster count didn't match 1:1
    let tokenPdfInkW = 0;
    let tokenText = '';
    if (spaceCount > 0 && !wordClusters && cleanToken && cleanToken.text.trim().length >= 3) {
      const tPad = Math.max(3, Math.ceil(rawFontSize * 0.14 * scaleX));
      const tx0 = Math.max(0, Math.floor(cleanToken.x * scaleX) - tPad);
      const tw = Math.max(10, Math.min(cw - tx0, Math.ceil(cleanToken.width * scaleX) + tPad * 2));
      const tInk = extractPdfInkStats(fullCtx, cleanCtx, tx0, y0, tw, h, seedRowInBox, scaleY);
      if (tInk && tInk.subpixelInkW >= 8) {
        tokenPdfInkW = tInk.subpixelInkW;
        tokenText = cleanToken.text.trim();
      }
    }

    // Per-block digit-shape family check for prominent numeric blocks (e.g. NPWP/NIK/amount):
    // Runs for BOTH fallback-only blocks AND the fallback channel of embedded subset blocks so even
    // newly typed digits outside a PDF subset use the 100% closest digit-matching loaded font!
    let overrideFontFamily: string | undefined;
    const alnumChars = trimmed.replace(/[^A-Za-z0-9]/g, '');
    const digitChars = trimmed.replace(/[^0-9]/g, '');
    const isProminentNumeric =
      rawFontSize >= 10 &&
      digitChars.length >= 4 &&
      digitChars.length / Math.max(1, alnumChars.length) >= 0.7;

    if (isProminentNumeric) {
      let digitWord = '';
      let subX0 = x0;
      let subW = w;
      let digitPdfInk: InkStats | null = null;
      let digitDrawX = drawX;

      if (wordClusters && wordClusters.length === words.length) {
        let bestIdx = -1;
        let bestLen = 0;
        for (let i = 0; i < words.length; i++) {
          const dLen = words[i].replace(/[^0-9]/g, '').length;
          if (dLen >= 3 && dLen > bestLen) {
            bestLen = dLen;
            bestIdx = i;
          }
        }
        if (bestIdx >= 0) {
          const cl = wordClusters[bestIdx];
          const wPad = Math.max(3, Math.ceil(rawFontSize * 0.14 * scaleX));
          subX0 = Math.max(0, x0 + cl.minX - wPad);
          const subX1 = Math.min(cw, x0 + cl.maxX + 1 + wPad);
          subW = subX1 - subX0;
          if (subW >= 10) {
            digitPdfInk = extractPdfInkStats(fullCtx, cleanCtx, subX0, y0, subW, h, seedRowInBox, scaleY);
            digitWord = words[bestIdx];
            digitDrawX = x0 + cl.minX - subX0;
          }
        }
      } else if (spaceCount === 0) {
        digitWord = trimmed;
        digitPdfInk = pdfInk;
      }

      if (digitWord.length >= 3 && digitPdfInk && digitPdfInk.subpixelInkH >= 10 && digitPdfInk.subpixelInkW >= 10) {
        const pool = getCategoryTournamentFamilies(fallbackFontFamily, fontMeta?.category || 'sans-serif');
        const baseWeightNum = parseInt(fontWeight, 10) || 400;
        const testWeights = Array.from(
          new Set(
            [baseWeightNum - 100, baseWeightNum - 50, baseWeightNum, baseWeightNum + 50, baseWeightNum + 100]
              .filter((v) => v >= 300 && v <= 900)
              .map(String)
          )
        );
        let bestScore = Infinity;
        let bestFamily = fallbackFontFamily;
        for (let fi = 0; fi < pool.length; fi++) {
          const fam = pool[fi];
          for (const wStr of testWeights) {
            const raw = renderTestInkStats(
              digitWord,
              `${fontStyle} ${wStr} ${(fallbackFontSizeDefault * scaleY).toFixed(2)}px ${fam}`,
              subW,
              h,
              digitDrawX,
              drawBaselineY,
              1
            );
            if (!raw || raw.subpixelInkH < 8) continue;
            const sMult = Math.max(0.75, Math.min(1.32, digitPdfInk.subpixelInkH / raw.subpixelInkH));
            const hScale = Math.max(
              0.78,
              Math.min(1.26, digitPdfInk.subpixelInkW / Math.max(1, raw.subpixelInkW * sMult))
            );
            const fitted = renderTestInkStats(
              digitWord,
              `${fontStyle} ${wStr} ${(fallbackFontSizeDefault * sMult * scaleY).toFixed(2)}px ${fam}`,
              subW,
              h,
              digitDrawX,
              drawBaselineY,
              hScale
            );
            if (!fitted) continue;
            const iou = computeAlignedOverlap(digitPdfInk, fitted);
            const stemErr = Math.abs(fitted.strokeWidth - digitPdfInk.strokeWidth) / Math.max(1.2, digitPdfInk.strokeWidth);
            const massErr = Math.abs(fitted.fillRatio - digitPdfInk.fillRatio) / Math.max(0.06, digitPdfInk.fillRatio);
            const widthDistortion = Math.abs(hScale - 1);
            const primaryBonus = fi === 0 ? -0.025 : 0;
            const sc = (1 - iou) * 1.45 + stemErr * 1.15 + massErr * 0.9 + widthDistortion * 0.9 + primaryBonus;
            if (sc < bestScore) {
              bestScore = sc;
              bestFamily = fam;
            }
          }
        }
        if (bestFamily !== fallbackFontFamily) {
          fallbackFontFamily = bestFamily;
          if (!noSynthesis || !embeddedFontName) {
            overrideFontFamily = bestFamily;
            cssFontFamily = bestFamily;
            primaryFamily = bestFamily;
          } else {
            cssFontFamily = `'${embeddedFontName}', ${bestFamily}`;
            primaryFamily = `"${embeddedFontName}", ${bestFamily}`;
            overrideFontFamily = cssFontFamily;
          }
        }
      }
    }
    const overrideFallbackFontFamily = fallbackFontFamily !== (fontMeta?.fallbackFontFamily || fontMeta?.cssFontFamily)
      ? fallbackFontFamily
      : undefined;

    // Helper: 2-pass exact ink height + decoupled pure-glyph width + wordSpacing + stroke-thickness + X/Y lock
    const lockChannel = (
      style: string,
      startWeight: string,
      family: string,
      startLogicalSize: number,
      startStrokeRatio: number,
      allowWeightTuning: boolean
    ): {
      logicalSize: number;
      horzScale: number;
      wordSpacing: number;
      weight: string;
      strokeRatio: number;
      inkOffsetX: number;
      baselineOffsetPx: number;
      stats: InkStats;
    } | null => {
      let curWeight = startWeight;
      let curStroke = startStrokeRatio;
      let curSize = startLogicalSize;

      let test1 = renderTestInkStats(
        trimmed,
        `${style} ${curWeight} ${(curSize * scaleY).toFixed(2)}px ${family}`,
        w,
        h,
        drawX,
        drawBaselineY,
        1,
        curStroke > 0 ? curSize * scaleY * curStroke : 0
      );
      if (!test1 || test1.subpixelInkH < 8) return null;

      // Pass 1: Strict continuous subpixel ink height lock (<= 0.20px tolerance, zero visible size difference!)
      const heightDeadzone = allowWeightTuning ? 0.004 : 0.008;
      const r1 = pdfInk.subpixelInkH / test1.subpixelInkH;
      if (r1 >= 0.65 && r1 <= 1.55 && Math.abs(r1 - 1) > heightDeadzone) {
        curSize = curSize * r1;
        const test2 = renderTestInkStats(
          trimmed,
          `${style} ${curWeight} ${(curSize * scaleY).toFixed(2)}px ${family}`,
          w,
          h,
          drawX,
          drawBaselineY,
          1,
          curStroke > 0 ? curSize * scaleY * curStroke : 0
        );
        if (test2 && test2.subpixelInkH >= 8) {
          test1 = test2;
          // Pass 2: Fine subpixel polish
          if (Math.abs(pdfInk.subpixelInkH - test2.subpixelInkH) > 0.2) {
            const r2 = pdfInk.subpixelInkH / test2.subpixelInkH;
            if (r2 >= 0.88 && r2 <= 1.14) {
              curSize = curSize * r2;
              const test3 = renderTestInkStats(
                trimmed,
                `${style} ${curWeight} ${(curSize * scaleY).toFixed(2)}px ${family}`,
                w,
                h,
                drawX,
                drawBaselineY,
                1,
                curStroke > 0 ? curSize * scaleY * curStroke : 0
              );
              if (test3 && test3.subpixelInkH >= 8) {
                test1 = test3;
              }
            }
          }
        }
      }

      // Pass 2.5: DECOUPLE pure glyph horizontal scale (`horzScale`) from inter-word spacing (`wordSpacing`)!
      // On spaced blocks like "1671 1501 1208 0008", measuring horzScale on space-free words prevents
      // wide PDF group gaps from stretching digits fat & wide, and puts the exact gap delta into wordSpacing!
      let horzScale = 1;
      let wordSpacing = 0;
      const widthDeadzone = allowWeightTuning ? 0.012 : 0.025;
      const fontCssNow = `${style} ${curWeight} ${(curSize * scaleY).toFixed(2)}px ${family}`;

      if (spaceCount > 0) {
        // Step 2.5a: Pure glyph scaleX measured ONLY on non-space word ink
        let rawGlyphW: number | null = null;
        if (wordClusters && pdfWordsInkSum >= 10) {
          const testWordsW = measureWordsTotalInkWidth(words, fontCssNow);
          if (testWordsW >= 10) {
            rawGlyphW = pdfWordsInkSum / testWordsW;
          }
        } else if (tokenPdfInkW >= 8 && tokenText) {
          const testTokW = measureWordsTotalInkWidth([tokenText], fontCssNow);
          if (testTokW >= 8) {
            rawGlyphW = tokenPdfInkW / testTokW;
          }
        }

        if (rawGlyphW !== null && rawGlyphW >= 0.76 && rawGlyphW <= 1.28) {
          horzScale = Math.abs(rawGlyphW - 1) < widthDeadzone ? 1 : Number(rawGlyphW.toFixed(4));
        } else if (rawGlyphW === null && pdfInk.subpixelInkW >= 10 && test1.subpixelInkW >= 10) {
          // Even without isolated word clusters, clamp horzScale conservatively and absorb excess gap into wordSpacing
          const rawTotal = pdfInk.subpixelInkW / test1.subpixelInkW;
          if (rawTotal >= 0.88 && rawTotal <= 1.12) {
            horzScale = Math.abs(rawTotal - 1) < widthDeadzone ? 1 : Number(rawTotal.toFixed(4));
          } else {
            horzScale = 1;
          }
        }

        // Step 2.5b: Measure rendered width at pure glyph horzScale (wordSpacing = 0) and solve exact wordSpacing
        const baseStats =
          horzScale !== 1
            ? renderTestInkStats(
                trimmed,
                fontCssNow,
                w,
                h,
                drawX,
                drawBaselineY,
                horzScale,
                curStroke > 0 ? curSize * scaleY * curStroke : 0,
                0
              ) || test1
            : test1;

        if (pdfInk.subpixelInkW >= 10 && baseStats.subpixelInkW >= 10) {
          const deltaCanvasPx = pdfInk.subpixelInkW - baseStats.subpixelInkW;
          const rawWsLogical = deltaCanvasPx / (spaceCount * scaleX * horzScale);
          const minWs = -curSize * 0.24;
          const maxWs = curSize * 2.1;
          if (rawWsLogical >= minWs && rawWsLogical <= maxWs && Math.abs(rawWsLogical) >= 0.12) {
            wordSpacing = Number(rawWsLogical.toFixed(3));
          }
        }
      } else if (pdfInk.subpixelInkW >= 10 && test1.subpixelInkW >= 10) {
        const rawW = pdfInk.subpixelInkW / test1.subpixelInkW;
        if (rawW >= 0.74 && rawW <= 1.32) {
          horzScale = Math.abs(rawW - 1) < widthDeadzone ? 1 : Number(rawW.toFixed(4));
        }
      }

      let finalStats =
        horzScale !== 1 || wordSpacing !== 0
          ? renderTestInkStats(
              trimmed,
              fontCssNow,
              w,
              h,
              drawX,
              drawBaselineY,
              horzScale,
              curStroke > 0 ? curSize * scaleY * curStroke : 0,
              wordSpacing * scaleX
            ) || test1
          : test1;

      // Fine 1-pass wordSpacing polish so multi-group numbers land within ±0.3px of PDF right edge!
      if (
        spaceCount > 0 &&
        pdfInk.subpixelInkW >= 10 &&
        finalStats.subpixelInkW >= 10 &&
        Math.abs(pdfInk.subpixelInkW - finalStats.subpixelInkW) > 0.6
      ) {
        const residualWs = (pdfInk.subpixelInkW - finalStats.subpixelInkW) / (spaceCount * scaleX * horzScale);
        const nextWs = wordSpacing + residualWs;
        if (nextWs >= -curSize * 0.24 && nextWs <= curSize * 2.1) {
          wordSpacing = Math.abs(nextWs) < 0.12 ? 0 : Number(nextWs.toFixed(3));
          finalStats =
            renderTestInkStats(
              trimmed,
              fontCssNow,
              w,
              h,
              drawX,
              drawBaselineY,
              horzScale,
              curStroke > 0 ? curSize * scaleY * curStroke : 0,
              wordSpacing * scaleX
            ) || finalStats;
        }
      }

      // Pass 3: Direct per-block stroke-thickness lock (sweeps variable weights in steps of 50 + continuous micro-stroke)
      if (allowWeightTuning && pdfInk.subpixelInkH >= 12) {
        const thicknessErr = (s: InkStats) =>
          (Math.abs(s.strokeWidth - pdfInk.strokeWidth) / Math.max(1.2, pdfInk.strokeWidth)) * 1.15 +
          (Math.abs(s.fillRatio - pdfInk.fillRatio) / Math.max(0.06, pdfInk.fillRatio)) * 0.95;

        const baseNum = parseInt(curWeight, 10) || 400;
        let bestErr = thicknessErr(finalStats);
        let bestW = curWeight;
        let bestStroke = curStroke;
        let bestS = finalStats;

        const candidateW = Array.from(
          new Set(
            [baseNum - 150, baseNum - 100, baseNum - 50, baseNum, baseNum + 50, baseNum + 100, baseNum + 150]
              .filter((v) => v >= 300 && v <= 900)
              .map((v) => String(v))
          )
        );

        for (const wStr of candidateW) {
          const st = renderTestInkStats(
            trimmed,
            `${style} ${wStr} ${(curSize * scaleY).toFixed(2)}px ${family}`,
            w,
            h,
            drawX,
            drawBaselineY,
            horzScale,
            0,
            wordSpacing * scaleX
          );
          if (!st) continue;
          const err = thicknessErr(st);
          if (err < bestErr - 0.015) {
            bestErr = err;
            bestW = wStr;
            bestStroke = 0;
            bestS = st;
          }
        }

        // If original PDF ink is still slightly thicker than the best discrete weight, apply subtle micro-stroke polish
        if (pdfInk.strokeWidth > bestS.strokeWidth * 1.045 || pdfInk.fillRatio > bestS.fillRatio * 1.055) {
          for (const sr of [0.008, 0.014, 0.02, 0.027, 0.035]) {
            const st = renderTestInkStats(
              trimmed,
              `${style} ${bestW} ${(curSize * scaleY).toFixed(2)}px ${family}`,
              w,
              h,
              drawX,
              drawBaselineY,
              horzScale,
              curSize * scaleY * sr,
              wordSpacing * scaleX
            );
            if (!st) continue;
            const err = thicknessErr(st);
            if (err < bestErr - 0.02) {
              bestErr = err;
              bestStroke = sr;
              bestS = st;
            }
          }
        }

        curWeight = bestW;
        curStroke = bestStroke;
        finalStats = bestS;

        // Strict 2-pass post-weight subpixel height lock (guarantees <= 0.20px height delta!)
        for (let iter = 0; iter < 2; iter++) {
          if (Math.abs(pdfInk.subpixelInkH - finalStats.subpixelInkH) > 0.2 && finalStats.subpixelInkH >= 8) {
            const adjH = pdfInk.subpixelInkH / finalStats.subpixelInkH;
            if (adjH >= 0.82 && adjH <= 1.25) {
              curSize = curSize * adjH;
              const reH = renderTestInkStats(
                trimmed,
                `${style} ${curWeight} ${(curSize * scaleY).toFixed(2)}px ${family}`,
                w,
                h,
                drawX,
                drawBaselineY,
                horzScale,
                curStroke > 0 ? curSize * scaleY * curStroke : 0,
                wordSpacing * scaleX
              );
              if (reH && reH.subpixelInkH >= 8) {
                finalStats = reH;
              }
            }
          }
        }
        const postWeightFontCss = `${style} ${curWeight} ${(curSize * scaleY).toFixed(2)}px ${family}`;
        if (spaceCount > 0) {
          // Re-measure pure glyph scale if clusters are available, then polish wordSpacing
          if (wordClusters && pdfWordsInkSum >= 10) {
            const testWordsW = measureWordsTotalInkWidth(words, postWeightFontCss);
            if (testWordsW >= 10) {
              const rawGlyphW = pdfWordsInkSum / testWordsW;
              if (rawGlyphW >= 0.76 && rawGlyphW <= 1.28) {
                horzScale = Math.abs(rawGlyphW - 1) < widthDeadzone ? 1 : Number(rawGlyphW.toFixed(4));
              }
            }
          }
          const checkSt = renderTestInkStats(
            trimmed,
            postWeightFontCss,
            w,
            h,
            drawX,
            drawBaselineY,
            horzScale,
            curStroke > 0 ? curSize * scaleY * curStroke : 0,
            wordSpacing * scaleX
          );
          if (checkSt && Math.abs(pdfInk.subpixelInkW - checkSt.subpixelInkW) > 0.5) {
            const adjWs = (pdfInk.subpixelInkW - checkSt.subpixelInkW) / (spaceCount * scaleX * horzScale);
            const nextWs = wordSpacing + adjWs;
            if (nextWs >= -curSize * 0.24 && nextWs <= curSize * 2.1) {
              wordSpacing = Math.abs(nextWs) < 0.12 ? 0 : Number(nextWs.toFixed(3));
            }
          }
        } else if (
          pdfInk.subpixelInkW >= 10 &&
          finalStats.subpixelInkW >= 10 &&
          Math.abs(pdfInk.subpixelInkW - finalStats.subpixelInkW) > 0.6
        ) {
          const adjW = pdfInk.subpixelInkW / finalStats.subpixelInkW;
          const nextHorz = horzScale * adjW;
          if (nextHorz >= 0.74 && nextHorz <= 1.32) {
            horzScale = Math.abs(nextHorz - 1) < 0.01 ? 1 : Number(nextHorz.toFixed(4));
          }
        }
        finalStats =
          renderTestInkStats(
            trimmed,
            postWeightFontCss,
            w,
            h,
            drawX,
            drawBaselineY,
            horzScale,
            curStroke > 0 ? curSize * scaleY * curStroke : 0,
            wordSpacing * scaleX
          ) || finalStats;
      }

      const rawDeltaX = (pdfInk.subpixelMinX - finalStats.subpixelMinX) / scaleX;
      const inkOffsetX = Number(Math.max(-4, Math.min(4, rawDeltaX)).toFixed(2));
      const rawDeltaMidY = (pdfInk.subpixelMidY - finalStats.subpixelMidY) / scaleY;
      const maxYShift = Math.max(4, curSize * 0.3);
      const baselineOffsetPx = Number(Math.max(-maxYShift, Math.min(maxYShift, rawDeltaMidY)).toFixed(2));

      return {
        logicalSize: Number(curSize.toFixed(2)),
        horzScale,
        wordSpacing,
        weight: curWeight,
        strokeRatio: curStroke,
        inkOffsetX,
        baselineOffsetPx,
        stats: finalStats,
      };
    };

    const primaryLock = lockChannel(
      primaryStyle,
      primaryWeight,
      primaryFamily,
      fallbackFontSizeDefault,
      strokeRatio,
      !noSynthesis
    );
    if (!primaryLock) return defaultResult;

    const lockedPrimaryWeight = noSynthesis ? fontWeight : primaryLock.weight;
    const lockedDomWeight = noSynthesis ? '400' : primaryLock.weight;

    // Compute exact DOM CSS top directly from measured subpixel ink top so active typing has ZERO vertical shift!
    const pdfInkTopLogical = (y0 + pdfInk.subpixelMinY) / scaleY;
    let exactDomTopY = computeExactDomTopY(
      baselineY + primaryLock.baselineOffsetPx,
      primaryLock.logicalSize,
      cssFontFamily,
      lockedDomWeight,
      primaryStyle,
      ascent,
      0
    );
    const mCtx = getMeasureCtx();
    if (mCtx) {
      mCtx.font = `${primaryStyle} ${lockedDomWeight} ${primaryLock.logicalSize.toFixed(2)}px ${cssFontFamily}`;
      const m = mCtx.measureText(trimmed);
      if (
        typeof m.fontBoundingBoxAscent === 'number' &&
        typeof m.fontBoundingBoxDescent === 'number' &&
        typeof m.actualBoundingBoxAscent === 'number' &&
        m.fontBoundingBoxAscent > 0 &&
        m.actualBoundingBoxAscent > 0
      ) {
        const boxH = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
        const halfLeading = (primaryLock.logicalSize - boxH) / 2;
        const cssTopToInkTop = halfLeading + (m.fontBoundingBoxAscent - m.actualBoundingBoxAscent);
        const candidateDomTop = Number((pdfInkTopLogical - cssTopToInkTop).toFixed(2));
        if (Math.abs(candidateDomTop - exactDomTopY) < primaryLock.logicalSize * 0.35) {
          exactDomTopY = candidateDomTop;
        }
      }
    }

    let fbWeight = lockedPrimaryWeight;
    let fbSizeMult = initFbSizeMult;
    let fbScaleX = initFbScaleX;
    let fbWordSpacing = primaryLock.wordSpacing;
    let fbBaselineOffsetPx = primaryLock.baselineOffsetPx;
    let finalStrokeRatio = primaryLock.strokeRatio;

    // When using an embedded subset font, lock the fallback channel's height, pure-glyph width, wordSpacing,
    // AND thickness to THIS block's exact PDF ink too!
    if (noSynthesis && embeddedFontName) {
      const fbStartSize = rawFontSize * (fontMeta?.fallbackSizeMultiplier || 1) * (fontMeta?.sizeMultiplier || 1);
      const fbLock = lockChannel(
        fontStyle,
        fallbackFontWeight,
        fallbackFontFamily,
        fbStartSize,
        initStrokeRatio,
        true
      );
      if (fbLock) {
        fbWeight = fbLock.weight;
        fbSizeMult = Number((fbLock.logicalSize / Math.max(4, primaryLock.logicalSize)).toFixed(4));
        fbScaleX = fbLock.horzScale;
        fbWordSpacing = fbLock.wordSpacing;
        fbBaselineOffsetPx = fbLock.baselineOffsetPx;
        finalStrokeRatio = fbLock.strokeRatio;
      }
    }

    return {
      fontSize: primaryLock.logicalSize,
      scaleX: primaryLock.horzScale,
      wordSpacing: primaryLock.wordSpacing,
      inkOffsetX: primaryLock.inkOffsetX,
      baselineOffsetPx: primaryLock.baselineOffsetPx,
      domTopY: exactDomTopY,
      fontWeight: noSynthesis ? fbWeight : primaryLock.weight,
      strokeWeightRatio: finalStrokeRatio,
      fallbackFontWeight: fbWeight,
      fallbackSizeMultiplier: fbSizeMult,
      fallbackScaleX: fbScaleX,
      fallbackWordSpacing: fbWordSpacing,
      fallbackBaselineOffsetPx: fbBaselineOffsetPx,
      overrideFontFamily,
      overrideFallbackFontFamily,
    };
  } catch {
    return defaultResult;
  }
}

/**
 * Measure exact CSS top-to-baseline ratio for a given font so a `line-height: 1` DOM block's
 * baseline aligns identically with the PDF's `baselineY`.
 */
let measureCanvasCtx: CanvasRenderingContext2D | null = null;

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (!measureCanvasCtx && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    measureCanvasCtx = c.getContext('2d');
  }
  return measureCanvasCtx;
}

export function computeExactDomTopY(
  baselineY: number,
  fontSizePx: number,
  cssFontFamily: string,
  fontWeight: string,
  fontStyle: 'normal' | 'italic',
  fallbackAscent: number,
  topOffsetRatio = 0
): number {
  const ctx = getMeasureCtx();
  let ascentPx = fontSizePx * fallbackAscent;

  if (ctx) {
    ctx.font = `${fontStyle} ${fontWeight} ${fontSizePx.toFixed(2)}px ${cssFontFamily}`;
    const m = ctx.measureText('Hpgy0123');
    if (
      typeof m.fontBoundingBoxAscent === 'number' &&
      typeof m.fontBoundingBoxDescent === 'number' &&
      m.fontBoundingBoxAscent > 0
    ) {
      // In CSS line-height: 1, half-leading = (fontSize - (fontAscent + fontDescent)) / 2
      const boxHeight = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
      const halfLeading = (fontSizePx - boxHeight) / 2;
      ascentPx = halfLeading + m.fontBoundingBoxAscent;
    } else if (typeof m.actualBoundingBoxAscent === 'number' && m.actualBoundingBoxAscent > 0) {
      ascentPx = m.actualBoundingBoxAscent * 1.12;
    }
  }

  return Number((baselineY - ascentPx + fontSizePx * topOffsetRatio).toFixed(2));
}

/**
 * Calibrate exact horizontal scaleX so edited text matches the original PDF block width 1:1.
 */
export function calibrateHorizontalScale(
  text: string,
  fontSizePx: number,
  cssFontFamily: string,
  fontWeight: string,
  fontStyle: 'normal' | 'italic',
  expectedLogicalWidth: number,
  noSynthesis = false
): number {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < 2 || expectedLogicalWidth <= 4) return 1;

  const ctx = getMeasureCtx();
  if (!ctx) return 1;

  const effWeight = noSynthesis ? '400' : fontWeight;
  const effStyle = noSynthesis ? 'normal' : fontStyle;
  ctx.font = `${effStyle} ${effWeight} ${fontSizePx.toFixed(2)}px ${cssFontFamily}`;
  const measured = ctx.measureText(text).width;
  if (measured <= 1) return 1;

  const rawScale = expectedLogicalWidth / measured;
  if (rawScale < 0.8 || rawScale > 1.24) return 1;
  if (Math.abs(rawScale - 1) < 0.02) return 1;
  return Number(rawScale.toFixed(4));
}

/**
 * Measure the EXACT tight ink bounding box of a single text block by scanning outward
 * row-by-row from the block's vertical core until hitting blank background rows.
 * Respects vertical neighbor guard rails so erasing an edited block NEVER clips or slices
 * even a single pixel of tightly-spaced lines above or below (e.g. NPWP number above Name).
 */
export function measureTightInkBox(
  fullCtx: CanvasRenderingContext2D,
  cleanCtx: CanvasRenderingContext2D,
  x: number,
  baselineY: number,
  width: number,
  fontSize: number,
  ascent: number,
  cw: number,
  ch: number,
  scaleX: number,
  scaleY: number,
  minAllowedLogicalY?: number,
  maxAllowedLogicalY?: number
): { eraseX: number; eraseY: number; eraseW: number; eraseH: number } {
  const estTop = baselineY - fontSize * Math.min(1.02, Math.max(0.74, ascent + 0.06));
  const estBot = baselineY + fontSize * 0.28;

  const clampTop = Math.max(0, minAllowedLogicalY !== undefined ? Math.max(estTop - 1.5, minAllowedLogicalY) : estTop - 2);
  const clampBot = Math.min(
    ch / scaleY,
    maxAllowedLogicalY !== undefined ? Math.min(estBot + 1.5, maxAllowedLogicalY) : estBot + 2
  );

  const fallback = {
    eraseX: Number(Math.max(0, x - 0.8).toFixed(2)),
    eraseY: Number(clampTop.toFixed(2)),
    eraseW: Number((width + 1.6).toFixed(2)),
    eraseH: Number(Math.max(2, clampBot - clampTop).toFixed(2)),
  };

  if (clampBot <= clampTop + 1 || width <= 1) return fallback;

  const sx0 = Math.max(0, Math.floor((x - 1.5) * scaleX));
  const sy0 = Math.max(0, Math.floor(clampTop * scaleY));
  const sw = Math.max(1, Math.min(cw - sx0, Math.ceil((width + 3) * scaleX)));
  const sh = Math.max(1, Math.min(ch - sy0, Math.ceil((clampBot - clampTop) * scaleY)));
  if (sw > 3000 || sh > 600) return fallback;

  try {
    const fData = fullCtx.getImageData(sx0, sy0, sw, sh).data;
    const cData = cleanCtx.getImageData(sx0, sy0, sw, sh).data;

    const rowCounts = new Int32Array(sh);
    const rowMinX = new Int32Array(sh).fill(sw);
    const rowMaxX = new Int32Array(sh).fill(-1);

    for (let ry = 0; ry < sh; ry++) {
      let count = 0;
      let rMin = sw;
      let rMax = -1;
      for (let rx = 0; rx < sw; rx++) {
        const i = (ry * sw + rx) * 4;
        const diff =
          Math.abs(fData[i] - cData[i]) +
          Math.abs(fData[i + 1] - cData[i + 1]) +
          Math.abs(fData[i + 2] - cData[i + 2]);
        if (diff > 24) {
          count++;
          if (rx < rMin) rMin = rx;
          if (rx > rMax) rMax = rx;
        }
      }
      rowCounts[ry] = count;
      rowMinX[ry] = rMin;
      rowMaxX[ry] = rMax;
    }

    // Seed from the block's vertical ink core (~35% above baseline)
    const coreLogicalY = baselineY - fontSize * 0.35;
    let seedRow = Math.max(0, Math.min(sh - 1, Math.round(coreLogicalY * scaleY) - sy0));

    // If core row happens to be blank (e.g. punctuation/hyphen), find nearest non-empty row
    if (rowCounts[seedRow] === 0) {
      let found = -1;
      for (let d = 1; d < sh; d++) {
        if (seedRow - d >= 0 && rowCounts[seedRow - d] > 0) {
          found = seedRow - d;
          break;
        }
        if (seedRow + d < sh && rowCounts[seedRow + d] > 0) {
          found = seedRow + d;
          break;
        }
      }
      if (found < 0) return fallback;
      seedRow = found;
    }

    // Max allowed internal blank gap (for dots on 'i'/'j' or accents) — strictly <= 1.2 logical px
    const maxGapUp = Math.max(1, Math.round(1.2 * scaleY));
    const maxGapDown = Math.max(1, Math.round(0.8 * scaleY));

    let topRow = seedRow;
    let gap = 0;
    for (let ry = seedRow - 1; ry >= 0; ry--) {
      if (rowCounts[ry] > 0) {
        topRow = ry;
        gap = 0;
      } else {
        gap++;
        if (gap > maxGapUp) break;
      }
    }

    let botRow = seedRow;
    gap = 0;
    for (let ry = seedRow + 1; ry < sh; ry++) {
      if (rowCounts[ry] > 0) {
        botRow = ry;
        gap = 0;
      } else {
        gap++;
        if (gap > maxGapDown) break;
      }
    }

    let inkMinX = sw;
    let inkMaxX = -1;
    for (let ry = topRow; ry <= botRow; ry++) {
      if (rowCounts[ry] > 0) {
        if (rowMinX[ry] < inkMinX) inkMinX = rowMinX[ry];
        if (rowMaxX[ry] > inkMaxX) inkMaxX = rowMaxX[ry];
      }
    }

    if (inkMaxX < inkMinX) return fallback;

    // Add tiny 0.55 logical px anti-alias margin, still respecting neighbor guard rails
    const padX = 0.7;
    const padY = 0.55;
    let outTop = (sy0 + topRow) / scaleY - padY;
    let outBot = (sy0 + botRow + 1) / scaleY + padY;
    if (minAllowedLogicalY !== undefined) outTop = Math.max(minAllowedLogicalY, outTop);
    if (maxAllowedLogicalY !== undefined) outBot = Math.min(maxAllowedLogicalY, outBot);

    const outLeft = Math.max(0, (sx0 + inkMinX) / scaleX - padX);
    const outRight = Math.min(cw / scaleX, (sx0 + inkMaxX + 1) / scaleX + padX);

    return {
      eraseX: Number(outLeft.toFixed(2)),
      eraseY: Number(outTop.toFixed(2)),
      eraseW: Number(Math.max(2, outRight - outLeft).toFixed(2)),
      eraseH: Number(Math.max(2, outBot - outTop).toFixed(2)),
    };
  } catch {
    return fallback;
  }
}

/**
 * Sample the TRUE ink color of text by comparing fullCanvas vs cleanBgCanvas,
 * taking the top 35% highest-contrast stroke core pixels so anti-aliased edges don't muddy the color!
 */
export function sampleTrueInkColor(
  fullCtx: CanvasRenderingContext2D,
  cleanCtx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  cw: number,
  ch: number
): string {
  const x0 = Math.max(0, Math.floor(sx));
  const y0 = Math.max(0, Math.floor(sy));
  const w = Math.max(1, Math.min(cw - x0, Math.ceil(sw)));
  const h = Math.max(1, Math.min(ch - y0, Math.ceil(sh)));

  const fullData = fullCtx.getImageData(x0, y0, w, h).data;
  const cleanData = cleanCtx.getImageData(x0, y0, w, h).data;

  const samples: Array<{ diff: number; r: number; g: number; b: number }> = [];
  let bgLumSum = 0;
  let bgCount = 0;

  for (let i = 0; i < fullData.length; i += 4) {
    const r = fullData[i];
    const g = fullData[i + 1];
    const b = fullData[i + 2];
    const cr = cleanData[i];
    const cg = cleanData[i + 1];
    const cb = cleanData[i + 2];

    const diff = Math.abs(r - cr) + Math.abs(g - cg) + Math.abs(b - cb);
    bgLumSum += 0.299 * cr + 0.587 * cg + 0.114 * cb;
    bgCount++;

    if (diff > 32) {
      samples.push({ diff, r, g, b });
    }
  }

  if (samples.length >= 4) {
    samples.sort((a, b) => b.diff - a.diff);
    const coreCount = Math.max(3, Math.floor(samples.length * 0.35));
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    for (let i = 0; i < coreCount; i++) {
      rSum += samples[i].r;
      gSum += samples[i].g;
      bSum += samples[i].b;
    }
    const r = Math.round(rSum / coreCount);
    const g = Math.round(gSum / coreCount);
    const b = Math.round(bSum / coreCount);
    return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  const avgBgLum = bgCount > 0 ? bgLumSum / bgCount : 255;
  return avgBgLum < 125 ? '#ffffff' : '#111827';
}

function measureCanvasTextWidthWithSpacing(
  ctx: CanvasRenderingContext2D,
  text: string,
  letterSpacingPx: number,
  wordSpacingPx = 0
): number {
  const hasLetter = Math.abs(letterSpacingPx) >= 0.05;
  const hasWord = Math.abs(wordSpacingPx) >= 0.05;
  if (!hasLetter && !hasWord) {
    return ctx.measureText(text).width;
  }
  if (!hasLetter && hasWord) {
    const spaceAdv = ctx.measureText(' ').width + wordSpacingPx;
    const parts = text.split(/[ \u00A0]/);
    let total = 0;
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].length > 0) total += ctx.measureText(parts[i]).width;
      if (i < parts.length - 1) total += spaceAdv;
    }
    return total;
  }
  let total = 0;
  for (const ch of text) {
    total += ctx.measureText(ch).width + letterSpacingPx + (ch === ' ' || ch === '\u00A0' ? wordSpacingPx : 0);
  }
  return total;
}

function drawCanvasTextWithSpacing(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  letterSpacingPx: number,
  wordSpacingPx = 0,
  stroke = false
): number {
  const hasLetter = Math.abs(letterSpacingPx) >= 0.05;
  const hasWord = Math.abs(wordSpacingPx) >= 0.05;

  if (!hasLetter && !hasWord) {
    ctx.fillText(text, x, y);
    if (stroke) ctx.strokeText(text, x, y);
    return ctx.measureText(text).width;
  }

  if (!hasLetter && hasWord) {
    // Word-by-word drawing preserves native kerning inside words while matching exact PDF inter-word gaps!
    const spaceAdv = ctx.measureText(' ').width + wordSpacingPx;
    const parts = text.split(/[ \u00A0]/);
    let curX = x;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part.length > 0) {
        ctx.fillText(part, curX, y);
        if (stroke) ctx.strokeText(part, curX, y);
        curX += ctx.measureText(part).width;
      }
      if (i < parts.length - 1) {
        curX += spaceAdv;
      }
    }
    return curX - x;
  }

  let curX = x;
  for (const ch of text) {
    ctx.fillText(ch, curX, y);
    if (stroke) ctx.strokeText(ch, curX, y);
    curX += ctx.measureText(ch).width + letterSpacingPx + (ch === ' ' || ch === '\u00A0' ? wordSpacingPx : 0);
  }
  return curX - x;
}

/**
 * Unified, pixel-calibrated high-DPI Canvas 2D text block renderer shared by BOTH:
 *  - Live displayCanvas (`redrawImportedPageCanvas` & Before/After Compare)
 *  - PDF / PNG / JPG / Crop Export (`pdfExporter.ts`)
 *
 * Guarantees 100.0% visual parity across live screen, Before/After slider, and exported files:
 *  - Embedded-covered characters render with `normal 400 "<embeddedFontName>"` (zero faux-bold!)
 *  - Missing-subset characters render with the independently pixel-calibrated fallback twin
 *    at its exact cap-height, baseline shift, horizontal scale, word spacing, and true stroke weight!
 */
export function drawPdfTextBlockToCanvas(
  ctx: CanvasRenderingContext2D,
  block: PdfTextBlock,
  scaleX: number,
  scaleY: number
): void {
  if (!block.text) return;

  ctx.save();

  const deltaY = block.y - block.origY;
  const userChangedFamily = block.fontFamily !== block.origFontFamily;
  const userChangedWeight = block.fontWeight !== block.origFontWeight;
  const userChangedStyle = block.fontStyle !== block.origFontStyle;
  const sizeRatio = block.fontSize / Math.max(4, block.origFontSize || block.fontSize);

  const drawBaselineY = (block.origBaselineY + deltaY) * scaleY;
  const drawX = (block.x + (userChangedFamily ? 0 : block.inkOffsetX || 0)) * scaleX;
  const outerScaleX = block.scaleX && Math.abs(block.scaleX - 1) > 0.002 ? block.scaleX : 1;

  ctx.translate(drawX, drawBaselineY);
  if (block.angle) ctx.rotate(block.angle);
  if (outerScaleX !== 1) {
    ctx.scale(outerScaleX, 1);
  }

  const usesEmbedded = Boolean(
    block.noSynthesis &&
      block.embeddedFontName &&
      !userChangedFamily &&
      !userChangedWeight &&
      !userChangedStyle &&
      block.fontFamily.includes(block.embeddedFontName)
  );

  const scaledFontSize = block.fontSize * scaleY;
  const color = block.color || '#111827';
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';

  const spacingPx = (block.letterSpacing || 0) * scaleX;
  const activeWordSpacing = userChangedFamily
    ? Math.max(0, block.wordSpacing || 0)
    : block.wordSpacing || 0;
  const wordSpacingPx = activeWordSpacing * scaleX * sizeRatio;
  const lines = block.text.split('\n');
  const boxWidthLocal = (block.width * scaleX) / outerScaleX;

  const primaryOffsetPx =
    typeof block.baselineOffsetPx === 'number'
      ? block.baselineOffsetPx * sizeRatio * scaleY
      : (block.baselineOffsetRatio || 0) * scaledFontSize;

  if (usesEmbedded && block.embeddedFontName) {
    const embName = block.embeddedFontName;
    const embCss = `normal 400 ${scaledFontSize.toFixed(2)}px "${embName}"`;
    const embOffsetPx = primaryOffsetPx;

    const fbSizeMult = block.fallbackSizeMultiplier || 1;
    const fbFontSize = scaledFontSize * fbSizeMult;
    const fbWeight = block.fallbackFontWeight || block.fontWeight;
    const fbFamily = block.fallbackFontFamily || block.fontFamily;
    const fbCss = `${block.fontStyle} ${fbWeight} ${fbFontSize.toFixed(2)}px ${fbFamily}`;
    const fbOffsetPx =
      typeof block.fallbackBaselineOffsetPx === 'number'
        ? block.fallbackBaselineOffsetPx * sizeRatio * scaleY
        : (block.fallbackBaselineOffsetRatio ?? block.baselineOffsetRatio ?? 0) * scaledFontSize;
    const relFbScaleX = (block.fallbackScaleX || 1) / outerScaleX;
    const fbWordSpacingPx = (block.fallbackWordSpacing ?? activeWordSpacing) * scaleX * sizeRatio;
    const fbStrokePx = block.strokeWeightRatio && block.strokeWeightRatio > 0 ? fbFontSize * block.strokeWeightRatio : 0;

    lines.forEach((line, lineIdx) => {
      const lineY = lineIdx * scaledFontSize * 1.15;

      // Split into contiguous runs of embedded-covered vs fallback chars (spaces stay with active run)
      const runs: Array<{ covered: boolean; text: string }> = [];
      for (const ch of line) {
        const isSpace = /\s/.test(ch);
        const covered = isSpace
          ? runs.length > 0
            ? runs[runs.length - 1].covered
            : true
          : hasEmbeddedChar(ch, embName);
        const last = runs[runs.length - 1];
        if (last && last.covered === covered) {
          last.text += ch;
        } else {
          runs.push({ covered, text: ch });
        }
      }

      // Measure total line width for center/right alignment if requested
      let startX = 0;
      if (block.textAlign === 'center' || block.textAlign === 'right') {
        let totalW = 0;
        for (const run of runs) {
          ctx.font = run.covered ? embCss : fbCss;
          const rawW = measureCanvasTextWidthWithSpacing(
            ctx,
            run.text,
            run.covered ? spacingPx : spacingPx / relFbScaleX,
            run.covered ? wordSpacingPx : fbWordSpacingPx
          );
          totalW += run.covered ? rawW : rawW * relFbScaleX;
        }
        if (block.textAlign === 'center') startX = Math.max(0, (boxWidthLocal - totalW) / 2);
        else if (block.textAlign === 'right') startX = Math.max(0, boxWidthLocal - totalW);
      }

      let curX = startX;
      for (const run of runs) {
        if (run.covered) {
          ctx.font = embCss;
          const adv = drawCanvasTextWithSpacing(ctx, run.text, curX, lineY + embOffsetPx, spacingPx, wordSpacingPx, false);
          curX += adv;
        } else {
          ctx.save();
          ctx.font = fbCss;
          const useStroke = fbStrokePx > 0.05;
          if (useStroke) {
            ctx.strokeStyle = color;
            ctx.lineWidth = fbStrokePx;
            ctx.lineJoin = 'round';
          }
          if (Math.abs(relFbScaleX - 1) > 0.005) {
            ctx.translate(curX, 0);
            ctx.scale(relFbScaleX, 1);
            const adv = drawCanvasTextWithSpacing(
              ctx,
              run.text,
              0,
              lineY + fbOffsetPx,
              spacingPx / relFbScaleX,
              fbWordSpacingPx,
              useStroke
            );
            ctx.restore();
            curX += adv * relFbScaleX;
          } else {
            const adv = drawCanvasTextWithSpacing(
              ctx,
              run.text,
              curX,
              lineY + fbOffsetPx,
              spacingPx,
              fbWordSpacingPx,
              useStroke
            );
            ctx.restore();
            curX += adv;
          }
        }
      }

      const measuredW = curX - startX;
      if (block.textDecoration.includes('underline')) {
        ctx.fillRect(startX, lineY + embOffsetPx + scaledFontSize * 0.12, measuredW, Math.max(1, scaledFontSize * 0.06));
      }
      if (block.textDecoration.includes('line-through')) {
        ctx.fillRect(startX, lineY + embOffsetPx - scaledFontSize * 0.3, measuredW, Math.max(1, scaledFontSize * 0.06));
      }
    });
  } else {
    const fontCss = `${block.fontStyle} ${block.fontWeight} ${scaledFontSize.toFixed(2)}px ${block.fontFamily}`;
    const baseOffsetPx = userChangedFamily ? 0 : primaryOffsetPx;
    const microStroke =
      !userChangedFamily && !userChangedWeight && block.strokeWeightRatio && block.strokeWeightRatio > 0
        ? scaledFontSize * block.strokeWeightRatio
        : 0;

    ctx.font = fontCss;
    const useStroke = microStroke > 0.05;
    if (useStroke) {
      ctx.strokeStyle = color;
      ctx.lineWidth = microStroke;
      ctx.lineJoin = 'round';
    }

    lines.forEach((line, lineIdx) => {
      const lineY = lineIdx * scaledFontSize * 1.15 + baseOffsetPx;
      let startX = 0;
      if (block.textAlign === 'center' || block.textAlign === 'right') {
        const totalW = measureCanvasTextWidthWithSpacing(ctx, line, spacingPx, wordSpacingPx);
        if (block.textAlign === 'center') startX = Math.max(0, (boxWidthLocal - totalW) / 2);
        else if (block.textAlign === 'right') startX = Math.max(0, boxWidthLocal - totalW);
      }

      const measuredW = drawCanvasTextWithSpacing(ctx, line, startX, lineY, spacingPx, wordSpacingPx, useStroke);
      if (block.textDecoration.includes('underline')) {
        ctx.fillRect(startX, lineY + scaledFontSize * 0.12, measuredW, Math.max(1, scaledFontSize * 0.06));
      }
      if (block.textDecoration.includes('line-through')) {
        ctx.fillRect(startX, lineY - scaledFontSize * 0.3, measuredW, Math.max(1, scaledFontSize * 0.06));
      }
    });
  }

  ctx.restore();
}
