'use strict';

// Épreuves SQL : une mini-base SQLite (sql.js) propre au joueur, dans un Worker isolé. Le joueur écrit sa requête,
// voit le résultat, puis envoie ce résultat : le serveur le compare à celui qu'il a calculé lui-même.
(function () {
  const HQ = window.HQ;
  const el = HQ.el;
  const STARTER = '-- Écris ta requête ici, puis clique sur « Lancer » (ou Ctrl+Entrée).\nSELECT * FROM ';

  HQ.types.sql = {
    mount(zone, ctx) {
      const c = ctx.challenge;
      const data = c.data;
      const key = `hq-sql:${ctx.pseudo}:${c.challengeId}`;
      let sql = HQ.load(key) || STARTER;
      let last = null; // dernier résultat obtenu : { sql, columns, rows, total, truncated }

      // ---- Schéma de la base ----
      const schema = el('div', { class: 'schema-sql' });
      for (const t of data.tables) {
        const head = el('summary', {}, el('strong', { text: t.name }), el('span', { class: 'discret', text: ` (${t.columns.map((col) => col.name + ' ' + col.type).join(', ')}) · ${t.rows.length} lignes` }));
        const table = el('table', { class: 'resultat' });
        table.append(el('thead', {}, el('tr', {}, ...t.columns.map((col) => el('th', { text: col.name })))));
        const tb = el('tbody');
        for (const r of t.rows.slice(0, 5)) tb.append(el('tr', {}, ...r.map((v) => el('td', { text: v === null ? 'NULL' : String(v) }))));
        table.append(tb);
        schema.append(el('details', { open: data.tables.length <= 2 ? 'open' : null }, head, table));
      }
      const attendu = el('p', { class: 'aide-code' });
      attendu.textContent = 'Colonnes attendues, dans l\'ordre : ' + data.columns.join(', ') + '. ' + (data.ordered ? 'L\'ordre des lignes compte.' : 'L\'ordre des lignes ne compte pas.');

      const editor = HQ.codeEditor(sql, (v) => { sql = v; HQ.save(key, v); }, () => ctx.runTest());
      const resultat = el('div', { class: 'resultat-sql' });
      zone.append(el('div', { class: 'colonne-sql' }, schema), el('div', { class: 'colonne-sql' }, attendu, editor, resultat));

      // ---- Worker SQLite ----
      let worker = null;
      let ready = null;
      let seq = 0;
      function start() {
        worker = new Worker('/epreuves/worker-sql.js');
        const id = ++seq;
        ready = new Promise((resolve, reject) => {
          const t = setTimeout(() => reject(new Error('La base SQL n\'a pas pu démarrer.')), 20000);
          worker.addEventListener('message', function on(e) {
            if (e.data.id !== id) return;
            clearTimeout(t); worker.removeEventListener('message', on);
            if (e.data.ok) resolve(); else reject(new Error(e.data.error));
          });
          worker.onerror = (e) => { clearTimeout(t); reject(new Error(e.message || 'La base SQL n\'a pas pu démarrer.')); };
        });
        worker.postMessage({ type: 'init', id, tables: data.tables });
      }
      function exec(query) {
        return ready.then(() => new Promise((resolve) => {
          const id = ++seq;
          const timer = setTimeout(() => {
            worker.terminate(); start(); // base remise à neuf
            resolve({ ok: false, error: 'Ta requête met trop de temps (plus de 5 secondes).' });
          }, 5000);
          worker.addEventListener('message', function on(e) {
            if (e.data.id !== id) return;
            clearTimeout(timer); worker.removeEventListener('message', on); resolve(e.data);
          });
          worker.postMessage({ type: 'run', id, sql: query });
        })).catch((e) => ({ ok: false, error: e.message }));
      }
      start();

      function render(r) {
        resultat.textContent = '';
        if (!r.columns.length) { resultat.append(el('p', { class: 'discret', text: 'Aucune colonne : ta requête ne renvoie rien (utilise SELECT).' })); return; }
        const table = el('table', { class: 'resultat' });
        table.append(el('thead', {}, el('tr', {}, ...r.columns.map((n) => el('th', { text: n })))));
        const tb = el('tbody');
        for (const row of r.rows.slice(0, 50)) tb.append(el('tr', {}, ...row.map((v) => el('td', { text: v === null ? 'NULL' : String(v) }))));
        table.append(tb);
        resultat.append(table);
        if (r.total > 50) resultat.append(el('p', { class: 'discret', text: `… ${r.total - 50} autres lignes non affichées.` }));
      }

      // Exécute la requête de l'éditeur et prépare la réponse.
      async function run() {
        const q = sql.trim();
        if (!q || q === STARTER.trim()) return { error: 'Écris d\'abord ta requête SQL.' };
        const r = await exec(q);
        if (!r.ok) { resultat.textContent = ''; return { error: 'Erreur SQL : ' + r.error }; }
        last = { sql: q, columns: r.columns, rows: r.rows, total: r.total, truncated: r.truncated };
        render(last);
        return { ok: true };
      }

      const colonnes = (n) => `${n} colonne${n > 1 ? 's' : ''}`;
      return {
        async test() {
          const r = await run();
          if (r.error) return r;
          return { message: `${last.total} ligne${last.total > 1 ? 's' : ''}, ${colonnes(last.columns.length)} : ${last.columns.join(', ')}` };
        },
        async answer() {
          const r = await run();
          if (r.error) return r;
          const scene = { colonnes: last.columns, rangs: last.rows.slice(0, 6), total: last.total };
          if (last.columns.length !== data.columns.length) {
            return { scene, error: `Ta requête renvoie ${colonnes(last.columns.length)}, il en faut ${data.columns.length} : ${data.columns.join(', ')}.` };
          }
          if (last.truncated) return { scene, error: 'Ta requête renvoie beaucoup trop de lignes : vérifie ta condition.' };
          return { answer: last.rows, mode: 'sql', scene };
        },
        reset() {
          ctx.confirm('Effacer ta requête et remettre la base à neuf ?', (ok) => {
            if (!ok) return;
            sql = STARTER; editor.value = STARTER; HQ.save(key, STARTER);
            resultat.textContent = ''; last = null;
            worker.terminate(); start();
            ctx.clearFeedback();
          });
        },
        destroy() { if (worker) worker.terminate(); zone.textContent = ''; },
      };
    },
  };
})();
