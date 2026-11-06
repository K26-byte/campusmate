const express = require("express");
const bcrypt = require("bcrypt");
const { z } = require("zod");
const rateLimit = require("express-rate-limit");
const prisma = require("../db");
const { requireLogin } = require("../middleware/auth");

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,                       // 20 attempts per 15 minutes per IP
  message: { error: "Too many attempts, try again later" },
});

const loginSchema = z.object({
  email: z.string().email().transform((e) => e.trim().toLowerCase()),
  password: z.string().min(1),
});

router.post("/login", loginLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Email and password required" });

    const { email, password } = parsed.data;
    const user = await prisma.user.findUnique({ where: { email } });
    const ok = user && (await bcrypt.compare(password, user.passwordHash));
    // Same message whether the email or the password was wrong.
    if (!ok) return res.status(401).json({ error: "Invalid email or password" });

    // New session id on login (prevents session fixation).
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.user = { id: user.id, role: user.role, name: user.name };
      res.json(req.session.user);
    });
  } catch (e) {
    next(e);
  }
});

router.post("/logout", requireLogin, (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie("connect.sid");
    res.json({ ok: true });
  });
});

router.get("/me", requireLogin, (req, res) => res.json(req.session.user));

module.exports = router;
