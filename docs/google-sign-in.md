# Google Sign-In cho ArenaPulse

Web và ứng dụng native khởi tạo cùng luồng OAuth Authorization Code. Backend kiểm tra chữ ký ID token qua khóa công khai của Google, issuer, audience, thời hạn, nonce và email. Luồng dùng PKCE cùng mã xác nhận một lần, hết hạn trong 5 phút. Khi hoàn tất, ứng dụng nhận phiên ArenaPulse bằng API hiện có.

- Khách mới có thể đăng nhập bằng Gmail hoặc Google Workspace. Hệ thống tạo tài khoản có vai trò USER và lưu định danh ổn định `sub` do Google cấp.
- Khách đã có tài khoản ArenaPulse dùng mật khẩu trên web, mở `/login` khi phiên còn hiệu lực rồi chọn **Liên kết Google**. Email đã được Google xác nhận phải khớp email ArenaPulse. Sau khi liên kết, khách dùng được Google Sign-In trên web và mobile.
- Tài khoản có quyền vận hành dùng luồng đăng nhập hiện có. Google Sign-In chỉ cấp phiên cho tài khoản khách thuê sân với duy nhất vai trò USER.
- Email Google dùng để xác thực danh tính khi đăng nhập. Chính sách xác thực liên hệ khi thanh toán tiếp tục được xử lý trong luồng checkout.
- Mobile mở trình duyệt hệ thống. Sau khi Google hoàn tất, người dùng bấm **Quay lại ứng dụng**. Nếu hệ điều hành đã đóng phiên app trong lúc đang mở trình duyệt, người dùng bắt đầu lại từ màn hình đăng nhập.

## Kích hoạt trên môi trường triển khai

1. Tạo OAuth client loại **Web application** trong Google Cloud. Đặt tên và thông tin liên hệ hỗ trợ của ArenaPulse trên OAuth consent screen. Với chế độ Testing, thêm tài khoản thử nghiệm riêng.
2. Đăng ký **Authorized redirect URI** chính xác là `https://arenapulse.online/api/v1/auth/google/callback` cho production. Với staging, đăng ký URI của staging. Frontend web và native dùng callback HTTPS này để hoàn tất OAuth.
3. Đặt `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` và `GOOGLE_OAUTH_PUBLIC_ORIGIN` cho backend. Lưu secret trong môi trường server. Khi thiếu cấu hình, endpoint status trả `enabled: false` và nút Google được ẩn.
4. Áp dụng migration V46 và triển khai backend trước khi bật chức năng trên web hoặc phát hành mobile. Backend mint ticket một lần, không lưu access token hoặc refresh token Google. Với log của CDN và reverse proxy, loại query string khỏi access log của callback. Dùng giới hạn tần suất tại ingress cho endpoint khởi tạo trước khi mở công khai.
5. Chạy đăng nhập và liên kết với OAuth client thực trên staging. Kiểm tra Android original package `vn.arenapulse.app`, trình duyệt hệ thống, bấm quay lại app, hủy đăng nhập và hết hạn mã. Nếu cần phân phối cho iOS, rà quy tắc đăng nhập bên thứ ba theo mục 4.8 của Apple trước khi đưa lên App Store.

Phạm vi dữ liệu từ Google là định danh Google, email, tên và xác nhận email. Cập nhật chính sách quyền riêng tư và Data Safety cho luồng này. Quy trình xóa tài khoản phải xử lý cả liên kết Google. Minh họa kỹ thuật dùng luồng HTTPS; trước khi gửi duyệt, xác minh Android App Links nếu bổ sung callback HTTPS được hệ điều hành mở thẳng vào ứng dụng.

[Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) · [Quy tắc thương hiệu Google Sign-In](https://developers.google.com/identity/branding-guidelines) · [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/#login-services)
