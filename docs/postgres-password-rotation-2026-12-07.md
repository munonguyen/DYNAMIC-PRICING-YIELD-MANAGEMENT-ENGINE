# Xoay mật khẩu PostgreSQL định kỳ 30 ngày (ArenaPulse)

Tài liệu thiết kế và vận hành cơ chế **rotate mật khẩu PostgreSQL mỗi 30 ngày** cho tài khoản quản trị/truy cập danh sách database (DBA) và tài khoản runtime của ứng dụng ArenaPulse.

> **Trạng thái triển khai:** Mã nguồn, unit systemd, và bộ kiểm thử E2E trên PostgreSQL 18 cô lập đã được xác minh cục bộ (**local only**). **Chưa thay đổi mật khẩu hoặc cấu hình PostgreSQL trên EC2 production** — thực hiện theo quy trình kích hoạt từng bước ở Mục 4 khi bạn sẵn sàng áp dụng lên server.

---

## 1. Kiến trúc tách vai trò (bắt buộc để không gây gián đoạn dịch vụ)

Tuyệt đối **không** dùng chung một tài khoản `postgres` cho cả việc bạn đăng nhập xem/quản trị DB lẫn kết nối runtime của Spring Boot (`application.yml`), vì mỗi lần xoay mật khẩu DBA sẽ làm hỏng kết nối ứng dụng hoặc tạo rủi ro lộ quyền `SUPERUSER`.

| Role PostgreSQL | Mục đích sử dụng | Quyền hạn | Tác động khi xoay 30 ngày |
| --- | --- | --- | --- |
| `postgres` *(có sẵn)* | **Break-glass cục bộ** trên OS/Docker khi khẩn cấp | `SUPERUSER` (không dùng đăng nhập thường ngày) | Giữ kín qua local socket / vault khẩn cấp riêng |
| `arenapulse_dba_viewer` | **Tài khoản xem toàn bộ danh sách DB** (`\l`, `pg_database`, bảng, thống kê) qua psql / DBeaver / DataGrip | `pg_read_all_data`, `pg_read_all_stats`, `pg_monitor`, `CONNECT` trên mọi non-template DB (`NOSUPERUSER`) | **0 giây downtime** — độc lập hoàn toàn với ứng dụng |
| `arenapulse_dba_admin` | **Tài khoản quản trị DBA** (xem toàn bộ DB, backup `pg_dump`, tạo DB/role, vận hành dữ liệu) | `CREATEDB`, `CREATEROLE`, `pg_read_all_data`, `pg_write_all_data`, `pg_monitor` (`NOSUPERUSER`) | **0 giây downtime** — độc lập hoàn toàn với ứng dụng |
| `arenapulse_app_role` | Group role nắm giữ quyền thực tế trên duy nhất DB `yield_engine` | `NOLOGIN`, quyền `SELECT/INSERT/UPDATE/DELETE` + `USAGE/CREATE` trên `yield_engine` | Không có mật khẩu |
| `arenapulse_app_a` / `arenapulse_app_b` | **Cặp tài khoản runtime luân phiên (dual-slot A/B)** của Spring Boot | Thừa kế `arenapulse_app_role` (không thấy DB khác, không `SUPERUSER`) | Đổi mật khẩu slot dự phòng → kiểm tra đăng nhập → cập nhật file `.env` (`0600`) → restart & healthcheck → tự động rollback nếu lỗi → khóa (`NOLOGIN`) slot cũ |

---

## 2. Cơ chế bảo mật mật khẩu & xoay vòng 30 ngày

Tất cả được đóng gói trong:
- Bootstrap role SQL: [`scripts/ops/postgres-rotation/bootstrap_roles.sql`](../scripts/ops/postgres-rotation/bootstrap_roles.sql)
- Engine xoay mật khẩu (Python chuẩn, không cần `pip install`): [`scripts/ops/postgres-rotation/rotate_pg_password.py`](../scripts/ops/postgres-rotation/rotate_pg_password.py)
- Lịch chạy tự động systemd: [`deploy/postgres-rotation/`](../deploy/postgres-rotation/)

Các chốt bảo mật chính:
1. **Hash `SCRAM-SHA-256` phía client (RFC 5802)**:
   - Script sinh mật khẩu CSPRNG 32 ký tự an toàn với URL/JDBC/shell/SQL, tự tính chuỗi verifier `SCRAM-SHA-256$4096:...` trong Python rồi gửi qua `stdin` vào `psql`.
   - **Mật khẩu plaintext không bao giờ xuất hiện** trong tham số CLI (`ps aux`), lịch sử shell, hay file log PostgreSQL (ngay cả khi bật `log_statement = 'all'`).
2. **Hạn sử dụng cứng `VALID UNTIL` (30 ngày + 5 ngày ân hạn)**:
   - Mỗi lần xoay đều đặt `VALID UNTIL now() + interval '35 days'`.
   - Timer systemd chạy kiểm tra tuổi mật khẩu **mỗi ngày một lần** (`Persistent=true`); nếu chưa đủ 30 ngày sẽ bỏ qua an toàn (`skipped_not_due`), đủ `>= 30` ngày mới xoay. Cách này chống mất chu kỳ khi EC2 reboot và vẫn còn 5 ngày ân hạn để xử lý cảnh báo nếu job lỗi.
3. **Khóa chống chạy chồng & lưu trữ bảo mật**:
   - Dùng `fcntl.flock` ngăn 2 tiến trình xoay đè nhau.
   - Hỗ trợ lưu mật khẩu mới vào **AWS Secrets Manager** (`--store aws-secrets-manager`, khu vực `ap-southeast-1`, truyền qua `file://` mode `0600` không lộ argv) **hoặc** file cục bộ mode `0600` trong thư mục `0700` ghi nguyên tử (`mkstemp` + `fsync` + `os.replace`).
   - Stdout/log/state JSON **không bao giờ in mật khẩu** — chỉ ghi `password_fingerprint` (12 ký tự đầu của SHA-256).

---

## 3. Cách bạn lấy mật khẩu DBA mới mỗi khi cần vào xem danh sách DB

### Phương án A — Dùng AWS Secrets Manager (khuyên dùng trên EC2 `ap-southeast-1`)

Khi cần đăng nhập DBeaver / pgAdmin / `psql`, lấy mật khẩu hiện hành trực tiếp từ AWS Secrets Manager (không gửi qua chat/email):

```bash
aws secretsmanager get-secret-value \
  --region ap-southeast-1 \
  --secret-id arenapulse/prod/postgres/dba-admin \
  --query SecretString --output text | jq '{username, host, port, valid_until, next_rotation_due}'
```

*(Để lấy riêng mật khẩu vào clipboard macOS mà không in ra màn hình Terminal:)*

```bash
aws secretsmanager get-secret-value \
  --region ap-southeast-1 \
  --secret-id arenapulse/prod/postgres/dba-admin \
  --query SecretString --output text | jq -r '.password' | pbcopy
```

### Phương án B — Lưu file bảo vệ `0600` trên EC2 (khi chưa bật Secrets Manager)

Dùng `--store file --secret-format pgpass --secret-file /opt/arenapulse/secrets/dba-admin.pgpass` (hoặc `--secret-format json`). Chỉ `root` / tài khoản quản trị được phép SSH vào máy chủ mới đọc được file `0600`.

---

## 4. Quy trình kích hoạt trên EC2 Production (khi sẵn sàng)

> **Lưu ý an toàn:** Luôn sao lưu cấu hình `.env` và kiểm tra quyền IAM trước khi bật timer tự động.

1. **Đảm bảo `pg_hba.conf` dùng `scram-sha-256`** cho kết nối mạng/TCP (không dùng `trust` hay `md5`) và kiểm tra `SHOW password_encryption;` trả về `scram-sha-256`.
2. **Tạo secret đích trên AWS Secrets Manager** (nếu chọn Phương án A):
   ```bash
   aws secretsmanager create-secret \
     --region ap-southeast-1 \
     --name arenapulse/prod/postgres/dba-admin \
     --description "ArenaPulse PostgreSQL DBA admin credentials (30-day rotation)"
   ```
   Cấp quyền IAM tối thiểu cho EC2 instance role: chỉ `secretsmanager:PutSecretValue` (và `kms:GenerateDataKey`/`kms:Encrypt` nếu dùng KMS CMK) trên đúng ARN secret này.
3. **Chạy bootstrap tách role** (idempotent, không ảnh hưởng dữ liệu hay user `postgres` hiện tại):
   ```bash
   docker exec -i yield_engine_postgres psql -v ON_ERROR_STOP=1 -U postgres -d yield_engine \
     -v app_db='yield_engine' < scripts/ops/postgres-rotation/bootstrap_roles.sql
   ```
4. **Chạy thử `--dry-run` và xoay lần đầu cho DBA** (không làm gián đoạn ứng dụng):
   ```bash
   sudo mkdir -p /opt/arenapulse/state /opt/arenapulse/secrets && sudo chmod 700 /opt/arenapulse/state /opt/arenapulse/secrets
   sudo python3 /opt/arenapulse/scripts/ops/postgres-rotation/rotate_pg_password.py \
     --mode dba --role arenapulse_dba_admin --docker-container yield_engine_postgres \
     --store aws-secrets-manager --aws-secret-id arenapulse/prod/postgres/dba-admin \
     --state-file /opt/arenapulse/state/pg-rotate-dba-admin.json --dry-run

   # Xoay thật lần đầu (--force cho lần cấp mật khẩu khởi tạo):
   sudo python3 /opt/arenapulse/scripts/ops/postgres-rotation/rotate_pg_password.py \
     --mode dba --role arenapulse_dba_admin --docker-container yield_engine_postgres \
     --store aws-secrets-manager --aws-secret-id arenapulse/prod/postgres/dba-admin \
     --state-file /opt/arenapulse/state/pg-rotate-dba-admin.json --force
   ```
   *(Lặp lại tương tự nếu bạn muốn xoay riêng thêm `arenapulse_dba_viewer` cho tài khoản chỉ đọc.)*
5. **Cài đặt và bật systemd timer tự động 30 ngày**:
   ```bash
   sudo cp deploy/postgres-rotation/arenapulse-pg-rotate-dba.* /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now arenapulse-pg-rotate-dba.timer
   sudo systemctl list-timers 'arenapulse-pg-rotate*'
   ```
6. **Chuyển đổi tài khoản ứng dụng sang dual-slot (tùy chọn sau khi DBA ổn định)**:
   - Thêm systemd drop-in cho `arenapulse-backend` trỏ `EnvironmentFile=/opt/arenapulse/config/postgres-app.env` (mode `0600`).
   - Chạy lần đầu với `--mode app-dual --force` (có `--reload-cmd` và `--healthcheck-cmd`) để chuyển sang `arenapulse_app_a`, sau đó bật `arenapulse-pg-rotate-app.timer`.
7. **Kiểm tra trạng thái bất kỳ lúc nào (chỉ đọc)**:
   ```bash
   sudo python3 /opt/arenapulse/scripts/ops/postgres-rotation/rotate_pg_password.py \
     --mode dba --role arenapulse_dba_admin --docker-container yield_engine_postgres \
     --state-file /opt/arenapulse/state/pg-rotate-dba-admin.json --status
   ```

---

## 5. Xử lý sự cố & Break-glass

- **Job xoay DBA lỗi ở ngày thứ 30**: Mật khẩu cũ vẫn còn hiệu lực thêm **5 ngày ân hạn** (`grace-days=5`), đủ thời gian kiểm tra `journalctl -u arenapulse-pg-rotate-dba.service` và chạy lại `--force`.
- **Job xoay App dual-slot gặp lỗi healthcheck**: Script **tự động khôi phục** file `postgres-app.env` cũ, restart lại service và khóa (`NOLOGIN`) slot dự phòng bị lỗi.
- **Khẩn cấp quên/mất mật khẩu DBA**: Đăng nhập cục bộ vào EC2 qua SSH → `docker exec -it yield_engine_postgres psql -U postgres` (superuser cục bộ) → chạy lại `rotate_pg_password.py --mode dba --force`.

---

## 6. Bằng chứng kiểm thử cô lập (PostgreSQL 18)

Script kiểm thử tự động: [`scripts/qa/postgres-rotation/test_rotation_e2e.py`](../scripts/qa/postgres-rotation/test_rotation_e2e.py).
Mỗi lần chạy khởi tạo một cụm PostgreSQL 18 cô lập trong thư mục tạm, ép `scram-sha-256` trong `pg_hba.conf`, bật `log_statement = 'all'`, và xác minh:
1. Tách quyền DBA viewer/admin (xem được toàn bộ DBs trong `pg_database`, không có `SUPERUSER`) và App dual-slot (chỉ truy cập được `yield_engine`, bị chặn `CREATE DATABASE`).
2. Xoay DBA lần 1 → đăng nhập thành công bằng mật khẩu mới & xem hết danh sách DB, mật khẩu cũ bị từ chối, `rolvaliduntil` được thiết lập đúng +35 ngày, file secret có quyền `0600`.
3. Chạy lại ngay lập tức → `skipped_not_due` (không xoay thừa trước 30 ngày).
4. Tua state quá 30 ngày → tự động xoay lần 2, mật khẩu lần 1 bị từ chối, mật khẩu lần 2 đăng nhập thành công.
5. Xoay App dual-slot `arenapulse_app_a` → `arenapulse_app_b` → cập nhật file `.env` nguyên tử, slot B đọc/ghi thành công, slot A bị khóa `NOLOGIN`.
6. Giả lập lỗi healthcheck khi xoay `b` → `a` → xác nhận **rollback tự động** giữ nguyên file `.env` ở slot B, khóa slot A lỗi, slot B vẫn đăng nhập & truy vấn bình thường.
7. Quét toàn bộ `postgres.log` (`log_statement = 'all'`) và state JSON → **0 mật khẩu plaintext bị ghi ra log hay metadata**.
