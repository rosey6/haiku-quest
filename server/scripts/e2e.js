'use strict';
// Test bout en bout. Serveur démarré sur une base VIDE :
//   ORGANIZER_PASSWORD=... node server/scripts/e2e.js ws://localhost:3100/ws
// (les joueurs créés restent enregistrés : ne pas lancer sur le serveur de production)
const URL = process.argv[2] || 'ws://localhost:3100/ws';
const PW = process.env.ORGANIZER_PASSWORD;
if (!PW) { console.error('Définis ORGANIZER_PASSWORD (le même que celui du serveur).'); process.exit(2); }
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
    // Attend le prochain message de ce type, éventuellement filtré.
    next: (type, ms = 3000, filter = () => true) => new Promise((resolve, reject) => {
      const found = inbox.find((m) => m.type === type && !m._seen && filter(m));
      if (found) { found._seen = true; return resolve(found); }
      const w = { test: (m) => m.type === type && filter(m) && (m._seen = true), resolve };
      waiters.push(w);
      setTimeout(() => reject(new Error('timeout ' + type)), ms);
    }),
    close: () => ws.close(),
  };
}

let fails = 0;
function check(label, ok, extra) { console.log((ok ? 'OK   ' : 'ECHEC') + ' ' + label + (extra ? ' : ' + extra : '')); if (!ok) fails++; }
const registry = require('../src/challenges');
// Bonne réponse d'une épreuve, recalculée avec la solution de référence de l'épreuve.
const solveFor = (cd, difficulty, hints) => registry.byId.get(cd.challengeId).solve(cd.data, difficulty, hints);

(async () => {
  const stamp = Date.now().toString(36).slice(-4);
  const screen = client(); await screen.open(); screen.send('screen.join');
  await screen.next('screen.snapshot');

  // --- Sécurité de l'espace organisateur
  const intru = client(); await intru.open();
  intru.send('round.start', { roundId: 'r1', durationSec: 600 });
  check('round.start sans connexion : refusé', (await intru.next('error')).data.code === 'forbidden');
  intru.send('scores.reset', { confirmation: 'REMETTRE A ZERO' });
  check('scores.reset sans connexion : refusé', (await intru.next('error')).data.code === 'forbidden');
  intru.send('organizer.login', { password: 'mauvais' });
  check('mauvais mot de passe : refusé', (await intru.next('error', 3000, (m) => m.data.for === 'organizer.login')).data.code === 'bad_password');
  intru.send('organizer.login', { token: 'inventé' });
  check('faux jeton de session : refusé', (await intru.next('error', 3000, (m) => m.data.code === 'bad_session')).data.code === 'bad_session');
  intru.send('organizer.login', { password: { $ne: 1 } });
  check('mot de passe de mauvais type : refusé', (await intru.next('error', 3000, (m) => m.data.code === 'bad_password')).data.code === 'bad_password');

  const org = client(); await org.open();
  org.send('organizer.login', { password: PW });
  const ok = await org.next('organizer.ok');
  check('bon mot de passe : connexion et jeton', typeof ok.data.token === 'string' && ok.data.token.length >= 32);
  const snap0 = (await org.next('organizer.snapshot')).data;
  check('manche en attente au départ', snap0.round.status === 'attente', snap0.round.status);
  const org2 = client(); await org2.open();
  org2.send('organizer.login', { token: ok.data.token });
  check('reprise de session avec le jeton', !!(await org2.next('organizer.ok')));
  org2.close();

  // --- Joueurs avant le départ
  const mk = async (name, d) => {
    const c = client(); await c.open();
    c.send('player.join', { pseudo: `${name}${stamp}`, difficulty: d });
    const j = await c.next('join.ok');
    return { c, id: j.data.playerId, token: j.data.token, name: `${name}${stamp}` };
  };
  const a = await mk('Awa', 'explorateur');
  const b = await mk('Koffi', 'découverte');
  a.c.send('challenge.request', { challengeId: 'algo-1' });
  check('avant le départ : pas de défi', (await a.c.next('error')).data.code === 'round_not_running');

  // --- Manche
  org.send('round.start', { roundId: 'r1', durationSec: 5 });
  check('démarrage : diffusé aux joueurs', (await a.c.next('round.state', 3000, (m) => m.data.status === 'en cours')).data.status === 'en cours');
  check('démarrage : diffusé au grand écran', (await screen.next('round.state', 3000, (m) => m.data.status === 'en cours')).data.durationSec === 5);
  org.send('round.start', { roundId: 'r1', durationSec: 600 });
  check('double démarrage : refusé', (await org.next('error')).data.code === 'bad_round_state');

  a.c.send('challenge.request', { challengeId: 'algo-1' });
  const cd = (await a.c.next('challenge.data')).data;
  check('défi reçu sans la réponse', !JSON.stringify(cd).match(/answer|reponse/i));
  a.c.send('challenge.submit', { challengeId: 'algo-1', answer: solveFor(cd, 'explorateur'), mode: 'blocs', points: 9999 });
  const res = (await a.c.next('challenge.result')).data;
  check('bonne réponse : 200 points (explorateur)', res.correct && res.points === 200 && res.nextStep === 1, JSON.stringify(res));
  await screen.next('player.advanced');
  await sleep(600);
  a.c.send('challenge.submit', { challengeId: 'algo-1', answer: solveFor(cd, 'explorateur'), mode: 'blocs' });
  check('rejeu : 0 point de plus', (await a.c.next('challenge.result')).data.points === 0);

  // --- Modération
  org.send('player.penalty', { playerId: a.id, points: 50, reason: 'test' });
  const pen = await a.c.next('penalty');
  check('pénalité reçue par le joueur', pen.data.points === 50);
  check('points à jour après pénalité', (await a.c.next('state.update')).data.state.points === 150);
  org.send('player.penalty', { playerId: a.id, points: -5 });
  check('pénalité négative refusée', (await org.next('error', 3000, (m) => m.data.code === 'bad_points')).data.code === 'bad_points');
  org.send('player.disqualify', { playerId: b.id, reason: 'triche' });
  check('disqualification notifiée', (await b.c.next('disqualified')).data.reason === 'triche');
  b.c.send('challenge.request', { challengeId: 'algo-1' });
  check('disqualifié : plus de défi', (await b.c.next('error', 3000, (m) => m.data.code === 'disqualified')).data.code === 'disqualified');
  org.send('player.reinstate', { playerId: b.id });
  const st = (await b.c.next('state.update', 3000, (m) => !m.data.state.disqualified)).data.state;
  check('réintégration', st.disqualified === false);

  // --- Pause, reprise, fin automatique
  org.send('round.pause', { roundId: 'r1' });
  check('pause diffusée', (await a.c.next('round.state', 3000, (m) => m.data.status === 'pause')).data.remainingSec > 0);
  org.send('round.resume', { roundId: 'r1' });
  await a.c.next('round.state', 3000, (m) => m.data.status === 'en cours');
  check('fin automatique du temps', (await a.c.next('round.state', 9000, (m) => m.data.status === 'terminée')).data.status === 'terminée');
  b.c.send('challenge.request', { challengeId: 'algo-1' });
  check('manche terminée : plus de défi', (await b.c.next('error', 3000, (m) => m.data.code === 'round_not_running')).data.code === 'round_not_running');

  // --- Événement et remise à zéro
  org.send('event.trigger', { type: 'confettis', text: 'Bravo !' });
  check('événement reçu par le grand écran', (await screen.next('event.fun')).data.text === 'Bravo !');
  org.send('event.trigger', { type: 'inconnu', text: 'x' });
  check('type d\'événement inconnu refusé', (await org.next('error', 3000, (m) => m.data.code === 'bad_event_type')).data.code === 'bad_event_type');
  org.send('scores.reset', { confirmation: 'oui' });
  check('remise à zéro sans la bonne phrase : refusée', (await org.next('error', 3000, (m) => m.data.code === 'confirmation_required')).data.code === 'confirmation_required');
  org.send('scores.reset', { confirmation: 'REMETTRE A ZERO' });
  check('remise à zéro : joueur à zéro', (await a.c.next('state.update', 3000, (m) => m.data.state.points === 0)).data.state.step === 0);
  await sleep(400);
  const lb = [...screen.inbox].reverse().find((m) => m.type === 'leaderboard.update').data; // le dernier classement reçu
  check('remise à zéro : classement à zéro, joueurs conservés', lb.general.length === 2 && lb.general.every((p) => p.points === 0 && p.step === 0));
  const snap = (await org.next('organizer.snapshot', 3000, (m) => m.data.audit.some((x) => x.action === 'scores.reset'))).data;
  check('journal d\'audit renseigné', ['round.start', 'player.penalty', 'player.disqualify', 'scores.reset'].every((k) => snap.audit.some((x) => x.action === k)));

  // --- Anti-triche
  const cleo = await mk('Cleo', 'explorateur');
  cleo.c.send('focus.lost', { reason: 'perte de focus' });
  const hors = (await org.next('violation.log', 3000, (m) => m.data.pseudo === cleo.name)).data;
  check('sortie avant le départ : journalisée mais pas comptée', hors.counted === false && /non en cours/.test(hors.action), hors.action);
  await sleep(300);
  check('sortie avant le départ : aucun avertissement au joueur', !cleo.c.inbox.some((m) => m.type === 'warning'));

  org.send('round.start', { roundId: 'r1', durationSec: 60 });
  await cleo.c.next('round.state', 3000, (m) => m.data.status === 'en cours');
  cleo.c.send('challenge.request', { challengeId: 'algo-1' });
  const cc = (await cleo.c.next('challenge.data')).data;
  cleo.c.send('challenge.submit', { challengeId: 'algo-1', answer: solveFor(cc, 'explorateur'), mode: 'blocs' });
  check('Cleo gagne 200 points', (await cleo.c.next('challenge.result')).data.points === 200);

  cleo.c.send('focus.lost', { reason: 'perte de focus' });
  const w1 = (await cleo.c.next('warning')).data;
  check('1re sortie : avertissement 1/3, sans pénalité', w1.number === 1 && w1.max === 3 && !cleo.c.inbox.some((m) => m.type === 'penalty'));
  check('l\'organisateur est alerté en direct', (await org.next('violation.log', 3000, (m) => m.data.pseudo === cleo.name && m.data.counted)).data.warning === 1);

  cleo.c.send('focus.lost', { reason: 'visibilité' });
  const dup = (await org.next('violation.log', 3000, (m) => m.data.pseudo === cleo.name && !m.data.counted && /même sortie/.test(m.data.action))).data;
  await sleep(300);
  check('même sortie (autre événement) : comptée une seule fois', dup.counted === false && cleo.c.inbox.filter((m) => m.type === 'warning').length === 1);

  cleo.c.send('focus.back');
  const snapBack = (await org.next('organizer.snapshot', 3000, (m) => (m.data.violations || []).some((v) => v.pseudo === cleo.name && v.awaySec !== null))).data;
  check('retour dans la page : durée d\'absence enregistrée', snapBack.violations.some((v) => v.pseudo === cleo.name && v.awaySec !== null));

  await sleep(3100);
  cleo.c.send('focus.lost', { reason: 'visibilité' });
  check('2e sortie : avertissement 2/3', (await cleo.c.next('warning', 3000, (m) => m.data.number === 2)).data.number === 2);
  check('2e sortie : 50 points retirés', (await cleo.c.next('penalty')).data.points === 50);
  check('2e sortie : points à jour (150)', (await cleo.c.next('state.update', 3000, (m) => m.data.state.points === 150)).data.state.warnings === 2);

  await sleep(3100);
  cleo.c.send('focus.lost', { reason: 'sortie du plein écran' });
  check('3e sortie : avertissement 3/3', (await cleo.c.next('warning', 3000, (m) => m.data.number === 3)).data.number === 3);
  check('3e sortie : disqualifié', !!(await cleo.c.next('disqualified')));
  check('3e sortie : le serveur l\'enregistre', (await cleo.c.next('state.update', 3000, (m) => m.data.state.disqualified)).data.state.disqualified === true);
  cleo.c.send('challenge.request', { challengeId: 'algo-1' });
  check('disqualifié par l\'anti-triche : plus de défi', (await cleo.c.next('error', 3000, (m) => m.data.code === 'disqualified')).data.code === 'disqualified');

  cleo.c.send('focus.lost', { reason: 'inventée' });
  check('raison inconnue : refusée', (await cleo.c.next('error', 3000, (m) => m.data.code === 'bad_reason')).data.code === 'bad_reason');
  intru.send('focus.lost', { reason: 'perte de focus' });
  check('focus.lost sans être inscrit : refusé', (await intru.next('error', 3000, (m) => m.data.code === 'not_joined')).data.code === 'not_joined');
  cleo.c.send('player.clearWarnings', { playerId: cleo.id, restorePoints: true });
  check('un joueur ne peut pas se pardonner lui-même', (await cleo.c.next('error', 3000, (m) => m.data.code === 'forbidden')).data.code === 'forbidden');

  org.send('player.clearWarnings', { playerId: cleo.id, restorePoints: true });
  const pardon = (await cleo.c.next('state.update', 3000, (m) => m.data.state.warnings === 0)).data.state;
  check('pardon : avertissements effacés et 50 points rendus', pardon.points === 200, 'points ' + pardon.points);
  org.send('player.reinstate', { playerId: cleo.id });
  check('réintégration après pardon', (await cleo.c.next('state.update', 3000, (m) => !m.data.state.disqualified)).data.state.disqualified === false);
  org.send('round.end', { roundId: 'r1' });
  await cleo.c.next('round.state', 3000, (m) => m.data.status === 'terminée');

  // --- Indices, neutralisation, suppression d'un joueur
  const drain = (c) => c.inbox.forEach((m) => { m._seen = true; });
  for (const c of [org, cleo.c, a.c, b.c, screen, intru]) drain(c);
  org.send('scores.reset', { confirmation: 'REMETTRE A ZERO' });
  await sleep(500);
  org.send('round.start', { roundId: 'r1', durationSec: 300 });
  await org.next('round.state', 3000, (m) => m.data.status === 'en cours');

  const hugo = await mk('Hugo', 'découverte');
  hugo.c.send('hint.request', { challengeId: 'algo-1' });
  const h1 = (await hugo.c.next('hint.data')).data;
  check('indice 1 : 10 % de moins, 90 points possibles', h1.level === 1 && h1.costPercent === 10 && h1.pointsIfSolved === 90 && h1.hint.length > 15, JSON.stringify(h1));
  hugo.c.send('hint.request', { challengeId: 'algo-1' });
  check('deux indices coup sur coup : refusé', (await hugo.c.next('error', 3000, (m) => m.data.code === 'too_fast')).data.code === 'too_fast');
  await sleep(1100);
  hugo.c.send('hint.request', { challengeId: 'algo-1' });
  const h2 = (await hugo.c.next('hint.data')).data;
  check('indice 2 : 25 % de moins, 75 points possibles', h2.level === 2 && h2.pointsIfSolved === 75 && h2.hintsLeft === 1, JSON.stringify(h2));
  hugo.c.send('challenge.request', { challengeId: 'algo-1' });
  const hd = (await hugo.c.next('challenge.data')).data;
  check('l\'énoncé redonne les 2 indices déjà obtenus', hd.hints.used === 2 && hd.hints.shown.length === 2 && hd.hints.pointsNow === 75);
  await sleep(600);
  hugo.c.send('challenge.submit', { challengeId: 'algo-1', answer: solveFor(hd, 'découverte'), mode: 'blocs' });
  check('réussite avec 2 indices : 75 points au lieu de 100', (await hugo.c.next('challenge.result')).data.points === 75);
  intru.send('hint.request', { challengeId: 'algo-1' });
  check('indice sans être inscrit : refusé', (await intru.next('error', 3000, (m) => m.data.code === 'not_joined')).data.code === 'not_joined');

  const joe = await mk('Joe', 'expert');
  org.send('challenge.neutralize', { challengeId: 'algo-1' });
  const neutre = await joe.c.next('state.update', 3000, (m) => m.data.state.points === 350);
  check('épreuve neutralisée : points complets et étape suivante', neutre.data.state.currentChallengeId !== 'algo-1');
  check('le joueur est prévenu', !!(await joe.c.next('challenge.neutralized')));
  org.send('challenge.neutralize', { challengeId: 'algo-1' });
  check('neutraliser deux fois : refusé', (await org.next('error', 3000, (m) => m.data.code === 'already_neutralized')).data.code === 'already_neutralized');
  cleo.c.send('challenge.neutralize', { challengeId: 'algo-1' });
  check('un joueur ne peut pas neutraliser', (await cleo.c.next('error', 3000, (m) => m.data.code === 'forbidden')).data.code === 'forbidden');

  org.send('player.remove', { playerId: joe.id, confirmation: 'pas-le-bon-pseudo' });
  check('suppression sans la bonne confirmation : refusée', (await org.next('error', 3000, (m) => m.data.code === 'confirmation_required')).data.code === 'confirmation_required');
  org.send('player.remove', { playerId: joe.id, confirmation: joe.name });
  check('suppression confirmée : le joueur est prévenu', !!(await joe.c.next('removed')));
  const sansJoe = (await org.next('organizer.snapshot', 3000, (m) => !m.data.players.some((p) => p.pseudo === joe.name))).data;
  check('le joueur supprimé disparaît du panneau', !sansJoe.players.some((p) => p.pseudo === joe.name));
  org.send('round.end', { roundId: 'r1' });
  await sleep(300);

  const h = await fetch(URL.replace('ws', 'http').replace('/ws', '/health')).then((r) => r.json());
  check('serveur toujours en vie', h.status === 'ok' && h.organizer === true, JSON.stringify(h));

  for (const x of [a.c, b.c, cleo.c, hugo.c, joe.c, org, intru, screen]) x.close();
  await sleep(200);
  console.log(fails ? `\n${fails} échec(s)` : '\nTout est bon');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Erreur du test :', e.message); process.exit(1); });
