'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { createSebGate } = require('../src/seb');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const CONFIG = 'a1b2c3d4'.repeat(8);
const BEK = '0f1e2d3c'.repeat(8);
const URL_JOUER = 'https://quest.flem.pro/jouer';

function req(url, headers = {}) {
  const u = new URL(url);
  return { url: u.pathname + u.search, headers: { host: u.host, 'x-forwarded-proto': u.protocol.slice(0, -1), ...headers } };
}

test('désactivé par défaut : tout passe', () => {
  const g = createSebGate({});
  assert.strictEqual(g.enabled, false);
  assert.strictEqual(g.verifyRequest(req(URL_JOUER)), true);
  assert.strictEqual(g.verifyCookie(undefined), true);
});

test('REQUIRE_SEB sans aucune clé : tout est bloqué (échec fermé), jamais ouvert', () => {
  const g = createSebGate({ require: true });
  assert.strictEqual(g.enabled, true);
  assert.strictEqual(g.misconfigured, true);
  assert.strictEqual(g.verifyRequest(req(URL_JOUER, { 'x-safeexambrowser-configkeyhash': sha(URL_JOUER) })), false);
  assert.strictEqual(g.verifyCookie(g.setCookieHeader(true).split(';')[0]), false);
});

test('en-têtes et cookies malformés : refusés sans jamais lever d\'exception', () => {
  const g = createSebGate({ require: true, configKeys: CONFIG, secret: 's' });
  const mauvais = ['', 'é'.repeat(64), 'zz'.repeat(32), 'a'.repeat(63), 'a'.repeat(65), '\u0000'.repeat(64), '😀'.repeat(32), 'A'.repeat(64)];
  for (const h of mauvais) {
    assert.doesNotThrow(() => g.verifyRequest(req(URL_JOUER, { 'x-safeexambrowser-configkeyhash': h })));
    assert.strictEqual(g.verifyRequest(req(URL_JOUER, { 'x-safeexambrowser-configkeyhash': h })), false);
    assert.doesNotThrow(() => g.verifyCookie('hq_seb=1797426064023.' + h));
    assert.strictEqual(g.verifyCookie('hq_seb=1797426064023.' + h), false);
  }
  assert.strictEqual(g.verifyCookie('hq_seb='), false);
  assert.strictEqual(g.verifyCookie('hq_seb=.'), false);
  assert.strictEqual(g.verifyCookie(['x'].join()), false);
});

test('Config Key : le hachage de (adresse + clé) est accepté, tout le reste est refusé', () => {
  const g = createSebGate({ require: true, configKeys: CONFIG });
  assert.strictEqual(g.enabled, true);
  assert.strictEqual(g.verifyRequest(req(URL_JOUER, { 'x-safeexambrowser-configkeyhash': sha(URL_JOUER + CONFIG) })), true);
  assert.strictEqual(g.verifyRequest(req(URL_JOUER)), false);
  assert.strictEqual(g.verifyRequest(req(URL_JOUER, { 'x-safeexambrowser-configkeyhash': 'x' })), false);
  assert.strictEqual(g.verifyRequest(req(URL_JOUER, { 'x-safeexambrowser-configkeyhash': sha(URL_JOUER + 'autre-cle') })), false);
  // un hachage calculé pour une autre adresse est refusé (rejeu)
  assert.strictEqual(g.verifyRequest(req(URL_JOUER, { 'x-safeexambrowser-configkeyhash': sha('https://quest.flem.pro/ecran' + CONFIG) })), false);
  // un hachage de la Browser Exam Key n'ouvre pas la porte de la Config Key
  assert.strictEqual(g.verifyRequest(req(URL_JOUER, { 'x-safeexambrowser-requesthash': sha(URL_JOUER + CONFIG) })), false);
});

test('Browser Exam Key, et les deux ensemble', () => {
  const g = createSebGate({ require: true, browserExamKeys: BEK, configKeys: CONFIG });
  const ok = { 'x-safeexambrowser-configkeyhash': sha(URL_JOUER + CONFIG), 'x-safeexambrowser-requesthash': sha(URL_JOUER + BEK) };
  assert.strictEqual(g.verifyRequest(req(URL_JOUER, ok)), true);
  assert.strictEqual(g.verifyRequest(req(URL_JOUER, { 'x-safeexambrowser-configkeyhash': ok['x-safeexambrowser-configkeyhash'] })), false);
  assert.strictEqual(g.verifyRequest(req(URL_JOUER, { 'x-safeexambrowser-requesthash': ok['x-safeexambrowser-requesthash'] })), false);
});

test('plusieurs clés acceptées (plusieurs versions de SEB), casse ignorée', () => {
  const g = createSebGate({ require: true, browserExamKeys: ` ${BEK.toUpperCase()}, ${sha('deuxieme')} ` });
  assert.strictEqual(g.verifyRequest(req(URL_JOUER, { 'x-safeexambrowser-requesthash': sha(URL_JOUER + BEK).toUpperCase() })), true);
  assert.strictEqual(g.verifyRequest(req(URL_JOUER, { 'x-safeexambrowser-requesthash': sha(URL_JOUER + sha('deuxieme')) })), true);
});

test('l\'adresse prend en compte le schéma, l\'hôte et la requête', () => {
  const g = createSebGate({ require: true, configKeys: CONFIG });
  const u = 'https://quest.flem.pro/jouer?x=1';
  assert.strictEqual(g.verifyRequest(req(u, { 'x-safeexambrowser-configkeyhash': sha(u + CONFIG) })), true);
  const http = req('http://quest.flem.pro/jouer', { 'x-safeexambrowser-configkeyhash': sha(URL_JOUER + CONFIG) });
  assert.strictEqual(g.verifyRequest(http), false); // schéma différent
});

test('cookie signé : valide, falsifié, expiré, absent', () => {
  let t = 1_700_000_000_000;
  const g = createSebGate({ require: true, configKeys: CONFIG, secret: 'secret-de-test', now: () => t });
  const header = g.setCookieHeader(true);
  assert.match(header, /HttpOnly; SameSite=Strict; Secure$/);
  assert.doesNotMatch(g.setCookieHeader(false), /Secure/);
  const cookie = header.split(';')[0];
  assert.strictEqual(g.verifyCookie(cookie), true);
  assert.strictEqual(g.verifyCookie('autre=1; ' + cookie), true);
  assert.strictEqual(g.verifyCookie(undefined), false);
  assert.strictEqual(g.verifyCookie('hq_seb=123.abc'), false);
  const [name, val] = cookie.split('=');
  const [exp, mac] = val.split('.');
  assert.strictEqual(g.verifyCookie(`${name}=${Number(exp) + 1000}.${mac}`), false); // date modifiée
  t += 13 * 3600 * 1000;
  assert.strictEqual(g.verifyCookie(cookie), false); // expiré
  // le même secret redonne des cookies valides après un redémarrage
  const g2 = createSebGate({ require: true, configKeys: CONFIG, secret: 'secret-de-test', now: () => 1_700_000_000_000 });
  assert.strictEqual(g2.verifyCookie(cookie), true);
  // un autre secret les refuse
  assert.strictEqual(createSebGate({ require: true, configKeys: CONFIG, secret: 'autre', now: () => 1_700_000_000_000 }).verifyCookie(cookie), false);
});
