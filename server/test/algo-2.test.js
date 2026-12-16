'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const challenge = require('../src/challenges/algo-2');

function nombreDElementsAvecJumeau(liste) {
  let total = 0;
  for (let i = 0; i < liste.length; i++) {
    if (liste.some((valeur, j) => i !== j && valeur === liste[i])) total++;
  }
  return total;
}

function deuxiemePlusGrandDistinct(liste) {
  return [...new Set(liste)].sort((a, b) => b - a)[1];
}

test('La tour expose ses métadonnées et ses trois modes', () => {
  assert.equal(challenge.id, 'algo-2');
  assert.equal(challenge.type, 'algo');
  assert.equal(challenge.title, 'La tour');
  assert.deepEqual(challenge.modes, ['blocs', 'javascript', 'python']);
  assert.ok(Number.isInteger(challenge.maxSeconds));
  assert.ok(challenge.maxSeconds >= 60 && challenge.maxSeconds <= 3600);
});

test('build est déterministe et les graines changent les données', () => {
  for (const difficulty of ['découverte', 'explorateur', 'expert']) {
    const first = challenge.build(48321, difficulty);
    assert.deepEqual(challenge.build(48321, difficulty), first);
    assert.notDeepEqual(challenge.build(48322, difficulty).data, first.data);
    assert.doesNotThrow(() => JSON.parse(JSON.stringify(first.data)));
  }
});

test('découverte demande le maximum d’une liste courte', () => {
  for (let seed = 0; seed < 30; seed++) {
    const built = challenge.build(seed, 'découverte');
    assert.ok(built.data.liste.length >= 8 && built.data.liste.length <= 12);
    assert.equal(built.answer, Math.max(...built.data.liste));
    assert.equal(challenge.solve(built.data, 'découverte'), built.answer);
  }
});

test('explorateur compte chaque élément qui possède un autre élément jumeau', () => {
  for (let seed = 0; seed < 30; seed++) {
    const built = challenge.build(seed, 'explorateur');
    assert.equal(built.answer, nombreDElementsAvecJumeau(built.data.liste));
    assert.equal(challenge.solve(built.data, 'explorateur'), built.answer);
    assert.ok(built.answer > 0, 'il doit toujours y avoir au moins un doublon');
    assert.ok(built.answer < built.data.liste.length, 'il doit toujours rester un élément sans jumeau');
  }
});

test('expert utilise une liste de 2 000 à 3 000 nombres et ignore les doublons du maximum', () => {
  for (let seed = 0; seed < 12; seed++) {
    const built = challenge.build(seed, 'expert');
    assert.ok(built.data.liste.length >= 2000 && built.data.liste.length <= 3000);
    assert.equal(built.answer, deuxiemePlusGrandDistinct(built.data.liste));
    assert.equal(challenge.solve(built.data, 'expert'), built.answer);
    assert.ok(Number.isInteger(built.answer));
  }
  assert.equal(challenge.solve({ liste: [7, 12, 12, 4, 9, 9] }, 'expert'), 9);
});

test('check accepte un entier ou une chaîne entière, et refuse les entrées invalides', () => {
  const answer = challenge.build(100, 'expert').answer;
  assert.equal(challenge.check(answer, answer), true);
  assert.equal(challenge.check(String(answer), answer), true);
  for (const bad of [undefined, null, '', ' ', {}, [], NaN, Infinity, true, '12xyz', '1'.repeat(100)]) {
    assert.equal(challenge.check(bad, answer), false);
  }
  assert.equal(challenge.check(answer + 1, answer), false);
});

test('les trois difficultés ont des énoncés, des données et des indices distincts', () => {
  const builds = ['découverte', 'explorateur', 'expert'].map((difficulty) => challenge.build(9876, difficulty));
  assert.equal(new Set(builds.map((built) => built.statement)).size, 3);
  assert.equal(new Set(builds.map((built) => JSON.stringify(built.data))).size, 3);
  for (let i = 0; i < builds.length; i++) {
    const hints = challenge.hints(['découverte', 'explorateur', 'expert'][i], builds[i]);
    assert.equal(hints.length, 3);
    assert.equal(new Set(hints).size, 3);
    assert.ok(hints.every((hint) => typeof hint === 'string' && hint.trim().length >= 15));
  }
});

