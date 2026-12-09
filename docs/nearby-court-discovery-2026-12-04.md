# Tìm sân cho thuê gần người dùng — phân tích nghiệp vụ và bản local

Ngày: **04/12/2026, giờ Việt Nam**. Phạm vi: Web và Web responsive của ArenaPulse. Chức năng tìm trong **danh mục sân công khai của ArenaPulse**, không thu thập bài đăng ngoài nền tảng.

**Đã phát triển ở source local; chưa phát hành production.** Không tạo AWS resource, không dùng dịch vụ bản đồ trả phí và không thay đổi đặt sân/thanh toán. Bản này chọn phương án người dùng đề xuất: kết quả ngay trong danh sách cho thuê, mỗi thẻ có **Chỉ đường**. Bản đồ nhiều marker nhúng trong ứng dụng và native Expo là phần tiếp theo, chưa nằm trong bản này.

## Luồng nghiệp vụ đã thực hiện

1. Người dùng vào danh sách cho thuê, chọn **Gần tôi**, cho phép trình duyệt lấy vị trí một lần. Trang không tự hỏi GPS khi mở hoặc đổi bộ lọc.
2. Chọn bán kính **1, 3, 5, 10, 25 hoặc 50 km**. Đổi bán kính/bộ lọc dùng lại vị trí trong phiên tối đa 5 phút; **Quét lại** mới hỏi thiết bị lấy vị trí mới.
3. Backend lọc cụm sân đã `PUBLISHED`, cụm sân `ACTIVE`, cơ sở `ACTIVE`; kết hợp tìm tên/địa chỉ, môn, thể thức, số người, kiểu thuê và tenant nếu API nhận tenant hợp lệ. Sau đó lọc bán kính, xếp khoảng cách tăng dần và phân trang.
4. Kết quả xuất hiện ngay trên danh sách cho thuê, dùng thẻ sân, lịch, giá và luồng mở chi tiết hiện có. Mặc định quét mới chuyển về **Gần nhất trước**. Người dùng có thể đổi sang giá/sức chứa, với phạm vi dữ liệu đã tải được giải thích rõ.
5. **Chỉ đường** mở Google Maps với tọa độ cơ sở làm điểm đến. Google Maps tự chọn/hỏi điểm xuất phát và phương tiện; ArenaPulse không truyền vị trí người dùng qua liên kết này. Đây là mở chỉ đường, không đảm bảo Maps sẽ tự bật điều hướng từng chặng ở mọi thiết bị.
6. **Xem tất cả sân** hoặc đặt lại bộ lọc thoát chế độ gần tôi và bỏ vị trí khỏi state. Rời component cũng hủy tác vụ đang chờ. Vị trí quá 5 phút buộc quét lại.

Trạng thái tách riêng: chưa bật → đang lấy vị trí → đang tìm → có kết quả / không có kết quả / lỗi. Lỗi không được đổi thành “không có sân” hoặc tự hiển thị danh sách thường dưới nhãn gần tôi.

## Các lỗi nghiệp vụ quan trọng và cách xử lý

| Mức | Tình huống dẫn đến kết quả sai | Quy tắc trong bản local |
| --- | --- | --- |
| Cao | Lấy 100 sân theo tên rồi mới tính khoảng cách, bỏ mất sân gần ở trang sau | PostgreSQL tính khoảng cách và lọc **trước** `LIMIT/OFFSET`; thứ tự ổn định `distanceMeters, groupId`; có tải thêm |
| Cao | Sân nháp, tạm ngừng hoặc cơ sở bị đình chỉ vẫn xuất hiện | Dùng chung điều kiện hiển thị của canonical discovery; kiểm thử nháp, retired và suspended |
| Cao | Thiếu tọa độ bị xem là rất xa hoặc gán tọa độ trung tâm thành phố | Loại khỏi gần tôi và báo số cụm thiếu tọa độ trong danh mục phù hợp; không tự đoán vị trí |
| Cao | GPS hoặc HTTP cũ ghi đè lần quét/bộ lọc mới | Sequence ID, AbortController, key của request; hủy/đổi bộ lọc không nhận lại kết quả cũ |
| Cao | GPS bị từ chối, timeout, lỗi mạng mà giao diện vẫn giữ các sân cũ như kết quả mới | Xóa kết quả của lượt tìm thay thế, báo lý do và nút quét lại/thoát; HTTP chờ quá 15 giây cũng kết thúc bằng lỗi |
| Cao | “Gần” bị hiểu thành còn ca trống hoặc giá đã được giữ | Gần tôi chỉ là khám phá; lịch/giá vẫn từ listing và phải kiểm tra lại qua báo giá/giữ chỗ hiện có |
| Cao | Lộ GPS trong URL, lịch sử trình duyệt hoặc link Maps | POST body, `no-store`, không echo origin, không localStorage/sessionStorage, DTO diagnostic được redacted; Maps chỉ chứa tọa độ công khai của cơ sở |
| Vừa | Máy báo vị trí sai vài km dù bật độ chính xác cao | Hiện sai số thiết bị; cảnh báo khi sai số lớn hơn `min(1000 m, bán kính/2)`; cho quét lại/tăng bán kính |
| Vừa | Khoảng cách qua sông/đường một chiều bị hiểu là quãng đường đi | Gắn nhãn ước tính đường chim bay; Maps xử lý đường đi thực tế, không tự tính ETA giả |
| Vừa | Sân ở góc bounding box nằm ngoài hình tròn vẫn được nhận | Bounding box chỉ giảm dữ liệu; Haversine kiểm tra hình tròn cuối cùng, clamp để tránh sai số floating-point |
| Vừa | Sân ở kinh tuyến ±180° hoặc gần cực bị loại nhầm | Bounding box xử lý qua kinh tuyến đổi ngày và toàn bộ kinh độ khi vòng tròn chạm cực; đã kiểm thử |
| Vừa | Nhiều cụm sân cùng cơ sở bị gộp thành một sản phẩm thuê | Giữ riêng từng `groupId`, kể cả cùng tọa độ; mỗi thẻ vẫn đúng kiểu thuê/giá/lịch của cụm |
| Vừa | Bộ lọc cục bộ làm trang đã tải rỗng, bị hiểu là hết kết quả | Hiện riêng số hiển thị, số đã tải/tổng gần tôi; tải thêm vẫn có khi bộ lọc loại hết trang đầu |
| Vừa | Vị trí quá cũ khi laptop ngủ rồi tiếp tục đổi bộ lọc | TTL 5 phút và kiểm tra tuổi vị trí cả khi tìm lại/tải thêm; chỉ nhận vị trí sensor có timestamp hợp lệ |
| Vừa | Số tổng bị nhầm là số sân vật lý hoặc số ca trống | `totalHits` và `missingCoordinateHits` tính theo **cụm sân**, không phải cơ sở, sân vật lý hay ca |

Tọa độ `(0,0)` hợp lệ trên Trái Đất. Không tự quy ước đó là “thiếu” khi chưa có hợp đồng dữ liệu/nguồn tọa độ riêng. `null`, thiếu một vế, ngoài phạm vi hoặc không hữu hạn không tham gia gần tôi.

## Giới hạn dữ liệu cần giải quyết trước khi mở rộng

1. **Tọa độ chưa được xác minh độc lập.** Source có `tenants.latitude/longitude` và owner settings, nhưng chưa có bằng chứng vị trí cổng vào đã được chủ sân xác nhận bằng pin. Số chữ số thập phân không chứng minh độ chính xác. Không gọi các tọa độ hiện có là “GPS verified”.
2. **Cập nhật địa chỉ có thể để lại pin cũ.** `InventoryService.updateVenueSettings` chỉ gán tọa độ khi nhận đủ hai giá trị; đổi địa chỉ không tự kiểm tra lại vị trí. Hành vi này được ghi nhận, chưa tự thay đổi trong tính năng discovery. Bước tiếp: form chủ sân xác nhận pin/cổng vào, nguồn tọa độ, thời gian xác nhận; validate cặp tọa độ và xử lý địa chỉ đổi một cách rõ ràng.
3. **Listing và kết quả tìm là hai ảnh chụp dữ liệu.** UI chỉ ghép hit với listing đang có để không bịa lịch/giá. Nếu thiếu listing, báo số thiếu và yêu cầu tải lại trang; không coi đó là hết sân gần. Xóa/ẩn sân giữa hai lần tải vẫn cần được API báo giá/giữ chỗ từ chối như hiện tại.
4. **Bộ lọc thời gian, check-in, thời lượng, khu vực và sắp giá/sức chứa vẫn áp dụng trên kết quả đã tải**, chưa là global geo query cho các điều kiện này. UI nói rõ phạm vi và cho tải thêm. `locationId` của giao diện không mặc nhiên là tenant UUID; không đoán tenant theo tên cơ sở trùng nhau. Muốn sắp giá rẻ nhất trong toàn bán kính phải đưa bộ lọc/sắp xếp tương ứng xuống backend trước khi quảng bá hành vi đó.
5. **Phân trang offset không phải snapshot xuyên nhiều HTTP request.** Mỗi request dùng repeatable-read cho count/page cùng lượt; đổi/xóa listing giữa hai trang vẫn có thể làm tổng dịch chuyển. UI loại hit trùng và giữ offset server đã tiêu thụ. Ở quy mô lớn nên dùng cursor có khóa khoảng cách/ID và phiên bản danh mục.
6. **Tải hệ thống.** Không thêm PostGIS/migration/hạ tầng. Bản hiện tại dùng SQL parameterized trên PostgreSQL, bán kính tối đa 50 km, tối đa 100 hit/request, offset tối đa 100000 và q tối đa 200 ký tự. Chưa benchmark danh mục lớn hoặc kiểm chứng quota/rate-limit ở edge cho endpoint mới. Không tuyên bố miễn phí tuyệt đối: tài nguyên backend đang chạy vẫn có chi phí.
7. **Production chưa được kiểm chứng với endpoint này.** Chưa kiểm tra GPS trên thiết bị thật, pin sân thật, điều hướng ngoài ứng dụng, edge/access-log/APM body capture hoặc native Expo. POST không ghi origin vào URL nhưng hệ thống logging ở môi trường phát hành vẫn cần giữ nguyên tắc không ghi request body nhạy cảm.

## Hợp đồng kỹ thuật

`POST /api/v1/search/courts/nearby`, công khai không cần đăng nhập, response `Cache-Control: no-store`.

```json
{
  "latitude": 10.77,
  "longitude": 106.69,
  "radiusKm": 5,
  "sport": "TENNIS",
  "limit": 100,
  "offset": 0
}
```

Thêm được `q`, `tenantId`, `formatCode`, `players`, `rentalMode`. Server dùng lại chuẩn validation/thể thức của `/search/courts`. Input thiếu, không hữu hạn hoặc vượt bounds → HTTP 400. Geo query không lưu vị trí, không làm khóa Redis/cache và không gắn vào hồ sơ người dùng.

Response: `dataSource`, `queryLatencyMs`, `totalHits`, `missingCoordinateHits`, `limit`, `offset`, `hits`. Mỗi hit gồm `court` (canonical court hit, kể cả `playProfile`), `latitude`, `longitude` **của cơ sở**, `distanceMeters`. Điểm search `score` giữ nguyên ý nghĩa cũ; không dùng nó làm khoảng cách.

`missingCoordinateHits` là tổng cụm công khai phù hợp bộ lọc canonical nhưng thiếu tọa độ trên toàn danh mục; không thể xác định chúng có trong bán kính hay không. Client không được diễn giải số này thành số cơ sở gần người dùng bị thiếu.

API cũ GET `/search/courts` giữ contract và vẫn tìm được sân không có tọa độ.

## Kiểm chứng local

- **29/29 backend tests PASS trên PostgreSQL 16.14**, và 29/29 trên PostgreSQL 18; gồm 15 kiểm thử canonical discovery cũ. Bản sao source cố định, PostgreSQL loopback tạo mới rồi xóa; không đọc `.env` và không dùng database production. Runner cô lập một lần đã được dọn; bằng chứng giữ tại `assets/nearby-court-discovery-2026-12-04/`.
- **15/15 kịch bản trình duyệt PASS**, không có runtime error, kiểm tra ở 390 px và 1440 px; TypeScript/Vite build PASS. Trình duyệt Chromium profile riêng, component danh sách thật, mock GPS/API và chặn mạng ngoài localhost. Fixture không phải dữ liệu/ảnh sân production và không chứng minh độ chính xác sensor thực.
- [Kết quả PostgreSQL 16](assets/nearby-court-discovery-2026-12-04/backend-postgres16/summary.json), [PostgreSQL 18](assets/nearby-court-discovery-2026-12-04/backend/summary.json), [kết quả trình duyệt](assets/nearby-court-discovery-2026-12-04/browser/summary.json).
- [Ảnh Web mobile 390 px](assets/nearby-court-discovery-2026-12-04/browser/nearby-vi-390.png), [ảnh desktop 1440 px](assets/nearby-court-discovery-2026-12-04/browser/nearby-en-1440.png).
- [Review nghiệp vụ độc lập](assets/nearby-court-discovery-2026-12-04/independent-review.md). Antigravity thực hiện review inline; lượt sửa UI headless bị từ chối command nên Codex hoàn thiện UI và tự chạy kiểm chứng, không đổi quyền để vượt qua từ chối.

## Nguồn chính thức đã nghiên cứu

- [W3C Geolocation](https://www.w3.org/TR/geolocation/): secure context, quyền vị trí, timestamp/accuracy, maximumAge, lỗi định vị, bảo vệ dữ liệu; yêu cầu high accuracy có thể không được thiết bị đáp ứng.
- [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started): universal directions URL, `api=1`, destination và hành vi origin; không cần Google API key cho Maps URLs. Không nhầm với Directions/Routes API trả phí.

Chọn danh sách trước giúp giữ nguyên luồng thuê và tránh tải map/tiles bên thứ ba trước khi người dùng có nhu cầu. Nếu làm bản đồ trong ứng dụng ở bước sau: marker phải nhóm theo cơ sở/tọa độ, mở danh sách cụm thuê của cơ sở đó, chỉ đường bằng cùng destination; cần chốt nhà cung cấp, attribution, quota và chính sách gửi vị trí trước khi triển khai.
