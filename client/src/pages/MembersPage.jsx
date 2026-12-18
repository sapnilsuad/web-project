import { useState } from "react";
import { api } from "../api";
import { errorMessage } from "../utils/taskHelpers.js";

export function MembersPage({ orgData, onRefresh }) {
  const [email, setEmail] = useState("");
  const [position, setPosition] = useState("");
  const [department, setDepartment] = useState("");
  const [message, setMessage] = useState("");

  async function addMember(event) {
    event.preventDefault();
    try {
      await api.post("/organizations/members", { email, position, department: department || undefined });
      setMessage("Member assigned");
      setEmail("");
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  async function removeMember(member) {
    if (!window.confirm(`Remove ${member.fullName} from the organization?`)) return;
    try {
      await api.delete(`/organizations/members/${member.id || member._id}`);
      setMessage("Member removed");
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  const posMap = new Map((orgData?.positions || []).map(p => [String(p._id), p.name]));
  const deptMap = new Map((orgData?.departments || []).map(d => [String(d._id), d.name]));
  const memberList = orgData?.members || [];

  return (
    <div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">PEOPLE</p>
          <h1>Members</h1>
        </div>
      </div>
      {message && <div className="notice">{message}</div>}
      <section className="organization-grid">
        <article className="panel">
          <header><h2>Assign or update member</h2></header>
          <form className="stack-form" onSubmit={addMember}>
            <label>
              Email
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} required />
            </label>
            <label>
              Position
              <select value={position} onChange={e => setPosition(e.target.value)} required>
                <option value="">Select position</option>
                {orgData?.positions?.map(p => <option key={p._id} value={p._id}>{p.name}</option>)}
              </select>
            </label>
            <label>
              Department (optional)
              <select value={department} onChange={e => setDepartment(e.target.value)}>
                <option value="">No department</option>
                {orgData?.departments?.map(d => <option key={d._id} value={d._id}>{d.name}</option>)}
              </select>
            </label>
            <button className="primary-button">Save member assignment</button>
          </form>
        </article>
        <article className="panel">
          <header><h2>{`Organization members (${memberList.length})`}</h2></header>
          {memberList.map(m => (
            <div key={m.id} className="member-row">
              <span className="avatar">{m.fullName?.slice(0, 1).toUpperCase() || "U"}</span>
              <div style={{ flex: 1 }}>
                <strong>{m.fullName}</strong>
                <small>
                  {posMap.get(String(m.positionId)) || "No position"}
                  {m.departmentId ? ` · ${deptMap.get(String(m.departmentId)) || ""}` : ""}
                  {` · ${m.email}`}
                </small>
              </div>
              <div className="hierarchy-actions">
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setEmail(m.email);
                    setPosition(m.positionId ? String(m.positionId) : "");
                    setDepartment(m.departmentId ? String(m.departmentId) : "");
                  }}
                >
                  Edit
                </button>
                {String(m.id) !== String(orgData?.organization?.creator) && (
                  <button type="button" className="link-button" onClick={() => removeMember(m)}>
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </article>
      </section>
    </div>
  );
}
