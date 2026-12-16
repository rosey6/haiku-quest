'use strict';
// Jeu d'icônes maison (trait 1,8 sur une grille de 24). Toute balise [data-icone] est remplie au chargement.
const ICONE = (() => {
  const TRACES = {
    horloge: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    etoile: '<path d="m12 3.8 2.5 5.1 5.6.8-4.1 4 1 5.6-5-2.7-5 2.7 1-5.6-4.1-4 5.6-.8z"/>',
    bouclier: '<path d="M12 3.5 19 6v5c0 4.6-3 7.9-7 9.5-4-1.6-7-4.9-7-9.5V6z"/><path d="m9 11.8 2.2 2.2L15.2 10"/>',
    livre: '<path d="M4 5.5c3-1 5.500-.6 8 1.200 2.500-1.800 5-2.200 8-1.200v13c-3-1-5.500-.6-8 1.200-2.500-1.800-5-2.200-8-1.200z"/><path d="M12 6.7v13"/>',
    lecture: '<path d="M8 5.5 18.500 12 8 18.500z" fill="currentColor"/>',
    fleche: '<path d="M4.500 12h15M13.500 6l6 6-6 6"/>',
    ecran: '<rect x="3" y="4.500" width="18" height="12" rx="2"/><path d="M9 20h6M12 16.500V20"/>',
    drapeau: '<path d="M6 21V4M6 5h11l-2.500 3.500L17 12H6"/>',
    cadenas: '<rect x="5" y="10.500" width="14" height="10" rx="2.500"/><path d="M8 10.500V8a4 4 0 0 1 8 0v2.500"/><path d="M12 14.500v2"/>',
    cle: '<circle cx="8" cy="15" r="4.500"/><path d="m11.300 11.700 8.2-8.2M16.500 6.500 19 9M14 9l2 2"/>',
    joueurs: '<circle cx="9" cy="8.500" r="3.500"/><path d="M2.500 20c.6-3.500 3-5.500 6.500-5.500s5.900 2 6.500 5.500"/><path d="M15.500 5.200a3.500 3.500 0 0 1 0 6.600M17.500 15c2.3.700 3.600 2.400 4 5"/>',
    joueur: '<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500c.8-4 3.600-6 7.500-6s6.700 2 7.500 6"/>',
    code: '<path d="m8.500 7-5 5 5 5M15.500 7l5 5-5 5M13.500 4.500l-3 15"/>',
    ampoule: '<path d="M9 17.500h6M10 20.500h4"/><path d="M12 3.500a6 6 0 0 0-3.500 10.900c.6.5 1 1.200 1 2v1.100h5v-1.100c0-.8.400-1.500 1-2A6 6 0 0 0 12 3.500z"/>',
    alerte: '<path d="M10.400 4.600 3 17.700a1.800 1.800 0 0 0 1.600 2.700h14.800a1.800 1.800 0 0 0 1.600-2.700L13.600 4.600a1.800 1.800 0 0 0-3.2 0z"/><path d="M12 9.500v4M12 17v.2"/>',
    trophee: '<path d="M7.500 4h9v5.500a4.500 4.500 0 0 1-9 0z"/><path d="M7.500 6H4v1.500A3.500 3.500 0 0 0 7.800 11M16.500 6H20v1.500a3.500 3.500 0 0 1-3.800 3.500M12 14v3.500M8 20.500h8M9.500 17.500h5"/>',
    montagne: '<path d="m2.500 19.500 7-11 4 6 2.500-3.500 5.500 8.500z"/>',
    etincelle: '<path d="M12 3.500c.8 5 3.5 7.700 8.500 8.500-5 .8-7.700 3.500-8.500 8.500-.8-5-3.500-7.700-8.500-8.500 5-.8 7.700-3.500 8.500-8.500z"/>',
    melanger: '<path d="M3.500 7h3c5.500 0 5.500 10 11 10h3M3.500 17h3c1.800 0 3-1.100 4-2.600M13.500 9.600c1-1.5 2.200-2.600 4-2.600h3M17.500 4l3 3-3 3M17.500 14l3 3-3 3"/>',
    recommencer: '<path d="M4.500 12a7.500 7.500 0 1 0 2.400-5.500"/><path d="M4.500 3.500v4h4"/>',
    pause: '<path d="M8.500 5.500v13M15.500 5.500v13"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2.500"/>',
    journal: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.2M4 12h.2M4 18h.2"/>',
    sortie: '<path d="M10 4.500H5.500v15H10M15 8l4 4-4 4M19 12H9.500"/>',
  };
  const svg = (nom, taille = '1.15em') =>
    `<svg class="icone" viewBox="0 0 24 24" width="${taille}" height="${taille}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TRACES[nom] || ''}</svg>`;
  const remplir = (racine = document) => racine.querySelectorAll('[data-icone]').forEach((e) => { e.innerHTML = svg(e.dataset.icone, e.dataset.taille); });
  remplir();
  return { svg, remplir };
})();
