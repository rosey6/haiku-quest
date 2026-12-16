'use strict';
// Page d'accueil : l'illustration avec quelques grimpeurs d'exemple.
MONTAGNE.dessiner(document.getElementById('decor'), {
  fait: 3,
  grimpeurs: [
    { camp: 3, sticker: { perso: 2, fond: 1 } }, { camp: 2, sticker: { perso: 3, fond: 3 } },
    { camp: 1, sticker: { perso: 7, fond: 4 } }, { camp: 0, sticker: { perso: 4, fond: 2 }, dx: -30 }, { camp: 0, sticker: { perso: 9, fond: 7 }, dx: 30 },
  ],
});
