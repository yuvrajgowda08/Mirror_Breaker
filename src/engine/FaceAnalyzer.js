import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

let MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
let WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm';

if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
  MODEL_URL = chrome.runtime.getURL('models/face_landmarker.task');
  WASM_URL = chrome.runtime.getURL('models');
}

export class FaceAnalyzer {
  constructor() {
    this.faceLandmarker = null;
    this.isInitialized = false;
    this.isInitializing = false;
  }

  async initialize() {
    if (this.isInitializing || this.isInitialized) return;
    this.isInitializing = true;
    try {
      const vision = await FilesetResolver.forVisionTasks(WASM_URL);
      this.faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
        runningMode: 'VIDEO',
        numFaces: 1,
      });
      this.isInitialized = true;
      console.log('FaceLandmarker initialized successfully');
    } catch (err) {
      console.error('FaceLandmarker init failed:', err);
      throw err;
    } finally {
      this.isInitializing = false;
    }
  }

  detect(videoElement, timestamp) {
    if (!this.isInitialized || !this.faceLandmarker) return null;
    try {
      return this.faceLandmarker.detectForVideo(videoElement, timestamp);
    } catch (e) {
      console.error('Detection error:', e);
      return null;
    }
  }

  destroy() {
    if (this.faceLandmarker) {
      this.faceLandmarker.close();
      this.faceLandmarker = null;
      this.isInitialized = false;
    }
  }
}

export default FaceAnalyzer;
