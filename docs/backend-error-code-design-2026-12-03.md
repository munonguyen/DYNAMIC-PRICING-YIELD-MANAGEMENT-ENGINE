# Backend ErrorCode — áp dụng mẫu BookShop

Ngày: **03/12/2026 (UTC+7)**. Refactor source đã hoàn tất; backend đã deploy và xác minh lúc **21:43:48**, release `arena-errorcode-20261203-213532`. Xem [biên bản deployment và giới hạn phạm vi](deployment-error-code-2026-12-03.md).

## Mẫu đã nghiên cứu

Tham chiếu đúng nhánh `course/initial-chat-message`, commit `82ded6f65ff1b246f5248d1d6f10f7b4400c7432` của `munonguyen/BookShop`, trong `chat-service/src/main/java/com/devteria/chat/`:

- `exception/ErrorCode.java`: gom mã lỗi, thông điệp và HTTP status vào enum.
- `exception/AppException.java`: exception nhận định nghĩa lỗi, service không quyết định HTTP status.
- `exception/GlobalExceptionHandler.java`: chuyển lỗi ứng dụng thành response.
- `service/ConversationService.java`: cách service sử dụng `new AppException(ErrorCode...)`.

Áp dụng cách tổ chức bên trong service cho **monolith hiện tại**, giữ các tầng controller → service → repository, DTO/record/entity/mapper và package `exception`. Không tạo microservice hoặc đổi cấu trúc toàn repository.

Bản tham chiếu dùng mã số; ArenaPulse giữ mã chuỗi hiện hành để Web/Mobile tiếp tục nhận đúng lỗi. Generic handler hiện tại vẫn trả 500 cho lỗi không xác định; không sao chép nhánh generic trả 400 của bản tham chiếu.

## Những gì đã áp dụng

`src/main/java/com/yieldengine/exception/ErrorCode.java` chứa **123 định nghĩa** gồm mã nghiệp vụ, lỗi chung và các hợp đồng tương thích. Mỗi định nghĩa có wire code, thông điệp mặc định và `HttpStatus`.

`AppException` giữ một `ErrorCode` bất biến:

```java
throw new AppException(ErrorCode.AUTH_EMAIL_VERIFICATION_REQUIRED);
```

Service cũng có thể giữ subtype có ý nghĩa trong bắt lỗi hoặc transaction:

```java
throw new BusinessConflictException(ErrorCode.METERED_PREPAYMENT_REQUIRED);
```

Thông điệp phụ thuộc tham số hoặc ngữ cảnh vẫn được giữ nguyên khi cần:

```java
throw new BusinessConflictException(
        ErrorCode.UNIT_CODE_EXISTS,
        Messages.get("inventory.unit_code_exists", unitCode));
```

Đã chuyển **137 chỗ tạo lỗi có mã** trong 32 file caller sang enum (125 ở lượt đầu, 6 sau bàn giao ba file, 6 trong `ContactVerificationService`). Loại bỏ HTTP status trực tiếp khỏi các service/security/validator/helper đã chuyển. Lỗi Turnstile dùng thông điệp VI/EN từ catalog; lựa chọn locale diễn ra lúc tạo exception.

Kiểm tra trên chính JAR production phát hiện 19 message key hiện hữu chưa có bản dịch. Bổ sung ba bundle `error-codes{,_vi,_en}.properties` và fallback có phạm vi trong `Messages`: bản dịch từ nguồn hiện tại vẫn được ưu tiên; chỉ key chưa có mới tìm trong bundle bổ sung. Không đổi các bundle `messages*.properties` đang thuộc công việc khác. Cả 123 định nghĩa đều resolve VI/EN trên JAR cuối; placeholder được format theo locale.

`getError()` cung cấp định nghĩa lỗi có kiểu. `getErrorCode()` vẫn trả chuỗi và `getStatus()` lấy status từ catalog để tương thích các caller Java hiện tại. Constructor chuỗi cũ được đánh dấu `@Deprecated` và chỉ chấp nhận cặp code/status đã đăng ký trong catalog.

Không thêm constructor varargs cạnh `(ErrorCode, String message)` để tránh Java hiểu một tham số chuỗi dùng để format thành thông điệp thay thế.

## Hợp đồng được bảo toàn

- JSON vẫn có `timestamp`, `status`, `error`, `code`, `message`, `path`, `validationErrors`.
- Giữ nguyên các mã chuỗi mà client đang kiểm tra, bao gồm `AUTH_TURNSTILE_*`, `METERED_*`, `PAYOS_*` và các mã RBAC.
- Constructor chỉ có message vẫn trả wire code `null` như trước.
- Giữ subtype của exception, bao gồm `OtpDeliveryException`, `OtpRejectedException` và các exception conflict/not-found/auth để bảo toàn catch và `@Transactional(noRollbackFor=...)`.
- Các subclass có constructor nhận enum kiểm tra status của catalog phù hợp với loại exception.
- Một wire code `AUTH_EMAIL_VERIFICATION_REQUIRED` có hai hợp đồng cũ: login 403 và activation 401. Enum thứ hai mang hậu tố `_FOR_ACTIVATION`, nhưng JSON vẫn trả cùng wire code cũ. Continuation sau login so sánh **wire code**, không dùng `Enum.name()` hoặc đồng nhất enum.
- `EMAIL_VERIFICATION_REQUIRED` 409 được giữ cho caller/fixture lịch sử. Nó không áp đặt lại chính sách checkout email-only; quy tắc phone proof hiện tại giữ nguyên.
- Lỗi không xác định 500, database 503, OTP delivery 502; thông tin lỗi hạ tầng không bị đưa vào thông điệp công khai. Header `Allow`, lỗi JSON và validation map giữ nguyên.

## Trạng thái bàn giao các file còn lại

Ở lượt đầu, bốn file được giữ nguyên do thuộc reservation khác. Receipt `e0ce651f-e7f5-4620-bb84-5423efc4da84` bàn giao đúng ba file dưới đây; cả ba hash khớp snapshot ban đầu trước khi nhận scope. Không lấy source từ HEAD.

| File | Trạng thái hiện tại |
| --- | --- |
| `exception/GlobalExceptionHandler.java` | Đã chuyển toàn bộ mapping lỗi framework và lỗi ứng dụng sang `ErrorCode`; bỏ `HttpStatus` và mã lỗi chuỗi trực tiếp khỏi handler. |
| `service/CheckoutPaymentService.java` | Đã chuyển một caller có mã sang enum; giữ nguyên thông điệp, refund repository, progress/outstanding và các nhánh `CANCELLED`/`NO_SHOW`. |
| `service/ModerationService.java` | Đã chuyển năm caller có mã sang enum; giữ nguyên thông điệp theo ngữ cảnh, khóa bản ghi, refresh counter/idempotency và từ chối report action không hỗ trợ. |
| `service/ContactVerificationService.java` | Đã chuyển sáu caller sang enum, bỏ import `HttpStatus`; giữ nguyên transaction, chính sách contact/OTP và logic source hiện tại. Người dùng chỉ đạo tiếp tục đúng file còn lại; việc chuyển reservation được ghi trong receipt `3d58806b-a8bb-4125-9b0f-66ce28aa211b`, không được mô tả là owner cũ đã ACK. |

Đối chiếu ngược hai service sau bàn giao xác nhận source khớp byte với receipt khi chỉ đảo import và sáu đối số enum về dạng cũ. `ContactVerificationService` có đối chiếu riêng tương tự cho sáu caller. Toàn bộ annotation `@ExceptionHandler` giữ nguyên, bao gồm `MissingServletRequestPartException` → 400. Test kiến trúc hiện không còn allowlist file chưa chuyển.

Các constructor/getter tương thích được giữ cho các caller Java cũ. Việc queue thông báo không được coi là phiên khác đã thức dậy hoặc nhả scope. Các thay đổi complaint/refund, OTP delivery và read model có sẵn không được nhận là thành quả của lượt refactor này.

## Kiểm chứng lượt đầu

Snapshot source được đóng băng và compile/test bằng Java 17. PostgreSQL được tạo riêng trên loopback với cổng tạm, dừng và xóa sau từng phase. Không đọc `.env`, không gọi dịch vụ OTP/bank hay production. Redis không chạy trong fixture; các test không yêu cầu Redis dùng fallback bộ nhớ hiện có. Các fixture gateway/SMTP và kết quả này không chứng minh giao tiền hoặc gửi OTP thật.

- Unit/MockMvc cuối: **258 test, 0 failure, 0 error, 0 skip** trong 22 class. Gồm 101 cặp mã/status (100 hợp đồng runtime trước refactor và một mã lịch sử), VI/EN, null codes, validation, `Allow`, lỗi an toàn, alias và constructor compatibility.
- `ErrorCodeArchitectureTest`: ngăn thêm HTTP status hoặc mã lỗi chuỗi trực tiếp vào service/security/validator/helper ngoài allowlist có scope rõ ràng.
- PostgreSQL: 9 class khác METERED đạt **129/129 test**. Nhóm `MeteredRentalPostgresIntegrationTest` chạy trên DB riêng đạt **13/13**.
- Lượt gộp 10 class trên cùng DB: **139/142 đạt, 3 failure** tại assertion `confirmedCounts()` kỳ vọng `[1,1,1]` nhưng nhận `[2,1,2]`, `[1,1,2]`, `[2,1,1]`. Đã tạo bản source **trước refactor** từ đúng byte ban đầu rồi chạy cùng 10 class: tái hiện đúng ba test, loại lỗi và thông điệp. Đây là vấn đề cô lập fixture đã tồn tại: query đếm theo group/slot, không chỉ reservation hiện tại. Không sửa logic METERED hoặc hạ assertion để làm xanh lượt gộp.
- Có **400 test phân biệt có kết quả đạt khi METERED dùng DB riêng** (258 + 129 + 13). Không mô tả lượt chạy gộp là đạt; không cộng 142 test đối chiếu baseline hoặc các lượt lặp vào tổng này. Chi tiết tại `verification.json`, `postgres-integration/summary.json`, `baseline-combined-integration/summary.json` và `metered-final-isolated/summary.json`.
- So sánh tĩnh riêng **125** call site: cùng subtype, cùng cặp code/status, cùng biểu thức thông điệp theo ngữ cảnh; thông điệp tĩnh khớp literal/key cũ.
- `git diff --check`: đạt tại mốc đối chiếu source.

Các lượt chạy chưa đạt được ghi riêng: thiếu import lúc compile đầu đã sửa; strict catalog ban đầu thiếu mã checkout chỉ còn trong fixture lịch sử, đã bổ sung đúng hợp đồng 409 và chạy lại. Không cộng lượt chạy lặp vào tổng cuối.

Bằng chứng nằm trong `docs/assets/error-code-refactor-2026-12-03/`: `reference.json`, `compatibility-baseline.json`, `static-verification.json`, `source-snapshot.json`, các `summary.json` và `verification.json`. Review độc lập của Antigravity chỉ đánh giá phương án dựa trên nội dung inline, không đọc source hoặc chạy test; không dùng review đó thay cho kiểm chứng.

Bằng chứng error-code refactor được lưu trong `docs/assets/error-code-refactor-2026-12-03/`; runner phase một lần đã được dọn khỏi repository.

## Kiểm chứng tại mốc bàn giao `e0ce651f-e7f5-4620-bb84-5423efc4da84` (lịch sử)

- Nhận/claim đúng ba file có trong receipt; hash trước sửa khớp toàn bộ receipt và snapshot lượt đầu.
- Handler nay lấy mã, thông điệp mặc định và HTTP status từ catalog cho toàn bộ 13 định nghĩa lỗi framework; xử lý `AppException` qua `getError()` có kiểu. Giữ nguyên validation map, header `Allow`, null codes, VI/EN và thông điệp theo ngữ cảnh.
- Thêm test HTTP thực cho thiếu multipart evidence → 400/`BAD_REQUEST`, cùng bảy hợp đồng IllegalArgument/IllegalState, integrity, optimistic/pessimistic locking, missing resource và Redis.
- **266/266 unit/HTTP test đạt**, **81/81 PostgreSQL regression test đạt**, không failure/error/skip. PostgreSQL gồm customer refund, customer complaint, payOS collection, internal accuracy và role HTTP. Tổng 347 test trong lượt bàn giao; không cộng lượt chạy lặp hoặc các test lịch sử vào tổng này.
- Hai service có đối chiếu ngược byte: chỉ import và 6 đối số mã lỗi thay đổi. Các annotation handler giống nguyên bản, gồm thiếu multipart → 400.
- Snapshot Java đã kiểm thử khớp source hiện tại. `ContactVerificationService` vẫn khớp byte snapshot ban đầu, chưa nhận scope và chưa chuyển.
- Không chạy lại bộ gộp METERED sau bàn giao này. Ba lỗi fixture được đối chiếu before/after ở lượt đầu vẫn được ghi là lịch sử, không gọi đó là kết quả chạy mới.
- Bằng chứng mới nằm trong `assets/error-code-refactor-2026-12-03/handoff-e0ce651f/`, tách riêng các artifact đầu tiên. Runner nhận thêm `--evidence-dir` để lưu kết quả theo đợt mà không ghi đè snapshot cũ.
- Tại mốc bàn giao này chưa deployment hoặc chạy tác vụ nghiệp vụ bên ngoài.

## Kiểm chứng cuối và deployment

- Snapshot cuối có **683 file** khớp source khi đọc lại sau deployment. **271 unit/HTTP + 68 PostgreSQL = 339 test** đạt, không failure/error/skip. Đây là lượt kiểm chứng mới, không cộng các lượt lịch sử ở trên.
- **16 nhóm acceptance** chạy chính JAR bằng `java -jar`, dùng PostgreSQL, Redis thật và SMTP bộ nhớ riêng. Giữ lại kết quả assertion chưa đạt ban đầu; đối chiếu baseline xác nhận giới hạn cũ được nêu dưới đây, không sửa assertion hoặc tính lượt đầu đó thành một lượt chạy đạt hoàn toàn.
- JAR cuối kiểm tra **817 class / 1.009 tham chiếu exception**, không thiếu descriptor; 123 định nghĩa có thông điệp VI/EN. Library và migration trong JAR khớp byte production baseline.
- Backend production `active`, hash khớp artifact; **12/12** kiểm tra HTTP VI/EN trên hai hostname đạt. Schema V55, Flyway history, cấu hình và cả hai gate Turnstile giữ nguyên.
- Artifact được dựng từ JAR production đã tải và kiểm hash, không phải build toàn bộ dirty worktree. Ba file Checkout/Moderation/Contact có biến thể staging giữ logic đang deployed và chỉ chuyển ErrorCode; source hiện tại vẫn giữ các thay đổi nghiệp vụ chưa release của phiên khác. Chi tiết và hash trong [biên bản deployment](deployment-error-code-2026-12-03.md).
- Giới hạn baseline được tái hiện trước/sau: INSERT đăng ký thất bại có thể để lại email continuation gắn credential tối đa 300 giây. Không có account/session; email challenge vẫn từ chối 401 và không gửi OTP. Đây là việc dọn dẹp auth cần xử lý riêng, không phải thay đổi do ErrorCode.

Bằng chứng cuối: `assets/error-code-refactor-2026-12-03/final-release/`, gồm `validation-summary.json`, `release-manifest.json`, `server-final-verification.json`, `public-verification.json` và snapshot/test summary dưới `source-localized/`.
