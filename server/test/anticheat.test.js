'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { createGame, MAX_WARNINGS } = require('../src/game');
const { openStore } = require('../src/store');

const sum = (l) => l.reduce((a, b) => a + b, 0);

function setup(opts = {}) {
  let t = 1_000_000;
  const now = () => t;
  const adv = (ms) => { t += ms; };
  const game = createGame({ now, ...opts });
  game.startRound(3600);
  const p = game.join({ pseudo: 'Awa', difficulty: 'explorateur' }).player;
  // Awa gagne 200 points pour qu'une pénalité ait de quoi se retirer.
  const liste = game.requestChallenge(p, 'algo-1').data.data.liste;
  game.submit(p, { challengeId: 'algo-1', answer: sum(liste), mode: 'blocs' });
  adv(5000);
  return { game, p, adv };
}

test('escalade : avertir, puis retirer des points, puis disqualifier', () => {
  const { game, p, adv } = setup();
  assert.strictEqual(p.points, 200);

  const v1 = game.violation(p, 'perte de focus');
  assert.strictEqual(v1.counted, true);
  assert.deepStrictEqual(v1.warning, { number: 1, max: MAX_WARNINGS, reason: 'perte de focus' });
  assert.strictEqual(v1.penalty, null);
  assert.strictEqual(p.points, 200);
  assert.strictEqual(game.publicPlayer(p).status, 'averti');

  adv(3500);
  const v2 = game.violation(p, 'visibilité');
  assert.strictEqual(v2.warning.number, 2);
  assert.strictEqual(v2.penalty.points, 50);
  assert.strictEqual(p.points, 150);
  assert.strictEqual(p.disqualified, false);

  adv(3500);
  const v3 = game.violation(p, 'sortie du plein écran');
  assert.strictEqual(v3.warning.number, 3);
  assert.strictEqual(v3.disqualified, true);
  assert.strictEqual(p.disqualified, true);
  assert.strictEqual(game.publicPlayer(p).status, 'disqualifié');
  assert.strictEqual(game.requestChallenge(p, 'algo-1').error, 'disqualified');
});

test('une même sortie (blur + visibilité + plein écran) ne compte qu\'une fois', () => {
  const { game, p, adv } = setup();
  assert.strictEqual(game.violation(p, 'perte de focus').counted, true);
  adv(40);
  const b = game.violation(p, 'visibilité');
  adv(900);
  const c = game.violation(p, 'sortie du plein écran');
  assert.strictEqual(b.counted, false);
  assert.strictEqual(c.counted, false);
  assert.match(b.record.action, /même sortie/);
  assert.strictEqual(p.warnings, 1);
  adv(2500); // la fenêtre se mesure depuis la première, elle ne glisse pas
  assert.strictEqual(game.violation(p, 'visibilité').counted, true);
});

test('hors manche en cours ou déjà disqualifié : journalisé mais ignoré', () => {
  const { game, p, adv } = setup();
  game.pauseRound();
  assert.strictEqual(game.violation(p, 'perte de focus').counted, false);
  game.resumeRound();
  game.endRound();
  const r = game.violation(p, 'perte de focus');
  assert.strictEqual(r.counted, false);
  assert.match(r.record.action, /manche non en cours/);
  assert.strictEqual(p.warnings, 0);
  assert.strictEqual(game.violation(p, 'inconnue').error, 'bad_reason');
  assert.strictEqual(game.violation(p, undefined).error, 'bad_reason');
  adv(1);
});

test('avant le départ de la manche, personne n\'est sanctionné', () => {
  const game = createGame({ now: () => 5 });
  const p = game.join({ pseudo: 'Awa', difficulty: 'expert' }).player;
  assert.strictEqual(game.violation(p, 'perte de focus').counted, false);
  assert.strictEqual(p.warnings, 0);
});

test('le 2e avertissement ne retire jamais plus de points que le joueur n\'en a', () => {
  let t = 9_000_000;
  const game = createGame({ now: () => t });
  game.startRound(3600);
  const p = game.join({ pseudo: 'Zero', difficulty: 'expert' }).player;
  game.violation(p, 'perte de focus');
  t += 4000;
  const v = game.violation(p, 'perte de focus');
  assert.strictEqual(v.penalty.points, 0);
  assert.strictEqual(p.points, 0);
  assert.match(v.record.action, /aucun point/);
});

test('réintégré : une sortie de plus le disqualifie de nouveau', () => {
  const { game, p, adv } = setup();
  for (let i = 0; i < 3; i++) { game.violation(p, 'perte de focus'); adv(4000); }
  assert.strictEqual(p.disqualified, true);
  game.reinstate(p.id);
  assert.strictEqual(p.disqualified, false);
  assert.strictEqual(p.warnings, MAX_WARNINGS - 1);
  assert.strictEqual(game.violation(p, 'visibilité').disqualified, true);
});

test('pardon : avertissements effacés et points rendus (ou pas)', () => {
  const { game, p, adv } = setup();
  game.violation(p, 'perte de focus'); adv(4000);
  game.violation(p, 'perte de focus');
  assert.strictEqual(p.points, 150);
  const r = game.clearWarnings(p.id, true);
  assert.strictEqual(r.restored, 50);
  assert.strictEqual(p.points, 200);
  assert.strictEqual(p.warnings, 0);
  assert.strictEqual(game.publicPlayer(p).status, 'en ligne');

  adv(4000);
  game.violation(p, 'perte de focus'); adv(4000);
  game.violation(p, 'perte de focus');
  assert.strictEqual(p.points, 150);
  assert.strictEqual(game.clearWarnings(p.id, false).restored, 0);
  assert.strictEqual(p.points, 150);
  assert.strictEqual(game.clearWarnings('zzz', true).error, 'unknown_player');
});

test('remise à zéro : avertissements et disqualifications effacés', () => {
  const { game, p, adv } = setup();
  for (let i = 0; i < 3; i++) { game.violation(p, 'perte de focus'); adv(4000); }
  game.resetScores();
  assert.strictEqual(p.warnings, 0);
  assert.strictEqual(p.disqualified, false);
});

test('avertissements, points retirés et journal survivent à un redémarrage', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-ac-'));
  const file = path.join(dir, 'haiku.db');
  let t = 3_000_000;
  const now = () => t;
  let store = openStore(file);
  let game = createGame({ now, store });
  game.startRound(3600);
  const a = game.join({ pseudo: 'Awa', difficulty: 'explorateur' }).player;
  const liste = game.requestChallenge(a, 'algo-1').data.data.liste;
  game.submit(a, { challengeId: 'algo-1', answer: sum(liste), mode: 'blocs' });
  t += 5000;
  game.violation(a, 'perte de focus');
  t += 20_000;
  assert.strictEqual(game.markReturn(a), 20_000);
  t += 4000;
  game.violation(a, 'visibilité');
  game.violation(a, 'sortie du plein écran'); // ignorée : même sortie
  const token = a.token;
  store.close();

  store = openStore(file);
  game = createGame({ now, store });
  const a2 = game.join({ token }).player;
  assert.strictEqual(a2.warnings, 2);
  assert.strictEqual(a2.points, 150);
  assert.strictEqual(a2.autoPenalty, 50);
  const log = store.recentViolations(10);
  assert.strictEqual(log.length, 3);
  assert.strictEqual(log[0].counted, false);
  assert.strictEqual(log[1].action, 'avertissement + 50 points retirés');
  assert.strictEqual(log[2].awaySec, 20);
  // Le pardon fonctionne aussi après redémarrage
  assert.strictEqual(game.clearWarnings(a2.id, true).restored, 50);
  assert.strictEqual(a2.points, 200);
  store.close();
  store = openStore(file);
  const again = createGame({ now, store }).getByToken(token);
  assert.strictEqual(again.warnings, 0);
  assert.strictEqual(again.autoPenalty, 0);
  assert.strictEqual(again.points, 200);
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('migration : une base créée avant l\'anti-triche s\'ouvre et garde ses joueurs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-mig-'));
  const file = path.join(dir, 'old.db');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE players (id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, pseudo TEXT NOT NULL,
    difficulty TEXT NOT NULL, seed INTEGER NOT NULL, step INTEGER NOT NULL DEFAULT 0, points INTEGER NOT NULL DEFAULT 0,
    disqualified INTEGER NOT NULL DEFAULT 0, joined_at INTEGER NOT NULL);
    INSERT INTO players VALUES ('a1', 'tok', 'Ancien', 'expert', 42, 1, 350, 0, 1);`);
  old.close();
  const store = openStore(file);
  const [p] = store.loadPlayers();
  assert.strictEqual(p.pseudo, 'Ancien');
  assert.strictEqual(p.points, 350);
  assert.strictEqual(p.warnings, 0);
  const game = createGame({ now: () => 1, store });
  assert.strictEqual(game.size(), 1);
  store.close();
  openStore(file).close(); // une seconde ouverture ne refait pas la migration
  fs.rmSync(dir, { recursive: true, force: true });
});
