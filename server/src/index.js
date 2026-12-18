import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { connectDatabase } from "./config/db.js";
import authRoutes from "./routes/auth.js";
import organizationRoutes from "./routes/organizations.js";
import taskRoutes from "./routes/tasks.js";
import notificationRoutes from "./routes/notifications.js";
const app = express();
app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());
app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.use("/api/auth", authRoutes);
app.use("/api/organizations", organizationRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/notifications", notificationRoutes);
app.use((err, _req, res, _next) => {
    console.error(err);
    const status = err.status || 500;
    const message = status < 500 ? (err.message || "Request error") : "Unexpected server error";
    res.status(status).json({ message });
});
const port = Number(process.env.PORT || 5000);
connectDatabase().then(() => {
    app.listen(port, () => console.log(`ClubFlow API listening on http://localhost:${port}`));
}).catch(error => {
    console.error("Unable to start ClubFlow API:", error.message);
    process.exit(1);
});
