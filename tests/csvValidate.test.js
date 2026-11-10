// Pure rule tests: no database needed.
const v = require("../src/services/csvValidate");

const ctx = (over = {}) => ({
  students: new Map([["21CS001", { id: 1 }], ["21CS002", { id: 2 }]]),
  courses: new Map([["PHY101", { id: 10, code: "PHY101", facultyId: 7 }], ["CS201", { id: 11, code: "CS201", facultyId: 8 }]]),
  isAdmin: false,
  canManage: (c) => c.facultyId === 7,
  enrolled: new Set(["1:10", "2:10", "1:11"]),
  assessments: new Map(),
  existingEvents: new Set(),
  ...over,
});

describe("parsers", () => {
  test("dates", () => {
    expect(v.parseDateOnly("2026-11-10").toISOString()).toBe("2026-11-10T00:00:00.000Z");
    expect(v.parseDateOnly("2026-02-31")).toBeNull();
    expect(v.parseDateOnly("10/11/2026")).toBeNull();
    expect(v.parseDateTime("2026-11-12T09:30")).not.toBeNull();
    expect(v.parseDateTime("2026-11-12T25:30")).toBeNull();
  });
  test("booleans and numbers", () => {
    expect(v.parseBoolean("Yes")).toBe(true);
    expect(v.parseBoolean("A")).toBe(false);
    expect(v.parseBoolean("maybe")).toBeNull();
    expect(v.parseNumber("")).toBeNull();
    expect(v.parseNumber("12.5")).toBe(12.5);
    expect(v.parseNumber("abc")).toBeNull();
  });
  test("missing columns are reported by display name", () => {
    expect(v.missingColumns("attendance", ["rollno", "date"])).toEqual(["courseCode", "present"]);
  });
});

describe("attendance rows", () => {
  const row = (o = {}) => ({ rollno: "21CS001", coursecode: "PHY101", date: "2026-11-10", present: "yes", ...o });

  test("valid rows become records", () => {
    const r = v.validateAttendance([row(), row({ rollno: "21CS002", present: "no" })], ctx());
    expect(r.errors).toEqual([]);
    expect(r.records).toHaveLength(2);
    expect(r.records[1]).toMatchObject({ studentId: 2, courseId: 10, present: false });
  });

  test("every problem is reported with its spreadsheet row number", () => {
    const r = v.validateAttendance([
      row(),                                  // row 2 fine
      row({ rollno: "NOPE" }),                // row 3
      row({ date: "2026-13-45" }),            // row 4
      row({ present: "maybe" }),              // row 5
      row({ coursecode: "CS201" }),           // row 6: not taught by this faculty
      row({ rollno: "21CS002", coursecode: "PHY101", date: "2026-11-11" }),  // row 7 fine
      row({ rollno: "21CS002" }),             // row 8: 21CS002 not enrolled? (enrolled in PHY101, so fine)
    ], ctx());
    expect(r.errors.map((e) => e.row)).toEqual([3, 4, 5, 6]);
    expect(r.errors[3].message).toContain("do not teach");
  });

  test("duplicate student+course+date in one file is an error", () => {
    const r = v.validateAttendance([row(), row()], ctx());
    expect(r.errors).toEqual([{ row: 3, message: "Duplicate of row 2 (same student, course and date)" }]);
  });

  test("student must be enrolled in the course", () => {
    const c = ctx({ canManage: () => true });
    const r = v.validateAttendance([row({ rollno: "21CS002", coursecode: "CS201" })], c);
    expect(r.errors[0].message).toContain("not enrolled");
  });
});

describe("marks rows", () => {
  const row = (o = {}) => ({ rollno: "21CS001", coursecode: "PHY101", assessmentname: "Internal 3", maxmarks: "30", obtained: "26", ...o });

  test("valid", () => {
    expect(v.validateMarks([row()], ctx()).records[0]).toMatchObject({ obtained: 26, maxMarks: 30, assessmentName: "Internal 3" });
  });
  test("obtained above max, negative, and non-numeric", () => {
    const r = v.validateMarks([row({ obtained: "31" }), row({ obtained: "-1" }), row({ obtained: "x" })], ctx());
    expect(r.errors.map((e) => e.row)).toEqual([2, 3, 4]);
    expect(r.errors[0].message).toContain("more than maxMarks");
  });
  test("maxMarks must match an existing assessment and match across the file", () => {
    const c = ctx({ assessments: new Map([["10:internal 3", { id: 5, maxMarks: 25 }]]) });
    expect(v.validateMarks([row()], c).errors[0].message).toContain("already exists");
    const r = v.validateMarks([row({ rollno: "21CS001" }), row({ rollno: "21CS002", maxmarks: "40" })], ctx());
    expect(r.errors[0].row).toBe(3);
  });
});

describe("timetable rows", () => {
  const row = (o = {}) => ({ coursecode: "PHY101", kind: "class", title: "Lecture", startsat: "2026-11-12T09:30", endsat: "2026-11-12T10:30", location: "R1", repeatweeks: "", ...o });

  test("repeatWeeks 3 gives 4 weekly events, 7 days apart", () => {
    const r = v.validateTimetable([row({ repeatweeks: "3" })], ctx());
    expect(r.errors).toEqual([]);
    expect(r.records).toHaveLength(4);
    const days = (a, b) => Math.round((b - a) / 86400000);
    expect(days(r.records[0].startsAt, r.records[1].startsAt)).toBe(7);
    expect(days(r.records[0].endsAt, r.records[3].endsAt)).toBe(21);
  });
  test("already-existing events are skipped, not duplicated", () => {
    const first = v.validateTimetable([row({ repeatweeks: "1" })], ctx()).records;
    const existing = new Set(first.map((e) => `10|${e.title}|${e.startsAt.toISOString()}`));
    const r = v.validateTimetable([row({ repeatweeks: "1" })], ctx({ existingEvents: existing }));
    expect(r.records).toHaveLength(0);
    expect(r.skipped).toBe(2);
  });
  test("bad kind, end before start, repeat out of range", () => {
    const r = v.validateTimetable([
      row({ kind: "party" }),
      row({ endsat: "2026-11-12T08:00" }),
      row({ repeatweeks: "50" }),
    ], ctx());
    expect(r.errors.map((e) => e.row)).toEqual([2, 3, 4]);
  });
  test("campus-wide events: admin only, kind event only", () => {
    const campus = row({ coursecode: "", kind: "event", title: "Tech Fest" });
    expect(v.validateTimetable([campus], ctx()).errors[0].message).toContain("admin");
    const ok = v.validateTimetable([campus], ctx({ isAdmin: true }));
    expect(ok.errors).toEqual([]);
    expect(ok.records[0].courseId).toBeNull();
    expect(v.validateTimetable([row({ coursecode: "", kind: "class" })], ctx({ isAdmin: true })).errors).toHaveLength(1);
  });
});
