'use strict';

// Épreuve SQL : « Le registre du village ».
// Les données sont tirées de réserves pour que chaque graine montre un village différent.

const { rngFrom } = require('./util');

const FIRST_NAMES = [
  'Adele', 'Alix', 'Amine', 'Anouk', 'Basile', 'Camille', 'Celia', 'Dalia', 'Elias', 'Emile',
  'Farah', 'Flore', 'Gabriel', 'Hana', 'Idris', 'Ines', 'Jade', 'Jonas', 'Kamil', 'Lina',
  'Lou', 'Mael', 'Malo', 'Mina', 'Nadia', 'Nino', 'Noe', 'Omar', 'Orane', 'Pablo',
  'Rania', 'Remi', 'Salma', 'Sami', 'Talia', 'Theo', 'Yara', 'Younes', 'Zelie', 'Ziad',
  'Ari', 'Binta', 'Dorian', 'Elio', 'Ilyes', 'Leonie', 'Meriem', 'Sohan',
];
const LAST_NAMES = [
  'Aubier', 'Bellerive', 'Boisvert', 'Brumel', 'Cendre', 'Clairmont', 'Colline', 'Derval', 'Dore', 'Eglantier',
  'Fauvel', 'Fresnel', 'Galin', 'Givre', 'Hautbois', 'Jolivet', 'Lacour', 'Lavigne', 'Marceau', 'Mistral',
  'Montel', 'Nerac', 'Orme', 'Perlin', 'Rochefort', 'Roussel', 'Serein', 'Soleil', 'Tisserand', 'Valmont',
  'Vannier', 'Verne', 'Vial', 'Villiers', 'Avelin', 'Bellune', 'Corbin', 'Dumont', 'Leroux', 'Mirabel',
  'Navarre', 'Olivier', 'Perrin', 'Ravel', 'Sablon', 'Tournier', 'Vasseur', 'Zorin',
];
const JOBS = [
  'apiculteur', 'archetiere', 'boulanger', 'brasseur', 'charpentier', 'couturiere', 'dresseur de faucons', 'forgeron',
  'herboriste', 'horlogere', 'illustrateur', 'jardinier', 'luthiere', 'marinier', 'meunier', 'mosaïste',
  'musicienne', 'orfèvre', 'potiere', 'relieur', 'scribe', 'soigneur', 'tisserand', 'veilleurs de phare',
  'vendeuse de cartes', 'vitrier', 'tailleur de pierre', 'gardienne des ruches', 'marchand de graines', 'peintre',
  'messagere', 'menuisier', 'botaniste', 'cordiere', 'graveur', 'cartographe', 'fabricant de lanternes', 'cueilleuse',
];
const HOUSES = [
  'maison aux tuiles bleues', 'maison du vieux puits', 'maison des trois marches', 'maison au toit de cuivre',
  'maison du grand figuier', 'maison des lucioles', 'maison au volet vert', 'maison de la cloche',
  'maison du passage etroit', 'maison aux volets rouges', 'maison des hirondelles', 'maison du cadran solaire',
  'maison de la passerelle', 'maison au four rond', 'maison des deux tours', 'maison du jardin clos',
  'maison de la fontaine', 'maison aux pierres blanches', 'maison du banc de chene', 'maison des graines',
  'maison de la lanterne', 'maison au balcon fleuri', 'maison du moulinet', 'maison du mur peint',
  'maison aux quatre fenêtres', 'maison de la cour calme', 'maison au toit de chaume', 'maison du belvedere',
  'maison des nids', 'maison du vieux chene', 'maison des cordes', 'maison du petit pont',
  'maison de la verriere', 'maison au portail jaune', 'maison des paniers', 'maison du sentier haut',
];
const QUARTERS = [
  'Aubepine', 'Basse-Rive', 'Bois-Doux', 'Brume-Claire', 'Cote-aux-Moulins', 'Dalle-Rousse', 'Eau-Paisible', 'Fleur-de-Pierre',
  'Grand-Orme', 'Haute-Lande', 'Ile-Verte', 'Jardin-Neuf', 'Kiosque', 'Lanterne', 'Marelle', 'Nord-des-Sources',
  'Ormeau', 'Petite-Forge', 'Quai-Long', 'Roche-Tendre', 'Sentier-Bas', 'Tour-Grise', 'Val-Cache', 'Vieux-Mur',
  'Wagonnet', 'Xylophone', 'Yeuse', 'Zeste', 'Cerisier', 'Dune-Basse', 'Eperon', 'Fontaine-Haute',
  'Galet-Rond', 'Hameau-Neuf', 'Iris', 'Jonquille', 'Lilas', 'Mousse', 'Nacre', 'Olive',
];
const FAVORITES = [
  'boussole', 'carnet', 'clochette', 'coupe en bois', 'echarpe', 'etui a plumes', 'grelot', 'lampe a huile',
  'loupe', 'medaillon', 'moulin a vent', 'panier', 'parapluie', 'petite flute', 'pierre lisse', 'ruban',
  'sifflet', 'tablier', 'tasse emaillee', 'toupie', 'voile miniature', 'yoyo', 'aiguille d or', 'boite a epices',
  'carte pliee', 'coquillage', 'des en os', 'epingle doree', 'fil de cuivre', 'graine rare', 'jeton grave', 'masque de theatre',
  'plume bleue', 'roue miniature', 'sac de toile', 'taille-crayon', 'talisman de verre', 'urne miniature', 'vase peint', 'washi ancien',
];
const OBJECT_NAMES = [
  'lanterne pliante', 'clef de cuivre', 'bocal de miel', 'ruban de soie', 'compas de poche', 'pierre a aiguiser', 'rouet miniature', 'sac de farine',
  'flacon de lavande', 'cloche de bronze', 'outil de jardin', 'carte des sentiers', 'boite a musique', 'sifflet de roseau', 'plume de geai', 'bracelet de ficelle',
  'moulinet de bois', 'bourse de cuir', 'tasse de voyage', 'petit miroir', 'pince a linge', 'boussole doree', 'pelle courte', 'tissu brode',
  'etui de velours', 'sablier de poche', 'clou sculpte', 'pierre polie', 'gourde en gres', 'filet de peche', 'aiguille d ivoire', 'panier tresse',
  'bille de verre', 'jeton de cuivre', 'epingle gravee', 'boite de semences', 'cordelette bleue', 'lampe de veille', 'petit tambour', 'rouleau de papier',
  'carillon d etain', 'gants de laine', 'broche en bois', 'carafe claire', 'boite a secrets', 'marque-page de cuir', 'bague de cuivre', 'voile de bateau',
];
const CATEGORIES = [
  'outil', 'souvenir', 'instrument', 'ustensile', 'bijou', 'carte', 'lampe', 'tissu', 'recolte', 'objet ancien',
  'jouet', 'accessoire', 'materiel', 'petit meuble', 'objet de voyage', 'outil de mesure', 'objet sonore', 'recipient',
  'objet grave', 'objet de jardin', 'objet de cuisine', 'objet de peche', 'objet de couture', 'objet de lecture',
  'objet de musique', 'outil fin', 'objet de verre', 'outil de forge', 'objet de bois', 'objet de cuivre', 'objet rare', 'objet de fete',
];

const HABITANT_COLUMNS = [
  { name: 'id', type: 'INTEGER' }, { name: 'prenom', type: 'TEXT' }, { name: 'nom', type: 'TEXT' },
  { name: 'metier', type: 'TEXT' }, { name: 'maison', type: 'TEXT' }, { name: 'quartier', type: 'TEXT' },
  { name: 'objet_favori', type: 'TEXT' }, { name: 'age', type: 'INTEGER' },
];
const OBJET_COLUMNS = [
  { name: 'id', type: 'INTEGER' }, { name: 'habitant_id', type: 'INTEGER' }, { name: 'nom', type: 'TEXT' },
  { name: 'categorie', type: 'TEXT' }, { name: 'etat', type: 'TEXT' }, { name: 'valeur', type: 'INTEGER' },
];

const SALTS = { découverte: 0x91a7c35d, explorateur: 0x32db840f, expert: 0xf05a2c19 };

function makeVillage(seed, difficulty) {
  const rng = rngFrom(((seed >>> 0) ^ SALTS[difficulty]) >>> 0);
  const count = 18;
  const firstNames = rng.sample(FIRST_NAMES, count);
  const lastNames = rng.sample(LAST_NAMES, count);
  const jobs = rng.sample(JOBS, count);
  const houses = rng.sample(HOUSES, count);
  const favorites = rng.sample(FAVORITES, count);
  const quarters = rng.sample(QUARTERS, 6);
  const inhabitants = Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    prenom: firstNames[i],
    nom: lastNames[i],
    metier: jobs[i],
    maison: houses[i],
    quartier: quarters[Math.floor(i / 3)],
    objet_favori: favorites[i],
    age: rng.int(14, 78),
  }));
  return { rng, inhabitants };
}

function table(name, columns, records) {
  return { name, columns, rows: records.map((record) => columns.map((column) => record[column.name])) };
}

function dataFor(inhabitants, objects, columns) {
  const tables = [table('habitants', HABITANT_COLUMNS, inhabitants)];
  if (objects) tables.push(table('objets', OBJET_COLUMNS, objects));
  return { tables, columns, ordered: true };
}

function records(data, tableName) {
  const source = data.tables.find((item) => item.name === tableName);
  return source.rows.map((row) => Object.fromEntries(source.columns.map((column, i) => [column.name, row[i]])));
}

function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sqlText(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function build(seed, difficulty) {
  const level = Object.hasOwn(SALTS, difficulty) ? difficulty : 'découverte';
  const { rng, inhabitants } = makeVillage(seed, level);

  if (level === 'explorateur') {
    // Les 6 quartiers ont respectivement 3, 3, 2, 2, 1 et 1 habitants avec un objet scellé.
    // Plusieurs ont deux objets scellés : il faut compter les habitants distincts après la jointure.
    const eligibleByQuarter = [3, 3, 2, 2, 1, 1];
    const names = rng.sample(OBJECT_NAMES, 24);
    const categories = rng.sample(CATEGORIES, 24);
    const objects = [];
    let objectId = 1;
    for (let q = 0; q < 6; q++) {
      const group = inhabitants.slice(q * 3, q * 3 + 3);
      for (let j = 0; j < group.length; j++) {
        const sealed = j < eligibleByQuarter[q];
        objects.push({
          id: objectId++, habitant_id: group[j].id, nom: names[objectId - 2], categorie: categories[objectId - 2],
          etat: sealed ? 'scelle' : 'fendu', valeur: rng.int(2, 180),
        });
        if (sealed && j === 0) {
          objects.push({
            id: objectId++, habitant_id: group[j].id, nom: names[objectId - 2], categorie: categories[objectId - 2],
            etat: 'scelle', valeur: rng.int(2, 180),
          });
        }
      }
    }
    const data = dataFor(inhabitants, objects, ['quartier', 'nombre_habitants']);
    return {
      statement: 'Le registre relie les habitants à leurs objets par objets.habitant_id = habitants.id. Pour chaque quartier, compte les habitants distincts ayant au moins un objet avec etat = \'scelle\'. Colonnes attendues, dans cet ordre : quartier, nombre_habitants. Trie par nombre_habitants décroissant, puis par quartier alphabétique croissant.',
      data,
      answer: solve(data, level),
    };
  }

  if (level === 'expert') {
    const missing = new Set(rng.sample(inhabitants.map((person) => person.id), 4));
    const names = rng.sample(OBJECT_NAMES, 30);
    const categories = rng.sample(CATEGORIES, 30);
    const objects = [];
    let objectId = 1;
    for (const person of inhabitants) {
      if (missing.has(person.id)) continue;
      const nameIndex = objectId - 1;
      objects.push({
        id: objectId++, habitant_id: person.id, nom: names[nameIndex], categorie: categories[nameIndex],
        etat: rng.pick(['scelle', 'use', 'en transit']), valeur: rng.int(1, 240),
      });
      if (rng.int(0, 1) === 1) {
        const extraIndex = objectId - 1;
        objects.push({
          id: objectId++, habitant_id: person.id, nom: names[extraIndex], categorie: categories[extraIndex],
          etat: rng.pick(['scelle', 'use', 'en transit']), valeur: rng.int(1, 240),
        });
      }
    }
    for (let i = 0; i < 2; i++) {
      const nameIndex = objectId - 1;
      objects.push({
        id: objectId++, habitant_id: null, nom: names[nameIndex], categorie: categories[nameIndex],
        etat: i === 0 ? 'scelle' : null, valeur: rng.int(1, 240),
      });
    }
    const data = dataFor(inhabitants, objects, ['prenom', 'nom', 'metier', 'quartier']);
    return {
      statement: 'Le registre contient des habitants et des objets. Liste les habitants auxquels aucun objet n’est affecté : un objet dont habitant_id vaut NULL n’appartient à personne et ne compte donc pour aucun habitant. Colonnes attendues, dans cet ordre : prenom, nom, metier, quartier. Trie par habitants.id croissant (id n’est pas affiché).',
      data,
      answer: solve(data, level),
    };
  }

  const targetQuarter = inhabitants[0].quartier;
  const data = dataFor(inhabitants, null, ['prenom', 'nom', 'metier', 'maison']);
  return {
    statement: `Le registre du village contient ses habitants. Dans la table habitants, affiche prenom, nom, metier, maison, dans cet ordre. Garde uniquement les lignes où quartier = '${targetQuarter}'. Trie par id croissant (id n’est pas affiché).`,
    data,
    answer: solve(data, level),
  };
}

function solve(data, difficulty) {
  const inhabitants = records(data, 'habitants');
  if (difficulty === 'explorateur') {
    const objects = records(data, 'objets');
    const owners = new Set(objects.filter((item) => item.habitant_id !== null && item.etat === 'scelle').map((item) => item.habitant_id));
    const counts = new Map();
    for (const person of inhabitants) {
      if (owners.has(person.id)) counts.set(person.quartier, (counts.get(person.quartier) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([quarter, number]) => [quarter, number])
      .sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]));
  }
  if (difficulty === 'expert') {
    const objects = records(data, 'objets');
    const owners = new Set(objects.filter((item) => item.habitant_id !== null).map((item) => item.habitant_id));
    return inhabitants.filter((person) => !owners.has(person.id))
      .sort((a, b) => a.id - b.id)
      .map((person) => [person.prenom, person.nom, person.metier, person.quartier]);
  }
  const targetQuarter = inhabitants[0].quartier;
  return inhabitants.filter((person) => person.quartier === targetQuarter)
    .sort((a, b) => a.id - b.id)
    .map((person) => [person.prenom, person.nom, person.metier, person.maison]);
}

function check(given, answer) {
  try {
    if (!Array.isArray(given) || !Array.isArray(answer) || given.length > 1000 || answer.length < 1 || answer.length > 50 || given.length !== answer.length) return false;
    const columnCount = answer[0].length;
    if (!Number.isInteger(columnCount) || columnCount < 1 || columnCount > 20) return false;
    for (let rowIndex = 0; rowIndex < answer.length; rowIndex++) {
      const actual = given[rowIndex];
      const expected = answer[rowIndex];
      if (!Array.isArray(actual) || !Array.isArray(expected) || actual.length !== columnCount || expected.length !== columnCount) return false;
      for (let columnIndex = 0; columnIndex < columnCount; columnIndex++) {
        const a = actual[columnIndex];
        const e = expected[columnIndex];
        if (typeof a === 'string' && a.length > 10000) return false;
        if (typeof a === 'number' && !Number.isFinite(a)) return false;
        if (a === null || typeof a === 'string' || typeof a === 'number') {
          if (e === null) { if (a !== null) return false; }
          else if (typeof e === 'string') { if (typeof a !== 'string' || a.trim() !== e.trim()) return false; }
          else if (typeof e === 'number') { if (typeof a !== 'number' || Math.abs(a - e) > 1e-9) return false; }
          else return false;
        } else return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function hints(difficulty) {
  if (difficulty === 'explorateur') return [
    'Une même personne peut avoir plusieurs objets scellés dans la table objets.',
    'Relie les deux tables avec les identifiants, puis regroupe les lignes selon le quartier.',
    'Compte les habitants distincts par quartier après avoir gardé seulement etat = scelle.',
  ];
  if (difficulty === 'expert') return [
    'Cherche les habitants pour lesquels aucune ligne d’objet ne correspond à leur identifiant.',
    'Une valeur NULL ne correspond à aucun identifiant, même quand les deux côtés sont NULL.',
    'Une sous-requête corrélée NOT EXISTS évite le piège de NOT IN face à une valeur NULL.',
  ];
  return [
    'Commence par choisir uniquement les colonnes demandées dans la table habitants.',
    'La condition de filtre porte sur le quartier indiqué dans ton énoncé.',
    'Ajoute WHERE quartier = la valeur indiquée, puis trie selon id par ordre croissant.',
  ];
}

function referenceSql(data, difficulty) {
  if (difficulty === 'explorateur') {
    return "SELECT h.quartier, COUNT(DISTINCT h.id) AS nombre_habitants FROM habitants AS h JOIN objets AS o ON o.habitant_id = h.id AND o.etat = 'scelle' GROUP BY h.quartier ORDER BY nombre_habitants DESC, h.quartier ASC";
  }
  if (difficulty === 'expert') {
    return 'SELECT h.prenom, h.nom, h.metier, h.quartier FROM habitants AS h WHERE NOT EXISTS (SELECT 1 FROM objets AS o WHERE o.habitant_id = h.id) ORDER BY h.id ASC';
  }
  const inhabitants = records(data, 'habitants');
  return `SELECT prenom, nom, metier, maison FROM habitants WHERE quartier = ${sqlText(inhabitants[0].quartier)} ORDER BY id ASC`;
}

module.exports = {
  id: 'sql-1',
  type: 'sql',
  title: 'Le registre du village',
  modes: ['sql'],
  maxSeconds: 900,
  build,
  solve,
  check,
  hints,
  referenceSql,
};
