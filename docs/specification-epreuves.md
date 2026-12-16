# Spécification des épreuves

Ce document dit comment écrire une épreuve du serveur. Une épreuve est un module Node dans `server/src/challenges/<id>.js`. L'exemple de référence est `algo-1.js`. Les tests de conformité `server/test/challenges.contract.test.js` s'appliquent automatiquement à tout module enregistré.

## Rappel des règles du projet

- Le serveur ne reçoit jamais de code à exécuter : il génère les données du joueur à partir d'une graine, calcule lui-même la bonne réponse et compare. Aucun `eval`, aucun `new Function`, aucun `child_process`, aucune exécution du code ou de la requête du joueur.
- La réponse ne sort jamais du serveur : ni dans `statement`, ni dans `data`, ni dans les indices.
- Aucune dépendance npm nouvelle : uniquement Node et `./util.js`.
- Texte en français, ton d'aventure sobre (une porte, un pont, un village, un mur, une tour, un gouffre, un tunnel, un trésor), adapté à un club d'élèves. Pas de données personnelles réelles, pas de contenu sensible.

## Format d'un module

```js
module.exports = {
  id: 'sql-1',              // identique au nom du fichier
  type: 'sql',              // algo | web | sql | crypto | reseau
  title: 'Le registre du village',
  modes: ['sql'],           // parmi : blocs, python, javascript, sql, html, texte
  maxSeconds: 900,          // entier entre 60 et 3600
  build(seed, difficulty),  // -> { statement, data, answer }
  solve(data, difficulty),  // -> la réponse, recalculée à partir de `data` SEUL (pour les tests)
  check(given, answer, difficulty), // -> true / false, jamais d'exception, quel que soit `given`
  hints(difficulty, built), // -> tableau de 3 chaînes
};
```

- `difficulty` vaut `'découverte'`, `'explorateur'` ou `'expert'` (accents compris). Les trois niveaux doivent donner des épreuves **réellement différentes** (énoncé et données), selon le tableau ci-dessous.
- `build` est une fonction pure et déterministe de `(seed, difficulty)`. Utiliser `rngFrom(seed)` de `./util` : jamais `Math.random`, jamais `Date`.
- `statement` : l'énoncé affiché au joueur (au moins 20 caractères, en français).
- `data` : objet JSON pur envoyé au navigateur du joueur (pas de fonction, pas de `undefined`, moins de 200 000 octets). C'est tout ce que le joueur voit.
- `answer` : la bonne réponse, qui reste sur le serveur. Ne jamais l'écrire dans `data`, ni dans une clé nommée `answer`, `solution`, etc.
- `check` doit refuser proprement : `undefined`, `null`, `''`, `{}`, `[]`, `NaN`, `Infinity`, un type inattendu, une chaîne géante. Il borne la taille de ce qu'il parcourt.
- `hints` : trois indices du plus léger au plus précis (« un coup de pouce », « une piste », « presque la solution »). Chacun fait au moins 15 caractères, les trois sont différents, aucun ne contient la réponse exacte. Ils s'adaptent à la difficulté.
- Variété : 30 joueurs différents doivent recevoir au moins 25 jeux de données distincts.

## Les trois difficultés (extrait du catalogue)

| Type | Découverte | Explorateur | Expert |
| --- | --- | --- | --- |
| algo | somme ou tri | filtre et comptage avec boucles | même problème sur un gros volume ou avec une contrainte |
| web | balises et couleurs | mise en page | sélecteurs avancés ou petit script |
| sql | SELECT et WHERE | jointure et regroupement | requête piégée ou sous-requête |
| crypto | César | Base64 ou XOR simple | chiffrement avec une clé à retrouver dans un indice |

## Contrat par type

### algo (`algo-2`, « La tour »)
- Modes : `['blocs', 'javascript', 'python']`. Réponse : un entier. `data` contient une `liste` de nombres (jusqu'à 3 000 éléments en expert).
- Le problème doit rester faisable avec ces blocs seulement : boucle « pour chaque élément », variables, `si` / `sinon`, comparaisons, `et` / `ou` / `non`, addition, soustraction, multiplication, division, reste de la division, arrondi, longueur de la liste, « élément n° i de la liste ».
- Utiliser `parseInteger` de `./util` pour lire la réponse. Voir `algo-1.js`.

### sql (`sql-1` « Le registre du village », `sql-2`, scénario différent au choix : par exemple « Les archives du tunnel »)
- Modes : `['sql']`. Le joueur exécute sa requête dans son navigateur sur une mini-base SQLite créée à partir de `data` ; il envoie **le résultat** (un tableau de lignes), jamais la requête. Le serveur compare ce résultat à celui qu'il a calculé lui-même en JavaScript.
- `data` : `{ tables: [{ name, columns: [{ name, type }], rows: [[...], ...] }], columns: [noms attendus, dans l'ordre], ordered: true|false }`. Types : `INTEGER`, `TEXT`, `REAL`. Noms de tables et de colonnes en minuscules sans accent. Pas plus de 200 lignes au total ; chaque table a une clé `id` entière.
- `answer` : tableau de lignes, chaque ligne étant un tableau de valeurs simples (nombre, chaîne ou `null`). Au moins 1 ligne et au plus 50. Si `ordered` est `false`, l'ordre des lignes ne compte pas ; sinon l'énoncé précise le tri. L'énoncé indique toujours les colonnes attendues et leur ordre.
- `check(given)` : `given` est un tableau de lignes ; il compare cellule par cellule (nombres à 1e-9 près, chaînes exactes après `trim`, `null` égal à `null`), refuse plus de 1 000 lignes ou plus de 20 colonnes, et refuse tout autre type.
- **`referenceSql(data, difficulty)`** : exporter en plus une fonction qui renvoie la requête SQL de référence (une chaîne `SELECT ...`). Un test exécute cette requête sur SQLite et exige le même résultat que `answer` : c'est la preuve que l'énoncé, les données et la réponse sont cohérents. Le SQL doit être standard (SQLite).
- Expert : une requête « piégée » ou une sous-requête (par exemple valeurs NULL, doublons, égalités à départager, `LEFT JOIN`, `HAVING`), avec un énoncé précis qui ne laisse pas d'ambiguïté.

### crypto (`crypto-1` « Un message gravé sur un mur », `crypto-2`)
- Modes : `['texte', 'javascript', 'python']`. Réponse : le message déchiffré (chaîne). `data` : `{ ciphertext, method, note }` où `method` décrit le procédé en français (« décalage de lettres », « Base64 », « XOR avec une clé »...) et `note` ce qui est donné au joueur (le décalage, la clé en hexadécimal...).
- Les messages clairs viennent d'une réserve d'**au moins 60 phrases** (une à deux lignes, en français, sans accents dans le texte clair pour éviter l'ambiguïté, majuscules ou minuscules au choix), choisies par la graine. Le texte clair ne figure jamais dans `data` ni dans l'énoncé.
- `check` compare avec `normalizeText` de `./util` (insensible à la casse, aux accents et aux espaces multiples).
- `crypto-1` : découverte = César avec le décalage donné ; explorateur = Base64 ; expert = chiffrement par clé (Vigenère) où **la clé n'est donnée que dans l'indice 2** (la clé n'est pas la réponse : elle peut apparaître dans l'indice). `crypto-2` : découverte = César sans le décalage (à retrouver par essais) ; explorateur = XOR avec une clé d'un octet donnée en hexadécimal ; expert = Vigenère avec clé plus longue donnée dans l'indice 3. Le résultat du XOR ou du Base64 est présenté sous forme de texte sûr (hexadécimal ou Base64).

### web (`web-1` « Le pont à réparer », `web-2`, scénario différent au choix)
- Mode : `['html']`. Le serveur n'exécute rien : le navigateur du joueur affiche l'aperçu dans un `iframe` isolé, exécute les tests ci-dessous sur l'aperçu, et **révèle un code unique** quand tous passent. Le joueur envoie ce code (chaîne).
- Ces épreuves sont vérifiées côté navigateur : le module porte la propriété **`clientVerified: true`**, et `data.revealCode` contient le code, sans aucune clé nommée `answer`. `solve(data)` renvoie `data.revealCode`. `answer` vaut le même code ; format `XXXX-XXXX` (lettres majuscules sans voyelles ni chiffres ambigus). `check` compare en ignorant la casse et les espaces autour. C'est une limite connue, acceptée : l'organisateur relit les anomalies.
- `data` : `{ files: { html, css, js }, editable: ['html', 'css'], tests: [...], revealCode }`. `files` contient la page de départ **cassée** (au plus 4 000 caractères au total). `js` vaut `''` sauf en expert. Pas de ressource externe (pas d'URL, pas de police, pas de CDN, pas d'image distante).
- Chaque test est un objet : `{ description, selector, count?, text?, styles?, attrs? }`.
  - `selector` : sélecteur CSS qui doit être valide.
  - `count` : nombre exact d'éléments trouvés (entier) ou `{ min, max }` ; par défaut au moins 1.
  - `text` : `{ equals }` ou `{ contains }`, comparé au `textContent` du premier élément, espaces normalisés.
  - `styles` : `{ propriété: valeur }`, comparé au style **calculé** du premier élément (`getComputedStyle`). Écrire les couleurs au format `rgb(r, g, b)` et les longueurs en `px`.
  - `attrs` : `{ attribut: valeur }` sur le premier élément.
- Chaque page de départ doit **échouer à tous les tests concernés par la réparation** et la page réparée les réussir tous. Le module exporte `reference(data, difficulty)` qui renvoie `{ html, css, js }` = une solution qui réussit tous les tests (utile pour la relecture).
- Découverte : balises mal fermées ou mal imbriquées, couleurs. Explorateur : mise en page (flex, marges, centrage). Expert : sélecteurs avancés (`:nth-child`, `>`, `+`, attribut) ou un petit script.

## Tests à écrire

Chaque module a son fichier `server/test/<id>.test.js` : au moins 6 tests qui vérifient ce qui est propre à l'épreuve (formats, cas limites, absence d'ambiguïté, bornes). `npm test` (dans `server/`) doit rester entièrement vert. Les tests de conformité communs ne dispensent pas de ceux-là.
