// Result analysis. Every insight is a documented rule over the student's own marks,
// so it can be checked by hand. No machine learning.
//
// DEFAULT RULES (proposed; Person 3 should confirm or change the numbers here):
//   R1 trend        : latest % minus first % in a course, at least 2 assessments.
//                     >= +TREND_POINTS  -> "improved";  <= -TREND_POINTS -> "dropped".
//   R2 vs class     : latest assessment % minus class average %, needs MIN_CLASS_SIZE marks.
//                     >= +CLASS_GAP_POINTS -> above average; <= -CLASS_GAP_POINTS -> below.
//   R3 pass line    : overall % in a course (sum obtained / sum max) below PASS_PERCENT -> warning.
//   R4 course gap   : with 2+ courses, if best overall % minus worst overall % >= COURSE_GAP_POINTS
//                     -> name the strongest and weakest course.
const RULES = {
  TREND_POINTS: 10,
  CLASS_GAP_POINTS: 10,
  PASS_PERCENT: 40,
  COURSE_GAP_POINTS: 10,
  MIN_CLASS_SIZE: 2,
};

const round1 = (n) => Math.round(n * 10) / 10;
const pct = (obtained, max) => (max > 0 ? round1((100 * obtained) / max) : null);

// courses: [{ code, name, assessments: [{ name, maxMarks, obtained, classAvg, classCount }] }]
// assessments must be in date order; ones the student has no mark for are skipped.
function computeResults(courses, rules = RULES) {
  const out = courses.map((c) => {
    const rows = c.assessments
      .filter((a) => a.obtained !== null && a.obtained !== undefined)
      .map((a) => ({
        name: a.name,
        obtained: a.obtained,
        maxMarks: a.maxMarks,
        percent: pct(a.obtained, a.maxMarks),
        classAveragePercent: a.classCount >= rules.MIN_CLASS_SIZE ? pct(a.classAvg, a.maxMarks) : null,
      }));

    const sumO = rows.reduce((s, r) => s + r.obtained, 0);
    const sumM = rows.reduce((s, r) => s + r.maxMarks, 0);
    const overallPercent = rows.length ? pct(sumO, sumM) : null;
    const insights = [];

    // R1 trend
    if (rows.length >= 2) {
      const first = rows[0], last = rows[rows.length - 1];
      const delta = round1(last.percent - first.percent);
      if (delta >= rules.TREND_POINTS) {
        insights.push({ rule: "R1", level: "good",
          text: `Your ${c.name} score improved by ${delta} points, from ${first.percent}% in ${first.name} to ${last.percent}% in ${last.name}.` });
      } else if (delta <= -rules.TREND_POINTS) {
        insights.push({ rule: "R1", level: "warn",
          text: `Your ${c.name} score dropped by ${Math.abs(delta)} points, from ${first.percent}% in ${first.name} to ${last.percent}% in ${last.name}.` });
      }
    }

    // R2 versus class average (latest assessment that has a class average)
    const withAvg = rows.filter((r) => r.classAveragePercent !== null);
    if (withAvg.length) {
      const last = withAvg[withAvg.length - 1];
      const gap = round1(last.percent - last.classAveragePercent);
      if (gap >= rules.CLASS_GAP_POINTS) {
        insights.push({ rule: "R2", level: "good",
          text: `In ${c.name} ${last.name} you scored ${last.percent}%, ${gap} points above the class average of ${last.classAveragePercent}%.` });
      } else if (gap <= -rules.CLASS_GAP_POINTS) {
        insights.push({ rule: "R2", level: "warn",
          text: `In ${c.name} ${last.name} you scored ${last.percent}%, ${Math.abs(gap)} points below the class average of ${last.classAveragePercent}%.` });
      }
    }

    // R3 pass line
    if (overallPercent !== null && overallPercent < rules.PASS_PERCENT) {
      insights.push({ rule: "R3", level: "warn",
        text: `Your overall ${c.name} result is ${overallPercent}%, below the ${rules.PASS_PERCENT}% pass line.` });
    }

    return { course: c.code, name: c.name, overallPercent, assessments: rows, insights };
  });

  // R4 across courses
  const overall = [];
  const scored = out.filter((c) => c.overallPercent !== null);
  if (scored.length >= 2) {
    const best = scored.reduce((a, b) => (b.overallPercent > a.overallPercent ? b : a));
    const worst = scored.reduce((a, b) => (b.overallPercent < a.overallPercent ? b : a));
    if (round1(best.overallPercent - worst.overallPercent) >= rules.COURSE_GAP_POINTS) {
      overall.push({ rule: "R4", level: "info",
        text: `Your strongest course is ${best.name} (${best.overallPercent}%) and your weakest is ${worst.name} (${worst.overallPercent}%).` });
    }
  }

  return { courses: out, insights: overall };
}

module.exports = { computeResults, RULES };
