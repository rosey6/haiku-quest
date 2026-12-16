'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const challenge = require('../src/challenges/crypto-1');

const SEED = 481516;

function rotate(text, shift) {
  return Array.from(text, (char) => {
    const code = char.charCodeAt(0);
    const base = code >= 65 && code <= 90 ? 65 : code >= 97 && code <= 122 ? 97 : 0;
    return base ? String.fromCharCode(base + ((code - base + shift + 26) % 26)) : char;
  }).join('');
}

function independentVigenere(text, key, direction) {
  let offset = 0;
  return Array.from(text, (char) => {
    const code = char.charCodeAt(0);
    const base = code >= 65 && code <= 90 ? 65 : code >= 97 && code <= 122 ? 97 : 0;
    if (!base) return char;
    const shift = key.charCodeAt(offset % key.length) - 65;
    offset += 1;
    return String.fromCharCode(base + ((code - base + direction * shift + 26) % 26));
  }).join('');
}

function expertKey(built) {
  const hint = challenge.hints('expert', built)[1];
  const match = hint.match(/« ([A-Z]+) »/);
  assert.ok(match, 'le deuxième indice doit révéler la clé Vigenère');
  return match[1];
}

test('crypto-1 expose les métadonnées et les modes prévus', () => {
  assert.equal(challenge.id, 'crypto-1');
  assert.equal(challenge.type, 'crypto');
  assert.equal(challenge.title, 'Un message gravé sur un mur');
  assert.deepEqual(challenge.modes, ['texte', 'javascript', 'python']);
});

test('les textes affichés sont accentués et sans formulations françaises fautives', () => {
  const samples = ['découverte', 'explorateur', 'expert'].map((difficulty, index) => {
    const built = challenge.build(SEED + 10 + index, difficulty);
    return {
      statement: built.statement,
      method: built.data.method,
      note: built.data.note,
      hints: challenge.hints(difficulty, built),
    };
  });
  const fields = {
    statement: samples.map((sample) => sample.statement),
    method: samples.map((sample) => sample.method),
    note: samples.map((sample) => sample.note),
    hints: samples.flatMap((sample) => sample.hints),
  };
  const accent = /[àâäæçéèêëîïôöœùûüÿÀÂÄÆÇÉÈÊËÎÏÔÖŒÙÛÜŸ]/;
  const forbidden = /\b(?:cle|decalage|hexadecimal)\b|\bl\s+alphabet\b/i;

  for (const [field, texts] of Object.entries(fields)) {
    for (const text of texts) assert.doesNotMatch(text, forbidden, `${field}: ${text}`);
    assert.match(texts.join('\n'), accent, `${field} doit contenir au moins un caractère accentué`);
  }
  for (const sample of samples) {
    for (const text of [sample.statement, sample.note, ...sample.hints]) {
      assert.match(text, accent, `le texte affiché doit être accentué : ${text}`);
    }
  }
});

test('découverte chiffre et déchiffre César avec un programme indépendant', () => {
  const built = challenge.build(SEED, 'découverte');
  const match = built.data.note.match(/avance de (\d{1,2}) rangs/);
  assert.ok(match);
  const shift = Number(match[1]);
  assert.ok(shift >= 1 && shift <= 25);
  assert.equal(rotate(built.answer, shift), built.data.ciphertext);
  assert.equal(rotate(built.data.ciphertext, -shift), built.answer);
  assert.equal(challenge.solve(built.data, 'découverte', challenge.hints('découverte', built)), built.answer);
});

test('explorateur chiffre et déchiffre le message en Base64 indépendamment', () => {
  const built = challenge.build(SEED + 1, 'explorateur');
  const encoded = Buffer.from(built.answer, 'utf8').toString('base64');
  assert.equal(built.data.method, 'Base64');
  assert.equal(encoded, built.data.ciphertext);
  assert.equal(Buffer.from(built.data.ciphertext, 'base64').toString('utf8'), built.answer);
});

test('expert chiffre et déchiffre Vigenère, avec la clé uniquement au deuxième indice', () => {
  const built = challenge.build(SEED + 2, 'expert');
  const hints = challenge.hints('expert', built);
  const key = expertKey(built);
  assert.equal(independentVigenere(built.answer, key, 1), built.data.ciphertext);
  assert.equal(independentVigenere(built.data.ciphertext, key, -1), built.answer);
  assert.equal('keySeal' in built.data, false);
  assert.equal(hints[0].includes(key), false);
  assert.equal(hints[2].includes(key), false);
  assert.equal(built.data.note.includes(key), false);
  assert.equal(challenge.solve(built.data, 'expert'), null, 'sans indice, solve ne doit pas retrouver la clé');
  assert.equal(challenge.solve(built.data, 'expert', hints), built.answer);
});

test('check ignore accents, casse et espaces répétés', () => {
  const answer = challenge.build(SEED + 3, 'découverte').answer;
  const accentMap = { a: 'à', e: 'é', i: 'î', o: 'ô', u: 'ù' };
  const submitted = answer.replace(/[aeiou]/gi, (letter) => accentMap[letter.toLowerCase()] || letter)
    .toUpperCase().replace(/\s+/g, '   ');
  assert.equal(challenge.check(submitted, answer), true);
  assert.equal(challenge.check(`${answer} encore`, answer), false);
});

test('les décalages et les textes générés restent dans leurs bornes', () => {
  for (let seed = 0; seed < 40; seed += 1) {
    const built = challenge.build(seed, 'découverte');
    const shift = Number(built.data.note.match(/avance de (\d{1,2}) rangs/)[1]);
    assert.ok(shift >= 1 && shift <= 25);
    assert.ok(built.answer.length >= 25 && built.answer.length <= 256);
    assert.ok(/^[\x00-\x7F]+$/.test(built.answer));
  }
});

test('une clé Vigenère n’est pas présente en clair dans data', () => {
  for (let seed = 0; seed < 20; seed += 1) {
    const built = challenge.build(seed, 'expert');
    const key = expertKey(built);
    for (const keyForm of [key.toUpperCase(), key.toLowerCase()]) {
      assert.equal(JSON.stringify(built.data).includes(keyForm), false, 'la clé ne doit pas apparaître dans data');
      assert.equal(built.statement.includes(keyForm), false, 'la clé ne doit pas apparaître dans statement');
    }
  }
});

test('check et solve rejettent les formats incorrects et les réponses hors limites', () => {
  const built = challenge.build(SEED + 4, 'explorateur');
  for (const bad of [undefined, null, '', ' ', {}, [], NaN, Infinity, true, '%%%', `${built.answer}!`, 'x'.repeat(513)]) {
    assert.equal(challenge.check(bad, built.answer), false);
  }
  assert.equal(challenge.solve(null, 'expert', []), null);
  assert.equal(challenge.solve({ ciphertext: built.data.ciphertext, note: 'sans décalage' }, 'découverte'), null);
  assert.equal(challenge.check(built.answer, 'x'.repeat(257)), false);
});

