'use strict';

// Grand écran : affiche le parcours animé et le classement. Il ne fait que recevoir.
(function () {
  const $ = (id) => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const LIEUX = ['Départ', 'La porte', 'Le pont', 'Le registre', 'Le mur', 'La tour', 'Le gouffre', 'Le tunnel', 'Le trésor'];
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
  const svg = $('svg');
  const W = 1000, H = 440;
  function stationPos(i) {
    const n = totalSteps;
    const x = 70 + (i * (W - 140)) / n;
    const y = H / 2 + Math.sin(i * 0.95) * 95;
    return { x, y };
  }

  function drawTrack() {
    svg.textContent = '';
    const pts = Array.from({ length: totalSteps + 1 }, (_, i) => stationPos(i));
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
      d += ` Q ${pts[i].x} ${pts[i].y} ${mx} ${my}`;
    }
    d += ` L ${pts[pts.length - 1].x} ${pts[pts.length - 1].y}`;
    svg.appendChild(el('path', { d, class: 'route' }));
    svg.appendChild(el('path', { d, class: 'route-trait' }));
    pts.forEach((p, i) => {
      const g = el('g', { class: 'station', transform: `translate(${p.x} ${p.y})` });
      g.appendChild(el('circle', { r: i === 0 || i === totalSteps ? 15 : 11 }));
      if (i > 0) g.appendChild(el('text', { class: 'num', y: 5 }, String(i)));
      g.appendChild(el('text', { y: p.y > H / 2 ? 34 : -22 }, LIEUX[i] || 'Étape ' + i));
      svg.appendChild(g);
    });
    const layer = el('g', { id: 'avatars' });
    svg.appendChild(layer);
    avatars.clear();
    layoutAvatars(true);
  }

  // Place chaque joueur à son étape ; plusieurs joueurs au même endroit sont décalés.
  function layoutAvatars(instant) {
    const layer = $('avatars') || svg.appendChild(el('g', { id: 'avatars' }));
    for (const [id, g] of avatars) if (!players.has(id)) { g.remove(); avatars.delete(id); }
    const parEtape = new Map();
    for (const p of players.values()) {
      const s = Math.max(0, Math.min(totalSteps, p.step));
      if (!parEtape.has(s)) parEtape.set(s, []);
      parEtape.get(s).push(p);
    }
    for (const [s, liste] of parEtape) {
      liste.sort((a, b) => a.pseudo.localeCompare(b.pseudo));
      liste.forEach((p, k) => {
        const base = stationPos(s);
        const cote = k % 2 === 0 ? -1 : 1;
        const rang = Math.ceil(k / 2);
        const x = base.x + (k === 0 ? 0 : cote * (22 + rang * 8));
        const y = base.y - 42 - Math.floor(k / 2) * 26 * (k === 0 ? 0 : 1);
        let g = avatars.get(p.playerId);
        if (!g) {
          g = el('g', { class: 'avatar' });
          g.appendChild(el('g', { class: 'sticker', transform: 'scale(.72)' }));
          g.appendChild(el('circle', { class: 'anneau', r: 22, fill: 'none' }));
          g.appendChild(el('text', { class: 'nom', y: -26 }, p.pseudo));
          if (instant) g.style.transition = 'none';
          layer.appendChild(g);
          avatars.set(p.playerId, g);
          g.style.transform = `translate(${x}px, ${y}px)`;
          if (instant) requestAnimationFrame(() => (g.style.transition = ''));
        } else {
          g.style.transform = `translate(${x}px, ${y}px)`;
        }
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
