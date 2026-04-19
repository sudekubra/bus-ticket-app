import { showMessage } from "/static/js/api.js";
import { initProtectedLayout } from "/static/js/layout.js";

const successSummary = document.getElementById("successSummary");
const successFeedback = document.getElementById("successFeedback");
const reviewYes = document.getElementById("appReviewYes");
const reviewNo = document.getElementById("appReviewNo");

function getLastOrder() {
  const raw = sessionStorage.getItem("otobus_last_order");
  return raw ? JSON.parse(raw) : null;
}

function renderSummary() {
  const order = getLastOrder();
  if (!order) {
    successSummary.textContent = "Biletinizi Biletlerim sayfasindan kontrol edebilirsiniz. Iyi yolculuklar.";
    return;
  }
  successSummary.textContent = `${order.company} firmasi icin ${order.travel_date} tarihli ${order.origin} - ${order.destination} yolculugunuz hazir. Biletinizi Biletlerim sayfasindan kontrol edebilirsiniz. Iyi yolculuklar.`;
}

function setFeedback(message, positive = true) {
  successFeedback.innerHTML = `<div class="${positive ? "coupon-success" : "coupon-error"}">${message}</div>`;
}

async function init() {
  await initProtectedLayout();
  renderSummary();

  reviewYes.addEventListener("click", () => {
    localStorage.setItem("otobus_app_review_choice", "yes");
    setFeedback("Tesekkurler. Gorusunu daha sonra detayli degerlendirme alaninda alabiliriz.");
  });

  reviewNo.addEventListener("click", () => {
    localStorage.setItem("otobus_app_review_choice", "no");
    setFeedback("Sorun degil. Diledigin zaman tekrar degerlendirebilirsin.", false);
  });
}

init().catch((error) => {
  showMessage(error.message, true);
});
