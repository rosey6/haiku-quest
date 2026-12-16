'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { solution } = require('./helpers');
const { createGame, BASE_POINTS } = require('../src/game');
const { openStore } = require('../src/store');
const registry = require('../src/challenges');

function setup(opts = {}) {
  let t = 2_000_000;
  const now = () => t;
  const adv = (ms) => { t += ms; };
  const game = createGame({ now, ...opts });
  game.startRound(3600);
  return { game, adv };
}
const algo = registry.byId.get('algo-1');

test('trois indices, de plus en plus coûteux : 10 %, 25 %, 50 %', () => {
  const { game, adv } = setup();
  const p = game.join({ pseudo: 'Awa', difficulty: 'explorateur' }).player; // 200 points de base
  assert.strictEqual(game.requestChallenge(p, 'algo-1').data.hints.pointsNow, 200);
  const expected = [[1, 10, 180], [2, 25, 150], [3, 50, 100]];
  for (const [level, pct, points] of expected) {
    adv(1500);
    const r = game.hint(p, 'algo-1').hint;
    assert.strictEqual(r.level, level);
    assert.strictEqual(r.costPercent, pct);
    assert.strictEqual(r.pointsIfSolved, points);
    assert.strictEqual(r.hintsLeft, 3 - level);
    assert.ok(r.hint.length > 15);
  }
  adv(1500);
  assert.strictEqual(game.hint(p, 'algo-1').error, 'no_more_hints');
});

test('les points gagnés tiennent compte du plus haut indice demandé', () => {
  const { game, adv } = setup();
  const p = game.join({ pseudo: 'Awa', difficulty: 'expert' }).player; // 350
  game.hint(p, 'algo-1'); adv(1500); game.hint(p, 'algo-1'); adv(1500); // niveau 2 : -25 %
  const r = game.submit(p, { challengeId: 'algo-1', answer: solution(game, p), mode: 'blocs' });
  assert.strictEqual(r.result.points, Math.round(350 * 0.75));
  assert.strictEqual(p.points, 263);
});

test('sans indice : points complets ; indices ignorés pour les autres épreuves', () => {
  const { game } = setup();
  const p = game.join({ pseudo: 'Awa', difficulty: 'découverte' }).player;
  const r = game.submit(p, { challengeId: 'algo-1', answer: solution(game, p), mode: 'blocs' });
  assert.strictEqual(r.result.points, BASE_POINTS['découverte']);
});

test('l\'énoncé redonne les indices déjà obtenus (rechargement de la page)', () => {
  const { game, adv } = setup();
  const p = game.join({ pseudo: 'Awa', difficulty: 'découverte' }).player;
  const first = game.hint(p, 'algo-1').hint.hint;
  adv(1500);
  const second = game.hint(p, 'algo-1').hint.hint;
  const h = game.requestChallenge(p, 'algo-1').data.hints;
  assert.deepStrictEqual(h.shown, [first, second]);
  assert.strictEqual(h.used, 2);
  assert.strictEqual(h.pointsNow, 75);
});

test('refusés : trop rapproché, hors manche, disqualifié, autre épreuve, inconnue', () => {
  const { game, adv } = setup();
  const p = game.join({ pseudo: 'Awa', difficulty: 'découverte' }).player;
  assert.ok(game.hint(p, 'algo-1').hint);
  assert.strictEqual(game.hint(p, 'algo-1').error, 'too_fast');
  adv(1500);
  assert.strictEqual(game.hint(p, 'zzz').error, 'unknown_challenge');
  game.pauseRound();
  assert.strictEqual(game.hint(p, 'algo-1').error, 'round_not_running');
  game.resumeRound();
  game.disqualify(p.id);
  assert.strictEqual(game.hint(p, 'algo-1').error, 'disqualified');
});

test('on ne peut pas demander d\'indice sur une épreuve déjà validée', () => {
  const { game, adv } = setup();
  const p = game.join({ pseudo: 'Awa', difficulty: 'découverte' }).player;
  game.submit(p, { challengeId: 'algo-1', answer: solution(game, p), mode: 'blocs' });
  adv(1500);
  assert.strictEqual(game.hint(p, 'algo-1').error, 'already_done');
});

test('les indices survivent à un redémarrage et sont effacés par la remise à zéro', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-hint-'));
  const file = path.join(dir, 'haiku.db');
  let t = 4_000_000;
  const now = () => t;
  let store = openStore(file);
  let game = createGame({ now, store });
  game.startRound(3600);
  const p = game.join({ pseudo: 'Awa', difficulty: 'explorateur' }).player;
  game.hint(p, 'algo-1'); t += 1500; game.hint(p, 'algo-1');
  const token = p.token;
  store.close();

  store = openStore(file);
  game = createGame({ now, store });
  const p2 = game.join({ token }).player;
  assert.strictEqual(game.requestChallenge(p2, 'algo-1').data.hints.used, 2);
  assert.strictEqual(game.requestChallenge(p2, 'algo-1').data.hints.pointsNow, 150);
  game.resetScores();
  game.startRound(3600);
  assert.strictEqual(game.requestChallenge(p2, 'algo-1').data.hints.used, 0);
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

// --- Neutralisation et suppression -------------------------------------------------------------
const twoSteps = [algo, { ...algo, id: 'algo-2', title: 'La tour' }];

test('neutraliser une épreuve : tous la franchissent avec les points complets', () => {
  const { game } = setup({ steps: twoSteps });
  const a = game.join({ pseudo: 'Awa', difficulty: 'expert' }).player;
  const b = game.join({ pseudo: 'Koffi', difficulty: 'découverte' }).player;
  assert.strictEqual(game.neutralize('zzz').error, 'unknown_challenge');
  const r = game.neutralize('algo-1');
  assert.strictEqual(r.affected.length, 2);
  assert.strictEqual(a.points, 350);
  assert.strictEqual(b.points, 100);
  assert.strictEqual(a.step, 1);
  assert.strictEqual(game.stateOf(a).currentChallengeId, 'algo-2');
  assert.strictEqual(game.neutralize('algo-1').error, 'already_neutralized');
});

test('neutraliser n\'enlève rien à qui avait déjà réussi, et prend les indices à zéro', () => {
  const { game, adv } = setup({ steps: twoSteps });
  const a = game.join({ pseudo: 'Awa', difficulty: 'expert' }).player;
  game.hint(a, 'algo-1'); // -10 %
  game.submit(a, { challengeId: 'algo-1', answer: solution(game, a), mode: 'blocs' });
  assert.strictEqual(a.points, 315);
  adv(1500);
  game.neutralize('algo-1');
  assert.strictEqual(a.points, 315); // déjà validée : inchangé
  assert.strictEqual(a.step, 1);
});

test('une épreuve neutralisée à l\'avance est franchie quand le joueur y arrive', () => {
  const { game } = setup({ steps: twoSteps });
  const a = game.join({ pseudo: 'Awa', difficulty: 'expert' }).player;
  game.neutralize('algo-2');
  assert.strictEqual(a.step, 0);
  game.submit(a, { challengeId: 'algo-1', answer: solution(game, a), mode: 'blocs' });
  assert.strictEqual(a.step, 2);
  assert.strictEqual(a.points, 700);
  assert.strictEqual(game.stateOf(a).currentChallengeId, null);
});

test('la neutralisation survit à un redémarrage ; la remise à zéro la lève', () => {
  const store = openStore(':memory:');
  const now = () => 5_000_000;
  let game = createGame({ now, store, steps: twoSteps });
  game.startRound(3600);
  game.join({ pseudo: 'Awa', difficulty: 'expert' });
  game.neutralize('algo-1');
  game = createGame({ now, store, steps: twoSteps });
  assert.strictEqual(game.organizerView().challenges[0].neutralized, true);
  game.resetScores();
  assert.strictEqual(game.organizerView().challenges[0].neutralized, false);
  assert.deepStrictEqual(store.loadNeutralized(), []);
});

test('supprimer un joueur : il disparaît, son jeton ne marche plus, la place est libérée', () => {
  const store = openStore(':memory:');
  const game = createGame({ now: () => 6_000_000, store });
  game.startRound(3600);
  const a = game.join({ pseudo: 'Test', difficulty: 'expert' }).player;
  game.hint(a, 'algo-1');
  const token = a.token;
  assert.strictEqual(game.removePlayer('zzz').error, 'unknown_player');
  assert.ok(game.removePlayer(a.id).player);
  assert.strictEqual(game.size(), 0);
  assert.strictEqual(store.loadPlayers().length, 0);
  assert.strictEqual(game.join({ token }).error, 'bad_pseudo'); // jeton inconnu : il faut s'inscrire à nouveau
  assert.ok(game.join({ pseudo: 'Test', difficulty: 'expert' }).player); // le pseudo est de nouveau libre
});

test('sauvegarde : une copie complète, en gardant les plus récentes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-bak-'));
  const store = openStore(path.join(dir, 'haiku.db'));
  const game = createGame({ now: () => 7_000_000, store });
  game.join({ pseudo: 'Awa', difficulty: 'expert' });
  const bakDir = path.join(dir, 'backups');
  const f = store.backup(bakDir, 2, 'test');
  assert.ok(fs.existsSync(f));
  const copy = openStore(f);
  assert.strictEqual(copy.loadPlayers()[0].pseudo, 'Awa');
  copy.close();
  for (let i = 0; i < 4; i++) fs.writeFileSync(path.join(bakDir, `haiku-2020-01-0${i + 1}T00-00-00.db`), 'x');
  store.backup(bakDir, 2, 'autre');
  assert.ok(fs.readdirSync(bakDir).length <= 2);
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
