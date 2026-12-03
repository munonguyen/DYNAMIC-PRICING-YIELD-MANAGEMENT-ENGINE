# Turnstile trước khi tạo tài khoản — 03/12/2026

Trạng thái: **đã triển khai Web/backend và bật bảo vệ đăng ký**, xác minh cuối `2026-12-03T14:08:48.986054+07:00` (giờ Việt Nam). Release `arena-registration-20261203-135704`. Nguồn, artifact và production được ghi riêng trong manifest dưới `docs/assets/registration-turnstile-2026-12-03/`.

## Phân chia trách nhiệm

| Thành phần | Trách nhiệm |
| --- | --- |
| `TurnstileVerifier` | Gọi Cloudflare Siteverify, kiểm tra success/hostname/action/thời gian/cData, đặt chỗ token chống dùng lại. |
| `TurnstileProofVerifier` | Một đường xác minh token Web hoặc native proof theo mục đích do server chọn. |
| `TurnstileNativeChallengeService` / `TurnstileNativeTickets` | Điều phối challenge native; ký ticket có purpose, giữ URL fragment hai tham số tương thích với luồng cũ. |
| `TurnstileStateStore` / `TurnstileRedisAccess` | Lưu và tiêu thụ proof nguyên tử; quản lý kết nối Redis bảo mật riêng. |
| `RegistrationEmailApprovalStore` / `RegistrationEmailProtection` | Quyền tiếp tục gửi email gắn với credential, TTL 5 phút, tối đa 5 lần; không phải phiên đăng nhập. |
| `AccountRegistration` | Xác minh trước khi bắt đầu transaction cơ sở dữ liệu. |
| `PendingAccountRegistration` | Tạo tài khoản pending và cấp quyền tiếp tục; lỗi lưu quyền gây rollback tài khoản, không trả về tài khoản dở dang. |
| `RegistrationController` | Endpoint đăng ký và xác thực email mỏng; không chứa xác minh provider hoặc persistence. |
| Web `authentication.ts` / `useTurnstileProtection.ts` | Chuẩn bị và kiểm tra hợp đồng đăng ký; quản lý policy/token/reset ngoài trang giao diện. |
| Native `protectedAuthentication.ts` | Dùng chung điều phối challenge cho đăng nhập và đăng ký, retry có giới hạn. |

Không bổ sung logic Turnstile vào `AuthService`; class đó giữ nguyên byte trong artifact production. Controller session được thu gọn bằng cách chuyển các endpoint đăng ký/email sang controller riêng. Không sửa migration, provider thanh toán, logic đặt sân hoặc cấu hình SMTP/SMS của production.

## Luồng và tương thích

- Khi bật `TURNSTILE_REGISTRATION_ENABLED`, Web dùng action `register`; backend xác minh trước khi gọi logic tạo tài khoản. `register_native` được ký trong ticket và kiểm tra cả lúc hoàn tất challenge lẫn tiêu thụ proof trong Redis.
- Đăng ký thành công trả identity `PENDING_VERIFICATION`, không cấp access token. Client chuyển thẳng sang bước email hiện hữu; người dùng bấm gửi mã và nhập OTP thật, không tái dùng token đăng ký ở `/auth/login`.
- Trong giai đoạn đăng ký chưa bật gate nhưng đăng nhập đã bật, Web/native mới còn nhánh tương thích luồng cũ để nhận email continuation đúng cách. `/config` giữ nguyên `action: login`, bổ sung boolean `registrationEnabled`; Site Key xuất hiện khi ít nhất một gate bật. Cả hai gate đều có kiểm tra cấu hình/Redis tương ứng.
- Token sai, thiếu, hết hạn, sai mục đích hoặc dùng lại đều bị từ chối. Tài khoản trùng không nhận thêm quyền gửi email. Lỗi state store chặn xử lý; không có nhánh dựa vào User-Agent, Origin hay verification flag do client tự khai.
- Native source đã cập nhật nhưng lần phát hành này không xuất bản APK/AAB/iOS hay OTA. Binary cũ không có đăng ký được bảo vệ cần được cập nhật. Tab Web đang mở bản cũ cần tải lại để nhận action đăng ký mới.

## Kiểm chứng

- 43 test backend: 0 lỗi, 0 thất bại, 0 bỏ qua; có Redis cô lập thật, concurrency/replay, input validation và endpoint contract.
- 58 kiểm tra logic native/browser-ticket: challenge URL, purpose, retry một lần, đăng ký trả pending trực tiếp, tài khoản trùng, expiry, loader và token lifecycle.
- 31 kiểm tra giao diện trên Web build đóng băng: VI/EN, 360/390 px, loader async không gọi `ready()`, token hết hạn/lỗi/dùng lại, chuyển tab, bước email và tương thích khi registration gate chưa bật. Ảnh bước OTP 360 px đã được xem trực tiếp.
- 12 nhóm chạy đúng production-derived executable JAR trên PostgreSQL/Redis/SMTP loopback dùng một lần: giữ phiên cũ, gate bật/tắt, cross-purpose/replay, đăng ký → SMTP fixture → kích hoạt, account conflict, rollback khi DB lỗi và rollback khi Redis từ chối riêng email continuation. Kiểm tra cuối xác minh đúng namespace email key.
- Web build TypeScript/Vite và native TypeScript đạt. Không cộng các lần chạy lại vào số kiểm tra độc lập; `validation-summary.json` tổng hợp các nhóm đã hoàn tất qua các lượt có mục tiêu. Fixture được sửa khi giả định khác API/UI hiện có; gói JAR thiếu `LoginRequest` được phát hiện, sửa và kiểm chứng lại trước triển khai.

Đây là kiểm thử bằng provider/SMTP fixture và state native chỉ chuẩn bị trong Redis dùng một lần. Chưa chứng nhận token Cloudflare thật được chấp nhận hoặc gửi OTP/email production đầu cuối. Không tạo tài khoản/đơn/giao dịch hoặc gọi callback giả lên production.

## Artifact, rollout và khôi phục

Backend dựa trên JAR production SHA-256 `2099ae7db8ab625e2eb5871843ba53aeb76f3cabcecb9d8ab415ccee54ecfaa8`, schema V55. Artifact đăng ký SHA-256 `0ec0fe5150a73de310256033fdd3b880df23b89825737801fb3b0615770a1990` chỉ thay 17 class hiện có và thêm 12 class; mọi entry khác, dependencies, `AuthService` và migration giữ nguyên byte.

Rollout có kiểm tra checksum/khóa deploy: backend với login gate giữ bật và registration gate tắt → Web mới → kiểm tra hash qua CDN → bật registration gate. Publication dùng ETag/If-Match cho index và tệp bridge; asset immutable không bị xóa. Cấu hình provider khác giữ nguyên hash, Secret Key chỉ ở file server quyền 0600.

Bản sao JAR, cấu hình Turnstile, DB dump đã kiểm tra `pg_restore --list`, cùng frontend rollback được lưu tại `/opt/arenapulse/releases/arena-registration-20261203-135704/backup`. Khi rollback phải kiểm tra current JAR SHA/index ETag để không đè bản mới hơn; phục hồi JAR/config/index đúng bộ, không phục hồi toàn bộ database đè dữ liệu phát sinh.

## Xác minh production sau phát hành

- Service active; cấu hình thực tế của process có cả login/registration gate bật. Cấu hình Turnstile và Secret Key giữ nguyên ngoài flag đăng ký mới; `.env`, Google, payOS, Brevo, SpeedSMS và systemd drop-in giữ nguyên hash.
- 47 đối tượng Web công khai khớp SHA-256. Index của cả apex và www khớp bản đóng băng. CloudFront invalidation `I1FYGC6P97LL63HJ60OY1V7R29` Completed.
- 14 kiểm tra API công khai đạt: policy cả hai gate, không lộ Secret Key, index, chặn thiếu proof ở đăng nhập/đăng ký/email challenge, token đăng ký cố ý sai bị từ chối, Google/PAYOS giữ hợp đồng.
- 13 kiểm tra trình duyệt công khai đạt trên đăng ký VI/EN ở 390/1440/360 px; widget thật của Cloudflare, không tràn ngang, không có exception ứng dụng chưa xử lý. Đã xem trực tiếp ảnh VI 390 px và EN 360 px. Bài kiểm tra không truy cập shadow root đóng của provider, không sửa callback hay vượt CAPTCHA.
- Server đọc lại schema V55, 0 migration lỗi. Không tạo tài khoản/OTP/giao dịch thật và không hoàn thành challenge tương tác; kết quả này không phải chứng nhận end-to-end Cloudflare hoặc giao email production.

Bằng chứng: `release-manifest.json`, `artifact-integrity.json`, `validation-summary.json`, `server-install-result.json`, `server-enable-result.json`, `server-final-verification.json`, `public-api-verification.json`, `public-artifact-verification.json`, `browser-public.json` và ảnh `public-register-*` trong thư mục bằng chứng.
