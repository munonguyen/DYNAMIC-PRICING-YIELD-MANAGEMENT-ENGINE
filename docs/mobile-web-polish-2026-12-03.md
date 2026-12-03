# ArenaPulse — hoàn thiện Web trên điện thoại

Ngày **03/12/2026**, giờ Việt Nam. Trạng thái cập nhật: **đã deploy Web lên S3/CloudFront và xác minh production**; xem [biên bản phát hành](deployment-mobile-web-2026-12-03.md).

## Phân công và phạm vi

- Codex: điều hướng, safe area, header/popover/drawer, nút dùng chung, chat, đăng nhập, kiểm tra trình duyệt và tích hợp.
- Nhóm nội dung A: trang chủ, danh sách sân, bảng xếp hạng, tin tức; bổ sung bảng giá dạng thẻ và căn chỉnh đánh giá sân.
- Nhóm nội dung B: cộng đồng, tài khoản, lịch, chi tiết sân, trang chủ sân; bổ sung bố cục hộp thư, OTP và bộ chọn cảm xúc.
- Antigravity `/teamwork`: review source chỉ đọc; receipt đã nhận và ACK qua bridge. Không quy kết phần sửa/build cho Antigravity.
- Tất cả nhóm sửa trong các phạm vi tách biệt thuộc claim Codex. Giữ các thay đổi chưa commit có sẵn; không commit, sửa backend hoặc native Android/iOS. Lượt chỉnh UI ban đầu chưa deploy; lần phát hành tiếp theo được ghi tại biên bản bên trên.
- Claim cũ về `totals` của API bảng xếp hạng được hoãn và giải phóng để tập trung yêu cầu UI này; không mô tả hạng mục đó là đã thực hiện.

## Kết quả giao diện

1. Thanh đầu trang ổn định trên điện thoại; vùng chạm lớn hơn; menu tài khoản/thông báo có giới hạn chiều cao và nằm trong chiều ngang màn hình. Header tài khoản gọn hơn và tiêu đề tài khoản không còn bị che.
2. Thanh tab dưới có vùng chạm tối thiểu44 px và ngân sách safe area dùng chung với nút chat/cuối trang. Nút chat gọn trên điện thoại. Nội dung bù inset trên khi dùng `viewport-fit=cover`.
3. Trang chủ không bị cắt bởi giới hạn chiều cao desktop. Tìm nhanh có hai cột và CTA toàn hàng; khoảng cách/card/type được điều chỉnh cho điện thoại.
4. Danh sách sân giữ các bộ lọc chính; bộ lọc chi tiết có thể mở/đóng. Card, metadata và bộ chọn không tràn ngang. Chi tiết sân hiển thị thông tin sân trước phần giải thích quy trình; ngày chọn có dạng ngắn dễ đọc.
5. Bảng xếp hạng có bộ lọc dễ chạm, podium/các hàng thông tin đều hơn; tin tức và cộng đồng dùng các dải lọc cuộn tại chỗ. Account/lịch/shop/đánh giá được giảm padding lồng và sửa các hàng xuống dòng.
6. Bảng giá dùng các thẻ trên điện thoại từ cùng dữ liệu hiện có, giữ bảng desktop. CTA dài có thể xuống dòng; input điện thoại tối thiểu16 px. OTP không bị ép chiều rộng; bộ chọn7 cảm xúc dùng lưới có vùng chạm44 px.

## Kiểm chứng

[Thư viện ảnh](assets/mobile-web-2026-12-03/index.html) · [Kết quả máy đọc](assets/mobile-web-2026-12-03/summary.json) · [Log build](assets/mobile-web-2026-12-03/build.log).

- Ma trận80 trạng thái: 10 route × 4 độ rộng360 / 390 / 430 / 1440 × 2 ngôn ngữ VI/EN. Route khách `/account` chuyển tới đăng nhập đúng thiết kế.
- Kết quả public mới nhất sau ghép các kiểm tra thay thế: **394 PASS, 0 FAIL**. Đợt đầu có1 lỗi CTA tràn ở360px và12 cảnh báo kiểm tra nhầm thanh tab trên trang đã chuyển sang login; đã sửa UI/checker và chạy lại32 trạng thái bị ảnh hưởng: **166 PASS, 0 FAIL**. Giữ nguyên báo cáo ban đầu để đối chiếu.
- Tương tác public: **8 PASS** — mở bộ lọc, xem chi tiết sân, đổi tab venue BXH, tìm kiếm, mở đăng ký. Harness fixture ban đầu có lỗi import `createRoot`; đã sửa harness và xác minh riêng, không coi đó là lỗi runtime của ứng dụng.
- Fixture thành phần mới nhất: **32 PASS, 0 FAIL** (30 kiểm tra cuối cho header 6 vai trò/hồ sơ/cảm xúc, cộng2 kiểm tra OTP đã đạt và không thay đổi). Không dùng tài khoản hay OTP thật.
- Kiểm tra sâu mới nhất: **6 PASS, 0 FAIL** — bảng giá, footer, thứ tự chi tiết sân, ngày chọn, runtime và giới hạn request. Safe-area emulation47px trên/34px dưới: **6 PASS, 0 FAIL**.
- TypeScript build, Vite production build và `git diff --check` trên các file liên quan: **PASS**. Node Homebrew của máy thiếu `libsimdjson.29`; dùng `/usr/local/bin/node` đã có sẵn để chạy các script, không đổi môi trường hệ thống.

Lệnh build thực tế từ gốc repo:

```sh
/usr/local/bin/node frontend/node_modules/typescript/bin/tsc -b frontend
/usr/local/bin/node frontend/node_modules/vite/bin/vite.js build --config frontend/vite.config.ts frontend
```

Runner kiểm tra nằm tại `scripts/qa/mobile-web-responsive.mjs`; mặc định chỉ nhận origin loopback. Nó tạo Chrome profile tạm và dọn khi xong, chặn request ghi; fixture thay entry module chỉ trong trình duyệt và chặn API. Preview Vite của lượt này dùng cổng 5179 và proxy GET tới API public để hiển thị dữ liệu.

## Giới hạn

- Đã phát hành lên S3/CloudFront lúc 10:45 ngày 03/12/2026; kết quả kiểm tra production nằm trong biên bản phát hành riêng.
- Kiểm tra bằng Chromium và mô phỏng safe area, chưa phải kiểm chứng trên Safari/iPhone hoặc Android vật lý. Không xác minh đầy đủ các dashboard quản trị có dữ liệu thật; chỉ khung điều hướng của 6 vai trò dùng fixture.
- Đây là kiểm tra giao diện. Không gửi OTP, tạo booking, thu tiền, hoàn tiền, callback hoặc payout production. Không thay đổi điều kiện xác thực, giá thuê đóng băng hay guards thanh toán.
- Build vẫn có cảnh báo chunk lớn hơn 500 kB; đợt này chưa tách bundle. Hash source/build nằm trong `summary.json` để nhận diện chính xác worktree đã kiểm tra.
