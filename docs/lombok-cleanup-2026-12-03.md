# Clean code bằng Lombok — 03/12/2026

Đã cập nhật 10 file Java có sẵn trong working tree, giữ nguyên hành vi nghiệp vụ và hợp đồng JSON. Đây là thay đổi source local, chưa deploy.

## Cách áp dụng

| Annotation | Nơi áp dụng | Kết quả |
| --- | --- | --- |
| `@AllArgsConstructor` | `AccountCenterService` | Thay constructor chỉ gán 7 dependency final. Giữ constructor public, đúng thứ tự/thể loại tham số và cơ chế Spring injection bằng constructor duy nhất. |
| `@NoArgsConstructor(access = AccessLevel.PRIVATE)` | `AccountAndNotificationBuilder`, `AdminAndAnalyticsBuilder`, `CommunityAndReviewBuilder`, `MarketplaceAndInventoryBuilder`, `TicketAndCheckInBuilder` | Thay 5 constructor private rỗng; các lớp chứa factory static vẫn không được khởi tạo từ bên ngoài. |
| `@Builder` | `CourtSearchResultDto`, `PublicUserProfile`, `PersonalUserProfile` | Giữ kiểu record bất biến và constructor cũ; các nơi khởi tạo thực tế trong `AdminAndAnalyticsBuilder` và `UserSocialProfileService` chuyển sang tên field rõ ràng thay cho danh sách 12–16 tham số. |

Trước lượt sửa, 53/57 file entity, 9/9 file DTO class và 6/6 Mongo document đã có cả `@Builder`, `@NoArgsConstructor`, `@AllArgsConstructor`. Các ngoại lệ entity là base class và ba composite ID đã có constructor cần thiết. Không thêm annotation chỉ để phủ số lượng.

Không thêm constructor rỗng cho service hoặc chuyển record thành POJO. Constructor có validation/normalization, overload tương thích, cấu hình Spring, field mặc định `@Builder.Default` và constructor JPA hiện có được giữ nguyên.

## Hợp đồng được giữ

- Hồ sơ công khai vẫn dùng handle đã lọc, không lộ email/điện thoại/ngày sinh/giới tính. Hồ sơ cá nhân vẫn chỉ thêm bốn trường cá nhân vào các trường công khai.
- `favoriteSports` vẫn được sao chép bất biến và chuyển `null` thành danh sách rỗng. Bộ đếm bài công khai vẫn dùng `countProfilePosts(userId, false)`.
- Mapping tìm kiếm vẫn giữ đủ 14 trường, đúng giá gốc/min/max, tỷ lệ cọc, thời lượng và score; giữ các fallback hiện có.
- Các thay đổi ErrorCode và source khác đã có trước lượt này được giữ nguyên. Bản vá được dựng từ preimage working tree, không gộp toàn bộ diff với HEAD.

## Kiểm chứng

Lệnh:

```bash
mvn -q -Dtest=LombokMappingCompatibilityTest,AccountCenterServiceTest,SearchAndAnalyticsServiceTest test
```

**13/13 test đạt**, không lỗi, không bỏ qua: 3 kiểm tra JSON/privacy/constructor injection, 8 kiểm tra nghiệp vụ tài khoản hiện có và 2 kiểm tra analytics/search hiện có. Các fixture hợp đồng đã chạy đạt trên source trước refactor; kiểm tra JSON cá nhân được tăng độ bao phủ trong lượt cuối. Fixture HTTP chỉ chạy loopback, không dùng database hay dịch vụ production.

Đối chiếu `javap` của 9 class liên quan xác nhận toàn bộ chữ ký public/protected cũ và các constructor private của factory được giữ. Chỉ thêm ba phương thức `builder()`; các helper lambda private do compiler sinh không thuộc kiểm tra tương thích API.

`git diff --check` và `git apply --reverse --check` trên bản vá cuối đều đạt. Trong 684 file baseline dưới `src`, 10 file thay đổi đúng scope, 674 file giữ nguyên hash, không xóa file; test mới được ghi riêng trong bản vá.

Bằng chứng: [kết quả test](assets/lombok-cleanup-2026-12-03/test-results.json), [log Maven](assets/lombok-cleanup-2026-12-03/maven-tests.log), [chữ ký API](assets/lombok-cleanup-2026-12-03/api-compatibility.json), [bảo toàn source](assets/lombok-cleanup-2026-12-03/preservation.json), [bản vá riêng của lượt này](assets/lombok-cleanup-2026-12-03/changes.patch).

Review độc lập chỉ đọc xác nhận các điều kiện giữ invariant của profile và constructor service. Không chỉnh reservation của nhiệm vụ khác, không nâng dependency/đổi lockfile, không commit hoặc triển khai trong lượt này.
