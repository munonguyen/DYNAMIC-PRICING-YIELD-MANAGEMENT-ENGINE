import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const { chromium } = await import(process.env.ARENA_PLAYWRIGHT_MODULE);
const [url, out] = process.argv.slice(2);
const browser = await chromium.launch({ headless: true });
const checks = [], errors = [];
let page;
async function open(query = '', width = 390) {
  if (page) await page.close();
  page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:') || route.request().url().startsWith('data:') ? route.continue() : route.abort());
  await page.goto(url + query);
  await page.getByTestId('nearby-scan').waitFor();
}
async function check(name, run) {
  await run(); checks.push(name); process.stdout.write(`PASS ${name}\n`);
}
const scan = () => page.getByTestId('nearby-scan').click();
const ready = () => page.waitForFunction(() => document.querySelectorAll('[data-testid="nearby-court-distance"]').length > 0);
try {
  await check('Opt-in GPS, nearest cards, privacy and destination-only directions', async () => {
    await open(); await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.qa.gpsCalls), 0);
    assert.equal(await page.evaluate(() => window.qa.posts.length), 0);
    await scan(); await ready();
    assert.equal(await page.getByTestId('nearby-court-distance').count(), 2);
    const report = await page.evaluate(() => ({ posts: window.qa.posts, options: window.qa.options,
      local: JSON.stringify(localStorage), session: JSON.stringify(sessionStorage), url: location.href }));
    assert.deepEqual(report.options, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    assert.equal(report.posts[0].url, '/api/v1/search/courts/nearby');
    assert.equal(report.posts[0].cache, 'no-store'); assert.equal(report.posts[0].credentials, 'omit');
    assert(!JSON.stringify({ ...report, posts: [] }).includes('10.123456'));
    const link = page.getByTestId('nearby-directions').first();
    const dest = new URL(await link.getAttribute('href'));
    assert.equal(dest.searchParams.get('api'), '1'); assert.equal(dest.searchParams.get('destination'), '10,106');
    assert(!dest.searchParams.has('origin')); assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
    assert((await page.getByTestId('nearby-status').innerText()).includes('tọa độ'));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: join(out, 'nearby-vi-390.png'), fullPage: true });
  });
  for (const [mode, text] of [['denied', 'chưa cho phép'], ['timeout', 'quá lâu'], ['unavailable', 'Chưa xác định'], ['expired', 'quá 5 phút']]) {
    await check(`GPS ${mode} clears results and offers a manual exit`, async () => {
      await open(); await scan(); await ready();
      await page.evaluate(mode => { window.qa.geoMode = mode; }, mode);
      await scan(); await page.getByTestId('nearby-status').getByText(text, { exact: false }).waitFor();
      assert.equal(await page.getByTestId('nearby-court-distance').count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Sân Tennis 1', exact: true }).count(), 0);
      await page.getByTestId('nearby-clear').click();
      await page.getByRole('button', { name: 'Sân Tennis 1', exact: true }).waitFor();
    });
  }
  await check('A late GPS callback after clear cannot re-enable nearby mode', async () => {
    await open(); await page.evaluate(() => { window.qa.geoMode = 'deferred'; }); await scan();
    await page.getByTestId('nearby-clear').click();
    await page.evaluate(() => window.qa.pendingGeo()); await page.waitForTimeout(350);
    assert.equal(await page.evaluate(() => window.qa.posts.length), 0);
    assert.equal(await page.getByTestId('nearby-court-distance').count(), 0);
  });
  await check('Changed radius ignores stale HTTP replies and resets pagination', async () => {
    await open(); await page.evaluate(() => { window.qa.httpMode = 'deferred'; }); await scan();
    await page.waitForFunction(() => !!window.qa.pendingHttp);
    await page.getByTestId('nearby-radius').selectOption('25'); await ready();
    assert.equal(await page.getByTestId('nearby-court-distance').count(), 3);
    await page.evaluate(() => window.qa.pendingHttp()); await page.waitForTimeout(100);
    assert.equal(await page.getByTestId('nearby-court-distance').count(), 3);
    assert.equal(await page.evaluate(() => window.qa.posts.at(-1).body.offset), 0);
  });
  await check('API errors never masquerade as an empty successful scan or all-list fallback', async () => {
    await open(); await scan(); await ready();
    await page.evaluate(() => { window.qa.httpMode = 'failure'; });
    await page.getByTestId('nearby-radius').selectOption('10');
    await page.getByTestId('nearby-status').getByText('Không tải được', { exact: false }).waitFor();
    assert.equal(await page.getByTestId('nearby-court-distance').count(), 0);
  });
  await check('Low accuracy warning, missing catalogue disclosure and English desktop layout', async () => {
    await open('?lang=en&orphan=1', 1440); await page.evaluate(() => { window.qa.geoMode = 'inaccurate'; });
    await scan(); await ready();
    const text = await page.getByTestId('nearby-status').innerText();
    assert(text.includes('imprecise')); assert(text.includes('absent from the loaded catalogue'));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: join(out, 'nearby-low-accuracy-en-1440.png'), fullPage: true });
  });
  await check('Explicit second page loads all 110 matches without repeating GPS', async () => {
    await open('?many=1&lang=en', 1440); await scan(); await ready();
    assert((await page.getByTestId('nearby-status').innerText()).includes('100/110'));
    await page.getByTestId('nearby-load-more').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="nearby-status"]')?.textContent.includes('110/110'));
    assert.equal(await page.getByTestId('nearby-load-more').count(), 0);
    assert.equal(await page.evaluate(() => window.qa.posts[1].body.offset), 100);
    assert.equal(await page.evaluate(() => window.qa.gpsCalls), 1);
  });
  await check('Canonical search and sport filters refetch without another GPS prompt', async () => {
    await open(); await scan(); await ready();
    await page.locator('input[type="search"]').fill('none');
    await page.waitForFunction(() => window.qa.posts.at(-1)?.body.q === 'none');
    await page.waitForTimeout(100); assert.equal(await page.getByTestId('nearby-court-distance').count(), 0);
    await page.locator('input[type="search"]').fill('');
    await page.locator('[data-sport-filter="FOOTBALL"]').click();
    await page.waitForFunction(() => window.qa.posts.at(-1)?.body.sport === 'FOOTBALL');
    assert.equal(await page.evaluate(() => window.qa.gpsCalls), 1);
  });
  await check('Unsupported location and insecure contexts offer useful error states', async () => {
    await open(); await page.evaluate(() => { Object.defineProperty(navigator, 'geolocation', { configurable: true, value: undefined }); });
    await scan(); await page.getByTestId('nearby-status').getByText('chưa hỗ trợ', { exact: false }).waitFor();
    assert.equal(await page.evaluate(() => window.qa.posts.length), 0);
    await open(); await page.evaluate(() => { Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false }); });
    await scan(); await page.getByTestId('nearby-status').getByText('HTTPS', { exact: false }).waitFor();
    assert.equal(await page.evaluate(() => window.qa.gpsCalls), 0);
  });
  await check('Five-minute position expiry blocks subsequent filter searches', async () => {
    await open(); await page.clock.install(); await scan(); await ready();
    const before = await page.evaluate(() => window.qa.posts.length);
    await page.clock.fastForward(300_001);
    await page.getByTestId('nearby-status').getByText('quá 5 phút', { exact: false }).waitFor();
    await page.getByTestId('nearby-radius').selectOption('25'); await page.clock.fastForward(1000);
    assert.equal(await page.getByTestId('nearby-court-distance').count(), 0);
    assert.equal(await page.evaluate(() => window.qa.posts.length), before);
  });
  await check('Slow API times out instead of leaving scanning controls disabled indefinitely', async () => {
    await open(); await page.clock.install();
    await page.evaluate(() => { window.qa.httpMode = 'deferred'; }); await scan();
    await page.waitForFunction(() => !!window.qa.pendingHttp);
    await page.clock.fastForward(15_001);
    await page.getByTestId('nearby-status').getByText('Không tải được', { exact: false }).waitFor();
    assert.equal(await page.getByTestId('nearby-scan').isEnabled(), true);
    await page.evaluate(() => window.qa.pendingHttp());
    assert.equal(await page.getByTestId('nearby-court-distance').count(), 0);
  });
  await check('Second page failure preserves identified results and supports retry', async () => {
    await open('?many=1&lang=en'); await scan(); await ready();
    await page.evaluate(() => { window.qa.httpMode = 'failure'; });
    await page.getByTestId('nearby-load-more').click();
    await page.getByRole('alert').getByText('Could not load', { exact: false }).waitFor();
    assert((await page.getByTestId('nearby-status').innerText()).includes('100/110'));
    await page.evaluate(() => { window.qa.httpMode = 'success'; });
    await page.getByTestId('nearby-load-more').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="nearby-status"]')?.textContent.includes('110/110'));
    assert.equal(await page.evaluate(() => window.qa.posts.at(-1).body.offset), 100);
  });
  await open('?lang=en', 1440); await scan(); await ready();
  await page.screenshot({ path: join(out, 'nearby-en-1440.png'), fullPage: true });
  assert.deepEqual(errors, []);
  await writeFile(join(out, 'summary.json'), JSON.stringify({ passed: checks.length, checks, runtimeErrors: errors,
    syntheticFixtures: true, productionRequests: false, widths: [390, 1440] }, null, 2));
} catch (error) {
  await page?.screenshot({ path: join(out, 'failure.png'), fullPage: true });
  await writeFile(join(out, 'failure.json'), JSON.stringify({ passed: checks, error: String(error), runtimeErrors: errors }, null, 2));
  throw error;
} finally { await browser.close(); }
