import express from 'express';
import crypto from 'node:crypto';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { WebSocketServer, WebSocket } from 'ws';
import { getDbInfo, initDb, loadState, saveState } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const PORT = Number(process.env.PORT) || 3000;
const AUTH_USERNAME = process.env.AUTH_USERNAME || 'Procam2026';
const AUTH_PASSWORD = process.env.AUTH_PASSWORD || 'Bajrang@2024';
const SCORER_USERNAME = process.env.SCORER_USERNAME || 'Remote Scoring';
const SCORER_PASSWORD = process.env.SCORER_PASSWORD || 'Scoring@2026';
const AUTH_SECRET =
  process.env.AUTH_SECRET ||
  crypto
    .createHash('sha256')
    .update(`cricket-cam-pro:${AUTH_USERNAME}:${AUTH_PASSWORD}:${SCORER_USERNAME}:session`)
    .digest('hex');
const SESSION_COOKIE = 'cricket_cam_session';
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function safeEqualString(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createSessionToken(username, role = 'admin') {
  const payload = Buffer.from(
    JSON.stringify({ u: username, r: role, exp: Date.now() + SESSION_MAX_AGE_MS })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  if (!safeEqualString(sig, expectedSig)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data?.u || typeof data.exp !== 'number' || Date.now() > data.exp) return null;
    if (data.r === 'scorer') {
      if (!safeEqualString(data.u, SCORER_USERNAME)) return null;
      return { username: data.u, role: 'scorer' };
    }
    if (!safeEqualString(data.u, AUTH_USERNAME)) return null;
    return { username: data.u, role: 'admin' };
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader) {
  const map = {};
  if (!cookieHeader) return map;
  cookieHeader.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    map[key] = val;
  });
  return map;
}

function getAuthenticatedUser(req) {
  const cookies = parseCookies(req.headers?.cookie);
  return verifySessionToken(cookies[SESSION_COOKIE]);
}

function requireAuth(req, res, next) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Authentication required' });
  }
  req.authUser = user;
  next();
}

function checkFfmpegAvailable() {
  try {
    const res = spawnSync('ffmpeg', ['-version'], {
      stdio: 'ignore',
      timeout: 3000
    });
    return res.status === 0;
  } catch {
    return false;
  }
}

function getLanUrls(port) {
  const urls = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

const ffmpegAvailable = checkFfmpegAvailable();

const app = express();
app.use(express.json({ limit: '15mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, db: getDbInfo() });
});

app.get('/api/auth/me', (req, res) => {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(200).json({ authenticated: false });
  }
  res.json({ authenticated: true, username: user.username, role: user.role });
});

app.post('/api/login', (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const mode = req.body?.mode === 'scorer' ? 'scorer' : req.body?.mode === 'studio' ? 'studio' : 'any';

  let authedUser = null;
  if (
    (mode === 'studio' || mode === 'any') &&
    safeEqualString(username, AUTH_USERNAME) &&
    safeEqualString(password, AUTH_PASSWORD)
  ) {
    authedUser = { username: AUTH_USERNAME, role: 'admin' };
  } else if (
    (mode === 'scorer' || mode === 'any') &&
    safeEqualString(username, SCORER_USERNAME) &&
    safeEqualString(password, SCORER_PASSWORD)
  ) {
    authedUser = { username: SCORER_USERNAME, role: 'scorer' };
  }

  if (!authedUser) {
    return res.status(401).json({ ok: false, error: 'Invalid username or password' });
  }

  const token = createSessionToken(authedUser.username, authedUser.role);
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(isHttps),
    maxAge: SESSION_MAX_AGE_MS,
    path: '/'
  });
  res.json({ ok: true, username: authedUser.username, role: authedUser.role });
});

app.post('/api/logout', (_req, res) => {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ ok: true });
});

app.get('/api/capabilities', requireAuth, (_req, res) => {
  res.json({
    ffmpegAvailable,
    lanUrls: getLanUrls(PORT),
    port: PORT,
    db: getDbInfo()
  });
});

app.get('/api/rooms', requireAuth, (_req, res) => {
  const activeRooms = [];
  for (const [roomId, room] of rooms.entries()) {
    const hasCamera = Boolean(room.cameraHost && room.cameraHost.readyState === WebSocket.OPEN);
    const isBroadcasting = Boolean(
      room.broadcaster && room.broadcaster.readyState === WebSocket.OPEN
    );
    if (hasCamera || isBroadcasting) {
      const m = room.studioState?.match;
      const tourName =
        room.studioState?.tournaments?.find((t) => t.id === room.studioState?.activeTournamentId)
          ?.name || '';
      activeRooms.push({
        roomId,
        hasCamera,
        isBroadcasting,
        scorerCount: room.scorers.size,
        viewerCount: room.viewers.size,
        label: m ? `${m.tournamentName || tourName} (${m.matchStage || 'Live'})` : tourName || 'Camera Studio'
      });
    }
  }
  res.json({ ok: true, rooms: activeRooms });
});

app.get('/api/state', requireAuth, async (_req, res) => {
  try {
    const state = await loadState();
    res.json({ ok: true, db: getDbInfo(), ...state });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to load state'
    });
  }
});

app.put('/api/state', requireAuth, async (req, res) => {
  try {
    const saved = await saveState(req.body);
    res.json({ ok: true, db: getDbInfo(), ...saved });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save state'
    });
  }
});

// Serve built frontend if present
app.use(express.static(DIST_DIR));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
    return next();
  }
  res.sendFile(path.join(DIST_DIR, 'index.html'), (err) => {
    if (err) {
      res.status(200).send(
        'Sports Cam Pro server running. Run `npm run build` or open Vite dev server at http://localhost:5173.'
      );
    }
  });
});

const server = http.createServer(app);

// WebRTC Signaling + Multi-Device Scorer Sync Rooms
// roomId -> { broadcaster, viewers, cameraHost, scorers, studioState, meta }
const rooms = new Map();

function getOrCreateRoom(roomId) {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      broadcaster: null,
      viewers: new Map(),
      cameraHost: null,
      scorers: new Map(),
      studioState: null,
      meta: null
    };
    rooms.set(roomId, room);
  }
  return room;
}

function broadcastScorerCount(roomId) {
  const room = rooms.get(roomId);
  if (!room) return;
  const count = room.scorers.size;
  safeSend(room.cameraHost, { type: 'scorer-count', count });
  for (const sws of room.scorers.values()) {
    safeSend(sws, { type: 'scorer-count', count });
  }
}

function safeSend(ws, data) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function broadcastViewerCount(roomId) {
  const room = rooms.get(roomId);
  if (!room) return;
  const count = room.viewers.size;
  safeSend(room.broadcaster, { type: 'viewer-count', count });
  for (const viewerWs of room.viewers.values()) {
    safeSend(viewerWs, { type: 'viewer-count', count });
  }
}

const wssSignal = new WebSocketServer({ noServer: true });
const wssRtmp = new WebSocketServer({ noServer: true });

wssSignal.on('connection', (ws) => {
  let currentRoomId = null;
  let role = null;
  let peerId = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    switch (msg.type) {
      case 'broadcaster-join': {
        currentRoomId = String(msg.roomId || 'live').slice(0, 48);
        role = 'broadcaster';
        const room = getOrCreateRoom(currentRoomId);
        room.broadcaster = ws;
        room.meta = msg.meta || null;
        safeSend(ws, { type: 'room-ready', roomId: currentRoomId, viewerCount: room.viewers.size });
        // Ask existing waiting viewers to reconnect
        for (const [vid, vws] of room.viewers.entries()) {
          safeSend(ws, { type: 'viewer-joined', viewerId: vid });
          safeSend(vws, { type: 'broadcaster-online', meta: room.meta });
        }
        break;
      }

      case 'viewer-join': {
        currentRoomId = String(msg.roomId || 'live').slice(0, 48);
        role = 'viewer';
        peerId = msg.viewerId || `v-${Math.random().toString(36).slice(2, 10)}`;
        const room = getOrCreateRoom(currentRoomId);
        room.viewers.set(peerId, ws);
        safeSend(ws, {
          type: 'joined-as-viewer',
          viewerId: peerId,
          broadcasterOnline: Boolean(room.broadcaster && room.broadcaster.readyState === WebSocket.OPEN),
          meta: room.meta
        });
        if (room.broadcaster && room.broadcaster.readyState === WebSocket.OPEN) {
          safeSend(room.broadcaster, { type: 'viewer-joined', viewerId: peerId });
        }
        broadcastViewerCount(currentRoomId);
        break;
      }

      case 'offer': {
        const room = rooms.get(currentRoomId);
        if (!room) return;
        const targetWs = room.viewers.get(msg.viewerId);
        safeSend(targetWs, { type: 'offer', sdp: msg.sdp, viewerId: msg.viewerId });
        break;
      }

      case 'answer': {
        const room = rooms.get(currentRoomId);
        if (!room || !room.broadcaster) return;
        safeSend(room.broadcaster, { type: 'answer', sdp: msg.sdp, viewerId: peerId });
        break;
      }

      case 'ice-candidate': {
        const room = rooms.get(currentRoomId);
        if (!room) return;
        if (role === 'broadcaster' && msg.viewerId) {
          const targetWs = room.viewers.get(msg.viewerId);
          safeSend(targetWs, { type: 'ice-candidate', candidate: msg.candidate, from: 'broadcaster' });
        } else if (role === 'viewer' && room.broadcaster) {
          safeSend(room.broadcaster, {
            type: 'ice-candidate',
            candidate: msg.candidate,
            viewerId: peerId,
            from: 'viewer'
          });
        }
        break;
      }

      case 'meta-update': {
        const room = rooms.get(currentRoomId);
        if (!room || role !== 'broadcaster') return;
        room.meta = msg.meta;
        for (const vws of room.viewers.values()) {
          safeSend(vws, { type: 'meta-update', meta: msg.meta });
        }
        break;
      }

      case 'broadcaster-stop': {
        const room = rooms.get(currentRoomId);
        if (!room || role !== 'broadcaster') return;
        room.broadcaster = null;
        for (const vws of room.viewers.values()) {
          safeSend(vws, { type: 'broadcaster-offline' });
        }
        break;
      }

      case 'camera-sync-join': {
        currentRoomId = String(msg.roomId || 'live').slice(0, 48);
        role = 'camera';
        const room = getOrCreateRoom(currentRoomId);
        room.cameraHost = ws;
        if (msg.state) {
          room.studioState = msg.state;
        }
        safeSend(ws, {
          type: 'camera-sync-ready',
          roomId: currentRoomId,
          scorerCount: room.scorers.size
        });
        for (const sws of room.scorers.values()) {
          safeSend(sws, {
            type: 'camera-online',
            state: room.studioState
          });
        }
        break;
      }

      case 'scorer-join': {
        currentRoomId = String(msg.roomId || 'live').slice(0, 48);
        role = 'scorer';
        peerId = msg.scorerId || `s-${Math.random().toString(36).slice(2, 10)}`;
        const room = getOrCreateRoom(currentRoomId);
        room.scorers.set(peerId, ws);
        safeSend(ws, {
          type: 'scorer-joined-ack',
          scorerId: peerId,
          roomId: currentRoomId,
          cameraOnline: Boolean(room.cameraHost && room.cameraHost.readyState === WebSocket.OPEN),
          state: room.studioState
        });
        broadcastScorerCount(currentRoomId);
        break;
      }

      case 'studio-state-push': {
        const room = rooms.get(currentRoomId);
        if (!room) return;
        room.studioState = msg.state;
        if (room.cameraHost && room.cameraHost !== ws) {
          safeSend(room.cameraHost, {
            type: 'studio-state-sync',
            state: msg.state,
            from: role
          });
        }
        for (const sws of room.scorers.values()) {
          if (sws !== ws) {
            safeSend(sws, {
              type: 'studio-state-sync',
              state: msg.state,
              from: role
            });
          }
        }
        break;
      }

      case 'remote-command': {
        const room = rooms.get(currentRoomId);
        if (!room || !room.cameraHost) return;
        safeSend(room.cameraHost, {
          type: 'remote-command',
          command: msg.command,
          payload: msg.payload
        });
        break;
      }
    }
  });

  ws.on('close', () => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    if (role === 'broadcaster' && room.broadcaster === ws) {
      room.broadcaster = null;
      for (const vws of room.viewers.values()) {
        safeSend(vws, { type: 'broadcaster-offline' });
      }
    } else if (role === 'viewer' && peerId) {
      room.viewers.delete(peerId);
      if (room.broadcaster) {
        safeSend(room.broadcaster, { type: 'viewer-left', viewerId: peerId });
      }
      broadcastViewerCount(currentRoomId);
    } else if (role === 'camera' && room.cameraHost === ws) {
      room.cameraHost = null;
      for (const sws of room.scorers.values()) {
        safeSend(sws, { type: 'camera-offline' });
      }
    } else if (role === 'scorer' && peerId) {
      room.scorers.delete(peerId);
      broadcastScorerCount(currentRoomId);
    }

    if (
      !room.broadcaster &&
      room.viewers.size === 0 &&
      !room.cameraHost &&
      room.scorers.size === 0
    ) {
      rooms.delete(currentRoomId);
    }
  });
});

// Optional RTMP push via FFmpeg
wssRtmp.on('connection', (ws) => {
  let ffmpegProc = null;

  ws.on('message', (data, isBinary) => {
    if (!isBinary) {
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (msg.type === 'start-rtmp') {
        if (!ffmpegAvailable) {
          safeSend(ws, {
            type: 'rtmp-error',
            error: 'FFmpeg not found on server PATH. Install FFmpeg to push to YouTube/Facebook/Twitch RTMP.'
          });
          return;
        }
        const rtmpUrl = String(msg.rtmpUrl || '').trim();
        if (!rtmpUrl.startsWith('rtmp://') && !rtmpUrl.startsWith('rtmps://')) {
          safeSend(ws, { type: 'rtmp-error', error: 'RTMP URL must start with rtmp:// or rtmps://' });
          return;
        }

        const args = [
          '-f', 'webm',
          '-i', 'pipe:0',
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-tune', 'zerolatency',
          '-pix_fmt', 'yuv420p',
          '-g', '60',
          '-b:v', '3000k',
          '-c:a', 'aac',
          '-ar', '44100',
          '-b:a', '128k',
          '-f', 'flv',
          rtmpUrl
        ];

        ffmpegProc = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'pipe'] });
        safeSend(ws, { type: 'rtmp-started' });

        ffmpegProc.stderr.on('data', (chunk) => {
          const text = chunk.toString();
          if (text.toLowerCase().includes('error') || text.toLowerCase().includes('failed')) {
            safeSend(ws, { type: 'rtmp-log', text: text.slice(-300) });
          }
        });

        ffmpegProc.on('close', (code) => {
          safeSend(ws, { type: 'rtmp-stopped', code });
          ffmpegProc = null;
        });

        ffmpegProc.on('error', (err) => {
          safeSend(ws, { type: 'rtmp-error', error: err.message });
          ffmpegProc = null;
        });
      } else if (msg.type === 'stop-rtmp') {
        if (ffmpegProc) {
          try {
            ffmpegProc.stdin.end();
            ffmpegProc.kill('SIGINT');
          } catch {
            // ignore
          }
          ffmpegProc = null;
        }
      }
      return;
    }

    if (ffmpegProc && ffmpegProc.stdin && ffmpegProc.stdin.writable) {
      ffmpegProc.stdin.write(data);
    }
  });

  ws.on('close', () => {
    if (ffmpegProc) {
      try {
        ffmpegProc.stdin.end();
        ffmpegProc.kill('SIGINT');
      } catch {
        // ignore
      }
      ffmpegProc = null;
    }
  });
});

server.on('upgrade', (request, socket, head) => {
  const user = getAuthenticatedUser(request);
  if (!user) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }
  const { pathname } = new URL(request.url || '/', `http://${request.headers.host}`);
  if (pathname === '/ws/signal') {
    wssSignal.handleUpgrade(request, socket, head, (ws) => {
      wssSignal.emit('connection', ws, request);
    });
  } else if (pathname === '/ws/rtmp') {
    wssRtmp.handleUpgrade(request, socket, head, (ws) => {
      wssRtmp.emit('connection', ws, request);
    });
  } else {
    socket.destroy();
  }
});

initDb()
  .catch((err) => {
    console.error('Database init warning:', err);
  })
  .finally(() => {
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`Sports Cam Pro server listening on http://localhost:${PORT}`);
      console.log(`FFmpeg available for RTMP push: ${ffmpegAvailable}`);
      console.log(`Database mode: ${getDbInfo().mode}`);
    });
  });
