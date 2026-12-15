'use strict';

// Serveur Haiku Quest : HTTP (santé, fichiers statiques) + WebSocket au format du contrat (v, type, ts, data).
// Le serveur est la seule source de vérité ; il n'exécute jamais le code d'un joueur.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { createGame } = require('./game');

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
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.cur': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

// Adresses courtes des pages.
const ROUTES = { '/': '/index.html', '/jouer': '/jouer.html', '/ecran': '/ecran.html' };

// Aucune ressource externe (règle 5). La page joueur exécute les blocs du joueur dans son
// navigateur : elle a besoin de 'unsafe-eval' (c'est le code du joueur, jamais celui du serveur).
const CSP_BASE =
  "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; " +
  "connect-src 'self' ws: wss:; media-src 'self'; frame-ancestors 'none'; base-uri 'none'";
const CSP_PLAYER = CSP_BASE.replace("default-src 'self'", "default-src 'self'; script-src 'self' 'unsafe-eval'");

const game = createGame();
const recentEvents = []; // pour screen.snapshot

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
      players: game.size(),
    });
  }

  let requested;
  try {
    requested = ROUTES[url.pathname] || decodeURIComponent(url.pathname);
  } catch (e) {
    return sendJson(res, 400, { error: 'bad_request' });
  }
  const filePath = path.normalize(path.join(PUBLIC_DIR, requested));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    return sendJson(res, 403, { error: 'forbidden' });
  }
  fs.readFile(filePath, (err, content) => {
    if (err) return sendJson(res, 404, { error: 'not_found' });
    const isPlayer = requested === '/jouer.html';
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': isPlayer ? CSP_PLAYER : CSP_BASE,
    });
    res.end(content);
  });
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

function toScreens(type, data) {
  const out = message(type, data);
  for (const c of wss.clients) {
    if (c.readyState === 1 && c.role === 'screen') c.send(out);
  }
}

function pushEvent(text) {
  recentEvents.unshift({ ts: new Date().toISOString(), text });
  recentEvents.length = Math.min(recentEvents.length, 20);
}

function sendError(ws, code, extra) {
  ws.send(message('error', { code, ...(extra || {}) }));
}

wss.on('connection', (ws) => {
  ws.role = null;
  ws.player = null;
  ws.burst = { start: Date.now(), count: 0 };
  ws.send(message('hello', { message: 'Bienvenue sur Haiku Quest', connections: wss.clients.size }));

  ws.on('message', (raw) => {
    // Limite simple : 40 messages par fenêtre de 5 s et par connexion.
    const t = Date.now();
    if (t - ws.burst.start > 5000) ws.burst = { start: t, count: 0 };
    if (++ws.burst.count > 40) return;

    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch (e) {
      return; // message illisible : ignoré
    }
    if (!msg || msg.v !== 1 || typeof msg.type !== 'string') return;
    const data = msg.data && typeof msg.data === 'object' ? msg.data : {};

    switch (msg.type) {
      case 'heartbeat':
        if (ws.player) game.touch(ws.player);
        return;

      case 'screen.join':
        ws.role = 'screen';
        ws.send(message('screen.snapshot', game.snapshot(recentEvents)));
        ws.send(message('leaderboard.update', game.leaderboard()));
        return;

      case 'player.join': {
        const r = game.join({ pseudo: data.pseudo, difficulty: data.difficulty, token: data.token });
        if (r.error) return sendError(ws, r.error, { for: 'player.join' });
        const p = r.player;
        // Une seule connexion active par joueur : la nouvelle remplace l'ancienne.
        for (const c of wss.clients) {
          if (c !== ws && c.player === p) { c.player = null; c.close(4000, 'replaced'); }
        }
        ws.role = 'player';
        ws.player = p;
        game.setConnected(p, true);
        ws.send(message('join.ok', { playerId: p.id, token: p.token, state: game.stateOf(p) }));
        ws.send(message('round.state', game.stateOf(p).round));
        if (!r.reconnected) {
          pushEvent(`${p.pseudo} a rejoint l'aventure`);
          toScreens('screen.snapshot', game.snapshot(recentEvents));
        } else {
          toScreens('player.status', { playerId: p.id, status: p.status });
        }
        toScreens('leaderboard.update', game.leaderboard());
        return;
      }

      case 'challenge.request': {
        if (!ws.player) return sendError(ws, 'not_joined');
        const r = game.requestChallenge(ws.player, String(data.challengeId || ''));
        if (r.error) return sendError(ws, r.error, { for: 'challenge.request' });
        ws.send(message('challenge.data', r.data));
        return;
      }

      case 'challenge.submit': {
        if (!ws.player) return sendError(ws, 'not_joined');
        const p = ws.player;
        const r = game.submit(p, {
          challengeId: String(data.challengeId || ''),
          answer: data.answer,
          mode: data.mode,
        });
        if (r.error) return sendError(ws, r.error, { for: 'challenge.submit' });
        ws.send(message('challenge.result', r.result));
        if (r.advanced) {
          pushEvent(`${p.pseudo} a franchi l'étape ${p.step}`);
          toScreens('player.advanced', { playerId: p.id, pseudo: p.pseudo, step: p.step, points: p.points });
          toScreens('leaderboard.update', game.leaderboard());
        }
        return;
      }

      default:
        // Message inconnu : ignoré et journalisé, jamais exécuté (règle du contrat).
        console.log(`[ws] message inconnu ignoré : ${msg.type.slice(0, 40)}`);
    }
  });

  ws.on('close', () => {
    const p = ws.player;
    if (!p) return;
    // Si une autre connexion du même joueur est encore ouverte, il reste en ligne.
    for (const c of wss.clients) if (c !== ws && c.player === p && c.readyState === 1) return;
    game.setConnected(p, false);
    toScreens('player.status', { playerId: p.id, status: p.status });
  });
});

// Hors ligne après 15 s sans nouvelle.
setInterval(() => {
  for (const p of game.sweepOffline()) toScreens('player.status', { playerId: p.id, status: p.status });
}, 5000).unref();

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
