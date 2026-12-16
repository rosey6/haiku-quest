'use strict';

// Épreuve web 1 : « Le pont à réparer ».
// Découverte : réparer la structure HTML et les teintes. Explorateur : organiser le tablier
// avec flex, des marges et du centrage. Expert : cibler des éléments avec des sélecteurs avancés.

const { rngFrom } = require('./util');

const CODE_CHARS = 'BCDFGHJKLMNPQRSTVWXZ';
const CODE_PATTERN = /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/;
const PALETTES = [
  { deck: 'rgb(190, 226, 235)', signal: 'rgb(28, 76, 112)', plank: 'rgb(211, 165, 111)', accent: 'rgb(184, 91, 51)' },
  { deck: 'rgb(205, 229, 198)', signal: 'rgb(40, 89, 60)', plank: 'rgb(190, 142, 91)', accent: 'rgb(133, 75, 42)' },
  { deck: 'rgb(226, 216, 190)', signal: 'rgb(92, 68, 39)', plank: 'rgb(176, 125, 77)', accent: 'rgb(143, 72, 45)' },
  { deck: 'rgb(199, 218, 232)', signal: 'rgb(39, 67, 99)', plank: 'rgb(205, 157, 101)', accent: 'rgb(160, 81, 47)' },
  { deck: 'rgb(219, 228, 189)', signal: 'rgb(62, 82, 35)', plank: 'rgb(181, 137, 88)', accent: 'rgb(150, 78, 43)' },
  { deck: 'rgb(226, 207, 197)', signal: 'rgb(92, 54, 43)', plank: 'rgb(198, 149, 96)', accent: 'rgb(166, 76, 49)' },
];
const PLACES = ['des Brumes', 'du Pin', 'des Roches', 'du Moulin', 'des Aulnes', 'de la Lune'];
const WORDS = ['vigie', 'balise', 'lanterne', 'fanion', 'repère', 'cloche'];

function revealCode(rng) {
  const letters = Array.from({ length: 8 }, () => CODE_CHARS[rng.int(0, CODE_CHARS.length - 1)]);
  return `${letters.slice(0, 4).join('')}-${letters.slice(4).join('')}`;
}

function discoveryScene(rng) {
  const place = rng.pick(PLACES);
  return {
    title: `La passerelle ${place} ${rng.int(120, 989)}`,
    place,
    planks: Array.from({ length: rng.int(3, 5) }, (_, i) => `Planche ${i + 1} — repère ${rng.int(10, 99)}`),
    signal: `La ${rng.pick(WORDS)} porte le signe ${rng.int(10, 99)}.`,
    colors: rng.pick(PALETTES),
  };
}

function explorerScene(rng) {
  const place = rng.pick(PLACES);
  return {
    title: `Le tablier ${place} ${rng.int(120, 989)}`,
    place,
    cards: Array.from({ length: rng.int(3, 6) }, (_, i) => `Dalle ${i + 1} — borne ${rng.int(10, 99)}`),
    gap: rng.int(12, 28),
    topMargin: rng.int(14, 32),
    sideMargin: rng.int(5, 17),
  };
}

function expertScene(rng) {
  const place = rng.pick(PLACES);
  const markers = Array.from({ length: rng.int(4, 6) }, (_, i) => ({
    label: `Repère ${i + 1} — borne ${rng.int(10, 99)}`,
    kind: i === 0 ? 'keystone' : 'stone',
  }));
  return {
    title: `Le passage ${place} ${rng.int(120, 989)}`,
    place,
    markers,
    highlight: rng.pick(PALETTES).accent,
    anchorColor: rng.pick(PALETTES).signal,
    signal: `La sortie est au repère ${rng.int(10, 99)}.`,
  };
}

function discoveryBrokenHtml(scene) {
  return `<main class="bridge"><header><h2>${scene.title}</h2></header><p class="intro">Le vieux pont mène vers ${scene.place}.</p><ul class="planks">${scene.planks.map((x) => `<div class="plank">${x}</div>`).join('')}</ul><p class="signal">${scene.signal}</p><div class="controls"><a class="crossing" href="#">Voir l'autre rive</a><span><button class="repair" data-action="repair">Réparer le pont</button></span></div></main>`;
}

function discoveryReferenceHtml(scene) {
  return `<main class="bridge"><h1>${scene.title}</h1><p class="intro">Le vieux pont mène vers ${scene.place}.</p><ul class="planks">${scene.planks.map((x) => `<li class="plank">${x}</li>`).join('')}</ul><p class="signal">${scene.signal}</p><div class="controls"><a class="crossing" href="#">Voir l'autre rive</a><button class="repair" data-action="repair">Réparer le pont</button></div></main>`;
}

function explorerHtml(scene) {
  return `<main class="bridge"><h1>${scene.title}</h1><p class="intro">Aligne les dalles pour rejoindre ${scene.place}.</p><section class="crossing">${scene.cards.map((x) => `<article class="bridge-card"><h2>${x}</h2><p>À poser sur le tablier</p></article>`).join('')}</section><p class="signal">Le centre du tablier doit rester dégagé.</p></main>`;
}

function expertBrokenHtml(scene) {
  return `<main class="bridge"><h2>${scene.title}</h2><p class="signal">${scene.signal}</p><div class="route" data-state="sealed">${scene.markers.map((x) => `<span class="marker" data-kind="${x.kind}">${x.label}</span>`).join('')}</div></main>`;
}

function expertReferenceHtml(scene) {
  return `<main class="bridge"><h1>${scene.title}</h1><p class="signal">${scene.signal}</p><ol class="route" data-state="ready">${scene.markers.map((x) => `<li class="marker" data-kind="${x.kind}">${x.label}</li>`).join('')}</ol></main>`;
}

function testsFor(scene, difficulty) {
  if (difficulty === 'explorateur') {
    return [
      { description: 'Les dalles forment une rangée flexible centrée', selector: 'section.crossing', styles: { display: 'flex', 'justify-content': 'center', 'align-items': 'center' } },
      { description: 'Les dalles gardent leur espacement', selector: 'section.crossing', styles: { gap: `${scene.gap}px` } },
      { description: 'Le tablier donne une marge au-dessus des dalles', selector: 'section.crossing', styles: { 'margin-top': `${scene.topMargin}px` } },
      { description: 'Chaque dalle garde sa marge latérale', selector: 'article.bridge-card', count: scene.cards.length, styles: { 'margin-left': `${scene.sideMargin}px`, 'margin-right': `${scene.sideMargin}px` } },
      { description: 'Le titre et le signal sont centrés sur le tablier', selector: 'main.bridge', styles: { 'text-align': 'center' } },
    ];
  }
  if (difficulty === 'expert') {
    return [
      { description: 'Le deuxième repère est une borne directe de la liste', selector: 'ol.route > li:nth-child(2)', count: 1, text: { equals: scene.markers[1].label } },
      { description: 'La borne de départ porte son attribut de type', selector: 'ol.route > li[data-kind="keystone"]', count: 1, text: { equals: scene.markers[0].label } },
      { description: 'Le repère suivant la borne reçoit la couleur de parcours', selector: 'ol.route > li:nth-child(2) + li', styles: { color: scene.highlight } },
      { description: 'La borne de départ reçoit sa couleur propre', selector: 'ol.route > li[data-kind="keystone"]', styles: { color: scene.anchorColor } },
      { description: 'La liste ouverte contient tous les repères', selector: 'ol.route[data-state="ready"] > li', count: scene.markers.length },
      { description: 'Le signal annonce le prochain repère', selector: 'main.bridge > h1 + p.signal', text: { equals: scene.signal } },
    ];
  }
  return [
    { description: 'Le titre du pont est un titre principal', selector: 'main.bridge > h1', count: 1, text: { equals: scene.title } },
    { description: 'Chaque planche est un élément de la liste', selector: 'ul.planks > li.plank', count: scene.planks.length, text: { equals: scene.planks[0] } },
    { description: 'Le bouton suit le lien de traversée', selector: '.controls > a.crossing + button.repair[data-action="repair"]', count: 1, attrs: { 'data-action': 'repair' } },
    { description: 'Le tablier reprend la couleur de la rivière', selector: 'main.bridge', styles: { 'background-color': scene.colors.deck } },
    { description: 'Le signal reprend la couleur de la balise', selector: '.signal', styles: { color: scene.colors.signal } },
    { description: 'Les planches reprennent la teinte du bois', selector: 'li.plank', styles: { 'background-color': scene.colors.plank } },
  ];
}

function build(seed, difficulty) {
  const rng = rngFrom(seed);
  const code = revealCode(rng);
  let scene;
  let html;
  let css;
  let statement;
  if (difficulty === 'explorateur') {
    scene = explorerScene(rng);
    html = explorerHtml(scene);
    css = 'main.bridge { text-align: left; } .crossing { display: block; justify-content: flex-start; align-items: flex-start; gap: 0px; margin-top: 0px; } .bridge-card { margin-left: 0px; margin-right: 0px; }';
    statement = `Le tablier ${scene.place} est en désordre. Utilise flex pour aligner ${scene.cards.length} dalles, centre le passage et règle les marges indiquées par les tests. Quand l'aperçu réussit, relève le code.`;
  } else if (difficulty === 'expert') {
    scene = expertScene(rng);
    html = expertBrokenHtml(scene);
    css = '.route > span { color: rgb(0, 0, 0); } .signal { color: rgb(0, 0, 0); }';
    statement = `Le passage ${scene.place} cache ses repères. Répare la liste et cible ses bornes avec des sélecteurs avancés : enfant direct, rang, voisin et attribut. Relève le code quand tous les tests passent.`;
  } else {
    scene = discoveryScene(rng);
    html = discoveryBrokenHtml(scene);
    css = 'main.bridge { background-color: rgb(255, 0, 0); } .signal { color: rgb(0, 0, 0); } .plank { background-color: rgb(255, 255, 255); }';
    statement = `La passerelle ${scene.place} est abîmée. Répare les balises du titre, de la liste et de la commande, puis rétablis les couleurs du pont. Relève le code quand l'aperçu valide chaque réparation.`;
  }
  const data = {
    files: { html, css, js: '' },
    editable: ['html', 'css'],
    tests: testsFor(scene, difficulty),
    revealCode: code,
    scene,
  };
  return { statement, data, answer: code };
}

function solve(data) {
  return data && typeof data.revealCode === 'string' ? data.revealCode : '';
}

function check(given, answer) {
  if (typeof given !== 'string' || given.length > 32 || typeof answer !== 'string') return false;
  const candidate = given.trim().toUpperCase();
  const expected = answer.trim().toUpperCase();
  return CODE_PATTERN.test(candidate) && CODE_PATTERN.test(expected) && candidate === expected;
}

function hints(difficulty) {
  if (difficulty === 'explorateur') {
    return [
      'Une rangée de dalles se construit avec display:flex sur leur conteneur.',
      'Pense à justify-content et align-items pour placer les dalles au centre.',
      'Les tests donnent les valeurs de gap et de marge à reprendre en pixels.',
    ];
  }
  if (difficulty === 'expert') {
    return [
      'La route doit devenir une vraie liste ordonnée avec des repères enfants.',
      'Le deuxième repère se cible par son rang dans la liste.',
      'Combine enfant direct, voisin adjacent et attribut pour viser les bonnes bornes.',
    ];
  }
  return [
    'Regarde la nature des enfants attendus dans le titre et la liste du pont.',
    'Une liste de planches contient des éléments de liste, pas des blocs quelconques.',
    'Le lien et le bouton doivent être voisins ; les tests indiquent aussi les teintes attendues.',
  ];
}

function reference(data, difficulty) {
  const scene = data.scene;
  if (difficulty === 'explorateur') {
    return {
      html: explorerHtml(scene),
      css: `main.bridge { text-align: center; } .crossing { display: flex; justify-content: center; align-items: center; flex-wrap: wrap; gap: ${scene.gap}px; margin-top: ${scene.topMargin}px; } .bridge-card { margin-left: ${scene.sideMargin}px; margin-right: ${scene.sideMargin}px; }`,
      js: '',
    };
  }
  if (difficulty === 'expert') {
    return {
      html: expertReferenceHtml(scene),
      css: `.route[data-state="ready"] > li:nth-child(2) + li { color: ${scene.highlight}; } .route > li[data-kind="keystone"] { color: ${scene.anchorColor}; }`,
      js: '',
    };
  }
  return {
    html: discoveryReferenceHtml(scene),
    css: `main.bridge { background-color: ${scene.colors.deck}; } .signal { color: ${scene.colors.signal}; } li.plank { background-color: ${scene.colors.plank}; }`,
    js: '',
  };
}

module.exports = {
  id: 'web-1',
  type: 'web',
  title: 'Le pont à réparer',
  modes: ['html'],
  maxSeconds: 900,
  clientVerified: true,
  build,
  solve,
  check,
  hints,
  reference,
};
