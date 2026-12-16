'use strict';

// Stickers des joueurs. Le serveur les attribue : un personnage différent pour chacun (24 pour 20 joueurs au plus).
// Le dessin, lui, est dans public/jeu/stickers.js : les deux listes doivent garder la même taille.
const crypto = require('crypto');

const PERSOS = 24;
const FONDS = 8;

// Tire un personnage libre. `pris` = personnages déjà portés ; `eviter` = celui qu'on veut remplacer.
function tirer(pris, eviter) {
  const occupes = new Set(pris);
  if (eviter !== undefined) occupes.add(eviter);
  const libres = [];
  for (let i = 0; i < PERSOS; i += 1) if (!occupes.has(i)) libres.push(i);
  const perso = libres.length ? libres[crypto.randomInt(libres.length)] : crypto.randomInt(PERSOS);
  return { perso, fond: crypto.randomInt(FONDS) };
}

module.exports = { PERSOS, FONDS, tirer };
