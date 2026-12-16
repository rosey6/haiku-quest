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
  gen.forBlock.envoyer_code = (block, g) => 'envoyer(' + (g.valueToCode(block, 'VALEUR', ORDER.NONE) || 'undefined') + ');\n';

  // Boîte à blocs. Hors niveau expert, la boucle propose directement la variable « nombre ».
  function makeToolbox(prepared) {
    const boucle = prepared
      ? { kind: 'block', type: 'controls_forEach', fields: { VAR: { id: 'v_nombre' } } }
      : { kind: 'block', type: 'controls_forEach' };
    return {
      kind: 'categoryToolbox',
      contents: [
        { kind: 'category', name: 'Ma liste', colour: '260', contents: [{ kind: 'block', type: 'ma_liste' }] },
        { kind: 'category', name: 'Boucles', colour: '120', contents: [boucle] },
        { kind: 'category', name: 'Variables', colour: '330', custom: 'VARIABLE' },
        {
          kind: 'category', name: 'Maths', colour: '230',
          contents: [{ kind: 'block', type: 'math_number' }, { kind: 'block', type: 'math_arithmetic' }],
        },
        { kind: 'category', name: 'Porte', colour: '20', contents: [{ kind: 'block', type: 'envoyer_code' }] },
      ],
    };
  }

  // Programme de départ selon la difficulté : découverte = presque tout est posé (deux trous),
  // explorateur = les grandes étapes sans leurs valeurs, expert = espace vide.
  const VARIABLES = [{ name: 'total', id: 'v_total' }, { name: 'nombre', id: 'v_nombre' }];
  function starterProgram(difficulty) {
    if (difficulty === 'expert') return null;
    const boucle = { type: 'controls_forEach', fields: { VAR: { id: 'v_nombre' } }, next: { block: { type: 'envoyer_code' } } };
    const depart = { type: 'variables_set', x: 24, y: 24, fields: { VAR: { id: 'v_total' } }, next: { block: boucle } };
    if (difficulty === 'découverte') {
      depart.inputs = { VALUE: { block: { type: 'math_number', fields: { NUM: 0 } } } };
      boucle.inputs = {
        LIST: { block: { type: 'ma_liste' } },
        DO: { block: { type: 'math_change', fields: { VAR: { id: 'v_total' } } } },
      };
    }
    return { variables: VARIABLES, blocks: { languageVersion: 0, blocks: [depart] } };
  }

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

  const blocsKey = () => 'hq-blocs:' + state.pseudo + ':' + challenge.challengeId;
  let saveTimer = null;
  function saveBlocks() {
    if (!workspace || !state || !challenge) return;
    try { localStorage.setItem(blocsKey(), JSON.stringify(Blockly.serialization.workspaces.save(workspace))); } catch (e) { /* stockage plein ou interdit */ }
  }
  function loadStarter() {
    workspace.clear();
    const prog = starterProgram(challenge.difficulty);
    if (prog) Blockly.serialization.workspaces.load(prog, workspace);
    workspace.scrollCenter();
  }
  // Le travail du joueur survit à un rechargement de la page ; sinon, programme de départ.
  function loadInitialBlocks() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(blocsKey()) || 'null'); } catch (e) { saved = null; }
    if (saved) {
      try { Blockly.serialization.workspaces.load(saved, workspace); return; } catch (e) { localStorage.removeItem(blocsKey()); }
    }
    loadStarter();
  }

  // La boîte à blocs peut créer une variable par défaut (« élément ») avant le programme de départ :
  // on retire les variables que rien n'utilise, hormis celles du départ.
  function purgeUnusedVariables() {
    const map = workspace.getVariableMap();
    for (const v of map.getAllVariables()) {
      if (VARIABLES.some((x) => x.id === v.getId())) continue;
      if (!Blockly.Variables.getVariableUsesById(workspace, v.getId()).length) map.deleteVariable(v);
    }
  }

  function ensureWorkspace(d) {
    if (workspace) return;
    workspace = Blockly.inject('blocs', {
      theme: THEME, toolbox: makeToolbox(d.difficulty !== 'expert'), media: '/vendor/blockly/media/', trashcan: true,
      grid: { spacing: 24, length: 2, colour: '#2c3450', snap: true },
      zoom: { controls: true, wheel: false, startScale: 0.95 },
    });
    // Variables du départ créées tout de suite, avant que la boîte à blocs n'invente « élément ».
    if (d.difficulty !== 'expert') for (const v of VARIABLES) workspace.getVariableMap().createVariable(v.name, '', v.id);
    loadInitialBlocks();
    purgeUnusedVariables();
    setTimeout(purgeUnusedVariables, 500);
    workspace.addChangeListener((e) => {
      if (e.isUiEvent) return;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveBlocks, 400);
    });
  }

  // Sélectionne un bloc et le ramène à l'écran pour montrer au joueur où est le problème.
  function pointer(block) {
    Blockly.common.setSelected(block);
    workspace.centerOnBlock(block.id);
  }

  const jsName = (v) => (typeof gen.getVariableName === 'function'
    ? gen.getVariableName(v.getName())
    : gen.nameDB_.getName(v.getName(), Blockly.Names.NameType.VARIABLE));

  function formatValue(v) {
    if (v === undefined) return 'pas de valeur';
    let t;
    try { t = typeof v === 'number' ? String(v) : JSON.stringify(v); } catch (e) { t = String(v); }
    return t.length > 40 ? t.slice(0, 37) + '...' : t;
  }

  // Vérifie le programme puis l'exécute dans le navigateur du joueur.
  // Renvoie { value, vars } ou { error }. Les messages disent quoi faire, pas seulement ce qui ne va pas.
  function runProgram() {
    const blocs = workspace.getAllBlocks(false).filter((b) => !b.isShadow());
    if (!blocs.length) {
      return { error: challenge.difficulty === 'expert'
        ? 'Ton espace de travail est vide : assemble tes blocs, et termine par « envoyer le code ».'
        : 'Ton espace de travail est vide. Clique sur « Recommencer » pour retrouver le programme de départ.' };
    }
    if (!blocs.some((b) => b.type === 'envoyer_code')) {
      return { error: 'Il manque le bloc « envoyer le code » (catégorie Porte) : c\'est lui qui donne la réponse, il va tout à la fin.' };
    }
    const vide = blocs.find((b) => b.type === 'envoyer_code' && !b.getInputTargetBlock('VALEUR'));
    if (vide) {
      pointer(vide);
      return { error: 'Le bloc « envoyer le code » est vide : branche-y ta variable (par exemple total).' };
    }
    const incomplet = blocs.find((b) => b.inputList.some((i) => i.connection && i.connection.type === Blockly.ConnectionType.INPUT_VALUE && !i.connection.targetBlock()));
    if (incomplet) {
      pointer(incomplet);
      return { error: 'Un bloc est incomplet : « ' + incomplet.toString(30) + ' » attend une valeur. Je l\'ai sélectionné.' };
    }

    const code = gen.workspaceToCode(workspace);
    const variables = workspace.getVariableMap().getAllVariables()
      .filter((v) => VARIABLES.some((x) => x.id === v.getId()) || Blockly.Variables.getVariableUsesById(workspace, v.getId()).length)
      .map((v) => ({ nom: v.getName(), js: jsName(v) }));
    const reprise = '\nreturn {' + variables.map((v) => JSON.stringify(v.nom) + ': (typeof ' + v.js + ' === "undefined" ? undefined : ' + v.js + ')').join(', ') + '};';
    let sent = null;
    let hasSent = false;
    const envoyer = (v) => { sent = v; hasSent = true; };
    let fin;
    try {
      fin = new Function('LISTE', 'envoyer', code + reprise)(challenge.data.liste.slice(), envoyer);
    } catch (e) {
      return { error: 'Ton programme a une erreur : ' + e.message };
    }
    const vars = Object.keys(fin || {}).map((nom) => ({ nom, valeur: fin[nom] }));
    if (!hasSent) return { error: 'Ton programme n\'a pas atteint « envoyer le code ».', vars };
    if (typeof sent !== 'number' || !Number.isFinite(sent)) {
      return { error: 'Le code envoyé n\'est pas un nombre. Une variable est sûrement utilisée avant d\'avoir une valeur : pense à « définir total à 0 » au début.', vars };
    }
    return { value: sent, vars };
  }

  function showVars(vars) {
    const box = $('vars');
    box.textContent = '';
    if (!vars || !vars.length) { box.classList.add('cache'); return; }
    box.append('Variables à la fin du programme : ');
    vars.forEach((v, k) => {
      if (k) box.append(' · ');
      const b = document.createElement('b');
      b.textContent = v.nom;
      box.append(b, ' = ' + formatValue(v.valeur));
    });
    box.classList.remove('cache');
  }

  // ---- Interface -----------------------------------------------------------------------
  function renderScore() {
    $('score').textContent = state ? state.points + ' points' : '';
    $('joueur').textContent = state ? state.pseudo + ' · ' + state.difficulty : '';
    $('avert').textContent = state && state.warnings > 0 ? 'Avertissements : ' + state.warnings + '/' + state.maxWarnings : '';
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
    ensureWorkspace(d);
    Blockly.svgResize(workspace);
    renderScore();
    setMsg($('msg-defi'), '');
    showVars(null);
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
      updateGate();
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
      noteReturn();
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
    warning(d) { showWarning(d); },
    penalty(d) {
      const t = d.points > 0 ? 'Pénalité : -' + d.points + ' points (' + d.reason + ')' : d.reason;
      if (!$('avertissement').classList.contains('cache')) $('avert-penalite').textContent = t; else toast(t);
    },
    disqualified(d) { $('avertissement').classList.add('cache'); toast('Disqualifié : ' + d.reason); },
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

  // ---- Fenêtres de Blockly -------------------------------------------------------------
  // Les alert/confirm/prompt du navigateur peuvent faire sortir du plein écran ou déclencher une
  // perte de focus : Blockly utilise donc nos propres fenêtres, dans la page.
  function boite(kind, msg, def, cb) {
    const dlg = $('dlg-b');
    $('dlg-b-msg').textContent = msg;
    const input = $('dlg-b-input');
    input.classList.toggle('cache', kind !== 'prompt');
    input.value = def || '';
    $('dlg-b-annuler').classList.toggle('cache', kind === 'alert');
    let fait = false;
    const fin = (valeur) => { if (fait) return; fait = true; if (dlg.open) dlg.close(); cb(valeur); };
    $('dlg-b-form').onsubmit = (e) => { e.preventDefault(); fin(kind === 'prompt' ? input.value : kind === 'confirm' ? true : undefined); };
    $('dlg-b-annuler').onclick = () => fin(kind === 'prompt' ? null : false);
    dlg.oncancel = (e) => { e.preventDefault(); fin(kind === 'prompt' ? null : false); };
    dlg.showModal();
    if (kind === 'prompt') input.focus();
  }
  Blockly.dialog.setAlert((msg, cb) => boite('alert', msg, '', cb || (() => {})));
  Blockly.dialog.setConfirm((msg, cb) => boite('confirm', msg, '', cb));
  Blockly.dialog.setPrompt((msg, def, cb) => boite('prompt', msg, def, cb));

  // ---- Anti-triche ---------------------------------------------------------------------
  // Plein écran obligatoire pendant la manche ; toute sortie de la page est signalée au serveur,
  // qui décide des avertissements. Ce contrôle est une dissuasion : la décision finale reste humaine.
  // « Plein écran » = API plein écran active, ou fenêtre qui couvre tout l'écran (F11, mode kiosque
  // de Safe Exam Browser : l'API peut y être refusée alors que la fenêtre remplit déjà l'écran).
  const canFs = () => !!document.fullscreenEnabled;
  const isFull = () => !!document.fullscreenElement ||
    (window.innerWidth >= screen.width - 2 && window.innerHeight >= screen.height - 2);
  const SAME_EXIT_MS = 3000;
  let wasFs = false;
  let lastReport = 0;
  let awaySince = 0;

  // Rechargement (F5) = aller-retour rapide, toléré. Quitter la page pour une autre adresse puis revenir
  // est une vraie sortie : on note l'heure du déchargement et on compare au chargement suivant.
  const RELOAD_GRACE_MS = 5000;
  const LEFT_MAX_MS = 4 * 3600 * 1000;
  let unloading = false;
  let leftAtLoad = Number(localStorage.getItem('hq-left')) || 0;
  let pendingLeave = false;
  localStorage.removeItem('hq-left');
  window.addEventListener('pagehide', () => {
    unloading = true;
    try { localStorage.setItem('hq-left', String(Date.now())); } catch (e) { /* ignoré */ }
  });
  window.addEventListener('pageshow', () => { unloading = false; });
  // À appeler quand le serveur confirme la reconnexion : si la manche était en cours et que la page est
  // restée absente plus de 5 s, la sortie sera signalée dès que le joueur est de nouveau « en jeu ».
  function noteReturn() {
    const gap = Date.now() - leftAtLoad;
    if (leftAtLoad && roundStatus === 'en cours' && gap > RELOAD_GRACE_MS && gap < LEFT_MAX_MS) pendingLeave = true;
    leftAtLoad = 0;
  }

  // Le joueur est « en jeu » : manche en cours, pas disqualifié, défi à l'écran.
  const playing = () => roundStatus === 'en cours' && !!state && !state.disqualified && !$('defi').classList.contains('cache');
  const armed = () => playing() && (isFull() || !canFs());

  function updateGate() {
    $('plein-ecran').classList.toggle('cache', !(playing() && canFs() && !isFull()));
    if (state && state.disqualified && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  function goFullscreen() {
    if (!canFs() || isFull()) return;
    document.documentElement.requestFullscreen().then(() => setMsg($('msg-fs'), '')).catch(() => {
      setMsg($('msg-fs'), 'Ton navigateur a refusé le plein écran. Réessaie, ou passe en plein écran avec F11.', 'ko');
    });
  }
  function reportLeave(reason) {
    if (unloading) return; // la page se décharge (rechargement, fermeture) : pas un signal de sortie
    const t = Date.now();
    if (t - lastReport < SAME_EXIT_MS) return; // une même sortie déclenche souvent 2 ou 3 événements
    lastReport = t;
    awaySince = t;
    send('focus.lost', { reason });
  }
  function reportBack() {
    if (!awaySince || document.hidden || !document.hasFocus() || (canFs() && !isFull())) return;
    awaySince = 0;
    send('focus.back');
  }
  // Entrée ou sortie du plein écran (API, F11 ou redimensionnement de la fenêtre).
  function checkFs() {
    if (pendingLeave && playing()) { pendingLeave = false; reportLeave('visibilité'); }
    if (isFull()) {
      if (!wasFs) { wasFs = true; reportBack(); }
    } else if (wasFs) {
      wasFs = false;
      if (playing()) reportLeave('sortie du plein écran');
    }
    updateGate();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (armed()) reportLeave('visibilité'); } else reportBack();
  });
  window.addEventListener('blur', () => { if (armed()) reportLeave('perte de focus'); });
  window.addEventListener('focus', reportBack);
  document.addEventListener('fullscreenchange', checkFs);
  window.addEventListener('resize', checkFs);
  $('btn-fs').addEventListener('click', goFullscreen);
  setInterval(checkFs, 500);

  // Avertissement : fenêtre bloquante, il faut cliquer pour reprendre (le clic ramène le plein écran).
  function showWarning(d) {
    $('avert-titre').textContent = 'Avertissement ' + d.number + ' sur ' + d.max;
    const suite = d.number === 1 ? 'Au prochain avertissement, tu perdras des points.'
      : d.number === d.max - 1 ? 'Au prochain avertissement, tu seras disqualifié.' : '';
    $('avert-texte').textContent = 'Sortie de la page détectée (' + d.reason + '). Reste en plein écran et sur cette page pendant la manche. ' + suite;
    $('avert-penalite').textContent = '';
    $('avertissement').classList.remove('cache');
  }
  $('btn-avert').addEventListener('click', () => {
    $('avertissement').classList.add('cache');
    goFullscreen();
  });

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
    showVars(r.vars);
    if (r.error) setMsg($('msg-defi'), r.error, 'ko');
    else setMsg($('msg-defi'), 'Ton programme donne : ' + r.value + ' (pas encore envoyé)', '');
  });
  $('btn-reset').addEventListener('click', () => {
    Blockly.dialog.confirm('Remettre le programme de départ ? Tes blocs actuels seront effacés.', (ok) => {
      if (!ok) return;
      loadStarter();
      saveBlocks();
      showVars(null);
      setMsg($('msg-defi'), 'Programme de départ remis.', '');
    });
  });
  $('btn-envoyer').addEventListener('click', () => {
    const r = runProgram();
    showVars(r.vars);
    if (r.error) return setMsg($('msg-defi'), r.error, 'ko');
    $('btn-envoyer').disabled = true;
    setMsg($('msg-defi'), 'Envoi du code ' + r.value + '...', '');
    send('challenge.submit', { challengeId: challenge.challengeId, answer: r.value, mode: 'blocs' });
  });
  window.addEventListener('resize', () => workspace && Blockly.svgResize(workspace));

  connect();
})();
