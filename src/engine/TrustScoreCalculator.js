/**
 * TrustScoreCalculator v8 — AI Hybrid + Liveness Gate
 *
 * Final Score = 0.5 × Liveness Score  +  0.5 × Behavioral Score
 *
 * Hard override: livenessScore < 40  →  cap finalScore ≤ 35  ("Likely Fake")
 * Hysteresis state-machine prevents rapid UI flickering.
 */

export const LEVELS = {
  REAL:        { label: 'REAL',         color: '#00ff88' },
  SUSPICIOUS:  { label: 'SUSPICIOUS',   color: '#ffab00' },
  LIKELY_FAKE: { label: 'LIKELY FAKE',  color: '#ff1744' },
};

export class TrustScoreCalculator {
  constructor() {
    this.history     = [];
    this.MAX_HISTORY = 600;

    this.behavioralBuffer = [];
    this.modelBuffer      = [];
    this.BUFFER_SIZE      = 90; // ~3 s at 30 fps

    this.smoothedScore = 100;
    this.currentState  = LEVELS.REAL.label;
  }

  /**
   * @param {Object} blinkMetrics
   * @param {Object} mouthMetrics
   * @param {Object} stabilityMetrics
   * @param {Object} artifactMetrics
   * @param {Object} textureMetrics   — from TextureAnalyzer v2
   * @param {Object} aiModelResult
   * @param {Object} rppgMetrics      — from rPPGAnalyzer
   * @param {number} ts              — DOMHighResTimeStamp
   */
  calculate(blinkMetrics, mouthMetrics, stabilityMetrics, artifactMetrics, textureMetrics, aiModelResult, rppgMetrics, ts) {

    // ── 1. Behavioral suspicion → score ───────────
    const blinkS = blinkMetrics?.suspicionScore    ?? 0;
    const mouthS = mouthMetrics?.suspicionScore    ?? 0;
    const stabS  = stabilityMetrics?.suspicionScore ?? 0;
    const artS   = artifactMetrics?.suspicionScore  ?? 0;

    const rawBehavioral = Math.max(0, Math.min(100,
      100 - (blinkS * 35) - (mouthS * 30) - (stabS * 20) - (artS * 15)
    ));

    this.behavioralBuffer.push(rawBehavioral);
    if (this.behavioralBuffer.length > this.BUFFER_SIZE) this.behavioralBuffer.shift();
    const smoothedBehavioral = this.behavioralBuffer.reduce((a, b) => a + b, 0) / this.behavioralBuffer.length;

    // ── 2. Liveness score (from TextureAnalyzer) ──
    const rawLiveness = textureMetrics?.livenessScore ?? 100;

    // ── 3. AI model (tertiary reference metric) ───
    const rawModelScore = (aiModelResult?.modelScore ?? 1.0) * 100;
    this.modelBuffer.push(rawModelScore);
    if (this.modelBuffer.length > this.BUFFER_SIZE) this.modelBuffer.shift();

    // ── 4. rPPG Physiological Quality Gate ────────
    let rppgPenalty = 0;
    if (rppgMetrics) {
      if (rppgMetrics.status === 'Weak') rppgPenalty = 10;
      else if (rppgMetrics.status.startsWith('Unreliable')) rppgPenalty = 20;
    }
    const smoothedModel = this.modelBuffer.reduce((a, b) => a + b, 0) / this.modelBuffer.length;

    // ── 5. Hybrid Final Score ─────────────────────
    const rawHybrid = (0.5 * rawLiveness + 0.5 * smoothedBehavioral) - rppgPenalty;

    // Slow EMA to reduce UI chatter
    if (isNaN(this.smoothedScore) || this.smoothedScore === null) this.smoothedScore = 100;
    const safeHybrid = isNaN(rawHybrid) ? 100 : Math.max(0, rawHybrid);
    
    this.smoothedScore += (safeHybrid - this.smoothedScore) * 0.025;
    let finalScore = Math.round(this.smoothedScore);
    if (isNaN(finalScore)) finalScore = 100;

    // ── 5. Hard override ──────────────────────────
    //   Very low liveness → confirmed synthetic face
    if (rawLiveness < 40) {
      finalScore = Math.min(finalScore, 35);
    } else if (rawLiveness < 55) {
      finalScore = Math.min(finalScore, 55);
    }

    // ── 6. Hysteresis ─────────────────────────────
    let level = this._hysteresis(finalScore);
    let displayScore = finalScore;

    const isCalibrating = blinkMetrics?.status === 'Calibrating...' || mouthMetrics?.status === 'Calibrating...' || stabilityMetrics?.status === 'Calibrating...';
    if (isCalibrating) {
      level = { label: 'CALIBRATING...', color: '#666666' };
      displayScore = '--';
    }

    this.history.push({ ts, score: finalScore, level: level.label });
    if (this.history.length > this.MAX_HISTORY) this.history.shift();

    // ── 7. Liveness classification ────────────────
    const livenessStatus = textureMetrics?.livenessStatus ?? (
      rawLiveness < 40 ? 'SYNTHETIC' : rawLiveness < 72 ? 'SUSPICIOUS' : 'HUMAN'
    );

    // ── 8. Breakdown (for gauge bars) ─────────────
    const breakdown = {
      liveness:  rawLiveness,
      behavioral: Math.round(smoothedBehavioral),
      blink:     Math.round((1 - blinkS) * 100),
      mouth:     Math.round((1 - mouthS) * 100),
      stability: Math.round((1 - stabS) * 100),
      mar:       mouthMetrics?.mar ?? 0,
    };

    return {
      score:           displayScore,
      aiModelScore:    Math.round(smoothedModel),
      behavioralScore: Math.round(smoothedBehavioral),
      livenessScore:   Math.round(rawLiveness),
      livenessStatus,
      // Per-dimension texture sub-scores (for UI)
      livenessBreakdown: {
        texture: textureMetrics?.texScore  ?? 100,
        edges:   textureMetrics?.edgeScore ?? 100,
        micro:   textureMetrics?.lcScore   ?? 100,
        color:   textureMetrics?.cssScore  ?? 100,
      },
      level:     level.label,
      color:     level.color,
      breakdown,
      history:   this.history,
    };
  }

  _hysteresis(s) {
    // Promote upward slowly, demote downward quickly (security-first)
    if (this.currentState === LEVELS.REAL.label) {
      if (s < 58) this.currentState = LEVELS.SUSPICIOUS.label;
    } else if (this.currentState === LEVELS.SUSPICIOUS.label) {
      if (s > 72) this.currentState = LEVELS.REAL.label;
      else if (s < 38) this.currentState = LEVELS.LIKELY_FAKE.label;
    } else if (this.currentState === LEVELS.LIKELY_FAKE.label) {
      if (s > 52) this.currentState = LEVELS.SUSPICIOUS.label;
    }

    // Hard bounds
    if (s >= 82) this.currentState = LEVELS.REAL.label;
    if (s < 28)  this.currentState = LEVELS.LIKELY_FAKE.label;

    return Object.values(LEVELS).find(l => l.label === this.currentState) || LEVELS.SUSPICIOUS;
  }

  reset() {
    this.history          = [];
    this.behavioralBuffer = [];
    this.modelBuffer      = [];
    this.smoothedScore    = 100;
    this.currentState     = LEVELS.REAL.label;
  }
}

export default TrustScoreCalculator;
