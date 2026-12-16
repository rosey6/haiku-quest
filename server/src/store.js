'use strict';

// Stockage SQLite (module intégré à Node, aucune compilation). Le jeu garde son état en mémoire
// et écrit ici à chaque changement ; au démarrage, il relit tout. Un déploiement n'efface plus rien.

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  pseudo TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  seed INTEGER NOT NULL,
  step INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0,
  disqualified INTEGER NOT NULL DEFAULT 0,
  joined_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS players_pseudo ON players (lower(pseudo));
CREATE TABLE IF NOT EXISTS completions (
  player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  challenge_id TEXT NOT NULL,
  points INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, challenge_id)
);
CREATE TABLE IF NOT EXISTS round (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  round_id TEXT NOT NULL,
  status TEXT NOT NULL,
  ends_at INTEGER,
  remaining_ms INTEGER,
  duration_sec INTEGER
);
CREATE TABLE IF NOT EXISTS violations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  reason TEXT NOT NULL,
  counted INTEGER NOT NULL,
  warning_no INTEGER NOT NULL DEFAULT 0,
  action TEXT NOT NULL,
  points_removed INTEGER NOT NULL DEFAULT 0,
  away_ms INTEGER,
  cleared INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS hints (
  player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  challenge_id TEXT NOT NULL,
  level INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (player_id, challenge_id)
);
CREATE TABLE IF NOT EXISTS neutralized (
  challenge_id TEXT PRIMARY KEY,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT ''
);
`;

function openStore(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  // Migration : bases créées avant l'anti-triche (pas de colonne warnings).
  if (!db.prepare('PRAGMA table_info(players)').all().some((c) => c.name === 'warnings')) {
    db.exec('ALTER TABLE players ADD COLUMN warnings INTEGER NOT NULL DEFAULT 0');
  }
  // Migration : bases créées avant les stickers.
  if (!db.prepare('PRAGMA table_info(players)').all().some((c) => c.name === 'sticker')) {
    db.exec('ALTER TABLE players ADD COLUMN sticker INTEGER');
    db.exec('ALTER TABLE players ADD COLUMN sticker_fond INTEGER');
  }

  const st = {
    upsertPlayer: db.prepare(`
      INSERT INTO players (id, token, pseudo, difficulty, seed, step, points, disqualified, joined_at, warnings, sticker, sticker_fond)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET token = excluded.token, step = excluded.step, points = excluded.points,
        disqualified = excluded.disqualified, warnings = excluded.warnings,
        sticker = excluded.sticker, sticker_fond = excluded.sticker_fond`),
    addViolation: db.prepare(`
      INSERT INTO violations (player_id, at, reason, counted, warning_no, action, points_removed)
      VALUES (?, ?, ?, ?, ?, ?, ?)`),
    lastOpenViolation: db.prepare('SELECT id, at FROM violations WHERE player_id = ? AND counted = 1 AND away_ms IS NULL ORDER BY id DESC LIMIT 1'),
    setAway: db.prepare('UPDATE violations SET away_ms = ? WHERE id = ?'),
    recentViolations: db.prepare(`
      SELECT v.id, v.at, v.reason, v.counted, v.warning_no, v.action, v.points_removed, v.away_ms, v.cleared,
             v.player_id, p.pseudo
      FROM violations v JOIN players p ON p.id = v.player_id ORDER BY v.id DESC LIMIT ?`),
    pendingPenalties: db.prepare('SELECT player_id, COALESCE(SUM(points_removed), 0) AS total FROM violations WHERE cleared = 0 GROUP BY player_id'),
    clearViolations: db.prepare('UPDATE violations SET cleared = 1 WHERE player_id = ?'),
    clearAllViolations: db.prepare('UPDATE violations SET cleared = 1'),
    addCompletion: db.prepare('INSERT OR IGNORE INTO completions (player_id, challenge_id, points, at) VALUES (?, ?, ?, ?)'),
    allPlayers: db.prepare('SELECT * FROM players ORDER BY joined_at'),
    allCompletions: db.prepare('SELECT player_id, challenge_id FROM completions'),
    resetPlayers: db.prepare('UPDATE players SET step = 0, points = 0, warnings = 0, disqualified = 0'),
    resetCompletions: db.prepare('DELETE FROM completions'),
    getRound: db.prepare('SELECT * FROM round WHERE id = 1'),
    putRound: db.prepare(`
      INSERT INTO round (id, round_id, status, ends_at, remaining_ms, duration_sec) VALUES (1, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET round_id = excluded.round_id, status = excluded.status,
        ends_at = excluded.ends_at, remaining_ms = excluded.remaining_ms, duration_sec = excluded.duration_sec`),
    upsertHint: db.prepare(`
      INSERT INTO hints (player_id, challenge_id, level, at) VALUES (?, ?, ?, ?)
      ON CONFLICT (player_id, challenge_id) DO UPDATE SET level = excluded.level, at = excluded.at`),
    allHints: db.prepare('SELECT player_id, challenge_id, level FROM hints'),
    clearHints: db.prepare('DELETE FROM hints'),
    addNeutralized: db.prepare('INSERT OR IGNORE INTO neutralized (challenge_id, at) VALUES (?, ?)'),
    allNeutralized: db.prepare('SELECT challenge_id FROM neutralized'),
    clearNeutralized: db.prepare('DELETE FROM neutralized'),
    delViolations: db.prepare('DELETE FROM violations WHERE player_id = ?'),
    delCompletions: db.prepare('DELETE FROM completions WHERE player_id = ?'),
    delHints: db.prepare('DELETE FROM hints WHERE player_id = ?'),
    delPlayer: db.prepare('DELETE FROM players WHERE id = ?'),
    addAudit: db.prepare('INSERT INTO audit (at, actor, action, detail) VALUES (?, ?, ?, ?)'),
    recentAudit: db.prepare('SELECT at, actor, action, detail FROM audit ORDER BY id DESC LIMIT ?'),
  };

  function tx(fn) {
    db.exec('BEGIN');
    try {
      const r = fn();
      db.exec('COMMIT');
      return r;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }

  return {
    persistent: file !== ':memory:',
    loadPlayers() {
      const done = new Map();
      for (const c of st.allCompletions.all()) {
        if (!done.has(c.player_id)) done.set(c.player_id, new Set());
        done.get(c.player_id).add(c.challenge_id);
      }
      const hints = new Map();
      for (const h of st.allHints.all()) {
        if (!hints.has(h.player_id)) hints.set(h.player_id, new Map());
        hints.get(h.player_id).set(h.challenge_id, h.level);
      }
      const pending = new Map(st.pendingPenalties.all().map((r) => [r.player_id, r.total]));
      return st.allPlayers.all().map((r) => ({
        id: r.id, token: r.token, pseudo: r.pseudo, difficulty: r.difficulty, seed: r.seed,
        step: r.step, points: r.points, disqualified: r.disqualified === 1, joinedAt: r.joined_at,
        warnings: r.warnings,
        sticker: r.sticker == null ? null : { perso: r.sticker, fond: r.sticker_fond || 0 },
        autoPenalty: pending.get(r.id) || 0,
        done: done.get(r.id) || new Set(),
        hints: hints.get(r.id) || new Map(),
      }));
    },
    savePlayer(p) {
      st.upsertPlayer.run(p.id, p.token, p.pseudo, p.difficulty, p.seed, p.step, p.points, p.disqualified ? 1 : 0, p.joinedAt, p.warnings || 0, p.sticker ? p.sticker.perso : null, p.sticker ? p.sticker.fond : null);
    },
    // Étape validée : le joueur et sa validation s'écrivent ensemble ou pas du tout.
    recordAdvance(p, challengeId, gained, at) {
      tx(() => {
        st.upsertPlayer.run(p.id, p.token, p.pseudo, p.difficulty, p.seed, p.step, p.points, p.disqualified ? 1 : 0, p.joinedAt, p.warnings || 0, p.sticker ? p.sticker.perso : null, p.sticker ? p.sticker.fond : null);
        st.addCompletion.run(p.id, challengeId, gained, at);
      });
    },
    // Remise à zéro : on garde l'historique des sorties de page, mais plus rien n'est « à rendre ».
    resetScores(round) {
      tx(() => {
        st.resetCompletions.run(); st.resetPlayers.run(); st.clearAllViolations.run(); st.clearHints.run(); st.clearNeutralized.run();
        if (round) st.putRound.run(round.roundId, round.status, round.endsAt, round.remainingMs, round.durationSec);
      });
    },
    // Une série d'étapes neutralisées est enregistrée en une seule transaction.
    recordAdvances(advances) {
      tx(() => {
        for (const { player, completions } of advances) {
          st.upsertPlayer.run(player.id, player.token, player.pseudo, player.difficulty, player.seed, player.step, player.points, player.disqualified ? 1 : 0, player.joinedAt, player.warnings || 0, player.sticker ? player.sticker.perso : null, player.sticker ? player.sticker.fond : null);
          for (const c of completions) st.addCompletion.run(player.id, c.challengeId, c.points, c.at);
        }
      });
    },
    // Déclaration de neutralisation et tous les joueurs concernés : tout est écrit ou rien.
    recordNeutralization(challengeId, at, advances) {
      tx(() => {
        st.addNeutralized.run(challengeId, at);
        for (const { player, completions } of advances) {
          st.upsertPlayer.run(player.id, player.token, player.pseudo, player.difficulty, player.seed, player.step, player.points, player.disqualified ? 1 : 0, player.joinedAt, player.warnings || 0, player.sticker ? player.sticker.perso : null, player.sticker ? player.sticker.fond : null);
          for (const c of completions) st.addCompletion.run(player.id, c.challengeId, c.points, c.at);
        }
      });
    },
    // Sortie de page : le joueur (avertissements, points) et la ligne du journal s'écrivent ensemble.
    recordViolation(p, v) {
      tx(() => {
        if (v.counted) st.upsertPlayer.run(p.id, p.token, p.pseudo, p.difficulty, p.seed, p.step, p.points, p.disqualified ? 1 : 0, p.joinedAt, p.warnings || 0, p.sticker ? p.sticker.perso : null, p.sticker ? p.sticker.fond : null);
        st.addViolation.run(v.playerId, v.at, v.reason, v.counted ? 1 : 0, v.warningNo || 0, v.action, v.pointsRemoved || 0);
      });
    },
    // Retour dans la page : on note combien de temps le joueur est resté absent.
    markReturn(playerId, at) {
      const v = st.lastOpenViolation.get(playerId);
      if (!v) return null;
      const away = Math.max(0, at - v.at);
      st.setAway.run(away, v.id);
      return away;
    },
    recentViolations(n = 60) {
      return st.recentViolations.all(n).map((r) => ({
        playerId: r.player_id, pseudo: r.pseudo, ts: new Date(r.at).toISOString(), reason: r.reason,
        counted: r.counted === 1, warning: r.warning_no, action: r.action, pointsRemoved: r.points_removed,
        awaySec: r.away_ms == null ? null : Math.round(r.away_ms / 1000), cleared: r.cleared === 1,
      }));
    },
    // L'organisateur pardonne : plus rien n'est « à rendre » pour ce joueur.
    clearViolations(playerId) { st.clearViolations.run(playerId); },
    loadRound() {
      const r = st.getRound.get();
      return r && { roundId: r.round_id, status: r.status, endsAt: r.ends_at, remainingMs: r.remaining_ms, durationSec: r.duration_sec };
    },
    saveRound(r) {
      st.putRound.run(r.roundId, r.status, r.endsAt, r.remainingMs, r.durationSec);
    },
    saveHint(playerId, challengeId, level, at) { st.upsertHint.run(playerId, challengeId, level, at); },
    loadNeutralized() { return st.allNeutralized.all().map((r) => r.challenge_id); },
    addNeutralized(challengeId, at) { st.addNeutralized.run(challengeId, at); },
    // Suppression définitive d'un joueur (par exemple un compte de test) : tout ce qui le concerne part avec lui.
    deletePlayer(id) {
      tx(() => { st.delViolations.run(id); st.delCompletions.run(id); st.delHints.run(id); st.delPlayer.run(id); });
    },
    // Copie complète de la base dans `dir` (VACUUM INTO), en gardant les `keep` plus récentes. Renvoie le fichier.
    backup(dir, keep = 14, label = '') {
      if (file === ':memory:') return null;
      fs.mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const target = path.join(dir, `haiku-${stamp}${label ? '-' + label : ''}.db`);
      if (fs.existsSync(target)) return target; // une sauvegarde par seconde au plus
      db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
      const all = fs.readdirSync(dir).filter((f) => /^haiku-.*\.db$/.test(f)).sort();
      for (const old of all.slice(0, Math.max(0, all.length - keep))) fs.rmSync(path.join(dir, old), { force: true });
      return target;
    },
    audit(at, actor, action, detail) {
      st.addAudit.run(at, actor, action, detail || '');
    },
    recentAudit(n = 30) {
      return st.recentAudit.all(n).map((r) => ({ ts: new Date(r.at).toISOString(), actor: r.actor, action: r.action, detail: r.detail }));
    },
    close() { db.close(); },
  };
}

module.exports = { openStore };
