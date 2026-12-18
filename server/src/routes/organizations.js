import { Router } from "express";
import { z } from "zod";
import { pool } from "../config/db.js";
import { requireAuth } from "../middleware/auth.js";
import { isPositionAncestor } from "../utils/positionHierarchy.js";

const router = Router();
router.use(requireAuth);

async function ensureAdmin(req) {
  if (!req.user.organization) return null;
  const [[organization]] = await pool.execute("SELECT * FROM organizations WHERE id=? LIMIT 1", [req.user.organization.id]);
  if (!organization) return null;
  if (organization.creator_id === req.user.id || req.user.position?.isAdmin) return organization;
  return null;
}

function generateInviteCode() {
  return Math.random().toString(36).slice(2, 10).toUpperCase();
}

router.get("/mine", async (req, res) => {
  if (!req.user.organization) return res.json({ organization: null, positions: [], departments: [], members: [] });
  const orgId = req.user.organization.id;
  const [[organization]] = await pool.execute("SELECT id, name, description, creator_id, president_position_id, invite_code FROM organizations WHERE id=? LIMIT 1", [orgId]);
  if (organization && !organization.invite_code) {
    organization.invite_code = generateInviteCode();
    await pool.execute("UPDATE organizations SET invite_code=? WHERE id=?", [organization.invite_code, orgId]);
  }
  const [positions] = await pool.execute("SELECT p.* FROM positions p WHERE p.organization_id=? ORDER BY p.parent_id,p.sort_order,p.id", [orgId]);
  const [departments] = await pool.execute("SELECT d.* FROM departments d WHERE d.organization_id=? ORDER BY d.id", [orgId]);
  const [members] = await pool.execute("SELECT id,full_name,email,position_id,department_id FROM users WHERE organization_id=? ORDER BY full_name", [orgId]);
  const membersByPosition = new Map();
  const membersByDepartment = new Map();
  for (const member of members) {
    const entry = { _id: member.id, id: member.id, fullName: member.full_name, email: member.email };
    if (member.position_id) {
      if (!membersByPosition.has(member.position_id)) membersByPosition.set(member.position_id, []);
      membersByPosition.get(member.position_id).push(entry);
    }
    if (member.department_id) {
      if (!membersByDepartment.has(member.department_id)) membersByDepartment.set(member.department_id, []);
      membersByDepartment.get(member.department_id).push(entry);
    }
  }
  res.json({
    organization: organization ? { _id: organization.id, id: organization.id, name: organization.name, description: organization.description, creator: organization.creator_id, presidentPosition: organization.president_position_id, inviteCode: organization.invite_code } : null,
    positions: positions.map(p => ({ _id: p.id, id: p.id, name: p.name, parent: p.parent_id, department: p.department_id, isAdmin: !!p.is_admin, memberIds: membersByPosition.get(p.id) || [] })),
    departments: departments.map(d => ({ _id: d.id, id: d.id, name: d.name, headPosition: d.head_position_id, members: membersByDepartment.get(d.id) || [] })),
    members: members.map(m => ({ _id: m.id, id: m.id, fullName: m.full_name, email: m.email, positionId: m.position_id, departmentId: m.department_id }))
  });
});

router.post("/", async (req, res) => {
  const parsed = z.object({ name: z.string().trim().min(2), description: z.string().optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Organization name is required" });
  if (req.user.organization) return res.status(409).json({ message: "You already belong to an organization" });
  const inviteCode = generateInviteCode();
  const [result] = await pool.execute("INSERT INTO organizations (name,description,creator_id,invite_code) VALUES (?,?,?,?)", [parsed.data.name, parsed.data.description || null, req.user.id, inviteCode]);
  const orgId = result.insertId;
  const [presidentResult] = await pool.execute("INSERT INTO positions (name,organization_id,is_admin) VALUES ('President',?,TRUE)", [orgId]);
  await pool.execute("UPDATE organizations SET president_position_id=? WHERE id=?", [presidentResult.insertId, orgId]);
  await pool.execute("UPDATE users SET organization_id=?,position_id=? WHERE id=?", [orgId, presidentResult.insertId, req.user.id]);
  res.status(201).json({
    organization: { _id: orgId, id: orgId, name: parsed.data.name, description: parsed.data.description || null, creator: req.user.id, presidentPosition: presidentResult.insertId, inviteCode },
    president: { _id: presidentResult.insertId, id: presidentResult.insertId, name: "President", isAdmin: true }
  });
});

router.post("/invite/regenerate", async (req, res) => {
  if (!(await ensureAdmin(req))) return res.status(403).json({ message: "Organization administrator required" });
  const inviteCode = generateInviteCode();
  await pool.execute("UPDATE organizations SET invite_code=? WHERE id=?", [inviteCode, req.user.organization.id]);
  res.json({ inviteCode });
});

router.post("/join", async (req, res) => {
  if (req.user.organization) return res.status(409).json({ message: "You already belong to an organization" });
  const parsed = z.object({ inviteCode: z.string().trim().min(4) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Valid invite code is required" });
  const [[org]] = await pool.execute("SELECT id, name FROM organizations WHERE invite_code=? LIMIT 1", [parsed.data.inviteCode.toUpperCase()]);
  if (!org) return res.status(404).json({ message: "Invalid invite code" });
  const [[defaultPos]] = await pool.execute("SELECT id FROM positions WHERE organization_id=? AND is_admin=FALSE ORDER BY id DESC LIMIT 1", [org.id]);
  await pool.execute("UPDATE users SET organization_id=?, position_id=? WHERE id=?", [org.id, defaultPos?.id || null, req.user.id]);
  res.json({ message: `Joined ${org.name}`, organization: { _id: org.id, id: org.id, name: org.name } });
});

router.post("/positions", async (req, res) => {
  if (!(await ensureAdmin(req))) return res.status(403).json({ message: "Organization administrator required" });
  const parsed = z.object({ name: z.string().trim().min(2), parent: z.string().optional(), department: z.string().optional(), isAdmin: z.boolean().optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Valid position name is required" });
  const parentId = parsed.data.parent || null;
  const [[order]] = await pool.execute("SELECT COALESCE(MAX(sort_order),0)+1 AS next_order FROM positions WHERE organization_id=? AND parent_id <=> ?", [
    req.user.organization.id, parentId
  ]);
  const [result] = await pool.execute("INSERT INTO positions (name,organization_id,parent_id,department_id,is_admin,sort_order) VALUES (?,?,?,?,?,?)", [
    parsed.data.name, req.user.organization.id, parentId, parsed.data.department || null, parsed.data.isAdmin || false, order.next_order
  ]);
  res.status(201).json({ position: { _id: result.insertId, id: result.insertId, name: parsed.data.name, parent: parentId, department: parsed.data.department } });
});

router.patch("/positions/:id", async (req, res) => {
  if (!(await ensureAdmin(req))) return res.status(403).json({ message: "Organization administrator required" });
  const [[position]] = await pool.execute("SELECT * FROM positions WHERE id=? AND organization_id=? LIMIT 1", [req.params.id, req.user.organization.id]);
  if (!position) return res.status(404).json({ message: "Position not found" });
  const parsed = z.object({
    name: z.string().trim().min(2).optional(),
    parent: z.union([z.string(), z.number().int().positive().transform(String)]).nullable().optional(),
    department: z.string().nullable().optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid position update" });
  if (parsed.data.parent !== undefined && parsed.data.parent !== null) {
    const [positions] = await pool.execute("SELECT id,parent_id FROM positions WHERE organization_id=?", [req.user.organization.id]);
    const parentExists = positions.some(item => String(item.id) === String(parsed.data.parent));
    if (!parentExists) return res.status(400).json({ message: "Parent position not found in this organization" });
    if (String(parsed.data.parent) === String(position.id) || isPositionAncestor(position.id, parsed.data.parent, positions)) {
      return res.status(400).json({ message: "A position cannot report to itself or one of its subordinates" });
    }
  }
  const parentId = parsed.data.parent !== undefined ? parsed.data.parent || null : position.parent_id;
  let sortOrder = position.sort_order;
  if (String(parentId ?? "") !== String(position.parent_id ?? "")) {
    const [[order]] = await pool.execute("SELECT COALESCE(MAX(sort_order),0)+1 AS next_order FROM positions WHERE organization_id=? AND parent_id <=> ?", [
      req.user.organization.id, parentId
    ]);
    sortOrder = order.next_order;
  }
  await pool.execute("UPDATE positions SET name=COALESCE(?,name),parent_id=?,department_id=?,sort_order=? WHERE id=?", [
    parsed.data.name || null,
    parentId,
    parsed.data.department !== undefined ? parsed.data.department || null : position.department_id,
    sortOrder,
    position.id
  ]);
  res.json({ position: { _id: position.id, id: position.id, name: parsed.data.name || position.name } });
});

router.patch("/positions/:id/order", async (req, res) => {
  if (!(await ensureAdmin(req))) return res.status(403).json({ message: "Organization administrator required" });
  const parsed = z.object({
    swapWith: z.union([z.string(), z.number().int().positive().transform(String)])
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "A position to swap with is required" });
  const orgId = req.user.organization.id;
  const [[position]] = await pool.execute("SELECT id,parent_id,sort_order FROM positions WHERE id=? AND organization_id=? LIMIT 1", [req.params.id, orgId]);
  const [[otherPosition]] = await pool.execute("SELECT id,parent_id,sort_order FROM positions WHERE id=? AND organization_id=? LIMIT 1", [parsed.data.swapWith, orgId]);
  if (!position || !otherPosition) return res.status(404).json({ message: "Position not found" });
  if (position.id === otherPosition.id) return res.status(400).json({ message: "Choose a different position to swap with" });
  if (String(position.parent_id ?? "") !== String(otherPosition.parent_id ?? "")) {
    return res.status(409).json({ message: "Positions can only be swapped at the same hierarchy level" });
  }
  await pool.execute(`UPDATE positions
    SET sort_order=CASE id WHEN ? THEN ? WHEN ? THEN ? ELSE sort_order END
    WHERE organization_id=? AND id IN (?,?)`, [
    position.id, otherPosition.sort_order, otherPosition.id, position.sort_order,
    orgId, position.id, otherPosition.id
  ]);
  res.json({ message: "Position order updated" });
});

router.delete("/positions/:id", async (req, res) => {
  if (!(await ensureAdmin(req))) return res.status(403).json({ message: "Organization administrator required" });
  const [[position]] = await pool.execute("SELECT * FROM positions WHERE id=? AND organization_id=? LIMIT 1", [req.params.id, req.user.organization.id]);
  if (!position) return res.status(404).json({ message: "Position not found" });
  const [[memberCount]] = await pool.execute("SELECT COUNT(*) AS count FROM users WHERE position_id=?", [position.id]);
  if (memberCount.count) return res.status(409).json({ message: "Move assigned members before deleting this position" });
  const [[childCount]] = await pool.execute("SELECT COUNT(*) AS count FROM positions WHERE parent_id=?", [position.id]);
  if (childCount.count) return res.status(409).json({ message: "Remove reporting relationships before deleting this position" });
  await pool.execute("DELETE FROM positions WHERE id=?", [position.id]);
  res.json({ message: "Position deleted" });
});

router.post("/departments", async (req, res) => {
  if (!(await ensureAdmin(req))) return res.status(403).json({ message: "Organization administrator required" });
  const parsed = z.object({ name: z.string().trim().min(2), headPosition: z.string().optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Valid department name is required" });
  if (parsed.data.headPosition) {
    const [[headPos]] = await pool.execute("SELECT id FROM positions WHERE id=? AND organization_id=? LIMIT 1", [parsed.data.headPosition, req.user.organization.id]);
    if (!headPos) return res.status(400).json({ message: "Head position not found in this organization" });
  }
  const [result] = await pool.execute("INSERT INTO departments (name,organization_id,head_position_id) VALUES (?,?,?)", [parsed.data.name, req.user.organization.id, parsed.data.headPosition || null]);
  res.status(201).json({ department: { _id: result.insertId, id: result.insertId, name: parsed.data.name, headPosition: parsed.data.headPosition || null } });
});

router.patch("/departments/:id", async (req, res) => {
  if (!(await ensureAdmin(req))) return res.status(403).json({ message: "Organization administrator required" });
  const [[department]] = await pool.execute("SELECT * FROM departments WHERE id=? AND organization_id=? LIMIT 1", [req.params.id, req.user.organization.id]);
  if (!department) return res.status(404).json({ message: "Department not found" });
  const parsed = z.object({
    name: z.string().trim().min(2).optional(),
    headPosition: z.union([z.string(), z.number().int().positive().transform(String)]).nullable().optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid department update" });
  if (parsed.data.headPosition) {
    const [[headPos]] = await pool.execute("SELECT id FROM positions WHERE id=? AND organization_id=? LIMIT 1", [parsed.data.headPosition, req.user.organization.id]);
    if (!headPos) return res.status(400).json({ message: "Head position not found in this organization" });
  }
  const nextHead = parsed.data.headPosition !== undefined ? (parsed.data.headPosition || null) : department.head_position_id;
  await pool.execute("UPDATE departments SET name=COALESCE(?,name), head_position_id=? WHERE id=?", [
    parsed.data.name || null, nextHead, department.id
  ]);
  res.json({ department: { _id: department.id, id: department.id, name: parsed.data.name || department.name, headPosition: nextHead } });
});

router.delete("/departments/:id", async (req, res) => {
  if (!(await ensureAdmin(req))) return res.status(403).json({ message: "Organization administrator required" });
  const [[department]] = await pool.execute("SELECT * FROM departments WHERE id=? AND organization_id=? LIMIT 1", [req.params.id, req.user.organization.id]);
  if (!department) return res.status(404).json({ message: "Department not found" });
  const [[taskCount]] = await pool.execute("SELECT COUNT(*) AS count FROM tasks WHERE assignee_department_id=?", [department.id]);
  if (taskCount.count) return res.status(409).json({ message: "Reassign tasks from this department before deleting it" });
  await pool.execute("UPDATE users SET department_id=NULL WHERE department_id=? AND organization_id=?", [department.id, req.user.organization.id]);
  await pool.execute("DELETE FROM departments WHERE id=?", [department.id]);
  res.json({ message: "Department deleted" });
});

router.delete("/members/:id", async (req, res) => {
  const organization = await ensureAdmin(req);
  if (!organization) return res.status(403).json({ message: "Organization administrator required" });
  if (String(req.params.id) === String(req.user.id) || String(req.params.id) === String(organization.creator_id)) {
    return res.status(409).json({ message: "Organization creator or current admin cannot be removed" });
  }
  const [result] = await pool.execute("UPDATE users SET organization_id=NULL, position_id=NULL, department_id=NULL WHERE id=? AND organization_id=?", [
    req.params.id, req.user.organization.id
  ]);
  if (!result.affectedRows) return res.status(404).json({ message: "Member not found" });
  res.json({ message: "Member removed from organization" });
});

router.post("/members", async (req, res) => {
  if (!(await ensureAdmin(req))) return res.status(403).json({ message: "Organization administrator required" });
  const parsed = z.object({ email: z.string().email(), position: z.string(), department: z.string().optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Email and position are required" });
  const [[member]] = await pool.execute("SELECT * FROM users WHERE email=? LIMIT 1", [parsed.data.email.toLowerCase()]);
  if (!member) return res.status(404).json({ message: "User must register before being added" });
  if (member.organization_id && member.organization_id !== req.user.organization.id) return res.status(409).json({ message: "User belongs to another organization" });
  const [[position]] = await pool.execute("SELECT id FROM positions WHERE id=? AND organization_id=? LIMIT 1", [parsed.data.position, req.user.organization.id]);
  if (!position) return res.status(404).json({ message: "Position not found" });
  if (parsed.data.department) {
    const [[department]] = await pool.execute("SELECT id FROM departments WHERE id=? AND organization_id=? LIMIT 1", [parsed.data.department, req.user.organization.id]);
    if (!department) return res.status(404).json({ message: "Department not found" });
  }
  await pool.execute("UPDATE users SET organization_id=?,position_id=?,department_id=? WHERE id=?", [
    req.user.organization.id, position.id, parsed.data.department || null, member.id
  ]);
  res.json({ member: { id: member.id, fullName: member.full_name, email: member.email, position: position.id, department: parsed.data.department || null } });
});

export default router;
