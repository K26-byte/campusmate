const request = require("supertest");
const app = require("../src/app");
const { computeResults, RULES } = require("../src/services/results");

const login = async (email) => {
  const agent = request.agent(app);
  await agent.post("/api/login").send({ email, password: "password123" }).expect(200);
  return agent;
};

// Hand-checked cases (same numbers as the demo seed data)
describe("result rules (pure)", () => {
  const physics = (obt1, obt2) => ({
    code: "PHY101", name: "Physics",
    assessments: [
      { name: "Internal 1", maxMarks: 30, obtained: obt1, classAvg: 21, classCount: 2 },
      { name: "Internal 2", maxMarks: 30, obtained: obt2, classAvg: 21, classCount: 2 },
    ],
  });

  test("Asha physics: 80% -> 90% improves by 10, 20 above class avg 70%, overall 85%", () => {
    const c = computeResults([physics(24, 27)]).courses[0];
    expect(c.overallPercent).toBe(85);
    expect(c.assessments.map((a) => a.percent)).toEqual([80, 90]);
    expect(c.assessments[1].classAveragePercent).toBe(70);
    expect(c.insights.map((i) => i.rule)).toEqual(["R1", "R2"]);
    expect(c.insights[0].level).toBe("good");
    expect(c.insights[1].level).toBe("good");
  });

  test("Ravi physics: 60% -> 50% drops by 10, 20 below class avg", () => {
    const c = computeResults([physics(18, 15)]).courses[0];
    expect(c.overallPercent).toBe(55);
    expect(c.insights.map((i) => [i.rule, i.level])).toEqual([["R1", "warn"], ["R2", "warn"]]);
  });

  test("a change smaller than the threshold gives no trend insight", () => {
    const c = computeResults([physics(24, 26)]).courses[0]; // 80 -> 86.7
    expect(c.insights.find((i) => i.rule === "R1")).toBeUndefined();
  });

  test("overall below pass line triggers R3, exactly at the line does not", () => {
    const low = computeResults([{ code: "X", name: "X", assessments: [{ name: "T", maxMarks: 50, obtained: 19, classAvg: null, classCount: 0 }] }]);
    expect(low.courses[0].insights.map((i) => i.rule)).toEqual(["R3"]);   // 38%
    const at = computeResults([{ code: "X", name: "X", assessments: [{ name: "T", maxMarks: 50, obtained: 20, classAvg: null, classCount: 0 }] }]);
    expect(at.courses[0].insights).toEqual([]);                           // 40% is not below 40
  });

  test("class average is hidden when too few students have marks", () => {
    const c = computeResults([{ code: "X", name: "X", assessments: [{ name: "T", maxMarks: 30, obtained: 20, classAvg: 20, classCount: RULES.MIN_CLASS_SIZE - 1 }] }]).courses[0];
    expect(c.assessments[0].classAveragePercent).toBeNull();
  });

  test("R4 names strongest and weakest course when the gap is big enough", () => {
    const r = computeResults([
      physics(24, 27),
      { code: "CS201", name: "DBMS", assessments: [{ name: "Internal 1", maxMarks: 50, obtained: 19, classAvg: 29.5, classCount: 2 }] },
    ]);
    expect(r.insights).toHaveLength(1);
    expect(r.insights[0].text).toContain("Physics (85%)");
    expect(r.insights[0].text).toContain("DBMS (38%)");
  });

  test("assessments without a mark are skipped", () => {
    const c = computeResults([{ code: "X", name: "X", assessments: [{ name: "T", maxMarks: 30, obtained: null, classAvg: null, classCount: 0 }] }]).courses[0];
    expect(c.overallPercent).toBeNull();
    expect(c.assessments).toEqual([]);
  });
});

// Needs the updated demo data: run `npm run reset` first.
describe("GET /api/me/results", () => {
  test("requires login", async () => {
    await request(app).get("/api/me/results").expect(401);
  });

  test("Asha gets only her own marks", async () => {
    const asha = await login("asha@demo.edu");
    const body = (await asha.get("/api/me/results").expect(200)).body;
    const phy = body.courses.find((c) => c.course === "PHY101");
    const dbms = body.courses.find((c) => c.course === "CS201");
    expect(phy.assessments.map((a) => a.obtained)).toEqual([24, 27]);   // Ravi's would be 18, 15
    expect(phy.overallPercent).toBe(85);
    expect(dbms.assessments.map((a) => a.obtained)).toEqual([19]);      // Ravi's would be 40
    expect(dbms.insights.map((i) => i.rule)).toEqual(["R2", "R3"]);
    expect(body.insights[0].rule).toBe("R4");
  });

  test("Ravi gets his own numbers", async () => {
    const ravi = await login("ravi@demo.edu");
    const body = (await ravi.get("/api/me/results").expect(200)).body;
    const phy = body.courses.find((c) => c.course === "PHY101");
    expect(phy.assessments.map((a) => a.obtained)).toEqual([18, 15]);
    expect(phy.overallPercent).toBe(55);
  });

  test("faculty and admin are not students", async () => {
    for (const email of ["faculty@demo.edu", "admin@demo.edu"]) {
      const a = await login(email);
      await a.get("/api/me/results").expect(403);
    }
  });
});
