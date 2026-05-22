import { useEffect, useRef, useState, useCallback } from 'react';
import { FaceAnalyzer } from '../engine/FaceAnalyzer';
import { BlinkDetector } from '../engine/BlinkDetector';
import { MouthAnalyzer } from '../engine/MouthAnalyzer';
import { StabilityAnalyzer } from '../engine/StabilityAnalyzer';
import { ArtifactDetector } from '../engine/ArtifactDetector';
import { TextureAnalyzer } from '../engine/TextureAnalyzer';
import { RPPGAnalyzer } from '../engine/rPPGAnalyzer';
import { TrustScoreCalculator } from '../engine/TrustScoreCalculator';
import { DeepfakeModel } from '../engine/DeepfakeModel';
import { EventLogger } from '../engine/EventLogger';

export function useDetectionLoop(videoRef, isVideoActive) {
  const analyzerRef      = useRef(new FaceAnalyzer());
  const blinkRef         = useRef(new BlinkDetector());
  const mouthRef         = useRef(new MouthAnalyzer());
  const stabilityRef     = useRef(new StabilityAnalyzer());
  const artifactRef      = useRef(new ArtifactDetector());
  const textureRef       = useRef(new TextureAnalyzer());
  const rppgRef          = useRef(new RPPGAnalyzer());
  const trustRef         = useRef(new TrustScoreCalculator());
  const aiModelRef       = useRef(new DeepfakeModel());
  const loggerRef        = useRef(new EventLogger());
  const rafRef           = useRef(null);
  const audioCtxRef      = useRef(null);
  const analyserNodeRef  = useRef(null);
  const audioDataRef     = useRef(null);
  const lastTsRef        = useRef(0);
  const lastUiUpdateRef  = useRef(0); // Throttle UI metrics

  const [modelReady, setModelReady]             = useState(false);
  const [modelError, setModelError]             = useState(null);
  const [faceDetected, setFaceDetected]         = useState(false);
  const [landmarks, setLandmarks]               = useState(null);
  const [blinkMetrics, setBlinkMetrics]         = useState(null);
  const [mouthMetrics, setMouthMetrics]         = useState(null);
  const [stabilityMetrics, setStabilityMetrics] = useState(null);
  const [artifactMetrics, setArtifactMetrics]   = useState(null);
  const [textureMetrics, setTextureMetrics]     = useState(null);
  const [rppgMetrics, setRppgMetrics]           = useState(null);
  const [aiModelMetrics, setAiModelMetrics]     = useState(null);
  const [trustResult, setTrustResult]           = useState(null);
  const [newEvents, setNewEvents]               = useState([]);
  const [frameTs, setFrameTs]                   = useState(0);

  /* Init MediaPipe & TFJS once */
  useEffect(() => {
    Promise.all([
      analyzerRef.current.initialize(),
      aiModelRef.current.load()
    ]).then(() => setModelReady(true))
      .catch(err => setModelError(err.message));

    return () => {
      analyzerRef.current.destroy();
      aiModelRef.current.destroy();
    };
  }, []);

  /* Detection loop */
  useEffect(() => {
    if (!modelReady || !isVideoActive) {
      cancelAnimationFrame(rafRef.current);
      if (!isVideoActive) {
        setFaceDetected(false);
        setLandmarks(null);
        setBlinkMetrics(null);
        setMouthMetrics(null);
        setStabilityMetrics(null);
        setArtifactMetrics(null);
        setTextureMetrics(null);
        setAiModelMetrics(null);
        setTrustResult(null);
        trustRef.current.reset();
        
        if (audioCtxRef.current) {
          audioCtxRef.current.close();
          audioCtxRef.current = null;
        }
      }
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    const loop = (ts) => {
      rafRef.current = requestAnimationFrame(loop);
      if (ts - lastTsRef.current < 33) return; // ~30 fps cap
      lastTsRef.current = ts;
      if (video.readyState < 2) return;

      const results = analyzerRef.current.detect(video, ts);
      if (!results?.faceLandmarks?.[0]) {
        setFaceDetected(false);
        return;
      }

      setFaceDetected(true);
      const lm = results.faceLandmarks[0];
      const bs = results.faceBlendshapes;

      // Update landmarks every frame (30fps) for smooth video overlay
      setLandmarks(lm);

      // Audio analysis
      let audioVolume = 0;
      if (video.srcObject) {
        if (!audioCtxRef.current) {
          const AudioContext = window.AudioContext || window.webkitAudioContext;
          audioCtxRef.current = new AudioContext();
          const source = audioCtxRef.current.createMediaStreamSource(video.srcObject);
          analyserNodeRef.current = audioCtxRef.current.createAnalyser();
          analyserNodeRef.current.fftSize = 256;
          source.connect(analyserNodeRef.current);
          audioDataRef.current = new Uint8Array(analyserNodeRef.current.frequencyBinCount);
        }
        analyserNodeRef.current.getByteFrequencyData(audioDataRef.current);
        const sum = audioDataRef.current.reduce((a, b) => a + b, 0);
        audioVolume = sum / audioDataRef.current.length; // 0 to 255
      }

      // Run underlying engines at 30fps to maintain accurate buffers
      const blink    = blinkRef.current.update(lm, bs, ts);
      const mouth    = mouthRef.current.update(lm, bs, ts, audioVolume);
      const stability= stabilityRef.current.update(lm, ts);
      const artifact = artifactRef.current.update(lm, bs, blink);
      const texture  = textureRef.current.update(video, lm);
      const rppg     = rppgRef.current.update(video, lm, ts);
      const aiModel  = aiModelRef.current.update(video, lm, ts);
      const trust    = trustRef.current.calculate(blink, mouth, stability, artifact, texture, aiModel, rppg, ts);
      const logged   = loggerRef.current.check(trust, blink, mouth, stability, ts);

      if (logged.length > 0) setNewEvents(prev => [...prev, ...logged].slice(-100));

      // Throttle UI React state updates for metrics to ~5fps (200ms) to prevent flickering
      if (ts - lastUiUpdateRef.current > 200) {
        lastUiUpdateRef.current = ts;
        setBlinkMetrics(blink);
        setMouthMetrics(mouth);
        setStabilityMetrics(stability);
        setArtifactMetrics(artifact);
        setTextureMetrics(texture);
        setRppgMetrics(rppg);
        setAiModelMetrics(aiModel);
        setTrustResult(trust);
        setFrameTs(ts);
      }
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [modelReady, isVideoActive, videoRef]);

  const exportReport = useCallback(() => loggerRef.current.exportJSON(), []);
  const clearEvents  = useCallback(() => { loggerRef.current.clear(); setNewEvents([]); }, []);

  return {
    modelReady, modelError, faceDetected,
    landmarks, blinkMetrics, mouthMetrics, stabilityMetrics,
    artifactMetrics, textureMetrics, rppgMetrics, aiModelMetrics, trustResult,
    frameTs,
    events: newEvents, exportReport, clearEvents,
  };
}

export default useDetectionLoop;
