import { api, showMessage } from "/static/js/api.js";
import { setSession, getToken } from "/static/js/session.js";

if (getToken()) {
  window.location.href = "/search";
}

const registerForm = document.getElementById("registerForm");

function cleanPayload(entries) {
  return Object.fromEntries(
    Object.entries(entries).map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]),
  );
}

registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const payload = cleanPayload(Object.fromEntries(new FormData(registerForm).entries()));
    const data = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setSession(data.token, data.user);
    showMessage("Hesap olusturuldu ve giris yapildi.");
    registerForm.reset();
    setTimeout(() => {
      window.location.href = "/search";
    }, 250);
  } catch (error) {
    showMessage(error.message, true);
  }
});
