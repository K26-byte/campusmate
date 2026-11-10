// Pure validation for imports: no database and no file reading in here, so every rule
// can be unit-tested. Rows arrive as objects with LOWER-CASE keys (rollno, coursecode, ...).
// Row numbers in errors match the spreadsheet: row 1 is the header, the first data row is 2.
const MAX_ROWS = 2000;

const REQUIRED = {
  attendance: ["rollno", "coursecode", "date", "present"],
  marks: ["rollno", "coursecode", "assessmentname", "maxmarks", "obtained"],
  timetable: ["coursecode", "kind", "title", "startsat"],
};
const DISPLAY = {
  rollno: "rollNo", coursecode: "courseCode", date: "date", present: "present",
  assessmentname: "assessmentName", maxmarks: "maxMarks", obtained: "obtained",
  kind: "kind", title: "title", startsat: "startsAt",
};
const TEMPLATES = {
  attendance: "rollNo,courseCode,date,present\n21CS001,PHY101,2026-11-10,yes\n",
  marks: "rollNo,courseCode,assessmentName,maxMarks,obtained\n21CS001,PHY101,Internal 3,30,26\n",
  timetable: "courseCode,kind,title,startsAt,endsAt,location,repeatWeeks\nPHY101,class,Physics Lecture,2026-11-12T09:30,2026-11-12T10:30,Room 204,3\n",
};
const KINDS = ["class", "exam", "deadline", "event"];

const norm = (v) => String(v === undefined || v === null ? "" : v).trim();

function missingColumns(type, headers) {
  const have = new Set(headers);
  return REQUIRED[type].filter((c) => !have.has(c)).map((c) => DISPLAY[c]);
}

function parseBoolean(s) {
  const v = s.toLowerCase();
  if (["yes", "y", "true", "1", "present", "p"].includes(v)) return true;
  if (["no", "n", "false", "0", "absent", "a"].includes(v)) return false;
  return null;
}

function parseDateOnly(s) {            // YYYY-MM-DD, stored as UTC midnight
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

function parseDateTime(s) {            // YYYY-MM-DDTHH:mm (or with a space), server local time
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/.exec(s);
  if (!m) return null;
  const [y, mo, d, h, mi] = [+m[1], +m[2], +m[3], +m[4], +m[5]];
  const dt = new Date(y, mo - 1, d, h, mi);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d || dt.getHours() !== h || dt.getMinutes() !== mi) return null;
  return dt;
}

function parseNumber(s) {
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// Shared lookups. Adds an error and returns null when the lookup fails.
function lookupStudent(roll, ctx, err) {
  if (!roll) { err("rollNo is empty"); return null; }
  const s = ctx.students.get(roll);
  if (!s) { err(`Unknown student rollNo "${roll}"`); return null; }
  return s;
}
function lookupCourse(code, ctx, err) {
  if (!code) { err("courseCode is empty"); return null; }
  const c = ctx.courses.get(code.toUpperCase());
  if (!c) { err(`Unknown courseCode "${code}"`); return null; }
  if (!ctx.canManage(c)) { err(`You do not teach ${c.code}`); return null; }
  return c;
}

function validateAttendance(rows, ctx) {
  const errors = [], records = [], seen = new Map();
  rows.forEach((r, i) => {
    const row = i + 2;
    const before = errors.length;
    const err = (message) => errors.push({ row, message });

    const student = lookupStudent(norm(r.rollno), ctx, err);
    const course = lookupCourse(norm(r.coursecode), ctx, err);
    if (student && course && !ctx.enrolled.has(`${student.id}:${course.id}`)) {
      err(`${norm(r.rollno)} is not enrolled in ${course.code}`);
    }
    const dateS = norm(r.date);
    const date = parseDateOnly(dateS);
    if (!date) err(`Invalid date "${dateS}" (use YYYY-MM-DD)`);
    const presS = norm(r.present);
    const present = parseBoolean(presS);
    if (present === null) err(`Invalid present value "${presS}" (use yes/no)`);

    if (errors.length === before) {
      const key = `${student.id}|${course.id}|${dateS}`;
      if (seen.has(key)) return err(`Duplicate of row ${seen.get(key)} (same student, course and date)`);
      seen.set(key, row);
      records.push({ studentId: student.id, courseId: course.id, onDate: date, present });
    }
  });
  return { errors, records, skipped: 0 };
}

function validateMarks(rows, ctx) {
  const errors = [], records = [], seen = new Map(), maxByAssessment = new Map();
  rows.forEach((r, i) => {
    const row = i + 2;
    const before = errors.length;
    const err = (message) => errors.push({ row, message });

    const student = lookupStudent(norm(r.rollno), ctx, err);
    const course = lookupCourse(norm(r.coursecode), ctx, err);
    if (student && course && !ctx.enrolled.has(`${student.id}:${course.id}`)) {
      err(`${norm(r.rollno)} is not enrolled in ${course.code}`);
    }
    const name = norm(r.assessmentname);
    if (!name) err("assessmentName is empty");
    else if (name.length > 60) err("assessmentName is longer than 60 characters");

    const max = parseNumber(norm(r.maxmarks));
    if (max === null || max <= 0) err(`maxMarks must be a number above 0 (got "${norm(r.maxmarks)}")`);
    const obt = parseNumber(norm(r.obtained));
    if (obt === null || obt < 0) err(`obtained must be a number of 0 or more (got "${norm(r.obtained)}")`);
    else if (max !== null && max > 0 && obt > max) err(`obtained (${obt}) is more than maxMarks (${max})`);

    if (course && name && max !== null && max > 0) {
      const key = `${course.id}:${name.toLowerCase()}`;
      const existing = ctx.assessments.get(key);
      if (existing && existing.maxMarks !== max) {
        err(`${name} already exists for ${course.code} with maxMarks ${existing.maxMarks}, not ${max}`);
      }
      const inFile = maxByAssessment.get(key);
      if (inFile && inFile.max !== max) {
        err(`maxMarks for ${name} differs from row ${inFile.row} (${inFile.max})`);
      } else if (!inFile) {
        maxByAssessment.set(key, { max, row });
      }
    }

    if (errors.length === before) {
      const key = `${student.id}|${course.id}|${name.toLowerCase()}`;
      if (seen.has(key)) return err(`Duplicate of row ${seen.get(key)} (same student and assessment)`);
      seen.set(key, row);
      records.push({ studentId: student.id, courseId: course.id, assessmentName: name, maxMarks: max, obtained: obt });
    }
  });
  return { errors, records, skipped: 0 };
}

function validateTimetable(rows, ctx) {
  const errors = [], records = [], seenKeys = new Set();
  let skipped = 0;
  rows.forEach((r, i) => {
    const row = i + 2;
    const before = errors.length;
    const err = (message) => errors.push({ row, message });

    const kind = norm(r.kind).toLowerCase();
    if (!KINDS.includes(kind)) err(`kind must be one of ${KINDS.join(", ")} (got "${norm(r.kind)}")`);

    const code = norm(r.coursecode);
    let course = null;
    if (!code) {
      if (kind !== "event") err("courseCode is required (only kind \"event\" may be campus-wide)");
      else if (!ctx.isAdmin) err("Only an admin can add campus-wide events (empty courseCode)");
    } else {
      course = lookupCourse(code, ctx, err);
    }

    const title = norm(r.title);
    if (!title) err("title is empty");
    else if (title.length > 120) err("title is longer than 120 characters");

    const startS = norm(r.startsat);
    const start = parseDateTime(startS);
    if (!start) err(`Invalid startsAt "${startS}" (use YYYY-MM-DDTHH:mm)`);

    let end = null;
    const endS = norm(r.endsat);
    if (endS) {
      end = parseDateTime(endS);
      if (!end) err(`Invalid endsAt "${endS}" (use YYYY-MM-DDTHH:mm)`);
      else if (start && end <= start) err("endsAt must be after startsAt");
    }

    const location = norm(r.location);
    if (location.length > 60) err("location is longer than 60 characters");

    let repeat = 0;
    const repS = norm(r.repeatweeks);
    if (repS) {
      const n = parseNumber(repS);
      if (n === null || !Number.isInteger(n) || n < 0 || n > 20) err(`repeatWeeks must be a whole number from 0 to 20 (got "${repS}")`);
      else repeat = n;
    }

    if (errors.length === before) {
      for (let w = 0; w <= repeat; w++) {
        const s = new Date(start); s.setDate(s.getDate() + 7 * w);
        const e = end ? new Date(end) : null; if (e) e.setDate(e.getDate() + 7 * w);
        const key = `${course ? course.id : "null"}|${title}|${s.toISOString()}`;
        if (ctx.existingEvents.has(key) || seenKeys.has(key)) { skipped++; continue; }
        seenKeys.add(key);
        records.push({ kind, title, courseId: course ? course.id : null, startsAt: s, endsAt: e, location: location || null });
      }
      if (records.length > MAX_ROWS) err(`This file expands to more than ${MAX_ROWS} events`);
    }
  });
  return { errors, records, skipped };
}

const VALIDATORS = { attendance: validateAttendance, marks: validateMarks, timetable: validateTimetable };

function capErrors(errors, max = 50) {
  return { errors: errors.slice(0, max), errorCount: errors.length };
}

module.exports = {
  MAX_ROWS, REQUIRED, TEMPLATES, VALIDATORS, missingColumns, capErrors,
  parseBoolean, parseDateOnly, parseDateTime, parseNumber,
  validateAttendance, validateMarks, validateTimetable,
};
