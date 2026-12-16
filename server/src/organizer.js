'use strict';

// Authentification de l'organisateur. Le mot de passe vient de la variable d'environnement
// ORGANIZER_PASSWORD (fichier .env du VPS, jamais dans Git). Sans mot de passe valide
// (12 caractères minimum), l'espace organisateur est désactivé : aucun mot de passe par défaut.

const crypto = require('crypto');

const MIN_LENGTH = 12;
const MAX_FAILURES = 5;
const LOCK_MS = 60_000;
const SESSION_MS = 12 * 60 * 60 * 1000;
const MAX_SESSIONS = 5;
const MAX_TRACKED_IPS = 1000;
const FAILURE_MEMORY_MS = 10 * 60 * 1000;

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest();

function createOrganizerAuth({ password, now = Date.now } = {}) {
  const enabled = typeof password === 'string' && password.length >= MIN_LENGTH;
  const expected = enabled ? sha256(password) : null;
  const failures = new Map(); // ip -> { count, lockedUntil }
  const sessions = new Map(); // jeton -> expiration

  function purge() {
    const t = now();
    for (const [k, exp] of sessions) if (exp <= t) sessions.delete(k);
    // On oublie les adresses qui n'ont plus rien tenté depuis 10 minutes ; la table reste bornée.
    for (const [ip, f] of failures) if (f.lockedUntil <= t && t - f.last > FAILURE_MEMORY_MS) failures.delete(ip);
    while (failures.size > MAX_TRACKED_IPS) failures.delete(failures.keys().next().value);
  }

  function login(pw, ip) {
    if (!enabled) return { error: 'disabled' };
    purge();
    const t = now();
    const f = failures.get(ip) || { count: 0, lockedUntil: 0, last: t };
    f.last = t;
    if (f.lockedUntil > t) return { error: 'locked', retryAfterSec: Math.ceil((f.lockedUntil - t) / 1000) };
    const ok = typeof pw === 'string' && pw.length <= 200 && crypto.timingSafeEqual(sha256(pw), expected);
    if (!ok) {
      f.count += 1;
      if (f.count >= MAX_FAILURES) { f.lockedUntil = t + LOCK_MS; f.count = 0; }
      failures.set(ip, f);
      return { error: 'bad_password' };
    }
    failures.delete(ip);
    return { token: newSession() };
  }

  function newSession() {
    if (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, now() + SESSION_MS);
    return token;
  }

  // Reconnexion avec un jeton de session (évite de retaper le mot de passe).
  function resume(token) {
    if (!enabled || typeof token !== 'string') return false;
    purge();
    const exp = sessions.get(token);
    return exp !== undefined && exp > now();
  }

  return { enabled, login, resume };
}

module.exports = { createOrganizerAuth, MIN_LENGTH };
