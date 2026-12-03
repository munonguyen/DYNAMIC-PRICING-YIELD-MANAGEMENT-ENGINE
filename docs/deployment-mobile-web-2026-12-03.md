# ArenaPulse — phát hành Web điện thoại lên S3

Ngày **03/12/2026**, giờ Việt Nam. Trạng thái: **đã deploy và xác minh trực tiếp trên production**.

## Bản phát hành

- Release: `arena-mobile-web-20261203-104326`.
- Website: `https://arenapulse.online` và `https://www.arenapulse.online`.
- S3: `arenapulse-online-fe-592229131176`, vùng `ap-southeast-1`.
- CloudFront: `E1CBOJA74ST4DL`. Invalidation `I67XFWKAKNQ2F9V8HM51DQY4U2`, đường dẫn `/*`: **Completed**.
- Thay index trên S3 lúc `2026-12-03T10:45:04.935501+07:00`; xác minh cuối `2026-12-03T10:49:53.127628+07:00`.
- JavaScript entry: `/assets/index-aCzDUedJ.js`.
- CSS: `/assets/index-CuzXbi3Y.css`.
- SHA-256 index: `6e128d3a879132dd14dd7073f90e0a302580de00a7de5e093dbe3fb7eb2c05ac`.
- ETag index trước: `"7910e1127b181856961e96be323fc6be"`; sau: `"0dd397dead3e5d9498685c107ac8cfa4"`.

Đây là bản build đã được kiểm tra tại [biên bản hoàn thiện giao diện](mobile-web-polish-2026-12-03.md), không rebuild từ một worktree mới. Hash của 27 file thuộc đợt UI và index build khớp kết quả QA trước khi đóng gói. Manifest bổ sung hash của toàn bộ frontend source/public và 120 file build; HEAD Git không đại diện đủ cho các thay đổi chưa commit.

## Cách triển khai

1. Kiểm tra AWS account, bucket và alias/origin CloudFront hiện tại.
2. Đóng băng bản build tại `/tmp/arena-mobile-web-20261203-104326-qpbcl9w9/dist` và sao lưu index cũ cùng metadata.
3. Tải **42 asset mới** với cache một năm và `immutable`; dùng `If-None-Match: *` và checksum SHA-256 được S3 xác nhận. **77 file tái sử dụng**, không có static file nào khác bị thay thế.
4. Thay `index.html` bằng `If-Match` với ETag baseline. Cache index giữ `no-cache,no-store,must-revalidate`; không xóa asset cũ.
5. Invalidate CloudFront và chỉ chốt sau khi trạng thái Completed, kiểm tra hash HTTPS và trình duyệt đạt.

Không sửa cấu hình CloudFront Function/origin, EC2, backend JAR, schema, native Android/iOS hoặc dữ liệu nghiệp vụ. Các hoạt động khác đang đăng ký ở backend/SMS không được đưa vào đợt này.

## Xác minh production

- **61 file/đường dẫn HTTPS** trả 200 và SHA-256 khớp snapshot: tất cả hashed assets, index/các route SPA được kiểm tra, privacy/terms tĩnh, favicon, app icon và alias www.
- **3 API GET công khai** đạt: providers trả `["PAYOS"]`, danh mục bộ môn và tìm sân trả JSON 200. Không thực hiện đăng nhập, OTP, giữ sân, thanh toán hoặc callback.
- **384 kiểm tra trình duyệt PASS, 0 FAIL**: 8 route × 4 độ rộng **360 / 390 / 430 / 1440 px** × VI/EN. Mỗi trạng thái kiểm tra đúng entry của bản release; geometry, thanh tab, font input và menu có kiểm tra phù hợp.
- **0 lỗi runtime, 0 HTTP lỗi, 0 request ghi nghiệp vụ** trong lượt browser; Chrome profile tạm độc lập được dọn sau kiểm tra.
- Lưu 25 ảnh; đã xem trực tiếp 6 ảnh đại diện gồm desktop, trang chủ điện thoại, tìm sân, bảng xếp hạng, tin tức và đăng nhập. Đây là Chromium viewport emulation, không phải chấp nhận trên thiết bị iOS/Android vật lý.
- HEAD S3 sau browser vẫn đúng ETag/SHA/cache metadata của bản đã phát hành.

[Manifest](assets/deployment-mobile-web-2026-12-03/release-manifest.json) · [Hash public](assets/deployment-mobile-web-2026-12-03/public-artifact-verification.json) · [Browser QA](assets/deployment-mobile-web-2026-12-03/browser-public/validation.json) · [Ảnh production](assets/deployment-mobile-web-2026-12-03/index.html).

## Khôi phục Web nếu cần

Bản index cũ và metadata được lưu tại `docs/assets/deployment-mobile-web-2026-12-03/rollback/`, đồng thời có bản sao trong `/tmp/arena-mobile-web-20261203-104326-qpbcl9w9/backup/`. SHA-256 index cũ: `e3d22db94b464b7945627080f46f00ab325cac60442e89c4c571ea2382136e84`. Các asset cũ vẫn còn trên S3.

Chỉ chạy rollback khi được yêu cầu; guard dưới đây ngăn ghi đè một bản phát hành mới hơn:

```sh
aws s3api put-object \
  --bucket arenapulse-online-fe-592229131176 --key index.html \
  --body docs/assets/deployment-mobile-web-2026-12-03/rollback/index.html \
  --content-type 'text/html; charset=utf-8' \
  --cache-control 'no-cache,no-store,must-revalidate' \
  --if-match '"0dd397dead3e5d9498685c107ac8cfa4"'
aws cloudfront create-invalidation \
  --distribution-id E1CBOJA74ST4DL --paths '/*'
```

Không cần khôi phục DB hoặc backend cho rollback giao diện này. Không xóa asset mới vì các tab đang mở có thể vẫn sử dụng chúng. Đợt phát hành này không xác minh hoặc thay đổi trạng thái gửi OTP thật, thu tiền, hoàn tiền hay payout.
