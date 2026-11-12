const path = require("path");

// Prisma resolves a relative sqlite path against the prisma/ folder, so we do the same.
function resolveDbPath(url = process.env.DATABASE_URL) {
  if (!url || !url.startsWith("file:")) {
    throw new Error('DATABASE_URL must look like "file:./dev.db" (check your .env file)');
  }
  const p = url.slice("file:".length).split("?")[0];
  return path.isAbsolute(p) ? p : path.resolve(__dirname, "..", "prisma", p);
}

function backupDir() {
  return process.env.BACKUP_DIR ? path.resolve(process.env.BACKUP_DIR) : path.resolve(__dirname, "..", "backups");
}

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

module.exports = { resolveDbPath, backupDir, stamp };
