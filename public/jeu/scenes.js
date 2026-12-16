'use strict';

// Les décors : à côté du code, le sticker du joueur joue ce que fait son programme.
// Ils se construisent avec les données propres au joueur. Ils ne savent pas si une réponse est bonne :
// seul le serveur le dit, et la page appelle alors verdict(true ou false).
//   SCENE.monter(idEpreuve, boite, sticker, data)   dessine le décor de départ
//   SCENE.apercu(info)                              réaction en direct (tests web, texte écrit)
//   await SCENE.executer(info)                      joue l'exécution
//   await SCENE.verdict(ok)                         ouvre le passage, ou le refuse
(function () {
  const calme = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duree = (ms) => (calme ? 1 : ms);
  const pause = (ms) => new Promise((r) => setTimeout(r, duree(ms)));
  const fin = (a) => a.finished.catch(() => {});
  const tr = (x, y) => `translate(${x}px, ${y}px)`;
  const sur = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const court = (t, n) => { const s = String(t === null || t === undefined ? '' : t); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const nombre = (n) => (typeof n === 'number' && Math.abs(n) >= 1e7 ? n.toExponential(2) : String(n));

  let svg = null;
  let scene = null;
  let jeton = 0; // un décor remplacé interrompt les animations en cours

  const $ = (id) => svg.querySelector('#' + id);
  const bloc = (x, y, l, h, c, extra = '') => `<rect x="${x}" y="${y}" width="${l}" height="${h}" fill="${c}" ${extra}/>`;
  const txt = (x, y, t, taille = 18, couleur = '#fff', extra = '') =>
    `<text x="${x}" y="${y}" text-anchor="middle" font-family="Consolas, 'Cascadia Mono', monospace" font-size="${taille}" font-weight="700" fill="${couleur}" ${extra}>${sur(t)}</text>`;
  const terrain = (y) => bloc(-600, y, 1800, 600 - y, '#23213a') + bloc(-600, y, 1800, 6, '#4a4770');
  const ciel = `<defs><linearGradient id="hq-ciel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b0d1f"/><stop offset="1" stop-color="#2b2a55"/></linearGradient></defs>
    <rect x="-600" width="1800" height="600" fill="url(#hq-ciel)"/>
    ${Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 137) % 600}" cy="${(i * 61) % 250}" r="${1 + (i % 3) / 2}" fill="#fff" opacity="${0.25 + (i % 5) / 12}"/>`).join('')}
    <circle cx="520" cy="90" r="28" fill="#f4f1dc"/>
    <path d="M-600 420 L-80 270 L40 360 L170 220 L320 380 L430 280 L560 390 L700 290 L1200 420Z" fill="#1c1c3a"/>`;

  // ---- Le sticker ----------------------------------------------------------------------
  let depart = [60, 440];
  const personnage = (x, y) => {
    depart = [x, y];
    return `<ellipse id="ombre" rx="30" ry="7" fill="#000" opacity=".4" style="transform:${tr(x, y)}"/>
      <g id="heros" style="transform:${tr(x, y)}"><g id="corps"><g transform="translate(0 -34) scale(1.35)">__STICKER__</g></g></g>
      <text id="bulle" text-anchor="middle" font-size="34" font-weight="800" fill="#fff" opacity="0">?</text>`;
  };
  const position = () => { const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec($('heros').style.transform); return m ? [Number(m[1]), Number(m[2])] : depart; };
  const placer = (x, y) => { $('heros').style.transform = tr(x, y); $('ombre').style.transform = tr(x, y); };

  // Il se déplace par bonds, en s'écrasant un peu à la réception.
  async function bond(x, y, ms = 300, hauteur = 46) {
    const j = jeton;
    const [x0, y0] = position();
    const a = $('heros').animate([{ transform: tr(x0, y0) }, { transform: tr((x0 + x) / 2, Math.min(y0, y) - hauteur), offset: 0.5 }, { transform: tr(x, y) }], { duration: duree(ms), easing: 'ease-in-out' });
    $('ombre').animate([{ transform: tr(x0, y0) }, { transform: tr(x, y) }], { duration: duree(ms), easing: 'ease-in-out' });
    placer(x, y);
    await fin(a);
    if (j !== jeton) return;
    await fin($('corps').animate([{ transform: 'scale(1,1)' }, { transform: 'scale(1.18,.82)' }, { transform: 'scale(1,1)' }], { duration: duree(120) }));
  }
  async function perplexe() {
    if (!svg) return;
    const [x, y] = position();
    const b = $('bulle');
    b.setAttribute('x', x + 34); b.setAttribute('y', y - 66);
    await fin($('corps').animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-14deg)' }, { transform: 'rotate(12deg)' }, { transform: 'rotate(0)' }], { duration: duree(450) }));
    await fin(b.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: duree(700) }));
  }
  const secouer = (el) => fin(el.animate([0, -7, 7, -5, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: duree(420) }));
  const paraitre = (el, ms = 300) => el.animate([{ opacity: 0, transform: 'translateY(-24px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: duree(ms), easing: 'cubic-bezier(.23,1,.32,1)' });
  const fete = async (x, y) => { for (let i = 0; i < 2; i += 1) await bond(x, y, 280, 50); };
  const glisser = (el, vers, ms) => fin(el.animate([{ transform: 'translate(0, 0)' }, { transform: vers }], { duration: duree(ms), easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'forwards' }));

  // Découpe une phrase en lignes, en gardant la place de chaque caractère dans le message.
  function lignes(texte, large) {
    const out = [];
    let debut = 0;
    while (debut < texte.length) {
      let coupe = Math.min(texte.length, debut + large);
      if (coupe < texte.length) { const e = texte.lastIndexOf(' ', coupe); if (e > debut) coupe = e; }
      out.push({ debut, t: texte.slice(debut, coupe) });
      debut = coupe + (texte[coupe] === ' ' ? 1 : 0);
    }
    return out;
  }

  // ---- 1. La porte : le programme lit les nombres, puis tape sa réponse sur le digicode -----
  const porte = {
    dessin(data) {
      const liste = data.liste || [];
      const vus = liste.slice(0, 6);
      this.dalles = vus.length;
      const reste = liste.length > 6;
      const pierres = Array.from({ length: 30 }, (_, i) => `<rect x="${152 + (i % 6) * 52 + (Math.floor(i / 6) % 2) * 14}" y="${150 + Math.floor(i / 6) * 40}" width="48" height="36" rx="6" fill="${i % 4 ? '#565474' : '#4b496a'}"/>`).join('');
      const battant = (x) => `${bloc(x, 205, 75, 185, '#7a5334')}${[1, 2, 3].map((k) => `<path d="M${x + k * 19} 208 V390" stroke="#5d3d24" stroke-width="3"/>`).join('')}<path d="M${x} 240 H${x + 75} M${x} 340 H${x + 75}" stroke="#3b3a50" stroke-width="10"/>`;
      const dalle = (i, t) => `<g id="dalle${i}">${bloc(52 + i * 72, 428, 66, 34, '#3b3960', 'rx="8" stroke="#6b6894" stroke-width="2"')}${txt(85 + i * 72, 451, t, String(t).length > 5 ? 13 : 18)}</g>`;
      return `${ciel}${terrain(390)}${pierres}<path d="M205 390 V235 Q205 165 280 165 Q355 165 355 235 V390Z" fill="#05040a"/>
        <path id="lumiere" d="M205 390 V235 Q205 165 280 165 Q355 165 355 235 V390Z" fill="#c8f135" opacity="0"/>
        <g id="b-g" style="transform-origin:205px 300px">${battant(205)}<circle cx="266" cy="300" r="6" fill="#e8c15a"/></g>
        <g id="b-d" style="transform-origin:355px 300px">${battant(280)}<circle cx="294" cy="300" r="6" fill="#e8c15a"/></g>
        <path id="cadre" d="M198 390 V235 Q198 158 280 158 Q362 158 362 235 V390" fill="none" stroke="#35334f" stroke-width="16"/>
        ${bloc(398, 248, 128, 120, '#2f2d45', 'rx="12" stroke="#6b6894" stroke-width="3"')}${bloc(406, 260, 112, 38, '#06130a', 'rx="6"')}
        ${txt(462, 287, '_ _', 22, '#c8f135', 'id="ecran"')}
        ${Array.from({ length: 9 }, (_, i) => bloc(427 + (i % 3) * 26, 308 + Math.floor(i / 3) * 18, 18, 12, '#8a86b0', 'rx="3"')).join('')}${bloc(454, 368, 16, 24, '#35334f')}
        ${vus.map((n, i) => dalle(i, nombre(n))).join('')}${reste ? dalle(6, '…') : ''}
        ${personnage(46, 408)}`;
    },
    async executer({ lus = [], valeur }) {
      const vus = [];
      for (const i of lus) {
        const d = i < this.dalles ? i : 6;
        if (vus[vus.length - 1] !== d) vus.push(d);
        if (vus.length >= 10) break;
      }
      for (const d of vus) {
        if (!$('dalle' + d)) continue;
        await bond(85 + d * 72, 436, 240, 34);
        $('dalle' + d).firstElementChild.setAttribute('fill', '#6d6a2a');
      }
      await bond(440, 404, 320);
      if (valeur === undefined) return perplexe();
      const t = court(nombre(valeur), 9);
      for (let k = 1; k <= t.length; k += 1) { $('ecran').textContent = t.slice(0, k); await pause(140); }
      return pause(200);
    },
    async verdict(ok) {
      if (!ok) {
        $('ecran').setAttribute('fill', '#ff5c6c');
        await Promise.all([secouer($('b-g')), secouer($('b-d')), secouer($('cadre'))]);
        await bond(378, 440, 240);
        return perplexe();
      }
      $('ecran').setAttribute('fill', '#fff'); $('ecran').textContent = 'OK';
      $('lumiere').animate([{ opacity: 0 }, { opacity: 0.9 }], { duration: duree(500), fill: 'forwards' });
      for (const id of ['b-g', 'b-d']) $(id).animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(.08)' }], { duration: duree(700), easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'forwards' });
      await pause(500);
      await bond(280, 392, 450, 70);
      return fin($('corps').animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.35)', opacity: 0 }], { duration: duree(450), fill: 'forwards' }));
    },
  };

  // ---- 5. La tour : la réponse devient la hauteur de la tour ------------------------------
  const tour = {
    dessin(data) {
      const liste = data.liste || [];
      this.max = Math.max(1, ...liste);
      this.vus = liste.slice(0, 5);
      this.h = 0;
      const h = (n) => Math.max(4, Math.min(1, n / this.max) * 250);
      return `${ciel}${terrain(450)}
        ${this.vus.map((n, i) => `<g>${bloc(40 + i * 66, 450 - h(n), 56, h(n), '#4b496a', `id="col${i}" rx="4"`)}${txt(68 + i * 66, 442 - h(n), nombre(n), String(n).length > 5 ? 12 : 16)}</g>`).join('')}
        ${liste.length > 5 ? txt(380, 440, '…', 26) : ''}
        <g id="tour"></g>${txt(478, 478, '', 20, '#c8f135', 'id="hauteur"')}
        ${personnage(26, 450)}`;
    },
    async executer({ lus = [], valeur }) {
      let n = 0;
      for (const i of lus) {
        if (i >= this.vus.length) continue;
        const col = $('col' + i);
        await bond(68 + i * 66, Number(col.getAttribute('y')), 240, 40);
        col.setAttribute('fill', '#6d6a2a');
        if ((n += 1) >= 8) break;
      }
      await bond(400, 450, 320, 60);
      if (typeof valeur !== 'number') return perplexe();
      this.h = Math.max(0, Math.min(1, valeur / this.max)) * 280;
      $('hauteur').textContent = `réponse : ${nombre(valeur)}`;
      for (let k = 0; k * 36 < this.h; k += 1) {
        const bas = k * 36;
        const haut = Math.min(this.h, bas + 36);
        $('tour').insertAdjacentHTML('beforeend', `<g>${bloc(443, 450 - haut, 70, haut - bas, k % 2 ? '#c24b3a' : '#e8e2d0')}${bloc(435, 450 - haut, 86, 6, '#2f3a63')}</g>`);
        paraitre($('tour').lastElementChild, 160);
        await pause(100);
      }
      return pause(200);
    },
    async verdict(ok) {
      if (!ok) { await secouer($('tour')); return perplexe(); }
      return bond(478, 450 - this.h, 700, 90);
    },
  };

  // ---- 2 et 6. Ponts : chaque test réussi de la page pose une planche ----------------------
  const passerelle = (decor) => ({
    dessin(data) {
      this.n = Math.max(1, (data.tests || []).length);
      this.ok = [];
      this.l = 300 / this.n;
      return `${ciel}${bloc(-600, 360, 1800, 240, decor.fond)}
        ${decor.eau ? '<path d="M150 520 q30 -14 60 0 t60 0 t60 0 t60 0 t60 0" fill="none" stroke="#3f7fd0" stroke-width="5" opacity=".8"/>' : ''}
        <path d="M-600 360 H150 L135 600 H-600Z M450 360 H1200 V600 H465Z" fill="#2c2947"/><path d="M-600 360 H150 M450 360 H1200" stroke="#6b6894" stroke-width="8"/>
        <path d="M150 300 Q300 392 450 300" fill="none" stroke="#c8a26a" stroke-width="5"/>
        <path d="M150 260 V366 M450 260 V366" stroke="#8a6238" stroke-width="14" stroke-linecap="round"/>
        ${Array.from({ length: this.n }, (_, i) => `${bloc(152 + i * this.l, 350, this.l - 4, 18, 'none', `id="vide${i}" rx="4" stroke="#6b6894" stroke-width="2" stroke-dasharray="5 5"`)}<g id="planche${i}" opacity="0">${bloc(152 + i * this.l, 350, this.l - 4, 18, decor.bois, 'rx="4"')}</g>`).join('')}
        ${txt(300, 250, '', 18, '#c8f135', 'id="compte"')}
        ${personnage(84, 356)}`;
    },
    apercu({ tests }) {
      if (!tests) return;
      this.ok = tests;
      for (let i = 0; i < this.n; i += 1) {
        const p = $('planche' + i);
        const deja = p.getAttribute('opacity') === '1';
        const la = !!tests[i];
        p.setAttribute('opacity', la ? '1' : '0');
        $('vide' + i).setAttribute('opacity', la ? '0' : '1');
        if (la && !deja) paraitre(p, 240);
      }
      $('compte').textContent = `${tests.filter(Boolean).length} / ${this.n}`;
    },
    async executer(info) {
      this.apercu(info);
      let i = 0;
      while (i < this.n && this.ok[i]) { await bond(150 + i * this.l + this.l / 2, 352, 220, 26); i += 1; }
      if (i === this.n) return bond(500, 356, 340, 60);
      const x = 150 + i * this.l + Math.min(this.l / 2, 40);
      await bond(x, 352, 260, 30);
      await fin($('heros').animate([{ transform: tr(x, 352) }, { transform: tr(x + 10, 580) }], { duration: duree(500), easing: 'ease-in' }));
      await pause(150);
      placer(84, 356);
      return null;
    },
    async verdict(ok) { if (!ok) return perplexe(); return fete(500, 356); },
  });

  // ---- 3. Le registre : les lignes trouvées s'écrivent dans le grand livre ----------------
  const registre = {
    dessin() {
      return `${ciel}${terrain(470)}
        ${bloc(96, 130, 408, 300, '#7c2d3a', 'rx="14"')}${bloc(110, 142, 380, 276, '#f4f2ec', 'rx="8"')}
        <g id="page">${txt(300, 280, 'Lance ta requête', 20, '#6b6880')}</g>
        <g id="sceau" transform="translate(300 430)"><circle r="26" fill="#d9a441"/>${txt(0, 8, '?', 24, '#3b2a10', 'id="signe"')}</g>
        ${personnage(56, 470)}`;
    },
    async executer({ colonnes = [], rangs = [], total = 0 }) {
      const page = $('page');
      const cols = colonnes.slice(0, 3);
      const x = (i) => 110 + (380 / Math.max(1, cols.length)) * (i + 0.5);
      const large = cols.length > 2 ? 11 : 17;
      page.innerHTML = cols.map((c, i) => txt(x(i), 172, court(c, large), 14, '#6b6880')).join('') + '<path d="M122 182 H478" stroke="#6b6880" stroke-width="2"/>';
      const vus = rangs.slice(0, 5);
      for (let k = 0; k < vus.length; k += 1) {
        await bond(84, 224 + k * 40, 220, 26);
        page.insertAdjacentHTML('beforeend', `<g>${bloc(120, 194 + k * 40, 360, 32, '#c8f135', 'rx="7"')}${cols.map((_, i) => txt(x(i), 216 + k * 40, court(vus[k][i], large), 15, '#1c1a26')).join('')}</g>`);
        paraitre(page.lastElementChild, 200);
      }
      page.insertAdjacentHTML('beforeend', txt(300, 406, total ? `${total} ligne${total > 1 ? 's' : ''}` : 'aucune ligne', 15, '#6b6880'));
      return pause(250);
    },
    async verdict(ok) {
      if (!ok) { $('signe').textContent = '✗'; await secouer($('sceau')); return perplexe(); }
      $('signe').textContent = '✓';
      await bond(300, 430, 420, 60);
      return fete(540, 470);
    },
  };

  // ---- 7. Le tunnel : chaque ligne trouvée allume une salle ------------------------------
  const tunnel = {
    dessin() {
      this.lits = 0;
      return `${ciel}${terrain(440)}<path d="M40 440 V220 Q300 90 560 220 V440Z" fill="#4a4560"/>
        ${[0, 1, 2, 3, 4].map((i) => { const x = 62 + i * 100; return `<path d="M${x} 440 V320 a38 38 0 0 1 76 0 V440Z" fill="#05040a"/><path id="salle${i}" d="M${x} 440 V320 a38 38 0 0 1 76 0 V440Z" fill="#ffd98a" opacity="0"/>${txt(x + 38, 264, '', 13, '#fff', `id="nom${i}"`)}`; }).join('')}
        ${txt(300, 210, '', 18, '#c8f135', 'id="compte"')}
        ${personnage(26, 440)}`;
    },
    async executer({ rangs = [], total = 0 }) {
      this.lits = Math.min(5, rangs.length);
      for (let i = 0; i < this.lits; i += 1) {
        await bond(100 + i * 100, 440, 240);
        $('salle' + i).animate([{ opacity: 0 }, { opacity: 0.8 }], { duration: duree(260), fill: 'forwards' });
        $('nom' + i).textContent = court(rangs[i][0], 12);
      }
      $('compte').textContent = total ? `${total} ligne${total > 1 ? 's' : ''}` : 'aucune salle';
      return pause(250);
    },
    async verdict(ok) {
      if (!ok) {
        for (let i = 0; i < 5; i += 1) $('salle' + i).setAttribute('fill', '#ff5c6c');
        return perplexe();
      }
      return fete(560, 440);
    },
  };

  // ---- 4. Le mur : la proposition s'écrit sous le message gravé --------------------------
  const mur = {
    dessin(data) {
      const texte = String(data.ciphertext || '');
      const large = Math.max(18, Math.min(30, Math.ceil(texte.length / 4) + 2));
      const ls = lignes(texte, large);
      const pas = Math.min(22, 470 / large);
      const haut = Math.min(68, 300 / Math.max(1, ls.length));
      this.cases = [];
      const corps = ls.map((l, k) => [...l.t].map((c, i) => {
        if (c === ' ') return '';
        const x = 300 - (l.t.length * pas) / 2 + i * pas;
        const y = 128 + k * haut;
        this.cases.push(l.debut + i);
        return `${txt(x + pas / 2, y + 26, c, pas * 0.85, '#211f33')}${bloc(x + 1, y + 32, pas - 3, pas + 4, '#2a2740', 'rx="4"')}${txt(x + pas / 2, y + 32 + pas * 0.82, '', pas * 0.75, '#c8f135', `id="l${l.debut + i}"`)}`;
      }).join('')).join('');
      this.texte = '';
      return `${ciel}${terrain(470)}<g id="pan">${bloc(52, 116, 496, Math.max(200, ls.length * haut + 36), '#6a668c', 'rx="14"')}${corps}</g>${personnage(30, 470)}`;
    },
    apercu({ texte }) {
      if (texte === undefined) return;
      this.texte = String(texte);
      for (const i of this.cases) $('l' + i).textContent = (this.texte[i] || '').toUpperCase();
    },
    async executer(info) {
      this.apercu(info);
      for (const i of this.cases) $('l' + i).textContent = '';
      for (const i of this.cases) {
        if (!this.texte[i]) continue;
        $('l' + i).textContent = this.texte[i].toUpperCase();
        await pause(25);
      }
      return bond(90, 470, 300);
    },
    async verdict(ok) {
      if (!ok) { await secouer($('pan')); return perplexe(); }
      await glisser($('pan'), 'translate(0, 370px)', 1100);
      $('pan').style.opacity = '0';
      await bond(300, 470, 500, 80);
      return fete(540, 470);
    },
  };

  // ---- 8. Le sommet : la cloche sonne le message ----------------------------------------
  const sommet = {
    dessin(data) {
      const gravure = lignes(String(data.ciphertext || ''), 40).slice(0, 3);
      return `${ciel}<path d="M-600 600 V480 H60 L220 400 H420 L560 480 H1200 V600Z" fill="#23213a"/><path d="M220 400 H420 L462 428 L420 424 L372 442 L320 422 L268 442 L216 422 L178 428Z" fill="#f4f2ec"/>
        <path d="M250 400 V220 M390 400 V220" stroke="#c8381f" stroke-width="18"/><path d="M222 224 H418" stroke="#c8381f" stroke-width="22"/>
        <g id="cloche" style="transform-origin:320px 235px"><path d="M320 235 V258" stroke="#8a6328" stroke-width="5"/><path d="M290 320 Q290 256 320 256 Q350 256 350 320Z" fill="#d9a441"/><circle cx="320" cy="327" r="9" fill="#8a6328"/></g>
        ${gravure.map((l, i) => txt(300, 130 + i * 24, l.t, 16, '#ffd98a')).join('')}
        <path d="M500 480 V230" stroke="#a5a1ba" stroke-width="7"/><g id="drapeau"><path d="M504 430 h70 l-16 20 l16 20 h-70z" fill="#c8f135"/></g>
        <g id="dit"></g>${personnage(90, 480)}`;
    },
    apercu({ texte }) {
      if (texte === undefined) return;
      $('dit').innerHTML = lignes(String(texte).toUpperCase(), 40).slice(0, 3).map((l, i) => txt(300, 510 + i * 22, l.t, 16, '#c8f135')).join('');
    },
    async executer(info) {
      this.apercu(info);
      await bond(232, 400, 420, 70);
      for (let i = 0; i < 2; i += 1) await fin($('cloche').animate([0, 22, -18, 8, 0].map((a) => ({ transform: `rotate(${a}deg)` })), { duration: duree(420) }));
      return null;
    },
    async verdict(ok) {
      if (!ok) return perplexe();
      $('drapeau').animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-200px)' }], { duration: duree(1200), easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'forwards' });
      return fete(320, 400);
    },
  };

  const DECORS = {
    'algo-1': porte,
    'web-1': passerelle({ fond: '#14132b', bois: '#b9834f', eau: true }),
    'sql-1': registre,
    'crypto-1': mur,
    'algo-2': tour,
    'web-2': passerelle({ fond: '#07060e', bois: '#c8a26a', eau: false }),
    'sql-2': tunnel,
    'crypto-2': sommet,
  };

  window.SCENE = {
    monter(id, boite, sticker, data) {
      jeton += 1;
      scene = DECORS[id] || null;
      svg = null;
      boite.textContent = '';
      if (!scene) return;
      const s = sticker || { perso: 0, fond: 0 };
      boite.innerHTML = `<svg viewBox="0 0 600 600" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${scene.dessin(data || {}).replace('__STICKER__', AVATAR.dessin(s))}</svg>`;
      svg = boite.firstElementChild;
    },
    apercu(info) { if (svg && scene.apercu && info) scene.apercu(info); },
    async executer(info) { if (svg) await scene.executer(info || {}); },
    async verdict(ok) { if (svg) await scene.verdict(ok); },
    perplexe,
  };
})();
