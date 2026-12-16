'use strict';
// Le mémo : des rappels de syntaxe, choisis selon l'épreuve. Ce ne sont pas des indices (aucun coût, aucune
// solution) : les exemples portent volontairement sur d'autres sujets que les défis.
const MEMO = (() => {
  const FICHES = {
    Blocs: [
      ['Ranger une valeur', 'définir score à 0', 'Une variable garde une valeur que tu peux changer. Catégorie « Variables ».'],
      ['Ajouter à une variable', 'incrémenter score de 1', 'Ajoute le nombre donné à la valeur actuelle.'],
      ['Parcourir une liste', 'pour chaque élément fruit dans la liste …\n  faire …', 'Les blocs placés dedans sont répétés pour chaque élément. Catégorie « Boucles ».'],
      ['Décider', 'si  âge ≥ 18\n  faire …', 'Les blocs ne s\'exécutent que si la condition est vraie. Catégorie « Logique ».'],
      ['Donner ta réponse', 'envoyer le code …', 'Branche une valeur dans ce bloc, sinon rien ne part.'],
    ],
    JavaScript: [
      ['Variable', 'let score = 0;\nscore = score + 5;', 'let crée une variable que tu peux modifier.'],
      ['Parcourir une liste', 'for (const fruit of fruits) {\n  // une fois par fruit\n}', ''],
      ['Condition', 'if (age >= 18) {\n  …\n} else {\n  …\n}', '=== teste l\'égalité, !== la différence.'],
      ['Reste d\'une division', '17 % 5   // vaut 2', 'Pratique pour savoir si un nombre est pair : n % 2 === 0.'],
      ['Texte', 'mot.length\nmot[0]\nmot.toUpperCase()', 'Longueur, première lettre, majuscules.'],
      ['Donner ta réponse', 'envoyer(resultat);', 'À appeler à la fin du programme.'],
    ],
    Python: [
      ['Variable', 'score = 0\nscore = score + 5', ''],
      ['Parcourir une liste', 'for fruit in fruits:\n    print(fruit)', 'Le décalage (4 espaces) indique ce qui est dans la boucle.'],
      ['Condition', 'if age >= 18:\n    …\nelse:\n    …', '== teste l\'égalité, != la différence.'],
      ['Reste d\'une division', '17 % 5   # vaut 2', ''],
      ['Texte', 'len(mot)\nmot[0]\nmot.upper()', 'Longueur, première lettre, majuscules.'],
      ['Donner ta réponse', 'envoyer(resultat)', 'À appeler à la fin du programme.'],
    ],
    Chiffrement: [
      ['Décalage (César)', 'A B C D E …  décalés de 3\nD E F G H …', 'Pour déchiffrer, on recule du même nombre de rangs. Après Z, on revient à A.'],
      ['Mot-clé (Vigenère)', 'message : B O N J O U R\nclé     : C L E C L E C', 'Chaque lettre de la clé donne son propre décalage : A = 0, B = 1, C = 2…'],
      ['Lettre ↔ numéro en JavaScript', "'C'.charCodeAt(0) - 65   // 2\nString.fromCharCode(65 + 2)  // 'C'", 'Pour les minuscules, le repère est 97.'],
      ['Lettre ↔ numéro en Python', "ord('C') - 65   # 2\nchr(65 + 2)     # 'C'", 'Pour les minuscules, le repère est 97.'],
      ['Boucler sur l\'alphabet', '(position - 3 + 26) % 26', 'Le % ramène toujours entre 0 et 25.'],
    ],
    SQL: [
      ['Choisir des colonnes', 'SELECT titre, auteur\nFROM livres', '* veut dire « toutes les colonnes ».'],
      ['Filtrer', "WHERE annee > 2000\n  AND genre = 'roman'", 'Le texte se met entre apostrophes.'],
      ['Trier', 'ORDER BY annee DESC, titre ASC', 'ASC croissant, DESC décroissant.'],
      ['Compter, additionner', 'SELECT genre, COUNT(*), SUM(pages)\nFROM livres\nGROUP BY genre', 'Un résultat par groupe. AS donne un nom à une colonne.'],
      ['Relier deux tables', 'FROM livres AS l\nJOIN prets AS p ON p.livre_id = l.id', 'LEFT JOIN garde aussi les lignes sans correspondance (leurs valeurs valent NULL).'],
      ['Valeur absente, sans doublon', 'WHERE p.id IS NULL\nSELECT DISTINCT auteur', ''],
    ],
    HTML: [
      ['Une balise', '<p class="note">Bonjour</p>', 'Ouverture, contenu, fermeture. class sert à la cibler en CSS.'],
      ['Titres', '<h1>Titre principal</h1>\n<h2>Sous-titre</h2>', ''],
      ['Listes', '<ul>\n  <li>Un élément</li>\n</ul>', 'ul sans numéros, ol avec numéros. Dans une liste, seuls des li.'],
      ['Lien et bouton', '<a href="page.html">Voir</a>\n<button data-action="ouvrir">Ouvrir</button>', ''],
    ],
    CSS: [
      ['Une règle', '.note {\n  color: rgb(0, 0, 255);\n  background-color: yellow;\n}', '.note vise une classe, p vise toutes les balises p.'],
      ['Aligner avec flex', 'display: flex;\njustify-content: center;\nalign-items: center;\ngap: 12px;', 'justify-content : horizontal. align-items : vertical. gap : espace entre les éléments.'],
      ['Marges et texte', 'margin-top: 20px;\nmargin-left: 8px;\ntext-align: center;', ''],
      ['Viser plus précisément', 'ul > li          enfant direct\nh1 + p           juste après\nli:nth-child(2)  le deuxième\n[data-kind="x"]  par attribut', ''],
    ],
  };
  const PAR_TYPE = { algo: ['Blocs', 'JavaScript', 'Python'], crypto: ['Chiffrement', 'JavaScript', 'Python'], sql: ['SQL'], web: ['HTML', 'CSS'] };

  // Affiche dans `boite` les onglets du type d'épreuve ; `actif` est le langage en cours dans l'atelier.
  function afficher(boite, type, actif) {
    const noms = PAR_TYPE[type] || Object.keys(FICHES);
    const onglets = boite.querySelector('#memo-onglets'), corps = boite.querySelector('#memo-corps');
    const montrer = (nom) => {
      for (const b of onglets.children) { b.classList.toggle('actif', b.textContent === nom); b.setAttribute('aria-pressed', String(b.textContent === nom)); }
      corps.textContent = '';
      for (const [titre, code, texte] of FICHES[nom]) {
        const bloc = document.createElement('article');
        const h = document.createElement('h3'), pre = document.createElement('pre');
        h.textContent = titre; pre.textContent = code;
        bloc.append(h, pre);
        if (texte) { const p = document.createElement('p'); p.textContent = texte; bloc.append(p); }
        corps.append(bloc);
      }
      corps.scrollTop = 0;
    };
    onglets.textContent = '';
    for (const nom of noms) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'secondaire onglet'; b.textContent = nom;
      b.addEventListener('click', () => montrer(nom));
      onglets.append(b);
    }
    montrer(noms.includes(actif) ? actif : noms[0]);
  }

  return { afficher };
})();
