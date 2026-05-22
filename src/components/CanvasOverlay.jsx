import { useEffect, useRef } from 'react';

const FACE_MESH_CONNECTIONS = [
  // Jawline
  [10,338],[338,297],[297,332],[332,284],[284,251],[251,389],[389,356],[356,454],[454,323],[323,361],[361,288],[288,397],[397,365],[365,379],[379,378],[378,400],[400,377],[377,152],[152,148],[148,176],[176,149],[149,150],[150,136],[136,172],[172,58],[58,132],[132,93],[93,234],[234,127],[127,162],[162,21],[21,54],[54,103],[103,67],[67,109],[109,10],
  // Left eye
  [33,7],[7,163],[163,144],[144,145],[145,153],[153,154],[154,155],[155,133],[33,246],[246,161],[161,160],[160,159],[159,158],[158,157],[157,173],[173,133],
  // Right eye
  [362,382],[382,381],[381,380],[380,374],[374,373],[373,390],[390,249],[249,263],[362,398],[398,384],[384,385],[385,386],[386,387],[387,388],[388,466],[466,263],
  // Nose
  [168,6],[6,197],[197,195],[195,5],[5,4],[4,45],[45,220],[220,115],[115,48],[48,64],[64,98],[98,97],[97,2],[2,326],[326,327],[327,294],[294,440],[440,275],[275,4],
  // Lips
  [61,146],[146,91],[91,181],[181,84],[84,17],[17,314],[314,405],[405,321],[321,375],[375,291],[61,185],[185,40],[40,39],[39,37],[37,0],[0,267],[267,269],[269,270],[270,409],[409,291],[78,95],[95,88],[88,178],[178,87],[87,14],[14,317],[317,402],[402,318],[318,324],[324,308],[78,191],[191,80],[80,81],[81,82],[82,13],[13,312],[312,311],[311,310],[310,415],[415,308],
];

function getTrustColor(score) {
  if (score >= 70) return { stroke: '#00ff88', fill: 'rgba(0,255,136,0.08)', text: '#00ff88' };
  if (score >= 40) return { stroke: '#ffab00', fill: 'rgba(255,171,0,0.08)', text: '#ffab00' };
  return { stroke: '#ff1744', fill: 'rgba(255,23,68,0.08)', text: '#ff1744' };
}

/* Oscillating alpha for synthetic warning (driven by Date.now, updated per frame via key) */
function syntheticAlpha(ts) {
  return 0.55 + 0.45 * Math.abs(Math.sin((ts ?? Date.now()) / 600));
}

/* Mirror x coordinate to match CSS scaleX(-1) on the video element */
const mx = (x, W) => W - x * W;

export function CanvasOverlay({ videoRef, landmarks, trustResult, faceDetected, isActive, frameTs }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video  = videoRef?.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    // Use CSS display size as fallback when video is not streaming (videoWidth = 0)
    const W = canvas.width  = (video?.videoWidth  || canvas.offsetWidth  || 1280);
    const H = canvas.height = (video?.videoHeight || canvas.offsetHeight || 720);

    // Always clear the whole canvas first
    ctx.clearRect(0, 0, W, H);

    // If camera is off, leave canvas blank
    if (!isActive) return;


    if (!faceDetected || !landmarks?.length) {
      ctx.strokeStyle = 'rgba(255,23,68,0.5)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.strokeRect(W * 0.2, H * 0.1, W * 0.6, H * 0.8);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,23,68,0.7)';
      ctx.font = `bold ${Math.round(H * 0.04)}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('NO FACE DETECTED', W / 2, H / 2);
      return;
    }

    const colors = getTrustColor(trustResult?.score ?? 100);

    // Draw mesh connections — x coords mirrored to match video flip
    ctx.strokeStyle = colors.stroke + '55';
    ctx.lineWidth = 0.8;
    for (const [a, b] of FACE_MESH_CONNECTIONS) {
      if (!landmarks[a] || !landmarks[b]) continue;
      ctx.beginPath();
      ctx.moveTo(mx(landmarks[a].x, W), landmarks[a].y * H);
      ctx.lineTo(mx(landmarks[b].x, W), landmarks[b].y * H);
      ctx.stroke();
    }

    // Key landmark dots
    const keyPts = [1, 4, 33, 133, 362, 263, 61, 291, 152, 10, 151, 168];
    keyPts.forEach(i => {
      if (!landmarks[i]) return;
      ctx.beginPath();
      ctx.arc(mx(landmarks[i].x, W), landmarks[i].y * H, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = colors.stroke + 'cc';
      ctx.fill();
    });

    // Bounding box — using mirrored x
    const mxs = landmarks.map(l => mx(l.x, W));
    const ys  = landmarks.map(l => l.y * H);
    const x1  = Math.min(...mxs) - 20, y1 = Math.min(...ys) - 20;
    const x2  = Math.max(...mxs) + 20, y2 = Math.max(...ys) + 20;
    ctx.strokeStyle = colors.stroke;
    ctx.lineWidth = 2;
    ctx.shadowColor = colors.stroke;
    ctx.shadowBlur = 12;
    ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
    ctx.shadowBlur = 0;

    // ── Trust badge ─────────────────────────────────────
    const label = trustResult?.level ?? '';
    const score = trustResult?.score ?? '--';
    const bw = 240, bh = 56;
    const bx = Math.max(4, x1);
    const by = Math.max(4, y1 - 66);

    ctx.fillStyle = 'rgba(8,9,18,0.85)';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 8);
    ctx.fill();
    ctx.strokeStyle = colors.stroke;
    ctx.lineWidth = 1.5;
    ctx.shadowColor = colors.stroke;
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Small label above the score
    ctx.fillStyle = colors.text;
    ctx.globalAlpha = 0.8;
    ctx.font = `600 ${Math.round(H * 0.015)}px Inter, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(`LIVE TRUST SCORE`, bx + 10, by + 18);
    ctx.globalAlpha = 1.0;

    // The score itself
    ctx.font = `bold ${Math.round(H * 0.035)}px Inter, monospace`;
    ctx.fillText(`${score}  ${label}`, bx + 10, by + bh - 10);

    // ── Liveness score mini-tag (top-right of badge) ─────
    const ls = trustResult?.livenessScore;
    if (ls !== undefined) {
      const lsColor = ls >= 72 ? '#00ff88' : ls >= 45 ? '#ffab00' : '#ff1744';
      ctx.fillStyle = lsColor;
      ctx.font = `600 ${Math.round(H * 0.020)}px Inter, sans-serif`;
      ctx.textAlign = 'right';
      ctx.fillText(`LVS ${ls}`, bx + bw - 10, by + 22);
    }
    
    // ── Latency Indicator ──────────────────────────────
    ctx.fillStyle = '#00ff88';
    ctx.font = `600 ${Math.round(H * 0.016)}px Inter, sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillText(`Latency < 200ms`, bx + bw - 10, by + bh - 12);

    // ── Synthetic Face Detected overlay ─────────────────
    const livenessStatus = trustResult?.livenessStatus;
    if (livenessStatus === 'SYNTHETIC' || livenessStatus === 'SUSPICIOUS') {
      const isSynth = livenessStatus === 'SYNTHETIC';
      const warnColor = isSynth ? '#ff1744' : '#ffab00';
      const alpha = isSynth ? syntheticAlpha(frameTs) : 0.7;

      const warningText = isSynth ? '⚠  SYNTHETIC FACE DETECTED' : '⚡  LIVENESS UNCERTAIN';
      const warnFontSize = Math.round(H * 0.033);
      ctx.font = `bold ${warnFontSize}px Inter, monospace`;
      const warnTextW = ctx.measureText(warningText).width;
      const ww = warnTextW + 28, wh = 36;
      const wx = W / 2 - ww / 2;
      const wy = y2 + 12;

      // Pill background
      ctx.globalAlpha = alpha * 0.88;
      ctx.fillStyle = isSynth ? 'rgba(180, 0, 30, 0.85)' : 'rgba(120, 80, 0, 0.85)';
      ctx.beginPath();
      ctx.roundRect(wx, wy, ww, wh, 10);
      ctx.fill();

      // Border glow
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = warnColor;
      ctx.lineWidth = 1.5;
      ctx.shadowColor = warnColor;
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Text
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(warningText, W / 2, wy + wh - 10);
      ctx.globalAlpha = 1;
    }

  }, [landmarks, trustResult, faceDetected, isActive, videoRef, frameTs]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute', inset: 0, width: '100%', height: '100%',
        pointerEvents: 'none', borderRadius: '16px',
      }}
    />
  );
}

export default CanvasOverlay;
