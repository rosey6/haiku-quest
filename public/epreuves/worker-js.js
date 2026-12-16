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
  // On note les cases de la liste que le programme lit : le décor du jeu les montre dans le même ordre.
  const lus = [];
  const originaux = new WeakMap();
  const suivre = (liste) => {
    const vue = new Proxy(liste, {
      get(t, cle) {
        if (lus.length < 200 && typeof cle === 'string' && /^\d+$/.test(cle) && Number(cle) < t.length) lus.push(Number(cle));
        return t[cle];
      },
    });
    originaux.set(vue, liste);
    return vue;
  };
  // Une liste suivie ne peut pas être renvoyée à la page telle quelle : on rend la vraie liste.
  const rendre = (v) => originaux.get(v) || v;
  try {
    const names = Object.keys(vars);
    const fn = new Function(...names, 'envoyer', 'afficher', code + epilogue);
    let ret = fn(...names.map((n) => (Array.isArray(vars[n]) ? suivre(vars[n]) : vars[n])), envoyer, afficher);
    if (ret && typeof ret === 'object') for (const k of Object.keys(ret)) ret[k] = rendre(ret[k]);
    self.postMessage({ ok: true, sent: rendre(sent), hasSent, logs, ret, lus });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err && err.message) || err), logs, lus });
  }
};
