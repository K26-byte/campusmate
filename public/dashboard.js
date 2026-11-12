const cardsBox = document.getElementById("cards");
const messageBox = document.getElementById("message");
const unreadBadge = document.getElementById("unreadBadge");

function showError(text) {
  messageBox.textContent = text;
  messageBox.classList.remove("d-none");
}

function makeCard(item) {
  const col = document.createElement("div");
  col.className = "col-12 col-md-6 col-lg-4";

  const card = document.createElement("div");
  card.className = "card shadow-sm h-100";
  const body = document.createElement("div");
  body.className = "card-body";

  const title = document.createElement("h5");
  title.textContent = item.course;
  body.appendChild(title);

  const note = document.createElement("p");
  note.className = "mb-0";

  if (item.status === "no_data") {
    note.className = "mb-0 text-muted";
    note.textContent = "No attendance recorded yet.";
    body.appendChild(note);
  } else {
    const percent = document.createElement("div");
    percent.className = "fs-3 fw-bold";
    percent.textContent = item.percent + "%";
    body.appendChild(percent);

    const small = document.createElement("div");
    small.className = "text-muted small mb-2";
    small.textContent = "Attended " + item.attended + " of " + item.total + " classes";
    body.appendChild(small);

    const progress = document.createElement("div");
    progress.className = "progress mb-3";
    const bar = document.createElement("div");
    bar.className = "progress-bar " + (item.status === "safe" ? "bg-success" : "bg-danger");
    bar.style.width = item.percent + "%";
    progress.appendChild(bar);
    body.appendChild(progress);

    if (item.status === "safe") {
      note.className = "mb-0 text-success";
      note.textContent = "You can miss " + item.canMiss + " more classes.";
    } else {
      note.className = "mb-0 text-danger";
      note.textContent = "Attend the next " + item.mustAttend + " classes in a row to recover.";
    }
    body.appendChild(note);
  }

  card.appendChild(body);
  col.appendChild(card);
  return col;
}

async function loadDashboard() {
  try {
    const me = await api("/api/me");
    document.getElementById("userName").textContent = me.name;

    const attendance = await api("/api/me/attendance");
    cardsBox.innerHTML = "";
    if (attendance.length === 0) {
      showError("No courses found yet.");
    }
    attendance.forEach(function (item) {
      cardsBox.appendChild(makeCard(item));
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

loadDashboard();
