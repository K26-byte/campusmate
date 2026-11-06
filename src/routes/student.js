const express = require("express");
const { z } = require("zod");
const prisma = require("../db");
const { requireRole } = require("../middleware/auth");
const { attendanceSummary } = require("../services/attendance");
const { announcementFilter } = require("../services/targeting");
const { mergeCalendar } = require("../services/calendar");

const router = express.Router();
const THRESHOLD = 75; // percent; confirm the college's real rule

// Every route below is student-only, and the student id ALWAYS comes from the
// session. It is never read from the URL, query string or body.
router.use(requireRole("student"));

async function courseIdsOf(studentId) {
  const rows = await prisma.enrollment.findMany({ where: { studentId }, select: { courseId: true } });
  return rows.map((r) => r.courseId);
}

// ---------- Attendance ----------
router.get("/attendance", async (req, res, next) => {
  try {
    const studentId = req.session.user.id;
    const enrollments = await prisma.enrollment.findMany({ where: { studentId }, include: { course: true } });
    const records = await prisma.attendanceRecord.findMany({ where: { studentId } });

    res.json(
      enrollments.map(({ course }) => {
        const mine = records.filter((r) => r.courseId === course.id);
        const attended = mine.filter((r) => r.present).length;
        return { course: course.code, attended, total: mine.length, ...attendanceSummary(attended, mine.length, THRESHOLD) };
      })
    );
  } catch (e) { next(e); }
});

// ---------- Calendar (timetable + exams + deadlines + events + my tasks) ----------
const rangeSchema = z.object({
  start: z.coerce.date().optional(),
  end: z.coerce.date().optional(),
});

router.get("/calendar", async (req, res, next) => {
  try {
    const parsed = rangeSchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: "Invalid date range" });

    const start = parsed.data.start || new Date();
    const end = parsed.data.end || new Date(start.getTime() + 30 * 86400000);
    if (end <= start || end - start > 366 * 86400000) {
      return res.status(400).json({ error: "end must be after start, within one year" });
    }

    const studentId = req.session.user.id;
    const courseIds = await courseIdsOf(studentId);

    const events = await prisma.timetableEvent.findMany({
      where: {
        startsAt: { gte: start, lte: end },
        OR: [{ courseId: { in: courseIds } }, { courseId: null }], // my courses + campus-wide
      },
      include: { course: true },
    });
    const tasks = await prisma.task.findMany({
      where: { userId: studentId, dueAt: { gte: start, lte: end } },
    });
    res.json(mergeCalendar(events, tasks));
  } catch (e) { next(e); }
});

// ---------- Personal tasks ----------
const taskSchema = z.object({
  title: z.string().trim().min(1).max(120),
  dueAt: z.coerce.date(),
});

router.get("/tasks", async (req, res, next) => {
  try {
    res.json(await prisma.task.findMany({ where: { userId: req.session.user.id }, orderBy: { dueAt: "asc" } }));
  } catch (e) { next(e); }
});

router.post("/tasks", async (req, res, next) => {
  try {
    const parsed = taskSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "title and a valid dueAt are required" });
    const task = await prisma.task.create({ data: { ...parsed.data, userId: req.session.user.id } });
    res.status(201).json(task);
  } catch (e) { next(e); }
});

const idParam = z.coerce.number().int().positive();

// updateMany/deleteMany with userId in the WHERE: another student's task id simply matches nothing.
router.patch("/tasks/:id/done", async (req, res, next) => {
  try {
    const id = idParam.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ error: "Bad id" });
    const done = req.body && typeof req.body.done === "boolean" ? req.body.done : true;
    const r = await prisma.task.updateMany({ where: { id: id.data, userId: req.session.user.id }, data: { done } });
    if (r.count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.delete("/tasks/:id", async (req, res, next) => {
  try {
    const id = idParam.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ error: "Bad id" });
    const r = await prisma.task.deleteMany({ where: { id: id.data, userId: req.session.user.id } });
    if (r.count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ---------- Announcements (targeted, with read/unread) ----------
async function loadStudent(id) {
  return prisma.user.findUnique({ where: { id }, select: { department: true, year: true, section: true } });
}

router.get("/announcements", async (req, res, next) => {
  try {
    const studentId = req.session.user.id;
    const student = await loadStudent(studentId);
    const courseIds = await courseIdsOf(studentId);

    const anns = await prisma.announcement.findMany({
      where: announcementFilter(student, courseIds),
      include: { reads: { where: { userId: studentId } }, author: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });
    const list = anns.map((a) => ({
      id: a.id, title: a.title, body: a.body, author: a.author.name,
      createdAt: a.createdAt, unread: a.reads.length === 0,
    }));
    res.json({ unreadCount: list.filter((a) => a.unread).length, announcements: list });
  } catch (e) { next(e); }
});

router.post("/announcements/:id/read", async (req, res, next) => {
  try {
    const id = idParam.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ error: "Bad id" });

    const studentId = req.session.user.id;
    const student = await loadStudent(studentId);
    const courseIds = await courseIdsOf(studentId);

    // Only notices this student is actually allowed to see can be marked read.
    const visible = await prisma.announcement.findFirst({
      where: { id: id.data, ...announcementFilter(student, courseIds) },
      select: { id: true },
    });
    if (!visible) return res.status(404).json({ error: "Not found" });

    await prisma.announcementRead.upsert({
      where: { userId_announcementId: { userId: studentId, announcementId: id.data } },
      update: {},
      create: { userId: studentId, announcementId: id.data },
    });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
