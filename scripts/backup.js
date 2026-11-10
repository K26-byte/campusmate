// npm run backup  ->  consistent snapshot of the database, then checks the copy is healthy.
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { PrismaClient } = require("@prisma/client");
const { resolveDbPath, backupDir, stamp } = require("./dbpath");

const KEEP = 20; // newest backups to keep

async function main() {
  const src = resolveDbPath();
  if (!fs.existsSync(src)) throw new Error(`Database not found at ${src}. Run "npm run reset" first.`);

  const dir = backupDir();
  fs.mkdirSync(dir, { recursive: true });
  let dest = path.join(dir, `campusmate-${stamp()}.db`);
  for (let n = 2; fs.existsSync(dest); n++) dest = path.join(dir, `campusmate-${stamp()}-${n}.db`);

  // VACUUM INTO writes a clean, consistent copy even while the server is running.
  const live = new PrismaClient();
  try {
    await live.$executeRawUnsafe(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
  } finally {
    await live.$disconnect();
  }

  // Verify the copy: open it separately, run SQLite's integrity check, count users.
  const copy = new PrismaClient({ datasourceUrl: "file:" + dest.replace(/\\/g, "/") });
  try {
    const result = await copy.$queryRawUnsafe("PRAGMA integrity_check");
    if (!(result.length === 1 && result[0].integrity_check === "ok")) {
      throw new Error("Integrity check failed on the new backup. Do not rely on it: " + dest);
    }
    const users = await copy.user.count();
    const kb = Math.round(fs.statSync(dest).size / 1024);
    console.log(`Backup verified: ${dest}`);
    console.log(`  ${kb} KB, ${users} users, integrity ok`);
  } finally {
    await copy.$disconnect();
  }

  const old = fs.readdirSync(dir).filter((f) => /^campusmate-\d{8}-\d{6}.*\.db$/.test(f)).sort().reverse().slice(KEEP);
  old.forEach((f) => fs.unlinkSync(path.join(dir, f)));
  if (old.length) console.log(`  removed ${old.length} old backup(s), keeping the newest ${KEEP}`);
}

main().catch((e) => { console.error("Backup FAILED:", e.message); process.exit(1); });
