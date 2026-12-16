'use strict';

// Épreuve web 2 : « Le gouffre à franchir ».
// Découverte : corriger les balises et les couleurs de la corde. Explorateur : disposer les
// corniches avec flex et des marges. Expert : sélectionner les prises par rang, voisin et attribut.

const { rngFrom } = require('./util');

const CODE_CHARS = 'BCDFGHJKLMNPQRSTVWXZ';
const CODE_PATTERN = /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/;
const COLORS = [
  { abyss: 'rgb(215, 226, 235)', rope: 'rgb(149, 75, 52)', signal: 'rgb(31, 75, 108)', ledge: 'rgb(204, 218, 188)' },
  { abyss: 'rgb(225, 218, 197)', rope: 'rgb(126, 67, 48)', signal: 'rgb(74, 79, 43)', ledge: 'rgb(219, 198, 165)' },
  { abyss: 'rgb(205, 222, 218)', rope: 'rgb(154, 82, 50)', signal: 'rgb(39, 76, 76)', ledge: 'rgb(197, 213, 177)' },
  { abyss: 'rgb(224, 209, 202)', rope: 'rgb(136, 69, 54)', signal: 'rgb(93, 56, 48)', ledge: 'rgb(211, 190, 174)' },
  { abyss: 'rgb(215, 222, 198)', rope: 'rgb(143, 77, 46)', signal: 'rgb(58, 75, 44)', ledge: 'rgb(193, 211, 173)' },
  { abyss: 'rgb(205, 216, 230)', rope: 'rgb(153, 78, 55)', signal: 'rgb(48, 65, 101)', ledge: 'rgb(197, 208, 222)' },
];
const PLACES = ['du Ravin Gris', 'des Trois Pins', 'de la Falaise', 'du Corbeau', 'des Pierres Hautes', 'du Vent'];
const SIGNS = ['lanterne', 'fanion', 'cloche', 'torche', 'miroir', 'sifflet'];

function revealCode(rng) {
  const letters = Array.from({ length: 8 }, () => CODE_CHARS[rng.int(0, CODE_CHARS.length - 1)]);
  return `${letters.slice(0, 4).join('')}-${letters.slice(4).join('')}`;
}

function discoveryScene(rng) {
  const place = rng.pick(PLACES);
  return {
    title: `Le passage ${place} ${rng.int(140, 989)}`,
    place,
    steps: Array.from({ length: rng.int(3, 5) }, (_, i) => `Nœud ${i + 1} — corde ${rng.int(10, 99)}`),
    signal: `La ${rng.pick(SIGNS)} indique le bord sûr ${rng.int(10, 99)}.`,
    colors: rng.pick(COLORS),
  };
}

function explorerScene(rng) {
  const place = rng.pick(PLACES);
  return {
    title: `Les corniches ${place} ${rng.int(140, 989)}`,
    place,
    ledges: Array.from({ length: rng.int(3, 6) }, (_, i) => `Corniche ${i + 1} — balise ${rng.int(10, 99)}`),
    gap: rng.int(13, 29),
    topMargin: rng.int(13, 31),
    sideMargin: rng.int(6, 18),
  };
}

function expertScene(rng) {
  const place = rng.pick(PLACES);
  const holds = Array.from({ length: rng.int(4, 6) }, (_, i) => ({
    label: `Prise ${i + 1} — marque ${rng.int(10, 99)}`,
    kind: i === 0 ? 'anchor' : 'rock',
  }));
  return {
    title: `Le sentier ${place} ${rng.int(140, 989)}`,
    place,
    holds,
    level: rng.int(2, 8),
    colors: rng.pick(COLORS),
  };
}

function discoveryBrokenHtml(scene) {
  return `<section class="gorge"><header><h2>${scene.title}</h2></header><p class="intro">Franchis ${scene.place} en suivant la corde.</p><ul class="steps">${scene.steps.map((x) => `<div class="step">${x}</div>`).join('')}</ul><p class="signal">${scene.signal}</p><div class="controls"><a class="route" href="#">Voir la rive</a><span><button class="launch" data-action="launch">Lancer la corde</button></span></div></section>`;
}

function discoveryReferenceHtml(scene) {
  return `<section class="gorge"><h1>${scene.title}</h1><p class="intro">Franchis ${scene.place} en suivant la corde.</p><ol class="steps">${scene.steps.map((x) => `<li class="step">${x}</li>`).join('')}</ol><p class="signal">${scene.signal}</p><div class="controls"><a class="route" href="#">Voir la rive</a><button class="launch" data-action="launch">Lancer la corde</button></div></section>`;
}

function explorerHtml(scene) {
  return `<main class="gorge"><h1>${scene.title}</h1><p class="intro">Relie les corniches pour rejoindre ${scene.place}.</p><section class="leap">${scene.ledges.map((x) => `<article class="ledge"><h2>${x}</h2><p>Prise solide</p></article>`).join('')}</section><p class="signal">Garde le saut au centre de l'écran.</p></main>`;
}

function expertBrokenHtml(scene) {
  return `<section class="gorge" data-ready="false" data-level="${scene.level}"><header><h2>${scene.title}</h2></header><p class="intro">Les prises sûres longent ${scene.place}.</p><div class="trail">${scene.holds.map((x) => `<span class="hold" data-kind="${x.kind}">${x.label}</span>`).join('')}</div></section>`;
}

function expertReferenceHtml(scene) {
  return `<section class="gorge" data-ready="true" data-level="${scene.level}"><h1>${scene.title}</h1><p class="intro">Les prises sûres longent ${scene.place}.</p><ol class="trail">${scene.holds.map((x) => `<li class="hold" data-kind="${x.kind}">${x.label}</li>`).join('')}</ol></section>`;
}

function testsFor(scene, difficulty) {
  if (difficulty === 'explorateur') {
    return [
      { description: 'Les corniches sont disposées avec flex', selector: 'section.leap', styles: { display: 'flex', 'justify-content': 'center', 'align-items': 'center' } },
      { description: 'Un espace régulier sépare les corniches', selector: 'section.leap', styles: { gap: `${scene.gap}px` } },
      { description: 'Le saut commence après une marge supérieure', selector: 'section.leap', styles: { 'margin-top': `${scene.topMargin}px` } },
      { description: 'Chaque corniche garde une marge latérale', selector: 'article.ledge', count: scene.ledges.length, styles: { 'margin-left': `${scene.sideMargin}px`, 'margin-right': `${scene.sideMargin}px` } },
      { description: 'Le parcours est centré dans la gorge', selector: 'main.gorge', styles: { 'text-align': 'center' } },
    ];
  }
  if (difficulty === 'expert') {
    return [
      { description: 'La deuxième prise est un enfant direct au bon rang', selector: 'ol.trail > li:nth-child(2)', count: 1, text: { equals: scene.holds[1].label } },
      { description: 'La prise ancre se distingue par son attribut', selector: 'ol.trail > li[data-kind="anchor"]', count: 1, text: { equals: scene.holds[0].label } },
      { description: 'La prise après l’ancre reçoit la couleur de corde', selector: 'ol.trail > li[data-kind="anchor"] + li', styles: { color: scene.colors.rope } },
      { description: 'Le deuxième rang prend la couleur de corniche', selector: 'ol.trail > li:nth-child(2)', styles: { 'background-color': scene.colors.ledge } },
      { description: 'Le sentier ouvert garde son niveau', selector: 'section.gorge[data-ready="true"]', count: 1, attrs: { 'data-level': String(scene.level) } },
      { description: 'Le titre principal précède le texte de parcours', selector: 'section.gorge > h1 + p.intro', text: { contains: scene.place } },
    ];
  }
  return [
    { description: 'Le titre de la gorge est un titre principal', selector: 'section.gorge > h1', count: 1, text: { equals: scene.title } },
    { description: 'Chaque nœud est une prise de la liste ordonnée', selector: 'ol.steps > li.step', count: scene.steps.length, text: { equals: scene.steps[0] } },
    { description: 'Le bouton suit immédiatement le lien de rive', selector: '.controls > a.route + button.launch[data-action="launch"]', count: 1, attrs: { 'data-action': 'launch' } },
    { description: 'Le fond de la gorge reprend sa teinte', selector: 'section.gorge', styles: { 'background-color': scene.colors.abyss } },
    { description: 'Le signal reprend la couleur de la corde', selector: '.signal', styles: { color: scene.colors.rope } },
    { description: 'Les prises reprennent la couleur des nœuds', selector: 'li.step', styles: { 'background-color': scene.colors.ledge } },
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
    css = 'main.gorge { text-align: left; } .leap { display: block; justify-content: flex-start; align-items: flex-start; gap: 0px; margin-top: 0px; } .ledge { margin-left: 0px; margin-right: 0px; }';
    statement = `Les corniches ${scene.place} sont mal disposées. Utilise flex pour aligner ${scene.ledges.length} prises, centre le saut et règle les marges selon les tests. Relève le code quand l'aperçu est réparé.`;
  } else if (difficulty === 'expert') {
    scene = expertScene(rng);
    html = expertBrokenHtml(scene);
    css = '.trail > span { color: rgb(0, 0, 0); } .hold { background-color: rgb(255, 255, 255); }';
    statement = `Le sentier ${scene.place} est balisé par des prises difficiles à repérer. Répare la liste et utilise des sélecteurs avancés : rang, enfant direct, voisin et attribut. Relève le code quand les tests passent.`;
  } else {
    scene = discoveryScene(rng);
    html = discoveryBrokenHtml(scene);
    css = 'section.gorge { background-color: rgb(255, 0, 0); } .signal { color: rgb(0, 0, 0); } .step { background-color: rgb(255, 255, 255); }';
    statement = `Le passage ${scene.place} est abîmé. Répare les balises du titre, de la liste et de la commande, puis rétablis les couleurs de la gorge et de la corde. Relève le code après validation de l'aperçu.`;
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
      'Place les corniches dans une rangée flexible avec display:flex.',
      'Centre les prises avec justify-content et align-items.',
      'Les tests indiquent le gap et les marges à régler en pixels.',
    ];
  }
  if (difficulty === 'expert') {
    return [
      'Les prises doivent être des éléments enfants d’une liste ordonnée.',
      'Le rang d’une prise se cible avec :nth-child(n).',
      'Combine l’attribut data-kind avec le voisin adjacent pour viser la corde.',
    ];
  }
  return [
    'Observe les éléments qui composent le titre et la liste des nœuds.',
    'Une liste ordonnée contient des prises li, rangées dans le bon ordre.',
    'Le lien et le bouton doivent être voisins ; les tests donnent aussi les couleurs.',
  ];
}

function reference(data, difficulty) {
  const scene = data.scene;
  if (difficulty === 'explorateur') {
    return {
      html: explorerHtml(scene),
      css: `main.gorge { text-align: center; } .leap { display: flex; justify-content: center; align-items: center; flex-wrap: wrap; gap: ${scene.gap}px; margin-top: ${scene.topMargin}px; } .ledge { margin-left: ${scene.sideMargin}px; margin-right: ${scene.sideMargin}px; }`,
      js: '',
    };
  }
  if (difficulty === 'expert') {
    return {
      html: expertReferenceHtml(scene),
      css: `section.gorge[data-ready="true"] > ol.trail > li:nth-child(2) { background-color: ${scene.colors.ledge}; } .trail > li[data-kind="anchor"] { color: ${scene.colors.signal}; } .trail > li[data-kind="anchor"] + li { color: ${scene.colors.rope}; }`,
      js: '',
    };
  }
  return {
    html: discoveryReferenceHtml(scene),
    css: `section.gorge { background-color: ${scene.colors.abyss}; } .signal { color: ${scene.colors.rope}; } li.step { background-color: ${scene.colors.ledge}; }`,
    js: '',
  };
}

module.exports = {
  id: 'web-2',
  type: 'web',
  title: 'Le gouffre à franchir',
  modes: ['html'],
  maxSeconds: 900,
  clientVerified: true,
  build,
  solve,
  check,
  hints,
  reference,
};
