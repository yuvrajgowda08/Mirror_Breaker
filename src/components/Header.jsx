import './Header.css';

export function Header({ modelReady, modelError, faceDetected, isActive, onStop }) {
  const status = !modelReady
    ? { label: 'Loading Model…', cls: 'loading' }
    : !isActive
    ? { label: 'Standby', cls: 'standby' }
    : faceDetected
    ? { label: 'Analysing', cls: 'analysing' }
    : { label: 'No Face', cls: 'noface' };

  return (
    <header className="app-header">
      <div className="header-brand">
        <div className="brand-icon">
          <svg viewBox="0 0 32 32" fill="none">
            <circle cx="16" cy="16" r="14" stroke="url(#g1)" strokeWidth="1.5" />
            <path d="M8 16 L14 10 L20 16 L14 22 Z" fill="url(#g1)" opacity="0.8" />
            <path d="M14 10 L22 12 L20 16" stroke="url(#g2)" strokeWidth="1.2" strokeLinecap="round" />
            <defs>
              <linearGradient id="g1" x1="0" y1="0" x2="32" y2="32">
                <stop offset="0%" stopColor="#6378ff" />
                <stop offset="100%" stopColor="#a259ff" />
              </linearGradient>
              <linearGradient id="g2" x1="0" y1="0" x2="32" y2="32">
                <stop offset="0%" stopColor="#00ff88" />
                <stop offset="100%" stopColor="#6378ff" />
              </linearGradient>
            </defs>
          </svg>
        </div>
        <div className="brand-text">
          <span className="brand-name">MirrorBreaker</span>
          <span className="brand-sub">Real-time Deepfake Detection</span>
        </div>
      </div>

      <div className="header-center">
        <div className="tech-tag">MediaPipe</div>
        <div className="tech-tag">EAR · MAR</div>
        <div className="tech-tag">On-Device</div>
        <div className="tech-tag">&lt;200ms</div>
      </div>

      <div className="header-right">
        {modelError && <span className="model-error">⚠ Model Error</span>}
        <div className={`status-badge ${status.cls}`}>
          <span className="status-dot" />
          <span className="status-text">{status.label}</span>
        </div>
        {isActive && (
          <button className="btn-stop" onClick={onStop} id="btn-stop-camera">■ Stop</button>
        )}
      </div>
    </header>
  );
}

export default Header;
