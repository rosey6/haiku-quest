'use strict';

const test = require('node:test');
const assert = require('node:assert');
const challenge = require('../src/challenges/sql-1');

const DIFFICULTIES = ['découverte', 'explorateur', 'expert'];

function table(data, name) {
  return data.tables.find((item) => item.name === name);
}

function objects(data, name) {
  const source = table(data, name);
  return source.rows.map((row) => Object.fromEntries(source.columns.map((column, i) => [column.name, row[i]])));
}

test('sql-1 expose le format SQL attendu et des tables à clés entières', () => {
  assert.strictEqual(challenge.id, 'sql-1');
  assert.strictEqual(challenge.type, 'sql');
  assert.deepStrictEqual(challenge.modes, ['sql']);
  for (const difficulty of DIFFICULTIES) {
    const built = challenge.build(7341, difficulty);
    assert.ok(built.statement.length >= 20);
    assert.ok(Array.isArray(built.data.columns));
    assert.strictEqual(built.data.ordered, true);
    assert.ok(built.data.tables.reduce((sum, item) => sum + item.rows.length, 0) <= 200);
    for (const item of built.data.tables) {
      const idIndex = item.columns.findIndex((column) => column.name === 'id' && column.type === 'INTEGER');
      assert.notStrictEqual(idIndex, -1);
      assert.ok(item.rows.every((row) => Number.isInteger(row[idIndex])));
    }
  }
});

test('les trois difficultés ont leurs tables et énoncés propres', () => {
  const built = DIFFICULTIES.map((difficulty) => challenge.build(7341, difficulty));
  assert.strictEqual(new Set(built.map((item) => item.statement)).size, 3);
  assert.strictEqual(new Set(built.map((item) => JSON.stringify(item.data))).size, 3);
  assert.deepStrictEqual(built.map((item) => item.data.columns), [
    ['prenom', 'nom', 'metier', 'maison'],
    ['quartier', 'nombre_habitants'],
    ['prenom', 'nom', 'metier', 'quartier'],
  ]);
});

test('découverte filtre un quartier non ambigu et trie les habitants par identifiant', () => {
  const built = challenge.build(90812, 'découverte');
  const residents = objects(built.data, 'habitants');
  const target = residents[0].quartier;
  const expected = residents.filter((person) => person.quartier === target).sort((a, b) => a.id - b.id);
  assert.strictEqual(expected.length, 3);
  assert.deepStrictEqual(built.answer, expected.map((person) => [person.prenom, person.nom, person.metier, person.maison]));
  assert.match(built.statement, new RegExp(`quartier = '${target}'`));
  assert.match(challenge.referenceSql(built.data, 'découverte'), /WHERE quartier = '[^']+' ORDER BY id ASC/);
});

test('explorateur joint les objets, compte les habitants distincts et départage les égalités', () => {
  const built = challenge.build(44109, 'explorateur');
  const sealed = objects(built.data, 'objets').filter((item) => item.etat === 'scelle');
  const distinctOwners = new Set(sealed.map((item) => item.habitant_id));
  assert.ok(sealed.length > distinctOwners.size, 'des habitants ont plusieurs objets scellés');
  assert.deepStrictEqual(built.answer.map((row) => row[1]), [3, 3, 2, 2, 1, 1]);
  for (let i = 0; i < built.answer.length; i += 2) assert.ok(built.answer[i][0] < built.answer[i + 1][0]);
  assert.match(challenge.referenceSql(built.data, 'explorateur'), /COUNT\(DISTINCT h\.id\)[\s\S]*JOIN objets[\s\S]*GROUP BY h\.quartier[\s\S]*h\.quartier ASC/);
});

test('expert contient des NULL et ne compte que les objets affectés à un habitant', () => {
  const built = challenge.build(99181, 'expert');
  const residents = objects(built.data, 'habitants');
  const inventory = objects(built.data, 'objets');
  const unassignedRows = inventory.filter((item) => item.habitant_id === null);
  assert.ok(unassignedRows.length >= 1);
  assert.ok(unassignedRows.some((item) => item.etat === null));
  const owners = new Set(inventory.filter((item) => item.habitant_id !== null).map((item) => item.habitant_id));
  const expected = residents.filter((person) => !owners.has(person.id)).sort((a, b) => a.id - b.id);
  assert.strictEqual(expected.length, 4);
  assert.deepStrictEqual(built.answer, expected.map((person) => [person.prenom, person.nom, person.metier, person.quartier]));
  assert.match(challenge.referenceSql(built.data, 'expert'), /NOT EXISTS \(SELECT 1 FROM objets/);
  assert.match(built.statement, /habitant_id vaut NULL/);
});

test('check accepte le résultat exact, les espaces autour du texte et un petit écart numérique', () => {
  for (const difficulty of DIFFICULTIES) {
    const built = challenge.build(732, difficulty);
    assert.strictEqual(challenge.check(built.answer, built.answer, difficulty), true);
    const padded = built.answer.map((row) => row.map((value) => typeof value === 'string' ? ` ${value} ` : value));
    assert.strictEqual(challenge.check(padded, built.answer, difficulty), true);
    const near = built.answer.map((row) => row.slice());
    const numericIndex = near[0].findIndex((value) => typeof value === 'number');
    if (numericIndex >= 0) {
      near[0][numericIndex] += 5e-10;
      assert.strictEqual(challenge.check(near, built.answer, difficulty), true);
      near[0][numericIndex] += 1e-4;
      assert.strictEqual(challenge.check(near, built.answer, difficulty), false);
    }
  }
});

test('check refuse les résultats mal formés, trop grands et dans le mauvais ordre', () => {
  const built = challenge.build(1034, 'expert');
  for (const bad of [undefined, null, '', {}, [], [[]], [[true]], [[{}]], [[NaN]], [[Infinity]], [[null]], 'SELECT 1']) {
    assert.strictEqual(challenge.check(bad, built.answer), false);
  }
  assert.strictEqual(challenge.check(Array.from({ length: 1001 }, () => built.answer[0]), built.answer), false);
  const wrongWidth = built.answer.map((row) => row.slice());
  wrongWidth[0].push('extra');
  assert.strictEqual(challenge.check(wrongWidth, built.answer), false);
  const huge = built.answer.map((row) => row.slice());
  huge[0][0] = 'x'.repeat(10001);
  assert.strictEqual(challenge.check(huge, built.answer), false);
  const tooWide = [Array.from({ length: 21 }, () => 0)];
  assert.strictEqual(challenge.check(tooWide, tooWide), false);
  assert.strictEqual(challenge.check([[null]], [[null]]), true);
  assert.strictEqual(challenge.check([[null]], [[0]]), false);
  assert.strictEqual(challenge.check(built.answer.slice().reverse(), built.answer), false);
});

test('les jeux de données changent selon les graines et les indices restent distincts', () => {
  for (const difficulty of DIFFICULTIES) {
    const signatures = new Set(Array.from({ length: 30 }, (_, seed) => JSON.stringify(challenge.build(seed * 7919 + 21, difficulty).data)));
    assert.ok(signatures.size >= 25);
    const built = challenge.build(555, difficulty);
    const hints = challenge.hints(difficulty, built);
    assert.strictEqual(hints.length, 3);
    assert.strictEqual(new Set(hints).size, 3);
    assert.ok(hints.every((hint) => hint.length >= 15));
  }
});
