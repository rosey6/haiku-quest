'use strict';

// Registre des épreuves. L'ordre ci-dessous est l'ordre du parcours (étape 1 à 8).
// Une épreuve dont le fichier n'existe pas encore est simplement absente du parcours.

const ORDER = ['algo-1', 'web-1', 'sql-1', 'crypto-1', 'algo-2', 'web-2', 'sql-2', 'crypto-2'];
const TYPES = ['algo', 'web', 'sql', 'crypto', 'reseau'];
const MODES = ['blocs', 'python', 'javascript', 'sql', 'html', 'texte'];

function validate(c, id) {
  const fail = (m) => { throw new Error(`Épreuve ${id} invalide : ${m}`); };
  if (c.id !== id) fail(`id « ${c.id} » différent du nom du fichier`);
  if (!TYPES.includes(c.type)) fail(`type « ${c.type} » inconnu`);
  if (typeof c.title !== 'string' || !c.title) fail('title manquant');
  if (!Array.isArray(c.modes) || !c.modes.length || !c.modes.every((m) => MODES.includes(m))) fail('modes invalides');
  if (!Number.isInteger(c.maxSeconds) || c.maxSeconds < 60 || c.maxSeconds > 3600) fail('maxSeconds doit être un entier entre 60 et 3600');
  for (const f of ['build', 'solve', 'check', 'hints']) if (typeof c[f] !== 'function') fail(`fonction ${f} manquante`);
}

// CHALLENGE_ONLY=sql-1,sql-2 limite le chargement à ces épreuves (développement et tests uniquement).
const ONLY = process.env.CHALLENGE_ONLY ? new Set(process.env.CHALLENGE_ONLY.split(',').map((x) => x.trim())) : null;

const STEPS = [];
for (const id of ORDER) {
  if (ONLY && !ONLY.has(id)) continue;
  let mod;
  try {
    mod = require(`./${id}`);
  } catch (e) {
    if (e.code === 'MODULE_NOT_FOUND' && e.message.includes(`${id}`)) continue;
    throw e;
  }
  validate(mod, id);
  STEPS.push(mod);
}

const byId = new Map(STEPS.map((c) => [c.id, c]));

module.exports = { ORDER, STEPS, byId, TYPES, MODES, TOTAL: STEPS.length };
