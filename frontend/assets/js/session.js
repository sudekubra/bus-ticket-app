const USER_KEY = "otobus_user";
const TRIP_KEY = "otobus_selected_trip";
const SEAT_KEY = "otobus_selected_seats";
const TOKEN_KEY = "otobus_token";

export function setSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function getUser() {
  const raw = localStorage.getItem(USER_KEY);
  return raw ? JSON.parse(raw) : null;
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  clearTripState();
}

export function setTrip(trip) {
  sessionStorage.setItem(TRIP_KEY, JSON.stringify(trip));
  sessionStorage.removeItem(SEAT_KEY);
}

export function getTrip() {
  const raw = sessionStorage.getItem(TRIP_KEY);
  return raw ? JSON.parse(raw) : null;
}

export function setSeats(seats) {
  sessionStorage.setItem(SEAT_KEY, JSON.stringify(seats));
}

export function getSeats() {
  const raw = sessionStorage.getItem(SEAT_KEY);
  return raw ? JSON.parse(raw) : [];
}

export function clearTripState() {
  sessionStorage.removeItem(TRIP_KEY);
  sessionStorage.removeItem(SEAT_KEY);
}

export function requireAuth() {
  if (!getToken()) {
    window.location.href = "/login";
    throw new Error("redirect-login");
  }
}

export function requireTrip() {
  if (!getTrip()) {
    window.location.href = "/search";
    throw new Error("redirect-search");
  }
}

export function requireSeats() {
  if (!getSeats().length) {
    window.location.href = "/seats";
    throw new Error("redirect-seats");
  }
}
