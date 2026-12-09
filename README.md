<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-overview-2026-12-04/arenapulse-logo-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/architecture-overview-2026-12-04/arenapulse-logo-light.png" />
    <img src="docs/assets/architecture-overview-2026-12-04/arenapulse-logo-light.png" alt="ArenaPulse" width="340" />
  </picture>
</p>

<h1 align="center">ArenaPulse</h1>
<p align="center"><strong>Dynamic Pricing & Yield Management Engine</strong></p>
<p align="center">Nền tảng cho thuê sân thể thao · Tồn kho theo ca · Giá động · Vận hành theo vai trò</p>
<p align="center">
  <a href="https://arenapulse.online">Website</a> ·
  <a href="#kiến-trúc-hệ-thống">Kiến trúc hệ thống</a> ·
  <a href="#kiến-trúc-aws--cicd">Kiến trúc AWS &amp; CI/CD</a> ·
  <a href="docs/assets/architecture-overview-2026-12-04/ArenaPulse-Architecture.drawio">Draw.io source</a>
</p>

ArenaPulse kết nối người thuê với các cơ sở thể thao, quản lý lịch sân, báo giá, giữ chỗ, checkout, check-in và đối soát. Backend tổ chức theo **Controller → Service → Repository**, sử dụng PostgreSQL làm nguồn dữ liệu nghiệp vụ chính.

## Kiến trúc hệ thống

Luồng ứng dụng từ Web/Mobile đến backend, dữ liệu và các hệ thống tích hợp. MongoDB và gửi SMTP/SMS phụ thuộc cấu hình; tính năng **Gần tôi** đang ở source local, chưa phát hành production.

[![Kiến trúc hệ thống ArenaPulse](docs/assets/architecture-overview-2026-12-04/system-architecture.png)](docs/assets/architecture-overview-2026-12-04/system-architecture.svg)

[Phóng to SVG](docs/assets/architecture-overview-2026-12-04/system-architecture.svg) · [Chỉnh sửa bằng Draw.io](docs/assets/architecture-overview-2026-12-04/ArenaPulse-Architecture.drawio)

## Kiến trúc AWS & CI/CD

Sơ đồ hạ tầng và luồng phát hành theo các biên bản triển khai và pipeline hiện có:
- **Runtime AWS (`ap-southeast-1`):** **CloudFront → S3 (OAC)** cho Web; **CloudFront → EC2/nginx** cho API (`arenapulse-backend` systemd) và Socket.IO. PostgreSQL/Redis là các kho ứng dụng hiện có; không mặc định chúng là RDS/ElastiCache.
- **CI/CD ([`Jenkinsfile`](Jenkinsfile)):** **GitHub (`main`) → Jenkins LTS (Docker, JDK 21)** tự động quét thay đổi (`Poll SCM H/5`), build Backend (`Maven 3.9`) + Frontend (`Node 22`), lưu artifact JAR và dừng tại **Manual Release Gate** (`Approve Deploy`, tự động `SKIP` sau 10 phút) trước khi chạy `DRY_RUN_CHECK`, đẩy Web lên **S3 + CloudFront invalidation** qua **AWS IAM scoped user**, hoặc đẩy JAR qua **SSH/SCP** lên **EC2**.

[![Kiến trúc triển khai AWS và CI/CD của ArenaPulse](docs/assets/architecture-overview-2026-12-04/aws-deployment.png)](docs/assets/architecture-overview-2026-12-04/aws-deployment.svg)

[Phóng to SVG](docs/assets/architecture-overview-2026-12-04/aws-deployment.svg) · [Jenkinsfile](Jenkinsfile) · [Nguồn và phạm vi xác minh](docs/architecture-overview-2026-12-04.md)

### AWS Organization vNext — đề xuất

Thiết kế tách **Management**, **Developer**, **Tester** và **Production**. Chưa tạo Organization/OU/account hoặc bucket theo bản thiết kế này. Developer dùng runtime local; S3 Versioning/Object Lock chỉ áp dụng khi cần lưu artifact và đã xem xét chi phí.

[![Thiết kế AWS Organization với Developer, Tester và Production](docs/assets/architecture-overview-2026-12-04/aws-organization.png)](docs/assets/architecture-overview-2026-12-04/aws-organization.svg)

**Chi phí:** không cam kết hóa đơn AWS bằng 0. Tài nguyên thành viên vẫn có thể tính phí; Budgets không phải trần hóa đơn cứng. Object Lock giữ object theo retention, không miễn phí storage/request. [Ranh giới và điều kiện triển khai](docs/architecture-overview-2026-12-04.md#aws-organization-vnext).

Cả ba hình được xuất từ **Draw.io Integration và bộ stencil AWS đã cài**, có nguồn `.drawio` để sửa tiếp. Ảnh PNG hiển thị trực tiếp trên GitHub; bấm ảnh để mở SVG đầy đủ.

## Chức năng chính

| Nhóm | Chức năng |
| --- | --- |
| Khám phá sân | Tìm sân công khai, bộ môn, thể thức, kiểu thuê và thông tin cơ sở |
| Giá và tồn kho | Giá động theo thời gian/nhu cầu; báo giá có token ký; giữ chỗ bằng transaction |
| Đặt sân | Chọn ca, kiểm tra tồn kho, chọn sân vật lý và theo dõi lịch thuê |
| Checkout | payOS theo cấu hình; trả trực tiếp tại sân hiển thị đầy đủ giá thuê |
| Vận hành | Check-in QR/PIN, nhân viên, chủ sân và các cổng quản trị theo quyền |
| Tài chính | Sổ cái, hoa hồng, báo cáo và đối soát; từng luồng cần acceptance riêng |
| vNext local | “Gần tôi”, bán kính 1–50 km, khoảng cách ước tính, danh sách gần nhất và chỉ đường |

**Trạng thái source ≠ production.** Các bản phát hành được xác minh bằng artifact/manifest riêng; nhánh GitHub và thay đổi local không tự chứng minh mã đang chạy trên website. Không suy ra thu tiền thật, gửi OTP thật hoặc payout từ QR, redirect hay một HTTP 200.

## Gần tôi — bản phát triển local

Người dùng chọn **Gần tôi** trong danh sách cho thuê, cho phép định vị một lần và chọn bán kính. Backend lọc sân công khai trước khi tính khoảng cách, sắp gần nhất trước rồi phân trang. Nút **Chỉ đường** mở Google Maps với điểm đến là tọa độ cơ sở.

- Vị trí chỉ giữ trong bộ nhớ của phiên tìm; quá 5 phút cần quét lại.
- Khoảng cách là ước tính đường chim bay; tọa độ cơ sở cần được xác nhận thực tế.
- Tìm gần không bảo đảm có ca trống hoặc giá đã được giữ; bước đặt sân vẫn kiểm tra lại.
- Bản đồ nhiều marker nhúng trong ứng dụng và native Expo chưa nằm trong bản local này.
- Kiểm chứng local đã ghi nhận: **29 kiểm thử backend** trên PostgreSQL 16/18, **15 kịch bản trình duyệt** và Web build đạt. Đây không phải acceptance production.

## Stack

| Lớp | Công nghệ |
| --- | --- |
| Backend | Java 17 · Spring Boot 3.3 · JPA/JDBC · Flyway |
| Web | React · TypeScript · Vite · Tailwind CSS |
| Native mobile | Expo · React Native · TypeScript |
| Dữ liệu | PostgreSQL 16 · Redis · Caffeine |
| Tìm kiếm / read model | PostgreSQL canonical; Elasticsearch tùy cấu hình |
| Realtime | Node.js · Socket.IO |
| CI/CD | Jenkins LTS (Docker) · Maven 3.9 · Node 22 · AWS CLI v2 · SSH/SCP |
| Adapter tùy chọn | MongoDB · SMTP/SMS theo cấu hình |

## Chạy local

Yêu cầu: Java 17, Maven, Node.js/npm và Docker. Từ thư mục gốc:

```bash
cp .env.example .env
# Điền cấu hình local phù hợp; không dùng credential production.
docker compose up -d
mvn spring-boot:run
```

Mỗi dịch vụ giao diện chạy ở một terminal riêng, cũng bắt đầu từ thư mục gốc:

```bash
# Web
npm --prefix frontend ci
npm --prefix frontend run dev

# Native mobile, tùy chọn
npm --prefix mobile ci
npm --prefix mobile start

# Realtime, tùy chọn
npm --prefix realtime ci
node realtime/chat-socket-server.mjs
```

## Kiểm thử và nguyên tắc nghiệp vụ

```bash
mvn test
npm --prefix frontend run build
npm --prefix mobile run typecheck
```

Dùng database cô lập và payment fixtures cho kiểm thử. **Booking được xác nhận, tiền đã thu và tiền đã chi cho đối tác là ba sự kiện riêng.** QR/redirect không phải bằng chứng thu tiền; giá thuê trả tại sân không trở thành 0 chỉ vì không thu online. Không commit `.env`, secrets, OTP hoặc dữ liệu khách hàng.

## Tài liệu

- [Giải thích ba sơ đồ, nguồn và giới hạn](docs/architecture-overview-2026-12-04.md)
- [Draw.io — System / AWS deployment / Organization](docs/assets/architecture-overview-2026-12-04/ArenaPulse-Architecture.drawio)
- [Handoff hệ thống và thanh toán](docs/arena-current-system-2026-11-30.md) — đọc ngày và phạm vi của từng quan sát
- [Workflow thanh toán thuê sân](docs/rental-payment-workflow.md)
- [Xác minh liên hệ checkout](docs/checkout-contact-verification.md)
- [Danh mục nhánh và chức năng](docs/feature-branches.md)
- [Android / Google Play readiness](docs/android-play-readiness-2026-12-01.md)
