# Kiến trúc Thư mục Frontend (`frontend/src`)

Dự án Frontend được tổ chức theo mô hình **Tách biệt Thiết bị (`web/` vs `mobile/`) + Phân hệ Nghiệp vụ theo từng Vai trò (`roles/`) + Lõi Dùng chung (`shared/`)**, kèm Path Alias chuẩn trong `tsconfig.json` và `vite.config.ts` (`@web/*`, `@mobile/*`, `@shared/*`) để dễ tra cứu và debug nhanh.

```text
frontend/src/
├── main.tsx                          # Điểm khởi chạy ứng dụng React
├── App.tsx                           # Trạng thái phiên & kết nối WebAppShell + MobileAppShell
├── index.css                         # Tailwind v4 & biến giao diện gốc
│
├── web/                              # NỀN TẢNG WEB / DESKTOP
│   ├── layouts/                      # Bố cục khung Web (Header nổi, Hover Thông báo, Footer)
│   │   ├── WebAppShell.tsx
│   │   ├── FairwayHeader.tsx
│   │   └── WebFooter.tsx
│   └── roles/                        # Hệ thống nghiệp vụ tách riêng từng Role trên Web
│       ├── user/                     # [ROLE: USER] Sàn đặt sân, Chọn chỗ 2D/3D, Vé QR/PIN, Tài khoản
│       │   ├── pages/
│       │   └── components/
│       ├── lessor/                   # [ROLE: MANAGER] Cổng Chủ sân, Setting Sân & Mô hình, Định giá Yield
│       │   ├── pages/
│       │   └── components/
│       ├── staff/                    # [ROLE: STAFF] Quầy Soát QR/PIN, Mặt bằng Ca sân Trực tiếp, Lịch tuần
│       │   └── components/
│       ├── accountant/               # [ROLE: ACCOUNTANT] Kiểm toán Sổ cái Kép, VietQR, VNPAY QueryDR/Refund, Thuế KYC
│       │   └── components/
│       ├── admin/                    # [ROLE: ADMIN] Điều hành Toàn sàn, Tài khoản RBAC, Duyệt KYC & Đối tác
│       │   └── components/
│       └── auth/                     # Đăng nhập & Định tuyến Không gian Nội bộ theo Role
│
├── mobile/                           # NỀN TẢNG MOBILE / TOUCH VIEWPORT
│   ├── hooks/
│   │   └── useViewportDevice.ts      # Nhận diện nhanh Mobile / Tablet / Desktop khi debug
│   ├── layouts/                      # Bố cục khung Mobile riêng biệt
│   │   ├── MobileAppShell.tsx
│   │   ├── MobileBottomTabBar.tsx    # Thanh điều hướng đáy màn hình cảm ứng
│   │   └── MobileHeaderDrawer.tsx    # Ngăn kéo Menu di động
│   └── roles/                        # Cấu hình điều hướng & màn hình Mobile riêng từng Role
│       ├── user/                     # Lịch tuần & Agenda Mobile cho USER + userMobileNav
│       ├── lessor/                   # lessorMobileNav (MANAGER)
│       ├── staff/                    # staffMobileNav (STAFF: Soát QR, Ca hôm nay, Đơn đặt...)
│       ├── accountant/               # accountantMobileNav (ACCOUNTANT: Sổ cái, Đối soát, Hoa hồng...)
│       └── admin/                    # adminMobileNav (ADMIN)
│
└── shared/                           # TẦNG DÙNG CHUNG ĐỘC LẬP THIẾT BỊ
    ├── api/marketplaceApi.ts         # Toàn bộ kết nối REST Backend
    ├── types/marketplace.ts          # Hợp đồng kiểu dữ liệu TypeScript
    ├── hooks/useChatSocket.ts        # Kết nối Socket.IO Realtime Chat
    ├── data/                         # Dữ liệu khởi tạo & dịch vụ mẫu
    ├── utils/                        # Tiện ích lịch Việt Nam & kiểm tra MST Modulo-11 / pháp lý
    ├── assets/payments/              # Logo cổng thanh toán VietQR, MoMo, VNPAY
    └── components/
        ├── ui/                       # Design system (Button, PillSelect, Motion, Logo)
        ├── court-floor/              # Engine dựng mặt bằng sân 2D/3D (CourtFloorCanvas & Markings)
        ├── chat/                     # Không gian Messenger Realtime dùng chung
        └── notifications/            # Trung tâm Thông báo đa vai trò (RoleNotificationCenter)
```

## Quy ước Debug Nhanh
1. **Lỗi bố cục Header / Footer trên máy tính** → kiểm tra `src/web/layouts/`.
2. **Lỗi thanh điều hướng đáy / ngăn kéo menu / lịch cảm ứng trên điện thoại** → kiểm tra `src/mobile/`.
3. **Lỗi nghiệp vụ riêng của một Role** → mở đúng thư mục `src/web/roles/<role>/` (`user`, `lessor`, `staff`, `accountant`, `admin`).
4. **Lỗi API, Socket.IO Chat, Trung tâm Thông báo hoặc Engine mặt bằng 2D/3D** → kiểm tra `src/shared/`.

