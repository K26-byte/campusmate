const express = require("express");
const prisma = require("../db");
const { requireRole } = require("../middleware/auth");
const { attendanceSummary } = require("../services/attendance");

const router = express.Router();
const THRESHOLD = 75; // percent; confirm the college's real rule

// The student id ALWAYS comes from the session, never from the URL or body.
router.get("/attendance", requireRole("student"), async (req, res, next) => {
  try {
    const studentId = req.session.user.id;
    const enrollments = await prisma.enrollment.findMany({
      where: { studentId },
      include: { course: true },
    });
    const records = await prisma.attendanceRecord.findMany({ where: { studentId } });

    const result = enrollments.map(({ course }) => {
      const mine = records.filter((r) => r.courseId === course.id);
      const attended = mine.filter((r) => r.present).length;
      return {
        course: course.code,
        attended,
        total: mine.length,
        ...attendanceSummary(attended, mine.length, THRESHOLD),
      };
    });
    res.json(result);
  } catch (e) {
    next(e);
  }
});

module.exports = router;
