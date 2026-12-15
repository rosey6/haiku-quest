'use strict';

// Page joueur. Le code des blocs s'exécute ici, dans le navigateur du joueur ;
// le serveur ne reçoit que le résultat et le recalcule de son côté.
(function () {
  const $ = (id) => document.getElementById(id);
  const TOKEN_KEY = 'hq-token';
  const ERREURS = {
    bad_pseudo: 'Pseudo invalide (2 à 20 caractères).',
    pseudo_taken: 'Ce pseudo est déjà pris.',
    bad_difficulty: 'Difficulté invalide.',
    full: 'La partie est complète (20 joueurs).',
    too_fast: 'Doucement : attends une seconde avant de renvoyer.',
    not_current: "Ce n'est pas ton étape actuelle.",
    already_done: 'Étape déjà validée.',
    round_not_running: 'La manche n\'est pas en cours.',
    disqualified: 'Tu es disqualifié.',
  };

  let ws = null;
  let state = null;
  let challenge = null;
  let workspace = null;
  let joined = false;

  function show(id) {
    for (const s of ['accueil', 'defi', 'fin', 'attente', 'disq']) $(s).classList.toggle('cache', s !== id);
  }
  function setMsg(el, text, kind) {
    el.textContent = text || '';
    el.className = 'msg' + (kind ? ' ' + kind : '');
  }
  function send(type, data) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ v: 1, type, ts: new Date().toISOString(), data: data || {} }));
  }

  // ---- Blockly -------------------------------------------------------------------------
  const gen = window.javascript.javascriptGenerator;
  const ORDER = window.javascript.Order;

  Blockly.common.defineBlocksWithJsonArray([
    { type: 'ma_liste', message0: 'ma liste de nombres', output: 'Array', colour: 260, tooltip: 'La liste de ton défi' },
    {
      type: 'envoyer_code', message0: 'envoyer le code %1',
      args0: [{ type: 'input_value', name: 'VALEUR', check: 'Number' }],
      previousStatement: null, nextStatement: null, colour: 20, tooltip: 'Donne le code à la porte',
    },
  ]);
  gen.forBlock.ma_liste = () => ['LISTE', ORDER.ATOMIC];
  gen.forBlock.envoyer_code = (block, g) => 'envoyer(' + (g.valueToCode(block, 'VALEUR', ORDER.NONE) || '0') + ');\n';

  const TOOLBOX = {
    kind: 'categoryToolbox',
    contents: [
      { kind: 'category', name: 'Ma liste', colour: '260', contents: [{ kind: 'block', type: 'ma_liste' }] },
      { kind: 'category', name: 'Boucles', colour: '120', contents: [{ kind: 'block', type: 'controls_forEach' }] },
      { kind: 'category', name: 'Variables', colour: '330', custom: 'VARIABLE' },
      {
        kind: 'category', name: 'Maths', colour: '230',
        contents: [{ kind: 'block', type: 'math_number' }, { kind: 'block', type: 'math_arithmetic' }],
      },
      { kind: 'category', name: 'Porte', colour: '20', contents: [{ kind: 'block', type: 'envoyer_code' }] },
    ],
  };

  const THEME = Blockly.Theme.defineTheme('haiku', {
    name: 'haiku',
    base: Blockly.Themes.Classic,
    componentStyles: {
      workspaceBackgroundColour: '#12151c',
      toolboxBackgroundColour: '#1b2030',
      toolboxForegroundColour: '#e8ebf4',
      flyoutBackgroundColour: '#232a40',
      flyoutForegroundColour: '#e8ebf4',
      flyoutOpacity: 1,
      scrollbarColour: '#596594',
      scrollbarOpacity: 0.6,
      insertionMarkerColour: '#ffffff',
      insertionMarkerOpacity: 0.3,
      cursorColour: '#f2b84b',
    },
  });

  function ensureWorkspace() {
    if (workspace) return;
    workspace = Blockly.inject('blocs', {
      theme: THEME, toolbox: TOOLBOX, media: '/vendor/blockly/media/', trashcan: true,
      grid: { spacing: 24, length: 2, colour: '#2c3450', snap: true },
      zoom: { controls: true, wheel: false, startScale: 0.95 },
    });
  }

  // Exécute les blocs du joueur dans son navigateur. Renvoie { value } ou { error }.
  function runProgram() {
    const code = gen.workspaceToCode(workspace);
    let sent = null;
    let hasSent = false;
    const envoyer = (v) => { sent = v; hasSent = true; };
    try {
      new Function('LISTE', 'envoyer', code)(challenge.data.liste.slice(), envoyer);
    } catch (e) {
      return { error: 'Ton programme a une erreur : ' + e.message };
    }
    if (!hasSent) return { error: 'Ton programme n\'envoie rien : ajoute le bloc « envoyer le code ».' };
    if (typeof sent !== 'number' || !Number.isFinite(sent)) return { error: 'Le code doit être un nombre.' };
    return { value: sent };
  }

  // ---- Interface -----------------------------------------------------------------------
  function renderScore() {
    $('score').textContent = state ? state.points + ' points' : '';
    $('joueur').textContent = state ? state.pseudo + ' · ' + state.difficulty : '';
  }

  function showChallenge(d) {
    challenge = d;
    show('defi');
    $('titre').textContent = d.title;
    $('enonce').textContent = d.statement;
    const l = $('liste');
    l.textContent = '';
    for (const n of d.data.liste) {
      const s = document.createElement('span');
      s.textContent = String(n);
      l.appendChild(s);
    }
    ensureWorkspace();
    Blockly.svgResize(workspace);
    renderScore();
    setMsg($('msg-defi'), '');
  }

  function showEnd() {
    show('fin');
    $('msg-fin').textContent = 'Tu as franchi toutes les étapes disponibles. Score : ' + (state ? state.points : 0) + ' points.';
  }

  // ---- Quel écran montrer ? ------------------------------------------------------------
  let roundStatus = 'attente';
  let toastTimer = null;

  function toast(text) {
    const t = $('toast');
    t.textContent = text;
    t.classList.remove('cache');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('cache'), 6000);
  }

  function showWait() {
    const textes = {
      attente: ['En attente du départ', 'La manche n\'a pas encore commencé. Cette page se mettra à jour toute seule.'],
      pause: ['Manche en pause', 'L\'organisateur a mis la manche en pause. Tes blocs sont conservés.'],
      'terminée': ['Manche terminée', 'Score final : ' + (state ? state.points : 0) + ' points. Regarde le grand écran !'],
    };
    const [titre, texte] = textes[roundStatus] || textes.attente;
    $('attente-titre').textContent = titre;
    $('attente-texte').textContent = texte;
    show('attente');
  }

  // Décide de l'écran à partir de l'état envoyé par le serveur (source de vérité).
  function route() {
    if (!state) return;
    if (state.disqualified) return show('disq');
    if (!state.currentChallengeId) return showEnd();
    if (roundStatus !== 'en cours') return showWait();
    if (challenge && challenge.challengeId === state.currentChallengeId) {
      show('defi');
      renderScore();
      if (workspace) Blockly.svgResize(workspace);
      return;
    }
    send('challenge.request', { challengeId: state.currentChallengeId });
  }

  // ---- Messages du serveur -------------------------------------------------------------
  const handlers = {
    'join.ok'(d) {
      joined = true;
      localStorage.setItem(TOKEN_KEY, d.token);
      state = d.state;
      roundStatus = state.round.status;
      renderScore();
      route();
    },
    'state.update'(d) {
      state = d.state;
      roundStatus = state.round.status;
      renderScore();
      route();
    },
    'round.state'(d) {
      roundStatus = d.status;
      if (state) state.round = d;
      route();
    },
    'challenge.data'(d) { showChallenge(d); },
    'challenge.result'(d) {
      $('btn-envoyer').disabled = false;
      if (d.correct) {
        state.points += d.points;
        state.step = d.nextStep;
        state.currentChallengeId = d.nextChallengeId || null;
        renderScore();
        setMsg($('msg-defi'), d.already ? 'Déjà validé.' : 'Porte ouverte ! +' + d.points + ' points', 'ok');
        setTimeout(route, 1200);
      } else {
        setMsg($('msg-defi'), 'Ce n\'est pas le bon code. Vérifie ton programme.', 'ko');
      }
    },
    penalty(d) { toast('Pénalité : -' + d.points + ' points (' + d.reason + ')'); },
    disqualified(d) { toast('Disqualifié : ' + d.reason); },
    error(d) {
      $('btn-envoyer').disabled = false;
      const texte = ERREURS[d.code] || 'Erreur : ' + d.code;
      if (d.for === 'player.join') {
        if (localStorage.getItem(TOKEN_KEY) && !joined) {
          // Jeton inconnu (base remise à zéro) : on repart de zéro.
          localStorage.removeItem(TOKEN_KEY);
          show('accueil');
          return;
        }
        setMsg($('msg-join'), texte, 'ko');
        show('accueil');
      } else if (d.code === 'round_not_running' || d.code === 'disqualified') {
        route();
      } else {
        setMsg($('msg-defi'), texte, 'ko');
      }
    },
  };

  // ---- Connexion -----------------------------------------------------------------------
  let retry = 0;
  function connect() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(proto + '//' + location.host + '/ws');
    ws.onopen = () => {
      retry = 0;
      $('etat').textContent = 'en ligne';
      $('etat').classList.add('en-ligne');
      const token = localStorage.getItem(TOKEN_KEY);
      if (token) send('player.join', { token });
      else if (!joined) show('accueil');
    };
    ws.onclose = () => {
      $('etat').textContent = 'reconnexion...';
      $('etat').classList.remove('en-ligne');
      joined = false;
      setTimeout(connect, Math.min(1000 * 2 ** retry++, 8000));
    };
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m && m.v === 1 && handlers[m.type]) handlers[m.type](m.data || {});
    };
  }
  setInterval(() => send('heartbeat'), 5000);

  $('form-join').addEventListener('submit', (e) => {
    e.preventDefault();
    setMsg($('msg-join'), '');
    send('player.join', { pseudo: $('pseudo').value, difficulty: $('difficulte').value, teamId: '' });
  });

  $('btn-tester').addEventListener('click', () => {
    const r = runProgram();
    if (r.error) setMsg($('msg-defi'), r.error, 'ko');
    else setMsg($('msg-defi'), 'Ton programme donne : ' + r.value + ' (pas encore envoyé)', '');
  });
  $('btn-envoyer').addEventListener('click', () => {
    const r = runProgram();
    if (r.error) return setMsg($('msg-defi'), r.error, 'ko');
    $('btn-envoyer').disabled = true;
    setMsg($('msg-defi'), 'Envoi du code ' + r.value + '...', '');
    send('challenge.submit', { challengeId: challenge.challengeId, answer: r.value, mode: 'blocs' });
  });
  window.addEventListener('resize', () => workspace && Blockly.svgResize(workspace));

  connect();
})();
