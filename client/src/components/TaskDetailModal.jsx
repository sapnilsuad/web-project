import { useEffect, useState } from "react";
import { api } from "../api";
import { Modal } from "./Modal.jsx";
import { CreateTaskModal } from "./CreateTaskModal.jsx";
import {
  canUserReviewTask,
  canUserStartTask,
  errorMessage,
  getLocalDateString,
  isOrgAdminForUser,
  isTaskAssigneeForUser,
  isTaskOverdue
} from "../utils/taskHelpers.js";

export function TaskDetail({ task, orgData, user, onClose, onRefresh }) {
  const [detail, setDetail] = useState(task);
  const [subtasks, setSubtasks] = useState([]);
  const [createSubtask, setCreateSubtask] = useState(false);
  const [reviewComment, setReviewComment] = useState("");
  const [completionNote, setCompletionNote] = useState("");
  const [message, setMessage] = useState("");

  async function refreshDetail() {
    const response = await api.get(`/tasks/${task._id}`);
    setDetail(response.data.task);
    const subtaskResponse = await api.get(`/tasks/${task._id}/subtasks`);
    setSubtasks(subtaskResponse.data.subtasks);
  }

  useEffect(() => {
    refreshDetail().catch(error => setMessage(errorMessage(error)));
  }, [task._id]);

  async function action(path) {
    try {
      if (path === "status") {
        await api.patch(`/tasks/${task._id}/status`, { status: "In Progress" });
      } else if (path === "submit") {
        await api.post(`/tasks/${task._id}/submit`, { note: completionNote });
        setCompletionNote("");
      } else {
        await api.post(`/tasks/${task._id}/${path}`);
      }
      setMessage(path === "submit" ? "Marked as completed and sent to immediate superior for review" : "Status updated");
      await refreshDetail();
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  async function comment(customText) {
    const text = (customText !== undefined ? customText : reviewComment).trim();
    if (!text) {
      setMessage("Enter a comment first");
      return;
    }
    try {
      await api.post(`/tasks/${task._id}/comment`, { comment: text });
      if (customText === undefined) setReviewComment("");
      setMessage("Comment added");
      await refreshDetail();
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  async function review(decision, escalate = false) {
    try {
      await api.post(`/tasks/${task._id}/review`, { decision, comment: reviewComment, escalate });
      setReviewComment("");
      setMessage(
        decision === "Approved"
          ? (escalate ? "Approved and escalated to next superior" : "Task approved")
          : "Revision requested"
      );
      await refreshDetail();
      await onRefresh();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  async function editTask(updates) {
    try {
      await api.patch(`/tasks/${task._id}`, updates);
      setMessage("Task updated");
      await refreshDetail();
      await onRefresh();
      return true;
    } catch (error) {
      setMessage(errorMessage(error));
      return false;
    }
  }

  async function deleteTask() {
    if (!window.confirm(`Delete task "${detail.title}"?`)) return;
    try {
      await api.delete(`/tasks/${task._id}`);
      await onRefresh();
      onClose();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  const completedSubtasks = subtasks.filter(s => s.status === "Completed").length;
  const progress = subtasks.length ? Math.round((completedSubtasks / subtasks.length) * 100) : 0;
  const isOrgAdmin = isOrgAdminForUser(user, orgData);
  const isCreator = detail.creator && String(detail.creator.id || detail.creator._id) === String(user.id || user._id);
  const canAssigneeAct = isTaskAssigneeForUser(detail, user);
  const canStart = canAssigneeAct;
  const canReview = isOrgAdmin || canUserReviewTask(detail, user, orgData?.positions || []);
  const canEdit = isOrgAdmin || isCreator || canReview;
  const canDelete = isOrgAdmin || isCreator;
  const canCreateSubtask = detail.allowSubtasks && (isOrgAdmin || canAssigneeAct);
  const userPos = (orgData?.positions || []).find(p => String(p._id) === String(user.position?.id || user.position?._id));
  const hasSuperiorPosition = userPos?.parent != null;

  return (
    <TaskDetailContent
      detail={detail}
      subtasks={subtasks}
      completedSubtasks={completedSubtasks}
      progress={progress}
      message={message}
      reviewComment={reviewComment}
      completionNote={completionNote}
      createSubtask={createSubtask}
      canAssigneeAct={canAssigneeAct}
      canStart={canStart}
      canReview={canReview}
      canEdit={canEdit}
      canDelete={canDelete}
      canCreateSubtask={canCreateSubtask}
      hasSuperiorPosition={hasSuperiorPosition}
      orgData={orgData}
      user={user}
      onClose={onClose}
      onRefresh={onRefresh}
      onCreateSubtask={() => setCreateSubtask(true)}
      onReviewCommentChange={setReviewComment}
      onCompletionNoteChange={setCompletionNote}
      onMessage={setMessage}
      onAction={action}
      onComment={comment}
      onReview={review}
      onEdit={editTask}
      onDelete={deleteTask}
      onRefreshDetail={refreshDetail}
      onSubtaskCreated={async () => {
        setCreateSubtask(false);
        await refreshDetail();
        await onRefresh();
      }}
      onSubtaskClose={() => setCreateSubtask(false)}
    />
  );
}

function TaskDetailContent({
  detail,
  subtasks,
  completedSubtasks,
  progress,
  message,
  reviewComment,
  completionNote,
  createSubtask,
  canAssigneeAct,
  canStart,
  canReview,
  canEdit,
  canDelete,
  canCreateSubtask,
  hasSuperiorPosition,
  orgData,
  user,
  onClose,
  onRefresh,
  onCreateSubtask,
  onReviewCommentChange,
  onCompletionNoteChange,
  onMessage,
  onAction,
  onComment,
  onReview,
  onEdit,
  onDelete,
  onRefreshDetail,
  onSubtaskCreated,
  onSubtaskClose
}) {
  const [subtaskComment, setSubtaskComment] = useState("");
  const [discussionComment, setDiscussionComment] = useState("");
  const [attachLabel, setAttachLabel] = useState("");
  const [attachUrl, setAttachUrl] = useState("");
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(detail.title || "");
  const [editDesc, setEditDesc] = useState(detail.description || "");
  const [editDeadline, setEditDeadline] = useState(detail.deadline ? new Date(detail.deadline).toISOString().slice(0, 10) : "");
  const [editPriority, setEditPriority] = useState(detail.priority || "Medium");

  useEffect(() => {
    setEditTitle(detail.title || "");
    setEditDesc(detail.description || "");
    setEditDeadline(detail.deadline ? new Date(detail.deadline).toISOString().slice(0, 10) : "");
    setEditPriority(detail.priority || "Medium");
  }, [detail._id, detail.title, detail.description, detail.deadline, detail.priority]);

  async function addAttachment(event) {
    event.preventDefault();
    if (!attachLabel.trim() || !attachUrl.trim()) return;
    try {
      await api.post(`/tasks/${detail._id}/attachments`, { label: attachLabel.trim(), url: attachUrl.trim() });
      setAttachLabel("");
      setAttachUrl("");
      onMessage("Link attached");
      await onRefreshDetail();
    } catch (error) {
      onMessage(errorMessage(error));
    }
  }

  async function removeAttachment(attachmentId) {
    try {
      await api.delete(`/tasks/${detail._id}/attachments/${attachmentId}`);
      onMessage("Link removed");
      await onRefreshDetail();
    } catch (error) {
      onMessage(errorMessage(error));
    }
  }

  async function runSubtaskAction(subtask, action) {
    try {
      if (action === "start") {
        await api.patch(`/tasks/${subtask._id}/status`, { status: "In Progress" });
      } else if (action === "submit") {
        await api.post(`/tasks/${subtask._id}/submit`);
      } else if (action === "comment") {
        if (!subtaskComment.trim()) {
          onMessage("Enter a comment first");
          return;
        }
        await api.post(`/tasks/${subtask._id}/comment`, { comment: subtaskComment });
        setSubtaskComment("");
      } else {
        await api.post(`/tasks/${subtask._id}/review`, {
          decision: action === "approve" ? "Approved" : "Revision Required",
          comment: subtaskComment
        });
        setSubtaskComment("");
      }
      await onRefreshDetail();
      await onRefresh();
    } catch (error) {
      onMessage(errorMessage(error));
    }
  }

  return (
    <Modal title="Task details" onClose={onClose}>
      <div className="task-detail">
        <div className="detail-title">
          <span className={`priority ${detail.priority?.toLowerCase()}`}>{detail.priority}</span>
          <h2>{detail.title}</h2>
          <div className="detail-header-actions">
            {canEdit && (
              <button type="button" className="link-button" onClick={() => setEditing(!editing)}>
                {editing ? "Cancel" : "Edit"}
              </button>
            )}
            {canDelete && (
              <button type="button" className="link-button" onClick={onDelete}>
                Delete
              </button>
            )}
          </div>
        </div>

        {editing ? (
          <form
            className="stack-form"
            onSubmit={async event => {
              event.preventDefault();
              const ok = await onEdit({
                title: editTitle,
                description: editDesc,
                deadline: editDeadline,
                priority: editPriority
              });
              if (ok) setEditing(false);
            }}
          >
            <label>
              Title
              <input value={editTitle} onChange={e => setEditTitle(e.target.value)} required />
            </label>
            <label>
              Description
              <textarea value={editDesc} onChange={e => setEditDesc(e.target.value)} />
            </label>
            <div className="form-row">
              <label>
                Deadline
                <input type="date" value={editDeadline} min={getLocalDateString()} onChange={e => setEditDeadline(e.target.value)} required />
              </label>
              <label>
                Priority
                <select value={editPriority} onChange={e => setEditPriority(e.target.value)}>
                  <option>Low</option>
                  <option>Medium</option>
                  <option>High</option>
                  <option>Urgent</option>
                </select>
              </label>
            </div>
            <button className="primary-button">Save changes</button>
          </form>
        ) : (
          <p>{detail.description || "No description"}</p>
        )}

        <div className="detail-meta">
          <div>
            <span>Status</span>
            <strong>{detail.status}</strong>
          </div>
          <div>
            <span>Deadline</span>
            <strong className={isTaskOverdue(detail) ? "text-overdue" : ""}>
              {new Date(detail.deadline).toLocaleDateString()}
              {isTaskOverdue(detail) ? " (Overdue)" : ""}
            </strong>
          </div>
          <div>
            <span>Assignee</span>
            <strong>{detail.assigneeMember?.fullName || detail.assigneePosition?.name || detail.assigneeDepartment?.name || "Unassigned"}</strong>
          </div>
        </div>

        {subtasks.length > 0 && (
          <section className="subtask-section">
            <header>
              <div>
                <h3>Subtasks</h3>
                <small>{completedSubtasks} of {subtasks.length} completed</small>
              </div>
              <strong>{progress}%</strong>
            </header>
            <div className="progress"><span style={{ width: `${progress}%` }} /></div>
            {subtasks.map(subtask => (
              <div key={subtask._id} className="subtask-row">
                <span className={subtask.status === "Completed" ? "check done" : "check"}>
                  {subtask.status === "Completed" ? "✓" : ""}
                </span>
                <div>
                  <strong>{subtask.title}</strong>
                  <small>
                    {subtask.assigneeMember?.fullName || subtask.assigneePosition?.name || subtask.assigneeDepartment?.name || "Unassigned"} · {subtask.status}
                  </small>
                </div>
                {["Pending", "Revision Required"].includes(subtask.status) &&
                  canUserStartTask(subtask, user) && (
                    <button className="link-button" onClick={() => runSubtaskAction(subtask, "start")}>Start</button>
                  )}
                {["Pending", "In Progress", "Revision Required"].includes(subtask.status) &&
                  isTaskAssigneeForUser(subtask, user) && (
                    <button className="link-button" onClick={() => runSubtaskAction(subtask, "submit")}>Mark completed</button>
                  )}
                {subtask.status === "Submitted for Review" &&
                  (isOrgAdminForUser(user, orgData) || canUserReviewTask(subtask, user, orgData?.positions || [])) && (
                    <>
                      <input
                        className="review-comment subtask-review-comment"
                        placeholder="Review comment"
                        value={subtaskComment}
                        onChange={event => setSubtaskComment(event.target.value)}
                      />
                      <button className="link-button" onClick={() => runSubtaskAction(subtask, "approve")}>Approve</button>
                      <button className="link-button" onClick={() => runSubtaskAction(subtask, "comment")}>Comment</button>
                      <button className="link-button" onClick={() => runSubtaskAction(subtask, "revision")}>Request revision</button>
                    </>
                  )}
              </div>
            ))}
          </section>
        )}

        <section className="history-section">
          <h3>Attachments &amp; links</h3>
          {(detail.attachments || []).length > 0 ? (
            <div className="attachment-list">
              {(detail.attachments || []).map(att => (
                <div key={att.id} className="attachment-row">
                  <a href={att.url} target="_blank" rel="noreferrer">{att.label}</a>
                  <small>{att.addedByName || "Member"}</small>
                  {(String(att.addedBy) === String(user.id || user._id) || isOrgAdminForUser(user, orgData) || canReview) && (
                    <button type="button" className="link-button" onClick={() => removeAttachment(att.id)}>Remove</button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">No links attached yet.</p>
          )}
          <form className="inline-form attachment-form" onSubmit={addAttachment}>
            <input placeholder="Label (e.g. Design draft)" value={attachLabel} onChange={e => setAttachLabel(e.target.value)} required />
            <input type="url" placeholder="https://..." value={attachUrl} onChange={e => setAttachUrl(e.target.value)} required />
            <button type="submit" className="secondary-button">Attach link</button>
          </form>
        </section>

        <section className="history-section">
          <h3>Activity history</h3>
          {(detail.activity || []).map((item, index) => {
            const actor = item.actorName || (item.actor ? `User #${item.actor}` : "");
            const timestamp = item.createdAt ? new Date(item.createdAt).toLocaleString() : "";
            return (
              <div key={index} className="history-row">
                <span />
                <div>
                  <strong>{item.action}</strong>
                  {item.fromLabel && item.toLabel ? (
                    <div className="history-route">
                      <span>{item.fromLabel}</span>
                      <b>→</b>
                      <span>{item.toLabel}</span>
                    </div>
                  ) : (
                    item.details && <small>{item.details}</small>
                  )}
                  {item.note && <small>{item.note}</small>}
                  {item.comment && <small>{`Comment: ${item.comment}`}</small>}
                  {(actor || timestamp) && <small>{[actor, timestamp].filter(Boolean).join(" · ")}</small>}
                </div>
              </div>
            );
          })}
          <form
            className="inline-form discussion-form"
            onSubmit={async event => {
              event.preventDefault();
              if (!discussionComment.trim()) return;
              await onComment(discussionComment);
              setDiscussionComment("");
            }}
          >
            <input
              placeholder="Add a comment or progress update..."
              value={discussionComment}
              onChange={event => setDiscussionComment(event.target.value)}
            />
            <button type="submit" className="secondary-button">Post comment</button>
          </form>
        </section>

        {message && <div className="notice">{message}</div>}

        <div className="review-actions">
          {canCreateSubtask && (
            <button className="secondary-button" onClick={onCreateSubtask}>+ Subtask</button>
          )}
          {["Pending", "Revision Required"].includes(detail.status) && canStart && (
            <button className="secondary-button" onClick={() => onAction("status")}>Start work</button>
          )}
          {["Pending", "In Progress", "Revision Required"].includes(detail.status) && canAssigneeAct && (
            <>
              <input
                className="review-comment"
                placeholder="Completion note or link (optional)"
                value={completionNote}
                onChange={event => onCompletionNoteChange(event.target.value)}
              />
              <button className="primary-button" onClick={() => onAction("submit")}>Mark as completed</button>
            </>
          )}
          {detail.status === "Submitted for Review" && canReview && (
            <>
              <input
                className="review-comment"
                placeholder="Review comment"
                value={reviewComment}
                onChange={event => onReviewCommentChange(event.target.value)}
              />
              <button className="primary-button" onClick={() => onReview("Approved", false)}>Approve</button>
              {hasSuperiorPosition && (
                <button className="secondary-button" onClick={() => onReview("Approved", true)}>Approve & Escalate</button>
              )}
              <button className="secondary-button" onClick={onComment}>Comment</button>
              <button className="danger-button" onClick={() => onReview("Revision Required")}>Request revision</button>
            </>
          )}
        </div>
      </div>

      {createSubtask && (
        <CreateTaskModal
          orgData={orgData}
          parent={detail}
          onClose={onSubtaskClose}
          onCreated={onSubtaskCreated}
        />
      )}
    </Modal>
  );
}
