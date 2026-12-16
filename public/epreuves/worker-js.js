'use strict';
// Exécute le code JavaScript d'un joueur, dans un Worker isolé (pas d'accès à la page). Le serveur n'est
// jamais concerné : ce code ne quitte pas le navigateur du joueur. Le Worker est arrêté s'il dure trop.
self.onmessage = (e) => {
  const { code, vars = {}, epilogue = '' } = e.data;
  const logs = [];
  let sent;
  let hasSent = false;
  const envoyer = (v) => { sent = v; hasSent = true; };
  const afficher = (...a) => { if (logs.length < 200) logs.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); };
  try {
    const names = Object.keys(vars);
    const fn = new Function(...names, 'envoyer', 'afficher', code + epilogue);
    const ret = fn(...names.map((n) => vars[n]), envoyer, afficher);
    self.postMessage({ ok: true, sent, hasSent, logs, ret });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.message) || err), logs });
  }
};
