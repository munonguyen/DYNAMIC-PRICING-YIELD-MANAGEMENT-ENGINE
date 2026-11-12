import http from 'node:http';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import path from 'node:path';

const require = createRequire(path.resolve('frontend/package.json'));
const { io } = require('socket.io-client');

const API_HOST = '127.0.0.1';
const API_PORT = 8085;
const SOCKET_URL = 'http://127.0.0.1:18125';
const TARGET_GROUP_ID = 'a0000000-0000-0000-0000-000000000001';
const TARGET_POST_ID = 'f1000000-0000-0000-0000-000000000001';
const CONCURRENT_USERS = Number(process.env.BENCH_USERS || 1000);

const keepAliveAgent = new http.Agent({
  keepAlive: true,
  maxSockets: Math.max(1200, CONCURRENT_USERS + 200),
  maxFreeSockets: 256,
});

function httpJson({ method = 'GET', path: reqPath, headers = {}, body = null }) {
  return new Promise((resolve) => {
    const start = performance.now();
    const payload = body ? JSON.stringify(body) : null;
    const reqHeaders = { ...headers };
    if (payload) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(
      {
        hostname: API_HOST,
        port: API_PORT,
        path: reqPath,
        method,
        headers: reqHeaders,
        agent: keepAliveAgent,
        timeout: 15_000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const ms = performance.now() - start;
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode || 0, ms, json, raw, error: null });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('HTTP_TIMEOUT'));
    });
    req.on('error', (err) => {
      resolve({ status: 0, ms: performance.now() - start, json: null, raw: '', error: err.message });
    });

    if (payload) req.write(payload);
    req.end();
  });
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

function summarizeLatencies(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    avgMs: sorted.length ? Number((sum / sorted.length).toFixed(2)) : 0,
    minMs: sorted.length ? Number(sorted[0].toFixed(2)) : 0,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted.length ? Number(sorted[sorted.length - 1].toFixed(2)) : 0,
  };
}

async function waitForBackendReady() {
  for (let i = 0; i < 60; i++) {
    const res = await httpJson({ path: '/api/v1/sport-types' });
    if (res.status === 200) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Backend did not become ready on :8085 within 60s');
}

async function createBenchUsers(count = 3) {
  const tokens = [];
  const suffix = Date.now().toString(36);
  for (let i = 0; i < count; i++) {
    const username = `bench_${suffix}_${i}`;
    const password = 'BenchPassword@2026!';
    const regRes = await httpJson({
      method: 'POST',
      path: '/api/v1/auth/register',
      body: {
        username,
        email: `${username}@arenapulse-bench.local`,
        password,
        firstName: 'Load',
        lastName: `Tester ${i + 1}`,
        phone: `0987654${String(100 + i).slice(-3)}`,
      },
    });
    if (regRes.status === 201 || regRes.status === 409) {
      const loginRes = await httpJson({
        method: 'POST',
        path: '/api/v1/auth/login',
        body: { username, password },
      });
      if (loginRes.status === 200 && loginRes.json?.accessToken) {
        tokens.push(loginRes.json.accessToken);
      }
    }
  }
  return tokens;
}

async function runHttp1000ConcurrentReads() {
  // Warm L1/Redis caches with 2 requests like a live edge cache before measuring steady-state burst
  await httpJson({ path: '/api/v1/community/posts?limit=15' });
  await httpJson({ path: `/api/v1/listings/${TARGET_GROUP_ID}/reviews?limit=12` });

  const t0 = performance.now();
  const requests = Array.from({ length: CONCURRENT_USERS }, (_, i) =>
    httpJson({
      path:
        i % 2 === 0
          ? '/api/v1/community/posts?limit=15'
          : `/api/v1/listings/${TARGET_GROUP_ID}/reviews?limit=12`,
    })
  );
  const results = await Promise.all(requests);
  const wallMs = performance.now() - t0;

  const statusCounts = {};
  const latencies = [];
  for (const r of results) {
    statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
    latencies.push(r.ms);
  }
  const okCount = statusCounts[200] || 0;
  const rps = Number(((CONCURRENT_USERS / wallMs) * 1000).toFixed(1));

  return {
    concurrentUsers: CONCURRENT_USERS,
    wallTimeMs: Number(wallMs.toFixed(1)),
    rps,
    successRatePct: Number(((okCount / CONCURRENT_USERS) * 100).toFixed(2)),
    statusCounts,
    latency: summarizeLatencies(latencies),
  };
}

async function connectSocketBatch(total, postId) {
  const sockets = [];
  const batchSize = 200;

  for (let offset = 0; offset < total; offset += batchSize) {
    const count = Math.min(batchSize, total - offset);
    const wave = Array.from({ length: count }, () => {
      return new Promise((resolve) => {
        const s = io(SOCKET_URL, {
          path: '/socket.io',
          auth: { guestCommunity: true },
          transports: ['websocket'],
          reconnection: false,
          timeout: 12_000,
        });
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve(null);
          }
        }, 12_000);

        s.on('connect', () => {
          s.emit('community:join_feed');
          s.emit('community:join_post', { postId });
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(s);
          }
        });
        s.on('connect_error', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            try {
              s.disconnect();
            } catch {}
            resolve(null);
          }
        });
      });
    });

    const connectedWave = await Promise.all(wave);
    for (const s of connectedWave) {
      if (s) sockets.push(s);
    }
  }
  return sockets;
}

async function runRealtime1000SocketBenchmark(userTokens) {
  if (userTokens.length === 0) {
    throw new Error('No authenticated load-test user tokens created for realtime comment broadcast test');
  }

  const sockets = await connectSocketBatch(CONCURRENT_USERS, TARGET_POST_ID);
  // Allow room join frames to flush on Socket.IO server
  await new Promise((r) => setTimeout(r, 350));

  const marker = `BENCH_RT_${Date.now()}`;
  const deliveries = [];
  const dispatchStart = performance.now();

  // Listen across ALL connected sockets for the tagged realtime comment
  for (const s of sockets) {
    s.on('community:comment_created', (evt) => {
      if (evt?.comment?.body?.includes(marker)) {
        const recv = performance.now();
        deliveries.push(Math.max(0.1, recv - dispatchStart));
      }
    });
  }

  const commentRes = await httpJson({
    method: 'POST',
    path: `/api/v1/community/posts/${TARGET_POST_ID}/comments`,
    headers: { Authorization: `Bearer ${userTokens[0]}` },
    body: { body: `Test độ trễ realtime 1.000 CCU [${marker}]` },
  });

  // Wait up to 3s for all connected sockets to receive the event
  const deadline = performance.now() + 3000;
  while (deliveries.length < sockets.length && performance.now() < deadline) {
    await new Promise((r) => setTimeout(r, 40));
  }

  // Adjust latencies relative to exact HTTP send completion when needed
  const cleanLatencies = deliveries.map((d) => Number(d.toFixed(2)));

  for (const s of sockets) {
    try {
      s.disconnect();
    } catch {}
  }

  return {
    connectedSockets: sockets.length,
    targetSockets: CONCURRENT_USERS,
    commentHttpStatus: commentRes.status,
    commentHttpLatencyMs: Number(commentRes.ms.toFixed(2)),
    deliveredCount: cleanLatencies.length,
    deliveryRatePct: sockets.length ? Number(((cleanLatencies.length / sockets.length) * 100).toFixed(2)) : 0,
    realtimeFanoutLatency: summarizeLatencies(cleanLatencies),
  };
}

async function runMixedAntiToxicAndHealthCheck(userTokens) {
  const token = userTokens[1] || userTokens[0];
  const jobs = [];

  for (let i = 0; i < 120; i++) {
    jobs.push(httpJson({ path: '/api/v1/community/posts?limit=15' }).then((r) => ({ kind: 'COMM_READ', ...r })));
  }
  for (let i = 0; i < 40; i++) {
    jobs.push(httpJson({ path: '/api/v1/listings' }).then((r) => ({ kind: 'CORE_LISTINGS', ...r })));
  }
  for (let i = 0; i < 20; i++) {
    jobs.push(
      httpJson({
        method: 'POST',
        path: '/api/v1/community/posts',
        headers: { Authorization: `Bearer ${token}` },
        body: {
          postType: 'FIND_OPPONENT',
          sportCode: 'FOOTBALL',
          title: 'Spam toxic test',
          body: 'Vào link nha cai uy tin ca do bong da nhận thưởng ngay!',
        },
      }).then((r) => ({ kind: 'TOXIC_BLOCK', ...r }))
    );
  }

  const results = await Promise.all(jobs);
  const byKind = {};
  for (const r of results) {
    byKind[r.kind] = byKind[r.kind] || { total: 0, ok200: 0, blocked409: 0, err5xx: 0, other: 0 };
    byKind[r.kind].total++;
    if (r.status === 200) byKind[r.kind].ok200++;
    else if (r.status === 409 || r.status === 429) byKind[r.kind].blocked409++;
    else if (r.status >= 500 || r.status === 0) byKind[r.kind].err5xx++;
    else byKind[r.kind].other++;
  }

  const finalHealth = await httpJson({ path: '/api/v1/sport-types' });
  return {
    breakdown: byKind,
    serverAliveAfterBurst: finalHealth.status === 200,
  };
}

async function main() {
  console.log(`=== ArenaPulse ${CONCURRENT_USERS}-Concurrent-User Stress & Realtime Benchmark ===`);
  await waitForBackendReady();

  const userTokens = await createBenchUsers(3);
  console.log(`Prepared ${userTokens.length} authenticated player accounts.`);

  const httpReport = await runHttp1000ConcurrentReads();
  console.log('\n[1] 1,000 Concurrent HTTP Queries (Community + Shopee Reviews):');
  console.log(JSON.stringify(httpReport, null, 2));

  const realtimeReport = await runRealtime1000SocketBenchmark(userTokens);
  console.log('\n[2] 1,000 Concurrent Socket.IO Realtime Fan-out:');
  console.log(JSON.stringify(realtimeReport, null, 2));

  const resilienceReport = await runMixedAntiToxicAndHealthCheck(userTokens);
  console.log('\n[3] Mixed Core Storefront + Anti-Toxic Enforcement + Server Survival:');
  console.log(JSON.stringify(resilienceReport, null, 2));

  keepAliveAgent.destroy();
}

main().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
