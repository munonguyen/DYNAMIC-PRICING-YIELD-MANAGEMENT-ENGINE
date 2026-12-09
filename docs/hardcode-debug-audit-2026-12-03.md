# Rà soát hardcode và khả năng debug — 03/12/2026

Phạm vi: cấu hình Web/realtime, kết nối Mobile, dữ liệu mặc định trong catalogue/đánh giá/hồ sơ chủ sân và hai Java bridge. Kết quả là thay đổi source local; chưa triển khai Web, backend hay Mobile.

## Các vấn đề đã xử lý

| Vấn đề đã kiểm chứng | Thay đổi |
| --- | --- |
| Vite đọc `process.env` trước khi dotenv được nạp; proxy trong `.env.local` không có hiệu lực. | Nạp `loadEnv` theo mode tại thư mục frontend; shell env vẫn ưu tiên. |
| Backend mặc định `8080` nhưng Web proxy và realtime mặc định `8085`. | Thống nhất mặc định `8080`; tiếp tục cho phép cấu hình target. |
| `npm run dev` ép `5173`, ghi đè `5174` trong Vite và lệch mặc định callback/origin Google OAuth. | Bỏ cổng trong npm script; dùng `VITE_DEV_PORT` mặc định `5174`, kiểm tra giá trị và `strictPort` để không âm thầm chuyển cổng. |
| Mobile cấu hình API local/staging nhưng socket vẫn mặc định production. | Socket lấy origin từ `API_BASE_URL` khi không có `EXPO_PUBLIC_SOCKET_URL`. |
| Hai Java bridge khai báo alias cấu hình khác nhau. | Chuẩn hóa URL/secret của community bridge theo các alias đang được chat bridge sử dụng; kiểm thử gửi HTTP thực tới gateway fixture. |
| Gateway dùng timeout `2500` cố định và bắt lỗi backend mà không có thông tin chẩn đoán. | Thêm `CHAT_BACKEND_TIMEOUT_MS`; log lỗi mạng/timeout và HTTP 5xx bằng loại lỗi/status, giữ nguyên guard từ chối truy cập. Không log token, body hay khóa. |
| Mobile bù `4.9` sao, review `5` sao, `verified: true`, 98% phản hồi, số năm/sân/phí khi thiếu provider. | Loại bỏ dữ liệu tự bù; giữ dữ liệu thật và giá trị zero do API cung cấp. Điểm/sao không có dữ liệu hiển thị `—`. |
| Card/detail/profile vẫn có huy hiệu xác minh hoặc follower `128` mặc định; profile còn tự hiện online/voucher. | Chỉ hiện trạng thái xác minh theo provider; follower thiếu hiển thị `—`; online/voucher cần dữ liệu. Áp dụng cả Home, hồ sơ chủ sân và phần provider khi tiếp tục vé giữ chỗ. |

Đã gom định dạng điểm/sao vào `mobile/src/utils/formatters.ts`, thay các phép dựng sao lặp ở màn hình người thuê và chủ sân. `VenueProviderInfo.responseRatePct` cho phép `null` để phân biệt thiếu dữ liệu với tỷ lệ thật `0%`; tỷ lệ thật `80%` vẫn hiển thị khi chưa có nhãn thời gian phản hồi. Sắp xếp sân không còn nâng sân thiếu điểm lên `4.9`.

## Cấu hình để debug

Web: sao chép `frontend/.env.example` thành `frontend/.env.local`, chỉnh target rồi khởi động lại Vite. `VITE_API_TARGET`, `VITE_SOCKET_TARGET`, `VITE_DEV_PORT` có mặc định trong file mẫu. Khi thay cổng Web, cần đồng bộ cấu hình callback/origin Google tương ứng.

Realtime: `realtime/.env.example` ghi rõ cách nạp file bằng Node. `CHAT_BACKEND_BASE` chọn backend; `CHAT_BACKEND_TIMEOUT_MS` điều chỉnh thời gian chờ khi đặt breakpoint. Backend và gateway phải dùng cùng `ARENAPULSE_CHAT_SOCKET_SECRET`; hai Java bridge hỗ trợ cả tên property Spring và alias uppercase. Mặc định loopback vẫn được giữ.

Mobile: `EXPO_PUBLIC_API_BASE_URL` chọn API; socket tự theo origin của API. Đặt thêm `EXPO_PUBLIC_SOCKET_URL` khi gateway chạy ở cổng/domain riêng. Cấu hình Expo có hiệu lực trong bundle, vì vậy cần reload/rebuild sau thay đổi.

Các giá trị mặc định có thể cấu hình, giới hạn giao thức, timezone nghiệp vụ và dữ liệu demo riêng không được xóa hàng loạt. Việc rà soát này không phải cam kết toàn bộ repository đã hết literal hoặc hoàn thành refactor mọi domain. Các request timeout `12000ms` của Web/Mobile vẫn còn trong API client; không thay đổi cơ chế request/checkout trong lượt này.

## Kiểm chứng

- **12/12** kiểm thử Node đạt, chạy gateway thật với HTTP/Socket.IO fixture loopback: dotenv/mode/shell precedence, cổng không hợp lệ, môi trường API/socket Mobile, backend 503/401/timeout, room access guard, không lộ token/body, dữ liệu và UI provider thiếu/đủ, tỷ lệ thật không phụ thuộc nhãn thời gian.
- **2/2** kiểm thử Java đạt: community/chat cùng gửi HTTP tới URL/secret cấu hình; property Spring ưu tiên hơn alias uppercase. Không cần database.
- Web: TypeScript và Vite production build đạt. Vite vẫn cảnh báo các chunk lớn hiện có; không thay đổi bundling trong lượt này.
- Mobile: TypeScript `--noEmit` đạt trên source cuối. Chưa kiểm tra trực quan trên thiết bị, build native hay phát hành OTA.
- `git diff --check` và kiểm tra đảo bản vá source bằng `git apply --reverse --check` đạt.

Lệnh tái chạy tại root:

```bash
node --test scripts/qa/hardcode-debug/runtime-config.test.mjs
mvn -q -Dtest=RealtimeEventBridgeConfigurationTest test
```

Web chạy hai bước `tsc -b` và `vite build`; Mobile chạy `tsc --noEmit`. Trên máy tại thời điểm kiểm tra, lệnh `npm` thông thường gọi bản Node Homebrew thiếu `libsimdjson.29.dylib`. Đã chạy thành công đúng các bước build/typecheck bằng `/usr/local/bin/node` với các entrypoint trong `node_modules`; không sửa Node toàn cục hoặc dependency/lockfile.

## Bằng chứng và phối hợp

- [Log Node](assets/hardcode-debug-2026-12-03/node-tests.txt), [log Java](assets/hardcode-debug-2026-12-03/java-tests.txt).
- [Bản vá source cuối](assets/hardcode-debug-2026-12-03/changes.patch) chỉ chứa thay đổi của lượt này, được dựng từ preimage thực của working tree, không gom các thay đổi có sẵn so với HEAD.
- [Đối chiếu bảo toàn](assets/hardcode-debug-2026-12-03/preservation.json): 1.652 file baseline; 15 file có sẵn thay đổi trong scope này; 1.636 giữ nguyên hash; `README.md` thay đổi đồng thời trong scope nhiệm vụ khác, không được lượt này sửa. Không xóa file baseline.
- Người dùng đã duyệt bản vá ba file Mobile và cho phép bàn giao. Chỉ `mobile/src/services/apiClient.ts` cần chuyển reservation từ `codex-internal-fix-01a23ad2`; phạm vi còn lại của nhiệm vụ đó được giữ. Thay đổi phân trang admin có sẵn trong API client được bảo toàn. Bản `mobile-data-fallbacks.reviewed-initial.patch` chỉ lưu phương án đã được duyệt ban đầu; dùng `changes.patch` để review kết quả cuối có helper/type và các sửa bổ sung.
- Đăng ký session riêng `codex-debug-01a23c97` để tránh đè nhiệm vụ README của identity `codex`. Dùng hàm lock/conflict/write của `agent-sync.py`; không sửa script hoặc thay trạng thái các nhiệm vụ khác ngoài bàn giao đúng file người dùng cho phép.
- Bridge Antigravity từ chối start vì thread đã cấu hình khác thread hiện tại. Không đổi cấu hình/permission hoặc nhận là đã có Antigravity review. Review độc lập chỉ đọc bằng subagent phát hiện huy hiệu xác minh thứ hai và việc nhãn thời gian có thể che tỷ lệ thật; hai điểm này đã được sửa trước kiểm thử cuối.

Không gọi production, nhà cung cấp thanh toán, SMTP/SMS hoặc dữ liệu khách hàng trong kiểm chứng này.
