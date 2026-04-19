# Otobuscumm Bus Ticket App

Modern bir otobus bileti rezervasyon uygulamasi. Proje; kullanici kaydi, giris, sefer arama, koltuk secimi, odeme, bilet goruntuleme ve bildirim gonderimi akislarini destekler.

## Proje Ozeti

| Alan | Aciklama |
|---|---|
| Backend | `FastAPI` tabanli `booking-service` |
| Frontend | HTML, CSS, JavaScript tabanli sayfalar |
| Mesajlasma | `Kafka` ile olay yayini |
| Bildirim | Ayri `notification-service` ile e-posta ve SMS |
| Veri | `SQLite` ve Docker volume |
| Orkestrasyon | `Docker Compose` ve `k8s/` dosyalari |

## Temel Ozellikler

- Kullanici kayit ve giris islemleri
- Sefer arama ve uygun sefer listeleme
- Koltuk secimi ve yolcu bilgisi girisi
- Kart ile odeme akisi
- Satin alinan biletleri goruntuleme
- Kupon kullanma ve bilet aciga alma
- Kafka ile olay tabanli bildirim akisi
- E-posta ve SMS entegrasyonuna hazir yapi

## Hizli Erisim

- Mimari dokumani: [ARCHITECTURE.md](C:/Users/sude/Desktop/otobüs_uygulaması2/docs/ARCHITECTURE.md)
- GitHub komutu: [GIT_SETUP.md](C:/Users/sude/Desktop/otobüs_uygulaması2/docs/GIT_SETUP.md)

## Sistem Akisi

```mermaid
flowchart TD
    U[Kullanici] --> F[Frontend]
    F --> B[Booking Service<br/>FastAPI]
    B --> D[(SQLite)]
    B --> R[(Redis)]
    B --> K[Kafka Topic<br/>booking_topic]
    K --> N[Notification Service]
    N --> E[E-posta]
    N --> S[SMS]
```

## Klasor Yapisi

```text
.
|-- frontend/
|   |-- assets/
|   `-- pages/
|-- services/
|   |-- booking-service/
|   `-- notification-service/
|-- k8s/
|-- docs/
|-- docker-compose.yml
`-- README.md
```

## Servisler

| Servis | Gorev |
|---|---|
| `booking-service` | API, kullanici yonetimi, sefer arama, rezervasyon, kupon islemleri |
| `notification-service` | Kafka olaylarini dinleyip e-posta ve SMS gonderme |
| `kafka` | Servisler arasi olay iletimi |
| `redis` | Yardimci altyapi bileseni |

## API Ozet

| Method | Endpoint | Aciklama |
|---|---|---|
| `POST` | `/api/auth/register` | Yeni kullanici olusturur |
| `POST` | `/api/auth/login` | Kullanici girisi yapar |
| `GET` | `/api/me` | Aktif kullanici bilgisini getirir |
| `GET` | `/api/cities` | Sehir listesini dondurur |
| `POST` | `/api/trips/search` | Sefer arama yapar |
| `GET` | `/api/trips/{trip_id}/seats` | Koltuk durumlarini getirir |
| `POST` | `/api/bookings` | Bilet satin alma kaydi olusturur |
| `GET` | `/api/bookings` | Kullanici biletlerini listeler |
| `POST` | `/api/coupons/validate` | Kupon dogrulama yapar |
| `POST` | `/api/bookings/{booking_group_id}/open` | Bileti aciga alir |
| `GET` | `/api/health` | Servis saglik kontrolu |

## Calistirma

```powershell
docker compose up --build -d
```

Uygulama genellikle `http://localhost:8000` adresi uzerinden erisilebilir.

## Teslim Icin Not

Bu proje yapisi, sadece calisan kodu degil ayni zamanda mimariyi, surum kontrol akisini ve kurulum adimlarini da acik sekilde gosterecek bicimde dokumante edilmistir. Bu nedenle README ve `docs/` klasoru sunum ve proje teslimi icin dogrudan kullanilabilir.
