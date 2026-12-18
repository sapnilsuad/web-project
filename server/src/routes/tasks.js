import { Router } from "express";
import { z } from "zod";
import { pool } from "../config/db.js";
import { requireAuth } from "../middleware/auth.js";
import {
  getTaskAssigneePositionId,
  isPositionAncestor,
  isTaskAssignedToSuperior,
  isTaskAssignee,
  isTaskSupervisor
} from "../utils/positionHierarchy.js";
import { isValidDeadline } from "../utils/deadline.js";

const router = Router();
router.use(requireAuth);

function parseJson(value, fallback) {
  if (!value) return fallback;
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch { return fallback; }
}

function parseDeadlineDate(deadline) {
  if (typeof deadline === "string" && /^\d{4}-\d{2}-\d{2}$/.test(deadline.trim())) {
    return new Date(`${deadline.trim()}T12:00:00`);
  }
  return new Date(deadline);
}

async function isOrgAdmin(req) {
  if (!req.user.organization) return false;
  const [[organization]] = await pool.execute("SELECT creator_id FROM organizations WHERE id=? LIMIT 1", [req.user.organization.id]);
  return !!req.user.position?.isAdmin || organization?.creator_id === req.user.id;
}

function mapTask(row) {
  return {
    _id: row.id, id: row.id, organization: row.organization_id,
    title: row.title, description: row.description || "", deadline: row.deadline,
    priority: row.priority, status: row.status, creator: row.creator_id ? { _id: row.creator_id, id: row.creator_id, fullName: row.creator_name, email: row.creator_email } : null,
    parent: row.parent_id, allowSubtasks: !!row.allow_subtasks, required: !!row.required_subtask,
    assigneeType: row.assignee_type,
    assigneePosition: row.assignee_position_id
      ? { _id: row.assignee_position_id, id: row.assignee_position_id, name: row.assignee_position_name }
      : row.assignee_member_position_id
        ? { _id: row.assignee_member_position_id, id: row.assignee_member_position_id, name: row.assignee_member_position_name }
        : null,
    assigneeDepartment: row.assignee_department_id ? {
      _id: row.assignee_department_id, id: row.assignee_department_id,
      name: row.assignee_department_name, headPositionId: row.assignee_department_head_position_id
    } : null,
    assigneeMember: row.assignee_member_id ? { _id: row.assignee_member_id, id: row.assignee_member_id, fullName: row.assignee_member_name, email: row.assignee_member_email } : null,
    delegatedBy: row.delegated_by_id ? { _id: row.delegated_by_id, id: row.delegated_by_id } : null,
    delegatedPosition: row.delegated_position_id ? { _id: row.delegated_position_id, id: row.delegated_position_id } : null,
    submittedTo: row.submitted_to_id ? { _id: row.submitted_to_id, id: row.submitted_to_id, fullName: row.submitted_to_name || null } : null,
    submittedToPosition: row.submitted_to_position_id ? { _id: row.submitted_to_position_id, id: row.submitted_to_position_id, name: row.submitted_to_position_name || null } : null,
    delegationHistory: parseJson(row.delegation_history, []),
    reviews: parseJson(row.reviews, []),
    activity: parseJson(row.activity, []),
    attachments: parseJson(row.attachments, []),
    updatedAt: row.updated_at, createdAt: row.created_at
  };
}

async function findTask(id) {
  const [rows] = await pool.execute(`
    SELECT t.*,
      cu.full_name creator_name, cu.email creator_email,
      mu.full_name assignee_member_name, mu.email assignee_member_email,
      mp.id assignee_member_position_id, mp.name assignee_member_position_name,
      ap.name assignee_position_name, ad.name assignee_department_name,
      ad.head_position_id assignee_department_head_position_id,
      su.full_name submitted_to_name, sp.name submitted_to_position_name
    FROM tasks t
    LEFT JOIN users cu ON cu.id=t.creator_id
    LEFT JOIN users mu ON mu.id=t.assignee_member_id
    LEFT JOIN positions mp ON mp.id=mu.position_id
    LEFT JOIN positions ap ON ap.id=t.assignee_position_id
    LEFT JOIN departments ad ON ad.id=t.assignee_department_id
    LEFT JOIN users su ON su.id=t.submitted_to_id
    LEFT JOIN positions sp ON sp.id=t.submitted_to_position_id
    WHERE t.id=? LIMIT 1`, [id]);
  return rows[0] ? mapTask(rows[0]) : null;
}

async function getPositionHierarchy(req) {
  if (!req.positionHierarchy) {
    const [positions] = await pool.execute("SELECT id,parent_id FROM positions WHERE organization_id=?", [req.user.organization.id]);
    req.positionHierarchy = positions;
  }
  return req.positionHierarchy;
}

async function canViewTask(req, task) {
  if (await isOrgAdmin(req)) return true;
  if (isTaskAssignee(req.user, task)) return true;
  if (task.submittedTo?.id && String(task.submittedTo.id) === String(req.user.id)) return true;
  const userPosId = req.user.position?.id;
  const assigneePosId = getTaskAssigneePositionId(task);
  if (userPosId && assigneePosId) {
    if (String(userPosId) === String(assigneePosId)) return true;
    const positions = await getPositionHierarchy(req);
    if (isTaskAssignedToSuperior(userPosId, task, positions)) return false;
    return isTaskSupervisor(userPosId, task, positions);
  }
  return false;
}

async function canStartTask(req, task) {
  return isTaskAssignee(req.user, task);
}

async function canDelegateTask(req, task) {
  if (await isOrgAdmin(req) || isTaskAssignee(req.user, task)) return true;
  if (task.status === "Pending" && task.delegatedBy?.id && String(task.delegatedBy.id) === String(req.user.id)) return true;
  return !!req.user.position?.id && isTaskSupervisor(req.user.position.id, task, await getPositionHierarchy(req));
}

async function hasSuperiorTarget(req, targetPositionIds) {
  if (!req.user.position?.id || !targetPositionIds.length) return false;
  const positions = await getPositionHierarchy(req);
  return targetPositionIds.some(positionId =>
    isPositionAncestor(positionId, req.user.position.id, positions)
  );
}

async function notify(userId, req, title, message, type, taskId) {
  if (!userId) return;
  await pool.execute("INSERT INTO notifications (user_id,organization_id,type,title,message,task_id) VALUES (?,?,?,?,?,?)", [
    userId, req.user.organization.id, type, title, message, taskId || null
  ]);
}

async function notifyTargets({ memberId, positionId, departmentId }, req, title, message, type, taskId) {
  const recipientIds = new Set();
  if (memberId) {
    recipientIds.add(Number(memberId));
  } else if (positionId) {
    const [users] = await pool.execute(
      "SELECT id FROM users WHERE position_id=? AND organization_id=?",
      [positionId, req.user.organization.id]
    );
    for (const u of users) recipientIds.add(u.id);
  } else if (departmentId) {
    const [users] = await pool.execute(
      "SELECT id FROM users WHERE department_id=? AND organization_id=?",
      [departmentId, req.user.organization.id]
    );
    for (const u of users) recipientIds.add(u.id);
  }
  recipientIds.delete(req.user.id);
  for (const recipientId of recipientIds) {
    await notify(recipientId, req, title, message, type, taskId);
  }
}

router.get("/", async (req, res) => {
  if (!req.user.organization) return res.json({ tasks: [] });
  const [rows] = await pool.execute(`
    SELECT t.*, cu.full_name creator_name, cu.email creator_email,
      mu.full_name assignee_member_name, mu.email assignee_member_email,
      mp.id assignee_member_position_id, mp.name assignee_member_position_name,
      ap.name assignee_position_name, ad.name assignee_department_name,
      ad.head_position_id assignee_department_head_position_id,
      su.full_name submitted_to_name, sp.name submitted_to_position_name
    FROM tasks t
    LEFT JOIN users cu ON cu.id=t.creator_id
    LEFT JOIN users mu ON mu.id=t.assignee_member_id
    LEFT JOIN positions mp ON mp.id=mu.position_id
    LEFT JOIN positions ap ON ap.id=t.assignee_position_id
    LEFT JOIN departments ad ON ad.id=t.assignee_department_id
    LEFT JOIN users su ON su.id=t.submitted_to_id
    LEFT JOIN positions sp ON sp.id=t.submitted_to_position_id
    WHERE t.organization_id=? ORDER BY t.updated_at DESC`, [req.user.organization.id]);
  const visible = [];
  for (const row of rows) {
    const task = mapTask(row);
    if (await canViewTask(req, task)) visible.push(task);
  }
  res.json({ tasks: visible });
});

router.get("/dashboard", async (req, res) => {
  if (!req.user.organization) return res.json({ stats: {}, activity: [], departmentDistribution: [] });
  const [rows] = await pool.execute(`
    SELECT t.*, cu.full_name creator_name, cu.email creator_email,
      mu.full_name assignee_member_name, mu.email assignee_member_email,
      mp.id assignee_member_position_id, mp.name assignee_member_position_name,
      ap.name assignee_position_name, ad.name assignee_department_name,
      ad.head_position_id assignee_department_head_position_id,
      su.full_name submitted_to_name, sp.name submitted_to_position_name
    FROM tasks t
    LEFT JOIN users cu ON cu.id=t.creator_id
    LEFT JOIN users mu ON mu.id=t.assignee_member_id
    LEFT JOIN positions mp ON mp.id=mu.position_id
    LEFT JOIN positions ap ON ap.id=t.assignee_position_id
    LEFT JOIN departments ad ON ad.id=t.assignee_department_id
    LEFT JOIN users su ON su.id=t.submitted_to_id
    LEFT JOIN positions sp ON sp.id=t.submitted_to_position_id
    WHERE t.organization_id=? ORDER BY t.updated_at DESC`, [req.user.organization.id]);
  const visible = [];
  for (const row of rows) {
    const task = mapTask(row);
    if (await canViewTask(req, task)) visible.push(task);
  }
  const now = Date.now();
  const departmentCounts = new Map();
  const workloadMap = new Map();
  for (const task of visible) {
    if (task.assigneeDepartment?.name) departmentCounts.set(task.assigneeDepartment.name, (departmentCounts.get(task.assigneeDepartment.name) || 0) + 1);
    const owner = task.assigneeMember?.fullName || task.assigneePosition?.name || task.assigneeDepartment?.name || "Unassigned";
    if (!workloadMap.has(owner)) {
      workloadMap.set(owner, { name: owner, total: 0, active: 0, pendingReviews: 0, completed: 0, overdue: 0 });
    }
    const entry = workloadMap.get(owner);
    entry.total += 1;
    if (task.status === "Completed") entry.completed += 1;
    else {
      entry.active += 1;
      if (task.status === "Submitted for Review") entry.pendingReviews += 1;
      if (new Date(task.deadline).getTime() < now) entry.overdue += 1;
    }
  }
  res.json({
    stats: {
      total: visible.length,
      completed: visible.filter(t => t.status === "Completed").length,
      active: visible.filter(t => ["Pending", "In Progress", "Submitted for Review", "Revision Required"].includes(t.status)).length,
      pendingReviews: visible.filter(t => t.status === "Submitted for Review").length,
      overdue: visible.filter(t => new Date(t.deadline).getTime() < now && t.status !== "Completed").length
    },
    departmentDistribution: Array.from(departmentCounts, ([name, count]) => ({ name, count })),
    memberWorkload: Array.from(workloadMap.values()).sort((a, b) => b.total - a.total),
    activity: visible.slice(0, 8).map(t => ({ _id: t.id, title: t.title, status: t.status, updatedAt: t.updatedAt, priority: t.priority, deadline: t.deadline })),
    upcoming: visible
      .filter(t => t.status !== "Completed")
      .slice()
      .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))
      .slice(0, 5)
      .map(t => ({
        _id: t.id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        deadline: t.deadline,
        assigneeName: t.assigneeMember?.fullName || t.assigneePosition?.name || t.assigneeDepartment?.name || "Unassigned"
      }))
  });
});

router.post("/", async (req, res) => {
  const parsed = z.object({
    title: z.string().trim().min(2), description: z.string().optional(), deadline: z.string(),
    priority: z.enum(["Low","Medium","High","Urgent"]).default("Medium"),
    assigneeType: z.enum(["position","department","member"]),
    assigneePosition: z.string().trim().min(1).optional(), assigneeDepartment: z.string().trim().min(1).optional(),
    assigneeMember: z.string().trim().min(1).optional(), allowSubtasks: z.boolean().optional(),
    required: z.boolean().optional(),
    parent: z.union([z.string(), z.number().int().positive().transform(String)]).optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Valid task details are required" });
  if (!req.user.organization) return res.status(400).json({ message: "Join or create an organization first" });
  const data = parsed.data;
  const targetId = data.assigneeType === "position" ? data.assigneePosition
    : data.assigneeType === "department" ? data.assigneeDepartment
      : data.assigneeMember;
  if (!targetId) return res.status(400).json({ message: "A valid assignee is required" });
  if (!isValidDeadline(data.deadline)) {
    return res.status(400).json({ message: "Deadline must be today or a future date" });
  }
  if (data.parent) {
    const parent = await findTask(data.parent);
    if (!parent || parent.organization !== req.user.organization.id) return res.status(404).json({ message: "Parent task not found" });
    if (!parent.allowSubtasks) return res.status(403).json({ message: "Subtask creation is disabled for this task" });
    if (!["Pending", "In Progress", "Revision Required"].includes(parent.status)) {
      return res.status(409).json({ message: "Subtasks cannot be added to a task awaiting review or already completed" });
    }
    if (!(await isOrgAdmin(req)) && !isTaskAssignee(req.user, parent)) {
      return res.status(403).json({ message: "Only the responsible assignee can create subtasks" });
    }
  }
  const positionId = data.assigneeType === "position" ? data.assigneePosition || null : null;
  const departmentId = data.assigneeType === "department" ? data.assigneeDepartment || null : null;
  const memberId = data.assigneeType === "member" ? data.assigneeMember || null : null;
  const destinationPositionIds = [];
  let assigneeLabel = "Unassigned";
  if (positionId) {
    const [[position]] = await pool.execute("SELECT id,name FROM positions WHERE id=? AND organization_id=? LIMIT 1", [positionId, req.user.organization.id]);
    if (!position) return res.status(400).json({ message: "Invalid target position" });
    destinationPositionIds.push(position.id);
    assigneeLabel = position.name;
  }
  if (departmentId) {
    const [[department]] = await pool.execute("SELECT id,name,head_position_id FROM departments WHERE id=? AND organization_id=? LIMIT 1", [departmentId, req.user.organization.id]);
    if (!department) return res.status(400).json({ message: "Invalid target department" });
    if (department.head_position_id) destinationPositionIds.push(department.head_position_id);
    const [departmentMembers] = await pool.execute("SELECT DISTINCT position_id FROM users WHERE department_id=? AND organization_id=? AND position_id IS NOT NULL", [departmentId, req.user.organization.id]);
    destinationPositionIds.push(...departmentMembers.map(member => member.position_id));
    assigneeLabel = department.name;
  }
  if (memberId) {
    const [[member]] = await pool.execute("SELECT id,full_name,position_id FROM users WHERE id=? AND organization_id=? LIMIT 1", [memberId, req.user.organization.id]);
    if (!member) return res.status(400).json({ message: "Invalid target member" });
    if (member.position_id) destinationPositionIds.push(member.position_id);
    assigneeLabel = member.full_name;
  }
  if (!await isOrgAdmin(req) && await hasSuperiorTarget(req, destinationPositionIds)) {
    return res.status(403).json({ message: "You cannot assign a task to someone in a superior position" });
  }
  const createdAt = new Date().toISOString();
  const history = [{
    fromLabel: "Created",
    toType:data.assigneeType, toPosition:positionId, toDepartment:departmentId, toMember:memberId,
    toLabel:assigneeLabel, actor:req.user.id, actorName:req.user.fullName, createdAt
  }];
  const activity = [{
    action: data.parent ? "Subtask created" : "Task created",
    details: `Assigned to ${assigneeLabel}`, fromLabel: "Created", toLabel: assigneeLabel,
    actor:req.user.id, actorName:req.user.fullName, createdAt
  }];
  const [result] = await pool.execute(`INSERT INTO tasks
    (organization_id,title,description,deadline,priority,status,creator_id,parent_id,allow_subtasks,required_subtask,assignee_type,assignee_position_id,assignee_department_id,assignee_member_id,delegated_by_id,delegated_position_id,delegation_history,activity,reviews,attachments)
    VALUES (?,?,?,?,?, 'Pending', ?,?,?,?,?,?,?,?,?, ?,?,?,?,?)`, [
    req.user.organization.id, data.title, data.description || "", parseDeadlineDate(data.deadline), data.priority,
    req.user.id, data.parent || null, data.allowSubtasks || false, data.required !== undefined ? data.required : true, data.assigneeType, positionId, departmentId, memberId,
    req.user.id, req.user.position?.id || null, JSON.stringify(history), JSON.stringify(activity), "[]", "[]"
  ]);
  await notifyTargets({ memberId, positionId, departmentId }, req, "Task assigned", `You received: ${data.title}`, "assignment", result.insertId);
  res.status(201).json({ task: await findTask(result.insertId) });
});

router.post("/:id/delegate", async (req, res) => {
  const parsed = z.object({
    assigneeType:z.enum(["position","department","member"]),
    assigneePosition:z.coerce.string().trim().min(1).optional(),
    assigneeDepartment:z.coerce.string().trim().min(1).optional(),
    assigneeMember:z.coerce.string().trim().min(1).optional(),
    note:z.string().optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message:"Valid delegation destination is required" });
  const targetId = parsed.data.assigneeType === "position" ? parsed.data.assigneePosition
    : parsed.data.assigneeType === "department" ? parsed.data.assigneeDepartment
      : parsed.data.assigneeMember;
  if (!targetId) return res.status(400).json({ message:"A valid delegation destination is required" });
  const task = await findTask(req.params.id);
  if (!task || task.organization !== req.user.organization.id) return res.status(404).json({ message:"Task not found" });
  if (!(await canDelegateTask(req, task))) return res.status(403).json({ message:"Only the assignee or a superior can delegate this task" });
  if (!["Pending", "In Progress", "Revision Required"].includes(task.status)) {
    return res.status(409).json({ message:"This task cannot be delegated in its current state" });
  }
  const positionId = parsed.data.assigneeType === "position" ? parsed.data.assigneePosition || null : null;
  const departmentId = parsed.data.assigneeType === "department" ? parsed.data.assigneeDepartment || null : null;
  const memberId = parsed.data.assigneeType === "member" ? parsed.data.assigneeMember || null : null;
  const destinationPositionIds = [];
  let toLabel = "Unassigned";
  if (positionId) {
    const [[position]] = await pool.execute("SELECT id,name FROM positions WHERE id=? AND organization_id=? LIMIT 1", [positionId, req.user.organization.id]);
    if (!position) return res.status(400).json({ message:"Invalid target position" });
    destinationPositionIds.push(position.id);
    toLabel = position.name;
  }
  if (departmentId) {
    const [[department]] = await pool.execute("SELECT id,name,head_position_id FROM departments WHERE id=? AND organization_id=? LIMIT 1", [departmentId, req.user.organization.id]);
    if (!department) return res.status(400).json({ message:"Invalid target department" });
    if (department.head_position_id) destinationPositionIds.push(department.head_position_id);
    const [departmentMembers] = await pool.execute("SELECT DISTINCT position_id FROM users WHERE department_id=? AND organization_id=? AND position_id IS NOT NULL", [departmentId, req.user.organization.id]);
    destinationPositionIds.push(...departmentMembers.map(member => member.position_id));
    toLabel = department.name;
  }
  if (memberId) {
    const [[member]] = await pool.execute("SELECT id,full_name,position_id FROM users WHERE id=? AND organization_id=? LIMIT 1", [memberId, req.user.organization.id]);
    if (!member) return res.status(400).json({ message:"Invalid target member" });
    if (member.position_id) destinationPositionIds.push(member.position_id);
    toLabel = member.full_name;
  }
  if (!await isOrgAdmin(req) && await hasSuperiorTarget(req, destinationPositionIds)) {
    return res.status(403).json({ message:"You cannot delegate a task to someone in a superior position" });
  }
  const fromLabel = task.assigneeMember?.fullName || task.assigneePosition?.name || task.assigneeDepartment?.name || "Unassigned";
  const createdAt = new Date().toISOString();
  const history = [...task.delegationHistory, {
    from:req.user.id,
    fromType:task.assigneeType,
    fromPosition:task.assigneePosition?.id || null,
    fromDepartment:task.assigneeDepartment?.id || null,
    fromMember:task.assigneeMember?.id || null,
    fromLabel,
    toType:parsed.data.assigneeType,
    toPosition:positionId,
    toDepartment:departmentId,
    toMember:memberId,
    toLabel,
    actor:req.user.id,
    actorName:req.user.fullName,
    note:parsed.data.note,
    createdAt
  }];
  const activity = [...task.activity, {
    action:"Task delegated",
    details:`${fromLabel} → ${toLabel}${parsed.data.note ? ` · ${parsed.data.note}` : ""}`,
    fromLabel, toLabel, note:parsed.data.note || "", actor:req.user.id, actorName:req.user.fullName, createdAt
  }];
  const [update] = await pool.execute(`UPDATE tasks SET assignee_type=?,assignee_position_id=?,assignee_department_id=?,assignee_member_id=?,delegated_by_id=?,delegated_position_id=?,submitted_to_id=NULL,submitted_to_position_id=NULL,status='Pending',delegation_history=?,activity=? WHERE id=? AND status IN ('Pending','In Progress','Revision Required')`, [
    parsed.data.assigneeType, positionId, departmentId, memberId, req.user.id, req.user.position?.id || null, JSON.stringify(history), JSON.stringify(activity), task.id
  ]);
  if (!update.affectedRows) return res.status(409).json({ message:"This task changed and can no longer be delegated" });
  await notifyTargets({ memberId, positionId, departmentId }, req, "Task delegated", `A new responsibility was delegated: ${task.title}`, "delegation", task.id);
  res.json({ task: await findTask(task.id) });
});

router.patch("/:id/status", async (req, res) => {
  const parsed = z.object({ status:z.literal("In Progress") }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message:"Invalid task status" });
  const task = await findTask(req.params.id);
  if (!task || task.organization !== req.user.organization.id) return res.status(404).json({ message:"Task not found" });
  if (!(await canStartTask(req, task))) return res.status(403).json({ message:"Only the responsible assignee can start this task" });
  if (!["Pending", "Revision Required"].includes(task.status)) {
    return res.status(409).json({ message:"Only pending or revision-required tasks can be started" });
  }
  const createdAt = new Date().toISOString();
  const activity = [...task.activity, {
    action:"Work started",
    details:`Started by ${req.user.fullName}`,
    actor:req.user.id,
    actorName:req.user.fullName,
    createdAt
  }];
  const [update] = await pool.execute("UPDATE tasks SET status=?,activity=? WHERE id=? AND status IN ('Pending','Revision Required')", [parsed.data.status, JSON.stringify(activity), task.id]);
  if (!update.affectedRows) return res.status(409).json({ message:"This task changed and can no longer be started" });
  res.json({ task: await findTask(task.id) });
});

router.post("/:id/submit", async (req, res) => {
  const parsed = z.object({ note: z.string().trim().max(2000).optional() }).safeParse(req.body || {});
  const completionNote = parsed.success ? (parsed.data.note || "") : "";
  const task = await findTask(req.params.id);
  if (!task || task.organization !== req.user.organization.id) return res.status(404).json({ message:"Task not found" });
  if (!isTaskAssignee(req.user, task)) return res.status(403).json({ message:"Only the responsible assignee can submit this task" });
  if (!["Pending", "In Progress", "Revision Required"].includes(task.status)) {
    return res.status(409).json({ message:"This task cannot be submitted in its current state" });
  }
  if (!task.parent) {
    const [[row]] = await pool.execute("SELECT COUNT(*) AS count FROM tasks WHERE parent_id=? AND required_subtask=TRUE AND status<> 'Completed'", [task.id]);
    if (row.count) return res.status(409).json({ message:"Required subtasks must be completed and approved first" });
  }
  let submittedToId = null;
  let submittedToPositionId = null;
  const assigneePosId = getTaskAssigneePositionId(task) || req.user.position?.id || null;
  if (assigneePosId) {
    const [[assigneePos]] = await pool.execute("SELECT parent_id FROM positions WHERE id=? LIMIT 1", [assigneePosId]);
    if (assigneePos?.parent_id) {
      submittedToPositionId = assigneePos.parent_id;
      if (task.delegatedBy?.id && String(task.delegatedBy.id) !== String(req.user.id)) {
        const [[delegator]] = await pool.execute("SELECT id, position_id FROM users WHERE id=? AND organization_id=? LIMIT 1", [task.delegatedBy.id, req.user.organization.id]);
        if (delegator && String(delegator.position_id) === String(assigneePos.parent_id)) {
          submittedToId = delegator.id;
        }
      }
      if (!submittedToId) {
        const [[superiorUser]] = await pool.execute("SELECT id FROM users WHERE position_id=? AND organization_id=? ORDER BY id LIMIT 1", [assigneePos.parent_id, req.user.organization.id]);
        if (superiorUser) submittedToId = superiorUser.id;
      }
    }
  }
  if (!submittedToId && !submittedToPositionId && task.delegatedBy?.id && String(task.delegatedBy.id) !== String(req.user.id)) {
    submittedToId = task.delegatedBy.id;
    submittedToPositionId = task.delegatedPosition?.id || null;
  }
  const reviewer = submittedToId
    ? (await pool.execute("SELECT full_name FROM users WHERE id=? LIMIT 1", [submittedToId]))[0][0]
    : null;
  const reviewerPos = submittedToPositionId
    ? (await pool.execute("SELECT name FROM positions WHERE id=? LIMIT 1", [submittedToPositionId]))[0][0]
    : null;
  const fromLabel = task.assigneeMember?.fullName || task.assigneePosition?.name || task.assigneeDepartment?.name || "Assignee";
  const toLabel = reviewer?.full_name || reviewerPos?.name || "Superior review";
  const createdAt = new Date().toISOString();
  const activity = [...task.activity, {
    action:"Submitted for review",
    details:`${fromLabel} → ${toLabel}`,
    note: completionNote,
    fromLabel, toLabel, actor:req.user.id, actorName:req.user.fullName, createdAt
  }];
  const [update] = await pool.execute("UPDATE tasks SET status='Submitted for Review',submitted_to_id=?,submitted_to_position_id=?,activity=? WHERE id=? AND status IN ('Pending','In Progress','Revision Required')", [
    submittedToId || null, submittedToPositionId || null, JSON.stringify(activity), task.id
  ]);
  if (!update.affectedRows) return res.status(409).json({ message:"This task changed and can no longer be submitted" });
  if (submittedToId) await notify(submittedToId, req, "Task submitted", `${task.title} is ready for review`, "review", task.id);
  res.json({ task: await findTask(task.id) });
});

router.post("/:id/review", async (req, res) => {
  const parsed = z.object({
    decision: z.enum(["Approved", "Revision Required"]),
    comment: z.string().max(2000).optional(),
    escalate: z.boolean().optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message:"Review decision is required" });
  const task = await findTask(req.params.id);
  if (!task || task.organization !== req.user.organization.id) return res.status(404).json({ message:"Task not found" });
  if (task.status !== "Submitted for Review") return res.status(409).json({ message:"Task is not awaiting review" });
  const isAssignedReviewer = task.submittedTo?.id && String(task.submittedTo.id) === String(req.user.id);
  if (!(await isOrgAdmin(req)) && !isAssignedReviewer && !(req.user.position?.id && isTaskSupervisor(req.user.position.id, task, await getPositionHierarchy(req)))) {
    return res.status(403).json({ message:"Only a superior or organization administrator can review this task" });
  }
  const createdAt = new Date().toISOString();
  const comment = parsed.data.comment || "";
  let nextStatus = parsed.data.decision === "Approved" ? "Completed" : "Revision Required";
  let nextSubmittedToId = task.submittedTo?.id || null;
  let nextSubmittedToPosId = task.submittedToPosition?.id || null;
  let actionLabel = `Review: ${parsed.data.decision}`;
  let toLabel = req.user.fullName;

  if (parsed.data.decision === "Approved" && parsed.data.escalate && req.user.position?.id) {
    const [[reviewerPos]] = await pool.execute("SELECT parent_id FROM positions WHERE id=? LIMIT 1", [req.user.position.id]);
    if (reviewerPos?.parent_id) {
      nextStatus = "Submitted for Review";
      nextSubmittedToPosId = reviewerPos.parent_id;
      const [[nextSuperior]] = await pool.execute("SELECT id, full_name FROM users WHERE position_id=? AND organization_id=? ORDER BY id LIMIT 1", [reviewerPos.parent_id, req.user.organization.id]);
      nextSubmittedToId = nextSuperior?.id || null;
      actionLabel = "Approved & escalated";
      toLabel = nextSuperior?.full_name || "Next superior";
    }
  }

  const reviews = [...task.reviews, {
    reviewer:req.user.id, reviewerName:req.user.fullName,
    decision: actionLabel === "Approved & escalated" ? "Approved & Escalated" : parsed.data.decision, comment, createdAt
  }];
  const activity = [...task.activity, {
    action: actionLabel,
    details: comment || `${actionLabel} by ${req.user.fullName}`,
    comment,
    fromLabel: task.assigneeMember?.fullName || task.assigneePosition?.name || task.assigneeDepartment?.name || "Assignee",
    toLabel,
    actor:req.user.id, actorName:req.user.fullName, createdAt
  }];
  const [update] = await pool.execute("UPDATE tasks SET status=?,submitted_to_id=?,submitted_to_position_id=?,reviews=?,activity=? WHERE id=? AND status='Submitted for Review'", [
    nextStatus, nextSubmittedToId, nextSubmittedToPosId, JSON.stringify(reviews), JSON.stringify(activity), task.id
  ]);
  if (!update.affectedRows) return res.status(409).json({ message:"This task was already reviewed" });
  if (actionLabel === "Approved & escalated" && nextSubmittedToId) {
    await notify(nextSubmittedToId, req, "Task escalated for review", `${task.title} was approved by ${req.user.fullName} and needs your confirmation`, "review", task.id);
  } else {
    await notify(task.assigneeMember?.id || task.creator?.id, req, parsed.data.decision === "Approved" ? "Task approved" : "Revision requested", `${task.title}: ${parsed.data.comment || parsed.data.decision}`, "review", task.id);
  }
  res.json({ task: await findTask(task.id) });
});

router.post("/:id/comment", async (req, res) => {
  const parsed = z.object({ comment: z.string().trim().min(1, "Comment cannot be empty").max(2000) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Comment cannot be empty" });
  const task = await findTask(req.params.id);
  if (!task || task.organization !== req.user.organization.id) return res.status(404).json({ message: "Task not found" });
  if (!(await canViewTask(req, task))) return res.status(403).json({ message: "Permission denied" });
  const createdAt = new Date().toISOString();
  const activity = [...task.activity, {
    action: "Review comment",
    details: parsed.data.comment,
    comment: parsed.data.comment,
    actor: req.user.id,
    actorName: req.user.fullName,
    createdAt
  }];
  await pool.execute("UPDATE tasks SET activity=? WHERE id=?", [JSON.stringify(activity), task.id]);
  const notifyUserId = String(task.assigneeMember?.id || "") === String(req.user.id)
    ? (task.submittedTo?.id || task.delegatedBy?.id)
    : (task.assigneeMember?.id || task.creator?.id);
  if (notifyUserId && String(notifyUserId) !== String(req.user.id)) {
    await notify(notifyUserId, req, "New task comment", `${task.title}: ${parsed.data.comment}`, "review", task.id);
  }
  res.json({ task: await findTask(task.id) });
});

router.post("/:id/attachments", async (req, res) => {
  const parsed = z.object({
    label: z.string().trim().min(1).max(120),
    url: z.string().trim().url("Valid URL is required (include https://)").max(1000)
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "Valid label and URL are required" });
  const task = await findTask(req.params.id);
  if (!task || task.organization !== req.user.organization.id) return res.status(404).json({ message: "Task not found" });
  if (!(await canViewTask(req, task))) return res.status(403).json({ message: "Permission denied" });
  const createdAt = new Date().toISOString();
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    label: parsed.data.label,
    url: parsed.data.url,
    addedBy: req.user.id,
    addedByName: req.user.fullName,
    createdAt
  };
  const attachments = [...(task.attachments || []), entry];
  const activity = [...task.activity, {
    action: "Link attached",
    details: parsed.data.label,
    actor: req.user.id,
    actorName: req.user.fullName,
    createdAt
  }];
  await pool.execute("UPDATE tasks SET attachments=?, activity=? WHERE id=?", [JSON.stringify(attachments), JSON.stringify(activity), task.id]);
  res.status(201).json({ task: await findTask(task.id) });
});

router.delete("/:id/attachments/:attachmentId", async (req, res) => {
  const task = await findTask(req.params.id);
  if (!task || task.organization !== req.user.organization.id) return res.status(404).json({ message: "Task not found" });
  if (!(await canViewTask(req, task))) return res.status(403).json({ message: "Permission denied" });
  const target = (task.attachments || []).find(a => String(a.id) === String(req.params.attachmentId));
  if (!target) return res.status(404).json({ message: "Attachment not found" });
  const isOwner = String(target.addedBy) === String(req.user.id);
  const isSupervisor = !!(req.user.position?.id && isTaskSupervisor(req.user.position.id, task, await getPositionHierarchy(req)));
  if (!(await isOrgAdmin(req)) && !isOwner && !isSupervisor) {
    return res.status(403).json({ message: "Permission denied" });
  }
  const attachments = (task.attachments || []).filter(a => String(a.id) !== String(req.params.attachmentId));
  await pool.execute("UPDATE tasks SET attachments=? WHERE id=?", [JSON.stringify(attachments), task.id]);
  res.json({ task: await findTask(task.id) });
});

router.get("/:id/subtasks", async (req, res) => {
  const parent = await findTask(req.params.id);
  if (!parent || parent.organization !== req.user.organization.id) return res.status(404).json({ message:"Task not found" });
  if (!(await canViewTask(req, parent)) && !(await isOrgAdmin(req))) return res.status(403).json({ message:"Permission denied" });
  const [rows] = await pool.execute(`SELECT t.*, cu.full_name creator_name, cu.email creator_email,
    mu.full_name assignee_member_name, mu.email assignee_member_email,
    mp.id assignee_member_position_id, mp.name assignee_member_position_name,
    ap.name assignee_position_name, ad.name assignee_department_name,
    ad.head_position_id assignee_department_head_position_id,
    su.full_name submitted_to_name, sp.name submitted_to_position_name
    FROM tasks t LEFT JOIN users cu ON cu.id=t.creator_id LEFT JOIN users mu ON mu.id=t.assignee_member_id
    LEFT JOIN positions mp ON mp.id=mu.position_id
    LEFT JOIN positions ap ON ap.id=t.assignee_position_id LEFT JOIN departments ad ON ad.id=t.assignee_department_id
    LEFT JOIN users su ON su.id=t.submitted_to_id LEFT JOIN positions sp ON sp.id=t.submitted_to_position_id
    WHERE t.parent_id=? ORDER BY t.created_at`, [parent.id]);
  const visible = [];
  for (const row of rows) {
    const subtask = mapTask(row);
    if (await canViewTask(req, subtask)) visible.push(subtask);
  }
  res.json({ subtasks: visible });
});

router.patch("/:id", async (req, res) => {
  const parsed = z.object({
    title: z.string().trim().min(2).optional(),
    description: z.string().optional(),
    deadline: z.string().optional(),
    priority: z.enum(["Low", "Medium", "High", "Urgent"]).optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid task update details" });
  const task = await findTask(req.params.id);
  if (!task || task.organization !== req.user.organization.id) return res.status(404).json({ message: "Task not found" });
  const isCreator = task.creator?.id && String(task.creator.id) === String(req.user.id);
  const isSupervisor = !!(req.user.position?.id && isTaskSupervisor(req.user.position.id, task, await getPositionHierarchy(req)));
  if (!(await isOrgAdmin(req)) && !isCreator && !isSupervisor) {
    return res.status(403).json({ message: "Only the task creator, a superior, or an admin can edit this task" });
  }
  if (parsed.data.deadline !== undefined && !isValidDeadline(parsed.data.deadline)) {
    return res.status(400).json({ message: "Deadline must be today or a future date" });
  }
  const nextTitle = parsed.data.title ?? task.title;
  const nextDesc = parsed.data.description !== undefined ? parsed.data.description : task.description;
  const nextDeadline = parsed.data.deadline !== undefined ? parseDeadlineDate(parsed.data.deadline) : new Date(task.deadline);
  const nextPriority = parsed.data.priority ?? task.priority;
  const activity = [...task.activity, {
    action: "Task updated",
    details: `Updated by ${req.user.fullName}`,
    actor: req.user.id,
    actorName: req.user.fullName,
    createdAt: new Date().toISOString()
  }];
  await pool.execute("UPDATE tasks SET title=?, description=?, deadline=?, priority=?, activity=? WHERE id=?", [
    nextTitle, nextDesc, nextDeadline, nextPriority, JSON.stringify(activity), task.id
  ]);
  res.json({ task: await findTask(task.id) });
});

router.delete("/:id", async (req, res) => {
  const task = await findTask(req.params.id);
  if (!task || task.organization !== req.user.organization.id) return res.status(404).json({ message: "Task not found" });
  const isCreator = task.creator?.id && String(task.creator.id) === String(req.user.id);
  if (!(await isOrgAdmin(req)) && !isCreator) {
    return res.status(403).json({ message: "Only the task creator or an organization administrator can delete this task" });
  }
  await pool.execute("DELETE FROM tasks WHERE parent_id=?", [task.id]);
  await pool.execute("DELETE FROM tasks WHERE id=?", [task.id]);
  await pool.execute("DELETE FROM notifications WHERE task_id=?", [task.id]);
  res.json({ message: "Task deleted" });
});

router.get("/:id", async (req, res) => {
  const task = await findTask(req.params.id);
  if (!task || task.organization !== req.user.organization.id) return res.status(404).json({ message:"Task not found" });
  if (!(await canViewTask(req, task)) && !(await isOrgAdmin(req))) return res.status(403).json({ message:"Permission denied" });
  res.json({ task });
});

export default router;
