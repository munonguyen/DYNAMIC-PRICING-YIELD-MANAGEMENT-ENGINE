import { VN_UTC_OFFSET } from './newsEventHelpers';
import { sportLabel, vnDateKey, vnDay, type VenueStory } from './sportsDesk';

// Only used on /news?demo=1. No organizer addresses, phone numbers or registration URLs.
const sports = [
  ['Bóng đá', 'FC Bình Minh', 'Sao Mai FC', 3, 2, 'Cúp Sông Xanh', 'Green River Cup', 'Sân 7 người', '7-a-side', 'Sông Xanh', 'court-football-night', 'sport-football-pitch'],
  ['Pickleball', 'Hạ Vy & Nam', 'Hà & Minh', 11, 8, 'Pickleball Bờ Sông Open', 'Riverside Pickleball Open', 'Đôi nam nữ', 'Mixed doubles', 'Bờ Sông', 'real-pickleball-net', 'real-pickleball-outdoor'],
  ['Cầu lông', 'CLB Hải Âu', 'CLB Hừng Đông', 2, 1, 'Cầu lông đôi Hải Âu', 'Seagull Badminton Cup', 'Đôi nam', 'Men’s doubles', 'Hải Âu', 'court-badminton-arena', 'real-badminton-indoor'],
  ['Tennis', 'Lan Chi', 'Minh Tâm', 2, 0, 'Tennis Mùa Nắng', 'Sunshine Tennis Open', 'Đơn nữ', 'Women’s singles', 'Mùa Nắng', 'sport-tennis-sunny', 'court-tennis-pro'],
  ['Bóng rổ', 'Saigon Stars', 'Green Hawks', 72, 69, 'Bóng rổ Phố Mới', 'New Town Basketball Cup', '5 đấu 5', '5 on 5', 'Phố Mới', 'real-basketball-indoor', 'court-basketball-riverside'],
  ['Bóng chuyền', 'Cánh Diều', 'Gió Biển', 3, 1, 'Bóng chuyền Gió Biển', 'Sea Breeze Volleyball Cup', '6 đấu 6', '6 on 6', 'Gió Biển', 'sport-complex-aerial', 'hero-fairway-complex'],
  ['Bóng bàn', 'Đức An', 'Nhật Long', 3, 2, 'Bóng bàn Ánh Dương', 'Sunlight Table Tennis Open', 'Đơn nam', 'Men’s singles', 'Ánh Dương', 'hero-fairway-complex', 'sport-complex-aerial'],
] as const;

export function previewStories(now: number, lang: string): VenueStory[] {
  const en = lang.startsWith('en');
  const midnight = Date.parse(vnDateKey(now) + 'T00:00:00' + VN_UTC_OFFSET);
  const minute = 60_000;
  const instant = (minutes: number) => new Date(midnight + minutes * minute).toISOString();
  const latest = Math.min(20 * 60 + 45, Math.floor((now - midnight) / minute));
  const results: VenueStory[] = [];
  const cups: VenueStory[] = [];
  const previous: VenueStory[] = [];
  const fixtures: VenueStory[] = [];
  sports.forEach(([name, teamA, teamB, a, b, cup, cupEn, formatVi, formatEn, venue, matchImage, cupImage], i) => {
    const sportName = sportLabel(name, lang);
    const venueName = en ? venue + ' Arena' : 'Cụm sân ' + venue;
    const format = en ? formatEn : formatVi;
    const shared = {
      authorName: venueName, authorRole: en ? 'Demo organizer' : 'Ban tổ chức mẫu', readMinutes: 1,
      imageCaption: en ? 'Illustrative photo' : 'Ảnh minh họa', pullQuote: '', keyTakeaways: [],
    };
    const event = {
      tenantId: 'demo-' + i, venueName, sportName, format, status: 'SCHEDULED' as const,
      organizerName: venueName, venueAddress: en ? 'Demo venue' : 'Địa điểm minh họa',
    };
    function result(suffix: string, ends: number, home: string, away: string, scoreA: number, scoreB: number) {
      const slug = 'demo-result-' + i + suffix;
      const score = scoreA + ' – ' + scoreB;
      const title = scoreA === scoreB
        ? (en ? 'A goalless draw at ' : 'Trận hòa không bàn thắng tại ') + venueName
        : en ? 'Victory for ' + home + ' at ' + venueName : home + ' giành chiến thắng tại ' + venueName;
      const recap = home + ' ' + score + ' ' + away + ' · ' + sportName + ' · ' + format;
      const group = ends < 0 ? previous : results;
      group.push({ ...shared, id: slug, slug, category: 'MATCH', categoryLabel: en ? 'Match' : 'Trận đấu',
        layout: 'MATCHDAY', title, sapo: recap, publishedDate: vnDay(instant(ends)),
        coverImageUrl: '/images/' + matchImage + '.jpg',
        sections: [{ heading: en ? 'Final score' : 'Kết quả chung cuộc', paragraphs: [recap, en ? 'This match is fictional.' : 'Trận đấu này dùng để minh họa cách hiển thị kết quả.'] }],
        event: { ...event, startsAt: instant(ends - 75), endsAt: instant(ends), teamA: home, teamB: away, teamAScore: scoreA, teamBScore: scoreB },
      });
    }
    result('', Math.max(0, latest - i * 43), teamA, teamB, a, b);
    if (i === 0) result('-draw', -240, 'FC Mây Trắng', 'Bến Xanh', 0, 0);
    const kick = (i+1)*1440 + (i%3 === 0 ? 18 : 9)*60 + 30;
    const fixtureSlug = 'demo-fixture-' + i;
    fixtures.push({...shared, id:fixtureSlug, slug:fixtureSlug, title:teamA+' – '+teamB,
      authorName: i%2 ? 'Thu An' : 'Hoàng Nam', authorRole: i%2 ? (en?'Staff':'Nhân viên sân') : (en?'Venue owner':'Chủ sân'),
      category:'MATCH', categoryLabel:en?'Fixture':'Lịch thi đấu', layout:'MATCHDAY', publishedDate:vnDay(now),
      sapo:format+' · '+venueName, coverImageUrl:'/images/'+matchImage+'.jpg',
      sections:[{heading:en?'Match information':'Thông tin trước trận', paragraphs:[en?'Arrive 20 minutes before play for check-in and warm-up.':'Có mặt trước 20 phút để điểm danh, nhận số sân và khởi động.',
        en?'Check in at reception and bring your own equipment.':'Tập trung tại quầy lễ tân. Vận động viên tự chuẩn bị trang phục và dụng cụ thi đấu.']}],
      event:{...event,courtName:(en?'Court ':'Sân ')+(i+1),venueAddress:(en?'Demo sports park, zone ':'Công viên thể thao mẫu, khu ')+String.fromCharCode(65+i),
        startsAt:instant(kick), endsAt:instant(kick+90), teamA,teamB},
    });
    const size = [7,2,2,1,5,6,1][i];
    const slug = 'demo-cup-' + i;
    const start = (i + 4) * 1440 + 8 * 60;
    const title = en ? cupEn : cup;
    const capacity = i % 2 ? 24 : 16;
    cups.push({ ...shared, id: slug, slug, category: 'TOURNAMENT', categoryLabel: en ? 'Tournament' : 'Giải đấu',
      layout: 'TOURNAMENT', title, sapo: sportName + ' · ' + format + ' · ' + venueName,
      publishedDate: vnDay(now), coverImageUrl: '/images/' + cupImage + '.jpg',
      sections: [{ heading: en ? 'Registration preview' : 'Thử đăng ký tham dự', paragraphs: [en
        ? 'Use the demo button to try registration. No information is sent and no payment is taken.'
        : 'Bấm Đăng ký thử để xem bước xác nhận. Hệ thống không gửi thông tin cho ban tổ chức và không thu phí.'] }],
      event: { ...event, startsAt: instant(start), endsAt: instant(start + 540), registrationDeadline: instant(start - 2160),
        registration:{mode:size===1?'SINGLE':size===2?'PAIR':'TEAM',minPlayers:size,maxPlayers:size>2?size+4:size,
          question:en?'Club or district':'Câu lạc bộ hoặc khu vực thi đấu'},registered:6+i,
        capacity, participationFeeVnd: [450000, 250000, 0, 200000, 350000, 300000, 0][i] },
    });
  });
  // Alternate the disciplines on the cover while preserving the full per-sport boards.
  return sports.flatMap((_, i) => [results[i], cups[i]]).concat(fixtures, previous);
}
