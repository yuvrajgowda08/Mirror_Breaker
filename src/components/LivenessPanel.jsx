/**
 * LivenessPanel — Synthetic Face Detection Card
 *
 * Displays a full per-dimension breakdown of the liveness analysis:
 *   Texture Variance · Edge Density · Micro-texture · Color Variation
 * Plus a prominent alert banner when a synthetic face is detected.
 */
import './LivenessPanel.css';

// ── Helpers ────────────────────────────────────────────
function scoreColor(v) {
  if (v >= 70) return '#00ff88';
  if (v >= 45) return '#ffab00';
  return '#ff1744';
}

function SubScore({ label, icon, value }) {
  const color = scoreColor(value ?? 100);
  const pct   = (value ?? 100);
  return (
    <div className="ls-sub-row">
      <span className="ls-sub-icon">{icon}</span>
      <span className="ls-sub-label">{label}</span>
      <div className="ls-sub-bar-bg">
        <div
          className="ls-sub-bar-fill"
          style={{ width: `${pct}%`, background: color }}
        />
      </div>
      <span className="ls-sub-val" style={{ color }}>{value ?? '--'}</span>
    </div>
  );
}

// ── Main Component ─────────────────────────────────────
export function LivenessPanel({ textureMetrics, rppgMetrics, trustResult }) {
  const t  = textureMetrics;
  const tr = trustResult;

  const liveness        = tr?.livenessScore ?? 100;
  const livenessStatus  = tr?.livenessStatus ?? 'HUMAN';
  const breakdown       = tr?.livenessBreakdown ?? {};

  const isSynthetic  = livenessStatus === 'SYNTHETIC';
  const isSuspicious = livenessStatus === 'SUSPICIOUS';

  const ringColor = isSynthetic ? '#ff1744' : isSuspicious ? '#ffab00' : '#00ff88';
  const circumference = 2 * Math.PI * 40;
  const dashOffset    = circumference * (1 - liveness / 100);

  return (
    <div className={`liveness-panel ${isSynthetic ? 'is-synthetic' : isSuspicious ? 'is-suspicious' : 'is-human'}`}>

      {/* ── Header ── */}
      <div className="liveness-header">
        <div className="liveness-header-left">
          <span className="liveness-icon">🧬</span>
          <div>
            <div className="liveness-title">LIVENESS ANALYSIS</div>
            <div className="liveness-subtitle">Synthetic face detection</div>
          </div>
        </div>
        <div className="liveness-status-chip" style={{ '--chip-color': ringColor }}>
          {livenessStatus}
        </div>
      </div>

      {/* ── Alert banner ── */}
      {isSynthetic && (
        <div className="liveness-alert synthetic">
          <span className="liveness-alert-icon">⚠</span>
          <div>
            <div className="liveness-alert-title">Synthetic Face Detected</div>
            <div className="liveness-alert-sub">
              Visual texture indicates non-human or AI-generated face
            </div>
          </div>
        </div>
      )}
      {isSuspicious && !isSynthetic && (
        <div className="liveness-alert suspicious">
          <span className="liveness-alert-icon">⚡</span>
          <div>
            <div className="liveness-alert-title">Liveness Uncertain</div>
            <div className="liveness-alert-sub">
              Texture patterns are atypical for natural human skin
            </div>
          </div>
        </div>
      )}

      {/* ── Score Ring + breakdown ── */}
      <div className="liveness-body">

        {/* Ring gauge */}
        <div className="liveness-ring-wrap">
          <svg viewBox="0 0 100 100" className="liveness-ring-svg">
            {/* Track */}
            <circle cx="50" cy="50" r="40" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="10"/>
            {/* Value arc */}
            <circle
              cx="50" cy="50" r="40"
              fill="none"
              stroke={ringColor}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 50 50)"
              style={{ filter: `drop-shadow(0 0 6px ${ringColor})`, transition: 'stroke-dashoffset 0.6s ease, stroke 0.4s ease' }}
            />
          </svg>
          <div className="liveness-ring-center">
            <span className="liveness-ring-val" style={{ color: ringColor }}>{liveness}</span>
            <span className="liveness-ring-lbl">/ 100</span>
          </div>
        </div>

        {/* Per-dimension sub-scores */}
        <div className="liveness-sub-scores">
          <SubScore label="Texture"    icon="🔬" value={breakdown.texture} />
          <SubScore label="Edge Detail" icon="📐" value={breakdown.edges}   />
          <SubScore label="Micro-texture" icon="🧫" value={breakdown.micro}  />
          <SubScore label="Color Var."  icon="🎨" value={breakdown.color}   />
        </div>
      </div>

      {/* ── Raw signal diagnostics ── */}
      {t && (
        <div className="liveness-diagnostics">
          <span className="ls-diag-item">Lum σ² <b>{t.textureVariance}</b></span>
          <span className="ls-diag-sep">·</span>
          <span className="ls-diag-item">Sobel <b>{t.edgeDensity}</b></span>
          <span className="ls-diag-sep">·</span>
          <span className="ls-diag-item">LBP <b>{t.localContrast}</b></span>
          <span className="ls-diag-sep">·</span>
          <span className="ls-diag-item">RGB Δ <b>{t.colorVariance}</b></span>
        </div>
      )}

      {/* ── rPPG Physiological Signal ── */}
      {rppgMetrics && (
        <div className="rppg-panel" style={{
          marginTop: '12px', padding: '10px', background: 'rgba(0,0,0,0.2)',
          borderRadius: '6px', borderLeft: `3px solid ${rppgMetrics.sqi > 80 ? '#00ff88' : rppgMetrics.sqi > 40 ? '#ffab00' : '#ff1744'}`
        }}>
          <div style={{ fontSize: '12px', color: '#aaa', marginBottom: '4px' }}>
            Physiological Signal (rPPG): <strong style={{ color: rppgMetrics.sqi > 80 ? '#00ff88' : rppgMetrics.sqi > 40 ? '#ffab00' : '#ff1744' }}>{rppgMetrics.status}</strong>
            {rppgMetrics.sqi > 80 && <span style={{ marginLeft: '8px', color: '#fff' }}>{rppgMetrics.bpm} BPM</span>}
          </div>
          <div style={{ fontSize: '10px', color: '#666' }}>
            * rPPG quality gated by motion & lighting
          </div>
        </div>
      )}
    </div>
  );
}

export default LivenessPanel;
