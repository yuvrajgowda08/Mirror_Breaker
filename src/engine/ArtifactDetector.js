/**
 * ArtifactDetector — v2 (recalibrated for phone-screen animated faces)
 *
 * Signals that work even when viewing a phone screen through a webcam:
 *  1. Blendshape noise — lower threshold (phone compression still < human noise)
 *  2. EAR stability — animated open eyes are too constant (supplements BlinkDetector)
 *  3. Facial asymmetry — real faces vary; perfectly symmetric = suspicious
 *  4. Expression extremes — animated faces hold exaggerated expressions (high jawOpen, wide smile)
 */

function variance(arr) {
  if (arr.length < 2) return 0;
  const m = arr.reduce((a, b) => a + b, 0) / arr.length;
  return arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length;
}

const NOISE_BS = ['eyeBlinkLeft', 'eyeBlinkRight', 'jawOpen', 'mouthSmileLeft', 'mouthSmileRight', 'browInnerUp', 'cheekPuff'];
const EXPR_BS  = ['jawOpen', 'mouthSmileLeft', 'mouthSmileRight', 'eyeWideLeft', 'eyeWideRight'];

export class ArtifactDetector {
  constructor() {
    this.bsHistory      = {};   // name → float[]
    this.asymHistory    = [];   // |earL - earR| per frame
    this.exprHistory    = [];   // peak expression score per frame
    this.HISTORY        = 90;   // ~3 s at 30fps
  }

  update(landmarks, blendshapes, blinkMetrics) {
    if (!blendshapes?.[0]?.categories || !landmarks?.length) return this._defaults();
    const cats = blendshapes[0].categories;

    // ── 1. Blendshape noise ──
    let totalBsVar = 0, bsCount = 0;
    NOISE_BS.forEach(name => {
      const cat = cats.find(c => c.categoryName === name);
      if (!cat) return;
      if (!this.bsHistory[name]) this.bsHistory[name] = [];
      this.bsHistory[name].push(cat.score);
      if (this.bsHistory[name].length > this.HISTORY) this.bsHistory[name].shift();
      if (this.bsHistory[name].length >= 30) {
        totalBsVar += variance(this.bsHistory[name]);
        bsCount++;
      }
    });
    const avgBsVar = bsCount > 0 ? totalBsVar / bsCount : null;

    // ── 2. Facial asymmetry ──
    const earAsym = blinkMetrics
      ? Math.abs((blinkMetrics.earLeft || 0) - (blinkMetrics.earRight || 0))
      : 0;
    this.asymHistory.push(earAsym);
    if (this.asymHistory.length > this.HISTORY) this.asymHistory.shift();
    const avgAsym = this.asymHistory.reduce((a, b) => a + b, 0) / this.asymHistory.length;

    // ── 3. Expression extremes ──
    // Animated chars hold exaggerated poses; real humans vary continuously
    let maxExpr = 0;
    EXPR_BS.forEach(name => {
      const cat = cats.find(c => c.categoryName === name);
      if (cat && cat.score > maxExpr) maxExpr = cat.score;
    });
    this.exprHistory.push(maxExpr);
    if (this.exprHistory.length > this.HISTORY) this.exprHistory.shift();
    // Variance in expression: real faces constantly shift; animated = plateau
    const exprVariance  = variance(this.exprHistory);
    const avgExpr       = this.exprHistory.reduce((a, b) => a + b, 0) / this.exprHistory.length;

    // ── Suspicion scoring ──
    let suspicion = 0;

    // Blendshape noise (recalibrated — human ≈ 0.001–0.01, phone-compressed anim ≈ 0.0003–0.002)
    if (avgBsVar !== null && bsCount >= 4) {
      if      (avgBsVar < 0.0003) suspicion += 0.60;
      else if (avgBsVar < 0.0008) suspicion += 0.40;
      else if (avgBsVar < 0.0020) suspicion += 0.20;
    }

    // Perfect facial symmetry
    if (this.asymHistory.length >= 60) {
      if      (avgAsym < 0.001) suspicion += 0.35;
      else if (avgAsym < 0.003) suspicion += 0.15;
    }

    // Expression extremes with low variance (holding a pose = animated)
    if (this.exprHistory.length >= 60) {
      if (avgExpr > 0.5 && exprVariance < 0.005)  suspicion += 0.30; // exaggerated + static
      else if (avgExpr > 0.4 && exprVariance < 0.01) suspicion += 0.15;
    }

    suspicion = Math.min(1, suspicion);

    return {
      blendshapeNoise:  avgBsVar ?? 0,
      facialAsymmetry:  avgAsym,
      expressionExtreme: avgExpr,
      expressionVariance: exprVariance,
      suspicionScore:   suspicion,
    };
  }

  _defaults() {
    return { blendshapeNoise: 0, facialAsymmetry: 0, expressionExtreme: 0, expressionVariance: 0, suspicionScore: 0 };
  }
}

export default ArtifactDetector;
