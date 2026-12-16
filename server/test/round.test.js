'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { solution } = require('./helpers');
const { createGame } = require('../src/game');

const sum = (l) => l.reduce((a, b) => a + b, 0);
function setup() {
  let t = 1_000_000;
  const now = () => t;
  const game = createGame({ now });
  const adv = (ms) => { t += ms; };
  return { game, adv };
}

test('avant le départ : pas de défi, pas de points', () => {
  const { game } = setup();
  const p = game.join({ pseudo: 'Awa', difficulty: 'expert' }).player;
  assert.strictEqual(game.roundPublic().status, 'attente');
  assert.strictEqual(game.requestChallenge(p, 'algo-1').error, 'round_not_running');
  assert.strictEqual(game.submit(p, { challengeId: 'algo-1', answer: 1, mode: 'blocs' }).error, 'round_not_running');
});

test('cycle de la manche : démarrer, pause, reprendre, terminer', () => {
  const { game, adv } = setup();
  const p = game.join({ pseudo: 'Awa', difficulty: 'expert' }).player;
  assert.strictEqual(game.startRound(30).error, 'bad_duration');
  assert.strictEqual(game.startRound(600).round.status, 'en cours');
  assert.strictEqual(game.startRound(600).error, 'bad_round_state');
  adv(100_000);
  assert.strictEqual(game.pauseRound().round.remainingSec, 500);
  assert.strictEqual(game.requestChallenge(p, 'algo-1').error, 'round_not_running');
  adv(999_999); // le temps de pause ne compte pas
  assert.strictEqual(game.tickRound(), false);
  assert.strictEqual(game.resumeRound().round.status, 'en cours');
  assert.ok(game.requestChallenge(p, 'algo-1').data);
  assert.strictEqual(game.endRound().round.status, 'terminée');
  assert.strictEqual(game.endRound().error, 'bad_round_state');
  assert.strictEqual(game.submit(p, { challengeId: 'algo-1', answer: 1, mode: 'blocs' }).error, 'round_not_running');
});

test('fin automatique quand le temps est écoulé', () => {
  const { game, adv } = setup();
  game.startRound(60);
  adv(59_000);
  assert.strictEqual(game.tickRound(), false);
  adv(2_000);
  assert.strictEqual(game.tickRound(), true);
  assert.strictEqual(game.roundPublic().status, 'terminée');
});

test('modération : pénalité, disqualification, réintégration', () => {
  const { game, adv } = setup();
  game.startRound(600);
  const p = game.join({ pseudo: 'Awa', difficulty: 'expert' }).player;
  const right = solution(game, p);
  game.submit(p, { challengeId: 'algo-1', answer: right, mode: 'blocs' });
  assert.strictEqual(p.points, 350);
  assert.strictEqual(game.penalize(p.id, 0).error, 'bad_points');
  assert.strictEqual(game.penalize(p.id, 'x').error, 'bad_points');
  assert.strictEqual(game.penalize('zzz', 10).error, 'unknown_player');
  assert.strictEqual(game.penalize(p.id, 100).removed, 100);
  assert.strictEqual(p.points, 250);
  assert.strictEqual(game.penalize(p.id, 1000).removed, 250); // jamais en dessous de zéro
  assert.strictEqual(p.points, 0);

  const q = game.join({ pseudo: 'Koffi', difficulty: 'expert' }).player;
  game.disqualify(q.id);
  assert.strictEqual(game.publicPlayer(q).status, 'disqualifié');
  assert.strictEqual(game.requestChallenge(q, 'algo-1').error, 'disqualified');
  adv(1000);
  assert.strictEqual(game.submit(q, { challengeId: 'algo-1', answer: 1, mode: 'blocs' }).error, 'disqualified');
  game.reinstate(q.id);
  assert.ok(game.requestChallenge(q, 'algo-1').data);
});
