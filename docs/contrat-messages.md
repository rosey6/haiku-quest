# Contrat des messages (V1)

Ce contrat fixe tout ce que le serveur, les joueurs, le grand écran et le panneau organisateur s'échangent. 20 joueurs au maximum. Un champ d'équipe est déjà prévu pour plus tard.

## Règles générales

- Tous les échanges passent par WebSocket (chemin `/ws`), en JSON : `{"v": 1, "type": "...", "ts": "...", "data": {...}}`.
- Le serveur est la seule source de vérité : un client n'envoie jamais de points ni d'étape, seulement des actions.
- Chaque joueur reçoit des données de défi uniques, générées par le serveur à partir d'une graine propre à lui. Le serveur recalcule lui-même la bonne réponse.
- Une réponse validée une fois ne rapporte des points qu'une seule fois, même si le message est renvoyé.
- Un joueur qui se reconnecte avec son jeton retrouve son état. Battement de coeur toutes les 5 secondes ; hors ligne après 15 secondes sans nouvelle.
- Un message inconnu est ignoré et inscrit au journal, jamais exécuté.

## Joueur vers serveur

| Message | Contenu | Quand |
| --- | --- | --- |
| `player.join` | pseudo, difficulté (découverte, explorateur ou expert), teamId (vide en V1) | Connexion |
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
| `challenge.result` | challengeId, correct, points gagnés, étape suivante | Réponse à challenge.submit |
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
