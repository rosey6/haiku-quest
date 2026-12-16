'use strict';

// Pour chaque épreuve SQL : la requête de référence, exécutée sur un vrai SQLite, doit donner exactement
// la réponse que le serveur a calculée lui-même en JavaScript. Cela prouve que l'énoncé, les données
// et la réponse sont cohérents.

const test = require('node:test');
const assert = require('node:assert');
const { DatabaseSync } = require('node:sqlite');
const { STEPS } = require('../src/challenges');
const { mulberry32, deriveSeed } = require('../src/challenges/util');

const DIFFICULTIES = ['découverte', 'explorateur', 'expert'];
const SQL_TYPES = new Set(['INTEGER', 'TEXT', 'REAL']);

function load(data) {
  const db = new DatabaseSync(':memory:');
  for (const t of data.tables) {
    assert.match(t.name, /^[a-z_][a-z0-9_]*$/, `nom de table invalide : ${t.name}`);
    for (const c of t.columns) {
      assert.match(c.name, /^[a-z_][a-z0-9_]*$/, `nom de colonne invalide : ${c.name}`);
      assert.ok(SQL_TYPES.has(c.type), `type invalide : ${c.type}`);
    }
    db.exec(`CREATE TABLE ${t.name} (${t.columns.map((c) => `${c.name} ${c.type}`).join(', ')})`);
    const ins = db.prepare(`INSERT INTO ${t.name} VALUES (${t.columns.map(() => '?').join(', ')})`);
    for (const r of t.rows) ins.run(...r);
  }
  return db;
}

for (const ch of STEPS.filter((c) => c.type === 'sql')) {
  test(`${ch.id} : exporte referenceSql`, () => assert.strictEqual(typeof ch.referenceSql, 'function'));

  for (const difficulty of DIFFICULTIES) {
    test(`${ch.id} (${difficulty}) : la requête de référence donne la réponse du serveur`, () => {
      const r = mulberry32(777);
      for (let i = 0; i < 30; i++) {
        const seed = deriveSeed(Math.floor(r() * 4294967296), ch.id);
        const built = ch.build(seed, difficulty);
        const total = built.data.tables.reduce((n, t) => n + t.rows.length, 0);
        assert.ok(total <= 200, `trop de lignes : ${total}`);
        assert.ok(Array.isArray(built.answer) && built.answer.length >= 1 && built.answer.length <= 50, 'la réponse doit avoir 1 à 50 lignes');
        assert.ok(Array.isArray(built.data.columns) && typeof built.data.ordered === 'boolean', 'data.columns et data.ordered requis');
        const db = load(built.data);
        const stmt = db.prepare(ch.referenceSql(built.data, difficulty));
        stmt.setReturnArrays(true);
        const rows = stmt.all().map((row) => Array.from(row));
        assert.strictEqual(rows[0] && rows[0].length, built.data.columns.length, 'nombre de colonnes différent de data.columns');
        assert.strictEqual(ch.check(rows, built.answer, difficulty), true, `le résultat SQL diffère de la réponse (graine ${seed})`);
        db.close();
      }
    });

    test(`${ch.id} (${difficulty}) : un résultat presque juste est refusé`, () => {
      const built = ch.build(deriveSeed(42, ch.id), difficulty);
      const wrongRows = built.answer.map((row) => row.slice());
      const idx = wrongRows[0].findIndex((v) => typeof v === 'number');
      if (idx >= 0) wrongRows[0][idx] += 1; else wrongRows[0][0] = String(wrongRows[0][0]) + 'x';
      assert.strictEqual(ch.check(wrongRows, built.answer, difficulty), false, 'une valeur modifiée doit être refusée');
      if (built.answer.length > 1) assert.strictEqual(ch.check(built.answer.slice(1), built.answer, difficulty), false, 'une ligne manquante doit être refusée');
      assert.strictEqual(ch.check([...built.answer, built.answer[0]], built.answer, difficulty), false, 'une ligne en trop doit être refusée');
    });
  }
}
