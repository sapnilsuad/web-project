import { Router } from "express";
import { pool } from "../config/db.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

router.get("/", async (req, res) => {
  const [rows] = await pool.execute("SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 50", [req.user.id]);
  res.json({ notifications: rows.map(n => ({ _id: n.id, id: n.id, type: n.type, title: n.title, message: n.message, task: n.task_id, read: !!n.is_read, createdAt: n.created_at })) });
});

router.patch("/read-all", async (req, res) => {
  await pool.execute("UPDATE notifications SET is_read=TRUE WHERE user_id=? AND is_read=FALSE", [req.user.id]);
  res.json({ message: "All notifications marked as read" });
});

router.patch("/:id/read", async (req, res) => {
  const [result] = await pool.execute("UPDATE notifications SET is_read=TRUE WHERE id=? AND user_id=?", [req.params.id, req.user.id]);
  if (!result.affectedRows) return res.status(404).json({ message: "Notification not found" });
  res.json({ notification: { _id: req.params.id, read: true } });
});

router.delete("/:id", async (req, res) => {
  const [result] = await pool.execute("DELETE FROM notifications WHERE id=? AND user_id=?", [req.params.id, req.user.id]);
  if (!result.affectedRows) return res.status(404).json({ message: "Notification not found" });
  res.json({ message: "Notification removed" });
});

export default router;
