import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { pool } from "../config/db.js";

export async function getUserById(id) {
  const [rows] = await pool.query(`
    SELECT u.*,
      o.id AS organization_id_value, o.name AS organization_name,
      p.id AS position_id_value, p.name AS position_name, p.is_admin AS position_is_admin,
      d.id AS department_id_value, d.name AS department_name
    FROM users u
    LEFT JOIN organizations o ON o.id=u.organization_id
    LEFT JOIN positions p ON p.id=u.position_id
    LEFT JOIN departments d ON d.id=u.department_id
    WHERE u.id=? LIMIT 1`, [id]);
  if (!rows[0]) return null;
  const row = rows[0];
  return {
    _id: row.id,
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    password: row.password,
    profilePicture: row.profile_picture,
    organization: row.organization_id_value ? { _id: row.organization_id_value, id: row.organization_id_value, name: row.organization_name } : null,
    position: row.position_id_value ? { _id: row.position_id_value, id: row.position_id_value, name: row.position_name, isAdmin: !!row.position_is_admin } : null,
    department: row.department_id_value ? { _id: row.department_id_value, id: row.department_id_value, name: row.department_name } : null,
    comparePassword(candidate) { return bcrypt.compare(candidate, row.password); },
    async save() {
      await pool.execute(`UPDATE users SET full_name=?, profile_picture=?, organization_id=?, position_id=?, department_id=? WHERE id=?`, [
        this.fullName, this.profilePicture || null,
        this.organization?.id || this.organization || null,
        this.position?.id || this.position || null,
        this.department?.id || this.department || null, this.id
      ]);
    }
  };
}

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("JWT_SECRET environment variable must be set in production");
    }
    return "development-only-secret";
  }
  return secret;
}

export async function requireAuth(req, res, next) {
    const token = req.cookies?.clubflow_token;
    if (!token)
        return res.status(401).json({ message: "Authentication required" });
    try {
        const payload = jwt.verify(token, getJwtSecret());
        const user = await getUserById(payload.id);
        if (!user)
            return res.status(401).json({ message: "User no longer exists" });
        req.user = user;
        next();
    }
    catch {
        res.status(401).json({ message: "Session expired" });
    }
}
