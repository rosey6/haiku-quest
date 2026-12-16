'use strict';

// Serveur Haiku Quest : HTTP (santé, fichiers statiques) + WebSocket au format du contrat (v, type, ts, data).
// Le serveur est la seule source de vérité ; il n'exécute jamais le code d'un joueur.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { createGame } = require('./game');
const { openStore } = require('./store');
const { createOrganizerAuth } = require('./organizer');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, '..', '..', 'public');
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'haiku.db');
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
const ROUTES = { '/': '/index.html', '/jouer': '/jouer.html', '/ecran': '/ecran.html', '/organisateur': '/organisateur.html' };

// Aucune ressource externe (règle 5). La page joueur exécute les blocs du joueur dans son
// navigateur : elle a besoin de 'unsafe-eval' (c'est le code du joueur, jamais celui du serveur).
const CSP_BASE =
  "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; " +
  "connect-src 'self' ws: wss:; media-src 'self'; frame-ancestors 'none'; base-uri 'none'";
const CSP_PLAYER = CSP_BASE.replace("default-src 'self'", "default-src 'self'; script-src 'self' 'unsafe-eval'");

const store = openStore(DB_PATH);
const game = createGame({ store, minRoundSec: Number(process.env.MIN_ROUND_SEC) || undefined });
const auth = createOrganizerAuth({ password: process.env.ORGANIZER_PASSWORD });
const recentEvents = []; // pour screen.snapshot
let errorCount = 0;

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
      round: game.roundPublic().status,
      organizer: auth.enabled,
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

// ---- Diffusion --------------------------------------------------------------------------
function toRole(role, type, data) {
  const out = message(type, data);
  for (const c of wss.clients) if (c.readyState === 1 && c.role === role) c.send(out);
}
const toScreens = (type, data) => toRole('screen', type, data);
const toOrganizers = (type, data) => toRole('organizer', type, data);

function toEveryone(type, data) {
  const out = message(type, data);
  for (const c of wss.clients) if (c.readyState === 1 && c.role) c.send(out);
}

function toPlayer(p, type, data) {
  const out = message(type, data);
  for (const c of wss.clients) if (c.readyState === 1 && c.player === p) c.send(out);
}

function pushEvent(text) {
  recentEvents.unshift({ ts: new Date().toISOString(), text });
  recentEvents.length = Math.min(recentEvents.length, 20);
}

function sendError(ws, code, extra) {
  errorCount += 1;
  ws.send(message('error', { code, ...(extra || {}) }));
}

function organizerSnapshot() {
  return { ...game.organizerView(), audit: store.recentAudit(30), violations: store.recentViolations(60), stats: stats() };
}
function stats() {
  return { playersOnline: game.onlineCount(), players: game.size(), connections: wss.clients.size, errors: errorCount };
}
// Regroupe les changements rapprochés en un seul envoi aux organisateurs.
let organizerPushTimer = null;
function pushOrganizers() {
  if (organizerPushTimer) return;
  organizerPushTimer = setTimeout(() => {
    organizerPushTimer = null;
    toOrganizers('organizer.snapshot', organizerSnapshot());
  }, 100);
}

function audit(action, detail) {
  store.audit(Date.now(), 'organisateur', action, detail);
}

function broadcastBoards() {
  toScreens('leaderboard.update', game.leaderboard());
  pushOrganizers();
}
function broadcastRound() {
  toEveryone('round.state', game.roundPublic());
  pushOrganizers();
}
// Après une pénalité ou une remise à zéro : le joueur reçoit son état à jour.
function sendState(p) {
  toPlayer(p, 'state.update', { state: game.stateOf(p) });
}

// ---- Messages de l'organisateur ---------------------------------------------------------
const ORGANIZER_TYPES = new Set([
  'round.start', 'round.pause', 'round.resume', 'round.end', 'scores.reset',
  'player.penalty', 'player.disqualify', 'player.reinstate', 'player.clearWarnings', 'event.trigger',
]);
const FUN_TYPES = new Set(['confettis', 'boss touché', 'manche bonus']);
const RESET_PHRASE = 'REMETTRE A ZERO';

function handleOrganizer(ws, type, data) {
  const cleanText = (s) => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 120);

  const roundAction = (fn, label, detail) => {
    const r = fn();
    if (r.error) return sendError(ws, r.error, { for: type });
    audit(label, detail || '');
    broadcastRound();
    return null;
  };

  switch (type) {
    case 'round.start':
      return roundAction(() => game.startRound(Number(data.durationSec)), 'round.start', `${Number(data.durationSec)} s`);
    case 'round.pause':
      return roundAction(() => game.pauseRound(), 'round.pause');
    case 'round.resume':
      return roundAction(() => game.resumeRound(), 'round.resume');
    case 'round.end':
      return roundAction(() => game.endRound(), 'round.end');

    case 'scores.reset': {
      if (data.confirmation !== RESET_PHRASE) return sendError(ws, 'confirmation_required', { for: type, phrase: RESET_PHRASE });
      game.resetScores();
      audit('scores.reset', 'points et étapes remis à zéro');
      pushEvent('Scores remis à zéro');
      toScreens('screen.snapshot', game.snapshot(recentEvents));
      for (const c of wss.clients) if (c.player) sendState(c.player);
      broadcastRound();
      broadcastBoards();
      return null;
    }

    case 'player.penalty': {
      const r = game.penalize(String(data.playerId || ''), data.points);
      if (r.error) return sendError(ws, r.error, { for: type });
      const reason = cleanText(data.reason) || 'Décision de l\'organisateur';
      audit('player.penalty', `${r.player.pseudo} -${r.removed} (${reason})`);
      toPlayer(r.player, 'penalty', { points: r.removed, reason });
      sendState(r.player);
      broadcastBoards();
      return null;
    }
    case 'player.disqualify': {
      const r = game.disqualify(String(data.playerId || ''));
      if (r.error) return sendError(ws, r.error, { for: type });
      const reason = cleanText(data.reason) || 'Décision de l\'organisateur';
      audit('player.disqualify', `${r.player.pseudo} (${reason})`);
      toPlayer(r.player, 'disqualified', { reason });
      sendState(r.player);
      toScreens('player.status', { playerId: r.player.id, status: 'disqualifié' });
      broadcastBoards();
      return null;
    }
    case 'player.reinstate': {
      const r = game.reinstate(String(data.playerId || ''));
      if (r.error) return sendError(ws, r.error, { for: type });
      audit('player.reinstate', r.player.pseudo);
      sendState(r.player);
      toScreens('player.status', { playerId: r.player.id, status: game.publicPlayer(r.player).status });
      broadcastBoards();
      return null;
    }

    case 'player.clearWarnings': {
      const r = game.clearWarnings(String(data.playerId || ''), data.restorePoints === true);
      if (r.error) return sendError(ws, r.error, { for: type });
      audit('player.clearWarnings', `${r.player.pseudo}${r.restored ? ` (+${r.restored} points rendus)` : ''}`);
      sendState(r.player);
      toScreens('player.status', { playerId: r.player.id, status: game.publicPlayer(r.player).status });
      broadcastBoards();
      return null;
    }

    case 'event.trigger': {
      if (!FUN_TYPES.has(data.type)) return sendError(ws, 'bad_event_type', { for: type });
      const text = cleanText(data.text);
      audit('event.trigger', `${data.type} ${text}`);
      toScreens('event.fun', { type: data.type, text });
      pushOrganizers();
      return null;
    }
    default:
      return null;
  }
}

function handleOrganizerLogin(ws, data) {
  if (ws.player) return sendError(ws, 'forbidden', { for: 'organizer.login' });
  let token;
  if (typeof data.token === 'string' && data.token) {
    if (!auth.resume(data.token)) return sendError(ws, 'bad_session', { for: 'organizer.login' });
    token = data.token;
  } else {
    const r = auth.login(data.password, ws.ip);
    if (r.error) {
      console.log(`[organisateur] connexion refusée (${r.error}) depuis ${ws.ip}`);
      return sendError(ws, r.error, { for: 'organizer.login', retryAfterSec: r.retryAfterSec });
    }
    token = r.token;
    audit('organizer.login', `connexion depuis ${ws.ip}`);
  }
  ws.role = 'organizer';
  ws.send(message('organizer.ok', { token }));
  ws.send(message('organizer.snapshot', organizerSnapshot()));
  return null;
}

// ---- Connexions -------------------------------------------------------------------------
wss.on('connection', (ws, req) => {
  ws.role = null;
  ws.player = null;
  // L'application n'écoute que sur 127.0.0.1 : seul notre nginx lui parle, et il fixe X-Real-IP.
  ws.ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress || '?').slice(0, 64);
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

    if (ORGANIZER_TYPES.has(msg.type)) {
      if (ws.role !== 'organizer') {
        console.log(`[ws] ${msg.type} refusé : connexion non authentifiée (${ws.ip})`);
        return sendError(ws, 'forbidden', { for: msg.type });
      }
      return handleOrganizer(ws, msg.type, data);
    }

    switch (msg.type) {
      case 'heartbeat':
        if (ws.player) game.touch(ws.player);
        return;

      case 'organizer.login':
        return handleOrganizerLogin(ws, data);

      case 'screen.join':
        if (ws.role === 'organizer') return sendError(ws, 'forbidden', { for: msg.type });
        ws.role = 'screen';
        ws.send(message('screen.snapshot', game.snapshot(recentEvents)));
        ws.send(message('leaderboard.update', game.leaderboard()));
        return;

      case 'player.join': {
        if (ws.role === 'organizer') return sendError(ws, 'forbidden', { for: msg.type });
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
        ws.send(message('round.state', game.roundPublic()));
        if (!r.reconnected) {
          pushEvent(`${p.pseudo} a rejoint l'aventure`);
          toScreens('screen.snapshot', game.snapshot(recentEvents));
        } else {
          toScreens('player.status', { playerId: p.id, status: game.publicPlayer(p).status });
        }
        broadcastBoards();
        return;
      }

      case 'focus.lost': {
        if (!ws.player) return sendError(ws, 'not_joined');
        const p = ws.player;
        const r = game.violation(p, data.reason);
        if (r.error) return sendError(ws, r.error, { for: 'focus.lost' });
        toOrganizers('violation.log', r.record);
        if (r.counted) {
          ws.send(message('warning', r.warning));
          if (r.penalty) toPlayer(p, 'penalty', r.penalty);
          if (r.disqualified) toPlayer(p, 'disqualified', { reason: 'Trop de sorties de la page (' + r.warning.max + ' avertissements)' });
          sendState(p);
          toScreens('player.status', { playerId: p.id, status: game.publicPlayer(p).status });
          broadcastBoards();
        } else {
          pushOrganizers();
        }
        return;
      }

      case 'focus.back': {
        if (!ws.player) return sendError(ws, 'not_joined');
        if (game.markReturn(ws.player) !== null) pushOrganizers();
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
          broadcastBoards();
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
    toScreens('player.status', { playerId: p.id, status: game.publicPlayer(p).status });
    pushOrganizers();
  });
});

// Chaque seconde : fin automatique de la manche quand le temps est écoulé.
setInterval(() => {
  if (game.tickRound()) {
    store.audit(Date.now(), 'système', 'round.end', 'temps écoulé');
    pushEvent('La manche est terminée');
    broadcastRound();
  }
}, 1000).unref();

// Toutes les 5 s : joueurs hors ligne après 15 s sans nouvelle, et statistiques pour l'organisateur.
setInterval(() => {
  for (const p of game.sweepOffline()) toScreens('player.status', { playerId: p.id, status: game.publicPlayer(p).status });
  toOrganizers('stats.tick', stats());
}, 5000).unref();

server.listen(PORT, () => {
  console.log(`Haiku Quest ${VERSION} écoute sur le port ${PORT} (base : ${DB_PATH})`);
  console.log(auth.enabled ? 'Espace organisateur : activé' : 'Espace organisateur : DÉSACTIVÉ (ORGANIZER_PASSWORD absent ou trop court)');
});

function shutdown() {
  console.log('Arrêt demandé, fermeture propre...');
  wss.clients.forEach((c) => c.close(1001, 'server shutting down'));
  server.close(() => { try { store.close(); } catch (e) { /* déjà fermée */ } process.exit(0); });
  setTimeout(() => { try { store.close(); } catch (e) { /* déjà fermée */ } process.exit(0); }, 3000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
