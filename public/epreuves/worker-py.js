'use strict';
// Exécute le code Python d'un joueur avec Pyodide (servi par notre serveur), dans un Worker isolé.
importScripts('/vendor/pyodide/pyodide.js');

let py = null;
const ready = (async () => {
  py = await loadPyodide({ indexURL: '/vendor/pyodide/' });
  self.postMessage({ type: 'ready' });
})().catch((e) => { self.postMessage({ type: 'init-error', error: String((e && e.message) || e) }); });

const plain = (v) => {
  if (v && typeof v.toJs === 'function') { const r = v.toJs({ create_proxies: false }); v.destroy(); return plain(r); }
  if (typeof v === 'bigint') return Number.isSafeInteger(Number(v)) ? Number(v) : String(v);
  if (Array.isArray(v)) return v.map(plain);
  if (v instanceof Map) return Object.fromEntries([...v].map(([k, x]) => [k, plain(x)]));
  return v;
};

self.onmessage = async (e) => {
  await ready;
  if (!py) return;
  const { id, code, vars = {} } = e.data;
  const logs = [];
  let sent;
  let hasSent = false;
  py.setStdout({ batched: (s) => { if (logs.length < 200) logs.push(s); } });
  py.setStderr({ batched: (s) => { if (logs.length < 200) logs.push(s); } });
  const ns = py.globals.get('dict')();
  try {
    ns.set('envoyer', (v) => { sent = plain(v); hasSent = true; });
    for (const [k, v] of Object.entries(vars)) ns.set(k, py.toPy(v));
    py.runPython(code, { globals: ns });
    self.postMessage({ id, ok: true, sent, hasSent, logs });
  } catch (err) {
    // Garde la dernière ligne utile de l'erreur Python (le numéro de ligne et le message).
    const msg = String((err && err.message) || err).trim().split('\n').slice(-3).join('\n');
    self.postMessage({ id, ok: false, error: msg, logs });
  } finally {
    ns.destroy();
  }
};
