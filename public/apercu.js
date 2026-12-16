'use strict';

// Page d'aperçu des épreuves web. Elle tourne dans un cadre isolé (sandbox, sans accès à notre site) :
// elle reçoit le HTML, le CSS et le JS du joueur, les affiche, puis exécute les tests de l'épreuve sur la page
// affichée et renvoie les résultats au parent. Elle ne communique avec personne d'autre.
(function () {
  const parentWin = window.parent;
  const clean = (s) => String(s).replace(/\s+/g, ' ').trim();

  function build(html, css, js) {
    const style = css ? `<style>${css}</style>` : '';
    const script = js ? `<script>${js}<\/script>` : '';
    if (/<html[\s>]/i.test(html)) {
      let out = html;
      out = /<\/head>/i.test(out) ? out.replace(/<\/head>/i, `${style}</head>`) : out.replace(/<html[^>]*>/i, (m) => `${m}<head>${style}</head>`);
      out = /<\/body>/i.test(out) ? out.replace(/<\/body>/i, `${script}</body>`) : out + script;
      return /^\s*<!doctype/i.test(out) ? out : '<!doctype html>' + out;
    }
    return `<!doctype html><html><head><meta charset="utf-8">${style}</head><body>${html}${script}</body></html>`;
  }

  function runTests(tests) {
    return tests.map((t) => {
      try {
        let nodes;
        try { nodes = document.querySelectorAll(t.selector); } catch (e) { return { ok: false, why: 'sélecteur invalide' }; }
        const n = nodes.length;
        if (t.count === undefined) {
          if (n < 1) return { ok: false, why: 'élément introuvable' };
        } else if (typeof t.count === 'number') {
          if (n !== t.count) return { ok: false, why: `${n} élément(s) trouvé(s), il en faut ${t.count}` };
        } else {
          if (t.count.min !== undefined && n < t.count.min) return { ok: false, why: `${n} élément(s), il en faut au moins ${t.count.min}` };
          if (t.count.max !== undefined && n > t.count.max) return { ok: false, why: `${n} élément(s), il en faut au plus ${t.count.max}` };
        }
        const first = nodes[0];
        if (t.text) {
          if (!first) return { ok: false, why: 'élément introuvable' };
          const got = clean(first.textContent);
          if (t.text.equals !== undefined && got !== clean(t.text.equals)) return { ok: false, why: 'texte différent' };
          if (t.text.contains !== undefined && !got.includes(clean(t.text.contains))) return { ok: false, why: 'texte attendu absent' };
        }
        if (t.styles) {
          if (!first) return { ok: false, why: 'élément introuvable' };
          const cs = getComputedStyle(first);
          for (const [prop, want] of Object.entries(t.styles)) {
            if (clean(cs.getPropertyValue(prop)) !== clean(want)) return { ok: false, why: `${prop} vaut « ${clean(cs.getPropertyValue(prop))} »` };
          }
        }
        if (t.attrs) {
          if (!first) return { ok: false, why: 'élément introuvable' };
          for (const [name, want] of Object.entries(t.attrs)) {
            if (first.getAttribute(name) !== want) return { ok: false, why: `attribut ${name} différent` };
          }
        }
        return { ok: true };
      } catch (e) {
        return { ok: false, why: 'erreur pendant le test' };
      }
    });
  }

  function onMessage(e) {
    if (e.source !== parentWin) return;
    const m = e.data;
    if (!m || m.hq !== 'render') return;
    const doc = build(String(m.html || ''), String(m.css || ''), String(m.js || ''));
    document.open();
    document.write(doc);
    document.close();
    // document.open() retire les écouteurs de la fenêtre : on remet le nôtre.
    window.addEventListener('message', onMessage);
    setTimeout(() => {
      let results;
      try { results = runTests(Array.isArray(m.tests) ? m.tests : []); } catch (err) { results = []; }
      parentWin.postMessage({ hq: 'results', id: m.id, results }, '*');
    }, 300);
  }

  window.addEventListener('message', onMessage);
  parentWin.postMessage({ hq: 'ready' }, '*');
})();
