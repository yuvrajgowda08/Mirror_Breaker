const RIGHT_EYE = { upper: [159, 158], lower: [145, 153], corners: [33, 133] };
const LEFT_EYE  = { upper: [386, 385], lower: [380, 373], corners: [362, 263] };

function dist(a, b) {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + ((a.z || 0) - (b.z || 0)) ** 2);
}

function calcEAR(lm, eye) {
  const v1 = dist(lm[eye.upper[0]], lm[eye.lower[0]]);
  const v2 = dist(lm[eye.upper[1]], lm[eye.lower[1]]);
  const h  = dist(lm[eye.corners[0]], lm[eye.corners[1]]);
  return h === 0 ? 0 : (v1 + v2) / (2 * h);
}

export class BlinkDetector {
  constructor() {
    this.EAR_THRESHOLD  = 0.23; // Will be dynamically calibrated
    
    // Smoothing
    this.rawEarBuffer   = [];
    this.SMOOTH_FRAMES  = 6; // Moving avg over 6 frames to ignore single-frame noise
    
    // Blink detection state
    this.framesBelowThreshold = 0;
    this.isBlinking     = false;
    this.lastBlinkTime  = 0;
    this.cooldownUntil  = 0;
    
    // History
    this.sessionStart   = 0;
    this.blinkHistory   = [];
    this.microBlinkHistory = []; // Track micro-blinks
    this.WINDOW         = 15000; // 15 second window for blink rate counting
    
    // Baseline Calibration
    this.calibrationEars = [];
    this.baselineEAR = 0.3; // Default
    this.baselineBlinkInterval = 4000; // Default ~4s
    this.CALIBRATION_TIME = 7000; // 7 seconds per user request
    
    // Suspicion state (smoothed)
    this.currentSuspicion = 0;
  }

  update(landmarks, blendshapes, ts, trustScore = 100) {
    if (!landmarks || landmarks.length < 468) return this._defaults();

    if (this.sessionStart === 0) {
      this.sessionStart = ts;
      this.lastBlinkTime = ts; // Assume normal state at start
    }

    const isWarmingUp = (ts - this.sessionStart) < this.CALIBRATION_TIME;

    const earR = calcEAR(landmarks, RIGHT_EYE);
    const earL = calcEAR(landmarks, LEFT_EYE);
    const rawEar = (earR + earL) / 2;

    // Apply Moving Average
    this.rawEarBuffer.push(rawEar);
    if (this.rawEarBuffer.length > this.SMOOTH_FRAMES) this.rawEarBuffer.shift();
    const smoothedEar = this.rawEarBuffer.reduce((a, b) => a + b, 0) / this.rawEarBuffer.length;

    // Calibration & Real-Time Adaptation
    if (isWarmingUp) {
      this.calibrationEars.push(smoothedEar);
      const sorted = [...this.calibrationEars].sort((a, b) => a - b);
      const p90 = sorted[Math.floor(sorted.length * 0.9)] || 0.3;
      this.baselineEAR = Math.max(0.20, p90);
      this.EAR_THRESHOLD = this.baselineEAR * 0.75; // 75% of open-eye baseline
      this.MICRO_EAR_THRESHOLD = this.baselineEAR * 0.85;

      return {
        earAverage: smoothedEar,
        blinkCount15s: 0,
        microBlinkCount15s: 0,
        timeSinceLastBlink: 0,
        suspicionScore: 0,
        status: 'Calibrating...'
      };
    } else if (trustScore > 80 && !this.isBlinking) {
      // Continuously update baseline slowly over time
      this.baselineEAR = (this.baselineEAR * 0.999) + (smoothedEar * 0.001);
      this.EAR_THRESHOLD = this.baselineEAR * 0.75;
      this.MICRO_EAR_THRESHOLD = this.baselineEAR * 0.85;
    }

    // Blink Detection Logic
    if (ts > this.cooldownUntil) {
      if (smoothedEar < this.EAR_THRESHOLD) {
        this.framesBelowThreshold++;
        // Require at least 3 consecutive frames
        if (this.framesBelowThreshold >= 3 && !this.isBlinking) {
          this.isBlinking = true;
          this.blinkHistory.push({ ts });
          const interval = ts - this.lastBlinkTime;
          if (interval > 500 && interval < 10000 && trustScore > 80) {
            // Update baseline blink interval
            this.baselineBlinkInterval = (this.baselineBlinkInterval * 0.8) + (interval * 0.2);
          }
          this.lastBlinkTime = ts;
        }
      } else {
        if (this.isBlinking) {
          // Blink finished
          this.isBlinking = false;
          this.cooldownUntil = ts + 400; // 400ms cooldown to avoid double counts
        } else if (this.framesBelowThreshold > 0 && smoothedEar < this.MICRO_EAR_THRESHOLD) {
           // A partial drop in EAR that didn't reach full threshold, but was below MICRO threshold
           this.microBlinkHistory.push({ ts });
           this.cooldownUntil = ts + 200;
        }
        this.framesBelowThreshold = 0;
      }
    } else {
      this.framesBelowThreshold = 0;
      this.isBlinking = false;
    }

    // Prune old history
    const cutoff = ts - this.WINDOW;
    this.blinkHistory = this.blinkHistory.filter(b => b.ts > cutoff);
    this.microBlinkHistory = this.microBlinkHistory.filter(b => b.ts > cutoff);

    // Metrics
    const blinkCount15s = this.blinkHistory.length;
    const microBlinkCount15s = this.microBlinkHistory.length;
    const noBlink = ts - this.lastBlinkTime;

    // Scoring (0 to 1) -> TrustScoreCalculator applies *30 weight
    let targetSuspicion = 0;
    let status = 'Normal';

    // Anomaly Detection Based on Deviation
    const maxInterval = this.baselineBlinkInterval * 2.5; 

    if (noBlink > Math.max(8000, maxInterval)) {
      targetSuspicion = 1.0; 
      status = 'No Blink Detected (Deviation)';
    } else if (microBlinkCount15s > 5) {
      targetSuspicion = 0.8;
      status = 'Abnormal (Micro-Blinks)';
    } else if (blinkCount15s >= 1 && blinkCount15s <= 2) {
      targetSuspicion = 0.5;
      status = 'Low Blink Rate';
    } else if (blinkCount15s > 10) {
      targetSuspicion = 0.5;
      status = 'Abnormal (High Rate)';
    } else {
      targetSuspicion = 0.0;
      status = 'Adaptive Mode: Active';
    }

    // Smooth transition of suspicion score (avoid instant jumps)
    this.currentSuspicion += (targetSuspicion - this.currentSuspicion) * 0.05;

    return {
      earAverage: smoothedEar,
      blinkCount15s: blinkCount15s,
      microBlinkCount15s: microBlinkCount15s,
      timeSinceLastBlink: noBlink,
      suspicionScore: this.currentSuspicion,
      status: status
    };
  }

  _defaults() {
    return {
      earAverage: 0.3,
      blinkCount15s: 0,
      microBlinkCount15s: 0,
      timeSinceLastBlink: 0,
      suspicionScore: 0,
      status: 'Normal'
    };
  }
}

export default BlinkDetector;
