// Finds every route the backend registers by reading the source files.
// It understands:  app.get("/x", ...)   router.post("/x", ...)   app.use("/prefix", someRoutes)
// where someRoutes = require("./routes/<file>"). Routes registered any other way will NOT be found,
// so keep to that style (or extend this file).
const fs = require("fs");
const path = require("path");

const METHODS = "get|post|put|patch|delete";

function scanRoutes(srcDir = path.join(__dirname, "..", "..", "src")) {
  const app = fs.readFileSync(path.join(srcDir, "app.js"), "utf8");

  const files = {};   // variable name in app.js -> routes file name
  for (const m of app.matchAll(/const (\w+) = require\("\.\/routes\/(\w+)"\)/g)) files[m[1]] = m[2];

  const found = [];
  for (const m of app.matchAll(new RegExp(`app\\.(${METHODS})\\(\\s*"([^"]+)"`, "g"))) {
    if (m[2] !== "/") found.push({ method: m[1].toUpperCase(), path: m[2] });   // "/" is the redirect to the login page
  }
  for (const m of app.matchAll(/app\.use\(\s*"([^"]+)",\s*(\w+)\s*\)/g)) {
    const file = files[m[2]];
    if (!file) continue;
    const src = fs.readFileSync(path.join(srcDir, "routes", file + ".js"), "utf8");
    for (const r of src.matchAll(new RegExp(`router\\.(${METHODS})\\(\\s*"([^"]+)"`, "g"))) {
      found.push({ method: r[1].toUpperCase(), path: m[1] + r[2] });
    }
  }
  return found;
}

module.exports = { scanRoutes };
