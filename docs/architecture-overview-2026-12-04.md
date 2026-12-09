# ArenaPulse — kiến trúc hệ thống và AWS

Ngày cập nhật tài liệu: **04/12/2026, giờ Việt Nam**. Ba sơ đồ là tài liệu kiến trúc, không tạo hoặc triển khai hạ tầng. Bản này được chuẩn bị để hiển thị trực tiếp trong README GitHub.

## Kiến trúc hệ thống

![Kiến trúc hệ thống](assets/architecture-overview-2026-12-04/system-architecture.png)

1. React Web và Expo/React Native gọi REST API qua HTTPS.
2. Controller và tầng xác thực kiểm tra request; service thực hiện nghiệp vụ khám phá sân, giá, booking, tài chính, tài khoản và vận hành.
3. Repository JPA/JDBC làm việc với PostgreSQL; transaction bảo vệ các cập nhật tồn kho/booking. Flyway quản lý schema.
4. Redis hỗ trợ session/replay/cache theo cấu hình; MongoDB là adapter tùy chọn. Media/KYC có filesystem adapter, không mặc định là S3.
5. payOS, Google OAuth và gửi SMTP/SMS là tích hợp bên ngoài. Provider được cấu hình không chứng minh luồng gửi hoặc giao dịch thật đã hoàn tất.

Đây là sơ đồ logic. Nó không tuyên bố mọi service/source local đã có trong artifact production. Tính năng “Gần tôi” được ghi riêng là **local vNext**.

## Kiến trúc triển khai AWS & CI/CD

![Kiến trúc AWS và CI/CD](assets/architecture-overview-2026-12-04/aws-deployment.png)

- **CI/CD (`Jenkinsfile`):** Jenkins LTS chạy trong Docker (JDK 21, Maven 3.9, Node 22, AWS CLI v2) kết nối GitHub qua SSH Deploy Key, tự động quét nhánh `main` (`Poll SCM H/5`), đóng gói JAR + `frontend/dist` và yêu cầu duyệt tay tại **Manual Release Gate** (`SKIP` / `DRY_RUN_CHECK` / `FRONTEND_S3` / `BACKEND_EC2`).
- **Deploy Web (`CD-1`):** Dùng **AWS IAM scoped user** (chỉ cấp quyền `s3:ListBucket/GetObject/PutObject` cho bucket Web và `cloudfront:CreateInvalidation/GetInvalidation`) để đồng bộ `assets/` immutable (không `--delete`), cập nhật `index.html` (`no-cache`) và xoá cache CloudFront.
- **Deploy Backend (`CD-2`):** Dùng SSH/SCP tải JAR lên EC2, tự động backup JAR cũ trước khi thay thế và restart service `arenapulse-backend`.
- CloudFront cung cấp HTTPS tại `arenapulse.online`; certificate ACM cho edge nằm ở `us-east-1` theo biên bản hạ tầng.
- Web build ở S3 được CloudFront truy cập qua origin access control.
- `/api/*` và `/socket.io/*` được chuyển tới EC2/nginx. Spring Boot JAR và Node/Socket.IO là các runtime ứng dụng.
- PostgreSQL và Redis là các thành phần ứng dụng hiện có. Các biên bản không cho phép tự đổi nhãn chúng thành RDS hoặc ElastiCache.
- Sơ đồ không thêm API Gateway, Amazon Location hoặc Lambda. Nó cũng không vẽ VPC/subnet/security-group topology chưa được xác minh ở mức chi tiết đó.

Phạm vi dữ liệu: source hiện có cùng các quan sát release đã ghi ngày 30/11–03/12/2026. Đây không phải kiểm kê AWS trực tiếp ngày 04/12. [Handoff hệ thống](arena-current-system-2026-11-30.md) lưu các quan sát theo ngày; trạng thái mới hơn phải được đối chiếu manifest trước khi rollout.

Các báo cáo local được dùng làm nguồn khi dựng sơ đồ: `docs/deployment-web-2026-12-02.md`, `docs/deployment-mobile-web-2026-12-03.md`, `docs/deployment-error-code-2026-12-03.md`. Các tên này là tham chiếu provenance; publication tài liệu hiện tại không đồng nghĩa đã đồng bộ toàn bộ báo cáo và mã phát hành lên GitHub.

## AWS Organization vNext

![Đề xuất Organization](assets/architecture-overview-2026-12-04/aws-organization.png)

| Ranh giới | Vai trò dự kiến |
| --- | --- |
| Management account | Organizations, chính sách và theo dõi chi phí; tách khỏi workload |
| Non-production OU / Developer account | Phát triển local bằng Docker và database tạm; AWS artifact khi cần |
| Non-production OU / Tester account | Acceptance bằng fixtures, tách credential và dữ liệu production |
| Production OU / Production account | Hệ thống thật, promotion thủ công sau tester sign-off |

**Trạng thái: đề xuất, chưa provision.** Sơ đồ không chứng minh account production hiện đã tham gia Organization. Trước khi thực hiện cần xác minh account plan, OU/account IDs, IAM/SCP, retention, chi phí dự kiến và điều kiện phát hành.

AWS Organizations không thu phí riêng cho dịch vụ Organizations; tài nguyên member account vẫn có thể bị tính phí. Budgets không phải billing hard cap. S3 Object Lock bảo vệ version theo retention và cần Versioning; nó không miễn chi phí lưu trữ/requests. Runtime developer local giúp tránh thêm compute AWS; không cam kết tổng hóa đơn 0đ.

Tài liệu tham khảo: [Organizations pricing](https://docs.aws.amazon.com/organizations/latest/userguide/pricing.html), [S3 Object Lock](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html), [AWS Budgets](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html).

## Nguồn Draw.io và xuất hình

[**ArenaPulse-Architecture.drawio**](assets/architecture-overview-2026-12-04/ArenaPulse-Architecture.drawio) có ba trang: **System Architecture**, **AWS Deployment Architecture**, **AWS Organization · Proposed**. Mở bằng Draw.io Integration trong VS Code hoặc diagrams.net.

Hình được render bằng `viewer-static.min.js` và `stencils.min.js` của extension Draw.io Integration **đã cài**, không phải tranh AI hoặc biểu tượng vẽ giả. Bộ stencil có 1.050 AWS shapes; tất cả shape được tham chiếu đều được kiểm tra tồn tại trước export. Xem [export manifest](assets/architecture-overview-2026-12-04/export-manifest.json).

- PNG 2×: nhúng trực tiếp README.
- SVG: bấm ảnh để phóng to.
- `.drawio`: nguồn editable, giữ shapes và connectors.
- `build_drawio.py`: dựng lại các model XML native.
- `render_drawio.mjs`: export bằng engine Draw.io cục bộ và Chromium profile riêng.

Đây là thay đổi tài liệu. Không push/deploy thay đổi ứng dụng chưa được review và không thực hiện AWS/payment/database business writes trong publication này.
