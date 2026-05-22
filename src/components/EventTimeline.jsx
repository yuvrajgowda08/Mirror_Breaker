import { useRef, useEffect } from 'react';
import './EventTimeline.css';

const SEVERITY_COLORS = { high: '#ff1744', medium: '#ffab00', low: '#6378ff' };
const TYPE_ICONS = {
  LOW_TRUST:         '⚠️',
  BLINK_ANOMALY:     '👁',
  MOUTH_ANOMALY:     '👄',
  STABILITY_ANOMALY: '📡',
  NO_BLINK:          '🚫',
};

function formatTime(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function EventTimeline({ events, onClear }) {
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [events]);

  return (
    <div className="event-timeline">
      <div className="timeline-header">
        <div className="timeline-title-row">
          <span className="timeline-title">EVENT LOG</span>
          <span className="event-count">{events.length} events</span>
        </div>
        {events.length > 0 && (
          <button className="btn-clear" onClick={onClear} id="btn-clear-events">Clear</button>
        )}
      </div>

      <div className="timeline-body">
        {events.length === 0 ? (
          <div className="timeline-empty">
            <span className="empty-icon">✅</span>
            <span>No anomalies detected</span>
          </div>
        ) : (
          events.slice().reverse().map(ev => (
            <div key={ev.id} className="timeline-event" data-severity={ev.severity}>
              <div className="event-dot" style={{ background: SEVERITY_COLORS[ev.severity] }} />
              <div className="event-body">
                <div className="event-top">
                  <span className="event-icon">{TYPE_ICONS[ev.type] ?? '⚡'}</span>
                  <span className="event-type">{ev.type.replace(/_/g, ' ')}</span>
                  <span className="event-score" style={{ color: SEVERITY_COLORS[ev.severity] }}>
                    Trust {ev.score}
                  </span>
                </div>
                <p className="event-message">{ev.message}</p>
                <span className="event-time">{formatTime(ev.timestamp)}</span>
              </div>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}

export default EventTimeline;
