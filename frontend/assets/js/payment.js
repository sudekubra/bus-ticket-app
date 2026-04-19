import { api, showMessage } from "/static/js/api.js";
import { getTrip, getSeats, clearTripState, requireTrip, requireSeats } from "/static/js/session.js";
import { initProtectedLayout } from "/static/js/layout.js";
import { toVisualSeatLabel } from "/static/js/seat-utils.js";

const paymentForm = document.getElementById("paymentForm");
const tripSummary = document.getElementById("paymentSummary");
const cardNumber = document.getElementById("cardNumber");
const cardName = document.getElementById("cardName");
const cardExpiry = document.getElementById("cardExpiry");
const cardCvv = document.getElementById("cardCvv");
const couponCode = document.getElementById("couponCode");
const applyCouponBtn = document.getElementById("applyCouponBtn");
const couponInfo = document.getElementById("couponInfo");

const previewNumber = document.getElementById("previewNumber");
const previewName = document.getElementById("previewName");
const previewExpiry = document.getElementById("previewExpiry");
let couponState = { code: "", discount: 0, finalTotal: 0 };
let currentUser = null;

function formatCardNumber(value) {
  return value.replace(/\D/g, "").slice(0, 16).replace(/(.{4})/g, "$1 ").trim();
}

function formatExpiry(value) {
  const digits = value.replace(/\D/g, "").slice(0, 4);
  if (digits.length < 3) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function isSequential(number) {
  const digits = number.replace(/\D/g, "");
  if (digits.length < 2) return false;
  const start = Number(digits[0]);
  const ascending = Array.from({ length: digits.length }, (_, index) => (start + index) % 10).join("");
  const descending = Array.from({ length: digits.length }, (_, index) => (start - index + 100) % 10).join("");
  return digits === ascending || digits === descending;
}

function explainCardProblem(number) {
  if (isSequential(number)) {
    return "Kart numarasi supheli gorundugu icin kabul edilmedi.";
  }
  return "";
}

function renderSummary(user) {
  const trip = getTrip();
  const seats = getSeats();
  const total = trip.price * seats.length;
  const finalTotal = couponState.finalTotal || total;
  tripSummary.innerHTML = `
    <div class="summary-card trip-summary-card">
      <div class="trip-headline">
        <strong>${trip.company}</strong>
        <span class="price">${finalTotal} TL</span>
      </div>
      <div class="trip-line">
        <div class="trip-time">
          <span>${trip.departure_time}</span>
          <small>${trip.origin}</small>
        </div>
        <div class="trip-track">
          <b>${trip.duration}</b>
          <i></i>
        </div>
        <div class="trip-time">
          <span>${trip.arrival_time}</span>
          <small>${trip.destination}</small>
        </div>
      </div>
      <p>${trip.travel_date}</p>
      <p>Yolcu sahibi: ${user.full_name}</p>
      <p>Koltuklar: ${seats.map((seat) => `${toVisualSeatLabel(seat.number)} (${seat.gender === "female" ? "K" : "E"})`).join(", ")}</p>
      ${couponState.discount ? `<p class="muted">Kupon indirimi: ${couponState.discount} TL</p>` : ""}
    </div>
  `;

  document.getElementById("contactEmail").value = user.email;
  document.getElementById("contactPhone").value = user.phone;
  document.getElementById("amountField").value = `${seats.length} bilet / ${finalTotal} TL`;
}

async function applyCoupon() {
  const trip = getTrip();
  const seats = getSeats();
  const total = trip.price * seats.length;
  if (!couponCode.value.trim()) {
    couponState = { code: "", discount: 0, finalTotal: total };
    couponInfo.innerHTML = "";
    renderSummary(currentUser);
    return;
  }
  const data = await api("/api/coupons/validate", {
    method: "POST",
    body: JSON.stringify({
      coupon_code: couponCode.value.trim(),
      total_price: total,
    }),
  });
  couponState = {
    code: data.coupon_code,
    discount: data.discount_amount,
    finalTotal: data.final_total,
  };
  couponInfo.innerHTML = `<div class="coupon-success">Kupon uygulandi. Indirim: ${data.discount_amount} TL</div>`;
  renderSummary(currentUser);
}

function syncPreview() {
  previewNumber.textContent = cardNumber.value || "#### #### #### ####";
  previewName.textContent = cardName.value || "KART SAHIBI";
  previewExpiry.textContent = cardExpiry.value || "AA/YY";
}

cardNumber.addEventListener("input", () => {
  cardNumber.value = formatCardNumber(cardNumber.value);
  syncPreview();
});

cardExpiry.addEventListener("input", () => {
  cardExpiry.value = formatExpiry(cardExpiry.value);
  syncPreview();
});

cardName.addEventListener("input", syncPreview);

cardCvv.addEventListener("input", () => {
  cardCvv.value = cardCvv.value.replace(/\D/g, "").slice(0, 3);
});

applyCouponBtn.addEventListener("click", async () => {
  try {
    await applyCoupon();
  } catch (error) {
    couponState = { code: "", discount: 0, finalTotal: 0 };
    couponInfo.innerHTML = `<div class="coupon-error">${error.message}</div>`;
    renderSummary(currentUser);
  }
});

paymentForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const trip = getTrip();
    const seats = getSeats();
    const form = Object.fromEntries(new FormData(paymentForm).entries());
    const normalizedCard = cardNumber.value.replace(/\s/g, "");

    if (normalizedCard.length !== 16) {
      throw new Error("Kart numarasi 16 haneli olmali.");
    }
    const cardProblem = explainCardProblem(normalizedCard);
    if (cardProblem) {
      throw new Error(cardProblem);
    }
    if (cardExpiry.value.length !== 5) {
      throw new Error("Son kullanma tarihi AA/YY formatinda olmali.");
    }
    if (cardCvv.value.length !== 3) {
      throw new Error("CVV 3 haneli olmali.");
    }

    await api("/api/bookings", {
      method: "POST",
      body: JSON.stringify({
        trip_id: trip.id,
        origin: trip.origin,
        destination: trip.destination,
        travel_date: trip.travel_date,
        passengers: seats.map((seat) => ({
          seat_number: seat.number,
          seat_gender: seat.gender,
        })),
        payment_method: "card",
        contact_email: form.contact_email,
        contact_phone: form.contact_phone,
        coupon_code: couponState.code || couponCode.value.trim() || null,
        payment_card: {
          card_holder: cardName.value.trim(),
          card_number: normalizedCard,
          expiry: cardExpiry.value,
          cvv: cardCvv.value,
        },
      }),
    });

    sessionStorage.setItem("otobus_last_order", JSON.stringify({
      company: trip.company,
      origin: trip.origin,
      destination: trip.destination,
      travel_date: trip.travel_date,
      seat_count: seats.length,
    }));
    clearTripState();
    showMessage("Odeme tamamlandi ve biletler olusturuldu.");
    setTimeout(() => {
      window.location.href = "/success";
    }, 250);
  } catch (error) {
    showMessage(error.message, true);
  }
});

async function init() {
  const user = await initProtectedLayout("payment");
  currentUser = user;
  requireTrip();
  requireSeats();
  couponState = { code: "", discount: 0, finalTotal: 0 };
  renderSummary(user);
  syncPreview();
}

init().catch((error) => {
  if (!error.message.startsWith("redirect-")) {
    showMessage(error.message, true);
  }
});
