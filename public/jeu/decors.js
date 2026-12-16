'use strict';
// Décor des écrans hors partie (accueil, attente, fin, disqualification).
(() => {
  const poser = (ecran, options) => MONTAGNE.dessiner(document.querySelector('#' + ecran + ' .decor'), options);
  const exemples = [{ camp: 2, sticker: { perso: 2, fond: 1 } }, { camp: 1, sticker: { perso: 3, fond: 3 } }, { camp: 0, sticker: { perso: 7, fond: 4 }, dx: -30 }];
  poser('accueil', { grimpeurs: exemples, fait: 2 });
  poser('attente', { etiquettes: true, fait: 0 });
  poser('fin', { etiquettes: true, fait: 8 });
  poser('disq', {});
})();
