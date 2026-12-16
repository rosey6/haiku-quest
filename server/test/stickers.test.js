'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createGame } = require('../src/game');
const { openStore } = require('../src/store');
const { PERSOS } = require('../src/stickers');

const inscrire = (game, n) => game.join({ pseudo: `joueur ${n}`, difficulty: 'découverte' }).player;

test('20 joueurs reçoivent 20 stickers différents', () => {
  const game = createGame();
  const persos = Array.from({ length: 20 }, (_, i) => inscrire(game, i).sticker.perso);
  assert.equal(new Set(persos).size, 20);
  assert.ok(persos.every((p) => p >= 0 && p < PERSOS));
});

test('changer de sticker : un autre personnage libre, et seulement avant le départ', () => {
  let t = 1_000_000;
  const game = createGame({ now: () => t });
  const autres = Array.from({ length: 19 }, (_, i) => inscrire(game, i));
  const moi = inscrire(game, 99);
  for (let k = 0; k < 30; k += 1) {
    t += 1000;
    const avant = moi.sticker.perso;
    const r = game.changeSticker(moi);
    assert.ok(!r.error);
    assert.notEqual(r.sticker.perso, avant);
    assert.ok(!autres.some((a) => a.sticker.perso === r.sticker.perso));
  }
  assert.equal(game.changeSticker(moi).error, 'too_fast');
  t += 1000;
  game.startRound(600);
  assert.equal(game.changeSticker(moi).error, 'too_late');
});

test('le sticker survit à un redémarrage, et une ancienne base en reçoit un', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-'));
  const file = path.join(dir, 'h.db');
  const store = openStore(file);
  const p = inscrire(createGame({ store }), 1);
  const relu = createGame({ store }).getByToken(p.token);
  assert.deepEqual(relu.sticker, p.sticker);

  store.savePlayer({ ...p, sticker: null });
  const ancien = createGame({ store }).getByToken(p.token);
  assert.ok(Number.isInteger(ancien.sticker.perso));
  assert.deepEqual(createGame({ store }).getByToken(p.token).sticker, ancien.sticker);
});

test('le navigateur dessine autant de personnages que le serveur en attribue', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'jeu', 'stickers.js'), 'utf8');
  const AVATAR = new Function(`${source}; return AVATAR;`)();
  assert.equal(AVATAR.total, PERSOS);
});
