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
    no_more_hints: 'Tu as déjà utilisé les trois indices de cette étape.',
    bad_answer: 'Ta réponse est trop volumineuse.',
    bad_mode: 'Ce mode n\'est pas autorisé pour cette étape.',
    seb_required: 'Ce concours se joue avec Safe Exam Browser : ouvre le fichier de configuration fourni, puis recharge cette page.',
  };

  let ws = null;
  let state = null;
  let challenge = null;
  let api = null; // interface de l'épreuve affichée (voir epreuves/*.js)
  const HQ = window.HQ;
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

  // ---- Interface -----------------------------------------------------------------------
  function renderScore() {
    $('score').textContent = state ? state.points + ' points' : '';
    $('joueur').textContent = state ? state.pseudo + ' · ' + state.difficulty : '';
    $('avert').textContent = state && state.warnings > 0 ? 'Avertissements : ' + state.warnings + '/' + state.maxWarnings : '';
  }

  // Encadré sous l'énoncé : variables, sorties du programme.
  function showVars(vars, info) {
    const box = $('vars');
    box.textContent = '';
    const has = (vars && vars.length) || info;
    if (!has) { box.classList.add('cache'); return; }
    if (vars && vars.length) {
      box.append('Variables à la fin du programme : ');
      vars.forEach((v, k) => {
        if (k) box.append(' · ');
        const b = document.createElement('b');
        b.textContent = v.nom;
        box.append(b, ' = ' + HQ.format(v.valeur));
      });
    }
    if (info) box.append((vars && vars.length ? ' — ' : '') + info);
    box.classList.remove('cache');
  }
  function showFeedback(r) {
    if (r.error) setMsg($('msg-defi'), r.error, 'ko'); else setMsg($('msg-defi'), r.message || '', '');
    showVars(r.vars, r.info);
  }

  function renderHints(h) {
    if (!h) { $('indices').classList.add('cache'); return; }
    $('indices').classList.remove('cache');
    $('indices-entete').textContent = 'Indices : ' + h.used + ' sur ' + h.total + ' · cette étape te rapporte ' + h.pointsNow + ' points (maximum ' + h.pointsMax + ')';
    const ol = $('indices-liste');
    ol.textContent = '';
    for (const t of h.shown) { const li = document.createElement('li'); li.textContent = t; ol.appendChild(li); }
    const b = $('btn-indice');
    b.classList.toggle('cache', h.used >= h.total);
    if (h.used < h.total) b.textContent = 'Demander un indice (−' + h.costPercent[h.used] + ' %)';
  }

  function destroyApi() {
    if (api && api.destroy) { try { api.destroy(); } catch (e) { /* ignoré */ } }
    api = null;
    $('zone').textContent = '';
  }

  function showChallenge(d) {
    const same = !!api && !!challenge && challenge.challengeId === d.challengeId;
    challenge = d;
    show('defi');
    $('titre').textContent = d.title;
    $('etape').textContent = 'Étape ' + d.step + ' sur ' + d.totalSteps + ' · ' + (HQ.TYPE_LABELS[d.type] || d.type);
    $('enonce').textContent = d.statement;
    renderHints(d.hints);
    renderScore();
    if (!same) {
      destroyApi();
      const type = HQ.types[d.type];
      if (!type) { setMsg($('msg-defi'), 'Ce type d\'épreuve n\'est pas encore disponible dans ta page.', 'ko'); return; }
      api = type.mount($('zone'), {
        challenge: d,
        pseudo: state.pseudo,
        setMsg: (t, k) => setMsg($('msg-defi'), t, k),
        clearFeedback: () => { setMsg($('msg-defi'), ''); showVars(null); },
        confirm: (m, cb) => boite('confirm', m, '', cb),
        runTest: () => $('btn-tester').click(),
      });
    } else if (api.resize) api.resize();
    $('btn-tester').classList.toggle('cache', !api || !api.test);
    $('btn-reset').classList.toggle('cache', !api || !api.reset);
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
      pause: ['Manche en pause', 'L\'organisateur a mis la manche en pause. Ton travail est conservé.'],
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
      if (api && api.resize) api.resize();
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
    'hint.data'(d) {
      if (!challenge || challenge.challengeId !== d.challengeId) return;
      challenge.hints.used = d.level;
      challenge.hints.shown.push(d.hint);
      challenge.hints.pointsNow = d.pointsIfSolved;
      renderHints(challenge.hints);
    },
    'challenge.neutralized'() { toast('L\'organisateur a neutralisé cette épreuve : tu reçois les points et tu passes à la suite.'); },
    removed() {
      localStorage.removeItem(TOKEN_KEY);
      joined = false; state = null; challenge = null;
      destroyApi();
      show('accueil');
      setMsg($('msg-join'), 'L\'organisateur t\'a retiré de la partie. Tu peux t\'inscrire à nouveau.', 'ko');
    },
    'challenge.result'(d) {
      $('btn-envoyer').disabled = false;
      if (d.correct) {
        state.points += d.points;
        state.step = d.nextStep;
        state.currentChallengeId = d.nextChallengeId || null;
        renderScore();
        setMsg($('msg-defi'), d.already ? 'Déjà validé.' : 'Bravo ! +' + d.points + ' points', 'ok');
        setTimeout(route, 1200);
      } else {
        setMsg($('msg-defi'), 'Ce n\'est pas la bonne réponse. Vérifie ton travail et réessaie.', 'ko');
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
  HQ.confirm = (msg, cb) => boite('confirm', msg, '', cb);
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

  $('btn-tester').addEventListener('click', async () => {
    if (!api || !api.test) return;
    setMsg($('msg-defi'), 'Exécution...', '');
    showFeedback(await api.test());
  });
  $('btn-reset').addEventListener('click', () => { if (api && api.reset) api.reset(); });
  $('btn-envoyer').addEventListener('click', async () => {
    if (!api || !challenge) return;
    $('btn-envoyer').disabled = true;
    setMsg($('msg-defi'), 'Vérification...', '');
    const a = await api.answer();
    if (a.error) { $('btn-envoyer').disabled = false; return showFeedback(a); }
    showVars(a.vars, a.info);
    setMsg($('msg-defi'), 'Envoi de ta réponse...', '');
    send('challenge.submit', { challengeId: challenge.challengeId, answer: a.answer, mode: a.mode });
  });
  $('btn-indice').addEventListener('click', () => {
    if (!challenge || !challenge.hints) return;
    const h = challenge.hints;
    const pct = h.costPercent[h.used];
    const apres = Math.round(h.pointsMax * (100 - pct) / 100);
    boite('confirm', 'Cet indice te coûtera ' + pct + ' % des points de l\'étape : tu gagneras ' + apres + ' points au lieu de ' + h.pointsNow + '. Continuer ?', '', (ok) => {
      if (ok) send('hint.request', { challengeId: challenge.challengeId });
    });
  });
  window.addEventListener('resize', () => api && api.resize && api.resize());

  connect();
})();
