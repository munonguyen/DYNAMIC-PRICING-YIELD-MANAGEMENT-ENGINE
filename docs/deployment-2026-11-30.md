# ArenaPulse — triển khai ngày 30/11/2026

Trạng thái: **đã triển khai frontend S3/CloudFront và backend tương ứng**, xác minh lúc `2026-11-30T20:59:21.772559+07:00` (UTC+7).

Website: https://arenapulse.online. Release `20261130-204412`; source là worktree đang làm việc trên commit gốc `a2882374821cabca05062c0918e2b1ed805e61f4`. Không tạo commit/push trong lần triển khai này.

> Frontend mới nhất phát hành **21:41:49 ngày 30/11/2026 (UTC+7)**, release `arena-phone-input-20261130-214126`: ô điện thoại quốc tế liền khối, mã quốc gia gọn và trạng thái focus/lỗi nhất quán. Entry `index-CdsqnxK2.js`, control `contactDetails-DCdE_6ca.js`; invalidation Completed, HTML/control công khai khớp hash build lúc 21:42. Xem [manifest mới](assets/phone-input-control/release-manifest.json). Backend/JAR/Flyway không đổi trong bản này. Các bản frontend [21:24](assets/checkout-direct-payment-wording/release-manifest.json), [21:07](assets/checkout-direct-price/release-manifest.json) và bảng artifact bên dưới là lịch sử phát hành.

## Hạ tầng và artifact đã xác minh

| Hạng mục | Kết quả |
| --- | --- |
| S3 | `arenapulse-online-fe-592229131176`, vùng `ap-southeast-1` |
| CloudFront | `E1CBOJA74ST4DL` |
| Invalidation | `IC074KEKPHR0AEG8PQWCB2XZSM` — **Completed**, đường dẫn `/*` |
| Frontend entry | `/assets/index-4ihUOD7c.js` |
| Checkout chunk | `/assets/CheckoutPage-AL4rbP27.js` |
| SHA-256 HTML | `3685c18f3e4b13afe40c147b4127231375247e0640cd39401c01db6fc6733860` |
| Backend EC2 | `i-0f7bf841e79281a1a`, service `arenapulse-backend` |
| SHA-256 JAR mới | `74a76693159e5546d9534c9c5f08a2bfc5ffd18c87f2be7da8880f7fb6c16cb1` |
| Flyway | **V39 → V45**, thành công |

Đã so byte HTML, JavaScript entry, CSS và checkout chunk tải qua domain công khai với bản build local; cả ba asset trả 200 và đúng content type. Có 30 asset mới/thay đổi được upload trước, `index.html` phát hành sau khi backend đạt các kiểm tra API. Các asset cũ được giữ để phiên đang mở/rollback còn hoạt động. Bốn video multipart có nội dung không đổi đã được so hash và bỏ qua upload lại.

## Backend đi kèm

Server ban đầu chưa có `ContactVerificationService` và chỉ có migration đến V39. Frontend mới cần API xác minh liên hệ, các trường tiền tại quầy và các guard QR mới, nên backend được cập nhật trước.

Đã đối chiếu tất cả migration cũ trong JAR đang chạy với JAR mới: nội dung trùng khớp. Trước khi thay JAR, đã tạo bản sao lưu database dạng custom PostgreSQL, kiểm tra `pg_restore --list`, lưu JAR và cấu hình cũ. Sau khi khởi động lại, Flyway hoàn tất các migration V40–V45; ba cột xác thực mới có mặt trong database.

- API tìm sân trên backend và qua domain: **HTTP 200**.
- API mới `/api/v1/account/checkout-contact`: từ 404 trước triển khai thành **401 khi chưa đăng nhập**, đúng yêu cầu bảo vệ endpoint.
- Service khởi động và hoạt động sau thay artifact, không phải chỉ upload JAR lên ổ đĩa.
- Chưa tạo đơn, giả callback, gửi OTP hoặc chuyển tiền để thử trên production.

`/actuator/health` tại backend cổng 8085 trả **503 cả trước và sau triển khai**; đây là trạng thái phụ thuộc có sẵn, chưa được xử lý trong release này. API nghiệp vụ trả 200 được dùng để xác minh ứng dụng phục vụ yêu cầu. `/actuator/health` trên domain bị rule SPA đưa về S3 nên không dùng HTTP 200 tại đường dẫn công khai đó làm bằng chứng backend khỏe.

## Kiểm tra giao diện công khai

Chrome với hồ sơ riêng đã mở chính domain production, không dùng fixture HTML. Trang desktop và mobile 390px render, không ghi nhận exception JavaScript chưa xử lý; mobile có `scrollWidth = innerWidth = 390`.

- [Ảnh desktop](assets/deployment-2026-11-30/desktop.png).
- [Ảnh mobile](assets/deployment-2026-11-30/mobile.png).
- [Kết quả browser smoke](assets/deployment-2026-11-30/browser-smoke.json).
- [Manifest artifact, hash và invalidation](assets/deployment-2026-11-30/release-manifest.json).

Không coi smoke test không đăng nhập này là bài kiểm thử giao dịch ngân hàng thật hay gửi OTP thật. Kết quả nghiệp vụ cô lập trước triển khai ở [báo cáo acceptance](payment-roleplay-acceptance-2026-11-30.md).

## Cấu hình còn thiếu để dùng OTP/thanh toán thật

Server hiện **chưa có MAIL_USERNAME/MAIL_PASSWORD hoặc Twilio account/token**. Vì vậy khách chưa có chứng cứ xác thực liên hệ sẽ chưa hoàn tất bước OTP để chốt thanh toán. Tính năng giữ nguyên cơ chế từ chối khi chưa xác thực, không bật bypass hay trả mã giả. Cần cấu hình một kênh gửi thật rồi xác minh gửi/nhập OTP trước khi coi checkout hoạt động đầy đủ.

Danh sách gateway công khai vẫn là `VIETQR_NAPAS`, `MOMO_WALLET`; hai dịch vụ sandbox fixture của chúng đang chạy trên EC2. **Chưa kích hoạt thu tiền thật, chưa có VNPAY khả dụng trong danh sách provider**, chưa xác nhận dịch vụ ngân hàng ký quỹ hoặc chi trả thật. Triển khai mã không đồng nghĩa kích hoạt các dịch vụ này.

## Sao lưu và khôi phục

- Backend và database trước triển khai: `/opt/arenapulse/releases/20261130-204412/backup` trên EC2, thư mục quyền 700, các file backup quyền 600.
- Frontend cũ và manifest trước phát hành: `/tmp/arena-release-20261130-204412/previous-frontend` trên máy triển khai. Chỉ `index.html` có nội dung bị thay trong các key đã tồn tại; bundle cũ trên S3 không bị xóa.
- Nếu cần rollback frontend: tải lại `index.html` cũ với cache `no-cache,no-store,must-revalidate`, sau đó invalidation CloudFront.
- JAR cũ được giữ để đổi lại khi có sự cố. Không tự restore database hoặc hạ Flyway: phải đánh giá dữ liệu phát sinh trước khi khôi phục để tránh mất giao dịch.

Không thay khóa gateway, secret ký QR, SMTP/Twilio hoặc cấu hình ngân hàng hiện có.
