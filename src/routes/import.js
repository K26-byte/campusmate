const express = require("express");
const multer = require("multer");
const { requireRole } = require("../middleware/auth");
const { parseCsv, runImport } = require("../services/importer");
const { TEMPLATES } = require("../services/csvValidate");

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 1024 * 1024, files: 1 } });

function checkType(req, res, next) {
  if (!Object.prototype.hasOwnProperty.call(TEMPLATES, req.params.type)) {
    return res.status(404).json({ error: "Unknown import type. Use attendance, marks or timetable." });
  }
  next();
}

const who = requireRole("faculty", "admin");

// Download the CSV template (header row plus one example row).
router.get("/import/:type/template", who, checkType, (req, res) => {
  res.type("text/csv").set("Content-Disposition", `attachment; filename="${req.params.type}_template.csv"`)
    .send(TEMPLATES[req.params.type]);
});

// Upload a CSV. Add ?dryRun=true to validate without saving anything.
router.post("/import/:type", who, checkType,
  (req, res, next) => upload.single("file")(req, res, (err) => {
    if (err) {
      const message = err.code === "LIMIT_FILE_SIZE" ? "File too large (limit 1 MB)" : "Upload failed";
      return res.status(400).json({ ok: false, errorCount: 1, errors: [{ row: null, message }] });
    }
    next();
  }),
  async (req, res, next) => {
    try {
      if (!req.file) return res.status(400).json({ ok: false, errorCount: 1, errors: [{ row: null, message: 'Attach a CSV file in the form field named "file"' }] });
      if (!/\.csv$/i.test(req.file.originalname)) {
        return res.status(400).json({ ok: false, errorCount: 1, errors: [{ row: null, message: "Upload a .csv file" }] });
      }
      const parsed = parseCsv(req.file.buffer);
      if (parsed.error) return res.status(422).json({ ok: false, errorCount: 1, errors: [{ row: null, message: parsed.error }] });

      const out = await runImport({
        type: req.params.type, headers: parsed.headers, rows: parsed.rows,
        user: req.session.user, dryRun: req.query.dryRun === "true",
      });
      res.status(out.ok ? 200 : 422).json(out);
    } catch (e) { next(e); }
  });

// Single-record form entry (the fallback if CSV is not an option). Body = one row, same field names as the CSV.
router.post("/entry/:type", who, checkType, async (req, res, next) => {
  try {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : null;
    if (!body) return res.status(400).json({ ok: false, errorCount: 1, errors: [{ row: null, message: "Send one JSON object" }] });
    const row = {};
    for (const [k, v] of Object.entries(body)) row[k.trim().toLowerCase()] = v === null || v === undefined ? "" : String(v).trim();

    const out = await runImport({
      type: req.params.type, headers: Object.keys(row), rows: [row],
      user: req.session.user, action: "entry",
    });
    res.status(out.ok ? 201 : 422).json(out);
  } catch (e) { next(e); }
});

module.exports = router;
