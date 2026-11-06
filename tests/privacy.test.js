// Needs the demo data: run `npm run reset` once before `npm test`.
const request = require("supertest");
const app = require("../src/app");

const login = async (email) => {
  const agent = request.agent(app);
  await agent.post("/api/login").send({ email, password: "password123" }).expect(200);
  return agent;
};

test("not logged in -> 401", async () => {
  await request(app).get("/api/me/attendance").expect(401);
});

test("wrong password -> 401", async () => {
  await request(app).post("/api/login").send({ email: "asha@demo.edu", password: "nope" }).expect(401);
});

test("student sees only their own attendance", async () => {
  const asha = await login("asha@demo.edu");
  const res = await asha.get("/api/me/attendance").expect(200);
  const physics = res.body.find((c) => c.course === "PHY101");
  expect(physics).toMatchObject({ attended: 15, total: 20 });   // Asha's numbers, not Ravi's (10/20)
});

test("student cannot use admin routes", async () => {
  const asha = await login("asha@demo.edu");
  await asha.get("/api/admin/ping").expect(403);
});

test("admin can use admin routes but is not a student", async () => {
  const admin = await login("admin@demo.edu");
  await admin.get("/api/admin/ping").expect(200);
  await admin.get("/api/me/attendance").expect(403);
});
