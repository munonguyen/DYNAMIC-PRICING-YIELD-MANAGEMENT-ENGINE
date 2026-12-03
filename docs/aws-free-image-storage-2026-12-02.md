# Thiết kế lưu trữ ảnh miễn phí (Free Tier) trên AWS cho ArenaPulse

Ngày thiết kế: **02/12/2026 (UTC+7)**.  
Tài khoản AWS hiện hữu: `592229131176` (`ap-southeast-1`), CloudFront `E1CBOJA74ST4DL` (`arenapulse.online`), S3 frontend `arenapulse-online-fe-592229131176`.

## 1. Hiện trạng & Vấn đề cần giải quyết

Hiện tại backend đang lưu ảnh upload trực tiếp trên ổ đĩa cục bộ của EC2:

| Luồng ảnh | Service hiện tại | Đường dẫn đĩa hiện tại | Giới hạn hiện tại |
| --- | --- | --- | --- |
| Ảnh đại diện & ảnh bìa | `UserProfileMediaService` | `./data/uploads/profiles` | Đọc/ghi trực tiếp qua EC2 (`512×512` JPEG avatar, `1600×600` JPEG cover) |
| Ảnh sân & cụm sân | `CourtMediaStorageService` | `./data/uploads/courts` | Tốn dung lượng EBS EC2, không tận dụng CDN cache |
| Hồ sơ KYC / CCCD | `LessorOnboardingService` | `./data/uploads/kyc` | Chứa dữ liệu nhạy cảm, cần tách biệt hoàn toàn khỏi ảnh công khai |

Nhược điểm: tốn dung lượng/băng thông EC2, không có CDN cache tại edge, khó scale hoặc tạo instance mới.

## 2. Kiến trúc lưu ảnh miễn phí trên AWS (S3 + CloudFront OAC)

```text
[Client Web/Mobile]
   │
   ├── 1. Upload ảnh (POST multipart qua API có rate-limit + re-encode JPEG)
   │        ▼
   │   [Spring Boot Backend trên EC2]
   │        ├─ Chuẩn hóa ảnh (ProfileImageProcessor: 512x512 / 1600x600, xóa EXIF)
   │        └─ Upload bằng IAM Role (Instance Profile, không lưu key tĩnh)
   │                 │
   │                 ├── public/*  ──▶ [S3 Private Bucket: arenapulse-media-592229131176]
   │                 └── private/* ──▶ [S3 Private Bucket (SSE-S3)]
   │
   ├── 2. Xem ảnh công khai (avatar, cover, ảnh sân, bài cộng đồng)
   │        └─ GET https://arenapulse.online/media/...
   │             ──▶ [CloudFront E1CBOJA74ST4DL (Always Free 1TB/tháng)]
   │             ──▶ OAC (Origin Access Control) ──▶ S3 public/* (cache 1 năm)
   │
   └── 3. Xem ảnh nhạy cảm (KYC / CCCD)
            └─ GET /api/v1/... (kiểm tra quyền chủ sở hữu / ADMIN / MODERATOR)
            └─ Backend cấp Presigned S3 GET URL ngắn hạn (60 giây)
```

### Tại sao thiết kế này **0đ trong hạn mức Free Tier** và cực rẻ sau Free Tier?

1. **CloudFront Always Free Tier (không hết hạn sau 12 tháng):**
   - **1 TB/tháng** băng thông truyền dữ liệu ra Internet (Data Transfer Out).
   - **10.000.000** request HTTP/HTTPS mỗi tháng.
   - Truyền dữ liệu từ S3 → CloudFront **hoàn toàn miễn phí ($0)**.
   - Tận dụng ngay phân phối CloudFront `E1CBOJA74ST4DL` đang chạy `arenapulse.online` bằng cách thêm **Origin thứ 2** trỏ vào bucket media với **Origin Access Control (OAC)** và Behavior đường dẫn `/media/*`.
2. **Amazon S3 Standard Free Tier (12 tháng đầu của tài khoản AWS):**
   - **5 GB** dung lượng lưu trữ Standard.
   - **20.000** GET request và **2.000** PUT/COPY/POST/LIST request mỗi tháng.
   - Với `ProfileImageProcessor` nén JPEG sạch EXIF (~40–80 KB/avatar, ~150–250 KB/cover hoặc ảnh sân), **5 GB chứa được ~25.000–35.000 ảnh**.
   - Ngoài 12 tháng Free Tier, 5 GB tại `ap-southeast-1` cũng chỉ khoảng ~0.125 USD/tháng (~3.000đ/tháng) nếu kiểm soát tốt Lifecycle và cache.

## 3. Quy ước cấu trúc Bucket & Quy tắc bảo mật

Tạo 1 bucket riêng tên **`arenapulse-media-592229131176`** tại **`ap-southeast-1`**:
- **Block All Public Access:** `ON` tuyệt đối (mọi truy cập public đi qua CloudFront OAC, không mở public bucket).
- **Encryption:** `SSE-S3` (AES-256, miễn phí).
- **Versioning:** `Disabled` (tránh nhân đôi dung lượng lưu trữ ảnh cũ; ảnh mới luôn dùng `revision` UUID mới).

Cấu trúc key trong bucket:
- `media/profiles/{userId}/{revision}.jpg` — Avatar & Cover (công khai qua CloudFront).
- `media/courts/{tenantId}/{groupId}/{mediaId}.jpg` — Ảnh sân (công khai qua CloudFront).
- `media/community/{postId}/{mediaId}.jpg` — Ảnh bài viết cộng đồng (công khai qua CloudFront).
- `private/kyc/{entityType}/{ownerId}/{docId}.{ext}` — Tài liệu CCCD/GPKD (**chặn trên CloudFront**, chỉ đọc qua Presigned URL 60s có kiểm tra RBAC).

## 4. Tối ưu để không vượt Free Tier

1. **Header cache bất biến (`immutable`):**
   - Mọi ảnh công khai khi upload lên S3 đặt `Cache-Control: public, max-age=31536000, immutable` và key gắn `{revision}` UUID.
   - Kết quả: người dùng tải 1 lần từ CloudFront Edge sẽ cache 1 năm trên trình duyệt & Edge, giảm **>95% số lượt GET về S3**.
2. **Xóa ảnh cũ ngay khi thay ảnh mới:**
   - Giữ nguyên cơ chế `TransactionSynchronization.afterCommit()` như `UserProfileMediaService` hiện có để gọi `s3Client.deleteObject(...)` cho object `previous` ngay khi DB commit thành công.
3. **S3 Lifecycle Rule tự động dọn rác (miễn phí):**
   - Rule 1: `AbortIncompleteMultipartUpload` sau **1 ngày**.
   - Rule 2 (tùy chọn): Tự xóa file tạm `tmp/*` sau **1 ngày**.
4. **Giới hạn dung lượng & tần suất upload:**
   - Tiếp tục ép chuẩn hóa đầu vào qua `ProfileImageProcessor` / `MediaImageBinaryUtils` (chỉ nhận JPEG/PNG tối đa 8 MB đầu vào, lưu đầu ra JPEG đã nén).
   - Duy trì `CommunityRateLimiter` (12 lượt/15 phút/user) để tránh spam PUT request lên S3.
5. **AWS Budgets Zero-Spend Alert:**
   - Đặt cảnh báo AWS Budgets ở ngưỡng `$0.50` / `$1.00` gửi email ngay nếu phát sinh chi phí bất thường.

## 5. Lộ trình tích hợp vào Backend Java hiện tại

1. Thêm dependency `software.amazon.awssdk:s3` (qua `bom`) vào `pom.xml`.
2. Gắn **IAM Role** cho EC2 `i-0f7bf841e79281a1a` chỉ cấp quyền tối thiểu trên `arn:aws:s3:::arenapulse-media-592229131176/*`: `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`. (Không dùng `AWS_ACCESS_KEY_ID` tĩnh).
3. Tạo interface `MediaObjectStore` với 2 implementation:
   - `LocalDiskMediaObjectStore` (`@ConditionalOnProperty(name = "storage.provider", havingValue = "local", matchIfMissing = true)`) — giữ nguyên cho dev/test local.
   - `S3MediaObjectStore` (`@ConditionalOnProperty(name = "storage.provider", havingValue = "s3")`) — dùng cho EC2 production.
4. Cấu hình CloudFront `E1CBOJA74ST4DL`:
   - Thêm Origin S3 `arenapulse-media-592229131176.s3.ap-southeast-1.amazonaws.com` với OAC.
   - Thêm Cache Behavior path pattern `/media/*` (CachingOptimized, chỉ cho phép GET/HEAD, giữ nguyên `/api/*` trỏ EC2 và mặc định `*` trỏ frontend S3).
5. Cập nhật `UserProfileMediaService.url(...)` và `CourtMediaStorageService.toDto(...)` trả URL dạng `https://arenapulse.online/media/...` (hoặc `/media/...`) khi bật `storage.provider=s3`, và migrate các ảnh cũ từ `/opt/arenapulse/data/uploads/` lên S3 bằng `aws s3 cp`.

