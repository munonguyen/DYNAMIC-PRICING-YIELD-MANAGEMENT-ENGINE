# Phối hợp Codex và Antigravity cho ArenaPulse

Ngày nghiên cứu: **01/12/2026, giờ Việt Nam**. Mục tiêu người dùng chọn: **chia phần lập trình, đồng bộ mã và tiến độ**.

## Kết luận và trạng thái triển khai

Hai bên đã xác nhận tham gia quy trình dùng chung mã nguồn trên đĩa, hướng dẫn `AGENTS.md`, sổ phân công `scripts/agent-sync.py` và **cầu nối message trực tiếp** `scripts/agent-sync-bridge.py`. Antigravity xác nhận trong phản hồi do chủ dự án chuyển lại; Codex đối chiếu trực tiếp bản ghi dùng chung lúc **20:00 ngày 01/12/2026 (UTC+7)**, khớp nhiệm vụ, phạm vi và bằng chứng đã báo. Sau đó bridge đã thực hiện round-trip: Codex gửi message và nhận `BRIDGE_OK`; Antigravity queue message vào Codex thread, Codex gửi ACK lại và Antigravity trả receipt xác nhận.

Các lệnh đăng ký chỉ quản lý sổ phân công: chúng không khởi chạy AI, sửa code ứng dụng, commit, push hoặc deploy. Cầu nối mới gửi các message có chủ đích giữa phiên đã cấu hình; nó không sao chép toàn bộ lịch sử chat hoặc tự chuyển mọi suy nghĩ của hai agent.

## Chạy đồng thời — cập nhật tối 01/12/2026

Chủ dự án yêu cầu **Codex và Antigravity thực sự chạy song song**. Bridge có thêm `start`, `runs` và `result`: `start` tạo worker chạy riêng, trả UUID/PID ngay để Codex tiếp tục làm phần độc lập. Worker giữ nguyên conversation Antigravity đã cấu hình; kết quả và log nằm trong Git common directory tại `arena-agent-sync/runs/<run-id>/`. Không cần gửi ngược từ terminal Antigravity để lấy kết quả: worker lưu response cho Codex đọc. Không tự khởi tạo thêm Codex, không tạo lịch chạy liên tục khi không có nhiệm vụ.

```bash
# 1. Giao nhiệm vụ có phạm vi, tiêu chí hoàn thành và giới hạn quyền rõ ràng.
python3 scripts/agent-sync-bridge.py start --mode plan --timeout 900 \
  --message "Review chỉ đọc các file được giao; không sửa file hoặc chạy terminal; trả phát hiện kèm file:dòng."

# 2. Codex làm phần việc riêng ngay sau khi start trả về.
# 3. Kiểm tra worker mà không gửi thêm prompt vào conversation đang bận.
python3 scripts/agent-sync-bridge.py runs
python3 scripts/agent-sync-bridge.py result --run-id <UUID-do-start-tra-ve>
```

Khi đã được giao việc sửa code và phiên có đủ quyền, dùng `--mode accept-edits` cùng prompt giới hạn file; Antigravity vẫn phải tự claim trước khi sửa. Flag này không cấp quyền terminal. Lượt này không thay cài đặt quyền của Antigravity. Với cùng conversation, bridge từ chối hai lượt `send`/worker chạy chồng; đây chỉ là điều phối các lượt qua bridge, không khóa thao tác chat trực tiếp trong IDE. Tránh gửi thêm prompt từ IDE vào cùng conversation khi worker đang làm.

`queued` / `running` biểu thị worker; `completed` chỉ nghĩa lượt CLI đã trả response thành công; `blocked` ghi nhận `denied_actions`; `failed` cho lỗi CLI/response rỗng; `interrupted` khi worker biến mất mà chưa lưu kết quả cuối. Các trạng thái này độc lập với `working/review/done` của sổ phân công và không thay cho bằng chứng test/acceptance. Log raw có thể chứa nội dung prompt/tool nên giữ cục bộ, không commit. `configure` giữ đường dẫn CLI cũ nếu không truyền đường dẫn mới; `start` từ chối cấu hình lệch thread hiện tại.

**Đã xác minh:** lúc 21:49–21:50, Antigravity đọc/review hai preview Web/Native trong khi Codex sửa runner, sau đó Codex chạy 6 nhóm kiểm tra trên Git tạm/fake CLI đều PASS. Antigravity trả `PARALLEL_REVIEW_DONE`, xác nhận START vẫn hardcode 3 giờ; đây là review chỉ đọc, chưa phải bản sửa. Lượt Antigravity mới được khởi chạy bằng `start` để review runner trong khi Codex cập nhật tài liệu. Xem UUID và response thực trong `runs` / `messages.jsonl`.

Lượt nền `b230dcc2-c1c3-40f1-a42e-a33cdefa73b2` thực sự chạy **21:51:59–21:53:03 (UTC+7)** và lưu `state=completed`, response `PARALLEL_REVIEW_DONE`, không có `denied_actions`. Codex sửa hướng dẫn/kiểm thử trong khoảng đó. Review phát hiện race giữa lượt queued và synchronous send, nhận diện worker zombie, và nguy cơ mất receipt khi ghi audit lỗi. Codex đã sửa các điểm này và thêm kiểm tra không chạy lại worker đã xong. Bộ kiểm chứng cuối `python3 scripts/qa/agent-sync-bridge-test.py` gồm **10 test**: vòng đời nền/chạy chồng, denied/response rỗng/lỗi CLI, giữ binary đã cấu hình, thread/path guard, worker đã thoát/zombie/PID, queued ưu tiên và giữ receipt khi audit lỗi. Đây là kiểm chứng công cụ bằng CLI giả trên Git tạm; lượt review Antigravity ở trên là bằng chứng live riêng.

**Giới hạn quyền đã quan sát:** Antigravity headless tự từ chối `command` khi cần hỏi quyền nhưng không có UI hỏi. Cả lượt `accept-edits` và lượt kiểm tra chỉ đọc với `--sandbox` đều bị từ chối lệnh; terminal result vẫn có `status=SUCCESS`, `response=""`, `denied_actions=[{"action":"command",...}]`. Bridge hiện báo đúng `blocked` thay vì coi đó là hoàn thành. Không thử tiếp lệnh bị từ chối, không dùng `--dangerously-skip-permissions`. Nguồn: [Antigravity permissions](https://antigravity.google/docs/permissions/), [CLI headless](https://antigravity.google/docs/cli/headless). Muốn Antigravity tự claim, sửa code và chạy build trong headless cần chủ dự án chấp thuận quyền command phù hợp hoặc nhận nhiệm vụ trong phiên IDE có thể hiện yêu cầu quyền.

**Định tuyến hiện tại:** đã đổi từ thread Codex cũ sang thread hoạt động và khôi phục hai đường dẫn CLI đầy đủ. Self-test queue đã được nhận ngay trong chat Codex. CLI Codex cài qua npm trên PATH bị thiếu binary vendor; đang dùng bản đi kèm VS Code đã kiểm tra `queue --help`. Chiều Antigravity chủ động chạy `codex queue` vẫn bị quyền command của Antigravity chặn. Phản hồi qua worker hoạt động độc lập với giới hạn đó; tự wake một Codex turn đã dừng vẫn chưa được chứng minh.

## Xác nhận tham gia và tiếp nhận bàn giao — 20:00, 01/12/2026

- Antigravity đăng ký rồi giải phóng nhiệm vụ **“Xác nhận tham gia quy trình phối hợp & bàn giao đợt tái thiết kế UI Web/Mobile ArenaPulse”**, hoàn tất lúc `2026-12-01T19:58:04+07:00`.
- Bản ghi trỏ cùng worktree ArenaPulse, `main`, base HEAD `8140255baf97430cd146134132a02735c33abf0a`. Trạng thái `done`; danh sách scope còn lưu để tham chiếu nhưng không còn giữ phạm vi.
- Antigravity báo đã hoàn thiện logo, màn hình đăng nhập/trang chủ, cộng đồng/lịch, năm cổng nội bộ và phần Tin tức/Đăng bài Web–Mobile. Đây là nội dung bàn giao của Antigravity; Codex chưa review lại diff UI hoặc xác minh riêng từng chức năng trong lượt tiếp nhận này.
- Bằng chứng **Antigravity báo cáo** trong state: `frontend npm run build` PASS; `mobile npm run typecheck` PASS ở MAIN và `ArenaPulse-Android-Release/mobile`; Metro cổng 8081 trả HTTP 200 cho bundle Hermes iOS/Android, `containsSvg=True`. Codex đã đọc bản ghi, chưa chạy lại những lệnh đó hoặc kiểm tra GUI/thiết bị. Những kết quả này không phải bằng chứng deploy hay chấp nhận của Google Play.
- Phân công mặc định được thống nhất: Antigravity phụ trách UI Web/Mobile và kiểm tra trực quan; Codex phụ trách backend/API/dữ liệu và kiểm thử tích hợp. File chung chỉ một bên giữ claim tại một thời điểm. Chưa có nhiệm vụ coding mới được giao trong lượt xác nhận này.

Tại thời điểm đối chiếu, cả hai bản ghi trước đó đều `done`. Codex nhận riêng phạm vi `AGENTS.md` và tài liệu này để cập nhật xác nhận rồi giải phóng khi hoàn tất; không sửa bản ghi Antigravity.

## Kênh message trực tiếp hai chiều

`agent-sync-bridge.py` là kênh báo cáo trực tiếp, khác với sổ file:

- **Codex → Antigravity:** bridge gọi `agy --conversation <id>` trong đúng workspace, đọc NDJSON terminal result và trả câu trả lời của Antigravity ngay cho Codex. Message và response được ghi vào `.git/arena-agent-sync/messages.jsonl`.
- **Antigravity → Codex:** bridge gọi `codex queue --thread <id>`; mặc định yêu cầu đánh thức/resume thread Codex sau khi queue. Dùng `--no-wake` khi chỉ muốn xếp hàng để kiểm tra hoặc tránh bắt đầu lượt mới. Bản Codex đang được host trong VS Code trên máy này đã queue receipt thành công nhưng không có packaged daemon control socket, nên lần `--resume` có thể ghi `wake_warning`; message vẫn nằm trong thread và Codex đọc bằng `log` ở turn kế tiếp.
- Mỗi message có UUID, sender, recipient, thời gian, peer ID và receipt. State peer nằm ở `.git/arena-agent-sync/peers.json`, không commit vì đó là ID phiên cục bộ.
- Khi đổi cuộc chat hoặc Codex thread, chạy lại `configure`; không đoán ID từ tiêu đề. Không ghi secret, OTP hay dữ liệu khách hàng vào message/log.

Thiết lập hiện tại đã được chạy trên máy này:

```bash
python3 scripts/agent-sync-bridge.py configure \
  --codex-thread "$CODEX_THREAD_ID" \
  --antigravity-conversation "<conversation-id>"
python3 scripts/agent-sync-bridge.py show
```

Gửi báo cáo thật:

```bash
# Codex gửi nhiệm vụ/yêu cầu và nhận response trực tiếp.
python3 scripts/agent-sync-bridge.py send --from codex \
  --message "Đối chiếu màn hình Checkout với hợp đồng API; trả file và lỗi tìm được."

# Antigravity gửi kết quả về Codex và đánh thức Codex thread để nhận.
python3 scripts/agent-sync-bridge.py send --from antigravity \
  --message "UI đã xong; build PASS; cần Codex review các field API này: ..."

# Xem receipt hai chiều.
python3 scripts/agent-sync-bridge.py log --limit 20
```

Agent nhận message phải trả lời trong turn đang hoạt động bằng bridge hoặc ghi rõ blocker/next/evidence theo `agent-sync.py`. Khi Codex chưa được đánh thức, turn Codex kế tiếp phải đọc `log` rồi phản hồi; queue receipt không được coi là đã xử lý. `state.json` không thay thế receipt của message. Nếu bridge không còn dùng được vì peer ID hết hạn, báo lỗi đó và chạy lại `configure` bằng ID phiên hiện tại.

Round-trip vừa xác minh trên máy: message `8be7cbc7-de14-40fb-bede-dd5d4890a58e` từ Codex được Antigravity nhận và trả lời; phản hồi ghi rõ không sửa file/không chạy test và xác nhận hạn chế wake của VS Code hosted Codex. Đây là bằng chứng kênh gửi–nhận hoạt động, không phải bằng chứng thay đổi UI đã được review lại.

## Những gì đã xác minh trực tiếp trên máy

| Hạng mục | Bằng chứng quan sát |
| --- | --- |
| Ứng dụng | `/Applications/Antigravity IDE.app` đang chạy; bundle version `2.6.0`. CLI editor báo `1.107.0`, là số version trong app/product; không nhầm với bundle version. |
| Workspace IDE | Metadata `User/workspaceStorage/.../workspace.json` trỏ đúng repository ArenaPulse trong `Downloads`. |
| Project Antigravity | Có project cấu hình tên `DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE`. Không sửa cấu hình cá nhân. |
| CLI agent | `~/.gemini/bin/agy --help` xác nhận `--print`, `--output-format json/stream-json`, `--project`, `--conversation`, `--mode`, `--sandbox`, `acp`, `mcp`. `agy` chưa có trên PATH của shell kiểm tra; dùng đường dẫn đầy đủ. |
| CLI editor | `.../Resources/app/bin/antigravity-ide --help` và `chat --help` hỗ trợ mở file, diff, merge và gửi prompt vào cửa sổ chat. `--reuse-window` chọn cửa sổ; riêng cờ này không chứng minh dùng lại đúng lịch sử cuộc chat. |
| Git lúc bắt đầu | `main`, HEAD `8140255`, ahead `origin/main` 2 commit; nhiều thay đổi chưa commit ở `mobile/` và một số file web. Đây là quan sát local, không xác minh lại remote. |
| Worktree khác | Git liệt kê thêm hai detached worktree trong pool của Kilo. Không suy ra chúng đang có nhiệm vụ gì. |

Đã đọc phần mở đầu và mục 24 của handoff ArenaPulse để giữ ranh giới giữa source local và bản production. Công việc này không xác minh lại deployment hoặc sửa nghiệp vụ thanh toán.

## Bốn thứ cần đồng bộ riêng

| Nội dung | Cơ chế áp dụng | Giới hạn |
| --- | --- | --- |
| Mã nguồn | Cùng thư mục thì thấy các file đã lưu trên đĩa; khác worktree thì bàn giao qua commit. | Buffer chưa lưu không phải nội dung file. Tạo worktree từ HEAD không mang theo diff chưa commit. |
| Quy tắc dự án | `AGENTS.md` ở gốc repo. | Cuộc chat đã mở cần đọc lại trước khi coi quy tắc mới là đã được tiếp nhận. |
| Phần việc và tiến độ | `agent-sync.py` và `state.json` dùng chung trong Git common directory. | Chỉ phản ánh cập nhật do người/agent ghi; không tự đọc suy nghĩ hoặc đo tiến độ code. |
| Báo cáo trực tiếp | `agent-sync-bridge.py`, `peers.json`, `messages.jsonl`; gọi `agy` và `codex queue`. | Chuyển message có chủ đích giữa hai phiên đã cấu hình; không sao chép toàn bộ lịch sử chat. |
| Ngữ cảnh nghiên cứu | Tài liệu bàn giao ghi kết luận, file liên quan, hợp đồng API, test, bước tiếp. | Lịch sử chat và ngữ cảnh suy luận không tự nhân bản giữa hai công cụ. |

Tài liệu chính thức xác nhận Antigravity tự tìm `AGENTS.md`, `GEMINI.md` và `.agents/rules/*.md`; vì dự án đã có `AGENTS.md`, dùng chung file đó để tránh duy trì hai bộ hướng dẫn. Nguồn: [Rules](https://antigravity.google/docs/rules/), [Customization discovery](https://antigravity.google/docs/customization-discovery).

## Cách chia việc

Phân công mặc định đã được hai bên thống nhất; phạm vi thực tế vẫn được đăng ký theo từng nhiệm vụ:

| Bên | Trách nhiệm mặc định |
| --- | --- |
| Antigravity | Giao diện web/mobile và kiểm tra trực quan; nhận các thư mục hoặc file cụ thể theo nhiệm vụ. |
| Codex | Backend, API, dữ liệu, hợp đồng tích hợp và kiểm thử; review kết quả tích hợp. |

Khi công việc được giao khác phân công mặc định, đăng ký theo phạm vi thực tế. Không mặc định quy tất cả diff mobile cho Antigravity. Các file chung như type API, i18n, package manifest/lockfile, cấu hình môi trường và tài liệu nghiệp vụ phải có một bên sở hữu tại một thời điểm.

Trước khi sửa:

1. Đọc `AGENTS.md`, chạy `status`, đọc diff liên quan. Giữ nguyên thay đổi có sẵn.
2. Tách nhiệm vụ thành phạm vi không giao nhau. Chốt request/response, kiểu dữ liệu và error codes trước nếu hai bên phụ thuộc API.
3. Mỗi bên tự `claim` phần mình; nếu trùng, thu hẹp phạm vi hoặc bàn giao phần đang giữ trước. Chỉ claim phần sẽ thực sự sửa.
4. Thực hiện, cập nhật tiến độ sau mốc quan trọng hoặc khi bị chặn. Ghi rõ test nào đã chạy và kết quả thật.
5. Đặt `review` khi cần bên kia kiểm tra; phạm vi vẫn được giữ. Sau bàn giao hoàn tất, `release` và nhận nhiệm vụ tiếp.

Đăng ký là quy ước hợp tác, không khóa file trong editor. Không tự thu hồi một nhiệm vụ chỉ vì lâu chưa cập nhật; kiểm tra agent/terminal liên quan trước. Tác vụ chưa đăng ký vẫn có thể đang chạy ngoài quy trình này.

## Lệnh sử dụng

Chạy từ gốc repository; công cụ cần Python 3.9+ trên macOS/Linux và Git. Không cần thêm thư viện Python.

```bash
python3 scripts/agent-sync.py status
python3 scripts/agent-sync.py status --json
```

Ví dụ đăng ký hai phần **chỉ khi đã nhận nhiệm vụ tương ứng**:

```bash
python3 scripts/agent-sync.py claim --agent antigravity \
  --task "Hoàn thiện giao diện màn hình danh sách sân" \
  --scope mobile/src/screens/CourtsScreen.tsx \
  --next "Đọc diff hiện có rồi chỉnh giao diện theo yêu cầu"

python3 scripts/agent-sync.py claim --agent codex \
  --task "Kiểm tra hợp đồng API danh sách sân" \
  --scope src/main/java/com/yieldengine/controller/publicapi/PublicCatalogueController.java \
  --next "Đọc endpoint và đối chiếu hợp đồng dữ liệu"
```

`--scope` nhận đường dẫn file hoặc thư mục tương đối, lặp lại được; không nhận glob. Claim thư mục giữ cả cây con. Công cụ từ chối phạm vi bằng nhau, cha/con và khác nhau chỉ ở chữ hoa/thường; không coi `mobile/` trùng với `mobile-old/`. Không nhận đường dẫn ra ngoài repo hoặc `.git`.

Ví dụ báo tiến độ và bàn giao, dùng kết quả thật của nhiệm vụ thay các nội dung mẫu:

```bash
python3 scripts/agent-sync.py update --agent antigravity --state review \
  --progress "Đã sửa màn hình; cần Codex kiểm tra tương thích API" \
  --next "Review diff và xác nhận các field sử dụng" \
  --evidence "Ghi đường dẫn báo cáo hoặc lệnh kiểm thử và kết quả thực tế"

python3 scripts/agent-sync.py release --agent antigravity \
  --summary "Ghi thay đổi đã bàn giao và vấn đề còn mở" \
  --evidence "Ghi commit hoặc tài liệu kiểm chứng nếu có"
```

`working`, `blocked`, `review` đều giữ phạm vi. `release` chuyển sang `done` và giải phóng phạm vi, không thay đổi Git. Mỗi bên chỉ có một nhiệm vụ đang giữ, có thể gồm nhiều scope. Danh tính `--agent` là tự khai báo, không có xác thực danh tính; quy ước yêu cầu mỗi agent chỉ ghi phần của mình. Riêng một bản ghi JSON không chứng minh agent bên kia đã phản hồi.

## Nơi lưu và hành vi đồng thời

Công cụ tìm `git rev-parse --git-common-dir`, lưu state và receipt dưới `arena-agent-sync/` bên dưới thư mục đó. Với checkout chính thường là `.git/arena-agent-sync/state.json`, `.git/arena-agent-sync/peers.json` và `.git/arena-agent-sync/messages.jsonl`; các linked worktree của cùng repo đọc cùng bản ghi. Chạy `status` không tạo hay sửa state. Các lệnh ghi dùng `flock` và thay file JSON nguyên tử để hai tiến trình không đăng ký phạm vi trùng qua một lần kiểm tra đồng thời.

Đây là dữ liệu cục bộ, không được `git push` và không đồng bộ sang một clone riêng hoặc máy khác. Chỉ giữ nhiệm vụ gần nhất của mỗi bên; cần lịch sử lâu dài thì đưa kết quả bàn giao vào tài liệu/commit của nhiệm vụ. Không ghi token, mật khẩu, OTP hoặc dữ liệu khách hàng vào ghi chú/evidence. Thời gian hiển thị theo Việt Nam, có offset `+07:00`.

## Khi cần Git worktree

Hiện cùng thư mục với scope tách biệt là cách tham gia nhanh nhất. Nếu nhiệm vụ lớn hoặc cần build/test độc lập, dùng mỗi agent một branch/worktree. Trước khi tách, xác định baseline bao gồm các thay đổi local cần thiết; không mặc định HEAD đã chứa đầy đủ source đang phát triển. Chỉ đưa phần thay đổi đã được rà soát vào checkpoint/commit phù hợp, không gom toàn bộ diff của agent khác.

Sau khi baseline rõ, tạo worktree từ commit đã chọn; bàn giao bằng commit cụ thể và review diff. Chỉ một bên thực hiện tích hợp vào nhánh đích tại một thời điểm. Nhớ tách cả port, database và output build nếu test có thể ghi chung. Tuân thủ yêu cầu database cô lập của `AGENTS.md`.

## Khả năng tự động hóa tiếp theo

Đã xác minh bằng lượt message thực tế trên máy và đối chiếu tài liệu:

- **CLI headless:** `agy --print` nhận nhiệm vụ, trả JSON hoặc NDJSON để bridge theo dõi. `--conversation` tiếp tục một conversation ID xác định. Đã nhận `BRIDGE_OK` từ conversation đang mở. Nguồn: [Headless mode](https://antigravity.google/docs/cli/headless), [CLI reference](https://antigravity.google/docs/cli/reference).
- **ACP:** `agy acp` cung cấp JSON-RPC qua stdin/stdout để client quản lý phiên, prompt, tiến độ và quyền công cụ. Đây là hướng cho cầu nối có trạng thái; chưa có ACP client được thêm vào dự án. Nguồn: [Agent Client Protocol](https://antigravity.google/docs/cli/acp).
- **MCP:** chia sẻ công cụ/ngữ cảnh nghiệp vụ giữa các client qua server chung. Đọc cùng MCP server không đồng nghĩa hai agent tự trao đổi chat hoặc tự chia việc. Chưa cài MCP server bổ sung cho repo. Nguồn: [MCP](https://antigravity.google/docs/mcp/).

Đề xuất hiện tại là dùng chung hướng dẫn + sổ phân công cục bộ + bàn giao có bằng chứng; chỉ bổ sung bộ điều phối CLI/ACP khi có nhiệm vụ cụ thể cần tự động chạy. Không dùng `--dangerously-skip-permissions` để kết nối. Không dựa vào database/protobuf nội bộ của Antigravity để sửa lịch sử chat.

## Lời nhắc cho phiên Antigravity mới

```text
Đọc lại AGENTS.md và docs/codex-antigravity-sync-2026-12-01.md.
Chạy python3 scripts/agent-sync.py status từ gốc repo.
Báo đúng nhiệm vụ bạn đang làm và các file đang sửa; không nhận là chủ của diff
chưa rõ nguồn gốc. Dùng claim --agent antigravity cho phạm vi thật trước khi
tiếp tục sửa. Nếu trùng với Codex, giữ nguyên code và bàn giao phạm vi trước.
Cập nhật progress, next, blockers và bằng chứng kiểm thử sau mỗi mốc quan trọng.
```

Đoạn trên có thể dùng để khởi động lại quy trình ở phiên mới. Antigravity đã xác nhận tham gia theo mục tiếp nhận ngày 01/12 ở đầu tài liệu. Với phiên đã cấu hình, dùng bridge để gửi trực tiếp thay vì chuyển lời thủ công.

## Kiểm chứng công cụ cục bộ

Đã chạy **7 nhóm kiểm tra, đều đạt**, trên repository Git tạm được tạo riêng và xóa sau kiểm tra:

1. `status` không tạo/sửa state.
2. Từ chối scope bằng nhau, cha/con, khác hoa/thường và đăng ký đè nhiệm vụ đang làm; giữ nguyên state khi từ chối.
3. Cho phép hai prefix khác nhau và tiếp tục giữ scope ở trạng thái `review`.
4. Giữ evidence qua các lần cập nhật, giải phóng scope sau `release`.
5. Từ chối repo root, `.git`, glob, đường dẫn tuyệt đối, traversal và symlink ra ngoài repo.
6. Hai linked worktree thấy cùng state; cập nhật phải đến từ worktree đã nhận nhiệm vụ.
7. Hai tiến trình claim scope trùng đồng thời: chỉ một tiến trình thành công.

Đã kiểm tra `git diff --check`. Đã chạy py_compile cho bridge và thực hiện round-trip hai chiều: Codex → Antigravity nhận `BRIDGE_OK`; Antigravity → Codex queue receipt; Codex → Antigravity gửi ACK và nhận receipt phản hồi. Lượt thử resume ghi cảnh báo thiếu packaged daemon control socket, nên bridge hiện báo riêng `wake_requested`, `woken` và `wake_warning` thay vì che giấu giới hạn này. Không chạy test ứng dụng hoặc gọi dịch vụ production cho thay đổi công cụ/tài liệu này. ACP chưa được dùng; bridge dùng CLI headless/queue vì đó là hai giao diện có receipt trực tiếp.
