# Saga thanh toán: triển khai và kiểm thử lỗi

Ngày 07/12/2026, giờ Việt Nam. Đây là **source local chưa deploy**. UUID v7 đã được triển khai ở đợt trước; V65 bổ sung saga, command và receipt dùng UUID v7. `orderCode` của payOS tiếp tục dùng sequence số. Không sửa ID cũ hoặc giả lập callback lên production; không thực hiện thu/hoàn/chi tiền thật.

## Kết quả và phạm vi

Saga áp dụng cho attempt mới khi `pricing.payment-saga.enabled=true` (biến môi trường Spring tương ứng `PRICING_PAYMENT_SAGA_ENABLED=true`). Mặc định **false**. Attempt đã enroll tiếp tục dùng inbox/worker của saga kể cả khi tắt enrollment; cần cấu hình payOS hợp lệ để worker gọi cổng. Attempt cũ tiếp tục handler cũ, không tự backfill vào saga.

Backend lưu tiến độ trong PostgreSQL; không cần Kafka hoặc tiến trình giữ trạng thái trong RAM. Web đã tích hợp nội dung/trạng thái do Antigravity cung cấp, Codex tích hợp và kiểm thử dưới scope đã đăng ký. Antigravity cung cấp code/copy inline, không chạy lệnh hoặc build trong phiên headless. Native mobile chưa có notice saga riêng; mọi client vẫn chịu các guard phía server.

Kết quả cuối: 3 lượt backend độc lập liên tiếp × 141 test = 423 PASS, phép dừng thật JVM và phục hồi DB PASS, production Web build PASS, Chromium Web 50/50. Hash/source details nằm trong [evidence tổng hợp](assets/payment-saga-2026-12-07/final-validation.json). Không suy ra khả năng chịu tải hoặc tính đúng đắn của hệ thống ngân hàng thật từ số test này.

## Ranh giới giao dịch

```mermaid
flowchart LR
  H["Giữ đủ unit và mọi slot; commit"] --> C["Lưu attempt + CREATE_LINK; commit"]
  C --> B["Gọi payOS ngoài transaction"]
  B --> I["Xác thực chữ ký; inbox commit riêng"]
  I --> R["Kiểm tra binding; receipt + tiền chưa phân bổ commit"]
  R --> F["Khóa reservation; chốt mọi slot cùng transaction"]
  F --> A["Phân bổ tiền; xác nhận; outbox"]
  F --> X["Rollback chốt sân; tạo nghĩa vụ hoàn có nguồn receipt"]
  X --> Q["Kế toán chuyển khoản; ghi chứng từ hoàn"]
```

- `PaymentInboxService`: tiếp nhận dữ liệu đã được adapter xác thực trong transaction `REQUIRES_NEW`; unique channel/reference và digest của các trường tài chính. Callback và lookup có optional fields khác nhau vẫn dedupe cùng một giao dịch.
- `PaymentReceiptTransactions.verify`: khóa reservation hoặc tenant debt; kiểm tra channel/link/account/VND/bank time; tạo receipt bất biến và journal debit `GATEWAY_CLEARING`, credit `CUSTOMER_UNALLOCATED_FUNDS`. Amount sai hoặc transfer bổ sung vẫn được giữ đúng số tiền thực khi có đủ bằng chứng binding.
- `finalizeReceipt`: transaction riêng; yêu cầu contact proof hiện hành; unit lock đúng owner/tenant/khoảng giờ; số slot liên tiếp đúng duration và mỗi cập nhật held→confirmed phải đúng một dòng. Bất kỳ lỗi giữa các slot đều rollback toàn bộ.
- Allocation debit tiền chưa phân bổ, không debit tiền ở gateway lần nữa. Nếu không thể giao sân, compensation tạo nghĩa vụ `PLATFORM_REFUND` theo receipt, chuyển liability sang `CUSTOMER_REFUND_PAYABLE`. Không đánh dấu đã hoàn chỉ vì tạo nghĩa vụ.
- `PaymentSagaWorker`: command bền vững, `SKIP LOCKED`, lease 45 giây với token; kết quả local chỉ ghi khi token còn hợp lệ. Retry backoff 2–256 giây, tối đa 8 lần rồi review; Kế toán/Admin có thể yêu cầu thử lại có audit note. Bank HTTP chạy ngoài DB transaction.
- Sweeper chừa tối đa 2 phút cho receipt mới, hợp lệ, còn chưa phân bổ và bank time trước hạn hold. Hết khoảng đó, quy tắc expiry/regrant/refund vẫn áp dụng; không giữ sân vô hạn.
- Reconciliation chạy với order chưa ngã ngũ; không xếp thêm lookup khi cùng order còn command lookup đang chờ/chạy. Lookup hoàn tất cập nhật thời điểm xử lý để batch đầu không chiếm lượt mãi. Số tiền đã thu nhưng thiếu/không khớp danh sách giao dịch đưa vào review, không suy diễn thành chưa thu.
- Hủy link cần lookup có chữ ký xác nhận `CANCELLED/EXPIRED` và `amountPaid=0`; receipt/inbox chưa xử lý chặn đóng attempt thành unpaid. Hủy link không tự động hủy reservation. Chuyển trễ vào link cũ vẫn được đối chiếu, giữ tiền và xử lý nghĩa vụ hoàn khi không thể phân bổ.
- Outbox occupancy/email có fencing token khi ghi kết quả. Email vẫn có thể được gửi lại nếu SMTP nhận thư nhưng tiến trình chết trước lúc ACK DB; không tuyên bố exactly-once cho hệ thống ngoài.

## API và trạng thái

`GET /api/v1/payments/saga/{reservationId}` và trường `saga` bổ sung trong payment-status chỉ dành cho chủ booking, trả `Cache-Control: no-store`. GET không gọi ngân hàng. Response tách `receivedAmount`, `allocatedAmount`, `refundDue`, `refundedAmount`, `paidAt`, `confirmedAt`, `nextCheckAt`, `allowedActions`; số tiền cọc không được diễn giải thành đã trả đủ giá thuê.

| API | Tác dụng |
| --- | --- |
| `POST /api/v1/payments/saga/{reservationId}/recheck` | Chủ đơn xếp lookup; dedupe theo bucket 30 giây |
| `POST /api/v1/payments/saga/{reservationId}/cancel` | Chủ đơn yêu cầu hủy link của hold; chờ bằng chứng từ cổng |
| `POST /api/v1/finance/payment-sagas/{sagaId}/retry` | ADMIN/ACCOUNTANT xếp lại command FAILED với `note` bắt buộc |
| API refund receipt hiện có | Ghi chuyển khoản đã thực hiện với bank reference/chứng từ; khóa tổng còn phải hoàn để chống chi trùng |

Các trạng thái: `LINK_CREATING`, `AWAITING_PAYMENT`, `PAYMENT_UNKNOWN`, `CANCEL_REQUESTED`, `CANCELLED_UNPAID`, `EXPIRED_UNPAID`, `PAID_FINALIZING`, `BOOKING_CONFIRMED`, `REFUND_PENDING`, `REFUNDED`, `MANUAL_REVIEW`.

Web ẩn lựa chọn trả lại/chuyển phương thức khi chưa ngã ngũ; trạng thái unknown và đang chốt tiền không hiển thị QR thu mới. Balance saga vẫn hiển thị notice khi backend đã ẩn `balancePayment`. Refresh lỗi giữ trạng thái trước đó. Nội dung không lộ raw `reason`; trạng thái mới chưa nhận biết cũng chặn lời mời trả lại. Vé nhận sân chỉ đi theo trạng thái xác nhận và contact proof phía server hiện có.

## Ma trận trường hợp đã kiểm chứng

Tên dưới đây là method trong `PaymentSagaIntegrationTest` trừ khi ghi rõ. Các repetition chạy lại trong mỗi lượt full suite; không tính mỗi request đồng thời thành một test độc lập.

| Tình huống | Kết quả bắt buộc / bằng chứng test |
| --- | --- |
| 8 callback đến cùng lúc, lặp 5 lần | Một receipt, một allocation; `eightSimultaneousDeliveriesAllocateExactlyOnce` |
| Callback trùng vs replay đổi amount | Trùng trả kết quả cũ; đổi dữ liệu 409, không đổi tiền; `changedReferenceReplayAndForgedSignatureCannotChangeMoney` |
| Chữ ký giả, unsigned success | Không xác nhận/ghi receipt; test trên và legacy `tamperedSignatureAndUnsignedSuccessCannotConfirmPayment` |
| Thiếu unit lock, lặp 3 lần | Không phát vé; receipt còn; nghĩa vụ hoàn; `missingCourtLockCannotConfirmAnAlreadyPaidRental` |
| Thiếu held counter, lặp 3 lần | Rollback allocation, lock vẫn HOLD; `aMissingHeldCounterRollsBackAllocationBeforeRefunding` |
| Lỗi slot giữa trong 3 slot, lặp 3 lần | Không slot nào confirmed một phần; `aFailureInTheMiddleOfThreeSlotsCannotPartiallyConfirm` |
| Finalizer ném lỗi sau receipt commit, lặp 3 lần | Giữ tiền chưa phân bổ; retry chốt đúng một lần; `finalizerFailureCannotRollBackDurableReceiptAndCanResume` |
| Dừng hẳn JVM tại finalizer rồi khởi động JVM mới trên cùng DB | Inbox/receipt/journal còn; RUNNING lease được reclaim; một BOOKING lock và hai journal; factory `processRestart`, runner `--crash-check` |
| Worker saga/outbox cũ trở lại sau khi lease đổi | Token cũ không ACK được command; test `expiredWorkerCannotAcknowledgeACommandOwnedByAnotherWorker`, `expiredOutboxLeaseCannotAcknowledgeTheReclaimedEvent` |
| Bank create đã thành công nhưng mất response | `PAYMENT_UNKNOWN`, recover GET dùng cùng order, chỉ một create POST; `missingCreateReplyAndRestartReuseTheOriginalNumericOrder` |
| Callback đến trước create response | Callback có thể xác nhận; create trả muộn không ghi đè thành awaiting; `callbackBeforeTheCreateResponseCannotBeOverwrittenByTheLateCreateWorker` |
| Mất webhook nhưng lookup có transfer | Tạo receipt/allocate; callback đến sau không debit lại; `lookupRecoversAReceivedTransferWhenNoWebhookWasDelivered` |
| Lookup báo đã thu nhưng array giao dịch trống | Review, không tạo receipt không đủ bằng chứng, không mời thu lại; `paidLookupWithoutTransactionsRequiresReviewAndCannotOfferANewCharge` |
| Lookup có chữ ký nhưng ID link khác | Không đóng attempt hiện tại thành unpaid; `aSignedLookupForAnotherLinkCannotCloseTheCurrentAttempt` |
| Amount thiếu/sai | Receipt giữ đúng số thực nhận; refund obligation; chặn attempt thay thế; `wrongAmountIsRetainedAndCannotCreateAnotherChargeAttempt` |
| Transfer thứ hai sau giao dịch đủ | Booking đầu còn confirmed; receipt/hoàn riêng cho tiền thừa; `anAdditionalTransferCreatesItsOwnRefundWithoutCancellingTheBooking` |
| Sai tài khoản nhận | Quarantine; không giả receipt đã xác minh; `wrongAccountIsQuarantinedWithoutPretendingMoneyWasCollected` |
| Amount bằng 0/âm dù payload có chữ ký | HTTP 400 trước khi ghi inbox/receipt/journal; `signedZeroOrNegativeTransferAmountIsRejectedBeforeTheInboxOrLedger` |
| Bank time ký hợp lệ quá xa tương lai hoặc trước khi tạo link | Review, không receipt; `signedButImplausibleBankTimestampCannotCreateAReceipt` |
| Sai currency/channel/link/bank time | Legacy parameterized `mismatchedSignedBankDataIsQueuedWithoutCrediting` và channel tests; saga kiểm tra lại binding trong verify |
| Receipt bị sửa amount/identity hoặc xóa | DB trigger từ chối; `receiptAmountAndIdentityCannotBeEditedOrDeleted` |
| Contact proof mất trước finalization | Receipt còn, chưa có ticket/confirmation; `lossOfContactProofRetainsReceiptAndNeverIssuesATicket` |
| Callback đồng thời sweeper, lặp 5 lần | Allocation hoặc nghĩa vụ hoàn có nguồn tiền; không âm counter/overbook; `sweeperAndCallbackRaceNeverLoseMoneyOrOverbook` |
| Receipt mới hợp lệ trước hạn hold | Sweeper chừa cơ hội finalizer; `recentlyVerifiedFundsTemporarilyProtectTheHoldFromExpiry` |
| Callback trễ, sân đã giao người khác | Không lấy lại court; giữ booking người khác; nghĩa vụ hoàn; `latePaymentAfterReleaseCannotTakeAnotherRentersCourt` |
| Bank time sau expiry | Có receipt và nghĩa vụ hoàn có chứng cứ; `signedPaymentAfterRemoteExpiryCreatesAnEvidencedRefundObligation` |
| Hủy khi link đang mở | Chỉ queued; direct release bị chặn; `cancellationOfAnOpenAttemptIsQueuedAndDirectReleaseIsBlocked` |
| Cổng xác nhận hủy không thu; gọi hủy lại | Idempotent; sau đó mới hủy giữ chỗ; transfer muộn vẫn refund; `remoteCancellationIsReconciledBeforeReleasingTheHold` |
| Balance hết hạn, cổng xác nhận không thu | Cho thay attempt; nếu inbox đã commit chưa xử lý thì chặn; `expiredUnpaidBalanceCanBeReplacedButAnUnprocessedInboxPreventsReplacement` |
| 8 lỗi finalizer liên tiếp | Dừng tự retry; USER không reset được; ACCOUNTANT reset có audit rồi chốt; `eightFailuresStopAutomaticRetryAndOnlyFinanceCanResumeTheCommand` |
| Chủ khác đọc status / refresh GET | 403; GET hợp lệ no-store và không HTTP ngân hàng; `statusEnforcesOwnerAndGetDoesNotCallTheBank` |
| Hai Kế toán ghi cùng chứng từ đồng thời, lặp 3 lần | Một refund receipt/journal, đúng outstanding; `twoFinanceWritersCannotRefundTheSameMoneyTwice` |
| Cọc rồi thu balance | Sân giữ confirmed, gateway debit đúng tổng giá thuê; `balanceCollectionRetainsConfirmedCourtAndDoesNotDebitCashTwice` |
| Commission debt, callback lặp | Một receipt, giảm nợ đúng một lần; `debtCollectionUsesDurableReceiptAndRemainsIdempotent` |
| Refund từng phần, vượt dư nợ, retry đổi payload, thiếu chứng từ | 8 test `CustomerRefundIntegrationTest`; giữ hành vi nghĩa vụ legacy và saga |
| Cancellation/complaint/refund cùng booking | 12 test complaint và legacy payOS lifecycle: không tạo hai nghĩa vụ cho cùng tiền |
| Full prepay, tenant provider policy, phone proof, disabled credentials | Legacy payOS tests: fail closed trước HTTP, không fallback gateway cũ |
| Callback body duplicate JSON key/oversize/UTF-8 lỗi, method GET/route cũ | Legacy payOS tests: reject trước ảnh hưởng tiền |
| Hold nhiều giờ / METERED / workflow policy / outbox | Các suite hồi quy được chọn; không bật METERED trên production |
| UUID generation và persistence | `UuidV7PersistenceIntegrationTest`; chi tiết rộng hơn ở báo cáo UUID v7 đợt trước |
| Web VI/EN, desktop 1440/mobile web 390, 12 state kể cả unknown | Browser fixture dùng component thật; không overflow, live region, không lộ reason, refresh hoạt động |
| Balance notice khi `balancePayment=null` | Browser fixture dùng `CustomerBalancePayment` thật; vẫn thấy unknown, không có nút trả mới |

## Những lỗi hoặc khoảng trống được sửa

Các phát hiện là từ source và fault injection local, không phải kết luận đã xảy ra trên production:

1. Confirmation bỏ qua lock thiếu/kết quả update slot; đã bắt buộc lock đầy đủ và mọi slot update đúng số dòng, rollback khi sai.
2. Business apply rollback kéo theo receipt; tách inbox, money receipt, allocation và compensation thành các commit riêng.
3. Create timeout có thể kẹt nếu không có request tiếp; command lưu DB và reconciliation tiếp tục sau restart, dùng cùng order.
4. Late create response có thể ghi đè saga đã confirmed; hạn chế cập nhật awaiting vào các state khởi tạo.
5. Gateway debit có thể bị ghi hai lần khi thêm bước receipt; allocation dùng account tiền chưa phân bổ và khóa idempotency riêng.
6. Callback và lookup khác optional payload fields gây xung đột dedupe; chuẩn hóa digest theo sự kiện tài chính.
7. Tiền thật nhưng không giao sân chưa đi vào obligation/refund queue đúng nguồn; mở rộng nghĩa vụ theo collection receipt và giữ guard chứng từ hiện có.
8. Nghĩa vụ legacy có cách tính partial/refunded khác saga; đã sửa regression phát hiện ở iteration-03, giữ cả hai đường được test.
9. Worker hết lease có thể ghi outcome của lease mới; thêm token fence cho saga và outbox ACK/failure.
10. Sweeper không chừa khoảng cho receipt đã commit; thêm grace hữu hạn và race test.
11. Lookup aggregate đã thu nhưng transaction detail thiếu có thể bị coi là awaiting; chuyển review và giữ unknown-money khỏi luồng thu lại.
12. Lookup signed nhưng sai link ID có thể được dùng để kết luận unpaid; kiểm tra ID binding tại adapter.
13. Balance attempt đã xác nhận expired/unpaid nhưng saga cũ vẫn active có thể chặn thay link; cập nhật terminal đồng thời và chặn thay khi inbox còn chờ.
14. Web balance notice biến mất khi backend ẩn `balancePayment`; giữ notice theo saga và chặn tạo thu lại.
15. Hủy link và hủy reservation dễ bị nhập nhằng; thêm state/copy riêng, không release khi hủy chưa xác thực.
16. Nội dung Web cho balance đang phân bổ và link balance hết hạn từng gọi nhầm trạng thái sân; đã tách copy theo purpose/confirmedAt và kiểm tra browser.
17. Command hết retry có thể chỉ hiện MANUAL_REVIEW ở saga mà inbox chưa vào queue Kế toán; chuyển inbox còn RECEIVED sang REVIEW_REQUIRED khi hết retry và kiểm chứng queue hiện có thấy sự kiện.
18. Boundary test xác nhận amount <=0 bị protocol validation từ chối trước inbox; service receipt còn guard phụ cho mọi đường gọi nội bộ.

Các iteration-06/07 cũng bắt lỗi fixture mới: dùng giá trị mode không hợp lệ và kỳ vọng 201 ở balance endpoint vốn trả 200. Đã sửa fixture theo hợp đồng hiện có; không đổi API để làm test xanh. Log thất bại được giữ lại.

## Giới hạn và điều kiện đưa vào vận hành

- Chưa deploy V65/JAR/Web; flag mặc định tắt. Không biến source local thành tuyên bố production. Không xác minh thu thật, bank timeout thật, refund/payout thật trong lượt này.
- Không tự hoàn tiền bằng API payOS. Queue nghĩa vụ và chứng từ hoàn thủ công dùng luồng Kế toán hiện có. Chứng từ do người có quyền ghi nhận không phải bằng chứng hệ thống đã gọi ngân hàng chi tiền.
- Dữ liệu không đủ binding hoặc lookup thiếu chi tiết vẫn cần review. Order không ghép được vào attempt hiện có tiếp tục queue legacy; không tự gán tenant/receipt hoặc backfill money.
- Chuyển thiếu/chuyển nhiều lần không được cộng dồn tự động để chốt booking; mỗi transfer có nguồn receipt và nghĩa vụ phù hợp. Debt collection sai/late giữ unallocated và manual review, chưa có workflow hoàn debt tự động.
- Status/notice Web đã tích hợp; Native chưa có giao diện trạng thái saga riêng. Chưa có màn hình quản trị saga đầy đủ cho command không có inbox; retry API và DB/audit hiện có phục vụ điều tra.
- Chưa đo tải lớn, failover PostgreSQL/Redis, nhiều region, network partition kéo dài hoặc chênh clock lớn. Receipt test bất biến không thay thế quyền DB/backup/retention thực tế.
- Email/outbox dispatch là at-least-once; mất ACK SMTP có thể gửi lại. Financial effects trong DB có dedupe; không gọi đây là exactly-once end-to-end.

Trước release: apply migration lên staging từ schema thực tế, kiểm tra flag/channel/worker trên staging, đối soát pending/review cũ, rồi thực hiện acceptance ngân hàng thật có kiểm soát và theo dõi unallocated/refund/failed commands. Tắt enrollment không được bỏ worker của các saga đang tồn tại hoặc rollback drop bảng có dữ liệu tài chính.

## Chạy lại

Kết quả cuối được lưu trong `assets/payment-saga-2026-12-07/final-validation.json` và các fixture browser; các runner một lần đã được dọn khỏi repository. Không còn lệnh tái lập trong tài liệu này.
