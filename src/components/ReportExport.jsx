import './ReportExport.css';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function ReportExport({ exportReport, events, trustResult }) {
  const handleExport = () => {
    const rawJson = exportReport();
    const data = JSON.parse(rawJson);

    const doc = new jsPDF();

    // Title
    doc.setFontSize(20);
    doc.text('MirrorBreaker Forensic Report', 14, 22);

    // Meta details
    doc.setFontSize(11);
    doc.setTextColor(100);
    doc.text(`Session ID: ${data.sessionId}`, 14, 32);
    doc.text(`Start Time: ${new Date(data.sessionStart).toLocaleString()}`, 14, 38);
    doc.text(`End Time: ${new Date(data.sessionEnd).toLocaleString()}`, 14, 44);
    doc.text(`Total Events Logged: ${data.totalEvents}`, 14, 50);

    // Table
    const tableColumn = ["Time", "Type", "Severity", "Message", "Trust Score"];
    const tableRows = [];

    data.events.forEach(event => {
      const eventData = [
        new Date(event.timestamp).toLocaleTimeString(),
        event.type,
        event.severity.toUpperCase(),
        event.message,
        event.score
      ];
      tableRows.push(eventData);
    });

    autoTable(doc, {
      head: [tableColumn],
      body: tableRows,
      startY: 60,
      styles: { fontSize: 9 },
      headStyles: { fillColor: [99, 120, 255] },
      alternateRowStyles: { fillColor: [240, 240, 245] }
    });

    doc.save(`mirrorbreaker-report-${Date.now()}.pdf`);
  };

  const highEvents = events.filter(e => e.severity === 'high').length;
  const avgScore   = trustResult?.score ?? '--';

  return (
    <div className="report-export">
      <div className="report-stats">
        <div className="stat-pill">
          <span className="stat-num">{events.length}</span>
          <span className="stat-lbl">Events</span>
        </div>
        <div className="stat-pill high">
          <span className="stat-num">{highEvents}</span>
          <span className="stat-lbl">High Risk</span>
        </div>
        <div className="stat-pill">
          <span className="stat-num">{avgScore}</span>
          <span className="stat-lbl">Trust</span>
        </div>
      </div>
      <button
        className="btn-export"
        onClick={handleExport}
        disabled={events.length === 0}
        id="btn-export-report"
        title="Export forensic report as JSON"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" width="14" height="14">
          <path fillRule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clipRule="evenodd" />
        </svg>
        Export Forensic Report
      </button>
    </div>
  );
}

export default ReportExport;
