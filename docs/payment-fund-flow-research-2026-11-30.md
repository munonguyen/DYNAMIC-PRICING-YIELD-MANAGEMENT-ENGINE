# ArenaPulse — nghiên cứu bên nhận tiền QR và mô hình quyết toán

Ngày nghiên cứu: **30/11/2026, giờ Việt Nam**. Trạng thái: **đề xuất kiến trúc/nghiệp vụ để chốt**, chưa thay đổi code, tài khoản nhận tiền, merchant hoặc production. Tài liệu này bổ sung cho [hiện trạng hệ thống](arena-current-system-2026-11-30.md) và [luồng thanh toán](rental-payment-workflow.md).

## Kết luận đề xuất

Với chính sách giữ tiền trước khi nhận sân, hoàn khi chủ sân hủy, xử lý khiếu nại 24 giờ và thu hoa hồng, nên dùng **luồng thu tiền online do ArenaPulse điều phối qua ngân hàng/đối tác thanh toán có mô hình thu hộ và quyết toán được chấp thuận**. QR online của đơn trỏ tới bên nhận tiền theo hợp đồng này; tiền chưa được tự động chuyển thành khoản chủ sân có thể sử dụng ngay.

Tài khoản nhận không nhất thiết là tài khoản thanh toán thông thường đứng tên ArenaPulse. Có thể là tài khoản chuyên thu hoặc cơ chế đối tác quản lý theo hợp đồng. Tài khoản định danh (VA) giúp nhận diện giao dịch, tự nó không tạo ra quyền giữ tiền, hoàn tiền hoặc cơ chế ký quỹ.

Chủ sân cung cấp tài khoản ngân hàng đã xác minh để nhận quyết toán. QR riêng của chủ sân có thể dùng cho **khoản trả tại quầy**, với biên nhận riêng. Khoản chủ sân nhận trực tiếp không được cộng vào tiền ký quỹ online mà nền tảng nắm giữ/quản lý.

Đây là khuyến nghị phù hợp với chính sách đang có, không phải kết luận pháp lý rằng mọi mô hình nền tảng đều phải nhận tiền theo cùng cách. Tư cách của ArenaPulse, bên cung cấp dịch vụ sân, quyền thu hộ, bên giữ tiền và phạm vi dịch vụ thanh toán cần được xác nhận trong hợp đồng với ngân hàng/đối tác và tư vấn pháp lý trước khi nhận tiền thật.

## 1. Những gì tài liệu và ảnh của chủ dự án yêu cầu

- Lịch, xác nhận tiền, và giải ngân là các sự kiện riêng.
- Online trả cọc/trả đủ/trả số dư nằm trong luồng thu tiền của nền tảng trước quyết toán.
- Chủ sân hủy hoặc không cung cấp được sân: có nghĩa vụ hoàn theo chính sách.
- Khách hủy/no-show: xử lý cọc và phần vượt cọc theo snapshot của đơn.
- Có thể thu phần còn lại tại quầy; tính hoa hồng trên giá thuê đã khóa, kể cả tiền mặt.
- Khoản chủ sân được nhận còn phải qua thời gian giữ và xử lý khiếu nại.
- Thứ Hai là lịch lập yêu cầu chi; chưa phải xác nhận ngân hàng đã chuyển tiền.

Ảnh checkout ghi `Sandbox VietQR`, `ARENA TEST`, ngân hàng thử nghiệm và cảnh báo không chuyển tiền thật. Những nội dung này chỉ xác nhận đang mô phỏng luồng, không chứng minh đã tồn tại tài khoản ký quỹ/thu hộ production.

Nội dung hội thoại dán kèm nhắc các commit/PR lịch sử. Hiện trạng repo ở lần rà soát trước là `main` tại `a288237`; không dùng phần hội thoại cũ làm bằng chứng về JAR/database trên server hoặc chỉ dẫn push/deploy mới.

## 2. So sánh ba phương án

| Phương án | Dòng tiền thực tế | Hệ quả với chính sách hiện tại | Đánh giá |
| --- | --- | --- | --- |
| QR chuyển thẳng cho chủ sân | Khách → tài khoản chủ sân | Chủ sân đã nhận tiền; nền tảng thường phải nhờ chủ sân hoàn/cấn phí hoặc tự ứng tiền. Cần cơ chế ngân hàng riêng nếu muốn hạn chế sử dụng khoản đó | Hợp với nền tảng giới thiệu/đặt lịch hoặc trả tại quầy; không tự đáp ứng lời hứa giữ tiền online trước quyết toán |
| QR vào tài khoản thanh toán thường của ArenaPulse | Khách → ArenaPulse → chủ sân | Có thể quản lý tập trung về kỹ thuật, nhưng có nghĩa vụ giữ tiền/hoàn/đối soát và cần mô hình hợp đồng phù hợp. Nhãn UI không biến tài khoản này thành ký quỹ | Không chọn chỉ vì dễ tạo QR. Cần xác nhận cấu trúc pháp lý và ngân hàng trước |
| Thu hộ qua ngân hàng/đối tác được phép, có điều kiện quyết toán | Khách → cơ chế thu hộ → hoàn khách hoặc quyết toán chủ sân/hoa hồng | Có thể đáp ứng yêu cầu nếu hợp đồng thực sự cho phép giữ đến mốc yêu cầu, tạm dừng khiếu nại và hoàn tiền | **Hướng ưu tiên nghiên cứu thương mại và tích hợp** |

So sánh trên là phân tích thiết kế. Logo, tên QR, webhook thành công hoặc API chia tiền không đủ chứng minh bên bán chưa có quyền sử dụng tiền. Phải kiểm tra bên thụ hưởng và quyền kiểm soát tiền thực tế trong từng phương án.

## 3. Căn cứ từ nguồn chính thức

### QR và giữ tiền là hai chức năng khác nhau

Tài liệu [Generate VietQR Code](https://api.vietqr.vn/vi/api-vietqr-callback/goi-api-generate-vietqr-code) mô tả QR gắn với ngân hàng/tài khoản nhận, thông tin chuyển khoản, số tiền và mã đơn. API này chứng minh khả năng tạo yêu cầu chuyển tiền và nhận diện giao dịch; tài liệu đã đọc không xác nhận một sản phẩm tự giữ tiền đến khi khách chơi xong hoặc tự hoàn tiền theo quyết định của ArenaPulse.

Vì vậy, bật VietQR động và nhận callback chưa đủ để triển khai toàn bộ chính sách bảo vệ thanh toán.

### Phạm vi dịch vụ thanh toán cần được xác định bằng hợp đồng

[Nghị định 52/2024/NĐ-CP, Điều 3 và Điều 22](https://congbaocdn.chinhphu.vn/CongBaoCP/VanBan/2024/5/41938/50259-1-2024679-68052-2024-nd-cp.pdf) phân biệt dịch vụ thanh toán và trung gian thanh toán, trong đó có hỗ trợ thu hộ/chi hộ và điều kiện cấp phép cho tổ chức cung ứng.

Đã đọc thêm [VBHN 76/VBHN-NHNN ngày 26/05/2026](https://vanban.chinhphu.vn/?pageid=27160&docid=218681), hợp nhất Thông tư 40/2024 với sửa đổi 41/2025 và 22/2026. Điều 8, 15, 36 đề cập thỏa thuận dòng tiền/đối soát, bảo đảm khả năng thanh toán và thanh toán đúng hạn theo hợp đồng. [Bản Công báo, từ trang in 65](https://congbaocdn.chinhphu.vn/180507251028987904/2026/7/11/cong-bao-so-388-639193837945314447-ngay-12-07-47308_1783763293_signed.pdf).

Suy luận cho ArenaPulse: cơ chế giữ đến sau ca, hoãn vì tranh chấp và lịch trả thứ Hai phải được đối tác chấp thuận; không chỉ đặt lịch trong code. Việc đánh giá ArenaPulse có thuộc phạm vi phải xin giấy phép hay chỉ sử dụng dịch vụ của bên được phép cần dựa trên vai trò/hợp đồng cụ thể.

### Từ “ký quỹ” có ý nghĩa pháp lý riêng

Trong [trả lời của NHNN trên Cổng Chính phủ](https://baochinhphu.vn/tien-gui-ky-quy-co-duoc-rut-truoc-han-10222041310235697.htm), Điều 330 Bộ luật Dân sự được viện dẫn về tài khoản phong tỏa tại tổ chức tín dụng. Tài khoản thu tiền thông thường và cờ `PLATFORM_ESCROW` trong DB không tự tạo thành cơ chế đó.

Tên thương mại “bảo vệ thanh toán” nên phản ánh đúng dịch vụ và hợp đồng đã có. Nếu chọn ký quỹ ngân hàng theo nghĩa pháp lý, cần triển khai đúng sản phẩm/thỏa thuận tương ứng.

### Có dịch vụ thu hộ không đồng nghĩa có mọi điều kiện giữ tiền mong muốn

[Công bố chính thức của VNPAY ngày 14/11/2025](https://vnpay.vn/vnpay-cong-bo-thong-tin-theo-quy-dinh-ve-hoat-dong-cung-ung-dich-vu-trung-gian-thanh-toan-0q6bssvjstgd) nêu phạm vi giấy phép 70/GP-NHNN cho ví, cổng thanh toán, hỗ trợ thu hộ/chi hộ. Đây là căn cứ để trao đổi sản phẩm phù hợp, chưa phải bằng chứng VNPAY đã nhận triển khai giữ tiền theo lịch ArenaPulse.

Tìm kiếm tài liệu MoMo cho thấy các sản phẩm merchant/đối tác phụ và thanh toán nhiều giai đoạn; truy cập toàn văn một số trang bị 403. Không dùng kết quả đó để khẳng định merchant hiện tại hỗ trợ giữ dài hạn, tách tiền hoặc chi về ngân hàng chủ sân. Chưa chọn nhà cung cấp trong nghiên cứu này.

## 4. Luồng nên chốt với đối tác

1. Khách giữ sân. ArenaPulse lưu giá, tiền cọc, chính sách, hoa hồng và mã đơn.
2. Đối tác tạo giao dịch/QR riêng, với tài khoản thụ hưởng đúng mô hình đã ký. UI hiển thị tên bên nhận thực tế, tên cơ sở cung cấp sân và mục đích khoản tiền.
3. Đối tác xác nhận thu tiền. ArenaPulse ghi bằng chứng và nghĩa vụ tương ứng, xác nhận lịch/cấp vé. Không coi khoản này là doanh thu toàn bộ của nền tảng.
4. Có hủy/sự cố: ghi khoản cần hoàn và gửi yêu cầu hoàn được phép; chỉ đánh dấu đã hoàn khi có bằng chứng chi trả.
5. Có check-in hợp lệ và đủ bằng chứng thanh toán: ghi hoa hồng/khoản phải trả. Check-in chưa đồng nghĩa phải chuyển ngân hàng ngay.
6. Với ca hoàn tất bình thường, tiền đủ điều kiện sau `max(checked_in_at, slot_end) + 24h`, không còn dispute/chặn liên quan. Đây là chính sách của ArenaPulse cần được đối tác chấp thuận, không phải thời hạn luật mặc định.
7. Tính số dư có thể chi sau nợ phí, refund, khoản đã dành cho yêu cầu khác và tiền thực có thể quyết toán. Tạo yêu cầu thứ Hai hoặc yêu cầu rút theo chính sách.
8. Đối tác/ngân hàng thực hiện chi hoặc kế toán thực hiện qua quy trình được duyệt. Backend chỉ ghi `PAID` sau chứng cứ phù hợp và đối soát; chống chi lặp.

Nếu đối tác chỉ cho nhận thanh toán rồi trả ngay về chủ sân, sản phẩm đó chưa đáp ứng luồng giữ tiền này. Nếu chỉ cho authorize/capture ngắn hạn, phải kiểm tra hạn với lịch đặt sân trước nhiều ngày; không coi authorization là đã thu tiền.

## 5. Thu tại quầy và hoa hồng

Ví dụ giá thuê 300.000đ, hoa hồng đã khóa 10%, chưa xét phí gateway/thuế:

- Trả đủ online: thu 300.000đ; nghĩa vụ chủ sân 270.000đ, hoa hồng 30.000đ; quyết toán theo điều kiện giữ tiền.
- Cọc online 90.000đ, chủ sân thu tại quầy 210.000đ: khoản còn chi chủ sân là 60.000đ; chủ sân tổng hưởng 270.000đ.
- Tất cả 300.000đ trả tại quầy: nền tảng không có khoản tiền online để giữ/hoàn; chủ sân phát sinh nghĩa vụ phí 30.000đ. Hoàn khoản tại quầy cần cơ chế chủ sân thực hiện hoặc chính sách nền tảng ứng tiền riêng.

Phí giao dịch, phí refund/payout và thuế cần quy định bên chịu; không tự trừ thêm vào khoản hoàn đã cam kết hoặc thay công thức hoa hồng mà chưa cập nhật hợp đồng.

## 6. Những câu cần gửi đối tác trước khi đổi sang LIVE

Đây là nội dung chuẩn bị làm việc với đối tác, chưa có hành động liên hệ bên ngoài:

1. ArenaPulse là marketplace/đơn vị thu hộ/đơn vị chấp nhận thanh toán theo cấu trúc nào? Chủ sân có cần đăng ký merchant hoặc đối tác phụ và xác minh riêng không?
2. Ai sở hữu tài khoản thụ hưởng, ai được dùng tiền, tiền có tách biệt với vận hành của nền tảng/đối tác và được bảo vệ thế nào?
3. Có cho thu tiền hôm nay cho ca tương lai, giữ qua cuối ca + 24 giờ, hoãn khiếu nại và trả theo thứ Hai không? Thời hạn tối đa và ngoại lệ là gì?
4. Có hoàn toàn phần/một phần trước payout, sau payout, và hoàn khi đơn có nhiều lần trả/nhiều cổng không? Ai cấp vốn, chịu phí và thời gian hoàn?
5. Có tách hoa hồng theo từng đơn, cấn nợ phí, dành riêng tiền cho lệnh chi và chống chi trùng không?
6. API/webhook/sao kê nào xác nhận đã thu, đã hoàn, đã chi? Callback báo thành công là đã ghi tiền ở đâu, hay còn đang chờ đối tác quyết toán?
7. Khi tranh chấp, sai số tiền, tiền đến muộn, đổi tài khoản nhận hoặc đối tác mất khả năng chi thì quyền và trách nhiệm của các bên là gì?

## 7. Điều chỉnh nội dung checkout cần cân nhắc

Ảnh đang thể hiện quá mạnh so với bằng chứng về cơ chế tài chính thực tế. Trước LIVE, nên:

- Chỉ gọi tài khoản là “ký quỹ”/“phong tỏa” khi đúng sản phẩm và hợp đồng tương ứng; nếu là thu hộ thì ghi đúng bên thu hộ và chính sách quyết toán.
- Bỏ khẳng định “an toàn tuyệt đối”, “Chuẩn bảo vệ Shopee Guarantee” khi chưa có căn cứ/công nhận tương ứng. Mô tả trách nhiệm cụ thể mà ArenaPulse và đối tác thực sự thực hiện.
- Nêu rõ “check-in là một điều kiện”; khoản tiền còn chờ hết ca, 24 giờ và xử lý dispute trước khi đủ điều kiện chi theo chính sách hiện tại.
- Tách số đã trả online, số tại quầy, khoản chờ hoàn và kết quả hoàn; quy định phạm vi bảo vệ cho từng kênh.
- Hiển thị người nhận thật do gateway trả về; không thay tên thụ hưởng để tạo cảm giác tiền vào ArenaPulse nếu thực tế vào chủ sân, hoặc ngược lại.

Ví dụ mô tả **sau khi đối tác xác nhận hỗ trợ đúng luồng**:

> Thanh toán online được [tên đối tác] tiếp nhận theo đơn đặt sân. Khoản thanh toán được theo dõi để hoàn hoặc quyết toán theo chính sách đã lưu trên đơn. Tiền chủ sân đủ điều kiện nhận sau khi đáp ứng các mốc thực hiện ca thuê, thời hạn khiếu nại và đối soát đã công bố.

Không dùng câu mẫu này thay cho việc ký kết/cấu hình sản phẩm thu hộ thật.

## 8. Tác động đến source hiện có

Source hiện ép VietQR online qua gateway account và `PLATFORM_ESCROW`; ngân hàng KYC chủ sân phục vụ payout. Hướng dữ liệu này phù hợp với mô hình đề xuất về mặt nghiệp vụ, nhưng chưa chứng minh đã có sản phẩm thu hộ/giữ tiền hợp lệ ngoài hệ thống.

Giữ các khả năng đã có: snapshot, callback xác thực, ledger, biên nhận tại quầy, hold/dispute/reserved/available/debt và payout request. Khi tích hợp nhà cung cấp, cần thêm đối chiếu tài khoản tiền/clearing và số tiền đối tác đã quyết toán được; tiền khách trả thành công chưa chắc đã là tiền sẵn sàng chi.

Không thay QR thành tài khoản cá nhân của người phát triển để chạy thật. Nếu chọn nhận thẳng cho chủ sân, cần chốt lại phạm vi bảo vệ/hoàn tiền và mô hình công nợ; đó là thay đổi mô hình kinh doanh, không phải chỉ sửa giao diện QR.

Nghiên cứu này chưa kiểm tra hợp đồng merchant, giấy tờ pháp nhân ArenaPulse, tài khoản production hoặc điều kiện sản phẩm riêng mà ngân hàng có thể cung cấp. Trước LIVE, chốt mô hình với bên thanh toán và tư vấn pháp lý theo hồ sơ thực tế.
