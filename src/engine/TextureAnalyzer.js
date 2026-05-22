/**
 * TextureAnalyzer v2 — Liveness & Synthetic Face Detector
 *
 * Extracts the full face bounding box from landmarks, then runs:
 *   1. Luminance Variance  — smoothed skin → low variance → synthetic
 *   2. Sobel Edge Density  — perfectly clean edges → synthetic
 *   3. Local Contrast (LBP-lite) — uniform micro-texture → synthetic
 *   4. RGB Color Variation — over-uniform skin tone → synthetic
 *
 * Each sub-score 0–100 (100 = natural/human).
 * Final "Human Liveness Score" = weighted average, then EMA-smoothed.
 */

// ─────────────────────────────────────────────
//  Helpers
// ─────────────────────────────────────────────

/** Compute luminance for every pixel; return variance & mean */
function lumStats(data) {
  let sum = 0, count = 0;
  const lums = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 10) continue; // skip transparent
    const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    lums.push(l);
    sum += l;
    count++;
  }
  if (count < 4) return { variance: 0, mean: 0 };
  const mean = sum / count;
  const variance = lums.reduce((s, v) => s + (v - mean) ** 2, 0) / count;
  return { variance, mean };
}

/** Full Sobel edge density on grayscale patch */
function sobelEdgeDensity(data, w, h) {
  // Build luminance grid
  const L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    L[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }

  let edgeSum = 0, count = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const tl = L[(y - 1) * w + (x - 1)], tm = L[(y - 1) * w + x], tr = L[(y - 1) * w + (x + 1)];
      const ml = L[y * w + (x - 1)],                                  mr = L[y * w + (x + 1)];
      const bl = L[(y + 1) * w + (x - 1)], bm = L[(y + 1) * w + x], br = L[(y + 1) * w + (x + 1)];
      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tm - tr + bl + 2 * bm + br;
      edgeSum += Math.sqrt(gx * gx + gy * gy);
      count++;
    }
  }
  return count > 0 ? edgeSum / count : 0;
}

/** Local Binary Pattern-inspired local contrast (3×3 neighbourhood variance) */
function localContrastScore(data, w, h) {
  const L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    L[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }

  let totalVar = 0, count = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const centre = L[y * w + x];
      const neighbours = [
        L[(y-1)*w+(x-1)], L[(y-1)*w+x], L[(y-1)*w+(x+1)],
        L[y*w+(x-1)],                    L[y*w+(x+1)],
        L[(y+1)*w+(x-1)], L[(y+1)*w+x], L[(y+1)*w+(x+1)],
      ];
      const localMean = (neighbours.reduce((a, b) => a + b, 0) + centre) / 9;
      const localVar  = neighbours.reduce((s, v) => s + (v - localMean) ** 2, 0) / 8;
      totalVar += localVar;
      count++;
    }
  }
  return count > 0 ? totalVar / count : 0;
}

/** RGB channel variation — real skin has asymmetric R/G/B distributions */
function rgbVariation(data) {
  let sumR = 0, sumG = 0, sumB = 0;
  let sumR2 = 0, sumG2 = 0, sumB2 = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 10) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    sumR += r; sumG += g; sumB += b;
    sumR2 += r * r; sumG2 += g * g; sumB2 += b * b;
    n++;
  }
  if (n < 4) return { channelSpread: 0, intraVariance: 0 };

  const mR = sumR / n, mG = sumG / n, mB = sumB / n;

  // Inter-channel spread — real skin: R > G > B with asymmetric gaps
  const channelSpread = Math.abs(mR - mG) + Math.abs(mG - mB) + Math.abs(mR - mB);

  // Per-channel intra-variance — how much each channel varies across the patch
  const varR = sumR2 / n - mR * mR;
  const varG = sumG2 / n - mG * mG;
  const varB = sumB2 / n - mB * mB;
  const intraVariance = (varR + varG + varB) / 3;

  return { channelSpread, intraVariance };
}

// ─────────────────────────────────────────────
//  Class
// ─────────────────────────────────────────────

export class TextureAnalyzer {
  constructor() {
    this._canvas = document.createElement('canvas');
    this._ctx    = this._canvas.getContext('2d', { willReadFrequently: true });

    // Rolling history buffers (~3 s @ 30 fps)
    this.BUFFER  = 90;
    this._texBuf = [];
    this._edgeBuf= [];
    this._lcBuf  = [];
    this._cssBuf = [];  // channelSpread
    this._civBuf = [];  // intraVariance

    // Smoothed liveness score (EMA)
    this._emaLiveness = 100;
    this._canRead     = true;
  }

  /**
   * @param {HTMLVideoElement} video
   * @param {Array}            landmarks  MediaPipe normalised landmarks
   * @returns {Object}
   */
  update(video, landmarks) {
    if (!this._canRead || !video || !landmarks?.length) return this._defaults();

    const vW = video.videoWidth;
    const vH = video.videoHeight;
    if (!vW || !vH) return this._defaults();

    if (this._canvas.width !== vW || this._canvas.height !== vH) {
      this._canvas.width  = vW;
      this._canvas.height = vH;
    }

    // ── Draw frame ─────────────────────────────
    try {
      this._ctx.drawImage(video, 0, 0);
    } catch {
      this._canRead = false;
      return this._defaults();
    }

    // ── Compute face bounding box from landmarks ──
    // Use a broader set of face contour landmarks for coverage
    const FACE_CONTOUR = [
      10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
      397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
      172,  58, 132,  93, 234, 127, 162,  21,  54, 103,  67, 109,
      // inner landmarks for sampling
      1, 4, 168, 6, 197, 195, 5, 2, 164, 0, 17, 269, 270, 409,
      33, 133, 362, 263, 61, 291,
    ];

    let minX = 1, minY = 1, maxX = 0, maxY = 0;
    for (const idx of FACE_CONTOUR) {
      const lm = landmarks[idx];
      if (!lm) continue;
      if (lm.x < minX) minX = lm.x;
      if (lm.x > maxX) maxX = lm.x;
      if (lm.y < minY) minY = lm.y;
      if (lm.y > maxY) maxY = lm.y;
    }

    // Add 5% margin
    const margin = 0.03;
    minX = Math.max(0, minX - margin);
    minY = Math.max(0, minY - margin);
    maxX = Math.min(1, maxX + margin);
    maxY = Math.min(1, maxY + margin);

    const fx = Math.round(minX * vW);
    const fy = Math.round(minY * vH);
    const fw = Math.max(1, Math.round((maxX - minX) * vW));
    const fh = Math.max(1, Math.round((maxY - minY) * vH));

    if (fw < 20 || fh < 20) return this._defaults();

    // ── Read face pixels ───────────────────────
    let faceData;
    try {
      faceData = this._ctx.getImageData(fx, fy, fw, fh).data;
    } catch {
      this._canRead = false;
      return this._defaults();
    }

    // ── 1. Luminance variance ──────────────────
    const { variance: lumVar } = lumStats(faceData);

    // ── 2. Sobel edge density ──────────────────
    const edgeDensity = sobelEdgeDensity(faceData, fw, fh);

    // ── 3. Local contrast (micro-texture) ──────
    const localContrast = localContrastScore(faceData, fw, fh);

    // ── 4. RGB variation ────────────────────────
    const { channelSpread, intraVariance } = rgbVariation(faceData);



    // ── Buffer & smooth ─────────────────────────
    const push = (buf, val) => {
      buf.push(val);
      if (buf.length > this.BUFFER) buf.shift();
      return buf.reduce((a, b) => a + b, 0) / buf.length;
    };

    const sLumVar       = push(this._texBuf,  lumVar);
    const sEdge         = push(this._edgeBuf, edgeDensity);
    const sLocalContr   = push(this._lcBuf,   localContrast);
    const sChannelSpread= push(this._cssBuf,  channelSpread);
    const sIntraVar     = push(this._civBuf,  intraVariance);

    // ── 6. Background Context (Virtual Camera / Screen Re-capture) ──
    let bgPenalty = 0;
    try {
      const bgW = Math.min(60, Math.floor(vW * 0.1));
      const bgH = Math.min(60, Math.floor(vH * 0.1));
      let bgX = 10, bgY = 10;
      if (minX < 0.2 && minY < 0.2) bgX = vW - bgW - 10; // Use top-right if face is top-left
      
      const bgData = this._ctx.getImageData(bgX, bgY, bgW, bgH).data;
      const { variance: bgVar } = lumStats(bgData);
      const bgContrast = localContrastScore(bgData, bgW, bgH);
      
      // Real cameras have sensor noise (variance > 0.5).
      // Digitally inserted flat backgrounds or chroma-keys have near 0 variance.
      if (bgVar < 0.1) {
        bgPenalty += 30; // Highly likely a virtual green-screen
      }
      
      // If a camera is pointing at an LCD monitor, the background out-of-focus areas 
      // will exhibit extreme Moire patterns (massive local contrast).
      // Real out-of-focus backgrounds have very low local contrast.
      if (bgContrast > 80 && bgVar > 200) {
        bgPenalty += 40; // Screen recapture detected!
      }
    } catch(e) {}

    // ── Per-dimension sub-scores (0–100) ────────
    // Calibrated against real webcam vs. cartoon/avatar test data.

    // Luminance variance: real face ~60–400, cartoon ~2–20
    const texScore = Math.min(100, Math.max(0,
      sLumVar < 8   ? (sLumVar / 8) * 30          // 0–30
    : sLumVar < 40  ? 30 + ((sLumVar - 8) / 32) * 40  // 30–70
    :                  Math.min(100, 70 + ((sLumVar - 40) / 80) * 30)
    ));

    // Edge density: real face ~8–40, cartoon ~2–10 (very clean)
    const edgeScore = Math.min(100, Math.max(0,
      sEdge < 3  ? (sEdge / 3) * 25
    : sEdge < 12 ? 25 + ((sEdge - 3) / 9) * 45
    :               Math.min(100, 70 + ((sEdge - 12) / 20) * 30)
    ));

    // Local contrast / micro-texture: real ~15–80, cartoon ~0–8
    const lcScore = Math.min(100, Math.max(0,
      sLocalContr < 3  ? (sLocalContr / 3) * 20
    : sLocalContr < 20 ? 20 + ((sLocalContr - 3) / 17) * 50
    :                     Math.min(100, 70 + ((sLocalContr - 20) / 40) * 30)
    ));

    // Channel spread: real skin ~20–60, cartoon can be ~2–15 or very uniform
    const cssScore = Math.min(100, Math.max(0,
      sChannelSpread < 5  ? (sChannelSpread / 5) * 25
    : sChannelSpread < 25 ? 25 + ((sChannelSpread - 5) / 20) * 50
    :                        Math.min(100, 75 + ((sChannelSpread - 25) / 30) * 25)
    ));

    // Intra-channel variance: real skin ~150–600, cartoon ~5–60
    const civScore = Math.min(100, Math.max(0,
      sIntraVar < 15  ? (sIntraVar / 15) * 25
    : sIntraVar < 100 ? 25 + ((sIntraVar - 15) / 85) * 50
    :                    Math.min(100, 75 + ((sIntraVar - 100) / 200) * 25)
    ));

    // ── Weighted composite liveness score ───────
    // Weights: micro-texture & luminance most diagnostic, edges & color & rPPG supporting
    let rawLiveness =
      0.25 * texScore +
      0.15 * edgeScore +
      0.35 * lcScore  +
      0.15 * cssScore +
      0.10 * civScore;
      
    // Apply Background Penalties
    rawLiveness -= bgPenalty;

    // ── Geometric Proportions Check (3D Avatar / Filter Detection) ──
    const dist2D = (a, b) => Math.sqrt(((a.x - b.x) * vW)**2 + ((a.y - b.y) * vH)**2);
    if (landmarks[263] && landmarks[362] && landmarks[133] && landmarks[33] && landmarks[234] && landmarks[454]) {
      const leftEyeWidth = dist2D(landmarks[263], landmarks[362]);
      const rightEyeWidth = dist2D(landmarks[33], landmarks[133]);
      const faceWidth = dist2D(landmarks[234], landmarks[454]);
      
      const eyeToFaceRatio = faceWidth > 0 ? (leftEyeWidth + rightEyeWidth) / faceWidth : 0;
      
      // Normal human eye width is ~20% of face width each (total ~40%).
      // 3D animated avatars typically have enormous eyes (ratio > 48-55%).
      if (eyeToFaceRatio > 0.52) {
        rawLiveness = Math.min(rawLiveness, 15); // Severe penalty -> SYNTHETIC
      } else if (eyeToFaceRatio > 0.48) {
        rawLiveness = Math.min(rawLiveness, 40); // Penalty -> SUSPICIOUS/SYNTHETIC
      }
      
      // Check eye height (anime/3D characters often have very round/tall eyes)
      // Left eye top: 386, bottom: 374. Right eye top: 159, bottom: 145.
      if (landmarks[386] && landmarks[374] && landmarks[159] && landmarks[145]) {
        const leftEyeHeight = dist2D(landmarks[386], landmarks[374]);
        const rightEyeHeight = dist2D(landmarks[159], landmarks[145]);
        
        const leftRoundness = leftEyeWidth > 0 ? leftEyeHeight / leftEyeWidth : 0;
        const rightRoundness = rightEyeWidth > 0 ? rightEyeHeight / rightEyeWidth : 0;
        
        // Human eyes are usually almond-shaped (height is ~30-45% of width).
        // If eyes are perfectly round circles (height > 60% of width) it's likely a 3D avatar.
        if (leftRoundness > 0.65 || rightRoundness > 0.65) {
          rawLiveness = Math.min(rawLiveness, 20);
        }
      }
    }

    // EMA smoothing (α=0.06 → ~16-frame lag, prevents flicker)
    this._emaLiveness += (rawLiveness - this._emaLiveness) * 0.06;
    const liveness = Math.round(Math.max(0, Math.min(100, this._emaLiveness)));

    const suspicionScore = (100 - liveness) / 100;

    // ── Liveness classification ──────────────────
    let livenessStatus;
    if (liveness >= 72)      livenessStatus = 'HUMAN';
    else if (liveness >= 45) livenessStatus = 'SUSPICIOUS';
    else                     livenessStatus = 'SYNTHETIC';

    return {
      // Raw smoothed sub-scores
      textureVariance: +sLumVar.toFixed(2),
      edgeDensity:     +sEdge.toFixed(2),
      localContrast:   +sLocalContr.toFixed(2),
      colorVariance:   +sChannelSpread.toFixed(2),
      intraVariance:   +sIntraVar.toFixed(2),

      // Per-dimension 0–100 scores
      texScore:   Math.round(texScore),
      edgeScore:  Math.round(edgeScore),
      lcScore:    Math.round(lcScore),
      cssScore:   Math.round(cssScore),
      civScore:   Math.round(civScore),

      // Final composite
      livenessScore:  liveness,
      suspicionScore,
      livenessStatus,
      bgPenalty,
      canReadPixels:  true,
    };
  }

  _defaults() {
    return {
      textureVariance: 0,
      edgeDensity:     0,
      localContrast:   0,
      colorVariance:   0,
      intraVariance:   0,
      texScore:   100,
      edgeScore:  100,
      lcScore:    100,
      cssScore:   100,
      civScore:   100,
      bgPenalty:  0,
      livenessScore:  this._emaLiveness > 0 ? Math.round(this._emaLiveness) : 100,
      suspicionScore: 0,
      livenessStatus: 'HUMAN',
      canReadPixels:  this._canRead,
    };
  }

  reset() {
    this._texBuf = [];
    this._edgeBuf= [];
    this._lcBuf  = [];
    this._cssBuf = [];
    this._civBuf = [];
    this._emaLiveness = 100;
    this._canRead     = true;
  }
}

export default TextureAnalyzer;
