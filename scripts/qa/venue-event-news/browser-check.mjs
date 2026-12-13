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
    { ...base, id: 'fixture-result', slug: 'ket-qua', category: 'MATCH', layout: 'MATCHDAY', title: 'Kết quả trận giao hữu', coverImageUrl: '/images/court-football-night.jpg', event: { ...event, startsAt: at(-24), endsAt: at(-22), teamAScore: 3, teamBScore: 0 } },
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
      else if (url.pathname.endsWith('/news/mine')) payload = role === 'USER' ? [] : articles.filter(a => a.event);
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
    await page.getByText(lang === 'vi' ? 'Đọc nhiều tuần này' : 'Most Read This Week', { exact: true }).first().waitFor({ timeout: 3000 });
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
        await page.locator('#news-title').fill(score ? 'Kết quả giao hữu' : 'Giải đấu cầu lông');
        await page.locator('#news-sapo').fill('Thông báo của ban tổ chức tại sân.');
        await page.locator('#news-sport').fill('Cầu lông');
        await page.locator('#news-body').fill('Thông tin cập nhật từ ban tổ chức giải thể thao.');
        if (score) {
          await page.locator('#news-team-a').fill('Đội Xanh');
          await page.locator('#news-team-b').fill('Đội Đỏ');
          await page.locator('#news-score-a').fill('0');
          await page.locator('#news-score-b').fill('0');
        } else {
          await page.locator('#news-format').fill('Đôi nữ');
          await page.locator('#news-reg-url').fill('https://example.test/join');
        }
        await page.getByRole('button', { name: en ? 'Publish Now' : 'Xuất bản ngay', exact: true }).click();
        await page.waitForFunction(() => location.hash.includes('new-fixture'), null, { timeout: 4000 });
        assert.equal(writes.at(-1).category, score ? 'MATCH' : 'TOURNAMENT');
        if (score) {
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
    if (mode === 'empty') await page.getByText('No stories or events match your filters').waitFor();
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
  await fs.writeFile(path.join(output, 'summary.json'), JSON.stringify({ fixtureOnly: true, checks: results }, null, 2));
  console.log(JSON.stringify(results));
} finally {
  await browser.close();
}
