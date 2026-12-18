import { useState } from "react";
import { api } from "../api";
import { NavIcon } from "../components/Icons.jsx";
import { errorMessage, isPositionAncestor } from "../utils/taskHelpers.js";

export function OrganizationPage({ orgData, onRefresh, onUserRefresh, user }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [inviteCodeInput, setInviteCodeInput] = useState("");
  const [positionName, setPositionName] = useState("");
  const [departmentName, setDepartmentName] = useState("");
  const [departmentHead, setDepartmentHead] = useState("");
  const [message, setMessage] = useState("");
  const [draggedPosition, setDraggedPosition] = useState(null);
  const [dragOverPosition, setDragOverPosition] = useState(null);
  const [dropPlacement, setDropPlacement] = useState(null);

  const canEditHierarchy = !!(user?.position?.isAdmin || orgData?.organization?.creator === user?.id);

  async function createOrg(event) {
    event.preventDefault();
    try {
      await api.post("/organizations", { name, description });
      setMessage("Organization created");
      await onUserRefresh?.();
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  async function joinOrg(event) {
    event.preventDefault();
    try {
      const response = await api.post("/organizations/join", { inviteCode: inviteCodeInput });
      setMessage(response.data.message || "Joined organization");
      await onUserRefresh?.();
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  async function regenerateInvite() {
    try {
      await api.post("/organizations/invite/regenerate");
      setMessage("Invite code regenerated");
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  async function addPosition(event) {
    event.preventDefault();
    try {
      await api.post("/organizations/positions", { name: positionName });
      setPositionName("");
      setMessage("Position created");
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  async function addDepartment(event) {
    event.preventDefault();
    try {
      await api.post("/organizations/departments", { name: departmentName, headPosition: departmentHead || undefined });
      setDepartmentName("");
      setDepartmentHead("");
      setMessage("Department created");
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  async function renamePosition(position) {
    const nextName = window.prompt("Rename position", position.name);
    if (!nextName || nextName.trim() === position.name) return;
    try {
      await api.patch(`/organizations/positions/${position._id}`, { name: nextName.trim() });
      setMessage("Position renamed");
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  async function deletePosition(position) {
    if (!window.confirm(`Delete position "${position.name}"?`)) return;
    try {
      await api.delete(`/organizations/positions/${position._id}`);
      setMessage("Position deleted");
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  async function renameDepartment(department) {
    const nextName = window.prompt("Rename department", department.name);
    if (!nextName || nextName.trim() === department.name) return;
    try {
      await api.patch(`/organizations/departments/${department._id}`, { name: nextName.trim() });
      setMessage("Department renamed");
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  async function deleteDepartment(department) {
    if (!window.confirm(`Delete department "${department.name}"?`)) return;
    try {
      await api.delete(`/organizations/departments/${department._id}`);
      setMessage("Department deleted");
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  const positions = orgData?.positions || [];
  const positionsById = new Map(positions.map(position => [String(position._id), position]));
  const childrenByParent = new Map();
  const rootPositions = [];
  for (const position of positions) {
    const parentId = position.parent == null ? null : String(position.parent);
    if (parentId && positionsById.has(parentId)) {
      if (!childrenByParent.has(parentId)) childrenByParent.set(parentId, []);
      childrenByParent.get(parentId).push(position);
    } else {
      rootPositions.push(position);
    }
  }

  async function updatePositionParent(position, parentId) {
    if (String(position.parent ?? "") === String(parentId ?? "")) {
      setDraggedPosition(null);
      setDragOverPosition(null);
      setDropPlacement(null);
      return;
    }
    try {
      await api.patch(`/organizations/positions/${position._id}`, { parent: parentId });
      setMessage("Position hierarchy updated");
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setDraggedPosition(null);
      setDragOverPosition(null);
      setDropPlacement(null);
    }
  }

  async function swapPositionOrder(position, otherPosition) {
    try {
      await api.patch(`/organizations/positions/${position._id}/order`, { swapWith: otherPosition._id });
      setMessage("Position order swapped");
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setDraggedPosition(null);
      setDragOverPosition(null);
      setDropPlacement(null);
    }
  }

  function getPreviousSibling(position) {
    const currentParentId = position.parent == null ? "" : String(position.parent);
    const siblings = positions.filter(item => String(item.parent ?? "") === currentParentId);
    const index = siblings.findIndex(item => String(item._id) === String(position._id));
    return siblings[index - 1] || null;
  }

  function changeHierarchyLevel(position, direction) {
    if (direction === "outdent") {
      const currentParent = positionsById.get(String(position.parent));
      updatePositionParent(position, currentParent?.parent ?? null);
      return;
    }
    const previousPosition = getPreviousSibling(position);
    if (!previousPosition) {
      setMessage("Move this position below another position at the same level before indenting it");
      setDraggedPosition(null);
      setDragOverPosition(null);
      return;
    }
    updatePositionParent(position, previousPosition._id);
  }

  function renderPosition(position) {
    const id = String(position._id);
    const children = childrenByParent.get(id) || [];
    const draggedItem = positionsById.get(draggedPosition);
    const invalidTarget = draggedPosition === id || (draggedPosition && isPositionAncestor(draggedPosition, id, positions));
    const canSwap = draggedItem && String(draggedItem.parent ?? "") === String(position.parent ?? "");
    const activeDropClass = dropPlacement === "before"
      ? (canSwap ? " drop-before" : " drop-invalid")
      : (invalidTarget ? " drop-invalid" : " drop-target");
    const nodeClass = `hierarchy-node${dragOverPosition === id ? activeDropClass : ""}`;

    return (
      <div key={id} className="hierarchy-branch">
        <div
          className={nodeClass}
          draggable={canEditHierarchy}
          onDragStart={event => {
            if (!canEditHierarchy) return;
            setDraggedPosition(id);
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", id);
          }}
          onDragEnd={() => {
            setDraggedPosition(null);
            setDragOverPosition(null);
            setDropPlacement(null);
          }}
          onDragOver={event => {
            if (!canEditHierarchy || !draggedPosition) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            const bounds = event.currentTarget.getBoundingClientRect();
            setDragOverPosition(id);
            setDropPlacement(event.clientY < bounds.top + bounds.height / 2 ? "before" : "inside");
          }}
          onDrop={event => {
            event.preventDefault();
            event.stopPropagation();
            if (!draggedPosition) return;
            const source = positionsById.get(draggedPosition);
            const bounds = event.currentTarget.getBoundingClientRect();
            const dropBefore = event.clientY < bounds.top + bounds.height / 2;
            if (source && dropBefore) {
              if (String(source.parent ?? "") !== String(position.parent ?? "")) {
                setMessage("To swap positions, drop them at the same hierarchy level");
                return;
              }
              swapPositionOrder(source, position);
              return;
            }
            if (invalidTarget) {
              setMessage("A position cannot report to itself or one of its subordinates");
              return;
            }
            if (source) updatePositionParent(source, position._id);
          }}
        >
          <span className="node-dot" />
          <div className="hierarchy-label">
            <div className="hierarchy-title-row">
              <strong>{position.name}</strong>
              {position.isAdmin && <span className="role-pill">Admin</span>}
            </div>
            <small>{position.memberIds?.length || 0} member(s)</small>
          </div>
          {canEditHierarchy && (
            <div className="hierarchy-actions">
              <button
                type="button"
                className="hierarchy-action"
                aria-label={`Move ${position.name} up one level`}
                title="Move up one level"
                disabled={position.parent == null}
                onClick={event => {
                  event.stopPropagation();
                  changeHierarchyLevel(position, "outdent");
                }}
              >
                ←
              </button>
              <button
                type="button"
                className="hierarchy-action"
                aria-label={`Move ${position.name} down one level`}
                title="Move down one level"
                disabled={!getPreviousSibling(position)}
                onClick={event => {
                  event.stopPropagation();
                  changeHierarchyLevel(position, "indent");
                }}
              >
                →
              </button>
              <button
                type="button"
                className="hierarchy-action"
                aria-label={`Rename ${position.name}`}
                title="Rename position"
                onClick={event => {
                  event.stopPropagation();
                  renamePosition(position);
                }}
              >
                ✎
              </button>
              {!position.isAdmin && (
                <button
                  type="button"
                  className="hierarchy-action"
                  aria-label={`Delete ${position.name}`}
                  title="Delete position"
                  onClick={event => {
                    event.stopPropagation();
                    deletePosition(position);
                  }}
                >
                  ×
                </button>
              )}
            </div>
          )}
        </div>
        {children.length > 0 && (
          <div className="hierarchy-children">{children.map(renderPosition)}</div>
        )}
      </div>
    );
  }

  function handleRootDrop(event) {
    event.preventDefault();
    if (!draggedPosition) return;
    const source = positionsById.get(draggedPosition);
    if (!source) return;
    updatePositionParent(source, null);
  }

  if (!orgData?.organization) {
    return (
      <div>
        <div className="page-heading">
          <div>
            <p className="eyebrow">ORGANIZATION</p>
            <h1>Create or join a club</h1>
          </div>
        </div>
        {message && <div className="notice">{message}</div>}
        <section className="organization-grid">
          <form className="form-panel" onSubmit={createOrg}>
            <h2>Create your club</h2>
            <label>
              Organization name
              <input value={name} onChange={e => setName(e.target.value)} required />
            </label>
            <label>
              Description
              <textarea value={description} onChange={e => setDescription(e.target.value)} />
            </label>
            <button className="primary-button">Create organization</button>
          </form>
          <form className="form-panel" onSubmit={joinOrg}>
            <h2>Join with invite code</h2>
            <label>
              Invite code
              <input placeholder="e.g. A1B2C3D4" value={inviteCodeInput} onChange={e => setInviteCodeInput(e.target.value)} required />
            </label>
            <p className="muted">Ask your club President or administrator for the organization invite code.</p>
            <button className="secondary-button">Join organization</button>
          </form>
        </section>
      </div>
    );
  }

  const memberCount = orgData?.members?.length ?? positions.reduce((sum, p) => sum + (p.memberIds?.length || 0), 0);

  return (
    <div>
      <div className="page-heading org-page-heading">
        <div>
          <p className="eyebrow">ORGANIZATION</p>
          <h1>{orgData.organization.name}</h1>
          {orgData.organization.description && <p className="muted org-subtitle">{orgData.organization.description}</p>}
          <div className="org-summary-pills">
            <span className="summary-pill">{positions.length} Positions</span>
            <span className="summary-pill">{orgData.departments.length} Departments</span>
            <span className="summary-pill">{memberCount} Members</span>
          </div>
        </div>
        {canEditHierarchy && orgData.organization.inviteCode && (
          <div className="invite-code-box">
            <div className="invite-code-meta">
              <small>INVITE CODE</small>
              <strong>{orgData.organization.inviteCode}</strong>
            </div>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                navigator.clipboard?.writeText(orgData.organization.inviteCode);
                setMessage("Invite code copied");
              }}
            >
              Copy
            </button>
            <button type="button" className="link-button invite-regen-btn" onClick={regenerateInvite}>Regenerate</button>
          </div>
        )}
      </div>
      {message && <div className="notice">{message}</div>}
      <section className="organization-grid">
        <article className="panel">
          <header>
            <div>
              <p className="eyebrow">STRUCTURE</p>
              <h2>Position hierarchy</h2>
            </div>
            <span className="panel-count">{positions.length}</span>
          </header>
          {canEditHierarchy && (
            <p className="muted hierarchy-help">
              Drop on the top half of a sibling to swap order, or the bottom half to make it a parent. Use the arrows to move one level up or down; drop at the root for top-level.
            </p>
          )}
          <div className="hierarchy">
            {rootPositions.map(renderPosition)}
            {canEditHierarchy && (
              <div
                className={dragOverPosition === "root" ? "hierarchy-root-drop drop-target" : "hierarchy-root-drop"}
                onDragOver={event => {
                  if (!draggedPosition) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  setDragOverPosition("root");
                  setDropPlacement(null);
                }}
                onDrop={handleRootDrop}
              >
                Drop here to make a top-level position
              </div>
            )}
          </div>
          <form className="inline-form" onSubmit={addPosition}>
            <input aria-label="Position name" placeholder="New position name" value={positionName} onChange={e => setPositionName(e.target.value)} required />
            <button className="primary-button">Add position</button>
          </form>
        </article>
        <article className="panel">
          <header>
            <div>
              <p className="eyebrow">WORKSTREAMS</p>
              <h2>Departments</h2>
            </div>
            <span className="panel-count">{orgData.departments.length}</span>
          </header>
          <div className="department-list">
            {orgData.departments.length === 0 ? (
              <p className="muted">No departments yet. Add one below.</p>
            ) : orgData.departments.map(department => {
              const headPos = positionsById.get(String(department.headPosition));
              return (
                <div key={department._id} className="department-row">
                  <span className="department-icon"><NavIcon name="departments" size={17} /></span>
                  <div style={{ flex: 1 }}>
                    <strong>{department.name}</strong>
                    <small>
                      {department.members?.length || 0} members
                      {headPos && <span className="head-pill">Head: {headPos.name}</span>}
                    </small>
                  </div>
                  {canEditHierarchy && (
                    <div className="hierarchy-actions">
                      <button type="button" className="hierarchy-action" title="Rename department" onClick={() => renameDepartment(department)}>✎</button>
                      <button type="button" className="hierarchy-action" title="Delete department" onClick={() => deleteDepartment(department)}>×</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <form className="dept-create-form" onSubmit={addDepartment}>
            <input aria-label="Department name" placeholder="New department name" value={departmentName} onChange={e => setDepartmentName(e.target.value)} required />
            <div className="dept-create-row">
              <select aria-label="Department head position" value={departmentHead} onChange={e => setDepartmentHead(e.target.value)}>
                <option value="">Head position (optional)</option>
                {positions.map(p => <option key={p._id} value={p._id}>{p.name}</option>)}
              </select>
              <button className="primary-button">Add department</button>
            </div>
          </form>
        </article>
      </section>
    </div>
  );
}
