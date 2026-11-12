import type {
  PersonalUserNotification,
  VenueAnnouncement,
  VenueLocationInfo,
} from '@shared/types/marketplace';

export const VENUE_LOCATIONS: VenueLocationInfo[] = [
  {
    locationId: 'LOC_HN_DAICOVIET',
    venueName: 'ArenaPulse Multi-Sport Complex Hà Nội',
    city: 'Hà Nội',
    district: 'Hai Bà Trưng',
    address: 'Số 1 Đại Cồ Việt, Hai Bà Trưng, Hà Nội',
    openHours: '05:30 – 23:30 hàng ngày',
    parkingNote: 'Bãi đỗ ô tô & xe máy miễn phí tại Cổng số 2 (mặt đường Giải Phóng)',
    operationalStatus: 'NORMAL',
    imageUrl: '/images/court-pickleball-padel.jpg',
  },
  {
    locationId: 'LOC_HN_MYDINH',
    venueName: 'Tổ Hợp Thể Thao Mỹ Đình SportPark',
    city: 'Hà Nội',
    district: 'Nam Từ Liêm',
    address: '18 Lê Đức Thọ, Nam Từ Liêm, Hà Nội',
    openHours: '06:00 – 24:00 hàng ngày',
    parkingNote: 'Gửi xe ngay sát đường biên sân cỏ số 01; có phòng thay đồ nóng lạnh',
    operationalStatus: 'WEATHER_WATCH',
    imageUrl: '/images/sport-football-pitch.jpg',
  },
  {
    locationId: 'LOC_HN_TAYHO',
    venueName: 'Westlake Prestige Sports Club',
    city: 'Hà Nội',
    district: 'Tây Hồ',
    address: '88 Quảng An, Tây Hồ, Hà Nội',
    openHours: '06:00 – 22:30 hàng ngày',
    parkingNote: 'Cổng tự động nhận diện mã QR đặt sân; vui lòng mang giày đế bằng không đen',
    operationalStatus: 'PARTIAL_MAINTENANCE',
    imageUrl: '/images/sport-tennis-sunny.jpg',
  },
  {
    locationId: 'LOC_HCM_THUTHIEM',
    venueName: 'Thủ Thiêm Urban Sports Hub',
    city: 'TP. Hồ Chí Minh',
    district: 'Thủ Đức',
    address: '12 Mai Chí Thọ, Thủ Đức, TP. Hồ Chí Minh',
    openHours: '06:00 – 23:30 hàng ngày',
    parkingNote: 'Hầm giữ xe khu B kết nối thang máy lên thẳng sảnh sân Bóng rổ',
    operationalStatus: 'NORMAL',
    imageUrl: '/images/sport-basketball-ocean.jpg',
  },
  {
    locationId: 'LOC_HCM_Q7_PHUMY',
    venueName: 'Saigon South Athletic Club',
    city: 'TP. Hồ Chí Minh',
    district: 'Quận 7',
    address: '45 Nguyễn Văn Linh, Tân Phú, Quận 7, TP. Hồ Chí Minh',
    openHours: '05:30 – 23:00 hàng ngày',
    parkingNote: 'Bãi đỗ xe rộng cho ô tô & xe đoàn; hỗ trợ đặt tiệc giải đấu',
    operationalStatus: 'NORMAL',
    imageUrl: '/images/court-pickleball-indoor.jpg',
  },
  {
    locationId: 'LOC_DN_HAICHAU',
    venueName: 'Sông Hàn Riverside Sports Park',
    city: 'Đà Nẵng',
    district: 'Hải Châu',
    address: '108 Bạch Đằng nối dài, Hải Châu, Đà Nẵng',
    openHours: '05:30 – 23:00 hàng ngày',
    parkingNote: 'Khu gửi xe ven sông có mái che & trạm sạc xe điện miễn phí',
    operationalStatus: 'NORMAL',
    imageUrl: '/images/court-basketball-riverside.jpg',
  },
];

// Static fixture arrays removed intentionally: live announcements and per-account
// notifications are served exclusively from MongoDB via /api/v1/announcements and
// /api/v1/account/notifications so no account receives hardcoded sample notices.
export const INITIAL_ANNOUNCEMENTS: VenueAnnouncement[] = [];

export const INITIAL_PERSONAL_NOTIFICATIONS: PersonalUserNotification[] = [];
