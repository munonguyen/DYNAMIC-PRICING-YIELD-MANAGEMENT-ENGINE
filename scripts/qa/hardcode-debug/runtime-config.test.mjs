import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, writeFileSync, cpSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import vm from 'node:vm';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const require = createRequire(join(root, 'frontend/package.json'));
const { resolveConfig } = await import(require.resolve('vite'));
const ts = require('typescript');
const { io } = require('socket.io-client');

function tempDirectory(t) {
  const dir = mkdtempSync(join(tmpdir(), 'arenapulse-config-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function viteConfig(t, envText = '', mode = 'development') {
  const dir = tempDirectory(t);
  cpSync(join(root, 'frontend/vite.config.ts'), join(dir, 'vite.config.ts'));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  symlinkSync(join(root, 'frontend/node_modules'), join(dir, 'node_modules'), 'dir');
  writeFileSync(join(dir, `.env.${mode}.local`), envText);
  return resolveConfig({ configFile: join(dir, 'vite.config.ts'), root: dir, mode }, 'serve');
}

function evaluateTypescript(source, environment, mocks = {}) {
  const compiled = ts.transpileModule(source, { fileName: 'fixture.tsx', compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React,
  } }).outputText;
  const context = { exports: {}, URL, process: { env: environment }, require: name => mocks[name] || {} };
  vm.runInNewContext(compiled, context);
  return context.exports;
}

test('Vite defaults match backend and OAuth ports without npm overriding them', async t => {
  const config = await viteConfig(t);
  assert.equal(config.server.port, 5174);
  assert.equal(config.server.strictPort, true);
  assert.equal(config.server.proxy['/api'].target, 'http://localhost:8080');
  assert.equal(config.server.proxy['/socket.io'].ws, true);
  const pkg = JSON.parse(readFileSync(join(root, 'frontend/package.json'), 'utf8'));
  assert.equal(pkg.scripts.dev, 'vite');
});

test('Vite uses mode dotenv proxy/port settings and exported shell overrides', async t => {
  const env = 'VITE_DEV_PORT=29174\nVITE_API_TARGET=http://127.0.0.1:29180\nVITE_SOCKET_TARGET=http://127.0.0.1:29181\n';
  const config = await viteConfig(t, env, 'staging');
  assert.equal(config.server.port, 29174);
  assert.equal(config.server.proxy['/api'].target, 'http://127.0.0.1:29180');
  assert.equal(config.server.proxy['/socket.io'].target, 'http://127.0.0.1:29181');
  const previous = process.env.VITE_API_TARGET;
  try {
    process.env.VITE_API_TARGET = 'http://127.0.0.1:29182';
    const override = await viteConfig(t, env, 'staging');
    assert.equal(override.server.proxy['/api'].target, process.env.VITE_API_TARGET);
  } finally {
    if (previous === undefined) delete process.env.VITE_API_TARGET;
    else process.env.VITE_API_TARGET = previous;
  }
});

test('Vite rejects invalid ports before starting', async t => {
  await assert.rejects(viteConfig(t, 'VITE_DEV_PORT=invalid\n'), /VITE_DEV_PORT must be an integer/);
});

test('Mobile socket follows local/staging API origin unless explicitly overridden', () => {
  const source = readFileSync(join(root, 'mobile/src/services/chatSocket.ts'), 'utf8');
  for (const api of ['http://127.0.0.1:8080/api/v1', 'https://staging.example.test/api/v1', 'https://arenapulse.online/api/v1']) {
    const exported = evaluateTypescript(source, {}, { './apiClient': { API_BASE_URL: api } });
    assert.equal(exported.SOCKET_SERVER_URL, new URL(api).origin);
  }
  const explicit = evaluateTypescript(source, { EXPO_PUBLIC_SOCKET_URL: ' https://socket.example.test/ ' },
    { './apiClient': { API_BASE_URL: 'http://127.0.0.1:8080/api/v1' } });
  assert.equal(explicit.SOCKET_SERVER_URL, 'https://socket.example.test');
});

async function backend(t, handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}

async function gateway(t, backendUrl, extraEnv = {}) {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const child = spawn(process.execPath, [join(root, 'realtime/chat-socket-server.mjs')], {
    cwd: root, env: { ...process.env, CHAT_SOCKET_PORT: String(port), CHAT_BACKEND_BASE: backendUrl, ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const output = { stdout: '', stderr: '' };
  child.stdout.on('data', chunk => { output.stdout += chunk; });
  child.stderr.on('data', chunk => { output.stderr += chunk; });
  t.after(async () => { if (child.exitCode === null) { child.kill(); await once(child, 'exit'); } });
  const deadline = Date.now() + 5000;
  while (!output.stdout.includes('gateway listening')) {
    assert.equal(child.exitCode, null, output.stderr);
    assert.ok(Date.now() < deadline, 'Gateway startup timed out');
    await delay(10);
  }
  return { url: `http://127.0.0.1:${port}`, output };
}

function socket(t, url, token = 'fixture-token-private') {
  const client = io(url, { auth: { token }, transports: ['websocket'], reconnection: false, timeout: 3000 });
  t.after(() => client.disconnect());
  return client;
}

test('Realtime logs upstream failures without exposing token/body and still rejects access', async t => {
  const upstream = await backend(t, (_req, res) => { res.writeHead(503); res.end('fixture-upstream-private'); });
  const { url, output } = await gateway(t, upstream);
  const client = socket(t, url);
  const [error] = await once(client, 'connect_error');
  assert.equal(error.message, 'UNAUTHORIZED');
  assert.match(output.stderr, /Token verification upstream HTTP 503/);
  assert.doesNotMatch(output.stderr, /fixture-token-private|fixture-upstream-private/);
});

test('Realtime separates normal rejected credentials from infrastructure failures', async t => {
  const upstream = await backend(t, (_req, res) => { res.writeHead(401); res.end(); });
  const { url, output } = await gateway(t, upstream);
  const [error] = await once(socket(t, url), 'connect_error');
  assert.equal(error.message, 'UNAUTHORIZED');
  assert.equal(output.stderr, '');
});

test('Realtime timeout can be configured for debugging slow backends', async t => {
  const upstream = await backend(t, (_req, res) => {
    setTimeout(() => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"id":"fixture-user","roles":[]}'); }, 180);
  });
  const short = await gateway(t, upstream, { CHAT_BACKEND_TIMEOUT_MS: '50' });
  const [error] = await once(socket(t, short.url), 'connect_error');
  assert.equal(error.message, 'UNAUTHORIZED');
  assert.match(short.output.stderr, /Token verification unavailable: TimeoutError/);
  const long = await gateway(t, upstream, { CHAT_BACKEND_TIMEOUT_MS: '1000' });
  await once(socket(t, long.url), 'connect');
  assert.equal(long.output.stderr, '');
});

test('Realtime logs conversation upstream failure while preserving room access guard', async t => {
  const upstream = await backend(t, (req, res) => {
    const auth = req.url === '/api/v1/users/me';
    res.writeHead(auth ? 200 : 503, { 'Content-Type': 'application/json' });
    res.end(auth ? '{"id":"fixture-user","roles":[]}' : '{}');
  });
  const { url, output } = await gateway(t, upstream);
  const client = socket(t, url);
  await once(client, 'connect');
  const result = await client.timeout(2000).emitWithAck('chat:join', { conversationId: 'fixture-conversation' });
  assert.deepEqual(result, { ok: false, error: 'FORBIDDEN' });
  assert.match(output.stderr, /Conversation access upstream HTTP 503/);
});

test('Realtime rejects invalid timeout settings before opening a listener', () => {
  const result = spawnSync(process.execPath, [join(root, 'realtime/chat-socket-server.mjs')], {
    env: { ...process.env, CHAT_BACKEND_TIMEOUT_MS: 'NaN' }, encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /CHAT_BACKEND_TIMEOUT_MS must be an integer/);
  assert.equal(result.stdout, '');
});

test('Mobile normalization removes fabricated ratings/trust while preserving real API data', () => {
  const source = readFileSync(join(root, 'mobile/src/services/apiClient.ts'), 'utf8') + '\nexport { enrichListing, normalizeReviewItem };';
  const api = evaluateTypescript(source, {}, { '@/i18n': { __esModule: true, default: { t: key => key } } });
  const missing = api.enrichListing({ upcomingSlots: [], venueAddress: '', galleryMedia: [] });
  assert.equal(missing.rating, 0);
  assert.equal(missing.provider.verified, false);
  assert.equal(missing.provider.responseRatePct, null);
  assert.equal(missing.provider.commissionRatePct, 0);
  assert.equal(api.enrichListing({ ...missing, avgRating: 0, rating: 4.8 }).rating, 0);
  const real = { ...missing, avgRating: 4.2, provider: { ...missing.provider, verified: true, yearsPartner: 4, responseRatePct: 92, commissionRatePct: 12 } };
  const actual = api.enrichListing(real);
  assert.equal(actual.rating, 4.2);
  assert.equal(actual.provider.verified, true);
  assert.equal(actual.provider.commissionRatePct, 12);
  assert.equal(api.normalizeReviewItem({ id: 'fixture', createdAt: '', rating: 0 }).rating, 0);
  assert.equal(api.normalizeReviewItem({ id: 'fixture', createdAt: '', overallRating: 3 }).rating, 3);
});

test('Mobile rating presentation distinguishes missing/invalid values from real ratings', () => {
  const formatters = evaluateTypescript(readFileSync(join(root, 'mobile/src/utils/formatters.ts'), 'utf8'), {});
  for (const missing of [undefined, null, 0, NaN, Infinity, -1, 6]) {
    assert.equal(formatters.formatRating(missing), '—');
    assert.equal(formatters.formatReviewStars(missing), '—');
  }
  assert.equal(formatters.formatRating(4.2), '4.2');
  assert.equal(formatters.formatReviewStars(4.2), '★★★★');
});

test('Mobile provider header renders only supplied trust, follower, online and voucher facts', () => {
  const createElement = (type, props, ...children) => ({ type, props, children });
  const header = evaluateTypescript(readFileSync(join(root, 'mobile/src/components/shop/LessorProfileHeader.tsx'), 'utf8'), {}, {
    react: { __esModule: true, default: { createElement } },
    'react-native': { StyleSheet: { create: x => x }, View: 'View', Text: 'Text', Pressable: 'Pressable', ImageBackground: 'ImageBackground' },
    'react-i18next': { useTranslation: () => ({ t: key => key }) },
    '@/theme': { COLORS: {}, RADII: {}, SHADOWS: {}, SPACING: {}, TYPOGRAPHY: {} },
    '@/services/apiClient': { resolveMediaUrl: x => x },
    '@/utils/formatters': { getInitials: () => 'FX', formatCompactCount: x => String(x) },
  });
  const props = { provider: { providerName: 'Fixture', verified: false }, isFollowed: false };
  const missing = JSON.stringify(header.LessorProfileHeader(props));
  assert.doesNotMatch(missing, /verifiedVenue|onlineDefault|voucherDefault|"KYC"|"128"/);
  assert.match(missing, /lessorHeader.partner/);
  assert.match(missing, /—/);
  const real = JSON.stringify(header.LessorProfileHeader({ ...props, provider: {
    ...props.provider, verified: true, followersCount: 9, onlineStatusLabel: 'Available', voucherLabel: 'Live offer',
  } }));
  assert.match(real, /verifiedVenue/);
  assert.match(real, /"KYC"/);
  assert.match(real, /"9"/);
  assert.match(real, /Available/);
  assert.match(real, /Live offer/);
  for (const rate of [0, 80]) {
    const rateOnly = JSON.stringify(header.LessorProfileHeader({ ...props, provider: {
      ...props.provider, responseRatePct: rate, responseTimeLabel: '',
    } }));
    assert.ok(rateOnly.includes(`\"${rate}%\"`), 'A supplied rate does not require a response-time label');
  }
});
