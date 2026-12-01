# ArenaPulse — Dynamic Pricing & Yield Management Engine

> **Nền tảng đặt sân thể thao & tối ưu doanh thu tài sản hết hạn theo thời gian (*Perishable Inventory*) — Kiến trúc N-Tier (Java 17, Spring Boot 3.3.5, PostgreSQL 16, Redis 7, Elasticsearch 8, MongoDB tùy chọn, React 19 & Expo React Native).**

Hệ thống phục vụ vận hành đa vai trò cho cụm sân thể thao (Pickleball, Cầu lông, Bóng đá, Tennis, v.v.): định giá động theo thời gian thực, giữ chỗ ACID chống double-booking, thanh toán đa cổng có đối soát tự động, check-in QR/PIN tại sân và báo cáo tài chính sổ kép.

### Tài liệu kỹ thuật liên quan

- [Swagger UI công khai (https://swagger.arenapulse.online)](https://swagger.arenapulse.online)
- [Hiện trạng hệ thống & thanh toán (30/11/2026)](docs/arena-current-system-2026-11-30.md)
- [Luồng thanh toán, hoa hồng và quyết toán](docs/rental-payment-workflow.md)
- [Xác thực liên hệ checkout & OTP](docs/checkout-contact-verification.md)
- [Danh mục nhánh theo trạng thái và chức năng](docs/feature-branches.md)
- [Ghi chú sẵn sàng phát hành Android / Google Play](docs/android-play-readiness-2026-12-01.md)

---

## 1. Chuẩn Tham Chiếu Quốc Tế & Kiến Trúc Dữ Liệu

| Hệ thống Tham chiếu | Điểm Học hỏi Cốt lõi | Giải pháp Nghiệp vụ Áp dụng |
| :--- | :--- | :--- |
| **Kill Bill** *(Java Billing & Pricing)* | Bảng giá có hiệu lực theo thời gian và tính bất biến (*Immutability*) của lịch sử tính giá. | Không sửa trực tiếp giá gốc. Mỗi lần chốt giá sinh ra `pricing_audit` (JSONB) và khóa snapshot giá/tỷ lệ hoa hồng để phục vụ kiểm toán. |
| **Amadeus / Airline RM** *(EMSR-b Model)* | Quản trị tài sản hết hạn theo giờ và ma trận tốc độ lấp đầy theo thời gian chờ (*Booking Pace / Lead-Time Matrix*). | Áp dụng **Ma trận 2 chiều** (`Occupancy %` × `Lead Time Hours`) để tự động kích hoạt **Surge Pricing** khi khan hiếm hoặc **Flash Discount** phút chót. |
| **Cal.com & Medusa.js** *(Scheduling & Commerce)* | Cơ chế giữ chỗ tạm thời (*Soft-Hold*) và cấp phát Price Quote Token khi sang bước thanh toán. | Tách biệt hoàn toàn luồng **Xem giá** (*Cache-first / Read-heavy*) và **Khóa sân** (*Write-contention*) bằng chữ ký HMAC-SHA256 kèm `consumed_tokens` chống replay. |

### Phân tầng lưu trữ đa kho (*Polyglot Persistence*)

| Kho dữ liệu | Vai trò chính | Ghi chú triển khai |
| :--- | :--- | :--- |
| **PostgreSQL 16** | Hệ lõi ACID: tồn kho khung giờ, `reservations`, `unit_time_locks` (GiST + `FOR UPDATE SKIP LOCKED`), thanh toán, sổ cái kép, KYC & RBAC. | Quản lý schema qua **46 Flyway migrations** (`V1` → `V46`). Truy vấn tổng hợp tách về `*RepositoryCustomImpl`. |
| **Redis 7 & Caffeine** | Cache báo giá/bộ dịch động và điều phối phiên/trạng thái nhanh. | Có thể dùng độc lập hoặc bật Redis cache theo cấu hình môi trường. |
| **Elasticsearch 8.15** | Tìm kiếm & lọc cụm sân / phân tích CQRS tốc độ cao. | Bật/tắt qua `ELASTICSEARCH_ENABLED` (`true`/`false`). |
| **MongoDB** *(Tùy chọn)* | Giảm tải dữ liệu tăng trưởng nhanh cho PostgreSQL: Chat (`chat_conversations`, `chat_messages`), `audit_logs`, `user_notifications`, `platform_announcements`, `announcement_reads`. | Bật qua `APP_MONGODB_ENABLED=true` + `SPRING_DATA_MONGODB_URI` (ví dụ MongoDB Atlas M0 Singapore `ap-southeast-1`); hỗ trợ backfill từ PostgreSQL qua `PostgresToMongoMigrator`. |

---

## 2. Công Thức Định Giá Động (Deterministic Formula)

Tính toán 100% bằng `BigDecimal` và làm tròn đến hàng nghìn VNĐ:

$$P_{\text{raw}} = P_{\text{base}} \times M_{\text{time}} \times M_{\text{matrix}}(r_{\text{occ}}, \Delta t_{\text{lead}}) \times M_{\text{context}}$$

$$P_{\text{final}} = \min\left(P_{\text{max}}, \max\left(P_{\text{min}}, \text{round}(P_{\text{raw}}, -3)\right)\right)$$

### Ma Trận Hệ Số 2 Chiều (Occupancy % × Lead Time Hours)

| Tỷ lệ lấp đầy ($r_{\text{occ}}$) \ Thời gian còn lại ($\Delta t_{\text{lead}}$) | > 72 giờ *(Đặt sớm)* | 12h – 72h *(Tiêu chuẩn)* | 2h – 12h *(Sát giờ)* | < 2 giờ *(Phút chót)* |
| :--- | :--- | :--- | :--- | :--- |
| **Thấp (< 30% kín chỗ)** | 0.90 *(Early Bird -10%)* | 1.00 | 0.85 *(Kích cầu nhẹ)* | **0.70 *(Xả lỗ phút chót -30%)*** |
| **Trung bình (30% – 70%)** | 1.00 | 1.05 | 1.00 | 0.90 |
| **Cao (70% – 90%)** | 1.15 | 1.20 | 1.25 | 1.15 |
| **Khan hiếm (> 90% kín chỗ)** | 1.30 | 1.40 | **1.50 *(Surge Pricing)*** | 1.45 *(Khan hiếm phút chót)* |

---

## 3. Cấu Trúc Dự Án

```text
DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/
├── docker-compose.yml                      # PostgreSQL 16 (cổng 5434), Redis 7 (6380), Elasticsearch 8.15 (9200)
├── pom.xml                                 # Java 17, Spring Boot 3.3.5, JPA, Flyway, Redis, MongoDB, Testcontainers
├── .env.example                            # Mẫu biến môi trường (DB, Redis, ES, MongoDB, Mail, MoMo, VietQR, VNPAY)
├── frontend/                               # Web UI (React 19, Vite 6, Tailwind CSS 4, i18next, Socket.IO client)
├── mobile/                                 # Mobile App (Expo ~52, React Native 0.76.5, TypeScript)
├── realtime/                               # Chat Socket.IO server (chat-socket-server.mjs)
├── docs/                                   # Tài liệu nghiệp vụ, quy trình thanh toán, audit & play readiness
└── src/main/
    ├── resources/
    │   ├── application.yml                 # Cấu hình pool, JPA batching, hold TTL/grace, reconciliation, cache
    │   ├── messages*.properties            # Chuỗi thông báo VI / EN
    │   └── db/migration/                   # Flyway migrations V1__init_schema.sql → V46__db_scale_indexes_and_cleanup.sql
    └── java/com/yieldengine/
        ├── YieldEngineApplication.java
        ├── controller/                     # REST Controllers tách theo domain & vai trò
        │   ├── auth/                       # Đăng nhập, phiên, hồ sơ tài khoản, OTP/KYC cá nhân
        │   ├── publicapi/                  # Tìm kiếm sân, báo giá, bài viết, xếp hạng, thông báo công khai
        │   ├── customer/                   # Giữ chỗ, đặt sân theo tuần, thanh toán, lịch sử & đánh giá
        │   ├── lessor/                     # Quản lý cụm sân, sơ đồ mặt bằng, bảng giá, ca sân, đối soát chủ sân
        │   ├── staff/                      # Check-in QR/PIN, xác nhận thu tiền tại sân, no-show, chat quầy
        │   ├── accountant/                 # Sổ cái kép, đối soát giao dịch lệch, duyệt chi & hoàn tiền
        │   └── admin/                      # Quản trị nền tảng, duyệt chủ sân/KYC, cấu hình & kiểm duyệt
        ├── service/
        │   ├── BookingOrchestratorService.java
        │   ├── PricingEngineService.java
        │   ├── PriceLockTokenService.java
        │   ├── FinanceLedgerService.java
        │   ├── VnPayPaymentService.java / MoMoPaymentGatewayService.java / VietQrPaymentGatewayService.java
        │   ├── UserNotificationService.java
        │   └── worker/                     # Background Workers
        │       ├── HoldExpirySweeper.java
        │       ├── OutboxRelayScheduler.java
        │       ├── DatabaseHousekeepingScheduler.java
        │       └── PaymentAndLedgerReconciliationScheduler.java
        ├── repository/
        │   └── custom/                     # Custom Repository Implementations (tránh SQL inline trong Service)
        ├── mongo/                          # config, document, repository, store & PostgresToMongoMigrator
        ├── i18n/                           # DatabaseMessageSource, Messages, DynamicTranslationService (VI <-> EN)
        ├── entity/ & dto/ & record/
        └── exception/                      # GlobalExceptionHandler (chuẩn hóa HTTP 409/4xx/5xx đa ngôn ngữ)
```

---

## 4. Cơ Chế An Toàn Giao Dịch, Đa Ngôn Ngữ & Tự Động Đối Soát

1. **Chống tranh chấp đồng thời & Conflict Detection (`409 Conflict`):**
   - Khóa sân vật lý bằng `FOR UPDATE SKIP LOCKED` kết hợp GiST exclusion constraint trên `unit_time_locks`, `@Version` optimistic locking và `consumed_tokens` chống dùng lại `PriceLockToken`.
   - `GlobalExceptionHandler` chuẩn hóa `OptimisticLockingFailureException` (`OPTIMISTIC_LOCK`), `PessimisticLockingFailureException` (`LOCK_CONTENTION`) và `DataIntegrityViolationException` (`DATA_CONFLICT`) thành HTTP `409 Conflict` theo locale `VI`/`EN`.
2. **Hold Grace Window & Automatic Reconciliation:**
   - Khi callback/IPN thanh toán tới trễ sau lúc hold hết hạn, `BookingOrchestratorService` kiểm tra cửa sổ gia hạn `pricing.hold.regrant-grace-minutes` (mặc định `15` phút); nếu quá ngưỡng hoặc có slot không thể cấp lại (kèm rollback các slot đã cộng trước đó và xoá lock mồ côi), giao dịch được đưa sang `REVIEW_REQUIRED` thay vì ghi nhận sai.
   - `PaymentAndLedgerReconciliationScheduler` tự động truy vấn `QueryDR` định kỳ cho các giao dịch VNPAY treo `PENDING`, chạy kiểm tra cân đối sổ cái kép & tồn đọng `REVIEW_REQUIRED` hàng ngày (`Asia/Ho_Chi_Minh`) và gửi `UserNotification` cảnh báo (`RECONCILIATION_ALERT`) tới `ACCOUNTANT`/`ADMIN`.
3. **Dọn dẹp quy mô DB (`V46`) & Outbox Relay:**
   - `V46__db_scale_indexes_and_cleanup.sql` bổ sung partial/composite index phục vụ quét tồn kho, outbox và đối soát; `DatabaseHousekeepingScheduler` định kỳ dọn token, idempotency key, outbox đã phát và thử thách OTP quá hạn theo batch.
4. **Đa ngôn ngữ `VI ↔ EN` & Thông báo theo tài khoản:**
   - `DynamicTranslationService` hỗ trợ chuyển ngữ động nội dung tạo mới giữa tiếng Việt và tiếng Anh (kèm cache Redis & JSONB localized fields).
   - `UserNotificationService` chỉ phát thông báo riêng theo tài khoản đã đăng nhập (khách chưa đăng nhập không nhận thông báo cá nhân từ tài khoản khác).

---

## 5. Hướng Dẫn Khởi Chạy & Kiểm Thử

### 5.1. Khởi động hạ tầng Docker (PostgreSQL 16, Redis 7, Elasticsearch 8)

```bash
cp .env.example .env
docker compose up -d
```

*(PostgreSQL mặc định ánh xạ cổng `5434`, Redis cổng `6380`, Elasticsearch cổng `9200`. Có thể chạy không cần Elasticsearch bằng `ELASTICSEARCH_ENABLED=false`.)*

### 5.2. Chạy Kiểm Thử

- **Chạy bộ unit test (không cần Docker/PostgreSQL):**

```bash
mvn test -Dtest=ConflictAndReconciliationTest,VnPayPaymentServiceTest,PaymentWorkflowValidationTest,HoldExpirySweeperAndHousekeepingTest,I18nMessagesAndErrorsTest,DynamicTranslationServiceTest,CheckInPinSecurityTest,AccountCenterServiceTest,PriceLockTokenServiceTest,PricingFormulaBoundaryTest,UtilsAndValidatorsUnitTest
```

- **Chạy toàn bộ kiểm thử (bao gồm `@SpringBootTest` & Testcontainers khi đã bật Docker/PostgreSQL):**

```bash
mvn clean test
```

*(Nếu dùng Docker Desktop mới trên macOS với Testcontainers, có thể cần `DOCKER_API_VERSION=1.44 mvn clean test`.)*

### 5.3. Khởi chạy các thành phần ứng dụng

```bash
# 1. Backend Spring Boot (mặc định http://localhost:8080)
mvn spring-boot:run

# 2. Web Frontend (Vite dev server)
cd frontend && npm ci && npm run dev

# 3. Mobile App (Expo - tùy chọn)
cd mobile && npm ci && npm start

# 4. Realtime Chat Socket.IO (tùy chọn)
cd realtime && npm ci && node chat-socket-server.mjs
```

Truy cập Swagger UI tại:
- Public: [https://swagger.arenapulse.online](https://swagger.arenapulse.online)
- Local: [http://localhost:8080/swagger-ui.html](http://localhost:8080/swagger-ui.html)

---

## 6. Các Nhóm Endpoint & Luồng Thanh Toán QR Checkout

### Nhóm API chính

| Nhóm | Tiền tố / Endpoint tiêu biểu | Vai trò / Mục đích |
| :--- | :--- | :--- |
| **Auth & Account** | `/api/v1/auth/**`, `/api/v1/account/**` | Đăng nhập, xác thực OTP email checkout, KYC cá nhân, thông báo tài khoản |
| **Public & Pricing** | `/api/v1/public/**`, `/api/v1/pricing/quote` | Tìm kiếm sân, xếp hạng, bài viết, xem giá & cấp `PriceLockToken` HMAC-SHA256 |
| **Customer Bookings** | `/api/v1/bookings/hold`, `/api/v1/bookings/{id}/**`, `/api/v1/bookings/{id}/payment-status` | Giữ chỗ ACID, thanh toán đặt cọc/toàn phần/tại sân, hủy đơn, lấy vé QR |
| **Payments & Webhook** | `/api/v1/payments/vnpay/**`, `/api/v1/payments/momo/**`, `/api/v1/payments/vietqr/**` | Tạo URL/QR cổng thanh toán, nhận IPN/callback ký số & đối soát |
| **Lessor / Staff / Ops** | `/api/v1/lessor/**`, `/api/v1/staff/**`, `/api/v1/accountant/**`, `/api/v1/admin/**` | Vận hành cụm sân, check-in QR/PIN & thu tiền tại quầy, sổ cái kép, duyệt chi & KYC |
| **Simulation** | `/api/v1/simulations/run` | Giả lập nhu cầu đặt sân & hiệu quả định giá động |

### Thanh toán bằng QR trên checkout

1. Tạo lượt giữ sân, chọn đặt cọc hoặc trả đủ tiền sân (hoặc trả tại sân nếu chính sách cho phép), chọn VietQR hoặc MoMo, nhập thông tin nhận vé rồi chọn **Tạo mã QR**.
2. Backend yêu cầu mã theo đơn từ cổng đã chọn. Checkout hiển thị QR, số tiền và thời hạn giữ sân; tải lại trang vẫn lấy lại được QR của giao dịch còn chờ.
3. Khách xác nhận trong ứng dụng ngân hàng hoặc MoMo. Checkout chỉ đọc trạng thái; backend chỉ cấp vé sau callback/IPN hợp lệ, khớp giao dịch, số tiền và điều kiện đơn đặt.
4. Nếu lượt giữ hết hạn quá grace window và sân không còn, hoặc phát sinh thanh toán trùng/lệch, giao dịch có bằng chứng thu tiền được lưu vào trạng thái `REVIEW_REQUIRED` để đối soát kế toán.
5. Đơn không yêu cầu cọc có trạng thái xác nhận đặt sân với số đã thu online bằng `0`; khi check-in tại sân, `STAFF` xác nhận đúng số tiền đã thu và hệ thống lưu biên nhận cùng nhân viên thực hiện.

Để thử MoMo sandbox mà không phát sinh tiền thật, dùng `MOMO_ENDPOINT=https://test-payment.momo.vn/v2/gateway/api/create`, các biến `MOMO_PARTNER_CODE`, `MOMO_ACCESS_KEY`, `MOMO_SECRET_KEY` do MoMo cấp và ứng dụng **MoMo Test**. Đặt `MOMO_IPN_URL` trỏ tới `/api/v1/payments/momo/ipn`.

- [Phân biệt Return URL và IPN của VNPay](https://sandbox.vnpayment.vn/apis/docs/faqs/)
- [QR tích hợp trên checkout MoMo](https://developers.momo.vn/v3/vi/docs/payment/api/wallet/onetime/)
- [Tài khoản và ứng dụng MoMo Test](https://developers.momo.vn/v3/vi/docs/payment/onboarding/test-instructions/)
- [Thông báo thanh toán của MoMo](https://developers.momo.vn/v3/vi/docs/payment/api/result-handling/notification/)

### Kiểm tra các phương thức khác

| Phương thức | Luồng hiện tại |
| :--- | :--- |
| **VNPay QR, thẻ nội địa, thẻ quốc tế** | Tạo URL cổng bằng `VNPAYQR`, `VNBANK`, `INTCARD`. Chỉ xác nhận thu tiền qua IPN hợp lệ hoặc tác vụ `QueryDR` tự động đối với giao dịch treo `PENDING`. |
| **VietQR chuyển khoản trực tiếp** | VietQR.vn sinh mã động theo đơn và gửi callback biến động số dư đã xác thực. Giao dịch lệch số tiền hoặc sai nội dung chuyển sang `REVIEW_REQUIRED`. |
| **Thanh toán tại sân** | Hệ thống xác nhận lịch với số thu online bằng `0`; hiển thị đầy đủ giá thuê đã khóa. Khi check-in, `STAFF` bắt buộc xác nhận thu đủ phần còn thiếu theo biên nhận. |
| **Hủy đơn có tiền đã xác minh** | Tính khoản hoàn theo chính sách. Với VNPay, API hoàn của kế toán đối khớp và xác minh kết quả từ cổng trước khi chuyển sang đã hoàn. |

Phản hồi VNPay đang xử lý, mất kết nối hoặc thiếu chữ ký hợp lệ vẫn ở trạng thái chờ đối soát. `PaymentAndLedgerReconciliationScheduler` đã hỗ trợ tự động truy vấn `QueryDR` cho giao dịch VNPAY treo `PENDING` và rà soát cân đối sổ cái hàng ngày; tác vụ tự động đối soát trạng thái hoàn tiền VNPay và hoàn tiền tự động qua MoMo chưa được tích hợp. Báo cáo **Hoàn tiền đã xác minh** chỉ tính các bút toán có bằng chứng hoàn hợp lệ.

- [Mã phương thức và xác thực IPN VNPay](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html)
- [Chữ ký và trạng thái QueryDR, hoàn tiền VNPay](https://sandbox.vnpayment.vn/apis/docs/truy-van-hoan-tien/querydr%26refund.html)

---

## 7. Thử VietQR trên checkout

### Phương án 1. Thử tự động với PostgreSQL và Redis

Chạy từ thư mục gốc. Bộ kiểm thử dùng máy chủ VietQR mô phỏng trên loopback và xác minh callback qua HTTP, không cần merchant hoặc tài khoản ngân hàng thật.

```sh
docker compose up -d postgres redis
ELASTICSEARCH_ENABLED=false mvn -Dtest=V3MarketplaceIntegrationTest test
```

### Phương án 2. Tự thao tác trên web với VietQR mô phỏng

Dùng cơ sở dữ liệu thử riêng, mở ba cửa sổ Terminal từ thư mục gốc.

**Terminal 1** mở cổng mô phỏng bằng Node.js 18+:

```sh
node src/test/fixtures/vietqr-sandbox.mjs
```

**Terminal 2** mở backend với tài khoản và khóa giả lập:

```sh
VIETQR_ENABLED=true \
VIETQR_MODE=SANDBOX \
VIETQR_SANDBOX_BASE_URL=http://127.0.0.1:18121 \
VIETQR_MERCHANT_USERNAME=fixture-merchant \
VIETQR_MERCHANT_PASSWORD=fixture-secret \
VIETQR_CALLBACK_USERNAME=fixture-callback \
VIETQR_CALLBACK_PASSWORD=fixture-callback-password \
VIETQR_CALLBACK_SECRET=fixture-vietqr-signing-secret-local-only \
VIETQR_BANK_CODE=MB VIETQR_BANK_ACCOUNT=10000001 \
VIETQR_ACCOUNT_NAME='ARENA TEST' \
ELASTICSEARCH_ENABLED=false mvn spring-boot:run
```

**Terminal 3** mở frontend:

```sh
cd frontend
npm ci
VITE_API_TARGET=http://127.0.0.1:8080 npm run dev
```

Đăng nhập, giữ sân, chọn **Chuyển khoản VietQR**, nhập thông tin nhận vé và bấm **Tạo mã QR**. Sao chép **Mã giao dịch** trên checkout vào `orderId`:

```sh
curl -sS http://127.0.0.1:18121/simulate \
  -H 'Content-Type: application/json' \
  -d '{"orderId":"AP_MA_TREN_CHECKOUT","eventId":"vietqr-test-01","case":"exact"}'
```

| Kiểm thử | Thao tác | Kết quả mong đợi |
| :--- | :--- | :--- |
| Chưa có tiền | Tạo mã, tải lại trang | Vẫn hiện QR và trạng thái chờ. Vé chưa phát hành. |
| Đúng tiền | Gửi `exact` | Ghi nhận tiền cọc hoặc toàn bộ tiền sân và cấp vé. |
| Gửi lặp | Gửi lại cùng `orderId` và `eventId` | Cùng mã tiếp nhận. Chỉ một bút toán và một vé cho đơn. |
| Thiếu, dư, sai nội dung | Dùng `short`, `over` hoặc `wrong-content` với `eventId` mới | Vào danh sách đối soát (`REVIEW_REQUIRED`). Khoản sai không xác nhận đơn. |
| Tiền đến lần nữa | Sau khi đã xác nhận, gửi `exact` với `eventId` mới | Giữ nguyên biên lai và vé, đưa khoản chuyển thêm vào đối soát. |
| Token sai hoặc giao dịch đi | Dùng `bad-token` hoặc `outgoing` | Token sai bị từ chối. Giao dịch ghi nợ không xác nhận đơn. |

#### Thử thanh toán phần còn lại

Sau khi callback xác nhận tiền cọc, khách chọn **Thanh toán phần còn lại** trên checkout hoặc mở đơn trong **Lịch sử Thanh toán & Vé QR**. Backend tính số tiền còn thiếu và tạo mã VietQR mới gửi đến tài khoản nhận đã đăng ký trong cấu hình `VIETQR_BANK_CODE`, `VIETQR_BANK_ACCOUNT` và `VIETQR_ACCOUNT_NAME`. Với bộ mô phỏng local, dùng lại lệnh `/simulate` ở trên với **Mã giao dịch của mã QR mới** và một `eventId` mới. Đơn chỉ hiển thị đã trả đủ sau callback hợp lệ; soát vé nhận sân tại quầy vẫn là bước riêng.

### Phương án 3. Thử qua sandbox VietQR.vn

1. Dùng thông tin merchant sandbox do VietQR.vn cấp, điền tài khoản nhận test và thông tin `VIETQR_CALLBACK_*` riêng theo `.env.example`. Đặt `VIETQR_MODE=SANDBOX`, `VIETQR_ENABLED=true` và `VIETQR_SANDBOX_BASE_URL=https://dev.vietqr.org`.
2. Cấu hình hai URL HTTPS công khai cho VietQR (ArenaPulse cấp token qua Basic Auth `VIETQR_CALLBACK_USERNAME` / `VIETQR_CALLBACK_PASSWORD`, callback gửi Bearer Auth):

   | Chức năng | Đường dẫn sau tên miền backend |
   | :--- | :--- |
   | Cấp token cho VietQR | `/api/v1/payments/vietqr/api/token_generate` |
   | Nhận thông báo giao dịch | `/api/v1/payments/vietqr/bank/api/transaction-sync` |

3. Tạo một QR động từ checkout. Dùng **Test Callback** của VietQR với `bankCode`, `bankAccount`, `amount`, `content` trả về từ giao dịch tạo mã và `transType=C`, sau đó kiểm tra trạng thái đơn và vé trên checkout.
4. Đăng nhập bằng tài khoản `ADMIN` hoặc `ACCOUNTANT` vào phần **Sổ cái & Đối soát** để xử lý giao dịch lệch (lưu ghi chú, người xử lý và thời gian; không tự phát hành vé hay chuyển tiền).

- [Sinh mã VietQR động](https://api.vietqr.vn/vi/api-vietqr-callback/goi-api-generate-vietqr-code)
- [API Test Callback](https://api.vietqr.vn/vi/api-vietqr-callback/goi-api-test-callback)
- [API nhận giao dịch VietQR](https://api.vietqr.vn/vi/api-vietqr-callback/api-transaction-sync)
