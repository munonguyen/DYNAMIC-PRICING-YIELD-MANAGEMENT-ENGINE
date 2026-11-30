# Phát hành Android và bản web cài được

Bản triển khai này dựa trên `origin/main` ở `dc33d0e`, các bản sửa checkout/QA và Google Sign-In trước đó. Hướng phân phối ưu tiên là PWA trên tên miền ArenaPulse hiện có. Android APK riêng phù hợp khi người dùng cần chức năng native.

## Đối chiếu bảy cảnh báo đã ghi nhận

| Cảnh báo | Kết quả làm trên mã nguồn | Xác minh còn lại |
|---|---|---|
| R8 release | Plugin Expo sinh `minifyEnabled true` và `shrinkResources true` trong khối Gradle `release`. Guard đã bỏ cảnh báo. | Kiểm tra `mapping.txt` của bản gửi Play và chạy kiểm thử trên thiết bị. |
| Quyền riêng tư | Bản build có `/privacy-policy.html` và `/delete-account.html`. Web/mobile gửi yêu cầu thực và API ADMIN có hàng chờ để xử lý. | Hai trang vẫn trả `403` trên production. Công bố đầu mối, thời hạn lưu và nghiệm thu quy trình xóa hoặc ẩn danh dữ liệu. |
| Deep link | Gradle xác nhận manifest release chỉ xử lý callback HTTPS `/auth/google/mobile.html` có `autoVerify`. | Production đang trả `403` cho cả callback và `/.well-known/assetlinks.json`. Công bố hai file và dùng SHA-256 của chứng thư ký app để xác minh trên thiết bị. |
| Quyền overlay | Plugin Expo bỏ khai báo overlay ở cả hai debug variant. Manifest hợp nhất release không có quyền overlay hay quyền bộ nhớ legacy. | Guard vẫn nhìn thấy chỉ thị `tools:node="remove"` dùng để chặn quyền nếu một thư viện thêm khai báo trong tương lai. Kiểm tra quyền trên artifact phát hành. |
| Data Safety | Guard bắt plugin Gradle `com.facebook.react.settings`. Dependency graph release đã resolve có `react-android`, không có các SDK analytics/quảng cáo được liệt kê trong script kiểm tra. | Xác minh lưu lượng, cách xử lý dữ liệu trên backend, và biểu mẫu Data Safety trong Play Console. |
| Tài khoản tổ chức | Guard bắt tên trường `maskedBankAccountNumber` của chủ sân. Đây là dữ liệu tài khoản nhận chi trả của chủ sân. | Xác định danh mục theo phạm vi app thật. Nếu Play yêu cầu Organization, hoàn tất xác minh tổ chức và D-U-N-S. |
| Closed testing | Guard in cảnh báo này cho mọi dự án Android. | Với tài khoản Play cá nhân mới thuộc diện áp dụng, cần ít nhất 12 tester opt-in liên tục 14 ngày trước khi xin production access qua Console. |

Expo được nâng từ 52 lên 58, nhắm **API 36** và biên dịch với **SDK 37** theo yêu cầu của các thư viện Expo. Ứng dụng dùng icon ArenaPulse và bỏ khóa màn hình portrait. Native cần kiểm tra thiết bị thật, App Links, trang nhớ 16 KB, quy trình reviewer và mức thích ứng trên máy gập. Bản này giữ các vai trò native hiện có.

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

Lượt quét trước ghi 5 high và 1 medium. App Store Compliance Guard v2.5.5 (`ea03f4b`) hiện ghi **0 critical, 4 high và 1 medium**. Mục R8 đã hết trên báo cáo thô. Bảng trên ghi bằng chứng Gradle và các mục cần kiểm tra trên production hoặc Play Console.

Gradle build thành công APK và AAB release thử nghiệm `arm64-v8a` chưa ký, đồng thời sinh `mapping.txt`. APK báo target 36, không yêu cầu quyền overlay hoặc bộ nhớ legacy, và đạt `zipalign -c -P 16` cùng kiểm tra các phân đoạn ELF của 17 thư viện native. TypeScript và `expo install --check` đều đạt.

Kiểm thử trước đó trên PostgreSQL và Redis cô lập có 187 bài đạt, 2 bài bỏ qua. Web build, Expo prebuild, kiểm tra dependency, TypeScript và xuất Android JS bundle đều đạt. Chromium 390 px kiểm tra manifest, icon, trang quyền riêng tư, trang gửi yêu cầu xóa và trang mất mạng. Cache PWA chỉ chứa trang mất mạng. Hạ tầng production vẫn cần công bố các trang của bản này, ký APK/AAB và kiểm thử trên thiết bị thật.

Sau Expo prebuild, chạy Gradle bên dưới từ `mobile/android` để lưu bằng chứng. Dùng `:app:bundleRelease` theo quy trình phát hành nếu gửi AAB lên Play.

```bash
./gradlew --console=plain :app:dependencies --configuration releaseRuntimeClasspath > release-dependencies.txt
./gradlew :app:processReleaseMainManifest :app:assembleRelease

python3 ../../scripts/qa/verify-android-release.py \
  --android-dir . \
  --merged-manifest app/build/intermediates/merged_manifest/release/processReleaseMainManifest/AndroidManifest.xml \
  --runtime-dependencies release-dependencies.txt \
  --r8-mapping app/build/outputs/mapping/release/mapping.txt \
  --certificate-sha256 "$ANDROID_CERT_SHA256"
```

`ANDROID_CERT_SHA256` là fingerprint công khai của chứng thư ký APK hoặc chứng thư App signing trong Play Console. Chạy cho từng chứng thư nếu phát hành qua nhiều kênh. Script kiểm tra cả URL công khai và trả mã thoát khác 0 khi thiếu bằng chứng hoặc khi kiểm tra thất bại. Khai báo Play Console và thiết bị vẫn cần xác minh riêng.

## Triển khai PWA trên tên miền hiện có

Build frontend và phát hành cả `install.html`, `manifest.webmanifest`, icon, service worker, trang offline, quyền riêng tư và trang yêu cầu xóa qua cùng luồng upload frontend hiện tại. Dùng HTTPS, phục vụ đúng MIME manifest, cập nhật cache cho HTML, manifest và service worker. Trên Safari iOS có hướng dẫn Thêm vào màn hình chính, còn Chrome Android có nút cài khi trình duyệt cấp sự kiện cài đặt. Người dùng vẫn có thể mở website bình thường.

Service worker chỉ lưu trang báo mất mạng. Mọi trang đang sử dụng, yêu cầu API, checkout và thanh toán cần mạng. Hệ thống không lưu giao dịch hoặc thông tin phiên vào bộ cache offline.

Triển khai backend và migration V47 trước hoặc cùng lúc nếu phát hành luồng xóa tài khoản và App Links. ADMIN xem hàng chờ tại `GET /api/v1/admin/privacy/deletion-requests?page=0`. Vận hành xử lý từng hồ sơ và đối chiếu dữ liệu cần giữ trước khi xác nhận đã xóa cho người dùng. Cần cung cấp đầu mối hỗ trợ cho người không còn truy cập được tài khoản.

## APK miễn phí khi cần app native

1. Cài Android SDK Platform 37.0, Build-Tools 37.0.0 và JDK 21. Trong một checkout phát hành, chạy `npm ci` trong `mobile`, rồi `npx expo prebuild --platform android --clean` và `./gradlew :app:assembleRelease` từ `mobile/android`. Release dùng APK chưa ký, giữ khóa debug cho build debug.
2. Dùng khóa ký do dự án quản lý. Chạy `scripts/qa/sign-android-apk.sh <app-release-unsigned.apk> <ArenaPulse.apk>`. Script nhận đường dẫn build-tools, keystore, alias và hai mật khẩu qua biến môi trường, căn chỉnh trang ZIP 16 KB, ký và xác minh APK. Giữ mật khẩu trong kho bí mật. Kiểm tra tiếp căn chỉnh ELF của thư viện native bằng công cụ Android chính thức.
3. Sau khi build frontend, đặt `ARENA_ANDROID_CERT_SHA256` từ chứng thư đã ký APK và chạy `node scripts/qa/create-android-assetlinks.mjs frontend/dist`. Nếu phát hành thêm qua Play App Signing, thêm fingerprint của khóa **app signing** dùng cho bản tải từ Play vào danh sách phân cách bằng dấu phẩy. Phục vụ `https://arenapulse.online/.well-known/assetlinks.json` với HTTP 200, JSON, không chuyển hướng. Sau đó chạy `adb shell pm verify-app-links --re-verify vn.arenapulse.app` và kiểm tra `adb shell pm get-app-links vn.arenapulse.app`, rồi thử callback Google.
4. Đăng APK đã ký cùng SHA-256 và ghi chú phiên bản lên GitHub Releases để khách tải từ link chính thức. Duy trì package ID và khóa ký khi cập nhật. Khi cần một trang cửa hàng cho khách, nộp bản đã kiểm thử lên Uptodown.

| Kênh | Dùng cho | Chi phí và công sức cài |
|---|---|---|
| PWA trên arenapulse.online | Khách phổ thông trên Android, iPhone và desktop | Không cần phí đăng store hay tài nguyên mới. Dùng hosting hiện có, cập nhật khi mở web. |
| GitHub Releases | Native cho nhóm thử hoặc người cần APK | Miễn phí lưu bản phát hành trên repo công khai. Khách xác nhận cài nguồn ngoài, quản lý cập nhật qua trang tải. |
| Uptodown | Khách quen với trang tải dạng cửa hàng | Miễn phí đăng app theo hướng dẫn của Uptodown. Có quy trình duyệt và còn phụ thuộc thiết bị, khu vực. |

Xác minh nhà phát triển Android ngoài Play bắt đầu mở rộng toàn cầu từ tháng 1/2027 theo công bố Google. Tài khoản limited distribution miễn phí giới hạn tối đa 50 thiết bị. Quy tắc này cần tính khi lên kế hoạch phát hành APK cho nhiều người.

[GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) · [Uptodown](https://support.uptodown.com/hc/en-us/articles/4424141383181-Basic-guide-to-register-and-publish-apps-on-Uptodown) · [Xác minh Android](https://developer.android.com/blog/posts/android-developer-verification-2027) · [Android App Links](https://developer.android.com/training/app-links/configure-assetlinks) · [Trang nhớ 16 KB](https://developer.android.com/guide/practices/page-sizes)
