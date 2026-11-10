// Database side of imports: parse the CSV, build lookups, validate (all rows), then write
// everything in ONE transaction. If any row is invalid, nothing is saved.
const { parse } = require("csv-parse/sync");
const prisma = require("../db");
const { VALIDATORS, REQUIRED, MAX_ROWS, missingColumns, capErrors } = require("./csvValidate");

function parseCsv(buffer) {
  if (!buffer || buffer.length === 0) return { error: "The file is empty" };
  let headers = [];
  try {
    const rows = parse(buffer, {
      columns: (h) => { headers = h.map((x) => String(x).trim().toLowerCase()); return headers; },
      skip_empty_lines: true, trim: true, bom: true,
    });
    return { headers, rows };
  } catch (e) {
    return { error: "Could not read the CSV: " + e.message };
  }
}

async function buildContext(type, rows, user) {
  const courseRows = await prisma.course.findMany();
  const courses = new Map(courseRows.map((c) => [c.code.toUpperCase(), c]));
  const ctx = {
    courses,
    isAdmin: user.role === "admin",
    canManage: (c) => user.role === "admin" || c.facultyId === user.id,
    students: new Map(), enrolled: new Set(), assessments: new Map(), existingEvents: new Set(),
  };

  if (type === "attendance" || type === "marks") {
    const rolls = [...new Set(rows.map((r) => String(r.rollno || "").trim()).filter(Boolean))];
    const students = await prisma.user.findMany({ where: { role: "student", rollNo: { in: rolls } } });
    students.forEach((s) => ctx.students.set(s.rollNo, s));
    const enr = await prisma.enrollment.findMany({ where: { studentId: { in: students.map((s) => s.id) } } });
    enr.forEach((e) => ctx.enrolled.add(`${e.studentId}:${e.courseId}`));
  }
  if (type === "marks") {
    const all = await prisma.assessment.findMany();
    all.forEach((a) => ctx.assessments.set(`${a.courseId}:${a.name.toLowerCase()}`, { id: a.id, maxMarks: a.maxMarks }));
  }
  if (type === "timetable") {
    const events = await prisma.timetableEvent.findMany({ select: { courseId: true, title: true, startsAt: true } });
    events.forEach((e) => ctx.existingEvents.add(`${e.courseId === null ? "null" : e.courseId}|${e.title}|${e.startsAt.toISOString()}`));
  }
  return ctx;
}

async function apply(type, records, ctx, user) {
  if (type === "attendance") {
    await prisma.$transaction(records.map((r) =>
      prisma.attendanceRecord.upsert({
        where: { studentId_courseId_onDate: { studentId: r.studentId, courseId: r.courseId, onDate: r.onDate } },
        update: { present: r.present },
        create: r,
      })));
  } else if (type === "marks") {
    const cache = new Map(ctx.assessments);
    await prisma.$transaction(async (tx) => {
      for (const r of records) {
        const key = `${r.courseId}:${r.assessmentName.toLowerCase()}`;
        let a = cache.get(key);
        if (!a) {
          const created = await tx.assessment.create({ data: { courseId: r.courseId, name: r.assessmentName, maxMarks: r.maxMarks } });
          a = { id: created.id, maxMarks: r.maxMarks };
          cache.set(key, a);
        }
        const where = { assessmentId_studentId: { assessmentId: a.id, studentId: r.studentId } };
        const old = await tx.mark.findUnique({ where });
        if (old && old.obtained !== r.obtained) {       // every changed mark is logged
          await tx.auditLog.create({ data: {
            actorId: user.id, action: "mark.update",
            detail: `student=${r.studentId} assessment=${a.id} old=${old.obtained} new=${r.obtained}`,
          } });
        }
        await tx.mark.upsert({ where, update: { obtained: r.obtained },
          create: { assessmentId: a.id, studentId: r.studentId, obtained: r.obtained } });
      }
    }, { timeout: 30000, maxWait: 5000 });
  } else if (type === "timetable") {
    if (records.length) await prisma.timetableEvent.createMany({ data: records });
  }
}

// rows: array of objects with lower-case keys. headers: the column names present.
async function runImport({ type, headers, rows, user, dryRun = false, action = "import" }) {
  const missing = missingColumns(type, headers);
  if (missing.length) {
    return { ok: false, errorCount: 1, errors: [{ row: 1, message: `Missing column(s): ${missing.join(", ")}` }] };
  }
  if (rows.length === 0) return { ok: false, errorCount: 1, errors: [{ row: null, message: "The file has no data rows" }] };
  if (rows.length > MAX_ROWS) {
    return { ok: false, errorCount: 1, errors: [{ row: null, message: `Too many rows (${rows.length}); the limit is ${MAX_ROWS}` }] };
  }

  const ctx = await buildContext(type, rows, user);
  const result = VALIDATORS[type](rows, ctx);
  if (result.errors.length) return { ok: false, ...capErrors(result.errors) };

  if (dryRun) return { ok: true, dryRun: true, rows: rows.length, wouldWrite: result.records.length, skipped: result.skipped };

  await apply(type, result.records, ctx, user);
  await prisma.auditLog.create({ data: {
    actorId: user.id, action: `${action}.${type}`,
    detail: `rows=${rows.length} written=${result.records.length} skipped=${result.skipped}`,
  } });
  return { ok: true, rows: rows.length, written: result.records.length, skipped: result.skipped };
}

module.exports = { parseCsv, runImport, REQUIRED };
