# Kiểm thử nghiệp vụ từng role và HTTP status — 03/12/2026

**Kết luận: chưa đáp ứng đầy đủ; một số HTTP status sai, và có request trả 2xx nhưng ghi sai hoặc thiếu nghiệp vụ.** Đã lưu các thay đổi trước audit thành 8 commit `cab739c` → `b5b4c2d`. Không sửa implementation hoặc triển khai ứng dụng trong audit này.

## Phạm vi và bằng chứng

Kiểm tra source được commit tại `b5b4c2d`, gồm toàn bộ thay đổi chưa commit trước đó; hash các file application trong snapshot kiểm thử khớp source đã commit. Dùng Spring Boot, PostgreSQL 18 tạm, MockMvc và HTTP loopback cho scan đồng thời. Không nhập `.env`, không gửi OTP, không thu/hoàn/chi tiền hoặc gọi callback giả trên production. Cổng payOS dùng transport fixture. Đây là nghiệm thu API và kiểm tra source UI; chưa phải đóng vai bằng trình duyệt đăng nhập thật trên mọi portal hay thiết bị.

Ba test adapter OTP đang lệch constructor làm `test-compile` toàn bộ thất bại. Chỉ loại ba file này trong bản sao tạm để chạy audit, ghi tại [excluded-tests.json](assets/role-http-business-audit-2026-12-03/excluded-tests.json); không tính là đạt. Cấu hình audit chọn rõ `SMS provider=SPEEDSMS` để có một adapter. Cấu hình mặc định/BREVO tạo hai bean là blocker riêng đã được ghi trong [audit implementation triển khai](internal-system-audit-2026-12-03.md); không dùng kết quả cấu hình chọn lọc để nói toàn bộ source mặc định đã xanh.

[Provenance và chuỗi commit](assets/role-http-business-audit-2026-12-03/provenance.json). Báo cáo này bổ sung HTTP và giao diện cho [audit dữ liệu/implementation JAR](internal-system-audit-2026-12-03.md). Các kết quả của hai audit không cộng thành số test độc lập.

## Kết quả theo role

| Role | Đã xác minh | Còn thiếu hoặc sai |
| --- | --- | --- |
| USER | Thanh toán/cọc/trả tại sân theo trạng thái server; QR chưa được xem là tiền đã thu; từ chối truy cập portal nội bộ | Upload thiếu file trả 500; các dịch vụ thêm được cộng trên giao diện nhưng không gửi trong payload đặt/thanh toán; thông báo reset 202 nói như đã gửi mã. OTP và ngân hàng thật chưa nghiệm thu. |
| MANAGER / chủ sân | Phạm vi tenant đúng; các guard ngân hàng và KYC được kiểm tra trong test | Một số thao tác lịch cố định, khóa walk-in và sửa dịch vụ đơn chỉ có thông báo chưa hỗ trợ; API mô phỏng lỗi có thể bị thay bằng số liệu giả; METERED vẫn có UI preview. |
| STAFF | Thu đúng số dư tại quầy; cần QR/PIN và biên nhận; QR một lần, tenant/nonce/điện thoại, scan đồng thời được bảo vệ | Lịch tuần Web chỉ đánh dấu ô giờ bắt đầu, không trải đủ đơn nhiều giờ. Camera vật lý và toàn bộ vận hành thực địa chưa nghiệm thu. |
| ACCOUNTANT | API chặn role không hợp lệ và tham chiếu trống; thanh toán/check-in ghi một journal/biên nhận | Bảng phân bổ cổng còn ba sai lệch; mobile tự sinh mã chuyển khoản khi bỏ trống, backend nhận 201 và ghi quyết toán. Tenant không tồn tại bị báo DB 503. Luồng thực thi/xác nhận hoàn tiền chưa đầy đủ. |
| ADMIN | Ma trận quyền platform đạt các endpoint đã thử | Danh sách 205 tài khoản chỉ trả 200; lỗi tải danh sách có thể hiện thành số 0 và trạng thái đã đồng bộ; tạo yêu cầu chi cho tenant không tồn tại trả 503. |
| MODERATOR | Quyền overview/KYC và chặn USER đúng | Action sai trả 200 rồi dismiss báo cáo; duyệt lại bài tăng counter hai lần; lỗi tải KYC có thể hiện như hàng chờ trống. |

## HTTP đã tái hiện sai

| Request / tình huống | Thực tế | Kỳ vọng | Tác động |
| --- | --- | --- | --- |
| USER `POST /api/v1/account/social-profile/media/AVATAR`, multipart không có `file` | **500**, `INTERNAL_ERROR` | **400** | Lỗi input bị báo như lỗi server. |
| ACCOUNTANT `POST /api/v1/finance/settlements/payout`, tenant UUID không tồn tại, các trường khác hợp lệ | **503**, `DB_UNAVAILABLE` | **404** | Không phải DB mất kết nối; query không có row bị ánh xạ sai. |
| ADMIN `POST /api/v1/tenants/{missing}/payout-requests` | **503**, `DB_UNAVAILABLE` | **404** | Cùng sai phân loại lookup tenant. |
| MODERATOR `POST /api/v1/moderation/reports/{id}/resolve`, `{"action":"TYPO"}` | **200**, DB chuyển `OPEN` → `DISMISSED` | **400**, giữ `OPEN` | Báo cáo bị đóng dù quyết định không hợp lệ. |

Nguyên nhân: `GlobalExceptionHandler` chưa xử lý `MissingServletRequestPartException`; `PartnerSettlementRepository.requireVerifiedBankAndLock` gọi `queryForObject` trước kiểm tra tồn tại và mọi `DataAccessException` được coi là 503; `ModerationService.resolveReport` mặc định mọi action lạ thành dismiss.

Các ca kiểm tra hợp lệ: không có/sai session **401**, đúng session sai role/tenant **403**, UUID/JSON/body sai **400**, tài nguyên/route không có **404**, sai method **405**, `Accept` không hỗ trợ **406**, Content-Type không hỗ trợ **415**. Trong roleplay, điều kiện nhận sân/số tiền không khớp và QR dùng lại trả **409**, QR hết hạn **410**, chuẩn bị payment **201**, xác nhận trả tại sân **204**, scan thành công **200**. Kết quả **406** thực tế đúng nên không báo thành lỗi chỉ vì thiếu handler riêng.

**202 reset mật khẩu là acknowledgment chống dò tài khoản, không phải chứng cứ giao mã.** Tương tự, 200 webhook là acknowledgment nhận thông báo; phải đối chiếu chữ ký, amount và trạng thái DB mới kết luận thu tiền. Hai mã này không được sửa chỉ để UI có thể suy ra gửi mail hoặc thu tiền thành công.

[Expected/actual cho từng request và invariant](assets/role-http-business-audit-2026-12-03/role-http-business/role-http-business-audit.json).

## Những phản hồi 2xx chưa bảo đảm nghiệp vụ đúng

1. **Kế toán — phân bổ cổng:** trả đủ đã xác minh 300.000đ bị tính 0đ ở breakdown; SUCCESS chưa có `gateway_verified_at` bị cộng 90.000đ; REFUND thiếu proof bị cộng 10.000đ. Tổng chuẩn trong báo cáo vẫn đúng, nên các phần không khớp nhau. `AccountantRevenueRepositoryCustomImpl.java:732` chỉ nhận DEPOSIT/BALANCE và thiếu lọc proof. Đây là fixture cô lập, không phải số thất thoát quan sát trên production.
2. **Kiểm duyệt — retry:** cùng một bài nhận hai HTTP 200 APPROVE, counter tác giả thành 2 thay vì 1. `ModerationService.java:65` luôn tăng bộ đếm, thiếu chuyển trạng thái có điều kiện/idempotency.
3. **Quản trị — thiếu dữ liệu:** 205 tài khoản khớp truy vấn chỉ trả 200 dòng, không có phân trang lấy phần còn lại (`AdminGovernanceRepositoryCustomImpl.java:161`).
4. **Giải ngân — mã chuyển khoản tự sinh:** `AccountantPortalScreen.tsx:128` thay tham chiếu trống bằng `UNC-<timestamp>`, gửi API và thông báo đã giải ngân. Test fixture xác nhận tham chiếu tổng hợp được API chấp nhận **201** và có row quyết toán. API này ghi nhận thủ công, không thực hiện chuyển tiền ngân hàng; mobile phải yêu cầu chứng từ thật, không tự lấp trường đó. Web đã kiểm tra trống tại `AccountantAuditPortal.tsx:652`.
5. **Dịch vụ thêm:** `BookingPipelineAndQrSection.tsx:333` cộng dịch vụ vào tổng hiển thị, nhưng payload tại dòng 404–418 và request backend không có danh sách dịch vụ. Chọn trên UI chưa chứng minh dịch vụ được lưu hoặc thu phí. Finding này là trace source, chưa phải browser acceptance.

Các phát hiện source UI khác: `WeeklyScheduleGrid.tsx:151` chỉ index đơn theo giờ bắt đầu; `LessorPartnerPortal.tsx:629` còn callback placeholder; `marketplaceApi.ts:863` đổi lỗi simulation thành `live:false` nhưng `YieldTelemetryBentoSection.tsx:105` không thể hiện nguồn giả; `ModeratorTrustCenter.tsx:108` nuốt lỗi KYC; `AdminExecutivePortal.tsx:294` thay lỗi tải thành danh sách trống. Cần hiển thị lỗi và trạng thái dữ liệu rõ ràng.

Source còn cho thấy gửi QR email lỗi SMTP bị bọc thành `IllegalStateException` rồi ánh xạ **409**; nên phân biệt lỗi phụ thuộc **502/503**. Trường hợp này chưa tái hiện runtime trong lượt này, không gộp vào bốn lỗi HTTP đã xác nhận ở trên. Tương tự, chưa chạy kiểm tra file quá lớn, mọi đường 429 hoặc toàn bộ API.

## Kết quả chạy thực tế

| Nhóm | Kết quả | Giới hạn |
| --- | --- | --- |
| Audit mới — HTTP/dữ liệu | 13 JUnit: **4 đạt, 9 thất bại**, không lỗi context | Test cố ý phát hiện lỗi, không hạ assertion cho xanh. Có hai cách tái hiện cùng lỗi counter. |
| Chi tiết audit mới | **101/111 expectation đạt**, 10 không đạt | Bao gồm 72 request role–endpoint và 8 request tenant đều đạt; có assertion trùng cho counter và có characterization chấp nhận mã tham chiếu tổng hợp, nên không gọi đây là 111 luồng nghiệm thu. |
| Thanh toán/check-in | **13 đạt**, 1 browser case bỏ qua | PostgreSQL/HTTP thật, ngân hàng fixture; không camera hoặc thu tiền thật. |
| Regression role/auth ban đầu | **13/15 đạt**, 1 failure, 1 error | Một test KYC còn đòi cổng thanh toán đã bị loại; một test review đòi user seed không có ở DB mới. Không báo hai lỗi fixture này thành lỗi sản phẩm. |
| KYC/review sau hiệu chỉnh fixture | **3/3 đạt** | Chỉ sửa assertion provider thành PAYOS và tạo user fixture trong bản sao tạm; không sửa application. |

[Tổng kết JUnit](assets/role-http-business-audit-2026-12-03/role-http-business/summary.json) · [Thanh toán/check-in](assets/role-http-business-audit-2026-12-03/payment-roleplay/summary.json) · [Regression ban đầu](assets/role-http-business-audit-2026-12-03/role-domain-regression/summary.json) · [KYC/review sau hiệu chỉnh](assets/role-http-business-audit-2026-12-03/corrected-role-domain-regression/summary.json) · [Hiệu chỉnh fixture](assets/role-http-business-audit-2026-12-03/fixture-corrections.json).

Runner và fixture nằm tại `scripts/qa/role-http-business-audit/`. Chạy `python3 scripts/qa/role-http-business-audit/run.py`; cần Maven, JDK 17 và PostgreSQL 18 tại `/Library/PostgreSQL/18/bin`. Runner giữ source/evidence trong `/tmp`, dừng/xóa DB tạm; exit khác 0 khi các lỗi audit còn tồn tại. Không thêm các test cố ý thất bại này vào bộ unit test mặc định.

Ưu tiên xử lý: chặn quyết định kiểm duyệt không hợp lệ; bỏ mã chuyển khoản tự sinh; sửa query báo cáo tiền; chuẩn hóa HTTP exception theo nguyên nhân; làm approval idempotent và phân trang tài khoản; hoàn thiện các luồng UI còn thiếu. Sau sửa cần chạy lại chính các reproducer này và nghiệm thu portal/thiết bị/dịch vụ thật theo phạm vi được phép.
