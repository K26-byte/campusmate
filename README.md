# CampusMate

A unified student planner, academic handbook and digital campus companion.
College mini project, built with Node.js, Express, Prisma and SQLite.

One login, one app, one source of truth for a student's semester: timetable and
deadlines, targeted announcements, attendance, and marks.

> **Demo data only.** All records in this repository are fictional. Never commit
> or demo real student information without explicit college consent.

## Status

| Area | State |
|---|---|
| Project setup, database schema, seed data | Done |
| Login, logout, sessions, role checks (student / faculty / admin) | Done |
| Student attendance with "classes you can still miss" | Done |
| Calendar (timetable, exams, deadlines, events) and personal tasks | Done |
| Targeted announcements with read / unread tracking | Done |
| Results and rule-based insights | Planned |
| CSV import for timetable, attendance and marks | Planned |
| Faculty marks and attendance entry | Planned |
| Frontend pages (Bootstrap, FullCalendar, Chart.js) | In progress |
| Stretch: answer sheets, QR ID, reminders | Only if the core is stable |

## Tech stack

Node.js 20+, Express, Prisma 6, SQLite, bcrypt, express-session, zod, helmet,
express-rate-limit, Jest and Supertest. Frontend: HTML, CSS, JavaScript,
Bootstrap, FullCalendar, Chart.js.

## Getting started

### Prerequisites

- Node.js 20 or newer (check with `node -v`)
- Git

### Setup

```bash
git clone https://github.com/K26-byte/campusmate.git
cd campusmate
npm install
```

Create a file named `.env` in the project root (it is git-ignored, so each
person makes their own):

```
DATABASE_URL="file:./dev.db"
SESSION_SECRET="put-a-long-random-string-here"
```

Create the database and load the demo data:

```bash
npm run reset
```

Start the server:

```bash
npm run dev
```

Open <http://localhost:3000/api/health>. You should see `{"status":"ok"}`.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the server with auto-restart (nodemon) |
| `npm start` | Start the server normally |
| `npm run reset` | **Wipe** the database, re-apply migrations, reload demo data |
| `npm test` | Run all tests (run `npm run reset` first) |

### Demo accounts

All use the password `password123`.

| Email | Role | Notes |
|---|---|---|
| `admin@demo.edu` | admin | |
| `faculty@demo.edu` | faculty | Teaches PHY101 and CS201 |
| `asha@demo.edu` | student | CSE, year 2, section A. Physics attendance 15/20 (exactly 75%) |
| `ravi@demo.edu` | student | CSE, year 2, section B. Physics attendance 10/20 (50%) |

## API overview

All routes are under `/api`. Log in first; the session cookie is set
automatically by the browser.

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/health` | anyone | Server check |
| POST | `/login` | anyone | Body: `email`, `password` |
| POST | `/logout` | logged in | End the session |
| GET | `/me` | logged in | Who am I |
| GET | `/me/attendance` | student | Per-course attendance, `canMiss`, `mustAttend` |
| GET | `/me/calendar?start=&end=` | student | Merged events and tasks (default next 30 days) |
| GET, POST | `/me/tasks` | student | List or create (`title`, `dueAt`) |
| PATCH | `/me/tasks/:id/done` | student | Body: `{ "done": true }` |
| DELETE | `/me/tasks/:id` | student | Delete own task |
| GET | `/me/announcements` | student | Targeted notices with `unreadCount` and `unread` |
| POST | `/me/announcements/:id/read` | student | Mark a notice read |
| POST | `/announcements` | faculty, admin | Post a notice (`title`, `body`, optional `targetDepartment`, `targetYear`, `targetSection`, `targetCourseId`) |

Errors are JSON: `{ "error": "message" }` with status 400, 401, 403, 404 or 500.

## How the main rules work

- **Privacy:** the student id always comes from the server-side session, never
  from the URL or request body. Queries are filtered by that id, so one student
  can never read another's records. Role checks are enforced in the backend, not
  just by hiding links.
- **Attendance:** the threshold is 75% (set in `src/routes/student.js`; confirm the
  college's real rule). With `a` classes attended out of `t` held and threshold `T`:
  - classes you can still miss = `floor(100 * a / T) - t`
  - classes needed to recover = `ceil((T * t - 100 * a) / (100 - T))`
- **Announcement targeting:** each target field (department, year, section,
  course) that is empty means "everyone". A student sees a notice only if every
  non-empty target matches them.
- **Passwords:** stored only as bcrypt hashes.

## Project structure

```
prisma/
  schema.prisma     Database models
  migrations/       Generated migration history
  seed.js           Fictional demo data
src/
  app.js            Express app and middleware
  server.js         Starts the server
  db.js             Shared Prisma client
  middleware/       Login and role checks
  routes/           auth, student, faculty
  services/         attendance, targeting, calendar logic
tests/              Jest + Supertest tests
```

## Team workflow

1. Never commit directly to `main`. Make a branch: `git checkout -b feature/short-name`.
2. Commit small and often. Run `git status` before every commit and check that no
   secrets, cookie files or database files are included.
3. Open a pull request, get one teammate to review it, merge, delete the branch.
4. Before starting new work: `git checkout main` then `git pull`.
5. Agree field names and route names with the team **before** coding in parallel.
6. Keep `main` runnable and `npm test` passing.

## Troubleshooting

- **`Cannot find module '@prisma/client'`:** run `npx prisma generate`.
- **`Environment variable not found: DATABASE_URL`:** check your `.env` file.
- **`bcrypt` fails to install on Windows:** install `bcryptjs` instead and change
  the `require("bcrypt")` lines in `src/routes/auth.js` and `prisma/seed.js`.
- **Tests fail with missing users:** run `npm run reset` first.
- **A command does nothing or errors oddly:** make sure you are inside the
  `campusmate` folder (`pwd`) and that you did not type a trailing period.

## Known limitations

- Sessions are kept in server memory, so everyone is logged out when the server
  restarts. This is acceptable for the demo.
- SQLite is used for simplicity. Prisma lets the project move to PostgreSQL later.
- Native mobile apps, live ERP integration, automatic grading, payments and
  replacing physical ID cards are out of scope.

## Team

| Role | Name | Student ID |
|---|---|---|
| Backend, database, security | Kshaunish Jantwal | J-25 |
| Frontend, interaction design | Lahari Venugopal | J-28 |
| Academic data, analysis | Kundam Varshitha | J-26 |
| Admin data, QA, delivery | Kushal Sinha | J-27 |

Faculty guide: Dr Prabhat Gautam  Department: Basic Science  Year: 2026-27
