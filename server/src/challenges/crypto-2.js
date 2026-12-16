'use strict';

// Épreuve de cryptographie 2 : le carnet du passeur.
// Découverte : César à retrouver ; explorateur : XOR sur un octet ; expert : Vigenère.

const { rngFrom, normalizeText } = require('./util');

const PHRASES = [
  "Le passeur garde une lanterne pres du quai lorsque la brume descend.",
  "Les rameurs attendent le signal avant de quitter la rive tranquille.",
  "Une barque de chene repose sous les roseaux du grand lac.",
  "Le carnet du guide indique un passage au pied des falaises grises.",
  "La route longe le fleuve jusqu'au vieux moulin du village voisin.",
  "Une corde solide relie le ponton aux anneaux fixes dans la pierre.",
  "Le veilleur note chaque depart dans son registre de cuir brun.",
  "Les voyageurs suivent les balises placees au bord de la riviere.",
  "Un abri de bois protege les cartes contre la pluie du soir.",
  "Le courant devient calme apres le coude pres du grand rocher.",
  "Une petite voile se leve quand le vent tourne vers le nord.",
  "Le vieux quai conduit au sentier qui remonte vers la tour ronde.",
  "Les bateliers connaissent un gue peu profond derriere les saules.",
  "Le fanal du port reste allume pour les bateaux de passage.",
  "Une carte pliee montre les ilots caches au milieu du lac.",
  "La barque avance sans bruit sous les branches des grands saules.",
  "Un bruit de cloche annonce l'ouverture de la porte du port.",
  "Le passeur range ses outils dans la cabane pres de la rive.",
  "Les pierres du vieux pont emergent lorsque le niveau de l'eau baisse.",
  "Une ligne gravee sur le ponton indique la profondeur du chenal.",
  "Le chemin des berges rejoint la route qui traverse le hameau.",
  "Les caisses de vivres attendent dans un hangar a cote du moulin.",
  "Une balise blanche marque le meilleur endroit pour accoster.",
  "Le guide observe les nuages avant de choisir la traversee.",
  "Les lanternes du quai eclairent les cordages ranges sur les pieux.",
  "Un courant discret entraine la barque vers la rive couverte d'herbe.",
  "La rive du sud abrite un sentier entre les rochers et les pins.",
  "Le carnet ancien raconte les traverses des premiers bateliers.",
  "Une longue passerelle relie le port aux greniers du village.",
  "Les rameurs reprennent leur souffle a l'ombre du grand hangar.",
  "Le brouillard se leve et revele les toits au dela de la baie.",
  "Une chaine rouillee retient encore le vieux bac contre le quai.",
  "Le passeur suit les etoiles lorsque le fanal devient invisible.",
  "Les cordes de rechange sont rangees sous le banc du ponton.",
  "Un escalier de pierre descend jusqu'a la plage du petit port.",
  "La barque du nord transporte les lettres vers le village voisin.",
  "Les volets de la maison du gardien donnent sur le bassin calme.",
  "Une bouee de bois flotte pres de l'entree du chenal profond.",
  "Le sentier cotier traverse un bois avant de rejoindre le port.",
  "Les bateliers attendent la maree pour franchir la barre de sable.",
  "Un abri de pierre protege les voyageurs du vent de la rive.",
  "La vieille cloche sonne lorsque le dernier bateau est amarre.",
  "Le carnet porte une marque ronde pres du nom du hameau.",
  "Les passagers montent a bord apres avoir range leurs sacs.",
  "Une corde nouee au pieu signale que le bac est pret a partir.",
  "Le fleuve contourne les collines avant de rejoindre la mer lointaine.",
  "Les lanternes du passeur guident les barques vers le bon ponton.",
  "Une barriere de bois empeche les chariots de rouler sur la berge.",
  "Le vieux bac traverse encore le lac les jours de grand calme.",
  "Les voyageurs trouvent un banc sec sous l'auvent du petit quai.",
  "Un sentier cache relie la cabane a la tour de guet du port.",
  "Le passeur replie la voile avant d'entrer dans le passage etroit.",
  "Les cartes du grenier sont protegees dans une boite de metal.",
  "Une pierre plate sert de marche entre le bateau et la rive.",
  "Le courant porte les feuilles mortes vers le vieux pont de pierre.",
  "Le gardien ouvre la barriere au retour des dernieres barques.",
  "Un fanion bleu flotte au sommet du mat devant la maison du port.",
  "Les rameurs reconnaissent le rivage grace aux trois grands pins.",
  "Une cache se trouve sous les planches pres du coin du ponton.",
  "Le carnet du passeur reste sec dans une poche de toile epaisse.",
  "Les voyageurs quittent le quai avant que le vent ne se renforce.",
  "Un chemin de galets relie la berge au marche couvert du bourg.",
  "La barque rejoint la rive ouest en suivant les bouees rouges.",
  "Les bateliers rangent les avirons apres la derniere traversee.",
  "Une petite porte ouvre sur la remise des voiles et des cordages.",
  "Le phare du cap eclaire la baie lorsque la nuit tombe sur l'eau.",
  "Le passeur connait une halte calme derriere le coude de la rive.",
  "Une marque de craie indique le quai reserve aux bateaux de secours.",
  "Les sacs de farine sont transportes jusqu'au moulin par le bac.",
  "Le vieux ponton grince sous les pas des voyageurs presses.",
  "Un bol de soupe attend les rameurs dans la cabane du gardien.",
  "Les voiles sechent au soleil sur les murs du hangar du port.",
  "La route du lac rejoint le village apres avoir franchi deux collines.",
  "Un signe grave sur le pieu indique la bonne place pour la barque.",
  "Le veilleur ferme le registre avant de monter dans la tour.",
  "Les voyageurs entendent la cloche depuis l'autre cote de la baie.",
];

const VIGENERE_KEYS = [
  'ASTROLABE', 'BOUSSOLE', 'CARAVANE', 'CITADELLE', 'LANTERNE', 'SENTINELLE',
  'PASSAGE', 'BALISE', 'MONTAGNE', 'CAVERNE', 'ECLIPSE', 'RIVIERE',
];
const PHRASE_SET = new Set(PHRASES);

const invalidPhrases = PHRASES.flatMap((phrase, index) => (
  phrase.length < 25 || /[^\x00-\x7F]/.test(phrase) ? [`${index + 1}:${phrase.length}`] : []
));
if (PHRASES.length < 60 || PHRASE_SET.size !== PHRASES.length || invalidPhrases.length > 0) {
  throw new Error(`Réserve crypto-2 invalide : ${PHRASES.length} phrases, erreurs ${invalidPhrases.join(', ')}.`);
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

function xorToHex(text, byteKey) {
  return Array.from(Buffer.from(text, 'utf8'), (byte) => (byte ^ byteKey).toString(16).padStart(2, '0')).join('');
}

function parseXorKey(note) {
  if (typeof note !== 'string') return null;
  const match = note.match(/clé d'un octet en hexadécimal\s*:\s*([0-9a-f]{2})/i);
  return match ? parseInt(match[1], 16) : null;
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
  if (!Array.isArray(hints) || typeof hints[2] !== 'string') return null;
  const match = hints[2].match(/«\s*([A-Z]{2,20})\s*»/i);
  return match ? match[1].toUpperCase() : null;
}

function caesarCandidates(ciphertext) {
  const matches = new Set();
  for (let shift = 0; shift < 26; shift += 1) {
    const candidate = rotateLetters(ciphertext, -shift);
    if (PHRASE_SET.has(candidate)) matches.add(candidate);
  }
  return Array.from(matches);
}

function build(seed, difficulty) {
  const rng = rngFrom(seed);
  if (difficulty === 'explorateur') {
    const message = rng.pick(PHRASES);
    const byteKey = rng.int(1, 255);
    const ciphertext = xorToHex(message, byteKey);
    return {
      statement: 'Le carnet du passeur contient une ligne brouillée avant la traversée. Retrouve le message qui lui indiquera la bonne rive.',
      data: {
        ciphertext,
        method: "XOR avec une clé d'un octet",
        note: `Clé d'un octet en hexadécimal : ${byteKey.toString(16).padStart(2, '0').toUpperCase()}`,
      },
      answer: message,
    };
  }
  if (difficulty === 'expert') {
    const statement = 'Une note chiffrée a été retrouvée dans la cabine du passeur. Déchiffre-la pour retrouver le prochain point de halte.';
    const method = 'Chiffrement de Vigenère';
    const note = 'Une clé de plusieurs lettres a été répétée ; les espaces et les signes sont conservés.';
    const { message, ciphertext } = chooseVigenereCase(rng, statement, method, note);
    return {
      statement,
      data: {
        ciphertext,
        method,
        note,
      },
      answer: message,
    };
  }

  // Le texte clair appartient a une réserve connue du mécanisme de référence.
  // Le décalage reste à retrouver en essayant les 25 rotations utiles.
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const message = rng.pick(PHRASES);
    const shift = rng.int(1, 25);
    const ciphertext = rotateLetters(message, shift);
    if (caesarCandidates(ciphertext).length === 1) {
      return {
        statement: 'Le carnet du passeur porte une phrase brouillée, mais aucune indication sur son décalage. Essaie les rotations et transmets le texte retrouvé.',
        data: { ciphertext, method: 'Décalage de lettres', note: 'Le décalage est inconnu ; essaie les rotations de l’alphabet.' },
        answer: message,
      };
    }
  }
  throw new Error('Impossible de choisir un message de César non ambigu.');
}

function solve(data, difficulty, hints) {
  if (!data || typeof data.ciphertext !== 'string') return null;
  if (difficulty === 'explorateur') {
    const byteKey = parseXorKey(data.note);
    if (byteKey === null || !/^(?:[0-9a-f]{2})+$/i.test(data.ciphertext)) return null;
    const bytes = Buffer.from(data.ciphertext, 'hex');
    return Buffer.from(Array.from(bytes, (byte) => byte ^ byteKey)).toString('utf8');
  }
  if (difficulty === 'expert') {
    const key = vigenereKeyFromHints(hints);
    return key ? vigenere(data.ciphertext, key, -1) : null;
  }
  const matches = caesarCandidates(data.ciphertext);
  return matches.length === 1 ? matches[0] : null;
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
      'Le cryptogramme est fourni en hexadécimal, avec deux chiffres par octet.',
      'Dans la note, tu trouveras une clé d’un seul octet ; transforme chaque paire avant de lire le texte.',
      'Applique l’opération XOR entre chaque octet du message et la valeur hexadécimale indiquée.',
    ];
  }
  if (difficulty === 'expert') {
    const key = built && built.data && recoverVigenereKey(built.data.ciphertext, built.answer);
    return [
      'La clé contient plusieurs lettres et avance seulement quand tu lis une lettre du texte.',
      'Les caractères qui ne sont pas des lettres ne consomment pas de position dans la clé.',
      `La clé Vigenère de cette note est « ${key || 'inconnue'} » ; soustrais chaque rang de la clé au texte chiffré.`,
    ];
  }
  return [
    'Ce message utilise une rotation simple des lettres dans l’alphabet français.',
    'Il n’y a que vingt-cinq décalages utiles à essayer pour retrouver la phrase.',
    'Teste chaque recul possible et garde celui qui donne une phrase française lisible.',
  ];
}

module.exports = {
  id: 'crypto-2',
  type: 'crypto',
  title: 'Le carnet du passeur',
  modes: ['texte', 'javascript', 'python'],
  maxSeconds: 900,
  build,
  solve,
  check,
  hints,
};
