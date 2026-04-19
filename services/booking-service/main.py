import asyncio
import hashlib
import json
import os
import sqlite3
import uuid
from contextlib import closing
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Literal

from aiokafka import AIOKafkaProducer
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr, Field
from redis import Redis
from redis.exceptions import RedisError

APP_NAME = "Otobuscumm"
KAFKA_BOOTSTRAP = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "kafka:9092")
KAFKA_TOPIC = os.getenv("KAFKA_TOPIC", "booking_topic")
REDIS_URL = os.getenv("REDIS_URL", "redis://redis:6379/0")
SESSION_TTL_SECONDS = 60 * 60 * 24 * 7

BASE_DIR = Path(__file__).resolve().parent
DATABASE_PATH = Path(os.getenv("DATABASE_PATH", BASE_DIR / "data" / "app.db"))
DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)

BUS_COMPANIES = [
    "Pamukkale Turizm",
    "Metro Turizm",
    "Kamil Koc",
    "Varan",
    "Anadolu Ulasim",
    "Kutahyalilar",
]

DEPARTURE_SLOTS = [
    "06:30",
    "09:00",
    "11:45",
    "14:15",
    "17:40",
    "21:30",
]

TURKEY_CITIES = [
    "Adana", "Adiyaman", "Afyonkarahisar", "Agri", "Amasya", "Ankara", "Antalya", "Artvin",
    "Aydin", "Balikesir", "Bilecik", "Bingol", "Bitlis", "Bolu", "Burdur", "Bursa",
    "Canakkale", "Cankiri", "Corum", "Denizli", "Diyarbakir", "Edirne", "Elazig", "Erzincan",
    "Erzurum", "Eskisehir", "Gaziantep", "Giresun", "Gumushane", "Hakkari", "Hatay", "Isparta",
    "Mersin", "Istanbul", "Izmir", "Kars", "Kastamonu", "Kayseri", "Kirklareli", "Kirsehir",
    "Kocaeli", "Konya", "Kutahya", "Malatya", "Manisa", "Kahramanmaras", "Mardin", "Mugla",
    "Mus", "Nevsehir", "Nigde", "Ordu", "Rize", "Sakarya", "Samsun", "Siirt",
    "Sinop", "Sivas", "Tekirdag", "Tokat", "Trabzon", "Tunceli", "Sanliurfa", "Usak",
    "Van", "Yozgat", "Zonguldak", "Aksaray", "Bayburt", "Karaman", "Kirikkale", "Batman",
    "Sirnak", "Bartin", "Ardahan", "Igdir", "Yalova", "Karabuk", "Kilis", "Osmaniye", "Duzce",
]

SEAT_LAYOUT = [
    ["1A", "1B", "1C"],
    ["2A", "2B", "2C"],
    ["3A", "3B", "3C"],
    ["4A", "4B", "4C"],
    ["5A", "5B", "5C"],
    ["6A", "6B", "6C"],
    ["7A", "7B", "7C"],
    ["8A", "8B", "8C"],
]

SEAT_NEIGHBORS = {}
for row in SEAT_LAYOUT:
    SEAT_NEIGHBORS[row[0]] = None
    SEAT_NEIGHBORS[row[1]] = row[2]
    SEAT_NEIGHBORS[row[2]] = row[1]


class RegisterPayload(BaseModel):
    first_name: str = Field(min_length=2, max_length=40)
    last_name: str = Field(min_length=2, max_length=40)
    email: EmailStr
    phone: str = Field(min_length=10, max_length=20)
    password: str = Field(min_length=6, max_length=80)


class LoginPayload(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=80)


class PassengerPayload(BaseModel):
    seat_number: str
    seat_gender: Literal["female", "male"]


class PaymentCardPayload(BaseModel):
    card_holder: str = Field(min_length=3, max_length=80)
    card_number: str = Field(min_length=16, max_length=19)
    expiry: str = Field(min_length=5, max_length=5)
    cvv: str = Field(min_length=3, max_length=3)


class TripSearchPayload(BaseModel):
    origin: str
    destination: str
    travel_date: str


class BookingPayload(BaseModel):
    trip_id: str
    origin: str
    destination: str
    travel_date: str
    passengers: list[PassengerPayload] = Field(min_length=1, max_length=5)
    payment_method: Literal["card", "transfer"] = "card"
    contact_email: EmailStr
    contact_phone: str = Field(min_length=10, max_length=20)
    payment_card: PaymentCardPayload
    coupon_code: str | None = None


app = FastAPI(title=APP_NAME)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

resolved_file = Path(__file__).resolve()
candidate_dirs = [resolved_file.parent / "frontend"]
candidate_dirs.extend(parent / "frontend" for parent in resolved_file.parents)
candidate_dirs.append(resolved_file.parent / "bus-ticket-app")
candidate_dirs.extend(parent / "bus-ticket-app" for parent in resolved_file.parents)
frontend_dir = next((path for path in candidate_dirs if path.exists()), candidate_dirs[0])
assets_dir = frontend_dir / "assets"
pages_dir = frontend_dir / "pages"
if assets_dir.exists():
    app.mount("/static", StaticFiles(directory=assets_dir), name="static")

app.producer = None
app.redis = None


def db_connection() -> sqlite3.Connection:
    connection = sqlite3.connect(DATABASE_PATH, check_same_thread=False)
    connection.row_factory = sqlite3.Row
    return connection


def init_db() -> None:
    with closing(db_connection()) as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                first_name TEXT NOT NULL,
                last_name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                phone TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id)
            );

            CREATE TABLE IF NOT EXISTS bookings (
                id TEXT PRIMARY KEY,
                booking_group_id TEXT,
                user_id TEXT NOT NULL,
                trip_id TEXT NOT NULL,
                company TEXT NOT NULL,
                origin TEXT NOT NULL,
                destination TEXT NOT NULL,
                travel_date TEXT NOT NULL,
                departure_time TEXT NOT NULL,
                arrival_time TEXT NOT NULL,
                duration TEXT NOT NULL,
                price INTEGER NOT NULL,
                seat_number TEXT NOT NULL,
                seat_gender TEXT NOT NULL,
                contact_email TEXT NOT NULL,
                contact_phone TEXT NOT NULL,
                owner_name TEXT NOT NULL,
                payment_method TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'active',
                coupon_code_used TEXT,
                discount_share INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                UNIQUE(trip_id, seat_number),
                FOREIGN KEY (user_id) REFERENCES users(id)
            );

            CREATE TABLE IF NOT EXISTS coupons (
                code TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                booking_group_id TEXT NOT NULL,
                amount INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'active',
                created_at TEXT NOT NULL,
                used_at TEXT,
                FOREIGN KEY (user_id) REFERENCES users(id)
            );
            """
        )
        existing_columns = {
            row["name"]
            for row in connection.execute("PRAGMA table_info(bookings)").fetchall()
        }
        if "booking_group_id" not in existing_columns:
            connection.execute("ALTER TABLE bookings ADD COLUMN booking_group_id TEXT")
        if "status" not in existing_columns:
            connection.execute("ALTER TABLE bookings ADD COLUMN status TEXT NOT NULL DEFAULT 'active'")
        if "coupon_code_used" not in existing_columns:
            connection.execute("ALTER TABLE bookings ADD COLUMN coupon_code_used TEXT")
        if "discount_share" not in existing_columns:
            connection.execute("ALTER TABLE bookings ADD COLUMN discount_share INTEGER NOT NULL DEFAULT 0")
        connection.commit()


def normalize_phone(phone: str) -> str:
    cleaned = "".join(ch for ch in phone if ch.isdigit())
    if cleaned.startswith("90") and len(cleaned) == 12:
        return f"+{cleaned}"
    if cleaned.startswith("0") and len(cleaned) == 11:
        return f"+90{cleaned[1:]}"
    if len(cleaned) == 10:
        return f"+90{cleaned}"
    if phone.startswith("+"):
        return phone
    return f"+{cleaned}" if cleaned else phone


def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode("utf-8")).hexdigest()


def serialize_user(user: sqlite3.Row | dict) -> dict:
    return {
        "id": user["id"],
        "first_name": user["first_name"],
        "last_name": user["last_name"],
        "email": user["email"],
        "phone": user["phone"],
        "full_name": f"{user['first_name']} {user['last_name']}",
    }


def get_user_by_id(user_id: str) -> sqlite3.Row:
    with closing(db_connection()) as connection:
        user = connection.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not user:
        raise HTTPException(status_code=404, detail="Kullanici bulunamadi.")
    return user


def session_cache_key(token: str) -> str:
    return f"session:{token}"


def cache_session(token: str, user_id: str) -> None:
    if not app.redis:
        return
    try:
        app.redis.setex(session_cache_key(token), SESSION_TTL_SECONDS, user_id)
    except RedisError:
        app.redis = None


def get_cached_session_user_id(token: str) -> str | None:
    if not app.redis:
        return None
    try:
        user_id = app.redis.get(session_cache_key(token))
    except RedisError:
        app.redis = None
        return None
    if isinstance(user_id, bytes):
        return user_id.decode("utf-8")
    return user_id


def clear_cached_session(token: str) -> None:
    if not app.redis:
        return
    try:
        app.redis.delete(session_cache_key(token))
    except RedisError:
        app.redis = None


def create_session(user_id: str) -> str:
    token = uuid.uuid4().hex
    now = datetime.utcnow()
    expires_at = now + timedelta(seconds=SESSION_TTL_SECONDS)
    with closing(db_connection()) as connection:
        connection.execute("DELETE FROM sessions WHERE expires_at <= ?", (now.isoformat(),))
        connection.execute(
            "INSERT INTO sessions(token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
            (token, user_id, expires_at.isoformat(), now.isoformat()),
        )
        connection.commit()
    cache_session(token, user_id)
    return token


def get_current_user(authorization: str | None) -> sqlite3.Row:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Oturum gecersiz.")
    token = authorization.replace("Bearer ", "", 1).strip()
    cached_user_id = get_cached_session_user_id(token)
    if cached_user_id:
        return get_user_by_id(cached_user_id)
    with closing(db_connection()) as connection:
        session = connection.execute(
            "SELECT * FROM sessions WHERE token = ?",
            (token,),
        ).fetchone()
        if not session:
            raise HTTPException(status_code=401, detail="Oturum suresi dolmus veya gecersiz.")
        if session["expires_at"] <= datetime.utcnow().isoformat():
            connection.execute("DELETE FROM sessions WHERE token = ?", (token,))
            connection.commit()
            clear_cached_session(token)
            raise HTTPException(status_code=401, detail="Oturum suresi dolmus veya gecersiz.")
    cache_session(token, session["user_id"])
    return get_user_by_id(session["user_id"])


def build_trip_id(origin: str, destination: str, travel_date: str, company: str, departure_time: str) -> str:
    raw = f"{origin}|{destination}|{travel_date}|{company}|{departure_time}"
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:16]


def build_terminal_name(city: str) -> str:
    return f"{city} Sehirlerarasi Otogari"


def build_platform_number(trip_id: str) -> str:
    number = (int(trip_id[:4], 16) % 24) + 1
    return f"{number}"


def build_pnr(booking_group_id: str) -> str:
    return booking_group_id.replace("-", "").upper()[:8]


def build_coupon_code() -> str:
    return f"KUPON-{uuid.uuid4().hex[:8].upper()}"


def build_trip_list(origin: str, destination: str, travel_date: str) -> list[dict]:
    if origin == destination:
        return []
    if origin not in TURKEY_CITIES or destination not in TURKEY_CITIES:
        return []

    origin_index = TURKEY_CITIES.index(origin)
    destination_index = TURKEY_CITIES.index(destination)
    distance_score = abs(destination_index - origin_index) + 2
    try:
        target_date = datetime.strptime(travel_date, "%Y-%m-%d").date()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Tarih formati YYYY-AA-GG olmali.") from exc
    if target_date < date.today():
        raise HTTPException(status_code=400, detail="Gecmis tarihe bilet alinmaz.")

    base_price = 250 + distance_score * 18
    trips = []
    for index, slot in enumerate(DEPARTURE_SLOTS):
        company = BUS_COMPANIES[index % len(BUS_COMPANIES)]
        multiplier = 1 + ((index % 3) * 0.12)
        price = round(base_price * multiplier)
        trip_id = build_trip_id(origin, destination, target_date.isoformat(), company, slot)
        trips.append(
            {
                "id": trip_id,
                "company": company,
                "origin": origin,
                "destination": destination,
                "travel_date": target_date.isoformat(),
                "departure_time": slot,
                "arrival_time": DEPARTURE_SLOTS[(index + 2) % len(DEPARTURE_SLOTS)],
                "duration": f"{4 + (distance_score % 7)} saat {15 + (index * 5)} dk",
                "duration_minutes": ((4 + (distance_score % 7)) * 60) + 15 + (index * 5),
                "features": ["Koltuk ekrani", "220V priz", "USB", "Wi-Fi", "Genis diz mesafesi"],
                "origin_terminal": build_terminal_name(origin),
                "destination_terminal": build_terminal_name(destination),
                "platform": build_platform_number(trip_id),
                "price": price,
            }
        )
    return trips


def get_trip_or_404(origin: str, destination: str, travel_date: str, trip_id: str) -> dict:
    trips = build_trip_list(origin, destination, travel_date)
    for trip in trips:
        if trip["id"] == trip_id:
            return trip
    raise HTTPException(status_code=404, detail="Sefer bulunamadi.")


def read_trip_seats(trip_id: str) -> dict[str, str]:
    with closing(db_connection()) as connection:
        rows = connection.execute(
            "SELECT seat_number, seat_gender FROM bookings WHERE trip_id = ? AND status = 'active'",
            (trip_id,),
        ).fetchall()
    return {row["seat_number"]: row["seat_gender"] for row in rows}


def build_seat_map(trip_id: str) -> list[dict]:
    occupied = read_trip_seats(trip_id)
    seat_map = []
    for row in SEAT_LAYOUT:
        for seat_number in row:
            gender = occupied.get(seat_number)
            seat_map.append(
                {
                    "seat_number": seat_number,
                    "status": "occupied" if gender else "available",
                    "gender": gender,
                    "neighbor": SEAT_NEIGHBORS[seat_number],
                }
            )
    return seat_map


def normalize_card_number(card_number: str) -> str:
    return "".join(ch for ch in card_number if ch.isdigit())


def is_sequential_digits(card_number: str) -> bool:
    if len(card_number) < 2:
        return False
    start = int(card_number[0])
    ascending = "".join(str((start + index) % 10) for index in range(len(card_number)))
    descending = "".join(str((start - index) % 10) for index in range(len(card_number)))
    return card_number == ascending or card_number == descending


def validate_payment_card(payment_card: PaymentCardPayload) -> None:
    normalized = normalize_card_number(payment_card.card_number)
    if len(normalized) != 16:
        raise HTTPException(status_code=400, detail="Kart numarasi 16 haneli olmali.")
    if is_sequential_digits(normalized):
        raise HTTPException(status_code=400, detail="Supheli kart numarasi kabul edilmiyor.")
    if not payment_card.expiry[:2].isdigit() or not payment_card.expiry[3:].isdigit() or payment_card.expiry[2] != "/":
        raise HTTPException(status_code=400, detail="Son kullanma tarihi AA/YY formatinda olmali.")
    if not payment_card.cvv.isdigit() or len(payment_card.cvv) != 3:
        raise HTTPException(status_code=400, detail="CVV 3 haneli olmali.")


def ensure_seats_available(trip_id: str, passengers: list[PassengerPayload]) -> None:
    occupied = read_trip_seats(trip_id)
    selected = {passenger.seat_number: passenger.seat_gender for passenger in passengers}
    if len(selected) != len(passengers):
        raise HTTPException(status_code=400, detail="Ayni koltuk birden fazla kez secilemez.")

    for passenger in passengers:
        seat_number = passenger.seat_number
        seat_gender = passenger.seat_gender
        if seat_number not in SEAT_NEIGHBORS:
            raise HTTPException(status_code=400, detail="Gecersiz koltuk secimi.")
        if occupied.get(seat_number):
            raise HTTPException(status_code=409, detail=f"{seat_number} koltugu zaten dolu.")
        neighbor = SEAT_NEIGHBORS[seat_number]
        neighbor_gender = occupied.get(neighbor) if neighbor else None
        if neighbor_gender and neighbor_gender != seat_gender:
            raise HTTPException(
                status_code=409,
                detail=f"{seat_number} koltugu secilemez; yaninda farkli cinsiyette dolu koltuk var.",
            )


def get_coupon_or_404(connection: sqlite3.Connection, code: str, user_id: str) -> sqlite3.Row:
    coupon = connection.execute(
        "SELECT * FROM coupons WHERE code = ? AND user_id = ?",
        (code.strip().upper(), user_id),
    ).fetchone()
    if not coupon:
        raise HTTPException(status_code=404, detail="Kupon bulunamadi.")
    return coupon


def validate_coupon(connection: sqlite3.Connection, code: str | None, user_id: str, total_price: int) -> tuple[int, str | None]:
    if not code:
        return 0, None
    coupon = get_coupon_or_404(connection, code, user_id)
    if coupon["status"] != "active":
        raise HTTPException(status_code=409, detail="Bu kupon daha once kullanilmis veya pasif.")
    discount = min(int(coupon["amount"]), total_price)
    return discount, coupon["code"]


async def connect_kafka() -> None:
    while True:
        try:
            producer = AIOKafkaProducer(bootstrap_servers=KAFKA_BOOTSTRAP)
            await producer.start()
            app.producer = producer
            break
        except Exception:
            await asyncio.sleep(5)


def connect_redis() -> None:
    try:
        client = Redis.from_url(REDIS_URL, decode_responses=True, socket_connect_timeout=2, socket_timeout=2)
        client.ping()
        app.redis = client
    except RedisError:
        app.redis = None


def serve_page(page_name: str) -> FileResponse:
    if pages_dir.exists():
        target = pages_dir / page_name
    else:
        target = frontend_dir / page_name
    if not target.exists():
        raise HTTPException(status_code=404, detail="Sayfa bulunamadi.")
    return FileResponse(target)


@app.on_event("startup")
async def startup_event() -> None:
    init_db()
    connect_redis()
    asyncio.create_task(connect_kafka())


@app.on_event("shutdown")
async def shutdown_event() -> None:
    if app.producer:
        await app.producer.stop()
    if app.redis:
        app.redis.close()


@app.get("/")
def root() -> RedirectResponse:
    return RedirectResponse(url="/login")


@app.get("/login")
def login_page() -> FileResponse:
    return serve_page("login.html")


@app.get("/register")
def register_page() -> FileResponse:
    return serve_page("register.html")


@app.get("/search")
def search_page() -> FileResponse:
    return serve_page("search.html")


@app.get("/seats")
def seats_page() -> FileResponse:
    return serve_page("seats.html")


@app.get("/payment")
def payment_page() -> FileResponse:
    return serve_page("payment.html")


@app.get("/success")
def success_page() -> FileResponse:
    return serve_page("success.html")


@app.get("/tickets")
def tickets_page() -> FileResponse:
    return serve_page("tickets.html")


@app.get("/api/health")
def health() -> dict:
    with closing(db_connection()) as connection:
        connection.execute("SELECT 1").fetchone()
    redis_ready = False
    if app.redis:
        try:
            redis_ready = bool(app.redis.ping())
        except RedisError:
            app.redis = None
    return {
        "app": APP_NAME,
        "status": "ok",
        "database_path": str(DATABASE_PATH),
        "kafka_ready": app.producer is not None,
        "redis_ready": redis_ready,
        "today": date.today().isoformat(),
    }


@app.get("/api/cities")
def list_cities() -> dict:
    return {"cities": TURKEY_CITIES}


@app.post("/api/auth/register")
def register(payload: RegisterPayload) -> dict:
    email_key = payload.email.lower()
    phone_key = normalize_phone(payload.phone)

    with closing(db_connection()) as connection:
        existing = connection.execute(
            "SELECT id FROM users WHERE email = ? OR phone = ?",
            (email_key, phone_key),
        ).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail="Bu e-posta veya telefon ile kayitli hesap zaten var.")

        user_id = uuid.uuid4().hex
        user_data = {
            "id": user_id,
            "first_name": payload.first_name.strip(),
            "last_name": payload.last_name.strip(),
            "email": email_key,
            "phone": phone_key,
            "password_hash": hash_password(payload.password),
            "created_at": datetime.utcnow().isoformat(),
        }
        connection.execute(
            """
            INSERT INTO users(id, first_name, last_name, email, phone, password_hash, created_at)
            VALUES (:id, :first_name, :last_name, :email, :phone, :password_hash, :created_at)
            """,
            user_data,
        )
        connection.commit()

    token = create_session(user_id)
    return {"token": token, "user": serialize_user(user_data)}


@app.post("/api/auth/login")
def login(payload: LoginPayload) -> dict:
    with closing(db_connection()) as connection:
        user = connection.execute(
            "SELECT * FROM users WHERE email = ?",
            (payload.email.lower(),),
        ).fetchone()

    if not user:
        raise HTTPException(status_code=404, detail="Kullanici bulunamadi.")
    if user["password_hash"] != hash_password(payload.password):
        raise HTTPException(status_code=401, detail="Sifre hatali.")

    token = create_session(user["id"])
    return {"token": token, "user": serialize_user(user)}


@app.get("/api/me")
def me(authorization: str | None = Header(default=None)) -> dict:
    user = get_current_user(authorization)
    return {"user": serialize_user(user)}


@app.post("/api/trips/search")
def search_trips(payload: TripSearchPayload) -> dict:
    trips = build_trip_list(payload.origin, payload.destination, payload.travel_date)
    return {"trips": trips}


@app.get("/api/trips/{trip_id}/seats")
def trip_seats(
    trip_id: str,
    origin: str,
    destination: str,
    travel_date: str,
) -> dict:
    trip = get_trip_or_404(origin, destination, travel_date, trip_id)
    return {"trip": trip, "seats": build_seat_map(trip_id)}


@app.post("/api/bookings")
async def create_booking(payload: BookingPayload, authorization: str | None = Header(default=None)) -> dict:
    user = get_current_user(authorization)
    trip = get_trip_or_404(payload.origin, payload.destination, payload.travel_date, payload.trip_id)
    if datetime.strptime(payload.travel_date, "%Y-%m-%d").date() < date.today():
        raise HTTPException(status_code=400, detail="Gecmis tarihe bilet alinmaz.")
    validate_payment_card(payload.payment_card)
    ensure_seats_available(payload.trip_id, payload.passengers)

    created_at = datetime.utcnow().isoformat()
    booking_group_id = uuid.uuid4().hex
    total_price = trip["price"] * len(payload.passengers)
    discount_total = 0
    normalized_coupon_code = None
    with closing(db_connection()) as connection:
        discount_total, normalized_coupon_code = validate_coupon(connection, payload.coupon_code, user["id"], total_price)
    discount_per_ticket = discount_total // len(payload.passengers) if payload.passengers else 0
    discount_remainder = discount_total % len(payload.passengers) if payload.passengers else 0
    booking_records = []
    for index, passenger in enumerate(payload.passengers):
        discount_share = discount_per_ticket + (1 if index < discount_remainder else 0)
        booking_records.append(
            {
                "id": uuid.uuid4().hex[:12],
                "booking_group_id": booking_group_id,
                "user_id": user["id"],
                "trip_id": trip["id"],
                "company": trip["company"],
                "origin": trip["origin"],
                "destination": trip["destination"],
                "travel_date": trip["travel_date"],
                "departure_time": trip["departure_time"],
                "arrival_time": trip["arrival_time"],
                "duration": trip["duration"],
                "price": trip["price"],
                "seat_number": passenger.seat_number,
                "seat_gender": passenger.seat_gender,
                "contact_email": payload.contact_email.lower(),
                "contact_phone": normalize_phone(payload.contact_phone),
                "owner_name": f"{user['first_name']} {user['last_name']}",
                "payment_method": payload.payment_method,
                "status": "active",
                "coupon_code_used": normalized_coupon_code,
                "discount_share": discount_share,
                "created_at": created_at,
            }
        )

    try:
        with closing(db_connection()) as connection:
            connection.executemany(
                """
                INSERT INTO bookings(
                    id, booking_group_id, user_id, trip_id, company, origin, destination, travel_date,
                    departure_time, arrival_time, duration, price, seat_number, seat_gender,
                    contact_email, contact_phone, owner_name, payment_method, status,
                    coupon_code_used, discount_share, created_at
                )
                VALUES(
                    :id, :booking_group_id, :user_id, :trip_id, :company, :origin, :destination, :travel_date,
                    :departure_time, :arrival_time, :duration, :price, :seat_number, :seat_gender,
                    :contact_email, :contact_phone, :owner_name, :payment_method, :status,
                    :coupon_code_used, :discount_share, :created_at
                )
                """,
                booking_records,
            )
            if normalized_coupon_code:
                connection.execute(
                    "UPDATE coupons SET status = 'used', used_at = ? WHERE code = ?",
                    (created_at, normalized_coupon_code),
                )
            connection.commit()
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="Bu koltuk zaten dolu.") from exc

    if app.producer:
        event = {
            "event_type": "booking_created",
            "booking_id": booking_records[0]["id"],
            "booking_group_id": booking_group_id,
            "email": booking_records[0]["contact_email"],
            "phone": booking_records[0]["contact_phone"],
            "owner_name": booking_records[0]["owner_name"],
            "trip": {
                "company": trip["company"],
                "origin": trip["origin"],
                "destination": trip["destination"],
                "travel_date": trip["travel_date"],
                "departure_time": trip["departure_time"],
                "arrival_time": trip["arrival_time"],
                "duration": trip["duration"],
                "price": trip["price"],
                "platform": trip["platform"],
                "origin_terminal": trip["origin_terminal"],
                "destination_terminal": trip["destination_terminal"],
            },
            "seat_number": ", ".join(record["seat_number"] for record in booking_records),
            "seat_gender": "mixed" if len({record["seat_gender"] for record in booking_records}) > 1 else booking_records[0]["seat_gender"],
            "seats": [{"seat_number": record["seat_number"], "seat_gender": record["seat_gender"]} for record in booking_records],
            "total_price": total_price,
            "discount_total": discount_total,
            "coupon_code_used": normalized_coupon_code,
        }
        await app.producer.send_and_wait(KAFKA_TOPIC, json.dumps(event).encode("utf-8"))

    return {
        "message": "Bilet olusturuldu. Bildirim kuyruga gonderildi.",
        "bookings": booking_records,
        "booking_group_id": booking_group_id,
        "discount_total": discount_total,
        "final_total": total_price - discount_total,
    }


@app.get("/api/bookings")
def my_bookings(authorization: str | None = Header(default=None)) -> dict:
    user = get_current_user(authorization)
    with closing(db_connection()) as connection:
        rows = connection.execute(
            """
            SELECT * FROM bookings
            WHERE user_id = ?
            ORDER BY travel_date DESC, departure_time DESC, created_at DESC
            """,
            (user["id"],),
        ).fetchall()
    bookings = [dict(row) for row in rows]
    for booking in bookings:
        booking["booking_group_id"] = booking["booking_group_id"] or booking["id"]
        booking["origin_terminal"] = build_terminal_name(booking["origin"])
        booking["destination_terminal"] = build_terminal_name(booking["destination"])
        booking["platform"] = build_platform_number(booking["trip_id"])
        booking["pnr"] = build_pnr(booking["booking_group_id"])
    today = date.today().isoformat()
    active = [booking for booking in bookings if booking.get("status", "active") == "active"]
    opened = [booking for booking in bookings if booking.get("status") == "opened"]
    upcoming = [booking for booking in active if booking.get("travel_date", "") >= today]
    past = [booking for booking in active if booking.get("travel_date", "") < today]
    coupons = []
    with closing(db_connection()) as connection:
        coupon_rows = connection.execute(
            "SELECT * FROM coupons WHERE user_id = ? ORDER BY created_at DESC",
            (user["id"],),
        ).fetchall()
        coupons = [dict(row) for row in coupon_rows]
    return {"bookings": bookings, "upcoming": upcoming, "past": past, "opened": opened, "coupons": coupons}


@app.post("/api/coupons/validate")
def validate_coupon_code(payload: dict, authorization: str | None = Header(default=None)) -> dict:
    user = get_current_user(authorization)
    code = (payload.get("coupon_code") or "").strip().upper()
    total_price = int(payload.get("total_price") or 0)
    if total_price <= 0:
        raise HTTPException(status_code=400, detail="Toplam tutar gecersiz.")
    with closing(db_connection()) as connection:
        discount, normalized = validate_coupon(connection, code, user["id"], total_price)
    return {"coupon_code": normalized, "discount_amount": discount, "final_total": total_price - discount}


@app.post("/api/bookings/{booking_group_id}/open")
async def open_booking_group(booking_group_id: str, authorization: str | None = Header(default=None)) -> dict:
    user = get_current_user(authorization)
    opened_at = datetime.utcnow().isoformat()
    with closing(db_connection()) as connection:
        rows = connection.execute(
            """
            SELECT * FROM bookings
            WHERE (booking_group_id = ? OR (booking_group_id IS NULL AND id = ?))
              AND user_id = ? AND status = 'active'
            ORDER BY created_at ASC
            """,
            (booking_group_id, booking_group_id, user["id"]),
        ).fetchall()
        if not rows:
            raise HTTPException(status_code=404, detail="Aciga alinabilecek aktif bilet bulunamadi.")
        total_amount = sum(int(row["price"]) - int(row["discount_share"] or 0) for row in rows)
        coupon_code = build_coupon_code()
        normalized_group_id = rows[0]["booking_group_id"] or rows[0]["id"]
        connection.execute(
            """
            UPDATE bookings
            SET status = 'opened', booking_group_id = COALESCE(booking_group_id, id)
            WHERE (booking_group_id = ? OR (booking_group_id IS NULL AND id = ?)) AND user_id = ?
            """,
            (booking_group_id, booking_group_id, user["id"]),
        )
        connection.execute(
            """
            INSERT INTO coupons(code, user_id, booking_group_id, amount, status, created_at)
            VALUES (?, ?, ?, ?, 'active', ?)
            """,
            (coupon_code, user["id"], normalized_group_id, total_amount, opened_at),
        )
        connection.commit()
    first = dict(rows[0])
    trip = get_trip_or_404(first["origin"], first["destination"], first["travel_date"], first["trip_id"])
    if app.producer:
        event = {
            "event_type": "ticket_opened",
            "booking_id": first["id"],
            "booking_group_id": normalized_group_id,
            "email": first["contact_email"],
            "phone": first["contact_phone"],
            "owner_name": first["owner_name"],
            "coupon_code": coupon_code,
            "coupon_amount": total_amount,
            "trip": {
                "company": trip["company"],
                "origin": trip["origin"],
                "destination": trip["destination"],
                "travel_date": trip["travel_date"],
                "departure_time": trip["departure_time"],
                "arrival_time": trip["arrival_time"],
                "duration": trip["duration"],
                "price": trip["price"],
                "platform": trip["platform"],
                "origin_terminal": trip["origin_terminal"],
                "destination_terminal": trip["destination_terminal"],
            },
        }
        await app.producer.send_and_wait(KAFKA_TOPIC, json.dumps(event).encode("utf-8"))
    return {
        "message": "Bilet aciga alindi.",
        "booking_group_id": normalized_group_id,
        "coupon_code": coupon_code,
        "coupon_amount": total_amount,
    }
