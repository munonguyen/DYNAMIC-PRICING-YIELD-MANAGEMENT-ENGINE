import type {
  PersonalUserNotification,
  VenueAnnouncement,
  VenueLocationInfo,
} from '@shared/types/marketplace';

export const VENUE_LOCATIONS: VenueLocationInfo[] = [
  {
    locationId: 'LOC_HN_DAICOVIET',
    venueName: 'ArenaPulse Multi-Sport Complex H\u00e0 N\u1ed9i',
    city: 'H\u00e0 N\u1ed9i',
    district: 'Hai B\u00e0 Tr\u01b0ng',
    address: 'S\u1ed1 1 \u0110\u1ea1i C\u1ed3 Vi\u1ec7t, Hai B\u00e0 Tr\u01b0ng, H\u00e0 N\u1ed9i',
    openHours: '05:30 – 23:30 h\u00e0ng ng\u00e0y',
    parkingNote: 'B\u00e3i \u0111\u1ed7 \u00f4 t\u00f4 & xe m\u00e1y mi\u1ec5n ph\u00ed t\u1ea1i C\u1ed5ng s\u1ed1 2 (m\u1eb7t \u0111\u01b0\u1eddng Gi\u1ea3i Ph\u00f3ng)',
    operationalStatus: 'NORMAL',
    imageUrl: '/images/court-pickleball-padel.jpg',
  },
  {
    locationId: 'LOC_HN_MYDINH',
    venueName: 'T\u1ed5 H\u1ee3p Th\u1ec3 Thao M\u1ef9 \u0110\u00ecnh SportPark',
    city: 'H\u00e0 N\u1ed9i',
    district: 'Nam T\u1eeb Li\u00eam',
    address: '18 L\u00ea \u0110\u1ee9c Th\u1ecd, Nam T\u1eeb Li\u00eam, H\u00e0 N\u1ed9i',
    openHours: '06:00 – 24:00 h\u00e0ng ng\u00e0y',
    parkingNote: 'G\u1eedi xe ngay s\u00e1t \u0111\u01b0\u1eddng bi\u00ean s\u00e2n c\u1ecf s\u1ed1 01; c\u00f3 ph\u00f2ng thay \u0111\u1ed3 n\u00f3ng l\u1ea1nh',
    operationalStatus: 'WEATHER_WATCH',
    imageUrl: '/images/sport-football-pitch.jpg',
  },
  {
    locationId: 'LOC_HN_TAYHO',
    venueName: 'Westlake Prestige Sports Club',
    city: 'H\u00e0 N\u1ed9i',
    district: 'T\u00e2y H\u1ed3',
    address: '88 Qu\u1ea3ng An, T\u00e2y H\u1ed3, H\u00e0 N\u1ed9i',
    openHours: '06:00 – 22:30 h\u00e0ng ng\u00e0y',
    parkingNote: 'C\u1ed5ng t\u1ef1 \u0111\u1ed9ng nh\u1eadn di\u1ec7n m\u00e3 QR \u0111\u1eb7t s\u00e2n; vui l\u00f2ng mang gi\u00e0y \u0111\u1ebf b\u1eb1ng kh\u00f4ng \u0111en',
    operationalStatus: 'PARTIAL_MAINTENANCE',
    imageUrl: '/images/sport-tennis-sunny.jpg',
  },
  {
    locationId: 'LOC_HCM_THUTHIEM',
    venueName: 'Th\u1ee7 Thi\u00eam Urban Sports Hub',
    city: 'TP. H\u1ed3 Ch\u00ed Minh',
    district: 'Th\u1ee7 \u0110\u1ee9c',
    address: '12 Mai Ch\u00ed Th\u1ecd, Th\u1ee7 \u0110\u1ee9c, TP. H\u1ed3 Ch\u00ed Minh',
    openHours: '06:00 – 23:30 h\u00e0ng ng\u00e0y',
    parkingNote: 'H\u1ea7m gi\u1eef xe khu B k\u1ebft n\u1ed1i thang m\u00e1y l\u00ean th\u1eb3ng s\u1ea3nh s\u00e2n B\u00f3ng r\u1ed5',
    operationalStatus: 'NORMAL',
    imageUrl: '/images/sport-basketball-ocean.jpg',
  },
  {
    locationId: 'LOC_HCM_Q7_PHUMY',
    venueName: 'Saigon South Athletic Club',
    city: 'TP. H\u1ed3 Ch\u00ed Minh',
    district: 'Qu\u1eadn 7',
    address: '45 Nguy\u1ec5n V\u0103n Linh, T\u00e2n Ph\u00fa, Qu\u1eadn 7, TP. H\u1ed3 Ch\u00ed Minh',
    openHours: '05:30 – 23:00 h\u00e0ng ng\u00e0y',
    parkingNote: 'B\u00e3i \u0111\u1ed7 xe r\u1ed9ng cho \u00f4 t\u00f4 & xe \u0111o\u00e0n; h\u1ed7 tr\u1ee3 \u0111\u1eb7t ti\u1ec7c gi\u1ea3i \u0111\u1ea5u',
    operationalStatus: 'NORMAL',
    imageUrl: '/images/court-pickleball-indoor.jpg',
  },
  {
    locationId: 'LOC_DN_HAICHAU',
    venueName: 'S\u00f4ng H\u00e0n Riverside Sports Park',
    city: '\u0110\u00e0 N\u1eb5ng',
    district: 'H\u1ea3i Ch\u00e2u',
    address: '108 B\u1ea1ch \u0110\u1eb1ng n\u1ed1i d\u00e0i, H\u1ea3i Ch\u00e2u, \u0110\u00e0 N\u1eb5ng',
    openHours: '05:30 – 23:00 h\u00e0ng ng\u00e0y',
    parkingNote: 'Khu g\u1eedi xe ven s\u00f4ng c\u00f3 m\u00e1i che & tr\u1ea1m s\u1ea1c xe \u0111i\u1ec7n mi\u1ec5n ph\u00ed',
    operationalStatus: 'NORMAL',
    imageUrl: '/images/court-basketball-riverside.jpg',
  },
];

// Static fixture arrays removed intentionally: live announcements and per-account
// notifications are served exclusively from MongoDB via /api/v1/announcements and
// /api/v1/account/notifications so no account receives hardcoded sample notices.
export const INITIAL_ANNOUNCEMENTS: VenueAnnouncement[] = [];

export const INITIAL_PERSONAL_NOTIFICATIONS: PersonalUserNotification[] = [];
