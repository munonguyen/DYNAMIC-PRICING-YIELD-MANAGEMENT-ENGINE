# Kế hoạch saga thanh toán ArenaPulse

Ngày: 07/12/2026, giờ Việt Nam. **Bản kế hoạch ban đầu của đợt UUID v7; sau đó người dùng đã yêu cầu triển khai và thử lỗi liên tục.** Source saga local và bằng chứng mới nhất được ghi trong [báo cáo triển khai](payment-saga-implementation-2026-12-07.md). V65/worker/API/Web đã được bổ sung và kiểm thử với cổng giả lập có chữ ký, chưa deploy; enrollment mặc định tắt. Các nhận xét “hiện tại/chưa có” bên dưới giữ lại baseline trước triển khai, không phải trạng thái source sau cùng hoặc kết luận về production.

## 1. Vấn đề cần giải quyết

Mục tiêu là không bán trùng sân, không bỏ sót tiền đã nhận, không thu/ghi sổ/hoàn hai lần, và có thể tiếp tục xử lý sau timeout hoặc server khởi động lại. Saga phối hợp các giao dịch với ngân hàng và công việc bất đồng bộ; phần giữ/chốt **toàn bộ các slot trong cùng PostgreSQL vẫn phải nguyên tử**.

Hiện tại `BookingOrchestratorService.holdSlot` khóa unit, tạo booking/reservation/lock và tăng held-count của tất cả slot trong một transaction. Nếu một slot không đủ chỗ, toàn bộ transaction rollback. Đây là nền tảng cần giữ. Dữ liệu listing/cache có thể chậm hơn DB; client chỉ được mở bước thanh toán sau khi API giữ sân đã commit và trả thành công. Saga không làm cho cache tức thời và không thể ngăn khách chuyển tiền vào QR cũ bằng ứng dụng ngân hàng.

### Những gì đã có và phần còn thiếu

| Source local | Hành vi đã có | Khoảng trống cần xử lý trong saga |
| --- | --- | --- |
| `service/BookingOrchestratorService` | Transaction giữ nhiều slot; idempotency; callback xác nhận booking và ledger cùng transaction; hết hold thì thử regrant hoặc review | `confirmActiveHold` chưa kiểm tra kết quả từng `confirmHold`; lock không có vẫn có thể đi tiếp vì dùng `ifPresent`. Cần từ chối chốt nếu thiếu lock/slot, bảo đảm số dòng cập nhật đúng |
| `service/payos/PayOsCollectionService`, `PayOsPaymentTransactions`, `PayOsBalanceService` | Prepare local trước HTTP; order ổn định; có nhánh recover khi create không rõ kết quả; kiểm tra chữ ký/channel/link/account/amount; dedupe reference | Chưa có bộ điều phối bền vững để tự tiếp tục mọi attempt `UNKNOWN/CREATING` sau restart; receipt và business apply hiện chung transaction nên lỗi business có thể rollback cả sự kiện đã nhận |
| `repository/PayOsPaymentRepository` | `payos_payment_links`, `payos_webhook_events`, applied-reference và hàng chờ review | Cần phân biệt inbox đã tiếp nhận, tiền đã chứng minh, và tiền đã phân bổ vào booking; cần lịch reconciliation gọi API thật qua adapter, không chỉ đếm review trong DB |
| `service/worker/HoldExpirySweeper` | Claim batch, hết hạn hold, giải phóng slot/lock, ghi outbox | Cần cùng thứ tự khóa và quy tắc phân xử với receipt/finalizer/cancel; không giải phóng hold đã nhận receipt đủ điều kiện trước khi xử lý |
| `service/worker/OutboxRelayScheduler` | Lease ngắn, retry/backoff, dispatch ngoài DB cho email | Chỉ route occupancy/email; chưa route saga payment/refund. Lease hiện không có fencing token khi ghi kết quả, cần xử lý worker cũ quay lại sau khi lease đã đổi |
| `PaymentAndLedgerReconciliationScheduler` | Đối chiếu ledger và thông báo số lượng review | Chưa chứng minh có sweep gọi payOS theo từng order chưa ngã ngũ, backfill receipt bị mất callback hoặc xử lý saga kẹt |
| `CustomerRefundService/Repository`, migration V56–V58 | Nghĩa vụ hoàn/biên nhận ngân hàng, quyền kế toán, chống chi trùng và liên kết chứng từ | Phải mở rộng đúng nguồn nghĩa vụ cho **tiền có thật nhưng không chốt được sân**; không mặc định mọi review event đã xuất hiện trong queue hoàn tiền hiện có |

Các ràng buộc DB hiện có (`ex_no_double_booking`, kiểm tra capacity, khóa reservation và idempotency) tiếp tục là lớp bảo vệ cuối. Cần kiểm chứng phát hiện trên bằng test lỗi trước khi thay đổi từng nhánh; đây không phải kết luận đã tái hiện sự cố trên production.

## 2. Các bất biến bắt buộc

1. Chỉ tạo/open link thanh toán sau `HOLD_READY` đã commit: đúng tenant, chủ đơn, unit, toàn bộ khoảng giờ, số tiền/chính sách đã đóng băng và điều kiện xác thực liên hệ hiện hành.
2. Booking chỉ `CONFIRMED` khi lock còn thuộc reservation và **mọi** slot đã được chuyển held → confirmed trong cùng transaction. Không chia mỗi slot thành một bước saga riêng.
3. Tiền đã được chứng minh tồn tại là một sự kiện bất biến. Lỗi chốt sân không được xóa receipt, biến tiền thành `FAILED`, hoặc trả trạng thái “chưa thanh toán”.
4. `paidAt`/`receivedAt`, `confirmedAt`, `refundedAt` và trạng thái chi đối tác là các sự kiện khác nhau. Cọc đã nhận không đồng nghĩa đã trả đủ giá thuê.
5. Mỗi bank reference trong đúng channel có tối đa một receipt. Mỗi nghiệp vụ ghi journal và mỗi khoản hoàn có khóa idempotency riêng, chống ghi tiền hai lần khi replay.
6. Không phát QR/PIN nhận sân trước xác nhận sân và contact proof phía server. Browser return, ảnh chuyển khoản, timestamp client và cờ verified client không xác nhận thu tiền.
7. Hết hạn/hủy/timeout không chứng minh ngân hàng chưa thu. Khi remote state chưa rõ, đối soát cùng order cũ; không mở order thay thế hoặc cho thu tiền mặt để vượt qua sự không chắc chắn.
8. Không lấy lại sân đã xác nhận cho người khác để giải quyết callback muộn. Không chuyển sang sân/khung giờ khác khi chưa có đồng ý của khách.
9. Giá thuê, commission và điều kiện đã freeze tiếp tục được dùng. Luồng trả trực tiếp vẫn hiển thị đầy đủ giá thuê; xác nhận trực tiếp không tạo receipt tiền mặt giả.
10. Mọi truy cập trạng thái/retry/cancel/review phải kiểm tra tenant và owner/role. UUID v7 chỉ là ID, không phải quyền truy cập hoặc bằng chứng thời gian nghiệp vụ.

## 3. Kiến trúc đề xuất

Chọn **orchestrated saga trong modular monolith hiện tại**, dùng PostgreSQL làm nơi lưu tiến độ và hàng công việc. Chưa cần thêm Kafka, tách microservice hoặc chuyển ngay sang workflow engine. Có thể đánh giá workflow engine khi số workflow/tải vận hành thực tế đòi hỏi; không coi công nghệ đó là điều kiện để sửa tính đúng đắn.

```mermaid
flowchart LR
  A["Giữ toàn bộ slot và commit"] --> B["HOLD_READY + lệnh tạo link"]
  B --> C["Worker gọi payOS ngoài transaction"]
  C --> D["Chờ tiền hoặc đối soát UNKNOWN"]
  D --> E["Xác thực và lưu inbox/receipt bền vững"]
  E --> F["Finalizer khóa đơn và chốt toàn bộ slot"]
  F --> G["CONFIRMED + ghi phân bổ + outbox vé"]
  F --> H["Không đủ sân: nghĩa vụ hoàn hoặc review"]
  H --> I["Hoàn có chứng từ và đối soát"]
```

Các thành phần dự kiến: `PaymentSagaCoordinator`, `PaymentSagaRepository`, `PaymentInboxService`, `PaymentSagaWorker`, `PaymentReconciliationWorker`, `PaymentAllocationService`, `PaymentCompensationService`. Controller xác thực/parse/ghi yêu cầu; không gọi ngân hàng trong lúc giữ DB lock. Tách handler theo domain, không dồn thêm toàn bộ saga vào `BookingOrchestratorService`.

### Dữ liệu và khóa duy nhất

Đề xuất migration sau V64; chốt số migration lúc thực hiện để tránh trùng công việc khác. **Chưa tạo các bảng này trong đợt UUID v7.**

| Thành phần | Trường/khóa quan trọng | Quy tắc |
| --- | --- | --- |
| `payment_sagas` mới | UUID v7 `id`, `tenant_id`, `reservation_id` hoặc `debt_tenant_id`, `purpose`, `payment_id`, `order_code`, `state`, `version`, `next_attempt_at`, deadlines, timestamps, last error | Một saga cho một collection attempt; một attempt mở cho mỗi chủ thể/purpose bằng partial unique index; không gộp cọc, balance và commission debt vào cùng một số tiền |
| `payment_saga_commands` mới | UUID v7 `id`, `saga_id`, `command`, `effect_key`, payload version, attempt, lease owner/token, `lease_until`, retry/error | Unique `effect_key`; claim bằng `FOR UPDATE SKIP LOCKED`; kết quả chỉ cập nhật khi fencing token/version còn đúng |
| `payos_payment_links` hiện có | `order_code`, payment/reservation/channel binding, remote link, initializing state, amount/expiry | Tái sử dụng mapping/order sequence; `orderCode` vẫn số đúng hợp đồng payOS, không cắt UUID để biến thành orderCode |
| `payos_webhook_events` hiện có | Unique `(channel_fingerprint,reference)`, payload digest, immutable bank fields, receipt time, apply state | Nâng thành inbox bền vững, lưu trước business apply. Replay cùng digest trả kết quả cũ; khác digest bị quarantine, không ghi đè |
| Collection receipt mới hoặc mở rộng có ràng buộc | UUID v7 `id`, inbox/bank reference, channel, verified amount/currency/account, bank time, received/verified time, allocation/refund totals | Có thể chưa ghép được booking nhưng vẫn giữ bằng chứng chuyển tiền hợp lệ. Bad signature không tạo verified receipt |
| Nghĩa vụ/biên nhận hoàn hiện có | Collection receipt/payment binding, amount owed/refunded, nguyên nhân, actor, chứng từ | Mở rộng cho unfulfilled collection, không tạo queue hoàn độc lập có thể chi trùng; unique obligation theo receipt/reason và khóa tổng tiền chưa hoàn |

Phân tách **inbox receipt** khỏi **payment apply outcome**. Metadata booking lỗi không làm mất giao dịch ngân hàng đã xác thực. Raw payload phải được giảm thiểu dữ liệu cá nhân, giới hạn kích thước, không chứa secret; payload version và retention phục vụ điều tra/replay.

### Ba trục trạng thái

- Collection: `NOT_RECEIVED`, `UNKNOWN`, `PARTIAL`, `RECEIVED`, `OVERPAID`; tổng nhận và từng receipt độc lập với booking.
- Booking: `HELD`, `FINALIZING`, `CONFIRMED`, `EXPIRED`, `CANCELLED`, `UNFULFILLABLE`.
- Refund: `NONE`, `REQUIRED`, `PENDING`, `PARTIALLY_REFUNDED`, `REFUNDED`, `REVIEW_REQUIRED`.

Saga dùng các trạng thái điều phối như `HOLD_READY`, `LINK_CREATING`, `AWAITING_PAYMENT`, `PAYMENT_UNKNOWN`, `PAID_FINALIZING`, `BOOKING_CONFIRMED`, `PAID_UNFULFILLABLE`, `REFUND_PENDING`, `REFUNDED`, `MANUAL_REVIEW`, `CANCEL_REQUESTED`, `CANCELLED_UNPAID`, `EXPIRED_UNPAID`. Các trạng thái này được kiểm soát bằng transition table + CAS `version`, không cho worker tùy ý đặt chuỗi trạng thái.

## 4. Ranh giới transaction và tiến trình

### T1 — Hold và chuẩn bị collection

Giữ tất cả slot/unit cùng transaction hiện có; lưu saga `HOLD_READY` và command `CREATE_LINK` cùng transaction. Transaction phải rollback nếu bất kỳ slot/lock/command không lưu được. Trả status URL và ID sau commit. Refresh/gửi trùng idempotency key trả lại cùng reservation/attempt; payload khác trả 409.

### T2 — Gọi cổng ngoài DB lock

Worker claim command trong transaction ngắn, commit lease rồi gọi payOS bằng order cũ. Remote thành công → transaction ngắn attach link và cập nhật saga. Remote timeout/connection reset/5xx sau khi gửi → `PAYMENT_UNKNOWN`, lên lịch lookup; không coi là chắc chắn thất bại. Chỉ cho retry create/replacement theo kết quả lookup và hợp đồng cổng; không suy “không thấy ngay” là không tồn tại.

Nếu remote đã tạo link rồi process chết trước attach, worker mới lookup cùng `orderCode` và phục hồi binding. Callback có thể tới trước attach; inbox giữ sự kiện và chờ binding/recovery, không đánh dấu đã phân bổ vào booking.

### T3 — Nhận thông báo và ghi tiền

Xác thực chữ ký và fingerprint, parse trường có giới hạn, kiểm tra reference/link/account/currency/amount/bank time. Lưu inbox bền vững trước ACK thành công theo giao thức payOS. DB không ghi được thì trả lỗi để cổng có thể retry; **không dựa riêng vào lời hứa cổng sẽ retry**, reconciler phải phát hiện callback bị bỏ sót.

Tách hai việc: ghi sự kiện ngân hàng hợp lệ, rồi ghép/áp dụng nghiệp vụ. Chuyển khoản hợp lệ vào đúng channel nhưng sai amount/không tìm thấy order là tiền chưa phân bổ cần review; không tự chốt sân. Sự kiện không đủ bằng chứng tài khoản/chữ ký không được gọi là “đã nhận tiền”. Lookup cổng nếu cần cũng chạy ngoài lock, rồi xác nhận lại version/binding khi commit.

Trong transaction ghi verified receipt: dedupe, ghi nhận cash/liability đúng một lần, lưu `PAID_FINALIZING` hoặc review và command finalize cùng commit. Receipt không rollback cùng một transaction finalize thất bại sau đó.

### T4 — Finalize nguyên tử

Thứ tự khóa nhất quán cho sweeper/callback/cancel/finalizer: reservation → saga/payment → unit lock → slot theo `(group_id,slot_start)` → journal/obligation. Nhánh commission debt khóa tenant theo quy ước riêng; không đảo thứ tự tenant/reservation giữa worker. Kiểm thử deadlock để chốt thứ tự cuối cùng khi triển khai.

Đọc lại contact proof, chính sách đã freeze, purpose và receipt chưa phân bổ. Kiểm tra lock còn tồn tại, thuộc đúng reservation và bao phủ đủ khoảng giờ. Mỗi `confirmHold` phải trả đúng 1; thiếu slot/lock thì rollback toàn bộ finalize. Chỉ sau đó ghi CONFIRMED, allocation, journal tương ứng và outbox vé/email trong **cùng transaction**. Timeout database/deadlock retry có giới hạn cùng effect key.

Thanh toán đúng hạn nhưng callback muộn: đối chiếu `bankTime` đã kiểm chứng, `receivedAt`, hold expiry và log giải phóng. Nếu còn lock hợp lệ có thể chốt; nếu đã release thì chỉ reacquire toàn khoảng khi vẫn trống theo chính sách được duyệt. Không chỉ tăng counter một phần. Nếu đã có người khác giữ/chốt hoặc không đủ proof thì chuyển unfulfilled/review, giữ nguyên receipt.

### T5 — Bù trừ và reconciliation

Trước khi nhận tiền: hủy remote và giải phóng hold chỉ sau khi xử lý kết quả/độ không chắc chắn; hết hạn vẫn phải có finite deadline bảo vệ capacity. Không giữ sân vô hạn để đợi ngân hàng. Nếu buộc release khi remote còn unknown, saga tiếp tục theo dõi order cũ và xử lý mọi tiền tới sau.

Sau khi nhận tiền: không “rollback tiền ngân hàng”. Không có sân → lập nghĩa vụ hoàn cho receipt chưa phân bổ, khóa khỏi settlement đối tác; duy trì review nếu cần xác minh người nhận. Hoàn chỉ `REFUNDED` khi có chứng cứ đã chuyển tiền và đối soát; gửi yêu cầu hoàn hoặc ghi note chưa phải tiền đã hoàn. Hiện chưa có nghiệm thu hoàn tự động qua payOS; phase đầu dùng workflow kế toán có chứng từ hiện có.

Reconciler liên tục xử lý saga/command quá hạn, order CREATING/UNKNOWN, inbox chưa apply và tiền chưa phân bổ; lookup theo batch/rate limit/backoff/jitter. Reconciliation hằng ngày kiểm tra tổng receipt/allocation/refund/ledger, không chỉ số hàng review. Khi chuyển review phải có owner, reason, thời hạn xử lý và báo động; không âm thầm bỏ sự kiện.

## 5. Ghi sổ và chống nhân đôi tiền

Khi ngân hàng đã xác nhận tiền nhưng chưa chốt sân, cần biểu diễn khoản tiền chưa phân bổ trong ledger. Có thể thêm tài khoản liability `CUSTOMER_UNALLOCATED_FUNDS` (tên đề xuất), với journal nhận tiền có khóa `RECEIPT:<channel>:<reference>`. Sau khi xác nhận booking, chuyển liability sang các tài khoản nghiệp vụ hiện có bằng journal allocation riêng.

**Không** vừa ghi receipt cash entry vừa gọi nguyên hàm `recordDepositCollected/recordBalanceCollected` vốn lại ghi nhận cash, vì sẽ nhân đôi tiền. Phase ledger phải tách nhận tiền và phân bổ, đối chiếu mapper/report/export/refund hiện tại. Tên account có chữ escrow trong source không xác lập dịch vụ ký quỹ ngân hàng.

Các phép kiểm tra định lượng:

- Tổng đã nhận = tổng còn phân bổ cho booking + tổng còn chưa phân bổ + tổng đã hoàn, có journal reversal/reclassification tường minh và không cộng lại giao dịch bị replay.
- Tổng hoàn của một receipt không vượt phần tiền thực đã nhận còn được phép hoàn; refund request/receipt cập nhật dưới cùng khóa DB.
- Tổng debit = credit cho mỗi journal; unique source/effect key, rollback nếu thiếu một leg.
- Receipt không đủ tiền/thừa tiền/nhiều transfer đều lưu riêng. Booking chỉ chốt theo chính sách số tiền đã đóng băng; phần thừa có nghĩa vụ riêng. Không tự gộp sai mục đích hoặc giả “đã trả đủ”.

## 6. Ma trận sự cố và kết quả phải đạt

| Tình huống | Xử lý bắt buộc | Tiêu chí kiểm chứng |
| --- | --- | --- |
| Listing/cache còn hiện sân nhưng DB đã hết chỗ | Hold trả 409 trước khi tạo link | Không có payment command/link mới, không tăng held count |
| Giữ/chốt 3 slot, slot thứ hai lỗi | Rollback cả transaction | Không còn 1–2 slot đã giữ/chốt riêng lẻ |
| Hai khách tranh unit cuối | Khóa/exclusion + capacity guard | Tối đa một hold thành công, không vượt capacity |
| Create-link timeout sau khi cổng đã tạo | UNKNOWN, lookup cùng order | Không order thứ hai; hồi phục được link sau restart |
| Callback tới trước attach hoặc request UI trả về | Inbox chờ binding/recovery | Không thất lạc receipt hoặc chốt nhầm reservation |
| Callback bị gửi lặp/đảo thứ tự | Dedupe channel/reference/digest; transition không lùi | Một receipt, một journal, một lần finalize |
| Cùng reference nhưng payload khác | Quarantine/review | Không ghi đè số tiền hoặc applied outcome |
| Nhận tiền rồi DB/finalizer lỗi | Receipt đã commit, retry command | Có receipt và việc cần làm; không báo chưa trả tiền |
| Sweeper và callback cùng thời điểm | Cùng khóa; chốt hoặc release theo một kết quả hợp lệ | Không vừa xác nhận vừa giải phóng cùng slot |
| Đã release, khách khác đã chốt trước callback cũ | Không lấy lại sân | Receipt vào unfulfilled/refund, booking mới an toàn |
| Contact proof thay đổi/chưa đủ | Không phát vé hoặc confirm vượt điều kiện | Tiền giữ ở finalizing/review có quy trình hoàn, không thất lạc |
| Người dùng đóng app/refresh/mạng mất | GET authoritative status, reuse attempt | Không charge lần hai; state phục hồi sau reconnect |
| Return/cancel URL bị giả | Không dùng làm proof | Không đổi payment/booking/receipt |
| Chuyển thiếu/thừa/nhiều lần | Lưu từng receipt, review/allocation theo policy | Tổng tiền đúng; không xác nhận sai giá hoặc bỏ tiền thừa |
| Hủy và thanh toán chạy đồng thời | Khóa + CANCEL_REQUESTED và lookup | Không mất receipt; hủy đã nhận tiền đi nhánh nghĩa vụ hoàn |
| Balance online đang unknown nhưng staff muốn thu tiền mặt | Chặn/đối soát theo guard | Không thu hai lần; callback muộn vẫn được theo dõi |
| Worker chết sau dispatch trước mark-published | Replay cùng effect key | Không tạo link/journal/hoàn thứ hai |
| Lease hết, worker cũ quay lại | Fencing/version; reconcile external effect | Worker cũ không ghi đè tiến độ worker mới |
| SMTP/realtime/cache hỏng sau confirm | Retry outbox độc lập | Booking/cash đã commit không bị hủy; API vé vẫn truy xuất được |
| Provider đổi credential/channel | Giữ original binding, review nếu không kiểm chứng được | Callback channel mới không được nhận vào order cũ |
| Refund pending rồi gửi lại chứng từ/2 kế toán thao tác | Khóa tổng đã hoàn + unique reference/effect | Không chi/ghi sổ vượt số dư nghĩa vụ |
| Deployment giữa các bước hoặc server restart | Resume từ DB | Không workflow chỉ sống trong RAM |
| Đơn cũ/legacy v4, METERED, trả tại sân | Đọc bình thường, giữ guard riêng | Không tự bật metered hoặc đổi commission/collected facts |

## 7. API và giao diện dự kiến giao Antigravity

Giữ endpoint tương thích, bổ sung status model có version: `sagaId`, `state`, `paymentPurpose`, `paymentState`, `bookingState`, `refundState`, `rentalTotal`, `requiredAmount`, `receivedAmount`, `remainingAmount`, `refundDue`, `refundedAmount`, các timestamp, `expiresAt`, `nextCheckAt`, và `allowedActions` do backend tính. Endpoint GET không tạo attempt, không phát lệnh ngân hàng; `Cache-Control: no-store`, kiểm tra owner/tenant. API tạo/retry/cancel dùng idempotency key và kiểm soát version; payload không khớp trả 409.

| Trạng thái hiển thị | Nội dung chính | Hành động |
| --- | --- | --- |
| Chờ thanh toán | Chưa ghi nhận tiền; còn hạn hold theo server | Tiếp tục **cùng** link; kiểm tra; hủy khi backend cho phép |
| Đang đối soát | Chưa xác minh được kết quả; vui lòng không trả lại | Kiểm tra/hỗ trợ; không tạo order mới |
| Đã nhận tiền, đang chốt sân | Hiện thời điểm/số tiền đã nhận, chưa cấp vé | Theo dõi; không thúc khách thanh toán lần hai |
| Đã xác nhận sân | Hiện riêng thời điểm xác nhận và số dư còn phải trả | Xem vé khi đủ proof; balance payment chỉ khi backend cho phép |
| Đã nhận tiền nhưng không còn sân | Giải thích việc không cấp được sân; mã xử lý/hoàn | Theo dõi nghĩa vụ hoàn; chọn sân khác là booking mới có đồng ý |
| Đang hoàn / hoàn một phần | Số tiền nghĩa vụ, đã hoàn, còn lại và chứng từ | Không hứa hoàn tức thì; cung cấp thông tin theo workflow được phân quyền |
| Đã hoàn | Thời điểm, số tiền và chứng từ đã đối soát | Không bấm hoàn lần nữa |
| Cần kế toán kiểm tra | Reference và hướng dẫn hỗ trợ | Không hiển thị vé hoặc nút đóng case chỉ bằng note |

Antigravity đã review inline, không sửa UI trong đợt này; receipt ở `assets/uuid-v7-2026-12-07/antigravity-saga-design.json`. Khi triển khai cần giữ lịch sử `confirmedAt` cho đơn **đã từng xác nhận rồi hủy/hoàn**, và không coi `BOOKING_CONFIRMED` là đã tất toán đầy đủ. Mạng client lỗi không được ghi đè trạng thái server đã confirmed. Các điểm này làm rõ bảng review ban đầu.

## 8. Chia giai đoạn để triển khai và review

| Giai đoạn | Phạm vi | Điều kiện hoàn tất |
| --- | --- | --- |
| P0 — Làm chắc transaction hiện tại | Guard số slot/lock khi finalize; thứ tự khóa, callback/sweeper/cancel race; giữ existing QR/contact/ledger rules | Test lỗi slot giữa chừng và race tái hiện trước sửa, pass sau sửa; không đổi số tiền/commission |
| P1 — Inbox/receipt bền vững | Additive schema, receipt trước business apply, unique reference/digest, receipt/accounting model và backfill có bằng chứng | Crash sau commit receipt không mất tiền; callback không ACK thành công trước durable commit; đọc được cả legacy |
| P2 — Orchestrator và recovery | Saga/commands, claim/fence, external dispatch ngoài transaction, lookup UNKNOWN, retry/backoff/DLQ, sweep stuck sagas | Kill process tại từng ranh giới rồi resume; hai worker không tạo double effect |
| P3 — Compensation và read model | Unfulfilled receipts vào nghĩa vụ hoàn hiện có, receipt/allocation/refund ledger, role API, Antigravity Web/Mobile states | Kế toán xử lý bằng chứng từ, giới hạn tổng hoàn; khách thấy đúng tiền/sân/hoàn trên reload |
| P4 — Mở rộng và vận hành | Balance/direct-cash races, commission debt, sau đó metered khi đủ điều kiện; dashboard/tracing/SLO | Đối soát định lượng và failure matrix pass; không tự kích hoạt METERED hoặc payout thật |
| P5 — Rollout riêng | Shadow status → staging gateway fixture → canary theo tenant/purpose → mở dần | Review release manifest/schema/backups/rollback, không để old/new worker cùng apply một attempt |

Codex sở hữu backend/schema/API/integration tests; Antigravity sở hữu UI/visual verification sau khi contract được chốt. Mỗi phase là thay đổi nhỏ có test và bằng chứng riêng. UUID v7 là nền ID, không tự tạo saga/idempotency hoặc sửa race.

### Theo dõi và triển khai

Metrics: số/tuổi `UNKNOWN`, thời gian paid→confirmed, receipt chưa phân bổ, inbox chưa apply, lease retry, command terminal failure, refund overdue, drift inventory và ledger imbalance. Log correlation: saga/reservation/payment/order/reference, có redaction; không log khóa hay dữ liệu OTP. Ngưỡng/SLA cụ thể cần đo trên staging và thống nhất vận hành, không biến chúng thành cam kết hoàn tiền trên UI.

Backfill saga chỉ từ dữ liệu có bằng chứng, không chạy lại thu/hoàn/ghi sổ đã applied. Feature flag mặc định off; routing owner cho mỗi attempt phải duy nhất. Rollback code không xóa receipt/command đã commit; tiếp tục draining hoặc giữ review có kiểm soát. Cần đánh giá tương thích trước khi quay về JAR không hiểu state mới. Không sửa checksum migration cũ.

## 9. Nguồn đối chiếu

- [AWS saga orchestration](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/saga-orchestration.html): coordination, retry/idempotency, compensation và eventual consistency.
- [AWS transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html): business state và sự kiện commit cùng nhau; consumer phải chịu được gửi lặp.
- [payOS API](https://payos.vn/docs/api), [webhook](https://payos.vn/docs/du-lieu-tra-ve/webhook), [return URL](https://payos.vn/docs/du-lieu-tra-ve/return-url): kiểm tra đúng hợp đồng khi viết adapter. Khả năng API công khai không chứng minh merchant hiện tại được phép hoặc đã nghiệm thu payout/refund tự động.
- [Handoff hiện trạng](arena-current-system-2026-11-30.md), [luồng rental](rental-payment-workflow.md), [xác thực liên hệ](checkout-contact-verification.md), [nguyên tắc funds](payment-fund-flow-research-2026-11-30.md), [acceptance USER/STAFF](payment-roleplay-acceptance-2026-11-30.md). Ưu tiên bản release manifest đúng ngày khi triển khai; không gửi callback kiểm thử vào production.
