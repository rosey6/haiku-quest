'use strict';

// Épreuve SQL : « Les archives du tunnel », avec galeries, équipes et relevés.

const { rngFrom } = require('./util');

const GALLERY_NAMES = [
  'Arche-Basse', 'Arche-Haute', 'Balcon-Fendu', 'Bassin-Noir', 'Caverne-Claire', 'Caverne-Ronde',
  'Couloir-aux-Echos', 'Couloir-Bleu', 'Couloir-Long', 'Dalle-Creuse', 'Dome-Est', 'Dome-Ouest',
  'Ecluse-Sèche', 'Faille-Douce', 'Faille-Rousse', 'Galerie-Azur', 'Galerie-Basse', 'Galerie-Centrale',
  'Galerie-Courte', 'Galerie-des-Fossiles', 'Galerie-du-Puits', 'Galerie-Haute', 'Galerie-Lointaine', 'Galerie-Muette',
  'Grotte-aux-Pins', 'Grotte-de-Verre', 'Grotte-Froide', 'Grotte-ronde', 'Nef-de-Pierre', 'Passage-aux-Lampes',
  'Passage-Cendre', 'Passage-du-Cairn', 'Poche-Verte', 'Salle-des-Cartes', 'Salle-du-Carillon', 'Salle-Oblique',
  'Souterrain-Calme', 'Tunnel-Est', 'Tunnel-Profond', 'Voute-des-Mousses', 'Voute-Rouge', 'Puits-aux-Etoiles',
  'Recoin-des-Miroirs', 'Sentier-Souterrain', 'Veine-d-Argile', 'Voute-des-Echos', 'Galerie-des-Quartz', 'Salle-des-Pas',
];
const ROCK_TYPES = [
  'basalte', 'calcaire', 'craie', 'gres', 'schiste', 'quartzite', 'argile', 'marne', 'ardoise', 'granit',
  'silex', 'gypse', 'pierre bleue', 'pierre poreuse', 'pierre tendre', 'roche striee', 'roche polie', 'roche sombre',
  'roche claire', 'roche rouge', 'roche veinee', 'roche feuilletee', 'roche granuleuse', 'roche ancienne',
  'roche sonore', 'roche vitreuse', 'roche humide', 'roche sèche', 'roche magnetique', 'roche clairette',
  'pierre a grains', 'pierre de lune', 'pierre raye', 'pierre d ocre', 'roche en couches', 'roche brune',
];
const RELICS = [
  'jeton de cuivre', 'lampe fendue', 'roue de bois', 'carte effacee', 'bague de pierre', 'clochette sourde',
  'plaque gravee', 'rouleau scelle', 'pointe de fleche', 'bocal vide', 'petit cadran', 'fibule ancienne',
  'clef rouillee', 'bille de verre', 'outil de tailleur', 'medaillon rond', 'morceau de mosaique', 'sifflet d os',
  'amulette de gres', 'perle de nacre', 'marqueur de cuivre', 'fragment de miroir', 'boite de plomb', 'aiguille de bronze',
  'figurine de bois', 'anse de cruche', 'boussole brisee', 'lame courte', 'sceau de cire', 'pierre gravee',
  'bague de fer', 'lampe de veille', 'peigne de corne', 'galet peint', 'pendule ancienne', 'cordon tresse',
  'moule de terre', 'jeton de verre', 'petit tambour', 'tasse ebrechee',
];
const TEAM_NAMES = [
  'Equipe Aurore', 'Equipe Balise', 'Equipe Cairn', 'Equipe Delta', 'Equipe Eclat', 'Equipe Fanal',
  'Equipe Givre', 'Equipe Horizon', 'Equipe Iris', 'Equipe Junon', 'Equipe Kilo', 'Equipe Lichen',
  'Equipe Mica', 'Equipe Nacre', 'Equipe Orion', 'Equipe Pollen', 'Equipe Quartz', 'Equipe Rive',
  'Equipe Silex', 'Equipe Tilleul', 'Equipe Ulysse', 'Equipe Vega', 'Equipe Wapiti', 'Equipe Xanthe',
  'Equipe Yole', 'Equipe Zefir', 'Equipe Boussole', 'Equipe Mistral', 'Equipe Galet', 'Equipe Fougère',
  'Equipe Luciole', 'Equipe Gravier', 'Equipe Pivoine', 'Equipe Rivage', 'Equipe Source', 'Equipe Tournant',
];
const GUIDE_NAMES = [
  'Aline', 'Brahim', 'Celia', 'Dario', 'Eloi', 'Farid', 'Gaelle', 'Hugo', 'Ilham', 'Joris', 'Kenza', 'Loris',
  'Maia', 'Nabil', 'Oceane', 'Perrine', 'Riad', 'Sonia', 'Tarek', 'Uma', 'Violette', 'Wassim', 'Yanis', 'Zora',
  'Amel', 'Benoit', 'Clovis', 'Dounia', 'Esteban', 'Fadwa', 'Gaspard', 'Hiba', 'Ismael', 'Jade', 'Karim', 'Lila',
];

const GALLERY_COLUMNS = [
  { name: 'id', type: 'INTEGER' }, { name: 'nom', type: 'TEXT' }, { name: 'niveau', type: 'INTEGER' },
  { name: 'longueur', type: 'INTEGER' }, { name: 'roche', type: 'TEXT' }, { name: 'statut', type: 'TEXT' },
  { name: 'relique', type: 'TEXT' },
];
const TEAM_COLUMNS = [
  { name: 'id', type: 'INTEGER' }, { name: 'nom', type: 'TEXT' }, { name: 'guide', type: 'TEXT' },
  { name: 'camp', type: 'TEXT' },
];
const EXPLORER_REPORT_COLUMNS = [
  { name: 'id', type: 'INTEGER' }, { name: 'equipe_id', type: 'INTEGER' }, { name: 'galerie_id', type: 'INTEGER' },
  { name: 'metres', type: 'INTEGER' }, { name: 'etat', type: 'TEXT' }, { name: 'annotation', type: 'TEXT' },
];
const EXPERT_REPORT_COLUMNS = [
  { name: 'id', type: 'INTEGER' }, { name: 'galerie_id', type: 'INTEGER' }, { name: 'etat', type: 'TEXT' },
  { name: 'metres', type: 'INTEGER' }, { name: 'annotation', type: 'TEXT' },
];

const SALTS = { découverte: 0x7c1e4b93, explorateur: 0xa534f128, expert: 0x1df068cb };

function table(name, columns, records) {
  return { name, columns, rows: records.map((record) => columns.map((column) => record[column.name])) };
}

function records(data, tableName) {
  const source = data.tables.find((item) => item.name === tableName);
  return source.rows.map((row) => Object.fromEntries(source.columns.map((column, i) => [column.name, row[i]])));
}

function makeGalleries(rng) {
  const names = rng.sample(GALLERY_NAMES, 12);
  const rocks = rng.sample(ROCK_TYPES, 12);
  const relics = rng.sample(RELICS, 12);
  const levelLengths = Array.from({ length: 4 }, () => rng.int(90, 360));
  return Array.from({ length: 12 }, (_, i) => ({
    id: i + 1,
    nom: names[i],
    niveau: Math.floor(i / 3) + 1,
    longueur: i < 3 ? levelLengths[0] : levelLengths[Math.floor(i / 3)],
    roche: rocks[i],
    statut: rng.pick(['ouverte', 'cartographie en cours', 'fermee', 'a sonder']),
    relique: relics[i],
  }));
}

function makeData(tables, columns) {
  return { tables, columns, ordered: true };
}

function build(seed, difficulty) {
  const level = Object.hasOwn(SALTS, difficulty) ? difficulty : 'découverte';
  const rng = rngFrom(((seed >>> 0) ^ SALTS[level]) >>> 0);
  const galleries = makeGalleries(rng);

  if (level === 'explorateur') {
    const teamNames = rng.sample(TEAM_NAMES, 4);
    const guides = rng.sample(GUIDE_NAMES, 4);
    const camps = rng.sample(['Camp du nord', 'Camp des lanternes', 'Camp des fougeres', 'Camp du puits', 'Camp des cartes', 'Camp de la corde'], 4);
    const teams = Array.from({ length: 4 }, (_, i) => ({ id: i + 1, nom: teamNames[i], guide: guides[i], camp: camps[i] }));
    const lowTotal = rng.int(310, 470);
    const highTotal = lowTotal + rng.int(60, 130);
    const totals = [lowTotal, lowTotal, highTotal, highTotal];
    const reports = [];
    let reportId = 1;
    for (const team of teams) {
      const target = totals[team.id - 1];
      const firstMeters = rng.int(20, target - 20);
      reports.push({
        id: reportId++, equipe_id: team.id, galerie_id: rng.int(1, galleries.length), metres: firstMeters,
        etat: 'stable', annotation: rng.pick(['balise lisible', 'paroi sans faille', 'trace relevee', 'retour confirme']),
      });
      reports.push({
        id: reportId++, equipe_id: team.id, galerie_id: rng.int(1, galleries.length), metres: target - firstMeters,
        etat: 'stable', annotation: rng.pick(['croquis verifie', 'mesure recoupee', 'lanterne au sec', 'corde intacte']),
      });
      const extraCount = rng.int(1, 2);
      for (let i = 0; i < extraCount; i++) {
        reports.push({
          id: reportId++, equipe_id: team.id, galerie_id: rng.int(1, galleries.length), metres: rng.int(15, 190),
          etat: rng.pick(['a revoir', 'fragile', 'boueux']), annotation: rng.pick(['releve a refaire', 'echo incertain', 'passage balise']),
        });
      }
    }
    const data = makeData([
      table('galeries', GALLERY_COLUMNS, galleries),
      table('equipes', TEAM_COLUMNS, teams),
      table('releves', EXPLORER_REPORT_COLUMNS, reports),
    ], ['equipe', 'metres_stables']);
    return {
      statement: 'Les équipes ont relevé plusieurs passages dans les galeries. Relie equipes à releves avec releves.equipe_id = equipes.id, puis relie releves à galeries avec releves.galerie_id = galeries.id. Pour chaque équipe, additionne metres seulement lorsque etat = \'stable\'. Colonnes attendues, dans cet ordre : equipe, metres_stables. Trie par metres_stables décroissant, puis par nom d’équipe alphabétique croissant.',
      data,
      answer: solve(data, level),
    };
  }

  if (level === 'expert') {
    const reports = [];
    let reportId = 1;
    // Chaque troisième galerie reste sans relevé ; les autres ont des relevés sûrs ou instables.
    for (const gallery of galleries) {
      if (gallery.id % 3 === 2) {
        reports.push({ id: reportId++, galerie_id: gallery.id, etat: 'instable', metres: rng.int(10, 250), annotation: 'paroi mobile' });
        if (gallery.id === 2) reports.push({ id: reportId++, galerie_id: gallery.id, etat: 'instable', metres: rng.int(10, 250), annotation: 'echo repeté' });
      } else if (gallery.id % 3 === 1) {
        reports.push({ id: reportId++, galerie_id: gallery.id, etat: 'stable', metres: rng.int(10, 250), annotation: 'passage confirme' });
      }
    }
    reports.push({ id: reportId++, galerie_id: 1, etat: null, metres: rng.int(10, 250), annotation: 'etat non renseigne' });
    reports.push({ id: reportId++, galerie_id: null, etat: 'instable', metres: rng.int(10, 250), annotation: 'releve sans galerie' });
    const data = makeData([
      table('galeries', GALLERY_COLUMNS, galleries),
      table('releves', EXPERT_REPORT_COLUMNS, reports),
    ], ['nom', 'niveau', 'longueur']);
    return {
      statement: 'Dans les archives du tunnel, liste les galeries sans aucun relevé dont etat vaut explicitement \'instable\'. Garde aussi les galeries sans relevé. Un relevé sans galerie (galerie_id NULL) ne concerne aucune galerie, et etat NULL ne signifie pas instable. Colonnes attendues, dans cet ordre : nom, niveau, longueur. Trie par niveau croissant, puis longueur décroissante, puis nom alphabétique croissant.',
      data,
      answer: solve(data, level),
    };
  }

  const targetLevel = galleries[0].niveau;
  const data = makeData([table('galeries', GALLERY_COLUMNS, galleries)], ['nom', 'niveau', 'longueur']);
  return {
    statement: `Dans les archives du tunnel, affiche nom, niveau, longueur, dans cet ordre, pour les galeries dont niveau = ${targetLevel}. Trie par longueur décroissante ; en cas d’égalité, trie par nom alphabétique croissant.`,
    data,
    answer: solve(data, level),
  };
}

function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function solve(data, difficulty) {
  const galleries = records(data, 'galeries');
  if (difficulty === 'explorateur') {
    const teams = records(data, 'equipes');
    const reports = records(data, 'releves');
    const galleryIds = new Set(galleries.map((gallery) => gallery.id));
    return teams.map((team) => {
      const total = reports
        .filter((report) => report.equipe_id === team.id && report.etat === 'stable' && galleryIds.has(report.galerie_id))
        .reduce((sum, report) => sum + report.metres, 0);
      return [team.nom, total];
    }).sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]));
  }
  if (difficulty === 'expert') {
    const reports = records(data, 'releves');
    const unstableGalleryIds = new Set(reports.filter((report) => report.galerie_id !== null && report.etat === 'instable').map((report) => report.galerie_id));
    return galleries.filter((gallery) => !unstableGalleryIds.has(gallery.id))
      .sort((a, b) => a.niveau - b.niveau || b.longueur - a.longueur || compareText(a.nom, b.nom))
      .map((gallery) => [gallery.nom, gallery.niveau, gallery.longueur]);
  }
  const targetLevel = galleries[0].niveau;
  return galleries.filter((gallery) => gallery.niveau === targetLevel)
    .sort((a, b) => b.longueur - a.longueur || compareText(a.nom, b.nom))
    .map((gallery) => [gallery.nom, gallery.niveau, gallery.longueur]);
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
    'Le total demandé ne comprend que les mesures des relevés stables.',
    'Fais les deux jointures par leurs identifiants avant de regrouper les résultats par équipe.',
    'Utilise SUM(metres) après avoir filtré etat = stable, puis départage les totaux égaux par nom.',
  ];
  if (difficulty === 'expert') return [
    'Un relevé instable est une ligne qui porte exactement cette valeur dans etat.',
    'Il faut conserver les galeries qui n’ont aucune ligne correspondante dans releves.',
    'Un LEFT JOIN filtré dans ON, puis un test sur l’id du relevé à NULL, conserve ces galeries.',
  ];
  return [
    'Toutes les informations demandées se trouvent dans la table galeries.',
    'La condition porte sur niveau et utilise la valeur précisée dans l’énoncé.',
    'Trie d’abord par longueur décroissante, puis par nom croissant pour les égalités.',
  ];
}

function referenceSql(data, difficulty) {
  if (difficulty === 'explorateur') {
    return "SELECT e.nom AS equipe, SUM(r.metres) AS metres_stables FROM equipes AS e JOIN releves AS r ON r.equipe_id = e.id AND r.etat = 'stable' JOIN galeries AS g ON g.id = r.galerie_id GROUP BY e.id, e.nom ORDER BY metres_stables DESC, e.nom ASC";
  }
  if (difficulty === 'expert') {
    return "SELECT g.nom, g.niveau, g.longueur FROM galeries AS g LEFT JOIN releves AS r ON r.galerie_id = g.id AND r.etat = 'instable' WHERE r.id IS NULL ORDER BY g.niveau ASC, g.longueur DESC, g.nom ASC";
  }
  const galleries = records(data, 'galeries');
  return `SELECT nom, niveau, longueur FROM galeries WHERE niveau = ${galleries[0].niveau} ORDER BY longueur DESC, nom ASC`;
}

module.exports = {
  id: 'sql-2',
  type: 'sql',
  title: 'Les archives du tunnel',
  modes: ['sql'],
  maxSeconds: 900,
  build,
  solve,
  check,
  hints,
  referenceSql,
};
