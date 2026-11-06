const { attendanceSummary: s } = require("../src/services/attendance");

test("exactly at threshold is safe with 0 spare", () => {
  expect(s(15, 20)).toMatchObject({ status: "safe", canMiss: 0 });
});
test("can miss 4 more and still be at 75%", () => {
  expect(s(18, 20).canMiss).toBe(4); // 18/24 = 75%
});
test("short: must attend 20 in a row to recover", () => {
  expect(s(10, 20)).toMatchObject({ status: "short", mustAttend: 20 }); // 30/40
});
test("no data", () => {
  expect(s(0, 0).status).toBe("no_data");
});
