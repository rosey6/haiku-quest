'use strict';

// Logique du jeu, sans réseau. Le serveur est la seule source de vérité :
// il génère les données propres à chaque joueur (graine) et recalcule lui-même la bonne réponse.
// Il n'exécute jamais le code d'un joueur. L'état vit en mémoire et s'écrit dans `store` (SQLite).

const crypto = require('crypto');

const MAX_PLAYERS = 20;
const DIFFICULTIES = ['découverte', 'explorateur', 'expert'];
const BASE_POINTS = { 'découverte': 100, explorateur: 200, expert: 350 };
const TOTAL_STEPS = 8;
const MIN_SUBMIT_GAP_MS = 500;
const OFFLINE_AFTER_MS = 15000;
const MIN_ROUND_SEC = 60; // réglable pour les tests (option minRoundSec)
const MAX_ROUND_SEC = 4 * 3600;
// Anti-triche : 1er avertissement = prévenir, 2e = retirer des points, 3e = disqualifier.
const MAX_WARNINGS = 3;
const VIOLATION_PENALTY = 50;
const SAME_INCIDENT_MS = 3000; // blur + visibilité + plein écran d'une même sortie ne comptent qu'une fois
const VIOLATION_REASONS = ['visibilité', 'perte de focus', 'sortie du plein écran'];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Catalogue des défis jouables. Prototype : une seule étape (la porte à code).
const CHALLENGES = [
  {
    id: 'algo-1',
    type: 'algo',
    title: 'La porte à code',
    modes: ['blocs'],
    maxSeconds: 900,
    statement:
      'Une porte est verrouillée. Son code est la somme de tous les nombres de ta liste. ' +
      'Construis un programme avec des blocs qui calcule cette somme, puis envoie le code.',
    build(seed) {
      const rand = mulberry32(seed);
      const n = 8 + Math.floor(rand() * 5);
      const liste = Array.from({ length: n }, () => 1 + Math.floor(rand() * 99));
      return { data: { liste }, answer: liste.reduce((s, x) => s + x, 0) };
    },
  },
];
const BY_ID = new Map(CHALLENGES.map((c) => [c.id, c]));

function cleanPseudo(raw) {
  if (typeof raw !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const p = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  return p.length >= 2 && p.length <= 20 ? p : null;
}

function createGame(opts = {}) {
  const now = opts.now || Date.now;
  const store = opts.store || null;
  const minRoundSec = opts.minRoundSec || MIN_ROUND_SEC;
  const violationPenalty = opts.violationPenalty || VIOLATION_PENALTY;
  const players = new Map(); // playerId -> joueur
  const byToken = new Map();
  let round = { roundId: 'r1', status: 'attente', endsAt: null, remainingMs: null, durationSec: null };

  // Relecture de l'état enregistré. Au redémarrage, personne n'est connecté.
  if (store) {
    for (const row of store.loadPlayers()) {
      const p = { ...row, online: false, lastSeen: 0, lastSubmitAt: 0, lastViolationAt: 0 };
      players.set(p.id, p);
      byToken.set(p.token, p);
    }
    const saved = store.loadRound();
    if (saved) round = saved;
  }

  const persist = (p) => { if (store) store.savePlayer(p); };
  const persistRound = () => { if (store) store.saveRound(round); };

  const statusOf = (p) => (p.disqualified ? 'disqualifié' : !p.online ? 'hors ligne' : p.warnings > 0 ? 'averti' : 'en ligne');

  function publicPlayer(p) {
    return {
      playerId: p.id, pseudo: p.pseudo, difficulty: p.difficulty,
      step: p.step, points: p.points, status: statusOf(p),
    };
  }

  function roundPublic() {
    return {
      roundId: round.roundId,
      status: round.status,
      endsAt: round.endsAt ? new Date(round.endsAt).toISOString() : null,
      remainingSec: round.status === 'pause' && round.remainingMs != null ? Math.ceil(round.remainingMs / 1000) : null,
      durationSec: round.durationSec,
    };
  }

  // ---- Joueurs -------------------------------------------------------------------------
  function join({ pseudo, difficulty, token }) {
    if (typeof token === 'string' && byToken.has(token)) {
      const p = byToken.get(token);
      p.lastSeen = now();
      return { player: p, reconnected: true };
    }
    const name = cleanPseudo(pseudo);
    if (!name) return { error: 'bad_pseudo' };
    if (!DIFFICULTIES.includes(difficulty)) return { error: 'bad_difficulty' };
    const lower = name.toLowerCase();
    for (const p of players.values()) {
      if (p.pseudo.toLowerCase() === lower) return { error: 'pseudo_taken' };
    }
    if (players.size >= MAX_PLAYERS) return { error: 'full' };
    const p = {
      id: crypto.randomBytes(4).toString('hex'),
      token: crypto.randomBytes(16).toString('hex'),
      pseudo: name,
      difficulty,
      seed: crypto.randomInt(0, 2 ** 32),
      step: 0,
      points: 0,
      done: new Set(),
      online: true,
      disqualified: false,
      warnings: 0,
      autoPenalty: 0, // points retirés par l'anti-triche et pas encore pardonnés
      lastViolationAt: 0,
      joinedAt: now(),
      lastSeen: now(),
      lastSubmitAt: 0,
    };
    players.set(p.id, p);
    byToken.set(p.token, p);
    persist(p);
    return { player: p, reconnected: false };
  }

  function stateOf(p) {
    return {
      round: roundPublic(),
      pseudo: p.pseudo,
      difficulty: p.difficulty,
      step: p.step,
      totalSteps: TOTAL_STEPS,
      points: p.points,
      disqualified: p.disqualified,
      warnings: p.warnings,
      maxWarnings: MAX_WARNINGS,
      currentChallengeId: CHALLENGES[p.step] ? CHALLENGES[p.step].id : null,
    };
  }

  // Un joueur ne peut jouer que pendant une manche en cours, et s'il n'est pas disqualifié.
  function blocked(p) {
    if (p.disqualified) return 'disqualified';
    if (round.status !== 'en cours') return 'round_not_running';
    return null;
  }

  function requestChallenge(p, challengeId) {
    const ch = BY_ID.get(challengeId);
    if (!ch) return { error: 'unknown_challenge' };
    const b = blocked(p);
    if (b) return { error: b };
    if (p.done.has(challengeId)) return { error: 'already_done' };
    if (!CHALLENGES[p.step] || CHALLENGES[p.step].id !== challengeId) return { error: 'not_current' };
    const { data } = ch.build(p.seed);
    return {
      data: {
        challengeId: ch.id, type: ch.type, title: ch.title, difficulty: p.difficulty,
        statement: ch.statement, data, modes: ch.modes, maxSeconds: ch.maxSeconds,
      },
    };
  }

  function submit(p, { challengeId, answer, mode }) {
    const ch = BY_ID.get(challengeId);
    if (!ch) return { error: 'unknown_challenge' };
    const b = blocked(p);
    if (b) return { error: b };
    // Déjà validée : on répond sans redonner de points (un message renvoyé ne rapporte rien).
    if (p.done.has(challengeId)) {
      return { result: { challengeId, correct: true, points: 0, already: true, nextStep: p.step }, advanced: false };
    }
    const next = CHALLENGES[p.step];
    if (!next || next.id !== challengeId) return { error: 'not_current' };
    if (!ch.modes.includes(mode)) return { error: 'bad_mode' };
    const t = now();
    if (t - p.lastSubmitAt < MIN_SUBMIT_GAP_MS) return { error: 'too_fast' };
    p.lastSubmitAt = t;

    const expected = ch.build(p.seed).answer;
    let given = null;
    if (typeof answer === 'number' && Number.isSafeInteger(answer)) given = answer;
    else if (typeof answer === 'string' && /^-?\d{1,15}$/.test(answer.trim())) given = Number(answer.trim());
    if (given === null || given !== expected) {
      return { result: { challengeId, correct: false, points: 0, nextStep: p.step }, advanced: false };
    }
    const gained = BASE_POINTS[p.difficulty];
    p.done.add(challengeId);
    p.points += gained;
    p.step += 1;
    if (store) store.recordAdvance(p, challengeId, gained, t);
    const upcoming = CHALLENGES[p.step] ? CHALLENGES[p.step].id : null;
    return { result: { challengeId, correct: true, points: gained, nextStep: p.step, nextChallengeId: upcoming }, advanced: true };
  }

  function setConnected(p, connected) {
    if (connected) { p.lastSeen = now(); p.online = true; } else { p.online = false; }
    return statusOf(p);
  }

  // Joueurs sans nouvelle depuis 15 s : passés hors ligne. Renvoie ceux qui changent.
  function sweepOffline() {
    const changed = [];
    const t = now();
    for (const p of players.values()) {
      if (p.online && t - p.lastSeen > OFFLINE_AFTER_MS) { p.online = false; changed.push(p); }
    }
    return changed;
  }

  // ---- Classement et vues ----------------------------------------------------------------
  function leaderboard() {
    const sorted = (list) =>
      list.slice()
        .sort((a, b) => b.points - a.points || b.step - a.step || a.pseudo.localeCompare(b.pseudo))
        .map(publicPlayer);
    const all = [...players.values()];
    const parDifficulte = {};
    for (const d of DIFFICULTIES) parDifficulte[d] = sorted(all.filter((p) => p.difficulty === d));
    return { general: sorted(all), parDifficulte };
  }

  function snapshot(recentEvents = []) {
    return {
      players: [...players.values()].map(publicPlayer),
      round: roundPublic(),
      totalSteps: TOTAL_STEPS,
      recentEvents,
    };
  }

  // ---- Manche (organisateur) -------------------------------------------------------------
  function startRound(durationSec) {
    if (round.status !== 'attente') return { error: 'bad_round_state' };
    if (!Number.isInteger(durationSec) || durationSec < minRoundSec || durationSec > MAX_ROUND_SEC) return { error: 'bad_duration' };
    round = { ...round, status: 'en cours', endsAt: now() + durationSec * 1000, remainingMs: null, durationSec };
    persistRound();
    return { round: roundPublic() };
  }
  function pauseRound() {
    if (round.status !== 'en cours') return { error: 'bad_round_state' };
    round = { ...round, status: 'pause', remainingMs: Math.max(0, round.endsAt - now()), endsAt: null };
    persistRound();
    return { round: roundPublic() };
  }
  function resumeRound() {
    if (round.status !== 'pause') return { error: 'bad_round_state' };
    round = { ...round, status: 'en cours', endsAt: now() + round.remainingMs, remainingMs: null };
    persistRound();
    return { round: roundPublic() };
  }
  function endRound() {
    if (round.status !== 'en cours' && round.status !== 'pause') return { error: 'bad_round_state' };
    round = { ...round, status: 'terminée', endsAt: null, remainingMs: null };
    persistRound();
    return { round: roundPublic() };
  }
  // Fin automatique quand le temps est écoulé. Renvoie true si la manche vient de se terminer.
  function tickRound() {
    if (round.status === 'en cours' && round.endsAt && now() >= round.endsAt) { endRound(); return true; }
    return false;
  }

  // ---- Modération (organisateur) ---------------------------------------------------------
  function penalize(id, points) {
    const p = players.get(id);
    if (!p) return { error: 'unknown_player' };
    if (!Number.isInteger(points) || points < 1 || points > 1000) return { error: 'bad_points' };
    const removed = Math.min(points, p.points);
    p.points -= removed;
    persist(p);
    return { player: p, removed };
  }
  function disqualify(id) {
    const p = players.get(id);
    if (!p) return { error: 'unknown_player' };
    p.disqualified = true;
    persist(p);
    return { player: p };
  }
  // Réintégré : une sortie de page de plus le disqualifie de nouveau (les avertissements restent, au plus 2).
  function reinstate(id) {
    const p = players.get(id);
    if (!p) return { error: 'unknown_player' };
    p.disqualified = false;
    p.warnings = Math.min(p.warnings, MAX_WARNINGS - 1);
    persist(p);
    return { player: p };
  }
  // Remise à zéro : points et étapes effacés, joueurs et pseudos conservés, retour en attente.
  function resetScores() {
    for (const p of players.values()) {
      p.points = 0; p.step = 0; p.done = new Set(); p.lastSubmitAt = 0;
      p.warnings = 0; p.autoPenalty = 0; p.disqualified = false; p.lastViolationAt = 0;
    }
    if (store) store.resetScores();
    round = { roundId: round.roundId, status: 'attente', endsAt: null, remainingMs: null, durationSec: null };
    persistRound();
  }

  // ---- Anti-triche -----------------------------------------------------------------------
  // Le joueur signale qu'il a quitté la page ; le serveur décide de la suite. Tout est journalisé,
  // mais seules les sorties pendant une manche en cours comptent, et une même sortie ne compte qu'une fois.
  function violation(p, reason) {
    if (!VIOLATION_REASONS.includes(reason)) return { error: 'bad_reason' };
    const t = now();
    const rec = { playerId: p.id, pseudo: p.pseudo, at: t, reason, counted: false, warningNo: 0, pointsRemoved: 0, action: '' };
    const out = { counted: false, warning: null, penalty: null, disqualified: false };
    if (p.disqualified) rec.action = 'ignorée (déjà disqualifié)';
    else if (round.status !== 'en cours') rec.action = 'ignorée (manche non en cours)';
    else if (p.lastViolationAt && t - p.lastViolationAt < SAME_INCIDENT_MS) rec.action = 'ignorée (même sortie)';
    else {
      p.lastViolationAt = t;
      p.warnings += 1;
      rec.counted = true;
      rec.warningNo = p.warnings;
      out.counted = true;
      out.warning = { number: p.warnings, max: MAX_WARNINGS, reason };
      if (p.warnings >= MAX_WARNINGS) {
        p.disqualified = true;
        out.disqualified = true;
        rec.action = 'disqualifié';
      } else if (p.warnings === 2) {
        const removed = Math.min(violationPenalty, p.points);
        p.points -= removed;
        p.autoPenalty += removed;
        rec.pointsRemoved = removed;
        rec.action = removed ? `avertissement + ${removed} points retirés` : 'avertissement (aucun point à retirer)';
        out.penalty = { points: removed, reason: 'Deuxième sortie de la page' };
      } else {
        rec.action = 'avertissement';
      }
    }
    if (store) store.recordViolation(p, rec);
    out.record = {
      playerId: p.id, pseudo: p.pseudo, ts: new Date(t).toISOString(), reason, counted: rec.counted,
      warning: rec.warningNo, action: rec.action, pointsRemoved: rec.pointsRemoved, awaySec: null,
    };
    return out;
  }

  // Retour dans la page : sert à savoir combien de temps le joueur est resté absent.
  function markReturn(p) {
    return store ? store.markReturn(p.id, now()) : null;
  }

  // L'organisateur pardonne (fausse alerte, notification système...) : avertissements effacés,
  // et, s'il le demande, points retirés par l'anti-triche rendus.
  function clearWarnings(id, restorePoints) {
    const p = players.get(id);
    if (!p) return { error: 'unknown_player' };
    const restored = restorePoints ? p.autoPenalty : 0;
    p.points += restored;
    p.autoPenalty = 0;
    p.warnings = 0;
    p.lastViolationAt = 0;
    persist(p);
    if (store) store.clearViolations(p.id);
    return { player: p, restored };
  }

  function organizerView() {
    return {
      players: [...players.values()].map((p) => ({ ...publicPlayer(p), done: [...p.done], warnings: p.warnings, autoPenalty: p.autoPenalty })),
      round: roundPublic(),
      totalSteps: TOTAL_STEPS,
      maxWarnings: MAX_WARNINGS,
    };
  }

  return {
    join, stateOf, requestChallenge, submit, leaderboard, snapshot, setConnected, sweepOffline,
    startRound, pauseRound, resumeRound, endRound, tickRound,
    penalize, disqualify, reinstate, resetScores, organizerView, violation, markReturn, clearWarnings,
    roundPublic, publicPlayer,
    getPlayer: (id) => players.get(id),
    getByToken: (token) => byToken.get(token),
    touch: (p) => { p.lastSeen = now(); },
    size: () => players.size,
    onlineCount: () => [...players.values()].filter((p) => p.online).length,
    CHALLENGES,
  };
}

module.exports = { createGame, MAX_PLAYERS, DIFFICULTIES, BASE_POINTS, TOTAL_STEPS, MAX_WARNINGS, VIOLATION_REASONS };
