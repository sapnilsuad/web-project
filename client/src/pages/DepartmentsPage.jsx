import { useNavigate } from "react-router-dom";
import { NavIcon } from "../components/Icons.jsx";

export function DepartmentsPage({ orgData }) {
  const navigate = useNavigate();
  const positionsById = new Map((orgData?.positions || []).map(p => [String(p._id), p]));

  return (
    <div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">WORKSTREAMS</p>
          <h1>Departments</h1>
        </div>
      </div>
      {!orgData?.departments?.length ? (
        <div className="empty-state">
          <h2>No departments yet</h2>
          <p>Add departments from Organization.</p>
        </div>
      ) : (
        <section className="department-grid">
          {orgData.departments.map(department => {
            const headPosition = positionsById.get(String(department.headPosition));
            const members = department.members || [];
            return (
              <article key={department._id} className="department-card">
                <div className="department-icon large"><NavIcon name="departments" size={22} /></div>
                <h2>{department.name}</h2>
                <p>
                  {members.length} {members.length === 1 ? "member" : "members"}
                  {headPosition ? ` · Head: ${headPosition.name}` : ""}
                </p>
                {members.length > 0 && (
                  <p className="muted department-member-names">
                    {members.map(m => (typeof m === "object" ? m.fullName : "Member")).join(", ")}
                  </p>
                )}
                <div className="avatar-stack">
                  {members.slice(0, 4).map(member => (
                    <span key={member._id || member} className="avatar">
                      {typeof member === "object" ? member.fullName?.slice(0, 1).toUpperCase() : "U"}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  className="secondary-button department-tasks-btn"
                  onClick={() => navigate(`/tasks?q=${encodeURIComponent(department.name)}`)}
                >
                  View tasks →
                </button>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
