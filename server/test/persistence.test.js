'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createGame } = require('../src/game');
const { openStore } = require('../src/store');

const sum = (l) => l.reduce((a, b) => a + b, 0);
function tmpDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-'));
  return { dir, file: path.join(dir, 'sub', 'haiku.db') };
}

test('un redémarrage retrouve joueurs, points, étapes, manche et jeton', () => {
  const { dir, file } = tmpDb();
  let t = 5_000_000;
  const now = () => t;

  let store = openStore(file);
  let game = createGame({ now, store });
  game.startRound(1800);
  const a = game.join({ pseudo: 'Awa', difficulty: 'explorateur' }).player;
  const b = game.join({ pseudo: 'Koffi', difficulty: 'découverte' }).player;
  const liste = game.requestChallenge(a, 'algo-1').data.data.liste;
  game.submit(a, { challengeId: 'algo-1', answer: sum(liste), mode: 'blocs' });
  game.penalize(a.id, 50);
  game.disqualify(b.id);
  const token = a.token;
  store.close();

  // « Redémarrage » : nouveau store sur le même fichier.
  store = openStore(file);
  game = createGame({ now, store });
  assert.strictEqual(game.size(), 2);
  const a2 = game.join({ token }).player;
  assert.strictEqual(a2.id, a.id);
  assert.strictEqual(a2.points, 150);
  assert.strictEqual(a2.step, 1);
  assert.ok(a2.done.has('algo-1'));
  assert.strictEqual(game.publicPlayer(game.getPlayer(b.id)).status, 'disqualifié');
  assert.strictEqual(game.roundPublic().status, 'en cours');
  // Mêmes données de défi après redémarrage (la graine est conservée)
  const b2 = game.getPlayer(b.id);
  assert.strictEqual(b2.seed, b.seed);
  // Une étape déjà validée ne rapporte rien de plus, même après redémarrage
  t += 1000;
  const again = game.submit(a2, { challengeId: 'algo-1', answer: sum(liste), mode: 'blocs' });
  assert.strictEqual(again.result.points, 0);
  assert.strictEqual(a2.points, 150);
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('remise à zéro : scores effacés, joueurs conservés, retour en attente', () => {
  const store = openStore(':memory:');
  let t = 100_000;
  const game = createGame({ now: () => t, store });
  game.startRound(600);
  const a = game.join({ pseudo: 'Awa', difficulty: 'expert' }).player;
  const liste = game.requestChallenge(a, 'algo-1').data.data.liste;
  game.submit(a, { challengeId: 'algo-1', answer: sum(liste), mode: 'blocs' });
  assert.strictEqual(a.points, 350);
  game.resetScores();
  assert.strictEqual(a.points, 0);
  assert.strictEqual(a.step, 0);
  assert.strictEqual(game.size(), 1);
  assert.strictEqual(game.roundPublic().status, 'attente');
  assert.strictEqual(store.loadPlayers()[0].points, 0);
  assert.strictEqual(store.loadPlayers()[0].done.size, 0);
  // et on peut rejouer l'étape
  game.startRound(600);
  t += 1000;
  assert.ok(game.requestChallenge(a, 'algo-1').data);
});

test('journal d\'audit : les plus récentes en premier', () => {
  const store = openStore(':memory:');
  store.audit(1000, 'organisateur', 'round.start', '600 s');
  store.audit(2000, 'organisateur', 'player.penalty', 'Awa -50');
  const log = store.recentAudit(10);
  assert.strictEqual(log[0].action, 'player.penalty');
  assert.strictEqual(log.length, 2);
});
