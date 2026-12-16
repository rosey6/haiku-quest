'use strict';

// Espace organisateur. Toutes les décisions sont prises par le serveur après authentification :
// cette page ne fait qu'envoyer des demandes et afficher l'état reçu.
(function () {
  const $ = (id) => document.getElementById(id);
  const TOKEN_KEY = 'hq-org';
  const RESET_PHRASE = 'REMETTRE A ZERO';
  const ERREURS = {
    disabled: 'L\'espace organisateur n\'est pas activé sur ce serveur.',
    bad_password: 'Mot de passe incorrect.',
    locked: 'Trop d\'essais.',
    bad_session: 'Session expirée, reconnecte-toi.',
    bad_round_state: 'Action impossible dans l\'état actuel de la manche.',
    bad_duration: 'Durée invalide (1 à 240 minutes).',
    confirmation_required: 'Confirmation incorrecte.',
    unknown_player: 'Joueur inconnu.',
    unknown_challenge: 'Épreuve inconnue.',
    already_neutralized: 'Cette épreuve est déjà neutralisée.',
    bad_reason: 'Raison inconnue.',
    bad_points: 'Nombre de points invalide (1 à 1000).',
    backup_failed: 'La sauvegarde a échoué : action annulée, aucun changement effectué.',
    save_failed: 'L’enregistrement a échoué : action annulée, aucun changement effectué.',
    forbidden: 'Action refusée.',
  };

  let ws = null;
  let snap = null;
  let clockOffset = 0;
  let retry = 0;

  function show(id) {
    $('connexion').classList.toggle('cache', id !== 'connexion');
    $('tableau').classList.toggle('cache', id !== 'tableau');
  }
  function setMsg(el, text, kind) { el.textContent = text || ''; el.className = 'msg' + (kind ? ' ' + kind : ''); }
  function send(type, data) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ v: 1, type, ts: new Date().toISOString(), data: data || {} }));
  }
  const fmt = (sec) => {
    sec = Math.max(0, Math.round(sec));
    return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
  };

  // ---- Boîte de dialogue ---------------------------------------------------------------
  // champs : [{ name, label, type, value, min, max }]. Appelle onOk(valeurs) à la confirmation.
  function ask({ titre, texte, champs = [], ok = 'Confirmer', danger = false }, onOk) {
    $('dlg-titre').textContent = titre;
    $('dlg-texte').textContent = texte || '';
    const box = $('dlg-champs');
    box.textContent = '';
    for (const c of champs) {
      const l = document.createElement('label');
      const i = document.createElement('input');
      i.name = c.name; i.type = c.type || 'text'; i.value = c.value || '';
      if (c.type === 'checkbox') {
        i.checked = !!c.checked; i.className = 'inline'; i.style.width = 'auto'; i.style.marginRight = '.5rem';
        l.append(i, c.label);
        l.htmlFor = 'f-' + c.name; i.id = 'f-' + c.name;
        box.appendChild(l);
        continue;
      }
      l.textContent = c.label;
      if (c.min !== undefined) i.min = c.min;
      if (c.max !== undefined) i.max = c.max;
      i.autocomplete = 'off';
      l.htmlFor = 'f-' + c.name; i.id = 'f-' + c.name;
      box.append(l, i);
    }
    const b = $('dlg-ok');
    b.textContent = ok;
    b.className = danger ? 'danger' : '';
    const dlg = $('dlg');
    dlg.onclose = null;
    $('dlg-form').onsubmit = (e) => {
      e.preventDefault();
      const vals = {};
      for (const i of box.querySelectorAll('input')) vals[i.name] = i.type === 'checkbox' ? i.checked : i.value;
      dlg.close();
      onOk(vals);
    };
    $('dlg-annuler').onclick = () => dlg.close();
    dlg.showModal();
    const first = box.querySelector('input');
    if (first) first.focus();
  }

  // ---- Affichage -----------------------------------------------------------------------
  function badge(status) {
    const s = document.createElement('span');
    s.className = 'badge ' + status.replace(' ', '-').replace('é', 'e').replace('é', 'e');
    s.textContent = status;
    return s;
  }

  function renderRound() {
    if (!snap) return;
    const r = snap.round;
    let t;
    if (r.status === 'en cours' && r.endsAt) t = 'En cours · ' + fmt((Date.parse(r.endsAt) - (Date.now() + clockOffset)) / 1000);
    else if (r.status === 'pause') t = 'En pause · ' + fmt(r.remainingSec || 0);
    else if (r.status === 'terminée') t = 'Terminée';
    else t = 'En attente du départ';
    $('manche').textContent = t;
    $('fin-manche').classList.toggle('cache', r.status !== 'terminée');
    $('btn-start').disabled = r.status !== 'attente';
    $('btn-pause').disabled = r.status !== 'en cours';
    $('btn-resume').disabled = r.status !== 'pause';
    $('btn-end').disabled = !(r.status === 'en cours' || r.status === 'pause');
  }
  setInterval(renderRound, 500);

  function renderStats(s) {
    $('stats').textContent = `${s.playersOnline}/${s.players} joueurs en ligne · ${s.connections} connexions · ${s.errors} erreurs`;
  }

  function actionBtn(label, cls, fn) {
    const b = document.createElement('button');
    b.className = 'petit ' + cls;
    b.textContent = label;
    b.onclick = fn;
    return b;
  }

  function renderPlayers() {
    const tb = $('joueurs');
    tb.textContent = '';
    const list = snap.players.slice().sort((a, b) => b.points - a.points || a.pseudo.localeCompare(b.pseudo));
    $('nb-joueurs').textContent = '(' + list.length + ')';
    for (const p of list) {
      const tr = document.createElement('tr');
      const cell = (content, cls) => {
        const td = document.createElement('td');
        if (cls) td.className = cls;
        if (typeof content === 'string') td.textContent = content; else td.appendChild(content);
        tr.appendChild(td);
        return td;
      };
      cell(p.pseudo);
      cell(p.difficulty);
      cell(p.step + ' / ' + snap.totalSteps, 'num');
      cell(String(p.points), 'num');
      cell(p.warnings + ' / ' + (snap.maxWarnings || 3), 'num');
      const nbIndices = Object.values(p.hints || {}).reduce((a, b) => a + b, 0);
      cell(String(nbIndices), 'num');
      cell(badge(p.status));
      const act = document.createElement('div');
      act.className = 'rangee';
      act.style.gap = '.4rem';
      act.appendChild(actionBtn('Pénalité', 'secondaire', () => ask({
        titre: 'Pénalité pour ' + p.pseudo,
        champs: [
          { name: 'points', label: 'Points à retirer', type: 'number', value: '50', min: 1, max: 1000 },
          { name: 'reason', label: 'Raison', value: '' },
        ],
      }, (v) => send('player.penalty', { playerId: p.playerId, points: Number(v.points), reason: v.reason }))));
      if (p.warnings > 0 || p.autoPenalty > 0) {
        act.appendChild(actionBtn('Pardonner', 'secondaire', () => ask({
          titre: 'Pardonner ' + p.pseudo,
          texte: 'Efface ses ' + p.warnings + ' avertissement(s), par exemple après une fausse alerte.',
          champs: p.autoPenalty > 0 ? [{ name: 'restorePoints', label: 'Rendre les ' + p.autoPenalty + ' points retirés', type: 'checkbox', checked: true }] : [],
          ok: 'Pardonner',
        }, (v) => send('player.clearWarnings', { playerId: p.playerId, restorePoints: v.restorePoints === true }))));
      }
      if (p.status === 'disqualifié') {
        act.appendChild(actionBtn('Réintégrer', 'secondaire', () => send('player.reinstate', { playerId: p.playerId })));
      } else {
        act.appendChild(actionBtn('Disqualifier', 'danger', () => ask({
          titre: 'Disqualifier ' + p.pseudo + ' ?',
          texte: 'Il ne pourra plus jouer, mais tu pourras le réintégrer.',
          champs: [{ name: 'reason', label: 'Raison', value: '' }],
          ok: 'Disqualifier', danger: true,
        }, (v) => send('player.disqualify', { playerId: p.playerId, reason: v.reason }))));
      }
      act.appendChild(actionBtn('Code de reprise', 'secondaire', () => ask({
        titre: 'Créer un code de reprise pour ' + p.pseudo,
        texte: 'Le nouveau code sera valable 10 minutes et remplacera tout code précédent.',
        ok: 'Créer le code',
      }, () => send('player.recovery.issue', { playerId: p.playerId }))));
      act.appendChild(actionBtn('Supprimer', 'secondaire', () => ask({
        titre: 'Supprimer ' + p.pseudo + ' ?',
        texte: 'Le joueur et tout son historique sont effacés définitivement (une sauvegarde est faite avant). Pour confirmer, tape son pseudo : ' + p.pseudo,
        champs: [{ name: 'confirmation', label: 'Pseudo', value: '' }],
        ok: 'Supprimer', danger: true,
      }, (v) => send('player.remove', { playerId: p.playerId, confirmation: v.confirmation }))));
      cell(act);
      tb.appendChild(tr);
    }
  }

  function renderJournal() {
    const ul = $('journal');
    ul.textContent = '';
    for (const a of snap.audit || []) {
      const li = document.createElement('li');
      const h = new Date(a.ts).toLocaleTimeString('fr-FR');
      const b = document.createElement('b');
      b.textContent = a.action;
      li.append(h + ' · ', b, a.detail ? ' · ' + a.detail : '');
      ul.appendChild(li);
    }
  }

  function renderViolations() {
    const ul = $('sorties');
    ul.textContent = '';
    if (!(snap.violations || []).length) {
      const li = document.createElement('li');
      li.textContent = 'Aucune sortie de page enregistrée.';
      ul.appendChild(li);
      return;
    }
    for (const v of snap.violations) {
      const li = document.createElement('li');
      li.className = v.cleared ? 'pardonnee' : v.counted ? '' : 'ignoree';
      const heure = document.createElement('span');
      heure.textContent = new Date(v.ts).toLocaleTimeString('fr-FR');
      const qui = document.createElement('b');
      qui.textContent = v.pseudo;
      const quoi = document.createElement('span');
      quoi.textContent = v.reason + ' · ' + v.action + (v.awaySec != null ? ' · absent ' + v.awaySec + ' s' : '') + (v.cleared ? ' · pardonnée' : '');
      li.append(heure, qui, quoi);
      ul.appendChild(li);
    }
  }

  function renderChallenges() {
    const ul = $('epreuves');
    ul.textContent = '';
    (snap.challenges || []).forEach((c, i) => {
      const li = document.createElement('li');
      li.style.cssText = 'display:flex; gap:.7rem; align-items:center; padding:.35rem 0; border-bottom:1px solid var(--line)';
      const nom = document.createElement('span');
      nom.style.flex = '1';
      nom.textContent = (i + 1) + '. ' + c.title + ' (' + c.type + ')';
      li.appendChild(nom);
      if (c.neutralized) {
        const b = document.createElement('span');
        b.className = 'badge averti';
        b.textContent = 'neutralisée';
        li.appendChild(b);
      } else {
        li.appendChild(actionBtn('Neutraliser', 'secondaire', () => ask({
          titre: 'Neutraliser « ' + c.title + ' » ?',
          texte: 'Tous les joueurs franchissent cette épreuve avec les points complets, y compris ceux qui n\'y sont pas encore arrivés. Une sauvegarde de la base est faite avant. Action définitive jusqu\'à la remise à zéro.',
          ok: 'Neutraliser', danger: true,
        }, () => send('challenge.neutralize', { challengeId: c.id }))));
      }
      ul.appendChild(li);
    });
  }

  let alerteTimer = null;
  function alerte(text) {
    const a = $('alerte');
    a.textContent = text;
    a.classList.remove('cache');
    clearTimeout(alerteTimer);
    alerteTimer = setTimeout(() => a.classList.add('cache'), 7000);
  }

  // ---- Messages ------------------------------------------------------------------------
  const handlers = {
    'organizer.ok'(d) {
      sessionStorage.setItem(TOKEN_KEY, d.token);
      $('mdp').value = '';
      show('tableau');
    },
    'organizer.snapshot'(d) {
      snap = d;
      renderRound(); renderPlayers(); renderChallenges(); renderViolations(); renderJournal(); renderStats(d.stats);
    },
    'player.recoveryCode'(d) {
      $('recovery-code-pseudo').textContent = d.pseudo;
      $('recovery-code-value').textContent = d.code;
      $('recovery-code-expiry').textContent = 'Valable jusqu’à ' + new Date(d.expiresAt).toLocaleTimeString('fr-FR');
      $('recovery-code-panel').classList.remove('cache');
      $('recovery-code-panel').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
    'round.state'(d) { if (snap) { snap.round = d; renderRound(); } },
    'stats.tick'(d) { renderStats(d); },
    'suspect.log'(d) { alerte(d.pseudo + ' a réussi ' + d.challengeId + ' en ' + d.seconds + ' s : à vérifier (voir le journal)'); },
    'violation.log'(d) {
      if (d.counted) alerte(d.pseudo + ' : ' + d.reason + ' (avertissement ' + d.warning + ')' + (d.action === 'disqualifié' ? ', disqualifié' : ''));
    },
    error(d) {
      if (d.for === 'organizer.login') {
        sessionStorage.removeItem(TOKEN_KEY);
        let t = ERREURS[d.code] || 'Erreur : ' + d.code;
        if (d.code === 'locked') t += ' Réessaie dans ' + d.retryAfterSec + ' s.';
        setMsg($('msg-login'), t, 'ko');
        show('connexion');
      } else {
        setMsg($('msg-org'), ERREURS[d.code] || 'Erreur : ' + d.code, 'ko');
      }
    },
  };

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(proto + '//' + location.host + '/ws');
    ws.onopen = () => {
      retry = 0;
      $('etat').textContent = 'en ligne';
      $('etat').classList.add('en-ligne');
      const token = sessionStorage.getItem(TOKEN_KEY);
      if (token) send('organizer.login', { token });
      else show('connexion');
    };
    ws.onclose = () => {
      $('etat').textContent = 'reconnexion...';
      $('etat').classList.remove('en-ligne');
      setTimeout(connect, Math.min(1000 * 2 ** retry++, 8000));
    };
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m && m.ts) clockOffset = Date.parse(m.ts) - Date.now();
      if (m && m.v === 1 && handlers[m.type]) {
        if (m.type === 'organizer.snapshot') setMsg($('msg-org'), '');
        handlers[m.type](m.data || {});
      }
    };
  }

  // ---- Actions -------------------------------------------------------------------------
  $('form-login').addEventListener('submit', (e) => {
    e.preventDefault();
    setMsg($('msg-login'), '');
    send('organizer.login', { password: $('mdp').value });
  });
  $('btn-start').onclick = () => send('round.start', { roundId: 'r1', durationSec: Math.round(Number($('duree').value) * 60) });
  $('btn-pause').onclick = () => send('round.pause', { roundId: 'r1' });
  $('btn-resume').onclick = () => send('round.resume', { roundId: 'r1' });
  $('btn-end').onclick = () => ask({
    titre: 'Terminer la manche ?', texte: 'Plus personne ne pourra envoyer de réponse.', ok: 'Terminer', danger: true,
  }, () => send('round.end', { roundId: 'r1' }));
  $('btn-event').onclick = () => send('event.trigger', { type: $('ev-type').value, text: $('ev-texte').value });
  $('btn-recovery-code-close').onclick = () => $('recovery-code-panel').classList.add('cache');
  $('btn-nouvelle').onclick = () => $('btn-reset').onclick();
  $('btn-reset').onclick = () => ask({
    titre: 'Remettre les scores à zéro ?',
    texte: 'Tous les points et toutes les étapes sont effacés. Pour confirmer, tape : ' + RESET_PHRASE,
    champs: [{ name: 'confirmation', label: 'Confirmation', value: '' }],
    ok: 'Tout remettre à zéro', danger: true,
  }, (v) => send('scores.reset', { confirmation: v.confirmation }));

  MONTAGNE.dessiner(document.querySelector('#connexion .decor'), {});
  connect();
})();
