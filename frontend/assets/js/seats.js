import { api, showMessage } from "/static/js/api.js";
import { getTrip, setSeats, getSeats, requireTrip } from "/static/js/session.js";
import { initProtectedLayout } from "/static/js/layout.js";
import { toVisualSeatLabel, seatSortValue } from "/static/js/seat-utils.js";

const tripSummary = document.getElementById("tripSummary");
const seatMap = document.getElementById("seatMap");
const continueBtn = document.getElementById("continueBtn");
const selectedSeatsPanel = document.getElementById("selectedSeatsPanel");
const tripFeatures = document.getElementById("tripFeatures");
const MAX_TICKETS = 5;
const SEAT_ROWS = [
  ["1", null, "2", "3"],
  ["4", null, "5", "6"],
  ["7", null, "8", "9"],
  ["10", null, "11", "12"],
  ["13", null, "14", "15"],
  ["16", null, "17", "18"],
  ["19", null, "20", "21"],
  ["22", null, "23", "24"],
];

let latestSeats = [];

function renderTrip(trip) {
  tripSummary.innerHTML = `
    <div class="summary-card trip-summary-card">
      <div class="trip-headline">
        <strong>${trip.company}</strong>
        <span class="price">${trip.price} TL</span>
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
      <p class="muted">${trip.travel_date}</p>
    </div>
  `;
  tripFeatures.innerHTML = `
    <div class="feature-panel">
      <h3>Otobus ozellikleri</h3>
      <div class="feature-row">
        ${(trip.features || []).map((feature) => `<span class="feature-chip strong">${feature}</span>`).join("")}
      </div>
    </div>
  `;
}

function updateSeatSelection(seatNumber) {
  const selected = getSeats();
  const existing = selected.find((seat) => seat.number === seatNumber);
  if (existing) {
    setSeats(selected.filter((seat) => seat.number !== seatNumber));
    renderSelectedSeats();
    renderSeats();
    return;
  }
  if (selected.length >= MAX_TICKETS) {
    showMessage("Tek seferde en fazla 5 bilet alabilirsin.", true);
    return;
  }
  setSeats([...selected, { number: seatNumber, gender: "female" }]);
  renderSelectedSeats();
  renderSeats();
}

function renderSeats() {
  const selected = getSeats();
  seatMap.innerHTML = "";

  SEAT_ROWS.forEach((row) => {
    const rowDiv = document.createElement("div");
    rowDiv.className = "bus-row";

    row.forEach((visualNumber) => {
      const slot = document.createElement("div");
      slot.className = `seat-slot${visualNumber === null ? " aisle" : ""}`;

      if (visualNumber === null) {
        rowDiv.appendChild(slot);
        return;
      }

      const seat = latestSeats.find((item) => toVisualSeatLabel(item.seat_number) === visualNumber);
      if (!seat) {
        rowDiv.appendChild(slot);
        return;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = visualNumber;
      button.className = "seat horizontal";

      const picked = selected.find((item) => item.number === seat?.seat_number);
      if (seat?.status === "occupied") {
        button.classList.add(seat.gender || "");
        button.disabled = true;
        button.title = "Bu koltuk alinmis";
      } else if (picked) {
        button.classList.add("selected");
      } else {
        button.classList.add("available");
      }

      button.addEventListener("click", () => updateSeatSelection(seat.seat_number));
      slot.appendChild(button);
      rowDiv.appendChild(slot);
    });

    seatMap.appendChild(rowDiv);
  });
}

function renderSelectedSeats() {
  const selected = getSeats().sort((a, b) => seatSortValue(a.number) - seatSortValue(b.number));
  if (!selected.length) {
    selectedSeatsPanel.innerHTML = '<div class="empty-state">Devam etmeden once bir veya birden fazla koltuk sec.</div>';
    return;
  }

  selectedSeatsPanel.innerHTML = `
    <div class="selected-seat-list">
      ${selected.map((seat) => `
        <div class="selected-seat-card">
          <strong>${toVisualSeatLabel(seat.number)}</strong>
          <div class="gender-picker">
            <button type="button" class="gender-pill ${seat.gender === "female" ? "active female" : ""}" data-seat-gender="${seat.number}" data-value="female">Kadin</button>
            <button type="button" class="gender-pill ${seat.gender === "male" ? "active male" : ""}" data-seat-gender="${seat.number}" data-value="male">Erkek</button>
          </div>
          <button type="button" class="ghost-btn remove-seat-btn" data-remove-seat="${seat.number}">Kaldir</button>
        </div>
      `).join("")}
    </div>
    <p class="muted">Ayni islemde birlikte alinan yan koltuklarda kadin ve erkek yolcu birlikte secilebilir.</p>
  `;

  document.querySelectorAll("[data-seat-gender]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = getSeats().map((seat) => (
        seat.number === button.dataset.seatGender ? { ...seat, gender: button.dataset.value } : seat
      ));
      setSeats(next);
      renderSelectedSeats();
    });
  });

  document.querySelectorAll("[data-remove-seat]").forEach((button) => {
    button.addEventListener("click", () => {
      setSeats(getSeats().filter((seat) => seat.number !== button.dataset.removeSeat));
      renderSelectedSeats();
      renderSeats();
    });
  });
}

async function init() {
  await initProtectedLayout("seats");
  requireTrip();
  const trip = getTrip();
  renderTrip(trip);
  const data = await api(`/api/trips/${trip.id}/seats?origin=${encodeURIComponent(trip.origin)}&destination=${encodeURIComponent(trip.destination)}&travel_date=${trip.travel_date}`);
  latestSeats = data.seats || [];
  renderSeats();
  renderSelectedSeats();
}

continueBtn.addEventListener("click", () => {
  if (!getSeats().length) {
    showMessage("Devam etmeden once koltuk secmelisin.", true);
    return;
  }
  window.location.href = "/payment";
});

init().catch((error) => {
  if (!error.message.startsWith("redirect-")) {
    showMessage(error.message, true);
  }
});
