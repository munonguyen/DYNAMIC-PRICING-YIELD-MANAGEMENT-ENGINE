# Thanh toán sân và quyết toán cho chủ sân

Áp dụng cho đơn mới có chính sách hoa hồng được lưu khi giữ sân. Lịch được xác nhận, tiền được thu và tiền được chi cho chủ sân là ba mốc độc lập. Vé nhận sân có thể được cấp cho khách trả tại quầy khi số tiền sàn thu online vẫn bằng 0đ.

## 1. Giữ sân và chọn phương thức

```mermaid
flowchart TD
    A["Khách chọn sân và khung giờ"] --> B{"Còn sân và báo giá còn hiệu lực?"}
    B -->|Không| C["Chọn ca hoặc lấy báo giá mới"]
    B -->|Có| D["Khóa sân, giá thuê, tỷ lệ hoa hồng và chính sách thanh toán"]
    D --> E{"Chính sách của ca"}
    E -->|Trả trước toàn bộ| F["Thanh toán đủ online"]
    E -->|Đặt cọc| G["Thanh toán cọc hoặc trả đủ online"]
    E -->|Cho chọn trả tại quầy| H{"Khách chọn"}
    H -->|Online| G
    H -->|Tại quầy| I{"Đủ điều kiện đặt trực tiếp?"}
    I -->|Không| G
    I -->|Có| J["Xác nhận lịch không cọc và cấp vé"]
    E -->|Không yêu cầu cọc và đủ điều kiện xác nhận ngay| J
    F --> K["Chờ xác nhận của cổng thanh toán"]
    G --> K
    K -->|Giao dịch hợp lệ, đơn đủ điều kiện| L["Xác nhận lịch và cấp vé"]
    K -->|Hết hạn hoặc không khớp| M["Kiểm tra đơn và đối soát giao dịch"]
```

Khi khách chọn trả tại quầy, hệ thống kiểm tra chủ đơn, hạn giữ sân và giao dịch online đã khởi tạo. Khách được giữ một lịch trực tiếp đang hoạt động. Cơ sở phải có tài khoản ngân hàng đã xác minh. Hạn mức 500.000đ tính cả nợ phí và phí dự kiến của các đơn không cọc đã xác nhận.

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
