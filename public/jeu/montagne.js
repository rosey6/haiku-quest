'use strict';
// L'illustration de l'Ascension, partagée par l'accueil, la salle d'attente et le grand écran.
// Tout est dessiné ici en SVG : aucune image externe. Repère 1200 × 800, neuf camps du départ au sommet.
const MONTAGNE = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const CAMPS = [[372, 718], [612, 672], [455, 610], [715, 552], [500, 486], [698, 418], [545, 348], [655, 278], [600, 168]];
  const NOMS = ['Départ', 'La porte', 'Le pont', 'Le registre', 'Le mur', 'La tour', 'Le gouffre', 'Le tunnel', 'Le sommet'];
  // Côté extérieur d'un camp (-1 à gauche, 1 à droite) : son nom et ses grimpeurs se rangent de ce côté.
  const cote = (i) => (i % 2 === 1 ? 1 : -1);
  const hasard = (i) => { const x = Math.sin(i * 91.7 + 3) * 43758.5; return x - Math.floor(x); };

  // Le tronçon de sentier entre le camp i - 1 et le camp i.
  function troncon(i) {
    const [x0, y0] = CAMPS[i - 1], [x, y] = CAMPS[i];
    return `M${x0} ${y0} C${x0 + (x - x0) * .65} ${y0 - 4}, ${x0 + (x - x0) * .35} ${y + 8}, ${x} ${y}`;
  }
  const sentier = () => CAMPS.slice(1).map((_, i) => troncon(i + 1)).join(' ');

  function sapin(x, y, h, c, ombre) {
    const l = h * .42;
    const etage = (dy, f) => `M${x} ${y - h + dy} L${x + l * f} ${y - h + dy + h * .38} L${x - l * f} ${y - h + dy + h * .38}Z`;
    return `<path d="${etage(0, .55)} ${etage(h * .2, .78)} ${etage(h * .42, 1)}" fill="${c}"/><path d="M${x} ${y - h} L${x + l * .55} ${y - h * .62} L${x} ${y - h * .66}Z M${x} ${y - h * .58} L${x + l} ${y - h * .2} L${x} ${y - h * .26}Z" fill="${ombre}"/><path d="M${x} ${y - h * .2}V${y}" stroke="${ombre}" stroke-width="${h * .08}"/>`;
  }

  function foret(graine, n, x0, x1, base, hMin, hMax, c, o) {
    let s = '';
    for (let i = 0; i < n; i++) s += sapin(Math.round(x0 + ((i + hasard(graine + i) * .7) * (x1 - x0)) / n), base + Math.round(hasard(graine + i + 40) * 22), Math.round(hMin + hasard(graine + i + 80) * (hMax - hMin)), c, o);
    return s;
  }

  const tente = (x, y, c, o) => `<path d="M${x - 24} ${y} L${x} ${y - 28} L${x + 24} ${y}Z" fill="${c}"/><path d="M${x} ${y - 28} L${x + 24} ${y} L${x + 7} ${y}Z" fill="${o}"/><path d="M${x - 8} ${y} L${x} ${y - 15} L${x + 8} ${y}Z" fill="#12131f"/>`;

  function art() {
    let etoiles = '';
    for (let i = 0; i < 90; i++) etoiles += `<circle cx="${Math.round(hasard(i) * 1200)}" cy="${Math.round(hasard(i + 200) * 420)}" r="${(.7 + hasard(i + 400) * 1.3).toFixed(1)}" fill="#f4f4f0" opacity="${(.2 + hasard(i + 600) * .6).toFixed(2)}"/>`;
    return `
      <rect x="-600" y="-600" width="2400" height="1100" fill="#0b0d1c"/>
      <rect x="-600" y="330" width="2400" height="140" fill="#10142a"/>
      <rect x="-600" y="470" width="2400" height="130" fill="#161c37"/>
      <rect x="-600" y="600" width="2400" height="800" fill="#1c2444"/>
      ${etoiles}
      <circle cx="862" cy="170" r="92" fill="#f4f4f0" opacity=".05"/><circle cx="862" cy="170" r="68" fill="#f4f4f0" opacity=".07"/>
      <circle cx="862" cy="170" r="46" fill="#f1efdc"/><circle cx="846" cy="158" r="9" fill="#dedcc6"/><circle cx="878" cy="182" r="6" fill="#dedcc6"/><circle cx="872" cy="150" r="4" fill="#dedcc6"/>
      <path d="M-600 800 V560 L-40 600 L110 455 L215 545 L330 415 L470 560 L560 520 V800Z" fill="#242d55"/>
      <path d="M330 415 L375 463 L352 458 L338 478 L322 455 L298 462Z M110 455 L142 483 L122 480 L104 496 L96 470Z" fill="#8f97bd"/>
      <path d="M640 800 L760 520 L870 590 L1000 420 L1120 560 L1230 500 L1800 640 V800Z" fill="#242d55"/>
      <path d="M1000 420 L1046 474 L1020 468 L1004 490 L988 466 L964 470Z" fill="#8f97bd"/>
      <path d="M105 800 L250 640 L318 610 L408 468 L452 440 L508 328 L548 272 L600 142 L668 250 L694 318 L760 386 L790 468 L880 560 L925 640 L1095 800Z" fill="#3a4272"/>
      <path d="M600 142 L668 250 L694 318 L760 386 L790 468 L880 560 L925 640 L1095 800 H690 L735 650 L662 540 L690 440 L615 340 L640 250Z" fill="#2b325a"/>
      <path d="M452 440 L490 520 L430 600 L455 690 L380 800 H250 L330 690 L318 610 L408 468Z" fill="#464f85"/>
      <path d="M600 142 L668 250 L694 318 L660 292 L646 330 L618 282 L590 322 L574 284 L532 310 L548 272Z" fill="#eef0f8"/>
      <path d="M600 142 L668 250 L694 318 L660 292 L646 330 L618 282 L628 232Z" fill="#c3c8e0"/>
      <path d="M760 386 L738 392 L716 380 L726 366Z M452 440 L478 438 L490 462 L466 452Z M880 560 L858 556 L846 542Z" fill="#c3c8e0"/>
      <g class="nuage"><path d="M140 352 h150 a17 17 0 0 0 0-34 h-22 a30 30 0 0 0-56-8 a22 22 0 0 0-36 12 h-36 a15 15 0 0 0 0 30z" fill="#aab2da" opacity=".16"/></g>
      <g class="nuage lent"><path d="M790 318 h190 a15 15 0 0 0 0-30 h-40 a32 32 0 0 0-58-6 a22 22 0 0 0-34 10 h-58 a13 13 0 0 0 0 26z" fill="#aab2da" opacity=".12"/></g>
      ${foret(11, 9, 150, 420, 742, 34, 62, '#1d3b3d', '#152c31')}${foret(31, 8, 790, 1070, 748, 34, 66, '#1d3b3d', '#152c31')}
      <path d="M-600 800 V748 C-60 706 150 762 340 738 C500 718 610 752 780 732 C960 712 1100 762 1800 722 V1400 H-600Z" fill="#12202a"/>
      ${tente(296, 736, '#c8f135', '#8fae22')}${tente(462, 734, '#eef0f8', '#b9bfd8')}
      ${foret(51, 7, -90, 250, 800, 74, 130, '#0f2a2c', '#0a1f23')}${foret(71, 7, 930, 1290, 798, 70, 126, '#0f2a2c', '#0a1f23')}
      <path d="M-600 800 V792 C100 764 300 800 600 786 C900 772 1100 800 1800 776 V1400 H-600Z" fill="#090c14"/>`;
  }

  const drapeau = () => `<g class="drapeau" transform="translate(600 146)"><path d="M0 4 V-52" stroke="#eef0f8" stroke-width="4.500" stroke-linecap="round"/><path class="toile" d="M2 -52 H42 L32 -40 L42 -28 H2Z" fill="#c8f135"/></g>`;

  function camps(etiquettes, fait) {
    return CAMPS.map(([x, y], i) => {
      const droite = cote(i) > 0;
      const atteint = i <= fait;
      let s = `<g class="camp"><circle cx="${x}" cy="${y}" r="${i === 8 ? 13 : 10}" fill="${atteint ? '#c8f135' : '#0d0d11'}" stroke="#c8f135" stroke-width="3"/>`;
      if (i > 0 && i < 8) s += `<text x="${x}" y="${y + 4}" text-anchor="middle" font-size="11" font-weight="800" fill="${atteint ? '#0d0d11' : '#c8f135'}">${i}</text>`;
      if (etiquettes) s += `<text class="lieu" x="${x + (droite ? 22 : -22)}" y="${y + (i === 8 ? 22 : 24)}" text-anchor="${droite ? 'start' : 'end'}">${NOMS[i]}</text>`;
      return s + '</g>';
    }).join('');
  }

  // options : { etiquettes, fait, grimpeurs: [{ camp, sticker, dx }], cadrage }
  function dessiner(hote, options = {}) {
    const { etiquettes = false, fait = -1, grimpeurs = [], cadrage = 'xMidYMax slice' } = options;
    const tetes = typeof AVATAR === 'undefined' ? '' : grimpeurs.map((g, i) => {
      const [x, y] = CAMPS[g.camp];
      return `<g transform="translate(${x + (g.dx || 0)} ${y - 40})"><g class="grimpeur" style="animation-delay:${-i * .7}s">${AVATAR.dessin(g.sticker)}</g></g>`;
    }).join('');
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'montagne');
    svg.setAttribute('viewBox', '0 0 1200 800');
    svg.setAttribute('preserveAspectRatio', cadrage);
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = art()
      + `<path class="piste-fond" d="${sentier()}"/><path class="piste-trait" d="${sentier()}"/>`
      + drapeau() + camps(etiquettes, fait) + tetes;
    hote.prepend(svg);
    return svg;
  }

  return { dessiner, troncon, cote, CAMPS, NOMS };
})();
