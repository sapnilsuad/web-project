import { Router } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { pool } from "../config/db.js";
import { requireAuth, getUserById, getJwtSecret } from "../middleware/auth.js";
const router = Router();
const authAttempts = new Map();

function authRateLimit(req, res, next) {
    const key = `${req.ip || "unknown"}:${req.path}`;
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    const recent = (authAttempts.get(key) || []).filter(ts => now - ts < windowMs);
    if (recent.length >= 25) {
        return res.status(429).json({ message: "Too many authentication attempts. Please try again later." });
    }
    recent.push(now);
    authAttempts.set(key, recent);
    next();
}

function cookieOptions() {
    return {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production"
    };
}

function setSession(res, userId) {
    const token = jwt.sign({ id: userId }, getJwtSecret(), { expiresIn: "7d" });
    res.cookie("clubflow_token", token, {
        ...cookieOptions(),
        maxAge: 7 * 24 * 60 * 60 * 1000
    });
}
router.post("/register", authRateLimit, async (req, res) => {
    const parsed = z.object({
        fullName: z.string().trim().min(2),
        email: z.string().email(),
        password: z.string().min(8)
    }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ message: "Valid name, email and 8-character password are required", issues: parsed.error.flatten() });
    const [existing] = await pool.execute("SELECT id FROM users WHERE email=? LIMIT 1", [parsed.data.email.toLowerCase()]);
    if (existing.length)
        return res.status(409).json({ message: "Email is already registered" });
    const hashed = await bcrypt.hash(parsed.data.password, 12);
    const [result] = await pool.execute("INSERT INTO users (full_name,email,password) VALUES (?,?,?)", [parsed.data.fullName, parsed.data.email.toLowerCase(), hashed]);
    setSession(res, String(result.insertId));
    res.status(201).json({ user: { id: result.insertId, fullName: parsed.data.fullName, email: parsed.data.email.toLowerCase() } });
});
router.post("/login", authRateLimit, async (req, res) => {
    const parsed = z.object({ email: z.string().email(), password: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ message: "Email and password are required" });
    const [users] = await pool.execute("SELECT id,password FROM users WHERE email=? LIMIT 1", [parsed.data.email.toLowerCase()]);
    const user = users[0];
    if (!user || !(await bcrypt.compare(parsed.data.password, user.password)))
        return res.status(401).json({ message: "Invalid email or password" });
    const fullUser = await getUserById(user.id);
    setSession(res, String(user.id));
    res.json({ user: { id: fullUser.id, fullName: fullUser.fullName, email: fullUser.email, organization: fullUser.organization, position: fullUser.position, department: fullUser.department } });
});
router.post("/logout", (_req, res) => {
    res.clearCookie("clubflow_token", cookieOptions());
    res.json({ message: "Logged out" });
});
router.get("/me", requireAuth, async (req, res) => {
    res.json({ user: req.user });
});
router.patch("/profile", requireAuth, async (req, res) => {
    const parsed = z.object({
        fullName: z.string().trim().min(2).optional(),
        profilePicture: z.string().max(500).optional()
    }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ message: "Invalid profile data" });
    await pool.execute("UPDATE users SET full_name=COALESCE(?,full_name), profile_picture=? WHERE id=?", [
        parsed.data.fullName || null,
        parsed.data.profilePicture !== undefined ? parsed.data.profilePicture : req.user.profilePicture || null,
        req.user.id
    ]);
    res.json({ user: await getUserById(req.user.id) });
});
router.patch("/password", requireAuth, async (req, res) => {
    const parsed = z.object({
        currentPassword: z.string().min(1),
        newPassword: z.string().min(8)
    }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ message: "Current password and an 8-character new password are required" });
    const valid = await req.user.comparePassword(parsed.data.currentPassword);
    if (!valid)
        return res.status(401).json({ message: "Current password is incorrect" });
    const hashed = await bcrypt.hash(parsed.data.newPassword, 12);
    await pool.execute("UPDATE users SET password=? WHERE id=?", [hashed, req.user.id]);
    res.json({ message: "Password updated" });
});
export default router;
