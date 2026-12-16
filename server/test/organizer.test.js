'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createOrganizerAuth } = require('../src/organizer');

const PW = 'un-mot-de-passe-long-et-solide';

test('sans mot de passe valide, l\'espace organisateur est désactivé', () => {
  for (const pw of [undefined, '', 'court', 'onze-chars!']) {
    const a = createOrganizerAuth({ password: pw });
    assert.strictEqual(a.enabled, false);
    assert.strictEqual(a.login(pw || '', '1.1.1.1').error, 'disabled');
    assert.strictEqual(a.resume('x'), false);
  }
});

test('bon mot de passe : jeton de session ; mauvais : refus', () => {
  const a = createOrganizerAuth({ password: PW });
  assert.strictEqual(a.login('faux', 'ip').error, 'bad_password');
  assert.strictEqual(a.login(undefined, 'ip').error, 'bad_password');
  assert.strictEqual(a.login({ x: 1 }, 'ip').error, 'bad_password');
  const r = a.login(PW, 'ip');
  assert.ok(r.token && r.token.length >= 32);
  assert.strictEqual(a.resume(r.token), true);
  assert.strictEqual(a.resume('nimporte'), false);
  assert.strictEqual(a.resume(undefined), false);
});

test('verrouillage d\'une adresse après 5 échecs, sans bloquer les autres', () => {
  let t = 0;
  const a = createOrganizerAuth({ password: PW, now: () => t });
  for (let i = 0; i < 5; i++) assert.strictEqual(a.login('faux', 'A').error, 'bad_password');
  const locked = a.login(PW, 'A'); // même le bon mot de passe est refusé pendant le verrouillage
  assert.strictEqual(locked.error, 'locked');
  assert.ok(locked.retryAfterSec > 0);
  assert.ok(a.login(PW, 'B').token);
  t += 61_000;
  assert.ok(a.login(PW, 'A').token);
});

test('les sessions expirent après 12 h', () => {
  let t = 0;
  const a = createOrganizerAuth({ password: PW, now: () => t });
  const { token } = a.login(PW, 'ip');
  t += 11 * 3600 * 1000;
  assert.strictEqual(a.resume(token), true);
  t += 2 * 3600 * 1000;
  assert.strictEqual(a.resume(token), false);
});

test('la mémoire des échecs est bornée et expire', () => {
  let t = 0;
  const a = createOrganizerAuth({ password: PW, now: () => t });
  for (let i = 0; i < 1500; i++) a.login('faux', 'ip-' + i);
  a.login('faux', 'ip-fin'); // déclenche une purge
  t += 11 * 60 * 1000;
  assert.strictEqual(a.login('faux', 'autre').error, 'bad_password');
  // après 10 minutes sans rien tenter, une adresse repart de zéro : 4 essais ne la bloquent pas
  for (let i = 0; i < 4; i++) a.login('faux', 'ip-1400');
  assert.ok(a.login(PW, 'ip-1400').token);
});
