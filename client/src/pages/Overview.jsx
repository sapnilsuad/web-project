import { useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { api } from "../api";
import { NavIcon } from "../components/Icons.jsx";

function StatCard({ label, value, subtitle, tone, icon }) {
  return (
    <article className={`stat-card ${tone}`}>
      <div className="stat-card-top">
        <span>{label}</span>
        <span className={`stat-icon ${tone}`}>
          <NavIcon name={icon} size={17} />
        </span>
      </div>
      <strong>{value}</strong>
      {subtitle && <small className="stat-sub">{subtitle}</small>}
    </article>
  );
}

export function Overview({ orgData }) {
  const navigate = useNavigate();
  const [dashboard, setDashboard] = useState(null);

  useEffect(() => {
    api.get("/tasks/dashboard")
      .then(r => setDashboard(r.data))
      .catch(() => setDashboard({ stats: {}, activity: [], upcoming: [] }));
  }, []);

  const stats = dashboard?.stats || {};
  const upcoming = dashboard?.upcoming || [];
  const total = stats.total || 0;
  const completed = stats.completed || 0;
  const completionRate = total ? Math.round((completed / total) * 100) : 0;

  return (
    <div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">WORKSPACE OVERVIEW</p>
          <h1>Good to have you here</h1>
        </div>
        {orgData?.organization && (
          <div className="overview-actions">
            <NavLink className="secondary-button" to="/my-tasks">My Tasks</NavLink>
            <NavLink className="primary-button" to="/tasks">Open Task Board</NavLink>
          </div>
        )}
      </div>

      {!orgData?.organization ? (
        <div className="empty-state">
          <div className="empty-icon"><NavIcon name="organization" size={26} /></div>
          <h2>Set up your organization</h2>
          <p>Create a club or join with an invite code to unlock positions, tasks, and team workflows.</p>
          <NavLink className="primary-link" to="/organization">Create or join organization</NavLink>
        </div>
      ) : (
        <>
          <section className="stat-grid">
            <StatCard
              label="Total tasks"
              value={total}
              subtitle={`${stats.active || 0} active across workspace`}
              tone="indigo"
              icon="tasks"
            />
            <StatCard
              label="Completed"
              value={completed}
              subtitle={`${completionRate}% completion rate`}
              tone="emerald"
              icon="my-tasks"
            />
            <StatCard
              label="Pending reviews"
              value={stats.pendingReviews || 0}
              subtitle="Awaiting superior sign-off"
              tone="amber"
              icon="bell"
            />
            <StatCard
              label="Overdue"
              value={stats.overdue || 0}
              subtitle={stats.overdue ? "Needs immediate attention" : "All schedules on track"}
              tone="rose"
              icon="reports"
            />
          </section>

          <section className="dashboard-grid">
            <article className="panel">
              <header>
                <div>
                  <p className="eyebrow">RECENT ACTIVITY</p>
                  <h2>Latest updates</h2>
                </div>
                <NavLink className="link-button panel-header-link" to="/tasks">View board →</NavLink>
              </header>
              {dashboard?.activity?.length ? dashboard.activity.map(item => (
                <button
                  key={item._id}
                  className="activity-row activity-link"
                  onClick={() => navigate(`/tasks?task=${item._id}`)}
                >
                  <span className={`status-dot ${item.status?.toLowerCase().replaceAll(" ", "-")}`} />
                  <div className="activity-body">
                    <strong>{item.title}</strong>
                    <small>{new Date(item.updatedAt).toLocaleDateString()} · {item.priority || "Medium"} priority</small>
                  </div>
                  <span className="task-status-badge">{item.status}</span>
                </button>
              )) : <p className="muted">No recent activity yet.</p>}
            </article>

            <article className="panel">
              <header>
                <div>
                  <p className="eyebrow">DEADLINES</p>
                  <h2>Upcoming work</h2>
                </div>
                <NavLink className="link-button panel-header-link" to="/my-tasks">My Tasks →</NavLink>
              </header>
              <div className="deadline-list">
                {upcoming.length ? upcoming.map(item => {
                  const overdue = new Date(item.deadline).getTime() < Date.now();
                  return (
                    <button
                      key={item._id}
                      className={overdue ? "deadline-item deadline-overdue" : "deadline-item"}
                      onClick={() => navigate(`/tasks?task=${item._id}`)}
                    >
                      <div className="deadline-item-top">
                        <strong>{item.title}</strong>
                        <span className={`priority ${item.priority?.toLowerCase() || "medium"}`}>{item.priority}</span>
                      </div>
                      <small>
                        {overdue ? "Overdue · " : "Due "}
                        {new Date(item.deadline).toLocaleDateString()} · {item.assigneeName} · {item.status}
                      </small>
                    </button>
                  );
                }) : <p className="muted">No upcoming tasks.</p>}
              </div>
            </article>
          </section>
        </>
      )}
    </div>
  );
}
