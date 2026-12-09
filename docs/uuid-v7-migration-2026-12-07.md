# Chuyển ID bản ghi mới sang UUID v7

Ngày: 07/12/2026, giờ Việt Nam. Đã triển khai **source local**, chưa deploy hoặc chạy migration trên production. Chuyển nguồn sinh ID mới; không viết lại UUID v4 cũ, khóa ngoại, token hay ID do payOS cấp. Thiết kế saga thanh toán là công việc tiếp theo, xem [kế hoạch saga](payment-saga-plan-2026-12-07.md).

## Thay đổi

- `UuidV7.next()` bọc `uuid-creator` **6.1.1**, dùng `UuidCreator.getTimeOrderedEpoch()` theo RFC 9562. Chốt version trong `pom.xml`; không tự cài thuật toán đồng hồ/counter Java trong từng service.
- `@UuidV7Generated` và `UuidV7Generator` dùng API `@IdGeneratorType`/`BeforeExecutionGenerator` của Hibernate 6. Toàn bộ **14 chỗ** từng dùng `GenerationType.UUID` đã chuyển, gồm `BaseEntity` (User, Booking, Payment và các entity kế thừa) và ID trực tiếp của Tenant, Unit, CheckIn, UserRole, LedgerJournal, Conversation, pricing rules/factors, UnitTimeLock, UserProfileMedia.
- Các ID tự gán trong SQL/JDBC/JPA composite key chuyển sang cùng nguồn: reservation, message, audit, ledger entry, KYC, post/comment/report, keyword rule, announcement/article, complaint/event/evidence, refund receipt, metered session/event, payout/settlement request, contact challenge/operation, payOS webhook event. Mongo chat/conversation/notification/announcement mới dùng chuỗi UUID v7 tương thích schema hiện có.
- Migration cộng thêm `V64__uuid_v7_generation.sql` tạo `arenapulse_uuid_v7()` cho runtime SQL và đổi default của `user_profile_media.id`. Hàm dùng 48 bit Unix millisecond, version/variant đúng RFC và 74 bit ngẫu nhiên từ PostgreSQL; không cần extension UUID mới hoặc yêu cầu PostgreSQL 18. `gen_random_uuid()` là built-in từ PostgreSQL 13; môi trường kiểm thử đợt này là PostgreSQL 18.4, chưa nghiệm thu riêng trên production/PG16.
- Hai native INSERT tạo ID trong complaint receipt event và weekly payout chuyển sang hàm này. Mã tuần `WK-…` vẫn giữ entropy riêng, không lấy prefix thời gian v7.
- Mã hiển thị BANK/KYC-USER/REQ trước đây lấy 6 ký tự đầu của chính record UUID. Nay record dùng v7 nên mã hiển thị giữ hậu tố random v4 riêng; tránh hàng loạt mã trùng prefix thời gian. Định dạng/độ dài và mức entropy cũ được giữ, không coi mã ngắn là bí mật hay ID chính.

## Tương thích và các chỗ cố ý giữ random

`UUID` PostgreSQL/Java vẫn 128 bit và JSON vẫn chuỗi cùng định dạng. Không thêm validator chỉ nhận version 7; đọc/sửa bản ghi v4 cũ bình thường, không đổi partition/composite key có slot/time. Không sửa migration đã có checksum. Flyway trên một DB mới có thể tạo dữ liệu seed v4 từ migration cũ; đây là dữ liệu lịch sử được giữ, không phải runtime còn sinh record ID v4.

| Nguồn còn dùng random UUID | Lý do |
| --- | --- |
| Pricing quote JTI, QR check-in JTI, Turnstile ticket, onboarding token | Nonce/credential; không thay bằng ID có timestamp |
| OTP digest salt `EOTP:…`, HTTP request correlation bên eOTP | Random salt/correlation, không phải primary ID nghiệp vụ |
| Court/KYC media storage key, media revision | Random tên file/cache revision, không phải record primary key |
| Username tạm và hậu tố mã BANK/KYC/REQ/STL/weekly | Tránh dùng prefix v7 có thời gian làm chuỗi ngẫu nhiên; giữ tương thích định dạng |
| Redis sliding-window unique member | ID tạm chống trùng của limiter, không phải ID bản ghi DB |
| Booking legacy không có userId, UUID deterministic từ user text | Giữ nhánh tương thích identity hiện có; không tạo hoặc thay ID người dùng cũ trong tác vụ này |
| `crypto.randomUUID()` ở FE floor-plan landmark | ID phần tử UI trong bản vẽ, không phải ID authority phía server |
| ID bigint của outbox, numeric orderCode payOS, mã sport nhỏ | Giữ kiểu dữ liệu theo hợp đồng hiện có; không biến số thành UUID hoặc cắt UUID thành số |

UUID v7 có thời gian tạo và không phải secret. RBAC, owner/tenant binding, HMAC, random token và proof ngân hàng tiếp tục quyết định quyền và tính hợp lệ. Timestamp của UUID không thay `created_at`, `paid_at`, DB clock hoặc thứ tự nghiệp vụ. Thứ tự toàn cục giữa nhiều node, đồng hồ lùi, UUID cũ v4 và các ID cùng millisecond không được bảo đảm; pagination tiếp tục sort `created_at,id`/domain keys hiện có.

## Kiểm chứng

Bộ kiểm thử UUID v7 lịch sử chạy trên snapshot riêng với PostgreSQL/Redis loopback tạm, bỏ qua `.env` và không gọi dịch vụ thật; runner một lần đã được dọn. Kết quả cuối vẫn nằm trong `assets/uuid-v7-2026-12-07/validation.json`.

Kiểm chứng mới gồm 40.000 ID sinh đồng thời không trùng/version/variant đúng; timestamp nằm trong khoảng gọi; JPA ID kế thừa và ID trực tiếp; foreign key từ media tới user; SQL sinh 2.000 ID trong một statement; default ID native; đọc/cập nhật UUID v4 cũ giữ nguyên ID. KYC integration kiểm tra cả bank request và personal submission đều version 7; METERED integration kiểm tra reservation mới là v7.

Các regression chọn lọc bao gồm payOS HTTP/signature/timeout/idempotency, giữ nhiều slot, contact/account metadata, complaint/refund, ledger/outbox, pagination và metered. Kết quả cuối và giới hạn được ghi bằng máy ở [validation.json](assets/uuid-v7-2026-12-07/validation.json), [source snapshot](assets/uuid-v7-2026-12-07/source-snapshot.json). Không gọi đây là kiểm thử mọi dòng nghiệp vụ hoặc chứng nhận hiệu năng index.

**Kết quả cuối: 115/115 test đạt, 12 suite không failure/error/skip; 37 ca payOS đạt.** Source tại bàn giao khớp snapshot kiểm thử. V64 đã chạy thành công trên DB cô lập; không chạy trên production.

Lượt đầu phát hiện fixture Bank KYC vẫn kỳ vọng ba provider đã nghỉ, và các case METERED giả định bộ đếm toàn slot bắt đầu bằng 0 dù fixture khác có thể đã đặt cùng khung giờ. Bank KYC sửa expectation về PAYOS; METERED chụp số confirmed ban đầu và kiểm tra **phần tăng/giảm đúng của reservation đang thử**, giữ nguyên dữ liệu/booking của các fixture khác. Không sửa chính sách payment/capacity để làm test qua. Các snapshot chẩn đoán và lượt chạy trung gian trước UUID đã được tổng hợp vào manifest cuối; các bản sao lặp lại đã được dọn khỏi repository.

## Triển khai sau review

1. Review diff so với **preimage dirty worktree** trong evidence; không dùng HEAD để gán tác giả hoặc bỏ mất thay đổi chưa commit.
2. Build artifact từ source đã kiểm chứng, backup DB và lưu release manifest. Schema production phải được đối chiếu thực tế; không mặc định đã có V56–V63 vì chúng tồn tại local.
3. Áp dụng toàn bộ migration cần thiết đã được review trước khi chạy JAR gọi `arenapulse_uuid_v7()`. Nâng cấp từ schema production cũ là rollout riêng có kiểm thử, không chỉ chạy V64 đơn lẻ.
4. Tạo bản ghi staging qua API thật, kiểm tra version7/variant, foreign key, runtime SQL weekly payout/refund, legacy read và query ordering. Không dùng giao dịch tiền thật để kiểm thử thông thường.
5. Rollback có thể quay về code sinh v4 mà vẫn đọc v7 vì kiểu UUID không đổi; giữ V64/hàm và default additive, không xóa hay rewrite record v7 đã tạo. Không sửa checksum migration cũ hoặc giả trạng thái applied.

Chưa benchmark throughput, index bloat/WAL hoặc lợi ích performance trên dữ liệu production. Mongo chỉ được kiểm tra biên dịch/source trong đợt này; chưa chạy Mongo instance thực. Không thay UI/Web/Mobile schema hoặc publish artifact trong tác vụ này.

## Nguồn chính thức

- [RFC 9562, section 5.7](https://www.rfc-editor.org/rfc/rfc9562.html#section-5.7): layout UUID v7 và các lựa chọn monotonicity.
- [UUID Creator](https://github.com/f4b6a3/uuid-creator), [source chốt tại 6.1.1](https://github.com/f4b6a3/uuid-creator/blob/uuid-creator-6.1.1/src/main/java/com/github/f4b6a3/uuid/UuidCreator.java): Java API sinh UUID v7.
- [Hibernate 6.5 `IdGeneratorType`](https://docs.jboss.org/hibernate/orm/6.5/javadocs/org/hibernate/annotations/IdGeneratorType.html): custom generator cho JPA identifier.
- [PostgreSQL 16 UUID functions](https://www.postgresql.org/docs/16/functions-uuid.html): `gen_random_uuid()` sinh v4; vì thế default SQL cần được thay bằng hàm v7 rõ ràng.
