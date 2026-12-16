'use strict';

// Grand écran : affiche le parcours animé et le classement. Il ne fait que recevoir.
(function () {
  const $ = (id) => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const DIFFICULTES = ['découverte', 'explorateur', 'expert'];

  let totalSteps = 8;
  let players = new Map(); // playerId -> { playerId, pseudo, difficulty, step, points, status }
  let board = { general: [], parDifficulte: {} };
  let onglet = 'général';
  let round = { status: 'attente', endsAt: null, remainingSec: null };
  let clockOffset = 0; // écart entre l'horloge du serveur et celle de cet écran
  const avatars = new Map(); // playerId -> <g>

  function el(name, attrs, text) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // ---- Parcours ------------------------------------------------------------------------
  // La montagne (jeu/montagne.js) porte les neuf camps ; on y pose les stickers des joueurs.
  let svg = null;
  const DERNIER = MONTAGNE.CAMPS.length - 1;
  const camp = (step) => Math.max(0, Math.min(DERNIER, step >= totalSteps ? DERNIER : step));

  function drawTrack() {
    if (svg) svg.remove();
    svg = MONTAGNE.dessiner($('parcours'), { etiquettes: true, cadrage: 'xMidYMax meet' });
    svg.appendChild(el('g', { id: 'avatars' }));
    avatars.clear();
    layoutAvatars(true);
  }

  // Le joueur suit le sentier en sautillant d'un camp au suivant.
  function marcher(g, de, vers, avant, apres) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !g.animate || vers !== de + 1) return;
    const chemin = el('path', { d: MONTAGNE.troncon(vers) });
    const L = chemin.getTotalLength(), [x0, y0] = MONTAGNE.CAMPS[de], [x1, y1] = MONTAGNE.CAMPS[vers];
    const images = Array.from({ length: 41 }, (_, i) => {
      const u = i / 40, pt = chemin.getPointAtLength(L * u);
      const dx = (1 - u) * (avant.x - x0) + u * (apres.x - x1), dy = (1 - u) * (avant.y - y0) + u * (apres.y - y1);
      return { transform: `translate(${pt.x + dx}px, ${pt.y + dy - Math.abs(Math.sin(u * Math.PI * 7)) * 9}px)` };
    });
    g.animate(images, { duration: 2200, easing: 'ease-in-out' });
  }

  // Place chaque joueur à côté de son camp, vers l'extérieur et au-dessus du nom, pour ne jamais recouvrir
  // le camp suivant. Au-delà de dix au même camp, les stickers se serrent et le classement donne les noms.
  const positions = new Map(); // playerId -> { x, y, camp }
  function layoutAvatars(instant) {
    const layer = svg && svg.querySelector('#avatars');
    if (!layer) return;
    for (const [id, g] of avatars) if (!players.has(id)) { g.remove(); avatars.delete(id); positions.delete(id); }
    const parCamp = new Map();
    for (const p of players.values()) {
      const c = camp(p.step);
      if (!parCamp.has(c)) parCamp.set(c, []);
      parCamp.get(c).push(p);
    }
    for (const [c, liste] of parCamp) {
      liste.sort((a, b) => a.pseudo.localeCompare(b.pseudo));
      const [cx, cy] = MONTAGNE.CAMPS[c];
      const serre = liste.length > 10;
      const parLigne = serre ? 10 : 5, pas = serre ? 34 : 56, dir = MONTAGNE.cote(c);
      liste.forEach((p, k) => {
        const x = cx + dir * (40 + (k % parLigne) * pas);
        const y = cy - 8 - Math.floor(k / parLigne) * (serre ? 36 : 54);
        let g = avatars.get(p.playerId);
        const nouveau = !g;
        if (nouveau) {
          g = el('g', { class: 'avatar' });
          g.appendChild(el('g', { class: 'sticker' }));
          g.appendChild(el('circle', { class: 'anneau', r: 22, fill: 'none' }));
          g.appendChild(el('text', { class: 'nom', y: -23 }));
          if (instant) g.style.transition = 'none';
          layer.appendChild(g);
          avatars.set(p.playerId, g);
        }
        const avant = positions.get(p.playerId);
        positions.set(p.playerId, { x, y, camp: c });
        g.style.transform = `translate(${x}px, ${y}px)`;
        if (avant && !instant && avant.camp !== c) marcher(g, avant.camp, c, avant, { x, y });
        if (nouveau && instant) requestAnimationFrame(() => (g.style.transition = ''));
        g.querySelector('.nom').textContent = serre ? '' : liste.length > 1 && p.pseudo.length > 6 ? p.pseudo.slice(0, 5) + '…' : p.pseudo;
        g.querySelector('.sticker').setAttribute('transform', serre ? 'scale(.6)' : 'scale(.72)');
        const image = g.querySelector('.sticker');
        const cle = p.sticker ? p.sticker.perso + '-' + p.sticker.fond : '';
        if (p.sticker && image.dataset.cle !== cle) { image.dataset.cle = cle; image.innerHTML = AVATAR.dessin(p.sticker); }
        g.classList.toggle('hors', p.status === 'hors ligne');
        g.classList.toggle('disq', p.status === 'disqualifié');
      });
    }
  }

  // ---- Classement ----------------------------------------------------------------------
  function renderOnglets() {
    const box = $('onglets');
    box.textContent = '';
    for (const nom of ['général', ...DIFFICULTES]) {
      const b = document.createElement('button');
      b.className = 'secondaire' + (nom === onglet ? ' actif' : '');
      b.textContent = nom[0].toUpperCase() + nom.slice(1);
      b.onclick = () => { onglet = nom; renderOnglets(); renderBoard(); };
      box.appendChild(b);
    }
  }
  function renderBoard() {
    const liste = onglet === 'général' ? board.general : board.parDifficulte[onglet] || [];
    const ol = $('classement');
    ol.textContent = '';
    if (!liste.length) {
      const v = document.createElement('p');
      v.className = 'vide';
      v.textContent = 'En attente de joueurs...';
      ol.appendChild(v);
      return;
    }
    liste.forEach((p, i) => {
      const li = document.createElement('li');
      if (p.status === 'hors ligne') li.className = 'hors';
      if (p.status === 'disqualifié') li.className = 'disq';
      const r = document.createElement('span'); r.className = 'rang'; r.textContent = String(i + 1);
      const n = document.createElement('span'); n.textContent = p.pseudo;
      if (p.sticker) n.insertAdjacentHTML('afterbegin', AVATAR.svg(p.sticker, '1.5rem'));
      const s = document.createElement('span'); s.className = 'pts'; s.textContent = String(p.points);
      li.append(r, n, s);
      ol.appendChild(li);
    });
    $('resume').textContent = players.size + ' joueur' + (players.size > 1 ? 's' : '');
  }

  // ---- Flux d'événements ---------------------------------------------------------------
  const flux = [];
  function pushFlux(text) {
    flux.unshift(text);
    flux.length = Math.min(flux.length, 4);
    const box = $('flux');
    box.textContent = '';
    for (const t of flux) { const s = document.createElement('span'); s.textContent = t; box.appendChild(s); }
  }

  // ---- Manche et événements ------------------------------------------------------------
  function fmt(sec) {
    sec = Math.max(0, Math.round(sec));
    return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
  }
  function renderRound() {
    const m = $('manche');
    if (round.status === 'en cours' && round.endsAt) m.textContent = fmt((Date.parse(round.endsAt) - (Date.now() + clockOffset)) / 1000);
    else if (round.status === 'pause') m.textContent = 'Pause ' + fmt(round.remainingSec || 0);
    else if (round.status === 'terminée') m.textContent = 'Manche terminée';
    else m.textContent = 'En attente du départ';
  }
  setInterval(renderRound, 500);

  let bandeauTimer = null;
  function bandeau(text) {
    const b = $('bandeau');
    b.textContent = text;
    b.classList.remove('cache');
    b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
    clearTimeout(bandeauTimer);
    bandeauTimer = setTimeout(() => b.classList.add('cache'), 8000);
  }
  const LIBELLES = { confettis: 'Confettis !', 'boss touché': 'Boss touché !', 'manche bonus': 'Manche bonus !' };

  // ---- Messages ------------------------------------------------------------------------
  const handlers = {
    'screen.snapshot'(d) {
      totalSteps = d.totalSteps || totalSteps;
      if (d.round) { round = d.round; renderRound(); }
      players = new Map((d.players || []).map((p) => [p.playerId, p]));
      drawTrack();
      flux.length = 0;
      (d.recentEvents || []).slice(0, 4).reverse().forEach((e) => pushFlux(e.text));
      renderBoard();
    },
    'player.advanced'(d) {
      const p = players.get(d.playerId);
      if (p) { p.step = d.step; p.points = d.points; }
      layoutAvatars();
      const g = avatars.get(d.playerId);
      if (g) { g.classList.remove('pulse'); void g.getBoundingClientRect(); g.classList.add('pulse'); }
      pushFlux(`${d.pseudo} a franchi l'étape ${d.step}`);
    },
    'leaderboard.update'(d) { board = d; renderBoard(); },
    'round.state'(d) {
      const avant = round.status;
      round = d;
      renderRound();
      if (avant !== d.status) pushFlux({ 'en cours': 'La manche commence !', pause: 'La manche est en pause', 'terminée': 'La manche est terminée', attente: 'En attente du départ' }[d.status] || '');
    },
    'event.fun'(d) { bandeau((LIBELLES[d.type] || d.type) + (d.text ? ' ' + d.text : '')); },
    'player.status'(d) {
      const p = players.get(d.playerId);
      if (p) { p.status = d.status; layoutAvatars(); }
      for (const l of [board.general, ...Object.values(board.parDifficulte || {})]) {
        const q = l.find((x) => x.playerId === d.playerId);
        if (q) q.status = d.status;
      }
      renderBoard();
    },
  };

  let retry = 0;
  function connect() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(proto + '//' + location.host + '/ws');
    ws.onopen = () => {
      retry = 0;
      $('etat').textContent = 'en ligne';
      $('etat').classList.add('en-ligne');
      ws.send(JSON.stringify({ v: 1, type: 'screen.join', ts: new Date().toISOString(), data: {} }));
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
      if (m && m.v === 1 && handlers[m.type]) handlers[m.type](m.data || {});
    };
  }

  drawTrack();
  renderOnglets();
  renderBoard();
  connect();
})();
