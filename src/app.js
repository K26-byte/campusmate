const express = require("express");
const helmet = require("helmet");
const session = require("express-session");

const authRoutes = require("./routes/auth");
const studentRoutes = require("./routes/student");
const { requireRole } = require("./middleware/auth");

const app = express();

app.use(helmet());
app.use(express.json());
app.use(
  session({
    secret: process.env.SESSION_SECRET || "dev-only-change-me",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,       // JavaScript in the browser cannot read the cookie
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production", // needs HTTPS in production
      maxAge: 1000 * 60 * 60 * 8, // 8 hours
    },
  })
);

app.get("/api/health", (req, res) => res.json({ status: "ok" }));
app.use("/api", authRoutes);
app.use("/api/me", studentRoutes);

// Role-gate demo: only admins get through.
app.get("/api/admin/ping", requireRole("admin"), (req, res) => res.json({ ok: true }));

// 404 + error handler (never leak stack traces to the client)
app.use((req, res) => res.status(404).json({ error: "Not found" }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
});

module.exports = app;
