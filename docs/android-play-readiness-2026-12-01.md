# ArenaPulse Android / Google Play readiness — 01/12/2026

## Kết luận

Có thể hoàn thiện app Android và phát hành để người dùng tải miễn phí. Không thể cam kết không bao giờ có lỗi bố cục hoặc lỗi runtime trên mọi thiết bị; có thể đặt tiêu chí phát hành đo được, kiểm thử trên ma trận thiết bị/font/ngôn ngữ, sửa toàn bộ lỗi nghiêm trọng và theo dõi lỗi sau phát hành.

“Miễn phí” có hai nghĩa cần tách riêng:

- Người dùng có thể tải app với giá **Free** và đặt thuê sân vật lý qua VietQR/MoMo/VNPAY mà không tích hợp Google Play Billing. Google liệt kê mua dịch vụ vật lý là loại thanh toán không dùng Play Billing. Quy tắc này có thể khác nếu sau này app bán tính năng/nội dung số hoặc subscription số trong app.
- Đăng app lên Google Play **không hoàn toàn miễn phí cho chủ tài khoản**: Play Console hiện thu phí đăng ký một lần **US$25**, không hoàn lại. Tài khoản cá nhân mới còn phải xác minh thiết bị Android; tài khoản cá nhân tạo sau 13/11/2023 cần closed test liên tục với ít nhất 12 tester trong 14 ngày rồi mới xin quyền production.

## Bằng chứng đọc từ worktree hiện tại

- Android app là React Native/Expo riêng trong `mobile/`, package `vn.arenapulse.app`, Expo SDK `52.0.49`, React Native `0.76.5`.
- `npm run typecheck` đạt. `npx expo-doctor` đạt 17/18; báo ba dependency chưa đúng phiên bản SDK 52: AsyncStorage `3.1.1` (mong đợi `1.23.1`), `expo-asset 58.0.21` (mong đợi `~11.0.5`), React Native `0.76.5` (mong đợi `0.76.9`). Cần xác minh lockfile sạch và toàn bộ dependencies trước build release.
- Từ 31/08/2026, Google Play yêu cầu app mới và cập nhật nhắm Android 16 / API 36 trở lên. SDK 52 không phải nền tảng nên tiếp tục phát hành mà chưa nâng cấp/kiểm tra target API. Tài liệu Expo hiện liệt kê SDK 58 với React Native 0.88 và Android target API 36; nên nâng SDK tuần tự theo từng major, chạy Expo Doctor sau mỗi bước.
- API và Socket.IO mặc định trỏ về localhost (`127.0.0.1`, `10.0.2.2`) nếu không đặt `EXPO_PUBLIC_API_BASE_URL` và `EXPO_PUBLIC_SOCKET_URL`. Đây là cấu hình dev; build production phải dùng HTTPS/WSS domain thật. Thư mục mobile hiện chưa có `eas.json`, icon/splash assets hay Android project được sinh sẵn; đây là việc release, không phải bằng chứng có lỗi runtime.
- Đăng ký tài khoản có trong app. Không tìm thấy luồng người dùng yêu cầu xóa tài khoản trong mobile; Google Play yêu cầu đường xóa trong app **và** một trang web công khai cho yêu cầu xóa cùng dữ liệu liên quan. Cần xác định thời hạn lưu chứng từ tài chính hợp pháp và giải thích dữ liệu nào giữ lại.
- Trang/chính sách quyền riêng tư và khai báo Data safety cần được hoàn thiện, rà theo dữ liệu thực tế gửi tới API, chat socket, thanh toán và SDK. Google yêu cầu privacy-policy URL trên store và trong app; mọi app trên các track ngoài internal test phải hoàn thành Data safety, kể cả app tuyên bố không thu thập dữ liệu.
- Checkout chính là thuê sân thể thao, tức dịch vụ vật lý. Cơ chế thanh toán gateway hiện có có thể tiếp tục nếu đúng chính sách Google; nhưng trạng thái vận hành hiện ghi VietQR/MoMo sandbox, VNPAY chưa trong provider list và OTP thật chưa cấu hình. Cấu hình production này phải được xử lý trước khi quảng bá checkout như thanh toán thật.
- Trong môi trường rà soát này không có `adb`, `emulator` hay lệnh `eas` trên PATH; có Java 17. Chưa tạo Android AAB hoặc chạy trên emulator/điện thoại. Đây là kiểm tra source/cấu hình, không phải xác nhận build release đã sẵn sàng.

## Lộ trình hoàn thiện

1. **Chốt phạm vi phát hành:** USER đặt sân và nhận vé; STAFF check-in; MANAGER/ACCOUNTANT/ADMIN/MODERATOR được đưa vào Android release đầu hay web portal tiếp tục xử lý. Chọn role thật cho Play reviewer, không để tài khoản demo quyền ADMIN dùng chung với khách.
2. **Khóa nền tảng Android:** nâng Expo SDK theo từng major tới SDK đang hỗ trợ API 36; sửa API/dependency breakage mỗi bước; chạy `npx expo install --fix`, `npx expo-doctor`, TypeScript và clean Android release build. Giữ `vn.arenapulse.app` ổn định sau khi tạo listing.
3. **Thiết lập production build:** đặt API `https://arenapulse.online/api/v1`; cấu hình WSS URL thật; bỏ toàn bộ localhost khỏi biến release; đặt app icon, adaptive icon, splash, version/versionCode, orientation, quyền tối thiểu, deep links và signing key backup. Có thể build local với Android Studio/Android SDK và Gradle, không bắt buộc mua Expo cloud builds.
4. **Bổ sung quyền riêng tư và tài khoản:** trang privacy policy công khai, link trong app; in-app account deletion path và web request endpoint; Data safety khai đúng dữ liệu của backend/SDK và thời hạn giữ; Terms/điều kiện thanh toán; hướng dẫn reviewer đăng nhập/OTP. Không dùng OTP giả hay bypass trong production.
5. **Kiểm thử bố cục theo ma trận:** Android nhỏ 320–360dp, phổ biến 390–430dp, tablet/foldable; Android cũ còn được hỗ trợ tới Android 16; font mặc định và scale 1.3x/2x; Vietnamese/English với chuỗi dài; bàn phím mở, safe area, thanh điều hướng gesture, offline/latency cao. Chụp ảnh toàn bộ màn hình/role, rà mọi vùng ngang, text clipping/overlap, touch target và tương phản. Thêm kiểm thử luồng chính với fixture test và API sandbox.
6. **Pre-release:** cài AAB trên thiết bị thật; test đăng ký/đăng nhập/khôi phục phiên, giữ sân, xác thực email, tạo QR, trả số dư, tải vé, hủy/hoàn, thu quầy và check-in. Chạy Play pre-launch report trên closed test, sửa crash/ANR và lỗi accessibility; Google nói report giúp tìm vấn đề nhưng không đảm bảo phát hiện tất cả lỗi.
7. **Phát hành và theo dõi:** hoàn thành store listing, ảnh chụp, mô tả/trailer nếu cần, content rating, target audience, Ads declaration, Data safety, privacy/delete URLs; khai báo thông tin đăng nhập cho reviewer. Với personal account mới, duy trì 12 tester opt-in 14 ngày liên tục trước khi xin production access. Phát hành staged, theo dõi Android vitals, crash và phản hồi bố cục rồi mới tăng rollout.

## Tiêu chí phát hành đề xuất

- Không có lỗi build, crash khởi động, ANR, lỗi P0/P1 ở luồng đặt sân/thanh toán/vé.
- Không có màn hình bị cắt, chồng, tràn ngang ở device/font/language matrix đã công bố; màn hình dài cuộn được và thao tác quan trọng không bị bàn phím che.
- Luồng tiền được backend xác nhận; không báo đã thu chỉ vì render QR hoặc browser quay lại; sandbox/test được ghi rõ.
- Không chứa URL localhost, khóa/test credential, seed account hoặc quyền Android không cần thiết trong artifact production.
- Privacy, account deletion, Data safety, reviewer access và store listing khớp hành vi thật của app.

Các tiêu chí này tạo cơ sở kiểm chứng chất lượng có phạm vi. Không thể chứng minh tuyệt đối “không lỗi trên mọi máy” bằng một lượt build hay Play pre-launch report.

## Tài liệu chính thức

- Google Play Console: [phí và tạo tài khoản developer](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en).
- Google Play Console: [closed test cho personal accounts mới](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en).
- Android Developers: [target API level, API 36 từ 31/08/2026](https://developer.android.com/google/play/requirements/target-sdk).
- Google Play Console: [chính sách thanh toán và dịch vụ vật lý](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en).
- Google Play Console: [account deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en), [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en), [prepare app for review/privacy policy](https://support.google.com/googleplay/android-developer/answer/9859455?hl=en), [pre-launch report limitations](https://support.google.com/googleplay/android-developer/answer/9844487?hl=en).
- Expo: [SDK 58](https://expo.dev/changelog/sdk-58), [upgrade SDK incrementally](https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/), [local builds](https://docs.expo.dev/build-reference/local-builds/).

## Trạng thái nghiên cứu

Đã chạy `npm run typecheck` và `npx expo-doctor`, đọc cấu hình/mã mobile, kiểm tra các mục build/runtime liên quan và đối chiếu tài liệu Google/Expo chính thức ngày 01/12/2026. Không sửa mã app, không tạo AAB, không tạo Play Console account và không submit app.
