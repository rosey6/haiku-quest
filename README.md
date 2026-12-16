# Haiku Quest

Concours de code pour le club IT : un serveur, des joueurs dans leur navigateur, un grand écran avec le parcours et le classement.

Ce dépôt est le **squelette de déploiement** : un serveur qui répond sur `/health`, une page de test avec WebSocket, Docker Compose, HTTPS via nginx + Certbot et un déploiement automatique sur le VPS à chaque mise à jour de la branche `main`. La logique du jeu s'ajoute par-dessus.

## Structure

```
server/          serveur Node.js (HTTP + WebSocket)
public/          pages servies aux navigateurs
Dockerfile       image du serveur
docker-compose.yml   serveur (publié sur 127.0.0.1:3000)
deploy/nginx-quest.conf   site nginx à installer sur le VPS
.github/workflows/deploy.yml   déploiement automatique
```

## Préparer le VPS (une seule fois)

Ces étapes se font sur le VPS, en SSH.

1. **Installer Docker et le plugin Compose** en suivant la documentation officielle de Docker pour ta distribution.
2. **Créer un utilisateur de déploiement** sans droits d'administration, membre du groupe `docker` :
   ```
   sudo adduser --disabled-password --gecos "" deploy
   sudo usermod -aG docker deploy
   ```
3. **Créer le dossier du projet** :
   ```
   sudo mkdir -p /opt/haiku-quest
   sudo chown deploy:deploy /opt/haiku-quest
   ```
4. **Créer une paire de clés SSH réservée au déploiement**, sur ton PC (pas sur le VPS) :
   ```
   ssh-keygen -t ed25519 -f haiku_deploy -C "github-deploy" -N ""
   ```
   Ajoute le contenu de `haiku_deploy.pub` dans `/home/deploy/.ssh/authorized_keys` sur le VPS (dossier `.ssh` en droits 700, fichier en 600, propriétaire `deploy`).
5. **Ouvrir uniquement les ports utiles** avec le pare-feu :
   ```
   sudo ufw allow 22/tcp
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw enable
   ```
6. **Brancher nginx** (le VPS en a déjà un pour Garba Boss, on l'ajoute sans y toucher). Crée un enregistrement DNS `A` : `quest.flem.pro` vers l'IP du VPS. Après le premier déploiement :
   ```
   sudo cp /opt/haiku-quest/deploy/nginx-quest.conf /etc/nginx/sites-available/haiku-quest
   sudo ln -s /etc/nginx/sites-available/haiku-quest /etc/nginx/sites-enabled/haiku-quest
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d quest.flem.pro
   ```

## Mot de passe organisateur

Sur le VPS, le fichier `/opt/haiku-quest/.env` (droits 600, jamais envoyé par le déploiement ni mis dans Git) contient :
```
ORGANIZER_PASSWORD=un-mot-de-passe-long-et-unique
```
Pour le changer : modifie cette ligne, puis `cd /opt/haiku-quest && docker compose up -d`. Sans mot de passe (ou de moins de 12 caractères), l'espace organisateur est désactivé.

## Sauvegarde de la base

```
docker compose exec -T app rm -f /data/sauvegarde.db
docker compose exec -T app node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('/data/haiku.db').exec(\"VACUUM INTO '/data/sauvegarde.db'\")"
docker compose cp app:/data/sauvegarde.db ./sauvegarde-$(date +%F).db
```
À faire avant le concours et après. Pour repartir de zéro (joueurs compris) : `docker compose down && docker volume rm haiku-quest_haiku_data`.

## Brancher GitHub

Dans le dépôt GitHub : Settings, Secrets and variables, Actions, puis ajoute ces secrets :

| Secret | Valeur |
| --- | --- |
| `VPS_HOST` | adresse IP ou nom de domaine du VPS |
| `VPS_USER` | `deploy` |
| `VPS_SSH_KEY` | contenu du fichier **privé** `haiku_deploy` |
| `VPS_KNOWN_HOSTS` | (recommandé) résultat de `ssh-keyscan -H ton-vps`, vérifié à la main une fois |

Ne mets jamais la clé privée ailleurs que dans ce secret, et supprime le fichier `haiku_deploy` de ton PC une fois le secret enregistré.

## Déployer

Chaque `git push` sur `main` lance le workflow : envoi des fichiers, `docker compose up -d --build`, puis vérification de `/health`. Tu peux aussi le lancer à la main depuis l'onglet Actions.

Ouvre ensuite `https://quest.flem.pro/health` : tu dois voir `{"status":"ok",...}`.

## Tester en local

```
docker compose up --build
```
Puis `http://localhost`. Sans Docker : `cd server && npm install && npm start`, puis `http://localhost:3000`.

## Épreuves

Huit étapes (algorithmique, web, SQL, cryptographie, chacune deux fois), chacune en trois difficultés, avec trois indices payants. Chaque épreuve est un module de `server/src/challenges/` (format dans `docs/specification-epreuves.md`) ; les interfaces joueur sont dans `public/epreuves/`. Le code des joueurs (blocs, JavaScript, Python, SQL) s'exécute **dans leur navigateur**, dans des Workers isolés avec un délai maximal de 5 secondes ; le serveur ne l'exécute jamais et recalcule lui-même la bonne réponse. Python (Pyodide) et SQL (sql.js) sont servis par notre serveur (`public/vendor/`), sans CDN.

## Pages et tests

- `/jouer` : page du joueur (pseudo, énoncé, éditeur de blocs Blockly). `/ecran` : grand écran (parcours animé et classement).
- Prototype actuel : un joueur, une étape (« La porte à code », algorithmique, blocs), l'avatar avance sur le grand écran.
- Blockly est copié dans `public/vendor/blockly/` (version dans `VERSION.txt`) : aucun CDN.
- Tests : `cd server && npm test` (jeu, base, organisateur, anti-triche, Safe Exam Browser, et conformité de chaque épreuve : résoluble, déterministe, sans fuite de la réponse, requêtes SQL vérifiées sur un vrai SQLite). Test bout en bout, sur un serveur neuf et une base vide : `MIN_ROUND_SEC=1 ORGANIZER_PASSWORD=... DB_PATH=... node server/src/index.js`, puis `ORGANIZER_PASSWORD=... node server/scripts/e2e.js ws://localhost:3000/ws` (ne jamais le lancer en production : il crée des joueurs).
- `/organisateur` : espace protégé par mot de passe (manche, joueurs, pénalités, sorties de page et pardon, événements, journal, remise à zéro).
- Anti-triche : plein écran obligatoire pendant la manche, sorties de page comptées par le serveur (3 avertissements). Détails dans `docs/contrat-messages.md`.
- Safe Exam Browser : exigence optionnelle (`REQUIRE_SEB=1` dans le `.env` du VPS), voir `docs/safe-exam-browser.md`.
- Sauvegardes automatiques de la base dans `/data/backups` (toutes les 30 minutes et avant toute action destructrice).
- L'état du jeu (joueurs, points, manche, journal) est dans une base SQLite, dans un volume Docker (`haiku_data`, fichier `/data/haiku.db`) : un déploiement ou un redémarrage ne l'efface pas.

## Suite prévue

1. Valider le déploiement avec ce squelette.
2. Ajouter la base SQLite, les manches et le contrat des messages (voir le doc du projet).
3. Un environnement de test séparé de la production.
4. Un tableau de bord de supervision (état du serveur, connexions, erreurs).
