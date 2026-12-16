# Haiku Quest : consignes pour Claude Code

Concours de code pour le club IT d'une école. 20 joueurs maximum, solo en V1. Chaque joueur code dans son navigateur ; un grand écran affiche le classement et un parcours animé.

## Décisions déjà prises

- Serveur Node.js (HTTP + WebSocket), base SQLite, hébergé sur un VPS avec Docker Compose, derrière nginx (déjà présent sur le VPS, qui héberge aussi Garba Boss sur flem.pro ; ne jamais l'arrêter). Déploiement automatique par GitHub Actions à chaque push sur `main`.
- Les joueurs utilisent leurs PC personnels (Windows en majorité, macOS) avec Safe Exam Browser. Le serveur doit refuser les autres navigateurs (en-tête Config Key / Browser Exam Key). Pas de machine virtuelle.
- Messages WebSocket en JSON : `{"v": 1, "type": "...", "ts": "...", "data": {...}}`. Contrat complet dans `docs/contrat-messages.md`.
- Catalogue des défis de la V1 dans `docs/catalogue-defis.md`.

## Règles à ne jamais enfreindre

1. **Le serveur est la seule source de vérité.** Un client n'envoie jamais de points ni d'étape, seulement des actions (réponse, demande d'indice, sortie de page).
2. **Le serveur n'exécute jamais le code d'un joueur.** Ce code tourne dans le navigateur du joueur (Blockly, Pyodide, JavaScript). Le serveur génère des données uniques par joueur (graine propre) et recalcule lui-même la bonne réponse.
3. Une réponse validée ne rapporte des points qu'une seule fois, même si le message est renvoyé.
4. Un message inconnu est ignoré et journalisé, jamais exécuté.
5. Aucune ressource externe (CDN, polices, scripts) : tout est servi par notre serveur.
6. Aucun secret dans le dépôt (clés SSH, mots de passe, `.env`). Les secrets vivent dans GitHub Actions et sur le VPS.
7. Seul l'organisateur authentifié peut changer la manche, les points ou le statut d'un joueur. Tout message d'organisateur venant d'une autre connexion est refusé et journalisé.

## Travail avec Codex

Codex CLI écrit les épreuves et leurs tests dans `server/src/challenges/` et `server/test/` (consignes dans `AGENTS.md`). Claude définit le cadre, relit chaque livraison, lance les tests et intègre. Codex ne fait ni commit ni push et n'accède à aucun secret.

## Anti-triche dans la page

Plein écran obligatoire, détection de sortie de page (visibilité, perte de focus, sortie du plein écran), 3 avertissements : le premier avertit, le deuxième retire des points, le troisième disqualifie. Chaque sortie est journalisée avec l'heure et visible dans le panneau organisateur. La décision finale reste humaine.

## État d'avancement

1. Squelette de déploiement (serveur `/health`, WebSocket, Docker Compose, nginx, GitHub Actions) : fait ; déployé et validé sur https://quest.flem.pro (nginx + Certbot, wss OK).
2. Terminé : déploiement sur le VPS vérifié.
3. Prototype fait (en local, testé) : un joueur, « La porte à code » en blocs, avatar sur le grand écran (`/jouer`, `/ecran`). Logique dans `server/src/game.js`, tests dans `server/test/`.
4. Fait : base SQLite persistante (volume Docker) et espace organisateur protégé (`/organisateur`, mot de passe dans le `.env` du VPS, journal d'audit). Logique dans `server/src/{game,store,organizer,index}.js`.
5. Fait : anti-triche (plein écran, détection de sortie, 3 avertissements, journal des sorties et pardon dans le panneau organisateur). Détail dans `docs/contrat-messages.md`.
6. Fait : éditeur de blocs plus guidé (programme de départ selon la difficulté : découverte = deux trous, explorateur = squelette, expert = vide ; messages clairs ; encadré des variables ; blocs conservés après rechargement ; un rechargement rapide ne compte pas comme une sortie de page).
7. Fait : indices (3 par étape, -10 %/-25 %/-50 % selon le plus haut niveau demandé), huit épreuves (`server/src/challenges/`, spécification dans `docs/specification-epreuves.md`, écrites avec l'aide de Codex puis vérifiées), interfaces joueur par type (`public/epreuves/`), neutralisation d'une épreuve et suppression d'un joueur par l'organisateur, sauvegardes automatiques, vérification de Safe Exam Browser (`docs/safe-exam-browser.md`, désactivée tant que `REQUIRE_SEB` n'est pas à 1).
8. Fait : nouvelle page joueur (un seul bouton « Lancer », décor animé à côté du code, construit avec les données du joueur) et stickers uniques attribués par le serveur. Maquettes non versionnées dans `docs/maquettes/`.
9. Ensuite : essais sur de vrais postes (voir la liste de tests), design du grand écran (maquette « Ascension ») et du panneau organisateur, thème commun, mode réseau et équipes (hors V1).
