'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const challenge = require('../src/challenges/crypto-2');

const SEED = 8675309;

function rotate(text, shift) {
  return Array.from(text, (char) => {
    const code = char.charCodeAt(0);
    const base = code >= 65 && code <= 90 ? 65 : code >= 97 && code <= 122 ? 97 : 0;
    return base ? String.fromCharCode(base + ((code - base + shift + 26) % 26)) : char;
  }).join('');
}

function independentXorHex(text, key) {
  const bytes = Buffer.from(text, 'utf8');
  return Buffer.from(Array.from(bytes, (byte) => byte ^ key)).toString('hex');
}

function independentXorDecode(hex, key) {
  const bytes = Buffer.from(hex, 'hex');
  return Buffer.from(Array.from(bytes, (byte) => byte ^ key)).toString('utf8');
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
  const hint = challenge.hints('expert', built)[2];
  const match = hint.match(/« ([A-Z]+) »/);
  assert.ok(match, 'le troisième indice doit révéler la clé Vigenère');
  return match[1];
}

test('crypto-2 expose les métadonnées et les modes prévus', () => {
  assert.equal(challenge.id, 'crypto-2');
  assert.equal(challenge.type, 'crypto');
  assert.equal(challenge.title, 'Le carnet du passeur');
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

test('découverte retrouve le décalage César en essayant les rotations', () => {
  const built = challenge.build(SEED, 'découverte');
  assert.doesNotMatch(built.data.note, /\d/);
  const encryptingShifts = Array.from({ length: 25 }, (_, index) => index + 1)
    .filter((shift) => rotate(built.answer, shift) === built.data.ciphertext);
  const decryptingCandidates = Array.from({ length: 26 }, (_, shift) => rotate(built.data.ciphertext, -shift));
  assert.equal(encryptingShifts.length, 1);
  assert.ok(decryptingCandidates.includes(built.answer));
  assert.equal(challenge.solve(built.data, 'découverte', challenge.hints('découverte', built)), built.answer);
});

test('explorateur chiffre et déchiffre le texte avec XOR indépendant et une clé hexadécimale', () => {
  const built = challenge.build(SEED + 1, 'explorateur');
  const match = built.data.note.match(/([0-9A-F]{2})$/);
  assert.ok(match);
  const byteKey = parseInt(match[1], 16);
  assert.ok(byteKey >= 1 && byteKey <= 255);
  assert.match(built.data.ciphertext, /^(?:[0-9a-f]{2})+$/);
  assert.equal(built.data.ciphertext.length, Buffer.byteLength(built.answer, 'utf8') * 2);
  assert.equal(independentXorHex(built.answer, byteKey), built.data.ciphertext);
  assert.equal(independentXorDecode(built.data.ciphertext, byteKey), built.answer);
});

test('expert chiffre et déchiffre Vigenère, avec la clé uniquement au troisième indice', () => {
  const built = challenge.build(SEED + 2, 'expert');
  const hints = challenge.hints('expert', built);
  const key = expertKey(built);
  assert.ok(key.length > 1);
  assert.equal(independentVigenere(built.answer, key, 1), built.data.ciphertext);
  assert.equal(independentVigenere(built.data.ciphertext, key, -1), built.answer);
  assert.equal(hints[0].includes(key), false);
  assert.equal(hints[1].includes(key), false);
  assert.equal(built.data.note.includes(key), false);
  assert.equal('keySeal' in built.data, false);
  assert.equal(challenge.solve(built.data, 'expert'), null, 'sans indice, solve ne doit pas retrouver la clé');
  assert.equal(challenge.solve(built.data, 'expert', hints), built.answer);
});

test('check ignore accents, casse et espaces répétés', () => {
  const answer = challenge.build(SEED + 3, 'explorateur').answer;
  const accentMap = { a: 'à', e: 'é', i: 'î', o: 'ô', u: 'ù' };
  const submitted = answer.replace(/[aeiou]/gi, (letter) => accentMap[letter.toLowerCase()] || letter)
    .toUpperCase().replace(/\s+/g, '   ');
  assert.equal(challenge.check(submitted, answer), true);
  assert.equal(challenge.check(`${answer} encore`, answer), false);
});

test('les valeurs César, XOR et les textes générés respectent leurs bornes', () => {
  for (let seed = 0; seed < 40; seed += 1) {
    const caesar = challenge.build(seed, 'découverte');
    assert.ok(caesar.answer.length >= 25 && caesar.answer.length <= 256);
    assert.ok(/^[\x00-\x7F]+$/.test(caesar.answer));
    assert.ok(challenge.solve(caesar.data, 'découverte'));

    const xor = challenge.build(seed, 'explorateur');
    const key = parseInt(xor.data.note.match(/([0-9A-F]{2})$/)[1], 16);
    assert.ok(key >= 1 && key <= 255);
    assert.ok(xor.answer.length >= 25 && xor.answer.length <= 256);
  }
});

test('la clé Vigenère n’est pas présente en clair dans data', () => {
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
  const built = challenge.build(SEED + 4, 'expert');
  for (const bad of [undefined, null, '', ' ', {}, [], NaN, Infinity, true, '%%% ', `${built.answer}!`, 'x'.repeat(513)]) {
    assert.equal(challenge.check(bad, built.answer), false);
  }
  assert.equal(challenge.solve(null, 'expert', []), null);
  assert.equal(challenge.solve({ ciphertext: 'xz', note: "Cle d'un octet en hexadecimal : AA" }, 'explorateur'), null);
  assert.equal(challenge.solve({ ciphertext: built.data.ciphertext }, 'expert', []), null);
  assert.equal(challenge.check(built.answer, 'x'.repeat(257)), false);
});

