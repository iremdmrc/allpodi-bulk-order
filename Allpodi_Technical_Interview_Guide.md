# Allpodi Bulk Order & Auction — Technical Interview Preparation Guide

> Bu rehber, repodaki gerçek kaynak dosyalarından hazırlandı (20 Aralık 2026 tarihli çalışma kopyası, branch `fresh-start` (commit `88386e1`)). Her iddia bir dosyaya veya fonksiyona bağlanır. Kaynakta olmayan bir şey yazılmadı. Mevcut uygulama ile önerilen iyileştirmeler ayrı tutuldu.

**Dil notu:** Açıklamalar Türkçe, teknik terimler İngilizce. Mülakat soruları İngilizce, açıklamaları Türkçe.

**Gizlilik notu:** Bu rehberde gerçek şifre, API anahtarı, `DATABASE_URL` değeri veya davet kodu yoktur. Ortam değişkenlerinin yalnızca adları yazıldı.

---

## İçindekiler

1. Proje genel bakışı
2. Teknoloji yığını
3. Sistem mimarisi
4. Veritabanı
5. Backend
6. Frontend
7. Temel iş mantığı
8. Kod gezintisi
9. Güvenlik
10. Test
11. Dağıtım
12. Mülakat soruları ve cevapları
13. Sunum metinleri
14. Hızlı tekrar kartı

---

## 1. Proje genel bakışı

### 1.1 Ne yapıyor?

Allpodi, şirketlere ve kurumlara toplu (bulk) baskılı ürün satan bir B2B platformu. Bu repo, MVP olarak çalışan bir sipariş-teklif akışı içeriyor:

- Müşteri bir ürün seçer, rengini ve bedenlerini (size) girer, kendi tasarımını (PNG/JPG/SVG) yükler ve baskı alanlarını belirler.
- Toplam adet en az **15** olmalıdır.
- Talep (RFQ) gönderilir. Admin, farklı üreticilerden gelen teklifleri (producer bid) elle girer.
- Müşteri teklifleri karşılaştırır, birini seçer ve **sahte (mock) ödeme** adımını tamamlar.
- Talep `SENT_TO_PRODUCER` durumuna geçer. Admin bunu görür.

### 1.2 İş problemi

Toplu baskı siparişi karmaşıktır: çok renk, çok beden, birden fazla baskı yeri ve her üreticiden farklı fiyat. Brief'in amacı bu süreci tek bir uygulamada toplamaktır. Ayrıca üretici tarafının otomatik olması istenmedi, admin teklifleri elle girer.

Kaynak: brief metni (`Allpodi Bulk Order & Auction — Teknik Değerlendirme Görevi`), A) Müşteri Paneli ve B) Admin Paneli bölümleri.

### 1.3 Hedef kullanıcılar

| Kullanıcı | Ne yapar | Kimlik doğrulama |
|---|---|---|
| Ziyaretçi | Ürünlere bakar, talep gönderir | Yok |
| Müşteri (hesaplı) | Taleplerini listeler, teklif seçer | `Customer` hesabı, `allpodi_customer_token` çerezi |
| Müşteri (hesapsız) | `/bids/:token` bağlantısıyla teklif seçer | Yalnızca bağlantıdaki token |
| Admin (`ADMIN`) | Katalog yazar, talepleri, teklifleri, kullanıcıları yönetir | `pl_admin_token` çerezi, rol `ADMIN` |
| Satış (`SALES`) | Talepleri ve teklifleri yönetir, katalog yazamaz | `pl_admin_token` çerezi, rol `SALES` |
| Üretici | Sisteme giriş yapmaz. Teklifi admin girer | Yok |

### 1.4 Ana iş akışları

**Akış A — Talep ve teklif seçimi (brief'in ana akışı):**

```
Ziyaretçi/Müşteri         Backend                    Admin
 ürün + adet + tasarım
 POST /api/v1/rfqs  ───►  createRfq()
                          RFQ: PENDING_BIDS          talep listesinde görür
                          bidsToken döner ◄───────
 /bids/:token açar
                                                     POST /admin/rfqs/:id/bids
                          ProducerBid OPEN  ◄─────── üretici teklifi girer
 GET /api/v1/bids/:token  ─► bids görünür
 POST /bids/:token/select ─► RFQ: SENT_TO_PRODUCER
                             bid: SELECTED, diğerleri NOT_SELECTED
                                                     "CHOSEN BY CUSTOMER" görür
```

**Akış B — Resmi fiyat teklifi (Quotations, brief dışı):** Admin bir talepten veya telefondan gelen müşteri için satır satır fiyatlı teklif (PDF) hazırlar, müşteriye bağlantıyla gönderir. Müşteri kabul/red eder. Ayrıntı için bölüm 7.8.

### 1.5 Özellikler (mevcut uygulama)

- Katalog: ürünler, kategoriler, renkler, varyantlar (beden), fiyat kademeleri, baskı bölgeleri (placement zones), çözümler (solutions), etiketler.
- Tasarım stüdyosu: sürükle-bırak, boyutlandırma ve döndürme ile logo konumlandırma.
- Artwork yükleme: magic-byte doğrulamalı PNG/JPG/SVG, SVG temizleme.
- Minimum adet kuralı (toplam 15), baskı alanı için artwork zorunluluğu.
- RFQ, producer bid, mock checkout, müşteri hesabı.
- Quotation modülü: sürümlendirme, kabul/red, PDF, iç notlar.
- Admin paneli: dashboard, talepler, teklifler, katalog yönetimi, lead'ler, personel.
- Davet kodlu admin kaydı (bu oturumda eklendi, bölüm 5.9).
- İlk taraflı (first-party) analitik olayları.

### 1.6 Sınırlamalar (dürüst liste)

- **Gerçek ödeme yok.** Mock checkout sadece bir teklifi seçer ve sahte bir `MOCK-XXXX` referansı üretir.
- **Mail gönderimi yok.** Backend'de SMTP veya mail servisi yok. Quotation bağlantısını admin kopyalayıp iletir.
- **Üretici paneli yok.** Üreticiler giriş yapmaz, teklifleri admin girer.
- **Teklif satırı yerinde düzenlenmez.** Renk satırı silinip yeniden eklenir (talep stüdyosunda).
- **Bellek içi rate limit.** `express-rate-limit` varsayılan bellek mağazasını kullanır. Birden fazla sunucu ya da serverless örnek arasında sayaç paylaşılmaz.
- **Bazı eski yorumlar güncel değil.** `schema.prisma` içindeki "No public signup" yorumu, bu oturumda eklenen davet kodlu admin kaydından önce yazılmış. Bölüm 4'te belirtildi.
- **Ürün varyant/renk veri modeli**: hoodie renkleri ve cap artwork tamamlanmadı (önceki oturum notları).

---

## 2. Teknoloji yığını

### 2.1 Genel bakış

| Katman | Teknoloji | Sürüm (package.json) | Neden seçilmiş (kaynaktan çıkan) |
|---|---|---|---|
| Frontend dili | JavaScript (JSX), birkaç `.ts` | — | Hızlı geliştirme. TypeScript yalnızca bazı modüllerde |
| UI | React | ^19.2.8 | Bileşen modeli, geniş ekosistem |
| Build | Vite | ^8.2.0 | Hızlı dev sunucusu, kod bölme (lazy routes) |
| Yönlendirme | react-router-dom | ^7.18.2 | `BrowserRouter`, `lazy` rotalar |
| Test (frontend) | Vitest | ^5.1.2 | Vite ile aynı yapılandırma |
| Lint | oxlint | ^1.75.0 | Hızlı Rust tabanlı linter |
| Backend | Node.js + Express | ^5.2.1 | Basit HTTP katmanı, middleware zinciri |
| ORM | Prisma | ^6.19.2 | Tip güvenli sorgular, migration yönetimi |
| Veritabanı | PostgreSQL | — | İlişkisel veri, `FOR UPDATE` satır kilidi, JSONB |
| Doğrulama | Zod | ^4.3.6 | İstek şeması, tip çıkarımı |
| Parola | bcryptjs | ^3.0.3 | Yavaş, tuzlu hash (cost 12) |
| Oturum | jsonwebtoken | ^9.0.3 | Kısa ömürlü JWT, HttpOnly çerez |
| Güvenlik başlıkları | helmet | ^8.1.0 | Varsayılan HTTP güvenlik başlıkları |
| CORS | cors | ^2.8.6 | Yalnızca izinli kaynaklar |
| Çerez | cookie-parser | ^1.4.7 | `req.cookies` |
| Hız sınırı | express-rate-limit | ^8.2.1 | Brute force ve spam koruması |
| Yükleme | multer | ^2.2.0 | `memoryStorage`, dosya boyutu sınırı |
| Dosya tipi | (kendi kodu) | — | Magic byte ile doğrulama |
| SVG temizleme | dompurify + jsdom | ^3.4.14 / ^27.0.1 | Parser tabanlı temizleme |
| Depolama | @aws-sdk/client-s3, s3-request-presigner | ^3.1117.0 | Özel S3 nesneleri, imzalı URL |
| PDF | pdfkit | ^0.20.1 | Teklif PDF'i (sunucu tarafı) |
| Yazı tipi | dejavu-fonts-ttf | ^2.37.3 | PDF'te ₹ gibi simgelerin görünmesi için DejaVu Sans (`quotePdf.js` yorumu) |
| Ortam değişkeni | dotenv | ^17.3.1 | `.env` yükleme |
| Dev yeniden başlatma | nodemon | ^3.1.14 | `npm run dev` |
| Test çalıştırıcı (backend) | Node'un yerleşik `node --test` | — | Ek bağımlılık yok |

### 2.2 Her teknolojinin kullanımı ve alternatifleri

**React + Vite.** Frontend `frontend/src/App.jsx` içinde `BrowserRouter` ile SPA olarak çalışır. Sık ziyaret edilen sayfalar (`Home`, `ProductListing`, `ProductDetail`) eager, diğerleri `lazy(() => import(...))` ile yüklenir. Alternatifler: Next.js (SSR/SEO avantajı, ama bu MVP'de yapı daha ağır), Remix. Trade-off: SPA'da SEO için sunucu tarafı işaretleme yoktur. Bunun için `backend/src/services/sitemap.js` ve `robots.txt` eklenmiştir.

**Express 5.** `backend/server.js` içinde `app.use(...)` ile middleware zinciri kurulur. Express 5, async hata yönetimini Express 4'ten farklı yapar. Bu yüzden kod `asyncHandler` sarmalayıcısı kullanır (`backend/src/utils/asyncHandler.js`). Alternatifler: Fastify (daha hızlı, şema tabanlı), NestJS (daha fazla yapı, dekoratörler). Express tercih edildi çünkü basit ve yaygın.

**Prisma.** `backend/prisma/schema.prisma` tek şema kaynağıdır. Migration'lar `backend/prisma/migrations/` altındadır. Alternatifler: Drizzle (SQL'e daha yakın, hafif), TypeORM, Knex (sorgu oluşturucu). Trade-off: Prisma'da karmaşık SQL için `$queryRaw` gerekir. Bu repo satır kilidi için `FOR UPDATE` yazar (`backend/src/services/rfqRowLock.js`). Prisma 7 yükseltmesi kullanıcı kararı olarak açık bırakıldı.

**PostgreSQL.** `DATABASE_URL` ile bağlanır (`schema.prisma` içinde `provider = "postgresql"`). Kullanılan özellikler: `FOR UPDATE` satır kilidi, `JSONB` (`Json` alanları), `Decimal(10,2)` para alanları. Alternatif: MySQL (JSON desteği daha zayıf), SQLite (eşzamanlılık sınırlı).

**Zod.** İstek gövdesi, sorgu ve parametreler `validate(schema, source)` middleware'i ile doğrulanır (`backend/src/middleware/validate.js`). Alternatifler: Joi, Yup, express-validator. Zod'un avantajı TypeScript ile tip çıkarımıdır, ama bu backend JavaScript'tir.

**bcryptjs (cost 12).** `backend/src/services/auth.js` içinde `hashPassword` ve `verifyPassword`. `bcryptjs` saf JavaScript sürümüdür, native derleme gerektirmez. Alternatif: native `bcrypt` (daha hızlı, ama derleme sorunu olabilir), `argon2` (daha modern, OWASP önerisi).

**jsonwebtoken (JWT).** Oturum belirteci. Staff için 4 saat (`TOKEN_TTL_SECONDS`), müşteri için 7 gün. Token çerezde, `localStorage` içinde değil. Alternatif: sunucu tarafı oturum tablosu (her istekte DB sorgusu ama anında iptal). Bu projede JWT + her istekte kullanıcı yeniden okunur. Bölüm 9'da ayrıntılı.

**helmet, cors, cookie-parser.** `server.js` içinde sırayla `helmet()`, `cors({ origin: ..., credentials: true })`, `cookieParser()`. CORS, `FRONTEND_ORIGIN` ortam değişkenindeki listeye göre çalışır.

**express-rate-limit.** `server.js` içinde `/api` için dakikada 120, ayrıca rota bazlı sınırlar (bölüm 5.4). Alternatif: Redis tabanlı sınır (çoklu sunucu için şart).

**multer.** `backend/src/middleware/uploadArtwork.js` ve `uploadProductImage.js`. `memoryStorage` kullanır, dosya buffer olarak tutulur. Boyut sınırı 10 MB (`MAX_SIZE_BYTES`). Alternatif: `diskStorage` (büyük dosyalarda bellek tasarrufu).

**dompurify + jsdom.** SVG temizleme için. `backend/src/services/artworkValidation.js` içinde `sanitizeSvg`. Alternatif: `svg-sanitizer` gibi kütüphaneler veya regex (kaynak yorumu regex'in yetersiz olduğunu açıkça söyler).

**@aws-sdk (S3).** Gerçek depolama. `backend/src/services/storage/index.js` seçimi yapar: `USE_S3` ise `s3Storage`, değilse `localStorage`. Alternatif: Cloudinary, GCS.

**pdfkit.** `backend/src/services/quotePdf.js`. Teklif PDF'ini sunucuda üretir. Alternatif: Puppeteer (HTML'den PDF, ağır), `react-pdf`. `dejavu-fonts-ttf` Türkçe karakterler için kullanılır.

### 2.3 Bağımlılık notu

Backend `engines.node` `>=20.0.0` belirtir. Frontend `vite build` ve `vitest` kullanır. Kökteki `api/index.js` Vercel serverless girişidir ve `backend/server.js` dosyasını yeniden dışa aktarır.

---

## 3. Sistem mimarisi

### 3.1 Üst düzey bileşenler

```
┌────────────────────────┐        HTTPS / JSON         ┌──────────────────────────┐
│ Frontend (React + Vite)│ ───────────────────────────►│ Backend (Express 5)      │
│ frontend/src           │   /api/v1/*  (cookie)       │ backend/server.js        │
│ - Site (müşteri)       │ ◄───────────────────────────│ - routes → controllers   │
│ - /admin (staff)       │                             │   → services → Prisma    │
│ - /quote/:t, /bids/:t  │                             └───────┬──────────┬───────┘
└────────────────────────┘                                     │          │
                                                       ┌───────▼───┐  ┌───▼──────────┐
                                                       │PostgreSQL │  │ S3 / local    │
                                                       │ (Prisma)  │  │ storage       │
                                                       └───────────┘  └──────────────┘
```

**Bağlantılar:**
- Frontend, API adresini `VITE_API_BASE_URL` ile alır, varsayılan `http://localhost:4001/api/v1` (`frontend/src/api/http.js`).
- Backend, `FRONTEND_ORIGIN` ile izinli kaynakları belirler (`server.js` içinde `allowedOrigins`).
- Tarayıcı çerezleri (`pl_admin_token`, `allpodi_customer_token`) `credentials: "include"` ile gönderilir (`frontend/src/admin/api/adminClient.js`, `frontend/src/api/http.js` içindeki `apiSession`).

### 3.2 İstek yaşam döngüsü (request-response lifecycle)

Bir `POST /api/v1/rfqs` isteğinin yolu:

1. **Express giriş noktası:** `server.js` içinde `helmet()` → `cors()` → `rateLimit("/api", 120/dk)` → `express.json()` → `cookieParser()` → `requestLogger`.
2. **Yol eşleşmesi:** `app.use("/api/v1/rfqs", writeLimiter, rfqsRoutes)`. `writeLimiter` 10 dakikada 10 istek.
3. **Doğrulama:** `validate(createRfqSchema, "body")` Zod ile çalışır. Hata olursa `next(err)` ile `errorHandler`'a gider (400).
4. **Controller:** `rfqs.controller.js` içindeki `createRfq`. Honeypot alanı `website` doluysa sahte başarı döner.
5. **Service:** `rfqService.createRfq(payload)`. Önce `submissionId` ile idempotency kontrolü, sonra telefon normalizasyonu, `assertBulkMinimum`, `assertPrintAreaArtwork`.
6. **Transaction:** `prisma.$transaction(async (tx) => ...)`. Kişi kaydı (`resolveContact`), RFQ oluşturma, her kalem için `resolveRfqItem`, çalışma kopyası (`seedWorkingItemsFromRfqItems`), aktivite kaydı.
7. **Cevap:** `sendSuccess(res, { rfq }, 201)` → `{ success: true, data: { rfq } }`.
8. **Hata durumu:** Beklenen hatalar `ApiError` ile gelir ve gerçek mesajlarıyla döner. Beklenmeyenler `errorHandler` tarafından maskelenir, `500 Internal Server Error` döner.

### 3.3 Veri akışı diyagramı (fiyat ve adet)

```
Stüdyo (tarayıcı)                 Sunucu (kaynak doğrulama)
 quantity, sizes, colorId  ──►  rfqItemSchema (Zod)
 customizationData             sizes toplamı = quantity  (refine)
                               assertBulkMinimum: toplam >= 15
                               resolveRfqItem:
                                 product (slug) bulunur
                                 estimatedUnitPrice = computeEstimateForQuantity
                                   (tarayıcıdan gelen fiyat YOK sayılır)
                               RFQItem snapshot olarak kaydedilir
```

Kural: fiyat asla istemciden alınmaz. `backend/src/services/pricingEstimate.js` yalnızca veritabanındaki `ProductPriceTier` ve `fixedPrice` alanlarını kullanır.

### 3.4 Tasarım desenleri (design patterns)

| Desen | Nerede | Açıklama |
|---|---|---|
| Katmanlı mimari (layered) | `routes → controllers → services → prisma` | Her katman bir işi yapar. Controller HTTP ile ilgilenir, service iş kurallarını yapar |
| Saf kural fonksiyonları | `producerBidRules.js`, `quotationEligibility.js`, `bulkRules.js` | Veritabanına dokunmaz, birim testi kolaydır |
| Snapshot (anlık kopya) | `RFQItem.productNameSnapshot`, `QuotationLine.productCodeSnapshot` | Geçmiş kayıt, katalog değişince bozulmaz |
| İdempotency (tekrarlanabilirlik) | `submissionId` (unique), `createRfq` başında kontrol | Çift gönderimde aynı kayıt döner |
| Satır kilidi (pessimistic lock) | `rfqRowLock.lockRfq` (`SELECT ... FOR UPDATE`) | Eşzamanlı teklif seçimi ve düzenlemeyi sıraya koyar |
| Hash'lenmiş token | `quoteToken.js` (SHA-256), `Quotation.accessTokenHash` | Veritabanı sızsa bile bağlantı çalınamaz |
| Sürüm zinciri (versioning) | `Quotation.quotationGroupId`, `supersedesId` | Revizyon yeni satır olarak eklenir, eski satır geçmişte kalır |
| Strateji (storage) | `services/storage/index.js` | S3 ve yerel disk aynı arayüzü sunar |
| Fail-fast başlangıç | `startup/validateConfig.js`, `server.js` `start()` | Eksik yapılandırmada sunucu hiç açılmaz |

### 3.5 Klasör yapısı (kaynak ağacı)

```
allpodi-bulk-order/
├── api/index.js                     Vercel serverless girişi (backend'i yeniden dışa aktarır)
├── backend/
│   ├── server.js                    Express uygulaması, middleware ve rota bağlantıları
│   ├── prisma/
│   │   ├── schema.prisma            Tek veri modeli kaynağı
│   │   ├── migrations/              SQL migration dosyaları (2026 tarihli)
│   │   ├── seed.js                  Geliştirme verisi (ALLOW_DEV_SEED ile)
│   │   └── createStaffUser.js       Personel oluşturma (CLI)
│   ├── src/
│   │   ├── routes/                  URL → controller eşlemesi
│   │   ├── controllers/             HTTP katmanı (istek/cevap)
│   │   ├── services/                İş kuralları ve veritabanı işleri
│   │   │   ├── catalogAdmin/        Katalog yönetimi (admin)
│   │   │   └── storage/             S3 ve yerel disk
│   │   ├── middleware/              auth, doğrulama, hata yönetimi, yükleme
│   │   ├── validation/              Zod şemaları
│   │   ├── utils/                   ApiError, asyncHandler, sendSuccess, safeLog
│   │   ├── startup/                 Yapılandırma doğrulama
│   │   └── config/business.js       İş sabitleri
│   ├── scripts/                     Bakım ve taşıma betikleri (backfill, cleanup)
│   └── test/                        node --test dosyaları
├── frontend/
│   ├── src/
│   │   ├── App.jsx                  Tüm rotalar (lazy yükleme)
│   │   ├── pages/                   Müşteri sayfaları (Studio, Account, Bids, Quote)
│   │   ├── components/              Yeniden kullanılan bileşenler (layout, customizer)
│   │   ├── api/                     Müşteri API istemcileri (fetch sarmalayıcı)
│   │   ├── admin/                   Admin uygulaması (ayrı kabuk)
│   │   │   ├── pages/               Admin sayfaları
│   │   │   ├── api/                 Admin API istemcileri
│   │   │   └── context/             Admin oturum bağlamı
│   │   ├── analytics/               İlk taraflı analitik
│   │   └── utils/                   Saf yardımcılar ve testler
│   └── vite.config / package.json
├── DEPLOYMENT.md (backend/)         Dağıtım ve üretim kılavuzu
└── .env.example dosyaları           Yalnızca değişken adları
```

---

## 4. Veritabanı

### 4.1 Genel bakış

Şema `backend/prisma/schema.prisma` dosyasındadır. PostgreSQL kullanır. Toplam **32 model** ve **14 enum** içerir (`grep -c "^model "` ve `grep -c "^enum "` ile doğrulandı). Modeller üç ana gruba ayrılabilir:

- **Katalog:** `Category`, `Product`, `ProductCategory`, `ProductPriceTier`, `Color`, `ProductColor`, `ProductVariant`, `ProductSpecification`, `ProductAsset`, `PlacementZone`, `ProductRelated`, `Tag`, `ProductTag`, `Solution`, `SolutionProduct`, `ProductAttributeConfig`, `ProductAttribute`.
- **Satış:** `Contact`, `Company`, `Lead`, `RFQ`, `RFQItem`, `RfqWorkingItem`, `ProducerBid`, `ArtworkAsset`, `Customer`, `RFQActivity`, `InternalNote`.
- **Teklif ve personel:** `Quotation`, `QuotationLine`, `StaffUser`.
- **Analitik:** `AnalyticsEvent`.

### 4.2 Anahtarlar ve ilişkiler

| İlişki | Tür | Silme davranışı | Kaynak |
|---|---|---|---|
| `Product` → `ProductPriceTier` | 1:N | Cascade | `schema.prisma` |
| `Product` ↔ `Category` | M:N (`ProductCategory`) | Cascade | ara tablo `product_categories` |
| `Product.primaryCategory` → `Category` | N:1 | Restrict | kategori silinemez, ürün varken |
| `Product` → `ProductColor` ↔ `Color` | M:N | Cascade | `product_colors` |
| `ProductAsset.color` → `Color` | N:1 opsiyonel | SetNull | renk silinince görsel kalır |
| `PlacementZone.asset` → `ProductAsset` | N:1 opsiyonel | SetNull | |
| `Contact` → `Lead`, `RFQ` | 1:N | Restrict | iletişim, talepler varken silinemez |
| `RFQ` → `RFQItem` | 1:N | Cascade | |
| `RFQ` → `ProducerBid` | 1:N | Cascade | |
| `RFQ` → `RfqWorkingItem` | 1:N | Cascade | |
| `RFQ` → `Quotation` | 1:N | Cascade | |
| `RFQ.customer` → `Customer` | N:1 opsiyonel | SetNull | hesap silinse talep kalır |
| `RFQItem` → `ArtworkAsset` | 1:N opsiyonel | SetNull | |
| `Quotation.supersedes` ↔ `supersededBy` | 1:1 öz-ilişki | SetNull | sürüm zinciri |
| `Quotation` → `QuotationLine` | 1:N | Cascade | |
| `Quotation.createdBy` → `StaffUser` | N:1 | Restrict | personel, teklif varken silinemez |
| `ProductAttribute.attribute` → config | N:1 | Restrict | config silinmesi, değer kaybını önler |

### 4.3 Benzersizlik (unique) kısıtları

| Model | Alan(lar) | Amaç |
|---|---|---|
| `Product` | `slug`, `productCode` | URL kimliği ve kalıcı ürün kodu (`PL-PO-001`) |
| `Category`, `Color`, `Tag` | `slug` | URL kimliği |
| `ProductCategory` | `(productId, categoryId)` | Aynı kategoriye iki kez eklenemez |
| `ProductColor` | `(productId, colorId)` | |
| `ProductVariant` | `(productId, code)` | Aynı beden kodu iki kez olamaz |
| `ProductRelated` | `(productId, relatedProductId)` | |
| `RFQ` | `reference`, `submissionId`, `bidsAccessTokenHash` | Referans, idempotency, token |
| `Contact` | `phone` | Telefon birincil dedup anahtarı |
| `Lead` | `reference`, `submissionId` | |
| `Customer` | `email` | Hesap e-postası |
| `ProducerBid` | `(rfqId, producerLabel)` | Aynı üretici iki kez teklif veremez |
| `Quotation` | `(quotationGroupId, version)`, `supersedesId`, `accessTokenHash` | Sürüm tekilliği, token |
| `StaffUser` | `email` | Giriş |
| `ProductAttribute` | `(productId, attributeId)` | |
| `ProductAttributeConfig` | `key` | Makine anahtarı |

### 4.4 Indeksler

Sorgu desenlerine göre eklenmiş indeksler: `rfqs(status)`, `rfqs(contactId)`, `rfqs(customerId)`, `rfqs(assignedToUserId)`, `quotations(status)`, `quotations(quotationGroupId)`, `rfq_activity(rfqId)`, `analytics_events(eventType, createdAt)`, `artwork_assets(status)`, `artwork_assets(expiresAt)`. Süresi dolan artwork'leri temizleyen betik bu indeksleri kullanır.

### 4.5 Veri bütünlüğü: veritabanı mı, uygulama mı?

Schema yorumları kuralları açıkça yazar. Bazı kurallar **veritabanında** tanımlıdır, bazıları **uygulamada**:

| Kural | Nerede uygulanır | Dosya |
|---|---|---|
| Toplam adet ≥ 15 | Uygulama | `services/bulkRules.js` |
| Baskı alanı için artwork zorunluluğu | Uygulama | `services/printAreas.js` |
| `primaryCategoryId` aynı zamanda M:N tablosunda olmalı | Uygulama (DB'de CHECK yok) | `services/catalogAdmin/productAdmin.js` |
| Aktif çözüm en az bir aktif ürün içermeli | Uygulama | `services/catalogAdmin/solutionAdmin.js` |
| DISCOUNT satırı ≤ 0 | Uygulama | `validation/quotations.schema.js` |
| Gönderilmiş teklifte satır fiyatı boş olamaz | Uygulama | `services/quotationService.js` |
| Bir artwork yalnızca bir kez kullanılır | Uygulama (`PENDING → ATTACHED` geçişi) | `services/rfqItem.js` |
| Bir talepte tek seçilmiş teklif | Uygulama + satır kilidi | `services/producerBids.js` |
| Telefon tekilliği | Veritabanı (`unique`) | `Contact.phone` |

**Önemli mülakat noktası:** Prisma, "bu FK değeri ara tabloda da olmalı" gibi çapraz tablo kısıtlarını desteklemez. Bu yüzden `primaryCategoryId` kuralı uygulamada tutulur. Bu bir **bilinçli bir trade-off**tur. Daha sağlam çözüm, PostgreSQL'de deferred constraint trigger yazmaktır. Bu önerilen bir iyileştirmedir, mevcut kodda yoktur.

### 4.6 İşlemler (transactions)

Birden fazla tabloya yazan işlemler `prisma.$transaction(async (tx) => ...)` içindedir:

- **RFQ oluşturma** (`rfqService.createRfq`): kişi, RFQ, kalemler, artwork bağlama, çalışma kopyası, aktivite tek transaction'da. Biri başarısız olursa hiçbiri kaydedilmez. Kanıt: kodun yorumu "so a submission that fails partway never creates a partial RFQ".
- **Teklif seçimi** (`producerBids.selectBidForRfq`): RFQ kilitlenir, durum `SENT_TO_PRODUCER` yapılır, seçilen teklif `SELECTED`, diğerleri `NOT_SELECTED`, aktivite yazılır.
- **Teklif ekleme** (`producerBids.createProducerBid`): kilit, bid oluşturma, gerekirse durum değişimi, aktivite.

### 4.7 Satır kilidi (pessimistic locking)

`backend/src/services/rfqRowLock.js`:

```js
async function lockRfq(tx, rfqId) {
  await tx.$queryRaw`SELECT id FROM rfqs WHERE id = ${rfqId} FOR UPDATE`;
  return tx.rFQ.findUnique({ where: { id: rfqId } });
}
```

**Basit anlatım:** İki kişi aynı anda bir teklif seçmeye çalışsın. Birincisi satırı kilitler, ikincisi bekler. Birincisi bitince ikincisi durumu okur, artık `PENDING_BIDS` değildir ve hata alır. Böylece çift seçim olmaz.

**Neden kilidi sonra okuyoruz?** Durum transaction başlamadan okunsaydı, arada değişmiş olabilirdi. Kod önce kilidi alır, sonra okur. Bu kodun yorumunda da açıkça yazılı.

### 4.8 Migration'lar

`backend/prisma/migrations/` altında kronolojik dosyalar var. Örnekler:

| Migration | İçerik (dosya adından ve yorumdan) |
|---|---|
| `20260824183557_init` | İlk şema |
| `20260824192723_phase2_leads_rfq_artwork` | Lead, RFQ, artwork |
| `20260825010028_phase3_staff_auth_quotations` | Personel, teklif |
| `20260825020000_phase4_quote_access_tokens` | Teklif erişim tokenları |
| `20260828073900_product_category_m2m_step1_add` ve `..._step2_finalize` | Ürün-kategori M:N geçişi (iki adım) |
| `20260902020000_quotation_line_product_snapshot` | Teklif satırı snapshot alanları |
| `20260903120000_add_analytics_events` | Analitik |
| `20261218150000_producer_bids` | Üretici teklifleri |
| `20261219192627_customer_accounts` | Müşteri hesapları |
| `20261220100000_customer_session_version` | `sessionVersion` (çıkış sonrası token iptali) |

**Geliştirme:** `npm run prisma:migrate` (`prisma migrate dev`). **Üretim:** `npm run prisma:deploy` (`prisma migrate deploy`). Üretimde `migrate dev` kullanılmaz çünkü şema sıfırlama yapabilir.

**Çift adımlı M:N geçişi** (`product_category_m2m_step1_add` → `step2_finalize`): Veriyi kaybetmeden alan değiştirmenin standart yolu. Önce yeni yapı eklenir, veri taşınır, sonra eski alan kaldırılır. Bu, canlı veritabanında kesintisiz geçiş için önemli bir mülakat konusudur.

### 4.9 ER diagramı (ana model)

```
Contact ──1:N──► RFQ ──1:N──► RFQItem ──1:N──► ArtworkAsset (opsiyonel)
   │              │ │
   │              │ ├─1:N──► ProducerBid      (rfqId, producerLabel unique)
   │              │ ├─1:N──► RfqWorkingItem   (çalışma kopyası)
   │              │ ├─1:N──► RFQActivity      (append-only)
   │              │ ├─1:N──► InternalNote
   │              │ └─1:N──► Quotation ──1:N──► QuotationLine
   │              │                 │
   │              │                 └─ supersedes ↔ supersededBy (1:1)
   │              │
Customer ─1:N─────┘  (RFQ.customerId, opsiyonel)

Product ──N:M──► Category   (ProductCategory, primaryCategoryId ayrıca)
Product ──N:M──► Color      (ProductColor)
Product ──1:N──► ProductPriceTier, ProductVariant, ProductSpecification
Product ──1:N──► ProductAsset ──1:N──► PlacementZone
Product ──N:M──► Tag        (ProductTag)
Product ──N:M──► Solution   (SolutionProduct)
Product ──1:N──► ProductAttribute ──► ProductAttributeConfig

StaffUser ──1:N──► Quotation (createdBy), InternalNote (author)
```

### 4.10 Şemada yanlış ya da eski yorumlar

Dürüst olmak için bunları bilmek gerekir:

1. **`StaffUser` yorumu:** "No public signup — rows are created via prisma/createStaffUser.js only." Bu oturumda `POST /api/v1/admin/auth/register` eklendi (davet kodu gerekir). Yorum artık eski. Kod doğru, yorum güncellenmeli.
2. **`RFQ.currency` varsayılanı `INR`**, ama `rfqService.createRfq` `currency: "USD"` yazar. Veritabanı varsayılanı ile uygulama değeri çelişiyor. Bu bir tutarsızlıktır ve mülakatta sorulabilir.
3. **`RFQItem` yorumu** `src/services/rfqValidation.js` dosyasına atıf yapar. Bu dosya listede yoktur. Doğru dosya `rfqItem.js` ve `rfqs.schema.js`.

---



## 5. Backend

### 5.1 Sunucu yapılandırması (`backend/server.js`)

Sunucu bir Express uygulaması olarak kurulur ve `module.exports = app` ile dışa aktarılır. Bu sayede aynı uygulama iki yerde çalışır:

- **Yerel geliştirme / üretim:** `node server.js` çalıştığında `require.main === module` doğru olduğu için `start()` çağrılır, sunucu dinlemeye başlar (port `PORT`, varsayılan **4001**).
- **Vercel serverless:** `api/index.js` yalnızca `require("../backend/server.js")` yapar. `listen()` çağrılmaz.

**Başlangıç sırası (`start()`):**

```js
async function start() {
  const { ok, errors } = validateConfig();   // 1. yapılandırma kontrolü
  if (!ok) { ... process.exit(1); }          // eksikse hiç açılmaz
  try { await prisma.$connect(); }           // 2. veritabanı gerçekten bağlanır mı
  catch (err) { ...; process.exit(1); }
  app.listen(PORT, ...);                     // 3. ancak şimdi trafik kabul edilir
}
```

**Kavram: fail-fast.** Eksik bir ortam değişkeni varsa sunucunun "çalışıyor gibi görünüp her istekte patlaması" yerine, hiç başlamaması tercih edilir. Bu, `startup/validateConfig.js` içindeki `validateConfig(env)` fonksiyonunun saf (pure) olmasıyla birlikte test edilebilir hale gelir (`test/validateConfig.test.js`).

**Middleware sırası (önemli, sırası değiştirilemez):**

| # | Middleware | Ne yapar |
|---|---|---|
| 1 | `helmet()` | Güvenlik başlıkları (CSP dahil varsayılanlar) |
| 2 | `cors({ origin, credentials: true })` | `FRONTEND_ORIGIN` listesi dışındaki kaynakları reddeder |
| 3 | `rateLimit` (`/api`, 120 / 60 sn) | Genel API sınırı |
| 4 | `express.json()` | JSON gövdesini ayrıştırır |
| 5 | `cookieParser()` | `req.cookies` oluşturur |
| 6 | `requestLogger` | İstek günlüğü (token içeren yollar redakte edilir) |
| 7 | Rota bazlı sınırlar ve auth | Aşağıdaki tabloya bakın |
| 8 | 404 (`/api`) | Bilinmeyen API yolu için JSON 404 |
| 9 | `errorHandler` | En son kayıtlı; tüm hataları tek biçimde döner |

**Ortam değişkenleri (yalnızca adlar, değerler yok):** `backend/.env.example` dosyasındaki anahtarlar: `PORT`, `DATABASE_URL`, `FRONTEND_ORIGIN`, `TRUST_PROXY`, `AWS_REGION`, `AWS_S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BASE_URL`, `ARTWORK_URL_SECRET`, `BACKEND_PUBLIC_URL`, `JWT_SECRET`, `ADMIN_INVITE_CODE`, `NODE_ENV`, `PUBLIC_APP_URL`, `WHATSAPP_NUMBER`, `SUPPORT_EMAIL`, `ALLOW_DEV_SEED`, `ALLOW_ADMIN_BOOTSTRAP`. Frontend: `VITE_API_BASE_URL`, `VITE_USE_MOCK_CATALOG`.

**Zorunluluk kuralları (`startup/validateConfig.js`):**
- Her ortamda: `DATABASE_URL`.
- `NODE_ENV=production` iken: `JWT_SECRET`, `FRONTEND_ORIGIN`, `PUBLIC_APP_URL`, ve üçlü S3 yapılandırması (`AWS_S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`). Gerekçe kodun yorumunda: müşteri artwork'ü sessizce yerel diske düşmemeli.
- `WHATSAPP_NUMBER` varsa yalnızca rakam olmalı, 8-15 hane.

### 5.2 Rota haritası

`server.js` içindeki bağlantılar:

| Yol | Rota dosyası | Koruma |
|---|---|---|
| `/product-assets` | `express.static` (yalnızca yerel geliştirme) | Herkese açık |
| `/api/v1/products` | `products.routes.js` | `noCache` |
| `/api/v1/categories` | `categories.routes.js` | `noCache` |
| `/api/v1/solutions` | `solutions.routes.js` | `noCache` |
| `/api/v1/leads` | `leads.routes.js` | `writeLimiter` (10 dk / 10) |
| `/api/v1/rfqs` | `rfqs.routes.js` | `writeLimiter` |
| `/api/v1/uploads` | `uploads.routes.js` | `uploadLimiter` (10 dk / 20) |
| `/api/v1/artwork-preview` | `artworkPreview.routes.js` | Yerel depolama, imzalı URL |
| `/api/v1/quotes` | `publicQuotes.routes.js` | `publicQuoteLimiter` (dk / 30) |
| `/api/v1/bids` | `publicBids.routes.js` | `publicQuoteLimiter` |
| `/api/v1/account` | `account.routes.js` | `requireTrustedOrigin` + `requireCustomerAuth` (bazı rotalarda) |
| `/api/v1/config/public` | `publicConfig.routes.js` | Herkese açık |
| `/api/v1/analytics` | `analytics.routes.js` | `noCache`, kendi sınırlayıcısı |
| `/api/v1/admin/auth` | `adminAuth.routes.js` | Giriş ve kayıt sınırlayıcıları; `me`, `logout` korumalı |
| `/api/v1/admin` | `admin.routes.js` | `adminWriteLimiter` (dk / 60), `requireStaffAuth`, `requireTrustedOrigin` |
| `/health` | `server.js` içinde | Veritabanına `SELECT 1` ile gerçek kontrol |
| `/sitemap.xml` | `services/sitemap.js` | Herkese açık |

**Admin alt rotaları** (`admin.routes.js`): `/dashboard`, `/leads`, `/rfqs`, `/quotations`, `/staff`, `/catalog`. Kaynak yorumu şunu söyler: bu rotalar `server.js` tarafından zaten korunduğu için, tek tek rotalarda auth tekrarlanmaz. Böylece bir rota yanlışlıkla korumasız kalamaz. Kaynak ayrıca katalog yazma rotalarının çoğuna `requireRole("ADMIN")` eklediğini belirtir.

### 5.3 Katmanlar: route, controller, service

Her özellik aynı üç katmanı izler:

```
routes/rfqs.routes.js          →  "POST /"  ile  validate(createRfqSchema) ve controller'ı bağlar
controllers/rfqs.controller.js →  req.validated.body alır, service'i çağırır, sendSuccess ile döner
services/rfqService.js         →  iş kuralları + Prisma transaction
```

**Neden bu ayrım?** Controller HTTP'ye bağlıdır (`req`, `res`). Service ise HTTP bilmez, bu yüzden birim testleri ve betikler aynı mantığı kullanabilir. Örneğin `scripts/` altındaki betikler servisleri doğrudan çağırır.

**Cevap biçimi.** `backend/src/utils/sendSuccess.js` başarı zarfını üretir: `{ "success": true, "data": ... }`. Hatalar `ApiError` ile `{ "success": false, "message": "...", "details"?: ... }` olur.

### 5.4 Hız sınırları (rate limiting)

| Sınır | Pencere / limit | Amaç | Nerede |
|---|---|---|---|
| Genel API | 60 sn / 120 | Kötüye kullanım | `server.js` |
| Müşteri talep/lead | 10 dk / 10 | Spam | `writeLimiter` |
| Yükleme | 10 dk / 20 | Dosya spam'i | `uploadLimiter` |
| Teklif bağlantısı | 60 sn / 30 | Token tarama | `publicQuoteLimiter` |
| Admin yazma | 60 sn / 60 | Yanlış ya da ele geçirilmiş oturum | `adminWriteLimiter` |
| Admin giriş | 15 dk / 8 | Parola tahmini | `loginLimiter` (`adminAuth.routes.js`) |
| Admin kayıt | 60 dk / 10 | Davet kodu tahmini | `registerLimiter` (`adminAuth.routes.js`) |
| Müşteri giriş | 15 dk / 10 | Parola tahmini | `signInLimiter` (`account.routes.js`) |
| Müşteri kayıt | 60 dk / 10 | Hesap spam'i | `registerLimiter` (`account.routes.js`) |

**Önemli sınırlama:** `express-rate-limit` varsayılan olarak bellekte sayar. Yani sayaç süreç başına tutulur. Birden fazla sunucu örneği ya da Vercel'in birden fazla serverless örneği çalışıyorsa, her biri kendi sayacını tutar ve gerçek sınır beklenenden yüksek olur. Çözüm, Redis gibi paylaşılan bir mağaza kullanmaktır. Bu, önerilen bir iyileştirmedir, mevcut kodda yoktur.

### 5.5 Doğrulama (validation)

**Zod şemaları** `backend/src/validation/` altındadır. Her şema `strict()` ile tanımlanır, yani bilinmeyen alanlar **reddedilir**. Bu, istemcinin beklenmeyen alan göndermesini engeller (mass assignment saldırısına karşı).

`validate(schema, source)` middleware'i (`backend/src/middleware/validate.js`) doğrulanmış sonucu `req.validated[source]` içine koyar. Kaynak kodda açık bir uyarı var: Express 5'te `req.query` bir getter'dır, `req.query = x` **sessizce işe yaramaz**. Bu yüzden değer `req.validated` içine yazılır.

**RFQ kalemi şemasından örnek** (`backend/src/validation/rfqs.schema.js`):

```js
const rfqItemSchema = z.object({
  productId: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().min(1).max(300).optional(),
  colorId: z.string().trim().min(1).max(100).optional(),
  variantId: z.string().trim().min(1).max(100).optional(),
  quantity: z.coerce.number().int().positive().max(1_000_000).optional(),
  sizes: z.record(z.string().trim().min(1).max(20),
                  z.coerce.number().int().min(0).max(1_000_000)).optional(),
  customizationData: z.object({ front, back, pocket, rightSleeve, leftSleeve }).optional(),
}).strict()
  .refine((item) => Boolean(item.productId) || Boolean(item.description), { ... })
  .refine((item) => !item.sizes || item.quantity === undefined ||
    Object.values(item.sizes).reduce((s, c) => s + c, 0) === item.quantity, { ... });
```

**Kavramlar:**
- `z.coerce.number()`: metinden sayıya çevirir (`"12"` → `12`). Form verisi genelde metin gelir.
- `.refine()`: şema ötesi kural. Burada "beden toplamı = adet" ve "ürün ya da açıklama gerekli".
- `.strict()`: fazla alan varsa hata.

**Logo konumu** için `logoPositionSchema`: `cx`, `cy` 0–100 (yüzde), `scale` 0.2–3, `rotation` −180 ile 180 derece arası.

### 5.6 Kimlik doğrulama (authentication)

Ayrıntılı güvenlik bölüm 9'da. Burada akış:

**Personel girişi** (`adminAuth.controller.js` → `login`):
1. `loginSchema` ile e-posta ve parola doğrulanır.
2. `StaffUser` e-postayla bulunur. `active` değilse reddedilir.
3. `verifyPassword` (bcrypt) ile parola kontrol edilir.
4. `lastLoginAt` güncellenir.
5. `signStaffToken` ile JWT üretilir (4 saat).
6. `res.cookie(COOKIE_NAME, token, cookieOptions())` ile HttpOnly çerez yazılır.
7. Cevap: `{ "success": true, "data": { "staffUser": { ... } } }`. Parola hash'i serileştirilmiş cevapta **yoktur** (`serializeStaffUser`).

**Her korumalı istekte** (`requireStaffAuth`):
1. Çerezden token okunur, `verifyStaffToken` ile doğrulanır.
2. `prisma.staffUser.findUnique({ where: { id: payload.sub } })` ile kullanıcı **yeniden okunur**.
3. Kullanıcı yoksa ya da `active === false` ise 401 döner.

**Neden her istekte veritabanı?** Bir personel devre dışı bırakıldığında, elindeki token hâlâ süresi dolmadan geçerli görünür. Ama her istekte kullanıcı okunduğu için bir sonraki istekte reddedilir. Bu, token blocklist tablosu olmadan anında iptal sağlar.

### 5.7 Yetkilendirme (authorization)

Rol: `StaffRole` enum'u iki değer: `ADMIN`, `SALES`.

| Kapsam | Kural | Kaynak |
|---|---|---|
| Admin rotalarına erişim | Aktif herhangi bir personel | `requireStaffAuth` |
| Katalog yazma (ürün, kategori, renk, çözüm, etiket) | Yalnızca `ADMIN` | `requireRole("ADMIN")` (ör. `adminCatalogProducts.routes.js`) |
| Talepler, teklifler, bid girişi, lead | `ADMIN` veya `SALES` | Ek rol kontrolü yok, yani aktif her personel |
| Personel listesi | Aktif herhangi bir personel | `adminStaff.routes.js` yalnızca `GET /` tanımlar |

**Dikkat (mülakatta sorulabilir):** RFQ ve teklif rotalarında rol kontrolü yoktur, dolayısıyla `SALES` bunları yapabilir. Bu bilinçli bir tasarım mı, yoksa eksik mi? Kodda bu ayrım yazılı değil. Brief'te SALES rolü tanımlı değil, yani bu alan belirsiz bırakılmış. Rehberde "mevcut durum" olarak yazıyorum, bir karar olarak değil.

**Müşteri erişimi:** Hesap rotaları yalnızca kendi kaydını görür. `account.controller` tarafında `getRequestForAccount(customerId, reference)` sorgusu `where: { reference, customerId }` kullanır. Başka bir müşterinin talebi istenirse 404 döner (varlığı bile sızdırmaz).

**Token ile erişim:** `/api/v1/bids/:token` ve `/api/v1/quotes/:token` yalnızca token'a bağlıdır. Referans numarası (`PL-RQ-...`) tek başına erişim vermez. Kaynak yorumu bunu açıkça söyler (`quoteToken.js`, `schema.prisma`).

### 5.8 Önemli API uç noktaları (istek ve cevap örnekleri)

Aşağıdaki örnekler kaynak koddaki şemalara ve controller cevaplarına göre hazırlandı. Değerler örnektir, gerçek veri değildir.

**5.8.1 Talep gönderme — `POST /api/v1/rfqs`** (`rfqs.controller.js` → `createRfq`)

İstek:
```json
{
  "contact": { "name": "Ayşe Yılmaz", "phone": "+905551112233", "email": "ayse@example.com", "companyName": "Örnek Ltd." },
  "items": [
    {
      "productId": "cotton-round-neck",
      "colorId": "navy",
      "quantity": 15,
      "sizes": { "S": 5, "M": 10 },
      "customizationData": {
        "front": { "enabled": true, "placementKey": "front", "artworkAssetId": "UUID", "position": { "cx": 50, "cy": 40, "scale": 1, "rotation": 0 } }
      }
    }
  ],
  "sourceType": "CUSTOMIZATION_STUDIO",
  "sourcePath": "/customize/cotton-round-neck",
  "submissionId": "UUID"
}
```

Başarılı cevap (201):
```json
{ "success": true, "data": { "rfq": {
  "id": "UUID", "reference": "PL-RQ-2026-000023", "status": "PENDING_BIDS",
  "itemCount": 1, "createdAt": "2026-12-20T14:09:00.000Z", "bidsToken": "BASE64URL_TOKEN"
} } }
```

Hatalar: 400 (`Total quantity must be at least 15 pieces (currently 12).`), 400 (`Artwork is required for the Chest / Pocket print area.`), 400 (`The sizes must add up to the item quantity.`), 429 (sınır aşıldı).

**Dikkat:** `bidsToken` yalnızca **ilk başarılı gönderimde** döner. Aynı `submissionId` ile tekrar gönderilirse mevcut kayıt döner, ama token dönmez. Bu bilinçli bir tasarımdır: token yalnızca bir kez açıklanır.

**5.8.2 Artwork yükleme — `POST /api/v1/uploads/artwork`** (`uploads.controller.js`)

İstek: `multipart/form-data`, alan adı `file`.

Cevap (201):
```json
{ "success": true, "data": { "artwork": {
  "id": "UUID", "originalFileName": "logo.png", "mimeType": "image/png",
  "size": 48213, "previewUrl": "https://.../signed-url?..."
} } }
```

Hatalar: 400 (`Please upload a PNG, JPG or SVG file.`), 400 (`File is too large — please keep it under 10 MB.`), 400 (`No file was received.`).

**5.8.3 Müşteri teklif sayfası — `GET /api/v1/bids/:token`** (`publicBids.controller.js` → `getBids` → `getCustomerBids`)

Cevap (örnek):
```json
{ "success": true, "data": {
  "reference": "PL-RQ-2026-000023",
  "status": "PENDING_BIDS",
  "currency": "USD",
  "items": [{ "name": "Cotton Round Neck", "colorName": "Navy", "quantity": 15 }],
  "totalQuantity": 15,
  "bids": [
    { "id": "UUID", "producerLabel": "Producer A", "totalPrice": 100, "currency": "USD", "leadTimeDays": 10, "note": null, "status": "OPEN" }
  ],
  "checkout": { "canSelect": true, "completedAt": null, "paymentReference": null }
} }
```

**Sıralama:** Backend teklifleri `createdAt` artan sırasıyla döndürür (`CUSTOMER_INCLUDE`). `CustomerBids.jsx` teklifleri fiyata göre sıralamaz. Bir önceki oturum notunda "en ucuz önce" yazıyordu, ama kodda böyle bir sıralama bulunamadı, bu yüzden rehberde iddia edilmiyor.

**Görünürlük kuralı** (`producerBidRules.bidsVisibleToCustomer`): `PENDING_BIDS` iken yalnızca `OPEN` teklifler; `SENT_TO_PRODUCER` iken yalnızca `SELECTED` teklif; diğer durumlarda hiçbiri. Üretici kimlikleri ya da oluşturan personel bilgisi **serileştirilmez** (`serializeCustomerBid`).

**5.8.4 Teklif seçimi (mock checkout) — `POST /api/v1/bids/:token/select`**

İstek: `{ "bidId": "UUID" }` (`selectBidSchema`, `.strict()`).

Cevap: güncel müşteri görünümü (yukarıdaki yapı), `checkout.completedAt` ve `paymentReference` dolu (`MOCK-1A2B3C4D`).

Hatalar: 404 (bağlantı geçersiz), 409 (zaten bir teklif seçilmiş: `A bid has already been selected for this order.`), 400 (teklif artık kullanılamaz).

**5.8.5 Personel girişi — `POST /api/v1/admin/auth/login`**

İstek: `{ "email": "staff@example.com", "password": "..." }`
Cevap: `{ "success": true, "data": { "staffUser": { "id", "name", "email", "role", "active", ... } } }` + `Set-Cookie: pl_admin_token=...; HttpOnly; SameSite=Strict`.
Hata: 401 `Invalid email or password.` (e-posta ya da parola yanlış olduğunda aynı mesaj, kullanıcı numaralandırmayı önlemek için).

**5.8.6 Personel kaydı — `POST /api/v1/admin/auth/register`** (bu oturumda eklendi)

İstek: `{ "name", "email", "password" (en az 10), "inviteCode" }`, `.strict()`.

| Durum | Cevap |
|---|---|
| `ADMIN_INVITE_CODE` tanımlı değil | 404 `Admin registration is not enabled on this server.` |
| Kod yanlış | 403 `The invite code is not valid.` |
| E-posta zaten var | 409 `An admin account with this email already exists.` |
| Başarılı | 201 `{ staffUser }` (rol `ADMIN`, aktif) |

Kod karşılaştırması `timingSafeEqual` ile SHA-256 özetleri üzerinden yapılır (`services/staffRegistration.js`). Frontend kayıttan sonra aynı bilgilerle `login` çağrısı yapar.

**5.8.7 Müşteri hesabı — `/api/v1/account/*`**

| Yöntem ve yol | Koruma | İşlev |
|---|---|---|
| `POST /register` | Kayıt sınırı | Parola en az 10 karakter (`PASSWORD_MIN`) |
| `POST /login` | Giriş sınırı | `allpodi_customer_token` çerezi |
| `POST /logout` | — | `sessionVersion` artırılır, çerez silinir |
| `GET /me` | `requireCustomerAuth` | Oturumdaki müşteri |
| `GET /requests` | `requireCustomerAuth` | Müşterinin talepleri, yeniden eskiye |
| `GET /requests/:reference` | `requireCustomerAuth` | Yalnızca kendi talebi, değilse 404 |
| `POST /requests/:reference/select` | `requireCustomerAuth` | Hesaptan teklif seçimi |
| `POST /claim` | `requireCustomerAuth` | Bağlantı token'ıyla talebi hesaba bağlar |

**5.8.8 Sağlık kontrolü — `GET /health`**

Başarılı: `{ "status": "ok" }`. Veritabanı yoksa 503 `{ "status": "unavailable" }`. Kaynak yorumu nedenini açıklar: yalnızca süreç canlılığını kontrol eden bir health check, veritabanı düştüğünde yanlış "sağlıklı" der.

### 5.9 Hata yönetimi (`errorHandler.js`)

Tek bir yerden biçimlendirme:

| Hata türü | HTTP | Cevap |
|---|---|---|
| `ApiError` | Hatanın kendi kodu | Güvenli, gerçek mesaj |
| Multer dosya boyutu | 400 | `File is too large — please keep it under 10 MB.` |
| Zod hatası | 400 | İlk doğrulama mesajı |
| Veritabanı erişilemez (`P1001`) | 503 | `Database is unavailable. Please try again shortly.` |
| Diğer her şey | 500 | `Internal Server Error` (ayrıntı yalnızca sunucu günlüğünde, redakte edilmiş) |

**Neden maskeleme?** Prisma hatasının mesajı, isteğin gerçek değerlerini (telefon, e-posta) içerebilir. Ham hata istemciye gönderilirse veri sızar. Bu yüzden `logSafeError` kullanılır (`utils/safeLog.js`), `errorHandler` içindeki kaynak yorumu bunu açıklar.

### 5.10 Başlıca servisler ve sorumlulukları

| Servis dosyası | Sorumluluk |
|---|---|
| `rfqService.js` | Talep oluşturma, idempotency, transaction |
| `rfqItem.js` | Kalem çözümleme: katalog eşleme, fiyat tahmini, artwork bağlama |
| `pricingEstimate.js` | Kademe ve sabit fiyat hesabı (saf fonksiyon) |
| `bulkRules.js` | Toplam ≥ 15 |
| `printAreas.js` | Baskı alanı için artwork zorunluluğu, yerleşim anahtarları |
| `artworkService.js` | Yükleme: doğrulama, SVG temizleme, depolama, PENDING kaydı |
| `artworkValidation.js` | Magic byte, boyut, DOMPurify |
| `producerBids.js` | Teklif ekleme, düzenleme, silme, seçim, müşteri hesabı bağlama |
| `producerBidRules.js` | Teklif durum kuralları (saf fonksiyonlar) |
| `rfqRowLock.js` | `SELECT ... FOR UPDATE` |
| `quotationService.js` | Teklif sürümleri, satırlar, gönderim, iptal |
| `quotationTotals.js` | Satır ve genel toplam (sunucu tarafında) |
| `quotationEligibility.js`, `quotationRevisionRules.js` | Düzenleme ve revizyon kuralları |
| `quoteToken.js`, `quoteReference.js` | Token üretimi, referans numaraları |
| `quotePdf.js` | pdfkit ile PDF üretimi |
| `auth.js` | Parola hash, JWT imzalama ve doğrulama, çerez ayarları |
| `customerAccounts.js` | Müşteri kayıt, giriş (sahte hash ile zamanlama dengesi), çıkış |
| `staffRegistration.js` | Davet kodlu personel kaydı |
| `dashboardService.js`, `dashboardSales.js` | Yönetim paneli metrikleri |
| `analyticsIngest.js`, `analyticsQuery.js` | İlk taraflı analitik |
| `storage/*` | S3 ve yerel depolama arayüzü |

### 5.11 Yazılımın bir sonraki adımı (önerilen, mevcut değil)

- Rate limit için paylaşılan mağaza (Redis).
- Personel rolüne göre RFQ/teklif yazma kısıtı (`requireRole("ADMIN")` ya da yeni `requireRole("ADMIN", "SALES")` ayrımı).
- JWT'ye `iss` ve `aud` iddiaları eklemek.

---

## 6. Frontend

### 6.1 Mimari özet

- **Kabuk (shell) ayrımı:** Müşteri sitesi `SiteLayout` (Header ve Footer) içinde çalışır. Admin uygulaması kendi `AdminLayout` kabuğunda çalışır. Token sayfaları (`/quote/:token`, `/bids/:token`) ayrı, hafif bir kabukla açılır. Kaynak: `App.jsx` yorumları.
- **Kod bölme (code splitting):** Ana sayfa ve ürün listesi eager, diğerleri `React.lazy` ile yüklenir. Bu sayede ziyaretçi, stüdyo kodunu indirmez.
- **Yönlendirme:** `BrowserRouter` + `Routes`. Admin rotaları `RequireAdminAuth` ile korunur. Oturum yoksa `/admin/login` sayfasına yönlendirilir ve geri dönüş yolu `location.state.from` içinde taşınır.

### 6.2 Sayfalar

| Alan | Dosya | Ne yapar |
|---|---|---|
| Ana sayfa | `pages/Home.jsx` | Öne çıkan çözümler ve kategoriler |
| Ürün listesi | `pages/ProductListing.jsx` | Filtreler (`FilterSidebar`, `FilterDrawer`) |
| Ürün detayı | `pages/ProductDetail.jsx` | Renk, beden, fiyat kademesi, stüdyoya geçiş |
| Tasarım stüdyosu | `pages/CustomizationStudio.jsx` | Logo yükleme, konum, renk ve beden dağılımı, talep gönderme |
| Müşteri hesabı | `pages/Account.jsx`, `pages/AccountRequest.jsx` | Giriş, kayıt, talepler, teklif seçimi |
| Teklif seçimi (bağlantı) | `pages/CustomerBids.jsx` | `/bids/:token`, teklif karşılaştırma ve mock checkout |
| Resmi teklif | `pages/CustomerQuote.jsx` | `/quote/:token`, kabul, red, revizyon isteği |
| Kurumsal | `CorporateGifting.jsx`, `Solutions.jsx`, `SolutionDetail.jsx`, `About.jsx`, `Contact.jsx` | İçerik ve iletişim |
| Yasal | `PrivacyPolicy.jsx`, `Terms.jsx`, `ShippingPolicy.jsx`, `ReturnReplacementPolicy.jsx` | Politika sayfaları |
| Admin giriş | `admin/pages/AdminLogin.jsx` | Personel girişi |
| Admin kayıt | `admin/pages/AdminRegister.jsx` | Davet kodlu hesap açma (bu oturumda eklendi) |
| Admin talepler | `admin/pages/RfqsInbox.jsx`, `RfqDetail.jsx` | Talep listesi, teklif girişi, durum |
| Admin teklifler | `QuotationsList.jsx`, `NewQuotation.jsx`, `QuotationEditor.jsx` | Quotation modülü |
| Admin lead | `LeadsInbox.jsx`, `LeadDetail.jsx` | Ön kayıtlar |
| Admin dashboard | `admin/pages/dashboard/*.jsx` | Genel, satış, ürünler, web sitesi, katalog sağlığı sekmeleri |
| Admin katalog | `admin/pages/catalog/*` | Ürün, kategori, renk, çözüm düzenleyicileri |

### 6.3 Bileşenler

- **Layout:** `components/layout/` (Header, Footer, SiteLayout, RouteFallback). Header'da "Sign in" ve "Admin login" bağlantıları (mobil menüde de).
- **Stüdyo:** `components/customizer/` içinde `StudioStage.jsx` (sahne), `CustomizationPreview.jsx` (sürükle, boyutlandır, döndür), `GarmentMockup.jsx` (ürün fotoğrafı üzerine yerleşim).
- **Katalog:** `components/catalogue/` (`CategoryStrip`, `FilterSidebar`, `FilterDrawer`).
- **Ortak:** `components/common/WhatsAppDialog.jsx`, `components/contact/ContactForm.jsx`, `components/gifting/*`.
- **Admin ortak:** `admin/components/` (`AdminLayout`, `RequireAdminAuth`, `StatusBadge`, `ProductPicker`, `PeriodSelect`, grafikler).

### 6.4 Hook'lar ve durum yönetimi

Projede Redux, Zustand ya da React Query **yoktur**. Gerekçe, `api/http.js` başlığında yazılı: "The API is a handful of read-only GET endpoints; a thin wrapper is all this needs." Durum üç yerde tutulur:

| Ne | Nerede | Kapsam |
|---|---|---|
| Bileşen durumu | `useState` | Form alanları, yükleme ve hata durumu (ör. `AdminRegister.jsx`) |
| Admin oturumu | `AdminAuthContext` (`admin/context/`) | Tüm admin ağacı; `status` ve `login` sağlar |
| Müşteri talepleri (tarayıcı) | `localStorage` (`utils/myRequests.js`) | Bağlantı token'ları, en fazla birkaç kayıt |
| Ziyaretçi kimliği | `localStorage` (`analytics/track.js`) | Anonim `visitorId` |
| UTM parametreleri | `sessionStorage` (`api/submission.js`) | Sekme başına bir kez yakalanır |
| Giriş sonrası dönüş yolu | `sessionStorage` (`utils/afterSignIn.ts`) | Sekmeye özel, sunucuya gitmez |

**Önemli güvenlik notu:** `myRequests.js` içinde `bidsToken` tarayıcının `localStorage`'ında tutulur. Bu, bölüm 9'da değerlendirilen bir ödünleşimdir. Dosyadaki "there are no customer accounts yet" yorumu eski: hesaplar artık var.

**Admin oturumunun bir istemci kopyası yoktur.** Token HttpOnly çerezdedir ve JavaScript ile okunamaz. Oturum durumu sunucudan (`/api/v1/admin/auth/me`) sorgulanır.

### 6.5 API entegrasyonu

Üç ayrı istemci vardır:

**1. Müşteri istemcisi (`frontend/src/api/http.js`):**

```js
export async function apiGet(path, { params } = {}) { ... }   // GET, cookie yok
export async function apiPost(path, payload) { ... }          // POST, JSON
export async function apiSession(method, path, payload) { ... } // credentials: "include"
export async function apiUpload(path, file) { ... }            // multipart, alan adı "file"
```

Tüm fonksiyonlar `{ success, data }` zarfını açar. Başarısızlıkta `ApiRequestError` (mesaj ve HTTP durumu ile) fırlatır. Bu sayede çağıran kod zarfı bilmek zorunda kalmaz. Ağ hatası ayrı bir mesajla ele alınır ("Could not reach the server").

**2. Admin istemcisi (`frontend/src/admin/api/adminClient.js`):** Her istekte `credentials: "include"` gönderir. Dosyanın başlığına göre: 401 "giriş sayfasına yönlendir" anlamına gelir, genel bir hata bildirimi değil.

**3. Adaptör katmanı (`frontend/src/api/adapters.js`):** Backend'in ürün şeklini (slug, kod, fiyat kademeleri) bileşenlerin beklediği şekle çevirir. Kaynak: `rfqs.js` yorumu, ürün kimliklerinin slug ve kod olduğunu söyler.

**Gönderim zarfı (`api/submission.js`):** `submissionId` (idempotency) ve `sourceType`/`sourcePath` alanlarını ekler. Bu alanlar, teklif isteğinin nereden geldiğini takip etmek için kullanılır.

### 6.6 Form yönetimi

Formlar kontrollü bileşenlerdir (`value` + `onChange`). Örnek: `AdminRegister.jsx`:

```jsx
<label className={styles.field}>
  <span>Password (at least 10 characters)</span>
  <input type="password" required minLength={10} autoComplete="new-password"
         value={password} onChange={(event) => setPassword(event.target.value)} />
</label>
```

**Doğrulama iki katmanlıdır:**
- **Tarayıcı:** `required`, `type="email"`, `minLength`. Kullanıcıya hızlı geri bildirim verir.
- **Sunucu:** Zod şemaları (bölüm 5.5). İstemci doğrulaması **güvenlik değildir**, sadece kullanıcı deneyimidir.

Stüdyo formu daha karmaşıktır: beden toplamı, renk satırları ve toplam adet hesabı. Kaynak `utils/requestLines.js` içinde `validateRequestLines`, `evenSplit`, `lineTotal` ve `sumSizes` fonksiyonları vardır. Ayrıca `utils/bulkRules.js` içinde `minOrderQuantity(moq) = max(moq, 15)` yazılıdır. Bu mantık sunucudaki `bulkRules.js` ile aynı kuralı tekrarlar. Sunucu her zaman son sözü söyler.

### 6.7 Stilleme ve duyarlı tasarım

- **CSS Modules:** Her bileşenin kendi `*.module.css` dosyası vardır (ör. `AdminLogin.module.css`). Sınıf adları çakışmaz.
- **Tasarım değişkenleri:** `var(--color-navy, #0f1b2d)` gibi, yedek (fallback) değerli CSS değişkenleri.
- **Duyarlılık:** `Header.module.css` içinde `@media (max-width: 1023px)` ile masaüstü bağlantıları gizlenir, mobil menü açılır. Yani bağlantılar hem masaüstünde hem mobilde görünür.
- **Yazı tipleri ve kırılma noktaları:** Her sayfa kendi `clamp()` ya da `@media` kurallarını taşır (`CustomizationPreview.module.css` içinde `font-size: clamp(6px, 1vw, 8px)` örneği).

### 6.8 Hata ve yükleme durumları

| Durum | Nasıl ele alınır | Örnek |
|---|---|---|
| Yükleniyor | `React.Suspense` + `RouteFallback` (rota), `submitting` durumu (düğme) | `AdminLogin.jsx`: "Signing in…" |
| Sunucu hatası | `ApiRequestError` mesajı, `role="alert"` ile okunur | `AdminLogin.jsx` içindeki `styles.error` |
| Ağ kesintisi | "Could not reach the server." | `http.js` |
| Yetki yok | Admin: giriş sayfasına yönlendirme (401) | `RequireAdminAuth.jsx` |
| Bulunamadı | `NotFound` sayfası (`*` rotası) | `App.jsx` |
| Geçersiz bağlantı | "This link is not valid. Please contact us for a new one." | `producerBids.js`, `CustomerBids.jsx` |

### 6.9 Analitik

`analytics/RouteAnalytics.jsx` rota değişimlerini izler, `analytics/track.js` olayları gönderir. Olay türleri Prisma enum'unda tanımlıdır: `PAGE_VIEW`, `PRODUCT_VIEW`, `RFQ_SUBMITTED`, `WHATSAPP_CLICK` ve diğerleri. `/admin` ve `/quote` yolları kaydedilmez (`schema.prisma` yorumu). Ham IP saklanmaz, User-Agent yalnızca cihaz kategorisine indirgenir.

---

## 7. Temel iş mantığı

Bu bölümde her özellik **UI → API → servis → veritabanı** zincirinde izlenir. Her adımın dosyası verilmiştir.

### 7.1 Ürün kataloğu

**UI:** `ProductListing.jsx` → `FilterSidebar` → `api/catalog.js` → `GET /api/v1/products?...`
**API:** `products.routes.js` → `getProducts` (`products.controller.js`), doğrulama `listProductsQuerySchema`.
**Veri:** `Product` + `ProductPriceTier` + `ProductColor` + `ProductVariant` + `PlacementZone`.
**Kural:** Yalnızca `active = true` ürünler listelenir. Ürün kodu büyük/küçük harf duyarsız aranır (`mode: "insensitive"`, `products.controller.js` satır 49 yorumu).
**Admin yazma:** `admin/pages/catalog/ProductEditor.jsx` → `catalogAdmin/productAdmin.js`. Kategori ilişkisi M:N'dir (`ProductCategory`), `primaryCategoryId` kanonik kategoriyi belirler. Bu bağlantı uygulama katmanında korunur (bölüm 4.5).

**Fiyat modları** (`PriceMode` enum'u):
- `FIXED`: tek fiyat (`fixedPrice`).
- `TIERED`: adet aralıkları (`ProductPriceTier`), `quoteAboveQty` üstü için "teklif iste".
- `QUOTE_ONLY`: fiyat yok, her zaman teklif.

### 7.2 Görsel yükleme

Projede iki ayrı yükleme yolu vardır:

**(a) Müşteri artwork'ü (özel, kısa ömürlü):**
- **UI:** Stüdyo dosyayı seçince `apiUpload("/uploads/artwork", file)` çağrılır (`api/uploads.js`). Kullanıcı talebi göndermeden önce bile yüklenir.
- **API:** `uploadLimiter` → `uploadArtwork` (multer `memoryStorage`, alan `file`) → `uploads.controller.js` → `artworkService.uploadArtwork`.
- **Doğrulama:** `validateUploadedFile`: boyut ≤ 10 MB, magic byte ile PNG, JPG veya SVG. İstemcinin gönderdiği `mimetype` **kullanılmaz**.
- **SVG:** `sanitizeSvg` (DOMPurify) ile temizlenir. `script`, `foreignObject`, `iframe`, `embed`, `object` yasaklıdır.
- **Depolama:** `storage.generateArtworkKey` ile anahtar üretilir, `putObject` ile yazılır. Kayıt: `ArtworkAsset` (`status: PENDING`, `expiresAt` 24 saat sonra).
- **Önizleme:** `getSignedReadUrl` ile 15 dakikalık imzalı URL. Dosya adı `safeDownloadFilename` ile güvenli hale getirilir.
- **Temizlik:** Kullanılmayan PENDING kayıtlar `scripts/cleanupExpiredArtwork.js` ile silinir.

**(b) Ürün görseli (admin, kamuya açık):**
- `middleware/uploadProductImage.js`, `services/catalogAdmin/productAssetAdmin.js` ve `services/storage/productAssets.js`.
- Kayıt: `ProductAsset` (`type`, `url`, `storageKey`, `supportsArtworkOverlay`).

**Kavram: neden iki ayrı tablo?** Müşterinin özel dosyası (artwork) ile kamuya açık katalog görseli farklı güvenlik gereksinimlerine sahiptir. `schema.prisma` yorumu bunu açıkça ayırır: artwork "private storage, signed access only, never a permanent public URL".

### 7.3 Tasarım stüdyosu

**UI:** `pages/CustomizationStudio.jsx` (büyük bir sayfa), `components/customizer/*`.

**Akış:**
1. Ürün ve renk seçimi (`/customize/:productId`).
2. Beden dağılımı: her beden için adet. Toplam, renk satırının adetini verir.
3. Renk satırı eklenir. Her renk için **ayrı bir RFQItem** gönderilir (bu oturumda düzeltilen kural: her renk satırı kendi adetiyle; minimum 1, toplam ≥ 15 talep düzeyinde kontrol edilir).
4. Baskı alanları: ön, arka, göğüs/cep, sağ kol, sol kol. Her biri `enabled` ve isteğe bağlı `artworkAssetId`.
5. Logo konumu: `CustomizationPreview.jsx` içinde pointer olayları (`onPointerMove`) ile sürükleme. Döndürme, logonun üstündeki yuvarlak `RotateHandle` ile yapılır (açı farkı hesaplanır, `snapRotation` ile yakın açılara oturur). Boyut ise `CustomizationStudio.jsx` içindeki bir kaydırıcıdır (`type="range"`, "Size control for one logo"). Sunucu ölçeği 0.2–3 aralığında doğrular.
6. Gönderim: `submitRfq` → `POST /api/v1/rfqs`.

**Konum verisi** (sunucu tarafında doğrulanır, `rfqs.schema.js` `logoPositionSchema`):

| Alan | Aralık | Anlamı |
|---|---|---|
| `cx`, `cy` | 0–100 | Logo merkezinin fotoğrafa göre yüzde konumu |
| `scale` | 0.2–3 | Bölge boyutuna göre çarpan |
| `rotation` | −180…180 | Derece, negatif saat yönünün tersine |

Sunucu bu değeri `RFQItem.customizationData` içinde **olduğu gibi** saklar (`rfqItem.js`). Konum, üretici için bir referanstır, sunucu yeniden hesaplamaz.

### 7.4 Logo konumlandırma ve boyutlandırma (ayrıntı)

- **Koordinat sistemi:** Yüzde (0–100). Pikselde değil, böylece ekran boyutundan bağımsız kalır. Bu, yanıt veren (responsive) tasarım için önemli bir tercihtir.
- **Bölge (placement zone):** Ürün fotoğrafı üzerinde tanımlı bir dikdörtgen (`PlacementZone`: `cx`, `cy`, `width`, `height`, `Decimal(6,3)`). Logo bu bölgenin içine yerleşir.
- **Sabit anahtarlar:** Baskı alanı ön eki için `PRINT_AREA_ZONE_KEYS` (`printAreas.js`): `POCKET → "pocket"`, `RIGHT_SLEEVE → "right-sleeve"`, `LEFT_SLEEVE → "left-sleeve"`.
- **Not:** Kaynak `rfqItem.js` yorumu, placement key'lerin `PlacementZone` ile doğrulanmadığını söyler: "no seeded product has calibrated PlacementZone rows yet". Yani konum verisi şu an istemciden gelen değerle yetinir.

### 7.5 Baskı alanları (print areas)

Beş alan: `front`, `back`, `pocket`, `rightSleeve`, `leftSleeve`.

- **Ön ve arka:** İsteğe bağlı artwork (eski davranış).
- **Göğüs/cep ve kollar:** Yalnızca artwork ile anlamlıdır. `assertPrintAreaArtwork` (`printAreas.js`), `enabled: true` ise `artworkAssetId` zorunlu kılar. Hata: `Artwork is required for the Chest / Pocket print area.`
- **Veritabanı karşılığı:** `PlacementView` enum'u (`FRONT`, `BACK`, `POCKET`, `RIGHT_SLEEVE`, `LEFT_SLEEVE`), `PlacementZone.view` alanında.

### 7.6 Minimum adetler

İki ayrı kavram vardır ve karıştırılmamalıdır:

| Kavram | Değer | Kaynak | Amaç |
|---|---|---|---|
| Ürün MOQ'u | Ürüne özgü (`Product.moq`) | Katalog | Ürünün kendi minimumu |
| Toplam talep minimumu | **15 adet**, tüm kalemler toplamı | `bulkRules.js` (`BULK_MIN_TOTAL`) | Bulk sipariş eşiği |

**Kural:** Toplam talep minimumu, ürün MOQ'unu **değiştirmez**. Yorum: "Per-product MOQ is a separate catalogue value and does not replace this minimum." Ayrıca `createRfq` içinde `assertBulkMinimum` **yazmadan önce** çalışır, yani kısa bir talep hiçbir kayıt oluşturmaz.

**Kenar durumu:** Sepet içindeki renk satırlarının adedi ayrı ayrı 15'ten küçük olabilir. Kural yalnızca **toplam** için geçerlidir. Bu bilinçli bir karardır (brief: "Toplam sipariş adedi minimum 15 olmalıdır").

### 7.7 Toplu siparişler (bulk) ve talep (RFQ)

**Talep durumları** (`RfqStatus` enum'u):

| Durum | Anlamı | Geçiş |
|---|---|---|
| `NEW` | Yeni, henüz işlenmedi | Varsayılan |
| `IN_PROGRESS` | Personel çalışıyor | Teklif silinince buraya döner |
| `PENDING_BIDS` | Teklif bekleniyor / müşteri seçebilir | Oluşturmada veya ilk teklifte |
| `SENT_TO_PRODUCER` | Müşteri teklif seçti (mock checkout) | Teklif seçiminde |
| `QUOTED`, `NEGOTIATING`, `WON`, `LOST`, `CANCELLED` | Diğer yaşam döngüsü | Admin, `rfqStatusTransitions.js` |

**Not:** `createRfq` yeni talebi doğrudan `PENDING_BIDS` olarak oluşturur. Yani talep, personel teklif girmeden müşteriye "teklif bekleniyor" olarak görünür. Bu, kaynak kodda açıkça yazılıdır (`status: "PENDING_BIDS"`, "A new request waits for producer bids from the start").

**Admin tarafı:** `RfqsInbox.jsx` listeyi gösterir (`GET /api/v1/admin/rfqs`, `rfqAdmin.js`). `RfqDetail.jsx` talep, kalemler, teklifler, aktivite ve notları gösterir.

**Durum değişimi kuralları** (`rfqStatusTransitions.js`): ADMIN her durumu ayarlayabilir. Diğer kurallar bu dosyada tanımlıdır.

### 7.8 Üretici teklifleri (producer bids)

**Admin girişi:**
- `RfqDetail.jsx` → "+ Add producer bid" → `POST /api/v1/admin/rfqs/:id/bids`.
- Alanlar (`producerBids.schema.js`): `producerLabel` (1–40), `totalPrice` (pozitif, ≤ 100.000.000), `leadTimeDays` (1–`MAX_LEAD_TIME_DAYS`), `note` (isteğe bağlı).
- Servis: `producerBids.createProducerBid`. Transaction içinde RFQ kilitlenir, `canEnterBids` kontrol edilir (`NEW`, `IN_PROGRESS`, `PENDING_BIDS`), teklif oluşturulur, gerekirse durum `PENDING_BIDS` olur, aktivite yazılır.
- Aynı üretici etiketi iki kez girilemez: `@@unique([rfqId, producerLabel])` (P2002 → 409).

**Düzenleme ve silme:** Yalnızca `OPEN` teklifler ve yalnızca bu durumlarda (`canEditBid`, `canDeleteBid`). Silinince kalan açık teklif yoksa talep `IN_PROGRESS`'e döner (`statusAfterBidRemoved`).

**Müşteri görünümü:** `GET /api/v1/bids/:token` (bölüm 5.8.3). Backend teklifleri `createdAt` sırasıyla döndürür (`CUSTOMER_INCLUDE`), fiyata göre sıralamaz. Karşılaştırmayı müşteri kendisi yapar.

**Üreticiler birbirini görmez:** Üreticilerin hesabı yoktur. Müşteri yalnızca `bidsVisibleToCustomer` kurallarına göre teklifleri görür.

**Bağlantı yenileme:** `regenerateBidsLink` yeni bir token üretir, eski bağlantı hemen çalışmaz hale gelir (yalnızca hash saklanır). Yeni ham token bir kez döner.

### 7.9 Mock checkout ve sipariş onayı

**Sipariş (order) ayrı bir tablo değildir.** Onaylanmış sipariş, `RFQ` satırının `status = SENT_TO_PRODUCER` olmasıyla, `checkoutCompletedAt` dolmasıyla ve `paymentReference` alanıyla temsil edilir. Bu bir mülakat sorusudur: "Neden ayrı bir `Order` tablosu yok?" Cevap: brief'te ayrı bir sipariş yaşam döngüsü istenmedi, talep zaten sipariş niteliğindedir ve mock checkout yalnızca bir seçim adımıdır.

**Seçim akışı** (`producerBids.selectBidForRfq`):

```js
await prisma.$transaction(async (tx) => {
  const fresh = await lockRfq(tx, rfqId);                 // 1. satır kilidi
  if (!rules.canSelectBid(fresh)) throw ApiError.conflict(...); // 2. durum kontrolü
  const bid = await tx.producerBid.findFirst({ where: { id: bidId, rfqId } }); // 3. teklif bu talebe mi ait
  if (bid.status !== "OPEN") throw ...;
  await tx.rFQ.update({ data: { status: "SENT_TO_PRODUCER", checkoutCompletedAt, paymentReference } });
  await tx.producerBid.update({ data: { status: "SELECTED" } });        // 4. seçilen
  await tx.producerBid.updateMany({ where: { rfqId, status: "OPEN", id: { not: bid.id } },
                                    data: { status: "NOT_SELECTED" } }); // 5. diğerleri
  await recordActivity(tx, { type: "BID_SELECTED", ... });             // 6. denetim izi
});
```

**Ödeme referansı:** `MOCK-` + 8 hex karakter (`crypto.randomBytes(4)`). Gerçek bir ödeme sağlayıcısı yoktur.

**Çift tıklama koruması:** İki sekme aynı anda seçim yapsa, ikincisi kilidi bekler, sonra `canSelectBid` `false` döner ve 409 alır.

**Sonuç:** Admin talep detayında "CHOSEN BY CUSTOMER" ve durum `SENT_TO_PRODUCER` görür. Bu oturumda test edildi.

### 7.10 Resmi teklifler (Quotations) — brief dışı modül

**Ne yapar:** Admin, bir talepten (RFQ kaynaklı) ya da telefonla/WhatsApp'la gelen müşteri için (`MANUAL` / `PHONE` / `WHATSAPP` / `OFFLINE`), satır satır fiyatlı resmi bir teklif hazırlar. Müşteri bağlantıyla görüntüler ve kabul/red yanıtı verir.

**Yaşam döngüsü** (`QuotationStatus`):

```
DRAFT ──gönder──► SENT ──görüntüle──► VIEWED ──kabul──► ACCEPTED
                    │                   │
                    │                   └──red──► REJECTED
                    └──yeni sürüm gönderilince──► SUPERSEDED (eski)
  (herhangi bir durumdan) ──iptal──► CANCELLED
```

**Kurallar:**
- **Taslak (DRAFT)** düzenlenebilir. Satırda adet olabilir, fiyat olmadan ("rate required") kaydedilebilir.
- **Gönderilen (SENT)** teklif değiştirilemez. Değişiklik için "Create New Version (V2)" ile yeni bir sürüm açılır. Eski sürüm geçmişte kalır.
- **Gönderim doğrulaması:** Her ürün satırının fiyatı olmalıdır, yoksa "Pricing incomplete" uyarısı çıkar (`quotationService.js` ve UI).
- **Toplamlar sunucuda hesaplanır** (`quotationTotals.js`): `lineTotal = quantity × unitPrice`. İstemcinin gönderdiği toplam **asla** kullanılmaz (schema yorumu).
- **İndirim satırı** en fazla 0 olabilir (`DISCOUNT` ≤ 0, `quotations.schema.js`).
- **Erişim:** `/quote/:token`. Yalnızca SHA-256 hash'i saklanır, ham token bir kez gösterilir. Referans numarası tek başına erişim vermez.
- **PDF:** `quotePdf.js` (pdfkit). Dinamik üretilir, saklanmaz. Dahili durumlar, kimlikler ve zaman damgaları PDF'e girmez (kaynak yorumu).
- **İç notlar:** `InternalNote`, yalnızca personel görür, PDF'te yoktur.

**Kanıt:** Bu oturumda uçtan uca test edildi: taslak → fiyat girme (12.50 × 15 = 187.50) → kaydet → gönder (onay penceresi) → müşteri bağlantısı (`VIEWED`) → kabul (`ACCEPTED`) → admin'de `ACCEPTED`. Test verisi silindi.

**Mülakat noktası:** Bu modül brief'te istenmedi. Quotation ile RFQ-teklif akışı iki ayrı yoldur. Bu bir tasarım borcu olabilir: iki benzer kavram (teklif ve üretici teklifi) aynı kullanıcıya görünüyor.

### 7.11 Admin paneli (dashboard)

- **Sayfa:** `admin/pages/dashboard/Dashboard.jsx`, sekmeler: `OverviewTab`, `SalesTab`, `ProductsTab`, `WebsiteTab`, `CatalogueHealthTab`.
- **API:** `admin/api/dashboard.js` → `/api/v1/admin/dashboard/*` (`adminDashboard.routes.js`).
- **Servisler:** `dashboardService.js` (genel metrikler), `dashboardSales.js` (satış), `dashboardPeriods.js` (7 gün, 30 gün, 90 gün, 1 yıl aralıkları), `catalogueHealth.js` ve `catalogHealthPredicates.js` (katalog sağlığı kuralları).
- **Veri türetme:** Metrikler çoğunlukla sorgu zamanında hesaplanır, saklanmaz (`catalogHealthPredicates.js` yorumu: "Purely derived — never stored").

### 7.12 Uçtan uca izleme özeti

| Özellik | UI | API | Servis | Veritabanı |
|---|---|---|---|---|
| Ürün listesi | ProductListing | GET /products | products.controller | Product, ProductPriceTier |
| Artwork yükleme | Studio | POST /uploads/artwork | artworkService | ArtworkAsset |
| Talep gönderme | Studio | POST /rfqs | rfqService, rfqItem | RFQ, RFQItem, Contact, RfqWorkingItem, RFQActivity |
| Teklif girme | RfqDetail | POST /admin/rfqs/:id/bids | producerBids | ProducerBid, RFQ (durum) |
| Teklif karşılaştırma | CustomerBids | GET /bids/:token | producerBids, producerBidRules | RFQ, ProducerBid |
| Teklif seçimi | CustomerBids | POST /bids/:token/select | producerBids.selectBidForRfq | RFQ, ProducerBid (2 güncelleme) |
| Resmi teklif | QuotationEditor | POST /admin/rfqs/:rfqId/quotations | quotationService | Quotation, QuotationLine |
| Teklif kabul | CustomerQuote | POST /quotes/:token/accept, `POST /quotes/:token/decline`, `POST /quotes/:token/request-revision` | publicQuoteService | Quotation, RFQActivity |
| Dashboard | Dashboard | GET /admin/dashboard/* | dashboardService | Türetilmiş sorgular |

---

## 8. Kod gezintisi

Bu bölüm, mülakatta "şu özelliği anlat" dendiğinde kullanılacak adım adım okumalardır. Her kod parçası repodan alınmıştır (kısaltılmış gösterilmiştir).

### 8.1 Bir talep nasıl bir satıra dönüşür?

**Adım 1 — Giriş doğrulaması.** `rfqs.routes.js`:
```js
router.post("/", validate(createRfqSchema, "body"), createRfq);
```
Zod başarısız olursa `errorHandler` 400 döner. Başarılı olursa `req.validated.body` temizdir: sayılar gerçek sayıdır.

**Adım 2 — Honeypot.** `rfqs.controller.js`:
```js
if (payload.website) {
  return sendSuccess(res, { rfq: fakeSuccessResponse() }, 201);
}
```
Bot doldurur, insan doldurmaz (`common.schema.js` içindeki `website` alanı bunun için tanımlı, yorumu "honeypot" diye adlandırır). Bot başarılı sanır ama hiçbir kayıt oluşmaz. Alan `submissionEnvelopeSchema` içinde tanımlı olduğu için `.strict()` şeması bu alanı reddetmez. Yani honeypot doğru çalışır.

**Adım 3 — Idempotency.** `rfqService.js`:
```js
const existing = await prisma.rFQ.findUnique({ where: { submissionId: payload.submissionId }, include: { items: true } });
if (existing) return serializeRfq(existing);
```
Aynı gönderim iki kez gelirse ikinci istek mevcut kaydı döndürür. Yarış durumu (race) için ayrıca P2002 yakalanır (satır 106).

**Adım 4 — Kurallar (yazmadan önce).**
```js
assertBulkMinimum(payload.items);       // toplam >= 15
assertPrintAreaArtwork(payload.items);  // pocket/sleeve için artwork
```

**Adım 5 — Transaction.** Kişi, RFQ, kalemler, çalışma kopyası ve aktivite tek transaction'da. Herhangi bir adım atarsa hepsi geri alınır.

**Adım 6 — Kalem çözümleme (`rfqItem.js` → `resolveRfqItem`).** Katalog ürünü `slug` ile bulunur. Ürün yoksa ya da pasifse talep **yine de** kabul edilir ve kullanıcının yazdığı değer snapshot olarak saklanır. Bu tasarım bilinçlidir: satış ekibi teyit eder.

```js
productNameSnapshot: product?.name || null,
productSlugSnapshot: product?.slug || item.productId || null,
estimatedUnitPrice: estimate.unitPrice,   // sunucu hesabı
```

**Kavram: snapshot.** Ürün sonradan yeniden adlandırılsa bile talep eski adı korur. Geçmiş kayıt değişmez.

### 8.2 Fiyat tahmini nasıl hesaplanır?

`pricingEstimate.js`:
```js
function computeEstimateForQuantity(product, quantity) {
  if (product.priceMode === "QUOTE_ONLY") return { unitPrice: null, total: null };
  if (product.priceMode === "TIERED") {
    const tier = findTier(product, quantity);
    if (!tier) return { unitPrice: null, total: null };
    const unitPrice = Number(tier.unitPrice);
    return { unitPrice, total: Number((unitPrice * quantity).toFixed(2)) };
  }
  if (product.priceMode === "FIXED" && product.fixedPrice != null) { ... }
  return { unitPrice: null, total: null };
}
```

**Girdi:** Ürün (veritabanından) ve adet. **Çıktı:** birim fiyat ve toplam, ya da `null` ("price on request").

**Kenar durumları:**
- Adet hiçbir kademeye girmiyorsa → `null` (teklif iste).
- `FIXED` ama `fixedPrice` boşsa → `null`.
- `Number(...)` ile `Decimal` → `number` dönüşümü: para hesabı için ideal değildir (kayan nokta). Mülakat sorusu: "Para hesabında neden float kullanmamalısın?" Cevap: `0.1 + 0.2` gibi yuvarlama hataları. Bu kodda `toFixed(2)` ile 2 ondalığa yuvarlanır ama çarpma hâlâ `Number` üzerinde yapılır. Daha sağlam yöntem tamsayı kuruş ya da `Decimal` kütüphanesidir. Bu, önerilen bir iyileştirmedir.

### 8.3 Seçim transaction'ı

Bölüm 7.9'da gösterildi. Mülakat için ana fikir: **kilit → kontrol → yazma**. Kilit olmadan iki istek aynı anda `canSelectBid` kontrolünü geçebilir ve iki kez seçim yapılabilir (klasik "check-then-act" yarışı).

### 8.4 Dosya doğrulama

`artworkValidation.js`:
```js
function detectMimeType(buffer) {
  if (looksLikePng(buffer)) return "image/png";
  if (looksLikeJpeg(buffer)) return "image/jpeg";
  if (looksLikeSvg(buffer)) return "image/svg+xml";
  return null;
}
```
**Neden magic byte?** Dosya adı `logo.png` olabilir ama içeriği bir `.exe` olabilir. Tarayıcının gönderdiği `Content-Type` da sahte olabilir. Magic byte, dosyanın ilk baytlarına bakar (`0x89 0x50 0x4E 0x47` PNG için).

**SVG için neden ayrı?** SVG metindir ve içinde `<script>` olabilir. Bu yüzden regex yerine DOMPurify (parser tabanlı) kullanılır.

### 8.5 Kimlik doğrulama middleware'i

`requireStaffAuth.js`:
```js
const requireStaffAuth = asyncHandler(async (req, res, next) => {
  const token = req.cookies?.[COOKIE_NAME];
  const payload = token ? verifyStaffToken(token) : null;
  if (!payload) throw new ApiError(401, "Not signed in.");
  const staffUser = await prisma.staffUser.findUnique({ where: { id: payload.sub } });
  if (!staffUser || !staffUser.active) throw new ApiError(401, "Session is no longer valid.");
  req.staffUser = staffUser;
  next();
});
```

**Kavramlar:** `asyncHandler` (Express 5 async hata akışı için sarmalayıcı), middleware zinciri (`next()`), `req` nesnesine veri ekleme (`req.staffUser`).

### 8.6 Müşteri koruması ve çıkış (sessionVersion)

`customerAccounts.js` içinde çıkış:
```js
data: { sessionVersion: { increment: 1 } }
```
Token içindeki `sv` değeri eski ise `requireCustomerAuth` reddeder. Yani çıkış, **sunucuda** token'ı geçersiz kılar. Sadece çerezi silmek yetmez, çünkü çerez kopyalanmış olabilir.

**Zamanlama saldırısı önlemi** (`customerAccounts.js` satır 20 civarı): Var olmayan e-posta için de bcrypt karşılaştırması yapılır (sahte hash). Böylece cevap süresi, e-postanın var olup olmadığını ele vermez.

### 8.7 Frontend: admin kayıt sayfası (bu oturumda yazıldı)

`AdminRegister.jsx` içindeki gönderim:
```jsx
const onSubmit = async (event) => {
  event.preventDefault();
  setSubmitting(true);
  setError(null);
  try {
    await registerStaff({ name, email, password, inviteCode });
    await login(email, password);
    navigate("/admin/rfqs", { replace: true });
  } catch (err) {
    setError(err.message || "Could not create the account. Please try again.");
  } finally {
    setSubmitting(false);
  }
};
```

**Akış:** Kayıt → aynı bilgilerle giriş → yönlendirme. Kayıt başarılıysa ama giriş başarısızsa kullanıcı hesabın var olduğunu bilmeden hata görebilir. Bu bir **kenar durumu**dur (edge case). Önerilen iyileştirme: giriş hatasında "Hesap oluşturuldu, lütfen giriş yapın" mesajı.

**Düğme durumu:** `disabled={submitting}` ile çift gönderim engellenir.

### 8.8 Frontend: API sarmalayıcısı

`http.js` içindeki `unwrap`:
```js
async function unwrap(responsePromise) {
  let response;
  try { response = await responsePromise; }
  catch { throw new ApiRequestError("Could not reach the server. ..."); }
  let body;
  try { body = await response.json(); }
  catch { throw new ApiRequestError("Unexpected response from the server."); }
  if (!response.ok || !body.success) {
    throw new ApiRequestError(body?.message || "Something went wrong. ...", response.status);
  }
  return body.data;
}
```

**Kavramlar:** Promise, `try/catch` ile asenkron hata yakalama, iki ayrı hata kaynağı (ağ ve uygulama). Her `ApiRequestError`'da HTTP durumu vardır, böylece çağıran "401 ise giriş sayfasına git" gibi karar verebilir.

### 8.9 Edge case'ler (kenar durumları) listesi

| Durum | Nasıl ele alınır | Dosya |
|---|---|---|
| Aynı talep iki kez gönderilir | `submissionId` ile idempotency | rfqService.js |
| Aynı anda iki seçim | `FOR UPDATE` kilidi | rfqRowLock.js, producerBids.js |
| Var olmayan e-posta ile giriş | Sahte bcrypt karşılaştırması | customerAccounts.js |
| Çıkış yapılmış token | `sessionVersion` uyuşmazlığı | requireCustomerAuth.js |
| Devre dışı personel | Her istekte yeniden okuma | requireStaffAuth.js |
| Bağlantı yenilendi, eski bağlantı | Yalnızca yeni hash geçerli | producerBids.js |
| Ürün katalogda yok | Talep yine kabul, snapshot | rfqItem.js |
| Kademe dışı adet | `null` fiyat, "teklif iste" | pricingEstimate.js |
| Beden toplamı ≠ adet | Zod refine | rfqs.schema.js |
| Oversized dosya | multer limiti + doğrulama | uploadArtwork.js, artworkValidation.js |
| Kullanılmış artwork tekrar bağlanma | `status !== "PENDING"` → 400 | rfqItem.js |
| SVG içinde script | DOMPurify + FORBID_TAGS | artworkValidation.js |
| DB erişilemez | 503, `/health` | errorHandler.js, server.js |
| Yanlış port/CORS | `CORS: origin ... not allowed` | server.js |
| Express 5 `req.query` yazımı | `req.validated` kullanılır | validate.js |

---

## 9. Güvenlik

### 9.1 Parolalar

- **Hash:** `bcryptjs`, cost **12** (`auth.js`: `bcrypt.hash(plain, 12)`). Her hash'in içinde rastgele tuz (salt) vardır.
- **Minimum uzunluk:** 10 karakter (personel ve müşteri; `customerAccount.schema.js` `PASSWORD_MIN = 10`, `adminAuth.schema.js` `changePasswordSchema` ve `registerStaffSchema`).
- **Yanıtta hash yok:** `serializeStaffUser` ve müşteri serileştirmesi parola hash'ini dışarı vermez.
- **Parola değiştirme:** `changePassword` yeni hash üretir (`adminAuth.controller.js` satır 58).
- **Zamanlama dengesi:** Müşteri girişinde bilinmeyen e-posta için de bcrypt çalışır (bölüm 8.6).

**Kavram: neden bcrypt ve neden hızlı hash değil?** SHA-256 çok hızlıdır, saniyede milyarlarca deneme yapılabilir. bcrypt bilerek yavaştır (`cost` ile ayarlanır), bu da kaba kuvvet saldırısını pahalı hale getirir. Bu nedenle **parolalar** için bcrypt, ama **rastgele 256-bit token'lar** için SHA-256 kullanılır (`quoteToken.js` yorumu bunu açıklar: tahmin edilemez girdi için hızlı hash yeterlidir).

### 9.2 Oturum ve çerezler

| Özellik | Personel (`pl_admin_token`) | Müşteri (`allpodi_customer_token`) |
|---|---|---|
| Biçim | JWT (HS256, `JWT_SECRET`) | JWT, `kind: "customer"` |
| Süre | 4 saat | 7 gün |
| Çerez | `HttpOnly`, `SameSite=Strict`, `Secure` (production) | Aynı |
| Sunucu kontrolü | Her istekte kullanıcı yeniden okunur | Her istekte müşteri yeniden okunur, `sessionVersion` karşılaştırılır |
| Çıkış | Çerez silinir | `sessionVersion` artırılır + çerez silinir |
| Ayrım | `verifyStaffToken` müşteri token'ını reddeder | `verifyCustomerToken` yalnızca `kind: "customer"` kabul eder |

**Neden iki ayrı çerez?** Aynı imza anahtarı (`JWT_SECRET`) iki tür token için kullanılır. Ayrım, `kind` iddiası ve ayrı çerez adlarıyla sağlanır. Bu yapı, bir müşteri token'ının admin olarak kabul edilmesini engeller (`auth.js` yorumu).

**Neden HttpOnly?** JavaScript çereze erişemez, dolayısıyla XSS ile token çalınamaz. Kaynak yorumu: "never localStorage, so it's invisible to any XSS".

**Neden SameSite=Strict?** Çerez, site dışı isteklerde gönderilmez. CSRF'nin birincil savunmasıdır.

### 9.3 CSRF savunması (ikinci katman)

`requireTrustedOrigin.js`: Değiştiren isteklerde (POST, PATCH, DELETE) `Origin` başlığı `allowedOrigins` içinde olmalıdır. GET ve HEAD serbesttir.

**Dikkat (sınırlama):** `Origin` başlığı **olmayan** istekler geçer. Kaynak yorumu bunu bilinçli bırakır: "blocking all headerless requests would break legitimate non-browser admin tooling". Yani tam bir savunma değil, bir ikinci katmandır. Birincil savunma `SameSite=Strict`'tir.

### 9.4 Yetkilendirme ve erişim sınırları

- **Personel:** `requireStaffAuth` + `requireRole` (bölüm 5.7).
- **Müşteri:** Yalnızca kendi kayıtları (`where: { reference, customerId }`). Başkasının talebi 404 döner.
- **Token ile:** Yalnızca token'ı bilen erişir. Hash saklanır.
- **Üretici:** Hesabı yoktur, erişemez.

### 9.5 Girdi doğrulama

- **Zod `strict()`:** Bilinmeyen alanlar reddedilir.
- **Sayı aralıkları:** `quantity` ≤ 1.000.000, `totalPrice` ≤ 100.000.000, `cx/cy` 0–100.
- **Metin uzunlukları:** Her alanda `max()` (ör. `message` 2000, `producerLabel` 40).
- **UUID doğrulaması:** `z.string().uuid()` ile yol parametreleri.
- **Prisma parametreli sorgular:** SQL enjeksiyonu karşısında güvenli. Ham SQL yalnızca `$queryRaw` tagged template ile yazılır (`lockRfq` içinde `${rfqId}` parametre olarak geçer, birleştirilmez).

**Kavram: tagged template.** `` tx.$queryRaw`... ${rfqId}` `` ifadesi değeri parametre olarak gönderir, metne eklemez. Bu, string birleştirme ile SQL enjeksiyonunu önler.

### 9.6 Dosya yüklemeleri

| Kontrol | Nerede |
|---|---|
| Boyut ≤ 10 MB | `uploadArtwork.js` (multer), `artworkValidation.js` |
| Magic byte doğrulaması | `artworkValidation.js` |
| İstemci `mimetype` güvenilmez | `artworkService.js` (`result.mimeType` kullanılır) |
| SVG temizleme (DOMPurify) | `artworkValidation.js` `sanitizeSvg` |
| Yasak etiketler (`script`, `foreignObject`, `iframe`, `embed`, `object`) | `FORBIDDEN_SVG_TAGS` |
| Özel depolama, imzalı URL (15 dk) | `artworkService.js` (`getSignedReadUrl`) |
| İndirmede `Content-Disposition: attachment` | Kaynak yorumuna göre `artworkPreview.controller.js` |
| Süresi dolan PENDING kayıtlar | `scripts/cleanupExpiredArtwork.js` |

**Dikkat:** `artworkValidation.js` içinde jsdom'un global `window` ve `document` değişkenlerini geçici olarak ayarlayıp geri aldığını açıklayan uzun bir yorum vardır. Nedeni: pdfkit, `document` varlığını tarayıcı ortamı sanıyor ve `about:blank` nedeniyle çöküyor. Bu, gerçek bir mühendislik sorunu ve mülakatta iyi bir "zor hata" anlatımıdır.

### 9.7 Başlık ve HTTP güvenliği

- `helmet()` varsayılan başlıkları ekler.
- `cors` yalnızca `FRONTEND_ORIGIN` listesine izin verir.
- `Cache-Control: private, no-store` (`noStore.js`): kişisel veri ve token içeren yanıtlar önbelleğe alınmaz.
- `Cross-Origin-Resource-Policy` yalnızca `/product-assets` yolunda gevşetilir (yalnızca yerel geliştirme, kamuya açık görseller için).

### 9.8 Günlük kaydı ve veri sızıntısı

- `requestLogger.js` yolları redakte eder (`redactPath`). Teklif ve müşteri bağlantı token'ları günlüğe yazılmaz.
- `safeLog.js` Prisma hatalarından gelen değerleri temizler.
- Test: `requestLoggerRedaction.test.js`, `errorHandlerRedaction.test.js`, `safeLog.test.js`.

### 9.9 Gizli bilgiler (secrets)

- Gerçek değerler **yalnızca** `.env` dosyasında ve hosting panelinde bulunur. `.env` git'e eklenmez (`.gitignore`).
- `.env.example` dosyaları yalnızca anahtar adlarını ve boş değerleri içerir.
- `validateConfig` üretimde eksik gizli değerlerde sunucunun başlamasını engeller.
- Bu rehberde gerçek değer yoktur.

### 9.10 Bilinen zayıflıklar ve iyileştirmeler (dürüst liste)

| # | Konu | Durum | Önerilen iyileştirme |
|---|---|---|---|
| 1 | Müşteri `bidsToken`'ı `localStorage`'da | Mevcut. XSS ile okunabilir | Çerez tabanlı saklama |
| 2 | Rate limit bellekte | Mevcut. Çoklu örnekte zayıf | Redis tabanlı sınır |
| 3 | Giriş sınırı IP'ye göre | Mevcut. Dağıtık saldırıya karşı zayıf | Hesap bazlı kilitleme ek katman |
| 4 | `Origin` yoksa CSRF kontrolü atlanır | Bilinçli, belgelenmiş | Ek olarak CSRF token |
| 5 | JWT'de `iss`/`aud` yok | Mevcut | Eklenmeli |
| 6 | JWT_SECRET ile hem personel hem müşteri imzalanıyor | `kind` ayrımı var | Ayrı anahtarlar |
| 7 | Personel rol ayrımı RFQ rotalarında yok | Mevcut | Rol kuralları yazılı hale getirilmeli |
| 8 | Admin kayıt sayfasında davet kodu tahmini | Sınırlı (10/saat) | Uzun, rastgele kod |
| 9 | Teklif bağlantısı kaydedilmiyor, yalnızca bir kez gösteriliyor | Bilinçli | Sorun değil, ama kullanıcıya uyarı önemli |
| 10 | Mock checkout ödeme doğrulaması yok | Brief gereği | Gerçek ödeme sağlayıcısı entegrasyonu (kapsam dışı) |

---



## 10. Test

### 10.1 Test katmanları

| Katman | Araç | Dosya sayısı | Kapsam |
|---|---|---|---|
| Backend birim (saf kurallar) | `node --test` (yerleşik) | backend/test içinde 66 birim, 3 DB dosyası (toplam 69) | Doğrulama şemaları, fiyat, bulk kuralı, baskı alanları, token, SVG, teklif durum kuralları |
| Backend veritabanı | `node --test` + `RUN_DB_TESTS=1` | 3 dosya (`*.db.test.js`) | Gerçek PostgreSQL: hesap sahipliği, oturum iptali, talep oluşturma durumu |
| Frontend birim | Vitest 5 | 4 dosya, 31 test | `myRequests`, `requestDisplay`, `requestLines`, `sizeOrder` yardımcıları |
| Tip kontrolü | `tsc --noEmit` | — | `frontend` içinde `.ts` ve JS tip denetimi |
| Lint | oxlint | — | 0 hata, uyarılar mevcut |
| Derleme | `vite build` | — | Üretim paketi |
| Uçtan uca (manuel) | Tarayıcı (built-in browser) | — | Bu oturumda yapılan akış testleri (10.4) |

**Dikkat:** Backend'de HTTP düzeyinde otomatik entegrasyon testi (ör. `supertest`) **yoktur**. `package.json` içinde bu bağımlılık bulunmaz. Uç nokta davranışı, kural ve servis testleriyle ve tarayıcıdan elle doğrulandı.

### 10.2 Tek komutla doğrulama

Kök `package.json`:
```json
"verify": "npm run test:backend && npm run test:frontend && npm run typecheck:frontend && npm run lint:frontend && npm run build:frontend"
```

Bu zincir ilk hatada durur. Yani `verify` geçmişse beş adımın tamamı geçmiştir.

### 10.3 Test edilen davranışlar (örnekler)

| Test dosyası | Doğruladığı şey |
|---|---|
| `bulkRules.test.js` | Toplam 15 altı reddedilir, eşik dahil kabul edilir |
| `printAreas.test.js` | Pocket ve kollarda artwork zorunluluğu, ön ve arka için isteğe bağlılık |
| `pricingEstimate.test.js` | Kademe dışı adet "null" döner, FIXED ve TIERED doğru hesaplanır |
| `quoteToken.test.js` | Token 256 bit, hash deterministik, ham token saklanmaz |
| `artworkValidation.test.js` | Magic byte, boyut sınırı, SVG temizleme |
| `producerBidRules.test.js` | Hangi durumda teklif eklenir, düzenlenir, silinir, seçilir |
| `productCode.test.js`, `referenceNumber.test.js` | Kod ve referans biçimleri |
| `requireRole.test.js` | SALES, ADMIN'e özel rotada reddedilir; kimliksiz istek 401 |
| `errorHandlerRedaction.test.js`, `requestLoggerRedaction.test.js` | Hata ve günlükte token sızmaz |
| `validateConfig.test.js` | Üretimde eksik değişkenler toplu raporlanır |
| `adminStaffRegistration.test.js` | Davet kodu karşılaştırması, kayıt şeması (bu oturumda eklendi) |
| `customerAccountOwnership.db.test.js` | Müşteri yalnızca kendi talebini görür (DB) |
| `customerSessionRevocation.db.test.js` | Çıkıştan sonra eski token reddedilir (DB) |
| `rfqCreateStatus.db.test.js` | Yeni talep `PENDING_BIDS` olarak kaydedilir (DB) |
| `sizeOrder.test.js` (frontend) | Beden sıralaması: XXXS…5XL, sonra sayısal, sonra bilinmeyen |
| `requestLines.test.js` (frontend) | Karışık renk ve beden toplamı 15 ise kabul, beden dağılımı uyumsuzsa red |

### 10.4 Gerçekte çalıştırılan sonuçlar

Aşağıdaki sonuçlar bu çalışma oturumunda alındı (20 Aralık 2026):

| Kontrol | Sonuç |
|---|---|
| `npm run verify` (son çalıştırma, admin kaydı eklendikten sonra) | **Çıkış kodu 0** |
| Backend (`node --test`) | **518 test, 508 geçti, 0 başarısız, 10 atlandı** |
| Frontend (Vitest) | **4 dosya, 31 test, hepsi geçti** |
| Tip kontrolü (`tsc --noEmit`) | Temiz |
| Lint (oxlint) | **0 hata**, bazı uyarılar mevcut (önceden var olanlar) |
| Derleme (`vite build`) | Başarılı |
| Veritabanı testleri (`RUN_DB_TESTS=1`) | Bu oturumda çalıştırılmadı. Son `verify` çıktısında bu testler atlandı (10 atlandı). |

**10 atlanan test:** Veritabanı testleri `RUN_DB_TESTS=1` olmadan atlanır. Bu, yerel ortamda veritabanı olmadan da testlerin çalışabilmesi için kasıtlı bir tasarımdır.

### 10.5 Uçtan uca denemeler (bu oturumda, tarayıcıyla)

| Senaryo | Sonuç |
|---|---|
| Admin kaydı, yanlış davet kodu | 403, "The invite code is not valid." |
| Admin kaydı, doğru davet kodu | Hesap açıldı, otomatik giriş yapıldı, `/admin/rfqs` sayfasına yönlendirildi. Veritabanında rol ADMIN, aktif, parola bcrypt hash olarak saklandı. Test hesabı silindi. |
| Davet kodu tanımlı değilken `/register` | 404 |
| Resmi teklif (Quotation) akışı | Taslak → kaydet → gönder (SENT) → müşteri bağlantısını açtı (VIEWED) → kabul etti (ACCEPTED) → admin ACCEPTED gördü. Test verileri silindi. |

**Bulgular ve düzeltmeler (bu oturumda):**
- Admin ekranında bedenler, veritabanındaki JSON anahtar sırasına göre (M, S, ...) görünüyordu. `compareSizes` ile düzeltildi (birim testiyle doğrulandı).
- Stüdyoda küçük adetler renklere bölünemiyordu, çünkü her satır en az 15 olmak zorundaydı. Satır başına en az 1 olacak şekilde düzeltildi. 15 kuralı artık tüm renk satırlarının toplamında kontrol ediliyor.
- Admin renk sütununda UUID görünmesi, test verisinde renk slug'ı yerine id gönderilmesinden kaynaklandı. Bu bir ürün hatası değildi.

**Sınırlar:** Teklif seçimi (mock checkout) kod incelemesi ve önceki denemelerle doğrulandı. Bu rehber için tarayıcıda yeniden çalıştırılmadı. Hoodie renkleri ve cap artwork tam olarak test edilmedi.

### 10.6 Kapsam boşlukları (dürüst liste)

1. **Frontend bileşen testi yok.** Yalnızca yardımcı fonksiyonlar test ediliyor. React Testing Library kullanılmıyor. `CustomizationStudio` gibi büyük bir bileşen otomatik olarak test edilmiyor.
2. **Uçtan uca otomatik test yok.** Playwright veya benzeri bir araç yapılandırılmamış. Akışlar elle denendi.
3. **HTTP entegrasyon testi yok.** Uç noktalar gerçek istekle test edilmiyor. Örneğin `POST /api/v1/rfqs` için 400 cevabı bir birim testiyle değil, şema testiyle doğrulanır.
4. **Kapsam (coverage) raporu yok.** Test komutlarında `--coverage` bulunmuyor, yüzde verilemez.
5. **Veritabanı testleri yalnızca üç dosya.** Teklif seçimi için ayrı bir DB testi yok. Eşzamanlılık (`FOR UPDATE`) yalnızca kod okumasıyla ve bir kez elle denenerek doğrulandı, otomatik yarış testi yok.
6. **Rate limit testi yok.** Sınırların gerçekten 429 döndüğünü gösteren bir test yok.
7. **Honeypot testi yok.** `website` alanının sahte başarı döndürdüğü otomatik olarak doğrulanmıyor.

### 10.7 Test eklenirse ne yazılmalı (önerilen)

- `createRfq` için DB testi: eşzamanlı iki aynı `submissionId` isteği tek kayıt üretir.
- `selectBidForRfq` için DB testi: iki eşzamanlı seçim, yalnızca birini kabul eder.
- Honeypot: `website` doluysa kayıt oluşmaz, 201 döner.
- Rate limit: 11. istek 429 döner.
- Stüdyo için Playwright senaryosu: üç renk, toplam 15, gönderim.

---

## 11. Dağıtım (deployment)

### 11.1 Geliştirme ortamı

**Gereksinimler:** Node.js 20+, yerel PostgreSQL, npm.

**Kurulum adımları (kaynak: `backend/DEPLOYMENT.md` ve `README.md` ile uyumlu):**

```powershell
# 1. Bağımlılıklar
npm --prefix backend ci
npm --prefix frontend ci

# 2. Ortam dosyaları (değerleri kendiniz doldurun)
copy backend\.env.example backend\.env
copy frontend\.env.example frontend\.env

# 3. Veritabanı şeması
npm --prefix backend run prisma:generate
npm --prefix backend run prisma:migrate

# 4. Çalıştırma (iki ayrı terminal)
npm run dev:backend      # http://localhost:4001
npm run dev:frontend     # http://localhost:5173
```

**Kontrol:** `http://localhost:4001/health` → `{"status":"ok"}`.

**Geliştirme tohum verisi:** `npm run seed` yalnızca `ALLOW_DEV_SEED` açıkken çalışır (`utils/seedGuard.js`). Yanlışlıkla üretimde veri basılmasını önler.

### 11.2 Üretim ortamı (production)

**Zorunlu değişkenler** (`startup/validateConfig.js` `NODE_ENV=production` iken kontrol eder):

| Değişken | Amaç |
|---|---|
| `DATABASE_URL` | PostgreSQL bağlantısı |
| `JWT_SECRET` | JWT imzalama anahtarı |
| `FRONTEND_ORIGIN` | İzinli tarayıcı kaynakları (virgülle) |
| `PUBLIC_APP_URL` | Bağlantıların oluşturulacağı genel adres |
| `AWS_S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Artwork ve görseller için S3 (üçü birden zorunlu) |
| `NODE_ENV=production` | Çerezler `Secure` olur, sıkı kurallar açılır |

**Önerilen / isteğe bağlı:** `TRUST_PROXY` (ters proxy veya Vercel arkasında gerçek IP için), `WHATSAPP_NUMBER` (yalnızca rakam, 8–15 hane), `SUPPORT_EMAIL`, `ARTWORK_URL_SECRET`, `BACKEND_PUBLIC_URL`, `S3_BASE_URL`.

**Admin kaydı:** `ADMIN_INVITE_CODE` tanımlı değilse kayıt uç noktası 404 döner. Üretimde kayıt açılacaksa güçlü bir kod seçilip yalnızca gerekli kişilere iletilmelidir.

**Dikkat (dokümantasyon boşluğu):** `backend/DEPLOYMENT.md` içinde `ADMIN_INVITE_CODE` **hiç geçmiyor**. `.env.example` dosyasında vardır. Bu, dağıtım kılavuzunun güncellenmesi gereken bir eksiktir.

### 11.3 Veritabanı migration'ları

| Komut | Ne zaman | Davranış |
|---|---|---|
| `prisma:migrate` (`prisma migrate dev`) | Geliştirme | Migration oluşturur ve uygular, gerekirse şemayı sıfırlayabilir |
| `prisma:deploy` (`prisma migrate deploy`) | Üretim | Yalnızca bekleyen migration'ları uygular, sıfırlamaz |

**Kural:** Üretimde `migrate dev` kullanılmaz. Migration dosyaları git'te tutulur, üretimde `deploy` ile uygulanır.

**Veri taşıma:** Ürün-kategori geçişi iki adımlıdır (`step1_add`, `step2_finalize`). Önce yeni yapı eklenir ve veri taşınır, sonra eski alan kaldırılır. Bu, kesintisiz geçişin standart yoludur.

**Yedekleme:** `DEPLOYMENT.md` §3, `pg_dump -Fc` ile özel biçimde yedek alma ve **yeni boş bir veritabanına** geri yükleme adımlarını içerir. Kılavuz, canlı veritabanının üzerine yerinde geri yüklemeyi açıkça yasaklar.

**Betik korumaları:** `prisma/createStaffUser.js` üretimde `ALLOW_ADMIN_BOOTSTRAP=true` olmadan çalışmaz. Değişken yalnızca tek bir komutta verilmeli, kalıcı olarak ayarlanmamalıdır (`.env.example` yorumu).

### 11.4 Derleme süreci

**Frontend:** `vite build` → `frontend/dist`. Kod bölme ile lazy rotalar ayrı parçalar olarak çıkar.

**Backend:** Derleme adımı yoktur (JavaScript doğrudan çalışır). Prisma istemcisi `prisma generate` ile üretilir.

**Prisma binary hedefleri:** `schema.prisma` içinde `binaryTargets = ["native", "rhel-openssl-3.0.x"]`. Yorum: Vercel'in Node çalışma zamanı Amazon Linux (OpenSSL 3) üzerinde çalışır, sorgu motoru bu hedefle paketlenmelidir.

### 11.5 Vercel yapılandırması (`vercel.json`)

```json
{
  "installCommand": "npm --prefix backend ci && npm --prefix frontend ci",
  "buildCommand": "npm --prefix backend run prisma:generate && npm --prefix frontend run build",
  "outputDirectory": "frontend/dist",
  "rewrites": [
    { "source": "/api/(.*)", "destination": "/api" },
    { "source": "/((?!api/).*)", "destination": "/index.html" }
  ]
}
```

**Nasıl çalışır:**
- Frontend tek bir statik çıktı (`frontend/dist`) olarak yayınlanır.
- `/api/*` istekleri `api/index.js`'e gider. Bu dosya Express uygulamasını dışa aktarır.
- Diğer tüm yollar `index.html`'e yönlenir (SPA için gerekli, yoksa `/bids/:token` gibi derin bağlantılar 404 verir).

**Kavram: serverless.** Vercel'de her istek ayrı bir fonksiyon örneğinde çalışabilir. Bellek içi durum (rate limit sayaçları gibi) örnekler arasında paylaşılmaz. Bölüm 5.4'te açıklanan sınırlamanın nedeni budur.

### 11.6 Dağıtım kontrol listesi

1. `npm run verify` yeşil.
2. Üretim değişkenleri tanımlı (11.2).
3. `prisma:deploy` çalıştırıldı, bekleyen migration yok.
4. `GET /health` → `{"status":"ok"}`.
5. Admin hesabı oluşturuldu (davet kodu ya da `createStaffUser.js`).
6. `FRONTEND_ORIGIN` canlı alan adıyla eşleşiyor (CORS ve `Origin` kontrolü buna bağlı).
7. Eski geliştirme yolları (`/product-assets`) üretimde kullanılmıyor (S3 varken).

### 11.7 Dağıtım boşlukları (dürüst liste)

- `ADMIN_INVITE_CODE` `DEPLOYMENT.md` içinde yok.
- Vercel üzerinde canlı demo bağlantısı **henüz yok**. Deploy için sahip hesabı ve `DATABASE_URL` gerekir.
- Repo değişiklikleri commit edilmedi ve push edilmedi (bkz. bölüm 13).
- Rate limit bellekte, serverless çoklu örnekte tutarsız.

---

## 12. Mülakat soruları ve cevapları

Her soru İngilizce, cevap İngilizce, ardından **Türkçe not** ve **kaynak** gelir. Cevaplar bu repodaki gerçek kodu anlatır. Bilmediğiniz bir detayı uydurmayın, "bunu kodda şöyle yaptım, şu sınırı biliyorum" diye cevaplayın.

### 12.A Proje

**Q1. What does this project do in one sentence?**
A: It is a B2B bulk-order platform where customers design printed products, send a request with at least 15 pieces, and choose between producer offers that the admin enters manually.
*Türkçe not:* Tek cümlede problem, kullanıcı ve akışı söyleyin. Kaynak: brief, `rfqService.js`.

**Q2. Who are the users?**
A: Anonymous visitors, registered customers, customers who use a bids link, and staff with ADMIN or SALES roles. Producers do not log in.
*Türkçe not:* Rolleri ayırın. "Üretici giriş yapmaz" önemli bir tasarım kararıdır. Kaynak: `schema.prisma` (`ProducerBid` yorumu).

**Q3. What is the main business problem?**
A: Bulk printed orders involve many colours, sizes, print areas and producer prices. The platform collects this in one request and lets the customer compare offers before choosing.
*Türkçe not:* İş problemini teknik çözümden önce anlatın. Kaynak: brief bölüm 1.

**Q4. Why is the minimum 15 pieces, and where is it enforced?**
A: The total quantity across all items must be at least 15. It is checked on the server with `assertBulkMinimum` before any row is written, and mirrored on the frontend for UX only.
*Türkçe not:* Sunucu tek kaynak, istemci sadece kolaylık. Kaynak: `bulkRules.js`, `rfqService.js`.

**Q5. Is the 15-piece rule per product or per request?**
A: Per request. The rule sums all items. Per-product MOQ is a separate catalogue value and does not replace it.
*Türkçe not:* Brief "toplam sipariş adedi" diyor. Kaynak: `bulkRules.js` yorumu.

**Q6. What happens when a customer submits a request?**
A: The request is saved as PENDING_BIDS with a hashed bids token. The raw token is returned once, so the customer can open the bids page. Staff then add producer bids.
*Türkçe not:* Token sadece bir kez döner, bu kasıtlıdır. Kaynak: `rfqService.js`, `quoteToken.js`.

**Q7. Is there real payment?**
A: No. The mock checkout records the selected bid, sets a fake payment reference like MOCK-1A2B3C4D, and moves the RFQ to SENT_TO_PRODUCER. The brief asked for a mock checkout.
*Türkçe not:* Gerçek ödeme olmadığını açıkça söyleyin, yoksa yanlış anlaşılır. Kaynak: `producerBids.js`, `schema.prisma` (`paymentReference`).

**Q8. Is there an order table?**
A: No separate order table. The RFQ is the order. Its status, checkoutCompletedAt and paymentReference show a confirmed selection.
*Türkçe not:* "Neden Order yok?" sorusuna gerekçe hazırlayın: brief'te ayrı yaşam döngüsü istenmedi. Kaynak: `schema.prisma`, `producerBids.js`.

**Q9. What is the Quotation module and is it in the brief?**
A: It is a separate formal price-quote feature. Staff build a priced quote with lines, send it with a link, and the customer can accept or decline. It is not in the brief, so it should be explained as an extra or hidden.
*Türkçe not:* Dürüst olun: brief dışıdır. Kaynak: `quotationService.js`, `schema.prisma` (`Quotation`).

**Q10. What did you build yourself versus with AI assistance?**
A: The architecture, rules and most flows were built with AI help. I tested each flow in a browser and ran the test suite. I can explain each file, but I should be honest about which parts I checked by hand and which I did not.
*Türkçe not:* Dürüstlük çok önemli. Bölüm 13.5'e bakın.

**Q11. What are the main limitations?**
A: No real payment, no email sending, no producer portal, bids are entered by staff, rate limits are in memory, and a few stale comments remain.
*Türkçe not:* Sınırları kendiniz söylerseniz güven kazanırsınız. Bölüm 1.6.

**Q12. What would you build next?**
A: Real payment with a provider, email notifications, Redis-based rate limits, HTTP integration tests, and clearer role rules for SALES.
*Türkçe not:* Önerilen iyileştirmeleri mevcut özellik gibi anlatmayın. Bölüm 5.11.

### 12.B Frontend

**Q13. Why React and Vite?**
A: React gives component reuse and a large ecosystem. Vite gives fast dev startup and code splitting. The app uses lazy routes so visitors do not download the studio code.
*Türkçe not:* Kod bölmeyi somut örnekle anlatın. Kaynak: `frontend/src/App.jsx`.

**Q14. How is the app split into sections?**
A: The customer site uses SiteLayout with a header and footer. The admin app has its own layout and auth gate. Token pages like /quote/:token and /bids/:token have their own light shell.
*Türkçe not:* Üç kabuk: müşteri, admin, token sayfaları. Kaynak: `App.jsx` yorumları.

**Q15. How do protected admin routes work?**
A: RequireAdminAuth checks the auth status from AdminAuthContext. If the user is signed out, it redirects to /admin/login and keeps the original path in location state.
*Türkçe not:* Önemli: bu sadece arayüz kontrolüdür, gerçek koruma sunucudadır. Kaynak: `RequireAdminAuth.jsx`, `App.jsx`.

**Q16. Is the admin token stored in localStorage?**
A: No. It is an HttpOnly cookie, so JavaScript cannot read it. The frontend asks the server who is signed in.
*Türkçe not:* Bu, müşteri `bidsToken`'ından farklıdır. Kaynak: `services/auth.js`.

**Q17. Then why is the customer bids token in localStorage?**
A: It is a trade-off. The customer may not have an account, so the browser remembers the link. This is convenient, but it is readable by any script on the page, so XSS would expose it.
*Türkçe not:* Bu bir ödünleşimdir, saklayın ve açıkça kabul edin. Kaynak: `frontend/src/utils/myRequests.js`.

**Q18. How does the frontend call the API?**
A: Through small wrappers in api/http.js: apiGet, apiPost, apiSession and apiUpload. They unwrap the success envelope and throw an ApiRequestError with a safe message and HTTP status.
*Türkçe not:* Sarmalayıcının ne işe yaradığını açıklayın. Kaynak: `frontend/src/api/http.js`.

**Q19. Why no Redux or React Query?**
A: The header comment says the API is a handful of reads and writes, so a thin wrapper is enough. State lives in component state and one admin context.
*Türkçe not:* "Yeterli mi?" diye sorulursa, büyüdükçe React Query düşünülür deyin. Kaynak: `http.js` başlığı.

**Q20. How are forms validated?**
A: Browser attributes like required and minLength give quick feedback. The server validates again with Zod, because browser checks can be bypassed.
*Türkçe not:* İstemci doğrulaması güvenlik değildir, bunu mutlaka söyleyin.

**Q21. How is styling done?**
A: CSS Modules, one file per component, with CSS variables and fallback values. Responsive behaviour is done with media queries, for example in Header.module.css.
*Türkçe not:* CSS Modules'ün çakışmayı nasıl önlediğini anlatın.

**Q22. How do you handle loading and error states?**
A: Submit buttons use a submitting flag and are disabled while the request runs. Errors show in a role="alert" element. Network errors have their own message.
*Türkçe not:* Erişilebilirlik (role="alert") bonus puandır. Kaynak: `AdminLogin.jsx`, `AdminRegister.jsx`.

**Q23. How does the studio let a customer move and resize a logo?**
A: Pointer events drag the logo. A range slider in the studio sets its size, and the server accepts a scale between 0.2 and 3. A round rotate handle above the logo turns it, and the server accepts -180 to 180 degrees. Positions are stored as percentages, so they follow the photo at any screen size.
*Türkçe not:* Yüzde koordinat kullanmanın nedenini söyleyin. Kaynak: `CustomizationPreview.jsx`, `rfqs.schema.js`.

**Q24. Why percentages instead of pixels?**
A: Pixels depend on the screen size. Percentages keep the logo in the right place on any screen size.
*Türkçe not:* Basit ama önemli bir tasarım kararı.

**Q25. How does the studio handle many colours?**
A: Each colour line becomes its own item with its own size split. The frontend checks the total, and the server checks it again on submit.
*Türkçe not:* Renk satırı = RFQItem. Kaynak: `CustomizationStudio.jsx`, `rfqs.schema.js`.

**Q26. Can a customer edit a colour line?**
A: Not in place. The customer removes the line and adds it again. This is a known limit.
*Türkçe not:* Bilinen sınırı dürüstçe söyleyin.

**Q27. How does the admin app differ from the customer site?**
A: It is a separate shell and lazy bundle inside the same frontend. It uses its own API client with credentials included, and never shares the customer header or footer.
*Türkçe not:* Aynı proje, ayrı kabuk. Kaynak: `App.jsx`, `adminClient.js`.

**Q28. How does analytics work on the frontend?**
A: RouteAnalytics records page views. track.js sends events with an anonymous visitor id in localStorage. Admin and quote paths are not recorded.
*Türkçe not:* Gizlilik: ham IP yok, kişisel kimlik yok.

**Q29. How are UTM parameters kept?**
A: They are saved once per browser tab in sessionStorage, then sent with the submission. A tab-only store avoids mixing campaigns across windows.
*Türkçe not:* sessionStorage ile localStorage farkını söyleyin. Kaynak: `api/submission.js`.

**Q30. How does the admin registration page work?**
A: It posts name, email, password and invite code to /admin/auth/register, then calls login with the same details, then navigates to /admin/rfqs. The page is in AdminRegister.jsx.
*Türkçe not:* Kaydettikten sonra girişin ayrı bir çağrı olduğunu söyleyin.

### 12.C Backend

**Q31. Walk me through the server startup.**
A: server.js calls validateConfig first, then prisma.$connect(), and only then app.listen. If config or the database fails, the process exits, so a broken deploy never looks healthy.
*Türkçe not:* Fail-fast kavramını anlatın. Kaynak: `server.js`, `validateConfig.js`.

**Q32. Why is the app exported as a module?**
A: The same Express app runs locally with listen() and on Vercel through api/index.js, which only re-exports it. listen runs only when the file is started directly.
*Türkçe not:* require.main === module kontrolü.

**Q33. What is the middleware order and why does it matter?**
A: helmet, CORS, the API rate limit, JSON parsing, cookies, logging, then route-specific limits and auth, then the error handler last. Error handling must come last, otherwise errors skip it.
*Türkçe not:* Express'te sıra önemlidir.

**Q34. How does Express 5 affect your code?**
A: Async errors are passed on automatically, but the codebase still uses asyncHandler. Also req.query is a getter in Express 5, so the validate middleware stores parsed values in req.validated instead of reassigning req.query.
*Türkçe not:* Kaynak yorumu bu tuzağı açıkça anlatır: `middleware/validate.js`.

**Q35. Explain the layers: route, controller, service.**
A: Routes map URLs to handlers and attach validation. Controllers handle HTTP details like req and res. Services hold business rules and database work, so scripts and tests can reuse them without HTTP.
*Türkçe not:* Her katmanın sorumluluğunu tek cümlede söyleyin.

**Q36. How do you validate input?**
A: Zod schemas with strict(), so unknown fields are rejected. The validate middleware parses the request and stores the result in req.validated.
*Türkçe not:* strict() ile mass assignment önlenir.

**Q37. What does the success response look like?**
A: { success: true, data: ... }. Errors are { success: false, message }. The frontend unwraps this in one place.
*Türkçe not:* Tutarlı zarf, istemci kodunu sadeleştirir.

**Q38. How are unexpected errors handled?**
A: errorHandler returns a generic 500 message. The details are logged with logSafeError and redacted, so tokens and phone numbers do not leak.
*Türkçe not:* Hata mesajı sızıntısı önemli bir güvenlik konusudur.

**Q39. How does a database outage show up?**
A: Prisma connection errors become 503 with a friendly message, and /health runs SELECT 1 so orchestrators see the real state.
*Türkçe not:* Sadece process kontrolü yetmez, veritabanı kontrolü gerekir.

**Q40. How is the RFQ endpoint protected against spam?**
A: A per-IP limit of 10 writes in 10 minutes, a honeypot website field that returns a fake success, and a submissionId that makes retries safe.
*Türkçe not:* Üç katman: limit, honeypot, idempotency.

**Q41. What is idempotency and where is it used?**
A: The same request sent twice should not create two records. The submissionId is unique on RFQ and Lead. On a repeat, createRfq returns the existing row. A race is handled by catching P2002.
*Türkçe not:* Ağ yeniden denemelerinde çift kayıt sorunu.

**Q42. How does the server prevent price tampering?**
A: The frontend sends quantities and product identifiers, but the server computes the price from the product's price tiers or fixed price. The client-sent price is never read.
*Türkçe not:* Asla istemciye güvenme ilkesi. Kaynak: `pricingEstimate.js`, `rfqItem.js`.

**Q43. What is a snapshot and why use it?**
A: The RFQ item stores the product name, code, colour and price at submission. If the catalogue changes later, the historical request still shows what the customer saw.
*Türkçe not:* Geçmiş kayıtların değişmemesi.

**Q44. What happens when a product is not found?**
A: The request is still accepted. The unresolved value is kept as text, so sales can confirm the spec. Catalogue matching is best-effort, not a gate.
*Türkçe not:* Bu, satış sürecine göre bilinçli bir karar. Kaynak: `rfqItem.js` yorumu.

**Q45. How is the bid flow protected from double selection?**
A: selectBidForRfq locks the RFQ row with SELECT ... FOR UPDATE, reads the status after the lock, then updates. The second request waits and then fails the status check.
*Türkçe not:* Check-then-act yarışı ve çözümü. Kaynak: `rfqRowLock.js`, `producerBids.js`.

**Q46. Why read the status after the lock?**
A: If you read it before the transaction, another request may have changed it in between. Reading after the lock guarantees you see the latest committed state.
*Türkçe not:* Kilit ve okuma sırası önemli.

**Q47. How are producer bids protected from edits after selection?**
A: canEditBid allows changes only when the bid is OPEN and the RFQ is in an entry status. After selection, the others become NOT_SELECTED and cannot be changed.
*Türkçe not:* Durum makinesi kuralları. Kaynak: `producerBidRules.js`.

**Q48. What happens if the last open bid is deleted?**
A: If the RFQ was PENDING_BIDS, it goes back to IN_PROGRESS, because the customer has nothing to choose.
*Türkçe not:* Kenar durumu ve geri dönüş.

**Q49. How are quote links protected?**
A: The raw token is 256 random bits. Only its SHA-256 hash is stored. A reference number alone grants nothing. A leaked database cannot be used to open a link.
*Türkçe not:* Neden SHA-256 yeterli: token zaten tahmin edilemez. Kaynak: `quoteToken.js`.

**Q50. Why SHA-256 for tokens but bcrypt for passwords?**
A: Passwords are guessable, so they need a slow hash with salt. A random 256-bit token cannot be guessed, so a fast hash is enough and saves server time.
*Türkçe not:* Bu soru sık sorulur, net cevap verin.

---



### 12.D Veritabanı

**Q51. Why PostgreSQL and not SQLite?**
A: The app needs row-level locking with FOR UPDATE for concurrent bid selection, JSONB for flexible fields, and Decimal for money. SQLite has weak write concurrency and no row locks.
*Türkçe not:* Kilit ihtiyacı gerekçedir. Kaynak: `rfqRowLock.js`, `schema.prisma`.

**Q52. How do you store money?**
A: As Decimal(10,2) or Decimal(12,2) in Prisma. The code converts to Number for calculation and rounds to two decimals. A stronger approach for real money is integer minor units or a decimal library, which I would add later.
*Türkçe not:* Float'ın yuvarlama sorununu biliyorsanız söyleyin. Kaynak: `pricingEstimate.js`, `producerBids.js` (`roundMoney`).

**Q53. Explain the Product and Category relationship.**
A: It is many-to-many through ProductCategory, with a primaryCategoryId that marks the canonical category. Prisma cannot enforce "the primary must also exist in the join table", so the application checks it in productAdmin.js.
*Türkçe not:* Uygulama katmanında korunan kuralı açıkça söyleyin. Kaynak: `schema.prisma`, `catalogAdmin/productAdmin.js`.

**Q54. Why is RFQItem not linked by foreign key to Product?**
A: Historical requests must not change when the catalogue changes. The item stores snapshot columns instead. The FK would not protect history anyway.
*Türkçe not:* Snapshot tasarımı. Kaynak: `schema.prisma` RFQItem yorumu.

**Q55. What delete behaviour is used and why?**
A: Restrict for Category to Product, Contact to RFQ, and StaffUser to Quotation, so important records cannot vanish. Cascade for child rows like ProductPriceTier and RFQItem, which have no meaning alone. SetNull for optional links like Customer on RFQ.
*Türkçe not:* Her ilişki için neden. Kaynak: `schema.prisma`.

**Q56. Which indexes exist and why?**
A: Indexes on status fields, foreign keys used in filters, and composite (eventType, createdAt) for analytics queries. Indexes support the query patterns of the admin lists.
*Türkçe not:* Sorguya göre indeks. Kaynak: `schema.prisma` `@@index` satırları.

**Q57. How do you evolve the schema safely?**
A: Migrations are committed in order. Production uses migrate deploy, which only applies pending migrations. For risky changes like moving a relation, the team uses a two-step migration: add the new structure, move data, then remove the old one.
*Türkçe not:* İki adımlı geçiş örneği. Kaynak: `migrations/*product_category_m2m_*`.

**Q58. What is the difference between migrate dev and migrate deploy?**
A: migrate dev can create migrations and may reset the database on drift. migrate deploy only applies existing migrations and never resets. Production uses deploy.
*Türkçe not:* Üretimde yıkıcı komut kullanmamak. Kaynak: `backend/package.json` scripts.

**Q59. How do you avoid partial writes?**
A: Multi-table writes use prisma.$transaction. Either all rows are written or none. RFQ creation is the main example.
*Türkçe not:* Atomiklik. Kaynak: `rfqService.js`.

**Q60. Where is the schema comment out of date?**
A: The StaffUser comment still says there is no public signup, but an invite-code registration endpoint now exists. Also the RFQ currency default is INR while the service writes USD. I would fix both comments and the default.
*Türkçe not:* Eski yorum varsa kabul edin ve düzeltme planınızı söyleyin. Kaynak: `schema.prisma`, `staffRegistration.js`, `rfqService.js`.

### 12.E Mimari

**Q61. Describe the request lifecycle end to end.**
A: The browser sends a request. Express runs helmet, CORS, rate limit, JSON and cookie parsing, then route validation with Zod. The controller calls a service. The service runs a Prisma transaction. The controller sends a success envelope, or errorHandler maps the error.
*Türkçe not:* Adım adım, bölüm 3.2'yi kullanın.

**Q62. Why a layered architecture?**
A: Each layer has one job. Services hold business rules and do not know about HTTP, so scripts and tests can use them directly. Controllers stay thin.
*Türkçe not:* Sorumluluk ayrımı.

**Q63. Why is the business logic split into pure rule files?**
A: Files like producerBidRules.js and quotationEligibility.js have no database access. That makes them easy to unit test without a database.
*Türkçe not:* Saf fonksiyon ve test edilebilirlik. Kaynak: `producerBidRules.js`.

**Q64. How does the app decide between S3 and local storage?**
A: storage/index.js checks the configuration. If S3 variables are set it uses s3Storage, otherwise localStorage. Production validation requires S3, so customer artwork never silently goes to local disk.
*Türkçe not:* Strateji deseni. Kaynak: `storage/index.js`, `startup/validateConfig.js`.

**Q65. What is the difference between the admin shell and the customer shell?**
A: Separate layouts and lazy bundles. The admin app is not mixed into the customer header or footer, so staff tooling never ships to visitors.
*Türkçe not:* Kod bölme ve güvenlik ayrımı. Kaynak: `App.jsx`.

**Q66. Why one repository for backend and frontend?**
A: It is a small team and an MVP. One repo keeps the API contract and the UI in step. The trade-off is that they deploy together and share tooling, which is fine at this size.
*Türkçe not:* Monorepo ödünleşimi.

**Q67. How does the Vercel deployment serve both the frontend and the API?**
A: vercel.json builds the frontend into frontend/dist and rewrites /api/* to api/index.js, which exports the Express app. Other paths go to index.html for the SPA.
*Türkçe not:* Rewrite kuralları. Kaynak: `vercel.json`, `api/index.js`.

**Q68. What would you change for a larger team?**
A: Separate packages or services, a shared API schema, a real job queue for PDF and email, Redis for rate limits and sessions, and stronger role rules.
*Türkçe not:* Ölçek planını ilkelerle anlatın.

### 12.F Güvenlik

**Q69. How are staff passwords stored?**
A: Hashed with bcryptjs, cost 12, with a salt inside each hash. Plain text is never stored or returned.
*Türkçe not:* Parola saklama. Kaynak: `services/auth.js`.

**Q70. How does login avoid revealing whether an email exists?**
A: Staff login returns the same message for a wrong email or password. For customers, a dummy bcrypt comparison runs for unknown emails, so response time does not reveal existence.
*Türkçe not:* Kullanıcı numaralandırma ve zamanlama saldırısı. Kaynak: `adminAuth.controller.js`, `customerAccounts.js`.

**Q71. Where is the JWT stored and why?**
A: In an HttpOnly, SameSite=Strict, Secure-in-production cookie. JavaScript cannot read it, which limits XSS theft, and SameSite limits CSRF.
*Türkçe not:* Çerez bayrakları. Kaynak: `services/auth.js` `cookieOptions`.

**Q72. If a JWT is valid, is the user allowed?**
A: Not automatically. requireStaffAuth reloads the StaffUser on every request and rejects it if the user is missing or inactive. So a deactivated user loses access at the next request.
*Türkçe not:* İmza yetmez, durum kontrolü de gerekir. Kaynak: `requireStaffAuth.js`.

**Q73. How is a customer logout made real?**
A: The server increments sessionVersion. Tokens carry the version they were issued with, so an old copied cookie no longer matches and is rejected.
*Türkçe not:* Sunucu tarafı iptal. Kaynak: `customerAccounts.js`, `requireCustomerAuth.js`.

**Q74. How do you prevent CSRF?**
A: Two layers. SameSite=Strict cookies stop most cross-site requests. requireTrustedOrigin checks the Origin header on writes. Requests with no Origin header are allowed, which is a known limit.
*Türkçe not:* İki katman ve sınırı. Kaynak: `requireTrustedOrigin.js`.

**Q75. How do you guard against brute force?**
A: Dedicated rate limiters on login and registration: 8 per 15 minutes for staff, 10 per 15 minutes for customers. The limit is per IP and in memory, so distributed attacks are not fully covered.
*Türkçe not:* Sınırları ve kapsamını söyleyin. Kaynak: `adminAuth.routes.js`, `account.routes.js`.

**Q76. How is artwork upload kept safe?**
A: The server checks size and magic bytes, ignores the client MIME type, sanitizes SVG with DOMPurify, stores files privately, and returns short-lived signed URLs. Abandoned uploads are cleaned up after 24 hours.
*Türkçe not:* Dosya güvenliğinin her katmanı. Kaynak: `artworkService.js`, `artworkValidation.js`.

**Q77. Why is regex not enough to sanitize SVG?**
A: SVG is XML, and attackers use casing tricks, entities and nesting that regex misses. A parser-based sanitizer works on the real DOM tree. The project uses DOMPurify with jsdom.
*Türkçe not:* Parser vs regex. Kaynak: `artworkValidation.js` yorumu.

**Q78. How are secrets managed?**
A: Real values stay in .env and hosting settings, which are ignored by git. The .env.example files contain only names. validateConfig refuses to start in production if required secrets are missing.
*Türkçe not:* Git'e secret girmemesi. Kaynak: `.env.example`, `validateConfig.js`.

**Q79. How do you stop token leakage through logs?**
A: redactPath removes token segments from request logs, and logSafeError removes values from Prisma errors before logging.
*Türkçe not:* Log redaksiyonu. Kaynak: `requestLogger.js`, `errorHandler.js`, `safeLog.js`.

**Q80. What are the weaknesses you know about?**
A: The customer bids token sits in localStorage. Rate limits are in memory. Staff roles are not enforced on RFQ routes. The JWT has no issuer or audience. I would fix these in that order.
*Türkçe not:* Bilinen zayıflıkları kendiniz söyleyin. Bölüm 9.10.

### 12.G İş mantığı

**Q81. Trace a customer request from the studio to the database.**
A: The studio uploads artwork first, getting an ArtworkAsset in PENDING. On submit it posts items with quantities, sizes and customizationData. The Zod schema checks the shape. The service checks the total, the print-area artwork, resolves each item, attaches the artwork, seeds the working copy, and logs an activity. All in one transaction.
*Türkçe not:* Uçtan uca iz sürme. Bölüm 7.12.

**Q82. Why does the server recompute the price?**
A: The browser can be modified, so the client price is never trusted. The server reads the product's tiers or fixed price and stores the estimate.
*Türkçe not:* Güven sınırı. Kaynak: `pricingEstimate.js`.

**Q83. How does producer bid visibility work?**
A: bidsVisibleToCustomer returns open bids while choosing, only the selected bid after checkout, and nothing in other states. Producer identity is not a separate user, and the creator fields are not serialized.
*Türkçe not:* Durum tabanlı görünürlük. Kaynak: `producerBidRules.js`.

**Q84. What happens when a customer selects a bid?**
A: Under a row lock, the RFQ moves to SENT_TO_PRODUCER with a mock reference. The chosen bid becomes SELECTED, the others NOT_SELECTED, and an activity row is written.
*Türkçe not:* Seçim adımları, bölüm 7.9.

**Q85. Why does a second selection fail?**
A: The second request waits for the lock, reads the new status, and canSelectBid returns false, so it gets a 409 conflict.
*Türkçe not:* Yarış durumu çözümü.

**Q86. How does the quotation version system work?**
A: Each version is a row with the same quotationGroupId and an increasing version number. A revision is a new row with supersedesId pointing to the old one. The old row becomes SUPERSEDED only when the new one is sent.
*Türkçe not:* Sürüm zinciri. Kaynak: `schema.prisma` Quotation, `quotationService.js`.

**Q87. Why can a sent quotation not be edited?**
A: Once the customer has a link and may have seen the price, changing it would be unfair and untraceable. A new version preserves the history.
*Türkçe not:* İş gerekçesi ve iz bırakma.

**Q88. How are quotation totals computed?**
A: The server computes each line total as quantity times unit price, adds the tax amount, and sums to a grand total. The client total is ignored.
*Türkçe not:* Sunucu hesaplar. Kaynak: `quotationTotals.js`, `schema.prisma`.

**Q89. What is the difference between a DISCOUNT line and an ADJUSTMENT line?**
A: Both carry a staff-entered line total. Discounts must be zero or negative, so the schema enforces the sign. This is the one mechanism for commercial adjustments, with no hidden total override.
*Türkçe not:* Tek mekanizma ilkesi. Kaynak: `schema.prisma`, `quotations.schema.js`.

**Q90. How do minimum quantities differ across the system?**
A: Product MOQ is a catalogue value. The bulk minimum of 15 applies to the request total. The frontend uses max(MOQ, 15) for display, but the server applies the rule that matters.
*Türkçe not:* İki kavramı karıştırmayın. Bölüm 7.6.

### 12.H Test

**Q91. What tests do you have?**
A: Backend node:test with 518 tests, 508 passing and 10 skipped without the DB flag. Frontend Vitest with 31 tests. Plus typecheck, lint and build, all run by npm run verify.
*Türkçe not:* Sayıları bölüm 10.4'ten alın.

**Q92. What do the database tests cover?**
A: Customer ownership of requests, session revocation after sign-out, and the initial status of a new request. They run only with RUN_DB_TESTS=1.
*Türkçe not:* DB testlerinin koşulunu söyleyin.

**Q93. What is not tested?**
A: There are no HTTP integration tests, no component tests for the studio, no end-to-end browser tests, no coverage report, and no automated concurrency or rate-limit tests.
*Türkçe not:* Boşlukları saklamayın. Bölüm 10.6.

**Q94. How would you test the bid selection race?**
A: Write a DB test that starts two selectBidForRfq calls at the same time and asserts that exactly one succeeds and the other gets a conflict.
*Türkçe not:* Eşzamanlılık testi tasarımı.

**Q95. How did you test the admin registration?**
A: Unit tests cover the invite code comparison and the schema. In the browser I tried a wrong code (403), then the right code, which created the account and signed in, then deleted the test account. I also confirmed the endpoint returns 404 when the variable is unset.
*Türkçe not:* Hem otomatik hem elle test.

### 12.I Ölçeklenebilirlik

**Q96. Where would the system break first at high traffic?**
A: Probably the admin list queries and the in-memory rate limiter. The limiter does not share state across instances. I have not load-tested the app, and I have not verified pagination on every admin list, so I would measure before claiming more.
*Türkçe not:* Dürüst olun, sınırı bilin. Bu kısmi bir değerlendirmedir, load testi yapılmadı.

**Q97. How would you scale the rate limiter?**
A: Move counters to Redis with express-rate-limit's store option, so all instances share one count.
*Türkçe not:* Somut çözüm.

**Q98. How would you handle many PDF generations?**
A: Move PDF rendering to a background job queue. Right now quotePdf.js renders on demand in the request, which is fine for low volume.
*Türkçe not:* Yavaş işi istekten ayırma.

**Q99. Can the Vercel deployment run many instances?**
A: Yes, and that is why in-memory state is a risk. Database state is shared, which is correct. The limiter and any local caches are not.
*Türkçe not:* Serverless'ta durum kuralı.

**Q100. What would you index next if the RFQ list grew large?**
A: Probably a composite index on the filter combinations the admin uses, such as status plus createdAt. I would confirm with EXPLAIN on real data first.
*Türkçe not:* Önce ölç, sonra indeks ekle.

### 12.J Ödünleşimler (trade-offs)

**Q101. Why JWT instead of server sessions?**
A: JWTs are stateless and simple. The downside is revocation, which the app solves by reloading the user on each request. A session table would give the same benefit with a database lookup for the session.
*Türkçe not:* İki seçeneğin de artı ve eksisini söyleyin.

**Q102. Why Prisma instead of raw SQL?**
A: Type-safe queries, migrations and readable schemas. The cost is that complex queries sometimes need $queryRaw, as with the row lock.
*Türkçe not:* ORM ödünleşimi.

**Q103. Why are bids entered by staff instead of by producers?**
A: The brief asked for manual entry, and producers would need accounts, portals and their own security. Manual entry keeps the first version small.
*Türkçe not:* Brief gerekçesi. Kaynak: brief bölüm B2.

**Q104. Why is the request accepted even when a product is not in the catalogue?**
A: Sales should never lose a lead. The team confirms details by phone. The trade-off is that some data is free text and needs cleanup.
*Türkçe not:* İş önceliği ve veri kalitesi ödünleşimi.

### 12.K Canlı kodlama soruları

**Q105. Write a function that returns the price tier for a quantity.**
A: Iterate the tiers, return the first whose range contains the quantity, handling a null maxQty as open-ended. Return null if none match.
```js
function findTier(product, quantity) {
  const tiers = product.priceTiers || [];
  return tiers.find((tier) => {
    if (quantity < tier.minQty) return false;
    if (tier.maxQty == null) return true;
    return quantity <= tier.maxQty;
  }) || null;
}
```
*Türkçe not:* Kaynak: `pricingEstimate.js`. Açık uçlu aralığı (maxQty null) söyleyin.

**Q106. Validate that the sizes add up to the quantity.**
A: Sum the values and compare with quantity, but only when both exist.
```js
const sizesMatch = !item.sizes || item.quantity === undefined ||
  Object.values(item.sizes).reduce((sum, count) => sum + count, 0) === item.quantity;
```
*Türkçe not:* Kaynak: `rfqs.schema.js`. Opsiyonel alanları atlamayı açıklayın.

**Q107. Write a lock-then-check-then-update outline for a transaction.**
A:
```js
await prisma.$transaction(async (tx) => {
  const rfq = await lockRfq(tx, rfqId);               // lock first
  if (!rules.canSelectBid(rfq)) throw ApiError.conflict("...");
  await tx.rFQ.update({ where: { id: rfqId }, data: { status: "SENT_TO_PRODUCER" } });
});
```
*Türkçe not:* Kilit, kontrol, yazma sırası.

**Q108. Implement a token generator that stores only the hash.**
A:
```js
const crypto = require("node:crypto");
function generateToken() {
  const raw = crypto.randomBytes(32).toString("base64url");
  const hash = crypto.createHash("sha256").update(raw).digest("hex");
  return { raw, hash };  // store hash, return raw once
}
```
*Türkçe not:* Kaynak: `quoteToken.js`. 256 bit ve hash ayrımı.

### 12.L Zorlu takip soruları

**Q109. You said the honeypot is in the schema. What if a bot sends the field empty?**
A: An empty string passes the optional check and the controller only acts when the field is truthy, so a normal empty field goes through. The honeypot works only when a bot fills it.
*Türkçe not:* Kontrolün tam mantığını bilin. Kaynak: `rfqs.controller.js`, `common.schema.js`.

**Q110. Your rate limiter is in memory. Is your security broken?**
A: Not broken, but weaker. Per instance limits still slow down casual attacks, but a determined attacker spreading requests across instances gets more attempts. The fix is a shared store.
*Türkçe not:* Riski küçümsemeden sınırını anlatın.

**Q111. A customer's bids token is in localStorage. Can another site read it?**
A: Not directly, because localStorage is per origin. But any XSS on the site could read it. That is why I would move it to a cookie.
*Türkçe not:* Same-origin politikası ve XSS riski.

**Q112. You said there's no order table. How would you add orders later?**
A: I would add an Order table referencing the RFQ and the selected bid, created inside selectBidForRfq in the same transaction, so the order and the status change stay consistent.
*Türkçe not:* Mevcut modelden geleceğe geçiş planı.

---

## 13. Sunum metinleri

### 13.1 Bir dakikalık tanıtım (Türkçe, İngilizce terimlerle)

> Allpodi Bulk Order, şirketlerin toplu baskılı ürün siparişi verdiği bir B2B platform. Müşteri bir ürün seçiyor, rengini ve bedenlerini giriyor, kendi tasarımını yüklüyor ve baskı alanlarını belirliyor. Toplam en az 15 adet olmalı; bu kural sunucuda kontrol ediliyor. Talep gönderildikten sonra admin, farklı üreticilerden gelen teklifleri sisteme giriyor. Müşteri bu teklifleri karşılaştırıp birini seçiyor ve mock checkout ile onaylıyor. Talep "Sent to Producer" durumuna geçiyor. Teknik olarak React ve Vite frontend'i, Express 5 ve Prisma ile PostgreSQL backend'i kullanıyor. Önemli kararlar: fiyat her zaman sunucuda hesaplanıyor, kritik seçim adımı satır kilidiyle korunuyor ve tokenlar yalnızca hash olarak saklanıyor.

### 13.2 Beş dakikalık teknik genel bakış

1. **Problem ve kapsam (30 sn):** Bulk sipariş, çok renk ve beden, çok baskı alanı, üretici teklifleri.
2. **Mimari (1 dk):** Frontend (SPA, iki kabuk), backend (Express, katmanlı), PostgreSQL (Prisma), depolama (S3 veya yerel). Bölüm 3.1 diyagramı.
3. **Veri modeli (1 dk):** RFQ merkezde. RFQItem ve RfqWorkingItem, ProducerBid, Quotation. Snapshot ilkesi. Bölüm 4.9 ER diagramı.
4. **Kritik akış (1.5 dk):** Teklif seçimi. Kilit → kontrol → yazma. Çift seçimi önleme.
5. **Güvenlik (1 dk):** HttpOnly çerez, her istekte kullanıcı doğrulama, token hash'i, magic byte ve SVG temizleme, Zod strict şemaları.
6. **Test ve sınırlar (30 sn):** 518 backend testi (508 geçti, 10 DB testi atlandı), 31 frontend testi, bilinen sınırlar.

### 13.3 On dakikalık demo akışı (adım adım)

| Dakika | Ne gösterilir | Nerede | Beklenen sonuç |
|---|---|---|---|
| 0–1 | Ana sayfa, ürünler | `/`, `/products` | Katalog listesi |
| 1–3 | Stüdyo: ürün, üç renk, beden dağılımı, toplam 15, logo yükleme ve konum | `/customize/cotton-round-neck` | Gönderim, `PENDING_BIDS` |
| 3–4 | Toplam 15 adetin altındayken stüdyodaki uyarı ("Request total: X of 15 minimum pieces") | Stüdyo | Net uyarı |
| 4–5 | Admin girişi, talepler listesi | `/admin/login`, `/admin/rfqs` | Talep satırı, bedenler, 15 adet |
| 5–6 | Admin: iki üretici teklifi girme | `RfqDetail` | Teklifler eklendi |
| 6–8 | Müşteri: bağlantıyla teklifleri görme, birini seçme | `/bids/:token` | Mock checkout, `MOCK-` referansı |
| 8–9 | Admin: "CHOSEN BY CUSTOMER", durum `SENT_TO_PRODUCER` | `RfqDetail` | Seçim görünür |
| 9–10 | Kısa: resmi teklif modülü (brief dışı, not olarak) ve sınırlar | `/admin/quotations` | Kapsam açıklaması |

**Demo öncesi kontrol:** Backend `http://localhost:4001/health`, frontend `http://localhost:5173`. Test verisi hazırlayın, demo sırasında yeni hesap açmayın.

### 13.4 Mimari sunumu

**Slayt 1 — Bağlam:** Kullanıcılar (ziyaretçi, müşteri, admin, satış), dış sistemler (S3, PostgreSQL, Vercel).

**Slayt 2 — Bileşenler:** Bölüm 3.1 diyagramı. Üç kabuk, iki API ailesi (genel ve yönetim), tek veritabanı.

**Slayt 3 — İstek yaşam döngüsü:** Bölüm 3.2 adımları, tek sayfada.

**Slayt 4 — Veri modeli:** ER diagramı (bölüm 4.9). Vurgu: snapshot, satır kilidi, sürümleme.

**Slayt 5 — Kararlar ve gerekçeler:**
- Fiyat sunucuda hesaplanır (güven sınırı).
- Teklif seçimi satır kilidiyle (yarış durumu).
- Tokenlar hash'lenir (sızıntıya dayanıklılık).
- Katalog kuralları uygulamada, DB kısıtı yerine (Prisma sınırı).

**Slayt 6 — Bilinen sınırlar ve sonraki adımlar:** Bölüm 9.10 ve 5.11.

### 13.5 AI desteğiyle geliştirme hakkında dürüst açıklama

Bu bölüm mülakatta en önemli bölümlerden biridir. Söylenecek şeyler:

> Bu proje AI asistanı (Claude) ile geliştirildi. Mimari, iş kuralları ve birçok dosya bu yardımla yazıldı. Ben her akışı tarayıcıda elle denedim, test paketini çalıştırdım ve sonuçları kaydettim. Kodun her satırını ezberlemiş değilim, ama önemli kararları ve bunların gerekçelerini açıklayabiliyorum. Bazı şeyleri AI ile yazdım ve sonradan yanlış buldum: örneğin bir yorumun eski kalması, bir honeypot kontrolünü yanlış değerlendirmem gibi. Bu nedenle rehberdeki iddiaları kaynak dosyalarla doğruladım. Bilmediğim ya da test etmediğim alanları (örneğin HTTP entegrasyon testleri, eşzamanlılık testleri, yük testi) açıkça söylüyorum.

**Neden bu cevap?** Mülakatçılar AI kullanımının kendisini değil, bunu anlatırken dürüstlüğünüzü ve sorumluluk almanızı değerlendirir. Tüm kodu AI yazdı demek de, hiç yardım almadım demek de yanlış olur.

**Kaçınılması gerekenler:**
- "Her şeyi AI yaptı, ben bilmiyorum" demek.
- Test edilmemiş bir özelliği test edilmiş gibi anlatmak.
- Kodda olmayan bir özelliği varmış gibi göstermek.

---

## 14. Hızlı tekrar kartı

### 14.1 Sayılar

| Konu | Değer | Kaynak |
|---|---|---|
| Bulk minimum | 15 adet (toplam talep) | `bulkRules.js` |
| Dosya boyutu | 10 MB | `artworkValidation.js` |
| Artwork PENDING süresi | 24 saat | `artworkService.js` |
| İmzalı URL süresi | 15 dakika | `artworkService.js` |
| Staff JWT | 4 saat | `auth.js` |
| Customer JWT | 7 gün | `auth.js` |
| bcrypt cost | 12 | `auth.js` |
| Minimum parola | 10 karakter | `customerAccount.schema.js` |
| Token boyutu | 256 bit (32 bayt) | `quoteToken.js` |
| Logo ölçeği | 0.2–3 | `rfqs.schema.js` |
| Logo döndürme | −180…180 derece | `rfqs.schema.js` |
| Logo konumu | 0–100 yüzde | `rfqs.schema.js` |
| Model sayısı | 32 | `schema.prisma` |
| Enum sayısı | 14 | `schema.prisma` |
| Backend test | 518 (508 geçti, 10 atlandı) | son `npm run verify` |
| Frontend test | 31 (4 dosya) | son `npm run verify` |
| Backend test dosyası | 69 | `backend/test` |

### 14.2 Anahtar kavramlar

| Kavram | Tek cümle |
|---|---|
| Snapshot | Geçmiş kaydı, sonradan değişen katalogdan etkilenmeyen kopya |
| Idempotency | Aynı isteğin tekrarı tek kayıt üretir |
| Satır kilidi | `FOR UPDATE` ile eşzamanlı yazmaları sıraya koyar |
| Transaction | Birden fazla yazma ya hepsi olur ya hiçbiri |
| Fail-fast | Eksik yapılandırmada sunucu başlamaz |
| Saf fonksiyon | Yan etkisi olmayan, test edilebilir kural |
| Magic byte | Dosya içeriğinin ilk baytlarına bakarak tip doğrulama |
| Honeypot | Gizli alan, sadece botların doldurduğu tuzak |
| sessionVersion | Çıkışta artan sayaç, eski tokenları geçersiz kılar |
| Strict şema | Bilinmeyen alanı reddeden doğrulama |

### 14.3 Akış özeti (tek satır)

- **Talep:** Studio → `POST /rfqs` → doğrulama → kural → transaction → `PENDING_BIDS` + bidsToken.
- **Teklif:** Admin → `POST /admin/rfqs/:id/bids` → kilit → kural → `PENDING_BIDS`.
- **Seçim:** Müşteri → `POST /bids/:token/select` → kilit → kontrol → `SENT_TO_PRODUCER`, bid `SELECTED`.
- **Resmi teklif:** Admin taslak → gönder (`SENT`) → müşteri görüntüler (`VIEWED`) → kabul (`ACCEPTED`).

### 14.4 Sık karıştırılanlar

| Karışan çift | Fark |
|---|---|
| Ürün MOQ / toplam 15 | MOQ ürüne özgü, 15 talep toplamı |
| Artwork / ProductAsset | Artwork özel ve geçici, ProductAsset kamuya açık |
| Staff token / customer token | Ayrı çerez, ayrı `kind`, ayrı süre |
| Producer bid / Quotation | Bid üretici teklifi (brief), Quotation resmi fiyat teklifi (brief dışı) |
| RFQItem / RfqWorkingItem | Müşterinin orijinal girişi / personelin düzenlenebilir kopyası |
| bidsToken / quote token | Birincisi talep için, ikincisi resmi teklif için |
| Honeypot / rate limit | Honeypot bot tuzağı, rate limit hız sınırı |

### 14.5 Açık sorular ve bilinen sınırlar

- Gerçek ödeme yok. Mock checkout.
- Mail gönderimi yok.
- Üretici paneli yok.
- Rate limit bellekte.
- Müşteri bids token'ı localStorage'da.
- Staff rolleri RFQ rotalarında uygulanmıyor.
- `DEPLOYMENT.md` `ADMIN_INVITE_CODE` içermiyor.
- Şema yorumları (StaffUser, RFQ currency) eski.
- Canlı demo (Vercel) henüz yok.
- Commit ve push yapılmadı.

