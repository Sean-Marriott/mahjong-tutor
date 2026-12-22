import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RoomManager } from './src/server/roomManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 100_000) {
        reject(new Error('Body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function getLanUrls(port) {
  const urls = [];
  try {
    const nets = os.networkInterfaces();
    for (const entries of Object.values(nets)) {
      if (!entries) continue;
      for (const info of entries) {
        if (info.family === 'IPv4' && !info.internal) {
          urls.push(`http://${info.address}:${port}`);
        }
      }
    }
  } catch {
    // ignore
  }
  return urls;
}

export function createAppServer({ roomManager = new RoomManager() } = {}) {
  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(reqUrl.pathname);
      const method = req.method || 'GET';

      // ---------- API Routes ----------
      if (pathname === '/api/info' && method === 'GET') {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : (Number(process.env.PORT) || 8080);
        sendJson(res, 200, { port, lanUrls: getLanUrls(port) });
        return;
      }

      if (pathname === '/api/rooms' && method === 'GET') {
        sendJson(res, 200, { rooms: roomManager.listJoinableRooms() });
        return;
      }

      if (pathname === '/api/rooms' && method === 'POST') {
        const body = await readJsonBody(req);
        const result = roomManager.createRoom(body);
        sendJson(res, 201, result);
        return;
      }

      const roomMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4})\/(join|settings|start|action|leave|events)$/);
      if (roomMatch) {
        const code = roomMatch[1].toUpperCase();
        const sub = roomMatch[2];

        if (sub === 'events' && method === 'GET') {
          const playerId = reqUrl.searchParams.get('playerId') || '';
          const initial = roomManager.getViewForPlayer(code, playerId);
          if (!initial) {
            sendJson(res, 404, { error: 'Room or player not found.' });
            return;
          }

          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
          });
          res.write(`event: update\ndata: ${JSON.stringify(initial)}\n\n`);

          const unsubscribe = roomManager.subscribe(code, playerId, (view) => {
            if (!res.writableEnded) {
              res.write(`event: update\ndata: ${JSON.stringify(view)}\n\n`);
            }
          });
          const pingTimer = setInterval(() => {
            if (!res.writableEnded) res.write(': ping\n\n');
          }, 20000);

          req.on('close', () => {
            clearInterval(pingTimer);
            if (unsubscribe) unsubscribe();
          });
          return;
        }

        if (method === 'POST') {
          const body = await readJsonBody(req);
          let result;
          if (sub === 'join') {
            result = roomManager.joinRoom(code, body);
          } else if (sub === 'settings') {
            result = roomManager.updateSettings(code, body.playerId, body);
          } else if (sub === 'start') {
            result = roomManager.startGame(code, body.playerId);
          } else if (sub === 'action') {
            result = roomManager.performAction(code, body.playerId, body);
          } else if (sub === 'leave') {
            result = roomManager.leaveRoom(code, body.playerId);
          }
          if (result && result.error) {
            sendJson(res, result.status || 400, { error: result.error });
          } else {
            sendJson(res, 200, result || { ok: true });
          }
          return;
        }
      }

      // ---------- Static Files ----------
      let filePath = pathname === '/' ? '/index.html' : pathname;
      const resolved = path.resolve(__dirname, '.' + filePath);
      if (!resolved.startsWith(__dirname + path.sep) && resolved !== __dirname) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      const stat = await fs.stat(resolved);
      if (!stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const ext = path.extname(resolved).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const data = await fs.readFile(resolved);
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
      });
      res.end(data);
    } catch (err) {
      if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      if (err && (err.message === 'Invalid JSON' || err.message === 'Body too large')) {
        sendJson(res, 400, { error: err.message });
        return;
      }
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Server Error');
    }
  });

  server.roomManager = roomManager;
  return server;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const PORT = Number(process.env.PORT) || 8080;
  const HOST = process.env.HOST || '0.0.0.0';
  const server = createAppServer();

  const onListening = () => {
    const lan = getLanUrls(PORT);
    console.log(`Mahjong Tutor running at http://127.0.0.1:${PORT}`);
    if (lan.length > 0) {
      console.log(`Share with friends on your Wi-Fi: ${lan.join(', ')}`);
    }
  };

  server.on('error', (err) => {
    if (err && (err.code === 'EPERM' || err.code === 'EACCES') && HOST === '0.0.0.0') {
      server.listen(PORT, '127.0.0.1', onListening);
      return;
    }
    throw err;
  });

  server.listen(PORT, HOST, onListening);
}
