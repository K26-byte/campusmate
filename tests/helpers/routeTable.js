// The authorization table: every route the server has, and who may use it.
// If you add a route to the backend, add a line here, or tests/authorization.test.js fails.
//
//   roles : who may call it. "any" = any logged-in user. [] with public:true = nobody needs to log in.
//   url   : a concrete URL to call (route parameters filled with ids that do not exist).
//   body  : sent for POST/PATCH. {} on purpose: an allowed user then gets 400/404/422 (never 401/403)
//           and the call changes nothing.
//   matrix: false = tested by hand elsewhere in the test file (login).
//   skipAllowed: true = do not call it as an allowed user (logout would end the shared session).
const ALL = ["student", "faculty", "admin"];

const ROUTES = [
  { method: "GET",    path: "/api/health", url: "/api/health", public: true },
  { method: "POST",   path: "/api/login",  url: "/api/login",  public: true, matrix: false },

  { method: "POST",   path: "/api/logout", url: "/api/logout", roles: ALL, skipAllowed: true },
  { method: "GET",    path: "/api/me",     url: "/api/me",     roles: ALL },

  { method: "GET",    path: "/api/me/attendance",    url: "/api/me/attendance",    roles: ["student"] },
  { method: "GET",    path: "/api/me/results",       url: "/api/me/results",       roles: ["student"] },
  { method: "GET",    path: "/api/me/calendar",      url: "/api/me/calendar",      roles: ["student"] },
  { method: "GET",    path: "/api/me/tasks",         url: "/api/me/tasks",         roles: ["student"] },
  { method: "POST",   path: "/api/me/tasks",         url: "/api/me/tasks",         roles: ["student"], body: {} },
  { method: "PATCH",  path: "/api/me/tasks/:id/done", url: "/api/me/tasks/999999/done", roles: ["student"], body: {} },
  { method: "DELETE", path: "/api/me/tasks/:id",     url: "/api/me/tasks/999999",  roles: ["student"] },
  { method: "GET",    path: "/api/me/announcements", url: "/api/me/announcements", roles: ["student"] },
  { method: "POST",   path: "/api/me/announcements/:id/read", url: "/api/me/announcements/999999/read", roles: ["student"], body: {} },

  { method: "POST",   path: "/api/announcements",           url: "/api/announcements",           roles: ["faculty", "admin"], body: {} },
  { method: "GET",    path: "/api/import/:type/template",   url: "/api/import/attendance/template", roles: ["faculty", "admin"] },
  { method: "POST",   path: "/api/import/:type",            url: "/api/import/attendance",       roles: ["faculty", "admin"], body: {} },
  { method: "POST",   path: "/api/entry/:type",             url: "/api/entry/attendance",        roles: ["faculty", "admin"], body: {} },

  { method: "GET",    path: "/api/admin/ping", url: "/api/admin/ping", roles: ["admin"] },
];

const ACTORS = ["anonymous", "student", "faculty", "admin"];

// What must happen when `actor` calls `route`.
//   "skip" : not tested   "401" : must be 401   "403" : must be 403   "ok" : must NOT be 401, 403 or a 5xx
function expectedFor(route, actor) {
  if (route.matrix === false) return "skip";
  if (route.public) return "ok";
  if (actor === "anonymous") return "401";
  if (route.roles.includes(actor)) return route.skipAllowed ? "skip" : "ok";
  return "403";
}

const key = (method, path) => `${method} ${path}`;

// Compare the routes found in the source code with the table.
function diffRoutes(scanned, table = ROUTES) {
  const have = new Set(table.map((r) => key(r.method, r.path)));
  const found = new Set(scanned.map((r) => key(r.method, r.path)));
  return {
    missingFromTable: [...found].filter((k) => !have.has(k)).sort(),
    notInCode: [...have].filter((k) => !found.has(k)).sort(),
  };
}

module.exports = { ROUTES, ACTORS, expectedFor, diffRoutes };
