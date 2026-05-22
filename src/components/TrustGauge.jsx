import { useEffect, useRef } from 'react';
import './TrustGauge.css';

function getColor(score) {
  if (score >= 70) return { primary: '#00ff88', shadow: 'rgba(0,255,136,0.4)' };
  if (score >= 40) return { primary: '#ffab00', shadow: 'rgba(255,171,0,0.4)'  };
  return { primary: '#ff1744', shadow: 'rgba(255,23,68,0.4)' };
}

export function TrustGauge({ trustResult }) {
  const canvasRef = useRef(null);
  const score  = trustResult?.score  ?? 0;
  const level  = trustResult?.level  ?? '—';
  const { primary, shadow } = getColor(score);

  useEffect(() => {
    const c   = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    const S   = 240;
    c.width = c.height = S;
    const cx = S / 2, cy = S / 2, R = 90;

    ctx.clearRect(0, 0, S, S);

    // Background arc
    ctx.beginPath();
    ctx.arc(cx, cy, R, Math.PI * 0.75, Math.PI * 2.25);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 16;
    ctx.lineCap   = 'round';
    ctx.stroke();

    // Value arc
    const fraction = score / 100;
    const endAngle = Math.PI * 0.75 + fraction * Math.PI * 1.5;
    const grad = ctx.createLinearGradient(0, 0, S, S);
    if (score >= 70)      { grad.addColorStop(0, '#00c6ff'); grad.addColorStop(1, '#00ff88'); }
    else if (score >= 40) { grad.addColorStop(0, '#ff6d00'); grad.addColorStop(1, '#ffab00'); }
    else                  { grad.addColorStop(0, '#b71c1c'); grad.addColorStop(1, '#ff1744'); }

    ctx.beginPath();
    ctx.arc(cx, cy, R, Math.PI * 0.75, endAngle);
    ctx.strokeStyle  = grad;
    ctx.lineWidth    = 16;
    ctx.lineCap      = 'round';
    ctx.shadowColor  = primary;
    ctx.shadowBlur   = 18;
    ctx.stroke();
    ctx.shadowBlur   = 0;

    // Tick marks
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      const inner = R - 24, outer = R - 12;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth   = i % 5 === 0 ? 2 : 1;
      ctx.stroke();
    }
  }, [score, primary]);

  return (
    <div className="trust-gauge">
      <div className="gauge-title">TRUST SCORE</div>
      <div className="gauge-wrap" style={{ '--glow': shadow }}>
        <canvas ref={canvasRef} className="gauge-canvas" />
        <div className="gauge-center">
          <span className="gauge-score" style={{ color: primary }}>{trustResult ? score : '--'}</span>
          <span className="gauge-level" style={{ color: primary }}>{level}</span>
        </div>
      </div>
      {trustResult && (
        <div className="gauge-breakdown">
          {Object.entries(trustResult.breakdown)
            .filter(([k]) => k !== 'mar')
            .map(([k, v]) => {
            const labels = { liveness: 'Liveness', behavioral: 'Behavioral', blink: 'Blink', mouth: 'Mouth', stability: 'Stability' };
            return (
              <div className="breakdown-item" key={k}>
                <span className="breakdown-label">{labels[k] ?? k}</span>
                <div className="breakdown-bar-bg">
                  <div
                    className="breakdown-bar-fill"
                    style={{
                      width: `${v}%`,
                      background: v >= 70 ? '#00ff88' : v >= 40 ? '#ffab00' : '#ff1744',
                    }}
                  />
                </div>
                <span className="breakdown-val">{v}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default TrustGauge;
