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

  const st = {
    upsertPlayer: db.prepare(`
      INSERT INTO players (id, token, pseudo, difficulty, seed, step, points, disqualified, joined_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET step = excluded.step, points = excluded.points, disqualified = excluded.disqualified`),
    addCompletion: db.prepare('INSERT OR IGNORE INTO completions (player_id, challenge_id, points, at) VALUES (?, ?, ?, ?)'),
    allPlayers: db.prepare('SELECT * FROM players ORDER BY joined_at'),
    allCompletions: db.prepare('SELECT player_id, challenge_id FROM completions'),
    resetPlayers: db.prepare('UPDATE players SET step = 0, points = 0'),
    resetCompletions: db.prepare('DELETE FROM completions'),
    getRound: db.prepare('SELECT * FROM round WHERE id = 1'),
    putRound: db.prepare(`
      INSERT INTO round (id, round_id, status, ends_at, remaining_ms, duration_sec) VALUES (1, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET round_id = excluded.round_id, status = excluded.status,
        ends_at = excluded.ends_at, remaining_ms = excluded.remaining_ms, duration_sec = excluded.duration_sec`),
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
    loadPlayers() {
      const done = new Map();
      for (const c of st.allCompletions.all()) {
        if (!done.has(c.player_id)) done.set(c.player_id, new Set());
        done.get(c.player_id).add(c.challenge_id);
      }
      return st.allPlayers.all().map((r) => ({
        id: r.id, token: r.token, pseudo: r.pseudo, difficulty: r.difficulty, seed: r.seed,
        step: r.step, points: r.points, disqualified: r.disqualified === 1, joinedAt: r.joined_at,
        done: done.get(r.id) || new Set(),
      }));
    },
    savePlayer(p) {
      st.upsertPlayer.run(p.id, p.token, p.pseudo, p.difficulty, p.seed, p.step, p.points, p.disqualified ? 1 : 0, p.joinedAt);
    },
    // Étape validée : le joueur et sa validation s'écrivent ensemble ou pas du tout.
    recordAdvance(p, challengeId, gained, at) {
      tx(() => {
        st.upsertPlayer.run(p.id, p.token, p.pseudo, p.difficulty, p.seed, p.step, p.points, p.disqualified ? 1 : 0, p.joinedAt);
        st.addCompletion.run(p.id, challengeId, gained, at);
      });
    },
    resetScores() {
      tx(() => { st.resetCompletions.run(); st.resetPlayers.run(); });
    },
    loadRound() {
      const r = st.getRound.get();
      return r && { roundId: r.round_id, status: r.status, endsAt: r.ends_at, remainingMs: r.remaining_ms, durationSec: r.duration_sec };
    },
    saveRound(r) {
      st.putRound.run(r.roundId, r.status, r.endsAt, r.remainingMs, r.durationSec);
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
