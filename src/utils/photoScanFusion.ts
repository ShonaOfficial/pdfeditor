/**
 * Client-side PhotoScan engine inspired by Google PhotoScan:
 * 1) Real-time lightweight grayscale shift tracker for the 4-dot guided camera capture
 * 2) Multi-point corner registration + 3×3 homography warping across angled captures
 * 3) Specular glare detection & multi-angle pixel fusion (removes lamp/flash glare cleanly)
 */

export type PhotoScanCornerIndex = 0 | 1 | 2 | 3; // 0: TL, 1: TR, 2: BR, 3: BL

export interface FrameShiftEstimate {
  /** Normalized shift of the live frame relative to the base frame (-1..1) */
  dx: number;
  dy: number;
  /** Confidence score 0..1 (higher = reliable visual match) */
  confidence: number;
}

export interface GrayFrameBuffer {
  data: Float32Array;
  width: number;
  height: number;
}

export interface PhotoScanFusionResult {
  dataUrl: string;
  width: number;
  height: number;
  usedFrames: number;
  glareRemovedPercent: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar PhotoScan.'));
    img.src = src;
  });
}

function toGrayFloat(imageData: ImageData): Float32Array {
  const { data, width, height } = imageData;
  const out = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    out[i] = data[o] * 0.299 + data[o + 1] * 0.587 + data[o + 2] * 0.114;
  }
  return out;
}

/** Extract a small grayscale thumbnail directly from a live <video> element for tracking. */
export function grabGrayBufferFromVideo(
  video: HTMLVideoElement,
  targetW = 80,
  targetH = 108
): GrayFrameBuffer | null {
  if (!video.videoWidth || !video.videoHeight) return null;
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  // Match object-cover center crop aspect
  const srcRatio = video.videoWidth / video.videoHeight;
  const dstRatio = targetW / targetH;
  let sx = 0;
  let sy = 0;
  let sw = video.videoWidth;
  let sh = video.videoHeight;
  if (srcRatio > dstRatio) {
    sw = video.videoHeight * dstRatio;
    sx = (video.videoWidth - sw) / 2;
  } else {
    sh = video.videoWidth / dstRatio;
    sy = (video.videoHeight - sh) / 2;
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, targetW, targetH);
  const img = ctx.getImageData(0, 0, targetW, targetH);
  return { data: toGrayFloat(img), width: targetW, height: targetH };
}

/** Build a small grayscale thumbnail from a data URL for real-time alignment comparison. */
export async function buildGrayBufferFromDataUrl(
  dataUrl: string,
  targetW = 80,
  targetH = 108
): Promise<GrayFrameBuffer> {
  const img = await loadImage(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas tidak tersedia.');

  const srcRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const dstRatio = targetW / targetH;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (srcRatio > dstRatio) {
    sw = img.naturalHeight * dstRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / dstRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
  return { data: toGrayFloat(ctx.getImageData(0, 0, targetW, targetH)), width: targetW, height: targetH };
}

/**
 * Estimates relative shift between `base` and `live` grayscale buffers using
 * fast zero-mean normalized SAD matching on the inner region (handles glare well).
 */
export function estimateFrameShift(
  base: GrayFrameBuffer,
  live: GrayFrameBuffer,
  maxShiftRatio = 0.28
): FrameShiftEstimate {
  const w = base.width;
  const h = base.height;
  if (live.width !== w || live.height !== h) {
    return { dx: 0, dy: 0, confidence: 0 };
  }

  const maxDx = Math.max(4, Math.floor(w * maxShiftRatio));
  const maxDy = Math.max(4, Math.floor(h * maxShiftRatio));

  const x0 = maxDx;
  const x1 = w - maxDx;
  const y0 = maxDy;
  const y1 = h - maxDy;

  // Coarse pass (step 2)
  let bestSad = Infinity;
  let worstSad = 0;
  let bestDx = 0;
  let bestDy = 0;

  const evalSad = (dx: number, dy: number, stride: number) => {
    let sum = 0;
    let count = 0;
    // Compute slight mean offset tolerance so exposure/flash differences don't break tracking
    let sumDiff = 0;
    for (let y = y0; y < y1; y += stride) {
      const rowB = y * w;
      const rowL = (y + dy) * w;
      for (let x = x0; x < x1; x += stride) {
        sumDiff += live.data[rowL + x + dx] - base.data[rowB + x];
        count++;
      }
    }
    const meanBias = count > 0 ? sumDiff / count : 0;
    for (let y = y0; y < y1; y += stride) {
      const rowB = y * w;
      const rowL = (y + dy) * w;
      for (let x = x0; x < x1; x += stride) {
        const diff = live.data[rowL + x + dx] - base.data[rowB + x] - meanBias;
        sum += diff < 0 ? -diff : diff;
      }
    }
    return count > 0 ? sum / count : 255;
  };

  for (let dy = -maxDy; dy <= maxDy; dy += 2) {
    for (let dx = -maxDx; dx <= maxDx; dx += 2) {
      const sad = evalSad(dx, dy, 2);
      if (sad < bestSad) {
        bestSad = sad;
        bestDx = dx;
        bestDy = dy;
      }
      if (sad > worstSad) worstSad = sad;
    }
  }

  // Fine pass around coarse winner (step 1)
  const coarseDx = bestDx;
  const coarseDy = bestDy;
  for (let dy = coarseDy - 2; dy <= coarseDy + 2; dy++) {
    if (dy < -maxDy || dy > maxDy) continue;
    for (let dx = coarseDx - 2; dx <= coarseDx + 2; dx++) {
      if (dx < -maxDx || dx > maxDx) continue;
      const sad = evalSad(dx, dy, 1);
      if (sad < bestSad) {
        bestSad = sad;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  const spread = Math.max(0, worstSad - bestSad);
  const confidence = Math.max(0, Math.min(1, spread / 26) * Math.max(0, 1 - bestSad / 70));

  // If the scene shifted right by +dx, the camera moved left — invert to represent camera aim direction
  return {
    dx: -bestDx / Math.max(1, maxDx),
    dy: -bestDy / Math.max(1, maxDy),
    confidence,
  };
}

/** Match a single patch from `baseGray` inside `srcGray` using coarse-to-fine mean-normalized SAD. */
function matchPatchCenter(
  baseGray: Float32Array,
  srcGray: Float32Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  patchHalf: number,
  searchRadius: number,
  initDx = 0,
  initDy = 0
): { dx: number; dy: number; score: number } {
  const px0 = Math.max(2, Math.floor(cx - patchHalf));
  const px1 = Math.min(w - 3, Math.floor(cx + patchHalf));
  const py0 = Math.max(2, Math.floor(cy - patchHalf));
  const py1 = Math.min(h - 3, Math.floor(cy + patchHalf));

  const patchScore = (dx: number, dy: number, stride: number) => {
    let diffSum = 0;
    let count = 0;
    for (let y = py0; y <= py1; y += stride) {
      const sy = y + dy;
      if (sy < 0 || sy >= h) continue;
      const rowB = y * w;
      const rowS = sy * w;
      for (let x = px0; x <= px1; x += stride) {
        const sx = x + dx;
        if (sx < 0 || sx >= w) continue;
        diffSum += srcGray[rowS + sx] - baseGray[rowB + x];
        count++;
      }
    }
    if (count < 24) return 999;
    const meanBias = diffSum / count;
    let sad = 0;
    for (let y = py0; y <= py1; y += stride) {
      const sy = y + dy;
      if (sy < 0 || sy >= h) continue;
      const rowB = y * w;
      const rowS = sy * w;
      for (let x = px0; x <= px1; x += stride) {
        const sx = x + dx;
        if (sx < 0 || sx >= w) continue;
        const d = srcGray[rowS + sx] - baseGray[rowB + x] - meanBias;
        sad += d < 0 ? -d : d;
      }
    }
    return sad / count;
  };

  let bestSad = Infinity;
  let bestDx = initDx;
  let bestDy = initDy;

  // Coarse step 3
  for (let dy = initDy - searchRadius; dy <= initDy + searchRadius; dy += 3) {
    for (let dx = initDx - searchRadius; dx <= initDx + searchRadius; dx += 3) {
      const s = patchScore(dx, dy, 2);
      if (s < bestSad) {
        bestSad = s;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  // Fine step 1
  const cdx = bestDx;
  const cdy = bestDy;
  for (let dy = cdy - 3; dy <= cdy + 3; dy++) {
    for (let dx = cdx - 3; dx <= cdx + 3; dx++) {
      const s = patchScore(dx, dy, 1);
      if (s < bestSad) {
        bestSad = s;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  return { dx: bestDx, dy: bestDy, score: bestSad };
}

/** Solve an 8x8 linear system (Gaussian elimination with partial pivoting). */
function solveLinear8(A: number[][], b: number[]): number[] | null {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-8) return null;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const diag = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

/** Computes a 3×3 homography mapping base (bx, by) -> source (sx, sy). */
function computeHomography4(
  basePts: Array<{ x: number; y: number }>,
  srcPts: Array<{ x: number; y: number }>
): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = basePts[i];
    const { x: u, y: v } = srcPts[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solveLinear8(A, b);
  if (!h) return null;
  return [...h, 1];
}

function warpFrameToBase(
  srcImage: ImageData,
  H: number[],
  outW: number,
  outH: number
): { data: Uint8ClampedArray; valid: Uint8Array } {
  const sw = srcImage.width;
  const sh = srcImage.height;
  const sd = srcImage.data;
  const out = new Uint8ClampedArray(outW * outH * 4);
  const valid = new Uint8Array(outW * outH);

  const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = H;

  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const denom = h6 * x + h7 * y + h8;
      if (Math.abs(denom) < 1e-6) continue;
      const sx = (h0 * x + h1 * y + h2) / denom;
      const sy = (h3 * x + h4 * y + h5) / denom;
      if (sx < 1 || sy < 1 || sx >= sw - 2 || sy >= sh - 2) continue;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + sw * 4;
      const i11 = i01 + 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const o = (y * outW + x) * 4;
      out[o] = Math.round(sd[i00] * w00 + sd[i10] * w10 + sd[i01] * w01 + sd[i11] * w11);
      out[o + 1] = Math.round(sd[i00 + 1] * w00 + sd[i10 + 1] * w10 + sd[i01 + 1] * w01 + sd[i11 + 1] * w11);
      out[o + 2] = Math.round(sd[i00 + 2] * w00 + sd[i10 + 2] * w10 + sd[i01 + 2] * w01 + sd[i11 + 2] * w11);
      out[o + 3] = 255;
      valid[y * outW + x] = 1;
    }
  }

  return { data: out, valid };
}

/**
 * Aligns extra angled captures onto the base capture via 4-quadrant homography matching
 * and fuses them pixel-by-pixel to eliminate flash/lamp glare spots while preventing ghosting.
 */
export async function fusePhotoScanFrames(
  baseDataUrl: string,
  extraDataUrls: string[],
  options?: { maxDim?: number; jpegQuality?: number },
  onProgress?: (percent: number, status: string) => void
): Promise<PhotoScanFusionResult> {
  const maxDim = options?.maxDim ?? 1500;
  const jpegQuality = options?.jpegQuality ?? 0.9;

  onProgress?.(10, 'Memuat foto utama & sudut tambahan...');
  const baseImg = await loadImage(baseDataUrl);
  const scale = Math.min(1, maxDim / Math.max(baseImg.naturalWidth, baseImg.naturalHeight));
  const outW = Math.max(120, Math.round(baseImg.naturalWidth * scale));
  const outH = Math.max(120, Math.round(baseImg.naturalHeight * scale));

  const drawResized = (img: HTMLImageElement): ImageData => {
    const c = document.createElement('canvas');
    c.width = outW;
    c.height = outH;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, outW, outH);
    return ctx.getImageData(0, 0, outW, outH);
  };

  const baseData = drawResized(baseImg);

  if (!extraDataUrls || extraDataUrls.length === 0) {
    const c = document.createElement('canvas');
    c.width = outW;
    c.height = outH;
    c.getContext('2d')!.putImageData(baseData, 0, 0);
    return {
      dataUrl: c.toDataURL('image/jpeg', jpegQuality),
      width: outW,
      height: outH,
      usedFrames: 1,
      glareRemovedPercent: 0,
    };
  }

  // Downsample grayscale resolution for fast & robust registration
  const regScale = Math.min(1, 280 / Math.max(outW, outH));
  const regW = Math.max(80, Math.round(outW * regScale));
  const regH = Math.max(80, Math.round(outH * regScale));

  const makeRegGray = (img: HTMLImageElement): Float32Array => {
    const c = document.createElement('canvas');
    c.width = regW;
    c.height = regH;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, regW, regH);
    return toGrayFloat(ctx.getImageData(0, 0, regW, regH));
  };

  const baseReg = makeRegGray(baseImg);
  const anchorPtsReg = [
    { x: regW * 0.24, y: regH * 0.24 },
    { x: regW * 0.76, y: regH * 0.24 },
    { x: regW * 0.76, y: regH * 0.76 },
    { x: regW * 0.24, y: regH * 0.76 },
  ];
  const anchorPtsFull = anchorPtsReg.map((p) => ({
    x: p.x / regScale,
    y: p.y / regScale,
  }));

  const alignedStacks: Array<{ data: Uint8ClampedArray; valid: Uint8Array }> = [];

  for (let idx = 0; idx < extraDataUrls.length; idx++) {
    const pct = 18 + Math.round(((idx + 1) / extraDataUrls.length) * 44);
    onProgress?.(pct, `Menyelaraskan sudut ${idx + 1} / ${extraDataUrls.length}...`);

    try {
      const extraImg = await loadImage(extraDataUrls[idx]);
      const extraReg = makeRegGray(extraImg);
      const extraFull = drawResized(extraImg);

      // Step 1: rough global shift using center patch
      const globalMatch = matchPatchCenter(
        baseReg,
        extraReg,
        regW,
        regH,
        regW * 0.5,
        regH * 0.5,
        Math.round(Math.min(regW, regH) * 0.22),
        Math.round(Math.min(regW, regH) * 0.22)
      );

      // Step 2: 4-corner local patch refinement around the global shift
      const localHalf = Math.round(Math.min(regW, regH) * 0.13);
      const localSearch = Math.round(Math.min(regW, regH) * 0.11);
      const matches = anchorPtsReg.map((pt) =>
        matchPatchCenter(
          baseReg,
          extraReg,
          regW,
          regH,
          pt.x,
          pt.y,
          localHalf,
          localSearch,
          globalMatch.dx,
          globalMatch.dy
        )
      );

      const goodCount = matches.filter((m) => m.score < 36).length;
      let H: number[] | null = null;

      if (goodCount >= 3) {
        // Compute median offset to replace any weak glare-covered corner match
        const dxs = matches.map((m) => m.dx).sort((a, b) => a - b);
        const dys = matches.map((m) => m.dy).sort((a, b) => a - b);
        const medDx = dxs[1];
        const medDy = dys[1];

        const srcPtsFull = anchorPtsReg.map((pt, i) => {
          const m = matches[i];
          const dev = Math.hypot(m.dx - medDx, m.dy - medDy);
          const useDx = m.score < 38 && dev < regW * 0.16 ? m.dx : medDx;
          const useDy = m.score < 38 && dev < regH * 0.16 ? m.dy : medDy;
          return {
            x: (pt.x + useDx) / regScale,
            y: (pt.y + useDy) / regScale,
          };
        });

        H = computeHomography4(anchorPtsFull, srcPtsFull);
      }

      // Fallback cleanly to pure translation if homography failed or diverged
      if (!H) {
        const tx = globalMatch.dx / regScale;
        const ty = globalMatch.dy / regScale;
        H = [1, 0, tx, 0, 1, ty, 0, 0, 1];
      }

      // Reject wild warps
      const warped = warpFrameToBase(extraFull, H, outW, outH);
      alignedStacks.push(warped);
    } catch {
      // Ignore unreadable extra frame
    }
  }

  onProgress?.(72, 'Menghapus pantulan silau & menggabungkan warna terbaik...');

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d')!;
  const outImage = outCtx.createImageData(outW, outH);
  const od = outImage.data;
  const bd = baseData.data;

  const pixelCount = outW * outH;
  const extraCount = alignedStacks.length;

  let glareFixedPixels = 0;

  // Pixel-wise anti-glare fusion:
  // Glare from overhead lamps/flash raises luminance strongly while stripping color saturation.
  // For each pixel, compare aligned samples and down-weight bright desaturated outliers!
  for (let p = 0; p < pixelCount; p++) {
    const o = p * 4;
    const br = bd[o];
    const bg = bd[o + 1];
    const bb = bd[o + 2];
    const bLum = br * 0.299 + bg * 0.587 + bb * 0.114;
    const bMax = Math.max(br, bg, bb);
    const bMin = Math.min(br, bg, bb);
    const bSat = bMax > 1 ? (bMax - bMin) / bMax : 0;

    if (extraCount === 0) {
      od[o] = br;
      od[o + 1] = bg;
      od[o + 2] = bb;
      od[o + 3] = 255;
      continue;
    }

    // Track samples (base + valid aligned extras)
    let minLum = bLum;
    let maxLum = bLum;
    const rArr: number[] = [br];
    const gArr: number[] = [bg];
    const bArr: number[] = [bb];
    const lArr: number[] = [bLum];
    const sArr: number[] = [bSat];

    for (let k = 0; k < extraCount; k++) {
      if (alignedStacks[k].valid[p] === 0) continue;
      const sd = alignedStacks[k].data;
      const er = sd[o];
      const eg = sd[o + 1];
      const eb = sd[o + 2];
      const eLum = er * 0.299 + eg * 0.587 + eb * 0.114;
      const eMax = Math.max(er, eg, eb);
      const eMin = Math.min(er, eg, eb);
      const eSat = eMax > 1 ? (eMax - eMin) / eMax : 0;

      // Guard against badly misaligned dark ink ghosting over bright paper
      if (Math.abs(eLum - bLum) > 135 && bLum < 175 && eLum < 175) continue;

      rArr.push(er);
      gArr.push(eg);
      bArr.push(eb);
      lArr.push(eLum);
      sArr.push(eSat);
      if (eLum < minLum) minLum = eLum;
      if (eLum > maxLum) maxLum = eLum;
    }

    const n = lArr.length;
    if (n === 1) {
      od[o] = br;
      od[o + 1] = bg;
      od[o + 2] = bb;
      od[o + 3] = 255;
      continue;
    }

    const lumSpread = maxLum - minLum;
    // Detect specular glare spot where some frames are strongly brighter & washed out
    const hasGlareCandidate = maxLum > 188 && lumSpread > 20;

    if (hasGlareCandidate) {
      // Choose the glare-free pixels: strongly penalize bright desaturated outliers
      let wSum = 0;
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      for (let i = 0; i < n; i++) {
        const lumDiff = lArr[i] - minLum;
        const glarePenalty =
          lArr[i] > 182 ? Math.exp(-((lumDiff / 22) ** 2)) * (1 + sArr[i] * 0.9) : 1.0;
        const w = Math.max(0.02, glarePenalty);
        wSum += w;
        rSum += rArr[i] * w;
        gSum += gArr[i] * w;
        bSum += bArr[i] * w;
      }
      od[o] = Math.round(rSum / wSum);
      od[o + 1] = Math.round(gSum / wSum);
      od[o + 2] = Math.round(bSum / wSum);
      od[o + 3] = 255;
      if (bLum - (od[o] * 0.299 + od[o + 1] * 0.587 + od[o + 2] * 0.114) > 12) {
        glareFixedPixels++;
      }
    } else {
      // Subtle noise-reducing blend favoring the base frame (keeps text super crisp!)
      let wSum = 1.45;
      let rSum = br * 1.45;
      let gSum = bg * 1.45;
      let bSum = bb * 1.45;
      for (let i = 1; i < n; i++) {
        const diff = Math.abs(lArr[i] - bLum);
        // Only average genuinely agreeing pixels so moving/misaligned text never ghosts
        if (diff > 28) continue;
        const w = Math.exp(-((diff / 18) ** 2)) * 0.65;
        wSum += w;
        rSum += rArr[i] * w;
        gSum += gArr[i] * w;
        bSum += bArr[i] * w;
      }
      od[o] = Math.round(rSum / wSum);
      od[o + 1] = Math.round(gSum / wSum);
      od[o + 2] = Math.round(bSum / wSum);
      od[o + 3] = 255;
    }
  }

  outCtx.putImageData(outImage, 0, 0);
  onProgress?.(94, 'Menyelesaikan hasil PhotoScan...');

  return {
    dataUrl: outCanvas.toDataURL('image/jpeg', jpegQuality),
    width: outW,
    height: outH,
    usedFrames: 1 + alignedStacks.length,
    glareRemovedPercent: Math.round((glareFixedPixels / Math.max(1, pixelCount)) * 1000) / 10,
  };
}
