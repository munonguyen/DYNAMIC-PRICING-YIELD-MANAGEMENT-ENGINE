# Turnstile cho đăng nhập ArenaPulse — 03/12/2026

> Cập nhật 03/12/2026: đăng ký cũng đã được bảo vệ trước khi tạo tài khoản, qua release `arena-registration-20261203-135704`. Xem [thiết kế module, kiểm thử và biên bản đăng ký](registration-turnstile-2026-12-03.md); các số liệu bên dưới ghi lại lượt phát hành đăng nhập trước đó.

## Phạm vi

Web sử dụng widget Cloudflare Turnstile thật cho đăng nhập mật khẩu. Backend xác minh token trước khi gọi `AuthService.login`; không miễn kiểm tra dựa vào User-Agent, Origin hoặc cờ nền tảng do client gửi. Google OAuth giữ luồng riêng. Đây không phải Cloudflare Access/Zero Trust.

Widget dùng giao diện sáng, dạng ngang `flexible`, `appearance: always`. Ở màn hình 360 px, vùng widget được nới trong phần đệm của thẻ để đủ chiều rộng tối thiểu 300 px; màn hình quá hẹp vẫn có chế độ compact. Nhãn VI/EN là “Xác minh bạn là con người” / “Let us know you're human”. Logo, trạng thái và dấu tích thành công do widget Cloudflare hiển thị; ứng dụng không dựng trạng thái thành công giả.

## Tải script

Script được nạp một lần bằng `async/defer`; sự kiện `load` xác nhận API đã có thể dùng. Không gọi `turnstile.ready()` sau khi nạp theo cách này: API Cloudflare hiện tại từ chối thao tác đó với lỗi 3857. Bộ kiểm thử trình duyệt có tình huống provider mô phỏng ném lỗi nếu `ready()` bị gọi, để ngăn tái phát lỗi này.

Token bị xóa khi hết hạn, provider báo lỗi, gửi đăng nhập hoặc widget bị tháo. Lỗi cấu hình không làm client tự bỏ qua bảo vệ; người dùng có nút thử lại. Thông báo trạng thái thông thường vẫn có cho trình đọc màn hình, còn giao diện trực quan giữ khung Cloudflare gọn như ảnh tham chiếu.

## Kiểm tra phía server

- Gọi Siteverify qua HTTPS với Secret Key chỉ có trên backend; kiểm tra boolean `success`, hostname chính xác, action và thời điểm phát hành.
- Kiểm tra dùng lại token trước khi gọi provider; sau xác minh thành công phải đặt chỗ token bằng thao tác Redis nguyên tử trước khi kiểm tra mật khẩu.
- Production dùng Redis riêng ở `127.0.0.1:6381`, `noeviction`, AOF và `appendfsync always`, không thay Redis phiên/cache đang có. Khi bật bảo vệ, backend kiểm tra Redis lúc khởi động; lỗi lưu trữ trong quá trình chạy phải chặn đăng nhập.
- `/auth/email/challenge` cũng có kiểm tra để không trở thành đường dò mật khẩu bỏ qua Turnstile. Sau một lần đăng nhập đã xác minh Turnstile và đúng mật khẩu của tài khoản chờ kích hoạt, server cấp quyền gửi lại email có thời hạn, gắn với thông tin đăng nhập và giới hạn số lần.

## Native

Source Expo mở trình duyệt hệ thống đến trang `/auth/turnstile.html`. Ticket có chữ ký gắn với challenge, proof băm, username băm và hạn dùng. Bắt đầu challenge chưa tạo state Redis; chỉ challenge đã được Siteverify chấp nhận mới tạo state. Proof chỉ được tiêu thụ một lần; không đưa password hoặc proof vào URL mở trình duyệt.

**Binary native cũ chưa có luồng này sẽ không đăng nhập mật khẩu được khi server yêu cầu Turnstile.** Lần phát hành này không xuất bản APK/AAB/iOS hoặc Expo OTA; cần phát hành bản native tương thích nếu đang phân phối binary cũ. Web trên điện thoại dùng bản Web đã triển khai.

## Cấu hình

Xem `.env.turnstile.example`. Site Key được công khai qua API cấu hình; Secret Key không được trả về frontend. Production tải cấu hình từ `/opt/arenapulse/config/turnstile.env` (0600) qua systemd drop-in riêng. Không chép đè `.env`, Google, payOS, Brevo hoặc SpeedSMS đang có.

Người dùng đã xác nhận đổi Secret Key từng xuất hiện trong ảnh và cập nhật `.env` trước khi chuyển cấu hình mới qua SSH. Không ghi lại khóa vào tài liệu, manifest hoặc log kiểm thử.

## Bằng chứng

- 34 kiểm thử backend, gồm Redis thật trên cổng loopback của container dùng một lần.
- 52 kiểm tra logic native/ticket phía client.
- 7 nhóm chạy đúng executable JAR với PostgreSQL/Redis cô lập, gồm giữ phiên cũ, chặn thiếu proof, chống dùng lại proof, luồng tài khoản chờ kích hoạt và lỗi Redis.
- 27 kiểm tra trình duyệt trên bản Web đóng băng, gồm giao diện ngang 360 px và hồi quy tải script async.

Các kiểm thử provider giả, state native được chuẩn bị trong Redis cô lập và ảnh fixture chỉ là kiểm thử cục bộ; không phải token Cloudflare thật hay bằng chứng đăng nhập production. Kết quả website thật và phát hành được ghi riêng trong `docs/deployment-turnstile-2026-12-03.md` và thư mục bằng chứng tương ứng.
