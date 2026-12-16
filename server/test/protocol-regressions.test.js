'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const { openStore } = require('../src/store');

const CONFIG_KEY = 'config-test-sans-secret';
const PASSWORD = 'mot-de-passe-organisateur-de-test';

function attendreMessage(ws, type) {
  const file = ws._haikuMessages;
  const trouve = file.findIndex((m) => m.type === type);
  if (trouve >= 0) return Promise.resolve(file.splice(trouve, 1)[0]);
  return new Promise((resolve, reject) => {
    const attente = { type, resolve, reject };
    file._attentes.push(attente);
    attente.timer = setTimeout(() => {
      file._attentes = file._attentes.filter((a) => a !== attente);
      reject(new Error(`Délai dépassé en attendant ${type}`));
    }, 4000);
  });
}

function brancher(ws) {
  const file = [];
  file._attentes = [];
  ws._haikuMessages = file;
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw.toString()); } catch (e) { return; }
    const i = file._attentes.findIndex((a) => a.type === m.type);
    if (i < 0) file.push(m);
    else {
      const [a] = file._attentes.splice(i, 1);
      clearTimeout(a.timer);
      a.resolve(m);
    }
  });
}

async function ouvrirClient(url, cookie) {
  const ws = new WebSocket(url, cookie ? { headers: { Cookie: cookie } } : {});
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  brancher(ws);
  return {
    ws,
    next: (type) => attendreMessage(ws, type),
    sendFor(type, data, expected = 'error') {
      const response = attendreMessage(ws, expected);
      ws.send(JSON.stringify({ v: 1, type, data: data || {} }));
      return response;
    },
  };
}

async function portLibre() {
  const s = net.createServer();
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  const port = s.address().port;
  await new Promise((resolve) => s.close(resolve));
  return port;
}

test('le protocole gère les reprises, la fin de manche, SEB et les échecs de sauvegarde', { timeout: 25000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'haiku-quest-protocole-'));
  const dbPath = path.join(dir, 'haiku.db');
  const backupPath = path.join(dir, 'chemin-de-sauvegarde-invalide');
  fs.writeFileSync(backupPath, 'ce chemin est volontairement un fichier');
  const port = await portLibre();
  const server = spawn(process.execPath, ['src/index.js'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env, PORT: String(port), DB_PATH: dbPath, BACKUP_DIR: backupPath,
      ORGANIZER_PASSWORD: PASSWORD, REQUIRE_SEB: '1', SEB_CONFIG_KEYS: CONFIG_KEY,
      SEB_COOKIE_SECRET: 'secret-de-test-seb',
    },
    stdio: 'ignore',
  });
  const clients = [];
  let store;
  t.after(async () => {
    for (const c of clients) if (c.readyState !== WebSocket.CLOSED) c.close();
    if (server.exitCode === null) {
      server.kill('SIGTERM');
      await new Promise((resolve) => {
        const timer = setTimeout(() => { server.kill(); resolve(); }, 2500);
        server.once('exit', () => { clearTimeout(timer); resolve(); });
      });
    }
    if (store) store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const base = `http://127.0.0.1:${port}`;
  let response;
  for (let i = 0; i < 50; i++) {
    try { response = await fetch(`${base}/health`); if (response.ok) break; } catch (e) { /* serveur en démarrage */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(response && response.ok, 'le serveur local doit démarrer');
  const pageUrl = `${base}/jouer`;
  const requestHash = crypto.createHash('sha256').update(pageUrl + CONFIG_KEY).digest('hex');
  const page = await fetch(pageUrl, { headers: { 'X-SafeExamBrowser-ConfigKeyHash': requestHash } });
  assert.strictEqual(page.status, 200);
  const cookie = page.headers.get('set-cookie').split(';')[0];
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  const sansRole = await ouvrirClient(wsUrl);
  clients.push(sansRole.ws);
  const nonAutorise = await sansRole.sendFor('player.recovery.issue', { playerId: 'inconnu' });
  assert.strictEqual(nonAutorise.data.code, 'forbidden');

  const joueur = await ouvrirClient(wsUrl, cookie);
  clients.push(joueur.ws);
  const inscrit = await joueur.sendFor('player.join', { pseudo: 'Awa', difficulty: 'expert' }, 'join.ok');
  const playerId = inscrit.data.playerId;
  const ancienJeton = inscrit.data.token;

  const organisateur = await ouvrirClient(wsUrl);
  clients.push(organisateur.ws);
  const orgOk = await organisateur.sendFor('organizer.login', { password: PASSWORD }, 'organizer.ok');
  const orgToken = orgOk.data.token;
  const issued = organisateur.sendFor('player.recovery.issue', { playerId }, 'player.recoveryCode');
  const code = (await issued).data.code;

  const sansSeb = await ouvrirClient(wsUrl);
  clients.push(sansSeb.ws);
  const refuseSeb = await sansSeb.sendFor('player.recover', { code });
  assert.strictEqual(refuseSeb.data.code, 'seb_required');

  const repris = await ouvrirClient(wsUrl, cookie);
  clients.push(repris.ws);
  const fermeture = new Promise((resolve) => joueur.ws.once('close', (code, reason) => resolve({ code, reason: reason.toString() })));
  const recupere = await repris.sendFor('player.recover', { code }, 'join.ok');
  assert.notStrictEqual(recupere.data.token, ancienJeton);
  assert.deepStrictEqual(await fermeture, { code: 4000, reason: 'replaced' });

  const ancienClient = await ouvrirClient(wsUrl, cookie);
  clients.push(ancienClient.ws);
  assert.strictEqual((await ancienClient.sendFor('player.join', { token: ancienJeton })).data.code, 'bad_pseudo');
  const codeConsomme = await ancienClient.sendFor('player.recover', { code });
  assert.strictEqual(codeConsomme.data.code, 'bad_recovery_code');

  await organisateur.sendFor('round.start', { durationSec: 600 }, 'round.state');
  await organisateur.sendFor('round.end', {}, 'round.state');
  const inscriptionFermee = await ancienClient.sendFor('player.join', { pseudo: 'Binta', difficulty: 'expert' });
  assert.strictEqual(inscriptionFermee.data.code, 'round_finished');
  const reconnexionFinie = await ancienClient.sendFor('player.join', { token: recupere.data.token }, 'join.ok');
  assert.strictEqual(reconnexionFinie.data.playerId, playerId);

  const issuedApresFin = organisateur.sendFor('player.recovery.issue', { playerId }, 'player.recoveryCode');
  const codeApresFin = (await issuedApresFin).data.code;
  const repriseApresFin = await ouvrirClient(wsUrl, cookie);
  clients.push(repriseApresFin.ws);
  assert.strictEqual((await repriseApresFin.sendFor('player.recover', { code: codeApresFin }, 'join.ok')).data.playerId, playerId);

  const resetRefuse = await organisateur.sendFor('scores.reset', { confirmation: 'REMETTRE A ZERO' });
  assert.strictEqual(resetRefuse.data.code, 'backup_failed');
  const neutralisationRefusee = await organisateur.sendFor('challenge.neutralize', { challengeId: 'algo-1' });
  assert.strictEqual(neutralisationRefusee.data.code, 'backup_failed');
  const suppressionRefusee = await organisateur.sendFor('player.remove', { playerId, confirmation: 'Awa' });
  assert.strictEqual(suppressionRefusee.data.code, 'backup_failed');

  const observateur = await ouvrirClient(wsUrl);
  clients.push(observateur.ws);
  await observateur.sendFor('organizer.login', { token: orgToken }, 'organizer.ok');
  const snapshot = (await observateur.next('organizer.snapshot')).data;
  assert.strictEqual(snapshot.round.status, 'terminée');
  assert.strictEqual(snapshot.players.length, 1);
  assert.strictEqual(snapshot.challenges.find((c) => c.id === 'algo-1').neutralized, false);

  for (const c of clients) c.close();
  const arrêté = new Promise((resolve) => server.once('exit', resolve));
  server.kill('SIGTERM');
  await arrêté;
  store = openStore(dbPath);
  const actions = store.recentAudit(20).filter((a) => a.action === 'player.recovery.issue');
  assert.strictEqual(actions.length, 2);
  assert.ok(actions.every((a) => !a.detail.includes(code)));
});
