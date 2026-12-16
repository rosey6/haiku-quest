# Safe Exam Browser (SEB)

## Ce que fait le serveur

Quand l'exigence est activée, la page `/jouer` n'est servie qu'à un navigateur qui prouve qu'il est Safe Exam Browser configuré pour cet examen. Les autres reçoivent une page « Safe Exam Browser requis » (403). Le grand écran (`/ecran`) et l'organisateur (`/organisateur`) ne sont **pas** concernés : ils s'ouvrent dans un navigateur ordinaire.

Fonctionnement, d'après la documentation de SEB (<https://safeexambrowser.org/developer/seb-config-key.html>) :

1. SEB ajoute à chaque requête l'en-tête `X-SafeExamBrowser-ConfigKeyHash`, qui vaut SHA-256 de (adresse absolue de la requête + **Config Key**), et, si la clé est fournie, `X-SafeExamBrowser-RequestHash`, calculé de la même façon avec la **Browser Exam Key**.
2. Le serveur recalcule ces valeurs avec les clés qu'on lui a données. Si elles correspondent, il sert la page et remet un cookie signé (12 h).
3. Le WebSocket n'est pas toujours accompagné des en-têtes de SEB : le serveur exige donc ce cookie au moment de `player.join`. Sans lui, l'inscription est refusée (`seb_required`).

C'est une dissuasion sérieuse, pas une garantie : quelqu'un qui connaît les clés peut fabriquer les en-têtes. Les clés sont donc à garder pour les organisateurs (elles ne figurent jamais dans le dépôt).

## Mise en place (à faire par l'organisateur, une fois)

1. **Créer le fichier de configuration SEB** avec l'outil « SEB Config Tool » : adresse de départ `https://quest.flem.pro/jouer`, et activer l'envoi de la clé dans les en-têtes (réglage `sendBrowserExamKey`, désactivé par défaut). Enregistrer le fichier `.seb`.
2. **Relever les clés** : la **Config Key** est affichée par l'outil de configuration pour ce fichier ; la **Browser Exam Key** est affichée par SEB lui-même, une fois lancé avec ce fichier. Elles dépendent du fichier de configuration, et la Browser Exam Key change aussi à chaque mise à jour de SEB : on peut en fournir plusieurs, séparées par des virgules. *Ces écrans varient selon la version de SEB : à vérifier sur un PC avant le jour J.*
3. **Les donner au serveur**, dans le fichier `.env` du VPS (jamais dans Git), puis relancer :

   ```
   REQUIRE_SEB=1
   SEB_CONFIG_KEYS=la-config-key
   SEB_BROWSER_EXAM_KEYS=la-browser-exam-key,une-autre-pour-une-autre-version
   ```
   ```
   cd /opt/haiku-quest && docker compose up -d
   ```
   Si seules les Config Keys (ou seulement les Browser Exam Keys) sont fournies, seules celles-là sont vérifiées. Si les deux sont fournies, les deux doivent correspondre. Sans clé, `REQUIRE_SEB` n'a aucun effet (le serveur préfère ne rien bloquer).
4. **Distribuer le fichier `.seb`** aux joueurs, avec la consigne de l'ouvrir pour jouer. Le serveur indique `seb: true` sur `/health` quand l'exigence est active.

## Tester sans SEB

Calculer les en-têtes attendus et les envoyer avec `curl` :

```
node server/scripts/seb-hash.js https://quest.flem.pro/jouer <config-key> <browser-exam-key>
curl -i https://quest.flem.pro/jouer                                  # 403 : « Safe Exam Browser requis »
curl -i https://quest.flem.pro/jouer -H "X-SafeExamBrowser-ConfigKeyHash: ..." -H "X-SafeExamBrowser-RequestHash: ..."   # 200 + cookie hq_seb
```

## Précautions

- **Essayer avec un vrai PC sous SEB avant le jour J**, sur Windows et sur Mac : c'est la seule façon de vérifier que les en-têtes arrivent bien (le réglage `sendBrowserExamKey`, les clés recopiées sans erreur).
- En cas de blocage le jour J, retirer `REQUIRE_SEB` du `.env` et relancer (`docker compose up -d`) suffit à rouvrir le jeu à tous les navigateurs.
- Le plein écran et la détection de sortie de page restent actifs sous SEB.
