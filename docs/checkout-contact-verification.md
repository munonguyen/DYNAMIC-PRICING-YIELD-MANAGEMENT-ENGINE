# Xác thực liên hệ tại checkout

> **Chính sách source hiện hành — 02/12/2026 (UTC+7), chưa phát hành:** yêu cầu mới của chủ dự án thay thế quy tắc chỉ dùng email ở các ghi chú lịch sử bên dưới. Không dùng mô tả source này để suy ra hành vi production V45.

## Chính sách hiện hành: hồ sơ riêng, thanh toán theo SĐT

- Đăng ký bằng mật khẩu tạo tài khoản `PENDING_VERIFICATION`; phải xác thực email đăng ký bằng OTP gửi thực tế trước khi nhận phiên đăng nhập đầy đủ. Google đăng nhập dùng chứng cứ email đã được OIDC kiểm tra, không coi một timestamp cũ là Google proof.
- Hồ sơ cho sửa email, SĐT và mật khẩu. Đổi liên hệ cần mật khẩu hiện tại hoặc một phiên Google được backend xác nhận vừa đăng nhập trong 5 phút. Thay đổi email/SĐT xoá chứng cứ xác thực của đúng thông tin đó và hết hạn mã còn chờ; phải xác thực giá trị mới. Email và SĐT được xác thực độc lập.
- **Không nhập lại OTP khi thanh toán nếu cả email và SĐT đang lưu trong hồ sơ đều có chứng cứ xác thực thật, đồng thời SĐT nhận sân chuẩn E.164 trùng SĐT đã xác thực.** Chỉ một trong hai thông tin được xác thực chưa đủ để miễn OTP. Chứng cứ hồ sơ dùng lại cho các lần đặt tiếp theo cho đến khi liên hệ thay đổi.
- Các trường hợp còn lại dùng **OTP SMS gửi tới SĐT nhận sân**, gắn với đúng người dùng và reservation. Sửa số nhận sân làm mất điều kiện dùng lại chứng cứ cũ. Checkout không gửi OTP email và không yêu cầu xác thực email trước khi xác thực SĐT.
- Email nhận vé/QR lấy từ **email hiện tại đã xác thực trong hồ sơ**. Trường email ở checkout chỉ đọc và không bắt buộc để thanh toán; dữ liệu email tuỳ ý do client gửi không được dùng làm người nhận. Chưa có email hợp lệ thì không xếp hàng gửi email, vé trong tài khoản vẫn theo quyền/chính sách thanh toán như trước. Khi gửi lại, backend kiểm tra email hồ sơ hiện tại; đổi sang email chưa xác thực không được nhận vé.
- Backend tự kiểm tra mọi điều kiện; các cờ `emailVerified`, `phoneVerified` tự khai không có giá trị cấp quyền. Các cổng VietQR/MoMo/VNPAY và xác nhận trả tại sân dùng chung guard.

## Chứng cứ, API và chống tranh chấp

`ContactVerificationService` chấp nhận hồ sơ có OTP `PROFILE`/`REGISTRATION` khớp người dùng, kênh, giá trị hiện tại, thời điểm verified và `externally_delivered=true`; email Google cần nguồn `GOOGLE_OIDC` do backend ghi sau kiểm tra OIDC. Migration V48 không nâng timestamp legacy/sandbox thành chứng cứ thật.

OTP có hiệu lực 5 phút, chờ ít nhất 60 giây khi gửi lại, tối đa 5 yêu cầu/15 phút theo tài khoản và đích nhận, tối đa 5 lần thử mỗi mã. Lưu BCrypt, không trả OTP trong response. Chứng cứ checkout có hiệu lực 30 phút, đúng PHONE và reservation/đích nhận; chỉ dùng một lần để xác thực mã. Bản chốt đơn lưu nguồn `PROFILE` hoặc `CHECKOUT` trong `policy_snapshot.contactVerification`; đơn đã xác nhận giữ chứng cứ liên hệ đã chốt cho lần thanh toán số dư, không tự chuyển chứng cứ sang đơn khác.

| API | Mục đích |
| --- | --- |
| `POST /api/v1/auth/email/challenge` | Kiểm tra username/password tài khoản pending rồi gửi OTP email đăng ký |
| `POST /api/v1/auth/email/verify` | Xác thực email, kích hoạt tài khoản và cấp session; chống dùng lại |
| `POST /api/v1/account/verification/request` và `/verify` | Xác thực EMAIL hoặc PHONE hiện tại đã lưu ở hồ sơ |
| `POST /api/v1/bookings/{id}/contact-verification/request` và `/verify` | PHONE OTP cho một đơn đang `HELD` |
| `GET /api/v1/account/checkout-contact` | Liên hệ và trạng thái xác thực do backend kiểm chứng để tự điền |

Lock giao dịch thuộc backend: chọn sân vật lý có khoá hàng, ràng buộc PostgreSQL chống khoảng thuê chồng nhau, cập nhật tồn nguyên tử và idempotency. Không giữ transaction DB trong lúc khách nhập OTP hoặc thao tác ngân hàng. Giao diện mô tả khả dụng/phiên đặt đã hết hạn/thử khung giờ khác; không trình bày lock kỹ thuật như thao tác của khách. Không thay đổi điều kiện thu tiền, callback, staff receipt, giá thuê/hoa hồng đã chụp hoặc chính sách cấp vé.

## Xác minh và giới hạn của lần sửa 02/12/2026

Các kiểm thử dùng PostgreSQL tạm, SMTP GreenMail cục bộ và bộ gửi SMS giả lập; không gửi OTP thật, không gọi callback ngân hàng production. Backend migration/source và Web/Native phải phát hành tương thích. Chưa có bằng chứng kênh SMS/SMTP production gửi-nhận được hoặc lần sửa này đã lên S3/EC2. Nếu chưa cấu hình được kênh thật, hệ thống báo chưa sẵn sàng và không tạo chứng cứ giả để vượt bước xác thực.

[Kết quả kiểm chứng cuối](assets/contact-policy-2026-12-02/validation.json): 98 kiểm thử backend trọng tâm đạt, một ca browser của bộ payment được bỏ qua; 22 kiểm tra React/browser fixture đạt; Web build và Native typecheck đạt. Bộ V3 Marketplace mở rộng đạt 10/17 và còn 7 lỗi query binding/fixture giờ sân, được ghi rõ trong báo cáo; không tuyên bố toàn bộ worktree đạt. [Desktop hồ sơ đã xác thực](assets/contact-policy-2026-12-02/desktop-profile-verified.png), [mobile cần SMS OTP](assets/contact-policy-2026-12-02/mobile-phone_only-vi.png), [đăng ký email OTP](assets/contact-policy-2026-12-02/mobile-registration-otp.png). Bằng chứng browser cũ bên dưới mô tả bản cũ, không chứng minh giao diện hoặc OTP hiện tại đã phát hành.

## Lịch sử trước yêu cầu 02/12/2026 — không dùng làm chính sách hiện hành

Đã triển khai mã ngày **30/11/2026**; xem [biên bản deploy](deployment-2026-11-30.md). **Kênh gửi OTP thật trên server chưa có cấu hình** nên chưa thể coi luồng OTP production đã sẵn sàng. Áp dụng cùng luồng trả cọc, trả đủ online và xác nhận trả tại sân. Tham chiếu [thanh toán/quyết toán](rental-payment-workflow.md).

## Trải nghiệm đã triển khai

- Họ tên tối thiểu hai từ, hỗ trợ chữ có dấu và tên quốc tế có dấu nối/dấu nháy; chặn số, HTML và ký tự không thuộc cấu trúc tên. Đây là kiểm tra định dạng, chưa phải chứng minh danh tính pháp lý/KYC.
- Chọn quốc gia cho số điện thoại, kiểm tra bằng metadata libphonenumber đầy đủ và chuẩn hóa E.164 trước khi gửi API. Email hỗ trợ Gmail và các miền hợp lệ khác.
- Tự điền tên, điện thoại, email từ hồ sơ. Phản hồi tải hồ sơ đến chậm không ghi đè trường khách đã sửa.
- Email đã xác thực và trùng email checkout là điều kiện bắt buộc để chốt đơn. Xác thực SĐT không thay thế được email.
- Nếu email checkout khác email hồ sơ đã xác thực, khách nhập OTP email gắn với đơn ngay tại checkout. Luồng này không đổi email đăng nhập hay âm thầm ghi đè hồ sơ.
- SĐT vẫn có thể nhập/sửa trong hồ sơ và checkout. OTP SĐT ở hồ sơ là tùy chọn, chỉ mở sau khi email hồ sơ đã xác thực; xác thực SĐT checkout không được dùng để chốt đơn.
- Đổi email đã xác thực sẽ yêu cầu xác thực email mới. Đổi SĐT đặt lại xác thực SĐT; email đã xác thực vẫn là điều kiện bắt buộc để đặt sân.
- Khi email chưa được xác thực hoặc kênh gửi email chưa sẵn sàng, không cho chốt đơn, dù SĐT đã xác thực. Không có nhánh bỏ qua bằng SMS.

Ảnh từ fixture UI tách biệt, không phải bằng chứng đã deploy:

- [Desktop](assets/checkout-contact-verification/desktop.png).
- [Mobile](assets/checkout-contact-verification/mobile.png).

## Ràng buộc phía server

`ContactDetailsValidator` kiểm tra họ tên, email và số điện thoại quốc tế. `ContactVerificationService` dùng chung cho hồ sơ và checkout. Chỉ chứng cứ email khớp chính xác email lưu trong hồ sơ hoặc email gắn với reservation mới cho phép chốt đơn. VietQR/MoMo đi qua `BookingOrchestratorService.beginQrPayment()`; VNPAY đi qua bước cập nhật liên hệ đã xác thực; trả tại sân kiểm tra trước khi xác nhận. Chưa có chứng cứ email phù hợp thì không tạo payment mới hoặc cấp vé.

OTP có hiệu lực tối đa 5 phút, gửi lại sau tối thiểu 60 giây, tối đa 5 yêu cầu trong 15 phút theo người dùng và đích nhận, tối đa 5 lần thử mỗi mã. Khóa hàng người dùng/challenge và advisory lock đích nhận ngăn vượt giới hạn khi gọi đồng thời. Mã gửi lại làm hết hạn mã chưa dùng trước đó của cùng người dùng/kênh.

Mã được sinh bằng `SecureRandom`, lưu hash BCrypt trong cột có tên lịch sử `otp_sha256`, không trả mã trong response hay ghi log. Không có nhánh sandbox để mở thanh toán. Bộ đếm nhập sai vẫn commit khi API trả lỗi; lỗi gửi của nhà cung cấp vẫn được tính vào hạn mức nhưng không tạo chứng cứ sử dụng được.

Challenge phân biệt `PROFILE` và `CHECKOUT`; challenge checkout gắn `user_id`, `reservation_id`, kênh và đích nhận đã chuẩn hóa. Chỉ chấp nhận mã sau khi bộ gửi thật đã nhận yêu cầu thành công. OTP đúng chỉ dùng được một lần; kiểm thử đồng thời xác nhận một request thành công, request còn lại bị từ chối.

Chứng cứ checkout đã xác thực có hiệu lực 30 phút và chỉ cho đơn/đích nhận tương ứng. Bước chốt đơn truy vấn lại chứng cứ server, không nhận cờ verified hoặc token tự khai từ frontend. Chứng cứ được lưu vào `reservations.policy_snapshot.contactVerification` với nguồn, kênh, đích nhận, thời điểm và challenge ID nếu xác thực ngay tại checkout.

Mọi lượt giữ mới đều ở `HELD`, kể cả cọc 0%; khách phải hoàn tất thông tin và chốt đơn trước khi được cấp vé. Các lịch/giao dịch đang có không bị tự hủy. Xác thực email là bắt buộc; xác thực SĐT không thay thế được. Xác thực liên hệ không thay thế kiểm tra quyền sở hữu, chính sách giá/cọc, KYC ngân hàng chủ sân, hạn mức phí, xác nhận cổng, biên nhận tại quầy hay sổ cái.

## Hồ sơ cũ và migration

Flyway `V45__verified_checkout_contacts.sql` thêm mục đích, đơn liên quan, bằng chứng gửi ngoài và chỉ mục tra cứu/rate limit. Các challenge cũ mặc định `externally_delivered=false`: vì không phân biệt chắc chắn OTP thật và mã sandbox trước đây, timestamp verified cũ đơn lẻ không đủ mở thanh toán. Khách cần xác thực lại một kênh một lần; sau khi xác thực hồ sơ bằng luồng mới thì tái sử dụng được cho các lần đặt tiếp theo.

Đổi email đăng nhập trong hồ sơ vẫn yêu cầu mật khẩu hiện tại. Xác thực tại checkout có thể dùng địa chỉ nhận vé khác mà không đổi email đăng nhập. Đổi số/email hồ sơ đặt lại trạng thái xác thực tương ứng.

## Cấu hình gửi thật

Email dùng cấu hình SMTP hiện có: `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_SENDER`, thiết lập TLS/auth tương ứng. Có cấu hình không chứng minh thư đã đến hộp thư; việc nhập đúng OTP mới chứng minh khách đọc được mã.

SMS có adapter Twilio Messaging, chỉ thực hiện từ backend:

- `TWILIO_ACCOUNT_SID` và `TWILIO_AUTH_TOKEN`.
- `TWILIO_FROM` hoặc `TWILIO_MESSAGING_SERVICE_SID`.

Cần tài khoản gửi hợp lệ và cấu hình/quyền gửi tới quốc gia cần phục vụ tại nhà cung cấp. Số đúng định dạng không đồng nghĩa mọi quốc gia đều được nhà cung cấp hỗ trợ gửi. Chưa kiểm tra tài khoản SMS production hay gửi OTP thật tới người dùng trong lần triển khai mã này. Không đưa khóa gửi OTP vào biến `VITE_*` hoặc bundle S3.

Nguồn kỹ thuật: [Google libphonenumber](https://github.com/google/libphonenumber), [libphonenumber-js](https://github.com/catamphetamine/libphonenumber-js), [Twilio Messages API](https://www.twilio.com/docs/messaging/api/message-resource). Backend pin libphonenumber 9.0.41; frontend pin libphonenumber-js 1.13.17 và có lockfile.

## Xác minh và triển khai

- Frontend TypeScript/Vite build thành công, giữ cảnh báo chunk lớn sẵn có.
- 92 kiểm thử backend qua: 63 unit tests và 29 kiểm thử HTTP/nghiệp vụ với PostgreSQL 18 tạm, bao gồm 10 test xác thực mới và 19 test thanh toán/quyết toán cũ đã cập nhật fixture liên hệ được xác thực.
- Kiểm tra thực tế trên DB: sai mã không rollback bộ đếm, chống dùng lại mã đồng thời, mã hết hạn, gửi lại, sai chủ đơn, khác mục đích, sửa địa chỉ nhận, profile dùng lại được, giả cờ frontend bị chặn ở VietQR/MoMo/VNPAY/trả tại sân, ca cọc 0 không cấp vé sớm, lỗi nhà cung cấp không cấp chứng cứ.
- 19 nhóm kiểm tra UI fixture React trên Chrome tạm qua; không runtime exception, không tràn ngang mobile 390px. Không cài thêm thư viện test frontend vào dự án.
- Đã kiểm tra đường gửi email bằng SMTP GreenMail cục bộ. SMS/OTP trong kiểm thử HTTP dùng bộ gửi giả lập; không gửi email/SMS tới bên ngoài, không gọi thanh toán production.

Database tạm được tạo riêng trong thư mục tạm và cổng riêng, không dùng DB phát triển/production. Profile `test` mặc định vẫn có thể dùng Testcontainers; có thể override datasource sang PostgreSQL test riêng để chạy các lớp kiểm thử trên khi không có Docker. Không ghi các thông số fixture vào `.env` dự án.

Khi triển khai cần đưa migration và backend lên trước, cấu hình kênh OTP thật, rồi deploy frontend mới. Hợp đồng API mới bắt buộc đủ thông tin và chứng cứ xác thực; client cũ gửi body rỗng sẽ bị chặn. Kiểm tra gửi/nhận OTP trên môi trường được phép trước khi coi tính năng production đã hoạt động. Lần thay đổi này không push hoặc deploy S3/EC2.


Cập nhật triển khai: backend/Flyway V45 và frontend đã lên server ngày 30/11/2026. Các ghi chú “chưa deploy” trong phần kết quả kiểm thử phía trên mô tả thời điểm kiểm thử local, trước lần phát hành; trạng thái hiện tại xem biên bản deploy.

## Cập nhật giao diện ô điện thoại — 30/11/2026, 21:41 UTC+7

Ô điện thoại dùng một khung viền chung, tiền tố gọn theo ISO + mã gọi, vạch ngăn mảnh và vùng nhập số linh hoạt. Danh sách native giữ đầy đủ tên quốc gia, không ép tên dài vào ô đã chọn; bỏ tooltip mặc định. Focus xanh đồng bộ thương hiệu, lỗi đỏ, khóa nhập và liên kết label/aria được giữ. Số/đích nhận OTP vẫn được kiểm tra như trước.

Đã phát hành frontend và xác minh hash công khai; xem [manifest](assets/phone-input-control/release-manifest.json). Build và [7 kiểm tra component trong Chrome](assets/phone-input-control/validation.json) đạt. [Ảnh khung 390px](assets/phone-input-control/mobile.png) và [desktop](assets/phone-input-control/desktop.png) là fixture giao diện cô lập dùng component thật, không phải bằng chứng gửi OTP production.

## Cập nhật yêu cầu email bắt buộc — 30/11/2026

Email và SĐT trong hồ sơ vẫn cho nhập/sửa; đổi email đăng nhập tiếp tục yêu cầu mật khẩu hiện tại. Sau khi lưu email mới, trạng thái xác thực bị đặt lại và OTP phải gửi tới email đã lưu. Checkout chỉ chấp nhận email đã xác thực khớp địa chỉ trong đơn; xác thực SĐT không còn là phương án thay thế. OTP SĐT trong hồ sơ là tùy chọn và chỉ mở sau khi email hồ sơ được xác thực. Backend chặn cả payment lẫn xác nhận trả tại sân nếu thiếu email proof; frontend web/mobile hướng dẫn xác thực email trước. Gửi OTP production vẫn cần SMTP đang hoạt động. Bản thay đổi này chưa được triển khai lên S3/EC2.
