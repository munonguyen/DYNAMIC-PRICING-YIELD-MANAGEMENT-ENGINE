# ArenaPulse — kiểm tra phát hành Google Play và nghiệp vụ web

Ngày kiểm tra 01/12/2026, giờ Việt Nam. Mốc mã nguồn `dc33d0e` trên `origin/main`. Phạm vi Android điện thoại và thị trường Việt Nam. Mỗi thị trường bổ sung cần rà lại yêu cầu phân phối tương ứng.

**Trạng thái Google Play: còn mục chặn phát hành.** Chạy [app-store-compliance](https://github.com/mjmirza/app-store-compliance/tree/6a7d50be91847635e10565dee286cd2d28a384ea) v2.5.5 trên mã Expo. Lượt đầu chưa thấy Android project. Tiếp đó, sinh thư mục Android bằng `expo prebuild --platform android --no-install` trong bản sao tạm và quét lại. Rule pack ghi 117 nguồn đối chiếu từ 13/07 đến 30/11/2026. Kiểm tra native dùng manifest đã sinh ở cấp source. Còn phải kiểm tra merged manifest, thư viện native và chữ ký trên AAB release.

## Mục chặn và điều kiện kiểm duyệt

| Mức | Hạng mục | Bằng chứng và việc cần hoàn tất |
|---|---|---|
| Chặn | API đích và đóng gói | Gradle do Expo 52 sinh đặt target **34** và compile **35**. Google yêu cầu Android 16/API 36 cho ứng dụng điện thoại mới và bản cập nhật. Nâng Expo/React Native và đồng bộ lockfile. Kiểm tra AAB release, kiến trúc 64-bit, trang nhớ 16 KB, phiên bản và chữ ký trên Play Console. [Target API](https://developer.android.com/google/play/requirements/target-sdk) · [Trang nhớ 16 KB](https://developer.android.com/guide/practices/page-sizes) |
| Chặn | Xóa tài khoản | App cho tự đăng ký. Chưa tìm thấy chức năng yêu cầu xóa trong app hoặc trang gửi yêu cầu trên web. URL mẫu `/delete-account` trả SPA shell khi gọi HTTP. Cần nhận yêu cầu trong app và qua URL công khai, xác minh chủ tài khoản, xử lý dữ liệu liên quan và công bố dữ liệu phải giữ cùng căn cứ/thời hạn. Chức năng quản trị vô hiệu hóa tài khoản hiện có là một nghiệp vụ riêng. [Account deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en) |
| Chặn | Privacy Policy và Data Safety | Chưa thấy trang privacy thực sự và liên kết trong mobile. Chưa có biểu mẫu Play Console để đối chiếu. Công bố URL công khai, liên kết trong app và rà dữ liệu từ từng vai trò, SDK, backend và cổng thanh toán. [Data Safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en) · [Chuẩn bị nội dung app](https://support.google.com/googleplay/android-developer/answer/9859455?hl=en) |
| Chặn nếu chat hoặc nội dung người dùng có trong bản phát hành | An toàn cộng đồng | Web có kiểm duyệt và báo cáo bài viết. Native có chat và thông báo do người dùng đủ quyền đăng. Chưa thấy luồng báo cáo và chặn người dùng trong native. Cần chấp nhận điều khoản trước khi đăng nội dung và hoàn thiện report/block trên chức năng tương ứng đang cung cấp. [Chính sách UGC](https://support.google.com/googleplay/android-developer/answer/9876937?hl=en) |
| Chặn | Reviewer và môi trường build | Source có fallback API và Socket.IO về localhost. Release cần API HTTPS, Socket.IO chạy qua TLS, tài khoản riêng cho reviewer và chỉ dẫn đến màn hình bị giới hạn. Kiểm thử OTP và thanh toán từ chính bản build gửi duyệt. [App access](https://support.google.com/googleplay/android-developer/answer/9859455?hl=en) |
| Theo loại tài khoản | Closed testing | Tài khoản cá nhân mới thuộc nhóm áp dụng cần ít nhất 12 tester duy trì opt-in liên tục 14 ngày để xin production access. Chưa xác minh loại tài khoản, tester hoặc trạng thái Play Console. [Closed testing](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en) |
| Theo tính năng | Phương thức thanh toán | Thuê sân là dịch vụ vật lý, dùng cổng thanh toán riêng theo nhóm ngoại lệ Payments. Xem lại nếu bán nội dung hay tính năng số. Phân loại tài chính trên Play Console cần dựa vào dịch vụ thực tế và phạm vi phát hành. [Payments](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en) |

### Phân loại cảnh báo của trình quét

- Bản quét Android ban đầu có 7 cảnh báo high và 1 medium. Sau khi tắt backup và gỡ quyền overlay trong Expo config, lượt quét thứ hai còn 6 high và 1 medium. Cảnh báo overlay vẫn khớp dòng có `tools:node="remove"`. Dòng này yêu cầu Gradle loại quyền khỏi manifest release. Kiểm tra AAB trước khi đóng mục này.
- Cảnh báo SDK phân tích nhận diện `com.facebook.react.settings`, plugin Gradle React Native. Bằng chứng này chưa xác nhận Meta Analytics. Rà SDK của binary và kết nối thực tế trước khi khai Data Safety. Một số thư viện phát triển có tên telemetry trong lockfile.
- Cảnh báo đăng ký tổ chức khớp kiểu dữ liệu ví và KYC của đối tác. Chốt phạm vi các tính năng tài chính thực sự có trong bản gửi và xác minh loại tài khoản trên Play Console.
- Cảnh báo R8 và deep link cần kiểm tra trên bản release. Xác minh tên miền App Links nếu ứng dụng nhận link từ web, và kiểm thử mọi đường dẫn trả về từ cổng thanh toán. Chỉ thiết lập R8 sau khi kiểm tra cấu hình build và các SDK.
- Các thẻ ảnh minh họa chỉ mô tả quy trình. ArenaPulse cần listing và ảnh từ bản Android thật, khai báo đối tượng/độ tuổi và content rating phù hợp với chat/cộng đồng. Không đánh dấu Families hoặc khai có quảng cáo dựa trên ảnh tham khảo.

### Dữ liệu cần đối chiếu trước khi khai chính thức

| Nhóm | Bằng chứng trong code | Cần xác minh |
|---|---|---|
| Thông tin tài khoản | Tên, email, điện thoại, ID tài khoản, đăng nhập và OTP | Mục đích, dữ liệu tùy chọn theo tính năng, nhà cung cấp gửi OTP |
| Đơn và thanh toán | Sân/khung giờ, số tiền, mã giao dịch, lịch sử cọc/hoàn, thông tin hóa đơn nếu khách yêu cầu | Trường thực sự chuyển cho từng gateway và thời hạn bảo quản |
| Nội dung người dùng | Chat, thông báo do vai trò được phép tạo, nội dung web có thể liên quan nếu app tích hợp | Báo cáo/chặn, quyền đọc, quy trình xóa và dữ liệu còn giữ trong hội thoại |
| KYC và tài khoản nhận tiền | Backend có luồng KYC và dữ liệu ngân hàng theo vai trò | Chỉ khai các luồng và loại dữ liệu APK/AAB thật có thể gửi, lưu hoặc chia sẻ |
| Nhật ký và SDK | Session mobile được lưu bằng AsyncStorage. Có kết nối API và Socket.IO. Profile nhật ký backend tùy chọn dùng đĩa EC2 | Kiểm tra bảo vệ token tại thiết bị, SDK native, thời hạn log, dữ liệu chẩn đoán và kết nối của bản release |

## Xác minh hệ thống web

**Production, quan sát công khai.** Chromium mở trang chủ, thuê sân, cộng đồng, xếp hạng, checkout và đăng nhập ở 390 px. Sáu trang trả HTTP 200, không phát hiện lỗi JavaScript chưa bắt hoặc tràn ngang trong lượt kiểm tra này. API danh mục báo nguồn `POSTGRESQL_DB`. Cộng đồng và xếp hạng trả JSON 200. Checkout-contact, đơn staff, báo cáo kế toán và moderation trả JSON 401 khi chưa xác thực. Socket.IO chấp nhận handshake polling. Kết quả handshake chỉ xác nhận đầu kết nối, chưa đo được độ trễ chat. `/actuator/health` qua domain trả HTML của SPA.

**Bản local với PostgreSQL 16 và Redis.** Đăng nhập qua form UI bằng sáu tài khoản QA riêng. Các trang dưới đây mở đúng vai trò. Trình duyệt không ghi nhận lỗi JavaScript chưa bắt, API trả lỗi hoặc tràn ngang trên các trang đã mở ở 1440 px.

| Vai trò | Trang đã mở | Đối chiếu ở backend |
|---|---|---|
| USER | Thuê sân, checkout, lịch thuê, tài khoản và cộng đồng | Giữ sân, xác thực liên hệ, thanh toán, lịch sử/vé, đánh giá và quyền sở hữu đơn |
| MANAGER | Cổng chủ sân | Dữ liệu cơ sở, ví và phân quyền theo tenant |
| STAFF | Cổng staff và dashboard | Tách tiền online và tại quầy, quyền đúng cơ sở và nhận sân |
| ACCOUNTANT | Cổng kế toán | Sổ cái, phí, tiền khả dụng, hoàn tiền và giải ngân |
| ADMIN | Cổng quản trị | Báo cáo toàn sàn, tổng hợp và phân quyền |
| MODERATOR | Cổng kiểm duyệt/KYC | Hàng chờ kiểm duyệt và giới hạn truy cập |

Bộ Maven trên database cô lập có **206/208** bài đạt và 2 bài bỏ qua (MongoDB/Testcontainers và kịch bản trình duyệt thanh toán tách riêng). Ma trận phân quyền và báo cáo có **25/25** kiểm tra độc lập. Web build và TypeScript mobile đều đạt. Kịch bản Chromium tách riêng đạt cả 5 ca: cọc VietQR, cọc MoMo, trả đủ VNPAY, trả tại quầy và trả số dư online. Kịch bản đọc QR từ giao diện, đối chiếu giao dịch qua cổng mô phỏng cục bộ, nhận sân bằng camera mô phỏng và kiểm tra dùng lại vé. Browser mở các cổng nội bộ trên dữ liệu QA. Chưa chạy nghiệp vụ tạo tiền trên production. Production công khai hiện trả danh sách VietQR/MoMo. Bản ghi triển khai trước đó xác định các cổng này chạy sandbox và OTP thật còn thiếu cấu hình. Việc kiểm tra HTTP lần này chưa xác nhận được môi trường gateway, địa chỉ tài khoản thu tiền thật, lần gửi OTP thật hay khoản chi thực. API backend local báo health 503 khi kiểm tra SMTP bị tắt trong QA. Cần xác minh health backend trên origin khi nghiệm thu production.

### Checkout đã sửa sau kiểm tra

Web và Android gọi rõ tài khoản thu của nền tảng. QR thử nghiệm được gắn nhãn riêng. Web bỏ tên ngân hàng chi của chủ sân khỏi khối tài khoản thu. Điều kiện quyết toán mô tả cửa sổ đối soát từ cuối ca hoặc từ check-in nếu muộn hơn. Cách hiển thị này không thay đổi người nhận QR do gateway cung cấp, chính sách thu tiền hoặc lệnh chi.

## Nhật ký EC2

Thêm profile ghi log vào ổ đĩa đang có và kèm cấu hình systemd để bật theo từng dịch vụ. Kiểm tra runtime local đã tạo file hiện hành và xoay thành các bản gzip đọc được. Hướng dẫn và giới hạn dung lượng có trong [nhật ký ứng dụng cục bộ](local-application-logs.md).
