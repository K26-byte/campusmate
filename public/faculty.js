const messageBox = document.getElementById('message');

function showMessage(text, type) {
  messageBox.textContent = text;
  messageBox.className = 'alert alert-' + type;
}

// One helper for all requests. 401 goes to login.
async function api(path, options) {
  const opts = options || {};
  opts.headers = { 'Content-Type': 'application/json' };
  if (opts.body) opts.body = JSON.stringify(opts.body);

  const res = await fetch(path, opts);
  if (res.status === 401) {
    window.location.href = '/login.html';
    throw new Error('Not logged in');
  }
  const data = await res.json().catch(function () { return {}; });
  if (res.status === 403) {
    throw new Error('Not allowed. Check that you teach this course.');
  }
  if (!res.ok) {
    let text = data.error || 'Something went wrong.';
    if (data.details) text += ' ' + JSON.stringify(data.details);
    throw new Error(text);
  }
  return data;
}

// Students should not be on this page. Also shows Admin or Faculty in the top bar.
async function checkRole() {
  try {
    const me = await api('/api/me');
    if (me.role === 'student') {
      window.location.href = '/dashboard.html';
      return;
    }
    const label = me.role === 'admin' ? 'Admin' : 'Faculty';
    document.getElementById('brandTitle').textContent = 'CampusMate - ' + label;
    document.title = 'Post announcement - ' + label;
  } catch (err) {
    // api() already handled the login redirect
  }
}

document.getElementById('announceForm').addEventListener('submit', async function (e) {
  e.preventDefault();

  const body = {
    title: document.getElementById('title').value.trim(),
    body: document.getElementById('body').value.trim()
  };

  // Only send the targets that are filled in.
  const department = document.getElementById('department').value.trim();
  const section = document.getElementById('section').value.trim();
  const year = document.getElementById('year').value;
  const courseId = document.getElementById('courseId').value;

  if (department) body.targetDepartment = department;
  if (section) body.targetSection = section;
  if (year) body.targetYear = Number(year);
  if (courseId) body.targetCourseId = Number(courseId);

  try {
    await api('/api/announcements', { method: 'POST', body: body });
    showMessage('Announcement posted.', 'success');
    document.getElementById('announceForm').reset();
  } catch (err) {
    showMessage(err.message, 'danger');
  }
});

document.getElementById('logoutBtn').addEventListener('click', async function () {
  try { await api('/api/logout', { method: 'POST' }); } catch (e) {}
  window.location.href = '/login.html';
});

checkRole();