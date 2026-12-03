# Quên mật khẩu và backend thuê theo giờ — bàn giao 02/12/2026

**Trạng thái: source local đã kiểm chứng; chưa push/deploy, chưa gửi OTP hoặc xử lý tiền production.** Báo cáo chặn biên dịch lúc 15:09 đã được thay thế: source dùng payOS thay cho các dịch vụ thanh toán cũ và hiện đóng gói backend thành công. Không khôi phục VietQR/VNPAY/MoMo để chạy test.

## 1. Quên mật khẩu: đã xử lý trước

Luồng hiện có trên Web/Mobile dùng chung hai API:

- `POST /api/v1/auth/password-reset/request` với `email`, trả HTTP 202 và `{challengeId, expiresInSeconds}` cho cả địa chỉ hợp lệ có/không có tài khoản, bị giới hạn gửi hoặc kênh gửi chưa sẵn sàng.
- `POST /api/v1/auth/password-reset/complete` với `challengeId`, `otpCode`, `newPassword`, trả 204 sau khi đổi mật khẩu thành công và thu hồi phiên cũ. Phản hồi từ chối một challenge có thật/giả, sai/hết hạn/đã dùng không tiết lộ các trạng thái đó qua mã HTTP hoặc nội dung lỗi khác nhau.

Kiểm thử PostgreSQL mới đã tái hiện lỗi thực: tám yêu cầu đồng thời có thể dùng cùng OTP để đổi mật khẩu tám lần. Nguyên nhân là entity challenge đã được đọc trước lúc chờ khóa user và còn giữ `verifiedAt/attempts` cũ trong persistence context. Đã đổi sang đọc riêng UUID chủ challenge, khóa user rồi mới khóa/đọc entity challenge. Kiểm thử sau sửa chỉ có một lần thành công; các lần thử sai đồng thời dừng ở đúng ngân sách năm lần và lưu số lần thử xuống DB.

Giữ nguyên điều kiện mã đã gửi thực tế, purpose `PASSWORD_RESET`, EMAIL khớp email hiện tại, tài khoản ACTIVE, hạn năm phút, BCrypt, giới hạn gửi và dùng một lần. Mã đặt lại mật khẩu không trở thành chứng cứ PROFILE/REGISTRATION hoặc xác thực checkout. Mật khẩu chỉ đổi sau khi xác thực mã; khóa đăng nhập cũ được xóa sau lần đổi thành công.

UI giữ thiết kế hiện có và được chỉnh gọn:

- Có nút sửa email nếu nhập nhầm.
- Gửi lại mã không xóa mật khẩu mới đang nhập; sửa email hoặc hoàn tất sẽ xóa dữ liệu nhạy cảm của bước trước.
- Chặn mật khẩu chỉ có khoảng trắng, khớp `@NotBlank` của backend.
- Quay về login xóa mật khẩu login cũ; nút quay lại trong form bị vô hiệu khi đang gửi yêu cầu.

Đã kiểm chứng BCrypt và thay đổi tài khoản trên PostgreSQL thật, thu hồi hai phiên bằng `RedisSessionStoreAdapter` thật ở chế độ fallback cục bộ khi Redis loopback không có sẵn, đăng nhập bằng mật khẩu cũ thất bại và mật khẩu mới thành công. Email delivery/SMS được thay bằng fixture; SMTP template còn được kiểm bằng GreenMail cục bộ. Đây không phải bằng chứng Redis/SMTP production đã cấu hình đúng.

## 2. Backend METERED: đã hết chặn biên dịch và kiểm chứng DB

Đã bỏ đúng một stub Mockito không còn sử dụng trong test START, không bỏ các assertion về trả trước, idempotency hay check-in.

Kiểm thử DB phát hiện `METERED_START` bị ràng buộc `check_ins_method_check` cũ từ chối, nên API START luôn trả 409 dù test mock đạt. Migration mới **`V54__metered_checkin_method.sql`** mở rộng danh sách phương thức và sửa predicate nonce cũ để tương thích cả `PIN_COUNTER` từ V11. `QR_SCAN` và `METERED_START` vẫn phải có `qr_jti`; giữ unique reservation/nonce và các phương thức cũ. Không sửa checksum V3/V11/V50 hoặc viết lại lịch sử check-in. Đã có ca PIN_COUNTER thực qua controller/DB và chống dùng lại, cùng ca DB từ chối QR/METERED thiếu nonce.

Các ca đã kiểm chứng:

- Quote/hold METERED giữ toàn bộ thời lượng tối đa, khóa cap 300.000đ cho ví dụ 100.000đ/giờ × ba giờ; yêu cầu một giờ không thể giảm thời lượng khóa. Snapshot yêu cầu trả trước đủ cap và chặn xác nhận trả tại sân.
- Một cờ `CONFIRMED`/vé đã cấp không đủ thay cho tiền trả trước đã xác thực. STAFF đúng tenant mới START/STOP; chỉ chủ đơn được đọc API customer. QR bị đổi nonce hoặc thiếu key không được chấp nhận.
- Tám START cùng key/actor tạo một session, một check-in và một event. Key hoặc actor khác bị từ chối. Tám STOP cùng key chỉ chốt một statement và giải phóng capacity một lần.
- Dùng giờ server và đơn giá/block/minimum đã snapshot, không dùng cấu hình mới của cụm sân để tính lại phiên cũ. Giới hạn tiền và thời gian tại hard end.
- STOP ngay START vẫn tính minimum đã thỏa thuận và giải phóng đúng toàn bộ phần sân tương lai; STOP đúng biên giờ không để lại lock tương lai. Retry không trừ tồn hai lần.
- Ví dụ 31 phút với block 15 phút được tính 45 phút = 75.000đ, số đã trả 300.000đ và khoản chênh lệch cần xử lý 225.000đ. Backend lưu `settlementStatus=PENDING`; không tạo chứng cứ ngân hàng đã hoàn tiền.

Test metered dùng quote/hold/payment-domain/QR/controller và PostgreSQL thật, với actor và đồng hồ server được điều khiển trong fixture. Xác nhận tiền trong fixture gọi trusted domain boundary; kiểm thử payOS raw signature/HTTP riêng được chạy hồi quy. Test không gọi webhook công khai, ngân hàng thật hoặc gửi tiền.

## 3. Giới hạn sản phẩm còn lại

**Không tuyên bố chức năng thuê theo giờ đã hoàn tất từ đầu tới cuối.** Rà soát source xác nhận Web/Mobile mới có terminal/statement preview; API clients và cổng nhân viên production chưa gọi `/ops/metered-rentals/start` / `stop` và chưa giữ idempotency key qua retry. Cần nối customer/staff/lessor read models và hành vi lifecycle trước khi phát hành METERED cho người dùng.

STOP hiện đóng meter/tính statement và giữ quyết toán ở PENDING; chưa triển khai đầy đủ posting quyết toán theo giá thuê thực, voucher, xử lý phiên bỏ quên STOP, worker hoàn tiền hoặc bằng chứng hoàn tiền thật. Đừng đổi `refundDue`/PENDING thành REFUNDED hoặc giải ngân chỉ vì phép tính/test đã đúng. Không bật METERED production chỉ từ việc thêm V50/V54 hoặc build thành công.

Quên mật khẩu cũng chưa phát hành production. Cần release backend/Web/Mobile tương thích, áp dụng migration V51 cùng các migration được duyệt và xác nhận kênh email thật. Các migration V50–V54 trong worktree không thay thế manifest triển khai của server đang chạy V49/scoped overlay.

## 4. Bằng chứng và chạy lại

Xem `assets/auth-metered-2026-12-02/verification.json`:

- 111 ca auth/payment/contact/check-in mục tiêu đạt, gồm 25 ca quên mật khẩu.
- 16 ca metered/PIN compatibility mục tiêu đạt: ba unit và 13 PostgreSQL/controller.
- Tổng 127 ca đạt, không lỗi/bỏ qua trong hai lượt cuối; đóng gói backend đạt và hash source main khớp snapshot đã kiểm.
- Web TypeScript + Vite production build đạt; native TypeScript đạt. Không coi build/typecheck là kiểm chứng màn hình hoặc thiết bị thật.

Chạy mặc định bộ quên mật khẩu trên PostgreSQL tạm, không cần Docker:

```sh
python3 docs/assets/auth-metered-2026-12-02/run-isolated-tests.py
```

Chạy bộ metered riêng trên DB tạm khác:

```sh
ARENA_PAYOS_TESTS=MeteredRentalServiceTest,MeteredRentalPostgresIntegrationTest \
ARENA_PAYOS_REPORT=metered-test-summary.json \
python3 docs/assets/auth-metered-2026-12-02/run-isolated-tests.py
```

Tên biến `ARENA_PAYOS_*` được giữ tương thích với runner PostgreSQL được tái sử dụng; chúng không bật gateway. Script chỉ copy `pom.xml`/`src` sang snapshot, không copy `.env`, bỏ các biến credential nhạy cảm, dùng loopback và dừng/xóa DB khi xong. `ARENA_PG_BIN` chỉ thư mục PostgreSQL nếu khác `/Library/PostgreSQL/18/bin`.

Các báo cáo lần đầu và diagnostic được giữ để mô tả regression, không phải kết quả cuối. Log/raw OTP/token fixture chỉ nằm trong thư mục tạm, không đưa vào tài liệu hoặc bridge.

Antigravity review chỉ đọc (`e37058d9-7ed1-4b32-a5a1-6132421dc1a9`) phát hiện khác biệt lỗi reset, các điểm UX và việc UI metered chưa nối production; không sửa hoặc chạy test. Codex đối chiếu bằng source/DB, sửa và kiểm chứng như trên. Thay đổi một dòng test metered được ghi nhận riêng; không giải phóng/thay trạng thái task của phiên Codex còn lại. Message được queue, không coi receipt là ACK khi VS Code thread chưa được đánh thức.
