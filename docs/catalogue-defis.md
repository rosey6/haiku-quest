# Catalogue des défis (V1)

La V1 compte 8 étapes : 4 types d'épreuve x 2 étapes, chacune en 3 difficultés (découverte, explorateur, expert), soit 24 variantes. Chaque étape est un petit scénario visible sur le parcours. Un thème commun reste à choisir.

| Type | Exemple de scénario | Modes possibles | Vérification | Découverte, explorateur, expert |
| --- | --- | --- | --- | --- |
| Algorithmique | Une porte à code : calculer un nombre à partir d'une liste unique au joueur | Blocs, Python ou JavaScript au choix | Le serveur recalcule la réponse sur la liste du joueur | Somme ou tri ; filtre et comptage avec boucles ; même problème sur un gros volume ou avec une contrainte |
| Web (HTML et CSS) | Réparer un pont : rendre une page affichable | HTML, CSS, un peu de JavaScript | L'aperçu passe des tests dans le navigateur et révèle un code unique, que le joueur envoie | Balises et couleurs ; mise en page ; sélecteurs avancés ou petit script |
| Bases de données (SQL) | Interroger le registre du village | SQL, avec une mini base dans le navigateur | Le serveur compare le résultat à celui qu'il calcule sur les mêmes données | SELECT et WHERE ; jointure et regroupement ; requête piégée ou sous-requête |
| Cryptographie | Un message codé gravé sur un mur | Blocs, Python, JavaScript, ou à la main | Le serveur compare le message déchiffré | César ; Base64 ou XOR simple ; chiffrement avec une clé à retrouver dans un indice |
| Réseau (bonus, sans code) | Le plan des tunnels : adresses et ports | Réponse saisie à la main | Le serveur compare la réponse | Associer ports et services ; sous-réseaux ; lire une capture |

## Points et indices (valeurs de départ, à ajuster aux tests)

- Points de base par étape : 100 en découverte, 200 en explorateur, 350 en expert. Le classement général additionne, et un classement par difficulté garde le jeu équitable.
- Trois indices par étape : un coup de pouce (-10 % des points), une piste (-25 %), presque la solution (-50 %).

## Hors V1

- PHP, qui demanderait d'exécuter du code sur le serveur ; il peut apparaître en V1 comme exercice « trouve le bug ».
- La manche en équipes.
- Les clés USB Linux verrouillées pour les PC personnels.
