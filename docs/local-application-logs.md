# Nhật ký backend trên ổ đĩa EC2

Profile `local-logs` ghi nhật ký Spring Boot lên ổ đĩa gắn sẵn của backend. Profile này không tạo CloudWatch Log Group, bucket S3, volume EBS hoặc tài nguyên AWS khác. Mức phí của EC2 và ổ đĩa đang sử dụng vẫn áp dụng. Cấu hình này dùng dung lượng trống hiện có của máy.

- Nhật ký hiện hành là `backend.log`. File được xoay theo ngày UTC hoặc khi đạt 10 MB. Các bản lưu cũ được nén gzip.
- Mặc định giữ tối đa 14 ngày và giới hạn tổng dung lượng **các bản lưu** khoảng 200 MB. File đang ghi và công việc nén tạm thời cần thêm dung lượng. Logback dọn bản lưu khi xoay file và khi khởi động.
- Profile chỉ có một nơi ghi Logback để giảm bản sao giữa file và journald. Tiến trình vẫn có thể ghi thông điệp khởi động riêng qua stdout hoặc stderr.
- Handler lỗi API ghi mẫu tuyến đường, loại lỗi và vị trí phát sinh cho lỗi 500. Luồng gửi vé ghi kết quả hoặc loại lỗi mà không ghi địa chỉ email. Profile này tắt nhật ký chi tiết lỗi JDBC của Hibernate và không in thông điệp ngoại lệ kèm stack trace từ thư viện.
- Sổ cái, biên nhận, sự kiện kiểm toán nghiệp vụ và dữ liệu đối soát vẫn do backend quản lý trong cơ sở dữ liệu. Chính sách xoay file chỉ áp dụng cho nhật ký backend.

## Chạy thử trên máy dev

```bash
SPRING_PROFILES_INCLUDE=local-logs ARENAPULSE_LOGS_DIRECTORY=./logs mvn spring-boot:run
```

Có thể điều chỉnh `ARENAPULSE_LOGS_MAX_FILE_SIZE`, `ARENAPULSE_LOGS_TOTAL_SIZE_CAP` và `ARENAPULSE_LOGS_MAX_HISTORY`. Đặt giới hạn lưu trữ lớn hơn hoặc bằng kích thước xoay một file, giữ số ngày dương và xem dung lượng trống trước khi đổi cấu hình.

## Bật trên service EC2 hiện có

Artifact mới phải chứa `application-local-logs.yml` và `logback-local.xml`. Dùng drop-in mẫu cho unit `arenapulse-backend.service`. Nếu unit đã khai báo `SPRING_PROFILES_INCLUDE`, giữ danh sách hiện có và thêm `local-logs` vào cùng giá trị.

```bash
sudo install -D -m 0644 scripts/ops/systemd/10-local-logs.conf /etc/systemd/system/arenapulse-backend.service.d/10-local-logs.conf
sudo systemctl daemon-reload
sudo systemctl restart arenapulse-backend
sudo systemctl is-active arenapulse-backend
sudo tail -n 100 /var/log/arenapulse/backend.log
sudo du -h -d 1 /var/log/arenapulse
```

Systemd tạo `/var/log/arenapulse` cho tài khoản của service với quyền thư mục 0750. Không đặt thư mục này dưới web root. Đọc các file gzip bằng `zgrep` hoặc `zcat`. Nginx và Socket.IO tiếp tục dùng cơ chế log riêng trên host.

Khi quay lại cấu hình cũ, gỡ drop-in, chạy `daemon-reload` và khởi động lại service. Các file log hiện có vẫn có thể được kiểm tra. Nhật ký cục bộ có vòng đời theo ổ đĩa của máy, do đó việc thay máy hoặc mất ổ đĩa có thể làm mất lịch sử log.
