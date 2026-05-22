/**
 * DeepfakeModel (WebWorker Wrapper)
 * 
 * Offloads heavy TensorFlow.js inference to a dedicated WebWorker.
 * The main thread simply crops the face and postMessages the ImageData.
 */

export class DeepfakeModel {
  constructor() {
    this.ready = false;
    this.modelScore = 1.0;
    this.scoreBuffer = [];
    this.BUFFER_SIZE = 10;
    
    // Throttling inference to maintain <200ms latency
    this.lastRunTs = 0;
    this.INFERENCE_INTERVAL_MS = 300; 

    // Create an offscreen canvas for face cropping
    this.canvas = document.createElement('canvas');
    this.canvas.width = 128;
    this.canvas.height = 128;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });

    // Initialize WebWorker
    try {
      this.worker = new Worker(new URL('./tfjsWorker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => {
        if (e.data.type === 'READY') {
          this.ready = true;
        } else if (e.data.type === 'RESULT') {
          this.scoreBuffer.push(e.data.score);
          if (this.scoreBuffer.length > this.BUFFER_SIZE) this.scoreBuffer.shift();
          this.modelScore = this.scoreBuffer.reduce((a, b) => a + b, 0) / this.scoreBuffer.length;
        } else if (e.data.type === 'ERROR') {
          console.error("TFJS Worker Error:", e.data.error);
        }
      };
    } catch (err) {
      console.error("Failed to initialize TFJS Worker:", err);
    }
  }

  async load() {
    if (!this.worker) return Promise.resolve(); // Fail gracefully
    
    this.worker.postMessage({ type: 'INIT' });

    return new Promise((resolve, reject) => {
      let timeout = setTimeout(() => {
        clearInterval(check);
        console.warn("TFJS WebWorker load timeout. Bypassing...");
        resolve(); // Resolve anyway so UI doesn't hang
      }, 10000); // 10 second timeout

      const check = setInterval(() => {
        if (this.ready) {
          clearInterval(check);
          clearTimeout(timeout);
          resolve();
        }
      }, 100);
    });
  }

  update(video, landmarks, ts) {
    if (!this.ready || !landmarks || landmarks.length === 0 || !this.worker) {
      return this._defaults();
    }

    if (ts - this.lastRunTs < this.INFERENCE_INTERVAL_MS) {
      return this._defaults();
    }
    
    this.lastRunTs = ts;

    try {
      // 1. Calculate face bounding box
      let minX = 9999, minY = 9999, maxX = -9999, maxY = -9999;
      for (const lm of landmarks) {
        if (lm.x < minX) minX = lm.x;
        if (lm.y < minY) minY = lm.y;
        if (lm.x > maxX) maxX = lm.x;
        if (lm.y > maxY) maxY = lm.y;
      }

      // Add 10% padding
      const padX = (maxX - minX) * 0.1;
      const padY = (maxY - minY) * 0.1;
      minX = Math.max(0, minX - padX);
      minY = Math.max(0, minY - padY);
      maxX = Math.min(1, maxX + padX);
      maxY = Math.min(1, maxY + padY);

      const vx = minX * video.videoWidth;
      const vy = minY * video.videoHeight;
      const vw = (maxX - minX) * video.videoWidth;
      const vh = (maxY - minY) * video.videoHeight;

      if (vw <= 0 || vh <= 0) return this._defaults();

      // 2. Crop and draw to 128x128 canvas
      this.ctx.drawImage(video, vx, vy, vw, vh, 0, 0, 128, 128);

      // 3. Get pixels and send to Worker
      const imageData = this.ctx.getImageData(0, 0, 128, 128);
      this.worker.postMessage({ type: 'PREDICT', imageData });

    } catch (err) {
      console.warn("DeepfakeModel crop skipped this frame:", err);
    }

    return this._defaults();
  }

  _calcConfidence() {
    return Math.round(this.modelScore * 100);
  }

  _defaults() {
    return {
      modelScore: this.modelScore,
      confidence: this._calcConfidence()
    };
  }

  destroy() {
    if (this.worker) this.worker.terminate();
  }
}

export default DeepfakeModel;
