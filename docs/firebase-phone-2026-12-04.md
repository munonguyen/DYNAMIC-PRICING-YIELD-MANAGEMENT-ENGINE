# Firebase SMS OTP cho ArenaPulse — 04/12/2026

> **Đã được thay thế:** theo yêu cầu chủ dự án ngày 04/12/2026, mã tích hợp Firebase local đã được bỏ và luồng PHONE chuyển sang [eOTP](eotp-architecture-2026-12-04.md). Tài liệu dưới đây chỉ giữ bằng chứng lịch sử; không dùng để kích hoạt source hiện tại.

## Trạng thái đã xác minh

Đã tích hợp **source local** cho Web: xác minh số điện thoại trong hồ sơ và OTP của đơn đặt sân. Backend xác minh mã với Firebase, kiểm tra chữ ký token và lưu bằng chứng đúng người dùng/đơn. Chưa triển khai bản này lên production; Mobile Native chưa được tích hợp Firebase OTP.

**Thử dịch vụ thật lúc 11:40 ngày 04/12/2026 (UTC+7):** dùng Firebase Web SDK thật, dự án `se2-group02`, đến số người dùng yêu cầu (bản ghi chỉ giữ `+84***169`). Firebase trả **`auth/billing-not-enabled`**. Yêu cầu gửi SMS chưa được chấp nhận; chưa xác minh giao tin hoặc nhập mã thật. Đây là lỗi kích hoạt thanh toán, không phải bằng chứng số điện thoại sai. Không đổi hồ sơ ArenaPulse, không nâng gói/thay phương thức thanh toán hoặc deploy trong lần thử.

Public project configuration trả đúng project number và các Authorized domains: `localhost`, `se2-group02.firebaseapp.com`, `se2-group02.web.app`, `arenapulse.online`. Endpoint Firebase mới trên website public trả HTTP 404; cấu hình Web công khai không tự kích hoạt backend.

Bằng chứng: [lần thử thật](assets/firebase-phone-2026-12-04/live-smoke.json), [backend](assets/firebase-phone-2026-12-04/backend/summary.json), [trình duyệt cô lập](assets/firebase-phone-2026-12-04/browser/summary.json), [tổng hợp](assets/firebase-phone-2026-12-04/verification.json).

## Việc cần hoàn tất trên Firebase

1. Xử lý Cloud Billing của **đúng dự án `se2-group02`** và liên kết tài khoản thanh toán hoạt động để dùng Blaze. Ảnh trước đó có `OR_BACR2_59`; lần thử thật hiện vẫn báo billing chưa được bật. Kiểm tra [Billing của dự án](https://console.cloud.google.com/billing/linkedaccount?project=se2-group02), hoàn tất thông tin/xác minh được Google yêu cầu. Nếu lỗi tài khoản còn tồn tại, dùng hỗ trợ Cloud Billing; không coi màn hình chọn Blaze là bằng chứng nâng gói thành công.
2. Vào [Authentication → Sign-in method](https://console.firebase.google.com/project/se2-group02/authentication/providers), bật **Phone**, lưu lại. Trang **Phone Number Verification** dựa vào nhà mạng/SIM là sản phẩm khác; luồng này dùng Phone Authentication để gửi SMS.
3. Trong **Authentication → Settings → SMS region policy**, cho phép **Vietnam** nếu chỉ phục vụ số Việt Nam.
4. Trong **Authentication → Settings → Authorized domains**, giữ domain Web thực tế. `arenapulse.online` và `localhost` đã được quan sát trong cấu hình trả về. Chỉ thêm `www.arenapulse.online` nếu thực sự sử dụng hostname đó.
5. Kiểm tra và xóa toàn bộ **Phone numbers for testing** trước khi bật production. Số giả của Firebase có thể tạo token ký hợp lệ mà không có SMS thật; token không cung cấp một cờ đáng tin để backend phân biệt mọi số giả.

Không cần Firebase Admin SDK JSON/private key cho cách tích hợp này. Web config/API key là định danh công khai; không đưa service-account private key vào frontend.

## Cấu hình backend

Các biến mới mặc định **tắt**. Đặt trong môi trường chạy backend khi đã hoàn thành Billing, Console và triển khai source đã review:

```dotenv
FIREBASE_PHONE_ENABLED=true
FIREBASE_PHONE_PROJECT_ID=se2-group02
FIREBASE_PHONE_API_KEY=<API key cùng dự án, dùng được với Identity Toolkit từ server>
FIREBASE_PHONE_TEST_NUMBERS=<các số thử nghiệm đã biết, E.164, ngăn cách bằng dấu phẩy>
```

`FIREBASE_PHONE_TEST_NUMBERS` là lớp chặn bổ sung; không thay thế việc loại bỏ toàn bộ số giả trong Firebase Console. API key có giới hạn HTTP referrer cho trình duyệt có thể không dùng được từ backend; khi đó dùng API key cùng dự án với hạn chế phù hợp cho server và Identity Toolkit. Không dùng một key của dự án khác.

Không sửa `.env` hay `application.yml` trong công việc này. Source hiện có vấn đề cấu hình legacy: chọn mặc định Brevo có thể khiến hai bean SMS sender cùng xuất hiện. Nếu chạy backend local từ worktree hiện tại, `SMS_PROVIDER=SPEEDSMS` chọn một legacy sender; Web Firebase vẫn do cấu hình Firebase riêng xử lý. Việc này không xác nhận SpeedSMS gửi được tin và không cấu hình Firebase cho Mobile Native.

Web đã cài Firebase SDK và cấu hình `se2-group02` trong `frontend/src/shared/firebase/phoneVerification.ts`; không cần Analytics. Web chỉ dùng Firebase khi backend báo enabled và project khớp. HTTP 404 từ backend cũ dùng đường legacy; lỗi kiểm tra trạng thái hoặc project lệch sẽ chặn gửi.

## Luồng và hợp đồng API

Tất cả endpoint mới yêu cầu phiên đăng nhập ArenaPulse và trả `Cache-Control: no-store`:

| Thao tác | Endpoint |
| --- | --- |
| Kiểm tra kích hoạt | `GET /api/v1/account/firebase-phone/status` |
| Mở yêu cầu hồ sơ | `POST /api/v1/account/firebase-phone/request` |
| Kiểm tra mã hồ sơ | `POST /api/v1/account/firebase-phone/verify` |
| Mở yêu cầu đơn | `POST /api/v1/bookings/{reservationId}/firebase-phone/request` |
| Kiểm tra mã đơn | `POST /api/v1/bookings/{reservationId}/firebase-phone/verify` |

Request mở yêu cầu chứa `phone`; request kiểm tra chứa `challengeId`, `verificationId`, `otpCode`.

1. Backend tạo challenge pending 5 phút, gắn chủ sở hữu, số chuẩn hóa, mục đích và đơn HELD nếu checkout. Pending chưa phải bằng chứng gửi tin.
2. Web hiển thị reCAPTCHA và dùng `PhoneAuthProvider.verifyPhoneNumber` gửi SMS. Chỉ hiện bước nhập mã sau khi SDK chấp nhận yêu cầu. Web không đăng nhập Firebase, không lưu ID token/refresh token và không khởi tạo Analytics trong luồng sản phẩm.
3. Web gửi session của Firebase và mã đến backend ArenaPulse. Backend trao đổi mã với Google, kiểm tra chữ ký RS256/JWKS, issuer, audience, thời gian, provider Phone và số điện thoại.
4. Chỉ sau khi kiểm tra xong, backend ghi proof và cập nhật đúng hồ sơ hoặc contact proof của đơn. Checkout không tự đánh dấu số hồ sơ đã xác minh. Thay đổi số/đơn hoặc đóng component hủy kết quả UI đến muộn.

Giới hạn: cooldown/rate limit dùng chung challenge legacy; tối đa 5 lần gọi kiểm tra qua endpoint ArenaPulse; chặn dùng lại session, token và cùng sự kiện Firebase UID/auth_time. Đồng thời kiểm tra lại deadline/đơn sau khi Google trả kết quả. Các giới hạn này không ngăn người có Web API key gọi trực tiếp API công khai của Firebase; Firebase có cơ chế giới hạn riêng.

Session Firebase được gắn vào challenge ở lần kiểm tra đầu. Proof chứng minh quyền kiểm soát số điện thoại sau khi mở challenge và gắn kết quả vào đơn; không chứng minh SMS ban đầu được Firebase phát hành riêng cho chính đơn đó.

## Kiểm chứng và giới hạn phát hành

- **40/40** kiểm thử backend đạt: token ký RSA thật trong fixture, HTTP loopback giả lập Google, owner/purpose/reservation, expiry, attempts, cooldown, replay/concurrency, rollback và hồi quy checkout legacy. PostgreSQL dùng bản tạm cô lập; không dùng DB production.
- **11/11** kịch bản trình duyệt đạt: chạy hook/component thật với SDK/API fixture, lỗi provider, đổi số/đơn, unmount, sai project, trạng thái không sẵn sàng, legacy fallback, hạn dùng và bố cục. Tất cả request ngoài localhost bị chặn trong suite này. Suite này không chứng minh SMS thật.
- Build Web TypeScript/Vite và `git diff --check` đạt. Node 24 được dùng vì binary Node mặc định trên máy thiếu thư viện Homebrew.
- Kiểm tra thật riêng ở trên dùng SDK thật và thất bại do Billing. Không tính lần này là kiểm chứng backend ArenaPulse end to end.

Migration mới là `V59__firebase_phone_verification_proofs.sql`. Worktree còn các migration V56–V58 và nhiều thay đổi của nhiệm vụ khác chưa có release manifest chung. Khi chuẩn bị phát hành phải review toàn bộ chuỗi migration, snapshot source và tương thích triển khai; không chạy full JAR từ worktree này lên production chỉ vì các suite được chọn đã xanh.

## Chạy lại thử dịch vụ thật

The live-smoke runner and its command have been removed after the recorded fixture run. The retained evidence is under `docs/assets/firebase-phone-2026-12-04/`; any future live verification must be recreated as a reviewed, isolated task with current provider credentials.
