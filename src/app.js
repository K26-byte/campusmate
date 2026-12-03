const express = require("express");
const helmet = require("helmet");
const session = require("express-session");

const authRoutes = require("./routes/auth");
const studentRoutes = require("./routes/student");
const resultsRoutes = require("./routes/results");
const facultyRoutes = require("./routes/faculty");
const importRoutes = require("./routes/import");
const { requireRole } = require("./middleware/auth");

const app = express();

// Security headers. The CSP allows scripts and styles from our own server and the
// jsDelivr CDN (Bootstrap, FullCalendar, Chart.js). Inline <script> blocks and inline
// onclick="" handlers are blocked on purpose: keep JavaScript in .js files.
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "script-src": ["'self'", "https://cdn.jsdelivr.net"],
        "style-src": ["'self'", "https://cdn.jsdelivr.net", "'unsafe-inline'"],
        "font-src": ["'self'", "https://cdn.jsdelivr.net", "data:"],
        "img-src": ["'self'", "data:"],
      },
    },
  })
);
app.use(express.json());
app.use(
  session({
    secret: process.env.SESSION_SECRET || "dev-only-change-me",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 8,
    },
  })
);

// Frontend files live in /public (served at the site root, same origin as the API,
// so the login cookie works with plain fetch() and no CORS setup).
app.get("/", (req, res) => res.redirect("/login.html"));
app.use(express.static(require("path").join(__dirname, "..", "public")));

app.get("/api/health", (req, res) => res.json({ status: "ok" }));
app.use("/api", authRoutes);
app.use("/api/me", studentRoutes);
app.use("/api/me", resultsRoutes);
app.use("/api", facultyRoutes);
app.use("/api", importRoutes);

app.get("/api/admin/ping", requireRole("admin"), (req, res) => res.json({ ok: true }));

app.use((req, res) => res.status(404).json({ error: "Not found" }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
});

module.exports = app;
