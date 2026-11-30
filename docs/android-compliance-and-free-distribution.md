# Theo dõi tiêu chuẩn Android và kênh phát hành miễn phí

## Kết quả monitor ngày 01/12/2026

Đã chạy `app-store-compliance` tại commit [ea03f4b](https://github.com/mjmirza/app-store-compliance/tree/ea03f4bf8e21e78c9a2e554e7630a1ab3302fbfd) trên phiên bản ArenaPulse có nền `origin/main` ở `dc33d0e` và các sửa đổi Android từ lần rà soát trước. Bộ dữ liệu v2.5.5 ghi 117 nguồn được kiểm tra đến 30/11/2026. Monitor với `--live` đọc và phân loại 10 mục từ feed chính thức. Guard quét thư mục native sinh bởi Expo cho kết quả **0 critical, 6 high, 1 medium**. Kết luận phát hành vẫn **chưa đạt**.

| Ưu tiên | Trạng thái |
|---|---|
| Target API và bản build | Expo 52 sinh Gradle target API 34. Google Play hiện yêu cầu API 36 cho app điện thoại mới và bản cập nhật. Còn phải tạo AAB ký release, kiểm tra thư viện hỗ trợ trang nhớ 16 KB và quyền trong merged manifest. |
| Tài khoản và dữ liệu | Cần Privacy Policy công khai, URL yêu cầu xóa tài khoản và dữ liệu, chức năng xóa trong app, khai báo Data Safety gồm thông tin Google Sign-In. |
| Vai trò và nội dung | Cần chứng minh reviewer mở được các chức năng có đăng nhập. Rà quy trình báo cáo/chặn trong bản native nếu phát hành chat hoặc nội dung do người dùng đăng. |
| Chất lượng Android | Còn phải kiểm tra APK/AAB và thiết bị thật. Cảnh báo dựa trên tên Gradle plugin chưa xác nhận có SDK quảng cáo. Quyền overlay xuất hiện với `tools:node="remove"`, cần đối chiếu merged manifest. |
| Yêu cầu mới gần nhất | Google thông báo chuẩn thích ứng tối thiểu Tier 3 cho foldable và 3 ảnh màn hình foldable bắt đầu tháng 4/2027. Tháng 8/2027, app mới và bản cập nhật phải nhắm API 37 theo công bố hiện tại. ArenaPulse đang đặt portrait trong Expo config, nên cần kiểm thử riêng khi mở rộng màn hình. |

[Target API](https://developer.android.com/google/play/requirements/target-sdk) · [16 KB](https://developer.android.com/guide/practices/page-sizes) · [Account deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en) · [Data Safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en) · [Adaptive quality](https://developer.android.com/blog/posts/google-play-adaptive-quality-standards)

Để lặp lại, dùng thư mục checkout của bộ dò và bản sao app có thư mục Android được Expo sinh. Chạy monitor để đọc chính sách mới, rồi chạy guard để kiểm tra bản app. Đối chiếu riêng AAB, tài khoản reviewer và hồ sơ Play Console.

```bash
python3 "$COMPLIANCE_REPO/scripts/monitor-android.py" --live --dir ./mobile --output-docs /tmp/arenapulse-android-policy.md
bash "$COMPLIANCE_REPO/agent-os/hooks/app-store-compliance-guard.sh" "$GENERATED_ANDROID_APP_ROOT"
```

## Chọn kênh phân phối theo mức tiện cho người dùng

| Kênh | Chi phí và cách dùng | Cài mới và cập nhật |
|---|---|---|
| **Web tại arenapulse.online** | Tận dụng website đang có, người dùng mở link và có thể thêm biểu tượng màn hình chính nếu trình duyệt hỗ trợ. Có thể bổ sung PWA manifest để cải thiện trải nghiệm cài. | Dễ nhất cho khách phổ thông, cập nhật qua lần mở web. Một số tính năng native cần kiểm thử hoặc dùng app. |
| **GitHub Releases + trang tải trên web** | Repo công khai có thể đính kèm APK đã ký, ghi chú phiên bản và checksum SHA-256. GitHub quy định từng tệp nhỏ hơn 2 GiB và không đặt giới hạn tổng băng thông của release. Có thể đặt nút Android trên cùng website trỏ tới bản phát hành. | Người dùng xác nhận cài từ nguồn ngoài. Khi nâng cấp, dùng cùng application ID, khóa ký và `versionCode` tăng dần. |
| **Uptodown** | Trang hướng dẫn nhà phát triển xác nhận đăng app miễn phí. Cần tạo tài khoản, nộp APK/bộ mô tả và đáp ứng quy trình duyệt của Uptodown. | Có trang tải riêng và kênh phân phối qua Uptodown. Lịch xét duyệt và cách cập nhật phụ thuộc nền tảng, thiết bị và khu vực. |
| **F-Droid** | Kênh phù hợp khi app có giấy phép mã nguồn tự do, build được từ source và đáp ứng chính sách dependency. Cần kiểm tra điều kiện dự án trước khi nộp. | Người dùng có thể cập nhật qua F-Droid khi app được đưa vào kho. |
| **Android limited distribution** | Google công bố không thu phí đăng ký cho tài khoản phân phối hạn chế. Hiện giới hạn tới 50 thiết bị được phép. | Hợp thử nghiệm có kiểm soát với nhóm nhỏ. |

Google thông báo xác minh nhà phát triển Android sẽ mở rộng toàn cầu từ **tháng 1/2027**, dần áp dụng theo nơi người dùng cài và nguồn cài trên thiết bị Android được chứng nhận. Chọn GitHub hoặc cửa hàng khác giúp tiết kiệm phí đăng APK của kênh đó. Khi phân phối đại trà, cần kiểm tra yêu cầu xác minh nhà phát triển và đăng ký package theo thị trường thực tế.

Phương án cho ArenaPulse là giữ web làm đường vào cho mọi người, thêm một APK release đã ký trên GitHub cho người cần native, rồi cân nhắc Uptodown khi cần một trang tải ngoài GitHub. Trước khi công khai, chạy APK trên điện thoại Android thật với API HTTPS, đăng nhập Google, đặt sân, kiểm tra dữ liệu thanh toán và nâng cấp từ một bản thử đã ký. Hồ sơ ký và APK công khai cần được tạo bằng danh tính phát hành của dự án.

[GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) · [Uptodown](https://support.uptodown.com/hc/en-us/articles/4424141383181-Basic-guide-to-register-and-publish-apps-on-Uptodown) · [F-Droid](https://f-droid.org/docs/Inclusion_Policy/) · [Xác minh Android 2027](https://developer.android.com/blog/posts/android-developer-verification-2027) · [Limited distribution](https://developer.android.com/developer-verification/guides/limited-distribution)
