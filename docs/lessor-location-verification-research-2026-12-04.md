# Nghiên cứu Nghiệp vụ Giao diện & Thiết kế Phối hợp: Xác minh Vị trí Cơ sở Cho thuê (Lessor KYC)

**Ngày lập:** 04/12/2026  
**Phạm vi nghiên cứu:** Antigravity (Nghiệp vụ giao diện Web/Mobile & trải nghiệm người thuê/duyệt) phối hợp với Codex (Code & logic nghiệp vụ Backend/DB).  
**Trạng thái:** Tài liệu nghiên cứu & đề xuất hợp đồng FE–BE (chưa sửa code KYC/BE cho tới khi hai bên chốt spec).

---

## 1. Bối cảnh & Lỗ hổng đã xác minh trong mã nguồn hiện tại

Qua đối chiếu trực tiếp mã nguồn Web (`frontend/`), Mobile (`mobile/`) và Backend (`src/main/`):

1. **Onboarding Chủ sân thiếu hoàn toàn tọa độ & bằng chứng vị trí mặt tiền:**
   - `frontend/src/web/roles/lessor/components/LessorOnboardingSection.tsx` (Bước 2) và `frontend/src/shared/utils/lessorLegalValidator.ts` chỉ kiểm tra địa chỉ dạng text tự do (`venueAddress`, `city`, `district`) và 1 ảnh `courtPhoto`.
   - `SubmitLessorApplicationRequest` / `CustomerKycSubmissionController.java` chỉ nhận 4 tệp (`cccdFront`, `cccdBack`, `businessDoc`, `courtPhoto`), không có `latitude`, `longitude`, nguồn tọa độ (`GPS_ON_SITE` vs `MAP_PIN`), sai số GPS (`accuracyMeters`), hay ảnh mặt tiền/biển hiệu tại địa chỉ (`facadePhoto`).
   - Mobile (`mobile/`) hiện chưa có luồng đăng ký Chủ sân tại chỗ (nơi lấy GPS điện thoại ngay tại sân thực tế chính xác hơn trên laptop).

2. **Duyệt KYC tạo `Tenant` bị trống tọa độ (`NULL`):**
   - Trong `src/main/java/com/yieldengine/service/LessorOnboardingService.java` (`reviewApplicationInternal`), khi quyết định `APPROVED`, hệ thống chỉ gán `address = venueAddress + ", " + district + ", " + city`, **để `Tenant.latitude` và `Tenant.longitude` bằng `null`**.
   - Hậu quả: cơ sở mới duyệt bị loại khỏi tìm kiếm gần đây (`/nearby` lọc `VALID_COORDINATES`) hoặc người chơi không có ghim tọa độ chính xác để đi tới đúng sân.

3. **Bàn thẩm định Admin / Moderator chưa đối chiếu được vị trí & ảnh thực địa:**
   - `frontend/src/web/roles/admin/components/AdminKycReviewPanel.tsx` và `frontend/src/web/roles/moderator/ModeratorTrustCenter.tsx` hiện chỉ hiển thị địa chỉ chữ + tên `storageKey` thô (`cccdFrontStorageKey`, `businessDocStorageKey`, `courtPhotoStorageKey`).
   - `AdminKycReviewController.java` chưa có endpoint tải/xem trước tệp chứng từ KYC, nên người duyệt không mở xem được ảnh mặt sân hay giấy phép kinh doanh để đối chiếu với địa chỉ khai báo.

4. **Chủ sân sau khi duyệt & Khách xem lịch:**
   - `LessorPartnerPortal.tsx` chưa có giao diện quản lý/hiển thị ghim vị trí sân (dù `InventoryService.updateVenueSettings` có nhận `latitude`/`longitude`), và chưa có cơ chế khóa đổi tọa độ quá bán kính an toàn sau khi KYC đã duyệt.
   - `frontend/src/web/roles/user/pages/CustomerSchedulePage.tsx` (dòng 1282) mở Google Maps bằng query text (`venueName, venueAddress`) thay vì ưu tiên tọa độ `lat,lng` đã xác minh của cơ sở.

5. **Ràng buộc thư viện bản đồ hiện có:**
   - `frontend/package.json` và `mobile/package.json` hiện **không cài** `leaflet`, `mapbox`, `react-native-maps` hay `expo-location`. Nếu thiết kế UI bản đồ cần cân nhắc gói nhẹ không phụ thuộc API key trả phí (ví dụ OpenStreetMap/Leaflet hoặc bản đồ ghim + GPS trình duyệt + đối chiếu Google Maps preview) và đồng bộ cài đặt Expo nếu áp dụng cho Mobile.

---

## 2. Kiến trúc Nghiệp vụ Giao diện 4 Lớp Đề xuất

```mermaid
flowchart LR
    A["1. Onboarding Bước 2<br/>Địa chỉ + GPS/Ghim bản đồ + Ảnh mặt tiền & mặt sân"] --> B["2. Thẩm định Admin / Moderator<br/>Xem ảnh thực tế + Bản đồ đối chiếu + Risk vị trí"]
    B -->|APPROVED| C["3. Provision Tenant<br/>Khóa tọa độ đã xác minh & chống tự ý dời >200m"]
    B -->|NEEDS_LOCATION_PROOF / REJECTED| A
    C --> D["4. Khách đặt sân & Vé QR<br/>Huy hiệu Vị trí xác minh + Chỉ đường đúng tọa độ"]
```

### Lớp 1 · Bước 2 Onboarding (`LessorOnboardingSection` + bổ sung Mobile)
- **Tọa độ cơ sở bắt buộc (chống sân ma):**
  - Ba phương thức hỗ trợ người đăng ký trung thực nhưng linh hoạt theo thiết bị:
    1. **Lấy GPS trực tiếp tại cơ sở** (`navigator.geolocation` với `enableHighAccuracy: true`, ghi nhận `locationAccuracyMeters`, `locationCapturedAt`, cảnh báo nếu sai số `> 150m`).
    2. **Chọn/kéo ghim vị trí trên bản đồ tương tác** hoặc **dán tọa độ / link Google Maps** (`@lat,lng`, `?q=lat,lng`), luôn gắn nguồn là `MAP_PIN` để phân biệt rõ với `GPS_ON_SITE`.
  - Hiển thị ngay **Thẻ xem trước vị trí**: tọa độ làm tròn 6 chữ số thập phân, nhãn nguồn (`Đã lấy GPS thực địa` / `Ghim bản đồ`), sai số GPS, và nút **"Kiểm tra điểm ghim trên Google Maps"** trước khi cho phép qua Bước 3.
- **Tách 2 ảnh bằng chứng thực địa thay cho 1 ảnh sân đơn lẻ:**
  1. **Ảnh mặt tiền / bảng hiệu tại địa chỉ** (`facadePhoto` — nhìn rõ tên cơ sở hoặc bảng số nhà/lối vào).
  2. **Ảnh thực tế mặt sân bên trong** (`courtPhoto`).
  - Giữ nguyên kiểm tra SHA-256 chống nộp trùng 1 ảnh cho cả 2 ô hoặc dùng lại ảnh từ hồ sơ khác.

### Lớp 2 · Bàn Thẩm định Admin & Moderator (`AdminKycReviewPanel` & `ModeratorTrustCenter`)
- **Mục #8 trong Checklist Thẩm định — "Vị trí & thực địa cơ sở":**
  - Hiển thị rõ: Địa chỉ hành chính đầy đủ, tọa độ `(lat, lng)`, nguồn (`GPS_ON_SITE` / `MAP_PIN`), sai số GPS (`±XX m`), khoảng cách đối chiếu (nếu ảnh có EXIF GPS — chỉ dùng làm **gợi ý/cảnh báo**, KHÔNG chặn cứng vì ảnh gửi qua Zalo/Messenger hay chụp lại thường bị xóa EXIF).
  - Hiển thị các **cảnh báo rủi ro vị trí từ BE**: tọa độ ngoài lãnh thổ Việt Nam, lệch tỉnh/thành phố khai báo, hoặc trùng/quá gần (`< 50m`) một cơ sở đã duyệt khác chưa liên kết.
  - **Xem ảnh chứng từ trực tiếp trong modal thẩm định:** thay cho chỉ hiển thị chuỗi `storageKey`, Admin/Moderator bấm mở xem ảnh CCCD, giấy phép kinh doanh, **ảnh mặt tiền** và **ảnh mặt sân** qua endpoint xác thực nội bộ (tái sử dụng mô hình tải chứng từ bảo mật như `ComplaintEvidenceService`).
  - Nâng cấp `ModeratorTrustCenter.tsx` để Moderator xem được địa chỉ, tọa độ và ảnh giống `AdminKycReviewPanel.tsx`.
- **Hành động xử lý:** giữ `APPROVED`, `REJECTED` và cân nhắc bổ sung trạng thái `NEEDS_LOCATION_PROOF` (trả lại để đối tác bổ sung đúng ghim/ảnh mặt tiền mà không phải nhập lại từ đầu).

### Lớp 3 · Khóa vị trí sau duyệt & Quản lý Chủ sân (`LessorPartnerPortal`)
- Khi `APPROVED`, `LessorOnboardingService` ghi thẳng `latitude`, `longitude`, `locationVerificationStatus = 'VERIFIED'`, `locationVerifiedAt` sang `tenants`.
- Trên portal Chủ sân hiển thị badge **"Vị trí đã xác minh KYC"** kèm bản đồ nhỏ & link chỉ đường thực tế của cơ sở.
- **Nghiệp vụ chống lách sau duyệt:** nếu Chủ sân cập nhật tọa độ/địa chỉ trong `updateVenueSettings` vượt ngưỡng bán kính cho phép (đề xuất **`> 200 m`** hoặc đổi quận/thành phố), BE từ chối cập nhật trực tiếp hoặc chuyển sang yêu cầu thẩm định vị trí mới trước khi áp dụng ra public listing.

### Lớp 4 · Hiển thị minh bạch cho Người thuê sân (`Courts`, `CourtDetailView`, `Checkout`, `CustomerSchedulePage`)
- Trên trang chi tiết sân và **Vé đặt sân (`CustomerSchedulePage`)**:
  - Ưu tiên tạo link chỉ đường Google Maps từ tọa độ đã xác minh (`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`) thay vì chỉ tìm kiếm theo chữ.
  - Hiển thị rõ 1 trong 2 trạng thái trung thực:
    - **`Vị trí đã xác minh thực địa`** (sân được duyệt kèm tọa độ KYC).
    - **`Địa chỉ do cơ sở tự khai báo · Chưa ghim GPS`** (cho các sân cũ trước khi nâng cấp KYC).
  - Trong luồng Khiếu nại hiện có (`CustomerComplaintPanel` — nhánh local V57), hỗ trợ danh mục báo cáo sai vị trí/không đúng thực tế khi người chơi lên sân không khớp địa điểm.

---

## 3. Đề xuất Hợp đồng Dữ liệu FE ↔ BE (Chờ Codex rà soát & chốt)

### 3.1. Migration & Bảng `lessor_applications` / `tenants` (đề xuất để Codex kiểm tra)
- `lessor_applications`:
  - `venue_latitude NUMERIC(9,6)`, `venue_longitude NUMERIC(9,6)`
  - `location_source VARCHAR(24)` (`GPS_ON_SITE` | `MAP_PIN` | `COORDS_PASTE`)
  - `location_accuracy_meters INTEGER NULL`
  - `location_captured_at TIMESTAMPTZ NULL`
  - `facade_photo_storage_key VARCHAR(500)`, `facade_photo_sha256 VARCHAR(64)`
  - `exif_latitude NUMERIC(9,6) NULL`, `exif_longitude NUMERIC(9,6) NULL`, `location_risk_flags TEXT NULL`
- `tenants`:
  - Bổ sung `location_verification_status VARCHAR(24) NOT NULL DEFAULT 'UNVERIFIED'` (`VERIFIED` | `UNVERIFIED` | `REVERIFY_REQUIRED`), `location_verified_at TIMESTAMPTZ NULL`, `location_verified_by UUID NULL`.

### 3.2. Endpoints đề xuất
1. `POST /api/v1/lessor-applications`:
   - `SubmitLessorApplicationRequest` bổ sung `venueLatitude`, `venueLongitude`, `locationSource`, `locationAccuracyMeters`, `locationCapturedAt`.
   - Multipart bổ sung `@RequestPart("facadePhoto") MultipartFile facadePhoto` (kiểm tra đủ 5 hash SHA-256 khác nhau & không tái sử dụng).
2. `GET /api/v1/internal/lessor-applications/{id}/documents/{docType}` (`docType` ∈ `cccd-front|cccd-back|business-doc|facade-photo|court-photo`):
   - RBAC `ADMIN | MODERATOR` (tài chính/accountant không cần xem ảnh CCCD nếu muốn thu hẹp quyền), trả stream nhị phân với `Content-Type` theo magic-bytes đã kiểm chứng + `X-Content-Type-Options: nosniff`.
3. `POST /api/v1/internal/lessor-applications/{id}/review`:
   - Copy `venueLatitude`, `venueLongitude` sang `Tenant` và đặt `locationVerificationStatus = 'VERIFIED'`.
4. `PATCH /api/v1/inventory/tenants/{tenantId}/settings` (`UpdateVenueSettingsRequest`):
   - Nếu `tenants.location_verification_status = 'VERIFIED'` và tọa độ mới lệch > `200m` so với tọa độ đã xác minh, chặn đổi trực tiếp hoặc đưa vào hàng đợi re-verify.
5. `PublicCatalogue` (`PublishedListing` / `MyTicketRecord`):
   - Trả kèm `venueLatitude`, `venueLongitude` và `locationVerificationStatus` để FE dựng badge tin cậy & link chỉ đường chính xác.

---

## 4. Câu hỏi cần Codex nghiên cứu & phản hồi trước khi triển khai
1. **Chính sách ảnh & EXIF:** Xác nhận xử lý EXIF GPS ở mức *risk flag hỗ trợ Moderator* (`EXIF_MATCH` / `EXIF_MISMATCH_GT_500M` / `NO_EXIF`) thay vì chặn nộp đơn.
2. **Bảo mật tệp KYC:** `kycStorageRootDir` hiện lưu cục bộ hay cần chuẩn hóa chung với S3/storage trên EC2; cấu hình quyền `MODERATOR` xem ảnh chứng từ ở `AdminKycReviewController` có hợp lệ với chính sách RBAC hiện hành không?
3. **Ngưỡng chống dời địa điểm & trùng tọa độ:** Ngưỡng `200m` khi sửa tọa độ sau duyệt và `50m` cảnh báo trùng cơ sở khác có phù hợp với cụm nhiều sân cạnh nhau trong một khu liên hợp thể thao không?
4. **Tính tương thích ngược (`V62+`):** Trên production (`V55`), cần bảo đảm FE fallback an toàn khi cột/endpoint mới chưa deploy lên EC2.
