# Sistem Mimarisi

Bu dokuman, projenin teknik yapisini kisa ve duzenli bir sekilde aciklamak icin hazirlanmistir. Uygulama, rezervasyon mantigini ve bildirim mantigini birbirinden ayiran servis tabanli bir yapi kullanir.

## Genel Yapi

```mermaid
flowchart TD
    A[Kullanici] --> B[Frontend<br/>HTML CSS JavaScript]
    B --> C[Booking Service<br/>FastAPI]
    C --> D[(SQLite Veritabani)]
    C --> E[(Redis)]
    C --> F[Kafka Topic<br/>booking_topic]
    F --> G[Notification Service]
    G --> H[E-posta Servisi]
    G --> I[SMS Servisi]
```

## Mimari Yaklasim

| Katman | Sorumluluk |
|---|---|
| Sunum Katmani | Kullanici ekranlari, form akislari, bilet ve odeme sayfalari |
| Is Mantigi | Kayit, giris, sefer arama, koltuk secimi, bilet olusturma |
| Veri Katmani | Kullanici, session, booking ve coupon verilerinin saklanmasi |
| Olay Katmani | Kafka uzerinden rezervasyon olaylarinin iletilmesi |
| Bildirim Katmani | Olaylara gore e-posta ve SMS gonderimi |

## Bilesenler

### Frontend

| Konum | Aciklama |
|---|---|
| `frontend/pages/` | Ekranlar ve kullanici sayfalari |
| `frontend/assets/js/` | API cagrilari ve arayuz mantigi |
| `frontend/assets/css/` | Arayuz stilleri |

Frontend, kullanici ile sistem arasindaki etkilesimi saglar. Giris, kayit, sefer arama, koltuk secimi, odeme ve bilet goruntuleme gibi tum adimlar burada yer alir.

### Booking Service

Konum: `services/booking-service/main.py`

Temel gorevleri:
- Kullanici kaydi ve giris islemleri
- Sefer arama
- Koltuk uygunluk kontrolu
- Bilet olusturma
- Kupon kontrolu
- Bilet aciga alma

### Veritabani

| Teknoloji | Kullanim |
|---|---|
| `SQLite` | Uygulama verilerinin saklanmasi |
| Docker volume | Veri kaliciligini saglama |

Sistemde kullanici, oturum, rezervasyon ve kupon bilgileri veritabaninda tutulur.

### Redis

`docker-compose.yml` icinde tanimlidir. Bu bilesen yardimci altyapi parcasi olarak sisteme dahil edilmistir.

### Kafka

| Alan | Deger |
|---|---|
| Broker | `kafka:9092` |
| Topic | `booking_topic` |
| Amac | Rezervasyon olaylarini bildirim servisine iletmek |

Bu katman sayesinde ana servis ile bildirim servisi birbirinden gevsek bagli calisir.

### Notification Service

Konum: `services/notification-service/main.py`

Bu servis Kafka mesaji geldiginde olayi tuketir ve kullaniciya bildirim gonderir.

Desteklenen kanallar:
- SMTP tabanli e-posta
- Twilio tabanli SMS

## Is Akisi

1. Kullanici frontend uzerinden sefer arar.
2. Frontend istegi `booking-service` API'sine yollar.
3. `booking-service` verileri olusturur veya veritabanindan okur.
4. Satin alma tamamlandiginda rezervasyon kaydi olusur.
5. Servis Kafka uzerinden olay mesaji yayinlar.
6. `notification-service` bu mesaji dinler.
7. E-posta ve SMS bildirimleri gonderilir.

## Dagitim

| Ortam | Yontem |
|---|---|
| Yerel gelistirme | `docker-compose.yml` |
| Kubernetes | `k8s/` klasoru altindaki deployment dosyalari |

Bu yapi sayesinde proje hem yerelde hem de konteyner tabanli dagitim senaryolarinda calisabilecek sekilde planlanmistir.
