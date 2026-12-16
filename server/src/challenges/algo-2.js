'use strict';

// Épreuve 2 : « La tour » (algorithmique).
// Découverte : maximum. Explorateur : éléments qui ont un jumeau. Expert : deuxième maximum distinct.

const { rngFrom, parseInteger } = require('./util');

function build(seed, difficulty) {
  const rng = rngFrom(seed);

  if (difficulty === 'explorateur') {
    const liste = Array.from({ length: rng.int(16, 22) }, () => rng.int(1, 99));
    // Ce doublon garantit un résultat non nul ; cette valeur isolée garantit qu'il reste inférieur à la taille.
    liste.push(liste[rng.int(0, liste.length - 1)]);
    liste.push(rng.int(1000, 9999));
    const melangee = rng.shuffle(liste);
    const frequences = new Map();
    for (const valeur of melangee) frequences.set(valeur, (frequences.get(valeur) || 0) + 1);
    const answer = melangee.reduce((total, valeur) => total + (frequences.get(valeur) > 1 ? 1 : 0), 0);
    return {
      statement: 'Pour gravir la tour, compte les éléments de ta liste qui ont au moins un autre élément de même valeur. Chaque élément d’une paire ou d’un groupe compte une fois. Construis un programme, puis envoie le code.',
      data: { liste: melangee },
      answer,
    };
  }

  if (difficulty === 'expert') {
    const liste = Array.from({ length: rng.int(2000, 3000) }, () => rng.int(10, 1_000_000));
    // Deux valeurs distinctes sont garanties, même si toutes les valeurs tirées ensuite sont identiques.
    liste[0] = 1;
    liste[1] = 2;
    const valeursDistinctes = [...new Set(liste)].sort((a, b) => b - a);
    return {
      statement: 'La tour compte de nombreuses marches numérotées dans ta liste. Son code est le deuxième plus grand nombre DISTINCT : si le maximum apparaît plusieurs fois, il ne prend qu’un seul rang. Parcours la liste avec un programme, puis envoie le code.',
      data: { liste },
      answer: valeursDistinctes[1],
    };
  }

  const liste = Array.from({ length: rng.int(8, 12) }, () => rng.int(1, 99));
  return {
    statement: 'Au pied de la tour, une suite de nombres indique ses marches. Son code est le plus grand nombre de ta liste. Construis un programme qui le trouve, puis envoie le code.',
    data: { liste },
    answer: Math.max(...liste),
  };
}

// Solution de référence calculée depuis data seul, avec un parcours différent de build quand c'est possible.
function solve(data, difficulty) {
  const { liste } = data;
  if (difficulty === 'explorateur') {
    let total = 0;
    for (let i = 0; i < liste.length; i++) {
      let occurrences = 0;
      for (let j = 0; j < liste.length; j++) {
        if (liste[j] === liste[i]) occurrences++;
      }
      if (occurrences > 1) total++;
    }
    return total;
  }

  if (difficulty === 'expert') {
    let plusGrand = 0;
    let deuxieme = 0;
    for (const valeur of liste) {
      if (valeur > plusGrand) {
        deuxieme = plusGrand;
        plusGrand = valeur;
      } else if (valeur > deuxieme && valeur < plusGrand) {
        deuxieme = valeur;
      }
    }
    return deuxieme;
  }

  let plusGrand = liste[0];
  for (let i = 1; i < liste.length; i++) {
    if (liste[i] > plusGrand) plusGrand = liste[i];
  }
  return plusGrand;
}

function check(given, answer) {
  const n = parseInteger(given);
  return n !== null && n === answer;
}

// Trois indices progressifs par difficulté, sans donner la réponse numérique.
function hints(difficulty) {
  if (difficulty === 'explorateur') {
    return [
      'Certains éléments ont un jumeau ailleurs dans la liste : il faut comparer les valeurs entre elles.',
      'Utilise deux boucles « pour chaque élément » et une variable de compteur remise à zéro pour chaque valeur.',
      'Pour chaque valeur, recompte les éléments égaux avec la boucle imbriquée ; si le compte dépasse 1, augmente le total de 1.',
    ];
  }
  if (difficulty === 'expert') {
    return [
      'Le deuxième rang doit contenir une valeur différente du maximum : ses doublons ne prennent pas de rang supplémentaire.',
      'Parcours la grande liste avec une boucle et garde deux variables : le plus grand nombre et le deuxième.',
      'Si une valeur dépasse le maximum, décale celui-ci au deuxième rang ; sinon, si elle est entre les deux, actualise le deuxième.',
    ];
  }
  return [
    'Garde en mémoire le plus grand nombre rencontré jusqu’ici dans une variable.',
    'Parcours la liste avec « pour chaque élément » et compare chaque valeur au maximum actuel avec une condition « si ».',
    'Initialise le maximum avec le premier élément ; dans la boucle, remplace-le si la valeur courante est plus grande.',
  ];
}

module.exports = {
  id: 'algo-2',
  type: 'algo',
  title: 'La tour',
  modes: ['blocs', 'javascript', 'python'],
  maxSeconds: 1200,
  build,
  solve,
  check,
  hints,
};
