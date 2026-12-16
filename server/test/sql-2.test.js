'use strict';

const test = require('node:test');
const assert = require('node:assert');
const challenge = require('../src/challenges/sql-2');

const DIFFICULTIES = ['découverte', 'explorateur', 'expert'];

function table(data, name) {
  return data.tables.find((item) => item.name === name);
}

function records(data, name) {
  const source = table(data, name);
  return source.rows.map((row) => Object.fromEntries(source.columns.map((column, i) => [column.name, row[i]])));
}

test('sql-2 expose les métadonnées SQL et des lignes bornées avec une clé id', () => {
  assert.strictEqual(challenge.id, 'sql-2');
  assert.strictEqual(challenge.type, 'sql');
  assert.strictEqual(challenge.title, 'Les archives du tunnel');
  assert.deepStrictEqual(challenge.modes, ['sql']);
  for (const difficulty of DIFFICULTIES) {
    const built = challenge.build(8123, difficulty);
    assert.ok(built.statement.length >= 20);
    assert.strictEqual(built.data.ordered, true);
    assert.ok(built.data.tables.reduce((sum, item) => sum + item.rows.length, 0) <= 200);
    for (const item of built.data.tables) {
      const idColumn = item.columns.findIndex((column) => column.name === 'id' && column.type === 'INTEGER');
      assert.notStrictEqual(idColumn, -1);
      assert.ok(item.rows.every((row) => Number.isInteger(row[idColumn])));
    }
  }
});

test('découverte sélectionne les galeries du niveau annoncé et départage les longueurs égales', () => {
  const built = challenge.build(6231, 'découverte');
  const galleries = records(built.data, 'galeries');
  const targetLevel = galleries[0].niveau;
  const expected = galleries.filter((gallery) => gallery.niveau === targetLevel)
    .sort((a, b) => b.longueur - a.longueur || (a.nom < b.nom ? -1 : a.nom > b.nom ? 1 : 0));
  assert.strictEqual(expected.length, 3);
  assert.ok(expected.every((gallery) => gallery.longueur === expected[0].longueur));
  assert.deepStrictEqual(built.answer, expected.map((gallery) => [gallery.nom, gallery.niveau, gallery.longueur]));
  assert.match(built.statement, new RegExp(`niveau = ${targetLevel}`));
  assert.match(built.statement, /longueur décroissante[\s\S]*nom alphabétique croissant/);
  assert.match(challenge.referenceSql(built.data, 'découverte'), /WHERE niveau = \d+ ORDER BY longueur DESC, nom ASC/);
});

test('explorateur joint trois tables, additionne les relevés stables et départage les égalités', () => {
  const built = challenge.build(29187, 'explorateur');
  const reports = records(built.data, 'releves');
  const galleries = new Set(records(built.data, 'galeries').map((gallery) => gallery.id));
  assert.ok(reports.some((report) => report.etat !== 'stable'));
  assert.ok(reports.every((report) => galleries.has(report.galerie_id)));
  assert.deepStrictEqual(built.answer.map((row) => row[1]), [built.answer[0][1], built.answer[0][1], built.answer[2][1], built.answer[2][1]]);
  assert.ok(built.answer[0][1] > built.answer[2][1]);
  assert.ok(built.answer[0][0] < built.answer[1][0]);
  assert.ok(built.answer[2][0] < built.answer[3][0]);
  assert.match(challenge.referenceSql(built.data, 'explorateur'), /SUM\(r\.metres\)[\s\S]*JOIN releves[\s\S]*JOIN galeries[\s\S]*GROUP BY e\.id, e\.nom/);
});

test('expert conserve les galeries sans relevé et ignore les valeurs NULL', () => {
  const built = challenge.build(18429, 'expert');
  const galleries = records(built.data, 'galeries');
  const reports = records(built.data, 'releves');
  assert.ok(reports.some((report) => report.galerie_id === null));
  assert.ok(reports.some((report) => report.etat === null));
  const noReportGallery = galleries.find((gallery) => !reports.some((report) => report.galerie_id === gallery.id));
  assert.ok(noReportGallery);
  assert.ok(built.answer.some((row) => row[0] === noReportGallery.nom));
  const unstableIds = new Set(reports.filter((report) => report.etat === 'instable' && report.galerie_id !== null).map((report) => report.galerie_id));
  assert.ok(built.answer.every((row) => {
    const gallery = galleries.find((item) => item.nom === row[0]);
    return !unstableIds.has(gallery.id);
  }));
  assert.match(challenge.referenceSql(built.data, 'expert'), /LEFT JOIN releves[\s\S]*ON r\.galerie_id = g\.id AND r\.etat = 'instable'[\s\S]*WHERE r\.id IS NULL/);
  assert.match(built.statement, /galerie_id NULL[\s\S]*etat NULL/);
});

test('solve recalcule la réponse depuis data et check accepte les cellules valides', () => {
  for (const difficulty of DIFFICULTIES) {
    const built = challenge.build(745, difficulty);
    assert.deepStrictEqual(challenge.solve(JSON.parse(JSON.stringify(built.data)), difficulty), built.answer);
    assert.strictEqual(challenge.check(built.answer, built.answer, difficulty), true);
    const padded = built.answer.map((row) => row.map((value) => typeof value === 'string' ? ` ${value} ` : value));
    assert.strictEqual(challenge.check(padded, built.answer, difficulty), true);
    const numericIndex = built.answer[0].findIndex((value) => typeof value === 'number');
    const close = built.answer.map((row) => row.slice());
    close[0][numericIndex] += 5e-10;
    assert.strictEqual(challenge.check(close, built.answer, difficulty), true);
    close[0][numericIndex] += 1e-4;
    assert.strictEqual(challenge.check(close, built.answer, difficulty), false);
  }
});

test('check refuse les types, dimensions, tailles et tris incorrects', () => {
  const built = challenge.build(8392, 'expert');
  for (const bad of [undefined, null, '', {}, [], [[]], [[true]], [[{}]], [[NaN]], [[Infinity]], 'SELECT *']) {
    assert.strictEqual(challenge.check(bad, built.answer), false);
  }
  assert.strictEqual(challenge.check(Array.from({ length: 1001 }, () => built.answer[0]), built.answer), false);
  const wrongWidth = built.answer.map((row) => row.slice());
  wrongWidth[0].pop();
  assert.strictEqual(challenge.check(wrongWidth, built.answer), false);
  const huge = built.answer.map((row) => row.slice());
  huge[0][0] = 'g'.repeat(10001);
  assert.strictEqual(challenge.check(huge, built.answer), false);
  const tooWide = [Array.from({ length: 21 }, () => 0)];
  assert.strictEqual(challenge.check(tooWide, tooWide), false);
  assert.strictEqual(challenge.check([[null]], [[null]]), true);
  assert.strictEqual(challenge.check([[null]], [[0]]), false);
  assert.strictEqual(challenge.check(built.answer.slice().reverse(), built.answer), false);
});

test('les graines produisent des tunnels différents et trois indices adaptés', () => {
  for (const difficulty of DIFFICULTIES) {
    const signatures = new Set(Array.from({ length: 30 }, (_, seed) => JSON.stringify(challenge.build(seed * 104729 + 73, difficulty).data)));
    assert.ok(signatures.size >= 25);
    const built = challenge.build(606, difficulty);
    const hints = challenge.hints(difficulty, built);
    assert.strictEqual(hints.length, 3);
    assert.strictEqual(new Set(hints).size, 3);
    assert.ok(hints.every((hint) => hint.length >= 15));
  }
});
