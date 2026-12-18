import mysql from "mysql2/promise";

export const pool = mysql.createPool({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "clubflow",
  waitForConnections: true,
  connectionLimit: 10
});

export async function connectDatabase() {
  await pool.query("SELECT 1");
  await initSchema();
  console.log("MySQL connected");
}

export async function initSchema() {
  await pool.query(`CREATE TABLE IF NOT EXISTS organizations (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    description TEXT NULL,
    creator_id INT UNSIGNED NOT NULL,
    president_position_id INT UNSIGNED NULL,
    invite_code VARCHAR(24) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_organizations_creator (creator_id)
  ) ENGINE=InnoDB`);
  const [[inviteCol]] = await pool.query(`SELECT COUNT(*) AS count
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='organizations' AND COLUMN_NAME='invite_code'`);
  if (!inviteCol.count) {
    await pool.query("ALTER TABLE organizations ADD COLUMN invite_code VARCHAR(24) NULL AFTER president_position_id");
  }
  await pool.query(`CREATE TABLE IF NOT EXISTS positions (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    organization_id INT UNSIGNED NOT NULL,
    parent_id INT UNSIGNED NULL,
    sort_order INT UNSIGNED NOT NULL DEFAULT 0,
    department_id INT UNSIGNED NULL,
    is_admin BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_positions_org (organization_id),
    INDEX idx_positions_parent (parent_id)
  ) ENGINE=InnoDB`);
  const [[sortOrderColumn]] = await pool.query(`SELECT COUNT(*) AS count
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='positions' AND COLUMN_NAME='sort_order'`);
  if (!sortOrderColumn.count) {
    await pool.query("ALTER TABLE positions ADD COLUMN sort_order INT UNSIGNED NOT NULL DEFAULT 0 AFTER parent_id");
  }
  await pool.query("UPDATE positions SET sort_order=id WHERE sort_order=0");
  await pool.query(`CREATE TABLE IF NOT EXISTS departments (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    organization_id INT UNSIGNED NOT NULL,
    head_position_id INT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_departments_org (organization_id)
  ) ENGINE=InnoDB`);
  await pool.query(`CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(191) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    profile_picture VARCHAR(500) NULL,
    organization_id INT UNSIGNED NULL,
    position_id INT UNSIGNED NULL,
    department_id INT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_users_org (organization_id),
    INDEX idx_users_position (position_id)
  ) ENGINE=InnoDB`);
  await pool.query(`CREATE TABLE IF NOT EXISTS tasks (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    organization_id INT UNSIGNED NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT NULL,
    deadline DATETIME NOT NULL,
    priority ENUM('Low','Medium','High','Urgent') NOT NULL DEFAULT 'Medium',
    status VARCHAR(30) NOT NULL DEFAULT 'Pending',
    creator_id INT UNSIGNED NOT NULL,
    parent_id INT UNSIGNED NULL,
    allow_subtasks BOOLEAN NOT NULL DEFAULT FALSE,
    required_subtask BOOLEAN NOT NULL DEFAULT TRUE,
    assignee_type ENUM('position','department','member') NOT NULL,
    assignee_position_id INT UNSIGNED NULL,
    assignee_department_id INT UNSIGNED NULL,
    assignee_member_id INT UNSIGNED NULL,
    delegated_by_id INT UNSIGNED NULL,
    delegated_position_id INT UNSIGNED NULL,
    submitted_to_id INT UNSIGNED NULL,
    submitted_to_position_id INT UNSIGNED NULL,
    delegation_history JSON NULL,
    reviews JSON NULL,
    activity JSON NULL,
    attachments JSON NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_tasks_org_status (organization_id, status),
    INDEX idx_tasks_parent (parent_id),
    INDEX idx_tasks_deadline (deadline)
  ) ENGINE=InnoDB`);
  await pool.query(`CREATE TABLE IF NOT EXISTS notifications (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    organization_id INT UNSIGNED NOT NULL,
    type VARCHAR(50) NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    task_id INT UNSIGNED NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_notifications_user (user_id, is_read)
  ) ENGINE=InnoDB`);

  await ensureForeignKey("positions", "fk_positions_org", "organization_id", "organizations", "id", "CASCADE");
  await ensureForeignKey("departments", "fk_departments_org", "organization_id", "organizations", "id", "CASCADE");
  await ensureForeignKey("users", "fk_users_org", "organization_id", "organizations", "id", "SET NULL");
  await ensureForeignKey("users", "fk_users_position", "position_id", "positions", "id", "SET NULL");
  await ensureForeignKey("users", "fk_users_department", "department_id", "departments", "id", "SET NULL");
  await ensureForeignKey("tasks", "fk_tasks_org", "organization_id", "organizations", "id", "CASCADE");
  await ensureForeignKey("tasks", "fk_tasks_parent", "parent_id", "tasks", "id", "CASCADE");
  await ensureForeignKey("notifications", "fk_notifications_user", "user_id", "users", "id", "CASCADE");
  await ensureForeignKey("notifications", "fk_notifications_org", "organization_id", "organizations", "id", "CASCADE");
}

async function ensureForeignKey(table, constraintName, column, refTable, refColumn, onDelete) {
  const [[exists]] = await pool.query(
    `SELECT COUNT(*) AS count FROM information_schema.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_NAME=? AND CONSTRAINT_TYPE='FOREIGN KEY'`,
    [table, constraintName]
  );
  if (exists.count) return;
  try {
    await pool.query(
      `ALTER TABLE \`${table}\` ADD CONSTRAINT \`${constraintName}\` FOREIGN KEY (\`${column}\`) REFERENCES \`${refTable}\`(\`${refColumn}\`) ON DELETE ${onDelete}`
    );
  } catch (error) {
    console.warn(`Skipped foreign key ${constraintName}:`, error.message);
  }
}
