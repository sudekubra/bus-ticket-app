const state = {
  token: localStorage.getItem("otobuscumm_token") || "",
  user: null,
  selectedTrip: null,
  selectedSeat: null,
  searchedTrips: { outbound: [], return: [] },
};

const els = {
  authStatus: document.getElementById("authStatus"),
  registerForm: document.getElementById("registerForm"),
  loginEmailForm: document.getElementById("loginEmailForm"),
  loginPhoneForm: document.getElementById("loginPhoneForm"),
  originSelect: document.getElementById("originSelect"),
  destinationSelect: document.getElementById("destinationSelect"),
  departureDate: document.getElementById("departureDate"),
  returnDate: document.getElementById("returnDate"),
  searchForm: document.getElementById("searchForm"),
  tripResults: document.getElementById("tripResults"),
  selectedTripInfo: document.getElementById("selectedTripInfo"),
  seatMap: document.getElementById("seatMap"),
  paymentSummary: document.getElementById("paymentSummary"),
  paymentForm: document.getElementById("paymentForm"),
  contactEmail: document.getElementById("contactEmail"),
  contactPhone: document.getElementById("contactPhone"),
  upcomingBookingList: document.getElementById("upcomingBookingList"),
  pastBookingList: document.getElementById("pastBookingList"),
  editEmailBtn: document.getElementById("editEmailBtn"),
  editPhoneBtn: document.getElementById("editPhoneBtn"),
};

function showMessage(text, isError = false) {
  const div = document.createElement("div");
  div.className = "message";
  div.style.background = isError ? "rgba(166, 63, 22, 0.95)" : "rgba(60, 37, 20, 0.94)";
  div.textContent = text;
  document.body.appendChild(div);
  setTimeout(() => div.remove(), 3200);
}

async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const response = await fetch(path, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || "Islem basarisiz.");
  return data;
}

function switchView(viewId) {
  document.querySelectorAll(".view").forEach((view) => view.classList.toggle("active", view.id === viewId));
  document.querySelectorAll(".nav-btn").forEach((button) => button.classList.toggle("active", button.dataset.view === viewId));
}

function setLoggedInUser(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem("otobuscumm_token", token);
  els.authStatus.textContent = `${user.full_name} olarak giris yapildi.`;
  els.contactEmail.value = user.email;
  els.contactPhone.value = user.phone;
  els.contactEmail.readOnly = true;
  els.contactPhone.readOnly = true;
  renderPaymentSummary();
  loadBookings();
}

function clearTripSelection() {
  state.selectedTrip = null;
  state.selectedSeat = null;
  els.selectedTripInfo.textContent = "Once bir sefer sec.";
  els.seatMap.innerHTML = "";
  renderPaymentSummary();
}

function renderPaymentSummary() {
  if (!state.selectedTrip || !state.selectedSeat) {
    els.paymentSummary.innerHTML = "<p>Sefer ve koltuk secildiginde odeme ozeti burada gorunur.</p>";
    return;
  }
  const userName = state.user ? state.user.full_name : "Misafir";
  els.paymentSummary.innerHTML = `
    <strong>${state.selectedTrip.company}</strong>
    <p>${state.selectedTrip.origin} -> ${state.selectedTrip.destination}</p>
    <p>${state.selectedTrip.travel_date} | ${state.selectedTrip.departure_time} - ${state.selectedTrip.arrival_time}</p>
    <p>Koltuk: ${state.selectedSeat.number} | Yolcu tipi: ${state.selectedSeat.gender === "female" ? "Kadin" : "Erkek"}</p>
    <p>Hesap sahibi: ${userName}</p>
    <p>Iletisim: ${els.contactEmail.value || "-"} / ${els.contactPhone.value || "-"}</p>
    <p><strong>${state.selectedTrip.price} TL</strong></p>
  `;
}

function renderTripResults() {
  const groups = [];
  if (state.searchedTrips.outbound.length) groups.push(renderTripGroup("Gidis Seferleri", state.searchedTrips.outbound));
  if (state.searchedTrips.return.length) groups.push(renderTripGroup("Donus Seferleri", state.searchedTrips.return));
  els.tripResults.innerHTML = groups.length ? groups.join("") : '<div class="empty-state">Bu secim icin sefer bulunamadi.</div>';

  document.querySelectorAll("[data-trip-id]").forEach((button) => {
    button.addEventListener("click", () => {
      const list = [...state.searchedTrips.outbound, ...state.searchedTrips.return];
      const trip = list.find((item) => item.id === button.dataset.tripId);
      if (trip) selectTrip(trip);
    });
  });
}

function renderTripGroup(title, trips) {
  return `
    <div class="trip-group">
      <h4>${title}</h4>
      ${trips.map((trip) => `
        <article class="trip-card">
          <div>
            <strong>${trip.company}</strong>
            <div class="trip-meta">${trip.origin} -> ${trip.destination}</div>
            <div class="trip-meta">${trip.travel_date} | ${trip.departure_time} - ${trip.arrival_time}</div>
            <div class="trip-meta">Sure: ${trip.duration}</div>
          </div>
          <div class="price">${trip.price} TL</div>
          <button type="button" data-trip-id="${trip.id}">Sec ve Koltuklara Git</button>
        </article>
      `).join("")}
    </div>
  `;
}

async function selectTrip(trip) {
  state.selectedTrip = trip;
  state.selectedSeat = null;
  els.selectedTripInfo.innerHTML = `
    <strong>${trip.company}</strong>
    <p>${trip.origin} -> ${trip.destination}</p>
    <p>${trip.travel_date} | ${trip.departure_time} - ${trip.arrival_time}</p>
  `;
  renderPaymentSummary();
  const data = await api(`/api/trips/${trip.id}/seats?origin=${encodeURIComponent(trip.origin)}&destination=${encodeURIComponent(trip.destination)}&travel_date=${trip.travel_date}`);
  renderSeats(data.seats);
  switchView("seatView");
}

function currentGender() {
  return document.querySelector('input[name="seatGender"]:checked').value;
}

function renderSeats(seats) {
  els.seatMap.innerHTML = "";
  seats.forEach((seat) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `seat ${seat.gender || "available"}`;
    button.textContent = seat.seat_number;
    if (state.selectedSeat?.number === seat.seat_number) button.className = "seat selected";
    if (seat.status === "occupied") {
      button.disabled = true;
      button.title = `${seat.gender === "female" ? "Kadin" : "Erkek"} yolcu icin dolu`;
    } else {
      button.addEventListener("click", () => {
        state.selectedSeat = { number: seat.seat_number, gender: currentGender() };
        renderSeats(seats);
        renderPaymentSummary();
        switchView("paymentView");
      });
    }
    els.seatMap.appendChild(button);
  });
}

async function loadCities() {
  const data = await api("/api/cities");
  const options = ['<option value="">Sehir sec</option>', ...data.cities.map((city) => `<option value="${city}">${city}</option>`)].join("");
  els.originSelect.innerHTML = options;
  els.destinationSelect.innerHTML = options;
}

async function loadCurrentUser() {
  if (!state.token) return;
  try {
    const data = await api("/api/me");
    state.user = data.user;
    setLoggedInUser(state.token, data.user);
  } catch {
    localStorage.removeItem("otobuscumm_token");
    state.token = "";
  }
}

function renderBookingCards(bookings) {
  if (!bookings.length) return '<div class="empty-state">Bu alanda bilet bulunmuyor.</div>';
  return bookings.map((booking) => `
    <article class="booking-card">
      <div>
        <strong>${booking.company}</strong>
        <div>${booking.origin} -> ${booking.destination}</div>
        <div>${booking.travel_date} | ${booking.departure_time} - ${booking.arrival_time}</div>
      </div>
      <div>
        <div>Koltuk: ${booking.seat_number}</div>
        <div>Iletisim: ${booking.contact_email}</div>
        <div>${booking.contact_phone}</div>
      </div>
      <div class="price">${booking.price} TL</div>
    </article>
  `).join("");
}

async function loadBookings() {
  if (!state.token) {
    els.upcomingBookingList.innerHTML = '<div class="empty-state">Biletleri gormek icin giris yap.</div>';
    els.pastBookingList.innerHTML = '<div class="empty-state">Biletleri gormek icin giris yap.</div>';
    return;
  }
  const data = await api("/api/bookings");
  els.upcomingBookingList.innerHTML = renderBookingCards(data.upcoming || []);
  els.pastBookingList.innerHTML = renderBookingCards(data.past || []);
}

document.querySelectorAll(".nav-btn").forEach((button) => {
  button.addEventListener("click", () => switchView(button.dataset.view));
});

document.querySelectorAll("[data-login-tab]").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-login-tab]").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    const tab = button.dataset.loginTab;
    els.loginEmailForm.classList.toggle("hidden", tab !== "email");
    els.loginPhoneForm.classList.toggle("hidden", tab !== "phone");
  });
});

els.registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const payload = Object.fromEntries(new FormData(event.target).entries());
    const data = await api("/api/auth/register", { method: "POST", body: JSON.stringify(payload) });
    setLoggedInUser(data.token, data.user);
    event.target.reset();
    showMessage("Kayit tamamlandi, hos geldin.");
    switchView("searchView");
  } catch (error) {
    showMessage(error.message, true);
  }
});

els.loginEmailForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const form = Object.fromEntries(new FormData(event.target).entries());
    const data = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ login_type: "email", ...form }) });
    setLoggedInUser(data.token, data.user);
    showMessage("E-posta ile giris basarili.");
    switchView("searchView");
  } catch (error) {
    showMessage(error.message, true);
  }
});

els.loginPhoneForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const form = Object.fromEntries(new FormData(event.target).entries());
    const data = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ login_type: "phone", ...form }) });
    setLoggedInUser(data.token, data.user);
    showMessage("Telefon ile giris basarili.");
    switchView("searchView");
  } catch (error) {
    showMessage(error.message, true);
  }
});

els.searchForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearTripSelection();
  try {
    const outbound = await api("/api/trips/search", {
      method: "POST",
      body: JSON.stringify({ origin: els.originSelect.value, destination: els.destinationSelect.value, travel_date: els.departureDate.value }),
    });
    state.searchedTrips.outbound = outbound.trips;
    if (els.returnDate.value) {
      const incoming = await api("/api/trips/search", {
        method: "POST",
        body: JSON.stringify({ origin: els.destinationSelect.value, destination: els.originSelect.value, travel_date: els.returnDate.value }),
      });
      state.searchedTrips.return = incoming.trips;
    } else {
      state.searchedTrips.return = [];
    }
    renderTripResults();
  } catch (error) {
    showMessage(error.message, true);
  }
});

document.querySelectorAll('input[name="seatGender"]').forEach((radio) => {
  radio.addEventListener("change", () => {
    if (state.selectedSeat) {
      state.selectedSeat.gender = currentGender();
      renderPaymentSummary();
    }
  });
});

els.editEmailBtn.addEventListener("click", () => {
  els.contactEmail.readOnly = false;
  els.contactEmail.focus();
});

els.editPhoneBtn.addEventListener("click", () => {
  els.contactPhone.readOnly = false;
  els.contactPhone.focus();
});

els.paymentForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!state.token) return showMessage("Once giris yapmalisin.", true);
  if (!state.selectedTrip || !state.selectedSeat) return showMessage("Once sefer ve koltuk secmelisin.", true);
  try {
    const form = Object.fromEntries(new FormData(event.target).entries());
    const payload = {
      ...form,
      trip_id: state.selectedTrip.id,
      origin: state.selectedTrip.origin,
      destination: state.selectedTrip.destination,
      travel_date: state.selectedTrip.travel_date,
      seat_number: state.selectedSeat.number,
      seat_gender: state.selectedSeat.gender,
      contact_email: els.contactEmail.value,
      contact_phone: els.contactPhone.value,
    };
    await api("/api/bookings", { method: "POST", body: JSON.stringify(payload) });
    showMessage("Bilet olusturuldu. Bildirim kuyruga gonderildi.");
    clearTripSelection();
    renderTripResults();
    await loadBookings();
    switchView("ticketsView");
  } catch (error) {
    showMessage(error.message, true);
  }
});

function setInitialDates() {
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  els.departureDate.value = today.toISOString().slice(0, 10);
  els.returnDate.value = tomorrow.toISOString().slice(0, 10);
}

async function init() {
  setInitialDates();
  await loadCities();
  await loadCurrentUser();
  await loadBookings();
}

init().catch((error) => showMessage(error.message, true));
