// Needs the demo data: run `npm run reset` once before `npm test`.
// These tests make their own temporary courses and delete them afterwards, so the seeded
// attendance and results numbers used by other tests are never touched.
const request = require("supertest");
const app = require("../src/app");
const prisma = require("../src/db");

const login = async (email) => {
  const agent = request.agent(app);
  await agent.post("/api/login").send({ email, password: "password123" }).expect(200);
  return agent;
};
const csv = (text) => Buffer.from(text.trim() + "\n");

let faculty, admin, code, otherCode, course, otherCourse, asha, ravi;

beforeAll(async () => {
  const fac = await prisma.user.findUnique({ where: { email: "faculty@demo.edu" } });
  asha = await prisma.user.findUnique({ where: { email: "asha@demo.edu" } });
  ravi = await prisma.user.findUnique({ where: { email: "ravi@demo.edu" } });
  code = "TST" + Date.now();
  otherCode = "OTH" + Date.now();
  course = await prisma.course.create({ data: { code, name: "Temp", facultyId: fac.id } });
  otherCourse = await prisma.course.create({ data: { code: otherCode, name: "Not mine" } });   // no teacher
  for (const c of [course, otherCourse]) {
    for (const s of [asha, ravi]) await prisma.enrollment.create({ data: { studentId: s.id, courseId: c.id } });
  }
  faculty = await login("faculty@demo.edu");
  admin = await login("admin@demo.edu");
});

afterAll(async () => {
  await prisma.course.deleteMany({ where: { id: { in: [course.id, otherCourse.id] } } });  // cascades
  await prisma.$disconnect();
});

const upload = (agent, type, text, query = "", name = "data.csv") =>
  agent.post(`/api/import/${type}${query}`).attach("file", csv(text), name);

test("login and role are required", async () => {
  await request(app).post("/api/import/attendance").expect(401);
  const asha2 = await login("asha@demo.edu");
  await asha2.post("/api/import/attendance").expect(403);
  await asha2.get("/api/import/attendance/template").expect(403);
});

test("template download has the header row", async () => {
  const res = await faculty.get("/api/import/attendance/template").expect(200);
  expect(res.text.split("\n")[0]).toBe("rollNo,courseCode,date,present");
  await faculty.get("/api/import/nonsense/template").expect(404);
});

test("good attendance file is saved, and re-importing updates instead of duplicating", async () => {
  const body = `rollNo,courseCode,date,present
21CS001,${code},2026-11-02,yes
21CS001,${code},2026-11-03,no
21CS002,${code},2026-11-02,yes`;
  const res = await upload(faculty, "attendance", body).expect(200);
  expect(res.body).toMatchObject({ ok: true, rows: 3, written: 3 });
  expect(await prisma.attendanceRecord.count({ where: { courseId: course.id } })).toBe(3);

  await upload(faculty, "attendance", body.replace("2026-11-03,no", "2026-11-03,yes")).expect(200);
  expect(await prisma.attendanceRecord.count({ where: { courseId: course.id } })).toBe(3);
  const rec = await prisma.attendanceRecord.findFirst({ where: { courseId: course.id, studentId: asha.id, present: false } });
  expect(rec).toBeNull();
  expect(await prisma.auditLog.findFirst({ where: { action: "import.attendance" } })).not.toBeNull();
});

test("a bad file saves NOTHING and lists every error by row", async () => {
  const before = await prisma.attendanceRecord.count({ where: { courseId: course.id } });
  const res = await upload(faculty, "attendance", `rollNo,courseCode,date,present
21CS001,${code},2026-11-20,yes
99XX999,${code},2026-11-20,yes
21CS002,${code},2026-13-45,yes
21CS002,${code},2026-11-20,maybe`).expect(422);
  expect(res.body.ok).toBe(false);
  expect(res.body.errors.map((e) => e.row)).toEqual([3, 4, 5]);
  expect(await prisma.attendanceRecord.count({ where: { courseId: course.id } })).toBe(before);   // row 2 was valid but is not saved
});

test("dry run validates without saving", async () => {
  const before = await prisma.attendanceRecord.count({ where: { courseId: course.id } });
  const res = await upload(faculty, "attendance", `rollNo,courseCode,date,present
21CS001,${code},2026-11-25,yes`, "?dryRun=true").expect(200);
  expect(res.body).toMatchObject({ ok: true, dryRun: true, wouldWrite: 1 });
  expect(await prisma.attendanceRecord.count({ where: { courseId: course.id } })).toBe(before);
});

test("missing column, wrong extension, empty file", async () => {
  const miss = await upload(faculty, "attendance", "rollNo,date\n21CS001,2026-11-02").expect(422);
  expect(miss.body.errors[0].message).toContain("courseCode");
  expect(miss.body.errors[0].message).toContain("present");
  await upload(faculty, "attendance", "x", "", "data.txt").expect(400);
  await faculty.post("/api/import/attendance").attach("file", Buffer.from(""), "empty.csv").expect(422);
});

test("faculty cannot import for a course they do not teach, admin can", async () => {
  const body = `rollNo,courseCode,date,present
21CS001,${otherCode},2026-11-02,yes`;
  const res = await upload(faculty, "attendance", body).expect(422);
  expect(res.body.errors[0].message).toContain("do not teach");
  await upload(admin, "attendance", body).expect(200);
});

test("marks import: creates the assessment, rejects bad values, logs changes", async () => {
  const bad = await upload(faculty, "marks", `rollNo,courseCode,assessmentName,maxMarks,obtained
21CS001,${code},Quiz 1,20,25`).expect(422);
  expect(bad.body.errors[0].message).toContain("more than maxMarks");

  await upload(faculty, "marks", `rollNo,courseCode,assessmentName,maxMarks,obtained
21CS001,${code},Quiz 1,20,15
21CS002,${code},Quiz 1,20,12`).expect(200);
  const a = await prisma.assessment.findFirst({ where: { courseId: course.id, name: "Quiz 1" } });
  expect(a.maxMarks).toBe(20);
  expect(await prisma.mark.count({ where: { assessmentId: a.id } })).toBe(2);

  await upload(faculty, "marks", `rollNo,courseCode,assessmentName,maxMarks,obtained
21CS001,${code},Quiz 1,20,18`).expect(200);
  const m = await prisma.mark.findFirst({ where: { assessmentId: a.id, studentId: asha.id } });
  expect(m.obtained).toBe(18);
  expect(await prisma.auditLog.findFirst({ where: { action: "mark.update", detail: { contains: "old=15 new=18" } } })).not.toBeNull();

  const mismatch = await upload(faculty, "marks", `rollNo,courseCode,assessmentName,maxMarks,obtained
21CS001,${code},Quiz 1,25,10`).expect(422);
  expect(mismatch.body.errors[0].message).toContain("already exists");
});

test("timetable import expands weekly classes and skips repeats on re-import", async () => {
  const body = `courseCode,kind,title,startsAt,endsAt,location,repeatWeeks
${code},class,Temp Lecture,2026-11-12T09:30,2026-11-12T10:30,Room 1,2`;
  const first = await upload(faculty, "timetable", body).expect(200);
  expect(first.body).toMatchObject({ written: 3, skipped: 0 });
  const again = await upload(faculty, "timetable", body).expect(200);
  expect(again.body).toMatchObject({ written: 0, skipped: 3 });
  expect(await prisma.timetableEvent.count({ where: { courseId: course.id } })).toBe(3);

  const campus = `courseCode,kind,title,startsAt
,event,Tech Fest,2026-11-30T10:00`;
  await upload(faculty, "timetable", campus).expect(422);
});

test("single-record form entry uses the same rules", async () => {
  const ok = await faculty.post("/api/entry/attendance")
    .send({ rollNo: "21CS002", courseCode: code, date: "2026-11-09", present: "yes" }).expect(201);
  expect(ok.body).toMatchObject({ ok: true, written: 1 });
  const bad = await faculty.post("/api/entry/attendance")
    .send({ rollNo: "21CS002", courseCode: code, date: "bad", present: "yes" }).expect(422);
  expect(bad.body.errors[0].row).toBe(2);
});
