/**
 * StabilityAnalyzer
 * Tracks landmark position variance and spatial consistency.
 */

const KEY_INDICES = [
  1, 4, 5, 6, 10, 33, 61, 133, 152, 155, 159, 263, 291, 362, 385, 386, 400,
];

export class StabilityAnalyzer {
  constructor() {
    this.frameBuffer = []; // each entry: { positions, bboxCenter, landmarkCenter, ts }
    this.WINDOW_SIZE = 90; // frames (~3 s)
    
    // Baseline Calibration
    this.sessionStart = 0;
    this.baselineJitter = 0;
    this.calibrationJitters = [];
    this.isCalibrated = false;
    this.CALIBRATION_TIME = 7000;

    this.currentSuspicion = 0;
  }

  update(landmarks, ts, trustScore = 100) {
    if (!landmarks || landmarks.length < 468) return this._defaults();

    if (this.sessionStart === 0) this.sessionStart = ts;
    const isWarmingUp = (ts - this.sessionStart) < this.CALIBRATION_TIME;

    const positions = KEY_INDICES.map(i => ({
      x: landmarks[i].x,
      y: landmarks[i].y,
      z: landmarks[i].z || 0,
    }));

    // Bounding Box vs Landmark Center Spatial Consistency
    let minX = 1, minY = 1, maxX = 0, maxY = 0;
    let sumX = 0, sumY = 0;
    for (const lm of landmarks) {
      if (lm.x < minX) minX = lm.x;
      if (lm.y < minY) minY = lm.y;
      if (lm.x > maxX) maxX = lm.x;
      if (lm.y > maxY) maxY = lm.y;
      sumX += lm.x;
      sumY += lm.y;
    }
    
    const bboxCenter = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    const landmarkCenter = { x: sumX / landmarks.length, y: sumY / landmarks.length };

    this.frameBuffer.push({ positions, bboxCenter, landmarkCenter, ts });
    if (this.frameBuffer.length > this.WINDOW_SIZE) this.frameBuffer.shift();

    if (this.frameBuffer.length < 15) return this._defaults(); 

    const count = this.frameBuffer.length;
    let totalJitter = 0;
    let spatialMismatchSum = 0;

    for (let i = 1; i < count; i++) {
      const prev = this.frameBuffer[i - 1];
      const curr = this.frameBuffer[i];
      
      // Calculate jitter across key landmarks
      let frameJitter = 0;
      for (let k = 0; k < KEY_INDICES.length; k++) {
        const dx = curr.positions[k].x - prev.positions[k].x;
        const dy = curr.positions[k].y - prev.positions[k].y;
        frameJitter += Math.sqrt(dx * dx + dy * dy);
      }
      totalJitter += (frameJitter / KEY_INDICES.length);

      // Spatial consistency (BBox movement vs Landmark Center movement)
      const bboxDx = curr.bboxCenter.x - prev.bboxCenter.x;
      const bboxDy = curr.bboxCenter.y - prev.bboxCenter.y;
      const bboxDist = Math.sqrt(bboxDx * bboxDx + bboxDy * bboxDy);

      const lmDx = curr.landmarkCenter.x - prev.landmarkCenter.x;
      const lmDy = curr.landmarkCenter.y - prev.landmarkCenter.y;
      const lmDist = Math.sqrt(lmDx * lmDx + lmDy * lmDy);
      
      spatialMismatchSum += Math.abs(bboxDist - lmDist);
    }

    const avgJitter = totalJitter / (count - 1);
    const avgSpatialMismatch = spatialMismatchSum / (count - 1);

    // Dynamic Baseline Calibration
    if (isWarmingUp) {
      this.calibrationJitters.push(avgJitter);
      this.baselineJitter = this.calibrationJitters.reduce((a, b) => a + b, 0) / this.calibrationJitters.length;
      return { stabilityVariance: 0, jitterScore: avgJitter, suspicionScore: 0, status: 'Calibrating...' };
    } else {
      this.isCalibrated = true;
      if (trustScore > 80 && avgJitter < this.baselineJitter * 2) {
        // Adapt baseline slowly
        this.baselineJitter = (this.baselineJitter * 0.999) + (avgJitter * 0.001);
      }
    }

    let targetSuspicion = 0;

    // Use baseline jitter to normalize current jitter
    // If jitter is > 3x the baseline, flag anomaly
    if (avgJitter > this.baselineJitter * 3.0 && this.baselineJitter > 0) {
      targetSuspicion = Math.max(targetSuspicion, 0.7);
    } else if (avgJitter > this.baselineJitter * 2.0 && this.baselineJitter > 0) {
      targetSuspicion = Math.max(targetSuspicion, 0.4);
    }

    // Unnaturally rigid (0 jitter)
    if (avgJitter < 0.0001) targetSuspicion = Math.max(targetSuspicion, 0.5);

    // Spatial inconsistency (landmarks slide inside face bounding box)
    if (avgSpatialMismatch > 0.005) {
      targetSuspicion = Math.max(targetSuspicion, 0.9); // High probability tamper
    } else if (avgSpatialMismatch > 0.002) {
      targetSuspicion = Math.max(targetSuspicion, 0.5);
    }

    // Confidence Scaling
    if (Math.abs(avgJitter - this.baselineJitter) < this.baselineJitter * 0.2 && avgSpatialMismatch < 0.002) {
      targetSuspicion *= 0.5; // Reduce penalty if movement matches user pattern
    }

    // Smooth transition
    this.currentSuspicion += (targetSuspicion - this.currentSuspicion) * 0.05;

    let status = 'Stable';
    if (this.currentSuspicion > 0.6) status = 'Unstable';
    else if (this.currentSuspicion > 0.3) status = 'Rigid/Warning';

    return {
      stabilityVariance: avgSpatialMismatch, // repurposed to show mismatch in UI
      jitterScore: avgJitter,
      suspicionScore: this.currentSuspicion,
      status
    };
  }

  _defaults() {
    return { stabilityVariance: 0, jitterScore: 0, suspicionScore: 0, status: 'Stable' };
  }
}

export default StabilityAnalyzer;
