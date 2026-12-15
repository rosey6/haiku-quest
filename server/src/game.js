'use strict';

// Logique du jeu, sans réseau. Le serveur est la seule source de vérité :
// il génère les données propres à chaque joueur (graine) et recalcule lui-même la bonne réponse.
// Il n'exécute jamais le code d'un joueur.

const crypto = require('crypto');

const MAX_PLAYERS = 20;
const DIFFICULTIES = ['découverte', 'explorateur', 'expert'];
const BASE_POINTS = { 'découverte': 100, explorateur: 200, expert: 350 };
const TOTAL_STEPS = 8;
const MIN_SUBMIT_GAP_MS = 500;
const OFFLINE_AFTER_MS = 15000;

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
  const players = new Map(); // playerId -> joueur
  const byToken = new Map();
  const round = { roundId: 'r1', status: 'en cours', endsAt: null };

  function publicPlayer(p) {
    return {
      playerId: p.id,
      pseudo: p.pseudo,
      difficulty: p.difficulty,
      step: p.step,
      points: p.points,
      status: p.status,
    };
  }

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
      status: 'en ligne',
      lastSeen: now(),
      lastSubmitAt: 0,
    };
    players.set(p.id, p);
    byToken.set(p.token, p);
    return { player: p, reconnected: false };
  }

  function stateOf(p) {
    return {
      round: { ...round },
      pseudo: p.pseudo,
      difficulty: p.difficulty,
      step: p.step,
      totalSteps: TOTAL_STEPS,
      points: p.points,
      currentChallengeId: CHALLENGES[p.step] ? CHALLENGES[p.step].id : null,
    };
  }

  function requestChallenge(p, challengeId) {
    const ch = BY_ID.get(challengeId);
    if (!ch) return { error: 'unknown_challenge' };
    if (p.done.has(challengeId)) return { error: 'already_done' };
    if (!CHALLENGES[p.step] || CHALLENGES[p.step].id !== challengeId) return { error: 'not_current' };
    const { data } = ch.build(p.seed);
    return {
      data: {
        challengeId: ch.id,
        type: ch.type,
        title: ch.title,
        difficulty: p.difficulty,
        statement: ch.statement,
        data,
        modes: ch.modes,
        maxSeconds: ch.maxSeconds,
      },
    };
  }

  function submit(p, { challengeId, answer, mode }) {
    const ch = BY_ID.get(challengeId);
    if (!ch) return { error: 'unknown_challenge' };
    const next = CHALLENGES[p.step];
    // Déjà validée : on répond sans redonner de points (un message renvoyé ne rapporte rien).
    if (p.done.has(challengeId)) {
      return {
        result: { challengeId, correct: true, points: 0, already: true, nextStep: p.step },
        advanced: false,
      };
    }
    if (!next || next.id !== challengeId) return { error: 'not_current' };
    if (!ch.modes.includes(mode)) return { error: 'bad_mode' };
    const t = now();
    if (t - p.lastSubmitAt < MIN_SUBMIT_GAP_MS) return { error: 'too_fast' };
    p.lastSubmitAt = t;

    const expected = ch.build(p.seed).answer;
    let given = null;
    if (typeof answer === 'number' && Number.isSafeInteger(answer)) given = answer;
    else if (typeof answer === 'string' && /^-?\d{1,15}$/.test(answer.trim())) given = Number(answer.trim());
    const correct = given !== null && given === expected;
    if (!correct) {
      return { result: { challengeId, correct: false, points: 0, nextStep: p.step }, advanced: false };
    }
    const gained = BASE_POINTS[p.difficulty];
    p.done.add(challengeId);
    p.points += gained;
    p.step += 1;
    return { result: { challengeId, correct: true, points: gained, nextStep: p.step }, advanced: true };
  }

  function leaderboard() {
    const sorted = (list) =>
      list
        .slice()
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
      round: { ...round },
      totalSteps: TOTAL_STEPS,
      recentEvents,
    };
  }

  function setConnected(p, connected) {
    if (connected) {
      p.lastSeen = now();
      if (p.status === 'hors ligne') p.status = 'en ligne';
    } else if (p.status === 'en ligne') {
      p.status = 'hors ligne';
    }
    return p.status;
  }

  // Joueurs sans nouvelle depuis 15 s : passés hors ligne. Renvoie ceux qui changent.
  function sweepOffline() {
    const changed = [];
    const t = now();
    for (const p of players.values()) {
      if (p.status === 'en ligne' && t - p.lastSeen > OFFLINE_AFTER_MS) {
        p.status = 'hors ligne';
        changed.push(p);
      }
    }
    return changed;
  }

  return {
    join, stateOf, requestChallenge, submit, leaderboard, snapshot, setConnected, sweepOffline,
    getPlayer: (id) => players.get(id),
    getByToken: (token) => byToken.get(token),
    publicPlayer,
    touch: (p) => { p.lastSeen = now(); },
    size: () => players.size,
    CHALLENGES,
  };
}

module.exports = { createGame, MAX_PLAYERS, DIFFICULTIES, BASE_POINTS, TOTAL_STEPS };
