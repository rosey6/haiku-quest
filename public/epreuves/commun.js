'use strict';

// Outils communs aux interfaces d'épreuves. Chaque type d'épreuve s'enregistre dans HQ.types[type] avec
//   mount(zone, ctx) -> api   où api = { answer(), test?(), reset?(), resize?(), destroy?() }
// Le code des joueurs s'exécute ici, dans leur navigateur, dans des Workers qu'on peut arrêter.
(function () {
  const HQ = (window.HQ = window.HQ || { types: {} });

  HQ.TYPE_LABELS = { algo: 'Algorithmique', web: 'Web (HTML et CSS)', sql: 'Bases de données', crypto: 'Cryptographie', reseau: 'Réseau' };

  const el = (tag, attrs, ...children) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v);
    }
    for (const c of children) if (c != null) e.append(c);
    return e;
  };
  HQ.el = el;

  // Valeur lisible pour l'encadré des variables ou des sorties.
  HQ.format = (v) => {
    if (v === undefined) return 'pas de valeur';
    let t;
    try { t = typeof v === 'string' ? JSON.stringify(v) : typeof v === 'number' ? String(v) : JSON.stringify(v); } catch (e) { t = String(v); }
    return t.length > 60 ? t.slice(0, 57) + '...' : t;
  };

  // ---- Exécution du code d'un joueur ---------------------------------------------------
  const TIMEOUT_MS = 5000;

  // JavaScript : un Worker neuf à chaque exécution, arrêté après 5 s (boucle infinie).
  HQ.runJs = (code, vars, epilogue) => new Promise((resolve) => {
    const w = new Worker('/epreuves/worker-js.js');
    const timer = setTimeout(() => {
      w.terminate();
      resolve({ ok: false, error: 'Ton programme met trop de temps (plus de 5 secondes) : il y a sûrement une boucle sans fin.', logs: [] });
    }, TIMEOUT_MS);
    w.onmessage = (e) => { clearTimeout(timer); w.terminate(); resolve(e.data); };
    w.onerror = (e) => { clearTimeout(timer); w.terminate(); resolve({ ok: false, error: e.message || 'Erreur dans le programme.', logs: [] }); };
    try { w.postMessage({ code, vars, epilogue: epilogue || '' }); } catch (e) { clearTimeout(timer); w.terminate(); resolve({ ok: false, error: 'Données non transmissibles : ' + e.message, logs: [] }); }
  });

  // Python : Pyodide est lourd (une dizaine de Mo), on garde un seul Worker pour toute la partie.
  let pyWorker = null;
  let pyReady = null;
  let pySeq = 0;
  function startPython(onStatus) {
    if (pyReady) return pyReady;
    pyWorker = new Worker('/epreuves/worker-py.js');
    pyReady = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { reject(new Error('Le chargement de Python prend trop de temps.')); }, 120000);
      pyWorker.addEventListener('message', function onMsg(e) {
        if (e.data.type === 'ready') { clearTimeout(timer); pyWorker.removeEventListener('message', onMsg); resolve(); }
        if (e.data.type === 'init-error') { clearTimeout(timer); reject(new Error(e.data.error)); }
      });
      pyWorker.onerror = (e) => { clearTimeout(timer); reject(new Error(e.message || 'Python n\'a pas pu démarrer.')); };
    }).catch((e) => { pyWorker && pyWorker.terminate(); pyWorker = null; pyReady = null; throw e; });
    if (onStatus) onStatus('Chargement de Python (la première fois, ça peut prendre quelques secondes)...');
    return pyReady;
  }
  // Lance le chargement de Python en arrière-plan (dès que le joueur ouvre l'onglet Python), pour qu'il soit
  // prêt quand il a fini d'écrire son code. Les erreurs sont ignorées ici : elles seront signalées à l'exécution.
  HQ.preloadPython = () => { startPython().catch(() => {}); };
  HQ.runPython = async (code, vars, onStatus) => {
    try { await startPython(onStatus); } catch (e) { return { ok: false, error: e.message, logs: [] }; }
    return new Promise((resolve) => {
      const id = ++pySeq;
      const timer = setTimeout(() => {
        pyWorker.terminate(); pyWorker = null; pyReady = null; // il sera relancé à la prochaine exécution
        resolve({ ok: false, error: 'Ton programme met trop de temps (plus de 5 secondes) : il y a sûrement une boucle sans fin.', logs: [] });
      }, TIMEOUT_MS);
      pyWorker.addEventListener('message', function onMsg(e) {
        if (e.data.id !== id) return;
        clearTimeout(timer); pyWorker.removeEventListener('message', onMsg); resolve(e.data);
      });
      try { pyWorker.postMessage({ id, code, vars }); } catch (e) { clearTimeout(timer); resolve({ ok: false, error: e.message, logs: [] }); }
    });
  };

  // Lance du code selon le langage et renvoie { ok, sent, hasSent, logs, error }.
  HQ.runCode = (mode, code, vars, onStatus) => (mode === 'python' ? HQ.runPython(code, vars, onStatus) : HQ.runJs(code, vars));

  // ---- Éditeur de code simple ----------------------------------------------------------
  // Zone de texte à chasse fixe : Tab insère deux espaces, Ctrl+Entrée lance (onRun).
  HQ.codeEditor = (value, onChange, onRun) => {
    const ta = el('textarea', { class: 'code', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off' });
    ta.value = value;
    ta.addEventListener('input', () => onChange && onChange(ta.value));
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const s = ta.selectionStart;
        ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(ta.selectionEnd);
        ta.selectionStart = ta.selectionEnd = s + 2;
        onChange && onChange(ta.value);
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && onRun) {
        e.preventDefault();
        onRun();
      }
    });
    return ta;
  };

  // Onglets de mode (Blocs / JavaScript / Python ...). Renvoie { bar, select(id), current() }.
  HQ.tabs = (items, initial, onSelect) => {
    const bar = el('div', { class: 'onglets-mode', role: 'tablist' });
    const btns = new Map();
    let current = initial;
    const select = (id, silent) => {
      current = id;
      for (const [k, b] of btns) { b.classList.toggle('actif', k === id); b.setAttribute('aria-selected', String(k === id)); }
      if (!silent && onSelect) onSelect(id);
    };
    for (const it of items) {
      const b = el('button', { type: 'button', class: 'secondaire onglet', role: 'tab', text: it.label });
      b.addEventListener('click', () => select(it.id));
      btns.set(it.id, b);
      bar.appendChild(b);
    }
    select(initial, true);
    return { bar, select, current: () => current };
  };

  // Stockage local du travail du joueur (survit à un rechargement de page).
  HQ.save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignoré */ } };
  HQ.load = (key) => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } };
})();
