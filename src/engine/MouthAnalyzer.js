/* Mouth / lip landmark indices (MediaPipe 478-pt mesh) */
const MOUTH = {
  upperCenter: 13, lowerCenter: 14,
  leftCorner: 61,  rightCorner: 291,
  upperInner: [82, 312], lowerInner: [87, 317],
};

function dist(a, b) {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + ((a.z||0) - (b.z||0)) ** 2);
}

export class MouthAnalyzer {
  constructor() {
    this.marBuffer = [];
    this.activityBuffer = [];
    this.audioBuffer = [];
    this.prevMAR = null;
    
    this.SMOOTH_FRAMES = 5;
    this.BUFFER_SIZE = 120; // ~4 seconds
    
    // Baseline Calibration
    this.sessionStart = 0;
    this.baselineActivity = 0;
    this.calibrationActivities = [];
    this.CALIBRATION_TIME = 7000;
    
    this.currentSuspicion = 0;
  }

  update(landmarks, blendshapes, ts, audioVolume = 0, trustScore = 100) {
    if (!landmarks || landmarks.length < 468) return this._defaults();

    if (this.sessionStart === 0) this.sessionStart = ts;
    const isWarmingUp = (ts - this.sessionStart) < 5000;

    const lm = landmarks;

    /* MAR — Mouth Aspect Ratio */
    const vCenter = dist(lm[MOUTH.upperCenter], lm[MOUTH.lowerCenter]);
    const vLeft   = dist(lm[MOUTH.upperInner[0]], lm[MOUTH.lowerInner[0]]);
    const vRight  = dist(lm[MOUTH.upperInner[1]], lm[MOUTH.lowerInner[1]]);
    const h       = dist(lm[MOUTH.leftCorner], lm[MOUTH.rightCorner]);
    const rawMar  = h === 0 ? 0 : (vCenter + vLeft + vRight) / (3 * h);

    // Apply Moving Average for MAR
    this.marBuffer.push(rawMar);
    if (this.marBuffer.length > this.SMOOTH_FRAMES) this.marBuffer.shift();
    const mar = this.marBuffer.reduce((a, b) => a + b, 0) / this.marBuffer.length;

    // Track activity delta
    const delta = this.prevMAR !== null ? Math.abs(mar - this.prevMAR) : 0;
    this.prevMAR = mar;
    
    this.activityBuffer.push(delta);
    if (this.activityBuffer.length > this.BUFFER_SIZE) this.activityBuffer.shift();

    const avgActivity = this.activityBuffer.reduce((a, b) => a + b, 0) / this.activityBuffer.length;
    
    // Audio volume buffering
    this.audioBuffer.push(audioVolume);
    if (this.audioBuffer.length > this.BUFFER_SIZE) this.audioBuffer.shift();
    const avgAudio = this.audioBuffer.reduce((a, b) => a + b, 0) / this.audioBuffer.length;

    if (isWarmingUp) {
      this.calibrationActivities.push(avgActivity);
      this.baselineActivity = this.calibrationActivities.reduce((a, b) => a + b, 0) / this.calibrationActivities.length;
      return { mar, mouthActivity: avgActivity, audioSyncDrift: 0, suspicionScore: 0, status: 'Calibrating...' };
    } else if (trustScore > 80 && avgActivity < this.baselineActivity * 3) {
      // Slow adaptation
      this.baselineActivity = (this.baselineActivity * 0.999) + (avgActivity * 0.001);
    }

    let targetSuspicion = 0;
    let driftScore = 0;

    if (this.activityBuffer.length >= 90) { // Needs at least 3 seconds of data
      // Anomaly detection based on deviation from baseline
      if (avgActivity < this.baselineActivity * 0.1 && mar > 0.1) {
        targetSuspicion = 0.8;
      } else if (avgActivity > this.baselineActivity * 4.0 && this.baselineActivity > 0) {
        // Exaggerated robotic mouth movements vs baseline
        targetSuspicion = 0.7;
      } else if (avgActivity < 0.0001) {
        targetSuspicion = 0.5;
      }

      const mean = avgActivity;
      const variance = this.activityBuffer.reduce((s, v) => s + (v - mean) ** 2, 0) / this.activityBuffer.length;
      if (variance > this.baselineActivity * 0.5 && variance > 0.005) {
        targetSuspicion = Math.max(targetSuspicion, 0.6);
      }
      
      if (audioVolume !== null) {
        const normalizedAudio = Math.min(1.0, avgAudio / 50.0);
        const normalizedActivity = Math.min(1.0, avgActivity / Math.max(0.02, this.baselineActivity * 2));
        
        driftScore = Math.abs(normalizedAudio - normalizedActivity);
        
        if (driftScore > 0.7 && normalizedAudio > 0.5 && normalizedActivity < 0.1) {
           targetSuspicion = Math.max(targetSuspicion, 0.9);
        } else if (driftScore > 0.8 && normalizedActivity > 0.5 && normalizedAudio < 0.05) {
           targetSuspicion = Math.max(targetSuspicion, 0.6);
        }
      }
    }

    // Confidence Scaling based on closeness to baseline
    if (Math.abs(avgActivity - this.baselineActivity) < this.baselineActivity * 0.2) {
      targetSuspicion *= 0.5; // Reduce penalty if close to normal
    }

    this.currentSuspicion += (targetSuspicion - this.currentSuspicion) * 0.05;

    let status = 'Adaptive Mode: Active';
    if (this.currentSuspicion > 0.6) status = 'Movement Deviation';
    else if (this.currentSuspicion > 0.3) status = 'Warning';

    return {
      mar,
      mouthActivity: avgActivity,
      audioVolume: avgAudio,
      lipSyncDrift: typeof driftScore !== 'undefined' ? driftScore : 0,
      suspicionScore: this.currentSuspicion,
      status
    };
  }

  _defaults() {
    return { mar: 0, mouthActivity: 0, audioVolume: 0, suspicionScore: 0, status: 'Normal' };
  }
}

export default MouthAnalyzer;
