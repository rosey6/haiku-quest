'use strict';

// Logique du jeu, sans réseau. Le serveur est la seule source de vérité :
// il génère les données propres à chaque joueur (graine) et recalcule lui-même la bonne réponse.
// Il n'exécute jamais le code d'un joueur. L'état vit en mémoire et s'écrit dans `store` (SQLite).

const stickers = require('./stickers');
const crypto = require('crypto');
const registry = require('./challenges');
const { deriveSeed } = require('./challenges/util');

const MAX_PLAYERS = 20;
const DIFFICULTIES = ['découverte', 'explorateur', 'expert'];
const BASE_POINTS = { 'découverte': 100, explorateur: 200, expert: 350 };
const TOTAL_STEPS = registry.TOTAL;
const MIN_SUBMIT_GAP_MS = 500;
const MIN_STICKER_GAP_MS = 400;
const OFFLINE_AFTER_MS = 15000;
// Indices : trois par épreuve. Le plus élevé demandé fixe la retenue sur les points de l'épreuve.
const MAX_HINTS = 3;
const HINT_PERCENT = [0, 10, 25, 50];
const MIN_HINT_GAP_MS = 1000;
const MAX_ANSWER_BYTES = 100000;
const SUSPICIOUS_MS = 30000; // une épreuve vérifiée par le navigateur réussie plus vite que ça est signalée
const MIN_ROUND_SEC = 60; // réglable pour les tests (option minRoundSec)
const MAX_ROUND_SEC = 4 * 3600;
// Anti-triche : 1er avertissement = prévenir, 2e = retirer des points, 3e = disqualifier.
const MAX_WARNINGS = 3;
const VIOLATION_PENALTY = 50;
const SAME_INCIDENT_MS = 3000; // blur + visibilité + plein écran d'une même sortie ne comptent qu'une fois
const VIOLATION_REASONS = ['visibilité', 'perte de focus', 'sortie du plein écran'];
const RECOVERY_CODE_TTL_MS = 10 * 60 * 1000;
const RECOVERY_ATTEMPTS_PER_CONNECTION = 5;
const RECOVERY_ATTEMPTS_GLOBAL = 100;
const RECOVERY_WINDOW_MS = 10 * 60 * 1000;
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function cleanPseudo(raw) {
  if (typeof raw !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const p = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  return p.length >= 2 && p.length <= 20 ? p : null;
}

const prisPar = (players) => [...players.values()].filter((p) => p.sticker).map((p) => p.sticker.perso);

function createGame(opts = {}) {
  const now = opts.now || Date.now;
  const store = opts.store || null;
  const minRoundSec = opts.minRoundSec || MIN_ROUND_SEC;
  const violationPenalty = opts.violationPenalty || VIOLATION_PENALTY;
  const steps = opts.steps || registry.STEPS; // épreuves dans l'ordre du parcours
  const byId = new Map(steps.map((c) => [c.id, c]));
  const totalSteps = steps.length;
  const neutralized = new Set(store ? store.loadNeutralized() : []); // épreuves neutralisées par l'organisateur
  const players = new Map(); // playerId -> joueur
  const byToken = new Map();
  const recoveryCodes = new Map(); // empreinte -> { playerId, expiresAt }
  const recoveryByPlayer = new Map(); // joueur -> empreinte active
  const recoveryAttemptsByConnection = new WeakMap();
  let recoveryWindow = { start: now(), count: 0 };
  let round = { roundId: 'r1', status: 'attente', endsAt: null, remainingMs: null, durationSec: null };

  // Relecture de l'état enregistré. Au redémarrage, personne n'est connecté.
  if (store) {
    for (const row of store.loadPlayers()) {
      const p = { ...row, online: false, lastSeen: 0, lastSubmitAt: 0, lastViolationAt: 0, lastHintAt: 0, requested: new Map() };
      players.set(p.id, p);
      byToken.set(p.token, p);
    }
    // Joueurs inscrits avant les stickers : on leur en attribue un.
    for (const p of players.values()) {
      if (!p.sticker) { p.sticker = stickers.tirer(prisPar(players)); store.savePlayer(p); }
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
      step: p.step, points: p.points, status: statusOf(p), sticker: p.sticker,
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
      const settled = settleNeutralized(p);
      if (settled.error) return settled;
      p.lastSeen = now();
      return { player: p, reconnected: true };
    }
    if (round.status === 'terminée' || (round.status === 'en cours' && round.endsAt && now() >= round.endsAt)) {
      return { error: 'round_finished' };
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
      lastHintAt: 0,
      hints: new Map(), // épreuve -> plus haut niveau d'indice demandé
      requested: new Map(), // épreuve -> heure de la première demande (détection des réussites trop rapides)
      sticker: stickers.tirer(prisPar(players)),
      lastStickerAt: 0,
    };
    players.set(p.id, p);
    byToken.set(p.token, p);
    persist(p);
    return { player: p, reconnected: false };
  }

  function createRecoveryCode(id) {
    const p = players.get(id);
    if (!p) return { error: 'unknown_player' };
    const code = Array.from({ length: 12 }, () => RECOVERY_ALPHABET[crypto.randomInt(RECOVERY_ALPHABET.length)]).join('');
    const normalized = code;
    const hash = crypto.createHash('sha256').update(normalized).digest('hex');
    const previous = recoveryByPlayer.get(id);
    if (previous) recoveryCodes.delete(previous);
    const expiresAt = now() + RECOVERY_CODE_TTL_MS;
    recoveryCodes.set(hash, { playerId: id, expiresAt });
    recoveryByPlayer.set(id, hash);
    return { player: p, code: `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`, expiresAt };
  }

  function cancelRecoveryCode(id) {
    const hash = recoveryByPlayer.get(id);
    if (hash) recoveryCodes.delete(hash);
    recoveryByPlayer.delete(id);
  }

  function recover(code, connection) {
    const t = now();
    if (t - recoveryWindow.start >= RECOVERY_WINDOW_MS) recoveryWindow = { start: t, count: 0 };
    if (!connection || typeof connection !== 'object') return { error: 'bad_recovery_code' };
    const connectionCount = recoveryAttemptsByConnection.get(connection) || 0;
    if (connectionCount >= RECOVERY_ATTEMPTS_PER_CONNECTION || recoveryWindow.count >= RECOVERY_ATTEMPTS_GLOBAL) {
      return { error: 'recovery_locked' };
    }
    recoveryAttemptsByConnection.set(connection, connectionCount + 1);
    recoveryWindow.count += 1;

    const normalized = typeof code === 'string' && code.length <= 32
      ? code.toUpperCase().replace(/[\s-]/g, '')
      : '';
    if (!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/.test(normalized)) return { error: 'bad_recovery_code' };
    const got = Buffer.from(crypto.createHash('sha256').update(normalized).digest('hex'), 'hex');
    let match = null;
    for (const [hash, record] of recoveryCodes) {
      if (crypto.timingSafeEqual(got, Buffer.from(hash, 'hex'))) match = { hash, record };
    }
    if (!match || match.record.expiresAt <= t) {
      if (match) cancelRecoveryCode(match.record.playerId);
      return { error: 'bad_recovery_code' };
    }
    const p = players.get(match.record.playerId);
    if (!p) {
      cancelRecoveryCode(match.record.playerId);
      return { error: 'bad_recovery_code' };
    }
    const oldToken = p.token;
    p.token = crypto.randomBytes(16).toString('hex');
    try {
      persist(p);
    } catch (e) {
      p.token = oldToken;
      return { error: 'save_failed' };
    }
    byToken.delete(oldToken);
    byToken.set(p.token, p);
    cancelRecoveryCode(p.id);
    return { player: p, reconnected: true, recovered: true };
  }

  function forgetRecoveryAttempts(connection) {
    recoveryAttemptsByConnection.delete(connection);
  }

  function stateOf(p) {
    return {
      round: roundPublic(),
      pseudo: p.pseudo,
      difficulty: p.difficulty,
      sticker: p.sticker,
      step: p.step,
      totalSteps,
      points: p.points,
      disqualified: p.disqualified,
      warnings: p.warnings,
      maxWarnings: MAX_WARNINGS,
      currentChallengeId: steps[p.step] ? steps[p.step].id : null,
    };
  }

  // Un joueur ne peut jouer que pendant une manche en cours, et s'il n'est pas disqualifié.
  function blocked(p) {
    if (p.disqualified) return 'disqualified';
    if (round.status !== 'en cours') return 'round_not_running';
    // L'heure de fin compte tout de suite : on n'attend pas le passage du minuteur (une fois par seconde).
    if (round.endsAt && now() >= round.endsAt) return 'round_not_running';
    return null;
  }

  const pointsFor = (p, ch) => Math.round((BASE_POINTS[p.difficulty] * (100 - HINT_PERCENT[p.hints.get(ch.id) || 0])) / 100);
  const buildFor = (p, ch) => ch.build(deriveSeed(p.seed, ch.id), p.difficulty);
  const hintsFor = (p, ch, built) => {
    try { return ch.hints(p.difficulty, built); } catch (e) { return []; }
  };

  // Prépare les étapes neutralisées sans toucher au joueur : l'écriture peut échouer.
  function planNeutralized(p, neutralizedIds = neutralized, at = now()) {
    const next = { ...p, done: new Set(p.done), step: p.step, points: p.points };
    const completions = [];
    while (steps[next.step] && neutralizedIds.has(steps[next.step].id)) {
      const ch = steps[next.step];
      const gained = BASE_POINTS[p.difficulty];
      next.done.add(ch.id);
      next.points += gained;
      next.step += 1;
      completions.push({ challengeId: ch.id, points: gained, at });
    }
    return completions.length ? { player: next, completions } : null;
  }

  function applyPlan(p, plan) {
    p.done = plan.player.done;
    p.points = plan.player.points;
    p.step = plan.player.step;
  }

  // Épreuve neutralisée par l'organisateur (défi défaillant) : le joueur la franchit avec les points complets.
  function settleNeutralized(p) {
    const plan = planNeutralized(p);
    if (!plan) return { moved: false };
    try {
      if (store) store.recordAdvances([{ player: plan.player, completions: plan.completions }]);
    } catch (e) {
      return { error: 'save_failed' };
    }
    applyPlan(p, plan);
    return { moved: true };
  }

  // Vérifie que l'épreuve demandée est bien l'épreuve en cours du joueur.
  function currentFor(p, challengeId) {
    const ch = byId.get(challengeId);
    if (!ch) return { error: 'unknown_challenge' };
    const b = blocked(p);
    if (b) return { error: b };
    if (p.done.has(challengeId)) return { error: 'already_done' };
    if (!steps[p.step] || steps[p.step].id !== challengeId) return { error: 'not_current' };
    return { ch };
  }

  function requestChallenge(p, challengeId) {
    const r = currentFor(p, challengeId);
    if (r.error) return r;
    const ch = r.ch;
    const built = buildFor(p, ch);
    if (!p.requested.has(ch.id)) p.requested.set(ch.id, now());
    const level = p.hints.get(ch.id) || 0;
    return {
      data: {
        challengeId: ch.id, type: ch.type, title: ch.title, difficulty: p.difficulty,
        statement: built.statement, data: built.data, modes: ch.modes, maxSeconds: ch.maxSeconds,
        step: p.step + 1, totalSteps,
        hints: {
          total: MAX_HINTS, used: level, costPercent: HINT_PERCENT.slice(1),
          shown: hintsFor(p, ch, built).slice(0, level), pointsNow: pointsFor(p, ch), pointsMax: BASE_POINTS[p.difficulty],
        },
      },
    };
  }

  // Un indice de plus : le serveur donne le suivant et retient le niveau atteint (les points baissent en conséquence).
  function hint(p, challengeId) {
    const r = currentFor(p, challengeId);
    if (r.error) return r;
    const ch = r.ch;
    const t = now();
    if (t - p.lastHintAt < MIN_HINT_GAP_MS) return { error: 'too_fast' };
    const level = p.hints.get(ch.id) || 0;
    if (level >= MAX_HINTS) return { error: 'no_more_hints' };
    const texts = hintsFor(p, ch, buildFor(p, ch));
    if (!texts[level]) return { error: 'no_more_hints' };
    p.lastHintAt = t;
    p.hints.set(ch.id, level + 1);
    if (store) store.saveHint(p.id, ch.id, level + 1, t);
    return {
      hint: {
        challengeId: ch.id, level: level + 1, hint: texts[level], costPercent: HINT_PERCENT[level + 1],
        pointsIfSolved: pointsFor(p, ch), hintsLeft: MAX_HINTS - (level + 1),
      },
    };
  }

  function submit(p, { challengeId, answer, mode }) {
    const ch = byId.get(challengeId);
    if (!ch) return { error: 'unknown_challenge' };
    const b = blocked(p);
    if (b) return { error: b };
    // Déjà validée : on répond sans redonner de points (un message renvoyé ne rapporte rien).
    if (p.done.has(challengeId)) {
      return {
        result: {
          challengeId, correct: true, points: 0, totalPoints: p.points, already: true,
          nextStep: p.step, nextChallengeId: steps[p.step] ? steps[p.step].id : null,
        },
        advanced: false,
      };
    }
    if (!steps[p.step] || steps[p.step].id !== challengeId) return { error: 'not_current' };
    if (!ch.modes.includes(mode)) return { error: 'bad_mode' };
    let size = 0;
    try { size = JSON.stringify(answer === undefined ? null : answer).length; } catch (e) { size = Infinity; }
    if (size > MAX_ANSWER_BYTES) return { error: 'bad_answer' };
    const t = now();
    if (t - p.lastSubmitAt < MIN_SUBMIT_GAP_MS) return { error: 'too_fast' };
    p.lastSubmitAt = t;

    let correct = false;
    try { correct = ch.check(answer, buildFor(p, ch).answer, p.difficulty) === true; } catch (e) { correct = false; }
    if (!correct) {
      return {
        result: {
          challengeId, correct: false, points: 0, totalPoints: p.points,
          nextStep: p.step, nextChallengeId: steps[p.step] ? steps[p.step].id : null,
        },
        advanced: false,
      };
    }
    const gained = pointsFor(p, ch);
    const next = { ...p, done: new Set(p.done), points: p.points + gained, step: p.step + 1 };
    next.done.add(challengeId);
    const completions = [{ challengeId, points: gained, at: t }];
    while (steps[next.step] && neutralized.has(steps[next.step].id)) {
      const skipped = steps[next.step];
      const skippedPoints = BASE_POINTS[p.difficulty];
      next.done.add(skipped.id);
      next.points += skippedPoints;
      next.step += 1;
      completions.push({ challengeId: skipped.id, points: skippedPoints, at: t });
    }
    try {
      if (store) store.recordAdvances([{ player: next, completions }]);
    } catch (e) {
      return { error: 'save_failed' };
    }
    applyPlan(p, { player: next });
    const upcoming = steps[p.step] ? steps[p.step].id : null;
    // Épreuve vérifiée par le navigateur (web) : un code envoyé presque tout de suite est signalé à l'organisateur.
    const since = p.requested.get(challengeId);
    const suspicious = ch.clientVerified && since !== undefined && t - since < SUSPICIOUS_MS ? { seconds: Math.round((t - since) / 1000) } : null;
    return {
      result: {
        challengeId, correct: true, points: gained, totalPoints: p.points,
        nextStep: p.step, nextChallengeId: upcoming,
      },
      advanced: true,
      suspicious,
    };
  }

  // Organisateur : l'épreuve est défaillante, tout le monde la franchit avec les points complets.
  function neutralize(challengeId) {
    if (!byId.has(challengeId)) return { error: 'unknown_challenge' };
    if (neutralized.has(challengeId)) return { error: 'already_neutralized' };
    const t = now();
    const nextNeutralized = new Set(neutralized);
    nextNeutralized.add(challengeId);
    const plans = [];
    for (const p of players.values()) {
      const plan = planNeutralized(p, nextNeutralized, t);
      if (plan) plans.push({ ...plan, original: p });
    }
    try {
      if (store) store.recordNeutralization(challengeId, t, plans.map(({ player, completions }) => ({ player, completions })));
    } catch (e) {
      return { error: 'save_failed' };
    }
    neutralized.add(challengeId);
    const affected = [];
    for (const plan of plans) {
      applyPlan(plan.original, plan);
      affected.push(plan.original);
    }
    return { affected };
  }

  // Organisateur : suppression définitive d'un joueur (compte de test, doublon).
  function removePlayer(id) {
    const p = players.get(id);
    if (!p) return { error: 'unknown_player' };
    try {
      if (store) store.deletePlayer(id);
    } catch (e) {
      return { error: 'save_failed' };
    }
    players.delete(id);
    byToken.delete(p.token);
    const codeHash = recoveryByPlayer.get(id);
    if (codeHash) recoveryCodes.delete(codeHash);
    recoveryByPlayer.delete(id);
    return { player: p };
  }

  // Changer de sticker : seulement avant le départ, et le serveur choisit parmi les personnages libres.
  function changeSticker(p) {
    if (p.disqualified) return { error: 'disqualified' };
    if (round.status !== 'attente') return { error: 'too_late' };
    const t = now();
    if (t - (p.lastStickerAt || 0) < MIN_STICKER_GAP_MS) return { error: 'too_fast' };
    p.lastStickerAt = t;
    p.sticker = stickers.tirer(prisPar(players), p.sticker.perso);
    persist(p);
    return { sticker: p.sticker };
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
      totalSteps,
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
    const nextRound = { roundId: round.roundId, status: 'attente', endsAt: null, remainingMs: null, durationSec: null };
    try {
      if (store) store.resetScores(nextRound);
    } catch (e) {
      return { error: 'save_failed' };
    }
    for (const p of players.values()) {
      p.points = 0; p.step = 0; p.done = new Set(); p.lastSubmitAt = 0;
      p.warnings = 0; p.autoPenalty = 0; p.disqualified = false; p.lastViolationAt = 0;
      p.hints = new Map(); p.lastHintAt = 0; p.requested = new Map();
    }
    neutralized.clear();
    round = nextRound;
    return {};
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
      players: [...players.values()].map((p) => ({ ...publicPlayer(p), done: [...p.done], warnings: p.warnings, autoPenalty: p.autoPenalty, hints: Object.fromEntries(p.hints) })),
      round: roundPublic(),
      totalSteps,
      challenges: steps.map((c) => ({ id: c.id, title: c.title, type: c.type, neutralized: neutralized.has(c.id) })),
      maxWarnings: MAX_WARNINGS,
    };
  }

  return {
    join, createRecoveryCode, cancelRecoveryCode, recover, forgetRecoveryAttempts,
    stateOf, changeSticker, requestChallenge, hint, submit, neutralize, removePlayer, leaderboard, snapshot, setConnected, sweepOffline,
    startRound, pauseRound, resumeRound, endRound, tickRound,
    penalize, disqualify, reinstate, resetScores, organizerView, violation, markReturn, clearWarnings,
    roundPublic, publicPlayer,
    getPlayer: (id) => players.get(id),
    getByToken: (token) => byToken.get(token),
    touch: (p) => { p.lastSeen = now(); },
    size: () => players.size,
    onlineCount: () => [...players.values()].filter((p) => p.online).length,
    steps,
  };
}

module.exports = { createGame, MAX_PLAYERS, DIFFICULTIES, BASE_POINTS, TOTAL_STEPS, MAX_WARNINGS, MAX_HINTS, HINT_PERCENT, VIOLATION_REASONS };
