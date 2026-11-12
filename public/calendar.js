// Calendar and tasks page. Talks to /api/me/calendar and /api/me/tasks.

const TYPE_COLORS = {
  class: '#0d6efd',
  exam: '#dc3545',
  deadline: '#ffc107',
  event: '#198754',
  task: '#6c757d'
};

const messageBox = document.getElementById('message');
const detailsBox = document.getElementById('details');
const taskList = document.getElementById('taskList');
const taskEmpty = document.getElementById('taskEmpty');
let calendar;

function showMessage(text) {
  messageBox.textContent = text;
  messageBox.classList.remove('d-none');
}

function clearMessage() {
  messageBox.classList.add('d-none');
}

// One helper for every request. 401 -> login page, 403 -> message.
async function api(path, options = {}) {
  const opts = Object.assign({ headers: {} }, options);
  if (opts.body) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(opts.body);
  }
  const res = await fetch(path, opts);
  if (res.status === 401) {
    window.location.href = '/login.html';
    throw new Error('Not logged in');
  }
  if (res.status === 403) {
    throw new Error('You do not have access to this page.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Something went wrong. Try again.');
  }
  return data;
}

function formatTime(iso) {
  return new Date(iso).toLocaleString([], {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });
}

// ---------- Calendar ----------

function loadEvents(info, success, failure) {
  const start = info.start.toISOString().slice(0, 10);
  const end = info.end.toISOString().slice(0, 10);
  api('/api/me/calendar?start=' + start + '&end=' + end)
    .then(function (items) {
      clearMessage();
      success(items.map(function (item) {
        const ev = {
          title: (item.type === 'task' && item.done ? '\u2713 ' : '') + item.title,
          start: item.at,
          color: TYPE_COLORS[item.type] || '#6c757d',
          extendedProps: item
        };
        if (item.endsAt) ev.end = item.endsAt;
        if (item.type === 'deadline' || item.type === 'task') ev.textColor = item.type === 'deadline' ? '#000' : '#fff';
        return ev;
      }));
    })
    .catch(function (err) {
      showMessage(err.message);
      failure(err);
    });
}

function showDetails(item) {
  const lines = [item.type.toUpperCase() + ': ' + item.title, 'When: ' + formatTime(item.at)];
  if (item.endsAt) lines.push('Ends: ' + formatTime(item.endsAt));
  if (item.location) lines.push('Where: ' + item.location);
  if (item.course) lines.push('Course: ' + item.course);
  if (item.type === 'task') lines.push(item.done ? 'Status: done' : 'Status: not done');
  detailsBox.textContent = '';
  lines.forEach(function (line) {
    const p = document.createElement('div');
    p.textContent = line;
    detailsBox.appendChild(p);
  });
  detailsBox.classList.remove('text-muted');
}

// ---------- Tasks ----------

function renderTasks(tasks) {
  taskList.textContent = '';
  taskEmpty.classList.toggle('d-none', tasks.length > 0);

  tasks.forEach(function (task) {
    const li = document.createElement('li');
    li.className = 'list-group-item d-flex align-items-start gap-2 px-0';

    const check = document.createElement('input');
    check.type = 'checkbox';
    check.className = 'form-check-input mt-1';
    check.checked = task.done;
    check.setAttribute('aria-label', 'Mark "' + task.title + '" as done');
    check.addEventListener('change', function () { toggleTask(task.id, check.checked); });

    const text = document.createElement('div');
    text.className = 'flex-grow-1';
    const title = document.createElement('div');
    title.textContent = task.title;
    if (task.done) title.className = 'text-decoration-line-through text-muted';
    const due = document.createElement('div');
    due.className = 'small text-muted';
    due.textContent = 'Due ' + formatTime(task.dueAt);
    text.appendChild(title);
    text.appendChild(due);

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn btn-sm btn-outline-danger';
    del.textContent = 'Delete';
    del.addEventListener('click', function () { deleteTask(task.id); });

    li.appendChild(check);
    li.appendChild(text);
    li.appendChild(del);
    taskList.appendChild(li);
  });
}

async function loadTasks() {
  try {
    const tasks = await api('/api/me/tasks');
    renderTasks(tasks);
  } catch (err) {
    showMessage(err.message);
  }
}

async function toggleTask(id, done) {
  try {
    await api('/api/me/tasks/' + id + '/done', { method: 'PATCH', body: { done: done } });
    await loadTasks();
    calendar.refetchEvents();
  } catch (err) {
    showMessage(err.message === 'Not found' ? 'Task not found.' : err.message);
    loadTasks();
  }
}

async function deleteTask(id) {
  try {
    await api('/api/me/tasks/' + id, { method: 'DELETE' });
    await loadTasks();
    calendar.refetchEvents();
  } catch (err) {
    showMessage(err.message);
    loadTasks();
  }
}

document.getElementById('taskForm').addEventListener('submit', async function (e) {
  e.preventDefault();
  const titleInput = document.getElementById('taskTitle');
  const dueInput = document.getElementById('taskDue');
  const title = titleInput.value.trim();
  if (!title || !dueInput.value) return;
  try {
    await api('/api/me/tasks', {
      method: 'POST',
      body: { title: title, dueAt: new Date(dueInput.value).toISOString() }
    });
    titleInput.value = '';
    dueInput.value = '';
    clearMessage();
    await loadTasks();
    calendar.refetchEvents();
  } catch (err) {
    showMessage(err.message);
  }
});

// ---------- Logout ----------

document.getElementById('logoutBtn').addEventListener('click', async function () {
  try { await api('/api/logout', { method: 'POST' }); } catch (e) { /* ignore */ }
  window.location.href = '/login.html';
});

// ---------- Start ----------

document.addEventListener('DOMContentLoaded', function () {
  calendar = new FullCalendar.Calendar(document.getElementById('calendar'), {
    initialView: window.innerWidth < 768 ? 'listMonth' : 'dayGridMonth',
    headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,listMonth' },
    height: 'auto',
    events: loadEvents,
    eventClick: function (info) {
      info.jsEvent.preventDefault();
      showDetails(info.event.extendedProps);
    }
  });
  calendar.render();
  loadTasks();
});
