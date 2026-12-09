import http from 'node:http';
import crypto from 'node:crypto';
import { Server } from 'socket.io';

function positiveIntegerSetting(name, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  const value = Number(process.env[name]?.trim() || fallback);
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum) {
    throw new Error(`${name} must be an integer between 1 and ${maximum}`);
  }
  return value;
}

const PORT = positiveIntegerSetting('CHAT_SOCKET_PORT', 18125, 65535);
const BACKEND_BASE = (process.env.CHAT_BACKEND_BASE?.trim() || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const BACKEND_TIMEOUT_MS = positiveIntegerSetting('CHAT_BACKEND_TIMEOUT_MS', 2500, 2_147_483_647);
const INTERNAL_SECRET = process.env.ARENAPULSE_CHAT_SOCKET_SECRET || 'arenapulse-local-socket-bridge';
const deliveredMessageIds = new Set();
let isDraining = false;
let lastEventLoopLagMs = 0;

// Measure Node.js event loop lag once per second for liveness/readiness diagnostics.
let lastLagTick = process.hrtime.bigint();
const lagInterval = setInterval(() => {
  const now = process.hrtime.bigint();
  const elapsedMs = Number(now - lastLagTick) / 1e6;
  lastEventLoopLagMs = Math.max(0, Math.round(elapsedMs - 1000));
  lastLagTick = now;
}, 1000);
lagInterval.unref();

async function checkBackendReadiness() {
  const startedAt = Date.now();
  try {
    const res = await fetch(`${BACKEND_BASE}/actuator/health/readiness`, {
      signal: AbortSignal.timeout(1000),
    });
    return {
      up: res.ok,
      httpStatus: res.status,
      latencyMs: Date.now() - startedAt,
    };
  } catch (error) {
    return {
      up: false,
      httpStatus: 0,
      latencyMs: Date.now() - startedAt,
      reason: error?.cause?.code || error?.name || 'Error',
    };
  }
}

// Bounded SHA-256 Token Auth Cache + Single-Flight Coalescing (protects Spring Boot during 1,000+ CCU bursts)
const tokenVerifyCache = new Map();
const tokenVerifyInFlight = new Map();
const TOKEN_CACHE_TTL_MS = 30_000;
const TOKEN_CACHE_MAX_SIZE = 5_000;

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 1_048_576) {
        req.destroy();
        reject(new Error('Payload too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

async function verifyUserToken(token) {
  if (!token || typeof token !== 'string') return null;
  const key = hashToken(token);
  const now = Date.now();
  const cached = tokenVerifyCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.user;
  }
  if (tokenVerifyInFlight.has(key)) {
    return tokenVerifyInFlight.get(key);
  }
  const promise = (async () => {
    try {
      const res = await fetch(`${BACKEND_BASE}/api/v1/users/me`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
      });
      if (!res.ok) {
        if (res.status >= 500) {
          console.warn(`[realtime-socket] Token verification upstream HTTP ${res.status}`);
        }
        return null;
      }
      const user = await res.json();
      if (user && user.id) {
        if (tokenVerifyCache.size >= TOKEN_CACHE_MAX_SIZE) {
          const oldestKey = tokenVerifyCache.keys().next().value;
          if (oldestKey) tokenVerifyCache.delete(oldestKey);
        }
        tokenVerifyCache.set(key, { user, expiresAt: Date.now() + TOKEN_CACHE_TTL_MS });
        return user;
      }
      return null;
    } catch (error) {
      console.warn('[realtime-socket] Token verification unavailable:', error?.cause?.code || error?.name || 'Error');
      return null;
    } finally {
      tokenVerifyInFlight.delete(key);
    }
  })();
  tokenVerifyInFlight.set(key, promise);
  return promise;
}

async function canAccessConversation(token, conversationId) {
  if (!token || !conversationId) return false;
  try {
    const res = await fetch(`${BACKEND_BASE}/api/v1/conversations/${encodeURIComponent(conversationId)}/access`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
    });
    if (res.status >= 500) {
      console.warn(`[realtime-socket] Conversation access upstream HTTP ${res.status}`);
    }
    return res.ok;
  } catch (error) {
    console.warn('[realtime-socket] Conversation access unavailable:', error?.cause?.code || error?.name || 'Error');
    return false;
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health/live') {
    const status = lastEventLoopLagMs < 2000 ? 200 : 503;
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status: status === 200 ? 'UP' : 'DOWN',
        uptimeSeconds: Math.floor(process.uptime()),
        eventLoopLagMs: lastEventLoopLagMs,
        memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      })
    );
    return;
  }

  if (req.method === 'GET' && req.url === '/health/ready') {
    if (isDraining) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'OUT_OF_SERVICE', reason: 'DRAINING' }));
      return;
    }
    const backend = await checkBackendReadiness();
    const ready = backend.up && lastEventLoopLagMs < 2000;
    res.writeHead(ready ? 200 : 503, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status: ready ? 'UP' : 'DOWN',
        eventLoopLagMs: lastEventLoopLagMs,
        connectedSockets: io.of('/').sockets.size,
        backend,
      })
    );
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    const feedRoom = io.of('/').adapter.rooms.get('community:feed');
    res.writeHead(isDraining ? 503 : 200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: !isDraining,
        status: isDraining ? 'OUT_OF_SERVICE' : 'UP',
        connectedSockets: io.of('/').sockets.size,
        communityFeedListeners: feedRoom ? feedRoom.size : 0,
        eventLoopLagMs: lastEventLoopLagMs,
      })
    );
    return;
  }

  if (req.method === 'POST' && (req.url === '/internal/chat-emit' || req.url === '/internal/realtime-emit')) {
    const remote = req.socket.remoteAddress || '';
    const isLoopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
    if (!isLoopback) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Forbidden' }));
      return;
    }
    const headerSecret = req.headers['x-arenapulse-socket-key'];
    if (headerSecret !== INTERNAL_SECRET) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid socket bridge key' }));
      return;
    }
    try {
      const payload = await parseBody(req);
      const { event = 'chat:message', conversationId, tenantId, ownerUserId, rooms: explicitRooms, data } = payload;
      const rooms = new Set();
      if (conversationId) rooms.add(`conv:${conversationId}`);
      if (tenantId) rooms.add(`tenant:${tenantId}`);
      if (ownerUserId) rooms.add(`user:${ownerUserId}`);
      if (Array.isArray(explicitRooms)) {
        for (const r of explicitRooms) {
          if (typeof r === 'string' && r.trim()) rooms.add(r.trim());
        }
      }
      const messageId = event === 'chat:message' ? data?.id?.id : null;
      if (rooms.size > 0 && (!messageId || !deliveredMessageIds.has(messageId))) {
        io.to([...rooms]).emit(event, data);
        if (messageId) {
          deliveredMessageIds.add(messageId);
          if (deliveredMessageIds.size > 2000) deliveredMessageIds.delete(deliveredMessageIds.values().next().value);
        }
      }
      res.writeHead(202, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ emittedTo: [...rooms] }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Bad payload' }));
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

const io = new Server(server, {
  cors: {
    origin: true,
    credentials: true,
  },
  transports: ['websocket', 'polling'],
  maxHttpBufferSize: 512_000,
  pingTimeout: 25_000,
  pingInterval: 20_000,
});

const onlineUsers = new Map();
let presenceTimer = null;
let communityCountTimer = null;

function schedulePresenceBroadcast() {
  if (presenceTimer) return;
  presenceTimer = setTimeout(() => {
    presenceTimer = null;
    io.emit('chat:presence', { onlineUserIds: [...onlineUsers.keys()] });
  }, 1500);
}

function scheduleCommunityCountBroadcast() {
  if (communityCountTimer) return;
  communityCountTimer = setTimeout(() => {
    communityCountTimer = null;
    const feedRoom = io.of('/').adapter.rooms.get('community:feed');
    io.to('community:feed').emit('community:online_count', {
      onlineCount: feedRoom ? feedRoom.size : 0,
    });
  }, 1200);
}

io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token;
  const allowGuestCommunity = Boolean(socket.handshake.auth?.guestCommunity);
  if (!token) {
    if (allowGuestCommunity) {
      socket.data.user = null;
      socket.data.token = null;
      next();
      return;
    }
    next(new Error('UNAUTHORIZED'));
    return;
  }
  const user = await verifyUserToken(token);
  if (!user || !user.id) {
    if (allowGuestCommunity) {
      socket.data.user = null;
      socket.data.token = null;
      next();
      return;
    }
    next(new Error('UNAUTHORIZED'));
    return;
  }
  socket.data.user = user;
  socket.data.token = token;
  next();
});

io.on('connection', (socket) => {
  const user = socket.data.user;
  const userId = user?.id ? String(user.id) : null;
  let lastTypingAt = 0;

  if (userId && user) {
    socket.join(`user:${userId}`);
    const roles = Array.isArray(user.roles) ? user.roles : [];
    for (const grant of roles) {
      if (grant?.tenantId && (grant.roleCode === 'STAFF' || grant.roleCode === 'MANAGER')) {
        socket.join(`tenant:${grant.tenantId}`);
      }
      if (grant?.roleCode === 'MODERATOR' || grant?.roleCode === 'ADMIN') {
        socket.join('role:MODERATOR');
      }
    }

    let socketsForUser = onlineUsers.get(userId);
    if (!socketsForUser) {
      socketsForUser = new Set();
      onlineUsers.set(userId, socketsForUser);
    }
    socketsForUser.add(socket.id);
    schedulePresenceBroadcast();
  }

  // --- Venue-Player Private Chat Events (authenticated only) ---
  socket.on('chat:join', async (payload, ack) => {
    if (!userId || !socket.data.token) {
      if (typeof ack === 'function') ack({ ok: false, error: 'UNAUTHORIZED' });
      return;
    }
    const conversationId = payload?.conversationId;
    if (!conversationId) {
      if (typeof ack === 'function') ack({ ok: false });
      return;
    }
    socket.data.requestedConversation = conversationId;
    const allowed = await canAccessConversation(socket.data.token, conversationId);
    if (!allowed || socket.data.requestedConversation !== conversationId) {
      if (typeof ack === 'function') ack({ ok: false, error: allowed ? 'STALE' : 'FORBIDDEN' });
      return;
    }
    await socket.join(`conv:${conversationId}`);
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('chat:leave', async (payload) => {
    if (payload?.conversationId) {
      if (socket.data.requestedConversation === payload.conversationId) {
        socket.data.requestedConversation = null;
      }
      await socket.leave(`conv:${payload.conversationId}`);
    }
  });

  socket.on('chat:typing', (payload) => {
    if (!userId || !user) return;
    const conversationId = payload?.conversationId;
    if (!conversationId || !socket.rooms.has(`conv:${conversationId}`)) return;
    socket.to(`conv:${conversationId}`).emit('chat:typing', {
      conversationId,
      userId,
      fullName: user.fullName || user.username || 'Người dùng',
      isTyping: Boolean(payload?.isTyping),
    });
  });

  // --- Low-Latency Community Hub Rooms (Feed + Post Threads) ---
  socket.on('community:join_feed', async (_payload, ack) => {
    await socket.join('community:feed');
    scheduleCommunityCountBroadcast();
    const feedRoom = io.of('/').adapter.rooms.get('community:feed');
    if (typeof ack === 'function') {
      ack({ ok: true, onlineCount: feedRoom ? feedRoom.size : 1 });
    }
  });

  socket.on('community:leave_feed', async () => {
    await socket.leave('community:feed');
    scheduleCommunityCountBroadcast();
  });

  socket.on('community:join_post', async (payload, ack) => {
    const postId = typeof payload?.postId === 'string' ? payload.postId.trim() : '';
    if (!postId || postId.length > 64) {
      if (typeof ack === 'function') ack({ ok: false });
      return;
    }
    await socket.join(`community:post:${postId}`);
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('community:leave_post', async (payload) => {
    const postId = typeof payload?.postId === 'string' ? payload.postId.trim() : '';
    if (postId && postId.length <= 64) {
      await socket.leave(`community:post:${postId}`);
    }
  });

  socket.on('community:typing', (payload) => {
    if (!userId || !user) return;
    const now = Date.now();
    if (now - lastTypingAt < 1200) return;
    lastTypingAt = now;
    const postId = typeof payload?.postId === 'string' ? payload.postId.trim() : '';
    if (!postId || postId.length > 64) return;
    socket.to(`community:post:${postId}`).emit('community:typing', {
      postId,
      userId,
      authorName: user.fullName || user.username || 'Thành viên',
      isTyping: Boolean(payload?.isTyping),
    });
  });

  socket.on('disconnect', () => {
    if (userId) {
      const set = onlineUsers.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) onlineUsers.delete(userId);
      }
      schedulePresenceBroadcast();
    }
    scheduleCommunityCountBroadcast();
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[realtime-socket] Socket.IO gateway listening on http://127.0.0.1:${PORT} (auth -> ${BACKEND_BASE})`);
});

function beginGracefulShutdown(signal) {
  if (isDraining) return;
  isDraining = true;
  console.log(`[realtime-socket] Received ${signal}, draining connections (/health/ready -> 503)...`);
  io.close(() => {
    server.close(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGTERM', () => beginGracefulShutdown('SIGTERM'));
process.on('SIGINT', () => beginGracefulShutdown('SIGINT'));
