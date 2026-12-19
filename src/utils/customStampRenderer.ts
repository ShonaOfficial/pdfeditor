import type { CustomStampConfig, CustomStampStyle, SavedCustomStamp } from '../types/pdf';

const SAVED_STAMPS_STORAGE_KEY = 'purrpdf_saved_custom_stamps_v1';

export const STAMP_INK_COLORS = [
  { id: 'indigo', label: 'Indigo Tinta', hex: '#2B246E' },
  { id: 'purple', label: 'Ungu Stempel', hex: '#522682' },
  { id: 'blue', label: 'Biru Cap', hex: '#1E3A8A' },
  { id: 'red', label: 'Merah', hex: '#9F1B22' },
  { id: 'green', label: 'Hijau', hex: '#0F6B4E' },
  { id: 'black', label: 'Hitam Tinta', hex: '#23262F' },
] as const;

export const DEFAULT_CUSTOM_STAMP_BASE: CustomStampConfig = {
  style: 'box',
  color: '#2B246E',
  opacity: 0.94,
  rotation: 0,
  distress: true,
  doubleBorder: false,
  topArcText: 'PEMERINTAH KABUPATEN NUSANTARA',
  bottomArcText: 'DINAS ADMINISTRASI DAN KEPEGAWAIAN',
  centerLine1: 'SEKRETARIAT',
  centerLine2: 'KABUPATEN',
  showStars: true,
  primaryText: 'SHONA',
  secondaryText: 'NIP. 1234567890',
  namePrefix: 'NAMA :',
  idPrefix: 'NIP  :',
  showDivider: true,
  dividerStyle: 'solid',
  uppercase: true,
};

export const STAMP_QUICK_PRESETS: Array<{
  id: string;
  label: string;
  patch: Partial<CustomStampConfig>;
}> = [
  {
    id: 'nip-box',
    label: 'Kotak SHONA & NIP',
    patch: {
      style: 'box',
      color: '#2B246E',
      primaryText: 'SHONA',
      secondaryText: 'NIP. 1234567890',
      showDivider: true,
      dividerStyle: 'solid',
      uppercase: true,
      doubleBorder: false,
      rotation: 0,
    },
  },
  {
    id: 'shona-line',
    label: 'Garis SHONA',
    patch: {
      style: 'line',
      color: '#2B246E',
      primaryText: 'SHONA',
      secondaryText: 'NIP. 1234567890',
      showDivider: true,
      dividerStyle: 'dashed',
      uppercase: true,
      doubleBorder: false,
      rotation: 0,
    },
  },
  {
    id: 'round-instansi',
    label: 'Bulat Instansi',
    patch: {
      style: 'round',
      color: '#522682',
      topArcText: 'PEMERINTAH KABUPATEN NUSANTARA',
      bottomArcText: 'DINAS ADMINISTRASI DAN KEPEGAWAIAN',
      centerLine1: 'SEKRETARIAT',
      centerLine2: 'KABUPATEN',
      showStars: true,
      doubleBorder: true,
      rotation: 0,
    },
  },
  {
    id: 'labeled-nip',
    label: 'Label Nama : NIP',
    patch: {
      style: 'labeled',
      color: '#2B246E',
      namePrefix: 'NAMA :',
      idPrefix: 'NIP  :',
      primaryText: 'SHONA',
      secondaryText: '1234567890',
      showDivider: false,
      uppercase: true,
      rotation: 0,
    },
  },
];

export function getDefaultOverlaySizeForStamp(style: CustomStampStyle): {
  width: number;
  height: number;
} {
  if (style === 'round') {
    return { width: 170, height: 170 };
  }
  if (style === 'labeled') {
    return { width: 255, height: 74 };
  }
  if (style === 'box') {
    return { width: 255, height: 82 };
  }
  return { width: 220, height: 78 };
}

function hash2d(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function valueNoise2d(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const n00 = hash2d(xi * 57.0 + yi * 131.0);
  const n10 = hash2d((xi + 1) * 57.0 + yi * 131.0);
  const n01 = hash2d(xi * 57.0 + (yi + 1) * 131.0);
  const n11 = hash2d((xi + 1) * 57.0 + (yi + 1) * 131.0);
  const nx0 = n00 + (n10 - n00) * u;
  const nx1 = n01 + (n11 - n01) * u;
  return nx0 + (nx1 - nx0) * v;
}

/**
 * Adds authentic physical rubber-stamp ink characteristics:
 * - Soft paper-fiber ink bleed around letter edges (never harsh digital vectors)
 * - Subtle hand-pressure gradient (slightly firmer on left/upper corner)
 * - Sponge-pad density mottling & rich ink pooling along strokes
 * - Micro paper-tooth voids & delicate dry streaks inside ink strokes
 */
function applyRealisticStampInkTexture(sourceCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return sourceCanvas;

  // 1) Micro ink bleed / capillary absorption into paper fibers
  ctx.save();
  ctx.filter = 'blur(0.75px)';
  ctx.globalAlpha = 0.24;
  ctx.drawImage(sourceCanvas, 0, 0);
  ctx.restore();

  // 2) Tiny secondary crisp impression offset (subtle elastic rubber flex)
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.drawImage(sourceCanvas, 0.7, 0.4);
  ctx.restore();

  // 3) Main stamp impression
  ctx.save();
  ctx.globalAlpha = 0.96;
  ctx.drawImage(sourceCanvas, 0, 0);
  ctx.restore();

  // 4) Per-pixel organic sponge-pad density, pooling & hand-pressure variation
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const a = d[idx + 3];
      if (a < 8) continue;

      const nx = x / w;
      // Smooth multi-octave ink-pad mottling
      const coarse = valueNoise2d(x * 0.018, y * 0.018);
      const med = valueNoise2d(x * 0.075 + 13.7, y * 0.075 + 7.1);
      const fine = hash2d(x * 12.9898 + y * 78.233);
      const fiber = valueNoise2d(x * 0.22 + 3.1, y * 0.065 + 19.4);

      // Gentle diagonal thumb pressure (firm upper-left to slightly lighter right edge)
      const pressure = 0.87 + 0.13 * (1 - (nx * 0.52 + ny * 0.38));

      // Combine into realistic ink saturation factor
      let coverage = pressure * (0.76 + coarse * 0.22 + med * 0.16);

      // Occasional micro paper-tooth gaps (keeps letters completely readable)
      if (fine > 0.895 && med < 0.52) {
        coverage *= 0.28 + (fine - 0.895) * 3.0;
      } else if (fiber < 0.16 && coarse < 0.42) {
        coverage *= 0.62;
      }

      // Slight ink darkening where ink pools thickly
      const poolDark = Math.max(0.76, Math.min(1.06, 0.84 + coarse * 0.26 - med * 0.09));
      d[idx] = Math.max(0, Math.min(255, Math.round(d[idx] * poolDark)));
      d[idx + 1] = Math.max(0, Math.min(255, Math.round(d[idx + 1] * poolDark)));
      d[idx + 2] = Math.max(0, Math.min(255, Math.round(d[idx + 2] * poolDark)));

      const nextA = Math.max(0, Math.min(255, Math.round(a * Math.min(1.02, coverage))));
      d[idx + 3] = nextA;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // 5) Micro dry paper-fiber pinholes along borders and heavy glyphs
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const speckCount = Math.floor((w * h) / 420);
  for (let i = 0; i < speckCount; i++) {
    const px = hash2d(i * 3.17 + 1.3) * w;
    const py = hash2d(i * 5.71 + 4.9) * h;
    const rx = 0.35 + hash2d(i * 9.31 + 2.1) * 1.1;
    const ry = 0.3 + hash2d(i * 7.13 + 5.3) * 0.85;
    const ang = hash2d(i * 4.23) * Math.PI;
    const alpha = 0.12 + hash2d(i * 11.9 + 0.4) * 0.34;
    ctx.fillStyle = `rgba(0,0,0,${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(px, py, rx, ry, ang, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tiny subtle dry-ink hairlines simulating cotton paper weave
  const fiberCount = Math.floor(Math.min(180, (w * h) / 1700));
  ctx.lineCap = 'round';
  for (let i = 0; i < fiberCount; i++) {
    const fx = hash2d(i * 13.7 + 2.2) * w;
    const fy = hash2d(i * 19.3 + 6.4) * h;
    const len = 1.6 + hash2d(i * 23.1) * 4.4;
    const ang = hash2d(i * 31.7) * Math.PI * 2;
    ctx.strokeStyle = `rgba(0,0,0,${(0.14 + hash2d(i * 29.3) * 0.24).toFixed(3)})`;
    ctx.lineWidth = 0.55 + hash2d(i * 37.9) * 0.65;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.restore();

  return out;
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  color: string
) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  fontWeight: string,
  fontFamily: string,
  scaleX = 1
): number {
  let size = startSize;
  while (size > minSize) {
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    if (ctx.measureText(text).width * scaleX <= maxWidth) return size;
    size -= 1;
  }
  return minSize;
}

/**
 * Draws slightly condensed, tall rubber-stamp typography for authentic Indonesian official look.
 */
function drawStampText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fontWeight: string,
  fontSize: number,
  fontFamily: string,
  color: string,
  align: CanvasTextAlign,
  scaleX = 0.91
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scaleX, 1);
  ctx.fillStyle = color;
  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function drawArcText(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  cx: number,
  cy: number,
  radius: number,
  position: 'top' | 'bottom',
  maxSpanRad: number,
  baseFontSize: number,
  fontFamily: string,
  color: string
) {
  const text = rawText.trim();
  if (!text) return;

  const chars = Array.from(text);
  let fontSize = baseFontSize;
  const trackingFactor = 1.04;
  const charScaleX = 0.88;

  const measureSpan = (size: number) => {
    ctx.font = `700 ${size}px ${fontFamily}`;
    let total = 0;
    for (let i = 0; i < chars.length; i++) {
      total += ctx.measureText(chars[i]).width * charScaleX * trackingFactor;
    }
    return total / radius;
  };

  let totalAngle = measureSpan(fontSize);
  while (totalAngle > maxSpanRad && fontSize > 16) {
    fontSize -= 1;
    totalAngle = measureSpan(fontSize);
  }

  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `700 ${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let cursor = position === 'top' ? -Math.PI / 2 - totalAngle / 2 : Math.PI / 2 + totalAngle / 2;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const cw = ctx.measureText(ch).width * charScaleX * trackingFactor;
    const halfAng = cw / 2 / radius;

    if (position === 'top') {
      const a = cursor + halfAng;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
      ctx.rotate(a + Math.PI / 2);
      ctx.scale(charScaleX, 1);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
      cursor += cw / radius;
    } else {
      const a = cursor - halfAng;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
      ctx.rotate(a - Math.PI / 2);
      ctx.scale(charScaleX, 1);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
      cursor -= cw / radius;
    }
  }

  ctx.restore();
}

function drawDividerLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  thickness: number,
  color: string,
  style: 'solid' | 'dashed'
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = thickness;
  ctx.lineCap = style === 'dashed' ? 'butt' : 'square';
  if (style === 'dashed') {
    ctx.setLineDash([thickness * 3.0, thickness * 1.9]);
  } else {
    ctx.setLineDash([]);
  }
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

export function renderCustomStampDataUrl(config: CustomStampConfig): {
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  aspectRatio: number;
} {
  const fontFamily = '"Plus Jakarta Sans", "Arial Narrow", "Roboto Condensed", "Inter", system-ui, sans-serif';
  const color = config.color || '#2B246E';
  const rotationRad = ((config.rotation || 0) * Math.PI) / 180;

  let baseW = 860;
  let baseH = 260;

  if (config.style === 'round') {
    baseW = 620;
    baseH = 620;
  } else if (config.style === 'box') {
    baseW = 880;
    baseH = 264;
  } else if (config.style === 'labeled') {
    baseW = 900;
    baseH = 232;
  } else {
    baseW = 820;
    baseH = 256;
  }

  let art = document.createElement('canvas');
  art.width = baseW;
  art.height = baseH;
  const ctx = art.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, baseW, baseH);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;

    if (config.style === 'round') {
      const cx = baseW / 2;
      const cy = baseH / 2;
      const outerR = 286;
      const midR = 267;
      const innerR = 192;
      const textR = (midR + innerR) / 2;

      // Outer thick ring
      ctx.lineWidth = 10.5;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.stroke();

      // Double outer ring (authentic Indonesian dinas/instansi stamp)
      if (config.doubleBorder) {
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, midR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Inner circle
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
      ctx.stroke();

      // Curved Top & Bottom text (condensed official stamp proportions)
      const topStr = config.topArcText.trim().toUpperCase();
      const botStr = config.bottomArcText.trim().toUpperCase();
      const arcSpan = config.showStars ? Math.PI * 0.85 : Math.PI * 0.94;
      drawArcText(ctx, topStr, cx, cy, textR, 'top', arcSpan, 34, fontFamily, color);
      drawArcText(ctx, botStr, cx, cy, textR, 'bottom', arcSpan, 31, fontFamily, color);

      // Left & Right 5-point stars
      if (config.showStars) {
        drawStar(ctx, cx - textR, cy, 18, 7.2, color);
        drawStar(ctx, cx + textR, cy, 18, 7.2, color);
      }

      // Parallel horizontal divider lines cleanly spanning the inner circle
      const barYOffset = 79;
      const barHalfX = Math.sqrt(Math.max(0, innerR * innerR - barYOffset * barYOffset)) - 2;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx - barHalfX, cy - barYOffset);
      ctx.lineTo(cx + barHalfX, cy - barYOffset);
      ctx.moveTo(cx - barHalfX, cy + barYOffset);
      ctx.lineTo(cx + barHalfX, cy + barYOffset);
      ctx.stroke();

      // Center horizontal text (1 or 2 lines)
      const c1 = (config.uppercase ? config.centerLine1.toUpperCase() : config.centerLine1).trim();
      const c2 = (config.uppercase ? config.centerLine2.toUpperCase() : config.centerLine2).trim();
      const maxCenterW = (innerR - 22) * 2;
      const scaleX = 0.88;

      if (c1 && c2) {
        const s1 = fitFontSize(ctx, c1, maxCenterW, 52, 22, '800', fontFamily, scaleX);
        const s2 = fitFontSize(ctx, c2, maxCenterW, 52, 22, '800', fontFamily, scaleX);
        const unified = Math.min(s1, s2);
        drawStampText(ctx, c1, cx, cy - unified * 0.6, '800', unified, fontFamily, color, 'center', scaleX);
        drawStampText(ctx, c2, cx, cy + unified * 0.6, '800', unified, fontFamily, color, 'center', scaleX);
      } else if (c1 || c2) {
        const only = c1 || c2;
        const s = fitFontSize(ctx, only, maxCenterW, 58, 24, '800', fontFamily, scaleX);
        drawStampText(ctx, only, cx, cy, '800', s, fontFamily, color, 'center', scaleX);
      }
    } else if (config.style === 'box') {
      const padX = 28;
      const padY = 26;
      const bw = baseW - padX * 2;
      const bh = baseH - padY * 2;

      // Sharp crisp rectangular outer border like physical NIP stamp
      ctx.lineWidth = 10.5;
      ctx.lineJoin = 'miter';
      ctx.strokeRect(padX, padY, bw, bh);

      if (config.doubleBorder) {
        ctx.lineWidth = 3.5;
        ctx.strokeRect(padX + 12, padY + 12, bw - 24, bh - 24);
      }

      const name = (config.uppercase ? config.primaryText.toUpperCase() : config.primaryText).trim();
      const idNum = (config.uppercase ? config.secondaryText.toUpperCase() : config.secondaryText).trim();
      const innerMaxW = bw - (config.doubleBorder ? 76 : 56);
      const nameScaleX = 0.89;
      const idScaleX = 0.93;

      if (idNum) {
        const nameY = padY + bh * 0.36;
        const divY = padY + bh * 0.59;
        const idY = padY + bh * 0.785;

        if (name) {
          const nameSize = fitFontSize(ctx, name, innerMaxW, 74, 28, '800', fontFamily, nameScaleX);
          drawStampText(ctx, name, baseW / 2, nameY, '800', nameSize, fontFamily, color, 'center', nameScaleX);
        }

        if (config.showDivider) {
          const linePad = config.doubleBorder ? 34 : 26;
          drawDividerLine(ctx, padX + linePad, padX + bw - linePad, divY, 4.5, color, config.dividerStyle);
        }

        const idSize = fitFontSize(ctx, idNum, innerMaxW, 48, 22, '700', fontFamily, idScaleX);
        drawStampText(ctx, idNum, baseW / 2, idY, '700', idSize, fontFamily, color, 'center', idScaleX);
      } else if (name) {
        const nameSize = fitFontSize(ctx, name, innerMaxW, 82, 30, '800', fontFamily, nameScaleX);
        drawStampText(ctx, name, baseW / 2, padY + bh / 2, '800', nameSize, fontFamily, color, 'center', nameScaleX);
      }
    } else if (config.style === 'labeled') {
      const name = (config.uppercase ? config.primaryText.toUpperCase() : config.primaryText).trim();
      const idNum = (config.uppercase ? config.secondaryText.toUpperCase() : config.secondaryText).trim();
      const leftX = 34;
      const colonX = 216;
      const valueX = 248;
      const maxValueW = baseW - valueX - 30;
      const scaleX = 0.9;

      const prefix1 = (config.namePrefix || 'NAMA :').trim();
      const prefix2 = (config.idPrefix || 'NIP  :').trim();
      const labelOnly1 = prefix1.replace(/\s*:?\s*$/, '');
      const labelOnly2 = prefix2.replace(/\s*:?\s*$/, '');

      const fSize1 = name ? fitFontSize(ctx, name, maxValueW, 56, 26, '800', fontFamily, scaleX) : 48;
      const fSize2 = idNum ? fitFontSize(ctx, idNum, maxValueW, 50, 24, '700', fontFamily, 0.94) : 46;
      const rowY1 = 76;
      const rowY2 = 162;

      drawStampText(ctx, labelOnly1, leftX, rowY1, '800', 48, fontFamily, color, 'left', scaleX);
      drawStampText(ctx, ':', colonX, rowY1, '800', 48, fontFamily, color, 'left', 1);
      drawStampText(ctx, name, valueX, rowY1, '800', fSize1, fontFamily, color, 'left', scaleX);

      if (config.showDivider) {
        drawDividerLine(ctx, leftX, baseW - 30, 119, 4, color, config.dividerStyle);
      }

      drawStampText(ctx, labelOnly2, leftX, rowY2, '800', 48, fontFamily, color, 'left', scaleX);
      drawStampText(ctx, ':', colonX, rowY2, '800', 48, fontFamily, color, 'left', 1);
      drawStampText(ctx, idNum, valueX, rowY2, '700', fSize2, fontFamily, color, 'left', 0.94);
    } else {
      // 'line' — frameless official name / ----------- / NIP stamp
      const name = (config.uppercase ? config.primaryText.toUpperCase() : config.primaryText).trim();
      const idNum = (config.uppercase ? config.secondaryText.toUpperCase() : config.secondaryText).trim();
      const maxW = baseW - 76;
      const nameScaleX = 0.89;
      const idScaleX = 0.93;

      const nameY = idNum ? 78 : baseH / 2;
      const divY = 138;
      const idY = 190;

      let nameMeasuredW = 280;
      if (name) {
        const nameSize = fitFontSize(ctx, name, maxW, 84, 32, '800', fontFamily, nameScaleX);
        ctx.font = `800 ${nameSize}px ${fontFamily}`;
        nameMeasuredW = ctx.measureText(name).width * nameScaleX;
        drawStampText(ctx, name, baseW / 2, nameY, '800', nameSize, fontFamily, color, 'center', nameScaleX);
      }

      let idMeasuredW = 280;
      if (idNum) {
        const idSize = fitFontSize(ctx, idNum, maxW, 52, 24, '700', fontFamily, idScaleX);
        ctx.font = `700 ${idSize}px ${fontFamily}`;
        idMeasuredW = ctx.measureText(idNum).width * idScaleX;
        drawStampText(ctx, idNum, baseW / 2, idY, '700', idSize, fontFamily, color, 'center', idScaleX);
      }

      if (config.showDivider) {
        const lineW = Math.min(maxW, Math.max(360, Math.max(nameMeasuredW, idMeasuredW) + 96));
        const x1 = (baseW - lineW) / 2;
        const x2 = x1 + lineW;
        drawDividerLine(ctx, x1, x2, divY, 5.5, color, config.dividerStyle);
      }
    }

    if (config.distress) {
      art = applyRealisticStampInkTexture(art);
    }
  }

  // Rotate cleanly into final bounding box with opacity baked in
  const absCos = Math.abs(Math.cos(rotationRad));
  const absSin = Math.abs(Math.sin(rotationRad));
  const outW = Math.ceil(baseW * absCos + baseH * absSin);
  const outH = Math.ceil(baseW * absSin + baseH * absCos);

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const octx = out.getContext('2d');
  if (octx) {
    octx.clearRect(0, 0, outW, outH);
    octx.globalAlpha = Math.max(0.35, Math.min(1, config.opacity ?? 0.94));
    octx.translate(outW / 2, outH / 2);
    octx.rotate(rotationRad);
    octx.drawImage(art, -baseW / 2, -baseH / 2);
  }

  return {
    dataUrl: out.toDataURL('image/png'),
    naturalWidth: outW,
    naturalHeight: outH,
    aspectRatio: outW / Math.max(1, outH),
  };
}

export function loadSavedCustomStamps(): SavedCustomStamp[] {
  try {
    const raw = window.localStorage.getItem(SAVED_STAMPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistSavedCustomStamps(items: SavedCustomStamp[]): void {
  try {
    window.localStorage.setItem(SAVED_STAMPS_STORAGE_KEY, JSON.stringify(items.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

export function summarizeCustomStampTitle(config: CustomStampConfig): string {
  if (config.style === 'round') {
    return [config.centerLine1, config.centerLine2].filter(Boolean).join(' ').trim() || 'Stempel Bulat';
  }
  return config.primaryText.trim() || config.secondaryText.trim() || 'Stempel Nama';
}
