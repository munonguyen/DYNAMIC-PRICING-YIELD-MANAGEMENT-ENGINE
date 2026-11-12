-- Add lessor-authored post description & structured technical specs / amenities for resource_groups
ALTER TABLE resource_groups
    ADD COLUMN IF NOT EXISTS description TEXT,
    ADD COLUMN IF NOT EXISTS court_specs JSONB NOT NULL DEFAULT '{}'::jsonb;

UPDATE resource_groups rg
SET
    description = COALESCE(
        NULLIF(TRIM(rg.description), ''),
        CASE
            WHEN rg.code = 'PICKLEBALL_MAIN' THEN
                'Cụm 10 sân Pickleball tiêu chuẩn thi đấu ngoài trời kết hợp mái che khu vực nghỉ ngơi tại khu vực Bách Khoa - Hai Bà Trưng. Mặt sân phủ Acrylic 7 lớp chuyên dụng USAPA giảm chấn bảo vệ khớp gối, hệ thống đèn LED chống chói ban đêm và quầy dịch vụ phục vụ đầy đủ vợt, bóng và nước uống lạnh.'
            WHEN rg.code = 'PICKLEBALL_SAIGON_PRO' THEN
                'Tổ hợp 8 sân Pickleball có mái che di động cao 9,5m tại Phú Mỹ Hưng Quận 7, chơi xuyên nắng mưa cả ngày. Hệ thống lưới chuẩn USAPA, khu vực lounge máy lạnh chờ ca, phòng tắm nóng lạnh riêng biệt và chỗ đậu ô tô rộng rãi ngay trước sảnh.'
            WHEN rg.code = 'TENNIS_WESTLAKE' THEN
                'Cụm 4 sân Tennis mặt cứng Acrylic chuẩn giải đấu US Open ven Hồ Tây, thoáng gió tự nhiên và tầm nhìn rộng. Đầy đủ đèn pha LED công suất cao 750 Lux chơi tối sắc nét, khu khởi động riêng và dịch vụ cho mượn banh/căng vợt tại quầy.'
            WHEN rg.code = 'FOOTBALL_7V7_PRO' THEN
                'Cụm sân bóng đá 7 người mặt cỏ nhân tạo FIFA Quality Pro sợi Monofilament êm chân, hệ thống thoát nước xương cá không đọng vũng khi mưa. Trang bị dàn đèn LED 800 Lux chống lóa, khu khán đài cổ vũ, phòng thay đồ khóa từ và nước đá miễn phí theo ca.'
            WHEN rg.code = 'BADMINTON_BWF' THEN
                'Nhà thi đấu 8 sân cầu lông sử dụng thảm PVC Yonex chuẩn liên đoàn BWF dày 5.0mm chống trơn trượt tuyệt đối. Trần cao 11m thông thoáng, ánh sáng gián tiếp không chói mắt khi phông cầu, có khu nghỉ điều hòa và quầy đan vợt lấy ngay.'
            WHEN st.code = 'PICKLEBALL' THEN
                'Cụm sân Pickleball tiêu chuẩn thi đấu, mặt sân phủ Acrylic nhiều lớp êm chân, độ nảy chuẩn xác, ánh sáng LED đồng đều và đầy đủ tiện ích phục vụ người chơi.'
            WHEN st.code = 'FOOTBALL' THEN
                'Cụm sân bóng đá cỏ nhân tạo đạt chuẩn, thoát nước nhanh, dàn đèn LED chống lóa công suất cao cùng khu thay đồ và bãi xe rộng rãi.'
            WHEN st.code = 'BADMINTON' THEN
                'Nhà thi đấu cầu lông thảm chuyên dụng chống trượt, trần cao thoáng không gió lùa, hệ thống chiếu sáng chuyên dụng không chói mắt.'
            WHEN st.code = 'TENNIS' THEN
                'Sân Tennis mặt cứng Acrylic tiêu chuẩn thi đấu, hàng rào lưới cao đồng bộ, chiếu sáng ban đêm rõ nét và khu vực nghỉ ngơi thoáng mát.'
            ELSE
                'Cơ sở thể thao tiêu chuẩn chuyên nghiệp, mặt sân bảo dưỡng định kỳ, ánh sáng đạt chuẩn và đầy đủ tiện ích đi kèm cho người chơi.'
        END
    ),
    court_specs = CASE
        WHEN rg.court_specs IS NOT NULL AND rg.court_specs <> '{}'::jsonb THEN rg.court_specs
        WHEN rg.code = 'PICKLEBALL_MAIN' THEN jsonb_build_object(
            'surface', 'Sơn Acrylic 7 lớp USAPA Cushion chống trượt & giảm chấn khớp',
            'lighting', 'Đèn LED Philips 550 Lux chống chói phân bố đều mặt sân',
            'dimensions', '13.41m × 6.10m chuẩn đôi/đơn Quốc tế, khoảng chạy biên rộng 2.8m',
            'roofType', 'Ngoài trời thoáng gió + Khu chờ có mái che mát',
            'amenities', jsonb_build_array(
                'Bãi đỗ ô tô & xe máy rộng',
                'Phòng thay đồ & Tủ locker',
                'Nhà vệ sinh sạch sẽ có vòi sen',
                'Quầy cho thuê vợt Carbon & bóng Joola',
                'Nước mát & Khu nghỉ có quạt công nghiệp',
                'Check-in mã QR nhanh tại quầy'
            ),
            'highlights', jsonb_build_array(
                'Mặt sân mới sơn lại định kỳ 6 tháng/lần',
                'Lưới thi đấu trụ cố định căng chuẩn 86cm giữa sân',
                'Hỗ trợ ghép kèo trình độ Newbie – 4.0+'
            ),
            'venueRules', 'Mang giày đế bằng chuyên dụng sân Pickleball/Tennis (không đi giày đinh hoặc dép lê vào mặt sân Acrylic). Vui lòng đến trước giờ đặt 10 phút để làm thủ tục nhận sân.'
        )
        WHEN rg.code = 'PICKLEBALL_SAIGON_PRO' THEN jsonb_build_object(
            'surface', 'Sàn Laykold Gel Multi-Layer giảm chấn 18%, độ nảy chuẩn Tour',
            'lighting', 'LED thi đấu Indoor 700 Lux không bóng đổ',
            'dimensions', '13.41m × 6.10m, khoảng lùi cuối sân 3.2m',
            'roofType', 'Mái che toàn phần cao 9.5m cách nhiệt chống mưa nắng',
            'amenities', jsonb_build_array(
                'Mái che 100% chống nắng mưa',
                'Phòng Lounge máy lạnh',
                'Phòng tắm nóng lạnh cao cấp',
                'Bãi đỗ ô tô tầng trệt miễn phí',
                'Wi-Fi tốc độ cao & Camera phát lại',
                'Check-in mã QR nhanh'
            ),
            'highlights', jsonb_build_array(
                'Chơi xuyên trưa & mùa mưa không lo gián đoạn',
                'Sảnh chờ có bàn làm việc & cà phê thể thao'
            ),
            'venueRules', 'Không mang đồ ăn có dầu mỡ và giày đế đen dễ để lại vệt lên mặt sân.'
        )
        WHEN rg.code = 'TENNIS_WESTLAKE' THEN jsonb_build_object(
            'surface', 'Mặt cứng Plexipave Acrylic 8 lớp tiêu chuẩn US Open',
            'lighting', 'Đèn pha LED Arena 750 Lux chống lóa góc rộng',
            'dimensions', '23.77m × 10.97m chuẩn thi đấu Đôi ITF, vùng chạy rộng 4.5m',
            'roofType', 'Ngoài trời ven hồ thoáng gió tự nhiên',
            'amenities', jsonb_build_array(
                'Bãi đỗ xe ô tô riêng sát sân',
                'Khu thay đồ & Phòng tắm nóng lạnh',
                'Quầy căng vợt & Nhặt bóng theo giờ',
                'Tường tập khởi động miễn phí',
                'Nước khoáng & Khăn lạnh'
            ),
            'highlights', jsonb_build_array(
                'Không khí ven Hồ Tây mát mẻ, ít bụi',
                'Hệ thống lưới chắn gió 4 phía đạt chuẩn giải phong trào'
            ),
            'venueRules', 'Chỉ sử dụng giày chuyên dụng Tennis đế Non-marking trên mặt sân.'
        )
        WHEN rg.code = 'FOOTBALL_7V7_PRO' THEN jsonb_build_object(
            'surface', 'Cỏ nhân tạo FIFA Quality Pro 50mm + Hạt cao su SBR & Đệm đàn hồi ShockPad',
            'lighting', 'Dàn LED Stadium 800 Lux chiếu sáng đều khắp mặt cỏ',
            'dimensions', '52m × 32m chuẩn bóng đá 7 người Quốc gia',
            'roofType', 'Ngoài trời thoáng rộng có mái che khu kỹ thuật & khán đài',
            'amenities', jsonb_build_array(
                'Bãi xe ô tô & xe máy bảo vệ 24/7',
                'Phòng thay đồ rộng + Vòi tắm nóng lạnh',
                'Miễn phí 1 bình trà đá & áo pitch mỗi trận',
                'Thuê trọng tài & Bóng thi đấu Động Lực',
                'Khu ngồi xem & Quầy nước giải khát'
            ),
            'highlights', jsonb_build_array(
                'Hệ thống thoát nước nhanh chỉ sau 10 phút mưa lớn',
                'Cỏ mềm chống trầy xước khi xoạc bóng'
            ),
            'venueRules', 'Sử dụng giày đinh dăm TF hoặc đế IC. Tuyệt đối không mang giày đinh sắt SG vào sân.'
        )
        WHEN rg.code = 'BADMINTON_BWF' THEN jsonb_build_object(
            'surface', 'Thảm PVC Yonex 5 lớp dày 5.0mm chống trơn trượt chuẩn BWF',
            'lighting', 'Hệ thống LED treo hông gián tiếp 650 Lux không lóa mắt',
            'dimensions', '13.40m × 6.10m chuẩn đơn/đôi, trần nhà thi đấu cao 11m',
            'roofType', 'Nhà thi đấu kín gió có thông gió tuần hoàn mát mẻ',
            'amenities', jsonb_build_array(
                'Trần cao 11m không gió lùa',
                'Bãi xe có mái che miễn phí',
                'Phòng thay đồ & Nhà vệ sinh sạch sẽ',
                'Quầy đan vợt điện tử lấy ngay & Bán ống cầu',
                'Khu nghỉ điều hòa'
            ),
            'highlights', jsonb_build_array(
                'Khoảng cách giữa 2 sân rộng 1.8m cực kỳ an toàn',
                'Độ bám thảm cao, hạn chế lật cổ chân'
            ),
            'venueRules', 'Bắt buộc đi giày cầu lông đế cao su sạch không để lại vết đen lên thảm Yonex.'
        )
        ELSE jsonb_build_object(
            'surface', CASE st.code
                WHEN 'PICKLEBALL' THEN 'Sơn Acrylic nhiều lớp chuẩn thi đấu chống trượt'
                WHEN 'FOOTBALL' THEN 'Cỏ nhân tạo FIFA Quality Pro êm chân, thoát nước nhanh'
                WHEN 'BADMINTON' THEN 'Thảm PVC chuyên dụng chống trượt chuẩn BWF'
                WHEN 'TENNIS' THEN 'Mặt cứng Acrylic tiêu chuẩn thi đấu ITF'
                ELSE 'Mặt sân tiêu chuẩn thi đấu, bảo dưỡng định kỳ'
            END,
            'lighting', 'Hệ thống đèn LED chống chói 550–700 Lux',
            'dimensions', 'Kích thước tiêu chuẩn ' || st.name || ' (' || COALESCE((SELECT COUNT(*) FROM units un WHERE un.group_id = rg.id AND un.status <> 'RETIRED'), 1)::text || ' sân vật lý)',
            'roofType', 'Không gian thoáng rộng chuẩn thể thao',
            'amenities', jsonb_build_array(
                'Bãi đỗ xe rộng rãi',
                'Phòng thay đồ & Nhà vệ sinh',
                'Quầy nước giải khát & Dụng cụ thể thao',
                CASE WHEN rg.checkin_mode = 'PIN_COUNTER' THEN 'Nhận sân bằng PIN 6 số' ELSE 'Check-in mã QR nhanh' END
            ),
            'highlights', jsonb_build_array(
                'Đặt lịch giữ sân tức thì với giá minh bạch theo giờ'
            ),
            'venueRules', 'Vui lòng mang giày thể thao phù hợp với mặt sân và có mặt trước giờ chơi 10 phút.'
        )
    END
FROM sport_types st
WHERE st.id = rg.sport_type_id
  AND rg.deleted_at IS NULL;
