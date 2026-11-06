// Needs the demo data: run `npm run reset` once before `npm test`.
// These tests create their own records, so they can be re-run without resetting.
const request = require("supertest");
const app = require("../src/app");
const { announcementFilter } = require("../src/services/targeting");
const { mergeCalendar } = require("../src/services/calendar");

const login = async (email) => {
  const agent = request.agent(app);
  await agent.post("/api/login").send({ email, password: "password123" }).expect(200);
  return agent;
};

describe("targeting + calendar (pure functions)", () => {
  test("filter treats NULL as everyone and matches student fields", () => {
    const f = announcementFilter({ department: "CSE", year: 2, section: "A" }, [5]);
    expect(f.AND[0].OR).toEqual([{ targetDepartment: null }, { targetDepartment: "CSE" }]);
    expect(f.AND[3].OR[1]).toEqual({ targetCourseId: { in: [5] } });
  });

  test("calendar merge sorts events and tasks by time", () => {
    const out = mergeCalendar(
      [{ id: 1, kind: "exam", title: "E", startsAt: new Date("2026-11-10T10:00:00Z"), endsAt: null, course: { code: "X" } }],
      [{ id: 2, title: "T", dueAt: new Date("2026-11-09T10:00:00Z"), done: false }]
    );
    expect(out.map((i) => i.type)).toEqual(["task", "exam"]);
  });
});

describe("announcements: targeting and read tracking", () => {
  test("only matching students see a notice, and read state works", async () => {
    const faculty = await login("faculty@demo.edu");
    const title = "Test notice " + Date.now();
    const created = await faculty
      .post("/api/announcements")
      .send({ title, body: "Section A only", targetDepartment: "CSE", targetYear: 2, targetSection: "A" })
      .expect(201);
    const id = created.body.id;

    const asha = await login("asha@demo.edu");   // section A
    const ravi = await login("ravi@demo.edu");   // section B

    let list = (await asha.get("/api/me/announcements").expect(200)).body;
    const mine = list.announcements.find((a) => a.id === id);
    expect(mine.unread).toBe(true);

    const ravisList = (await ravi.get("/api/me/announcements").expect(200)).body;
    expect(ravisList.announcements.find((a) => a.id === id)).toBeUndefined();

    // Ravi cannot mark a notice he cannot see
    await ravi.post(`/api/me/announcements/${id}/read`).expect(404);

    await asha.post(`/api/me/announcements/${id}/read`).expect(200);
    list = (await asha.get("/api/me/announcements").expect(200)).body;
    expect(list.announcements.find((a) => a.id === id).unread).toBe(false);
  });

  test("students cannot post announcements", async () => {
    const asha = await login("asha@demo.edu");
    await asha.post("/api/announcements").send({ title: "x", body: "y" }).expect(403);
  });
});

describe("tasks and calendar", () => {
  test("a task appears in my calendar and nobody else can change it", async () => {
    const asha = await login("asha@demo.edu");
    const ravi = await login("ravi@demo.edu");
    const due = new Date(Date.now() + 2 * 86400000).toISOString();

    const t = await asha.post("/api/me/tasks").send({ title: "Lab record", dueAt: due }).expect(201);

    const cal = (await asha.get("/api/me/calendar").expect(200)).body;
    expect(cal.find((i) => i.type === "task" && i.id === t.body.id)).toBeDefined();

    const ravisCal = (await ravi.get("/api/me/calendar").expect(200)).body;
    expect(ravisCal.find((i) => i.type === "task" && i.id === t.body.id)).toBeUndefined();

    await ravi.patch(`/api/me/tasks/${t.body.id}/done`).expect(404);
    await ravi.delete(`/api/me/tasks/${t.body.id}`).expect(404);
    await asha.patch(`/api/me/tasks/${t.body.id}/done`).expect(200);
  });

  test("calendar includes my course exam", async () => {
    const asha = await login("asha@demo.edu");
    const cal = (await asha.get("/api/me/calendar").expect(200)).body;
    expect(cal.some((i) => i.type === "exam" && i.title === "Physics Internal 1")).toBe(true);
  });

  test("bad task input is rejected", async () => {
    const asha = await login("asha@demo.edu");
    await asha.post("/api/me/tasks").send({ title: "", dueAt: "not a date" }).expect(400);
  });
});
