'use strict';

// Tests de conformité : chaque épreuve enregistrée doit les passer, pour les 3 difficultés.
// Ils vérifient surtout que l'épreuve est résoluble, déterministe, unique par joueur, qu'elle ne
// révèle jamais la réponse et que le serveur refuse les réponses absurdes.

const test = require('node:test');
const assert = require('node:assert');
const { STEPS, MODES } = require('../src/challenges');
const { mulberry32, deriveSeed } = require('../src/challenges/util');

const DIFFICULTIES = ['découverte', 'explorateur', 'expert'];
const FORBIDDEN_KEYS = /^(answer|reponse|réponse|solution|expected|attendu|corrige|corrigé)$/i;

function seeds(n, challengeId) {
  const r = mulberry32(12345);
  return Array.from({ length: n }, () => deriveSeed(Math.floor(r() * 4294967296), challengeId));
}

function keysDeep(value, out = []) {
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) { out.push(k); keysDeep(v, out); }
  }
  return out;
}

for (const ch of STEPS) {
  for (const difficulty of DIFFICULTIES) {
    const label = `${ch.id} (${difficulty})`;

    test(`${label} : déterministe, sérialisable, rapide`, () => {
      for (const seed of seeds(25, ch.id)) {
        const t0 = process.hrtime.bigint();
        const a = ch.build(seed, difficulty);
        const ms = Number(process.hrtime.bigint() - t0) / 1e6;
        const b = ch.build(seed, difficulty);
        assert.deepStrictEqual(a, b, 'deux appels avec la même graine doivent donner le même résultat');
        assert.ok(ms < 100, `build trop lent : ${ms} ms`);
        assert.strictEqual(typeof a.statement, 'string');
        assert.ok(a.statement.length >= 20, 'énoncé trop court');
        assert.ok(a.data && typeof a.data === 'object', 'data doit être un objet');
        assert.notStrictEqual(a.answer, undefined, 'answer manquante');
        const json = JSON.stringify(a.data);
        assert.deepStrictEqual(JSON.parse(json), a.data, 'data doit être du JSON pur (pas de fonction, undefined, NaN...)');
        assert.ok(json.length < 200_000, `data trop volumineuse : ${json.length} octets`);
      }
    });

    test(`${label} : résoluble à partir de data seul`, () => {
      for (const seed of seeds(25, ch.id)) {
        const built = ch.build(seed, difficulty);
        // solve() reçoit aussi les indices : un joueur peut les acheter, et certaines clés ne se trouvent que dans un indice.
        const solved = ch.solve(JSON.parse(JSON.stringify(built.data)), difficulty, ch.hints(difficulty, built));
        assert.strictEqual(ch.check(solved, built.answer, difficulty), true, `solve() n'est pas accepté par check() (graine ${seed})`);
      }
    });

    test(`${label} : ne révèle pas la réponse`, () => {
      for (const seed of seeds(25, ch.id)) {
        const built = ch.build(seed, difficulty);
        const bad = keysDeep(built.data).filter((k) => FORBIDDEN_KEYS.test(k));
        assert.deepStrictEqual(bad, [], `data contient des clés suspectes : ${bad}`);
        const json = JSON.stringify(built.data).toLowerCase();
        const ans = typeof built.answer === 'string' ? built.answer.toLowerCase() : null;
        // Les épreuves web (clientVerified) sont vérifiées par le navigateur : le code y est révélé par les tests.
        if (ans && ans.length >= 4 && !ch.clientVerified) assert.ok(!json.includes(ans), 'la réponse apparaît en clair dans data');
        const stmt = built.statement.toLowerCase();
        if (ans && ans.length >= 4) assert.ok(!stmt.includes(ans), 'la réponse apparaît en clair dans l\'énoncé');
      }
    });

    test(`${label} : refuse les réponses absurdes`, () => {
      const built = ch.build(seeds(1, ch.id)[0], difficulty);
      for (const bad of [undefined, null, '', ' ', {}, [], [[]], NaN, Infinity, -1e300, 'zzzz', true, { rows: [] }, 'DROP TABLE']) {
        assert.strictEqual(ch.check(bad, built.answer, difficulty), false, `a accepté ${JSON.stringify(bad)}`);
      }
      if (typeof built.answer === 'number') {
        assert.strictEqual(ch.check(built.answer + 1, built.answer, difficulty), false);
        assert.strictEqual(ch.check(built.answer - 1, built.answer, difficulty), false);
      }
    });

    test(`${label} : trois indices utiles qui ne donnent pas la réponse`, () => {
      for (const seed of seeds(10, ch.id)) {
        const built = ch.build(seed, difficulty);
        const h = ch.hints(difficulty, built);
        assert.ok(Array.isArray(h) && h.length === 3, 'hints() doit renvoyer exactement 3 indices');
        for (const t of h) assert.ok(typeof t === 'string' && t.trim().length >= 15, 'indice trop court ou vide');
        assert.strictEqual(new Set(h).size, 3, 'les trois indices doivent être différents');
        const ans = String(typeof built.answer === 'object' ? JSON.stringify(built.answer) : built.answer);
        if (ans.length >= 4) for (const t of h) assert.ok(!t.includes(ans), 'un indice contient la réponse exacte');
      }
    });
  }

  test(`${ch.id} : données différentes d'un joueur à l'autre`, () => {
    for (const difficulty of DIFFICULTIES) {
      const sig = new Set(seeds(30, ch.id).map((s) => JSON.stringify(ch.build(s, difficulty).data)));
      assert.ok(sig.size >= 25, `${difficulty} : seulement ${sig.size} jeux de données distincts sur 30 joueurs`);
    }
  });

  test(`${ch.id} : la difficulté change vraiment l'épreuve`, () => {
    const seed = seeds(1, ch.id)[0];
    const sigs = DIFFICULTIES.map((d) => { const b = ch.build(seed, d); return JSON.stringify([b.statement, b.data]); });
    assert.strictEqual(new Set(sigs).size, 3, 'les trois difficultés doivent produire des épreuves différentes');
  });

  test(`${ch.id} : métadonnées`, () => {
    assert.ok(ch.modes.every((m) => MODES.includes(m)));
    assert.ok(Number.isInteger(ch.maxSeconds));
  });
}
