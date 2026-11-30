# Phát hành Android và bản web cài được

Bản triển khai này dựa trên `origin/main` ở `dc33d0e`, các bản sửa checkout/QA và Google Sign-In trước đó. Hướng phân phối ưu tiên là PWA trên tên miền ArenaPulse hiện có. Android APK riêng phù hợp khi người dùng cần chức năng native.

## Đối chiếu bảy cảnh báo đã ghi nhận

| Cảnh báo | Kết quả làm trên mã nguồn | Xác minh còn lại |
|---|---|---|
| R8 release | Expo 58 bật `android.enableMinifyInReleaseBuilds=true` và `android.enableShrinkResourcesInReleaseBuilds=true`. Android Gradle dùng hai giá trị này trong release. | Guard tìm chuỗi `minifyEnabled true` nên vẫn có thể báo với Expo đọc từ Gradle properties. Kiểm tra AAB release, mapping và thao tác trên thiết bị. |
| Quyền riêng tư | Thêm trang công khai `/privacy-policy.html`, liên kết trong app và web, trang `/delete-account.html` mở ngoài app. Web/mobile gửi yêu cầu thực và API ADMIN có hàng chờ để xử lý. | Chủ dự án cần công bố đơn vị vận hành, đầu mối liên hệ và thời hạn lưu theo thực tế. Quy trình thực thi xóa hoặc ẩn danh dữ liệu theo hồ sơ phải nghiệm thu. Backend hiện xác nhận tiếp nhận yêu cầu. |
| Deep link | Bản Android mới dùng HTTPS App Links cho callback Google. Main manifest bỏ link scheme riêng. iOS và Android cũ còn dùng đường tương thích riêng. | Sinh và công bố `assetlinks.json` từ SHA-256 của khóa ký bản phát hành. Xác minh trên thiết bị Android và thử đăng nhập Google thật. |
| Quyền overlay | Release manifest dùng `tools:node="remove"` để loại quyền overlay, đồng thời loại quyền đọc/ghi bộ nhớ legacy và tắt Android backup. | Guard dò cả manifest debug do Expo sinh và dòng lệnh gỡ quyền. Xác nhận merged manifest của APK/AAB release. |
| Data Safety | Dòng bị scanner đánh dấu là plugin Gradle `com.facebook.react.settings`. Không có bằng chứng rằng dòng này thu analytics hoặc quảng cáo. Có bản đồ dữ liệu để khai theo chức năng thật. | Đọc dependency graph release, kiểm tra lưu lượng và điền biểu mẫu Play Console. Nếu có tích hợp analytics hoặc quảng cáo, khai theo binary thực. |
| Tài khoản tổ chức | ArenaPulse bán quyền sử dụng sân vật lý. Bản native có luồng cho chủ sân và kế toán, gồm thông tin nhận chi trả. | Xác định với Play Console cách phân loại theo chức năng thực sự có trong bản gửi. Chuẩn bị Organization và D-U-N-S nếu Play yêu cầu đối với phạm vi phát hành. |
| Closed testing | Có tài liệu cho cả Play và phân phối ngoài Play. Guard luôn hiện cảnh báo nhắc. | Với tài khoản Play cá nhân mới thuộc diện áp dụng, cần 12 tester opt-in liên tục 14 ngày và xin production access qua Console. |

Expo được nâng từ 52 lên 58, đặt target và compile **API 36**, dùng icon ArenaPulse và bỏ khóa màn hình portrait để bắt đầu kiểm tra màn hình rộng. Native cần kiểm tra thiết bị thật, App Links, trang nhớ 16 KB, quy trình reviewer và mức thích ứng trên máy gập. Bản này giữ các vai trò native hiện có.

### Dữ liệu cần khai theo AAB thực

| Dữ liệu | Nguồn hoặc mục đích cần rà |
|---|---|
| Thông tin cá nhân và định danh | Tài khoản, liên hệ đặt sân, mã OTP, định danh và email Google khi dùng Google Sign-In. |
| Thông tin giao dịch | Đặt sân, tiền đã thu, mã giao dịch, biên nhận và thông tin hóa đơn. Xác định chính xác dữ liệu gửi qua từng cổng. |
| Tin nhắn và nội dung | Chat và thông báo, bài viết hoặc đánh giá thực sự cung cấp trong bản native. Xác minh báo cáo/chặn và quy tắc xử lý nội dung. |
| Hồ sơ chủ sân | KYC và thông tin ngân hàng nếu vai trò đó có trong bản phát hành. |
| Dữ liệu chẩn đoán | Các SDK thu thập thực tế trong bản release và nhật ký backend. Xác định mục đích, phạm vi, thời hạn và chia sẻ. |

[Google Play Data Safety](https://support.google.com/googleplay/android-developer/answer/10787469) · [Xóa tài khoản](https://support.google.com/googleplay/android-developer/answer/13327111) · [Closed testing](https://support.google.com/googleplay/android-developer/answer/14151465)

## Kết quả kiểm tra

Lượt quét trước ghi 6 high và 1 medium. Sau thay đổi, báo cáo thô ghi 5 high và 1 medium. Bảng trên lưu bằng chứng để phân biệt kết quả do heuristic, cấu hình còn thiếu và yêu cầu cần Play Console. Bộ monitor trực tiếp đọc được 10 thông báo. Không ghi nhận trạng thái đạt trên Play cho tới khi có chứng cứ từ binary, thiết bị và Console.

Kiểm thử trên PostgreSQL và Redis cô lập có 187 bài đạt, 2 bài bỏ qua. Web build, Expo prebuild, kiểm tra phiên bản dependency, TypeScript và xuất Android JS bundle đều đạt. Chromium 390 px kiểm tra manifest, icon, trang quyền riêng tư, trang gửi yêu cầu xóa và trang mất mạng. Cache PWA chỉ chứa trang mất mạng. Chưa chạy ký APK/AAB hoặc xác minh App Links trên thiết bị thật.

## Triển khai PWA trên tên miền hiện có

Build frontend và phát hành cả `install.html`, `manifest.webmanifest`, icon, service worker, trang offline, quyền riêng tư và trang yêu cầu xóa qua cùng luồng upload frontend hiện tại. Dùng HTTPS, phục vụ đúng MIME manifest, cập nhật cache cho HTML, manifest và service worker. Trên Safari iOS có hướng dẫn Thêm vào màn hình chính, còn Chrome Android có nút cài khi trình duyệt cấp sự kiện cài đặt. Người dùng vẫn có thể mở website bình thường.

Service worker chỉ lưu trang báo mất mạng. Mọi trang đang sử dụng, yêu cầu API, checkout và thanh toán cần mạng. Hệ thống không lưu giao dịch hoặc thông tin phiên vào bộ cache offline.

Triển khai backend và migration V47 trước hoặc cùng lúc nếu phát hành luồng xóa tài khoản và App Links. ADMIN xem hàng chờ tại `GET /api/v1/admin/privacy/deletion-requests?page=0`. Vận hành xử lý từng hồ sơ và đối chiếu dữ liệu cần giữ trước khi xác nhận đã xóa cho người dùng. Cần cung cấp đầu mối hỗ trợ cho người không còn truy cập được tài khoản.

## APK miễn phí khi cần app native

1. Dùng Android SDK 36, build-tools phù hợp và JDK theo Expo/Android Gradle. Trong một checkout phát hành, chạy `npm ci` trong `mobile`, rồi `npx expo prebuild --platform android --clean` và `./gradlew :app:assembleRelease` từ `mobile/android`. Release dùng APK chưa ký, giữ khóa debug cho build debug.
2. Dùng khóa ký do dự án quản lý. Chạy `scripts/qa/sign-android-apk.sh <app-release-unsigned.apk> <ArenaPulse.apk>`. Script nhận đường dẫn build-tools, keystore, alias và hai mật khẩu qua biến môi trường, căn chỉnh trang ZIP 16 KB, ký và xác minh APK. Giữ mật khẩu trong kho bí mật. Kiểm tra tiếp căn chỉnh ELF của thư viện native bằng công cụ Android chính thức.
3. Sau khi build frontend, đặt `ARENA_ANDROID_CERT_SHA256` từ chứng thư đã ký APK và chạy `node scripts/qa/create-android-assetlinks.mjs frontend/dist`. Nếu phát hành thêm qua Play App Signing, thêm fingerprint của khóa **app signing** dùng cho bản tải từ Play vào danh sách phân cách bằng dấu phẩy. Phục vụ `https://arenapulse.online/.well-known/assetlinks.json` với HTTP 200, JSON, không chuyển hướng. Sau đó chạy `adb shell pm verify-app-links --re-verify vn.arenapulse.app` và kiểm tra `adb shell pm get-app-links vn.arenapulse.app`, rồi thử callback Google.
4. Đăng APK đã ký cùng SHA-256 và ghi chú phiên bản lên GitHub Releases để khách tải từ link chính thức. Duy trì package ID và khóa ký khi cập nhật. Khi cần một trang cửa hàng cho khách, nộp bản đã kiểm thử lên Uptodown. Bản này chưa có file APK/AAB phát hành.

| Kênh | Dùng cho | Chi phí và công sức cài |
|---|---|---|
| PWA trên arenapulse.online | Khách phổ thông trên Android, iPhone và desktop | Không cần phí đăng store hay tài nguyên mới. Dùng hosting hiện có, cập nhật khi mở web. |
| GitHub Releases | Native cho nhóm thử hoặc người cần APK | Miễn phí lưu bản phát hành trên repo công khai. Khách xác nhận cài nguồn ngoài, quản lý cập nhật qua trang tải. |
| Uptodown | Khách quen với trang tải dạng cửa hàng | Miễn phí đăng app theo hướng dẫn của Uptodown. Có quy trình duyệt và còn phụ thuộc thiết bị, khu vực. |

Xác minh nhà phát triển Android ngoài Play bắt đầu mở rộng toàn cầu từ tháng 1/2027 theo công bố Google. Tài khoản limited distribution miễn phí giới hạn tối đa 50 thiết bị. Quy tắc này cần tính khi lên kế hoạch phát hành APK cho nhiều người.

[GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) · [Uptodown](https://support.uptodown.com/hc/en-us/articles/4424141383181-Basic-guide-to-register-and-publish-apps-on-Uptodown) · [Xác minh Android](https://developer.android.com/blog/posts/android-developer-verification-2027) · [Android App Links](https://developer.android.com/training/app-links/configure-assetlinks) · [Trang nhớ 16 KB](https://developer.android.com/guide/practices/page-sizes)
