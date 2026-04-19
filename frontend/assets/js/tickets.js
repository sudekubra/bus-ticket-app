import { api, showMessage } from "/static/js/api.js";
import { initProtectedLayout } from "/static/js/layout.js";
import { toVisualSeatLabel } from "/static/js/seat-utils.js";

const upcomingList = document.getElementById("upcomingList");
const pastList = document.getElementById("pastList");
const openedList = document.getElementById("openedList");
const couponList = document.getElementById("couponList");
const RATING_KEY = "otobus_trip_ratings";

function buildPnr(booking) {
  if (booking.pnr) {
    return booking.pnr;
  }
  const seed = `${booking.trip_id}${booking.created_at}${booking.contact_phone}`.replace(/[^A-Za-z0-9]/g, "");
  return seed.slice(0, 8).toUpperCase();
}

function buildQrMarkup(booking) {
  const pattern = `${booking.trip_id}${booking.platform}${booking.passenger_count}`;
  const cells = Array.from({ length: 49 }, (_, index) => {
    const charCode = pattern.charCodeAt(index % pattern.length) || 0;
    const active = (charCode + index) % 3 !== 0;
    return `<span class="qr-cell${active ? " active" : ""}"></span>`;
  }).join("");
  return `<div class="qr-grid" aria-label="QR">${cells}</div>`;
}

function getRatings() {
  const raw = localStorage.getItem(RATING_KEY);
  return raw ? JSON.parse(raw) : {};
}

function saveRating(pnr, score) {
  const ratings = getRatings();
  ratings[pnr] = score;
  localStorage.setItem(RATING_KEY, JSON.stringify(ratings));
}

function renderPastRating(booking) {
  const pnr = buildPnr(booking);
  const savedScore = getRatings()[pnr];
  return `
    <div class="trip-rating-box" data-rating-box="${pnr}">
      <div class="trip-rating-head">
        <strong>Yolculugu degerlendir</strong>
        <span class="muted">${savedScore ? `Secilen puan: ${savedScore}/5` : "1 ile 5 arasinda puan verebilirsin."}</span>
      </div>
      <div class="rating-chip-row">
        ${[1, 2, 3, 4, 5].map((score) => `
          <button
            type="button"
            class="rating-chip ${savedScore === score ? "active" : ""}"
            data-rating-pnr="${pnr}"
            data-rating-score="${score}"
          >${score}</button>
        `).join("")}
      </div>
    </div>
  `;
}

function groupBookings(bookings) {
  const groups = new Map();

  bookings.forEach((booking) => {
    const groupKey = booking.booking_group_id || booking.id;

    if (!groups.has(groupKey)) {
      groups.set(groupKey, {
        ...booking,
        booking_group_id: booking.booking_group_id || booking.id,
        seats: [],
        total_price: 0,
        passenger_count: 0,
      });
    }

    const group = groups.get(groupKey);
    group.seats.push({
      seat_number: booking.seat_number,
      seat_gender: booking.seat_gender,
    });
    group.total_price += Number(booking.price || 0);
    group.passenger_count += 1;
  });

  return [...groups.values()].map((group) => ({
    ...group,
    seats: group.seats.sort((a, b) => a.seat_number.localeCompare(b.seat_number, "tr")),
  }));
}

function seatBadgeMarkup(seat) {
  return `
    <span class="ticket-seat-badge ${seat.seat_gender}">
      ${toVisualSeatLabel(seat.seat_number)} ${seat.seat_gender === "female" ? "K" : "E"}
    </span>
  `;
}

function printableTicketHtml(booking) {
  const seats = booking.seats.map((seat) => `
    <span class="seat ${seat.seat_gender}">
      ${toVisualSeatLabel(seat.seat_number)} ${seat.seat_gender === "female" ? "K" : "E"}
    </span>
  `).join("");

  return `<!DOCTYPE html>
  <html lang="tr">
  <head>
    <meta charset="UTF-8">
    <title>Bilet ${buildPnr(booking)}</title>
    <style>
      body { font-family: Segoe UI, sans-serif; margin: 0; padding: 32px; background: #f5f8ff; color: #162033; }
      .sheet { max-width: 860px; margin: 0 auto; background: #fff; border: 1px solid #d9e3f6; border-radius: 24px; padding: 28px; }
      .head { display: grid; grid-template-columns: 140px 1fr auto; gap: 18px; align-items: start; }
      .qr { width: 92px; height: 92px; display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; padding: 8px; background: #f4f8ff; border: 1px solid #d7e2fb; border-radius: 14px; }
      .qr span { border-radius: 2px; background: rgba(17,60,166,.08); }
      .qr .active { background: #18398f; }
      .pnr { color: #60708b; font-size: 12px; letter-spacing: .12em; }
      .pnr strong { display: block; color: #113ca6; font-size: 22px; letter-spacing: normal; margin-top: 8px; }
      .price { font-size: 32px; color: #113ca6; font-weight: 800; }
      .line { display: grid; grid-template-columns: auto 1fr auto; gap: 14px; align-items: center; margin: 24px 0; }
      .time span { display: block; font-size: 30px; font-weight: 800; }
      .time small { color: #60708b; }
      .track { text-align: center; color: #113ca6; font-weight: 700; }
      .track i { display:block; height:2px; background: linear-gradient(90deg,#bfd2ff,#1f5eff,#19a881); margin-top: 8px; }
      .meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 20px 0; }
      .box { border:1px solid #d9e3f6; border-radius: 16px; padding: 14px; background:#fbfdff; }
      .box span { display:block; color:#60708b; font-size:12px; margin-bottom:6px; }
      .seats { display:flex; flex-wrap:wrap; gap:10px; margin-top: 18px; }
      .seat { padding:10px 12px; border-radius:999px; font-weight:700; border:1px solid #d5e1fb; background:#edf3ff; color:#113ca6; }
      .seat.female { background:#ffe2ec; color:#8f2f5d; border-color:#f8bfd0; }
      .seat.male { background:#ddecff; color:#245b9f; border-color:#bad8ff; }
      .foot { margin-top: 22px; color: #60708b; font-size: 14px; display:flex; justify-content:space-between; gap:12px; }
      @media print { body { padding: 0; background: #fff; } .sheet { border: 0; } }
    </style>
  </head>
  <body>
    <div class="sheet">
      <div class="head">
        <div>
          <div class="pnr">PNR<strong>${buildPnr(booking)}</strong></div>
        </div>
        <div>
          <h1 style="margin:0 0 6px 0;">${booking.company}</h1>
          <div style="color:#60708b;">${booking.travel_date}</div>
        </div>
        <div class="price">${booking.total_price} TL</div>
      </div>
      <div class="line">
        <div class="time"><span>${booking.departure_time}</span><small>${booking.origin}</small></div>
        <div class="track">${booking.duration}<i></i></div>
        <div class="time"><span>${booking.arrival_time}</span><small>${booking.destination}</small></div>
      </div>
      <div class="meta">
        <div class="box"><span>Kalkis otogari</span><strong>${booking.origin_terminal || `${booking.origin} Otogari`}</strong></div>
        <div class="box"><span>Varis otogari</span><strong>${booking.destination_terminal || `${booking.destination} Otogari`}</strong></div>
        <div class="box"><span>Peron</span><strong>${booking.platform || "-"}</strong></div>
      </div>
      <div class="box"><span>Yolcu bilgisi</span><strong>${booking.passenger_count} yolcu</strong><div class="seats">${seats}</div></div>
      <div class="foot">
        <span>Telefon: ${booking.contact_phone}</span>
        <span>${booking.payment_method === "card" ? "Kart odemesi" : "Transfer"}</span>
      </div>
    </div>
    <script>
      const pattern = ${JSON.stringify(`${booking.trip_id}${booking.platform}${booking.passenger_count}`)};
      const qr = document.createElement('div');
      qr.className = 'qr';
      Array.from({ length: 49 }, (_, index) => {
        const span = document.createElement('span');
        const charCode = pattern.charCodeAt(index % pattern.length) || 0;
        if ((charCode + index) % 3 !== 0) span.className = 'active';
        qr.appendChild(span);
      });
      document.querySelector('.head').prepend(qr);
      window.onload = () => window.print();
    </script>
  </body>
  </html>`;
}

function openPrintableTicket(booking) {
  const popup = window.open("", "_blank", "width=960,height=760");
  if (!popup) {
    showMessage("Pop-up engellendi. Lutfen bu site icin izin ver.", true);
    return;
  }
  popup.document.open();
  popup.document.write(printableTicketHtml(booking));
  popup.document.close();
}

function renderBookings(target, bookings, emptyText) {
  if (!bookings.length) {
    target.innerHTML = `<div class="empty-state">${emptyText}</div>`;
    return;
  }

  const grouped = groupBookings(bookings);
  target.innerHTML = grouped.map((booking) => `
    <article class="ticket-group-card">
      <div class="ticket-stub">
        <div class="ticket-pnr">
          <span>PNR</span>
          <strong>${buildPnr(booking)}</strong>
        </div>
        ${buildQrMarkup(booking)}
      </div>

      <div class="ticket-group-main">
        <div class="ticket-group-head">
          <div>
            <strong>${booking.company}</strong>
            <p class="muted">${booking.travel_date}</p>
          </div>
          <div class="price">${booking.total_price} TL</div>
        </div>

        <div class="trip-line">
          <div class="trip-time">
            <span>${booking.departure_time}</span>
            <small>${booking.origin}</small>
          </div>
          <div class="trip-track">
            <b>${booking.duration}</b>
            <i></i>
          </div>
          <div class="trip-time">
            <span>${booking.arrival_time}</span>
            <small>${booking.destination}</small>
          </div>
        </div>

        <div class="ticket-meta-grid">
          <div class="ticket-meta-box">
            <span>Kalkis otogari</span>
            <strong>${booking.origin_terminal || `${booking.origin} Otogari`}</strong>
          </div>
          <div class="ticket-meta-box">
            <span>Varis otogari</span>
            <strong>${booking.destination_terminal || `${booking.destination} Otogari`}</strong>
          </div>
          <div class="ticket-meta-box">
            <span>Peron</span>
            <strong>${booking.platform || "-"}</strong>
          </div>
        </div>
      </div>

      <div class="ticket-group-side">
        <p><strong>${booking.passenger_count}</strong> yolcu</p>
        <p class="muted">${booking.payment_method === "card" ? "Kart odemesi" : "Transfer"}</p>
        <p class="muted">${booking.contact_phone}</p>
        <p class="muted">PNR: ${buildPnr(booking)}</p>
        <button type="button" class="secondary-btn ticket-download-btn" data-ticket-key="${buildPnr(booking)}">PDF indir</button>
        ${target === upcomingList ? `<button type="button" class="ghost-btn ticket-open-btn" data-open-key="${booking.booking_group_id}">Aciga al</button>` : ""}
      </div>

      <div class="ticket-seat-row">
        ${booking.seats.map(seatBadgeMarkup).join("")}
      </div>

      ${target === pastList ? renderPastRating(booking) : ""}
    </article>
  `).join("");

  grouped.forEach((booking) => {
    const button = target.querySelector(`[data-ticket-key="${buildPnr(booking)}"]`);
    if (button) {
      button.addEventListener("click", () => openPrintableTicket(booking));
    }
    const openButton = target.querySelector(`[data-open-key="${booking.booking_group_id}"]`);
    if (openButton) {
      openButton.addEventListener("click", async () => {
        try {
          const data = await api(`/api/bookings/${booking.booking_group_id}/open`, { method: "POST" });
          showMessage(`Bilet aciga alindi. Kupon: ${data.coupon_code}`);
          await init();
        } catch (error) {
          showMessage(error.message, true);
        }
      });
    }
  });

  if (target === pastList) {
    target.querySelectorAll("[data-rating-pnr]").forEach((button) => {
      button.addEventListener("click", () => {
        const pnr = button.dataset.ratingPnr;
        const score = Number(button.dataset.ratingScore);
        saveRating(pnr, score);
        showMessage(`Yolculuk degerlendirmen kaydedildi: ${score}/5`);
        renderBookings(target, bookings, emptyText);
      });
    });
  }
}

function renderCoupons(coupons) {
  if (!coupons.length) {
    couponList.innerHTML = '<div class="empty-state">Henuz kuponun yok.</div>';
    return;
  }
  couponList.innerHTML = coupons.map((coupon) => `
    <article class="coupon-card ${coupon.status}">
      <div>
        <span class="muted">Kupon kodu</span>
        <strong>${coupon.code}</strong>
      </div>
      <div>
        <span class="muted">Tutar</span>
        <strong>${coupon.amount} TL</strong>
      </div>
      <div>
        <span class="muted">Durum</span>
        <strong>${coupon.status === "active" ? "Aktif" : "Kullanildi"}</strong>
      </div>
      <div>
        <span class="muted">Bagli islem</span>
        <strong>${(coupon.booking_group_id || "").slice(0, 8).toUpperCase() || "-"}</strong>
      </div>
    </article>
  `).join("");
}

async function init() {
  await initProtectedLayout("tickets");
  const data = await api("/api/bookings");
  renderBookings(upcomingList, data.upcoming || [], "Yaklasan biletin yok.");
  renderBookings(pastList, data.past || [], "Gecmis biletin yok.");
  renderBookings(openedList, data.opened || [], "Aciga alinmis bilet yok.");
  renderCoupons(data.coupons || []);
}

init().catch((error) => {
  showMessage(error.message, true);
});
