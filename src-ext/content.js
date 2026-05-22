import { LEVELS } from '../src/engine/TrustScoreCalculator';

class DetectorExtension {
  constructor() {
    this.videoElement = null;
    this.isDetecting = false;
    this.lastFrameTime = 0;
    
    this.fallbackStream = null;
    this.usingFallback = false;
    this.searchAttempts = 0;
    
    // Audio Analysis
    this.audioContext = null;
    this.analyser = null;
    this.dataArray = null;
    
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    
    this.ui = this.createUI();
    this.iframe = this.createIframe();
    
    window.addEventListener('message', this.onMessage.bind(this));
    
    this.startScreenCapture();
  }

  createIframe() {
    const iframe = document.createElement('iframe');
    iframe.src = chrome.runtime.getURL('analyzer.html');
    iframe.style.position = 'fixed';
    iframe.style.width = '0px';
    iframe.style.height = '0px';
    iframe.style.border = 'none';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);
    return iframe;
  }

  onMessage(e) {
    if (!e.data || !e.data.type) return;
    
    if (e.data.type === 'INIT_SUCCESS') {
      console.log('Analyzer iframe initialized successfully');
      this.isDetecting = true;
      this.detectLoop();
    } else if (e.data.type === 'INIT_ERROR') {
      console.error('Analyzer init error:', e.data.error);
      this.ui.level.textContent = 'Model load failed. Check permissions/network.';
    } else if (e.data.type === 'RESULT') {
      if (!e.data.result) {
        this.ui.level.textContent = 'No face detected';
        this.ui.score.textContent = '--';
        this.ui.score.className = 'mb-score';
        this.ui.level.className = 'mb-level';
      } else {
        this.updateUI(e.data.result);
      }
    }
  }

  createUI() {
    const container = document.createElement('div');
    container.id = 'mb-detector-overlay';
    container.innerHTML = `
      <h3>LIVE TRUST SCORE</h3>
      <div class="mb-score-container">
        <span class="mb-score" id="mb-score-val">--</span>
        <span class="mb-level" id="mb-score-level">INITIALIZING...</span>
      </div>
      <div class="mb-signals">
        <div class="mb-signal-row">
          <span class="mb-signal-label">Blink Analysis</span>
          <span class="mb-signal-value" id="mb-blink-val">--</span>
        </div>
        <div class="mb-signal-row">
          <span class="mb-signal-label">Lip Sync (MAR)</span>
          <span class="mb-signal-value" id="mb-mouth-val">--</span>
        </div>
        <div class="mb-signal-row">
          <span class="mb-signal-label">Stability</span>
          <span class="mb-signal-value" id="mb-stability-val">--</span>
        </div>
        <div class="mb-signal-row">
          <span class="mb-signal-label">Physiological (rPPG)</span>
          <span class="mb-signal-value" id="mb-rppg-val">--</span>
        </div>
      </div>
      <div style="margin-top: 12px; font-size: 10px; color: #666; text-align: right;">Latency < 200ms</div>
    `;
    document.body.appendChild(container);
    
    this.setupDraggable(container);

    return {
      container: container,
      score: container.querySelector('#mb-score-val'),
      level: container.querySelector('#mb-score-level'),
      blink: container.querySelector('#mb-blink-val'),
      mouth: container.querySelector('#mb-mouth-val'),
      stability: container.querySelector('#mb-stability-val'),
      rppg: container.querySelector('#mb-rppg-val')
    };
  }

  setupDraggable(container) {
    const header = container.querySelector('h3');
    let isDragging = false;
    let startX, startY, initialLeft, initialTop;

    const savedPos = localStorage.getItem('mb-detector-pos');
    if (savedPos) {
      try {
        const { left, top } = JSON.parse(savedPos);
        container.style.right = 'auto'; 
        container.style.left = left;
        container.style.top = top;
        this.enforceBounds(container);
      } catch (e) {}
    }

    header.addEventListener('mousedown', (e) => {
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const rect = container.getBoundingClientRect();
      initialLeft = rect.left;
      initialTop = rect.top;
      container.style.right = 'auto';
      container.style.left = initialLeft + 'px';
      container.style.top = initialTop + 'px';
      container.classList.add('mb-dragging');
      e.preventDefault(); 
    });

    document.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      container.style.left = (initialLeft + dx) + 'px';
      container.style.top = (initialTop + dy) + 'px';
      this.enforceBounds(container);
    });

    document.addEventListener('mouseup', () => {
      if (isDragging) {
        isDragging = false;
        container.classList.remove('mb-dragging');
        localStorage.setItem('mb-detector-pos', JSON.stringify({
          left: container.style.left,
          top: container.style.top
        }));
      }
    });
  }

  enforceBounds(container) {
    const rect = container.getBoundingClientRect();
    const padding = 10;
    let newLeft = rect.left;
    let newTop = rect.top;
    if (newLeft < padding) newLeft = padding;
    if (newTop < padding) newTop = padding;
    if (newLeft + rect.width > window.innerWidth - padding) {
      newLeft = window.innerWidth - rect.width - padding;
    }
    if (newTop + rect.height > window.innerHeight - padding) {
      newTop = window.innerHeight - rect.height - padding;
    }
    container.style.left = newLeft + 'px';
    container.style.top = newTop + 'px';
  }

  updateUI(result) {
    if (!result) return;
    this.ui.score.textContent = result.score;
    this.ui.level.textContent = result.level;
    this.ui.score.className = 'mb-score';
    this.ui.level.className = 'mb-level';
    this.ui.score.style.color = '';
    this.ui.level.style.color = '';
    if (result.level === LEVELS.REAL.label) {
      this.ui.score.classList.add('mb-real');
      this.ui.level.classList.add('mb-real');
    } else if (result.level === LEVELS.SUSPICIOUS.label) {
      this.ui.score.classList.add('mb-suspicious');
      this.ui.level.classList.add('mb-suspicious');
    } else if (result.level === 'CALIBRATING...') {
      this.ui.score.style.color = '#666';
      this.ui.level.style.color = '#666';
    } else {
      this.ui.score.classList.add('mb-fake');
      this.ui.level.classList.add('mb-fake');
    }
    this.ui.blink.textContent = (result.breakdown?.blink ?? '--') + '%';
    this.ui.mouth.textContent = result.breakdown?.mar !== undefined ? result.breakdown.mar.toFixed(3) : '--';
    this.ui.stability.textContent = (result.breakdown?.stability ?? '--') + '%';
    
    if (result.rppg) {
      let rppgText = result.rppg.status;
      if (result.rppg.sqi > 80) rppgText += ` (${result.rppg.bpm} BPM)`;
      this.ui.rppg.textContent = rppgText;
      this.ui.rppg.style.color = result.rppg.sqi > 80 ? '#00ff88' : result.rppg.sqi > 40 ? '#ffab00' : '#ff1744';
    } else {
      this.ui.rppg.textContent = '--';
    }
  }

  async startScreenCapture() {
    console.log('Requesting screen capture');
    this.ui.level.textContent = 'Please select a screen or tab to analyze.';
    this.ui.score.textContent = '--';
    this.ui.score.className = 'mb-score';
    this.ui.level.className = 'mb-level';

    try {
      this.fallbackStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      const video = document.createElement('video');
      video.srcObject = this.fallbackStream;
      video.playsInline = true;
      video.muted = true;
      await video.play();
      this.videoElement = video;
      this.usingFallback = false;
      this.ui.level.textContent = 'Analyzing screen/tab capture';
      
      this.initAudioAnalyser(this.fallbackStream);
      this.startAnalysis();
      
      this.fallbackStream.getVideoTracks()[0].addEventListener('ended', () => {
        console.log('Screen capture ended, switching to fallback');
        this.startCamera();
      });
      
    } catch (err) {
      console.warn('Screen capture denied/failed, falling back to local camera', err);
      this.startCamera();
    }
  }

  async startCamera() {
    console.log('Using local camera for analysis');
    this.ui.level.textContent = 'Platform video is protected. Using local camera for real-time analysis.';
    this.ui.score.textContent = '--';
    this.ui.score.className = 'mb-score';
    this.ui.level.className = 'mb-level';

    try {
      this.fallbackStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      const video = document.createElement('video');
      video.srcObject = this.fallbackStream;
      video.playsInline = true;
      video.muted = true;
      await video.play();
      this.videoElement = video;
      this.usingFallback = true;
      
      this.initAudioAnalyser(this.fallbackStream);
      this.startAnalysis();
    } catch (err) {
      this.ui.level.textContent = 'Camera access denied';
      console.error('Camera failed', err);
    }
  }

  initAudioAnalyser(stream) {
    if (!stream.getAudioTracks().length) {
      console.warn("No audio tracks found, lip-sync drift will be disabled.");
      return;
    }
    try {
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const source = this.audioContext.createMediaStreamSource(stream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 256;
      source.connect(this.analyser);
      this.dataArray = new Uint8Array(this.analyser.frequencyBinCount);
    } catch (e) {
      console.error("Audio analyser setup failed", e);
    }
  }

  getAudioVolume() {
    if (!this.analyser || !this.dataArray) return null;
    this.analyser.getByteFrequencyData(this.dataArray);
    let sum = 0;
    for (let i = 0; i < this.dataArray.length; i++) {
      sum += this.dataArray[i];
    }
    return sum / this.dataArray.length;
  }

  startAnalysis() {
    this.ui.level.textContent = 'LOADING MODELS...';
    // Send message to iframe to initialize
    if (this.iframe.contentWindow) {
      this.iframe.contentWindow.postMessage({ type: 'INIT' }, '*');
    }
  }

  detectLoop = () => {
    if (!this.isDetecting || !this.videoElement) return;

    requestAnimationFrame(this.detectLoop);

    const now = performance.now();
    if (now - this.lastFrameTime < 120) return;
    this.lastFrameTime = now;

    if (this.videoElement.readyState < 2 || this.videoElement.videoWidth === 0) {
      return;
    }

    this.canvas.width = this.videoElement.videoWidth;
    this.canvas.height = this.videoElement.videoHeight;
    try {
      this.ctx.drawImage(this.videoElement, 0, 0, this.canvas.width, this.canvas.height);
      const imageData = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
      
      if (this.iframe.contentWindow) {
        const audioVolume = this.getAudioVolume();
        
        // Send array buffer and transfer ownership
        this.iframe.contentWindow.postMessage({
          type: 'FRAME',
          buffer: imageData.data.buffer,
          width: this.canvas.width,
          height: this.canvas.height,
          timestamp: now,
          audioVolume: audioVolume
        }, '*', [imageData.data.buffer]);
      }
    } catch (err) {
      console.error("Canvas draw error", err);
      this.isDetecting = false;
      this.ui.level.textContent = 'Canvas access restricted';
      return;
    }
  }
}

// Start
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => new DetectorExtension());
} else {
  new DetectorExtension();
}
