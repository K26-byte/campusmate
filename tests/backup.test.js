// Needs the demo database: run `npm run reset` once before `npm test`.
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { resolveDbPath } = require("../scripts/dbpath");

const root = path.resolve(__dirname, "..");

describe("database path", () => {
  test("relative path is resolved against the prisma folder", () => {
    expect(resolveDbPath("file:./dev.db")).toBe(path.join(root, "prisma", "dev.db"));
  });
  test("query strings are ignored and absolute paths are kept", () => {
    const abs = path.join(os.tmpdir(), "x.db");
    expect(resolveDbPath("file:" + abs + "?connection_limit=1")).toBe(abs);
  });
  test("a non-sqlite URL is rejected", () => {
    expect(() => resolveDbPath("postgresql://x")).toThrow();
    expect(() => resolveDbPath("")).toThrow();
  });
});

test("npm run backup makes a verified copy", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cm-backup-"));
  try {
    const r = spawnSync(process.execPath, ["scripts/backup.js"], {
      cwd: root, env: { ...process.env, BACKUP_DIR: dir }, encoding: "utf8",
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Backup verified");
    expect(r.stdout).toContain("integrity ok");
    const files = fs.readdirSync(dir);
    expect(files).toHaveLength(1);
    expect(fs.statSync(path.join(dir, files[0])).size).toBeGreaterThan(0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
