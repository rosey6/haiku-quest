# Haiku Quest : consignes pour Codex

Concours de code pour le club IT d'une école. Serveur Node.js, joueurs dans leur navigateur. Lis `CLAUDE.md` (règles à ne jamais enfreindre) et `docs/specification-epreuves.md` avant d'écrire.

## Ta part

Tu écris des épreuves du serveur et leurs tests, **uniquement dans** :

- `server/src/challenges/<id>.js` (un module par épreuve, voir la spécification) ;
- `server/test/<id>.test.js` (tests propres à chaque épreuve).

Ne modifie rien d'autre : ni `server/src/challenges/index.js`, `util.js` ou `algo-1.js`, ni `server/src/*.js`, `public/`, `docs/`, `server/package.json`, `.github/`, `Dockerfile`, `docker-compose.yml`. Si le cadre te semble faux ou incomplet, écris ta remarque dans `server/QUESTIONS.md` au lieu de le contourner. Claude relit ton travail et l'intègre.

## Interdits

- Aucune nouvelle dépendance npm, aucun accès réseau, aucun `eval` / `new Function` / `child_process` dans le code du serveur.
- Ne lis pas, ne crée pas et ne copie pas de fichier `.env`, de clé SSH ou de secret. Ne touche pas à `~/.ssh`.
- Pas de `git commit`, `git push`, `git reset` ni `git checkout` : Claude s'en charge.
- Ne lance jamais le serveur en production et ne te connecte à aucun serveur distant.

## Vérifier

Dans `server/` : `npm test`. Tout doit passer, y compris `test/challenges.contract.test.js` qui teste automatiquement chaque épreuve enregistrée dans `src/challenges/index.js`. Un module qui n'est pas dans la liste `ORDER` d'`index.js` n'est pas testé : les identifiants attendus y figurent déjà (`algo-1`, `web-1`, `sql-1`, `crypto-1`, `algo-2`, `web-2`, `sql-2`, `crypto-2`).

## Fin de mission

Termine par un court compte rendu : les fichiers créés, les choix faits pour chaque difficulté, et tout ce que tu n'as pas pu vérifier.
