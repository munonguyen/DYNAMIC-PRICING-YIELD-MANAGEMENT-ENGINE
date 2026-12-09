# ArenaPulse pagination — 07/12/2026

Codex phụ trách backend, clean code và kiểm thử. Antigravity phụ trách thiết kế/triển khai Web; Codex tích hợp và kiểm chứng đầu ra. Tất cả thay đổi trong đợt này ở **source local**, chưa deploy.

## Hợp đồng chung

Danh sách dạng bảng dùng API phân trang theo số trang. Các endpoint mới kết thúc bằng `/page`, giữ nguyên endpoint cũ để Web/Mobile chuyển dần. API dùng chỉ số trang bắt đầu từ **0**, giao diện hiển thị bắt đầu từ **1**.

```json
{
  "items": [],
  "page": 0,
  "size": 20,
  "totalElements": 0,
  "totalPages": 0,
  "hasNext": false,
  "hasPrevious": false
}
```

- Mặc định `page=0&size=20`; `size` hợp lệ từ 1 đến 100, UI cho chọn 20/50/100. Không tự đổi đầu vào sai thành một trang khác: trả HTTP 400.
- Offset tối đa 1.000.000; tìm sân dùng giới hạn có sẵn của discovery là 100.000. Nhân page × size bằng `long`, kiểm tra trước truy vấn.
- Tổng số bản ghi được tính **sau bộ lọc và trước LIMIT/OFFSET**, không suy ra từ số dòng đang hiển thị. Trang rỗng ngoài phạm vi vẫn trả tổng thật; FE dùng tổng đó để lùi về trang cuối.
- Khi tập rỗng, `totalPages=0`; `hasPrevious=page>0`. Khi còn dữ liệu, `totalPages=ceil(totalElements/size)`.
- Sort cố định phía server, có ID phụ khi trùng timestamp/tên. Không chèn sort/column từ input người dùng vào SQL. Hiện không cung cấp sort tùy ý qua query string.
- Truy vấn có bộ lọc tham số hóa. `q` là tìm chuỗi con nguyên văn, escape `%`, `_` và `\`; tối đa 200 ký tự. Mongo dùng regex được quote nguyên văn.
- Count và SELECT của PostgreSQL/JPA cùng transaction `readOnly`, isolation `REPEATABLE_READ` để metadata và rows trong **một response** dùng cùng snapshot. Các request trang khác nhau vẫn là snapshot khác nhau: chèn/xóa trong lúc chuyển trang có thể làm thay đổi vị trí. Không quảng cáo offset pagination là snapshot xuyên nhiều request.
- Dữ liệu riêng tư trả `Cache-Control: no-store`; xác thực, quyền hệ thống và tenant dùng guard hiện có. Lịch được xác nhận, tiền đã thu và tiền đã chi giữ nguyên định nghĩa nghiệp vụ.

## Phạm vi API đã triển khai

Tiền tố chung `/api/v1`. Mỗi dòng bên dưới nhận thêm `page`, `size` và trả `PageResponse<T>`.

| Route GET | Bộ lọc trước phân trang | Quyền |
| --- | --- | --- |
| `/admin/users/page` | `q`, `status`, `role` đang hoạt động | ADMIN, ACCOUNTANT |
| `/admin/tenants/page` | `q`, `status` | ADMIN, ACCOUNTANT |
| `/admin/resource-groups/page` | `tenantId`, `q`, `status` publish | ADMIN, ACCOUNTANT |
| `/admin/ledger-entries/page` | `tenantId`, `accountCode`, `direction`, `q` | ADMIN, ACCOUNTANT |
| `/admin/audit-logs/page` | `tenantId`, `action`, `q` | ADMIN, ACCOUNTANT |
| `/internal/lessor-applications/page` | `status`, `q` tên cơ sở/pháp nhân/mã hồ sơ | ADMIN, ACCOUNTANT, MODERATOR |
| `/bookings/my-tickets/page` | `status`, `q` mã lượt thuê/tên cụm/cơ sở | Chủ tài khoản |
| `/payments/history/page` | `status`, `q` như vé; giữ tiêu chí lịch sử cũ | Chủ tài khoản |
| `/account/notifications/page` | `roleScope`, `unreadOnly` | Chủ tài khoản |
| `/complaints/page` | `reservationId` | Chủ khiếu nại |
| `/finance/complaints/page` | `status` hiệu lực, `q` mã/tiêu đề/nội dung/cơ sở | ADMIN, ACCOUNTANT |
| `/finance/refunds/page` | `tenantId`, `pendingOnly`, `q` mã nghĩa vụ/lượt thuê | ADMIN, ACCOUNTANT |
| `/finance/payos/review/page` | `q` tham chiếu/lý do/order code/lượt thuê; chỉ REVIEW_REQUIRED chưa giải quyết | ADMIN, ACCOUNTANT |
| `/checkins/orders/page` | `tenantId`, `status`, `q`, `groupId`, `from`, `to` | STAFF, MANAGER đúng tenant; quyền ADMIN theo guard hiện có |
| `/checkins/history/page` | `tenantId`, `method`, `groupId` | Như orders |
| `/lessor/reviews/page` | `tenantId`, `star` 1–5, `unrepliedOnly` | Như orders |
| `/moderation/posts/page` | Hàng chờ PENDING_MODERATION | ADMIN, MODERATOR |
| `/moderation/comments/page` | PENDING_MODERATION/AUTO_HIDDEN | ADMIN, MODERATOR |
| `/moderation/reports/page` | Báo cáo OPEN | ADMIN, MODERATOR |
| `/listings/page` | `q`, `sport`, `tenantId`, `formatCode`, `players`, `rentalMode`, `from`, `to` cho lịch trống | Public |
| `/search/courts/page` | `q`, `sport`, `tenantId`, `formatCode`, `players`, `rentalMode` | Public |

`/listings/page` là nguồn của card tìm sân: tìm ID/count theo discovery, tải entity theo tập ID tối đa 100 rồi dùng chung `InventoryService.assembleListings` để lấy giá, media, rating, check-in, slot summary và lịch trống thật. Profile thể thức nằm cùng response (không gọi thêm API và không lấy listing cũ ghi đè trang mới). Các trường listing được flatten từ DTO chuẩn qua `PublishedListingPageItem`. Thứ tự giữ name/ID; sân soft-delete bị loại từ predicate discovery lẫn hydration. `from/to` mặc định từ hiện tại đến hai ngày sau, dùng cùng validator khoảng lịch hiện có.

Orders dùng `slot_start >= from AND slot_start < to` với ISO Instant, không dùng thời gian tạo đơn làm ngày chơi. `from >= to` trả 400. FE chuyển ngày Việt Nam sang biên UTC tương ứng.

`/payments/history/page` trả các lượt thuê trong lịch sử theo tiêu chí cũ, **không phải** mỗi dòng là một giao dịch ngân hàng. `paidOnlineAmount`, QR/PIN và trạng thái vẫn do mapper cũ quyết định. Không thay đổi việc thu tiền, tạo QR, ghi nhận hoàn hoặc giải quyết payOS.

## Cấu trúc backend và clean code

- `record/pagination/PageWindow`: kiểm tra biên ở một chỗ. `PageResponse`: DTO transport tường minh, danh sách bất biến, tính metadata và map item không làm đổi metadata.
- `repository/pagination/PageFilters`, `PageSql`, `JdbcPageReader`: dùng chung predicate/arguments cho count và rows. Chỉ mã phía server mới xây tên cột và sort.
- Các repository danh sách theo domain giữ phép đọc ở tầng repository. Các service `service/pagination/` điều phối mapper/transaction; controller chỉ xác thực/parse input/trả response.
- Admin tenant/group/ledger/audit tái sử dụng SQL projection/mapping với legacy read; user roles được tải theo tập user của trang, tránh N+1 và tránh tải role của toàn hệ thống.
- Orders tái sử dụng `queryVenueOrders` hiện có để giữ phân bổ tiền giữa các lượt thuê và mốc giờ nhiều slot. Check-in và review dùng builder hiện có. Khiếu nại/hoàn tiền giữ mapper/nguyên tắc tài chính cũ, count cùng filtered relation.
- Vé dùng `CustomerTicketReadService.toTicket` dùng chung để giữ điều kiện ký QR/PIN. Bản SQL projection của route mới được đối chiếu với legacy bằng kiểm thử; file `ReservationRepositoryCustomImpl` đang có reservation của một task cũ, nên được giữ nguyên byte theo baseline sau khi đối chiếu phạm vi. Chưa tuyên bố đã hợp nhất SQL ticket vào một file duy nhất.
- Thông báo và audit tôn trọng backend Mongo đang bật nếu có; không chuyển nguồn sang PostgreSQL rỗng chỉ để có pagination. Mongo dùng `createdAt,id` sort, `skip/limit` và `count` riêng cùng predicate. Chưa dùng Mongo snapshot transaction; count/rows Mongo có thể lệch khi có ghi đồng thời.
- Không thêm dependency, schema migration hoặc thay credential/cấu hình production. Các file cũ có nhiều thay đổi chưa commit được giữ và lưu preimage trong evidence; không quy tác giả của toàn dirty worktree cho đợt này.

## Thiết kế Web và phối hợp Antigravity

Antigravity tạo `PaginationBar`, `usePaginatedQuery`, `PageResponse` TypeScript và các domain adapter riêng trong `paginationApi.ts`. Không sửa module API/type đang được task khác giữ reservation. Xem [báo cáo frontend](pagination-frontend-2026-12-07.md).

UI có trước/sau, số trang, chọn số dòng, tổng số dòng đúng, loading/error/retry/empty và tiếng Việt/Anh. Dãy số dùng dạng rút gọn: đầu `1 2 3 … 10`, giữa `1 … 4 5 6 … 10`, cuối `1 … 8 9 10` nếu tổng thực là 10 trang. Luôn giữ trang đầu, trang cuối và trang đang chọn; chỉ dùng dấu `…` khi bỏ qua ít nhất hai trang. Tổng ít hơn 6 trang hiện đủ các số. Mobile vẫn có nút số và `aria-current`, nút trước/sau chỉ dùng icon nhưng giữ nhãn đọc màn hình; desktop giữ chữ trước/sau. Không đổi số mục mặc định 20 hay bộ chọn 20/50/100. Khi đổi bộ lọc hoặc tenant, trang trở về 0. Hook gate dữ liệu theo identity ngay lúc render để tránh lóe tenant trước; abort và sequence guard loại phản hồi đến muộn. Xóa/phê duyệt dòng cuối của trang sẽ lùi và đọc lại. API adapter kiểm tra nghiêm metadata, không dùng `items.length` để bịa tổng; deadline và abort còn hiệu lực trong khi đọc body JSON.

Các aggregate/KPI dùng nguồn tổng hợp riêng; không thay bằng sum của một trang. Một số selector nhỏ vẫn cần danh sách đầy đủ, ví dụ tenant selector cấp role; không diễn giải request selector đó thành bảng dữ liệu chưa phân trang. Một số card đếm trạng thái dùng request `size=1` để lấy `totalElements` theo bộ lọc; count server là tổng thật, nhưng có chi phí query cần theo dõi khi tăng tải.

Antigravity headless không có quyền command nên không tự claim/build/test. Bridge ghi nhận phần này là **unregistered**; không sửa settings hoặc claim thay danh tính Antigravity. Codex chạy build/test riêng. Một lượt sửa cuối bị từ chối `read_file`; không thử lại thao tác bị từ chối, chuyển sang nhờ Antigravity soạn patch inline để Codex tích hợp và kiểm chứng. Receipt/review không được coi là bằng chứng build hay deploy.

## Chỗ giữ luồng chuyên biệt và giới hạn

- Feed cộng đồng và đánh giá public giữ `nextCursor`/load more. Trang lịch theo tuần, sơ đồ sân và tập slot của một ngày giữ phạm vi tự nhiên; không ép chúng thành bảng có số trang.
- Nearby giữ POST riêng với tọa độ trong body, offset và tổng kết quả; không đưa GPS vào URL mới. General discovery có page adapter nhưng chưa có lọc/sort toàn cục cho từng điều kiện khả dụng theo giờ, khoảng giá, thời lượng và chế độ check-in. Những bộ lọc cục bộ phải công bố đúng phạm vi trên trang đang tải; chưa tuyên bố đã giải quyết tìm sân theo mọi điều kiện.
- Bộ quy tắc/quyền, danh mục sport/format nhỏ không cần page. Các danh sách chi tiết giới hạn tự nhiên theo một case/order dùng endpoint detail hiện có.
- Commission audit hiện có `offset/limit`, `totalEntries`, `hasMore` được giữ. Bảng doanh thu dùng tập đã tổng hợp và export hiện có; không cắt dữ liệu phục vụ tính tổng hoặc export khi đổi table paging. Chưa chuyển toàn bộ pipeline báo cáo tổng hợp/CSV thành streaming export.
- Personal/bank KYC và keyword sub-list của dashboard cũ chưa có page route mới trong đợt này; không gắn pagination giả trên một mảng đã bị cắt. Cần hợp đồng riêng nếu quy mô thực tế yêu cầu.
- Giới hạn entry và page size không thay cho benchmark. Chưa kiểm chứng kế hoạch truy vấn trên dữ liệu production hoặc tối ưu index cho mọi bộ lọc; offset sâu/count toàn tập vẫn có chi phí. Cần keyset hoặc search index nếu thực đo cho thấy không đạt yêu cầu.

## Kiểm chứng

Kết quả kiểm chứng: **42/42 backend tests** trên snapshot đã ghi, 7 suite không fail/error/skip; **13/13 kịch bản Chromium**; `tsc -b && vite build` exit 0. Frontend vẫn trùng hash bản build đã kiểm chứng. Sau lượt test, bốn file backend ngoài phạm vi pagination (`User`, `AdminUserAccountDto`, `PersonalUserProfile`, `AccountProfileResponse`) thay đổi trong workspace dùng chung; kết quả backend áp dụng cho snapshot, không xác nhận các thay đổi đồng thời ấy. Danh sách drift được lưu trong [kiểm chứng source](assets/pagination-2026-12-07/source-snapshot.json). Test catalogue đi qua 112 sân trùng tên, loại soft-delete, kiểm tra lịch trống có held capacity và giá từ mapper chuẩn, profile thể thức cùng response. Đây là kiểm thử cô lập; Mongo chỉ có query-contract mocks, chưa nghiệm thu end-to-end trên production.

Bằng chứng pagination được chụp trên snapshot cô lập với PostgreSQL/Redis loopback; runner một lần và fixture Flyway tạm không còn được giữ trong repository. Kết quả tương ứng nằm trong `assets/pagination-2026-12-07/validation.json` và `assets/pagination-2026-12-07/browser/validation.json`.

Evidence backend: [validation.json](assets/pagination-2026-12-07/validation.json), [source snapshot](assets/pagination-2026-12-07/source-snapshot.json). Các test có dữ liệu hơn 100 user/reservation trùng timestamp, lọc role/owner/tenant, nhiều trang, trang vượt cuối, input sai/overflow/wildcard, metadata chuẩn, route chưa đăng nhập/trái quyền, khiếu nại/refund/payOS/notification và regression cộng đồng/hoàn tiền. Mongo được kiểm tra query contract bằng mock, chưa chạy một Mongo instance thật.

Evidence build Web: [tsc + Vite](assets/pagination-2026-12-07/frontend-build.json). Build từ bản sao cô lập không có `.env`, không xuất bản artifact lên production.

Evidence UI: [kết quả Chromium](assets/pagination-2026-12-07/browser/validation.json). Fixture sử dụng hook/control/component React thực, phản hồi API tổng hợp và Chromium cô lập, không phải nghiệm thu màn hình production hoặc thiết bị vật lý.

Bằng chứng kiểm tra pagination hiện được giữ ở dạng máy đọc trong `assets/pagination-2026-12-07/validation.json` và `assets/pagination-2026-12-07/browser/validation.json`; gallery ảnh sinh một lần đã được dọn để tránh lưu artifact nặng trong repo.
