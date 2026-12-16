'use strict';

// Épreuves web : contrôles structurels (le navigateur exécute les tests, pas le serveur).

const test = require('node:test');
const assert = require('node:assert');
const { STEPS } = require('../src/challenges');
const { mulberry32, deriveSeed } = require('../src/challenges/util');

const DIFFICULTIES = ['découverte', 'explorateur', 'expert'];
const CODE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/;

for (const ch of STEPS.filter((c) => c.type === 'web')) {
  test(`${ch.id} : déclarée vérifiée côté navigateur, avec une solution de référence`, () => {
    assert.strictEqual(ch.clientVerified, true);
    assert.strictEqual(typeof ch.reference, 'function');
  });

  for (const difficulty of DIFFICULTIES) {
    test(`${ch.id} (${difficulty}) : page de départ, tests et code bien formés`, () => {
      const r = mulberry32(99);
      for (let i = 0; i < 20; i++) {
        const seed = deriveSeed(Math.floor(r() * 4294967296), ch.id);
        const { data, answer } = ch.build(seed, difficulty);
        assert.ok(data.files && ['html', 'css', 'js'].every((k) => typeof data.files[k] === 'string'), 'files.html/css/js requis');
        assert.ok(data.files.html.length + data.files.css.length + data.files.js.length <= 4000, 'page de départ trop longue');
        if (difficulty !== 'expert') assert.strictEqual(data.files.js, '', 'js vide hors expert');
        assert.deepStrictEqual(data.editable.filter((k) => !['html', 'css', 'js'].includes(k)), []);
        assert.ok(Array.isArray(data.tests) && data.tests.length >= 3, 'au moins 3 tests');
        for (const t of data.tests) {
          assert.ok(typeof t.description === 'string' && t.description.length >= 5);
          assert.ok(typeof t.selector === 'string' && t.selector.length > 0);
          const extra = Object.keys(t).filter((k) => !['description', 'selector', 'count', 'text', 'styles', 'attrs'].includes(k));
          assert.deepStrictEqual(extra, [], `clés de test inconnues : ${extra}`);
        }
        const all = JSON.stringify(data.files);
        assert.ok(!/https?:|\/\/[a-z]|@import|url\(/i.test(all), 'aucune ressource externe');
        assert.match(data.revealCode, CODE);
        assert.strictEqual(data.revealCode, answer);
        const ref = ch.reference(data, difficulty);
        assert.ok(ref && ['html', 'css', 'js'].every((k) => typeof ref[k] === 'string'), 'reference() doit renvoyer {html, css, js}');
        assert.notDeepStrictEqual(ref, data.files, 'la solution doit différer de la page de départ');
      }
    });
  }
}
