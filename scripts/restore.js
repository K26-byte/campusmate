// npm run restore -- backups/campusmate-YYYYMMDD-HHMMSS.db
// Replaces the current database with a backup. STOP THE SERVER FIRST.
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { PrismaClient } = require("@prisma/client");
const { resolveDbPath, backupDir, stamp } = require("./dbpath");

const args = process.argv.slice(2);
const yes = args.includes("--yes");
const file = args.find((a) => !a.startsWith("--"));

function listBackups() {
  const dir = backupDir();
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /\.db$/.test(f)).sort().reverse().map((f) => path.join(dir, f));
}

function ask(q) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((res) => rl.question(q, (a) => { rl.close(); res(a); }));
}

async function main() {
  if (!file) {
    const list = listBackups();
    console.log('Usage: npm run restore -- <backup file>\n');
    console.log(list.length ? "Available backups (newest first):\n  " + list.join("\n  ") : "No backups found. Run npm run backup first.");
    return;
  }
  const backup = path.resolve(file);
  if (!fs.existsSync(backup)) throw new Error(`Backup file not found: ${backup}`);
  const target = resolveDbPath();

  if (!yes) {
    console.log(`This will REPLACE the current database:\n  ${target}\nwith:\n  ${backup}`);
    const answer = await ask('Make sure the server is stopped. Type YES to continue: ');
    if (answer.trim() !== "YES") { console.log("Cancelled. Nothing was changed."); return; }
  }

  if (fs.existsSync(target)) {            // safety copy of what is there now
    fs.mkdirSync(backupDir(), { recursive: true });
    const safety = path.join(backupDir(), `pre-restore-${stamp()}.db`);
    fs.copyFileSync(target, safety);
    console.log(`Saved the current database as ${safety}`);
  }
  try {
    fs.copyFileSync(backup, target);
  } catch (e) {
    throw new Error(`Could not overwrite the database (${e.code}). Is the server still running? Stop it and try again.`);
  }
  for (const ext of ["-wal", "-shm", "-journal"]) fs.rmSync(target + ext, { force: true });

  const db = new PrismaClient({ datasourceUrl: "file:" + target.replace(/\\/g, "/") });
  try {
    const r = await db.$queryRawUnsafe("PRAGMA integrity_check");
    if (!(r.length === 1 && r[0].integrity_check === "ok")) throw new Error("Integrity check failed after restore");
    console.log(`Restore verified: integrity ok, ${await db.user.count()} users.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => { console.error("Restore FAILED:", e.message); process.exit(1); });
