import http from 'node:http';
import { Server } from 'socket.io';

const PORT = Number(process.env.CHAT_SOCKET_PORT || 18125);
const BACKEND_BASE = (process.env.CHAT_BACKEND_BASE || 'http://127.0.0.1:8085').replace(/\/$/, '');
const deliveredMessageIds = new Set();
const INTERNAL_SECRET = process.env.ARENAPULSE_CHAT_SOCKET_SECRET || 'arenapulse-local-socket-bridge';

function parseBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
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
  try {
    const res = await fetch(`${BACKEND_BASE}/api/v1/users/me`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function canAccessConversation(token, conversationId) {
  if (!token || !conversationId) return false;
  try {
    const res = await fetch(`${BACKEND_BASE}/api/v1/conversations/${encodeURIComponent(conversationId)}/access`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(2500),
    });
    return res.ok;
  } catch {
    return false;
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, connectedSockets: io.of('/').sockets.size }));
    return;
  }

  if (req.method === 'POST' && req.url === '/internal/chat-emit') {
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
      const { event = 'chat:message', conversationId, tenantId, ownerUserId, data } = payload;
      const rooms = new Set();
      if (conversationId) rooms.add(`conv:${conversationId}`);
      if (tenantId) rooms.add(`tenant:${tenantId}`);
      if (ownerUserId) rooms.add(`user:${ownerUserId}`);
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
});

const onlineUsers = new Map();

function broadcastPresence() {
  io.emit('chat:presence', { onlineUserIds: [...onlineUsers.keys()] });
}

io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token;
  const user = await verifyUserToken(token);
  if (!user || !user.id) {
    next(new Error('UNAUTHORIZED'));
    return;
  }
  socket.data.user = user;
  socket.data.token = token;
  next();
});

io.on('connection', (socket) => {
  const user = socket.data.user;
  const userId = String(user.id);
  socket.join(`user:${userId}`);

  const roles = Array.isArray(user.roles) ? user.roles : [];
  for (const grant of roles) {
    if (grant?.tenantId && (grant.roleCode === 'STAFF' || grant.roleCode === 'MANAGER')) {
      socket.join(`tenant:${grant.tenantId}`);
    }
  }

  let socketsForUser = onlineUsers.get(userId);
  if (!socketsForUser) {
    socketsForUser = new Set();
    onlineUsers.set(userId, socketsForUser);
  }
  socketsForUser.add(socket.id);
  broadcastPresence();

  socket.on('chat:join', async (payload, ack) => {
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
      if (socket.data.requestedConversation === payload.conversationId) socket.data.requestedConversation = null;
      await socket.leave(`conv:${payload.conversationId}`);
    }
  });

  socket.on('chat:typing', (payload) => {
    const conversationId = payload?.conversationId;
    if (!conversationId || !socket.rooms.has(`conv:${conversationId}`)) return;
    socket.to(`conv:${conversationId}`).emit('chat:typing', {
      conversationId,
      userId,
      fullName: user.fullName || user.username || 'Người dùng',
      isTyping: Boolean(payload?.isTyping),
    });
  });

  socket.on('disconnect', () => {
    const set = onlineUsers.get(userId);
    if (set) {
      set.delete(socket.id);
      if (set.size === 0) onlineUsers.delete(userId);
    }
    broadcastPresence();
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[chat-socket] Socket.IO realtime gateway listening on http://127.0.0.1:${PORT} (auth -> ${BACKEND_BASE})`);
});

