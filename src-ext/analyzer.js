import { FaceAnalyzer } from '../src/engine/FaceAnalyzer';
import { BlinkDetector } from '../src/engine/BlinkDetector';
import { MouthAnalyzer } from '../src/engine/MouthAnalyzer';
import { StabilityAnalyzer } from '../src/engine/StabilityAnalyzer';
import { TrustScoreCalculator } from '../src/engine/TrustScoreCalculator';
import { RPPGAnalyzer } from '../src/engine/rPPGAnalyzer';

const analyzer = new FaceAnalyzer();
const blinkDetector = new BlinkDetector();
const mouthAnalyzer = new MouthAnalyzer();
const stabilityAnalyzer = new StabilityAnalyzer();
const rppgAnalyzer = new RPPGAnalyzer();
const trustCalculator = new TrustScoreCalculator();

let lastScore = 100;

window.addEventListener('message', async (e) => {
  if (e.data.type === 'INIT') {
    try {
      await analyzer.initialize();
      e.source.postMessage({ type: 'INIT_SUCCESS' }, '*');
    } catch (err) {
      console.error(err);
      e.source.postMessage({ type: 'INIT_ERROR', error: err.toString() }, '*');
    }
  } else if (e.data.type === 'FRAME') {
    const { buffer, width, height, timestamp, audioVolume = null } = e.data;
    const imageData = new ImageData(new Uint8ClampedArray(buffer), width, height);
    
    try {
      // detectForVideo needs the image, we pass the ImageData
      const results = analyzer.faceLandmarker ? analyzer.faceLandmarker.detectForVideo(imageData, timestamp) : null;
      if (!results?.faceLandmarks?.[0]) {
        e.source.postMessage({ type: 'RESULT', result: null }, '*');
        return;
      }
      const lm = results.faceLandmarks[0];
      const bs = results.faceBlendshapes;
      
      const blinkMetrics = blinkDetector.update(lm, bs, timestamp, lastScore);
      const mouthMetrics = mouthAnalyzer.update(lm, bs, timestamp, audioVolume, lastScore); 
      const stabilityMetrics = stabilityAnalyzer.update(lm, timestamp, lastScore);
      const rppgMetrics = rppgAnalyzer.update(imageData, lm, timestamp);
      
      const trustResult = trustCalculator.calculate(
        blinkMetrics, mouthMetrics, stabilityMetrics, null, null, null, rppgMetrics, timestamp
      );
      
      // Inject rppg output for UI rendering
      trustResult.rppg = rppgMetrics;
      
      lastScore = parseInt(trustResult.score) || 100;

      
      e.source.postMessage({ type: 'RESULT', result: trustResult }, '*');
    } catch (err) {
      console.error("Analyzer frame error:", err);
    }
  }
});
