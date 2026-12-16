'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { solution } = require('./helpers');
const { createGame, MAX_PLAYERS } = require('../src/game');

function clock() {
  let t = 1_000_000;
  const f = () => t;
  f.advance = (ms) => { t += ms; };
  return f;
}
const sum = (l) => l.reduce((a, b) => a + b, 0);

function setup() {
  const now = clock();
  const game = createGame({ now });
  game.startRound(3600);
  const join = (pseudo, difficulty = 'découverte') => game.join({ pseudo, difficulty }).player;
  const ask = (p) => game.requestChallenge(p, 'algo-1').data;
  return { game, now, join, ask };
}

test('chaque joueur reçoit des données uniques, stables pour lui', () => {
  const { join, ask } = setup();
  const a = join('Alice');
  const b = join('Bob');
  assert.deepStrictEqual(ask(a).data.liste, ask(a).data.liste);
  assert.notDeepStrictEqual(ask(a).data.liste, ask(b).data.liste);
});

test('la réponse n\'est jamais envoyée au joueur', () => {
  const { join, ask } = setup();
  const d = ask(join('Alice'));
  assert.ok(!JSON.stringify(d).includes('answer'));
});

test('bonne réponse : points de la difficulté, étape suivante', () => {
  const { game, join, ask } = setup();
  for (const [d, pts] of [['découverte', 100], ['explorateur', 200], ['expert', 350]]) {
    const p = join('J-' + d, d);
    const r = game.submit(p, { challengeId: 'algo-1', answer: solution(game, p), mode: 'blocs' });
    assert.strictEqual(r.result.correct, true);
    assert.strictEqual(r.result.points, pts);
    assert.strictEqual(p.step, 1);
  }
});

test('mauvaise réponse : aucun point, rien ne change', () => {
  const { game, join, ask, now } = setup();
  const p = join('Alice');
  const r = game.submit(p, { challengeId: 'algo-1', answer: solution(game, p) + 1, mode: 'blocs' });
  assert.strictEqual(r.result.correct, false);
  assert.strictEqual(p.points, 0);
  assert.strictEqual(p.step, 0);
  now.advance(1000);
  const r2 = game.submit(p, { challengeId: 'algo-1', answer: 'abc', mode: 'blocs' });
  assert.strictEqual(r2.result.correct, false);
});

test('une réponse validée ne rapporte des points qu\'une seule fois', () => {
  const { game, join, ask, now } = setup();
  const p = join('Alice');
  const answer = solution(game, p);
  game.submit(p, { challengeId: 'algo-1', answer, mode: 'blocs' });
  now.advance(1000);
  const again = game.submit(p, { challengeId: 'algo-1', answer, mode: 'blocs' });
  assert.strictEqual(again.advanced, false);
  assert.strictEqual(again.result.points, 0);
  assert.strictEqual(p.points, 100);
  assert.strictEqual(p.step, 1);
});

test('le joueur n\'envoie jamais ses points : une réponse d\'un autre joueur ne marche pas', () => {
  const { game, join, ask, now } = setup();
  const a = join('Alice');
  const b = join('Bob');
  now.advance(1000);
  const r = game.submit(b, { challengeId: 'algo-1', answer: solution(game, a), mode: 'blocs' });
  assert.strictEqual(r.result.correct, false);
});

test('envois trop rapprochés refusés', () => {
  const { game, join } = setup();
  const p = join('Alice');
  game.submit(p, { challengeId: 'algo-1', answer: 1, mode: 'blocs' });
  assert.strictEqual(game.submit(p, { challengeId: 'algo-1', answer: 2, mode: 'blocs' }).error, 'too_fast');
});

test('mode non autorisé et défi inconnu refusés', () => {
  const { game, join } = setup();
  const p = join('Alice');
  assert.strictEqual(game.submit(p, { challengeId: 'algo-1', answer: 1, mode: 'sql' }).error, 'bad_mode');
  assert.strictEqual(game.submit(p, { challengeId: 'xxx', answer: 1, mode: 'blocs' }).error, 'unknown_challenge');
});

test('pseudo : validation, doublons, 20 joueurs maximum', () => {
  const { game } = setup();
  assert.strictEqual(game.join({ pseudo: 'a', difficulty: 'expert' }).error, 'bad_pseudo');
  assert.strictEqual(game.join({ pseudo: 'Alice', difficulty: 'nul' }).error, 'bad_difficulty');
  assert.ok(game.join({ pseudo: 'Alice', difficulty: 'expert' }).player);
  assert.strictEqual(game.join({ pseudo: 'alice', difficulty: 'expert' }).error, 'pseudo_taken');
  assert.strictEqual(game.join({ pseudo: '<b>Bo</b>', difficulty: 'expert' }).player.pseudo, 'bBo/b');
  for (let i = 0; i < MAX_PLAYERS; i++) game.join({ pseudo: 'Joueur' + i, difficulty: 'expert' });
  assert.strictEqual(game.size(), MAX_PLAYERS);
  assert.strictEqual(game.join({ pseudo: 'Trop', difficulty: 'expert' }).error, 'full');
});

test('reconnexion avec le jeton : même joueur, mêmes données', () => {
  const { game, join, ask } = setup();
  const p = join('Alice');
  const r = game.join({ token: p.token });
  assert.strictEqual(r.reconnected, true);
  assert.strictEqual(r.player, p);
  assert.deepStrictEqual(ask(r.player), ask(p));
  assert.strictEqual(game.join({ token: 'faux', pseudo: 'x', difficulty: 'expert' }).error, 'bad_pseudo');
});

test('hors ligne après 15 s sans nouvelle', () => {
  const { game, join, now } = setup();
  const p = join('Alice');
  now.advance(14000);
  assert.strictEqual(game.sweepOffline().length, 0);
  now.advance(2000);
  assert.strictEqual(game.sweepOffline()[0], p);
  assert.strictEqual(game.publicPlayer(p).status, 'hors ligne');
});

test('classement trié par points, puis par difficulté', () => {
  const { game, join, ask, now } = setup();
  const a = join('Alice', 'expert');
  const b = join('Bob', 'découverte');
  join('Cleo', 'découverte');
  now.advance(1000);
  game.submit(b, { challengeId: 'algo-1', answer: solution(game, b), mode: 'blocs' });
  game.submit(a, { challengeId: 'algo-1', answer: solution(game, a), mode: 'blocs' });
  const lb = game.leaderboard();
  assert.deepStrictEqual(lb.general.map((x) => x.pseudo), ['Alice', 'Bob', 'Cleo']);
  assert.deepStrictEqual(lb.parDifficulte['découverte'].map((x) => x.pseudo), ['Bob', 'Cleo']);
});
