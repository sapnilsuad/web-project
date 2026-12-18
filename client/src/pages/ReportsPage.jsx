import { useEffect, useState } from "react";
import { api } from "../api";

export function ReportsPage() {
  const [report, setReport] = useState(null);

  useEffect(() => {
    api.get("/tasks/dashboard")
      .then(response => setReport(response.data))
      .catch(() => setReport({ stats: {} }));
  }, []);

  const stats = report?.stats || {};
  const items = [
    ["Total tasks", stats.total || 0],
    ["Completed", stats.completed || 0],
    ["Active", stats.active || 0],
    ["Overdue", stats.overdue || 0],
    ["Pending reviews", stats.pendingReviews || 0]
  ];
  const departmentDistribution = report?.departmentDistribution || [];
  const memberWorkload = report?.memberWorkload || [];
  const completionPct = stats.total ? Math.round(((stats.completed || 0) / stats.total) * 100) : 0;
  const completionDeg = stats.total ? Math.round(((stats.completed || 0) / stats.total) * 360) : 0;

  function downloadCsv() {
    const rows = [
      ["Metric", "Value"],
      ...items.map(([label, val]) => [label, val]),
      [],
      ["Assignee", "Total", "Active", "Pending Review", "Completed", "Overdue"],
      ...memberWorkload.map(m => [m.name, m.total, m.active, m.pendingReviews, m.completed, m.overdue])
    ];
    const csv = rows
      .map(r => r.map(cell => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "clubflow-report.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ANALYTICS</p>
          <h1>Reports</h1>
        </div>
        <button type="button" className="secondary-button" onClick={downloadCsv}>
          Export CSV
        </button>
      </div>
      <section className="report-layout">
        <article className="panel report-chart">
          <header><h2>Task status overview</h2></header>
          <div className="bar-chart">
            {items.map(([label, value]) => (
              <div key={String(label)} className="bar-row">
                <span>{label}</span>
                <div><b style={{ width: `${Math.min(100, Number(value) * 12)}%` }} /></div>
                <strong>{value}</strong>
              </div>
            ))}
            {departmentDistribution.map(item => (
              <div key={item.name} className="bar-row">
                <span>{item.name}</span>
                <div><b style={{ width: `${Math.min(100, item.count * 20)}%` }} /></div>
                <strong>{item.count}</strong>
              </div>
            ))}
          </div>
        </article>
        <article className="panel">
          <header><h2>Completion summary</h2></header>
          <div className="completion-ring" style={{ "--progress": `${completionDeg}deg` }}>
            <div>
              <strong>{completionPct}%</strong>
              <span>complete</span>
            </div>
          </div>
        </article>
      </section>

      <article className="panel report-workload-panel">
        <header><h2>Member &amp; team workload</h2></header>
        {memberWorkload.length === 0 ? (
          <p className="muted">No task workload data yet.</p>
        ) : (
          <div className="workload-table">
            <div className="workload-row workload-head">
              <strong>Assignee</strong>
              <span>Total</span>
              <span>Active</span>
              <span>Review</span>
              <span>Done</span>
              <span>Overdue</span>
            </div>
            {memberWorkload.map(m => (
              <div key={m.name} className="workload-row">
                <strong>{m.name}</strong>
                <span>{m.total}</span>
                <span>{m.active}</span>
                <span>{m.pendingReviews}</span>
                <span>{m.completed}</span>
                <span className={m.overdue ? "text-overdue" : ""}>{m.overdue}</span>
              </div>
            ))}
          </div>
        )}
      </article>
    </div>
  );
}
