# Contrat des messages (V1)

Ce contrat fixe tout ce que le serveur, les joueurs, le grand écran et le panneau organisateur s'échangent. 20 joueurs au maximum. Un champ d'équipe est déjà prévu pour plus tard.

## Règles générales

- Tous les échanges passent par WebSocket (chemin `/ws`), en JSON : `{"v": 1, "type": "...", "ts": "...", "data": {...}}`.
- Le serveur est la seule source de vérité : un client n'envoie jamais de points ni d'étape, seulement des actions.
- Chaque joueur reçoit des données de défi uniques, générées par le serveur à partir d'une graine propre à lui. Le serveur recalcule lui-même la bonne réponse.
- Une réponse validée une fois ne rapporte des points qu'une seule fois, même si le message est renvoyé.
- Un joueur qui se reconnecte avec son jeton retrouve son état. Un code de reprise permet de changer d'ordinateur ; il renouvelle le jeton et invalide l'ancien. Battement de coeur toutes les 5 secondes ; hors ligne après 15 secondes sans nouvelle.
- Un message inconnu est ignoré et inscrit au journal, jamais exécuté.

## Joueur vers serveur

| Message | Contenu | Quand |
| --- | --- | --- |
| `player.join` | pseudo, difficulté (découverte, explorateur ou expert), teamId (vide en V1) ; ou `{token}` pour reprendre une session | Inscription ou reconnexion |
| `player.recover` | code de reprise | Reprendre son compte sur un autre ordinateur |
| `challenge.request` | challengeId | Le joueur ouvre une étape |
| `challenge.submit` | challengeId, answer, mode utilisé (blocs, python, javascript, sql, html ou texte) | Le joueur valide sa réponse |
| `hint.request` | challengeId | Le joueur veut un indice de niveau 1, 2 ou 3 (coûte de plus en plus de points) |
| `focus.lost` | reason (visibilité, perte de focus ou sortie du plein écran) | La page n'est plus au premier plan |
| `heartbeat` | rien | Toutes les 5 secondes |

## Serveur vers joueur

| Message | Contenu | Quand |
| --- | --- | --- |
| `join.ok` | playerId, token, état de la manche | Connexion acceptée |
| `challenge.data` | challengeId, type d'épreuve (algo, web, sql, crypto ou réseau), difficulté, énoncé, données uniques, modes autorisés, durée maximale | Réponse à challenge.request |
| `challenge.result` | challengeId, correct, points gagnés à cette étape, totalPoints, nextStep et nextChallengeId faisant autorité | Réponse à challenge.submit |
| `hint.data` | challengeId, niveau d'indice, indice, coût | Réponse à hint.request |
| `warning` | numéro de l'avertissement, maximum, raison | Une sortie de page est détectée |
| `penalty` | points retirés, raison | Deuxième avertissement |
| `disqualified` | raison | Troisième avertissement ou décision de l'organisateur |
| `round.state` | roundId, statut (attente, en cours, pause, terminée), heure de fin | Chaque changement de manche |

## Serveur vers grand écran

| Message | Contenu | Quand |
| --- | --- | --- |
| `screen.snapshot` | joueurs (pseudo, niveau, étape, points, statut), manche, événements récents | Connexion ou rechargement de l'écran |
| `player.advanced` | playerId, étape, points | Un joueur valide une étape |
| `leaderboard.update` | classement général et classement par difficulté | Après chaque étape validée |
| `player.status` | playerId, statut (en ligne, hors ligne, averti, disqualifié) | Changement de statut |
| `event.fun` | type (confettis, boss touché, manche bonus), texte | Déclenché par le serveur ou l'organisateur |

## Organisateur vers serveur

| Message | Contenu |
| --- | --- |
| `round.start`, `round.pause`, `round.resume`, `round.end` | roundId, durée en secondes (au démarrage) |
| `zone.unlock` | zoneId |
| `challenge.neutralize` | challengeId (les points sont accordés à tous) |
| `player.penalty`, `player.disqualify`, `player.reinstate` | playerId, points ou raison |
| `event.trigger` | type, texte |
| `scores.reset` | confirmation obligatoire |

## Serveur vers organisateur

- `stats.tick` : joueurs en ligne, délai moyen, erreurs (toutes les 5 secondes).
- `violation.log` : playerId, raison, heure de chaque sortie de page.

## À trancher

Nombre d'avertissements avant disqualification : 3 par défaut.

## Précisions issues du prototype

Noms exacts des champs (les tableaux ci-dessus décrivent le contenu, voici les clés JSON).

- `player.join` : `{pseudo, difficulty, teamId}`. Pour se reconnecter : `{token}` seul. Une inscription neuve est refusée après la fin de la manche (`round_finished`), mais les jetons existants restent valables.
- `player.recover` : `{code}`. Après validation, le serveur renouvelle le jeton, invalide l'ancien et répond par `join.ok`. Les reconnexions et reprises restent permises après la fin de la manche.
- `join.ok` : `{playerId, token, state}` avec `state = {round, pseudo, difficulty, step, totalSteps, points, currentChallengeId}` (`currentChallengeId` vaut `null` quand toutes les étapes disponibles sont franchies).
- `challenge.data` : `{challengeId, type, title, difficulty, statement, data, modes, maxSeconds}`. La bonne réponse n'y figure jamais.
- `challenge.submit` : `{challengeId, answer, mode}`. Le client n'envoie rien d'autre : tout champ en plus est ignoré.
- `challenge.result` : `{challengeId, correct, points, totalPoints, nextStep, nextChallengeId}` (+ `already: true` si l'étape était déjà validée : 0 point). `points` est le gain de cette étape ; `totalPoints`, `nextStep` et `nextChallengeId` sont l'état autoritaire après les éventuelles étapes neutralisées.
- `screen.join` (grand écran vers serveur, sans contenu) : le serveur répond par `screen.snapshot` puis `leaderboard.update`. Une connexion qui n'envoie pas `screen.join` ne reçoit aucune diffusion.
- `player.advanced` : `{playerId, pseudo, step, points}`. `player.status` : `{playerId, status}`.
- `leaderboard.update` : `{general: [...], parDifficulte: {découverte: [...], explorateur: [...], expert: [...]}}`, chaque entrée `{playerId, pseudo, difficulty, step, points, status}`.
- `error` (serveur vers client) : `{code, for}`. Codes : `bad_pseudo`, `pseudo_taken`, `bad_difficulty`, `full` (20 joueurs), `not_joined`, `unknown_challenge`, `not_current`, `already_done`, `bad_mode`, `too_fast` (moins de 500 ms entre deux envois), `round_finished`, `bad_recovery_code`, `recovery_locked`, `seb_required`, `backup_failed`, `save_failed`.
- Limites : 64 Ko par message, 40 messages par fenêtre de 5 s et par connexion. Un joueur n'a qu'une connexion active : la plus récente remplace l'ancienne. L'ancienne reçoit une fermeture WebSocket `4000` (`replaced`) ; son client s'arrête et propose « Reprendre ici » sans envoyer de signaux anti-triche depuis cet écran.

## Espace organisateur (V1)

- **Authentification.** Le mot de passe vient de la variable `ORGANIZER_PASSWORD` (fichier `.env` du VPS, jamais dans Git, 12 caractères minimum). Sans mot de passe valide, l'espace est désactivé : il n'existe aucun mot de passe par défaut.
- `organizer.login` : `{password}` ou, pour reprendre une session, `{token}`. Réponse : `organizer.ok {token}` puis `organizer.snapshot`. Le jeton de session dure 12 h (5 sessions au maximum, en mémoire : un redémarrage du serveur impose de se reconnecter).
- Après 5 mots de passe faux, l'adresse est bloquée 60 s (`error` avec `code: locked` et `retryAfterSec`). L'adresse vient de l'en-tête `X-Real-IP` posé par nginx.
- Tout message d'organisateur envoyé par une connexion non authentifiée est refusé (`forbidden`) et journalisé. Un joueur ne peut pas devenir organisateur depuis sa connexion.
- Messages acceptés : `round.start {durationSec}` (60 à 14 400 s), `round.pause`, `round.resume`, `round.end`, `player.penalty {playerId, points, reason}` (1 à 1 000, jamais sous zéro), `player.disqualify {playerId, reason}`, `player.reinstate {playerId}`, `player.recovery.issue {playerId}`, `event.trigger {type, text}` (`confettis`, `boss touché` ou `manche bonus`), `scores.reset {confirmation: "REMETTRE A ZERO"}`.
- `player.recovery.issue` répond uniquement à l'organisateur demandeur par `player.recoveryCode {playerId, pseudo, code, expiresAt}`. Le code aléatoire est à usage unique, expire après 10 minutes et son émission est journalisée sans inscrire le code. Un nouveau code remplace le précédent. Les essais sont limités à 5 par connexion et 100 par fenêtre globale de 10 minutes.
- `player.join` et `player.recover` exigent le même cookie Safe Exam Browser lorsque SEB est activé. Les erreurs de reprise sont `bad_recovery_code`, `recovery_locked` et `seb_required`.
- Les actions sensibles échouent avec `backup_failed` si la copie de sécurité avant remise à zéro, neutralisation ou suppression ne peut être créée, ou `save_failed` si l'écriture transactionnelle échoue. Elles ne modifient alors pas l'état. Sans base persistante, la copie préalable est ignorée.
- Manche : `attente` puis `en cours`, `pause`, `terminée` (fin automatique à l'heure prévue). Hors de `en cours`, personne ne reçoit de défi ni ne peut répondre (`round_not_running`). Pendant une pause, le temps restant est gelé.
- Serveur vers organisateur : `organizer.snapshot {players, round, totalSteps, audit, stats}` à chaque changement, `stats.tick {playersOnline, players, connections, errors}` toutes les 5 s, `round.state`.
- Serveur vers joueur : `state.update {state}` (après pénalité, réintégration ou remise à zéro), `penalty {points, reason}`, `disqualified {reason}`, `round.state`. `challenge.result` contient aussi `nextChallengeId`.
- Journal d'audit : chaque action de l'organisateur est inscrite en base avec l'heure (connexion, manche, pénalité, disqualification, événement, remise à zéro). Les mots de passe n'y figurent jamais.
- Pas encore reçus : `zone.unlock`, `challenge.neutralize`, `violation.log` (viendront avec les zones et l'anti-triche).

## Anti-triche (V1)

Le client détecte et signale ; le serveur décide, compte et journalise. C'est une dissuasion : un joueur qui contrôle son navigateur peut contourner la détection, et la décision finale reste à l'organisateur.

- **Détection dans la page :** plein écran obligatoire pendant une manche en cours (un voile bloque le défi tant que la page n'est pas en plein écran), puis trois signaux : `visibilité` (onglet ou fenêtre masqué), `perte de focus` (clic hors de la page, changement de fenêtre), `sortie du plein écran`. Est considérée « plein écran » l'API plein écran active **ou** une fenêtre qui couvre tout l'écran (F11, mode kiosque de Safe Exam Browser). Si le navigateur ne propose pas du tout le plein écran, seuls les deux premiers signaux s'appliquent.
- `focus.lost {reason}` (joueur vers serveur) : `reason` vaut `visibilité`, `perte de focus` ou `sortie du plein écran`. `focus.back` (sans contenu) : le joueur est revenu ; le serveur note la durée d'absence.
- **Règles du serveur :** une sortie ne compte que pendant une manche **en cours** et si le joueur n'est pas déjà disqualifié. Les 3 signaux d'une même sortie (blur, visibilité, plein écran) arrivent presque ensemble : tout ce qui suit une sortie comptée dans les 3 secondes est journalisé comme « même sortie » et ne compte pas.
- **Sanctions :** 1er avertissement : prévenu. 2e : 50 points retirés (jamais sous zéro). 3e : disqualifié.
- Serveur vers joueur : `warning {number, max, reason}`, puis `penalty {points, reason}` au 2e, puis `disqualified {reason}` au 3e, et `state.update` (le `state` contient `warnings` et `maxWarnings`). Statut visible par l'organisateur : `averti` dès le 1er avertissement.
- Serveur vers organisateur : `violation.log {playerId, pseudo, ts, reason, counted, warning, action, pointsRemoved, awaySec}` à chaque signal (y compris ignoré), et `organizer.snapshot.violations` (60 dernières, avec la durée d'absence quand le joueur est revenu).
- `player.clearWarnings {playerId, restorePoints}` (organisateur) : pardonne (fausse alerte, notification système). Efface les avertissements et, si `restorePoints` vaut `true`, rend les points retirés par l'anti-triche.
- **Réintégration :** un joueur réintégré garde au plus 2 avertissements : une sortie de plus le disqualifie de nouveau. **Remise à zéro :** efface aussi avertissements et disqualifications (l'historique des sorties reste en base).
- Les fenêtres `alert`, `confirm` et `prompt` de Blockly sont remplacées par des fenêtres de la page : celles du navigateur pouvaient faire perdre le focus et déclencher une fausse sortie.

## Épreuves, indices et parcours (V1)

- **Parcours.** 8 étapes, dans l'ordre : algo-1, web-1, sql-1, crypto-1, algo-2, web-2, sql-2, crypto-2 (voir `docs/specification-epreuves.md`). Un joueur n'a accès qu'à son étape en cours. Les données de chaque épreuve viennent d'une graine propre au joueur *et* à l'épreuve.
- `challenge.data` : `{challengeId, type, title, difficulty, statement, data, modes, maxSeconds, step, totalSteps, hints}` avec `hints = {total: 3, used, costPercent: [10, 25, 50], shown: [textes déjà obtenus], pointsNow, pointsMax}`. Le contenu de `data` dépend du type (liste de nombres, base de données, message chiffré, page à réparer).
- `challenge.submit` : `{challengeId, answer, mode}`. `answer` selon le type : entier (algo) ; tableau de lignes, chacune un tableau de valeurs (sql) ; chaîne (crypto : message déchiffré ; web : code révélé par les tests). Le mode doit faire partie de `modes` (`bad_mode` sinon). Une réponse de plus de 100 000 octets est refusée (`bad_answer`).
- **Indices.** `hint.request {challengeId}` (joueur) donne l'indice suivant : `hint.data {challengeId, level, hint, costPercent, pointsIfSolved, hintsLeft}`. Le **plus haut niveau demandé** fixe la retenue sur les points de l'épreuve : 10 % (niveau 1), 25 % (2), 50 % (3), arrondie à l'entier. Ce ne sont pas des retenues qui s'ajoutent. Un indice par seconde au plus (`too_fast`), trois au total (`no_more_hints`), seulement pendant la manche et sur l'épreuve en cours. Les indices obtenus sont conservés (reconnexion, redémarrage) et effacés par la remise à zéro.
- **Neutralisation.** `challenge.neutralize {challengeId}` (organisateur) déclare une épreuve défaillante : tous les joueurs la franchissent avec les points complets, y compris ceux qui n'y sont pas encore arrivés. Les joueurs concernés reçoivent `challenge.neutralized` puis `state.update`. Une sauvegarde de la base est faite avant. Levée par la remise à zéro.
- **Suppression d'un joueur.** `player.remove {playerId, confirmation}` (organisateur) ; `confirmation` doit être le pseudo exact. Le joueur et tout son historique sont effacés ; il reçoit `removed`. Une sauvegarde de la base est faite avant.
- **Sauvegardes.** La base est copiée (`VACUUM INTO`) dans `/data/backups` au démarrage, toutes les 30 minutes, et avant remise à zéro, neutralisation ou suppression. Les 14 plus récentes sont gardées. `/health` indique `lastBackupAt`.
- **Safe Exam Browser.** Voir `docs/safe-exam-browser.md`. Erreur `seb_required` à `player.join` ou `player.recover` si le cookie est absent.
- `organizer.snapshot` contient aussi `challenges: [{id, title, type, neutralized}]` et, par joueur, `hints` (niveau atteint par épreuve).

## Pas encore fait

- Les zones (`zone.unlock`) : le contrat les mentionne, mais la V1 ne définit pas ce qu'est une zone.
- Le mode réseau (bonus, sans code) et le mode équipes.
- Les clés SEB réelles et l'essai sur de vrais PC sous Safe Exam Browser.

## Stickers des joueurs

Le serveur attribue à chaque joueur un sticker `{"perso": 0..23, "fond": 0..7}`, différent pour chacun (`server/src/stickers.js`, dessins dans `public/jeu/stickers.js`). Il figure dans l'état du joueur (`join.ok`, `state.update`) et dans chaque joueur public (`screen.snapshot`, `leaderboard.update`).

- `sticker.change` (joueur, sans données) : demande un autre sticker libre. Accepté seulement pendant la manche « attente » ; le serveur répond par `state.update`. Erreurs : `not_joined`, `too_late`, `too_fast`, `disqualified`. Le client ne choisit jamais le sticker.

## Page joueur : un seul bouton « Lancer »

« Lancer » exécute la réponse dans le navigateur puis envoie `challenge.submit`. Le décor à côté du code (`public/jeu/scenes.js`) joue l'exécution, puis suit le verdict de `challenge.result` : il ne sait pas lui-même si une réponse est bonne.

