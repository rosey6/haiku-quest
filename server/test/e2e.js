'use strict';
// Test bout en bout : lance avec « node test/e2e.js ws://localhost:3100/ws » (serveur démarré).
const URL = process.argv[2] || 'ws://localhost:3100/ws';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const msg = (type, data) => JSON.stringify({ v: 1, type, ts: new Date().toISOString(), data: data || {} });

function client() {
  const ws = new WebSocket(URL);
  const inbox = [];
  const waiters = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    inbox.push(m);
    for (const w of waiters.slice()) if (w.test(m)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); }
  };
  return {
    ws, inbox,
    open: () => new Promise((r) => (ws.onopen = r)),
    send: (t, d) => ws.send(msg(t, d)),
    next: (type, ms = 3000) => new Promise((resolve, reject) => {
      const found = inbox.find((m) => m.type === type && !m._seen);
      if (found) { found._seen = true; return resolve(found); }
      const w = { test: (m) => m.type === type && (m._seen = true), resolve };
      waiters.push(w);
      setTimeout(() => reject(new Error('timeout ' + type)), ms);
    }),
  };
}

let fails = 0;
function check(label, ok, extra) { console.log((ok ? 'OK   ' : 'ECHEC') + ' ' + label + (extra ? ' : ' + extra : '')); if (!ok) fails++; }

(async () => {
  const stamp = Date.now().toString(36).slice(-4);
  const screen = client(); await screen.open(); screen.send('screen.join');
  await screen.next('screen.snapshot');

  const players = [];
  for (let i = 0; i < 20; i++) {
    const c = client(); await c.open();
    c.send('player.join', { pseudo: `T${stamp}-${i}`, difficulty: ['découverte', 'explorateur', 'expert'][i % 3] });
    const r = await Promise.race([c.next('join.ok'), c.next('error')]);
    if (r.type === 'error') { check('joueur ' + i + ' : seule la limite de 20 peut le refuser', r.data.code === 'full', r.data.code); continue; }
    players.push({ c, id: r.data.playerId, token: r.data.token, state: r.data.state });
  }
  const extra = client(); await extra.open();
  extra.send('player.join', { pseudo: 'Trop' + stamp, difficulty: 'expert' });
  const e = await extra.next('error');
  check('le joueur de trop est refusé (parties pleines ou limite)', ['full', 'bad_pseudo'].includes(e.data.code), e.data.code);

  if (players.length < 2) throw new Error('pas assez de places libres : redémarre le serveur');
  const p = players[0];
  p.c.send('challenge.request', { challengeId: 'algo-1' });
  const cd = (await p.c.next('challenge.data')).data;
  check('la réponse n\'est pas dans challenge.data', !JSON.stringify(cd).match(/answer|reponse/i));
  const q = players[1];
  q.c.send('challenge.request', { challengeId: 'algo-1' });
  const cd2 = (await q.c.next('challenge.data')).data;
  check('listes différentes entre joueurs', JSON.stringify(cd.data.liste) !== JSON.stringify(cd2.data.liste));

  const bonne = cd.data.liste.reduce((a, b) => a + b, 0);
  p.c.send('challenge.submit', { challengeId: 'algo-1', answer: bonne + 1, mode: 'blocs' });
  check('mauvaise réponse refusée', (await p.c.next('challenge.result')).data.correct === false);
  await sleep(600);
  p.c.send('challenge.submit', { challengeId: 'algo-1', answer: bonne, mode: 'blocs', points: 9999, step: 8 });
  const ok = (await p.c.next('challenge.result')).data;
  check('bonne réponse validée (points fournis par le client ignorés)', ok.correct && ok.points === 100 && ok.nextStep === 1, JSON.stringify(ok));
  const adv = await screen.next('player.advanced');
  check('le grand écran reçoit player.advanced', adv.data.playerId === p.id && adv.data.step === 1);
  await sleep(600);
  p.c.send('challenge.submit', { challengeId: 'algo-1', answer: bonne, mode: 'blocs' });
  const again = (await p.c.next('challenge.result')).data;
  check('rejeu : 0 point de plus', again.points === 0 && again.already === true);

  p.c.send('score.set', { points: 99999 });
  p.c.send('round.start', { roundId: 'x' });
  await sleep(300);
  p.c.ws.send('pas du json'); p.c.ws.send(JSON.stringify({ v: 2, type: 'heartbeat' }));
  await sleep(300);
  const h = await fetch(URL.replace('ws', 'http').replace('/ws', '/health')).then((r) => r.json());
  check('serveur toujours en vie après messages truqués', h.status === 'ok', JSON.stringify(h));

  // Reconnexion avec le jeton
  const r2 = client(); await r2.open();
  r2.send('player.join', { token: p.token });
  const j = (await r2.next('join.ok')).data;
  check('reconnexion avec jeton : points conservés', j.state.points === 100 && j.playerId === p.id);

  for (const x of players) x.c.ws.close(); r2.ws.close(); extra.ws.close(); screen.ws.close();
  await sleep(200);
  console.log(fails ? `\n${fails} échec(s)` : '\nTout est bon');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Erreur du test :', e.message); process.exit(1); });
