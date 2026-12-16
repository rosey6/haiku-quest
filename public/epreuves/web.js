'use strict';

// Épreuves web (HTML et CSS) : le joueur répare une page, l'aperçu s'affiche dans un cadre isolé et passe
// des tests. Quand tous passent, un code unique est révélé et c'est lui qui part au serveur.
// Limite connue : cette épreuve est vérifiée par le navigateur (le serveur n'exécute jamais de code de joueur).
(function () {
  const HQ = window.HQ;
  const el = HQ.el;
  const FILE_LABEL = { html: 'HTML', css: 'CSS', js: 'JavaScript' };

  // Le départ arrive sur une seule ligne : on l'indente pour qu'il se lise, sans rien changer à son contenu.
  function indenter(code, lang) {
    if (!code || code.includes('\n')) return code;
    let niveau = 0;
    const brut = lang === 'html' ? code.replace(/>\s*</g, '>\n<')
      : lang === 'css' ? code.replace(/([{;}])\s*/g, '$1\n') : code;
    return brut.trim().split('\n').map((l) => {
      const ferme = lang === 'html' ? /^<\//.test(l) : l.startsWith('}');
      if (ferme) niveau = Math.max(0, niveau - 1);
      const ligne = '  '.repeat(niveau) + l;
      const ouvre = lang === 'html' ? /^<[a-z]/i.test(l) && !l.includes('</') : l.endsWith('{');
      if (ouvre) niveau += 1;
      return ligne;
    }).join('\n');
  }

  HQ.types.web = {
    mount(zone, ctx) {
      const c = ctx.challenge;
      const d = c.data;
      const base = `hq-web:${ctx.pseudo}:${c.challengeId}`;
      const editable = (d.editable || ['html', 'css']).filter((f) => FILE_LABEL[f]);
      const depart = { html: indenter(d.files.html, 'html'), css: indenter(d.files.css, 'css'), js: d.files.js };
      const files = { ...depart };
      const saved = HQ.load(base + ':files');
      if (saved && typeof saved === 'object') for (const f of editable) if (typeof saved[f] === 'string') files[f] = saved[f];
      let current = editable[0];
      let allPassed = false;
      let seq = 0;
      let waiting = null;

      const tabs = HQ.tabs(editable.map((f) => ({ id: f, label: FILE_LABEL[f] })), current, (f) => { current = f; editor.value = files[f]; });
      const editor = HQ.codeEditor(files[current], (v) => { files[current] = v; HQ.save(base + ':files', files); schedule(); }, () => ctx.runTest());
      const liste = el('ul', { class: 'tests-web' });
      const code = el('div', { class: 'code-revele cache' });
      const frame = el('iframe', { class: 'apercu', title: 'Aperçu de ta page', sandbox: 'allow-scripts', src: '/apercu.html' });
      zone.append(
        el('div', { class: 'colonne-web' }, tabs.bar, editor, liste, code),
        el('div', { class: 'colonne-web' }, el('p', { class: 'discret', text: 'Aperçu de ta page' }), frame),
      );

      let frameReady = false;
      let timer = null;
      function render() {
        if (!frameReady) return Promise.resolve(null);
        const id = ++seq;
        return new Promise((resolve) => {
          waiting = { id, resolve };
          setTimeout(() => { if (waiting && waiting.id === id) { waiting = null; resolve(null); } }, 4000);
          frame.contentWindow.postMessage({ hq: 'render', id, html: files.html, css: files.css, js: files.js, tests: d.tests }, '*');
        });
      }
      function schedule() { clearTimeout(timer); timer = setTimeout(render, 500); }

      function showResults(results) {
        liste.textContent = '';
        let ok = 0;
        d.tests.forEach((t, i) => {
          const r = results[i] || { ok: false, why: 'pas encore évalué' };
          if (r.ok) ok += 1;
          const li = el('li', { class: r.ok ? 'ok' : 'ko' });
          li.append(el('span', { class: 'coche', text: r.ok ? '✓' : '✗' }), ' ', t.description);
          if (!r.ok) li.append(el('span', { class: 'discret', text: ' : ' + r.why }));
          liste.append(li);
        });
        allPassed = results.length === d.tests.length && ok === d.tests.length;
        ctx.apercu({ tests: d.tests.map((_, i) => !!(results[i] && results[i].ok)) });
        code.classList.toggle('cache', !allPassed);
        code.textContent = '';
        if (allPassed) code.append('Bravo, tous les tests passent. Ton code : ', el('strong', { text: d.revealCode }));
        return ok;
      }

      function onMessage(e) {
        if (e.source !== frame.contentWindow) return;
        const m = e.data;
        if (!m) return;
        if (m.hq === 'ready') { frameReady = true; render(); }
        if (m.hq === 'results') {
          if (waiting && waiting.id === m.id) { const w = waiting; waiting = null; w.resolve(m.results); }
          if (m.id === seq) showResults(m.results);
        }
      }
      window.addEventListener('message', onMessage);
      showResults([]);

      async function evaluate() {
        const results = await render();
        if (!results) return { error: 'L\'aperçu n\'a pas répondu. Réessaie dans un instant.' };
        const ok = showResults(results);
        return { ok, total: d.tests.length, scene: { tests: d.tests.map((_, i) => !!(results[i] && results[i].ok)) } };
      }

      return {
        async test() {
          const r = await evaluate();
          if (r.error) return r;
          return { message: `${r.ok} test${r.ok > 1 ? 's' : ''} réussi${r.ok > 1 ? 's' : ''} sur ${r.total}`, };
        },
        async answer() {
          const r = await evaluate();
          if (r.error) return r;
          if (r.ok !== r.total) return { error: `Il reste ${r.total - r.ok} test${r.total - r.ok > 1 ? 's' : ''} à réussir : le code n'apparaît que quand tout passe.`, scene: r.scene };
          return { answer: d.revealCode, mode: 'html', scene: r.scene };
        },
        reset() {
          ctx.confirm('Remettre la page de départ ? Ton travail actuel sera effacé.', (ok) => {
            if (!ok) return;
            for (const f of editable) files[f] = depart[f];
            editor.value = files[current];
            HQ.save(base + ':files', files);
            render();
            ctx.clearFeedback();
          });
        },
        destroy() { clearTimeout(timer); window.removeEventListener('message', onMessage); zone.textContent = ''; },
      };
    },
  };
})();
