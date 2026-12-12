# Tin tức trận đấu và giải đấu — 12/12/2026

Đã deploy Web/backend ngày 12/12/2026; kiểm chứng và ranh giới vận hành ở [biên bản release](deployment-news-ai-2026-12-12.md). Source chưa commit/push. Không thêm bài sự kiện giả vào dữ liệu thật.

MANAGER/STAFF được đăng thông báo cho đúng cơ sở đang hoạt động trong quyền tenant; ADMIN vẫn đăng bài biên tập. Danh tính tác giả, tên/địa chỉ cơ sở và đơn vị tổ chức do server xác định. V67 thêm ownership vào `editorial_articles`; JSON cũ và slug chia sẻ vẫn tương thích.

Thông báo có bộ môn, giờ bắt đầu/kết thúc, hai đội hoặc thể thức giải, hạn đăng ký, trình độ, quy mô, lệ phí/giải thưởng tùy chọn, liên hệ và liên kết HTTPS của ban tổ chức. Không suy ra số chỗ còn, tỷ số, đăng ký thành công hoặc đã thu tiền. Đăng tin không giữ sân hay tạo thanh toán.

Antigravity thực hiện giao diện Web: hero theo loại bài, matchup card, tournament poster, spotlight, lịch sự kiện theo ngày, bộ lọc/tìm kiếm, trang chi tiết và trình soạn bài với ba preset/xem trước. VI/EN; thời gian luôn theo Asia/Ho_Chi_Minh. API context quyết định quyền đăng, không dựa vào role đang chọn trên UI.

API:

| Endpoint | Hành vi |
| --- | --- |
| GET `/api/v1/news`, `/{slug}` | Công khai, giữ tương thích |
| GET `/api/v1/news/publishing-context` | Quyền biên tập và danh sách cơ sở được phép |
| GET `/api/v1/news/mine` | Bài của chính người đăng |
| POST `/api/v1/news` | Tạo bài; event phải bắt đầu ở tương lai |
| PUT `/api/v1/news/{slug}` | Tác giả còn quyền tenant hoặc ADMIN sửa bài; giữ slug/identity/tenant/category event |
| POST `/api/v1/news/{slug}/cancel` | Khóa và hủy bản mới nhất, không ghi đè nội dung từ tab cũ; idempotent |

Tác giả có quyền tenant vẫn được hủy khi cơ sở đình chỉ; UI cho xem lịch sử và hủy nhưng không mở đăng/sửa mới. Bài hủy vẫn hiển thị nhãn rõ ràng. Hết hạn đăng ký/kết thúc chỉ hiển thị liên kết thông tin ban tổ chức. Lỗi hủy không làm mất bài và hiển thị thông báo tại panel.

Kiểm chứng bởi Codex:

- PostgreSQL 18 riêng, Flyway đến V67, 41 test PASS (37 ca news mới + 3 regression chat/editorial/rankings + 1 slug); không lỗi/bỏ qua. Turnstile memory/disabled trong kiểm thử, không kết nối môi trường thật.
- `npm --prefix frontend run build` PASS.
- `scripts/qa/venue-event-news/browser-check.mjs`: 10 kịch bản fixture PASS, 390/768/1440 VI/EN, MANAGER/STAFF create/edit/cancel, múi giờ trình duyệt America/Los_Angeles nhưng payload +07:00, empty/retry/error/inactive venue/registration ended. Không tràn ngang hoặc lỗi JS trong các kịch bản feed/detail/composer; ảnh lưu `/tmp/arena-news-browser`.
- Codex xem trực tiếp ảnh desktop/mobile/detail/composer; chỉnh lịch nhiều ngày để không bị cắt. 20 file thay đổi tracing có sẵn giữ nguyên hash.

Antigravity được gọi qua bridge `f6f0df22-081e-43b3-9b53-7da6047066e1`, rồi nhận các sửa sau review. Agent sửa file trực tiếp nhưng không chạy command/claim/build do giới hạn headless đã biết; Codex thực hiện validation. Receipt nằm trong Git common directory, không phải bằng chứng Antigravity tự build. Native mobile chưa có trình soạn sự kiện mới, vẫn có thể đọc JSON mở rộng qua API cũ. Đã deploy V67 và Web; migration từ V55 chỉ áp dụng V67. V56–V66 vẫn chưa áp dụng, xem biên bản release trước các lần nâng backend tiếp theo.

Chạy browser QA: `node scripts/qa/venue-event-news/preview-server.mjs`, sau đó chạy `browser-check.mjs` với `ARENA_PLAYWRIGHT_MODULE` trỏ tới Playwright đã cài. Toàn bộ API trong bộ kiểm tra bị route sang fixture; preview không dùng phiên khách hàng.
