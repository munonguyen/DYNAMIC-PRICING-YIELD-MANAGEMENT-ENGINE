# ArenaPulse: thiết kế và triển khai LRU + Redis Sorted Set

Ngày: **07/12/2026, giờ Việt Nam**. Người dùng đã xác nhận “shorten set” nghĩa là **Redis Sorted Set (ZSET)**.

Đợt này triển khai ở **source local**, gồm cache đọc cộng đồng/đánh giá và giới hạn lượt ghi đang được dùng trong ứng dụng. Chưa phát hành backend hoặc thay đổi cấu hình Redis production.

## Quyết định thiết kế

| Vị trí | Trước | Sau |
| --- | --- | --- |
| L1 của `SingleFlightReadCache` | `ConcurrentHashMap`, loại khóa bất kỳ khi đủ 4.000; kiểm tra size và put không nguyên tử | `BoundedLruCache`, `LinkedHashMap` theo thứ tự truy cập, giới hạn nghiêm ngặt, TTL từng entry |
| Redis của `CommunityRateLimiter` | `INCR` rồi `EXPIRE` riêng; cửa sổ cố định | ZSET + một Lua script prune/count/admit/expire nguyên tử; cửa sổ trượt |
| Fallback limiter | Counter fixed-window; chỉ dọn mục hết hạn khi map lớn | Deque timestamp theo cửa sổ trượt, tối đa 10.000 bucket; từ chối bucket mới khi toàn bộ bucket đang hoạt động |
| Xóa cache theo prefix | Redis `KEYS` | Redis `SCAN`, escape ký tự glob để khớp prefix nguyên văn |

Hai cơ chế phục vụ hai mục tiêu khác nhau: LRU loại **dữ liệu đọc có thể nạp lại**, ZSET giữ lịch sử các lượt ghi **đã được chấp nhận** trong khoảng thời gian hiện tại. Không dùng LRU để đẩy bucket chống spam còn hiệu lực ra khỏi bộ nhớ.

Không thêm dependency. Cache giá/quy tắc Caffeine hiện có giữ cấu hình riêng. Không đưa session, OTP, nonce QR, chống replay, booking, tiền hoặc sổ cái vào LRU mới.

## LRU của cache đọc

`BoundedLruCache` là helper nội bộ package, lưu immutable JSON `String` trong `SingleFlightReadCache`. `get`, `put`, `remove` và `removeIf` đồng bộ trên cùng monitor; `get` hợp lệ đưa entry lên vị trí mới truy cập nhất. Khi đầy, cache thu hồi các entry hết hạn trước rồi mới loại entry ít được truy cập gần đây nhất. Cập nhật khóa đã tồn tại không loại nhầm khóa khác.

TTL tính từ lần ghi bằng `System.nanoTime()`, không gia hạn khi đọc, tránh phụ thuộc điều chỉnh đồng hồ hệ điều hành. TTL null, zero hoặc âm tắt việc lưu entry L1 đó; bỏ mức sàn 500 ms của implementation cũ. Dung lượng là số **entry**, không phải số byte. `get` và put thông thường O(1); quét entry hết hạn lúc đầy và xóa prefix O(capacity).

Mặc định **4.000 entry** mỗi JVM. Có thể cấu hình:

```properties
app.read-cache.l1-max-entries=4000
```

Giá trị phải dương; cấu hình sai làm khởi tạo bean thất bại. TTL từng callsite vẫn do service truyền vào. Constructor hai tham số được giữ cho tương thích mã gọi trực tiếp; Spring dùng constructor có tham số cấu hình.

JSON serialize/deserialize, Redis và DB loader đều chạy ngoài monitor LRU. Mỗi kết quả được deserialize thành bản riêng để thay đổi `Map`/`List` trả về không làm bẩn cache. Single-flight theo khóa tiếp tục gom các miss đồng thời trong một JVM. Owner kiểm tra lại L1 sau khi giành quyền; JSON hỏng trong Redis được coi là miss và ghi đè bằng dữ liệu mới. Runtime exception/Error từ loader được truyền ra, quyền nạp được giải phóng để request sau thử lại.

```mermaid
flowchart LR
  R["Đọc cộng đồng / đánh giá"] --> L1{"L1 LRU còn TTL?"}
  L1 -->|"Có"| C["Deserialize thành bản riêng"]
  L1 -->|"Không"| F["Gom miss theo khóa trong JVM"]
  F --> L2{"Redis có JSON hợp lệ?"}
  L2 -->|"Có"| P["Đưa vào L1"]
  L2 -->|"Không / lỗi Redis"| D["DB loader"]
  D --> W["Ghi L1 và Redis với TTL"]
  P --> C
  W --> C
```

## ZSET cho giới hạn lượt ghi

Mỗi bucket dùng một khóa `rl:comm:v2:<action>:<user UUID>`. Member là UUID của request, score là thời gian Redis theo mili giây. UUID tránh gộp nhầm nhiều lượt xảy ra cùng một mili giây. Một khóa/script phù hợp yêu cầu cùng hash slot của Redis Cluster; chưa kiểm chứng topology Cluster thực tế.

Script `src/main/resources/redis/community-sliding-window.lua` chạy theo thứ tự:

1. Đọc `TIME` của Redis để các backend dùng chung một đồng hồ.
2. `ZREMRANGEBYSCORE -inf now-window`: loại lượt đã nằm ngoài khoảng `(now-window, now]`.
3. `ZCARD`: nếu đã đủ hạn mức, trả từ chối, không thêm member và không gia hạn TTL.
4. `ZADD` member UUID rồi `PEXPIRE window`: ghi lượt được chấp nhận và dọn cả bucket khi hết hoạt động.

Script ngắn, có giới hạn cardinality theo quota; thêm member O(log N), prune O(log N + M) với M là số member bị loại. Quota/window là chính sách cố định ở phía server, không nhận từ người dùng. Các quota hiện tại giữ nguyên:

| Action | Quota |
| --- | --- |
| `comm_post` | 6 / 10 phút |
| `comm_comment` | 25 / phút |
| `comm_react` | 60 / phút |
| `comm_report` | 15 / 10 phút |
| `review_write`, `review_edit` | 10 / 10 phút |
| `review_helpful` | 60 / phút |
| `profile_media` | 12 / 15 phút |

Giữ `BusinessConflictException(ErrorCode.COMMUNITY_RATE_LIMITED)` và HTTP 409 hiện có; userId null vẫn là no-op. Chính sách không hợp lệ bị từ chối trước khi gọi Redis. Target kiểm chứng là **Redis 7.4.2**; chưa cam kết tương thích phiên bản Redis cũ hơn 7.

Ví dụ quota 3/giây: hai lượt tại t=0 và một lượt tại t=0,9. Ở t=1,0 chỉ được thêm hai lượt; lượt t=0,9 vẫn còn hiệu lực. Cửa sổ cố định trước đây có thể cho thêm ba lượt tại mốc này.

Namespace `v2` tránh WRONGTYPE với counter string cũ. Các khóa cũ tự hết TTL, không có migration DB hoặc thao tác xóa dữ liệu cũ. Trong một rollout còn đồng thời backend v1/v2, hai namespace có allowance riêng; triển khai đồng bộ/drain phiên bản cũ nếu cần quota toàn cụm không bị nới tạm thời.

## Fallback và giới hạn còn lại

Khi Redis thiếu hoặc lỗi, dùng deque timestamp monotonic trong JVM, prune và đưa ra quyết định trong một critical section. Chỉ lưu timestamp của lượt được chấp nhận. Mỗi bucket tối đa quota timestamp; map tối đa 10.000 bucket. Khi đầy, dọn bucket trống sau prune; nếu vẫn đầy, trả mã lỗi giới hạn cho bucket mới, giữ bộ đếm của bucket đang hoạt động. Quét lúc saturation O(số bucket).

Fallback **không bảo đảm quota toàn cụm**, không biết toàn bộ lượt trước đó ở Redis và mất khi restart. Chuyển Redis↔fallback có thể nới allowance. Đây là cơ chế best effort cho cộng đồng/đánh giá/media, không áp dụng vào các luồng bảo mật hoặc tài chính.

Giới hạn cache có sẵn cần xử lý riêng khi mở rộng:

- Single-flight chỉ trong một JVM; các JVM có thể đồng thời nạp DB khi cùng miss Redis. Map `inFlight` và tổng byte payload chưa có budget riêng; số entry L1 bị giới hạn không chứng minh tổng heap có giới hạn tương ứng.
- Xóa L1 chỉ tác động JVM hiện tại; L1 ở JVM khác còn dữ liệu đến TTL. SCAN không tạo snapshot nguyên tử; một loader đang chạy có thể đưa dữ liệu trở lại sau khi xóa. Một số callsite hiện xóa trước commit, nên vẫn có khả năng nạp lại dữ liệu cũ. Đợt này không đổi transaction/callsite hoặc bổ sung invalidation phân tán.
- Khi Redis lỗi lúc xóa, L2 cũ có thể tồn tại đến TTL. Không dùng các cache này làm bằng chứng dữ liệu tài chính hoặc kiểm soát quyền.
- Monitor LRU và quét khi đầy ưu tiên tính chính xác/dung lượng nghiêm ngặt. Chưa có benchmark tải production, chưa khẳng định số CCU hoặc latency mới.
- Không bật `allkeys-lru` trên Redis dùng chung session/nonce để thực hiện yêu cầu này. Redis server eviction có thể xóa dữ liệu kiểm soát khác; cấu hình production cần được đánh giá riêng.

## Kiểm chứng và tái chạy

Bằng chứng cache design được tạo trên snapshot với Redis native và PostgreSQL loopback riêng, không nạp `.env` hoặc `.env.eotp.local`, rồi dọn database tạm. Runner một lần không còn được giữ trong repository.

Kết quả tương ứng được lưu trong `assets/lru-sorted-set-2026-12-07/validation.json`; runner một lần đã được dọn khỏi repository.

Có thể đặt `ARENA_PG_BIN` để chọn thư mục PostgreSQL. Docker trên máy không chạy ở thời điểm kiểm chứng, nên Redis 7.4.2 được build trong thư mục tạm từ tag chính thức; URL/checksum ở `assets/lru-sorted-set-2026-12-07/redis-build.json`.

Lượt đầu: toàn bộ **25 test mới** về LRU/single-flight/ZSET/fallback và 2 test validation cũ đạt. Một trong hai HTTP regression cũ thiếu user seed vì `DefaultAccountsSeeder` chỉ chạy trong profile `local-demo`. Giữ nguyên test cũ và thêm fixture user tổng hợp trong filesystem Flyway location tạm, không thay application migration hoặc bật tài khoản demo. Kết quả cuối nằm ở `validation.json`; các log và kết quả trung gian đã được dọn.

**Kết quả cuối: 29/29 test đạt, 6/6 suite, 0 failure/error/skipped; toàn bộ hash source snapshot vẫn khớp worktree.** Môi trường thực chạy: Java 17, Redis 7.4.2, PostgreSQL 18.4. Flyway hiện tại phát cảnh báo PostgreSQL 18 mới hơn phạm vi hỗ trợ đã công bố của bản Flyway này; các migration và test được chọn vẫn hoàn tất. Đây là kiểm chứng local với dữ liệu tổng hợp, không phải benchmark hoặc chấp nhận production.

Các nhóm kiểm tra gồm true LRU và cập nhật entry; TTL chính xác bằng clock giả; bound dưới concurrent read/write/evict; JSON copy isolation; single-flight 16 caller; lỗi/corruption Redis; loader failure/retry; SCAN hơn 200 key và literal glob; Redis L2 giữa hai cache; quota nguyên tử giữa hai limiter với 100 request; member trùng score; prune chính xác; từ chối không tăng cardinality/gia hạn TTL; khóa v1/v2 đồng tồn tại; fallback saturation/expiry/concurrency; HTTP cộng đồng/moderation/review thật qua MockMvc và PostgreSQL.

Evidence: [kết quả cuối](assets/lru-sorted-set-2026-12-07/validation.json), [hash snapshot](assets/lru-sorted-set-2026-12-07/source-snapshot.json), [review độc lập](assets/lru-sorted-set-2026-12-07/independent-review.md). Antigravity chỉ review đọc source/thiết kế; Codex triển khai và chạy kiểm chứng. Review ban đầu không thay cho review artifact cuối hoặc kiểm thử production.

## Nguồn chính thức đã đọc

- [Oracle Java 17 LinkedHashMap](https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/LinkedHashMap.html): access order phù hợp LRU; cần đồng bộ khi nhiều luồng truy cập/sửa.
- [Redis Sorted Sets](https://redis.io/docs/latest/develop/data-types/sorted-sets/): member duy nhất, score có thứ tự, ứng dụng sliding-window rate limiter.
- [Redis Lua/EVAL](https://redis.io/docs/latest/develop/programmability/eval-intro/): nguyên tử và chặn các lệnh khác trong lúc script chạy; giữ script ngắn.
- [Redis eviction](https://redis.io/docs/latest/develop/reference/eviction/): LRU của server là xấp xỉ; không đồng nhất với strict LRU của JVM.

Tra cứu bằng TinyFish ngày 07/12/2026; metadata nguồn được giữ trong `research-sources.json`.
