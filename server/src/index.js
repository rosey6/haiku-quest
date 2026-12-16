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
const { createSebGate } = require('./seb');
const { withBackup } = require('./backup-guard');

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
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.zip': 'application/zip',
};

// Adresses courtes des pages.
const ROUTES = { '/': '/index.html', '/jouer': '/jouer.html', '/ecran': '/ecran.html', '/organisateur': '/organisateur.html', '/apercu': '/apercu.html' };

// Aucune ressource externe (règle 5). La page joueur exécute les blocs du joueur dans son
// navigateur : elle a besoin de 'unsafe-eval' (c'est le code du joueur, jamais celui du serveur).
const CSP_BASE =
  "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; " +
  "connect-src 'self' ws: wss:; media-src 'self'; frame-ancestors 'none'; base-uri 'none'";
const CSP_PLAYER = CSP_BASE.replace("default-src 'self'", "default-src 'self'; script-src 'self' 'unsafe-eval'; worker-src 'self'; frame-src 'self'");
// Workers qui exécutent le code des joueurs (JavaScript, Python, SQL) : ils ont besoin d'eval et de WebAssembly,
// mais d'aucun accès réseau hors de notre serveur.
const CSP_WORKER = "default-src 'self'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'";
// Aperçu des épreuves web : page isolée (affichée dans un cadre sandbox), sans aucune ressource externe.
const CSP_PREVIEW = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";
function cspFor(requested) {
  if (requested === '/jouer.html') return CSP_PLAYER;
  if (/^\/epreuves\/worker-[a-z]+\.js$/.test(requested)) return CSP_WORKER;
  if (requested === '/apercu.html') return CSP_PREVIEW;
  return CSP_BASE;
}

const store = openStore(DB_PATH);
const game = createGame({ store, minRoundSec: Number(process.env.MIN_ROUND_SEC) || undefined });
const auth = createOrganizerAuth({ password: process.env.ORGANIZER_PASSWORD });
// Safe Exam Browser : désactivé tant que REQUIRE_SEB n'est pas à 1 et que des clés ne sont pas fournies.
const seb = createSebGate({
  require: ['1', 'true', 'oui'].includes(String(process.env.REQUIRE_SEB || '').toLowerCase()),
  browserExamKeys: process.env.SEB_BROWSER_EXAM_KEYS,
  configKeys: process.env.SEB_CONFIG_KEYS,
  secret: process.env.SEB_COOKIE_SECRET || process.env.ORGANIZER_PASSWORD,
});
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(path.dirname(DB_PATH), 'backups');
const BACKUP_KEEP = Number(process.env.BACKUP_KEEP) || 14;
let lastBackupAt = null;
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
      seb: seb.misconfigured ? 'configuration-incomplete' : seb.enabled,
      lastBackupAt,
    });
  }

  let requested;
  try {
    requested = ROUTES[url.pathname] || decodeURIComponent(url.pathname);
  } catch (e) {
    return sendJson(res, 400, { error: 'bad_request' });
  }
  const isPlayerPage = requested === '/jouer.html';
  if (isPlayerPage && !seb.verifyRequest(req)) {
    console.log(`[seb] page joueur refusée : en-têtes Safe Exam Browser absents ou invalides (${req.headers['x-real-ip'] || req.socket.remoteAddress})`);
    res.writeHead(403, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' });
    return res.end('<!doctype html><meta charset="utf-8"><title>Haiku Quest</title><body style="font-family:system-ui;max-width:32rem;margin:15vh auto;padding:0 1rem">' + (seb.misconfigured
      ? '<h1>Configuration incomplète</h1><p>Safe Exam Browser est exigé, mais l\'organisateur n\'a pas encore renseigné ses clés sur le serveur. Préviens l\'organisateur.</p>'
      : '<h1>Safe Exam Browser requis</h1><p>Ce concours se joue uniquement avec Safe Exam Browser, ouvert avec le fichier de configuration fourni par l\'organisateur. Ouvre le fichier de configuration puis recharge cette page.</p>') + '</body>');
  }
  const filePath = path.normalize(path.join(PUBLIC_DIR, requested));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    return sendJson(res, 403, { error: 'forbidden' });
  }
  fs.readFile(filePath, (err, content) => {
    if (err) return sendJson(res, 404, { error: 'not_found' });
    const headers = {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': cspFor(requested),
    };
    // Page vérifiée : on remet le cookie que player.join exigera sur le WebSocket.
    if (isPlayerPage && seb.enabled) headers['Set-Cookie'] = seb.setCookieHeader(String(req.headers['x-forwarded-proto'] || '').startsWith('https'));
    res.writeHead(200, headers);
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

// Copie de la base (VACUUM INTO) : avant toute action destructrice, puis toutes les 30 minutes.
function backup(label) {
  try {
    const f = store.backup(BACKUP_DIR, BACKUP_KEEP, label);
    if (f) lastBackupAt = new Date().toISOString();
    return f;
  } catch (e) {
    console.log('[sauvegarde] échec :', e.message);
    return null;
  }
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
  'player.penalty', 'player.disqualify', 'player.reinstate', 'player.clearWarnings', 'player.remove',
  'player.recovery.issue', 'challenge.neutralize', 'event.trigger',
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
      const r = withBackup(() => backup('avant-remise-a-zero'), store.persistent, () => game.resetScores());
      if (r.error) return sendError(ws, r.error, { for: type });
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

    case 'challenge.neutralize': {
      const r = withBackup(() => backup('avant-neutralisation'), store.persistent, () => game.neutralize(String(data.challengeId || '')));
      if (r.error) return sendError(ws, r.error, { for: type });
      audit('challenge.neutralize', `${data.challengeId} : points accordés à ${r.affected.length} joueur(s) concerné(s), et à ceux qui y arriveront`);
      pushEvent(`Épreuve neutralisée : ${data.challengeId}`);
      for (const p of r.affected) {
        toPlayer(p, 'challenge.neutralized', { challengeId: data.challengeId });
        sendState(p);
        toScreens('player.advanced', { playerId: p.id, pseudo: p.pseudo, step: p.step, points: p.points });
      }
      broadcastBoards();
      return null;
    }

    case 'player.remove': {
      const p = game.getPlayer(String(data.playerId || ''));
      if (!p) return sendError(ws, 'unknown_player', { for: type });
      if (data.confirmation !== p.pseudo) return sendError(ws, 'confirmation_required', { for: type, phrase: p.pseudo });
      const r = withBackup(() => backup('avant-suppression'), store.persistent, () => game.removePlayer(p.id));
      if (r.error) return sendError(ws, r.error, { for: type });
      audit('player.remove', `${p.pseudo} supprimé définitivement`);
      for (const c of wss.clients) {
        if (c.player === p) { c.player = null; c.send(message('removed', {})); c.close(4001, 'removed'); }
      }
      pushEvent(`${p.pseudo} a quitté la partie`);
      toScreens('screen.snapshot', game.snapshot(recentEvents));
      broadcastBoards();
      return null;
    }

    case 'player.recovery.issue': {
      const p = game.getPlayer(String(data.playerId || ''));
      if (!p) return sendError(ws, 'unknown_player', { for: type });
      const r = game.createRecoveryCode(p.id);
      if (r.error) return sendError(ws, r.error, { for: type });
      try {
        audit('player.recovery.issue', `${p.pseudo} : code de reprise valable 10 minutes`);
      } catch (e) {
        game.cancelRecoveryCode(p.id);
        return sendError(ws, 'save_failed', { for: type });
      }
      ws.send(message('player.recoveryCode', { playerId: p.id, pseudo: p.pseudo, code: r.code, expiresAt: r.expiresAt }));
      pushOrganizers();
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
  ws.orgToken = token; // vérifiée à chaque action : une session expirée ou évincée perd ses droits
  ws.send(message('organizer.ok', { token }));
  ws.send(message('organizer.snapshot', organizerSnapshot()));
  return null;
}

// ---- Connexions -------------------------------------------------------------------------
const MAX_CONNECTIONS = 300;
const MAX_CONNECTIONS_PER_IP = 80; // tous les élèves d'une même école partagent souvent une seule adresse publique

function playerCookieOk(ws, type) {
  if (seb.verifyCookie(ws.cookie)) return true;
  console.log(`[seb] ${type} refusé : pas de cookie Safe Exam Browser valide (${ws.ip})`);
  sendError(ws, 'seb_required', { for: type });
  return false;
}

function attachPlayer(ws, player, reconnected) {
  // Une seule connexion active par joueur : la nouvelle remplace l'ancienne.
  for (const c of wss.clients) {
    if (c !== ws && c.player === player) { c.player = null; c.close(4000, 'replaced'); }
  }
  ws.role = 'player';
  ws.player = player;
  game.setConnected(player, true);
  ws.send(message('join.ok', { playerId: player.id, token: player.token, state: game.stateOf(player) }));
  ws.send(message('round.state', game.roundPublic()));
  if (!reconnected) {
    pushEvent(`${player.pseudo} a rejoint l'aventure`);
    toScreens('screen.snapshot', game.snapshot(recentEvents));
  } else {
    toScreens('player.status', { playerId: player.id, status: game.publicPlayer(player).status });
  }
  broadcastBoards();
}

wss.on('connection', (ws, req) => {
  ws.role = null;
  ws.player = null;
  // L'application n'écoute que sur 127.0.0.1 : seul notre nginx lui parle, et il fixe X-Real-IP.
  ws.ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress || '?').slice(0, 64);
  // Plafonds : un client qui ouvre des centaines de connexions ne doit pas épuiser la mémoire du serveur.
  let sameIp = 0;
  for (const c of wss.clients) if (c.ip === ws.ip) sameIp += 1;
  if (wss.clients.size > MAX_CONNECTIONS || sameIp > MAX_CONNECTIONS_PER_IP) {
    console.log(`[ws] connexion refusée (trop de connexions) : ${ws.ip}`);
    ws.close(1013, 'too many connections');
    return;
  }
  ws.cookie = req.headers.cookie || '';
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
      if (ws.role !== 'organizer' || !auth.resume(ws.orgToken)) {
        if (ws.role === 'organizer') { ws.role = null; ws.orgToken = null; sendError(ws, 'bad_session', { for: 'organizer.login' }); return null; }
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
        if (!playerCookieOk(ws, msg.type)) return;
        const r = game.join({ pseudo: data.pseudo, difficulty: data.difficulty, token: data.token });
        if (r.error) return sendError(ws, r.error, { for: 'player.join' });
        return attachPlayer(ws, r.player, r.reconnected);
      }

      case 'player.recover': {
        if (ws.role === 'organizer') return sendError(ws, 'forbidden', { for: msg.type });
        if (!playerCookieOk(ws, msg.type)) return;
        const r = game.recover(data.code, ws);
        if (r.error) return sendError(ws, r.error, { for: 'player.recover' });
        return attachPlayer(ws, r.player, true);
      }

      case 'sticker.change': {
        if (!ws.player) return sendError(ws, 'not_joined');
        const p = ws.player;
        const r = game.changeSticker(p);
        if (r.error) return sendError(ws, r.error, { for: 'sticker.change' });
        sendState(p);
        toScreens('screen.snapshot', game.snapshot(recentEvents));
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

      case 'hint.request': {
        if (!ws.player) return sendError(ws, 'not_joined');
        const r = game.hint(ws.player, String(data.challengeId || ''));
        if (r.error) return sendError(ws, r.error, { for: 'hint.request' });
        ws.send(message('hint.data', r.hint));
        pushOrganizers();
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
          if (r.suspicious) {
            audit('suspect.reussite', `${p.pseudo} : ${data.challengeId} réussie en ${r.suspicious.seconds} s (épreuve vérifiée par le navigateur) : à vérifier`);
            toOrganizers('suspect.log', { pseudo: p.pseudo, challengeId: data.challengeId, seconds: r.suspicious.seconds });
          }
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
    game.forgetRecoveryAttempts(ws);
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

setTimeout(() => backup('demarrage'), 10000).unref();
setInterval(() => backup('auto'), 30 * 60 * 1000).unref();

server.listen(PORT, () => {
  console.log(`Haiku Quest ${VERSION} écoute sur le port ${PORT} (base : ${DB_PATH})`);
  console.log(auth.enabled ? 'Espace organisateur : activé' : 'Espace organisateur : DÉSACTIVÉ (ORGANIZER_PASSWORD absent ou trop court)');
  console.log(seb.misconfigured ? 'Safe Exam Browser : EXIGÉ mais AUCUNE CLÉ fournie : le jeu est bloqué (voir docs/safe-exam-browser.md)' : seb.enabled ? 'Safe Exam Browser : EXIGÉ pour jouer' : 'Safe Exam Browser : non exigé (REQUIRE_SEB absent)');
});

function shutdown() {
  console.log('Arrêt demandé, fermeture propre...');
  wss.clients.forEach((c) => c.close(1001, 'server shutting down'));
  server.close(() => { try { store.close(); } catch (e) { /* déjà fermée */ } process.exit(0); });
  setTimeout(() => { try { store.close(); } catch (e) { /* déjà fermée */ } process.exit(0); }, 3000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
