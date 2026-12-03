// Authorization audit. Needs the demo data: run `npm run reset` once before `npm test`.
//
//  1. Coverage   : every route in the source code must be listed in tests/helpers/routeTable.js.
//  2. Matrix     : every route is called as anonymous, student, faculty and admin; the answer must match the table.
//  3. Isolation  : a student cannot reach another student's data by changing ids or parameters.
//  4. Ownership  : faculty cannot act on courses they do not teach.
//  5. Sessions and leaks: forged cookies fail, logout works, password hashes never appear in a response.
const request = require("supertest");
const app = require("../src/app");
const prisma = require("../src/db");
const { scanRoutes } = require("./helpers/routeScan");
const { ROUTES, ACTORS, expectedFor, diffRoutes } = require("./helpers/routeTable");

const agents = {};
let asha, ravi, faculty2, course2;
const stamp = Date.now();
const taskTitle = `audit task ${stamp}`;
const noticeTitle = `audit notice ${stamp}`;

const login = async (email) => {
  const agent = request.agent(app);
  await agent.post("/api/login").send({ email, password: "password123" }).expect(200);
  return agent;
};
const callAs = (actor, method, url, body) => {
  const who = actor === "anonymous" ? request(app) : agents[actor];
  const req = who[method.toLowerCase()](url);
  return method === "GET" || method === "DELETE" ? req : req.send(body || {});
};

beforeAll(async () => {
  agents.student = await login("asha@demo.edu");
  agents.faculty = await login("faculty@demo.edu");
  agents.admin = await login("admin@demo.edu");
  agents.ravi = await login("ravi@demo.edu");
  asha = (await agents.student.get("/api/me")).body;
  ravi = (await agents.ravi.get("/api/me")).body;

  // a second teacher with a course the demo faculty does NOT teach
  faculty2 = await prisma.user.create({
    data: { email: `teacher2-${stamp}@demo.edu`, name: "Other Teacher", role: "faculty", passwordHash: "not-a-real-hash" },
  });
  course2 = await prisma.course.create({ data: { code: `AUD${stamp}`, name: "Audit course", facultyId: faculty2.id } });
});

afterAll(async () => {
  await prisma.announcement.deleteMany({ where: { title: noticeTitle } });
  await prisma.task.deleteMany({ where: { title: taskTitle } });
  await prisma.course.deleteMany({ where: { id: course2.id } });
  await prisma.user.deleteMany({ where: { id: faculty2.id } });
  await prisma.$disconnect();
});

describe("1. coverage: no route is missing from the authorization table", () => {
  test("every route in src/ is listed, and every listed route exists", () => {
    const d = diffRoutes(scanRoutes());
    expect({ addThemToRouteTable: d.missingFromTable, removeThemFromRouteTable: d.notInCode })
      .toEqual({ addThemToRouteTable: [], removeThemFromRouteTable: [] });
  });
});

describe("2. matrix: every route, every role", () => {
  const cases = [];
  for (const route of ROUTES) {
    for (const actor of ACTORS) {
      const want = expectedFor(route, actor);
      if (want !== "skip") cases.push([`${route.method} ${route.url}`, actor, want, route]);
    }
  }
  test.each(cases)("%s as %s -> %s", async (_label, actor, want, route) => {
    const res = await callAs(actor, route.method, route.url, route.body);
    if (want === "401") expect(res.status).toBe(401);
    else if (want === "403") expect(res.status).toBe(403);
    else {
      expect([401, 403]).not.toContain(res.status);
      expect(res.status).toBeLessThan(500);
    }
  });

  test("an unknown URL is a plain 404 for everyone, logged in or not", async () => {
    await request(app).get("/api/does-not-exist").expect(404);
    await agents.student.get("/api/does-not-exist").expect(404);
  });
});

describe("3. isolation: Student A cannot reach Student B's data", () => {
  const getUrls = ["/api/me/attendance", "/api/me/results", "/api/me/calendar", "/api/me/tasks", "/api/me/announcements"];

  test.each(getUrls)("%s ignores a studentId/userId sent by the client", async (url) => {
    const plain = (await agents.student.get(url).expect(200)).body;
    const tampered = (await agents.student
      .get(`${url}?studentId=${ravi.id}&userId=${ravi.id}&id=${ravi.id}`).expect(200)).body;
    expect(tampered).toEqual(plain);
  });

  test("the two students really get different data (so the test above means something)", async () => {
    const a = (await agents.student.get("/api/me/results").expect(200)).body;
    const r = (await agents.ravi.get("/api/me/results").expect(200)).body;
    expect(a.courses[0].assessments.map((x) => x.obtained)).not.toEqual(r.courses[0].assessments.map((x) => x.obtained));
  });

  test("a task created for Asha stays Asha's, even if the body names Ravi", async () => {
    const due = new Date(Date.now() + 86400000).toISOString();
    const res = await agents.student.post("/api/me/tasks").send({ title: taskTitle, dueAt: due, userId: ravi.id, studentId: ravi.id }).expect(201);
    expect(res.body.userId).toBe(asha.id);

    const ravisTasks = (await agents.ravi.get("/api/me/tasks").expect(200)).body;
    expect(ravisTasks.find((t) => t.id === res.body.id)).toBeUndefined();

    await agents.ravi.patch(`/api/me/tasks/${res.body.id}/done`).send({ done: true }).expect(404);
    await agents.ravi.delete(`/api/me/tasks/${res.body.id}`).expect(404);

    const ashasTasks = (await agents.student.get("/api/me/tasks").expect(200)).body;
    const mine = ashasTasks.find((t) => t.id === res.body.id);
    expect(mine).toBeDefined();
    expect(mine.done).toBe(false);          // Ravi's attempt changed nothing
  });

  test("a faculty or admin login gets no student data at all", async () => {
    for (const actor of ["faculty", "admin"]) {
      for (const url of getUrls) await callAs(actor, "GET", url).then((r) => expect(r.status).toBe(403));
    }
  });
});

describe("4. ownership: faculty can only act on their own courses", () => {
  test("faculty cannot post a notice to a course they do not teach, admin can", async () => {
    const body = { title: noticeTitle, body: "audit", targetCourseId: course2.id };
    await agents.faculty.post("/api/announcements").send(body).expect(403);
    await agents.admin.post("/api/announcements").send(body).expect(201);
  });

  test("faculty cannot import data for a course they do not teach", async () => {
    const csv = Buffer.from(`rollNo,courseCode,date,present\n21CS001,${course2.code},2026-11-02,yes\n`);
    const res = await agents.faculty.post("/api/import/attendance").attach("file", csv, "a.csv").expect(422);
    expect(res.body.errors.some((e) => e.message.includes("do not teach"))).toBe(true);
  });

  test("a student cannot post notices or import, even with a valid body", async () => {
    await agents.student.post("/api/announcements").send({ title: "x", body: "y" }).expect(403);
    const csv = Buffer.from("rollNo,courseCode,date,present\n");
    await agents.student.post("/api/import/attendance").attach("file", csv, "a.csv").expect(403);
  });
});

describe("5. sessions and data leaks", () => {
  test("a forged session cookie is rejected", async () => {
    await request(app).get("/api/me").set("Cookie", "connect.sid=s%3Aforged.cookie").expect(401);
  });

  test("after logout the old session no longer works", async () => {
    const a = await login("asha@demo.edu");
    await a.get("/api/me").expect(200);
    await a.post("/api/logout").expect(200);
    await a.get("/api/me").expect(401);
  });

  test("login does not reveal whether the email exists", async () => {
    const noUser = await request(app).post("/api/login").send({ email: "nobody@demo.edu", password: "x" }).expect(401);
    const badPw = await request(app).post("/api/login").send({ email: "asha@demo.edu", password: "wrong" }).expect(401);
    expect(noUser.body).toEqual(badPw.body);
  });

  test("responses never contain password hashes", async () => {
    const urls = ["/api/me", "/api/me/announcements", "/api/me/results", "/api/me/tasks"];
    for (const url of urls) {
      const text = JSON.stringify((await agents.student.get(url).expect(200)).body);
      expect(text).not.toMatch(/passwordHash|\$2[aby]\$/);
    }
    const fac = JSON.stringify((await agents.faculty.get("/api/me").expect(200)).body);
    expect(fac).not.toMatch(/passwordHash|\$2[aby]\$/);
  });
});

describe("6. cookie flags, security headers and bad input", () => {
  test("session cookie is HttpOnly and SameSite=Lax; security headers are on", async () => {
    const res = await request(app).post("/api/login").send({ email: "asha@demo.edu", password: "password123" }).expect(200);
    const cookie = res.headers["set-cookie"].join(";");
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    const h = await request(app).get("/api/health");
    expect(h.headers["content-security-policy"]).toBeDefined();
    expect(h.headers["x-powered-by"]).toBeUndefined();
  });

  test("injection-style input, non-numeric ids and bad dates are rejected, not crashed on", async () => {
    const r = await request(app).post("/api/login").send({ email: "' OR 1=1 --", password: "x" });
    expect(r.status).toBe(400);
    await agents.student.patch("/api/me/tasks/abc/done").send({}).expect(400);
    await agents.student.get("/api/me/calendar?start=nonsense").expect(400);
    await agents.student.post("/api/me/tasks").send({ title: "x", dueAt: "not a date" }).expect(400);
  });
});
