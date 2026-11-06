// Backend gates. Hiding a button in the UI is NOT security; these are.

function requireLogin(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: "Please log in" });
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session.user) return res.status(401).json({ error: "Please log in" });
    if (!roles.includes(req.session.user.role)) {
      return res.status(403).json({ error: "Not allowed" });
    }
    next();
  };
}

module.exports = { requireLogin, requireRole };
