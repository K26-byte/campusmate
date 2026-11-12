const form = document.getElementById("loginForm");
const errorBox = document.getElementById("error");

form.addEventListener("submit", async function (event) {
  event.preventDefault();
  errorBox.classList.add("d-none");

  const email = document.getElementById("email").value;
  const password = document.getElementById("password").value;

  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password })
    });

    const data = await response.json();

    if (!response.ok) {
      errorBox.textContent = data.error || "Login failed";
      errorBox.classList.remove("d-none");
      return;
    }

    // Placeholder: will be fixed after we read the handoff file
    if (data.role === "faculty") {
      window.location.href = "/faculty.html";
    } else {
      window.location.href = "/dashboard.html";
    }
  } catch (err) {
    errorBox.textContent = "Could not reach the server";
    errorBox.classList.remove("d-none");
  }
});
