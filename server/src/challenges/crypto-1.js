'use strict';

// Épreuve de cryptographie 1 : « Un message gravé sur un mur ».
// Découverte : César ; explorateur : Base64 ; expert : Vigenère.

const { rngFrom, normalizeText } = require('./util');

// Réserve de messages d'aventure en français, écrits sans accents pour éviter
// toute ambiguïté lors des transformations lettre par lettre.
const PHRASES = [
  "Le veilleur suit les traces anciennes jusqu'au vieux pont de pierre.",
  "Une lanterne oubliee repose au bord du sentier qui longe la falaise.",
  "Les voyageurs ont cache une carte sous la dalle pres de la tour ronde.",
  "Le chemin du nord traverse un bois calme avant d'atteindre le village.",
  "Au lever du jour, la brume se retire lentement devant la porte de fer.",
  "Un vieux compas indique la direction du passage sous la montagne.",
  "Les pierres du mur portent un signe visible seulement a la lumiere.",
  "Le gardien du pont attend des nouvelles depuis le dernier orage.",
  "Une barque solide est amarree a l'abri des roseaux du petit lac.",
  "La piste des mulets monte entre deux pins jusqu'au refuge de pierre.",
  "Dans la cour silencieuse, une cle rouillee ouvre le coffre du messager.",
  "Le tunnel rejoint la rive apres un long detour sous les collines.",
  "Un corbeau tourne au-dessus du rocher qui marque l'ancien chemin.",
  "Les sentinelles ont quitte la tour avant l'arrivee des voyageurs.",
  "La carte montre un abri discret au dela du ruisseau peu profond.",
  "Chaque marche du vieil escalier mene vers une salle plus claire.",
  "Un feu discret signale le campement au pied des grands sapins.",
  "Le pont de bois resiste encore au vent qui souffle dans le vallon.",
  "Une inscription guide les pas vers la source cachee dans les pierres.",
  "Les cavaliers suivront la riviere jusqu'au moulin abandonne du hameau.",
  "La porte du bastion s'ouvre lorsque la cloche sonne trois fois.",
  "Un ruban bleu attache a une branche indique le bon embranchement.",
  "Les archives du village racontent le passage d'une caravane perdue.",
  "Le sentier contourne le marais et rejoint la route des vieux remparts.",
  "A l'ouest de la tour, les pierres cachent une entree vers le tunnel.",
  "Une halte sous l'auvent protege les cartes de la pluie fine du soir.",
  "Le passeur connait un gue stable a l'endroit ou la rive s'elargit.",
  "Les traces du chariot s'arretent pres d'un grand chene au bord du champ.",
  "Un petit fanal eclaire la galerie qui descend sous les remparts.",
  "Les voyageurs retrouvent leur route en observant les etoiles du nord.",
  "La vieille borne de pierre se dresse au croisement des deux sentiers.",
  "Un paquet de vivres attend les marcheurs dans la cabane du garde.",
  "La route de l'est rejoint le port apres avoir franchi trois collines.",
  "Le mur du jardin cache un passage etroit vers la place du village.",
  "Une cloche lointaine annonce que le pont-levis est enfin abaisse.",
  "Le guide laisse une marque a la craie pres de chaque bifurcation.",
  "La galerie souterraine aboutit derriere la grande salle du chateau.",
  "Les chevaux avancent doucement sur la route couverte de feuilles.",
  "Un cercle de pierres entoure le puits au centre du hameau ancien.",
  "La tour de guet domine le val et ses chemins de traverse.",
  "Le vieux carnet indique une cache pres du pin au tronc fendu.",
  "Les rameurs attendent le signal depuis l'autre cote de la baie.",
  "Une ouverture dans la falaise donne acces a une grotte paisible.",
  "Le messager a laisse son sac pres de la fontaine du marche couvert.",
  "Une ligne gravee dans la pierre montre la direction du refuge voisin.",
  "Le chemin couvert passe sous les remparts et ressort pres du verger.",
  "Les lanternes du port brillent encore au bout de la longue jetee.",
  "Un sentier de sable relie le vieux phare aux maisons du village.",
  "La cle du depot est confiee au veilleur de la porte principale.",
  "Les gardes ont repare la passerelle avant le retour de la caravane.",
  "Une marque ronde sur le mur indique l'entree d'un ancien escalier.",
  "Le vallon abrite un camp tranquille a l'ombre des hautes falaises.",
  "Les voyageurs longent le ruisseau jusqu'a la premiere arche de pierre.",
  "Un coffre de bois attend dans la salle au bout du couloir nord.",
  "Le vent pousse les nuages au-dessus de la tour et du vieux pont.",
  "La route des caravanes passe entre le moulin et la porte du bourg.",
  "Une carte froissee revele un raccourci derriere les grands rochers.",
  "Les pas du veilleur resonnent encore sous la voute du passage.",
  "Le village retrouve son calme lorsque les voyageurs franchissent la porte.",
  "Une petite barque attend sous le saule pres du quai de pierre.",
  "Le chemin du retour suit les balises posees le long de la riviere.",
  "Un vieux fanion flotte au sommet de la tour face aux montagnes.",
  "Les sacs sont ranges a l'abri dans une remise pres de la grande porte.",
  "La galerie rejoint une cour cachee derriere le mur du bastion.",
  "Au bout du sentier, une arche marque l'entree du hameau voisin.",
  "Le guide pose une pierre blanche au pied du panneau de bois.",
  "Les gardiens ouvrent le passage apres avoir reconnu le signal convenu.",
  "Une source claire coule sous le pont a l'ombre des vieux remparts.",
  "Le dernier indice se trouve pres du banc devant la tour ancienne.",
  "La caravane reprend sa route lorsque la pluie cesse sur le plateau.",
  "Un escalier de pierre descend vers le quai protege du vent du large.",
  "La lampe du refuge reste allumee pour guider les marcheurs tardifs.",
  "Les voyageurs trouvent un abri sec au pied du grand mur de pierre.",
  "Un passage discret relie la cour au sentier qui monte vers le phare.",
  "Le veilleur transmet son rapport avant de quitter la porte du bourg.",
];

const VIGENERE_KEYS = [
  'ASTROLABE', 'BOUSSOLE', 'CARAVANE', 'CITADELLE', 'LANTERNE', 'SENTINELLE',
  'PASSAGE', 'BALISE', 'MONTAGNE', 'CAVERNE', 'ECLIPSE', 'RIVIERE',
];

const invalidPhrases = PHRASES.flatMap((phrase, index) => (
  phrase.length < 25 || /[^\x00-\x7F]/.test(phrase) ? [`${index + 1}:${phrase.length}`] : []
));
if (PHRASES.length < 60 || invalidPhrases.length > 0) {
  throw new Error(`Réserve crypto-1 invalide : ${PHRASES.length} phrases, erreurs ${invalidPhrases.join(', ')}.`);
}

function rotateLetters(text, shift) {
  return Array.from(text, (char) => {
    const code = char.charCodeAt(0);
    const base = code >= 65 && code <= 90 ? 65 : code >= 97 && code <= 122 ? 97 : 0;
    return base === 0 ? char : String.fromCharCode(base + ((code - base + shift + 26) % 26));
  }).join('');
}

function vigenere(text, key, direction) {
  let keyIndex = 0;
  return Array.from(text, (char) => {
    const code = char.charCodeAt(0);
    const base = code >= 65 && code <= 90 ? 65 : code >= 97 && code <= 122 ? 97 : 0;
    if (base === 0) return char;
    const keyShift = key.charCodeAt(keyIndex % key.length) - 65;
    keyIndex += 1;
    return String.fromCharCode(base + ((code - base + direction * keyShift + 26) % 26));
  }).join('');
}

function containsTextIgnoreCase(text, search) {
  return typeof text === 'string' && text.toUpperCase().includes(search.toUpperCase());
}

function chooseVigenereCase(rng, statement, method, note) {
  const messageStart = rng.int(0, PHRASES.length - 1);
  const keyStart = rng.int(0, VIGENERE_KEYS.length - 1);

  // Évite qu'une coïncidence fasse apparaître la clé dans le cryptogramme.
  for (let messageOffset = 0; messageOffset < PHRASES.length; messageOffset += 1) {
    const message = PHRASES[(messageStart + messageOffset) % PHRASES.length];
    for (let keyOffset = 0; keyOffset < VIGENERE_KEYS.length; keyOffset += 1) {
      const key = VIGENERE_KEYS[(keyStart + keyOffset) % VIGENERE_KEYS.length];
      const ciphertext = vigenere(message, key, 1);
      if ([statement, ciphertext, method, note].some((text) => containsTextIgnoreCase(text, key))) continue;
      return { message, key, ciphertext };
    }
  }
  throw new Error('Impossible de choisir un texte Vigenere sans exposer sa cle.');
}

function recoverVigenereKey(ciphertext, plaintext) {
  if (typeof ciphertext !== 'string' || typeof plaintext !== 'string' || ciphertext.length !== plaintext.length) return null;
  let keyStream = '';
  for (let index = 0; index < plaintext.length; index += 1) {
    const plainCode = plaintext.charCodeAt(index);
    const cipherCode = ciphertext.charCodeAt(index);
    const plainBase = plainCode >= 65 && plainCode <= 90 ? 65 : plainCode >= 97 && plainCode <= 122 ? 97 : 0;
    const cipherBase = cipherCode >= 65 && cipherCode <= 90 ? 65 : cipherCode >= 97 && cipherCode <= 122 ? 97 : 0;
    if (plainBase === 0) {
      if (ciphertext[index] !== plaintext[index]) return null;
      continue;
    }
    if (cipherBase !== plainBase) return null;
    const shift = (cipherCode - cipherBase - (plainCode - plainBase) + 26) % 26;
    keyStream += String.fromCharCode(65 + shift);
  }

  for (let period = 1; period <= Math.min(20, keyStream.length); period += 1) {
    if (Array.from(keyStream).every((letter, index) => letter === keyStream[index % period])) {
      return keyStream.slice(0, period);
    }
  }
  return null;
}

function vigenereKeyFromHints(hints) {
  if (!Array.isArray(hints) || typeof hints[1] !== 'string') return null;
  const match = hints[1].match(/«\s*([A-Z]{2,20})\s*»/i);
  return match ? match[1].toUpperCase() : null;
}

function build(seed, difficulty) {
  const rng = rngFrom(seed);
  const message = rng.pick(PHRASES);
  if (difficulty === 'explorateur') {
    const ciphertext = Buffer.from(message, 'utf8').toString('base64');
    return {
      statement: 'Dans les archives du vieux mur, un message a été conservé dans un format lisible par machine. Retrouve le texte, puis envoie-le.',
      data: { ciphertext, method: 'Base64', note: 'Le message est encodé en Base64 : décode-le pour lire les archives.' },
      answer: message,
    };
  }
  if (difficulty === 'expert') {
    const statement = 'Un message brouillé est gravé sur le mur d’une ancienne tour. Retrouve le texte lisible et transmets-le au veilleur.';
    const method = 'Chiffrement de Vigenère';
    const note = 'Le texte a été chiffré avec une clé répétée ; les espaces et la ponctuation sont conservés.';
    const { message: expertMessage, ciphertext } = chooseVigenereCase(rng, statement, method, note);
    return {
      statement,
      data: {
        ciphertext,
        method,
        note,
      },
      answer: expertMessage,
    };
  }
  const shift = rng.int(1, 25);
  return {
    statement: 'Sur le mur du vieux pont, un message brouillé indique la prochaine étape du voyage. Retrouve le texte et envoie-le.',
    data: {
      ciphertext: rotateLetters(message, shift),
      method: 'Décalage de lettres',
      note: `Chaque lettre avance de ${shift} rangs vers la droite dans l’alphabet français.`,
    },
    answer: message,
  };
}

function solve(data, difficulty, hints) {
  if (!data || typeof data.ciphertext !== 'string') return null;
  if (difficulty === 'explorateur') {
    try {
      return Buffer.from(data.ciphertext, 'base64').toString('utf8');
    } catch {
      return null;
    }
  }
  if (difficulty === 'expert') {
    const key = vigenereKeyFromHints(hints);
    return key ? vigenere(data.ciphertext, key, -1) : null;
  }
  const match = typeof data.note === 'string' && data.note.match(/avance de (\d{1,2}) rangs/);
  if (!match) return null;
  const shift = Number(match[1]);
  return shift >= 1 && shift <= 25 ? rotateLetters(data.ciphertext, -shift) : null;
}

function check(given, answer) {
  if (typeof given !== 'string' || typeof answer !== 'string' || given.length > 512 || answer.length > 256) return false;
  try {
    return normalizeText(given) === normalizeText(answer);
  } catch {
    return false;
  }
}

function hints(difficulty, built) {
  if (difficulty === 'explorateur') {
    return [
      'Le message est encodé pour être lu par une machine, sans alphabet secret.',
      'Essaie de décoder cette suite avec le format Base64.',
      'La fonction de décodage Base64 de ton langage peut reconstituer le texte d’origine.',
    ];
  }
  if (difficulty === 'expert') {
    const key = built && built.data && recoverVigenereKey(built.data.ciphertext, built.answer);
    return [
      'Les espaces et la ponctuation restent en place ; seules les lettres du texte chiffré avancent dans l’alphabet.',
      `Pour ce message, utilise Vigenère avec la clé « ${key || 'inconnue'} » ; elle se répète sur les lettres.`,
      'La méthode se nomme Vigenère : aligne la clé sur les lettres, puis soustrais ses positions du texte chiffré.',
    ];
  }
  return [
    'Le texte utilise le même alphabet que le français, mais ses lettres ont changé de place.',
    'Un décalage connu permet de revenir en arrière dans l’alphabet.',
    'Pour chaque lettre, recule du nombre de rangs indiqué dans la note, en conservant les espaces.',
  ];
}

module.exports = {
  id: 'crypto-1',
  type: 'crypto',
  title: 'Un message gravé sur un mur',
  modes: ['texte', 'javascript', 'python'],
  maxSeconds: 900,
  build,
  solve,
  check,
  hints,
};
