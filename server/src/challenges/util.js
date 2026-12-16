'use strict';

// Outils communs aux épreuves. Tout est déterministe : mêmes entrées, mêmes sorties.

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Générateur pratique à partir d'une graine : int(a, b) inclus, pick(tableau), shuffle(tableau), sample(tableau, n).
function rngFrom(seed) {
  const r = mulberry32(seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const shuffle = (arr) => {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const sample = (arr, n) => shuffle(arr).slice(0, n);
  return { next: r, int, pick, shuffle, sample };
}

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// Graine propre à (joueur, épreuve) : un même joueur a des données différentes d'une épreuve à l'autre.
function deriveSeed(playerSeed, challengeId) {
  return (mulberry32((playerSeed ^ fnv1a(challengeId)) >>> 0)() * 4294967296) >>> 0;
}

// Texte comparé sans tenir compte des accents, de la casse ni des espaces multiples.
function normalizeText(s) {
  return String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// Entier envoyé par le client : nombre entier sûr, ou chaîne de chiffres (avec signe éventuel). Sinon null.
function parseInteger(given) {
  if (typeof given === 'number') return Number.isSafeInteger(given) ? given : null;
  if (typeof given === 'string' && /^-?\d{1,15}$/.test(given.trim())) return Number(given.trim());
  return null;
}

module.exports = { mulberry32, rngFrom, fnv1a, deriveSeed, normalizeText, parseInteger };
