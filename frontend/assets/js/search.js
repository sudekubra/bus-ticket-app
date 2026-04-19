import { api, showMessage } from "/static/js/api.js";
import { setTrip, clearTripState } from "/static/js/session.js";
import { initProtectedLayout } from "/static/js/layout.js";

const searchForm = document.getElementById("searchForm");
const originSelect = document.getElementById("origin");
const destinationSelect = document.getElementById("destination");
const travelDate = document.getElementById("travelDate");
const results = document.getElementById("tripResults");
const calendarNotes = document.getElementById("calendarNotes");
let latestTrips = [];
const SPECIAL_DATES = [
  { date: "2026-01-01", title: "Yilbasi", note: "Tatilden donus yogunlugu olabilir." },
  { date: "2026-03-20", title: "Ramazan Bayrami Arifesi", note: "Aksam seferlerinde yogunluk artabilir." },
  { date: "2026-03-21", title: "Ramazan Bayrami 1. Gun", note: "Seferler hizli dolabilir." },
  { date: "2026-03-22", title: "Ramazan Bayrami 2. Gun", note: "Aile ziyaretleri nedeniyle yogunluk olabilir." },
  { date: "2026-03-23", title: "Ramazan Bayrami 3. Gun", note: "Donus seferleri hizla dolabilir." },
  { date: "2026-04-23", title: "23 Nisan", note: "Resmi tatil oldugu icin gunduz seferleri hareketli olabilir." },
  { date: "2026-05-01", title: "1 Mayis", note: "Sehir ici ulasimda yogunluk olabilir." },
  { date: "2026-05-19", title: "19 Mayis", note: "Hafta sonu baglantili seferler hizli dolabilir." },
  { date: "2026-05-26", title: "Kurban Bayrami Arifesi", note: "Bayram oncesi yogunluk beklenir." },
  { date: "2026-05-27", title: "Kurban Bayrami 1. Gun", note: "Sabah ve gece seferleri dolu olabilir." },
  { date: "2026-05-28", title: "Kurban Bayrami 2. Gun", note: "Sefer saatleri icin erken rezervasyon iyi olur." },
  { date: "2026-05-29", title: "Kurban Bayrami 3. Gun", note: "Aksam saatlerinde ek talep olabilir." },
  { date: "2026-05-30", title: "Kurban Bayrami 4. Gun", note: "Donus yolculuklari baslayabilir." },
  { date: "2026-07-15", title: "15 Temmuz", note: "Resmi tatil etkisiyle planlama degisebilir." },
  { date: "2026-08-30", title: "30 Agustos", note: "Uzun hafta sonu yogunlugu olabilir." },
  { date: "2026-10-28", title: "29 Ekim Arifesi", note: "Aksam saatleri daha yogun olabilir." },
  { date: "2026-10-29", title: "29 Ekim", note: "Resmi tatil nedeniyle seferler hizli dolabilir." },
];

function optionMarkup(cities) {
  return ['<option value="">Seciniz</option>', ...cities.map((city) => `<option value="${city}">${city}</option>`)].join("");
}

function formatDateLabel(value) {
  const [year, month, day] = value.split("-").map(Number);
  return `${day}.${String(month).padStart(2, "0")}.${year}`;
}

function renderCalendarNotes() {
  if (!travelDate.value) {
    calendarNotes.innerHTML = '<div class="empty-state">Tarih sectiginde o doneme ait notlar burada gorunecek.</div>';
    return;
  }

  const selected = new Date(`${travelDate.value}T00:00:00`);
  const matches = SPECIAL_DATES
    .map((item) => {
      const eventDate = new Date(`${item.date}T00:00:00`);
      const diffDays = Math.round((eventDate - selected) / (1000 * 60 * 60 * 24));
      return { ...item, diffDays };
    })
    .filter((item) => Math.abs(item.diffDays) <= 21)
    .sort((a, b) => Math.abs(a.diffDays) - Math.abs(b.diffDays))
    .slice(0, 4);

  if (!matches.length) {
    const monthMatches = SPECIAL_DATES.filter((item) => item.date.slice(0, 7) === travelDate.value.slice(0, 7)).slice(0, 3);
    if (!monthMatches.length) {
      calendarNotes.innerHTML = '<div class="empty-state">Bu tarihin yakininda tanimli ozel gun notu bulunmuyor.</div>';
      return;
    }
    calendarNotes.innerHTML = monthMatches.map((item) => `
      <article class="calendar-note-item">
        <strong>${item.title}</strong>
        <span>${formatDateLabel(item.date)}</span>
        <p>${item.note}</p>
      </article>
    `).join("");
    return;
  }

  calendarNotes.innerHTML = matches.map((item) => `
    <article class="calendar-note-item">
      <strong>${item.title}</strong>
      <span>${formatDateLabel(item.date)}</span>
      <p>${item.note}</p>
    </article>
  `).join("");
}

function renderTrips(trips) {
  latestTrips = trips;
  if (!trips.length) {
    results.innerHTML = '<div class="empty-state">Bu arama icin sefer bulunamadi.</div>';
    return;
  }

  results.innerHTML = trips.map((trip, index) => `
    <article class="trip-card">
      <div class="trip-main">
        <strong>${trip.company}</strong>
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
        <p class="muted">${trip.travel_date} tarihli sefer</p>
        <div class="feature-row">
          ${(trip.features || []).map((feature) => `<span class="feature-chip">${feature}</span>`).join("")}
        </div>
      </div>
      <div class="price">${trip.price} TL</div>
      <button class="primary-btn" type="button" data-trip-index="${index}">Koltuk Sec</button>
    </article>
  `).join("");

  document.querySelectorAll("[data-trip-index]").forEach((button) => {
    button.addEventListener("click", () => {
      setTrip(latestTrips[Number(button.dataset.tripIndex)]);
      showMessage("Sefer secildi.");
      window.location.href = "/seats";
    });
  });
}

async function init() {
  await initProtectedLayout("search");
  clearTripState();
  const today = new Date().toISOString().slice(0, 10);
  travelDate.value = today;
  travelDate.min = today;
  renderCalendarNotes();

  const data = await api("/api/cities");
  const options = optionMarkup(data.cities);
  originSelect.innerHTML = options;
  destinationSelect.innerHTML = options;
}

searchForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    if (travelDate.value < travelDate.min) {
      throw new Error("Gecmis tarihe bilet aranamaz.");
    }
    const payload = {
      origin: originSelect.value,
      destination: destinationSelect.value,
      travel_date: travelDate.value,
    };
    const data = await api("/api/trips/search", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    renderTrips(data.trips || []);
  } catch (error) {
    showMessage(error.message, true);
  }
});

travelDate.addEventListener("input", renderCalendarNotes);

init().catch((error) => {
  if (error.message !== "redirect-login") {
    showMessage(error.message, true);
  }
});
