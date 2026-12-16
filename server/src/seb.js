'use strict';

// Vérification de Safe Exam Browser (SEB). Désactivée par défaut : elle s'active avec REQUIRE_SEB=1
// et les clés de l'examen (variables d'environnement du VPS, jamais dans Git).
//
// SEB ajoute à chaque requête deux en-têtes (si sendBrowserExamKey est vrai dans la configuration) :
//   X-SafeExamBrowser-ConfigKeyHash = SHA-256( adresse absolue + Config Key ), en hexadécimal
//   X-SafeExamBrowser-RequestHash   = SHA-256( adresse absolue + Browser Exam Key ), en hexadécimal
// La page /jouer n'est servie que si les hachages correspondent ; le serveur remet alors un cookie signé
// (le WebSocket ne portant pas toujours les en-têtes SEB) que `player.join` exige ensuite.
// Limite connue : ce contrôle prouve que la page a été demandée par un client qui connaît les clés ;
// il décourage les navigateurs ordinaires, il n'est pas infaillible.

const crypto = require('crypto');

const COOKIE = 'hq_seb';
const COOKIE_TTL_MS = 12 * 60 * 60 * 1000;

const hex = (s) => crypto.createHash('sha256').update(s).digest('hex');
const keys = (raw) => String(raw || '').split(',').map((k) => k.trim().toLowerCase()).filter(Boolean);

const HEX64 = /^[0-9a-f]{64}$/;

// Compare deux empreintes SHA-256 en hexadécimal. Toute entrée qui n'est pas exactement 64 caractères
// hexadécimaux est refusée sans exception (un en-tête malformé ne doit jamais faire tomber le serveur).
function equalHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !HEX64.test(a) || !HEX64.test(b)) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function createSebGate({ require: required, browserExamKeys, configKeys, secret, now = Date.now } = {}) {
  const bek = keys(browserExamKeys);
  const cfg = keys(configKeys);
  // REQUIRE_SEB demandé sans aucune clé : on bloque tout (échec « fermé ») plutôt que de laisser croire
  // que Safe Exam Browser est exigé alors que n'importe quel navigateur passerait.
  const misconfigured = !!required && bek.length === 0 && cfg.length === 0;
  const enabled = !!required;
  // Sans secret fourni, les cookies ne survivent pas à un redémarrage du serveur.
  const hmacKey = secret ? crypto.createHash('sha256').update('seb:' + secret).digest() : crypto.randomBytes(32);

  // Adresse absolue de la requête telle que SEB l'a demandée (nginx fournit le schéma et l'hôte).
  function absoluteUrl(req) {
    const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    return `${proto}://${host}${req.url}`;
  }

  // Vrai si les en-têtes de la requête prouvent un SEB configuré avec nos clés.
  // Quand les deux types de clé sont fournis, les deux doivent correspondre.
  function verifyRequest(req) {
    if (!enabled) return true;
    if (misconfigured) return false;
    const url = absoluteUrl(req).split('#')[0];
    if (cfg.length) {
      const got = String(req.headers['x-safeexambrowser-configkeyhash'] || '').toLowerCase();
      if (!cfg.some((k) => equalHex(got, hex(url + k)))) return false;
    }
    if (bek.length) {
      const got = String(req.headers['x-safeexambrowser-requesthash'] || '').toLowerCase();
      if (!bek.some((k) => equalHex(got, hex(url + k)))) return false;
    }
    return true;
  }

  const sign = (exp) => crypto.createHmac('sha256', hmacKey).update(String(exp)).digest('hex');

  function cookieValue() {
    const exp = now() + COOKIE_TTL_MS;
    return `${exp}.${sign(exp)}`;
  }
  // En-tête Set-Cookie à renvoyer avec la page.
  function setCookieHeader(secure) {
    return `${COOKIE}=${cookieValue()}; Path=/; Max-Age=${COOKIE_TTL_MS / 1000}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
  }

  function verifyCookie(cookieHeader) {
    if (!enabled) return true;
    if (misconfigured) return false;
    const m = String(cookieHeader || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(COOKIE + '='));
    if (!m) return false;
    const [exp, mac] = m.slice(COOKIE.length + 1).split('.');
    if (!/^\d{10,15}$/.test(exp || '') || Number(exp) <= now()) return false;
    return equalHex(mac || '', sign(exp));
  }

  return { enabled, misconfigured, verifyRequest, setCookieHeader, verifyCookie, absoluteUrl };
}

module.exports = { createSebGate };
