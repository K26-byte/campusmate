const express = require("express");
const { z } = require("zod");
const prisma = require("../db");
const { requireRole } = require("../middleware/auth");

const router = express.Router();

const announcementSchema = z.object({
  title: z.string().trim().min(1).max(150),
  body: z.string().trim().min(1).max(5000),
  targetDepartment: z.string().trim().min(1).max(50).optional(),
  targetYear: z.number().int().min(1).max(8).optional(),
  targetSection: z.string().trim().min(1).max(5).optional(),
  targetCourseId: z.number().int().positive().optional(),
});

router.post("/announcements", requireRole("faculty", "admin"), async (req, res, next) => {
  try {
    const parsed = announcementSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid announcement", details: parsed.error.issues });
    const data = parsed.data;
    const user = req.session.user;

    if (data.targetCourseId) {
      const course = await prisma.course.findUnique({ where: { id: data.targetCourseId } });
      if (!course) return res.status(400).json({ error: "Unknown course" });
      // Faculty may only post to their own courses; admin may post anywhere.
      if (user.role === "faculty" && course.facultyId !== user.id) {
        return res.status(403).json({ error: "You do not teach this course" });
      }
    }

    const ann = await prisma.announcement.create({ data: { ...data, authorId: user.id } });
    await prisma.auditLog.create({
      data: { actorId: user.id, action: "announcement.create", detail: `id=${ann.id}` },
    });
    res.status(201).json(ann);
  } catch (e) { next(e); }
});

module.exports = router;
