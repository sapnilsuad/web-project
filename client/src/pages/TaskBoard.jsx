import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api";
import { CreateTaskModal } from "../components/CreateTaskModal.jsx";
import { TaskDetail } from "../components/TaskDetailModal.jsx";
import {
  canUserReviewTask,
  errorMessage,
  getBoardColumns,
  getBoardMember,
  getDestinationPositionId,
  getTaskAssigneeLabel,
  getTaskTargetColumnId,
  getTasksForBoardColumn,
  isOrgAdminForUser,
  isPositionAncestor,
  isTaskAssigneeForUser,
  isTaskOverdue
} from "../utils/taskHelpers.js";

function BoardToolbar({ query, onQueryChange, sortBy, onSortChange, taskCount, onlyMine = false }) {
  return (
    <div className="board-toolbar">
      <label className="board-search">
        <span aria-hidden="true">⌕</span>
        <input
          value={query}
          onChange={event => onQueryChange(event.target.value)}
          placeholder="Search tasks or people"
          aria-label="Search tasks or people"
        />
      </label>
      <label className="board-sort-control">
        <span>Sort by</span>
        <select value={sortBy} onChange={event => onSortChange(event.target.value)} aria-label="Sort tasks">
          <option value="deadline">Due date</option>
          <option value="priority">Priority</option>
          <option value="recent">Recently updated</option>
        </select>
      </label>
      <span className="board-drag-hint">
        {onlyMine ? "✓ Personal status view · Click a card to act" : "↔ Drag a card onto a teammate to delegate"}
      </span>
      <span className="board-result-count">{`${taskCount} ${taskCount === 1 ? "task" : "tasks"}`}</span>
    </div>
  );
}

export function TaskBoard({ orgData, user, onlyMine = false }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [tasks, setTasks] = useState([]);
  const [query, setQuery] = useState(() => searchParams.get("q") || "");
  const [sortBy, setSortBy] = useState("deadline");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [dragged, setDragged] = useState(null);
  const [dragOverColumn, setDragOverColumn] = useState(null);

  async function refreshTasks() {
    try {
      const response = await api.get("/tasks");
      let next = response.data.tasks.map(task => ({
        ...task,
        assigneePosition: task.assigneePosition || (task.assigneeDepartment ? { name: task.assigneeDepartment.name } : null)
      }));
      if (!user.position?.isAdmin) {
        next = next.filter(task => !isPositionAncestor(
          task.assigneePosition?._id || task.assigneePosition?.id,
          user.position?.id || user.position?._id,
          orgData?.positions || []
        ));
      }
      if (onlyMine) {
        next = next.filter(task =>
          isTaskAssigneeForUser(task, user) ||
          (task.status === "Submitted for Review" && canUserReviewTask(task, user, orgData?.positions || []))
        );
      }
      setTasks(next);
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  useEffect(() => { refreshTasks(); }, [onlyMine, orgData]);

  useEffect(() => {
    const paramQuery = searchParams.get("q");
    if (paramQuery !== null) setQuery(paramQuery);
  }, [searchParams]);

  useEffect(() => {
    const taskParam = searchParams.get("task");
    if (taskParam && tasks.length) {
      const match = tasks.find(t => String(t._id) === String(taskParam));
      if (match) setSelected(match);
    }
  }, [searchParams, tasks]);

  useEffect(() => {
    if (!dragged) return;
    const board = document.querySelector(".task-board");
    if (!board) return;
    function scrollAtEdge(event) {
      const bounds = board.getBoundingClientRect();
      const edgeSize = Math.min(96, bounds.width * 0.18);
      const leftDistance = event.clientX - bounds.left;
      const rightDistance = bounds.right - event.clientX;
      let direction = null;
      if (leftDistance < edgeSize && board.scrollLeft > 0) {
        const intensity = Math.min(1, (edgeSize - leftDistance) / edgeSize);
        board.scrollLeft -= Math.ceil(8 + intensity * 24);
        direction = "left";
      } else if (rightDistance < edgeSize && board.scrollLeft + board.clientWidth < board.scrollWidth) {
        const intensity = Math.min(1, (edgeSize - rightDistance) / edgeSize);
        board.scrollLeft += Math.ceil(8 + intensity * 24);
        direction = "right";
      }
      board.classList.toggle("auto-scroll-left", direction === "left");
      board.classList.toggle("auto-scroll-right", direction === "right");
    }
    board.addEventListener("dragover", scrollAtEdge);
    return () => {
      board.removeEventListener("dragover", scrollAtEdge);
      board.classList.remove("auto-scroll-left", "auto-scroll-right");
    };
  }, [dragged]);

  async function delegate(taskId, destination) {
    try {
      await api.post(`/tasks/${taskId}/delegate`, destination);
      setMessage("Task delegated successfully");
      await refreshTasks();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  function dropDestination(columnId, droppedTaskId) {
    const taskId = droppedTaskId || dragged;
    if (!taskId) return;
    const draggedTask = tasks.find(item => String(item._id) === String(taskId));
    if (draggedTask && getTaskTargetColumnId(draggedTask, orgData) === columnId) {
      setDragged(null);
      return;
    }
    if (draggedTask && !["Pending", "In Progress", "Revision Required"].includes(draggedTask.status)) {
      setMessage("This task cannot be delegated in its current state");
      setDragged(null);
      return;
    }
    const targetPositionId = getDestinationPositionId(columnId, orgData);
    const userPositionId = user.position?._id || user.position?.id;
    if (!isOrgAdminForUser(user, orgData) && isPositionAncestor(targetPositionId, userPositionId, orgData?.positions || [])) {
      setMessage("You cannot delegate a task to someone in a superior position");
      setDragged(null);
      return;
    }
    const [type, id] = columnId.split(":");
    if (type === "member") {
      const boardMember = getBoardMember(id, orgData);
      if (boardMember) {
        delegate(taskId, { assigneeType: "member", assigneeMember: String(boardMember.member._id || boardMember.member.id) });
      }
    } else if (type === "position") {
      const position = orgData?.positions?.find(item => String(item._id) === id);
      if (position) {
        delegate(taskId, { assigneeType: "position", assigneePosition: String(position._id) });
      }
    } else if (type === "department") {
      const department = orgData?.departments?.find(item => String(item._id) === id);
      if (department) {
        delegate(taskId, { assigneeType: "department", assigneeDepartment: String(department._id) });
      }
    }
    setDragged(null);
  }

  const columns = getBoardColumns(orgData, user);
  const queryText = query.trim().toLowerCase();
  const priorityRank = { Urgent: 0, High: 1, Medium: 2, Low: 3 };
  const reviewQueueCount = tasks.filter(task =>
    task.status === "Submitted for Review" && canUserReviewTask(task, user, orgData?.positions || [])
  ).length;
  const overdueCount = tasks.filter(isTaskOverdue).length;
  const visibleTasks = tasks
    .filter(task => {
      if (statusFilter === "review") {
        return task.status === "Submitted for Review" && canUserReviewTask(task, user, orgData?.positions || []);
      }
      if (statusFilter === "active") {
        return ["Pending", "In Progress", "Revision Required"].includes(task.status);
      }
      if (statusFilter === "overdue") {
        return isTaskOverdue(task);
      }
      if (statusFilter === "completed") {
        return task.status === "Completed";
      }
      return true;
    })
    .filter(task => !queryText || `${task.title} ${task.description} ${task.assigneeMember?.fullName || ""} ${task.assigneePosition?.name || ""} ${task.assigneeDepartment?.name || ""}`.toLowerCase().includes(queryText))
    .slice()
    .sort((a, b) => sortBy === "priority"
      ? priorityRank[a.priority] - priorityRank[b.priority]
      : sortBy === "recent"
        ? new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)
        : new Date(a.deadline) - new Date(b.deadline));

  return (
    <div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">{onlyMine ? "PERSONAL WORK" : "ORGANIZATION WORK"}</p>
          <h1>{onlyMine ? "My Tasks" : "Task Board"}</h1>
        </div>
        {orgData?.organization && (
          <button className="primary-button" onClick={() => setCreateOpen(true)}>+ Create task</button>
        )}
      </div>

      <BoardToolbar query={query} onQueryChange={setQuery} sortBy={sortBy} onSortChange={setSortBy} taskCount={visibleTasks.length} onlyMine={onlyMine} />
      <div className="board-filter-pills" role="tablist" aria-label="Task status filter">
        <button type="button" className={statusFilter === "all" ? "filter-pill active" : "filter-pill"} onClick={() => setStatusFilter("all")}>
          All ({tasks.length})
        </button>
        <button type="button" className={statusFilter === "review" ? "filter-pill active" : "filter-pill"} onClick={() => setStatusFilter("review")}>
          Needs My Review ({reviewQueueCount})
        </button>
        <button type="button" className={statusFilter === "active" ? "filter-pill active" : "filter-pill"} onClick={() => setStatusFilter("active")}>
          Active
        </button>
        <button type="button" className={statusFilter === "overdue" ? "filter-pill active" : "filter-pill"} onClick={() => setStatusFilter("overdue")}>
          Overdue ({overdueCount})
        </button>
        <button type="button" className={statusFilter === "completed" ? "filter-pill active" : "filter-pill"} onClick={() => setStatusFilter("completed")}>
          Completed
        </button>
      </div>
      {message && <div className="notice">{message}</div>}

      {!orgData?.organization ? (
        <div className="empty-state">
          <h2>No task workspace yet</h2>
          <p>Create an organization first.</p>
        </div>
      ) : onlyMine ? (
        <section className="task-board">
          {[
            ["Pending", "Pending", t => t.status === "Pending"],
            ["In Progress", "In Progress", t => t.status === "In Progress"],
            ["Revision Required", "Revision Required", t => t.status === "Revision Required"],
            ["Needs My Review", "Needs My Review", t => t.status === "Submitted for Review" && canUserReviewTask(t, user, orgData?.positions || [])],
            ...(visibleTasks.some(t => t.status === "Submitted for Review" && !canUserReviewTask(t, user, orgData?.positions || []))
              ? [["Awaiting Review", "Awaiting Superior Review", t => t.status === "Submitted for Review" && !canUserReviewTask(t, user, orgData?.positions || [])]]
              : []),
            ["Completed", "Completed", t => t.status === "Completed"]
          ].map(([colKey, label, matcher]) => {
            const columnTasks = visibleTasks.filter(matcher);
            return (
              <article key={colKey} className="task-column">
                <header>
                  <div>
                    <span className="column-dot" />
                    <h2>{label}</h2>
                  </div>
                  <strong>{columnTasks.length}</strong>
                </header>
                <div className="task-list">
                  {columnTasks.map(task => {
                    const overdue = isTaskOverdue(task);
                    return (
                      <div
                        key={task._id}
                        role="button"
                        tabIndex={0}
                        className={overdue ? "task-card task-card-overdue" : "task-card"}
                        onClick={() => setSelected(task)}
                        onKeyDown={event => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelected(task);
                          }
                        }}
                      >
                        <div className="task-card-top">
                          <span className={`priority ${task.priority.toLowerCase()}`}>{task.priority}</span>
                          <span className={overdue ? "task-status-badge overdue" : "task-status-badge"}>
                            {overdue ? "Overdue" : task.status}
                          </span>
                        </div>
                        <h3>{task.title}</h3>
                        <p>{task.description || "No description"}</p>
                        <div className="task-card-meta">
                          <span>◷ {new Date(task.deadline).toLocaleDateString()}</span>
                          <span>{getTaskAssigneeLabel(task, orgData, "")}</span>
                        </div>
                      </div>
                    );
                  })}
                  {columnTasks.length === 0 && <div className="column-empty">No tasks</div>}
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <section className="task-board">
          {columns.map(([positionId, label]) => {
            const targetPositionId = getDestinationPositionId(positionId, orgData);
            const userPositionId = user.position?._id || user.position?.id;
            const blockedTarget = !isOrgAdminForUser(user, orgData) && isPositionAncestor(targetPositionId, userPositionId, orgData?.positions || []);
            const columnClass = dragOverColumn === positionId
              ? (blockedTarget ? "task-column drop-target drop-blocked" : "task-column drop-target")
              : "task-column";
            const columnTasks = getTasksForBoardColumn(visibleTasks, positionId, orgData);

            return (
              <article
                key={positionId}
                className={columnClass}
                onDragOver={event => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = blockedTarget ? "none" : "move";
                  if (dragOverColumn !== positionId) setDragOverColumn(positionId);
                }}
                onDragLeave={event => {
                  if (!event.currentTarget.contains(event.relatedTarget)) {
                    setDragOverColumn(current => current === positionId ? null : current);
                  }
                }}
                onDrop={event => {
                  event.preventDefault();
                  const droppedTaskId = event.dataTransfer?.getData("text/plain");
                  setDragOverColumn(null);
                  dropDestination(positionId, droppedTaskId);
                }}
              >
                <header>
                  <div>
                    <span className="column-dot" />
                    <h2>{label}</h2>
                  </div>
                  <strong>{columnTasks.length}</strong>
                </header>
                <div className="task-list">
                  {columnTasks.map(task => {
                    const isDraggable = ["Pending", "In Progress", "Revision Required"].includes(task.status);
                    const overdue = isTaskOverdue(task);
                    return (
                      <div
                        key={task._id}
                        role="button"
                        tabIndex={0}
                        className={`${dragged === task._id ? "task-card dragging" : "task-card"}${overdue ? " task-card-overdue" : ""}`}
                        draggable={isDraggable}
                        onDragStart={event => {
                          if (!isDraggable) {
                            event.preventDefault();
                            return;
                          }
                          setDragged(task._id);
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", String(task._id));
                        }}
                        onDragEnd={() => {
                          setDragged(null);
                          setDragOverColumn(null);
                        }}
                        onClick={() => setSelected(task)}
                        onKeyDown={event => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelected(task);
                          }
                        }}
                      >
                        <div className="task-card-top">
                          <span className={`priority ${task.priority.toLowerCase()}`}>{task.priority}</span>
                          <span className={overdue ? "task-status-badge overdue" : "task-status-badge"}>
                            {overdue ? "Overdue" : task.status}
                          </span>
                        </div>
                        <h3>{task.title}</h3>
                        <p>{task.description || "No description"}</p>
                        <div className="task-card-meta">
                          <span>◷ {new Date(task.deadline).toLocaleDateString()}</span>
                          <span>{getTaskAssigneeLabel(task, orgData, positionId)}</span>
                        </div>
                      </div>
                    );
                  })}
                  {columnTasks.length === 0 && <div className="column-empty">No tasks</div>}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {createOpen && (
        <CreateTaskModal
          orgData={orgData}
          onClose={() => setCreateOpen(false)}
          onCreated={async () => {
            setCreateOpen(false);
            await refreshTasks();
          }}
        />
      )}

      {selected && (
        <TaskDetail
          task={selected}
          orgData={orgData}
          user={user}
          onClose={() => {
            setSelected(null);
            if (searchParams.has("task")) {
              const nextParams = new URLSearchParams(searchParams);
              nextParams.delete("task");
              setSearchParams(nextParams, { replace: true });
            }
          }}
          onRefresh={refreshTasks}
        />
      )}
    </div>
  );
}
