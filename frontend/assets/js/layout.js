import { api, showMessage } from "/static/js/api.js";
import { clearSession, getUser, requireAuth } from "/static/js/session.js";

export async function initProtectedLayout(currentPage) {
  requireAuth();
  let user = getUser();
  try {
    const data = await api("/api/me");
    user = data.user;
    localStorage.setItem("otobus_user", JSON.stringify(user));
  } catch (error) {
    clearSession();
    window.location.href = "/login";
    throw error;
  }

  const userName = document.getElementById("userName");
  if (userName) userName.textContent = user.full_name;

  document.querySelectorAll("[data-nav]").forEach((link) => {
    link.classList.toggle("active", link.dataset.nav === currentPage);
  });

  const logoutButton = document.getElementById("logoutBtn");
  if (logoutButton) {
    logoutButton.addEventListener("click", () => {
      clearSession();
      showMessage("Cikis yapildi.");
      setTimeout(() => {
        window.location.href = "/login";
      }, 250);
    });
  }

  return user;
}
