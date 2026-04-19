import base64
import json
import os
import smtplib
import time
from email.message import EmailMessage
from urllib import parse, request

from kafka import KafkaConsumer
from kafka.errors import NoBrokersAvailable

KAFKA_BOOTSTRAP = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "kafka:9092")
KAFKA_TOPIC = os.getenv("KAFKA_TOPIC", "booking_topic")

SMTP_HOST = os.getenv("SMTP_HOST")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USERNAME = os.getenv("SMTP_USERNAME")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD")
SMTP_FROM = os.getenv("SMTP_FROM", SMTP_USERNAME or "noreply@otobuscumm.local")
SMTP_USE_TLS = os.getenv("SMTP_USE_TLS", "true").lower() == "true"
SMTP_USE_SSL = os.getenv("SMTP_USE_SSL", "false").lower() == "true"

TWILIO_ACCOUNT_SID = os.getenv("TWILIO_ACCOUNT_SID")
TWILIO_AUTH_TOKEN = os.getenv("TWILIO_AUTH_TOKEN")
TWILIO_FROM_NUMBER = os.getenv("TWILIO_FROM_NUMBER")


def build_message(event: dict) -> tuple[str, str]:
    trip = event["trip"]
    event_type = event.get("event_type", "booking_created")
    if event_type == "ticket_opened":
        subject = f"Otobuscumm kuponunuz hazir - {trip['origin']} / {trip['destination']}"
        body = (
            f"Merhaba {event['owner_name']},\n\n"
            f"Biletiniz aciga alindi.\n"
            f"Firma: {trip['company']}\n"
            f"Guzergah: {trip['origin']} -> {trip['destination']}\n"
            f"Kupon kodunuz: {event['coupon_code']}\n"
            f"Kupon tutari: {event['coupon_amount']} TL\n\n"
            f"Bu kupon tek kullanimliktir.\n"
            f"Otobuscumm"
        )
        return subject, body

    subject = f"Otobuscumm biletiniz hazir - {trip['origin']} / {trip['destination']}"
    body = (
        f"Merhaba {event['owner_name']},\n\n"
        f"Rezervasyon numaraniz: {event['booking_id']}\n"
        f"Firma: {trip['company']}\n"
        f"Guzergah: {trip['origin']} -> {trip['destination']}\n"
        f"Tarih: {trip['travel_date']}\n"
        f"Saat: {trip['departure_time']} - {trip['arrival_time']}\n"
        f"Koltuk: {event['seat_number']} ({event['seat_gender']})\n"
        f"Ucret: {event.get('total_price', trip['price']) - event.get('discount_total', 0)} TL\n"
    )
    if event.get("coupon_code_used"):
        body += f"Kullanilan kupon: {event['coupon_code_used']}\n"
    body += "\nIyi yolculuklar dileriz.\nOtobuscumm"
    return subject, body


def send_email(recipient: str, subject: str, body: str) -> None:
    if not SMTP_HOST or not SMTP_USERNAME or not SMTP_PASSWORD:
        print(f"[EMAIL] SMTP ayarlari eksik. E-posta gonderilemedi -> {recipient}")
        return

    message = EmailMessage()
    message["From"] = SMTP_FROM
    message["To"] = recipient
    message["Subject"] = subject
    message.set_content(body)

    if SMTP_USE_SSL:
        with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT) as server:
            server.login(SMTP_USERNAME, SMTP_PASSWORD)
            server.send_message(message)
        return

    with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
        if SMTP_USE_TLS:
            server.starttls()
        server.login(SMTP_USERNAME, SMTP_PASSWORD)
        server.send_message(message)


def send_sms(recipient: str, body: str) -> None:
    if not TWILIO_ACCOUNT_SID or not TWILIO_AUTH_TOKEN or not TWILIO_FROM_NUMBER:
        print(f"[SMS] Twilio ayarlari eksik. SMS gonderilemedi -> {recipient}")
        return

    url = f"https://api.twilio.com/2010-04-01/Accounts/{TWILIO_ACCOUNT_SID}/Messages.json"
    payload = parse.urlencode({"To": recipient, "From": TWILIO_FROM_NUMBER, "Body": body}).encode("utf-8")
    req = request.Request(url, data=payload)
    credentials = f"{TWILIO_ACCOUNT_SID}:{TWILIO_AUTH_TOKEN}".encode("utf-8")
    req.add_header("Authorization", f"Basic {base64.b64encode(credentials).decode('utf-8')}")
    req.add_header("Content-Type", "application/x-www-form-urlencoded")
    with request.urlopen(req, timeout=20) as response:
        print(f"[SMS] Twilio sonucu: {response.status} -> {recipient}")


def create_consumer() -> KafkaConsumer:
    return KafkaConsumer(
        KAFKA_TOPIC,
        bootstrap_servers=KAFKA_BOOTSTRAP,
        auto_offset_reset="latest",
        value_deserializer=lambda m: json.loads(m.decode("utf-8")),
    )


def consume() -> None:
    consumer = None
    while consumer is None:
        try:
            consumer = create_consumer()
            print("--- NOTIFICATION SERVISI KAFKA'YA BAGLANDI ---")
        except NoBrokersAvailable:
            print("Kafka bekleniyor...")
            time.sleep(3)

    for msg in consumer:
        event = msg.value
        subject, body = build_message(event)
        print(f"[EVENT] {event.get('event_type', 'booking_created')} -> {event['booking_id']}")
        try:
            send_email(event["email"], subject, body)
        except Exception as exc:
            print(f"[EMAIL] Hata -> {exc}")
        try:
            if event.get("event_type") == "ticket_opened":
                send_sms(event["phone"], f"{subject}. Kupon: {event['coupon_code']}. Tutar: {event['coupon_amount']} TL.")
            else:
                send_sms(event["phone"], f"{subject}. Koltuk: {event['seat_number']}.")
        except Exception as exc:
            print(f"[SMS] Hata -> {exc}")


if __name__ == "__main__":
    consume()
