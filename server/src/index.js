'use strict';

// Squelette du serveur : santé, fichiers statiques, WebSocket au format du contrat (v, type, ts, data).
// La logique du jeu (manches, défis, scores) viendra par-dessus ce squelette.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, '..', '..', 'public');
const VERSION = process.env.APP_VERSION || 'dev';
const startedAt = Date.now();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function message(type, data) {
  return JSON.stringify({ v: 1, type, ts: new Date().toISOString(), data: data || {} });
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/health') {
    return sendJson(res, 200, {
      status: 'ok',
      version: VERSION,
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      connections: wss.clients.size,
    });
  }

  // Fichiers statiques, avec protection contre la sortie du dossier public.
  const requested = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  const filePath = path.normalize(path.join(PUBLIC_DIR, requested));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    return sendJson(res, 403, { error: 'forbidden' });
  }
  fs.readFile(filePath, (err, content) => {
    if (err) return sendJson(res, 404, { error: 'not_found' });
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  });
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

wss.on('connection', (ws) => {
  ws.send(message('hello', { message: 'Bienvenue sur Haiku Quest', connections: wss.clients.size }));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch (e) {
      return; // message illisible : ignoré
    }
    if (!msg || msg.v !== 1 || typeof msg.type !== 'string') return;
    if (msg.type === 'heartbeat') return;
    // Message inconnu : ignoré et journalisé, jamais exécuté (règle du contrat).
    console.log(`[ws] message inconnu ignoré : ${msg.type.slice(0, 40)}`);
  });
});

server.listen(PORT, () => {
  console.log(`Haiku Quest ${VERSION} écoute sur le port ${PORT}`);
});

function shutdown() {
  console.log('Arrêt demandé, fermeture propre...');
  wss.clients.forEach((c) => c.close(1001, 'server shutting down'));
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
