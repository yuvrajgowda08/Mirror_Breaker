/**
 * EventLogger
 * Records suspicion events with timestamps and scores for forensic reporting.
 */

export class EventLogger {
  constructor() {
    this.events = [];
    this.sessionId = crypto.randomUUID?.() ?? Date.now().toString(36);
    this.sessionStart = Date.now();
    this.lastEventTime = 0;
    this.COOLDOWN = 3000; // min ms between events of the same type
  }

  check(trustResult, blinkMetrics, mouthMetrics, stabilityMetrics, ts) {
    const now = Date.now();
    const newEvents = [];

    if (trustResult.score < 40 && this._canLog('LOW_TRUST', now)) {
      newEvents.push(this._event('LOW_TRUST', 'high', `Trust score dropped to ${trustResult.score}`, trustResult.score, now));
    }

    if (blinkMetrics.suspicionScore > 0.5 && this._canLog('BLINK_ANOMALY', now)) {
      newEvents.push(this._event('BLINK_ANOMALY', 'medium',
        `Abnormal blink pattern — rate: ${blinkMetrics.blinkRate.toFixed(1)}/min`, trustResult.score, now));
    }

    if (mouthMetrics.suspicionScore > 0.5 && this._canLog('MOUTH_ANOMALY', now)) {
      newEvents.push(this._event('MOUTH_ANOMALY', 'medium',
        `Lip-sync drift detected — drift: ${(mouthMetrics.lipSyncDrift * 100).toFixed(0)}%`, trustResult.score, now));
    }

    if (stabilityMetrics.suspicionScore > 0.5 && this._canLog('STABILITY_ANOMALY', now)) {
      newEvents.push(this._event('STABILITY_ANOMALY', 'medium',
        `Facial instability — jitter: ${(stabilityMetrics.jitterScore * 1000).toFixed(2)}`, trustResult.score, now));
    }

    if (blinkMetrics.timeSinceLastBlink > 12000 && this._canLog('NO_BLINK', now)) {
      newEvents.push(this._event('NO_BLINK', 'high',
        `No blink for ${(blinkMetrics.timeSinceLastBlink / 1000).toFixed(1)}s`, trustResult.score, now));
    }

    this.events.push(...newEvents);
    return newEvents;
  }

  _canLog(type, now) {
    const last = this.events.filter(e => e.type === type).pop();
    return !last || (now - last.timestamp) > this.COOLDOWN;
  }

  _event(type, severity, message, score, now) {
    return { id: crypto.randomUUID?.() ?? Math.random().toString(36).slice(2), type, severity, message, score, timestamp: now };
  }

  getEvents() { return this.events; }

  exportJSON() {
    return JSON.stringify({
      sessionId: this.sessionId,
      sessionStart: this.sessionStart,
      sessionEnd: Date.now(),
      totalEvents: this.events.length,
      events: this.events,
    }, null, 2);
  }

  clear() { this.events = []; }
}

export default EventLogger;
