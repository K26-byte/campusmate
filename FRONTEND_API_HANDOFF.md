# CampusMate: API handoff for Lahari (Frontend)

Everything the backend offers today, with real example responses. All data is fictional.

## 1. Get it running

```bash
git checkout main
git pull
npm install
```

Create `.env` next to `package.json`:

```
DATABASE_URL="file:./dev.db"
SESSION_SECRET="any-long-random-string"
```

```bash
npx prisma generate
npm run reset      # wipes and reloads the demo data (also your "reset" button)
npm run dev        # http://localhost:3000
```

## 2. Where your files go

Put pages in `public/`. They are served from the site root, on the **same origin as the API**.
`public/login.html` is at `http://localhost:3000/login.html`.

Because it is the same origin:
- Use plain `fetch("/api/...")`. No CORS setup and no extra options are needed for the cookie.
- Always send JSON with `headers: { "Content-Type": "application/json" }` and `JSON.stringify(...)`.

**Security-header rules (these will silently break your page if ignored):**
- Scripts and styles may only come from this server or `https://cdn.jsdelivr.net`
  (Bootstrap, FullCalendar and Chart.js are all on jsDelivr; use their CDN links).
- **No inline `<script>` blocks and no `onclick="..."` attributes.** Put JavaScript in `.js`
  files under `public/` and attach handlers with `addEventListener`.
- Inline `style="..."` attributes are allowed. Images must be local files or `data:` URLs.

## 3. Login and roles

Demo accounts (password for all: `password123`):

| Email | Role | Use it to test |
|---|---|---|
| `asha@demo.edu` | student | Section A. Sees the "Lab moved" notice. Strong Physics, weak DBMS |
| `ravi@demo.edu` | student | Section B. Does **not** see that notice. Physics marks drop |
| `faculty@demo.edu` | faculty | Posting announcements |
| `admin@demo.edu` | admin | Admin pages |

`POST /api/login` with `{ "email": "...", "password": "..." }`
- 200: `{ "id": 3, "role": "student", "name": "Asha K" }` (the cookie is now set)
- 401: `{ "error": "Invalid email or password" }`
- 400: `{ "error": "Email and password required" }`
- 429: too many attempts (20 per 15 minutes)

`POST /api/logout` returns `{ "ok": true }`. `GET /api/me` returns the same object as login, or 401 if not logged in.

**Landing page per role:** after login, read `role` and redirect: student to the student dashboard,
faculty and admin to their own pages. Any API call can return **401** (session expired, send the
user to the login page) or **403** (wrong role). Handle both in one shared `fetch` helper.

## 4. Student endpoints (role must be `student`)

### GET /api/me/attendance
```json
[
  { "course": "PHY101", "attended": 15, "total": 20, "percent": 75,
    "status": "safe", "canMiss": 0, "mustAttend": 0 },
  { "course": "CS201", "attended": 0, "total": 0, "percent": null,
    "status": "no_data", "canMiss": 0, "mustAttend": 0 }
]
```
`status` is `"safe"`, `"short"` or `"no_data"`. Show "You can miss `canMiss` more classes" when safe,
"Attend the next `mustAttend` classes in a row to recover" when short, and an empty-state message when
`no_data` (`percent` is `null`, so do not print it).

### GET /api/me/results
```json
{
  "courses": [
    {
      "course": "PHY101", "name": "Physics", "overallPercent": 85,
      "assessments": [
        { "name": "Internal 1", "obtained": 24, "maxMarks": 30, "percent": 80, "classAveragePercent": 70 },
        { "name": "Internal 2", "obtained": 27, "maxMarks": 30, "percent": 90, "classAveragePercent": 70 }
      ],
      "insights": [
        { "rule": "R1", "level": "good", "text": "Your Physics score improved by 10 points, from 80% in Internal 1 to 90% in Internal 2." },
        { "rule": "R2", "level": "good", "text": "In Physics Internal 2 you scored 90%, 20 points above the class average of 70%." }
      ]
    },
    { "course": "CS201", "name": "DBMS", "overallPercent": 38,
      "assessments": [ { "name": "Internal 1", "obtained": 19, "maxMarks": 50, "percent": 38, "classAveragePercent": 59 } ],
      "insights": [
        { "rule": "R2", "level": "warn", "text": "In DBMS Internal 1 you scored 38%, 21 points below the class average of 59%." },
        { "rule": "R3", "level": "warn", "text": "Your overall DBMS result is 38%, below the 40% pass line." }
      ] }
  ],
  "insights": [
    { "rule": "R4", "level": "info", "text": "Your strongest course is Physics (85%) and your weakest is DBMS (38%)." }
  ]
}
```
- **Chart (Varshitha's):** x axis = `assessments[].name`, two series = `percent` (the student) and
  `classAveragePercent` (the class).
- `classAveragePercent` can be `null` (too few marks in the class): leave that point out.
- `overallPercent` is `null` and `assessments` is empty if the course has no marks yet: show an empty state.
- `level` drives the colour: `good` = green, `warn` = amber or red, `info` = blue or grey. Show `text` as is.

### GET /api/me/calendar?start=...&end=...
`start` and `end` are optional (ISO dates such as `2026-11-01`). Default is now to 30 days ahead; the range
may not exceed one year, otherwise 400. Items are already sorted by time.
```json
[
  { "type": "task", "id": 4, "title": "Lab record", "at": "2026-11-12T09:00:00.000Z", "done": false },
  { "type": "exam", "id": 1, "title": "Physics Internal 1", "at": "2026-11-15T09:30:00.000Z",
    "endsAt": null, "location": null, "course": "PHY101" }
]
```
`type` is one of `class`, `exam`, `deadline`, `event`, `task`. Tasks have `done`; events have `endsAt`,
`location` and `course` (null for campus-wide events). `at` is a UTC timestamp: convert to local time in the
browser. For FullCalendar, map each item to `{ title, start: item.at, end: item.endsAt }` and colour by `type`.

### Tasks
- `GET /api/me/tasks` returns `[{ "id": 4, "userId": 3, "title": "Lab record", "dueAt": "2026-11-12T09:00:00.000Z", "done": false }]`
- `POST /api/me/tasks` with `{ "title": "Lab record", "dueAt": "2026-11-12T09:00:00Z" }` returns 201 and the task.
  `title` is required (1 to 120 characters) and `dueAt` must be a valid date, otherwise 400.
- `PATCH /api/me/tasks/:id/done` with `{ "done": true }` (or `false`) returns `{ "ok": true }`
- `DELETE /api/me/tasks/:id` returns `{ "ok": true }`
- 404 means the task does not exist **or is not yours**; show "not found".

### Announcements
`GET /api/me/announcements`
```json
{
  "unreadCount": 1,
  "announcements": [
    { "id": 1, "title": "Lab moved", "body": "Physics lab moved to Room 204.",
      "author": "Dr. Rao", "createdAt": "2026-11-06T10:00:00.000Z", "unread": true }
  ]
}
```
Use `unreadCount` for a navbar badge and `unread` for a bold or dot style on each item.
`POST /api/me/announcements/:id/read` returns `{ "ok": true }`; call it when the student opens a notice,
then refresh the list. 404 means that notice is not visible to this student.
Only notices targeted at the student come back (that is why Ravi does not get "Lab moved").

## 5. Faculty and admin

`POST /api/announcements` (role `faculty` or `admin`), body:
```json
{ "title": "Lab moved", "body": "Physics lab moved to Room 204.",
  "targetDepartment": "CSE", "targetYear": 2, "targetSection": "A", "targetCourseId": 1 }
```
Only `title` and `body` are required. Leave a target out to mean everyone. `targetYear` and `targetCourseId`
are numbers. Returns 201 and the notice. 403 for students, or if a faculty member targets a course they do not teach.
Invalid input gives 400 with `error` and `details`.

## 6. Not built yet

CSV import, faculty marks and attendance entry, and the timetable admin screens. Mock these screens for now;
Kshaunish will announce when the endpoints exist.

## 7. Suggested pages

1. Login
2. Student dashboard: attendance cards, unread badge, next few calendar items
3. Calendar and tasks: FullCalendar plus an "add task" form
4. Announcements: list with unread styling, opens and marks read
5. Results: per-course table, chart, insight cards
6. Faculty: post-an-announcement form

## 8. Quick way to poke the API

Log in once in the browser, then open `http://localhost:3000/api/me/results` in the same browser. The cookie makes
the JSON appear. If you get `{"error":"Please log in"}`, you are not logged in.

## 9. Rules for everyone

- Use fictional data in screenshots and demos.
- Ask Kshaunish before relying on a field that is not in this document. Names here are what the code returns today.
- Do not store anything about the user in `localStorage` except UI preferences. The server session is the source of truth.
