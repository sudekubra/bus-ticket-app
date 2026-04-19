import { api, showMessage } from "/static/js/api.js";
import { setSession, getToken } from "/static/js/session.js";

if (getToken()) {
  window.location.href = "/search";
}

const loginForm = document.getElementById("loginForm");

function cleanPayload(entries) {
  return Object.fromEntries(
    Object.entries(entries).map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]),
  );
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const payload = cleanPayload(Object.fromEntries(new FormData(loginForm).entries()));
    const data = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setSession(data.token, data.user);
    showMessage("Giris basarili.");
    setTimeout(() => {
      window.location.href = "/search";
    }, 250);
  } catch (error) {
    showMessage(error.message, true);
  }
});
