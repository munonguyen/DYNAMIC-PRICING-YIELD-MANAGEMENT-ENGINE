# ArenaPulse — thuê theo thời gian thực, trả trước và voucher

Ngày: **01/12/2026, UTC+7**. Phạm vi yêu cầu: nghiên cứu triển khai; giao Antigravity thiết kế UI và Codex kiểm tra độc lập. Đây là thiết kế đề xuất + UI nghiên cứu, **chưa là backend mới, chưa xử lý tiền thật, chưa deploy**. Giữ nguyên luồng thuê theo ca đang tồn tại.

## 1. Phương án khuyến nghị

Thêm `rentalMode=FIXED_SLOT | METERED` riêng, không nhét vào `balancePaymentMode`. `METERED` nghĩa là tính theo thời lượng server ghi nhận từ khi nhân viên xác nhận START đến STOP; vẫn cần lịch bắt đầu dự kiến và **giờ kết thúc tối đa được giữ chỗ** để không trùng khách khác. Khách trả trước riêng cho một đơn, không mở ví đa mục đích của ArenaPulse. Sau khi kết thúc: chốt hóa đơn, phân bổ khoản trả trước, lập nghĩa vụ hoàn phần thừa và thực hiện hoàn qua đối tác.

Đề xuất mặc định để prototype có thể đánh giá: đơn giá khóa cả phiên; đơn vị tính 1 phút, làm tròn lên phút, tối thiểu 1 phút sau START; số tiền VND làm tròn HALF_UP một lần ở cuối. Đây là chính sách sản phẩm cần chủ dự án chốt trước LIVE; UI phải công bố rõ, không quảng cáo tính chính xác từng giây nếu làm tròn phút. Chủ sân có thể muốn tối thiểu 30/60 phút hoặc block 15 phút: khi đó phải cấu hình, version và snapshot trước khi khách đồng ý, không tự thay trong phiên.

Ví dụ: đơn giá 100.000đ/giờ, thời gian thực 21:00–00:00 hôm sau = 3 giờ = 300.000đ trước voucher. Trả trước cho cap 4 giờ: 400.000đ. Không voucher: còn phải hoàn 100.000đ. Voucher giảm 50.000đ đủ điều kiện: khách trả ròng 250.000đ, còn phải hoàn 150.000đ. Chưa có bằng chứng hoàn thì hiển thị **“Chờ hoàn”**, không phải “Đã hoàn”.

## 2. Đối chiếu ví dụ MoMo và khả năng thanh toán

Nguồn MoMo về **xe buýt Hà Nội**, bài ngày 25/08/2026, mô tả quét lúc lên để ghi điểm lên/tạm giữ và quét lúc xuống để tính cự ly, hoàn chênh lệch; bỏ lượt quét xuống có thể bị tính đến cuối tuyến. Ý tưởng người dùng nêu phù hợp về trải nghiệm. Tuy nhiên đó không chứng minh ArenaPulse được cấp cùng sản phẩm merchant. Nguồn [hướng dẫn xe buýt MoMo](https://momo.vn/tin-tuc/thong-bao/huong-dan-thanh-toan-xe-buyt-ha-noi-bang-momo-8985).

Không đồng nhất với Metro: [hướng dẫn Metro hiện đọc được](https://www.momo.vn/blog/huong-dan-cach-mua-ve-metro-cuc-tien-loi-cho-moi-hanh-khach-c103dt2032) nói cần số dư tối thiểu 20.000đ nhưng chỉ trừ tại cổng ra, không giữ tiền lúc vào. Do đó ví dụ “giữ 20k/hoàn 15k” là minh họa của chủ dự án, không phải điều kiện API hay một mức tạm thu mặc định đã xác minh.

Hai phương án gateway khác nhau:

| Phương án | Đánh giá cho ArenaPulse |
| --- | --- |
| Authorize trước, capture sau | Chỉ dùng nếu merchant được cấp, thời hạn authorization bao trùm ca thuê và được xác nhận về capture một phần. [Confirm API](https://developers.momo.vn/v3/docs/payment/api/payment-api/confirm/) mô tả `autoCapture=false`, `9000=Authorized`, capture/cancel. [Result codes](https://developers.momo.vn/v3/docs/payment/api/result-handling/resultcode/) còn yêu cầu capture amount khớp authorized amount; **không mặc định giữ 400k rồi capture 250k được**. |
| Thu trả trước 400k, hoàn một phần sau | Hướng MVP ưu tiên nếu hợp đồng/merchant cho phép: thu thực, ghi riêng nghĩa vụ; hoàn phần thừa có ID và đối soát. [Refund API](https://developers.momo.vn/v3/docs/payment/api/payment-api/refund/) được index công khai với khả năng hoàn toàn phần/một phần. Cần đối tác xác nhận ngưỡng tối thiểu theo kênh, thời hạn hoàn, order/request riêng và cách truy vấn kết quả. Không được xóa khoản khách được hoàn nhỏ hơn ngưỡng đối tác cho phép. |
| Ghi “số dư” trong DB rồi trừ | Chỉ là sổ phụ, không phải chứng cứ thu/hoàn hoặc khả năng ví/escrow. Không triển khai như ví tự cấp phép. |

Khi hoàn nhỏ hơn ngưỡng, giữ nguyên `refundDue`, hiển thị xử lý/đối soát và dùng kênh thay thế được hợp đồng cho phép + khách đồng ý; không ép đổi thành voucher, không tự gộp tiền xuyên đơn như ví. Phải có hạn xử lý và nhân sự phụ trách. Callback/redirect không được coi là hoàn thành nếu thông báo chưa xác thực hoặc kết quả còn pending.

Các trang developer Confirm/Refund/Result codes hiện trả lỗi khi fetch toàn văn; phần này chỉ dùng phần index công khai của chính tài liệu MoMo, không khẳng định đã đọc được toàn văn hay thử merchant LIVE. Thông số merchant-specific là cổng chặn phát hành cần xác minh với đối tác. Không tự suy ra thời hạn giữ, phí, SLA, split settlement hoặc quyền thu hộ. [VBHN 76/VBHN-NHNN ngày 26/05/2026](https://vanban.chinhphu.vn/?pageid=27160&docid=218681) là tài liệu về trung gian thanh toán đã đối chiếu lại metadata; cần đối tác/ngân hàng xác nhận mô hình hợp đồng cụ thể. Giữ các giới hạn đã ghi trong [nghiên cứu dòng tiền](payment-fund-flow-research-2026-11-30.md).

## 3. Khoảng cách của source hiện tại

Đã đọc handoff mở đầu/mục 24, workflow, contact verification, acceptance USER/STAFF, internal role audit và quy tắc AGENTS. Quan sát local HEAD `8140255`, có nhiều diff web/mobile chưa commit; không coi HEAD là bản triển khai.

| Thành phần | Hiện tại | Cần bổ sung |
| --- | --- | --- |
| `ReservationStatus`, `CheckInService.completeCheckInInternal` | Quét một lần chuyển `CONFIRMED→COMPLETED`, ghi doanh thu/commission/biên nhận; `check_ins.reservation_id` unique. | Phiên thuê riêng, START không gọi completion/ledger hiện tại; STOP mới lập settlement cho mode mới. Không xóa guard single-use của vé cũ. |
| `Reservation`, `PublishedListingResponse`, `HoldSlotRequest` | Giá khóa cho khung thuê hữu hạn, durationSlots, policies; chưa có cấu hình metered. | Snapshot metered riêng, amount tối đa và calendar cap; listing trả capabilities để cả 4 bề mặt không tự đoán. |
| `MoMoPaymentGatewayService`/mapper | Khởi tạo thanh toán + kiểm chữ ký IPN; chưa thấy authorize/capture/refund metered adapter đã tích hợp. | Gateway capability registry + prepayment/refund/query adapter và trạng thái rõ. Không đổi toàn cục autoCapture của checkout cũ. |
| `BookingOrchestratorService.createRefundPaymentIfApplicable` | Tạo `PLATFORM_REFUND` trạng thái PENDING, liên hệ original payment. | Việc tạo row không chuyển tiền; phải có outbox/refund worker, kiểm số dư được hoàn còn lại của từng payment. |
| Voucher | Tìm kiếm source/migration hiện có nhãn storefront/promotion/i18n; chưa thấy pricing/redemption/quota voucher server cho booking. | Mô hình coupon, reservation/redeem, sponsor, budget và final evaluation. Không xem `voucherLabel` là voucher thật. |
| `frontend/src/App.tsx` | Web shell và mobile web shell cùng app nhưng cần cả hai layout. | Component dùng DTO chung cho responsive web; không chỉ sửa desktop checkout. |
| `mobile/src/screens/CheckoutScreen.tsx` | Checkout React Native riêng, có nhiều diff mới. | UI native độc lập + API contract khớp; không suy ra từ web. |

Đối chiếu trực tiếp [`CheckInService`](../src/main/java/com/yieldengine/service/CheckInService.java), [`MoMoPaymentGatewayService`](../src/main/java/com/yieldengine/service/MoMoPaymentGatewayService.java) và [`VnPayRefundSettlement`](../src/main/java/com/yieldengine/service/VnPayRefundSettlement.java): hiện lần lượt xử lý check-in/complete một lần, tạo payment MoMo/verify IPN và refund riêng VNPAY. Chúng chưa ghép thành metered session/START/STOP hoặc refund allocation đa nguồn cho luồng này. Kết luận áp dụng source trong worktree, không xác nhận production hay merchant capability.

Mobile package hiện đọc là Expo 58/RN 0.88, khác baseline SDK52 trong báo cáo sẵn có; chỉ ghi nhận source hiện tại, không tuyên bố release/build device đã ổn. Đồng thời giữ quy tắc email thật đã xác thực và không lấy phone/sandbox proof thay thế.

## 4. Trình tự nghiệp vụ

1. Chủ sân bật `METERED` cho các unit/khung được phép; nhập rate, unit làm tròn, tối thiểu, thời lượng tối đa, giờ đóng cửa, grace/no-show/cancel policy và giới hạn nhận khách tiếp theo. Chưa có capability gateway phù hợp thì không bật bán thật.
2. Khách chọn ngày/21:00, unit và giờ kết thúc tối đa/cap; UI hiển thị cả thời gian giữ chỗ tối đa lẫn thời gian tính tiền thực. Không thể bảo đảm một sân trống vô thời hạn với chỉ giờ bắt đầu.
3. Backend quote khả dụng, khóa toàn bộ interval `[scheduledStart,reservedUntil)` cho unit, rate/policy version, gửi giá tối đa và funding requirement. Extra phải có giá/đồng ý riêng, không âm thầm trừ khoản thuê.
4. Áp voucher: server kiểm eligibility/quota/budget và reserve có TTL gắn đơn; đây là ước tính vì số giờ cuối chưa biết. Thu trả trước **chưa trừ voucher dự kiến** để tránh thiếu tiền nếu kết thúc sớm không đủ min-spend. Trả trước có xác thực callback/query, contact proof và consent version lưu backend rồi mới cấp pass READY.
5. Nhân viên/chủ sân có quyền đúng tenant dùng START: inspect pass rồi màn hình xác nhận START; server lock session/unit, kiểm schedule/grace/cap/funding, lưu DB time và actor/device. Phải còn ít nhất thời lượng thuê tối thiểu trước hard end; không cho START đơn đã hết giờ hoặc lấn lịch kế tiếp vì minimum. Chỉ sau commit mới trả ACTIVE. Không tính từ 21:00 nếu khách được nhận sân thật lúc 21:10. MVP mỗi session gắn một unit; đơn nhiều sân cần session/statement phân bổ riêng.
6. ACTIVE: UI chỉ ước tính dựa `serverTime/startedAt`; khôi phục khi app foreground/poll; push cảnh báo sắp cap/sắp hết tiền. Đóng app/mất mạng không tự dừng. Trước gia hạn phải khóa được interval kế tiếp và thu đủ top-up đã xác thực; nếu có đơn sau thì từ chối, không dùng tiền nạp để vượt lịch.
7. STOP: staff chọn rõ STOP, inspect, xem preview rồi xác nhận. Thời điểm kết thúc là DB time lúc server nhận lệnh STOP hợp lệ; khách không tiếp tục bị tính trong thời gian xem hóa đơn/chờ gateway. Server ghi `stopRequestedAt` khi nhận trước khi xử lý async; quote preview không phải thời điểm kết thúc. Request lặp trả cùng stop/statement, không làm lại START.
8. Settlement transaction: ngừng meter, đóng interval phục vụ, chốt billable minutes/gross/discount/net, redeem voucher reservation và allocations; ghi balanced ledger + refund obligation + outbox một lần. Phiên có thể đã hết sử dụng dù tiền còn `SETTLEMENT_PENDING` hoặc refund `DUE`.
9. Refund worker gửi yêu cầu hoàn từng nguồn tiền gốc, query/reconcile khi timeout; chỉ `VERIFIED` sau kết quả gateway phù hợp. Refund không tạo từ scan độc lập, ảnh chuyển tiền hoặc cờ client. Khách có lịch sử và thông báo đến khi kết thúc đối soát.
10. Nếu STOP thiếu bằng chứng hoặc tranh chấp: giữ statement tạm ở REVIEW_REQUIRED, thông báo cả khách/venue, không payout khoản disputed. Điều chỉnh phải có reason, evidence, actor và nếu cần duyệt đôi; không sửa trực tiếp `started_at`/payment cũ.

## 5. Hai state machine, không một boolean “đã xong”

Service lifecycle: `AWAITING_PREPAYMENT → READY → ACTIVE → STOPPED → SETTLED`, cộng `CANCELLED`, `NO_SHOW`, `REVIEW_REQUIRED`. Booking cũ vẫn giữ enums như hiện tại; session mode mới mapping bằng adapter/read model. `STOPPED` chặn tính tiếp ngay cả khi tiền đang xử lý.

Money lifecycle độc lập: `NOT_FUNDED → PENDING → VERIFIED` cho từng lần thu; settlement `PENDING/POSTED/REVIEW_REQUIRED`; refund `DUE/PROCESSING/VERIFIED/FAILED`. Authorization không gộp vào captured amount. API UI có phase tổng hợp `AWAITING_PREPAYMENT/READY/ACTIVE/SETTLEMENT_PENDING/COMPLETED/REVIEW_REQUIRED` với funding/refund fields riêng.

Không dùng “quét đầu/quét cuối bất kỳ” làm toggle. Mỗi QR ticket có `purpose=METERED_START` hoặc `METERED_STOP`, session/tenant/customer binding, `jti`, expiry, signature. START bị consume không thể thành STOP do retry; STOP token cấp/rotate sau START, retry cùng key trả statement gốc. Nếu muốn giữ cùng hình thức UX, khách mở cùng thẻ vé nhưng payload server thay theo phase. Không dùng QR payment làm pass. PIN dự phòng có purpose/TTL, rate limit và quyền tương đương, không bypass xác minh.

## 6. Công thức, tiền và hoa hồng

Với snapshot đề xuất 1 phút:

```text
elapsedSeconds = stopAt_server - startAt_server
billableSeconds = max(minimumSeconds, ceil(elapsedSeconds / 60) * 60)
grossRental = HALF_UP(hourlyRateVnd * billableSeconds / 3600)
discount = min(eligibleGross, computedDiscount, maximumDiscount)
netRental = grossRental - discount
appliedPrepayment = min(verifiedPrepayment, netRental)
additionalDue = max(0, netRental - verifiedPrepayment)
refundDue = max(0, verifiedPrepayment - netRental)
```

Làm tròn ở ranh giới đã công bố, dùng `BigDecimal`/integer minor unit, không binary float. Với 3 giờ 1 giây đơn giá 100k thì nếu policy phút được đồng ý, tính 181 phút =301.667đ; 90 phút =150.000đ. Không lấy rate hiện tại sau khi tenant đổi giá. Phần vượt cap không tính âm thầm: auto-stop tại hard end đã công bố và vào xử lý vận hành nếu khách vẫn chiếm sân; tranh chấp/thiệt hại không tự debit thêm.

Không tái sử dụng `locked_price=400k` làm commission basis của phiên 3h. Bổ sung **`meteredGrossRentalSnapshot=300k` lúc STOP và frozen commissionPct** dành riêng mode mới. Với voucher venue tài trợ 50k và commission10% trên gross rental: gross300k, khách250k, commission30k, payable venue220k. Với voucher nền tảng tài trợ: khách250k + subsidy50k =gross300k, commission30k, venue270k; platform có expense50k. Đây là đề xuất tiếp nối nguyên tắc commission trước giảm giá, cần công bố hợp đồng; không sửa fallback legacy.

Khoản trả trước chưa dùng là nghĩa vụ khách hàng, không doanh thu/khả dụng payout. Ledger đề xuất:

- Thu P: DR gateway clearing / CR customer advance liability.
- STOP (venue voucher): DR advance 250k; CR venue payable220k + commission30k; advance còn150k → refund payable.
- STOP (platform voucher): DR advance250k + DR marketing subsidy50k; CR venue payable270k + commission30k; advance còn150k → refund payable.
- Hoàn đã xác minh: DR refund payable / CR gateway clearing. Transaction fee/tax/extra phân bổ riêng theo snapshot được duyệt, không giấu trong ví dụ.

Tiền quầy vẫn phải có biên nhận đúng số, staff/tenant; prepayment không cộng tiền pending. Refund allocations không vượt `captured_i − verifiedRefund_i − inFlightRefund_i`; đồng thời tổng nghĩa vụ phải khớp. Nếu một đơn có top-up nhiều lần, lưu allocations theo nguồn gốc; chặn hai worker dùng chung phần có thể hoàn. Payout chỉ đủ điều kiện sau actual stop/service end và hold/dispute policy hợp đồng, loại tiền hoàn và tiền giữ.

## 7. Voucher có thể hoạt động thật

`coupon_definitions`: code normalized/case insensitive, kind FIXED/PERCENT, value, cap/minSpend, validity timezone, tenant/group/sport/channel, customer restrictions, total/perUser quota, sponsor và version. `coupon_reservations`: owner+booking, reserved_budget, expires, state. `coupon_redemptions`: unique booking/coupon, gross eligible, final discount/sponsor/campaign snapshot; counter/budget cập nhật trong transaction cùng settlement, không COUNT rồi INSERT rời.

MVP một voucher/đơn, chỉ tiền thuê, không áp cọc riêng, thuế, extra, commission fee hoặc khoản hoàn. “Được giữ mã” không có nghĩa discount final đã chắc chắn: nếu chỉ chơi1h=100k không đạt min200k thì mã50k không áp; UI phải nói trước. Voucher đã reserve hợp lệ được snapshot và giữ quyền tới hạn kết thúc phiên được phép; không bị mất chỉ vì campaign hết hạn trong lúc đang chơi. Thay lịch/gia hạn phải revalidate với điều kiện rõ. Nếu hết TTL trước xác nhận booking, giải phóng; đã ACTIVE không tự expire coupon reservation bằng worker hold cũ. Hủy/no-show giải phóng usage theo policy; partial refund/correction điều chỉnh sponsor/budget tương ứng, không cho double redeem.

Frontend nhập/sửa/xóa cần clear kết quả cũ, dùng request epoch để response cũ không đè code mới. INVALID/EXPIRED/INELIGIBLE khác nhau, có error server; “Áp dụng” disabled khi loading; checkout lại quote nếu voucher/policy/booking thay đổi. Không lưu logic xác thực code hoặc số tiền trừ thật trong JS/React Native.

## 8. API/data thay đổi dự kiến

Các endpoint sau là **đề xuất**, chưa tồn tại: `/api/v1/metered-rentals/quotes`, `/holds`, `/{id}`, `/{id}/funding-attempts`, `/{id}/voucher` (apply/remove), `/{id}/pass?purpose=...`, `/api/v1/ops/metered-rentals/inspect`, `/{id}/start`, `/{id}/stop`, `/{id}/extend`, `/{id}/statement`. Admin/lessor policy endpoints riêng. Không gọi từ preview như thể đã có.

Mutations yêu cầu auth owner hoặc đúng tenant STAFF/MANAGER, Idempotency-Key+hash payload, expectedVersion. START/STOP không nhận số tiền hoặc timestamp client làm nguồn sự thật. `/stop` nhận token+expectedVersion, ghi stop intent server-side rồi trả statement/processing; retry cùng key đọc kết quả. Query no-store có `serverTime`, `revision`, `requestId`, phase, funding/refund state và monetary breakdown, để UI dùng cùng semantics trên web/mobile.

Các bảng additive: `metered_rental_policies`, `rental_sessions` (unique reservation, timestamps, unit, snapshot, version), `rental_session_events` (immutable), `rental_statements` (unique session+revision), `prepayment_allocations`, `refund_allocations`, `coupon_*`, `outbox`. Lock order tenant/unit → reservation/session → funding → voucher/budget; enforce unique active occupancy và overlap unit. Không dùng DB transaction kéo dài qua HTTP gateway: reserve/outbox commit → call → persist result/reconcile.

Bảo mật: session/customer/tenant/purpose binding, QR exp và replay guard; inspect không mutate; chỉ STOP mới kết thúc; generic mismatch không tiết lộ PII. Không nhúng email/SĐT rõ trong QR. Audit actor, UTC DB time, device, reason; permissions kiểm server, không tin role flag client.

## 9. Tình huống phải xử lý trước LIVE

| Tình huống | Quyết định đề xuất |
| --- | --- |
| Đặt21h, đến21:10 | Bắt đầu khi staff nhận thật, vẫn giữ cap lịch cũ; không tự kéo end đè khách sau. |
| Không đến | Không tạo meter hoặc ghi 3h sử dụng giả. Phí no-show nếu có phải policy riêng đã đồng ý, tiền còn lại hoàn theo đó. |
| Quên quét ra | Notify trước cap; auto-stop cap theo consent, gắn lý do; request correction/dispute, không tính vô hạn. |
| Client/staff mất mạng | Không start offline như đã thành công; STOP server nhận được thì dừng ngay dù gateway lỗi. Nếu toàn bộ backend outage, manual evidence vào review, không tin timestamp client tự khai. |
| App đóng/background | Không dừng meter; sync lại server khi mở. |
| Staff scan liên tiếp/2 thiết bị | Một START/STOP logical event; key lặp replay, payload khác409; cùng statement/hash. |
| Sân/bên thuê sai tenant | Reject, không consume ticket hoặc ghi tiền. |
| Sắp hết cap/tiền | Cảnh báo; extension chỉ sau lock availability và funding verified, không tự debit vượt budget. |
| Gateway callback muộn/lặp | Dedup provider transaction; hết hold phải recheck availability, không cấp sân trùng; thu ngoài điều kiện vào refund/review. |
| Refund timeout/fail | Không gửi order mới mù; query ID cũ; giữ PROCESSING/FAILED, retry có backoff và alert. |
| Mã giảm giá quota cuối | Lock budget/counter; một winner; bên còn lại re-quote trước thu, không âm tiền campaign. |
| User rời sân nhưng staff quên STOP | Có nút yêu cầu kết thúc gửi server ghi dấu và notification; không tự quyết số phút/hoàn tiền; xử lý evidence/correction với SLA. |
| Sự cố/mưa/chủ sân hủy | Policy adjustment/review, hoàn phần hợp lệ và audit; không kết luận mất toàn bộ trả trước. |

## 10. UI, thử nghiệm và các cổng phát hành

Hợp đồng UI và scope giao Antigravity: [contracts/metered-rental/README.md](../contracts/metered-rental/README.md). Web desktop/mobile dùng responsive component; React Native là component riêng dùng cùng semantic DTO. Có customer, staff inspect/confirm START/STOP và lessor setup. Preview phải có banner chưa kết nối thanh toán và QR giả dạng placeholder không quét được. Chỉ bật bằng dev entry hoặc native `__DEV__` flag; không thay checkout cố định hoặc giả vờ tiền thật đã thu.

Kiểm thử theo giai đoạn:

1. **Research acceptance:** số học 3h/90phút/lẻ phút, min-spend, cap discount, trả trước thiếu, số hoàn dưới ngưỡng, qua nửa đêm, invariant tiền. Script minh họa chỉ chứng minh policy toán học, không chứng minh backend.
2. **Backend sandbox/DB tạm:** concurrency START/STOP/extension/last coupon, idempotency replays, failed/out-of-order callbacks, refund timeout/query/double refund, wrong tenant/auth, hold expiry, sparse legacy snapshots, no-show, daily turnover và conservation ledger. Cần ít nhất một sandbox gateway E2E được xác minh, không callback giả lên public.
3. **UI độc lập:** Codex đọc source Antigravity, chạy web build/mobile typecheck, mở preview và thử voucher/error/refund/start-stop trên desktop1440 và mobile360/390; console/overflow/screenshots. Native bundle iOS/Android chưa đủ camera runtime, device payment deep-link, accessibility hoặc store compliance.
4. **Pilot có điều kiện:** merchant LIVE/capabilities và mô hình thu hộ/settlement ký xác nhận; policy rounding/cap/cancel/refund fees & SLA/version consent; credentials OTP thật; migrations/index backfill additive, feature flag off, reconciliation/metrics/alerts, rollback không mất running session. Canary một tenant sau nghiệm thu thực địa rồi mở dần.

Các quyết định còn cần chốt trước LIVE: đơn vị làm tròn/minimum, thời lượng cap mặc định và có giữ tối đa cả4h không; fee no-show/cancellation/reservation tối thiểu để chủ sân không mất doanh thu vì khách dừng sớm; ai tài trợ voucher và commission basis; PSP hợp đồng/partial-refund/minimum/SLA/phí; xử lý offline/manual adjustment; bồi thường trùng lịch và hoàn dưới ngưỡng. Trong nghiên cứu dùng mặc định minh bạch ở mục1 để tạo bản xem trước, không coi là chủ dự án đã duyệt các điều khoản tiền thật.

Dịch vụ thuê sân là dịch vụ vật lý sử dụng ngoài app. Apple guideline 3.1.3(e) hướng dẫn dùng phương thức ngoài IAP cho hàng hóa/dịch vụ tiêu thụ ngoài app; Google Play Payments policy liệt kê dịch vụ vật lý như vận chuyển, vé máy bay, gym và giao đồ ăn. Thiết kế giữ PSP phù hợp, không thêm Apple IAP/Google Play Billing cho tiền thuê sân. Nếu sau này bán tính năng số/subscription, phải phân loại và áp policy riêng; rà policy lại trước submission. [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [Google Play Payments](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en), [Google Play policy explainer](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en).

## 11. Kết quả nghiên cứu, UI và kiểm chứng — 01/12/2026

### Phạm vi đã làm

- Antigravity đọc hai preview và đưa patch cho READY → START = 0, giữ STOP theo mốc server fixture, xóa highlight preset sai, khôi phục funding fixture sau CLEAR. Antigravity review cuối chấp nhận UI, không có blocker; Codex tích hợp đề xuất và sửa thêm hai lỗi shared component mà review tìm thấy. Evidence: [patch đề xuất](assets/metered-rental-2026-12-01/antigravity-final-ui-patch.json), [review cuối](assets/metered-rental-2026-12-01/antigravity-review-final.json).
- Web desktop/mobile dùng responsive React preview `/metered-rental-preview.html` trong Vite DEV; React Native có screen riêng chỉ bật bằng `__DEV__ && EXPO_PUBLIC_METERED_RENTAL_PREVIEW=1`. Cả hai hiển thị placeholder QR không quét, banner rõ preview và không gọi payment API.
- Ví dụ: 100.000đ/giờ × 3h = 300.000đ trước voucher; ARENA50 giảm 50.000đ khi đạt min-spend 200.000đ; còn 250.000đ; 400.000đ đã thu trước → 150.000đ **Chờ hoàn**. Với 3h30: gross 350.000đ; voucher 50.000đ; net 300.000đ; refund 100.000đ. Hoàn nhỏ hơn min-spend nên voucher không được áp dụng ở STOP 1 phút (1.667đ).
- `scripts/qa/metered-rental-acceptance.py`: 13 ca số học PASS, money-conservation, phút tối thiểu/lẻ, voucher, shortfall, 3h30 và qua nửa đêm. Đây là phép tính policy, không kiểm thử service/gateway.
- Web `npm run build` PASS; mobile `npm run typecheck` PASS; `EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_METERED_RENTAL_PREVIEW=1 npx expo export --dev --platform ios --platform android --output-dir /tmp/arena-metered-preview-dev-final` PASS. Expo export chỉ chứng minh Metro bundle cho iOS/Android, không phải app cài trên thiết bị, camera, deep-link, payment hay store acceptance.
- Chrome headless cô lập: desktop 1440px và mobile web 390/360px; **41 checks PASS**. Ba role không tràn ngang; controls và statement values trong viewport; offline khóa lệnh; START xác nhận tại 21:00/elapsed0; scan lặp không đổi phase; STOP 3h30 qua nửa đêm đúng số; voucher remove/min-spend status đúng; pending cap không thành verified; voucher response cũ không đè kết quả cuối; refund không bị báo đã hoàn; không exception hay request `/api/`. Evidence: [browser results](assets/metered-rental-2026-12-01/final-ui/browser-results.json), [13 screenshots](assets/metered-rental-2026-12-01/final-ui/).
- Review Antigravity cuối là static/read-only, không build/device test. Codex chạy build/typecheck/browser checks độc lập. iOS Simulator không dùng được trên máy này vì không tìm thấy `simctl`; Android SDK/emulator cũng không có. Vì vậy chưa có test camera/vật lý. Expo bundle test không tương đương hai lần chạy ứng dụng trên máy iOS và Android thật.

### Phân tích triển khai thật

Source hiện có booking/check-in QR một lần, MoMo QR/IPN và refund/accounting một số luồng khác, nhưng không tìm thấy metered session, START/STOP endpoint, voucher reservation/redemption server hoặc MoMo refund adapter cho mô hình này. VNPAY có refund path hiện hữu khác. Vì vậy preview chưa được nối checkout hay cung cấp cho khách thật. Dùng API/table design ở mục 8: policy/quote + interval hold → prepayment được PSP xác nhận thật → QR pass purpose-bound START/STOP → immutable statement + ledger → coupon reserve/redeem atomically → refund outbox/query/reconcile. Migrations additive, feature flag off, không thay flow đặt theo ca hoặc commission legacy fallback; test DB riêng/sandbox, không callback giả lên production.

MoMo hướng dẫn xe buýt hiện mô tả quét lúc lên để ghi nhận điểm và tạm giữ tiền, quét xuống để tính theo chặng, hoàn chênh theo điều kiện; quên quét xuống có thể tính đến cuối tuyến. Điều này xác nhận pattern trải nghiệm, không cấp quyền merchant/capability tương tự cho ArenaPulse. MoMo developer search index ghi nhận API hoàn một phần, nhưng Refund/Confirm/result-code pages không tải toàn văn được trong lần rà này; phải xác nhận payment method/merchant, min refund, thời hạn auth, partial capture, query, phí, SLA và idempotency với PSP bằng tài liệu hợp đồng. [MoMo bus guide](https://momo.vn/tin-tuc/thong-bao/huong-dan-thanh-toan-xe-buyt-ha-noi-bang-momo-8985), [Refund API](https://developers.momo.vn/v3/docs/payment/api/payment-api/refund/), [Confirm API](https://developers.momo.vn/v3/docs/payment/api/payment-api/confirm/), [Query API](https://developers.momo.vn/v3/docs/payment/api/payment-api/query/). Không coi số dư trong DB là tiền, capture/QR là thu hộ được phép, hoặc `refundDue` là refund đã về. Mô hình thu hộ/quyền giữ cần chốt với PSP/ngân hàng và tư vấn theo hồ sơ; [VBHN 76/VBHN-NHNN](https://vanban.chinhphu.vn/?docid=218681&pageid=27160) là nguồn pháp quy cần đọc cùng hợp đồng, không phải kết luận pháp lý riêng cho ArenaPulse.

### Quyết định còn mở trước khi mở bán

Chủ sản phẩm duyệt: phút/15 phút/30 phút và minimum; cap và grace; cancel/no-show/early STOP; voucher sponsor/min-spend/quota; commission basis; phí/thuế; refund minimum/time/SLA và kênh thay thế. PSP/finance chốt: bên nhận tiền, quyền thu hộ/giữ, hoàn từng payment source, refund timeout/failure, reconciliation, dispute/payout hold. Backend cần concurrency + idempotency START/STOP, interval locks, coupon budget atomicity, refund allocation/outbox, audit and correction flow. UX/runtime cần camera permission, QR brightness, app background/restore, network outage, localization, accessibility, real device and sandbox testing. Chưa có một trong các điều này đồng nghĩa chưa bật production metered cho tenant.

Task đã hoàn tất ở phạm vi **nghiên cứu + preview UI + review độc lập**. Chưa triển khai backend metered/voucher, PSP refunds, QR thật hoặc production deploy; không nói toàn bộ business feature đã chạy thật.
