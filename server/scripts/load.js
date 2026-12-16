'use strict';
// Test de charge : N joueurs (20 par défaut) parcourent les huit épreuves en parallèle, avec un grand écran et
// l'organisateur connectés. À lancer sur un serveur NEUF (les joueurs créés restent enregistrés) :
//   MIN_ROUND_SEC=1 ORGANIZER_PASSWORD=... DB_PATH=... node server/src/index.js
//   ORGANIZER_PASSWORD=... node server/scripts/load.js ws://localhost:3100/ws [20]
const URL = process.argv[2] || 'ws://localhost:3100/ws';
const N = Number(process.argv[3]) || 20;
const PW = process.env.ORGANIZER_PASSWORD;
if (!PW) { console.error('Définis ORGANIZER_PASSWORD.'); process.exit(2); }
const registry = require('../src/challenges');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const msg = (type, data) => JSON.stringify({ v: 1, type, ts: new Date().toISOString(), data: data || {} });
const DIFFS = ['découverte', 'explorateur', 'expert'];

const lat = { 'challenge.request': [], 'challenge.submit': [], 'hint.request': [], 'player.join': [] };
let errors = 0;
const errorCodes = {};
let screenMsgs = 0;

function client() {
  const ws = new WebSocket(URL);
  const inbox = [];
  ws.onmessage = (e) => { inbox.push(JSON.parse(e.data)); };
  const c = {
    ws, inbox,
    open: () => new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('connexion impossible')); }),
    send: (t, d) => ws.send(msg(t, d)),
    wait: async (type, ms = 8000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        const i = inbox.findIndex((m) => m.type === type || m.type === 'error');
        if (i >= 0) { const m = inbox.splice(i, 1)[0]; if (m.type === 'error') { errors++; errorCodes[m.data.code] = (errorCodes[m.data.code] || 0) + 1; throw new Error('erreur serveur ' + m.data.code); } return m; }
        await sleep(5);
      }
      throw new Error('délai dépassé : ' + type);
    },
    // Envoie un message et mesure le temps jusqu'à la réponse attendue.
    call: async (type, data, expect) => { const t0 = process.hrtime.bigint(); c.send(type, data); const m = await c.wait(expect); lat[type].push(Number(process.hrtime.bigint() - t0) / 1e6); return m; },
  };
  return c;
}

const pct = (a, p) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };

async function player(i, startedAt) {
  const c = client();
  await c.open();
  const diff = DIFFS[i % 3];
  const stamp = Date.now().toString(36).slice(-3);
  const j = (await c.call('player.join', { pseudo: `Charge${i}-${stamp}`, difficulty: diff }, 'join.ok')).data;
  let state = j.state;
  // attend le départ de la manche
  while (state.round.status !== 'en cours') { const m = await c.wait('round.state', 30000); state.round = m.data; }
  let steps = 0;
  while (state.currentChallengeId) {
    const id = state.currentChallengeId;
    const cd = (await c.call('challenge.request', { challengeId: id }, 'challenge.data')).data;
    const ch = registry.byId.get(id);
    let hints;
    if (ch.type === 'crypto') { // la clé n'existe que dans les indices
      hints = [];
      for (let k = 0; k < 3; k++) { await sleep(1050); hints.push((await c.call('hint.request', { challengeId: id }, 'hint.data')).data.hint); }
    }
    await sleep(520 + Math.random() * 300); // temps de réflexion minimal, et respect de la cadence autorisée
    const answer = ch.solve(cd.data, diff, hints);
    const r = (await c.call('challenge.submit', { challengeId: id, answer, mode: cd.modes[0] }, 'challenge.result')).data;
    if (!r.correct) throw new Error('réponse refusée : ' + id);
    state = { ...state, currentChallengeId: r.nextChallengeId };
    steps += 1;
  }
  c.ws.close();
  return { steps, secondes: (Date.now() - startedAt) / 1000 };
}

(async () => {
  const screen = client(); await screen.open(); screen.send('screen.join');
  screen.ws.onmessage = () => { screenMsgs++; };
  const org = client(); await org.open();
  org.send('organizer.login', { password: PW }); await org.wait('organizer.ok');

  const t0 = Date.now();
  const players = Array.from({ length: N }, (_, i) => player(i, t0).catch((e) => ({ error: e.message })));
  await sleep(1500); // tous les joueurs sont inscrits et attendent
  org.send('round.start', { roundId: 'r1', durationSec: 1800 });
  const res = await Promise.all(players);
  const ok = res.filter((r) => !r.error);
  const health = await fetch(URL.replace('ws', 'http').replace('/ws', '/health')).then((r) => r.json());

  console.log(`\n${N} joueurs, ${registry.TOTAL} épreuves chacun`);
  console.log(`Parcours complets : ${ok.length}/${N} · durée du plus lent : ${Math.max(0, ...ok.map((r) => r.secondes)).toFixed(1)} s`);
  for (const [k, a] of Object.entries(lat)) {
    if (a.length) console.log(`${k.padEnd(18)} n=${String(a.length).padStart(4)}  p50=${pct(a, 50).toFixed(1)} ms  p95=${pct(a, 95).toFixed(1)} ms  max=${Math.max(...a).toFixed(1)} ms`);
  }
  console.log(`Messages reçus par le grand écran : ${screenMsgs}`);
  console.log(`Erreurs serveur : ${errors} ${JSON.stringify(errorCodes)}`);
  if (res.some((r) => r.error)) console.log('Joueurs en échec :', res.filter((r) => r.error).map((r) => r.error).slice(0, 5));
  console.log('Santé :', JSON.stringify(health));
  const mem = process.memoryUsage().rss / 1e6;
  console.log(`Mémoire du client de test : ${mem.toFixed(0)} Mo`);
  const bad = ok.length < N || errors > 0 || pct(lat['challenge.submit'], 95) > 500;
  console.log(bad ? '\nÉCHEC du test de charge' : '\nTest de charge réussi');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('Erreur du test :', e.message); process.exit(1); });
