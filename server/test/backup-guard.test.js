'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { withBackup } = require('../src/backup-guard');

test('une copie échouée empêche l’action destructive', () => {
  let appelée = false;
  const r = withBackup(() => null, true, () => { appelée = true; return {}; });
  assert.deepStrictEqual(r, { error: 'backup_failed' });
  assert.strictEqual(appelée, false);
});

test('sans base persistante, l’action reste possible même sans copie', () => {
  let appelée = false;
  const r = withBackup(() => null, false, () => { appelée = true; return { ok: true }; });
  assert.deepStrictEqual(r, { ok: true });
  assert.strictEqual(appelée, true);
});

