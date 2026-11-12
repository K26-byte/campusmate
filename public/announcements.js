const listBox = document.getElementById("list");
const messageBox = document.getElementById("message");
const unreadBadge = document.getElementById("unreadBadge");

function showError(text) {
  messageBox.textContent = text;
  messageBox.classList.remove("d-none");
}

function updateBadge(count) {
  if (count > 0) {
    unreadBadge.textContent = count;
    unreadBadge.classList.remove("d-none");
  } else {
    unreadBadge.classList.add("d-none");
  }
}

function formatDate(iso) {
  return new Date(iso).toLocaleString();
}

function makeItem(notice) {
  const item = document.createElement("div");
  item.className = "list-group-item";

  const header = document.createElement("button");
  header.type = "button";
  header.className = "btn btn-link text-start text-decoration-none p-0 w-100";

  const title = document.createElement("div");
  title.className = notice.unread ? "fw-bold text-dark" : "text-dark";
  title.textContent = (notice.unread ? "\u25CF " : "") + notice.title;
  header.appendChild(title);

  const meta = document.createElement("div");
  meta.className = "small text-muted";
  meta.textContent = notice.author + " | " + formatDate(notice.createdAt);
  header.appendChild(meta);

  const body = document.createElement("div");
  body.className = "mt-2 d-none";
  body.textContent = notice.body;

  header.addEventListener("click", async function () {
    body.classList.toggle("d-none");
    if (notice.unread && !body.classList.contains("d-none")) {
      try {
        await api("/api/me/announcements/" + notice.id + "/read", { method: "POST" });
        notice.unread = false;
        title.className = "text-dark";
        title.textContent = notice.title;
        const data = await api("/api/me/announcements");
        updateBadge(data.unreadCount);
      } catch (err) {
        showError(err.message);
      }
    }
  });

  item.appendChild(header);
  item.appendChild(body);
  return item;
}

async function loadAnnouncements() {
  try {
    const me = await api("/api/me");
    document.getElementById("userName").textContent = me.name;

    const data = await api("/api/me/announcements");
    updateBadge(data.unreadCount);

    listBox.innerHTML = "";
    if (data.announcements.length === 0) {
      const empty = document.createElement("div");
      empty.className = "list-group-item text-muted";
      empty.textContent = "No announcements for you yet.";
      listBox.appendChild(empty);
    }
    data.announcements.forEach(function (notice) {
      listBox.appendChild(makeItem(notice));
    });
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

loadAnnouncements();
