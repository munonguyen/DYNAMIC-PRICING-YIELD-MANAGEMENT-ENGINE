# ArenaPulse — hiện trạng hệ thống và ghi nhớ thanh toán

> **Production 02/12/2026, verified 16:48 UTC+7:** Web S3/CloudFront and the complete tested backend JAR are now deployed with schema V54. Read [the release report](deployment-web-2026-12-02.md) and section 27 before historical not-deployed notes. SMTP/SMS delivery remains unconfigured; payOS is configured but real collection/settlement is unverified.


> **Cập nhật nghiệp vụ mới nhất, 02/12/2026:** đọc mục 25 trước mục 23/24. Source mới dùng OTP SMS ở checkout, miễn OTP khi cả email và SĐT hồ sơ đã xác thực và đúng số nhận sân; email xác thực độc lập ở hồ sơ. Chưa phát hành thay đổi này.


> Frontend production được xác minh lúc **21:42 ngày 30/11/2026 (UTC+7)** tại mục 21. Thay đổi source mới nhất là **email bắt buộc xác thực trước khi đặt sân** ở mục 23; thay đổi này chưa phát hành. Phần trả trực tiếp hiển thị đủ giá thuê ở mục 20 vẫn được giữ. Backend/Flyway, OTP và gateway tham chiếu [biên bản backend trước](deployment-2026-11-30.md), không suy ra trạng thái live từ source local.

Ngày rà soát: **30/11/2026, giờ Việt Nam (UTC+7)**. Tài liệu tiếp nối yêu cầu đọc lại hệ thống và ghi nhớ 5 sơ đồ thanh toán của chủ dự án. Đây là mốc quan sát; cần đọc code và kiểm tra cấu hình mới khi tiếp tục triển khai.

Nghiên cứu tiếp theo: [chọn bên nhận tiền QR, thu hộ và quyết toán](payment-fund-flow-research-2026-11-30.md). Các từ “ký quỹ”/“Escrow” ở phần hiện trạng bên dưới mô tả code và chính sách sản phẩm; chưa xác minh hợp đồng dịch vụ ký quỹ/thu hộ production. Việc tạo QR hệ thống không tự xác lập cơ chế giữ tiền về pháp lý hoặc ngân hàng.

## 1. Đúng dự án và phạm vi xác minh

- Repo: `munonguyen/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE`, nhánh `main`, commit lúc bắt đầu: `a288237` — `feat(checkout): require escrow rules acknowledgment and clarify escrow QR text`.
- Đường dẫn trên máy: `/Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE`.
- Website: [arenapulse.online](https://arenapulse.online).
- Workspace cuộc hội thoại ban đầu trỏ tới repo **CCADRO**. Repo đó là dự án logistics riêng; tiếp tục ArenaPulse tại repo ở trên.
- Đã đọc source backend, frontend checkout, migration đến V44, tài liệu nghiệp vụ, các kiểm thử thanh toán; đọc API công khai và cấu hình CloudFront/S3/EC2 bằng quyền chỉ đọc.
- Không đăng nhập tài khoản người dùng trên website, không tạo đơn hoặc giao dịch trên môi trường công khai, không thay đổi hạ tầng trong lần rà soát này.
- Hash frontend khớp là bằng chứng về bản build frontend. Chưa kiểm tra checksum JAR backend hoặc `flyway_schema_history` của database trên EC2; không suy ra toàn bộ backend đang chạy đúng commit chỉ từ frontend.

## 2. Hạ tầng đang triển khai đã xác minh

| Thành phần | Kết quả quan sát |
| --- | --- |
| Domain | `arenapulse.online`, `www.arenapulse.online` |
| CloudFront | Distribution `E1CBOJA74ST4DL`, `d2ql3voza0bvt.cloudfront.net`, `Deployed`, enabled |
| Frontend origin | S3 bucket `arenapulse-online-fe-592229131176`, vùng `ap-southeast-1`, OAC `E1OXPADHJ7ZXJ9` |
| Default behavior | S3, root `index.html`, chuyển HTTP của khách sang HTTPS, CloudFront Function `arenapulse-spa-rewrite` tại viewer-request |
| API behavior | `/api/*` → origin `ec2-backend`, cho GET/HEAD/OPTIONS/POST/PUT/PATCH/DELETE, cache policy `4135ea2d-6df8-44a3-9df3-4b5a84be39ad` |
| Realtime behavior | `/socket.io/*` → cùng EC2 backend, cùng cache policy với API |
| EC2 | `i-0f7bf841e79281a1a`, tên `arenapulse-backend`, `t3.small`, trạng thái running tại thời điểm kiểm tra |
| Backend origin | `ec2-13-229-109-188.ap-southeast-1.compute.amazonaws.com`, CloudFront kết nối origin bằng HTTP cổng 80; phản hồi API qua nginx 1.24.0 Ubuntu |
| HTTPS của khách | CloudFront dùng ACM tại `us-east-1`, minimum TLS `TLSv1.2_2021` |
| `index.html` trên S3 | Sửa lần cuối **17:36:03 ngày 30/11/2026 giờ Việt Nam**, 1.348 byte, `Cache-Control: no-cache, no-store, must-revalidate` |
| Build frontend | `/assets/index-BAObFies.js`, CSS `/assets/index-xAtfVheW.css`, checkout chunk `/assets/CheckoutPage-BQRuEfKA.js` |

SHA-256 JavaScript tải từ website **trùng** với `frontend/dist/assets/index-BAObFies.js` trên máy:

```text
df00a2d08a461bdf8393f6f2cf069fc13d942f2654baf86f7f5e11fe4b7191b0
```

Các kiểm tra HTTP công khai:

- `GET /` → 200, HTML ArenaPulse, `server: AmazonS3`, phân phối qua CloudFront.
- [GET /api/v1/search/courts](https://arenapulse.online/api/v1/search/courts) → 200 JSON, `dataSource=POSTGRESQL_DB`, 5 kết quả cụm sân. Điều này xác nhận API thật đang phục vụ dữ liệu, không chỉ có trang tĩnh S3.
- [GET /api/v1/payments/providers](https://arenapulse.online/api/v1/payments/providers) → `["VIETQR_NAPAS","MOMO_WALLET"]`. Đây là danh sách cấu hình chung; từng tenant có thể lọc thêm. Chưa xác minh SANDBOX/LIVE hoặc khả năng thu tiền thật của hai merchant.
- VNPAY có source tích hợp nhưng **không xuất hiện trong danh sách provider chung** lúc kiểm tra.
- `/v3/api-docs` và `/actuator/health` tại domain công khai trả HTML SPA, không phải tài liệu OpenAPI hoặc health JSON. Không dùng HTTP 200 ở các đường dẫn đó để kết luận backend khỏe. `/api/v3/api-docs` trả 404; `/swagger-ui/index.html` trả 403.

S3 ở đây chứa bản frontend. Code hiện tại lưu media/KYC vào filesystem backend theo `MEDIA_STORAGE_DIR` và `KYC_STORAGE_DIR`; chưa thấy adapter upload S3 cho hai loại dữ liệu đó trong source đã đọc.

## 3. Kiến trúc ứng dụng theo source hiện tại

| Phần | Công nghệ và trách nhiệm |
| --- | --- |
| Backend chính | Java 17, Spring Boot 3.3.5, N-Tier monolith: controller → service → repository, JPA/JDBC, Flyway, MapStruct |
| Web | React 19, TypeScript, Vite 6, Tailwind 4, i18next, Framer Motion; phân vai dưới `frontend/src/web/roles/` |
| Mobile | Ứng dụng Expo 52 / React Native 0.76, React 18.3 trong `mobile/`; ngoài ra web có layout responsive riêng trong `frontend/src/mobile/` |
| Dữ liệu nghiệp vụ | PostgreSQL: cơ sở, cụm sân, sân vật lý, ca, tồn kho, báo giá, booking/reservation, payment, sổ cái, KYC, quyền, thông báo |
| Cache/phiên | Redis cho session; adapter có fallback bộ nhớ trong một instance. Caffeine được cấu hình cho cache giá/quy tắc |
| Search/analytics | Elasticsearch có cờ bật/tắt và đồng bộ; API công khai đang báo nguồn tra cứu PostgreSQL |
| Realtime | Node.js Socket.IO trong `realtime/chat-socket-server.mjs`, bridge đến backend để xác minh phiên/quyền |
| Lưu trữ tùy chọn | Có MongoDB adapter cho chat, thông báo, announcement và audit cùng bộ chuyển từ PostgreSQL; chưa xác minh cờ này đang bật trên server |
| Tác vụ nền | Quét hold hết hạn, outbox giá/email, nhắc đơn trực tiếp thiếu biên nhận, lập yêu cầu chi thứ Hai |

Vai trò: USER (thuê sân), MANAGER (chủ/quản lý cơ sở), STAFF (vận hành/check-in đúng cơ sở), ACCOUNTANT (sổ cái/đối soát/chi), ADMIN (quản trị toàn sàn), MODERATOR (kiểm duyệt). URL chủ sân dùng `/portal/lessor`; code quyền chủ sân dùng `MANAGER`.

Auth dùng Bearer token ngẫu nhiên tra cứu phiên qua `SessionStorePort`, `SessionAuthenticationFilter`, `AuthContext`, `RbacGuard`. Không đồng nhất session token này với price-lock token hoặc QR ticket token có chữ ký.

Các nhóm dữ liệu cần phân biệt:

- `tenants` → `resource_groups` → `units`: cơ sở, cụm sân, sân vật lý.
- `time_slots`, `slot_inventory`, `unit_time_locks`: ca và sức chứa; chống trùng sân theo khoảng thời gian.
- `slot_price_current`, `slot_price_history`, `yield_*`, `consumed_tokens`, `idempotency_keys`: định giá, token đã dùng, chống ghi trùng.
- `bookings`: đơn thương mại, liên hệ, VAT; `reservations`: lịch thuê/sân và snapshot nghiệp vụ.
- `payments`, `vnpay_transactions`, `vietqr_bank_transfers`: lần thanh toán và bằng chứng gateway.
- `check_ins`, `counter_rental_receipts`: nhận sân và thực thu tại quầy.
- `ledger_journals`, `ledger_entries`, `partner_payout_requests`, `partner_settlements`: sổ cái và chi trả.
- V44 bổ sung `rental_settlement_disputes`, `commission_debt_transfers`, `direct_booking_followups`, view `partner_settlement_balances` và biên nhận tại quầy.

README còn một số mô tả cấu trúc/bộ test từ giai đoạn cũ. `docs/role-service-audit.md` là kết quả lịch sử ngày 27/11, không phải danh sách thiếu chức năng cập nhật sau V43/V44.

## 4. Năm sơ đồ nghiệp vụ do chủ dự án cung cấp

Đã giữ nguyên các PNG, không vẽ lại hoặc chỉnh sửa:

1. [Đặt sân và chọn chính sách thanh toán](assets/payment-workflow/01-booking-payment-policy.png).
2. [Xác nhận giao dịch online và chống cộng tiền lặp](assets/payment-workflow/02-online-payment-confirmation.png).
3. [Nhận sân, thanh toán số dư và biên nhận tại quầy](assets/payment-workflow/03-checkin-counter-receipt.png).
4. [Ví, khiếu nại 24 giờ và giải ngân](assets/payment-workflow/04-wallet-dispute-payout.png).
5. [Hoa hồng, cấn trừ và tất toán nợ phí](assets/payment-workflow/05-commission-debt.png).

Tài liệu nghiệp vụ có Mermaid tương ứng: [rental-payment-workflow.md](rental-payment-workflow.md).

## 5. Những nguyên tắc phải giữ khi triển khai tiếp

1. **Xác nhận lịch, tiền đã thu, tiền đã chi cho chủ sân là ba sự kiện riêng.** Vé cho đơn không cọc không có nghĩa sàn đã thu tiền.
2. Hiện QR, quét QR, bấm thanh toán hoặc quay về checkout không làm tăng số đã thu. Gateway callback hợp lệ mới cung cấp bằng chứng để ghi tiền online.
3. Tiền online khách trả đi vào **tài khoản ký quỹ của nền tảng**. Tài khoản ngân hàng đã KYC của chủ sân phục vụ giải ngân sau đó; source VietQR hiện cố định `transferMode=PLATFORM_ESCROW`.
4. Lúc giữ sân, lưu giá thuê, tiền cọc, `rentalCommissionPct`, `forfeitCommissionPct`, chính sách hủy và `balancePaymentMode`. Thay đổi cấu hình sau này không được tự áp lên lịch sử đơn mới đã có snapshot.
5. Chống cộng tiền/ghi sổ/nhận sân/chi trả lặp; callback lặp phải đọc lại kết quả đã ghi.
6. Giao dịch có tiền nhưng sai số tiền, tài khoản, nội dung, đơn không còn phù hợp hoặc chuyển thêm phải đối soát. Không tự báo hoàn tiền thành công.
7. Đơn mới tính hoa hồng ca thuê trên **giá thuê đã khóa**, kể cả khi khách trả toàn bộ tại quầy. Đơn cũ thiếu snapshot có nhánh tính tương thích riêng.
8. Số tiền thu tại quầy có biên nhận và nhân viên thực hiện; không tính thành khoản online mà sàn đang nắm giữ.
9. Khoản phải trả chủ sân có thể còn giữ trong 24 giờ hoặc vì khiếu nại. Tạo yêu cầu chi chỉ dành riêng số tiền, chưa phải chuyển tiền ngân hàng.

## 6. Từ báo giá đến giữ sân

`PricingEngineService` tính giá bằng `BigDecimal`, áp hệ số thời gian/ma trận lấp đầy và lead time/ngữ cảnh, làm tròn, chặn theo min/max. Hỗ trợ nhiều ca liên tiếp và hạn đặt trước.

`BookingOrchestratorService.holdSlot()`:

- Kiểm tra price-lock token HMAC, user/group/slot/duration, replay và hạn hiệu lực; thời hạn token mặc định 10 phút.
- Dùng advisory lock cho khóa idempotency; cùng khóa với payload khác bị từ chối.
- Chọn đúng sân hoặc sân trống bằng cơ chế khóa DB; giữ xuyên toàn bộ khoảng thuê, cập nhật tồn kho từng ca.
- Tạo booking/reservation, khóa vật lý, snapshot giá/chính sách và consumed token trong transaction.
- Hold mặc định 600 giây hoặc cấu hình riêng của cụm sân. Worker quét quá hạn mặc định mỗi 15 giây.

| `balancePaymentMode` | Hành vi cần nhớ |
| --- | --- |
| `AT_VENUE` | Còn tiền được thu tại quầy khi check-in; cọc vẫn phụ thuộc cấu hình riêng |
| `ONLINE_OPTIONAL` | Có thể trả số dư online hoặc thu tại quầy |
| `ONLINE_REQUIRED` | Có thể đặt cọc; phải trả đủ online trước check-in |
| `FULL_PREPAY` | Phải trả 100% online ngay lúc đặt; backend từ chối chỉ trả cọc |
| `DIRECT_OPTIONAL` | Hold trước, khách chủ động chọn online hoặc xác nhận trả tại sân nếu đủ điều kiện |

Luồng `confirmPayAtVenue()` kiểm tra chủ đơn, hold/ca còn hạn, snapshot `DIRECT_OPTIONAL`, chưa từng tạo payment/VNPAY attempt. Khách chỉ có một lịch trực tiếp đang hoạt động. Ngân hàng nhận của cơ sở phải được xác minh. Exposure gồm nợ phí và phí dự kiến của đơn không cọc đã xác nhận, giới hạn 500.000đ, gom cơ sở theo mã số thuế nếu có.

Bản source/deployment được quan sát ban đầu có nhánh cọc 0 xác nhận ngay trong `holdSlot()`. Bản local ở mục 16 đã thay bằng giữ `HELD` đến khi kiểm tra liên hệ và chốt đơn, để không cấp vé trước xác thực. Thay đổi này chưa deploy.

## 7. Thanh toán online, callback và trạng thái

Source chính: `CheckoutPaymentService`, `BookingOrchestratorService`, `VietQrTransferService`, `VietQrBalanceService`, `MoMoPaymentGatewayService`, `VnPayPaymentService`.

- Provider khả dụng là giao giữa cấu hình gateway hệ thống và danh sách tenant chấp nhận.
- Payment đầu tiên phải khớp tiền cọc hoặc toàn bộ giá thuê; `FULL_PREPAY` còn chặn trả thiếu.
- Tạo payment attempt `PENDING` với provider/reference riêng trước khi gọi gateway; lưu QR/URL để tải lại checkout.
- Payment và callback khóa reservation để xử lý cạnh tranh. `provider + provider_ref` có unique constraint.
- Khi thành công hợp lệ: đánh dấu payment `SUCCESS`, ghi `gatewayVerifiedAt`, ghi sổ ký quỹ, xác nhận lịch/cấp thông tin vé và xếp email.
- Hold hết hạn: chỉ có thể cấp lại khi ca chưa bắt đầu và sân vẫn trống. Không cấp lại được thì payment vào `REVIEW_REQUIRED`.
- Frontend lấy lại `/payment-status`, lịch sử và ticket từ backend; không quyết định đã thu từ trạng thái localStorage.

| Gateway | Xác nhận và đối soát |
| --- | --- |
| VietQR | Basic Auth để cấp Bearer callback token; nhận biến động qua `transaction-sync`. Đối chiếu mode, account/virtual account, content, amount, hướng ghi có, order và giao dịch đã đăng ký. Gửi trùng cùng thông tin trả lại UUID đã tiếp nhận; sai khác/trả thêm đưa vào review |
| MoMo | IPN xác thực HMAC-SHA256, order/request và transaction ID; kết quả trung gian không xác nhận thành công |
| VNPAY | URL/return/IPN có kiểm tra HMAC-SHA512 và merchant/amount/reference. Return chỉ đọc kết quả đã có; IPN mới xử lý kết quả thu. Có QueryDR và refund phía kế toán |

Trạng thái reservation: `HELD`, `CONFIRMED`, `EXPIRED`, `CANCELLED`, `COMPLETED`, `NO_SHOW`. `COMPLETED` hiện được đặt ngay khi check-in, không phải worker chờ hết giờ chơi.

Trạng thái API payment: `NOT_STARTED`, `PENDING`, `FAILED`, `VERIFIED`, `NO_DEPOSIT`, `EXPIRED`, `CANCELLED`, `UNVERIFIED`, `REVIEW_REQUIRED`, `REFUND_PENDING`, `REFUNDED`. Trạng thái API này khác trạng thái raw của dòng `payments`.

## 8. Trả số dư và nhận sân

- QR số dư mặc định 10 phút, không vượt `slotStart + noshowGraceMinutes` (mặc định 15 phút). Backend tự tính khoản còn thiếu.
- Có luồng số dư cho VietQR, MoMo và VNPAY; provider vẫn phải được tenant chấp nhận.
- Tái sử dụng attempt còn phù hợp; xử lý attempt hết hạn/đổi provider theo code, giữ trường hợp cần đối soát.
- Check-in qua QR/PIN/manual phải đúng quyền cơ sở, vé còn hiệu lực/chưa dùng và thỏa kiểm tra danh tính tương ứng.
- Có attempt trả số dư còn hiệu lực thì chặn check-in/thu tại quầy để tránh thu hai lần.
- Với `ONLINE_REQUIRED`/`FULL_PREPAY`, phải hết số dư online rồi mới nhận sân.
- Nếu được thu tại quầy, `counterAmount` phải đúng số còn thiếu. Lưu vào `counter_rental_receipts` cùng nhân viên và thời gian; sau đó ghi check-in, dùng vé một lần và hạch toán ca.

Source: `CheckInService.completeCheckInInternal()`, `TicketPassService`, `PartnerSettlementRepository.recordCounterReceipt()`.

## 9. Hoa hồng và ví chủ sân

Với **đơn có snapshot mới**:

```text
hoa_hong = round_half_up(gia_thue_da_khoa × rentalCommissionPct / 100)
ket_qua_ca = tien_online_san_da_thu − hoa_hong
```

| Giá thuê 300.000đ, phí 10% | Online sàn thu | Tại quầy chủ sân thu | Kết quả ca vào `VENUE_PAYABLE` |
| --- | ---: | ---: | --- |
| Trả đủ online | 300.000đ | 0đ | Có 270.000đ phải trả chủ sân |
| Cọc 90.000đ | 90.000đ | 210.000đ | Có 60.000đ phải trả chủ sân |
| Cọc 15.000đ | 15.000đ | 285.000đ | Nợ 15.000đ phí |
| Toàn bộ tại quầy | 0đ | 300.000đ | Nợ 30.000đ phí |

`FinanceLedgerService.recordRentalCompleted()` dùng snapshot, mặc định rate 10% khi không có quy tắc phù hợp. Bút toán được cân Nợ/Có và có idempotency key theo nghiệp vụ. Tài khoản chính:

- `GATEWAY_CLEARING`: tiền qua gateway và thanh toán ra.
- `PLATFORM_ESCROW_LIABILITY`: nghĩa vụ giữ ký quỹ.
- `PLATFORM_COMMISSION_REVENUE`: doanh thu hoa hồng.
- `VENUE_PAYABLE`: phải trả chủ sân; phía DEBIT có thể biểu thị nợ phí cần cấn trừ.
- `CUSTOMER_REFUND_PAYABLE`: tiền còn phải hoàn khách.

View `partner_settlement_balances` tính riêng `held`, `reserved`, `available`, `debt`, `net`. Không lấy một con số tổng để dùng cho mọi thao tác ví.

Chủ sân còn nợ có thể tạo VietQR qua `CommissionDebtService`. Mã còn phù hợp được dùng lại; chỉ callback ngân hàng khớp account/content/amount/time mới ghi giảm nợ một lần. Tạo QR chưa giảm nợ.

## 10. Giữ tiền, khiếu nại và giải ngân

- Khoản CREDIT phải trả của đơn mới bị giữ nếu còn khiếu nại chưa giải quyết hoặc chưa qua 24 giờ.
- Với ca check-in, mốc giữ là mốc muộn hơn giữa `checked_in_at` và `slot_end`. Đơn hủy/vắng dùng mốc ghi nhận tương ứng.
- Khách mở dispute; kế toán đọc và lưu quyết định/người xử lý/thời gian khi release. Release dispute không tự hoàn tiền hoặc điều chỉnh tiền.
- `DirectBookingFollowups` mỗi 5 phút tìm đơn trả tại sân quá giờ nhưng chưa chốt, gửi yêu cầu xác minh cho khách và quản lý; có đường dispute cho trường hợp này.
- `WeeklyPartnerPayouts` chạy **mỗi giờ tròn 09:00–17:00 thứ Hai, múi giờ `Asia/Ho_Chi_Minh`**. Lập một yêu cầu/tenant/tuần khi có từ 1.000đ khả dụng và ngân hàng hợp lệ. Đây không phải tự động chuyển tiền.
- Chủ sân cũng có thể yêu cầu rút trong số dư khả dụng. Request `PENDING` dành riêng tiền; trigger lưu bank account/code tại thời điểm tạo.
- Kế toán trả lại request thì giải phóng khoản dành riêng và ghi lý do audit.
- Kế toán thực hiện chuyển tiền ngoài hệ thống, rồi `recordPartnerPayout()` ghi mã tham chiếu, tiền chi, đối tác, bank snapshot và journal. Nếu gắn request ID thì phải khớp số tiền, trạng thái chờ và tài khoản.
- Chưa thấy API ngân hàng tự thực hiện/độc lập xác minh giao dịch payout trong source này; mã tham chiếu payout do kế toán cung cấp. Cần phân biệt với callback thu tiền đã được gateway xác thực.

## 11. Hủy, no-show và hoàn tiền

- Chính sách hủy lấy từ snapshot của reservation. Venue/admin hủy có nhánh hoàn toàn bộ cọc; khách hủy tính bậc theo giờ trước ca.
- Phần trả trước vượt tiền cọc được cộng vào khoản hoàn theo code; ghi riêng phần cọc giữ lại và hoa hồng forfeit.
- Tạo khoản `PLATFORM_REFUND` ở `PENDING` và ghi `CUSTOMER_REFUND_PAYABLE`; chưa có bằng chứng hoàn thì chưa là `REFUNDED`.
- VNPAY refund kiểm tra capture đã xác minh, khoản hoàn khớp, lưu claim trước khi gọi gateway. Response không chắc chắn vẫn `REFUND_PENDING`, không gửi trùng tùy tiện. QueryDR là tra cứu; không đồng nhất với tự hoàn thành refund.
- VietQR hoàn còn qua xử lý kế toán; chưa có luồng refund MoMo tự động hoặc worker tự giải quyết mọi refund không chắc chắn.
- No-show sau grace theo quyền staff/manager; thông báo khách về cửa sổ khiếu nại 24 giờ. Có nhánh xử lý số dư online trả trước khi đánh dấu no-show.

## 12. Bản đồ API và điểm sửa code

Tất cả API dưới `/api/v1`:

| Nghiệp vụ | API chính | Điểm đọc/sửa |
| --- | --- | --- |
| Báo giá/giữ sân | `GET /pricing/quote`, `POST /bookings/hold` | `PricingEngineService`, `PriceLockTokenService`, `BookingOrchestratorService` |
| Trả tại sân | `POST /bookings/{id}/confirm-at-venue` | `BookingOrchestratorService.confirmPayAtVenue` |
| Provider/trạng thái | `GET /payments/providers`, `GET /bookings/{id}/payment-status` | `CheckoutPaymentService` |
| Tạo thanh toán | `POST /payments/vietqr/create`, `/payments/momo/create`, `/payments/vnpay/create-payment` | `CustomerPaymentController`, các gateway service |
| VietQR callback | `POST /payments/vietqr/api/token_generate`, `/payments/vietqr/bank/api/transaction-sync` | `PaymentWebhookController`, `VietQrCallbackAuth`, `VietQrTransferService` |
| IPN khác | `/payments/momo/ipn`, `/payments/vnpay/ipn` | `PaymentWebhookController` |
| Số dư | `POST /payments/vietqr/balance/{id}`, `/payments/balance/{id}/momo`, `/payments/balance/{id}/vnpay` | `VietQrBalanceService`, `CustomerBalancePayment.tsx` |
| Vé/lịch sử | `GET /bookings/my-tickets`, `/payments/history` | `CustomerTicketReadService`, `TicketPassService` |
| Nhận sân | `POST /checkins/scan`, `/checkins/verify-pin`, `/checkins/{id}/manual` | `StaffCheckInController`, `CheckInService` |
| Ví/yêu cầu chi | `/tenants/{id}/escrow-wallet`, `/tenants/{id}/payout-requests` | `AccountantRevenueService`, `PartnerSettlementRepository` |
| Tất toán phí | `POST /tenants/{id}/commission-debt/qr` | `CommissionDebtService` |
| Dispute | `/bookings/{id}/settlement-dispute`, `/finance/settlement-disputes`, `/{id}/release` dưới route finance đó | `RentalDisputeService` |
| Đối soát/chi | `/finance/reconciliation`, `/finance/settlements/payout`, `/finance/payout-requests/{id}/reject` | `AccountantFinanceController`, `FinanceLedgerService` |
| Gateway tài chính | `/payments/vietqr/review`, `/payments/vnpay/querydr`, `/payments/vnpay/refund` | Các controller accountant và gateway/refund service |

UI checkout tập trung tại `frontend/src/web/roles/user/components/BookingPipelineAndQrSection.tsx`, `CheckoutPaymentQr.tsx`, `CustomerBalancePayment.tsx`; API/types tại `frontend/src/shared/api/marketplaceApi.ts` và `frontend/src/shared/types/marketplace.ts`.

## 13. Các điểm cần xử lý/xác minh khi triển khai tiếp

Đây là phát hiện từ source, chưa sửa nghiệp vụ trong lần đọc lại này:

1. **VAT/commission chưa cùng công thức.** `AccountantRevenueService.issueVatInvoice()` vẫn tính theo tỷ lệ hiện tại và `depositTotal` (nếu >0), trong khi `recordRentalCompleted()` cho đơn mới dùng `lockedPrice × rentalCommissionPct` đã khóa. Cần thống nhất dữ liệu hóa đơn và báo cáo với journal theo snapshot.
2. **Đồng ý quy tắc escrow hiện là state UI.** Có checkbox/gating trong `BookingPipelineAndQrSection.tsx`, nhưng chưa thấy field/chứng cứ version+timestamp được backend lưu. Nếu cần chứng minh chấp thuận, bổ sung mô hình và kiểm tra backend.
3. **Nhánh miễn cọc tự xác nhận và chọn trực tiếp có điều kiện khác nhau trong bản ban đầu.** Đã thống nhất trong mã local ở mục 16: giữ `HELD`, xác thực liên hệ rồi xác nhận không cọc qua cùng điều kiện trực tiếp. Chưa deploy.
4. **Source có V44 chưa chứng minh database production đã lên V44.** Trước deploy tài chính, kiểm tra version JAR và Flyway trên backend bằng phương thức vận hành được cấp.
5. **Payout/refund còn thao tác vận hành.** Cần UI/chứng từ/đối chiếu ngân hàng và kịch bản hoàn nhiều gateway; không gọi scheduler lập request là chuyển tiền tự động.
6. **Dữ liệu lịch sử thiếu snapshot.** Source cố ý giữ fallback tính hoa hồng và thời gian trưởng thành riêng. Cần kế hoạch migration/đối soát trước khi đổi quy tắc cũ.
7. **Hạ tầng tái triển khai chưa có runbook/IaC trong repo đã đọc.** Lưu lại lệnh build, upload cache headers, invalidation, chạy backend/nginx/realtime và rollback sau khi xác minh trên máy chủ; không tự đoán unit/service name.

## 14. Kiểm thử của lần rà soát

- Đã chạy `mvn -q clean -Dtest=PaymentWorkflowValidationTest,VnPayPaymentServiceTest test`: **11 tests, 0 failures, 0 errors** (5 + 6).
- Lần đầu dùng output build cũ bị Mockito/type lỗi; build sạch chạy lại đạt. Chưa phải bằng chứng một lỗi thanh toán runtime.
- Đã thử chạy `V3MarketplaceIntegrationTest` và `EscrowPaymentRulesAndMultiGatewayBalanceTest` với profile `test`: **19 test báo lỗi khởi tạo ApplicationContext**, nguyên nhân gốc `Could not find a valid Docker environment`. PostgreSQL Testcontainers không khởi tạo được nên chưa chạy được các assertion nghiệp vụ tích hợp. Không tính đây là kết quả đạt hoặc lỗi assertion của luồng thanh toán.
- Đã đọc các case trong `V3MarketplaceIntegrationTest` cho thu tiền/QR/callback lặp/sai tiền/số dư/hoa hồng đủ-cọc nhỏ-tiền mặt/nợ phí/direct booking/weekly payout; source test tồn tại không thay cho kết quả chạy.
- Kiểm tra public deployment chỉ dùng GET và đọc AWS. Không phát sinh thanh toán hoặc chuyển tiền thật.

Lệnh tích hợp cần môi trường cô lập. Profile `test` dùng PostgreSQL Testcontainers; cờ `spring.config.import` dưới đây tránh nạp `.env` dự án:

```sh
mvn -q -Dspring.profiles.active=test \
  -Dspring.config.import=optional:file:/tmp/arenapulse-review-no-env.properties \
  -Dtest=V3MarketplaceIntegrationTest,EscrowPaymentRulesAndMultiGatewayBalanceTest test
```

Khi tiếp tục: đọc file này và 5 sơ đồ, kiểm tra trạng thái git mới, chọn một hạng mục cụ thể ở mục 13, cập nhật test và ghi lại kết quả triển khai. Không cần thiết kế lại luồng thanh toán từ đầu.

## 15. Cập nhật checkout trả tại sân — mã nguồn local ngày 30/11/2026

Theo yêu cầu bổ sung lựa chọn thanh toán trực tiếp, đã đưa **Thanh toán tại sân — 0đ hôm nay** vào mục chọn mức thanh toán cạnh cọc và trả đủ online. Chỉ mở cho `DIRECT_OPTIONAL`; các ca bắt buộc trả online hoặc đơn đã tạo giao dịch online bị chặn. Khi tạo/sửa cụm sân, chủ sân cần chọn chế độ cho phép đặt không cọc. Không tự đổi chính sách của tất cả cơ sở.

- `HoldSlotResponse.balancePaymentMode` trả chính sách đã đóng băng trong lượt giữ để checkout ưu tiên dùng snapshot thay cho cấu hình cụm sân có thể đã thay đổi.
- Cùng một bước kiểm tra tên, số điện thoại, email và VAT được áp dụng cho cả đơn trực tiếp và online. API xác nhận trực tiếp nhận thêm thông tin người nhận sân và xếp hàng email vé trong transaction xác nhận; body rỗng của client cũ vẫn hợp lệ.
- Chọn trực tiếp sẽ ẩn lựa chọn cổng online, hiện toàn bộ tiền sân cần thu tại quầy, điều kiện xác nhận và nội dung hủy không cọc riêng. Backend tiếp tục kiểm tra quyền sở hữu, thời hạn, giao dịch online, lịch trực tiếp khác, tài khoản ngân hàng và hạn mức phí. Lỗi điều kiện được hiển thị để khách chọn lại online.
- Đọc lại trạng thái/vé từ backend sau xác nhận; `NO_DEPOSIT` không được coi là đã thu tiền. Không có `Payment` thu online mới. Biên nhận tại quầy, check-in và tính hoa hồng/công nợ vẫn theo luồng đã có.

Xác minh local:

- `npm run build` trong `frontend`: TypeScript và Vite build thành công; còn cảnh báo kích thước chunk vốn có.
- `PaymentWorkflowValidationTest` 12 tests, `VnPayPaymentServiceTest` 6, `CheckInPinSecurityTest` 2, `QrTicketEmailAndMoMoTest` 4: **24 tests đạt**, không failure/error. Có 7 test mới về xác nhận trực tiếp, lưu liên hệ, retry không lặp phí/email và các nhánh từ chối.
- 9 nhóm kiểm tra UI bằng fixture React tách biệt trên Chrome tạm: xác nhận không thu online, lưu payload liên hệ, chặn trả trước/online bắt buộc/giao dịch đã thử/đang chờ, ưu tiên snapshot, lỗi hạn mức và chuyển lại online, không lệ thuộc cổng online, màn hình 1440px/390px. Không có runtime exception hoặc tràn ngang trên mobile. Không gửi API/giao dịch tới production.
- Chưa chạy lại integration Testcontainers; hạn chế Docker ở mục 14 chưa được giải quyết trong hạng mục này.

**Chưa deploy thay đổi này lên S3 hoặc EC2.** Các bundle/hash/hạ tầng ở mục 2 là quan sát của bản trước thay đổi; build local hiện đã khác. Khi triển khai, cần cập nhật cả backend và frontend; ghi nhận kết quả cùng phiên bản thực tế trước khi coi website đã có lựa chọn mới.

## 16. Xác thực liên hệ tại checkout — mã local ngày 30/11/2026

Đã bổ sung kiểm tra họ tên, số điện thoại quốc tế có chọn quốc gia và email; tự điền hồ sơ và tái sử dụng kênh đã xác thực qua OTP thật. Nếu cần xác thực ngay tại checkout, chỉ cần **một trong email hoặc SMS**, không chuyển qua lại trang hồ sơ. Chứng cứ phải khớp giá trị hiện tại và được backend kiểm tra tại bước tạo thanh toán/xác nhận trực tiếp; cờ frontend hoặc OTP sandbox không đủ điều kiện.

Chi tiết kiến trúc, migration V45, giới hạn OTP, thay đổi client cũ, SMTP/Twilio và ảnh giao diện: [Xác thực liên hệ tại checkout](checkout-contact-verification.md). Quy định ở mục này thay nội dung mục 15 trước đó về API chấp nhận body rỗng và nhánh miễn cọc tự xác nhận. Các dấu verified lịch sử thiếu bằng chứng gửi thật cần được xác thực lại một kênh một lần.

Kết quả cuối: **92 kiểm thử backend qua**, gồm 29 kiểm thử PostgreSQL/HTTP (10 xác thực mới + 19 thanh toán/quyết toán cũ), cùng 19 nhóm UI fixture và build frontend thành công. Đã dùng PostgreSQL 18 cục bộ ở database/cổng/thư mục tạm riêng để khắc phục giới hạn Docker của lần rà soát ban đầu; không đụng DB phát triển/production. Email được kiểm tra bằng SMTP GreenMail cục bộ, SMS được giả lập, không gửi mã hay giao dịch tới bên ngoài. Các lỗi build incremental/class stub lúc đầu được giải quyết bằng build sạch.

**Chưa push/deploy** backend, migration hoặc frontend lên production. Cần cấu hình kênh OTP thật và triển khai backend trước frontend. OTP chứng minh quyền truy cập kênh liên hệ; kiểm tra họ tên là kiểm tra định dạng, không thay thế KYC danh tính.


## 17. USER/STAFF kiểm thử thanh toán và QR — mã local ngày 30/11/2026

Xem [báo cáo acceptance và thống kê tiền](payment-roleplay-acceptance-2026-11-30.md). Đã chạy 5 luồng UI checkout/scanner với backend + PostgreSQL thật trong môi trường tạm và kiểm tra thêm các mức cọc 5%/10% bằng API. Callback ngân hàng và video camera là fixture, không phải tiền/camera vật lý. Kết quả cuối cùng 92 test hồi quy, 11 nhóm acceptance API và 5 luồng UI đạt.

Sửa ràng buộc QR với nonce/tenant hiện hành; chặn đơn legacy bỏ qua biên nhận quầy; trả `lockedPrice`/`paidAtVenue` trong payment status để không làm mất tổng giá sau check-in; modal STAFF hiển thị thành công và dư 0, vẫn từ chối vé dùng lại. Phí tính theo snapshot, biên nhận/check-in/journal không ghi trùng khi scan đồng thời.

Chưa deploy. Khi triển khai cần cập nhật backend và frontend tương ứng, giữ nguyên migration/triển khai V45 của phần liên hệ trước đó. Hợp đồng callback live, tài khoản thu hộ/ký quỹ, camera ngân hàng/điện thoại và SMTP production chưa được bài test này chứng nhận. Không coi số liệu fixture là đối soát tiền thật.


## 18. Đã triển khai frontend/backend ngày 30/11/2026

Xem [biên bản triển khai và manifest](deployment-2026-11-30.md). S3 đã phát hành build mới; CloudFront invalidation hoàn tất. Backend trên EC2 đã thay JAR tương ứng, Flyway từ V39 lên V45; API tìm sân 200 và API contact mới yêu cầu đăng nhập (401). Đã giữ backup DB/JAR/cấu hình và frontend cũ. Smoke test Chrome production desktop/mobile đạt, không thực hiện giao dịch hoặc callback mô phỏng trên production.

Cần cấu hình SMTP hoặc Twilio trước khi người dùng chưa xác minh có thể chốt checkout. Không bật bypass. VietQR/MoMo vẫn sandbox; VNPAY chưa có cấu hình khả dụng. Actuator backend có trạng thái 503 tồn tại trước release, dù API nghiệp vụ vẫn phục vụ 200.

## 19. Đọc lại để tiếp tục triển khai — 21:12 ngày 30/11/2026

### Phạm vi và độ chắc chắn

Đã đọc lại AGENTS, tài liệu hiện trạng, luồng thanh toán, nghiên cứu dòng tiền, xác thực liên hệ, acceptance USER/STAFF, biên bản deploy và manifest bản sửa giá. Đối chiếu trực tiếp các nhánh hold/khóa chính sách, tạo giao dịch, xác nhận tại sân, xác thực liên hệ, payment status, nhận sân, ledger, VAT và lịch yêu cầu chi trong mã nguồn.

Repo đúng vẫn là `/Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE`, nhánh `main`, HEAD `a288237`. Có nhiều thay đổi và file mới chưa commit từ các công việc trước; release dùng worktree đó. Không reset/clean hoặc coi HEAD là toàn bộ source đang phục vụ. Workspace CCADRO của cuộc hội thoại là dự án khác.

Lần này chỉ đọc repo và gọi GET công khai, sau đó cập nhật tài liệu ghi nhớ. Không chạy lại test, đăng nhập, tạo đơn, gửi OTP, giả callback, chuyển tiền hoặc deploy. Số test bên dưới là kết quả của lần kiểm thử đã lưu. Không SSH/AWS để tái kiểm tra JAR, Flyway, sandbox hay SMTP/Twilio; các dữ kiện server đó được dẫn từ biên bản triển khai trước.

### Bản công khai đã đối chiếu lại

| Hạng mục | Quan sát trực tiếp |
| --- | --- |
| Trang chủ | HTTP 200, HTML qua AmazonS3/CloudFront |
| HTML hiện tại | SHA-256 `e88f0bc3e9f3f2fe8d7c488fd28412d6a84e7d07b9f241f0f6df02905126f283`, khớp local dist và manifest mới |
| JS entry | `/assets/index-DZXFqbla.js`, HTTP 200, hash khớp local dist |
| CSS | `/assets/index-BjDTzI-a.css`, HTTP 200, hash khớp local dist |
| Checkout | `/assets/CheckoutPage-CDoTToqB.js`, HTTP 200, hash khớp local dist |
| `GET /api/v1/search/courts` | HTTP 200 JSON, `dataSource=POSTGRESQL_DB` |
| `GET /api/v1/payments/providers` | HTTP 200, `VIETQR_NAPAS`, `MOMO_WALLET`; chưa có VNPAY trong danh sách chung |
| `GET /api/v1/account/checkout-contact` | HTTP 401 khi chưa đăng nhập; không suy ra từ đây OTP đã gửi được |

[Bằng chứng đọc lại](assets/handoff-2026-11-30/public-state.json) ghi thời điểm `2026-11-30T21:12:19+07:00`, mã HTTP và hash. Các phản hồi công khai này không chứng minh phiên bản database hoặc trạng thái LIVE của merchant.

Hai mốc phát hành cần phân biệt:

- **Backend + frontend:** release `20261130-204412`, biên bản xác minh lúc 20:59; JAR và Flyway V39 → V45, có backup. Xem [biên bản deploy](deployment-2026-11-30.md).
- **Chỉ frontend:** `arena-direct-price-release-20261130-210532`, phát hành `21:07:39+07:00`; invalidation `I4DQTEMAXUNS5E6XVR5AZNMLL5` ghi Completed trong [manifest](assets/checkout-direct-price/release-manifest.json). Thẻ chọn trả tại sân, tóm tắt và nút xác nhận hiển thị **toàn bộ giá thuê đã khóa**. Số tiền phải thu online vẫn 0đ; chỉ hiển thị đã thu tại sân sau khi có xác nhận staff. [Fixture UI](assets/checkout-direct-price/validation.json) đã kiểm tra giá 260.000đ/300.000đ, không gọi tạo thanh toán online. Bản sửa này không thay backend hoặc số tiền hạch toán.

### Ghi nhớ luồng thanh toán để làm tiếp

1. **Khóa giá và chính sách tại hold:** giá thuê, cọc, tỷ lệ hoa hồng thuê/mất cọc, hủy và `balancePaymentMode`. Giữ mọi đơn mới ở `HELD`, kể cả cọc 0%; chưa cấp vé chỉ từ bước giữ sân. Token giá và thời hạn hold là hai dữ kiện riêng.
2. **Liên hệ:** họ tên, điện thoại quốc tế và email phải hợp lệ; ít nhất một kênh hiện tại có chứng cứ xác thực gửi thật phía server, từ hồ sơ hoặc checkout. Chứng cứ checkout gắn người dùng/đơn/đích nhận, hiệu lực 30 phút; OTP tối đa 5 phút. `policy_snapshot.contactVerification` lưu chứng cứ này; không dùng cờ frontend để vượt kiểm tra.
3. **Chính sách:** `AT_VENUE` cho thu phần còn lại tại quầy, không tự bỏ cọc; `ONLINE_OPTIONAL` cho chọn trả số dư online/quầy; `ONLINE_REQUIRED` bắt buộc đủ online trước nhận sân; `FULL_PREPAY` bắt buộc đủ ngay lúc đặt; `DIRECT_OPTIONAL` cho chủ động chọn không cọc. Với cọc 0 và `AT_VENUE`/`ONLINE_OPTIONAL`, backend cũng dùng bước xác nhận tại sân có điều kiện. Nhánh trực tiếp kiểm tra đúng chủ đơn, hạn giữ/ca, chưa có payment attempt, một lịch trực tiếp đang hoạt động, ngân hàng KYC và exposure phí tối đa 500.000đ (có gộp theo mã số thuế).
4. **Tiền online:** QR thanh toán khác QR vé. Hiện/quét QR, ảnh chuyển khoản và browser return chưa ghi nhận thu. Callback phải xác thực và khớp giao dịch/số tiền/tài khoản/nội dung phù hợp từng gateway; callback lặp không tăng tiền lần hai. Lệch hoặc tiền về muộn chuyển đối soát, không tự báo hoàn thành/đã hoàn. VietQR có hàng đối soát riêng ở `vietqr_bank_transfers`.
5. **Nhận sân:** kiểm tra chữ ký/purpose/nonce/cơ sở/hạn vé và quyền staff; vé dùng một lần. Giao dịch số dư còn hiệu lực chặn thu quầy/check-in. Được thu quầy thì `counterAmount` phải đúng phần thiếu; biên nhận lưu nhân viên, sau đó check-in và ledger trong transaction. `COMPLETED` hiện được đặt ngay khi check-in; không hiểu thành đã chơi hết giờ. API trả `lockedPrice` và `paidAtVenue` để giữ đúng tổng giá/số còn thiếu.
6. **Hoa hồng đơn mới:** `round_half_up(lockedPrice × rentalCommissionPct / 100)`. Kết quả ca cho chủ sân = tiền online sàn thu − hoa hồng; âm là nợ phí, kể cả ca trả hoàn toàn tại quầy. Tiền staff thu không cộng vào tiền online sàn nắm giữ. Giữ fallback của đơn legacy thiếu snapshot đến khi có kế hoạch migration.
7. **Ví và chi:** phân biệt `held/reserved/available/debt/net`. Ca thuê giữ khoản phải trả tới `max(checked_in_at, slot_end) + 24h` và qua khiếu nại; hủy/no-show dùng mốc tương ứng. Thứ Hai mỗi giờ 09:00–17:00 giờ Việt Nam chỉ **lập yêu cầu chi**; PENDING dành riêng tiền và bank snapshot. Kế toán chuyển ngân hàng rồi ghi tham chiếu/đối chiếu. Tạo request hoặc ghi sổ không tự chứng minh đã chuyển tiền. QR tất toán nợ phí chỉ giảm nợ khi callback khớp, một lần.
8. **Tiền thật:** `PLATFORM_ESCROW` là tên mô hình trong source. Tài khoản nhận online và quyền giữ/hoàn/chi cần dựa trên dịch vụ/hợp đồng thực tế. Ngân hàng KYC chủ sân là đích quyết toán; không tự đổi QR online sang tài khoản chủ sân hoặc tài khoản cá nhân người phát triển. Xem nghiên cứu dòng tiền để tiếp tục chốt với đối tác.

### Công việc còn mở, ưu tiên khi được yêu cầu triển khai

1. **Kênh OTP production:** biên bản server ghi chưa có SMTP credentials hoặc Twilio account/token. Cấu hình ít nhất một kênh và kiểm tra gửi/nhập thật trên môi trường được phép; khách chưa có chứng cứ hợp lệ hiện có thể bị chặn ở checkout. Giữ kiểm tra backend.
2. **Merchant và dòng tiền LIVE:** VietQR/MoMo đang dùng sandbox theo biên bản, API provider công khai không biểu thị LIVE. Cần xác nhận bên nhận tiền và khả năng thu/hoàn/quyết toán với đối tác trước khi bật thật. VNPAY có code nhưng chưa khả dụng trong danh sách chung.
3. **VAT theo snapshot:** `AccountantRevenueService.issueVatInvoice()` vẫn dùng tỷ lệ hiện hành và `depositTotal` nếu dương; ledger mới dùng giá thuê/tỷ lệ đã khóa. Chưa sửa. Cần thống nhất cơ sở hóa đơn/báo cáo với journal và có test cọc nhỏ, trả đủ, tiền quầy, thay rate sau hold.
4. **Chứng cứ đồng ý điều kiện:** `escrowRulesAccepted` vẫn là state/checkbox UI; request DTO và nhánh backend chưa lưu phiên bản nội dung/thời điểm chấp thuận. Không nhầm với chứng cứ OTP đã được lưu. Chưa sửa.
5. **Refund/payout và sức khỏe phụ thuộc:** còn thao tác chuyển/đối chiếu ngân hàng; chưa có bằng chứng live tự động hoàn/chi. Actuator backend 503 là tồn tại được ghi trong biên bản, chưa tái kiểm tra ở lần này; không dùng HTML 200 từ SPA để che trạng thái đó.
6. **Nội dung giới thiệu trên web:** bản trang chủ đọc qua TinyFish còn tuyên bố bảo vệ ký quỹ/hoàn cọc tự động. Đó là nội dung quảng bá, chưa phải bằng chứng năng lực LIVE. Cần đối chiếu và sửa thông điệp khi chốt phạm vi thực tế với đối tác; lần này chỉ ghi nhận.

Kết quả kiểm thử đã lưu: **92 regression tests, 11 nhóm acceptance API, 5 luồng UI, 7 dòng số liệu tiền** trong [verification-summary](assets/payment-roleplay/verification-summary.json). Ngân hàng/camera dùng fixture, PostgreSQL/backend trong môi trường cô lập; không diễn giải thành chuyển tiền/OTP/camera production đã được kiểm chứng. Lần đọc lại này không chạy lại các bài đó.

Khi nhận việc tiếp theo: dùng mục này làm điểm vào, đọc source tương ứng cùng 5 sơ đồ gốc; giữ nguyên thay đổi chưa commit; xác định phần code/cấu hình/deploy thật sự được yêu cầu; kiểm thử cô lập rồi cập nhật mốc quan sát mới. Không cần thiết kế lại thanh toán từ đầu.

## 20. Hiển thị đủ giá thuê khi trả trực tiếp — đã phát hành 21:24 ngày 30/11/2026

Theo yêu cầu người dùng, phương án thanh toán trực tiếp phải hiện **260.000đ với ca giá 260.000đ**, hoặc giá thuê đã khóa tương ứng của ca khác; không dùng 0đ làm giá thuê. Thẻ phương án, tổng tiền và nút xác nhận đã có giá động từ bản trước. Lần này sửa câu còn ghi “đã thu online 0đ” trong điều kiện trả tại sân thành “Tiền sân là [giá đã khóa], thanh toán trực tiếp tại quầy khi nhận sân. Xác nhận đặt sân chưa phải xác nhận đã trả tiền.”

Chỉ sửa câu hiển thị trong `BookingPipelineAndQrSection.tsx`; không đổi số tiền thu, API, backend hoặc điều kiện staff lập biên nhận. TypeScript/Vite build đạt; render React cô lập xác nhận đúng giá 260.000đ và 300.000đ. Không chạy giao dịch production.

Release `arena-direct-payment-wording-20261130-212357` phát hành S3 lúc `2026-11-30T21:24:19+07:00`; entry `/assets/index-BKyRqtM2.js`, checkout `/assets/CheckoutPage-Ka_IzDgH.js`. Upload 29 asset mới trước, giữ asset cũ và backup HTML trước phát hành. Invalidation `I79P8CO54Q13ICY9IQIE9R96BP` Completed; lúc 21:25 GET HTML và checkout công khai khớp hash build, bundle có câu mới và không còn câu cũ. Xem [manifest xác minh và đường dẫn rollback](assets/checkout-direct-payment-wording/release-manifest.json).

## 21. Thiết kế lại ô điện thoại quốc tế — đã phát hành 21:41 ngày 30/11/2026

Theo phản hồi ảnh người dùng, phần select trước đây hiển thị mã và tên nước trong vùng hẹp nên cắt chữ, có tooltip mặc định và viền focus tách rời. `InternationalPhoneInput.tsx` nay là một trường liền khối, mã ISO nhỏ + mã gọi (`VN +84`, `AF +93`), mũi tên gọn, vạch ngăn nhẹ và phần nhập số co giãn. Tên nước đầy đủ chỉ nằm trong danh sách chọn native; giữ thao tác bàn phím/mobile và bỏ tooltip `title`. Viền focus xanh, trạng thái lỗi đỏ và khóa nhập được áp dụng nhất quán. Input có cỡ chữ 16px ở breakpoint nhỏ. Component dùng chung ở checkout/hồ sơ; giữ nguyên props, sự kiện nhập/chọn, kiểm tra số và OTP/backend.

Đổi câu trợ giúp checkout thành “Chọn mã quốc gia, sau đó nhập số điện thoại.” Không thiết kế lại các phần khác của form.

TypeScript/Vite build đạt. 7 trường hợp dùng component React thật trong Chrome headless cô lập đạt: mặc định, focus, Afghanistan, khung 320px/mã +998, lỗi, khóa nhập và đổi nước/nhập số/blur. Khung bố cục 320px, 390px và 1440px được kiểm tra; Chrome headless có innerWidth tối thiểu 500px nên hai trường hợp hẹp kiểm tra container thật tương ứng, không tuyên bố là giả lập thiết bị di động vật lý. [Số đo và sự kiện](assets/phone-input-control/validation.json), [ảnh khung 390px](assets/phone-input-control/mobile.png), [ảnh desktop](assets/phone-input-control/desktop.png). Ảnh là fixture bao quanh component thật, không phải ảnh phiên checkout đăng nhập production.

Release `arena-phone-input-20261130-214126` phát hành S3 lúc `2026-11-30T21:41:49+07:00`, upload 30 asset mới trước rồi thay HTML, giữ asset cũ và backup HTML. Invalidation `I24T11DRYN6HJ8FAAH7IKHL5UC` Completed. Lúc 21:42, HTML và chunk control `/assets/contactDetails-DCdE_6ca.js` công khai khớp hash build; entry `/assets/index-CdsqnxK2.js`. [Manifest và rollback](assets/phone-input-control/release-manifest.json). Không thay backend, database hoặc cấu hình gửi OTP.

## 22. Kiểm toán tổng hợp dữ liệu role nội bộ — 30/11/2026, 22:06 UTC+7

Đã rà source/API/query/builder/frontend cho ADMIN, ACCOUNTANT, MANAGER, STAFF, MODERATOR và kiểm tra USER trong ranh giới quyền. [Báo cáo chi tiết](internal-role-data-audit-2026-11-30.md): 16 bài audit mới có 6 đạt/10 sai lệch; 24 regression chọn lọc đạt; tổng cuối 40 test, 30 đạt/10 assertion fail/0 lỗi thực thi. Có 26 request kiểm tra quyền qua MockMvc trong 2 bài audit.

Chưa thể xác nhận mọi portal tổng hợp chính xác: kế toán bỏ FULL_SETTLEMENT, tính tiền legacy thiếu bằng chứng, gộp nợ phí thành đã giải ngân, chờ hoàn thành đã hoàn, hóa đơn lệch hoa hồng snapshot và cắt CSV 250 dòng. Analytics lệch số dư khả dụng, bỏ giờ sau của đơn nhiều giờ và gộp nhiều gateway vào cổng cuối. API tenant ADMIN cộng cả HELD vào grossRevenueVnd. STAFF đạt tiền online net/refund và mốc ngày VN đã thử; MODERATOR đếm đủ 65 bài dù queue 60. Ví chuẩn và guard rút tiền vẫn dùng view canonical; không suy từ sai số hiển thị thành đã có chuyển tiền sai.

Dữ liệu PostgreSQL/tenant/người dùng/payment/journal là fixture tạm; không dùng DB/OTP/gateway production. Không sửa implementation hoặc deploy trong lần audit. Mã chạy lại và bằng chứng nằm trong báo cáo; các lỗi fixture trong lúc chuẩn bị đã được khắc phục trước lượt kết quả cuối, không tính là lỗi sản phẩm.

## 23. Email bắt buộc xác thực, email/SĐT chỉnh sửa được — source local, chưa phát hành

Theo yêu cầu cập nhật ngày 30/11/2026, trường email và SĐT trong hồ sơ vẫn cho nhập/sửa. Đổi email đăng nhập vẫn yêu cầu mật khẩu hiện tại; sau khi lưu email mới, dấu xác thực cũ bị xóa và OTP phải gửi tới email đã lưu. Hồ sơ chỉ cho gửi OTP SĐT sau khi email hiện tại đã được xác thực. SĐT là tùy chọn và không thể thay thế email.

Backend `ContactVerificationService` chỉ chấp nhận chứng cứ email gửi thật khớp email lưu trên hồ sơ hoặc email của reservation. Tạo VietQR/MoMo/VNPAY và xác nhận trả tại sân đều đi qua cùng điều kiện này. OTP PHONE ở profile/checkout trước khi email hồ sơ xác thực bị từ chối; cờ client và OTP sandbox không đủ. Checkout web chỉ hiển thị xác thực email. Mobile hiển thị email bắt buộc, cho chỉnh thông tin hồ sơ và không cho thanh toán nếu email nhập không khớp email hồ sơ đã xác thực.

Xác minh local: frontend web `npm run build` đạt; mobile `npm run typecheck` đạt; 54 unit tests backend đạt; `CheckoutContactVerificationIntegrationTest` chạy với PostgreSQL tạm cục bộ đạt **10/10**. Không gửi email/SMS thật, không tạo giao dịch hoặc thay đổi production.

**Chưa deploy S3/EC2.** Biên bản production trước ghi SMTP chưa cấu hình; cần cấu hình và kiểm tra gửi/nhận OTP email thật trước khi phát hành để khách chưa xác thực không bị chặn đặt sân. Backend/client production hiện chưa có yêu cầu mới này.


## 24. Đọc lại hệ thống và thanh toán — 01/12/2026, UTC+7

### Trạng thái website và ranh giới production/source

Đã đọc lại tài liệu continuity, luồng thanh toán, nghiên cứu dòng tiền, xác thực liên hệ, acceptance USER/STAFF, kiểm toán role và năm sơ đồ gốc. Repo tiếp tục là `/Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE`, nhánh `main`, HEAD `a288237`, với nhiều thay đổi source và tài liệu chưa commit. Không reset/clean hoặc coi riêng HEAD là toàn bộ worktree.

Đọc công khai chỉ bằng HTTPS GET lúc **00:15 ngày 01/12/2026**: trang `/` trả 200 từ AmazonS3/CloudFront; HTML có SHA-256 `4d6861f613c2bb822f6c5a8b9ced552729f048d28fa18563e7f62b6330a5a06b`, khớp manifest frontend `arena-phone-input-20261130-214126`. Entry JS, CSS và checkout chunk cũng khớp hash manifest đó. API payment providers trả 200 với `VIETQR_NAPAS`, `MOMO_WALLET`; API tìm sân trả 200, `dataSource=POSTGRESQL_DB`, 5 kết quả. API checkout-contact trả 401 khi chưa đăng nhập. Hash của HTML công khai khác `frontend/dist/index.html` hiện có; không lấy build cục bộ làm bằng chứng deploy. Bằng chứng đầy đủ: [public-state.json](assets/handoff-2026-12-01/public-state.json).

Lần đọc này không dùng AWS/SSH để kiểm tra JAR, Flyway hoặc biến môi trường. Mốc triển khai có bằng chứng gần nhất vẫn là backend/Flyway V45 và các frontend-only release đến 21:41 ngày 30/11 trong [biên bản deploy](deployment-2026-11-30.md). Chưa có manifest triển khai cho các thay đổi source/email và sửa báo cáo role hiện tại; coi chúng là chưa được xác minh trên production. Trang chủ hiện vẫn quảng bá “VNPAY / MoMo escrow protection”, trong khi provider API chỉ liệt kê VietQR/MoMo. Nội dung quảng bá không chứng minh gateway, hợp đồng ký quỹ hoặc khả năng quyết toán LIVE.

### Ghi nhớ nghiệp vụ thanh toán

1. **Lịch, thu tiền và chi chủ sân là ba sự kiện khác nhau.** Giữ sân/confirm/check-in không tự ghi nhận tiền. QR, ảnh chuyển khoản và browser return không chứng minh thu. Chỉ callback đã xác thực, đúng provider, mã đơn, số tiền và các thuộc tính giao dịch mới ghi tiền online; callback trùng không ghi lần hai; sai lệch hoặc tiền đến muộn vào đối soát.
2. **Khóa dữ liệu lúc giữ sân.** Snapshot gồm giá thuê, tiền cọc, tỷ lệ hoa hồng, chính sách hủy và `balancePaymentMode`. Hold mới ở `HELD`, kể cả cọc 0%, cho đến khi qua xác minh/chốt đơn. Chính sách `FULL_PREPAY`/`ONLINE_REQUIRED` không được vượt bằng thu quầy. `AT_VENUE` chỉ thu phần còn thiếu sau cọc; `DIRECT_OPTIONAL` là nhánh riêng không cọc có điều kiện.
3. **Phân biệt tiền online với tiền tại sân.** Khi staff thu, `counterAmount` phải đúng số còn thiếu; biên nhận lưu số tiền, staff/cơ sở và cùng transaction với check-in/journal. Bằng chứng fixture xác nhận các guard kỹ thuật, nhưng không thể tự chứng minh tiền mặt đã trao tay.
4. **Tính phí của đơn mới từ snapshot giá thuê.** Hoa hồng là `round_half_up(lockedPrice × rentalCommissionPct / 100)`, kể cả khách trả toàn bộ tại sân; thiếu tiền online so với phí thành nợ phí của chủ sân. Giữ fallback legacy riêng cho đơn thiếu snapshot cho tới khi có kế hoạch migration.
5. **Hoàn, giữ và payout có trạng thái riêng.** Phải tách tiền đã thu, phải hoàn, hoàn đã xác minh, phải trả đối tác, giữ 24 giờ/dispute, reserved, available và debt. Lịch thứ Hai chỉ lập payout request và dành riêng số dư; kế toán chuyển khoản, nhập reference, đối chiếu số tiền/tài khoản rồi mới ghi đã giải ngân. Không tự khẳng định hoàn/chuyển thành công từ một yêu cầu hoặc bút toán.
6. **Contact và consent không giống nhau.** Bản V45 deploy có kiểm tra chứng cứ OTP từ server; cấu hình production chưa có `MAIL_USERNAME/MAIL_PASSWORD` hoặc Twilio theo biên bản. Source local mới đổi sang yêu cầu email thật khớp hồ sơ/đơn, SĐT không thay thế; thay đổi này chưa có manifest deploy. Checkbox đồng ý quy tắc escrow vẫn chưa có bản ghi version/thời điểm ở backend.
7. **Tên `PLATFORM_ESCROW` chỉ là mô hình trong source.** QR API, callback thành công hoặc cờ DB không chứng minh ArenaPulse có tài khoản phong tỏa/thu hộ và quyền giữ tiền. VietQR/MoMo được công khai nhưng server được ghi nhận đang sandbox; VNPAY có code nhưng không có trong danh sách provider chung. Chưa xác nhận thu/hoàn/payout LIVE.

### Cập nhật source chưa được xác minh deploy

Audit role ở mục 22 và [báo cáo internal-role audit](internal-role-data-audit-2026-11-30.md) là baseline **trước sửa** với 10 assertion lệch. Worktree hiện tại có sửa ACC-01 đến ACC-06, AGG-01 đến AGG-03 và ADM-01, gồm lọc thu theo callback đã xác minh; nhận FULL_SETTLEMENT/refund đúng loại; phân biệt payout với nợ phí; dùng cơ sở hoa hồng snapshot cho hóa đơn và báo cáo; phân trang/export toàn bộ; dùng số dư canonical; đếm toàn khoảng thuê/phân bổ provider; loại HELD khỏi doanh thu đã xác nhận. Bằng chứng chạy mới trong [test-summary.json](assets/internal-role-fixes-2026-11-30/test-summary.json) ghi Maven exit 0, 120 test, 0 failure/error; [observations.json](assets/internal-role-fixes-2026-11-30/observations.json) ghi 25/25 kỳ vọng audit PASS trên PostgreSQL cục bộ tạm. Đây là kiểm thử source với fixture, không phải kiểm toán production hoặc sao kê ngân hàng. Không coi các kết luận lỗi cũ ở mục 13/22 là trạng thái implementation mới nhất.

Thay đổi chưa phát hành khác: yêu cầu email xác thực bắt buộc ở mục 23. Cả sửa role và yêu cầu email cần được đọc lại cùng diff/kiểm thử khi triển khai tiếp. Bằng chứng acceptance payment cũ cũng là fixture cô lập; không thay thế giao dịch ngân hàng, email OTP, merchant contract, camera vật lý hoặc xác minh quyền giữ tiền production.

Khi nhận việc tiếp theo, giữ nguyên toàn bộ thay đổi chưa commit, đọc diff liên quan, và chốt rõ phần source/test/deploy nào nằm trong yêu cầu. Duy trì các quy tắc callback, snapshot, biên nhận, nợ phí, hold/dispute/payout ở trên; không thiết kế lại payment từ đầu.

## 25. Tách xác thực hồ sơ và checkout SĐT — source local 02/12/2026, chưa phát hành

Yêu cầu mới của chủ dự án thay thế mục 23: email và SĐT xác thực riêng ở hồ sơ; khi thanh toán dùng OTP SMS cho số nhận sân. **Nếu cả hai liên hệ hiện tại của hồ sơ đã xác thực thật và SĐT checkout trùng số hồ sơ chuẩn E.164, không yêu cầu OTP lại.** Chỉ một thông tin verified, đổi số nhận sân, chứng cứ legacy/sandbox hoặc cờ verified do client gửi không đủ để miễn OTP. Nếu thiếu điều kiện hồ sơ thì dùng OTP PHONE thật gắn đúng user/reservation/số nhận và còn hiệu lực. Backend áp dụng cùng guard trước VietQR/MoMo/VNPAY/trả tại sân; email chưa verified không thay thế hoặc chặn bước SMS này.

Đổi email/SĐT cần mật khẩu hiện tại hoặc một phiên Google được backend chứng thực mới đăng nhập trong 5 phút; lưu giá trị khác xoá dấu xác thực và hết hạn OTP còn chờ của đúng kênh. Mật khẩu đổi phải reauthenticate và thu hồi session cũ như trước. Đăng ký password mới tạo `PENDING_VERIFICATION`, xác thực email đăng ký thật rồi mới `ACTIVE` và cấp session. Các API kích hoạt email mới không cấp session khi OTP sai/chưa gửi/chưa xác thực/dùng lại.

Email nhận QR chỉ lấy từ email **hiện tại đã xác thực của chủ đơn**. Backend bỏ qua email tuỳ ý gửi từ checkout; không có email phù hợp thì không xếp hàng gửi, nhưng không biến email thành điều kiện thanh toán. Job gửi lại đọc lại hồ sơ; không gửi sang email mới chưa verified. Migration `V48__separate_profile_email_and_checkout_phone_verification.sql` thêm nguồn chứng cứ email và mục đích challenge `REGISTRATION`; không backfill timestamp cũ thành chứng cứ thật. OTP vẫn 5 phút, resend 60 giây, rate limit/attempt limit, BCrypt, single use và PHONE proof checkout 30 phút.

Chống đặt trùng nằm ở transaction/backend/PostgreSQL và idempotency. Kiểm thử đồng thời nhiều người cùng chọn một sân xác nhận chỉ một lượt thành công; retry cùng idempotency key dùng lại reservation và không tăng tồn lần hai. UI dùng trạng thái khả dụng/đặt sân, không trình bày lock kỹ thuật như hành động khách. Không thay đổi thu tiền, ký quỹ pháp lý, commission, callback, staff receipt, QR nonce/tenant binding hay payout.

Kiểm chứng và phạm vi: [chính sách/API](checkout-contact-verification.md), kết quả cuối tại `docs/assets/contact-policy-2026-12-02/validation.json`; dữ liệu PostgreSQL tạm, SMS fixture và SMTP GreenMail cục bộ. Antigravity được giao thiết kế UI chạy song song bằng bridge; lượt edit headless bị chặn Bash, chuyển sang thiết kế bản vá từ source cung cấp và Codex review/tích hợp, không đổi quyền toàn cục. **Chưa push/deploy S3/EC2 cho chính sách mới, chưa chứng minh OTP SMS/SMTP production hoạt động.** Các biên bản V45, email-only và browser fixture cũ không được coi là acceptance của thay đổi này.


## 26. Quên mật khẩu, payOS-only và kiểm chứng METERED — source local 02/12/2026, chưa phát hành

Báo cáo chặn biên dịch lúc 15:09 đã được thay thế bởi source payOS-only: phụ thuộc `VietQrBalanceService` chuyển sang `PayOsBalanceService`; không khôi phục cổng VietQR/VNPAY/MoMo cũ. Các bảng/lịch sử tài chính giữ nguyên. Xem [hướng dẫn payOS](payos-integration-2026-12-02.md); V52/V53 là source chưa deploy, không chứng minh thu tiền thật.

Quên mật khẩu Web/Mobile dùng EMAIL OTP qua `/auth/password-reset/request` và `/complete`, không tự đăng nhập sau reset. Kiểm thử PostgreSQL mới tái hiện một OTP được dùng tám lần khi hoàn tất đồng thời; đã sửa bằng scalar owner lookup rồi khóa user/challenge trước khi đọc entity. Mã chỉ dùng một lần, giới hạn thử sai lưu đúng vào DB và phản hồi từ chối challenge thật/giả được thống nhất. Thu hồi session cũ và thay BCrypt được xác minh bằng API/DB với fixture cục bộ; không gửi email production. UI thêm đổi email, giữ mật khẩu đang nhập khi resend, chặn toàn khoảng trắng và xóa mật khẩu login cũ khi quay lại.

Backend METERED đã chạy được test thật. Bổ sung V54 cho `METERED_START` trong ràng buộc `check_ins`, giữ nonce bắt buộc cho QR/METERED và tương thích PIN_COUNTER. Đã kiểm chứng cap trả trước, QR/tenant/actor binding, START/STOP đồng thời/idempotent, snapshot phí, hard cap và giải phóng lock/capacity sau STOP. **UI metered vẫn là preview, chưa nối cổng production; quyết toán/voucher/worker hoàn tiền và xử lý thiếu STOP còn thiếu. Không tuyên bố thuê theo giờ hoàn tất hoặc phát hành METERED từ build/migration.**

[Kết quả/bàn giao](password-reset-metered-handoff-2026-12-02.md), [bằng chứng](assets/auth-metered-2026-12-02/verification.json): 127 ca backend mục tiêu đạt trên PostgreSQL 18 tạm, đóng gói backend, Web build và native TypeScript đạt. Đây là source local, **chưa push/deploy, chưa xác minh SMTP/SMS/ngân hàng production**; V49/scoped deployment vẫn phải đối chiếu bằng manifest riêng trước bất kỳ release nào.


## 27. Web S3 + backend đã triển khai — 02/12/2026, xác minh 16:48 UTC+7

Theo lựa chọn trực tiếp của chủ dự án, đã phát hành Web S3 **kèm backend cần thiết**, release `arena-web-20261202-162826`. Phần source-only/chưa deploy ở mục 25/26 và ghi chú social-profile-only trước đó không còn là trạng thái artifact hiện tại. Đây là toàn bộ JAR đã kiểm chứng, không phải overlay profile; backend SHA-256 `02d0e64a8959fd0e46ec000ccaf8eb9e77fa3248c46aa550a505fde94b18f224`, Flyway V49 → V54, 47 migration trước giữ nguyên. Web HTML SHA-256 `33f3457719d737850fb7df736aa618a3921133fdb8ac71cb14fc70954119ef55`, index phát hành lúc 16:42:26, CloudFront `I533RE6URGM1EWX08WBJZJI3J7` Completed. Không xuất bản native binary/OTA.

Bằng chứng: [biên bản phát hành](deployment-web-2026-12-02.md), [manifest](assets/deployment-web-2026-12-02/release-manifest.json). 127 test backend mục tiêu đã đạt trên đúng source/JAR; 8 nhóm runtime bằng JAR thật xác minh nâng cấp V49→V54 với tài khoản/hồ sơ cũ, SMTP cục bộ/reset/thu hồi phiên/đăng ký kích hoạt email và lỗi không có mail; 31 kiểm tra trình duyệt công khai VI/EN/desktop/mobile đạt, không có lỗi JS hoặc HTTP; 48 file công khai khớp hash. Production chỉ đọc nghiệp vụ, không tạo tài khoản/đặt sân/OTP/giao dịch/callback giả.

Backend active, Google vẫn enabled và provider công khai nay là `PAYOS`. Chuyển riêng khóa payOS local qua SSH vào file cấu hình server quyền 600 và bật provider; không echo key, không sửa `.env`/Google cũ. Đã sao lưu JAR, DB dump và frontend rollback bền vững trên server. Cả 39 dòng payment giữ nguyên ID/status/provider/amount qua rollout; còn 6 payment legacy PENDING cần đối soát, không relabel hay đánh dấu đã thu.

**Giới hạn kích hoạt còn nguyên:** thiếu SMTP nên quên mật khẩu và email kích hoạt tài khoản mới chưa gửi được mã thật; reset 202 cố ý chung chung và không chứng minh mail đã gửi. Thiếu SMS nên khách chưa đủ điều kiện miễn OTP vẫn không xác thực checkout thật được. Không bypass proof. Chưa xác thực merchant/webhook hoặc thanh toán/hoàn/payout thật qua payOS. METERED mới có schema/endpoints, 0 nhóm bật; UI sản phẩm, quyết toán/voucher/thiếu STOP/hoàn tiền chưa hoàn tất. Không mô tả build/deploy này là đã vận hành đầy đủ các luồng đó.
