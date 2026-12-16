// Run with an installed Playwright package; no authenticated/public APIs are used.
// ARENA_PLAYWRIGHT_MODULE may point to a cached Playwright installation.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.ARENA_PLAYWRIGHT_MODULE || 'playwright');
const output = process.env.NEWS_QA_OUTPUT || '/tmp/arena-news-browser';
await fs.mkdir(output, { recursive: true });
const tenantId = '10000000-0000-0000-0000-000000000001';
const now = Date.now();
const at = hours => new Date(now + hours * 3600000).toISOString();
const base = {
  categoryLabel: 'Sự kiện thể thao', authorName: 'Ban tổ chức', authorRole: 'Nhân viên sân',
  publishedDate: '12/12/2026', readMinutes: 2, imageCaption: '', featured: false,
  sapo: 'Gặp gỡ những đội bóng địa phương trong không gian thể thao cuối tuần.',
  pullQuote: 'Hẹn gặp bạn tại sân.', keyTakeaways: [],
  sections: [{ heading: 'Thông tin từ ban tổ chức', paragraphs: ['Mang theo trang phục phù hợp và có mặt trước giờ thi đấu 15 phút.'] }],
};
const event = {
  tenantId, sportName: 'Bóng đá', startsAt: at(72), endsAt: at(75),
  teamA: 'Saigon United', teamB: 'Thủ Đức FC', venueName: 'Arena Riverside',
  venueAddress: '18 Đường ven sông, TP. Hồ Chí Minh', organizerName: 'Arena Riverside',
  status: 'SCHEDULED', contactPhone: '0900000000',
};
function fixtures() {
  return [
    { ...base, id: 'fixture-match', slug: 'derby-cuoi-tuan', category: 'MATCH', layout: 'MATCHDAY', title: 'Derby cuối tuần · Saigon United vs Thủ Đức FC', coverImageUrl: '/images/court-football-night.jpg', event: { ...event } },
    { ...base, id: 'fixture-cup', slug: 'riverside-pickleball-open', category: 'TOURNAMENT', layout: 'TOURNAMENT', title: 'Riverside Pickleball Open 2026', coverImageUrl: '/images/court-pickleball-padel.jpg', event: { ...event, sportName: 'Pickleball', startsAt: at(120), endsAt: at(128), teamA: null, teamB: null, format: 'Đôi nam nữ · Vòng bảng và loại trực tiếp', capacity: 32, prizePoolVnd: 15000000, participationFeeVnd: 250000, registrationDeadline: at(96), registrationUrl: 'https://example.test/organizer-registration' } },
    { ...base, id: 'fixture-spotlight', slug: 'cau-long-giao-huu', category: 'MATCH', layout: 'SPOTLIGHT', title: 'Đêm giao hữu cầu lông · Kết nối cộng đồng', coverImageUrl: '/images/real-badminton-indoor.jpg', event: { ...event, sportName: 'Cầu lông', teamA: 'CLB Riverside', teamB: 'CLB Sunrise', startsAt: at(-1), endsAt: at(2) } },
    { ...base, id: 'fixture-editorial', slug: 'cam-nang-chon-san', category: 'COURT_GUIDE', layout: 'EDITORIAL', categoryLabel: 'Cẩm nang sân', title: 'Chọn mặt sân phù hợp cho buổi tập của bạn', coverImageUrl: '/images/sport-complex-aerial.jpg', event: null },
    { ...base, id: 'fixture-cancelled', slug: 'tran-dau-da-huy', category: 'MATCH', layout: 'MATCHDAY', title: 'Trận giao hữu đã hủy', coverImageUrl: '/images/court-football-night.jpg', event: { ...event, status: 'CANCELLED' } },
    { ...base, id: 'fixture-result', slug: 'ket-qua', category: 'MATCH', layout: 'MATCHDAY', title: 'Kết quả trận giao hữu', coverImageUrl: '/images/court-football-night.jpg', event: { ...event, startsAt: at(-2), endsAt: at(-0.01), teamAScore: 3, teamBScore: 0 } },
    { ...base, id: 'fixture-ended', slug: 'giai-dau-da-ket-thuc', category: 'TOURNAMENT', layout: 'TOURNAMENT', title: 'Giải đấu đã kết thúc', coverImageUrl: '/images/court-pickleball-padel.jpg', event: { ...event, startsAt: at(-72), endsAt: at(-65), format: 'Vòng tròn', prizePoolVnd: null, registrationUrl: 'https://example.test/organizer-registration' } },
  ];
}
const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (const [width, lang, role] of [[1440, 'vi', 'USER'], [390, 'vi', 'USER'], [768, 'en', 'USER'], [1440, 'en', 'MANAGER'], [390, 'vi', 'STAFF']]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 }, timezoneId: 'America/Los_Angeles', reducedMotion: 'reduce' });
    const errors = [];
    const writes = [];
    let articles = fixtures();
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/**', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (!url.pathname.startsWith('/api/')) return route.continue();
      let payload = [];
      if (url.pathname.endsWith('/i18n/bundle')) payload = { messages: {} };
      else if (url.pathname.endsWith('/news/publishing-context')) payload = { canPublishEditorial: role === 'ADMIN', venues: role === 'USER' ? [] : [{ tenantId, name: event.venueName, address: event.venueAddress }] };
      else if ((url.pathname.endsWith('/news/mine') || url.pathname.endsWith('/news/managed'))) payload = role === 'USER' ? [] : articles.filter(a => a.event);
      else if (url.pathname.endsWith('/news') && request.method() === 'GET') payload = articles;
      else if (url.pathname.endsWith('/cancel') && request.method() === 'POST') {
        const slug = decodeURIComponent(url.pathname.split('/').at(-2));
        const existing = articles.find(a => a.slug === slug);
        assert.ok(existing?.event);
        writes.push({ event: { status: 'CANCELLED' }, statusOnly: true });
        payload = { ...existing, event: { ...existing.event, status: 'CANCELLED' } };
        articles = articles.map(a => a.slug === slug ? payload : a);
      }
      else if (request.method() === 'POST' || request.method() === 'PUT') {
        const draft = request.postDataJSON(); writes.push(draft);
        const existing = request.method() === 'PUT' ? articles.find(a => url.pathname.endsWith('/' + a.slug)) : null;
        payload = { ...base, ...draft, id: existing?.id || 'new-fixture', slug: existing?.slug || 'new-fixture', event: draft.event ? { ...draft.event, venueName: event.venueName, venueAddress: event.venueAddress, organizerName: event.organizerName } : null };
        articles = [payload, ...articles.filter(a => a.slug !== payload.slug)];
      } else payload = articles.find(a => url.pathname.endsWith('/' + a.slug)) || {};
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
    });
    await page.goto(`http://127.0.0.1:${process.env.NEWS_QA_PORT || 5417}/news-preview?lang=${lang}&role=${role}`);
    await page.getByText('Riverside Pickleball Open 2026', { exact: true }).first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 1, `Overflow at ${width}: ${overflow}`);
    await page.screenshot({ path: path.join(output, `feed-${role}-${lang}-${width}.png`), fullPage: true });
    const board = page.getByTestId('venue-news-board');
    await board.getByText('3 – 0').waitFor();
    assert.equal(await board.getByRole('link').count(), 1);
    assert.equal(await board.getByRole('link').getAttribute('href'), 'https://example.test/organizer-registration');
    await page.locator('.sports-lead').waitFor();
    assert.equal(await page.locator('.sports-front aside img').count(), 4);
    assert.equal(await page.getByTestId('scores-ticker').locator('.sports-loop').count(), 1);
    await page.screenshot({ path: path.join(output, 'top-' + role + '-' + width + '.png') });
    assert.equal(await page.locator('.sports-progress').count(), 0, 'Reduced motion must disable autoplay');
    assert.equal(await page.locator('.sports-switch,.sports-pause').count(), 0);
    await board.getByText('3 – 0').click();
    await page.locator('article').getByText('3 – 0').first().waitFor({ timeout: 4000 });
    // Shareable event detail must show factual venue/date metadata in GMT+7.
    await page.evaluate(() => { location.hash = 'riverside-pickleball-open'; });
    await page.getByText(/GMT\+7/).first().waitFor();
    assert.ok(await page.getByText('Arena Riverside', { exact: false }).count());
    await page.screenshot({ path: path.join(output, `detail-${role}-${lang}-${width}.png`), fullPage: true });
    if (role !== 'USER') {
      const en = lang === 'en';
      // Edit existing event: source venue/category stay locked and link remains stable.
      await page.getByRole('button', { name: en ? 'Edit' : 'Chỉnh sửa', exact: true }).click();
      await page.locator('#news-title').waitFor();
      assert.ok(await page.locator('#news-cat').isDisabled());
      assert.ok(await page.locator('#news-venue').isDisabled());
      await page.locator('#news-title').fill('Riverside Open · Updated');
      await page.getByRole('button', { name: en ? 'Save Changes' : 'Lưu thay đổi', exact: true }).click();
      await page.waitForFunction(() => location.hash.includes('riverside-pickleball-open') && !document.getElementById('news-title'));
      assert.equal(writes.at(-1)?.event.tenantId, tenantId);
      // Cancellation requires an explicit confirmation and sends CANCELLED.
      await page.getByRole('button', { name: en ? 'Cancel event' : 'Hủy sự kiện', exact: true }).click();
      await page.getByRole('button', { name: en ? 'Confirm cancellation' : 'Xác nhận hủy', exact: true }).click();
      await page.waitForFunction(() => document.body.innerText.includes('CANCELLED') || document.body.innerText.includes('ĐÃ HỦY') || document.body.innerText.includes('Đã hủy'));
      assert.equal(writes.at(-1)?.event.status, 'CANCELLED');
      assert.equal(writes.at(-1)?.statusOnly, true);
      // Compose a fresh matchup and verify preview/publish with explicit Vietnam offset.
      await page.goto(`http://127.0.0.1:${process.env.NEWS_QA_PORT || 5417}/news-preview?lang=${lang}&role=${role}`);
      await page.getByRole('button', { name: en ? 'Publish Match / Tournament' : 'Đăng trận / giải đấu', exact: true }).click();
      await page.locator('#news-title').fill('Trận giao hữu cộng đồng QA');
      await page.locator('#news-sapo').fill('Thông báo từ cụm sân dành cho hai đội thi đấu.');
      await page.locator('#news-sport').fill('Bóng đá');
      await page.locator('#news-team-a').fill('Riverside FC');
      await page.locator('#news-team-b').fill('Sunrise FC');
      await page.locator('#news-body').fill('Có mặt trước giờ bắt đầu 15 phút. Mang theo trang phục phù hợp.');
      await page.screenshot({ path: path.join(output, `composer-${role}-${lang}-${width}.png`), fullPage: true });
      const formOverflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(formOverflow <= 1, `Composer overflow: ${formOverflow}`);
      await page.getByRole('button', { name: en ? 'Publish Now' : 'Xuất bản ngay', exact: true }).click();
      await page.waitForFunction(() => location.hash.includes('new-fixture'));
      assert.equal(writes.at(-1)?.category, 'MATCH');
      assert.equal(writes.at(-1)?.event.tenantId, tenantId);
      assert.match(writes.at(-1)?.event.startsAt, /\+07:00$/);
      assert.equal(writes.length, 3);
      for (const score of [true, false]) {
        await page.goto('http://127.0.0.1:' + (process.env.NEWS_QA_PORT || 5417) + '/news-preview?lang=' + lang + '&role=' + role);
        await board.getByRole('button', { name: score ? (en ? 'Post result' : 'Đăng kết quả') : (en ? 'Announce tournament' : 'Mở đăng ký'), exact: true }).click();
        if (!score) {
          await page.locator('#news-title').fill('Giải đấu cầu lông');
          await page.locator('#news-sapo').fill('Thông báo của ban tổ chức tại sân.');
          await page.locator('#news-body').fill('Thông tin cập nhật từ ban tổ chức giải thể thao.');
        }
        await page.locator('#news-sport').fill('Cầu lông');
        if (score) {
          await page.locator('#news-team-a').fill('Đội Xanh');
          await page.locator('#news-team-b').fill('Đội Đỏ');
          await page.locator('#news-score-a').fill('0');
          await page.locator('#news-score-b').fill('0');
        } else {
          await page.locator('#news-format').fill('Đôi nữ');
          await page.locator('#news-mode').selectOption('EXTERNAL');
          await page.locator('#news-reg-url').fill('https://example.test/join');
        }
        await page.getByRole('button', { name: en ? 'Publish Now' : 'Xuất bản ngay', exact: true }).click();
        await page.waitForFunction(() => location.hash.includes('new-fixture'), null, { timeout: 4000 });
        assert.equal(writes.at(-1).category, score ? 'MATCH' : 'TOURNAMENT');
        if (score) {
          assert.equal(writes.at(-1).title, 'Đội Xanh 0 – 0 Đội Đỏ');
          assert.ok(writes.at(-1).body.includes('Arena Riverside'));
          assert.equal(writes.at(-1).event.teamAScore, 0);
          assert.equal(writes.at(-1).event.teamBScore, 0);
        } else assert.equal(writes.at(-1).event.registrationUrl, 'https://example.test/join');
      }
    }
    assert.deepEqual(errors, [], `Browser errors: ${errors.join(', ')}`);
    results.push({ width, lang, role, overflow, pageErrors: errors, writes: writes.length });
    await page.close();
  }
  for (const mode of ['empty', 'error', 'cancel-error', 'inactive-venue', 'ended-registration']) {
    const page = await browser.newPage({ viewport: { width: 390, height: 850 }, reducedMotion: 'reduce' });
    let retried = false;
    await page.route('**/api/**', async route => {
      const url = new URL(route.request().url());
      if (!url.pathname.startsWith('/api/')) return route.continue();
      const news = url.pathname.endsWith('/news');
      if (mode === 'cancel-error' && url.pathname.endsWith('/cancel')) {
        return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 'ACCESS_FORBIDDEN', message: 'Fixture cancellation denied' }) });
      }
      if (['cancel-error', 'inactive-venue', 'ended-registration'].includes(mode)) {
        const payload = url.pathname.endsWith('/publishing-context') ? { canPublishEditorial: false, venues: mode === 'inactive-venue' ? [] : [{ tenantId, name: event.venueName, address: event.venueAddress }] }
          : url.pathname.endsWith('/mine') ? fixtures().filter(a => a.event) : news ? fixtures() : { messages: {} };
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
      }
      await route.fulfill({ status: news && mode === 'error' && !retried ? 503 : 200, contentType: 'application/json',
        body: JSON.stringify(news ? retried ? fixtures() : mode === 'empty' ? [] : { message: 'Fixture unavailable' } : { messages: {} }) });
    });
    const role = ['cancel-error', 'inactive-venue'].includes(mode) ? 'STAFF' : 'USER';
    await page.goto(`http://127.0.0.1:${process.env.NEWS_QA_PORT || 5417}/news-preview?lang=en&role=${role}`);
    if (mode === 'empty') { await page.getByText('No stories or events match your filters').waitFor(); await page.getByTestId('venue-news-board').locator('.sports-empty-board').first().waitFor(); }
    else if (mode === 'error') {
      await page.getByRole('alert').waitFor();
      retried = true;
      await page.getByRole('button', { name: 'Retry', exact: true }).click();
      await page.getByText('Riverside Pickleball Open 2026', { exact: true }).first().waitFor();
    } else if (mode === 'ended-registration') {
      await page.getByText('Riverside Pickleball Open 2026', { exact: true }).first().waitFor();
      await page.evaluate(() => { location.hash = 'giai-dau-da-ket-thuc'; });
      await page.getByRole('link', { name: /View organizer info page/i }).waitFor();
      assert.equal(await page.getByRole('link', { name: /Open organizer registration/i }).count(), 0);
    } else {
      await page.getByRole('button', { name: /My Posts/ }).click();
      const panel = page.getByRole('region', { name: /Your Published Events/ });
      await panel.waitFor();
      if (mode === 'inactive-venue') {
        assert.equal(await page.getByRole('button', { name: 'Publish Match / Tournament', exact: true }).count(), 0);
        assert.equal(await panel.getByRole('button', { name: 'Edit', exact: true }).count(), 0);
        assert.ok(await panel.getByRole('button', { name: 'Cancel event', exact: true }).count());
      } else {
        await panel.getByRole('button', { name: 'Cancel event', exact: true }).first().click();
        await panel.getByRole('button', { name: 'Confirm cancellation', exact: true }).click();
        await panel.getByRole('alert').waitFor();
        assert.ok(await panel.getByText('Upcoming', { exact: true }).count());
      }
    }
    results.push({ mode, passed: true });
    await page.close();
  }
  // Use a US browser near midnight in Vietnam, so the fixture cannot pass by using device time.
  for (const width of [360, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 980 }, timezoneId: 'America/Los_Angeles', reducedMotion: 'no-preference' });
    page.setDefaultTimeout(5000);
    const fixedNow = '2026-12-13T00:06:00+07:00';
    await page.clock.setFixedTime(new Date(fixedNow));
    const [fixture, cup, , story, , match] = fixtures();
    const result = (slug, sportName, teamA, endsAt, status = 'SCHEDULED') => ({ ...match, id: slug, slug,
      event: { ...match.event, sportName, teamA, startsAt: '2026-12-12T22:00:00+07:00', endsAt, status } });
    const tournament = (slug, sportName, registrationDeadline, status = 'SCHEDULED') => ({ ...cup, slug, id: slug, title: slug,
      event: { ...cup.event, sportName, status, registrationDeadline, startsAt: '2026-12-19T09:00:00+07:00', endsAt: '2026-12-19T17:00:00+07:00' } });
    const data = [result('today', 'Football', 'Đội mới', '2026-12-12T17:02:00Z'),
      result('old', 'Bóng đá', 'Đội hôm qua', '2026-12-12T16:59:59Z'),
      result('cancel', 'Bóng đá', 'Trận hủy', '2026-12-12T17:03:00Z', 'CANCELLED'),
      result('future', 'Bóng đá', 'Chưa đá', '2026-12-12T17:12:00Z'),
      result('other', 'Cầu lông', 'CLB Tân Bình', '2026-12-13T00:00:00+07:00'),
      tournament('Cúp bóng đá', 'Bóng đá sân cỏ nhân tạo', '2026-12-17T12:00:00+07:00'),
      tournament('Giải Pickleball', 'Pickleball', null),
      tournament('Giải đã đóng', 'Bóng đá', fixedNow),
      tournament('Giải đã hủy', 'Football', null, 'CANCELLED'),
      tournament('Giải môn mới', 'Padel', null), story, fixture];
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (!path.startsWith('/api/')) return route.continue();
      const json = path.endsWith('/news') ? data : path.endsWith('/publishing-context') ? {canPublishEditorial: false, venues: [{tenantId, name: event.venueName}]} : path.endsWith('/mine') ? [] : {messages: {}};
      return route.fulfill({ json });
    });
    await page.goto('http://127.0.0.1:' + (process.env.NEWS_QA_PORT || 5417) + '/news-preview?lang=vi&role=STAFF');
    const ticker = page.getByTestId('scores-ticker');
    const track = ticker.locator('.sports-track');
    await track.waitFor();
    const labels = await ticker.locator('.sports-loop').first().locator('button').allTextContents();
    assert.equal(labels.length, 2);
    assert.match(labels[0], /Đội mới/);
    assert.match(labels[1], /CLB Tân Bình/);
    const position = () => track.evaluate(el => el.getBoundingClientRect().x);
    await page.mouse.move(0,0);
    const x = await position();
    await page.waitForTimeout(350);
    assert.ok(await position() < x - 4);
    assert.equal(await page.locator('.sports-switch,.sports-pause').count(), 0);
    const board = page.getByTestId('venue-news-board');
    assert.equal(await board.locator('.sports-group').count(), 5);
    const dates = board.getByRole('group', { name: 'Ngày kết thúc trận' });
    await dates.getByRole('button', { name: 'Hôm nay' }).click();
    assert.equal(await board.locator('.sports-result').count(), 2);
    await dates.getByRole('button', { name: 'Hôm qua' }).click();
    assert.equal(await board.locator('.sports-result').count(), 1);
    const custom = dates.locator('input[type=date]');
    await custom.fill('2026-12-11');
    assert.equal(await board.locator('.sports-result').count(), 0);
    await board.getByText('Chưa có tỷ số trong ngày này.').waitFor();
    await custom.fill('2026-12-13');
    assert.equal(await board.locator('.sports-result').count(), 2);
    await dates.getByRole('button', { name: 'Mọi ngày' }).click();
    assert.equal(await custom.inputValue(), '');
    const choose = async name => {
      const button = page.locator('.sports-nav').getByRole('button', { name, exact: true });
      if (!await button.isVisible()) await page.locator('.sports-nav').getByRole('button', { name: 'Chọn môn thể thao' }).click();
      await page.locator('.sports-nav').getByRole('button', { name, exact: true }).click();
    };
    await choose('Bóng đá');
    assert.equal(await board.locator('.sports-result').count(), 2);
    assert.equal(await board.locator('.sports-cup').count(), 1);
    assert.match(await board.innerText(), /Cúp bóng đá/);
    assert.doesNotMatch(await board.innerText(), /CLB Tân Bình|Giải đã đóng|Giải đã hủy|Giải Pickleball/);
    await page.locator('.sports-filters').getByRole('button', { name: 'Đăng ký giải đấu' }).click();
    assert.equal(await board.locator('.sports-result').count(), 0);
    await choose('Padel');
    assert.equal(await ticker.locator('h2').innerText().then(s => s.toLowerCase()), 'tin mới');
    assert.match(await board.innerText(), /Giải môn mới/);
    await choose('Cầu lông');
    assert.equal(await board.getByRole('link').count(), 0);
    await page.locator('.sports-filters').getByRole('button', { name: 'Kết quả trận đấu' }).click();
    assert.equal(await board.locator('.sports-result').count(), 1);
    const search = page.getByRole('searchbox');
    if (!await search.isVisible()) await page.locator('.sports-nav').getByRole('button', { name: 'Tìm kiếm' }).click();
    await search.fill('tan binh');
    assert.match(await board.innerText(), /CLB Tân Bình/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await board.getByRole('button', { name: 'Đăng kết quả' }).click();
    assert.equal(await page.locator('#news-sport').inputValue(), 'Cầu lông');
    assert.equal(await page.locator('#news-ends').inputValue(), '2026-12-13T00:06');
    results.push({ mode: 'sports, ticker, Vietnam midnight and deadlines', width, passed: true });
    await page.close();
  }
  for (const width of [390,1440]) {
    const page = await browser.newPage({ viewport:{width,height:920}, reducedMotion:'reduce' });
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const cup = fixtures()[1];
    cup.event = {...cup.event, registrationUrl:null, registered:0, registration:{mode:'PAIR',minPlayers:2,maxPlayers:2,question:'CLB?'}};
    let entry = null;
    await page.route('**/api/**',async route=>{
      const req=route.request(), u=new URL(req.url());
      if(!u.pathname.startsWith('/api/')) return route.continue();
      let json = {messages:{}};
      if(u.pathname.endsWith('/news') || u.pathname.endsWith('/managed')) json=[cup];
      if(u.pathname.endsWith('/publishing-context')) json={canPublishEditorial:false,venues:[{tenantId,name:event.venueName}]};
      if(u.pathname.endsWith('/mine')) json=[];
      if(u.pathname.endsWith('/entry')) {
        if(req.method()==='POST') entry={submittedAt:at(0),consentedAt:at(0),consentVersion:'venue-tournament-entry-v1',entry:req.postDataJSON()};
        if(req.method()==='DELETE') entry=null;
        json={mine:entry,registered:entry?1:0};
      }
      if(u.pathname.endsWith('/entries')) json={entries:entry?[entry]:[],total:entry?1:0};
      return route.fulfill({json});
    });
    await page.goto('http://127.0.0.1:'+(process.env.NEWS_QA_PORT || 5417)+'/news-preview?lang=vi&role=STAFF');
    await page.locator('.sports-cup>.sports-demo-action').click();
    const d=page.getByRole('dialog');
    for(const [name,value] of Object.entries({player0:'An',player1:'Bình',phone:'0900000000',email:'pair@example.test',answer:'CLB Ban Mai'})) {
      await d.locator('input[name='+name+']').fill(value);
    }
    await d.getByRole('checkbox').check();
    await d.getByRole('button',{name:'Gửi đăng ký'}).click();
    await d.locator('.venue-receipt').waitFor();
    assert.equal(entry.entry.players.length,2);
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Giải của sân'}).click();
    await page.locator('.venue-row').click();
    await page.locator('.venue-roster summary').first().click();
    await page.locator('.venue-panel .venue-receipt').waitFor();
    assert.match(await page.locator('.venue-panel').innerText(), /pair@example.test/);
    await page.screenshot({path:path.join(output,'operators-'+width+'.png')});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await page.locator('.sports-cup>.sports-demo-action').click();
    await d.getByRole('button',{name:'Rút đăng ký'}).click();
    await d.getByRole('button',{name:'Xác nhận rút đăng ký'}).click();
    await d.locator('input[name=player1]').waitFor();
    assert.equal(entry,null);
    await page.keyboard.press('Escape');
    await page.locator('.venue-operator').getByRole('button',{name:'Mở đăng ký'}).click();
    await page.locator('#news-sport').fill('Bóng đá');
    await page.waitForFunction(() => document.querySelector('#news-mode').value === 'TEAM');
    assert.equal(await page.locator('.venue-rules input[type=number]').first().inputValue(),'7');
    await page.locator('#news-court').fill('A3');
    await page.getByRole('checkbox',{name:'Gửi vào hộp thông báo của người theo dõi sân'}).check();
    await page.locator('#news-mode').scrollIntoViewIfNeeded();
    await page.screenshot({path:path.join(output,'rules-'+width+'.png')});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    assert.deepEqual(errors,[]);
    results.push({mode:'pair registration, private roster, withdrawal and team form',width,passed:true});
    await page.close();
  }
  // The opt-in preview has no news API traffic, even for a staff session.
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width === 390,
      timezoneId: 'America/Los_Angeles', reducedMotion: 'no-preference' });
    const requests = [];
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/**', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (url.pathname.includes('news') || request.method() !== 'GET') requests.push(url.pathname);
      return route.fulfill({ json: { messages: {} } });
    });
    const url = 'http://127.0.0.1:' + (process.env.NEWS_QA_PORT || 5417) + '/news-preview?demo=1&role=STAFF&lang=vi';
    await page.goto(url);
    const lead = page.locator('.sports-lead');
    const progress = page.locator('.sports-progress>span');
    await lead.waitFor();
    await page.mouse.move(1, 1);
    const first = await lead.innerText();
    const teasers = await page.locator('.sports-front aside').innerText();
    assert.equal(await page.locator('.sports-result').count(), 8);
    assert.equal(await page.locator('.sports-cup').count(), 7);
    assert.equal(await page.locator('.sports-loop').first().locator('button').count(), 7);
    assert.equal(await page.locator('.sports-board>section>header>button').count(), 0);
    const choose = name => {
      const button = page.getByRole('button', { name, exact: true });
      return width === 390 ? button.tap() : button.click();
    };
    await page.waitForFunction(text => document.querySelector('.sports-lead').innerText !== text, first, { timeout: 10000 });
    assert.equal(await page.locator('.sports-front aside').innerText(), teasers);
    assert.equal(await page.locator('.sports-switch,.sports-pause').count(),0);
    await choose('Lịch thi đấu');
    assert.equal(await page.locator('.venue-games>button').count(),7);
    await page.locator('.venue-games>button').first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(650);
    await page.screenshot({path:path.join(output,'fixtures-'+width+'.png')});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await choose('Kết quả trận đấu');
    await choose('Hôm qua');
    assert.match(await page.locator('.sports-result').innerText(), /0 – 0/);
    await choose('Hôm nay');
    assert.equal(await page.locator('.sports-result').count(), 7);
    await choose('Đăng ký giải đấu');
    await choose('Bóng đá');
    assert.equal(await page.locator('.sports-cup').count(), 1);
    await choose('Đăng ký thử');
    const dialog = page.getByRole('dialog');
    await page.waitForTimeout(500);
    await page.screenshot({path:path.join(output,'entry-'+width+'.png')});
    assert.equal(await dialog.locator('input[name^=player]').count(),7);
    await dialog.getByRole('button', { name: 'Xác nhận đăng ký thử' }).click();
    await dialog.getByText('Đã hoàn tất đăng ký thử').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.sports-cup>button:first-child').click();
    await page.locator('article .sports-demo-banner').waitFor();
    await page.reload();
    await page.locator('article .sports-demo-banner').waitFor();
    await choose('Đăng ký thử');
    await dialog.waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    results.push({ mode: 'carousel and isolated signup preview', width, passed: true });
    await page.close();
  }
  await fs.writeFile(path.join(output, 'summary.json'), JSON.stringify({ fixtureOnly: true, checks: results }, null, 2));
  console.log(JSON.stringify(results));
} finally {
  await browser.close();
}
