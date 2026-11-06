// Integer maths only (threshold is a whole percent) so results are exact.
// canMiss    : most further classes that can be skipped while staying >= threshold
// mustAttend : consecutive classes needed to get back to the threshold
function attendanceSummary(attended, total, threshold = 75) {
  if (total <= 0) return { percent: null, status: "no_data", canMiss: 0, mustAttend: 0 };
  const percent = Math.round((10000 * attended) / total) / 100;

  if (100 * attended >= threshold * total) {
    const canMiss = Math.max(Math.floor((100 * attended) / threshold) - total, 0);
    return { percent, status: "safe", canMiss, mustAttend: 0 };
  }
  if (threshold >= 100) return { percent, status: "impossible", canMiss: 0, mustAttend: null };

  const mustAttend = Math.ceil((threshold * total - 100 * attended) / (100 - threshold));
  return { percent, status: "short", canMiss: 0, mustAttend };
}

module.exports = { attendanceSummary };
