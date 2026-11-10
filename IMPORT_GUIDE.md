# CampusMate: CSV import guide (for Person 4, and anyone loading data)

Who can import: **faculty** (only for courses they teach) and **admin** (any course).
All data in this project is fictional.

## The three files

Column names are not case-sensitive. Extra columns are ignored. Every file needs the header row.
Row numbers in error messages match your spreadsheet (row 1 = header, first data row = 2).

### attendance.csv
| Column | Rule |
|---|---|
| rollNo | an existing student, enrolled in that course |
| courseCode | an existing course you teach (not case-sensitive) |
| date | `YYYY-MM-DD` |
| present | `yes` / `no` (also `y`, `n`, `true`, `false`, `1`, `0`, `p`, `a`) |

```
rollNo,courseCode,date,present
21CS001,CS201,2026-11-02,yes
```
Importing the same student, course and date again **updates** the record (it never duplicates).

### marks.csv
| Column | Rule |
|---|---|
| rollNo, courseCode | as above |
| assessmentName | e.g. `Internal 2`; created automatically if it does not exist (not case-sensitive) |
| maxMarks | number above 0. Must equal the existing assessment's max, and be the same on every row of that assessment |
| obtained | number from 0 up to maxMarks |

```
rollNo,courseCode,assessmentName,maxMarks,obtained
21CS001,CS201,Internal 2,50,38
```
Re-importing a student's mark **replaces** it, and every changed mark is written to the audit log (old and new value).

### timetable.csv
| Column | Rule |
|---|---|
| courseCode | course you teach. Empty is allowed only for kind `event` and only for admin (campus-wide event) |
| kind | `class`, `exam`, `deadline` or `event` |
| title | up to 120 characters |
| startsAt | `YYYY-MM-DDTHH:mm`, for example `2026-11-12T09:30` (server local time) |
| endsAt | optional, same format, after startsAt |
| location | optional, up to 60 characters |
| repeatWeeks | optional, 0 to 20. `3` means this event plus 3 more, every 7 days (4 in total) |

```
courseCode,kind,title,startsAt,endsAt,location,repeatWeeks
CS201,class,DBMS Lecture,2026-11-16T10:00,2026-11-16T11:00,Room 101,3
```
Events that already exist (same course, title and start time) are **skipped**, so re-importing is safe.

## Rules that apply to every import
- **All or nothing.** If any row is invalid, nothing at all is saved, and you get the full error list.
- Maximum 2000 rows and 1 MB per file. Only `.csv` files.
- Every successful import is written to the audit log.

## How to import
These endpoints are for the faculty/admin pages. Person 2 builds the upload form
(`<input type="file">` in a `FormData` with the field name **`file`**, then `fetch("/api/import/attendance", { method: "POST", body: formData })`).

| Method | Path | What |
|---|---|---|
| GET | `/api/import/:type/template` | Download the template CSV (`:type` is attendance, marks or timetable) |
| POST | `/api/import/:type` | Upload a file |
| POST | `/api/import/:type?dryRun=true` | Check the file and report problems, saving nothing |
| POST | `/api/entry/:type` | Single record as JSON (same field names), the fallback if CSV fails |

Success (200, or 201 for single entry): `{ "ok": true, "rows": 6, "written": 6, "skipped": 0 }`
Dry run: `{ "ok": true, "dryRun": true, "rows": 6, "wouldWrite": 6, "skipped": 0 }`
Validation failure (422), nothing saved:
```json
{ "ok": false, "errorCount": 3,
  "errors": [ { "row": 3, "message": "Unknown student rollNo \"99XX999\"" },
              { "row": 4, "message": "Invalid date \"2026-13-45\" (use YYYY-MM-DD)" } ] }
```
At most 50 errors are listed; `errorCount` is the real total.
Other statuses: 400 (no file, not a .csv, too large), 401 (not logged in), 403 (not faculty or admin).

## Sample files (`samples/` folder)
- `attendance_good.csv`, `marks_good.csv`, `timetable_good.csv`: valid, work with the demo data, log in as `faculty@demo.edu`.
- `attendance_bad.csv`: deliberate errors in rows 3 to 6. Expect a 422 listing them, and nothing saved.

**Important:** importing the samples changes the demo data (for example a new DBMS assessment changes the results page).
Run `npm run reset` afterwards, and always before `npm test`.

## Smoke checks for QA
1. Upload `attendance_bad.csv`: 422, errors on rows 3 to 6, database unchanged.
2. Upload `attendance_good.csv`: 200. Log in as Asha and open `/api/me/attendance`: CS201 now shows 2 of 3.
3. Upload it again: still 3 records for Asha in CS201 (no duplicates).
4. Upload `marks_good.csv`, then change an `obtained` value and upload again: the new value shows in results.
5. Upload `timetable_good.csv` twice: the second time `written` is 0 and `skipped` is positive.
6. Log in as a student and call an import route: 403.
7. Remove a column from a file and upload: the error names the missing column.
