# ArenaPulse — kiểm tra quy trình đặt sân và dữ liệu từng role, 03/12/2026

**Kết luận: chưa đáp ứng hoàn toàn.** Các ca cốt lõi về giữ sân, xác thực liên hệ, thu tiền payOS, trả tại sân, nhận sân và hạch toán đã kiểm tra trên đúng implementation của JAR triển khai đều đạt. Tuy nhiên, còn **5 sai lệch dữ liệu được tái hiện**, một khoảng trống thực thi/xác nhận hoàn tiền và các giới hạn nghiệm thu dịch vụ thật. Không thể dùng việc journal cân Nợ/Có để chứng nhận mọi báo cáo hoặc toàn bộ quy trình đã chính xác.

## 1. Bản được kiểm tra và phương pháp

- Ngày kiểm tra: **03/12/2026, giờ Việt Nam**. Backend lấy từ production, SHA-256 `0ec0fe5150a73de310256033fdd3b880df23b89825737801fb3b0615770a1990`, khớp release `arena-registration-20261203-135704`; schema production quan sát **V55**, không có migration lỗi. [Manifest phát hành](assets/registration-turnstile-2026-12-03/release-manifest.json).
- Chạy Spring Boot/MockMvc, repository/service và PostgreSQL 18 dùng một lần trên loopback. Toàn bộ `BOOT-INF/classes` được trích nguyên từ JAR trên; các lượt `surefire:test` không biên dịch lại implementation. Dependencies/test harness dùng POM trong snapshot local; đây là kiểm tra implementation đã triển khai, không phải khởi chạy nguyên executable JAR với toàn bộ cấu hình production.
- So bytecode xác nhận các class về booking, check-in, báo cáo kế toán, danh sách quản trị và moderation trong bản compile source đóng băng **giống hệt JAR triển khai**. Class OTP delivery thì khác. Không suy từ base HEAD `8140255` ra toàn bộ mã đã deploy: worktree có nhiều thay đổi chưa commit. [Baseline và hash source](assets/internal-system-audit-2026-12-03/baseline.json), [đối chiếu class](assets/internal-system-audit-2026-12-03/implementation-provenance.json).
- Hash 6 file Web thuộc portal kế toán/quản trị/moderation/chủ sân/staff và API client khớp source manifest Web phát hành. Đã trace dữ liệu từ query → service/API → component; **không đăng nhập portal production, không chạy lại browser acceptance nội bộ hoặc camera vật lý** trong audit này. [Provenance Web](assets/internal-system-audit-2026-12-03/ui-source-provenance.json).
- Production chỉ đọc nhận diện artifact và các bất biến tổng hợp. Không tạo tài khoản, đơn, OTP, callback giả, thu/hoàn/chi tiền hay thay đổi cấu hình production. Không sửa implementation ứng dụng hoặc deploy trong lượt này. Không đọc nội dung liên hệ hay chi tiết giao dịch khách hàng để làm bằng chứng audit.
- Bridge Antigravity trỏ sang Codex thread khác phiên audit, nên không khởi chạy lượt phối hợp mới và không đổi cấu hình peer. Không quy kết việc review, sửa hoặc kiểm thử này cho Antigravity.

## 2. Kết luận theo role

| Role | Đánh giá | Bằng chứng và giới hạn |
| --- | --- | --- |
| **ACCOUNTANT** | **Chưa đạt độ chính xác toàn bộ** | Tổng thu/đã hoàn chuẩn, khoản chờ hoàn, nợ phí và payout được tách đúng trong các ca thử; nhưng bảng phân bổ theo cổng còn 3 lỗi bên dưới. Chưa có đường hoàn tiền hoàn chỉnh. Hóa đơn bị chặn khi thiếu cấu hình thuế được duyệt; không coi việc chặn này là lỗi tính tiền. |
| **ADMIN** | **Chưa đầy đủ** | Quyền platform đúng các endpoint đã thử; GMV không cộng HELD trong ca kiểm tra hiện hành. Danh sách tài khoản bị cắt ở 200 dòng; còn chịu ảnh hưởng báo cáo tài chính và moderation dùng chung. |
| **MANAGER / chủ sân** | **Đạt các ca dữ liệu đã thử** | Phạm vi cơ sở, công suất đơn nhiều giờ, phân bổ từng kênh, tiền đang giữ/khả dụng/nợ phí và tiền đã dành cho lệnh chi đạt. Chưa chứng nhận mọi thao tác portal/KYC hoặc tiền ngân hàng thật. |
| **STAFF** | **Đạt các ca vận hành đã thử** | Đúng cơ sở và khoảng giờ thực tế; tiền online/quầy/tổng thu, ranh giới ngày Việt Nam, QR một lần và biên nhận quầy đạt. Không coi kiểm tra này là nghiệm thu toàn bộ no-show, camera và ca vận hành thực địa. |
| **MODERATOR** | **Chưa chính xác bộ đếm tác giả** | Tổng hàng chờ dùng COUNT riêng, không bị cắt theo 60 bài tải về; quyền overview/KYC đạt. Duyệt lại một bài vẫn tăng bộ đếm tác giả lần nữa. Chưa nghiệm thu đầy đủ vòng đời KYC. |
| **USER** (đối chứng quyền) | **Đạt các guard đã thử** | Chặn truy cập dữ liệu nội bộ; giữ sân không cấp vé sớm; kiểm tra chủ đơn/chứng cứ SĐT phía server. Đường gửi/nhận OTP thật và ngân hàng thật chưa được nghiệm thu trong audit. |

Ma trận mở rộng: **72/72 tổ hợp role/endpoint đạt**, thêm **8/8 trường hợp chọn tenant ngoài phạm vi bị từ chối**. Đây là tập endpoint cụ thể trong test, không phải chứng nhận mọi API trong hệ thống. STAFF được đọc inventory của cơ sở mình là quyền hợp lệ; kỳ vọng 403 ban đầu của audit đã được sửa thành 200, **không báo thành lỗ hổng phân quyền**. [Ma trận cuối](assets/internal-system-audit-2026-12-03/deployed-role-matrix/observations.json).

## 3. Năm lỗi dữ liệu đã tái hiện

P1: xử lý trước khi dùng bảng báo cáo này để chốt đối soát; P2: sai độ đầy đủ hoặc bộ đếm. Các giá trị dưới đây là fixture chủ động tạo trong PostgreSQL cô lập, **không phải số tiền sai đã quan sát trên khách hàng production**.

| ID | Mức | Role | Kỳ vọng → thực tế | Ảnh hưởng |
| --- | --- | --- | --- | --- |
| **NEW-ACC-01** | P1 | ACCOUNTANT / ADMIN | Trả đủ payOS **300.000đ → 0đ** ở tổng phân bổ cổng, trong khi `onlineEscrowCollected` trả đúng 300.000đ | `findGatewayBreakdown` chỉ cộng DEPOSIT/BALANCE, bỏ FULL_SETTLEMENT. Hai phần trong cùng báo cáo không khớp. |
| **NEW-ACC-02** | P1 | ACCOUNTANT / ADMIN | SUCCESS thiếu `gateway_verified_at`: **0đ → 90.000đ** ở phân bổ cổng | Bảng cổng tin trạng thái SUCCESS mà thiếu bộ lọc chứng cứ; tổng thu chuẩn vẫn loại đúng. Không phải bằng chứng callback mới vượt chữ ký. |
| **NEW-ACC-03** | P1 | ACCOUNTANT / ADMIN | REFUND SUCCESS chưa có chứng cứ: **0đ → 10.000đ** ở phân bổ cổng | Cùng query cộng tiền hoàn thiếu proof; tổng `totalCustomerRefunded` vẫn trả đúng 0đ. Không chứng minh ngân hàng đã hoàn hoặc thất thoát tiền. |
| **NEW-ADM-01** | P2 | ADMIN / ACCOUNTANT | Tìm kiếm có **205 tài khoản → 200 dòng** | Query hardcode LIMIT 200, không có phân trang để lấy nốt; tổng/badge và khả năng quản trị không đầy đủ với tập khớp lớn. |
| **NEW-MOD-01** | P2 | MODERATOR / ADMIN | APPROVE cùng một bài hai lần: **1 → 2** ở `approved_post_count` | Retry quyết định không idempotent; ảnh hưởng số liệu tác giả. Không có thêm bài thực tế được duyệt. |

Nguồn nguyên nhân:

- [AccountantRevenueRepositoryCustomImpl.java](../src/main/java/com/yieldengine/repository/custom/AccountantRevenueRepositoryCustomImpl.java), `findGatewayBreakdown` (dòng 725): thiếu FULL_SETTLEMENT và điều kiện gateway proof; portal kế toán hiển thị trực tiếp `gatewayBreakdown`.
- [AdminGovernanceRepositoryCustomImpl.java](../src/main/java/com/yieldengine/repository/custom/AdminGovernanceRepositoryCustomImpl.java), `listUsers` (dòng 134–161): LIMIT 200.
- [ModerationService.java](../src/main/java/com/yieldengine/service/ModerationService.java), `decidePost` (dòng 60–69), cùng `ModerationRepositoryCustomImpl.approvePost`: update không yêu cầu trạng thái cũ và luôn tăng counter.

[Giá trị expected/actual](assets/internal-system-audit-2026-12-03/deployed-accuracy/observations.json) · [JUnit của audit phát hiện lỗi](assets/internal-system-audit-2026-12-03/deployed-accuracy/summary.json). File lịch sử này giữ cả kỳ vọng quyền STAFF ban đầu; chỉ **5 lỗi dữ liệu** trong bảng trên được giữ là finding sau hiệu chỉnh ma trận.

## 4. Quy trình đặt sân đã kiểm chứng đến đâu

| Giai đoạn | Kết quả cụ thể |
| --- | --- |
| Báo giá, giữ sân, chống trùng | 8 khách đồng thời chọn cùng sân chỉ một lượt giữ thành công; retry cùng idempotency key giữ một reservation/tồn sân. Ràng buộc khoảng thuê, khung giờ mở cửa và continuity nhiều giờ đạt trong các ca đã thử. |
| Liên hệ và chốt đơn | HELD không có vé sớm kể cả cọc 0%; client verification flags không mở thanh toán. OTP PHONE gắn đúng đơn/đích nhận; chỉ miễn bước này khi cả hai liên hệ hồ sơ thực sự verified và trùng SĐT. Email hồ sơ xử lý độc lập; sửa liên hệ làm mất proof tương ứng. |
| Cọc / trả đủ / trả số dư | 35 test payOS đạt: tạo QR chưa được xem là thu tiền; chữ ký/số tiền/tài khoản/mã đơn sai bị chặn; webhook đồng thời/replay chỉ ghi một lần; kết quả mơ hồ, đến muộn hoặc sau hủy được đưa đối soát. |
| Trả tại sân và nhận sân | 13 ca roleplay đạt: đủ giá thuê dù online = 0; QR/nonce/tenant/điện thoại và số tiền quầy phải đúng. Scan đồng thời chỉ có một check-in, biên nhận và journal; giao dịch số dư chưa rõ không được thu thêm tại quầy. |
| Hoa hồng | Dùng giá thuê/tỷ lệ đã khóa, kể cả tiền thuê thu toàn bộ tại quầy; giữ fallback legacy. Ca cọc nhỏ hơn phí ghi nợ phí, không gọi là payout. Sổ cái kiểm tra cân Nợ/Có. |
| Hủy / khoản phải hoàn | 3 ca mới cho đơn trả đủ, policy hoàn 0%/50%/100% **phần cọc** đều tính đúng; phần trả trước ngoài cọc được đưa vào khoản hoàn. Hủy hai lần chỉ có một refund PENDING và một journal; giải phóng khóa sân, không báo đã hoàn. |
| Giữ tiền, khiếu nại, lệnh chi | Ca 24h hold và dispute đạt; available trừ tiền đang giữ/đã dành cho yêu cầu chi. Chạy lại tác vụ tuần không dành tiền hai lần; reject giải phóng phần đã dành. Đây là trạng thái sổ nội bộ, chưa phải chuyển khoản ngân hàng. |
| No-show và hoàn/chi tiền thật | Có guard/state/policy được đọc và một phần test domain; chưa có acceptance đầy đủ của toàn bộ no-show và thực thi hoàn/chi tiền thật trong lượt này. |

**Khoảng trống hoàn tiền:** `BookingOrchestratorService.createRefundPaymentIfApplicable` tạo payment `PLATFORM_REFUND`, `paymentType=REFUND`, `status=PENDING`, không có gateway proof. Có `FinanceLedgerService.recordRefundPaid`, nhưng không tìm thấy caller nào trong application bytecode triển khai; rà controller/service/worker cũng chưa thấy đường thực thi hoặc ghi nhận hoàn tiền với chứng cứ. Vì vậy **hủy đúng và ghi đúng khoản phải hoàn chưa đủ hoàn tất quy trình hoàn tiền**. Audit không khảo sát quy trình thủ công ngoài ứng dụng. [Kiểm tra bytecode/đường hoàn](assets/internal-system-audit-2026-12-03/refund-path-inspection.json), [3 ca hủy đã trả đủ](assets/internal-system-audit-2026-12-03/deployed-paid-cancellation/summary.json).

## 5. Kết quả kiểm thử và cách xử lý kết quả cũ

Không cộng các lượt chạy lại hoặc các ma trận chồng endpoint thành một con số “tất cả test hệ thống”. Các nhóm bằng chứng cuối:

| Nhóm | Đạt | Không đạt / chưa chạy |
| --- | ---: | --- |
| JAR — payOS độc lập | 35 | 0 |
| JAR — xác thực liên hệ độc lập | 18 | 0 |
| JAR — roleplay thanh toán/nhận sân | 13 | 1 browser case skipped, không tính đạt |
| JAR — V3 lifecycle độc lập | 12 | 0 |
| JAR — tổng hợp theo hợp đồng hiện hành | 22 | 0; 3 test phát hành hóa đơn cũ không được đưa vào lượt này |
| JAR — trạng thái sân STAFF | 1 | 0 |
| JAR — continuity/horizon nhiều giờ | 1 | 0 sau sửa fixture |
| JAR — hủy đơn trả đủ / nghĩa vụ hoàn | 3 | 0 |
| JAR — ma trận quyền mở rộng | 1 test, 72 request | 0 sau sửa kỳ vọng STAFF |
| JAR — tenant ngoài phạm vi | 1 test, 8 request | 0 |
| JAR — nhãn kênh payOS | 1 | 0 |
| JAR — các assertion dữ liệu mới | — | 5 lỗi đã tái hiện, không sửa implementation trong audit |
| Source — unit/validator chọn lọc | 36 | 0 |
| Source — integration audit | 0 | 7 lỗi context, không phải 7 finding nghiệp vụ |

Các sai lệch read model quan trọng trong báo cáo 30/11 (tổng thu có proof, trả đủ, nợ phí khác giải ngân, chờ hoàn khác đã hoàn, tiền khả dụng, công suất nhiều giờ, phân bổ kênh, GMV HELD và xuất 260 dòng) không còn tái hiện trong **22 test phù hợp hợp đồng hiện tại**. Không dùng báo cáo baseline 30/11 để gọi tất cả lỗi cũ là lỗi hiện hành, cũng không nói toàn bộ hóa đơn đã đạt.

- Lượt gộp ban đầu có contamination cấu hình giờ sân giữa các lớp, nên hàng loạt lỗi `booking.venue_closed_in_window` không được kết luận là lỗi sản phẩm. Các nhóm quan trọng đã được chạy riêng trên cluster mới.
- Test nhiều giờ cũ dựa vào một row slot seed cố định không còn có; sửa fixture trong snapshot dùng một lần, không sửa implementation. Lượt cuối đạt.
- Kỳ vọng tên cổng cũ được sửa sang key i18n hiện có; vẫn giữ kiểm tra đúng từng số tiền, không nới assertion số tiền để cho qua.
- 3 ca hóa đơn cũ giả định luôn phát hành được khi chưa cấu hình thuế. Hiện API cố ý chặn; roleplay hiện hành kiểm tra guard này. Chưa nghiệm thu phát hành hóa đơn khi đã có cấu hình thuế được phê duyệt.

**Source local chưa có bộ kiểm tra xanh hoàn chỉnh:** 3 test adapter OTP cũ lệch constructor nên bị loại khỏi test compilation **chỉ trong bản sao audit**, có ghi tên tại [source-build-limitations.json](assets/internal-system-audit-2026-12-03/source-build-limitations.json). Sau đó source integration vẫn không dựng được context: `ContactOtpDeliveryService` gọi `ObjectProvider<OtpSmsSender>.getIfAvailable()` nhưng cấu hình mặc định/test hiện tạo cả Brevo và SpeedSMS, gây `NoUniqueBeanDefinitionException`. Đây là blocker của candidate source/cấu hình đã thử, **không suy ra production đang chết**, vì JAR OTP đang chạy khác source local. Scope OTP đang thuộc tác vụ khác nên audit không ghi đè bản refactor.

Thư mục bằng chứng: [internal-system-audit-2026-12-03](assets/internal-system-audit-2026-12-03/), [kết quả máy đọc](assets/internal-system-audit-2026-12-03/final-result.json). Fixture Java: [scripts/qa/internal-system-audit](../scripts/qa/internal-system-audit/); one-off runners đã được dọn. Các summary giữ tách riêng source/deployed, kết quả đầu và kết quả đã hiệu chỉnh.

## 6. Production và các bước cần hoàn tất

[Snapshot chỉ đọc](assets/internal-system-audit-2026-12-03/production-readonly-aggregates.json) quan sát: **0 journal lệch, 0 reservation có check-in trùng, 0 quan hệ reservation/cơ sở hoặc biên nhận/cơ sở lệch tenant, 0 payOS SUCCESS thiếu gateway proof**. Có **6 payment legacy PENDING**, **0 nhóm METERED enabled**, schema **55**, **0 migration lỗi**. Đây là các bất biến tổng hợp, không đối chiếu sao kê và không chứng nhận mọi dòng dữ liệu đúng.

Thứ tự xử lý đề xuất:

1. Thống nhất query phân bổ cổng với chuẩn thu/hoàn đã xác minh: đủ FULL_SETTLEMENT, cùng điều kiện proof và định nghĩa kỳ báo cáo. Giữ các regression fixture phát hiện lỗi; không sửa trạng thái payment để làm báo cáo khớp.
2. Hoàn thiện đường thực thi/xác nhận hoàn tiền có chứng cứ và chống chi lặp; chỉ chuyển đã hoàn sau kết quả được đối soát. Giữ khoản phải hoàn tách khỏi tiền đã hoàn.
3. Phân trang danh sách tài khoản; trả/tải được mọi kết quả và dùng tổng riêng. Làm quyết định duyệt bài idempotent, rồi kiểm toán counter hiện có trước mọi backfill.
4. Bàn giao blocker source OTP cho scope đang sở hữu; cập nhật constructor tests và chọn adapter theo provider rõ ràng, rồi chạy lại integration từ source trước release tiếp theo.
5. Nghiệm thu riêng với tài khoản/đích nhận được phép: OTP gửi-nhận, payOS thu thật, hoàn thật, chi chủ sân thật, camera và thao tác portal. Manifest đăng ký mới nhất vẫn ghi `realEmailDeliveryValidated=false`; [SpeedSMS đã cấu hình nhưng các lần gửi được ghi nhận bị từ chối sender](deployment-speedsms-2026-12-02.md). Không suy ra gửi được OTP từ việc có token hay HTTP 202. Audit không thử lại gửi bên ngoài.

METERED chưa là sản phẩm hoàn chỉnh và không được bật như một phần của audit. Ghi nhận đồng ý điều kiện bảo vệ tiền ở checkout vẫn chưa có acceptance record backend được chứng minh; contact OTP không thay thế dấu chấp thuận điều khoản. Các giới hạn thu hộ/quyết toán và hợp đồng đối tác trong [handoff](arena-current-system-2026-11-30.md), [nghiên cứu dòng tiền](payment-fund-flow-research-2026-11-30.md) vẫn áp dụng; test/QR/cờ DB không chứng minh tiền thật đã được giữ, hoàn hoặc giải ngân.
