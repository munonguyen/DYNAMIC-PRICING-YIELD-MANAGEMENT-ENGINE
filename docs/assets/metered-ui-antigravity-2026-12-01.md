# Báo cáo UI Preview Thuê sân tính giờ thực tế & Voucher (Antigravity)

Ngày thực hiện: **01/12/2026** • Hợp đồng tham chiếu: [contracts/metered-rental/README.md](../../contracts/metered-rental/README.md)

## 1. Phạm vi tệp đã tạo / chỉnh sửa

Tất cả thành phần đều là additive controlled components + preview sử dụng dữ liệu fixture cục bộ, không gọi API thanh toán thật, không sửa checkout/QR/i18n/domain/package hiện có và giữ nguyên hành vi mặc định.

### Web (`frontend/`)
- `frontend/src/shared/components/metered-rental/types.ts` — định nghĩa cục bộ `Phase`, `FundingState`, `RefundStatus`, `VoucherStatus`, `MeteredRentalView`, `LessorMeteredSettings`, `StaffTerminalState` cùng helper định dạng tiền VND và giờ `Asia/Ho_Chi_Minh`.
- `frontend/src/shared/components/metered-rental/VoucherEntryCard.tsx` — ô nhập voucher có nhãn truy cập (`label`/`aria`), nút `Áp dụng`/`Gỡ mã`, các trạng thái `CHECKING` (ẩn/xóa giảm giá tạm), `RESERVED`, `APPLIED`, `INVALID`, `EXPIRED`, `INELIGIBLE`, phạm vi mẫu `ARENA50` (`>=200.000₫`, không cộng dồn, trừ dịch vụ phụ) và ghi nhận `PLATFORM`/`VENUE`.
- `frontend/src/shared/components/metered-rental/CustomerMeteredRentalView.tsx` — luồng Khách hàng (`Thuê theo giờ thực tế`, `100.000₫/giờ`, mốc `21:00` chọn trần `2h/3h/4h → 01:00`, trả trước `400.000₫` tách biệt với tạm tính/tổng cuối), trạng thái `READY` (`Chờ nhân viên quét để bắt đầu`, khung minh họa `KHÔNG QUÉT ĐƯỢC`), `ACTIVE` (đồng hồ hiển thị ước tính, cảnh báo sắp chạm trần trả trước, công bố thoát app/mất mạng/chạy nền không dừng tính giờ, nút `Nhân viên quét kết thúc`), và bảng kê `COMPLETED`/`REVIEW_REQUIRED` (`3h = 300.000₫`, `-50.000₫` = `250.000₫`, trả trước `400.000₫` ⇒ `150.000₫` phân biệt `Chờ hoàn` / `Đang hoàn` / `Đã hoàn có xác nhận` / `Cần đối soát`).
- `frontend/src/shared/components/metered-rental/StaffMeteredTerminal.tsx` — quầy Nhân viên tách biệt hoàn toàn nút `Bắt đầu thuê (START)` và `Kết thúc thuê (STOP)` với hộp xác nhận riêng, bảng kê máy chủ chi tiết trước khi STOP, khóa nút đang gửi/trùng lặp, báo thiếu tiền trả trước, sai cơ sở và mất mạng.
- `frontend/src/shared/components/metered-rental/LessorMeteredSettingsCard.tsx` — xem trước cấu hình Chủ sân (`FIXED_SLOT` vs `METERED`, đơn giá/giờ, block `60` giây, tối thiểu `60` giây, thời lượng tối đa, trần giờ `01:00`, bật/tắt trả trước xác thực) kèm cam kết giữ nguyên `FIXED_SLOT`.
- `frontend/src/shared/components/metered-rental/index.ts` — barrel export.
- `frontend/metered-rental-preview.html` & `frontend/src/previews/metered-rental.tsx` — trang xem trước dev-only có banner cố định `BẢN XEM TRƯỚC — chưa kết nối thanh toán`.

### React Native (`mobile/`)
- `mobile/src/components/metered-rental/types.ts`
- `mobile/src/components/metered-rental/VoucherEntryCard.tsx`
- `mobile/src/components/metered-rental/CustomerMeteredRentalView.tsx`
- `mobile/src/components/metered-rental/StaffMeteredTerminal.tsx`
- `mobile/src/components/metered-rental/LessorMeteredSettingsCard.tsx`
- `mobile/src/components/metered-rental/index.ts`
- `mobile/src/screens/MeteredRentalPreviewScreen.tsx`
- `mobile/App.tsx` — cổng chỉ kích hoạt trong dev: `__DEV__ && process.env.EXPO_PUBLIC_METERED_RENTAL_PREVIEW === '1'`.

## 2. Hướng dẫn mở preview

### Web (chế độ dev, không cần đăng nhập)
```bash
cd /Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/frontend
npm run dev -- --port 5174
```
Mở trình duyệt tại: `http://localhost:5174/metered-rental-preview.html` (chuyển kịch bản 1→7 và 3 vai trò ngay trên thanh điều khiển). Route này chỉ phục vụ từ Vite dev server, không gộp vào `dist/` production.

### React Native / Expo (chỉ chế độ `__DEV__`)
```bash
cd /Users/munonguyen/Downloads/DYNAMIC-PRICING-YIELD-MANAGEMENT-ENGINE/mobile
EXPO_PUBLIC_METERED_RENTAL_PREVIEW=1 npx expo start -c --go --lan
```
Khi tắt biến `EXPO_PUBLIC_METERED_RENTAL_PREVIEW=1` (hoặc chạy build production), ứng dụng mở thẳng `RootNavigator` mặc định như cũ.

## 3. Bằng chứng kiểm tra thực tế

| Hạng mục | Lệnh / Cách kiểm tra | Kết quả quan sát |
| --- | --- | --- |
| Frontend TS + Vite build | `cd frontend && npm run build` (`tsc -b && vite build`) | Exit `0` (`✓ built in 5.29s`, 2253 modules) |
| Mobile TypeScript | `cd mobile && npm run typecheck` (`tsc --noEmit`) | Exit `0` (0 lỗi) |
| Metro bundle iOS & Android | `cd mobile && HOME=/tmp/expo-home EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_METERED_RENTAL_PREVIEW=1 npx expo export --platform ios --platform android --output-dir /tmp/arena-metered-export-final` | Exit `0` — iOS `.hbc` 3.2MB (904 modules, 4263ms), Android `.hbc` 3.2MB (958 modules, 7457ms) |
| Web Responsive & DOM via Chrome CDP | Khởi chạy `npx vite --host 127.0.0.1 --port 5175 --strictPort`, kiểm tra `http://127.0.0.1:5175/metered-rental-preview.html` qua CDP tại `1440px`, `390px`, `360px` | `vw === sw` tại `1440`, `390`, `360` (`bad: 0` phần tử tràn ngang); thử tương tác voucher `OLD50` (`Mã đã hết hạn`), `VIP300K` (`Chưa đủ điều kiện tối thiểu`), `KHONGTONTAI` (`Mã không hợp lệ`), `ARENA50` (`Tạm giữ ưu đãi`) và hộp thoại STOP 3h=300k/50k/400k/150k đều trả `True` |

### Ảnh chụp màn hình kiểm chứng
- `docs/assets/metered-ui-antigravity-2026-12-01/web-1440x1800.png` — Desktop 1440px kịch bản hoàn tất (`300.000₫` / `-50.000₫` / `250.000₫` / trả trước `400.000₫` / `150.000₫` `Chờ hoàn`).
- `docs/assets/metered-ui-antigravity-2026-12-01/web-1440-active-stop.png` — Desktop 1440px kịch bản `ACTIVE` kèm cảnh báo trần và hộp thoại xác nhận `STOP` chứa đủ bảng kê máy chủ.
- `docs/assets/metered-ui-antigravity-2026-12-01/web-1440-ready-lessor.png` — Desktop 1440px trạng thái `READY` (`Chờ nhân viên quét để bắt đầu`, mã minh họa không quét được) và nút `START` của quầy.
- `docs/assets/metered-ui-antigravity-2026-12-01/mobile-390x2200.png` — Mobile browser `390px` (0 tràn ngang).
- `docs/assets/metered-ui-antigravity-2026-12-01/mobile-360x2200.png` — Mobile browser `360px` (0 tràn ngang).

## 4. Giới hạn đã ghi nhận rõ
- Chưa kết nối API thanh toán, QR thật, phát hành voucher thật hay lưu cài đặt chủ sân lên backend; toàn bộ luồng tương tác trong preview chạy trên state fixture cục bộ.
- Phần giao diện React Native đã kiểm chứng biên dịch TypeScript và đóng gói Hermes bundle cho cả iOS & Android (`npx expo export`), **chưa chụp/chạy trực tiếp trên máy ảo hoặc thiết bị iOS/Android thật** trong lượt này.
