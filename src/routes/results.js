const express = require("express");
const prisma = require("../db");
const { requireRole } = require("../middleware/auth");
const { computeResults } = require("../services/results");

const router = express.Router();

// Student id comes from the session only. Other students' marks are never returned:
// the class average is computed by the database and only the average and count are read.
router.get("/results", requireRole("student"), async (req, res, next) => {
  try {
    const studentId = req.session.user.id;

    const enrollments = await prisma.enrollment.findMany({
      where: { studentId },
      include: { course: true },
      orderBy: { courseId: "asc" },
    });
    const courseIds = enrollments.map((e) => e.courseId);

    const assessments = await prisma.assessment.findMany({
      where: { courseId: { in: courseIds } },
      orderBy: [{ heldOn: "asc" }, { id: "asc" }],
    });
    const assessmentIds = assessments.map((a) => a.id);

    const myMarks = await prisma.mark.findMany({
      where: { studentId, assessmentId: { in: assessmentIds } },
    });
    const averages = await prisma.mark.groupBy({
      by: ["assessmentId"],
      where: { assessmentId: { in: assessmentIds } },
      _avg: { obtained: true },
      _count: { _all: true },
    });

    const mine = new Map(myMarks.map((m) => [m.assessmentId, m.obtained]));
    const avg = new Map(averages.map((a) => [a.assessmentId, a]));

    const courses = enrollments.map(({ course }) => ({
      code: course.code,
      name: course.name,
      assessments: assessments
        .filter((a) => a.courseId === course.id)
        .map((a) => ({
          name: a.name,
          maxMarks: a.maxMarks,
          obtained: mine.has(a.id) ? mine.get(a.id) : null,
          classAvg: avg.has(a.id) ? avg.get(a.id)._avg.obtained : null,
          classCount: avg.has(a.id) ? avg.get(a.id)._count._all : 0,
        })),
    }));

    res.json(computeResults(courses));
  } catch (e) { next(e); }
});

module.exports = router;
