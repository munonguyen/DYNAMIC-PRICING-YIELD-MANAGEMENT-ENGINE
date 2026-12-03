# Thanh toán sân và quyết toán cho chủ sân

**Cập nhật source 02/12/2026, chưa phát hành:** quy tắc xác thực liên hệ dưới đây thay thế yêu cầu email-only trước đó; xem [chi tiết](checkout-contact-verification.md).

Áp dụng cho đơn mới có chính sách hoa hồng được lưu khi giữ sân. Lịch được xác nhận, tiền được thu và tiền được chi cho chủ sân là ba mốc độc lập. Vé nhận sân có thể được cấp cho khách trả tại quầy khi số tiền sàn thu online vẫn bằng 0đ.

## 1. Giữ sân và chọn phương thức

```mermaid
flowchart TD
    A["Khách chọn sân và khung giờ"] --> B{"Còn sân và báo giá còn hiệu lực?"}
    B -->|Không| C["Chọn ca hoặc lấy báo giá mới"]
    B -->|Có| D["Backend bảo vệ tồn sân và lưu giá thuê, hoa hồng, chính sách"]
    D --> V{"Thông tin hợp lệ và đủ chứng cứ SĐT?"}
    V -->|Chưa| W["Xác thực SĐT bằng OTP SMS cho đơn"]
    W --> V
    V -->|"Cả email và SĐT hồ sơ đã xác thực, trùng số nhận sân; hoặc có OTP SMS hợp lệ"| E{"Chính sách của ca"}
    E -->|Trả trước toàn bộ| F["Thanh toán đủ online"]
    E -->|Đặt cọc| G["Thanh toán cọc hoặc trả đủ online"]
    E -->|Cho chọn trả tại quầy| H{"Khách chọn"}
    H -->|Online| G
    H -->|Tại quầy| I{"Đủ điều kiện đặt trực tiếp?"}
    I -->|Không| G
    I -->|Có| J["Xác nhận lịch không cọc và cấp vé"]
    E -->|Không cọc, đã xác thực liên hệ và đủ điều kiện| J
    F --> K["Chờ xác nhận của cổng thanh toán"]
    G --> K
    K -->|Giao dịch hợp lệ, đơn đủ điều kiện| L["Xác nhận lịch và cấp vé"]
    K -->|Hết hạn hoặc không khớp| M["Kiểm tra đơn và đối soát giao dịch"]
```

Khi khách chọn trả tại quầy, hệ thống kiểm tra chủ đơn, hạn giữ sân và giao dịch online đã khởi tạo. Khách được giữ một lịch trực tiếp đang hoạt động. Cơ sở phải có tài khoản ngân hàng đã xác minh. Hạn mức 500.000đ tính cả nợ phí và phí dự kiến của các đơn không cọc đã xác nhận.

Checkout có ba lựa chọn trong mục **Chọn phương án thanh toán**: đặt cọc, trả đủ online và **Thanh toán tại sân — toàn bộ giá thuê, thanh toán trực tiếp** (ví dụ 260.000đ). Thẻ chọn, tóm tắt, nút xác nhận và điều kiện phải hiển thị giá thuê đã khóa, không dùng 0đ làm giá thuê chỉ vì chưa thu online. Lựa chọn thứ ba chỉ mở cho chính sách `DIRECT_OPTIONAL`; `AT_VENUE` là trả **phần còn lại sau cọc** tại sân, không tự cho phép bỏ cọc. Chủ sân có thể bật “Cho phép đặt không cọc” khi tạo cụm sân hoặc “Cho phép khách xác nhận trả tại sân, không cọc” khi sửa cụm sân. Chính sách đã chụp vào lượt giữ được ưu tiên hơn cấu hình cụm sân hiện tại.

Khi chọn trả tại sân, checkout không tạo giao dịch QR online. Khách điền họ tên và số điện thoại hợp lệ theo quốc gia. Nếu cả email và SĐT hồ sơ đã được xác thực thật và số nhận sân trùng số hồ sơ, không yêu cầu OTP lần nữa; các trường hợp còn lại xác thực SĐT bằng OTP SMS gắn với đơn. Email nhận vé chỉ lấy từ hồ sơ đã xác thực, không phải điều kiện bắt buộc để chốt thanh toán. Xem [luồng xác thực liên hệ](checkout-contact-verification.md).

Sau khi khách đồng ý điều kiện nhận sân, nút xác nhận gọi `POST /api/v1/bookings/{id}/confirm-at-venue` kèm tên, số điện thoại E.164, email hồ sơ đã xác thực nếu có, ghi chú và thông tin VAT nếu có. Backend kiểm tra lại chứng cứ xác thực, lưu liên hệ/chứng cứ cùng lần xác nhận, đặt cọc bằng 0 và xếp hàng gửi email vé nếu có email nhận đã xác thực. Chỉ sau khi đọc lại trạng thái `NO_DEPOSIT` và vé từ backend, giao diện mới hiển thị đơn đã xác nhận; tiền đã thu online vẫn là 0đ. API không chấp nhận body rỗng hoặc cờ `emailVerified`/`phoneVerified` tự khai thay cho chứng cứ phía server.

Mọi lượt giữ mới, kể cả ca có cọc 0%, đều ở `HELD` trong khi khách hoàn tất thông tin/xác thực và chốt đơn. Ca 0% cọc cho thu tại sân dùng bước xác nhận không cọc có điều kiện; ca 0% cọc nhưng `ONLINE_REQUIRED` thanh toán đủ online. Vé không được cấp chỉ nhờ gọi API giữ sân.

Nếu điều kiện đặt trực tiếp bị từ chối, hiển thị lý do và cho khách quay về đặt cọc/trả đủ online. Khi đã tạo giao dịch online, kể cả lần thử thất bại, không chuyển đơn đó sang xác nhận không cọc. Đơn trả tại sân vẫn đi qua quy trình biên nhận và kiểm tra tiền thực thu ở mục 3; cách hạch toán hoa hồng ở mục 4 không thay đổi.

## 2. Xác nhận tiền cọc hoặc số dư online

```mermaid
sequenceDiagram
    actor K as Khách
    participant A as ArenaPulse
    participant G as Ngân hàng hoặc cổng thanh toán
    participant D as Cơ sở dữ liệu
    K->>A: Chọn trả cọc, trả đủ hoặc trả nốt
    A->>D: Kiểm tra quyền sở hữu đơn và số tiền cần thu
    A->>G: Tạo giao dịch có mã tham chiếu
    A-->>K: Hiện QR hoặc mở cổng theo phương thức
    K->>G: Thực hiện thanh toán
    G->>A: Gửi kết quả đến backend
    alt Kết quả hợp lệ, khớp đơn và số tiền
        A->>D: Ghi khoản online đã thu và cập nhật số dư
        A-->>K: Trả biên nhận khi khách kiểm tra trạng thái
    else Callback trùng
        A->>D: Đọc kết quả đã ghi để tránh thu hai lần
    else Tiền vào không khớp
        A->>D: Đưa giao dịch vào hàng chờ đối soát
    end
```

Hiện QR, quét QR và quay lại checkout từ trang VNPAY đều là thao tác phía khách. Số tiền online đã thu chỉ thay đổi khi backend có bằng chứng giao dịch hợp lệ.

## 3. Nhận sân và thu tại quầy

```mermaid
flowchart TD
    A["Staff quét vé QR hoặc nhập PIN"] --> B{"Vé hợp lệ, đúng cơ sở, chưa dùng?"}
    B -->|Không| X["Dừng nhận sân"]
    B -->|Có| C{"Đang có giao dịch trả số dư chờ xác nhận?"}
    C -->|Có| D["Chờ cổng trả kết quả hoặc mã hết hạn"]
    D --> C
    C -->|Không| E{"Còn tiền phải trả?"}
    E -->|Không| F["Ghi nhận check-in và đánh dấu vé đã dùng"]
    E -->|Có| G{"Bắt buộc trả online?"}
    G -->|Có| H["Khách thanh toán số dư vào tài khoản sàn"]
    H --> C
    G -->|Cho thu tại quầy| I["Staff thu và xác nhận số tiền thực tế"]
    I --> J{"Khớp số còn thiếu?"}
    J -->|Không| X
    J -->|Có| K["Lưu biên nhận cùng nhân viên thực hiện"]
    K --> F
    F --> L["Hạch toán hoa hồng của ca"]
```

## 4. Hoa hồng và công nợ

```mermaid
flowchart TD
    A["Hoàn tất ca thuê"] --> B["Phí bằng giá thuê đã khóa nhân tỷ lệ đã lưu"]
    B --> C{"Tiền online sàn đã thu trừ phí"}
    C -->|Dương| D["Ghi khoản phải trả chủ sân, chờ đối soát"]
    C -->|Bằng 0| E["Sàn vừa thu đủ phí"]
    C -->|Âm| F["Ghi phần phí thiếu vào ví chủ sân"]
    F --> G["Cấn trừ với số dư khả dụng"]
    G -->|Còn nợ| H["Chủ sân tạo VietQR tất toán phí"]
    H --> I["Callback ngân hàng khớp tài khoản, nội dung và số tiền"]
    I --> J["Giảm công nợ một lần"]
```

| Ca 300.000đ, hoa hồng 10% | Sàn thu online | Chủ sân thu tại quầy | Kết quả của ca |
|---|---:|---:|---|
| Trả đủ online | 300.000đ | 0đ | Sàn phải trả 270.000đ |
| Cọc 90.000đ | 90.000đ | 210.000đ | Sàn phải trả 60.000đ |
| Cọc 15.000đ | 15.000đ | 285.000đ | Chủ sân còn thiếu 15.000đ phí |
| Trả toàn bộ tại quầy | 0đ | 300.000đ | Chủ sân còn thiếu 30.000đ phí |

## 5. Từ số dư chờ đến chuyển khoản ngân hàng

```mermaid
flowchart TD
    A["Khoản phải trả từ ca thuê mới"] --> B{"Đã hết 24 giờ và đã xử lý khiếu nại đang mở?"}
    B -->|Chưa| C["Giữ khoản tiền của đơn để đối soát"]
    C --> B
    B -->|Rồi| D["Tính số dư khả dụng sau cấn trừ"]
    D --> E["Lập yêu cầu chi vào thứ Hai hoặc nhận yêu cầu rút của chủ sân"]
    E --> F["Dành riêng số tiền và lưu tài khoản nhận đã xác minh"]
    F --> G{"Kế toán xử lý"}
    G -->|Trả lại yêu cầu| H["Lưu lý do và giải phóng tiền dành cho lệnh chi"]
    G -->|Chi trả| I["Kế toán thực hiện chuyển khoản qua ngân hàng"]
    I --> J["Nhập mã tham chiếu của khoản đã chi"]
    J --> K["Khớp số tiền, tài khoản và yêu cầu trước khi ghi sổ"]
```

Với ca hoàn tất, thời hạn giữ tiền tính từ mốc muộn hơn giữa lúc check-in và cuối ca. Với đơn hủy hoặc bị đánh dấu vắng mặt, dùng thời điểm ghi nhận tương ứng. Tác vụ thứ Hai tự lập yêu cầu chi. Kế toán thực hiện chuyển tiền và đối soát chứng từ ngân hàng.

## 6. Ngoại lệ vận hành

| Tình huống | Xử lý |
|---|---|
| Khách hủy | Áp dụng chính sách đã lưu trên đơn. Theo dõi riêng khoản hoàn và khoản cọc bị giữ. |
| Khách vắng mặt | Sau thời gian ân hạn, staff ghi nhận vắng mặt. Khách nhận thông báo và có thể khiếu nại trong 24 giờ. |
| Ca trực tiếp quá hạn nhưng thiếu biên nhận | Hệ thống nhắc khách và chủ sân xác minh. Khách có thể gửi phản hồi ở mục khiếu nại. |
| Mở khiếu nại | Giữ khoản phải trả liên quan. Kế toán ghi kết quả và căn cứ khi mở khóa. |
| Đơn trực tiếp mới làm vượt hạn mức | Từ chối lựa chọn không cọc cho đơn đó và cho phép khách chọn thanh toán online. |
