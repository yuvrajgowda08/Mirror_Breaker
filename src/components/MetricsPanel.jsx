import './MetricsPanel.css';

function MetricRow({ label, value, unit, bar, barColor }) {
  return (
    <div className="metric-row">
      <span className="metric-label">{label}</span>
      <div className="metric-right">
        {bar !== undefined && (
          <div className="metric-bar-bg">
            <div className="metric-bar-fill" style={{ width: `${Math.min(100, bar * 100)}%`, background: barColor || '#6378ff' }} />
          </div>
        )}
        <span className="metric-value">{value}<span className="metric-unit">{unit || ''}</span></span>
      </div>
    </div>
  );
}

function SectionTitle({ icon, title }) {
  return (
    <div className="section-title">
      <span className="section-icon">{icon}</span>
      <span>{title}</span>
    </div>
  );
}

function suspColor(s) {
  if (!s && s !== 0) return '#6378ff';
  if (s < 0.3) return '#00ff88';
  if (s < 0.6) return '#ffab00';
  return '#ff1744';
}

function getStatusColor(status) {
  if (!status) return '#6378ff';
  const lower = status.toLowerCase();
  if (lower === 'normal' || lower === 'stable') return '#00ff88';
  if (lower === 'low blink rate' || lower === 'warning' || lower.includes('mismatch') || lower.includes('rigid') || lower.includes('low')) return '#ffab00';
  return '#ff1744'; // Abnormal, Unstable, No Blink Detected
}

function scoreColor(score) {
  if (score >= 80) return '#00ff88';
  if (score >= 60) return '#ffab00';
  return '#ff1744';
}

export function MetricsPanel({ blinkMetrics, mouthMetrics, stabilityMetrics, artifactMetrics, textureMetrics, aiModelMetrics, trustResult }) {
  const b = blinkMetrics;
  const m = mouthMetrics;
  const s = stabilityMetrics;
  const a = artifactMetrics;
  const t = textureMetrics;
  const ai = aiModelMetrics;
  const tr = trustResult;

  return (
    <div className="metrics-panel">
      <div className="panel-header">
        <span className="panel-title">LIVE METRICS</span>
        <span className="live-dot" />
      </div>

      {/* ── Hybrid Overview ── */}
      <SectionTitle icon="🧠" title="Hybrid Deepfake Analysis" />
      <MetricRow label="AI Model Score" value={ai ? ai.confidence : '--'} unit="%"
        bar={ai ? ai.confidence / 100 : undefined}
        barColor={ai ? scoreColor(ai.confidence) : undefined}
      />
      <MetricRow label="Behavioral Score" value={tr ? tr.behavioralScore : '--'} unit="%"
        bar={tr ? tr.behavioralScore / 100 : undefined}
        barColor={tr ? scoreColor(tr.behavioralScore) : undefined}
      />
      <MetricRow label="Liveness Score" value={tr ? tr.livenessScore : '--'} unit="%"
        bar={tr ? tr.livenessScore / 100 : undefined}
        barColor={tr ? scoreColor(tr.livenessScore) : undefined}
      />
      <MetricRow label="Final Trust" value={tr ? tr.score : '--'} unit="%"
        bar={tr ? tr.score / 100 : undefined}
        barColor={tr ? scoreColor(tr.score) : undefined}
      />

      {/* ── Eye / Blink ── */}
      <SectionTitle icon="👁" title="Eye Analysis" />
      <MetricRow label="EAR" value={b ? b.earAverage.toFixed(3) : '--'} />
      <MetricRow label="Blinks (15s)" value={b ? b.blinkCount15s : '--'} 
        bar={b ? Math.min(b.blinkCount15s / 10, 1) : undefined}
        barColor={b && (b.blinkCount15s < 3 || b.blinkCount15s > 10) ? '#ffab00' : '#00ff88'}
      />
      <MetricRow label="No Blink" value={b ? (b.timeSinceLastBlink / 1000).toFixed(1) : '--'} unit="s" />
      <MetricRow label="Status" value={b ? b.status : '--'} 
        bar={b?.suspicionScore}
        barColor={getStatusColor(b?.status)}
      />

      {/* ── Mouth ── */}
      <SectionTitle icon="👄" title="Mouth Analysis" />
      <MetricRow label="MAR" value={m ? m.mar.toFixed(3) : '--'} />
      <MetricRow label="Activity" value={m ? (m.mouthActivity * 1000).toFixed(2) : '--'} unit="×10⁻³" />
      <MetricRow label="Status" value={m ? m.status : '--'} 
        bar={m?.suspicionScore}
        barColor={getStatusColor(m?.status)}
      />

      {/* ── Stability ── */}
      <SectionTitle icon="📐" title="Face Stability" />
      <MetricRow label="Variance" value={s ? (s.stabilityVariance * 1e6).toFixed(3) : '--'} unit="×10⁻⁶" />
      <MetricRow label="Jitter" value={s ? (s.jitterScore * 1000).toFixed(3) : '--'} unit="×10⁻³" />
      <MetricRow label="Status" value={s ? s.status : '--'} 
        bar={s?.suspicionScore}
        barColor={getStatusColor(s?.status)}
      />

      {/* ── Liveness & Synthetic Texture ── */}
      <SectionTitle icon="🔬" title="Texture & Liveness" />
      <MetricRow
        label="Texture Var" value={t ? t.textureVariance.toFixed(1) : '--'} unit=" lum²"
        bar={t ? Math.min(t.textureVariance / 40, 1) : undefined}
        barColor={t && t.textureVariance < 5 ? '#ff1744' : t && t.textureVariance < 15 ? '#ffab00' : '#00ff88'}
      />
      <MetricRow
        label="Edge Density" value={t ? t.edgeDensity.toFixed(2) : '--'}
        bar={t ? Math.min(t.edgeDensity / 3, 1) : undefined}
        barColor={t && t.edgeDensity < 1.0 ? '#ff1744' : t && t.edgeDensity < 2.0 ? '#ffab00' : '#00ff88'}
      />
      <MetricRow
        label="Color Var" value={t ? t.colorVariance.toFixed(1) : '--'} unit=" RGB"
        bar={t ? Math.min(t.colorVariance / 30, 1) : undefined}
        barColor={t && t.colorVariance < 10 ? '#ff1744' : t && t.colorVariance < 20 ? '#ffab00' : '#00ff88'}
      />
      <MetricRow
        label="Status" 
        value={tr && tr.livenessStatus === "SYNTHETIC" ? "Synthetic Face Detected" : (tr ? tr.livenessStatus : '--')} 
        bar={t?.suspicionScore}
        barColor={tr && tr.livenessStatus === "HUMAN" ? '#00ff88' : tr && tr.livenessStatus === "SYNTHETIC" ? '#ff1744' : '#ffab00'}
      />
    </div>
  );
}

export default MetricsPanel;
