# ArenaPulse vNext — AWS Organization và Nearby Court Discovery

**Trạng thái:** thiết kế đã duyệt để review, chưa tạo AWS account/resource và chưa triển khai mã nguồn.

**Ngày thiết kế:** 03/12/2026 (UTC+7).

## Mục tiêu

vNext bổ sung khả năng tìm các sân đang đăng cho thuê gần vị trí hiện tại của user. User phải chủ động cấp quyền vị trí; hệ thống chỉ xử lý tọa độ cho request hiện tại, trả về khoảng cách gần đúng và không lưu vị trí GPS thô của user.

Bản thiết kế dùng chính các thành phần ArenaPulse đang có để giữ chi phí hạ tầng mới ở mức thấp nhất:

- PostgreSQL hiện có lưu `tenants.latitude` và `tenants.longitude`.
- `CourtDiscoveryService` mở rộng với bounding-box prefilter, Haversine distance, radius filter, sort và pagination.
- Redis hiện có chỉ dùng cache kết quả ngắn hạn khi cần.
- Không thêm Amazon Location, OpenSearch, Lambda, RDS mới, EC2 mới hoặc dịch vụ bản đồ trong baseline developer.

## Sơ đồ Draw.io

Mở file bằng Draw.io Integration trong VS Code hoặc [app.diagrams.net](https://app.diagrams.net/):

- [ArenaPulse-vNext-AWS2026.drawio](assets/architecture-vnext-2026-12-03/ArenaPulse-vNext-AWS2026.drawio)

File có hai trang:

1. **AWS Organization • AWS 2026 icons** — management account, OUs, developer/tester/production account, SCP, Budgets, S3 Object Lock và promotion gate.
2. **Nearby Court Discovery • AWS 2026 icons** — user consent, CloudFront, API Gateway, EC2/Spring Boot, PostgreSQL, Redis và response results.

### Xem nhanh AWS Organization

![AWS Organization, các OU và ranh giới developer/tester/production](assets/architecture-vnext-2026-12-03/aws-organization-overview.svg)

### Xem nhanh Nearby Court Discovery

![Luồng tìm sân gần user với vị trí theo consent và PostgreSQL/Redis hiện có](assets/architecture-vnext-2026-12-03/nearby-discovery-overview.svg)

## AWS Organization

```text
AWS Organization
├── Management account
│   ├── AWS Organizations
│   ├── AWS Budgets: cảnh báo chi phí, không phải hard spending cap
│   └── SCP guardrails: chặn hành động phá hủy trên member accounts
├── Non-production OU
│   ├── Developer account
│   │   ├── Local Docker/Spring Boot/disposable database là baseline
│   │   └── Developer S3 artifacts: Versioning + Object Lock Governance
│   └── Tester account
│       └── Seeded fixtures, không ghi production, không giao dịch thật
└── Production OU
    └── Existing production account, promotion thủ công sau tester sign-off
```

SCP phải chặn tối thiểu `s3:DeleteBucket`, xóa object/version và các hành động bypass Object Lock trên bucket developer. Object Lock chỉ bảo vệ object trong thời gian retention; lifecycle, dung lượng, request và version vẫn phải được tính chi phí.

## Nearby Court Discovery flow

1. Web/mobile xin consent và đọc tọa độ hiện tại.
2. Client gửi tọa độ cùng radius/filter đến endpoint nearby mới.
3. API validate consent, range tọa độ, radius, page size và rate limit.
4. Service lọc bounding box trước, tính khoảng cách Haversine, giữ các listing `PUBLISHED`/`ACTIVE`, sort theo khoảng cách và phân trang.
5. Response chỉ trả listing công khai, địa chỉ và khoảng cách gần đúng; không trả hoặc lưu raw GPS sau request.

Các query phải parameterized và được benchmark trên seeded data trước khi bật production. Radius và page size phải có giới hạn cứng ở backend.

## Chi phí và điều kiện triển khai

Mục tiêu là **zero new managed-service cost trong developer baseline**, không phải cam kết hóa đơn AWS tuyệt đối bằng 0. AWS Organizations không có phí riêng, nhưng account/resource thành viên vẫn có thể phát sinh phí; Budgets chỉ cảnh báo hoặc thực thi action theo cấu hình, không thay thế billing hard cap. Việc gia nhập Organization cũng có thể thay đổi account plan.

Để giữ baseline gần 0đ:

- chạy runtime developer bằng Docker trên máy dev;
- không chạy compute AWS thường trực cho vNext;
- để bucket developer rỗng khi chưa có artifact cần khóa;
- chỉ bật Object Lock cho artifact có retention đã được duyệt;
- đặt cảnh báo budget ở management account và review usage trước mọi upload/deploy.

Tham khảo tài liệu chính thức: [AWS Organizations pricing](https://docs.aws.amazon.com/organizations/latest/userguide/pricing.html), [AWS account migration](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_account_migration.html), [S3 Object Lock](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html), [S3 pricing](https://aws.amazon.com/s3/pricing/).

## Promotion gates

Thiết kế này chưa cho phép triển khai tự động. Trước khi tạo resource hoặc sửa code cần có:

1. xác nhận account/OU và payment/budget boundary;
2. review IAM/SCP policy bằng policy simulator trên account developer;
3. test nearby query trên database cô lập với fixture tọa độ;
4. kiểm tra privacy contract, rate limit và không lưu raw GPS;
5. tester sign-off;
6. approval riêng cho production rollout.

