import { useState } from "react";
import { api } from "../api";
import { Modal } from "./Modal.jsx";
import { errorMessage, getLocalDateString } from "../utils/taskHelpers.js";

export function CreateTaskModal({ orgData, onClose, onCreated, parent }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [deadline, setDeadline] = useState("");
  const [priority, setPriority] = useState("Medium");
  const [assigneeType, setAssigneeType] = useState("position");
  const [assigneePosition, setAssigneePosition] = useState("");
  const [assigneeDepartment, setAssigneeDepartment] = useState("");
  const [assigneeMember, setAssigneeMember] = useState("");
  const [allowSubtasks, setAllowSubtasks] = useState(!parent);
  const [requiredSubtask, setRequiredSubtask] = useState(true);
  const [error, setError] = useState("");

  const allMembers = [];
  const seenMemberIds = new Set();
  for (const pos of orgData?.positions || []) {
    for (const m of pos.memberIds || []) {
      const id = String(m._id || m.id);
      if (!seenMemberIds.has(id)) {
        seenMemberIds.add(id);
        allMembers.push({ ...m, positionName: pos.name });
      }
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (deadline < getLocalDateString()) {
      setError("Deadline must be today or a future date");
      return;
    }
    try {
      await api.post("/tasks", {
        title,
        description,
        deadline,
        priority,
        assigneeType,
        assigneePosition: assigneeType === "position" ? assigneePosition : undefined,
        assigneeDepartment: assigneeType === "department" ? assigneeDepartment : undefined,
        assigneeMember: assigneeType === "member" ? assigneeMember : undefined,
        allowSubtasks,
        required: parent ? requiredSubtask : undefined,
        parent: parent?._id
      });
      onCreated();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <Modal title={parent ? "Create subtask" : "Create task"} onClose={onClose}>
      <form className="stack-form" onSubmit={submit}>
        <label>
          Title
          <input value={title} onChange={e => setTitle(e.target.value)} required />
        </label>
        <label>
          Description
          <textarea value={description} onChange={e => setDescription(e.target.value)} />
        </label>
        <div className="form-row">
          <label>
            Deadline
            <input type="date" value={deadline} min={getLocalDateString()} onChange={e => setDeadline(e.target.value)} required />
          </label>
          <label>
            Priority
            <select value={priority} onChange={e => setPriority(e.target.value)}>
              <option>Low</option>
              <option>Medium</option>
              <option>High</option>
              <option>Urgent</option>
            </select>
          </label>
        </div>
        <label>
          Assign to
          <select value={assigneeType} onChange={e => setAssigneeType(e.target.value)}>
            <option value="position">Position</option>
            <option value="department">Department</option>
            <option value="member">Member</option>
          </select>
        </label>
        {assigneeType === "position" && (
          <label>
            Position
            <select value={assigneePosition} onChange={e => setAssigneePosition(e.target.value)} required>
              <option value="">Select position</option>
              {orgData.positions?.map(p => (
                <option key={p._id} value={p._id}>{p.name}</option>
              ))}
            </select>
          </label>
        )}
        {assigneeType === "department" && (
          <label>
            Department
            <select value={assigneeDepartment} onChange={e => setAssigneeDepartment(e.target.value)} required>
              <option value="">Select department</option>
              {orgData.departments?.map(d => (
                <option key={d._id} value={d._id}>{d.name}</option>
              ))}
            </select>
          </label>
        )}
        {assigneeType === "member" && (
          <label>
            Member
            <select value={assigneeMember} onChange={e => setAssigneeMember(e.target.value)} required>
              <option value="">Select member</option>
              {allMembers.map(m => (
                <option key={m._id || m.id} value={m._id || m.id}>{`${m.fullName} · ${m.positionName}`}</option>
              ))}
            </select>
          </label>
        )}
        {!parent && (
          <label className="checkbox-label">
            <input type="checkbox" checked={allowSubtasks} onChange={e => setAllowSubtasks(e.target.checked)} /> Enable subtask creation
          </label>
        )}
        {parent && (
          <label className="checkbox-label">
            <input type="checkbox" checked={requiredSubtask} onChange={e => setRequiredSubtask(e.target.checked)} /> Required to complete parent task
          </label>
        )}
        {error && <div className="error-message">{error}</div>}
        <button className="primary-button">{parent ? "Create subtask" : "Create task"}</button>
      </form>
    </Modal>
  );
}
