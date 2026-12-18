# ClubFlow

ClubFlow is a hierarchical MERN application written in plain JavaScript for university clubs and student organizations.

## Setup

1. Install Node.js 22+, XAMPP, and start MySQL.
2. Install dependencies:

   ```powershell
   npm install
   ```

3. Create `server/.env`:

   ```text
   PORT=5000
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=
   DB_NAME=clubflow
   JWT_SECRET=replace-with-a-long-random-secret
   CLIENT_URL=http://localhost:5173
   NODE_ENV=development
   ```

4. Create a database named `clubflow` in phpMyAdmin if it does not exist. Tables are created automatically.
5. Seed the demo organization:

   ```powershell
   npm run seed
   ```

6. Start the application:

   ```powershell
   npm run dev
   ```

The frontend runs at `http://localhost:5173`. Vite also prints a **Network** URL
with your computer's LAN IP and port (for example, `http://192.168.1.25:5173`).
Open that Network URL on another device connected to the same Wi-Fi. Keep the
development server running; if the URL is not reachable, allow Node.js through
your computer's firewall on the private network. The API at `http://localhost:5000`
is reached through the frontend's `/api` proxy.

## Scripts

- `npm run dev` — Start both backend (`http://localhost:5000`) and frontend (`http://localhost:5173`) in watch mode
- `npm run seed` — Reset and seed the MySQL database with the demo organization and accounts
- `npm run build` — Verify server syntax and build the Vite production client bundle
- `npm test` — Run all backend and frontend unit tests

## Demo accounts

All accounts use password `ClubFlow123!`.

- `president@clubflow.demo` - President
- `secretary@clubflow.demo` - General Secretary
- `programming@clubflow.demo` - Programming Head
- `design@clubflow.demo` - Design Head
- `membera@clubflow.demo` - Programming Member
- `memberb@clubflow.demo` - Design Member

## Main modules

- **Authentication & Account Settings:** HTTP-only JWT cookie sessions, login/register rate limiting, profile name & avatar image URL editing, and in-app password updates (`PATCH /api/auth/password`).
- **Organization, Hierarchy & Members:** Create organizations, drag-and-drop or arrow-reorder positions, rename/delete positions and departments, assign department head positions, and manage/remove organization members.
- **Task Board & Delegation:** Single-owner board columns (members, shared multi-member positions, and departments with zero duplicate cards), member/position/department assignment, downward & peer-level drag-and-drop delegation, task editing & deletion, and search/sort/status filter pills (`All`, `Needs My Review`, `Active`, `Completed`).
- **Submission & Superior Review Workflow:**
  - Assignees can start work and click **Mark as completed** with an optional completion note or deliverable link.
  - Completed tasks automatically escalate to the **immediate superior** (`parent_id`) for review.
  - Reviewers can **Approve** (final), **Approve & Escalate** (forward up the chain of command), **Comment** (`POST /api/tasks/:id/comment`), or **Request revision**.
- **Subtasks & Activity History:** Nested subtasks with optional/required completion rules, progress bars, and full audit trails (actors, timestamps, delegation routes, completion notes, and review comments).
- **Notifications & Overview Analytics:** Role-aware task visibility (including same-position peer visibility), targeted notifications for position/department/member assignments, mark-all-read, click-to-open task links, global topbar search, upcoming/overdue deadlines, and department analytics.

## Architecture

- `client/`: React 19, Vite, React Router, Axios (plain JavaScript/JSX)
  - `client/src/pages/`: `AuthPage`, `Overview`, `OrganizationPage`, `TaskBoard`, `DepartmentsPage`, `MembersPage`, `ReportsPage`, `SettingsPage`
  - `client/src/components/`: `Modal`, `UserAvatar`, `CreateTaskModal`, `TaskDetailModal`
  - `client/src/utils/`: Shared board/hierarchy helpers (`taskHelpers.js`) and unit tests
- `server/`: Express 5, JavaScript, MySQL (`mysql2`), Zod validation
  - `server/src/config/db.js`: MySQL connection, automatic schema initialization, and foreign key constraints
  - `server/src/routes/`: Authentication, organization, task, and notification APIs
  - `server/src/middleware/`: Cookie/JWT authentication and `JWT_SECRET` enforcement
  - `server/src/utils/`: Hierarchy, deadline, and auth middleware utilities + unit tests

## Laboratory requirements covered

- Semantic and accessible HTML5 structure
- Responsive CSS3 layouts
- JavaScript DOM interactions and drag-and-drop
- Client/server form validation and clear feedback states
- Fetch/Axios API communication
- RESTful Express controllers and HTTP status handling
- MySQL persistence and relational tables
- Password hashing, session cookies, protected routes, input validation
- Backend hierarchy/visibility authorization
