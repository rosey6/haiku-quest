'use strict';

// Épreuves de cryptographie : un message chiffré à retrouver, à la main ou avec un petit programme
// (JavaScript ou Python). Seule la réponse (le message déchiffré) part au serveur, qui la compare.
(function () {
  const HQ = window.HQ;
  const el = HQ.el;
  const MODE_LABEL = { texte: 'À la main', javascript: 'JavaScript', python: 'Python' };
  const STARTER = {
    javascript: '// `texte` contient le message chiffré, `donnees` toutes les informations du défi.\nlet resultat = "";\n// ton déchiffrement ici\nenvoyer(resultat);\n',
    python: '# `texte` contient le message chiffré, `donnees` toutes les informations du défi.\nresultat = ""\n# ton déchiffrement ici\nenvoyer(resultat)\n',
  };

  HQ.types.crypto = {
    mount(zone, ctx) {
      const c = ctx.challenge;
      const d = c.data;
      const base = `hq-crypto:${ctx.pseudo}:${c.challengeId}`;
      const modes = c.modes.filter((m) => MODE_LABEL[m]);
      let mode = HQ.load(base + ':mode');
      if (!modes.includes(mode)) mode = modes[0];
      const code = { javascript: HQ.load(base + ':js') || STARTER.javascript, python: HQ.load(base + ':py') || STARTER.python };
      let reponse = HQ.load(base + ':texte') || '';

      const bloc = el('div', { class: 'message-chiffre' });
      bloc.append(el('p', { class: 'discret', text: d.method || 'Message chiffré' }), el('pre', { class: 'chiffre', text: d.ciphertext }));
      if (d.note) bloc.append(el('p', { class: 'note-crypto', text: d.note }));

      const tabs = modes.length > 1 ? HQ.tabs(modes.map((m) => ({ id: m, label: MODE_LABEL[m] })), mode, (m) => switchMode(m)) : null;
      const textBox = el('div', { class: 'zone-texte' });
      const saisie = el('textarea', { class: 'reponse-texte', rows: '3', placeholder: 'Écris ici le message déchiffré', spellcheck: 'false' });
      saisie.value = reponse;
      saisie.addEventListener('input', () => { reponse = saisie.value; HQ.save(base + ':texte', reponse); ctx.apercu({ texte: reponse }); });
      ctx.apercu({ texte: reponse });
      textBox.append(el('p', { class: 'aide-code', text: 'Écris le message en clair (majuscules, accents et espaces multiples n\'ont pas d\'importance).' }), saisie);
      const codeBox = el('div', { class: 'zone-code cache' });
      const aide = el('p', { class: 'aide-code' });
      const editor = HQ.codeEditor('', null, () => ctx.runTest());
      codeBox.append(aide, editor);
      zone.append(bloc);
      if (tabs) zone.append(tabs.bar);
      zone.append(textBox, codeBox);

      function switchMode(m) {
        mode = m;
        HQ.save(base + ':mode', m);
        textBox.classList.toggle('cache', m !== 'texte');
        codeBox.classList.toggle('cache', m === 'texte');
        if (m === 'python') HQ.preloadPython();
        if (m !== 'texte') {
          editor.value = code[m];
          aide.textContent = (m === 'javascript' ? 'Écris du JavaScript.' : 'Écris du Python (il se charge au premier essai).') + ' `texte` contient le message chiffré ; appelle envoyer(message_déchiffré). Ctrl+Entrée pour lancer.';
        }
        ctx.clearFeedback();
      }
      editor.addEventListener('input', () => {
        if (mode === 'javascript') { code.javascript = editor.value; HQ.save(base + ':js', editor.value); }
        if (mode === 'python') { code.python = editor.value; HQ.save(base + ':py', editor.value); }
      });
      switchMode(mode);

      async function value() {
        if (mode === 'texte') {
          const t = reponse.trim();
          return t ? { value: t } : { error: 'Écris d\'abord le message déchiffré.' };
        }
        const r = await HQ.runCode(mode, code[mode], { texte: d.ciphertext, donnees: JSON.parse(JSON.stringify(d)) }, (t) => ctx.setMsg(t, ''));
        const info = r.logs && r.logs.length ? 'Sortie : ' + r.logs.slice(0, 5).join(' | ') : '';
        if (!r.ok) return { error: 'Ton programme a une erreur : ' + r.error, info };
        if (!r.hasSent) return { error: 'Ton programme n\'a pas appelé envoyer(...) : il faut lui donner le message déchiffré.', info };
        if (typeof r.sent !== 'string') return { error: 'La réponse envoyée doit être du texte (' + HQ.format(r.sent) + ').', info };
        return { value: r.sent, info };
      }

      return {
        async test() {
          const r = await value();
          if (r.error) return r;
          return { message: 'Ton message déchiffré : « ' + r.value + ' » (pas encore envoyé)', info: r.info };
        },
        async answer() {
          const r = await value();
          if (r.error) return r;
          return { answer: r.value, mode, info: r.info, scene: { texte: r.value.trim() } };
        },
        reset() {
          ctx.confirm('Effacer ton travail sur cette épreuve ?', (ok) => {
            if (!ok) return;
            if (mode === 'texte') { reponse = ''; saisie.value = ''; HQ.save(base + ':texte', ''); } else {
              code[mode] = STARTER[mode]; editor.value = code[mode]; HQ.save(base + (mode === 'javascript' ? ':js' : ':py'), code[mode]);
            }
            ctx.clearFeedback();
          });
        },
        destroy() { zone.textContent = ''; },
      };
    },
  };
})();
