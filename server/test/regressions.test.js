'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createGame } = require('../src/game');
const { openStore } = require('../src/store');
const { solution } = require('./helpers');

function clock() {
  let t = 1_000_000;
  const now = () => t;
  now.advance = (ms) => { t += ms; };
  return now;
}

test('le résultat de soumission donne le total et saute les étapes neutralisées', () => {
  const now = clock();
  const game = createGame({ now });
  game.startRound(3600);
  const p = game.join({ pseudo: 'Awa', difficulty: 'découverte' }).player;
  assert.deepStrictEqual(game.neutralize('web-1').affected, []);

  const r = game.submit(p, { challengeId: 'algo-1', answer: solution(game, p), mode: 'blocs' });
  assert.deepStrictEqual(r.result, {
    challengeId: 'algo-1', correct: true, points: 100, totalPoints: 200,
    nextStep: 2, nextChallengeId: 'sql-1',
  });
  assert.strictEqual(p.points, r.result.totalPoints);
  assert.strictEqual(p.step, r.result.nextStep);
});

test('une inscription neuve est refusée après la fin, jeton et reprise restent valides', () => {
  const now = clock();
  const store = openStore(':memory:');
  const game = createGame({ now, store });
  const p = game.join({ pseudo: 'Awa', difficulty: 'expert' }).player;
  game.startRound(600);
  game.endRound();

  assert.strictEqual(game.join({ pseudo: 'Binta', difficulty: 'expert' }).error, 'round_finished');
  assert.strictEqual(game.join({ token: p.token }).player, p);
  const oldToken = p.token;
  const issued = game.createRecoveryCode(p.id);
  assert.match(issued.code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  const recovered = game.recover(issued.code, {});
  assert.strictEqual(recovered.player, p);
  assert.notStrictEqual(p.token, oldToken);
  assert.strictEqual(game.getByToken(p.token), p);
  assert.strictEqual(game.getByToken(oldToken), undefined);
  assert.strictEqual(store.loadPlayers()[0].token, p.token);
  assert.strictEqual(game.join({ token: oldToken }).error, 'round_finished');
  assert.strictEqual(game.recover(issued.code, {}).error, 'bad_recovery_code');
  store.close();
});

test('les codes de reprise expirent après dix minutes et sont limités par connexion', () => {
  const now = clock();
  const game = createGame({ now });
  const p = game.join({ pseudo: 'Awa', difficulty: 'expert' }).player;
  const expired = game.createRecoveryCode(p.id);
  now.advance(10 * 60 * 1000);
  assert.strictEqual(game.recover(expired.code, {}).error, 'bad_recovery_code');

  const attemptConnection = {};
  for (let i = 0; i < 5; i++) assert.strictEqual(game.recover('FAUX-FAUX-FAUX', attemptConnection).error, 'bad_recovery_code');
  assert.strictEqual(game.recover('FAUX-FAUX-FAUX', attemptConnection).error, 'recovery_locked');
});

test('la limite globale empêche les essais répartis sur plusieurs connexions', () => {
  const now = clock();
  const game = createGame({ now });
  const p = game.join({ pseudo: 'Awa', difficulty: 'expert' }).player;
  const issued = game.createRecoveryCode(p.id);
  for (let i = 0; i < 100; i++) assert.strictEqual(game.recover('FAUX-FAUX-FAUX', {}).error, 'bad_recovery_code');
  assert.strictEqual(game.recover(issued.code, {}).error, 'recovery_locked');
});

test('un échec d’écriture laisse la remise à zéro, la neutralisation et la suppression sans effet', () => {
  const now = clock();
  const store = openStore(':memory:');
  const game = createGame({ now, store });
  game.startRound(3600);
  const p = game.join({ pseudo: 'Awa', difficulty: 'expert' }).player;
  game.submit(p, { challengeId: 'algo-1', answer: solution(game, p), mode: 'blocs' });
  const avant = { points: p.points, step: p.step, status: game.roundPublic().status };

  const reset = store.resetScores;
  store.resetScores = () => { throw new Error('écriture refusée'); };
  assert.strictEqual(game.resetScores().error, 'save_failed');
  store.resetScores = reset;
  assert.deepStrictEqual({ points: p.points, step: p.step, status: game.roundPublic().status }, avant);

  const neutralize = store.recordNeutralization;
  store.recordNeutralization = () => { throw new Error('écriture refusée'); };
  assert.strictEqual(game.neutralize('web-1').error, 'save_failed');
  store.recordNeutralization = neutralize;
  assert.strictEqual(game.organizerView().challenges.find((c) => c.id === 'web-1').neutralized, false);
  assert.deepStrictEqual({ points: p.points, step: p.step }, { points: avant.points, step: avant.step });

  const remove = store.deletePlayer;
  store.deletePlayer = () => { throw new Error('écriture refusée'); };
  assert.strictEqual(game.removePlayer(p.id).error, 'save_failed');
  store.deletePlayer = remove;
  assert.strictEqual(game.getPlayer(p.id), p);
  assert.strictEqual(game.getByToken(p.token), p);
  store.close();
});
