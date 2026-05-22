import './VideoFeed.css';
import CanvasOverlay from './CanvasOverlay';

export function VideoFeed({ videoRef, landmarks, trustResult, faceDetected, isActive, isLoading, error, onStart, frameTs }) {
  return (
    <div className="video-feed-container">
      <div className="video-wrapper">
        <video
          ref={videoRef}
          className="video-element"
          autoPlay
          playsInline
          muted
        />
        <CanvasOverlay
          videoRef={videoRef}
          landmarks={landmarks}
          trustResult={trustResult}
          faceDetected={faceDetected}
          isActive={isActive}
          frameTs={frameTs}
        />

        {!isActive && (
          <div className="video-placeholder">
            <div className="placeholder-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M15 10l4.553-2.069A1 1 0 0121 8.82v6.36a1 1 0 01-1.447.894L15 14M4 8a2 2 0 012-2h9a2 2 0 012 2v8a2 2 0 01-2 2H6a2 2 0 01-2-2V8z" />
              </svg>
            </div>
            {error ? (
              <p className="placeholder-error">{error}</p>
            ) : (
              <p className="placeholder-hint">Camera feed inactive</p>
            )}
            <button
              className="btn-start"
              onClick={onStart}
              disabled={isLoading}
              id="btn-start-camera"
            >
              {isLoading ? (
                <><span className="spinner" /> Requesting Access…</>
              ) : (
                <><span className="btn-icon">▶</span> Activate Camera</>
              )}
            </button>
          </div>
        )}

        <div className={`scan-line ${isActive ? 'active' : ''}`} />
        <div className={`corner-bracket tl ${isActive ? 'active' : ''}`} />
        <div className={`corner-bracket tr ${isActive ? 'active' : ''}`} />
        <div className={`corner-bracket bl ${isActive ? 'active' : ''}`} />
        <div className={`corner-bracket br ${isActive ? 'active' : ''}`} />
      </div>
    </div>
  );
}

export default VideoFeed;
