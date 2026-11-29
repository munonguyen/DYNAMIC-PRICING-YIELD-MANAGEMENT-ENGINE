# ArenaPulse — kiểm toán số liệu tổng hợp theo role nội bộ

Ngày: **30/11/2026, giờ Việt Nam (UTC+7)**. Kết luận: **chưa thể xác nhận các role đã tổng hợp đầy đủ và chính xác**. Có 10 kỳ vọng số liệu không đạt trong 16 bài audit mới. Đây là kiểm toán source/read model bằng dữ liệu chủ động kiểm soát; không phải đối soát sao kê tiền thật.

## Phạm vi và bằng chứng

- Đọc frontend, controller/RBAC, service, query SQL và builder của ADMIN, ACCOUNTANT, MANAGER, STAFF, MODERATOR; USER được đưa vào ma trận quyền để kiểm tra ranh giới truy cập.
- Chạy Spring Boot, PostgreSQL 18 tạm trên loopback và MockMvc qua filter/controller thật. Tenant, người dùng, đơn, payment và journal là fixture; ràng buộc DB được áp dụng. Test tập trung read model, không gọi merchant/ngân hàng, gửi OTP thật hoặc phát sinh giao dịch production.
- Không nạp `.env`. Cluster/cổng/thư mục riêng; sau chạy dừng và xóa database tạm. Test source được stage tạm rồi gỡ; compiled audit classes cũng được dọn để không vô tình chạy trong Maven test thông thường.
- Không thay implementation backend/frontend nghiệp vụ, không chỉnh dữ liệu hay cấu hình production, không deploy. Không đăng nhập các portal trên production hoặc đối chiếu toàn bộ DB production. Chưa tái xác minh checksum JAR server trong lượt này: kết quả phản ánh source hiện tại và fixture, không chứng nhận số dư ngân hàng hay từng số trên server.
- Mã nhánh `main`, base HEAD `a288237`; worktree đã có thay đổi chưa commit trước audit. Không reset/clean các thay đổi đó. Các báo cáo role ngày 27/11 và 92 test thanh toán trước đây không thay thế kết quả audit này.

## Kết quả kiểm thử cuối

**40 test: 30 đạt, 10 assertion thất bại, 0 lỗi khởi tạo/thực thi, 0 bỏ qua.** Chỉ đếm lượt cuối và test độc lập, không cộng các lần chạy lại khi hoàn thiện fixture.

| Nhóm | Test | Đạt | Không đạt | Lỗi thực thi |
| --- | ---: | ---: | ---: | ---: |
| InternalRoleAggregationAuditTest | 16 | 6 | 10 | 0 |
| AdminPlatformControllerAndServiceTest | 2 | 2 | 0 | 0 |
| SearchAndAnalyticsServiceTest | 2 | 2 | 0 | 0 |
| PaymentWorkflowValidationTest | 14 | 14 | 0 | 0 |
| VnPayPaymentServiceTest | 6 | 6 | 0 | 0 |

Bằng chứng: [giá trị mong đợi/thực tế](assets/internal-role-audit-2026-11-30/observations.json), [tổng kết JUnit](assets/internal-role-audit-2026-11-30/test-summary.json), [log Maven lượt cuối](assets/internal-role-audit-2026-11-30/maven-audit.log). Maven exit 1 là do các assertion audit phát hiện sai lệch, không phải lỗi kết nối Docker/DB hay bài regression cũ bị hỏng.

## Đánh giá theo role

| Role | Đánh giá | Nội dung đã xác minh / phần chưa đạt |
| --- | --- | --- |
| ACCOUNTANT | Chưa đạt | 6 điểm: bằng chứng thu, trả đủ online, nợ phí/giải ngân, chờ hoàn/đã hoàn, cơ sở hoa hồng hóa đơn và xuất đủ chi tiết. Journal cân Nợ/Có trong ca kiểm tra vẫn đạt; cân sổ không chứng minh báo cáo tổng hợp đúng. |
| ADMIN | Chưa đồng nhất | Truy cập platform đúng quyền; API tenant cộng HELD vào grossRevenueVnd, khác bộ lọc dashboard chính. Dùng chung analytics/finance nên còn chịu các sai lệch tương ứng của read model. |
| MANAGER | Chưa đạt tính nhất quán | Sai trường withdrawable của analytics, công suất nhiều giờ, phân bổ kênh thanh toán. View ví chuẩn vẫn phân biệt đúng held/available; guard rút tiền không bị bài này chứng minh là vượt qua. |
| STAFF | Đạt phần tiền online và phạm vi tenant đã thử; chưa chứng nhận toàn bộ tổng hợp vận hành | Thu online trừ refund đã xác minh đúng; mốc ngày Việt Nam đúng. UI nói rõ KPI này là tiền được cổng xác nhận nên không đánh đồng với doanh thu tiền mặt. Cần bổ sung tổng thu quầy riêng và sửa/đối chiếu các KPI dựng từ trang danh sách đơn mặc định 50 dòng. |
| MODERATOR | Đạt bộ đếm cộng đồng và quyền đã thử; chưa chứng nhận toàn bộ KYC | 65 bài chờ trả count=65 dù queue chỉ tải 60. API overview chỉ ADMIN/MODERATOR vào được. KYC được đọc trace nguồn COUNT riêng; chưa thử khối lượng lớn và mọi vòng duyệt KYC trong audit này. |

Ma trận quyền gồm **26 request MockMvc** nằm trong 2 test audit: 18 tổ hợp role/platform analytics/finance/moderation và 8 tổ hợp MANAGER/STAFF đúng tenant/sai tenant. Kết quả đạt. Test guard trực tiếp của ADMIN/ACCOUNTANT còn được kiểm tra bởi 2 regression test riêng.

## 10 sai lệch đã tái hiện

P1: ưu tiên trước khi dùng số liệu để chốt tài chính/hóa đơn. P2: sai phân loại, tính nhất quán hoặc độ đầy đủ cần sửa trước khi xem portal là nguồn báo cáo hoàn chỉnh.

### ACC-01 — P1 — Dữ liệu SUCCESS cũ thiếu bằng chứng cổng vẫn bị tính đã thu

- Role: **ACCOUNTANT**.
- Kỳ vọng: **0đ**; thực tế: **90.000đ**.
- Nguyên nhân/tác động: Không lọc gateway_verified_at; resolveOnlinePaid còn lấy deposit_amount làm tiền đã thu khi không có payment hợp lệ. Điều này ảnh hưởng đối soát dữ liệu legacy, không chứng minh callback mới có thể vượt xác thực.
- Source: [AccountantRevenueRepositoryCustomImpl.java:148](../src/main/java/com/yieldengine/repository/custom/AccountantRevenueRepositoryCustomImpl.java#L148).

### ACC-02 — P1 — Bỏ sót khoản trả đủ FULL_SETTLEMENT

- Role: **ACCOUNTANT**.
- Kỳ vọng: **300.000đ**; thực tế: **90.000đ**.
- Nguyên nhân/tác động: booking_pay_totals chỉ cộng DEPOSIT/BALANCE; payment FULL_SETTLEMENT 300.000đ đã được cổng xác minh bị bỏ, rồi fallback về mức cọc dự kiến 90.000đ. Loại này được BookingOrchestratorService tạo thật khi khách trả đủ thay vì chỉ cọc.
- Source: [AccountantRevenueRepositoryCustomImpl.java:148](../src/main/java/com/yieldengine/repository/custom/AccountantRevenueRepositoryCustomImpl.java#L148).

### ACC-03 — P1 — Nợ phí bị gọi là tiền đã giải ngân

- Role: **ACCOUNTANT**.
- Kỳ vọng: **0đ giải ngân**; thực tế: **30.000đ giải ngân**.
- Nguyên nhân/tác động: findTenantDisbursements cộng mọi DEBIT VENUE_PAYABLE, kể cả phí thiếu của đơn trả hoàn toàn tại quầy. Cần nhận diện đúng sự kiện/chứng từ payout, không gộp nợ phí vào tiền chuyển cho đối tác.
- Source: [AccountantRevenueRepositoryCustomImpl.java:23](../src/main/java/com/yieldengine/repository/custom/AccountantRevenueRepositoryCustomImpl.java#L23).

### ACC-04 — P1 — Khoản chờ hoàn bị báo đã hoàn

- Role: **ACCOUNTANT**.
- Kỳ vọng: **0đ đã hoàn**; thực tế: **90.000đ đã hoàn**.
- Nguyên nhân/tác động: reservation.refund_amount biểu thị khoản phải hoàn; accumulator lấy giá trị đó rồi max với tiền hoàn thực đã xác minh. Ca kiểm tra có CUSTOMER_REFUND_PAYABLE 90.000đ và không có refund gateway thành công.
- Source: [RevenueReportAccumulator.java:131](../src/main/java/com/yieldengine/builder/RevenueReportAccumulator.java#L131).

### ACC-05 — P1 — Cơ sở hoa hồng trên hóa đơn VAT khác snapshot/sổ cái

- Role: **ACCOUNTANT**.
- Kỳ vọng: **30.000đ**; thực tế: **9.000đ**.
- Nguyên nhân/tác động: Ca 300.000đ, cọc 90.000đ, snapshot 10%, journal ghi hoa hồng 30.000đ; issueVatInvoice dùng tiền cọc và quy tắc hiện hành, lưu taxable_commission_amount 9.000đ. Đây là sai lệch cơ sở hoa hồng, không phải tuyên bố 30.000đ là số thuế VAT.
- Source: [AccountantRevenueService.java:338](../src/main/java/com/yieldengine/service/AccountantRevenueService.java#L338).

### AGG-01 — P2 — Analytics gắn nhãn khả dụng nhưng chưa trừ khoản giữ

- Role: **MANAGER / ADMIN**.
- Kỳ vọng: **0đ khả dụng**; thực tế: **270.000đ**.
- Nguyên nhân/tác động: Sổ cái có phải trả 270.000đ đang trong thời gian giữ 24h. View partner_settlement_balances trả available=0 đúng, nhưng analytics lấy net VENUE_PAYABLE trong kỳ làm withdrawableBalance. Ví chính và API rút tiền vẫn dùng view/guard đúng; lỗi này không chứng minh đã giải ngân trái điều kiện.
- Source: [AnalyticsDashboardAccumulator.java:140](../src/main/java/com/yieldengine/builder/AnalyticsDashboardAccumulator.java#L140).

### AGG-02 — P2 — Công suất bỏ sót giờ tiếp theo của đơn nhiều giờ

- Role: **MANAGER / ADMIN**.
- Kỳ vọng: **2/2 đơn vị ca đã đặt**; thực tế: **1/2 đơn vị ca**.
- Nguyên nhân/tác động: Một đơn phủ hai ca liên tiếp, mỗi ca capacity=1 và confirmed_count=1. Query chỉ đếm ca có giờ bắt đầu trùng r.slot_start: biểu đồ tương ứng 50% thay vì 100%. Cần xét toàn khoảng thuê [slot_start,slot_end).
- Source: [SearchAndAnalyticsRepositoryCustomImpl.java:79](../src/main/java/com/yieldengine/repository/custom/SearchAndAnalyticsRepositoryCustomImpl.java#L79).

### AGG-03 — P2 — Gộp tiền của nhiều cổng vào cổng cuối

- Role: **MANAGER**.
- Kỳ vọng: **2 kênh: VietQR 90.000đ; MoMo 210.000đ**; thực tế: **1 kênh: MoMo 300.000đ**.
- Nguyên nhân/tác động: Lateral query cộng tất cả payment nhưng chỉ giữ provider mới nhất; channelBreakdown đánh mất phân bổ thật. Breakdown theo bộ môn ở platform là chiều khác, không quy kết lỗi kênh này cho biểu đồ bộ môn.
- Source: [SearchAndAnalyticsRepositoryCustomImpl.java:40](../src/main/java/com/yieldengine/repository/custom/SearchAndAnalyticsRepositoryCustomImpl.java#L40).

### ADM-01 — P2 — API tổng quan đối tác cộng cả đơn đang giữ chưa xác nhận

- Role: **ADMIN**.
- Kỳ vọng: **0đ doanh thu từ đơn xác nhận**; thực tế: **300.000đ**.
- Nguyên nhân/tác động: listTenantOverviews.grossRevenueVnd loại CANCELLED/EXPIRED nhưng còn HELD. Dashboard analytics chính lại chỉ lấy CONFIRMED/COMPLETED. Đây là bất nhất API tổng quan tenant; không khẳng định mọi card ADMIN hiện đều hiển thị trường này.
- Source: [AdminGovernanceRepositoryCustomImpl.java:38](../src/main/java/com/yieldengine/repository/custom/AdminGovernanceRepositoryCustomImpl.java#L38).

### ACC-06 — P2 — Bảng kê/CSV không đủ tập đơn đã tổng hợp

- Role: **ACCOUNTANT**.
- Kỳ vọng: **260 dòng**; thực tế: **250 dòng**.
- Nguyên nhân/tác động: Summary tính đủ 260 đơn nhưng orderRows bị cắt 250, không có cursor/total chi tiết. UI chỉ render 100 dòng đầu; exportOrderSheetCsv xuất filteredOrderRows nên tối đa 250 dòng, không phải toàn bộ tập được tổng hợp.
- Source: [RevenueReportAccumulator.java:90](../src/main/java/com/yieldengine/builder/RevenueReportAccumulator.java#L90).

## Những điểm chưa được coi là lỗi đã chứng minh

- STAFF đang công bố rõ “tiền đã được cổng xác nhận, sau khi trừ các khoản đã hoàn”. Hai ca kiểm tra thu 90.000đ, hoàn 10.000đ → 80.000đ và mốc 00:00 giờ Việt Nam đều đạt. Không gọi việc KPI này không cộng tiền mặt là phép cộng sai; yêu cầu báo cáo tổng thu online/quầy cần hai nguồn riêng.
- Tổng doanh số đơn theo ngày sử dụng sân, dòng tiền theo ngày gateway xác nhận, hoa hồng theo ngày journal và số dư ví tại thời điểm hiện tại là các chiều khác nhau. Cần ghi nhãn/mốc thời gian nhất quán trước khi so chéo; chênh vì khác kỳ không tự chứng minh thất thoát.
- Bộ đếm MODERATOR dùng COUNT toàn bảng theo trạng thái, tách khỏi LIMIT 60 của queue. Chưa phát hiện lỗi cắt tổng xuống 60 trong case 65 bài. Không diễn giải một case đạt thành toàn bộ KYC/moderation đã hoàn thiện.

## Khoảng trống bổ sung tìm thấy từ frontend

1. Danh sách STAFF/MANAGER gọi `getVenueOrders(tenantId)` mà không truyền page/size; controller mặc định 50. Frontend dùng `orders.length`, filter/reduce trên danh sách đó cho một số thống kê và badge “toàn bộ đơn”. Chưa có bài khối lượng lớn cho toàn màn hình portal trong lượt này; không dùng badge hoặc tỷ lệ dựng từ 50 dòng làm số liệu toàn cơ sở. Cần endpoint tổng hợp độc lập hoặc tải/phân trang đầy đủ và công bố phạm vi.
2. Wallet MANAGER lấy canonical available đúng khi tải thành công, nhưng có fallback qua `analytics.withdrawableBalance` khi thiếu wallet. Nên hiển thị trạng thái chưa xác minh thay vì số khả dụng từ nguồn khác định nghĩa.
3. AdminPartnerGovernance còn gán một số metadata như `verified: false`, `yearsPartner: 0`, `responseRatePct: 0` trong mapping frontend. Đây là dấu hiệu cần xác định rõ dữ liệu thật/chưa có; audit này không kết luận mọi trường đó đều đang hiển thị hoặc phải là KPI tài chính.
4. API báo cáo kế toán cộng trộn snapshot đơn, journal và thời gian event khác nhau; cần thống nhất cohort khi lọc kỳ, và kiểm thử thêm nhiều reservation/booking, tỷ lệ mới sau hold, hoàn nhiều lần và số liệu lớn. Những ca chưa chạy không được đánh dấu đã đạt.

## Thứ tự khắc phục đề xuất

1. Thống nhất nguồn **đã thu / phải hoàn / đã hoàn / đã chuyển chủ sân** theo bằng chứng thực và đúng event journal; xử lý ACC-01 đến ACC-04 trước.
2. Đồng bộ cơ sở hoa hồng/hóa đơn theo snapshot và journal (ACC-05); đánh giá các hóa đơn/lịch sử đã tạo trước khi sửa hay tái phát hành.
3. Dùng canonical `partner_settlement_balances` cho số dư có thể chi, giữ riêng payable/held/reserved/debt; không dùng net phát sinh trong kỳ thay available.
4. Sửa đếm theo toàn khoảng thuê và phân bổ gateway từng payment; chuẩn hóa định nghĩa GMV, xác nhận lịch và tiền đã thu giữa các role.
5. Hoàn thiện phân trang/export toàn tập, tổng thống kê độc lập trang danh sách; bổ sung test dữ liệu lớn và sau đó mới xác nhận từng portal hoàn tất.

## Chạy lại

```bash
python3 scripts/qa/run-internal-role-audit.py
```

Runner dùng PostgreSQL tại `/Library/PostgreSQL/18/bin` hoặc `ARENA_PG_BIN`, Maven/Java và dependencies dự án. Fixture nằm ở `scripts/qa/audit-fixtures/InternalRoleAggregationAuditTest.java`; không nằm trong source test mặc định. **Hiện lệnh dự kiến exit 1 vì 10 kỳ vọng nghiệp vụ còn sai.** Đừng sửa kỳ vọng thành giá trị sai chỉ để có kết quả xanh; giữ các ca để kiểm tra sau khi được yêu cầu sửa implementation.

Bộ kiểm tra này chưa phải toàn bộ suite backend, chưa phải load test, chưa có ảnh portal đăng nhập production và không thay chứng từ đối soát ngân hàng.
