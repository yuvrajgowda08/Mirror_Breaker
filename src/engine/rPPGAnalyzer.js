export class RPPGAnalyzer {
  constructor() {
    this._canvas = document.createElement('canvas');
    this._ctx    = this._canvas.getContext('2d', { willReadFrequently: true });
    
    this.history = []; // Array of { r, g, b, ts, lum, motion }
    this.WINDOW_SIZE = 180; // 6 seconds at 30 fps
    
    // Gating thresholds
    this.MOTION_THRESHOLD = 0.05; // Reject if normalized landmark shift is too large
    this.LUM_THRESHOLD = 15;      // Reject if sudden lighting change
    
    this.prevLandmarks = null;
    this.status = 'Calibrating...';
    this.sqi = 0; // Signal Quality Index (0-100)
    this.bpm = 0;
    this.isReliable = false;
    
    this.frameCount = 0;
  }

  update(videoOrImageData, landmarks, timestamp) {
    this.frameCount++;
    if (!landmarks || landmarks.length < 468 || !videoOrImageData) return this._defaults();
    
    let imageData;
    if (videoOrImageData instanceof ImageData) {
      imageData = videoOrImageData;
    } else {
      // It's a video element
      const vW = videoOrImageData.videoWidth;
      const vH = videoOrImageData.videoHeight;
      if (!vW || !vH) return this._defaults();
      
      if (this._canvas.width !== vW || this._canvas.height !== vH) {
        this._canvas.width = vW;
        this._canvas.height = vH;
      }
      try {
        this._ctx.drawImage(videoOrImageData, 0, 0);
        imageData = this._ctx.getImageData(0, 0, vW, vH);
      } catch {
        return this._defaults();
      }
    }

    // 1. Motion Gate (Landmark displacement)
    let motion = 0;
    if (this.prevLandmarks) {
      let sumDisp = 0;
      for (let i = 0; i < 468; i+=10) {
        const dx = landmarks[i].x - this.prevLandmarks[i].x;
        const dy = landmarks[i].y - this.prevLandmarks[i].y;
        sumDisp += Math.sqrt(dx*dx + dy*dy);
      }
      motion = sumDisp / 47; // Avg displacement
    }
    this.prevLandmarks = landmarks;

    // 2. Extract ROI (Forehead + upper cheeks)
    // Avoid eyes/lips. Use specific MediaPipe indices.
    const roiIndices = [
      10, 338, 297, 332, 284, 251, 389, // Forehead top arc
      67, 103, 54, 21, 162, 127,        // Forehead bottom arc
      116, 117, 118, 100, 126, 142,     // Left upper cheek
      345, 346, 347, 329, 355, 371      // Right upper cheek
    ];

    let minX = 1, minY = 1, maxX = 0, maxY = 0;
    for (const idx of roiIndices) {
      const lm = landmarks[idx];
      if (lm.x < minX) minX = lm.x;
      if (lm.x > maxX) maxX = lm.x;
      if (lm.y < minY) minY = lm.y;
      if (lm.y > maxY) maxY = lm.y;
    }

    // Convert to pixel coords
    const w = imageData.width;
    const h = imageData.height;
    
    const pxMinX = Math.max(0, Math.floor(minX * w));
    const pxMaxX = Math.min(w - 1, Math.ceil(maxX * w));
    const pxMinY = Math.max(0, Math.floor(minY * h));
    const pxMaxY = Math.min(h - 1, Math.ceil(maxY * h));

    // Extract average RGB in ROI
    let sumR = 0, sumG = 0, sumB = 0;
    let count = 0;
    const data = imageData.data;
    
    // Very coarse sampling for speed (skip pixels)
    for (let y = pxMinY; y <= pxMaxY; y+=2) {
      for (let x = pxMinX; x <= pxMaxX; x+=2) {
        const i = (y * w + x) * 4;
        sumR += data[i];
        sumG += data[i+1];
        sumB += data[i+2];
        count++;
      }
    }

    if (count < 50) return this._defaults();

    const avgR = sumR / count;
    const avgG = sumG / count;
    const avgB = sumB / count;
    const lum = 0.299*avgR + 0.587*avgG + 0.114*avgB;

    // Normalize per channel to reduce lighting dependence
    const denom = avgR + avgG + avgB;
    const r_t = avgR / denom;
    const g_t = avgG / denom;
    const b_t = avgB / denom;

    this.history.push({ r: r_t, g: g_t, b: b_t, ts: timestamp, lum, motion });
    if (this.history.length > this.WINDOW_SIZE) this.history.shift();

    // 3. Process Window (every 4 frames to save compute)
    if (this.frameCount % 4 === 0 && this.history.length >= 45) {
      this._extractSignal();
    }

    return {
      bpm: this.bpm,
      sqi: this.sqi,
      status: this.status,
      isReliable: this.isReliable
    };
  }

  _extractSignal() {
    const N = this.history.length;
    
    // Check gating - Use average motion/lum instead of strict max, to tolerate small jitters
    let sumMotion = 0;
    let sumLumDelta = 0;
    for (let i = 1; i < N; i++) {
      sumMotion += this.history[i].motion;
      sumLumDelta += Math.abs(this.history[i].lum - this.history[i-1].lum);
    }
    const avgMotion = sumMotion / N;
    const avgLumDelta = sumLumDelta / N;

    // Relaxed thresholds
    if (avgMotion > 0.015 || avgLumDelta > 5) {
      this.status = 'Signal Unreliable (Motion/Lighting)';
      this.sqi = 0;
      this.isReliable = false;
      
      // Clear half the buffer to force quick recovery instead of waiting full 6s
      if (this.history.length > 60) {
         this.history.splice(0, Math.floor(this.history.length / 2));
      }
      return;
    }

    // POS Algorithm
    const S1 = new Float32Array(N);
    const S2 = new Float32Array(N);
    
    let meanS1 = 0, meanS2 = 0;
    for (let i = 0; i < N; i++) {
      const { r, g, b } = this.history[i];
      S1[i] = g - b;
      S2[i] = g + b - 2 * r;
      meanS1 += S1[i];
      meanS2 += S2[i];
    }
    meanS1 /= N; meanS2 /= N;

    let varS1 = 0, varS2 = 0;
    for (let i = 0; i < N; i++) {
      varS1 += (S1[i] - meanS1) ** 2;
      varS2 += (S2[i] - meanS2) ** 2;
    }
    varS1 /= N; varS2 /= N;

    const stdS1 = Math.sqrt(varS1) || 1;
    const stdS2 = Math.sqrt(varS2) || 1;
    const alpha = stdS1 / stdS2;

    const h = new Float32Array(N);
    let meanH = 0;
    for (let i = 0; i < N; i++) {
      h[i] = S1[i] + alpha * S2[i];
      meanH += h[i];
    }
    meanH /= N;

    // Detrend & calculate energy
    let energy = 0;
    let zeroCrossings = 0;
    for (let i = 0; i < N; i++) {
      h[i] = h[i] - meanH; // Zero mean
      energy += Math.abs(h[i]);
      if (i > 0 && h[i] >= 0 && h[i-1] < 0) zeroCrossings++;
    }

    // Bandpass heuristic (using zero crossings for fast dominant freq approx)
    // 0.7 Hz to 4.0 Hz
    const timeSpanSec = (this.history[N-1].ts - this.history[0].ts) / 1000;
    if (timeSpanSec <= 0) return;
    
    const hz = zeroCrossings / timeSpanSec;
    this.bpm = Math.round(hz * 60);

    // Calculate SQI
    // High energy = strong pulsatile signal (unless motion clipped, which we gated)
    // Valid human range 0.7 - 3.5 Hz
    let sqi = 0;
    if (hz >= 0.7 && hz <= 3.5 && energy > 0.0001) {
      // Very basic Peak-to-Noise heuristic:
      // Real pulse has consistent std dev. Synthetic is often flat or noisy.
      const amplitude = energy / N;
      if (amplitude > 0.0002 && amplitude < 0.01) {
        sqi = 100;
      } else if (amplitude > 0.00005) {
        sqi = 50;
      }
    }

    this.sqi = sqi;

    if (this.sqi > 80) {
      this.status = 'Valid';
      this.isReliable = true;
    } else if (this.sqi > 40) {
      this.status = 'Weak';
      this.isReliable = true;
    } else {
      this.status = 'Unreliable (Flat/Noisy)';
      this.isReliable = false;
    }
  }

  _defaults() {
    return {
      bpm: 0,
      sqi: 0,
      status: this.history.length < 45 ? 'Calibrating...' : 'Unreliable',
      isReliable: false
    };
  }
}

export default RPPGAnalyzer;
