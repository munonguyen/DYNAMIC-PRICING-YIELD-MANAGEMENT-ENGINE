# ArenaPulse — kiểm thử USER → thanh toán → STAFF nhận sân

Ngày thực hiện: **30/11/2026, giờ Việt Nam**. Kết quả áp dụng cho mã nguồn local sau các bản sửa trong lần kiểm tra này. Tại thời điểm kiểm thử chưa deploy. **Các bản sửa sau đó đã được triển khai ngày 30/11/2026**; xem [biên bản deploy](deployment-2026-11-30.md), trong đó ghi rõ OTP gửi thật còn thiếu cấu hình và gateway vẫn sandbox.

## Phạm vi và cách thực hiện

Đã chạy giao diện React checkout và cửa sổ quét vé STAFF thật trong Chrome tách biệt, gọi API Spring Boot qua HTTP thật và ghi PostgreSQL 18 tạm trên loopback. Các lượt giữ sân được tạo bằng dịch vụ giữ sân thật trước khi mở checkout. Không mock `marketplaceApi`, `fetch` hoặc kết quả thanh toán trong frontend của lượt đóng vai.

Năm luồng UI: cọc VietQR 40%; cọc MoMo 35%; VNPAY 100%; trả toàn bộ tại sân; cọc VietQR rồi tất toán online. Hai mức cọc 5% và 10% được kiểm tra bằng API/DB. Mỗi ca dùng giá đã khóa **300.000đ**, hoa hồng chụp tại lúc giữ sân **10% = 30.000đ**.

Đây là môi trường kiểm thử cô lập, không phải tài khoản khách/chủ sân thật trên arenapulse.online. Ngân hàng/cổng thanh toán là HTTP fixture nội bộ và callback có chữ ký bằng khóa kiểm thử. MoMo dùng URL fixture; VNPAY dùng merchant/key giả lập; VietQR dùng payload TLV tổng hợp. Không chuyển tiền thật, không gọi callback giả vào website công khai.

Tài khoản QA đã có chứng cứ số điện thoại được xác minh trong profile theo fixture onboarding. Lượt này không gửi SMS/OTP thật tới người dùng; các kiểm thử OTP hiện có được chạy hồi quy. SMTP và realtime server thật không được bật trong môi trường này; các cảnh báo outbox email/realtime không phải chứng cứ email đã được giao.

## Kết quả số tiền

| Kịch bản | Bề mặt kiểm tra | Sàn thu online | Staff thu tại sân | Hoa hồng | Online trừ phí của ca | Kết quả |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Cọc 40%, trả phần còn lại tại sân | UI | 120.000đ | 180.000đ | 30.000đ | 90.000đ | PASS |
| Cọc 35%, trả phần còn lại tại sân | UI | 105.000đ | 195.000đ | 30.000đ | 75.000đ | PASS |
| Cọc 40%, tất toán phần còn lại online | UI | 300.000đ | 0đ | 30.000đ | 270.000đ | PASS |
| Trả đủ 100% online | UI | 300.000đ | 0đ | 30.000đ | 270.000đ | PASS |
| Không cọc, trả toàn bộ tại sân | UI | 0đ | 300.000đ | 30.000đ | -30.000đ | PASS |
| Cọc 5%, trả phần còn lại tại sân | API | 15.000đ | 285.000đ | 30.000đ | -15.000đ | PASS |
| Cọc 10%, trả phần còn lại tại sân | API | 30.000đ | 270.000đ | 30.000đ | 0đ | PASS |

Giá trị âm ở cột “Online trừ phí” là phần phí chủ sân còn phải thanh toán/cấn trừ, không phải tiền sàn phải chuyển thêm. Với cọc 5%, chủ sân còn thiếu 15.000đ phí; trả toàn bộ tại sân còn thiếu 30.000đ phí. Với cọc 10%, sàn vừa thu đủ phí.

Đã đọc lại DB cho cả 7 ca: `COMPLETED`; online + tiền quầy = giá đã khóa; đúng **1** lượt check-in; đúng **1** biên nhận có nhân viên đúng cơ sở nếu có thu tiền quầy, hoặc **0** biên nhận quầy nếu trả đủ online; không có journal lệch tổng Nợ/Có. Chi tiết ID đơn và số liệu thực tế nằm trong [money-results.csv](assets/payment-roleplay/money-results.csv) và [money-results.json](assets/payment-roleplay/money-results.json).

## Kiểm tra hai điều kiện nhận sân

| Điều kiện vé | Điều kiện tiền | Quan sát |
| --- | --- | --- |
| Quét/kiểm tra QR hợp lệ | Còn thiếu tiền, chưa xác nhận thu quầy | Chưa hoàn tất; API từ chối thiếu `counterAmount`, chưa tiêu vé |
| Quét QR hợp lệ | Staff nhập số thu thiếu hoặc thừa so với số dư | HTTP 409; chưa ghi biên nhận/check-in |
| QR thiếu, giả, hết hạn, bị thay thế hoặc sai cơ sở | Gửi đúng số tiền cần thu | Vẫn từ chối; tiền đúng không thay thế kiểm tra vé |
| QR hợp lệ và chưa dùng | Staff xác nhận đúng số tiền còn lại, đúng 4 số cuối điện thoại | Ghi biên nhận + check-in + journal trong giao dịch DB; `COMPLETED`, còn phải trả 0đ |
| QR hợp lệ | Đã trả đủ online được backend xác nhận | Nhận sân thành công, không tạo thêm biên nhận tiền quầy |
| Vé đã dùng | Bấm kiểm tra/quét lại | `ALREADY_USED`; không còn nút xác nhận thu lần hai; API scan lặp trả 409 |
| QR hợp lệ, chính sách bắt buộc online | Chưa tất toán online hoặc còn giao dịch số dư đang chờ | Không được dùng xác nhận tiền mặt để vượt điều kiện |

“Staff xác nhận thu quầy” là lời xác nhận của nhân viên đã được phân quyền, có biên nhận lưu người thực hiện. Hệ thống không thể tự quan sát tiền mặt đã trao tay. Với chuyển khoản, chỉ thông báo ngân hàng đã xác thực/đối chiếu mới ghi tiền online; ảnh chuyển khoản hoặc QR hiển thị không làm tăng tiền đã thu.

Hai yêu cầu scan gửi đồng thời cho cùng vé trả **một HTTP 200 và một HTTP 409**; chỉ một check-in, một biên nhận và một journal `RENTAL_COMPLETED` được ghi. Phần kiểm tra này dùng hai yêu cầu HTTP đồng thời đến server thật, không chỉ gọi hàm tuần tự.

## Kiểm tra QR cụ thể

1. Chụp ảnh QR được giao diện render, giải mã ảnh rồi so nguyên payload với API. Không dùng cách dán sẵn token thay cho bước đọc QR.
2. VietQR: đối chiếu TLV, CRC16, VND/704, số tiền, nội dung/mã tham chiếu và tài khoản sàn **10000001**, khác tài khoản chủ sân fixture **9990001122**. Các số này chỉ là dữ liệu kiểm thử.
3. VNPAY: QR là URL của phiên thanh toán, `vnp_Amount` bằng VND × 100, đúng mã phiên và HMAC-SHA512. Browser return không ghi nhận tiền; IPN hợp lệ mới ghi nhận; IPN lặp được phản hồi theo giao thức và không cộng lần hai.
4. MoMo: QR khớp URL do fixture cổng trả, giao dịch được lập qua adapter HTTP thật; callback HMAC-SHA256 đúng phiên/số tiền mới ghi nhận.
5. Vé nhận sân: ảnh giải mã khớp token backend; kiểm tra HMAC, purpose `QR_CHECKIN`, mã đơn, cơ sở, thời hạn và nonce. QR thanh toán không được dùng làm vé nhận sân.
6. Một lượt dùng khung video canvas chứa ảnh vé thực tế đưa vào `getUserMedia` của bộ quét camera; các lượt khác tải PNG vào chính bộ đọc ảnh `jsQR` của modal STAFF. Không thay bộ giải mã hoặc endpoint kiểm tra vé bằng dữ liệu thành công giả.

Các ảnh PNG và [browser-results.json](assets/payment-roleplay/browser-results.json) lưu bằng chứng của từng luồng. Kiểm tra này xác nhận việc render/giải mã và ràng buộc dữ liệu trong hệ thống; **chưa chứng nhận ứng dụng ngân hàng thật chấp nhận QR hoặc khả năng đọc của camera điện thoại thật**. Điều hướng toàn bộ website từ trang khám phá sân cũng không nằm trong bài test component này.

## Lỗi đã tái hiện và sửa

| Lỗi | Sửa và xác minh |
| --- | --- |
| Nonce QR trong DB đã thay đổi nhưng vé cũ vẫn qua inspect | So `qrJti` với bản hiện hành trong DB ở cả inspect và scan; vé cũ bị chặn, vé mới hoạt động |
| Chỉ tin tenant ghi trong QR | So tenant của QR với tenant thật của reservation trước khi xử lý nhận sân |
| Đơn legacy thiếu snapshot tỷ lệ hoa hồng có thể bỏ qua biên nhận tiền còn lại | Bắt buộc xác nhận đúng mọi số dư dương; vẫn giữ công thức hoa hồng legacy riêng |
| Giá hiển thị có thể co về số tiền cọc/0 sau khi thu quầy | API trả `lockedPrice` và `paidAtVenue`; checkout đọc giá khóa, tách tiền online/tiền quầy, nhận diện đã trả đủ bằng tiền quầy |
| Modal STAFF báo lỗi màu đỏ và giữ số dư cũ ngay sau khi xác nhận thành công | Hiện trạng thái thành công màu xanh, số còn lại 0đ và số vừa xác nhận thu; lần kiểm tra lại vé vẫn bị chặn dùng lại |

Ba lỗi backend đầu tiên đã gây lỗi acceptance trước sửa. [baseline-findings.json](assets/payment-roleplay/baseline-findings.json) ghi lại phân loại. Một kỳ vọng trong harness về QR hết hạn được sửa từ HTTP 400 sang **410**, đúng hành vi server; đây không phải lỗi sản phẩm.

Các bản sửa không chấp nhận QR giả, không tự đặt trạng thái “đã trả tiền” ở client, không đổi thiết lập tracking/production và không bỏ kiểm tra tenant hay biên nhận cho đơn cũ.

## Đối chiếu 5 sơ đồ nghiệp vụ

- **Giữ sân và chọn cách trả:** quote/hold thật, snapshot giá/chính sách; đơn không cọc vẫn HELD cho tới bước xác minh liên hệ/chốt đơn; FULL_PREPAY không nhận cọc lẻ hoặc bỏ cọc.
- **Thanh toán online:** QR và browser return chưa làm tăng tiền; callback xác thực, đúng phiên/số tiền/tài khoản/nội dung mới ghi nhận; gửi lặp không ghi trùng, lệch giao dịch chuyển hàng chờ đối soát.
- **Staff nhận sân:** QR/PIN hợp lệ và chứng cứ thanh toán đủ; người thao tác đúng cơ sở; chống dùng lại và chống ghi trùng khi quét đồng thời. PIN là phương án dự phòng được nghiệp vụ cho phép; override thủ công vẫn thuộc quyền quản lý/admin.
- **Hoa hồng:** cùng giá 300.000đ đều tính 30.000đ phí ở các mức cọc/thu quầy. Đã thử tăng cấu hình giá lên 900.000đ và đổi chính sách sau hold: đơn cũ vẫn dùng 300.000đ và phương thức đã khóa. Đã tạo quy tắc hoa hồng **25% sau hold**: đơn đã chụp 10% vẫn chỉ tính **30.000đ**.
- **Ví, giữ tiền và quyết toán:** kiểm thử hồi quy kiểm tra hold 24 giờ, khiếu nại, cấn trừ/nợ phí, tất toán phí qua callback khớp, lập yêu cầu chi tuần, giữ riêng số tiền yêu cầu và giải phóng khi từ chối. Lập yêu cầu/ghi sổ không có nghĩa tiền đã được ngân hàng chuyển.

Ca phụ về tiền về muộn: khi còn QR tất toán đang hiệu lực, staff không được thu quầy. Sau khi QR hết hạn và staff đã thu đủ, callback muộn được lưu `REVIEW_REQUIRED` trong **`vietqr_bank_transfers`**, lý do `BOOKING_NOT_AVAILABLE`; không cộng online lần nữa và không ghi journal thu số dư. Không yêu cầu trạng thái `payments` phải thành REVIEW_REQUIRED trong trường hợp này vì hàng chờ đối soát của VietQR nằm ở bảng thông báo ngân hàng.

## Bằng chứng trực quan

- [Staff đã đọc vé cọc 40%, đang chờ xác nhận thu 180.000đ](assets/payment-roleplay/staff-before-deposit40.png).
- [Staff nhận đủ 300.000đ tại quầy, còn phải trả 0đ](assets/payment-roleplay/staff-success-direct.png).
- [Kiểm tra lại chính vé đó bị từ chối dùng lần hai](assets/payment-roleplay/staff-replay-direct.png).
- [Khách đọc lại đơn trả tại sân đã hoàn tất](assets/payment-roleplay/customer-success-direct.png).

## Kiểm thử và chạy lại

Kết quả cuối cùng: **92 kiểm thử hồi quy hiện có đạt**, **11 nhóm acceptance API mới đạt**, **5 luồng UI đạt**; frontend TypeScript/Vite build thành công. Kết quả được xác minh qua các lượt chạy nối tiếp; test PIN được sửa fixture để trả nhất quán tổng online và tổng escrow, rồi chạy lại đạt. Chi tiết các test hồi quy nằm trong [verification-summary.json](assets/payment-roleplay/verification-summary.json). Không cộng số lần chạy lặp vào số test độc lập.

Mã tái hiện: `src/test/java/com/yieldengine/PaymentRolePlayAcceptanceTest.java`, `scripts/qa/payment-roleplay-browser.mjs`, `scripts/qa/run-payment-roleplay.py`.

```bash
# API + PostgreSQL tạm, không đọc .env:
python3 scripts/qa/run-payment-roleplay.py

# Thêm checkout + STAFF scanner trên Chrome riêng:
python3 scripts/qa/run-payment-roleplay.py --browser
```

Runner dùng PostgreSQL 18 tại `/Library/PostgreSQL/18/bin`, có thể đặt `ARENA_PG_BIN`; Chrome có thể đặt `ARENA_CHROME_BIN`. Cần dependencies frontend đã cài và cổng Vite 5188 trống. Runner tự dừng/xóa cluster, fixture frontend và hồ sơ Chrome; không dùng DB production. API vẫn dùng session fallback bộ nhớ của một instance trong bài test; chưa kiểm chứng triển khai nhiều instance/Redis thật.

Chưa kiểm chứng chuyển/hoàn tiền hoặc chi trả ngân hàng thật, callback qua domain production, KYC ngân hàng/đối tác thật, camera vật lý, hoặc giao email vé qua SMTP production. Kết quả kỹ thuật này không thay thế chứng từ ngân hàng hay hợp đồng thu hộ/ký quỹ thực tế.
