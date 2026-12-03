# Triển khai Turnstile ArenaPulse — 03/12/2026

Trạng thái: **đã triển khai Web/backend, bật bảo vệ và xác minh giao diện thật**. Kiểm tra cuối: `2026-12-03T12:57:09.334567+07:00` (giờ Việt Nam).

## Bản phát hành

- Backend: `arena-turnstile-20261203-123402`; SHA-256 `2099ae7db8ab625e2eb5871843ba53aeb76f3cabcecb9d8ab415ccee54ecfaa8`.
- Backend baseline thực tế: `429f64a487838ad655f9b2647b4705e367a2ace869ea0d212da81bd833ce55c7`, đã có schema **V55**. Không lấy bản V54 trong tài liệu cũ làm baseline.
- Web cuối cùng theo ảnh tham chiếu của người dùng: `arena-turnstile-20261203-125054`; index SHA-256 `5a550374421bb455e13142c7436a8e226904267ea7903bd0a367262bc623962e`.
- S3/CloudFront hiện có; invalidation cuối `IC6CNXRPTQJUJVYBKB624GUSV9`: **Completed**.
- Backend service active; API cấu hình trên cả tên miền chính và www trả `enabled: true`. Secret Key không xuất hiện trong phản hồi cấu hình.

## Giao diện theo ảnh tham chiếu

Widget thật của Cloudflare dùng giao diện sáng, dạng thanh ngang, có thương hiệu Cloudflare và nhãn “Xác minh bạn là con người”. Giữ kích thước ngang ở màn hình 360 px bằng cách tận dụng phần đệm của thẻ; desktop và 390 px cũng đã kiểm tra. Trạng thái thông thường phụ trợ được giữ cho trình đọc màn hình để giao diện gọn. Dấu tích xanh/Success do Cloudflare cấp khi xác minh thành công; ứng dụng không đặt giả trạng thái đó.

Lượt kiểm tra thật đầu tiên phát hiện lỗi loader gọi `turnstile.ready()` sau khi nạp script async/defer, bị Cloudflare từ chối. Đã tạm tắt yêu cầu Turnstile để giữ khả năng đăng nhập, sửa loader dùng sự kiện script `load`, thêm kiểm thử hồi quy với API `ready()` cố ý ném lỗi, phát hành lại Web rồi bật lại bảo vệ. Hình ảnh cuối là ảnh website thật sau bản sửa, không phải ảnh fixture.

## Phạm vi an toàn

JAR được tạo bằng cách thay đúng **2 class có sẵn** (`AuthSessionController`, `LoginRequest`) và thêm các class Turnstile vào bản JAR production tải trực tiếp. Tổng 20 class biên dịch của phạm vi này. **Mọi entry khác, thư viện và migration resource giữ nguyên byte**. Không đưa các sửa đổi OTP hoặc nghiệp vụ khác đang phát triển trong worktree vào bản phát hành.

Cấu hình Turnstile nằm riêng ở `/opt/arenapulse/config/turnstile.env`, quyền 0600, qua systemd drop-in riêng. Người dùng đã xác nhận xoay Secret Key trước khi triển khai. Kiểm tra trên process xác nhận cấu hình khớp file bảo vệ. Các file cấu hình `.env`, Google, payOS, Brevo và SpeedSMS được giữ nguyên hash.

State chống dùng lại token dùng Redis riêng, chỉ bind `127.0.0.1:6381`, volume bền vững, `noeviction`, AOF và `appendfsync always`. Không đổi Redis session/cache hiện hữu. Backend kiểm tra Redis khi bật bảo vệ và chặn đăng nhập khi state store lỗi.

## Bằng chứng xác minh

- **34 kiểm thử backend PASS**, Redis thật trên cổng loopback cô lập.
- **52 kiểm tra logic native/ticket PASS**; không phải kiểm thử thiết bị thật.
- **7 nhóm executable JAR PASS** trên PostgreSQL/Redis cô lập: đăng nhập baseline, giữ phiên cũ, bật/tắt gate, native proof dùng một lần, tài khoản pending và quyền gửi email, schema/API cũ, lỗi Redis.
- **27 kiểm tra Web đóng băng PASS**, có hồi quy script async và widget ngang 360 px.
- **47 đối tượng HTTPS** của bản Web cuối khớp SHA-256; cả apex và www đọc lại đúng index cuối.
- **8 kiểm tra trình duyệt công khai PASS**, ảnh VI ở 390/1440 px và EN ở 360 px; đã xem trực tiếp hai ảnh VI. Có widget Cloudflare thật, không tràn ngang, Google vẫn khả dụng, không ghi nhận lỗi ứng dụng không được xử lý trong lượt cuối.
- Yêu cầu đăng nhập thiếu token và đường gửi email kích hoạt thiếu quyền bị từ chối 403; token cố ý không hợp lệ cũng bị từ chối. Google status và provider PAYOS vẫn giữ hợp đồng trước đó.
- Server đọc lại schema **55**, **0 migration lỗi**; service và cấu hình tiến trình được kiểm tra.

**Giới hạn xác minh thật:** trình duyệt kiểm thử tự động hiển thị ô xác minh tương tác; không tự hoàn thành challenge. Chưa có token Cloudflare thật được chấp nhận và chưa đăng nhập tài khoản người dùng production bằng mật khẩu trong lần này. Không vượt CAPTCHA, không dùng token giả để giả lập thành công production. Màn hình dấu tích xanh cần xác minh thành công trong trình duyệt người dùng.

## Native và các giới hạn khác

Lần này phát hành **Web/backend**, không phát hành APK/AAB/iOS hoặc Expo OTA. Source native đã có luồng trình duyệt/ticket; binary cũ chưa có luồng này cần cập nhật để đăng nhập mật khẩu khi Turnstile đang bật. Google OAuth giữ luồng riêng.

Không kiểm chứng gửi email/SMS thật, thu tiền, hoàn tiền hoặc payout trong đợt này; không thay đổi cấu hình hay trạng thái nghiệp vụ của những luồng đó. Việc giữ nguyên cấu hình provider không phải bằng chứng dịch vụ đó hoạt động đầu cuối.

## Sao lưu và khôi phục

Backend baseline, DB dump đã kiểm tra bằng `pg_restore --list`, cấu hình liên quan và Web ban đầu được sao lưu tại `/opt/arenapulse/releases/arena-turnstile-20261203-123402/backup`. Web trước bản chỉnh giao diện được sao lưu riêng tại `/opt/arenapulse/releases/arena-turnstile-20261203-125054/backup/frontend-rollback.tar.gz`.

Publication index dùng ETag/If-Match; assets immutable dùng If-None-Match và không xóa asset cũ. Khi rollback phải kiểm tra hash JAR và ETag index hiện tại để tránh ghi đè bản mới hơn. Rollback JAR/config/index theo đúng baseline tương thích; không khôi phục toàn bộ DB đè dữ liệu đặt sân/thanh toán phát sinh sau đó.

Manifest và bằng chứng chi tiết nằm trong `docs/assets/deployment-turnstile-2026-12-03/`, gồm `artifact-integrity.json`, `runtime-acceptance.json`, `server-final-verification.json`, `server-final-status.json` và thư mục `horizontal-widget/`.
