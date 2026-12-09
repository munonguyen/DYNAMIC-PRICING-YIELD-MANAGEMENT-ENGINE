# Kiến trúc SMS OTP eOTP cho ArenaPulse

Ngày thực hiện: **04/12/2026, UTC+7**. Phạm vi: thay tích hợp Firebase local bằng eOTP cho xác minh PHONE trong hồ sơ và checkout Web/Mobile; giữ nguyên chính sách email và điều kiện thanh toán.

## Quyết định và trạng thái thực tế

Chọn **API SMS qua backend chung**, giữ form nhập mã của ArenaPulse. eOTP tự sinh và kiểm mã; ArenaPulse chỉ quản lý challenge gắn người dùng/mục đích/đơn và bằng chứng xác minh. Không đưa API secret xuống Web/Mobile, không dùng adapter chỉ gửi một chuỗi SMS tự sinh như SpeedSMS/Brevo.

Đã gọi **GET `/api/v1/project` thật**, bằng cặp khóa người dùng cung cấp. Kết quả: dự án số **44**, ArenaPulse, loại Web, `approved`, gói FREE, mặc định `sms`, TTL 300 giây, còn **100 lượt tặng**, đã dùng 0 trong ngày, ví 0 VND. Đây là bằng chứng khóa/dự án hợp lệ, **chưa phải bằng chứng gửi hoặc nhận SMS**. Mã `PRJ-W29K9Z`, tên miền đã xác minh và chế độ thử đang tắt là thông tin người dùng cung cấp; endpoint `/project` không trả hết các trường đó.

Chỉ thay source và cấu hình **local**, chưa commit/push/deploy hoặc đổi Billing/tài khoản eOTP. Callback URL trong cấu hình local để trống vì route mới chưa lên production.

**Live acceptance bổ sung theo yêu cầu người dùng lúc 12:34–12:35:** đã gửi đúng một SMS thật tới số được chỉ định (bằng chứng chỉ lưu `+84***169`). Nhà cung cấp báo `sent`, người dùng tự nhập mã trên trang loopback, API `/otp/verify` trả xác minh thành công, test mode false. Đọc lại dự án thấy còn **99** lượt tặng, đã dùng **1** trong ngày, ví vẫn 0 VND. Không gửi lại tự động và không thay đổi hồ sơ/đơn ArenaPulse. Đây là kiểm chứng provider bằng công cụ thử server local, chưa phải acceptance end to end của ứng dụng production.

Đã đọc toàn bộ tài liệu chính thức ở [eOTP `/docs/`](https://eotp.com.vn/docs/), gồm authentication, send/status/verify, webhook, popup, project/account management, quota/pricing và lịch sử thay đổi. URL người dùng đưa [`/app/docs`](https://eotp.com.vn/app/docs) chuyển về đăng nhập khi đọc ngoài phiên trình duyệt; không khẳng định đã đọc trang riêng trong tài khoản. Bản SDK popup công khai cũng đã được kiểm tra để đối chiếu hợp đồng. Không sao chép toàn bộ tài liệu nhà cung cấp vào repository.

## Luồng sản phẩm

```mermaid
sequenceDiagram
    participant C as Web hoặc Mobile
    participant A as Backend ArenaPulse
    participant D as PostgreSQL
    participant E as eOTP
    C->>A: Xin mã, phiên ArenaPulse + số điện thoại
    A->>D: Khóa ngắn, kiểm chủ sở hữu/rate limit, tạo pending
    D-->>A: Commit challenge local
    A->>E: otp/send, channel=sms
    E-->>A: request_id, queued hoặc sent, expires_in
    A->>D: Gắn request_id vào challenge, kiểm lại hạn/đích
    A-->>C: UUID local, hạn mã, trạng thái tiếp nhận
    C->>A: UUID local + mã người dùng nhập
    A->>D: Kiểm điều kiện, lưu attempts + VERIFYING, commit
    A->>E: otp/verify với request_id và số từ DB
    E-->>A: verified=true
    A->>D: Kiểm lại số/đơn/hạn, ghi proof và trạng thái hồ sơ atomically
    A-->>C: Hồ sơ hoặc grant của đúng đơn
```

HTTP đến eOTP chạy **ngoài transaction**, không giữ khóa tài khoản/challenge/đơn trong thời gian chờ mạng. Thứ tự khóa trong transaction ngắn là đơn (nếu có) → người dùng → challenge → metadata. Các endpoint cũ vẫn là cửa vào, nên Native không chứa SDK hay khóa eOTP.

Luồng EMAIL/SMTP, email kích hoạt tài khoản mới và đặt lại mật khẩu tiếp tục dùng mã BCrypt/email hiện có. PHONE chuyển sang eOTP khi cấu hình explicit đã bật; lỗi eOTP không tự chuyển sang SpeedSMS, Brevo hay mã sandbox. Firebase SDK, Web hook và backend endpoints Firebase local đã được bỏ. Migration V59 và bằng chứng Firebase trước đó được giữ nguyên làm lịch sử, không tái sử dụng làm bằng chứng eOTP.

## Ranh giới trách nhiệm

| Thành phần | Trách nhiệm |
| --- | --- |
| `EotpProperties` | Đọc khóa ở backend, kích hoạt explicit, từ chối số test đã biết; fingerprint API key để khóa challenge theo cấu hình tạo nó |
| `EotpClient` | Origin HTTPS cố định, hai header khóa, timeout/bounded response, phân tích đúng `ok`/status, không tự retry gửi mã |
| `EotpPhoneService` | Reserve/call/finalize bằng transaction ngắn, rate limit, binding owner/purpose/reservation/phone, tiêu thụ proof một lần |
| `ContactVerificationService` | Chọn managed PHONE hoặc legacy EMAIL, giữ các reader bằng chứng và chính sách checkout hiện có |
| `EotpCallbackService` | Kiểm HMAC trên bytes thô và cập nhật delivery; không được ghi phone verified |
| `EotpDeliveryController` | Chủ challenge được xem trạng thái gửi, server mới biết request ID của eOTP |
| `phoneApi`, `useEotpDelivery` | Web gọi backend, chờ gửi tối đa 50 giây, hiển thị queued/sent/failed và bỏ kết quả đến muộn |
| Native API client | Dùng endpoint hiện có; tăng timeout xin SMS lên 50 giây; không nhúng provider secret |

`OtpSmsSender.send(target, body)` không đủ cho eOTP: API nhà cung cấp không nhận mã tự sinh của ArenaPulse. Tách managed verification tránh trường hợp gửi mã A nhưng backend kiểm mã B.

## Dữ liệu và trạng thái

Giữ `account_verification_challenges` làm binding chuẩn: người dùng, PHONE, số E.164, PROFILE/CHECKOUT, reservation ID nếu checkout, deadline, attempts và verified time. Cột tên cũ `otp_sha256` chứa marker `EOTP:<UUID>` cho challenge eOTP; không có OTP plaintext/hash tự sinh cho nhánh này.

Migration **V60** thêm `eotp_phone_challenges`: FK challenge local, `request_id` unique, fingerprint API key, delivery state, thời điểm poll, failure code đã giới hạn, verify state, operation UUID và thời điểm provider được xác nhận thành công. Request ID không lấy từ frontend, không trả trong response ứng dụng.

| Trạng thái gửi | Ý nghĩa ở ArenaPulse |
| --- | --- |
| `starting` | Đã reserve local, chưa có kết quả gửi |
| `queued`, `sending` | eOTP đã tiếp nhận/đang xử lý, không khẳng định điện thoại nhận tin |
| `sent` | Nhà mạng đã tiếp nhận; chưa phải bằng chứng sở hữu số |
| `failed`, `expired` | Không thể hoàn tất challenge này |

| Trạng thái kiểm mã | Quy tắc |
| --- | --- |
| `WAITING` | Được bắt đầu lần kiểm tiếp theo nếu còn hạn/lượt |
| `VERIFYING` | Attempts và operation đã commit trước external call; khóa yêu cầu kiểm đồng thời |
| `VERIFIED` | eOTP xác nhận mã, transaction cuối đã ghi proof |
| `REJECTED` | Binding hoặc điều kiện không còn hợp lệ |
| `UNKNOWN` | Không chứng minh được kết quả provider; expire challenge, cần mã mới |

Nếu process chết sau bước reserve thì challenge vẫn tồn tại để rate limit, tự hết hạn. Nếu eOTP dùng mã thành công nhưng response mất hoặc transaction cuối thất bại, `/otp/status` **không khôi phục được kết quả kiểm mã** vì chỉ cho biết delivery. Backend giữ `VERIFYING` hoặc `UNKNOWN`; không nhận lại code như thành công, không suy từ HTTP 410 hay `sent`. Người dùng yêu cầu mã mới sau cooldown. Không có giao dịch phân tán với nhà cung cấp.

Khi hồ sơ xác minh thành công, challenge proof và `users.phone_verified_at` dùng cùng mốc thời gian. Checkout chỉ tạo grant 30 phút cho **đúng đơn và số**, không tự xác minh số trong hồ sơ. Điều kiện bỏ OTP khi cả email/phone hồ sơ hiện tại đã thực sự xác minh và checkout phone khớp vẫn giữ nguyên. Không thay đổi điều kiện xác nhận booking, thu tiền, ticket hay settlement.

Thông báo và secondary audit sau khi profile proof đã commit là best effort: lỗi phụ không được trả thất bại giả cho một OTP đã dùng thành công. Challenge/proof durable vẫn là bằng chứng; warning không chứa OTP, số nhận hoặc khóa. Đây không phải outbox bảo đảm gửi thông báo; có thể cần retry/outbox nếu yêu cầu vận hành sau này đòi hỏi.

## API của ArenaPulse

Các endpoint PHONE hiện có được giữ:

| Thao tác | Endpoint |
| --- | --- |
| Xin mã hồ sơ | `POST /api/v1/account/verification/request`, `channel=PHONE` |
| Kiểm mã hồ sơ | `POST /api/v1/account/verification/verify` |
| Xin mã đơn | `POST /api/v1/bookings/{id}/contact-verification/request` |
| Kiểm mã đơn | `POST /api/v1/bookings/{id}/contact-verification/verify` |
| Theo dõi gửi | `GET /api/v1/account/verification/{challengeId}/delivery` |
| Callback có chữ ký | `POST /api/v1/eotp/callback` |

Mọi endpoint ứng dụng yêu cầu Bearer session ArenaPulse. Frontend chỉ gửi UUID local và mã, không có request ID/key/secret của provider. Callback không dùng session người dùng mà bắt buộc chữ ký riêng. Theo dõi gửi trả `Cache-Control: no-store` và chỉ chủ challenge xem được.

Response xin mã thêm `deliveryStatus`. Field cũ `deliveredViaExternalChannel=true` giữ tương thích với Web/Native, nghĩa là external channel đã **tiếp nhận yêu cầu**; DB `externally_delivered` chỉ được ghi true khi kiểm mã eOTP thành công. Không dùng field client này để tạo proof. Nội dung queued không nói đã giao SMS. Native hiện hiển thị thông báo tiếp nhận từ backend và vẫn kiểm mã bình thường; theo dõi delivery chi tiết đã nối trên Web.

## Timeout, rate limit và lỗi

- Send timeout 40 giây; Web/Native chờ 50 giây. `X-Request-Id` chỉ truy vết, không phải idempotency. Không retry send tự động khi mất phản hồi, không đổi kênh âm thầm; có thể SMS đã tới dù request local thất bại.
- Verify timeout 10 giây, status 8 giây. Response provider tối đa 16 KiB ngay trong quá trình đọc; không theo redirect mang theo secret.
- Deadline local tối đa 5 phút từ reserve, đồng thời không vượt `expires_in` còn lại do eOTP trả. Chấp nhận số giây còn lại ngắn hơn 60; không nhầm với TTL tối thiểu cấu hình của provider.
- Cùng cooldown 60 giây và giới hạn 5 challenge/15 phút theo user/đích với legacy. Tối đa 5 lần kiểm qua backend; lần sai commit attempts. Concurrent verify chỉ một operation gọi eOTP.
- Dùng `phone` lấy từ DB trong `/otp/verify` để eOTP đối chiếu request. API key fingerprint khác không được dùng hoàn tất challenge cũ.
- Provider lỗi 401/402/429/5xx, JSON sai, kết quả không verified, test-mode, phone/channel khác đều không tạo proof. Không trả raw provider body/secret/mã về client hay logs. Failure code lưu nội bộ để đối chiếu; UI hiện lỗi được kiểm soát.

Giới hạn hiện tại: chưa thêm tầng rate limit riêng theo IP/thiết bị ở edge; session bắt buộc và user/target quota không thay thế toàn bộ biện pháp chống lạm dụng đa tài khoản. Hạn mức provider tính theo tài khoản eOTP dùng chung mọi dự án; không diễn giải thành hạn mức cho từng người dùng ArenaPulse.

## Callback và polling

Callback dùng HMAC-SHA256 của `timestamp + "." + rawBody` với Callback secret, so constant time; timestamp bắt buộc, lệch tối đa 300 giây. Request ID trong header phải khớp body; chỉ nhận trạng thái terminal SMS và phone phải khớp đích trong DB. Body giới hạn 16 KiB trước parse.

Duplicate hoặc callback đảo thứ tự không đổi một terminal state; poll HTTP đến muộn cũng không ghi đè terminal callback. Callback đến trước transaction gắn request ID được ACK nếu chữ ký hợp lệ nhưng không tạo dữ liệu mới; poll sau đó đối chiếu lại trạng thái. Lỗi DB sau khi chữ ký hợp lệ vẫn trả lỗi server để provider retry. Không dùng callback làm xác minh mã hoặc tạo tiền/booking.

Web poll cách 2 giây khi queued/sending, backend cache ít nhất 1 giây. Dừng khi terminal, timeout, hết hạn hoặc component đổi/đóng. Request status lỗi mạng không tự biến thành `failed`. Callback retry do provider quản lý; triển khai phải giữ route HTTPS hoạt động và đồng bộ giờ máy chủ.

## Vì sao chưa chọn popup ở bản này

Tài liệu cung cấp `/popup/session` và `/popup/result`; kết quả đã xác nhận ở server trả phone, verified time và request ID cuối. Tuy nhiên kết quả không trả một session/nonce được server xác nhận để đối chiếu session local, trong khi resend có thể thay request ID đầu. `onVerified.session` từ JavaScript không thể là bằng chứng.

Để thêm popup mà vẫn giữ binding đơn: đặt `popup_max_resend=0`, bắt buộc request ID của result bằng request ID ban đầu, phone khớp, timestamp mới, local deadline hợp lệ, unique provider proof/result digest và atomic consume. Muốn bật resend cần eOTP xác nhận hợp đồng server về session hoặc chuỗi request ID; không chỉ so phone/thời gian. Chế độ thử phải tắt và số test phải bị chặn.

Website popup chỉ chạy HTTPS đúng domain đã xác minh, cần Referrer phù hợp. Luồng API hiện tại không nhúng SDK popup và **không tự kích hoạt DEVELOPER**; không tuyên bố có lượt tích hợp thật trên domain. Mở DEVELOPER sau này là nhiệm vụ riêng có yêu cầu popup/nút/license của eOTP, không phải chỉ có cặp API key. DEVELOPER là hạn mức lớn hơn, không đồng nghĩa 20.000 SMS miễn phí.

## Cấu hình local và phát hành

Đã lưu cặp khóa dự án và Callback secret người dùng cung cấp trong **`.env.eotp.local`**, gitignored, quyền **600**. Không lặp lại giá trị trong tài liệu. Spring nạp fragment tùy chọn qua `EotpProperties`; explicit `EOTP_ENABLED=true` chọn eOTP trước cài đặt SMS legacy đã tồn tại. Không ghi đè `.env`/`.env.example` đang thuộc nhiệm vụ khác. Các giá trị SpeedSMS/Brevo cũ không được dùng gửi PHONE khi eOTP đã chọn.

Template không có secret: [`eotp.env.example`](../eotp.env.example). Các biến:

```dotenv
SMS_PROVIDER=EOTP
EOTP_ENABLED=true
EASYOTP_API_KEY=<project key>
EASYOTP_API_SECRET=<project secret>
EOTP_CALLBACK_SECRET=<callback secret>
EOTP_CALLBACK_URL=
FIREBASE_PHONE_ENABLED=false
SPEEDSMS_ENABLED=false
```

Chạy local bằng [`scripts/run-with-eotp.sh`](../scripts/run-with-eotp.sh), mặc định `mvn spring-boot:run`, hoặc truyền lệnh Java phù hợp. Script export override để tránh legacy provider trong `.env`; không echo giá trị khóa. Cấu hình trong service manager/secret store khi deploy phải dùng cùng tên biến, tuyệt đối không dùng tiền tố `VITE_`/`EXPO_PUBLIC_` cho secret.

Trước khi phát hành:

1. Cài đặt gửi eOTP phải là **SMS**, **6 chữ số (`digits`)**, TTL **300 giây**, **test mode tắt**. `/project` xác minh default SMS/TTL nhưng không công bố độ dài/kiểu mã; cần đối chiếu Console trước live acceptance. Backend chặn số test công khai của eOTP ngay cả khi test mode bị bật sau này và từ chối cờ test trong response.
2. Review chuỗi migration chưa phát hành **V56–V60** và snapshot dirty source. Không suy từ HEAD hoặc suite đã xanh rằng toàn bộ worktree phù hợp deploy. V59 lịch sử giữ nguyên, V60 additive.
3. Bảo đảm timeout proxy/API đủ hơn 50 giây và route mới đến đúng backend; không để frontend timeout 12 giây cũ trên nhánh PHONE.
4. Deploy backend rồi Web, kiểm API không anonymous, secret không có trong artifacts. Native cần build/OTA phù hợp để nhận timeout mới; chưa phát hành binary/OTA trong nhiệm vụ này.
5. Khi callback route đã triển khai, đặt `EOTP_CALLBACK_URL=https://arenapulse.online/api/v1/eotp/callback`; chưa có route thì để trống và poll. Callback không được redirect.
6. Chỉ sau đó thử một SMS thật đến số được chủ số cho phép, nhập mã, đối chiếu trạng thái/proof và mới kết luận vận hành. Không dùng fixture hoặc mã thử để xác nhận production.

Khóa đã xuất hiện trong cuộc trò chuyện; nên tạo secret mới trước production và cập nhật kho bí mật. Không tự rotate trong lượt này vì sẽ vô hiệu khóa hiện tại. Callback secret cần xử lý theo quy trình eOTP nếu muốn thay.

## Tên thương hiệu trong SMS

Người dùng đã cung cấp ảnh SMS có sender hiển thị `Phanmemvhg` và tiền tố nội dung cùng tên. API `/otp/send` và cài đặt gửi được công bố không có trường chọn `sender`/`brandname` hoặc truyền template nội dung tùy ý. Đổi `project.name` thành ArenaPulse không phải thao tác đổi sender tại nhà mạng.

Muốn hiển thị **ArenaPulse** ở tên người gửi, cần eOTP/ViHAT xác nhận hỗ trợ cấp Brandname riêng và thủ tục áp dụng cho dự án `PRJ-W29K9Z`. Muốn chỉ đổi tiền tố nội dung cũng cần họ hỗ trợ template; source hiện tại không tự đặt được phần này. Trang chủ eOTP quảng bá gửi không cần đăng ký sender riêng, nhưng điều đó không chứng minh gói hiện tại cho tùy chọn thương hiệu riêng. Chưa có xác nhận chính thức về khả năng/chi phí cấp Brandname riêng; không tự thêm một tham số API không có trong hợp đồng hoặc hứa đổi được bằng code.

## Bằng chứng kiểm thử

Các suite backend dùng PostgreSQL 18 tạm và loopback/mock eOTP; không nạp `.env.eotp.local` trong snapshot kiểm thử, không gọi nhà mạng, không dùng DB/payment production. Bao phủ JSON/HTTP vendor, thiếu/sai response, sandbox, queued/sent, không retry, owner/purpose/đơn, attempts, cooldown, concurrency, expiry đổi số/hold giữa HTTP, request ID reuse, webhook giả/trùng/đảo thứ tự, rollback sau provider consume và lỗi thông báo phụ. Có hồi quy SMTP/email/signup/reset/checkout legacy.

Web fixture chạy hook/component thật với API giả, chặn mọi mạng ngoài localhost; bao phủ queued/sent không tạo proof, lỗi gửi/kiểm, đổi số/đơn/unmount, chờ quá 12 giây và bố cục 390/1440. Đây là kiểm thử mã nguồn/giao diện, không phải chứng cứ SMS thật hay camera/thiết bị vật lý.

Kết quả cuối: **89/89 backend**, **12/12 browser**, build Web và typecheck Mobile đạt. Kết quả/hash source: [verification.json](assets/eotp-2026-12-04/verification.json). [Backend](assets/eotp-2026-12-04/backend/summary.json), [Web browser](assets/eotp-2026-12-04/browser/summary.json), [preflight dự án thật](assets/eotp-2026-12-04/project-preflight.json), [test SMS thật](assets/eotp-2026-12-04/live-smoke.json). Build Web và typecheck Mobile dùng Node 24; warning kích thước chunk cũ không thuộc thay đổi OTP.
