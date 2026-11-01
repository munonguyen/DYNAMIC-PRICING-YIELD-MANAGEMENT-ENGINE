import type {
  PersonalUserNotification,
  VenueAnnouncement,
  VenueLocationInfo,
} from '@shared/types/marketplace';

export const VENUE_LOCATIONS_EN: Record<string, Partial<VenueLocationInfo>> = {
  LOC_HN_DAICOVIET: {
    venueName: 'ArenaPulse Multi-Sport Complex Hanoi',
    city: 'Hanoi',
    district: 'Hai Ba Trung',
    address: '1 Dai Co Viet St., Hai Ba Trung, Hanoi',
    openHours: '05:30 – 23:30 daily',
    parkingNote: 'Free car & motorbike parking at Gate 2 (Giai Phong side)',
  },
  LOC_HN_MYDINH: {
    venueName: 'My Dinh SportPark Complex',
    city: 'Hanoi',
    district: 'Nam Tu Liem',
    address: '18 Le Duc Tho St., Nam Tu Liem, Hanoi',
    openHours: '06:00 – 24:00 daily',
    parkingNote: 'Parking beside Pitch 01; hot-water locker rooms available',
  },
  LOC_HN_TAYHO: {
    venueName: 'Westlake Prestige Sports Club',
    city: 'Hanoi',
    district: 'Tay Ho',
    address: '88 Quang An St., Tay Ho, Hanoi',
    openHours: '06:00 – 22:30 daily',
    parkingNote: 'Auto QR gate access; please wear non-marking court shoes',
  },
  LOC_HCM_THUTHIEM: {
    venueName: 'Thu Thiem Urban Sports Hub',
    city: 'Ho Chi Minh City',
    district: 'Thu Duc',
    address: '12 Mai Chi Tho Blvd., Thu Duc, Ho Chi Minh City',
    openHours: '06:00 – 23:30 daily',
    parkingNote: 'Zone B underground parking with direct elevator to Basketball Hall',
  },
  LOC_HCM_Q7_PHUMY: {
    venueName: 'Saigon South Athletic Club',
    city: 'Ho Chi Minh City',
    district: 'District 7',
    address: '45 Nguyen Van Linh Blvd., Tan Phu, District 7, Ho Chi Minh City',
    openHours: '05:30 – 23:00 daily',
    parkingNote: 'Spacious car & team bus parking; tournament catering supported',
  },
  LOC_DN_HAICHAU: {
    venueName: 'Song Han Riverside Sports Park',
    city: 'Da Nang',
    district: 'Hai Chau',
    address: '108 Bach Dang Ext., Hai Chau, Da Nang',
    openHours: '05:30 – 23:00 daily',
    parkingNote: 'Covered riverside parking & free EV charging stations',
  },
};

export const ANNOUNCEMENTS_EN: Record<string, Partial<VenueAnnouncement>> = {
  'ann-sys-pay': {
    venueName: 'ArenaPulse.vn Platform Notice',
    city: 'Nationwide',
    title: 'QR Payments & Digital Ticket Delivery at ArenaPulse',
    summary:
      'Checkout generates a dynamic VietQR or MoMo code per booking whenever the gateway is configured. Funds and passes are only confirmed after gateway verification.',
    authorName: 'ArenaPulse Payments & Reconciliation Center',
    imageCaption: 'Verified payments are recorded in the double-entry ledger for settlement.',
    pullQuote:
      'Once payment is confirmed by the gateway, your single-use QR check-in pass is activated immediately and sent to your Gmail.',
    keyTakeaways: [
      'Choose either deposit or 100% full court payment via QR on checkout.',
      'If a transfer arrives late after the court is taken, the transaction enters reconciliation.',
      'View or resend your QR ticket email anytime under Checkout & Passes.',
    ],
    articleSections: [
      {
        heading: '1. Payment & Gateway Confirmation',
        paragraphs: [
          'Generate your QR code at checkout and complete payment via your banking app or MoMo.',
          'The checkout screen updates automatically as soon as gateway confirmation is received.',
        ],
      },
      {
        heading: '2. Dual QR Pass Storage in App & Gmail',
        paragraphs: [
          'Once payment succeeds, your single-use QR pass and 6-digit PIN are saved under My Tickets and emailed automatically to your Gmail.',
          'At the venue front desk, staff scan your QR pass in under 2 seconds to complete check-in.',
        ],
      },
    ],
    effectiveWindow: 'Active 24/7 platform-wide',
    publishedAt: '20m ago',
    actionLabel: 'View Checkout & Passes →',
  },
  'ann-1': {
    venueName: 'My Dinh SportPark Complex',
    city: 'Hanoi',
    title: 'Nam Tu Liem Weather Update: Light Rain 19:30 – 20:30 & 100% Weather Refund Policy',
    summary:
      'FIFA-grade turf drainage remains playable. If heavy rain forces slot cancellation, venue management automatically cancels and logs a full policy refund.',
    authorName: 'My Dinh SportPark Management',
    imageCaption: 'FIFA drainage artificial turf pitches at 18 Le Duc Tho, Nam Tu Liem.',
    pullQuote:
      'Players face zero deposit loss risk when a match is postponed due to severe weather confirmed by venue management.',
    keyTakeaways: [
      'Outdoor 7v7 pitches 01–06 remain floodlit with active perimeter drainage.',
      'Matches continue in light rain; heavy storm cancellations are 100% fee-free.',
      'Refund status is tracked automatically until settled by the gateway.',
    ],
    effectiveWindow: 'Today, 18:00 – 22:00',
    publishedAt: '45m ago',
    actionLabel: 'Browse My Dinh Slots →',
  },
  'ann-2': {
    venueName: 'ArenaPulse Multi-Sport Complex Hanoi',
    city: 'Hanoi',
    title: 'All 10 Covered Pickleball & 8 Indoor BWF Badminton Courts Operating at 100%',
    summary:
      'Insulated dome roofing and indoor BWF mats remain completely weatherproof. Pro racket rentals open daily until 23:30.',
    authorName: 'Hai Ba Trung Venue Operations',
    imageCaption: '11m high covered Pickleball dome at 1 Dai Co Viet St.',
    pullQuote:
      'Our 11m space-frame dome and forced ventilation keep court grip and humidity consistent regardless of rain or heat.',
    keyTakeaways: [
      '10/10 covered Pickleball & 8/8 BWF Badminton courts operating normally.',
      'Expanded free car & motorbike parking at Gate 2 (Giai Phong side).',
      'Sub-2s QR check-in counter and tournament-grade carbon paddle rentals.',
    ],
    effectiveWindow: 'Daily (05:30 – 23:30)',
    publishedAt: '1h ago',
    actionLabel: 'Book Dai Co Viet Courts →',
  },
  'ann-3': {
    venueName: 'Westlake Prestige Sports Club',
    city: 'Hanoi',
    title: 'Scheduled Acrylic Resurfacing on Tennis Court 04 (Tomorrow 13:00 – 16:00)',
    summary:
      'Court 04 is locked in the booking engine during this 3-hour window. Courts 01, 02, and 03 remain open via Self Check-in.',
    authorName: 'Westlake Prestige Maintenance Team',
    imageCaption: 'Tennis Courts 01–03 at Quang An remain fully open during maintenance.',
    pullQuote:
      'Court 04 maintenance is enforced via UnitTimeLock to prevent double-booking conflicts.',
    keyTakeaways: [
      'Only Tennis Court 04 pauses tomorrow 13:00–16:00 for deep cleaning & line checks.',
      'Courts 01, 02, and 03 remain completely unaffected and open.',
      'Existing Court 04 bookings have been upgraded to Court 02 free of charge.',
    ],
    effectiveWindow: 'Tomorrow, 13:00 – 16:00',
    publishedAt: '3h ago',
    actionLabel: 'Check Westlake Availability →',
  },
  'ann-4': {
    venueName: 'Thu Thiem Urban Sports Hub',
    city: 'Ho Chi Minh City',
    title: 'Up to 18% Off-Peak Dynamic Discount (Weekdays 09:00 – 15:00)',
    summary:
      'Automatically applied to live pricing across Basketball, Pickleball, and Badminton bookings Monday through Friday.',
    authorName: 'Thu Thiem Urban Hub Operations',
    imageCaption: 'Basketball & Pickleball courts at 12 Mai Chi Tho with daytime discounts.',
    pullQuote:
      'No promo code required — our Yield Engine automatically drops unit prices during off-peak hours.',
    keyTakeaways: [
      '12%–18% discount applied directly to quoted prices with 10-minute price lock.',
      'Ideal for school clubs, daytime training groups, or solo drills.',
      'Underground Zone B parking connects directly via lift to the court lobby.',
    ],
    effectiveWindow: 'Mon – Fri, 09:00 – 15:00',
    publishedAt: '4h ago',
    actionLabel: 'Book Thu Thiem Now →',
  },
  'ann-5': {
    venueName: 'ArenaPulse.vn Platform Notice',
    city: 'Nationwide',
    title: 'New Venue Partner Onboarding Portal Open with Automated Legal & KYC Verification',
    summary:
      'Sports complex owners nationwide can apply directly online after verifying ID card, Tax ID, business license, and fire safety certificates.',
    authorName: 'ArenaPulse Partner Compliance Team',
    imageCaption: 'Every partner complex undergoes multi-layer legal verification before listing.',
    pullQuote:
      'Signed-in accounts can submit partner KYC applications backed by 7-layer compliance verification before internal approval.',
    keyTakeaways: [
      'Mandatory OTP verification, ID card checks, Tax ID Modulo-11 validation, and license review.',
      'Automated duplicate document & application guard.',
      'Approved venues receive dedicated multi-role Tenant consoles.',
    ],
    effectiveWindow: 'Nationwide',
    publishedAt: 'Yesterday',
    actionLabel: 'Explore Partner Portal →',
  },
};

export const PERSONAL_NOTIFICATIONS_EN: Record<string, Partial<PersonalUserNotification>> = {
  'pn-1': {
    title: 'Digital QR Pass Ready for Gmail Delivery',
    body: 'After each confirmed payment, the system attaches your single-use QR pass to your ticket email and stores a backup copy under My Tickets.',
    timestampLabel: '5m ago',
    actionLabel: 'Open My QR Pass →',
  },
  'pn-2': {
    title: 'Pay Directly via QR at Checkout',
    body: 'Scan the booking QR code to pay either the deposit or full court fee whenever an online QR gateway is configured.',
    timestampLabel: '22m ago',
    actionLabel: 'Go to Checkout →',
  },
  'pn-3': {
    title: '10-Minute Price Lock & Court Hold Reminder',
    body: 'Each temporary court hold stays valid for 10 minutes. If a late gateway confirmation arrives after the slot closes, the order moves to reconciliation.',
    timestampLabel: '1h ago',
    actionLabel: 'Browse Court Slots →',
  },
  'pn-4': {
    title: 'Free Parking & Check-in Gate Guide at Dai Co Viet',
    body: 'Please arrive 10 minutes before kickoff at Gate 2 (Giai Phong side) with your single-use QR pass ready.',
    timestampLabel: 'Today, 08:15',
  },
  'pn-5': {
    title: 'VietQR Bank Transfer Safety Reminder',
    body: 'Verify the recipient account, exact amount, and transfer reference shown on your order. For Sandbox orders, use Test Callback to simulate payment.',
    timestampLabel: 'Yesterday',
  },
};

export function localizeLocation(loc: VenueLocationInfo, isEnglish: boolean): VenueLocationInfo {
  if (!isEnglish) return loc;
  const en = VENUE_LOCATIONS_EN[loc.locationId];
  return en ? { ...loc, ...en } : loc;
}

export function localizeAnnouncement(ann: VenueAnnouncement, isEnglish: boolean): VenueAnnouncement {
  if (!isEnglish) return ann;
  const en = ANNOUNCEMENTS_EN[ann.id];
  return en ? { ...ann, ...en } : ann;
}

export function localizePersonalNotification(
  pn: PersonalUserNotification,
  isEnglish: boolean
): PersonalUserNotification {
  if (!isEnglish) return pn;
  const en = PERSONAL_NOTIFICATIONS_EN[pn.id];
  return en ? { ...pn, ...en } : pn;
}

