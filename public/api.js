async function api(path, options) {
  const opts = Object.assign({}, options || {});
  if (opts.body && typeof opts.body !== "string") {
    opts.body = JSON.stringify(opts.body);
  }
  opts.headers = Object.assign({ "Content-Type": "application/json" }, opts.headers || {});

  const response = await fetch(path, opts);

  if (response.status === 401) {
    window.location.href = "/login.html";
    throw new Error("Please log in");
  }
  if (response.status === 403) {
    throw new Error("You do not have permission to see this page");
  }

  let data = null;
  try {
    data = await response.json();
  } catch (e) {
    data = null;
  }

  if (!response.ok) {
    throw new Error((data && data.error) || "Something went wrong");
  }
  return data;
}
