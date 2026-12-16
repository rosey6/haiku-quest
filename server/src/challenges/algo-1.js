'use strict';

// Épreuve 1 : « La porte à code » (algorithmique). Exemple de référence du format des épreuves.
// Découverte : somme. Explorateur : filtre et comptage. Expert : somme des nombres pairs sur un gros volume.

const { rngFrom, parseInteger } = require('./util');

function build(seed, difficulty) {
  const rng = rngFrom(seed);
  if (difficulty === 'explorateur') {
    const liste = Array.from({ length: rng.int(15, 20) }, () => rng.int(1, 99));
    const seuil = rng.int(40, 70);
    return {
      statement: `Une porte est verrouillée. Son code est le nombre d'éléments de ta liste qui sont strictement supérieurs à ${seuil}. Construis un programme qui les compte, puis envoie le code.`,
      data: { liste, seuil },
      answer: liste.filter((x) => x > seuil).length,
    };
  }
  if (difficulty === 'expert') {
    const liste = Array.from({ length: 2000 }, () => rng.int(1, 999));
    return {
      statement: 'Une porte est verrouillée. Son code est la somme des nombres PAIRS de ta liste, qui en contient 2 000 : impossible de le faire à la main. Écris un programme, puis envoie le code.',
      data: { liste },
      answer: liste.filter((x) => x % 2 === 0).reduce((s, x) => s + x, 0),
    };
  }
  const liste = Array.from({ length: rng.int(8, 12) }, () => rng.int(1, 99));
  return {
    statement: 'Une porte est verrouillée. Son code est la somme de tous les nombres de ta liste. Construis un programme qui calcule cette somme, puis envoie le code.',
    data: { liste },
    answer: liste.reduce((s, x) => s + x, 0),
  };
}

// Solution de référence, calculée à partir de `data` seul (sert aux tests : l'épreuve est-elle résoluble ?).
function solve(data, difficulty) {
  if (difficulty === 'explorateur') return data.liste.filter((x) => x > data.seuil).length;
  if (difficulty === 'expert') return data.liste.filter((x) => x % 2 === 0).reduce((s, x) => s + x, 0);
  return data.liste.reduce((s, x) => s + x, 0);
}

function check(given, answer) {
  const n = parseInteger(given);
  return n !== null && n === answer;
}

// Trois indices, du plus léger au plus précis. Aucun ne donne la valeur de la réponse.
function hints(difficulty) {
  if (difficulty === 'explorateur') {
    return [
      'Il te faut un compteur qui commence à 0 : une variable, par exemple total.',
      'Parcours la liste avec « pour chaque élément ». À chaque tour, une condition « si nombre > seuil » décide s\'il faut compter ce nombre.',
      'Dans la boucle : si nombre est supérieur au seuil, alors incrémenter total de 1. Après la boucle : envoyer le code total.',
    ];
  }
  if (difficulty === 'expert') {
    return [
      'Même idée qu\'une somme, mais tu n\'ajoutes qu\'une partie des nombres : ceux qui sont pairs.',
      'Un nombre est pair quand le reste de sa division par 2 vaut 0 (bloc « reste de la division »).',
      'Dans la boucle : si (nombre modulo 2) = 0, alors incrémenter total de nombre. Après la boucle : envoyer le code total.',
    ];
  }
  return [
    'Il te faut un compteur qui commence à 0 : une variable, par exemple total.',
    'Parcours la liste avec « pour chaque élément » et ajoute chaque nombre au compteur.',
    'Dans la boucle : incrémenter total de nombre. Après la boucle : envoyer le code total.',
  ];
}

module.exports = {
  id: 'algo-1',
  type: 'algo',
  title: 'La porte à code',
  modes: ['blocs', 'javascript', 'python'],
  maxSeconds: 900,
  build,
  solve,
  check,
  hints,
};
