'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { solution } = require('./helpers');
const { createGame } = require('../src/game');
const registry = require('../src/challenges');

const algo = registry.byId.get('algo-1');

test('aucune réponse acceptée à partir de l\'heure de fin, même avant le passage du minuteur', () => {
  let t = 8_000_000;
  const game = createGame({ now: () => t });
  game.startRound(60);
  const p = game.join({ pseudo: 'Awa', difficulty: 'découverte' }).player;
  const answer = solution(game, p);
  t += 60_000; // l'heure de fin est atteinte, mais personne n'a encore terminé la manche
  assert.strictEqual(game.roundPublic().status, 'en cours');
  assert.strictEqual(game.submit(p, { challengeId: 'algo-1', answer, mode: 'blocs' }).error, 'round_not_running');
  assert.strictEqual(game.requestChallenge(p, 'algo-1').error, 'round_not_running');
  assert.strictEqual(game.hint(p, 'algo-1').error, 'round_not_running');
  assert.strictEqual(p.points, 0);
});

test('une épreuve vérifiée par le navigateur réussie en moins de 30 s est signalée, pas sanctionnée', () => {
  let t = 9_000_000;
  const webLike = { ...algo, id: 'algo-2', clientVerified: true };
  const game = createGame({ now: () => t, steps: [algo, webLike] });
  game.startRound(3600);
  const p = game.join({ pseudo: 'Awa', difficulty: 'découverte' }).player;
  game.submit(p, { challengeId: 'algo-1', answer: solution(game, p), mode: 'blocs' }); // pas clientVerified : jamais signalée
  t += 1000;
  const first = game.requestChallenge(p, 'algo-2').data;
  assert.ok(first);
  t += 10_000;
  const r = game.submit(p, { challengeId: 'algo-2', answer: algo.solve(first.data, 'découverte'), mode: 'blocs' });
  assert.strictEqual(r.advanced, true);
  assert.strictEqual(r.suspicious.seconds, 10);
  assert.strictEqual(p.points, 200); // les points sont accordés : la décision revient à l'organisateur

  // lente : pas signalée
  const q = game.join({ pseudo: 'Koffi', difficulty: 'découverte' }).player;
  game.submit(q, { challengeId: 'algo-1', answer: solution(game, q), mode: 'blocs' });
  t += 1000;
  const second = game.requestChallenge(q, 'algo-2').data;
  t += 120_000;
  const r2 = game.submit(q, { challengeId: 'algo-2', answer: algo.solve(second.data, 'découverte'), mode: 'blocs' });
  assert.strictEqual(r2.suspicious, null);
});

test('une épreuve classique (non vérifiée par le navigateur) n\'est jamais signalée', () => {
  let t = 10_000_000;
  const game = createGame({ now: () => t });
  game.startRound(3600);
  const p = game.join({ pseudo: 'Awa', difficulty: 'découverte' }).player;
  const r = game.submit(p, { challengeId: 'algo-1', answer: solution(game, p), mode: 'blocs' });
  assert.strictEqual(r.suspicious, null);
});
