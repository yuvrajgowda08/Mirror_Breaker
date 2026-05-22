import { useWebcam } from './hooks/useWebcam';
import { useDetectionLoop } from './hooks/useDetectionLoop';
import { Header } from './components/Header';
import { VideoFeed } from './components/VideoFeed';
import { TrustGauge } from './components/TrustGauge';
import { MetricsPanel } from './components/MetricsPanel';
import { LivenessPanel } from './components/LivenessPanel';
import { EventTimeline } from './components/EventTimeline';
import { ReportExport } from './components/ReportExport';
import './App.css';

export default function App() {
  const { videoRef, isActive, isLoading, error, start, stop } = useWebcam();

  const {
    modelReady, modelError, faceDetected,
    landmarks, blinkMetrics, mouthMetrics, stabilityMetrics, artifactMetrics, textureMetrics, rppgMetrics, aiModelMetrics, trustResult,
    frameTs,
    events, exportReport, clearEvents,
  } = useDetectionLoop(videoRef, isActive);

  return (
    <div className="app-root">
      <Header
        modelReady={modelReady}
        modelError={modelError}
        faceDetected={faceDetected}
        isActive={isActive}
        onStop={stop}
      />

      <main className="app-main">
        {/* ── Left column: video ── */}
        <section className="col-video">
          <VideoFeed
            videoRef={videoRef}
            landmarks={landmarks}
            trustResult={trustResult}
            faceDetected={faceDetected}
            isActive={isActive}
            isLoading={isLoading}
            error={error}
            onStart={start}
            frameTs={frameTs}
          />

          {/* Model loading overlay */}
          {!modelReady && !modelError && (
            <div className="model-loading-bar">
              <span className="model-loading-text">
                <span className="model-spinner" /> Loading AI Models (MediaPipe + TFJS)…
              </span>
              <div className="model-progress-track">
                <div className="model-progress-fill" />
              </div>
            </div>
          )}
        </section>

        {/* ── Right column: panels ── */}
        <aside className="col-panels">
          <TrustGauge trustResult={trustResult} />
          <LivenessPanel
            textureMetrics={textureMetrics}
            rppgMetrics={rppgMetrics}
            trustResult={trustResult}
          />
          <MetricsPanel
            blinkMetrics={blinkMetrics}
            mouthMetrics={mouthMetrics}
            stabilityMetrics={stabilityMetrics}
            artifactMetrics={artifactMetrics}
            textureMetrics={textureMetrics}
            aiModelMetrics={aiModelMetrics}
            trustResult={trustResult}
          />
          <EventTimeline events={events} onClear={clearEvents} />
          <ReportExport
            exportReport={exportReport}
            events={events}
            trustResult={trustResult}
          />
        </aside>
      </main>

      {/* Background grid pattern */}
      <div className="bg-grid" aria-hidden="true" />
      <div className="bg-glow-1" aria-hidden="true" />
      <div className="bg-glow-2" aria-hidden="true" />
    </div>
  );
}
