const coursesBox = document.getElementById("courses");
const overallBox = document.getElementById("overallInsights");
const messageBox = document.getElementById("message");
const unreadBadge = document.getElementById("unreadBadge");

function showError(text) {
  messageBox.textContent = text;
  messageBox.classList.remove("d-none");
}

// good = green, warn = red, info = blue
function makeInsight(insight) {
  const box = document.createElement("div");
  let colour = "alert-info";
  if (insight.level === "good") {
    colour = "alert-success";
  } else if (insight.level === "warn") {
    colour = "alert-danger";
  }
  box.className = "alert " + colour + " py-2 mb-2";
  box.textContent = insight.text;
  return box;
}

function makeTable(assessments) {
  const wrap = document.createElement("div");
  wrap.className = "table-responsive";
  const table = document.createElement("table");
  table.className = "table table-sm align-middle";

  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  ["Assessment", "Marks", "Your %", "Class average %"].forEach(function (label) {
    const th = document.createElement("th");
    th.textContent = label;
    headRow.appendChild(th);
  });
  head.appendChild(headRow);
  table.appendChild(head);

  const bodyEl = document.createElement("tbody");
  assessments.forEach(function (a) {
    const tr = document.createElement("tr");
    const avg = a.classAveragePercent === null ? "-" : a.classAveragePercent + "%";
    [a.name, a.obtained + " / " + a.maxMarks, a.percent + "%", avg].forEach(function (value) {
      const td = document.createElement("td");
      td.textContent = value;
      tr.appendChild(td);
    });
    bodyEl.appendChild(tr);
  });
  table.appendChild(bodyEl);
  wrap.appendChild(table);
  return wrap;
}

function makeChart(parent, assessments) {
  const holder = document.createElement("div");
  holder.style.position = "relative";
  holder.style.height = "260px";
  const canvas = document.createElement("canvas");
  holder.appendChild(canvas);
  parent.appendChild(holder);

  new Chart(canvas, {
    type: "line",
    data: {
      labels: assessments.map(function (a) { return a.name; }),
      datasets: [
        {
          label: "You",
          data: assessments.map(function (a) { return a.percent; }),
          borderColor: "#0d6efd",
          backgroundColor: "#0d6efd",
          pointRadius: 5,
          tension: 0.2
        },
        {
          label: "Class average",
          data: assessments.map(function (a) { return a.classAveragePercent; }),
          borderColor: "#6c757d",
          backgroundColor: "#6c757d",
          pointRadius: 5,
          borderDash: [6, 4],
          tension: 0.2
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { y: { min: 0, max: 100, title: { display: true, text: "Percent" } } }
    }
  });
}

function makeCourse(course) {
  const card = document.createElement("div");
  card.className = "card shadow-sm mb-4";
  const body = document.createElement("div");
  body.className = "card-body";

  const title = document.createElement("h5");
  title.textContent = course.name + " (" + course.course + ")";
  body.appendChild(title);

  if (course.overallPercent === null || course.assessments.length === 0) {
    const empty = document.createElement("p");
    empty.className = "text-muted mb-0";
    empty.textContent = "No marks recorded yet.";
    body.appendChild(empty);
  } else {
    const overall = document.createElement("div");
    overall.className = "fs-4 fw-bold mb-2";
    overall.textContent = "Overall: " + course.overallPercent + "%";
    body.appendChild(overall);

    body.appendChild(makeTable(course.assessments));
    makeChart(body, course.assessments);

    const insightsBox = document.createElement("div");
    insightsBox.className = "mt-3";
    course.insights.forEach(function (insight) {
      insightsBox.appendChild(makeInsight(insight));
    });
    body.appendChild(insightsBox);
  }

  card.appendChild(body);
  return card;
}

async function loadResults() {
  try {
    const me = await api("/api/me");
    document.getElementById("userName").textContent = me.name;

    const data = await api("/api/me/results");

    overallBox.innerHTML = "";
    data.insights.forEach(function (insight) {
      overallBox.appendChild(makeInsight(insight));
    });

    coursesBox.innerHTML = "";
    if (data.courses.length === 0) {
      showError("No results found yet.");
    }
    data.courses.forEach(function (course) {
      coursesBox.appendChild(makeCourse(course));
    });

    const notices = await api("/api/me/announcements");
    if (notices.unreadCount > 0) {
      unreadBadge.textContent = notices.unreadCount;
      unreadBadge.classList.remove("d-none");
    }
  } catch (err) {
    showError(err.message);
  }
}

document.getElementById("logoutBtn").addEventListener("click", async function () {
  try {
    await api("/api/logout", { method: "POST" });
  } catch (err) {
    // ignore, we leave the page anyway
  }
  window.location.href = "/login.html";
});

loadResults();
