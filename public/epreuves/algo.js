'use strict';

// Épreuves d'algorithmique : blocs (Blockly), JavaScript ou Python, selon les modes de l'épreuve.
// Tout s'exécute dans le navigateur du joueur ; le serveur recalcule la bonne réponse de son côté.
(function () {
  const HQ = window.HQ;
  const el = HQ.el;
  const gen = window.javascript.javascriptGenerator;
  const ORDER = window.javascript.Order;

  // ---- Blocs sur mesure ------------------------------------------------------------------
  Blockly.common.defineBlocksWithJsonArray([
    { type: 'ma_liste', message0: 'ma liste de nombres', output: 'Array', colour: 260, tooltip: 'La liste de ton défi' },
    {
      type: 'envoyer_code', message0: 'envoyer le code %1',
      args0: [{ type: 'input_value', name: 'VALEUR', check: 'Number' }],
      previousStatement: null, nextStatement: null, colour: 20, tooltip: 'Donne ta réponse',
    },
  ]);
  gen.forBlock.ma_liste = () => ['LISTE', ORDER.ATOMIC];
  gen.forBlock.envoyer_code = (block, g) => 'envoyer(' + (g.valueToCode(block, 'VALEUR', ORDER.NONE) || 'undefined') + ');\n';

  const VARIABLES = [{ name: 'total', id: 'v_total' }, { name: 'nombre', id: 'v_nombre' }];

  // Boîte à blocs. Hors niveau expert, la boucle propose directement la variable « nombre ».
  function makeToolbox(prepared) {
    const boucle = prepared
      ? { kind: 'block', type: 'controls_forEach', fields: { VAR: { id: 'v_nombre' } } }
      : { kind: 'block', type: 'controls_forEach' };
    const blk = (type) => ({ kind: 'block', type });
    return {
      kind: 'categoryToolbox',
      contents: [
        { kind: 'category', name: 'Ma liste', colour: '260', contents: [blk('ma_liste'), blk('lists_length'), blk('lists_getIndex')] },
        { kind: 'category', name: 'Boucles', colour: '120', contents: [boucle, blk('controls_for')] },
        { kind: 'category', name: 'Logique', colour: '210', contents: [blk('controls_if'), blk('logic_compare'), blk('logic_operation'), blk('logic_negate'), blk('logic_boolean')] },
        { kind: 'category', name: 'Variables', colour: '330', custom: 'VARIABLE' },
        {
          kind: 'category', name: 'Maths', colour: '230',
          contents: [blk('math_number'), blk('math_arithmetic'), blk('math_modulo'), blk('math_round')],
        },
        { kind: 'category', name: 'Porte', colour: '20', contents: [blk('envoyer_code')] },
      ],
    };
  }

  const THEME = Blockly.Theme.defineTheme('haiku', {
    name: 'haiku',
    base: Blockly.Themes.Classic,
    componentStyles: {
      workspaceBackgroundColour: '#08080b',
      toolboxBackgroundColour: '#17171d',
      toolboxForegroundColour: '#f4f4f0',
      flyoutBackgroundColour: '#202029',
      flyoutForegroundColour: '#f4f4f0',
      flyoutOpacity: 1,
      scrollbarColour: '#4a4a58',
      scrollbarOpacity: 0.6,
      insertionMarkerColour: '#ffffff',
      insertionMarkerOpacity: 0.3,
      cursorColour: '#c8f135',
    },
  });

  // Programme de départ : découverte de la porte à code = deux trous ; autres épreuves faciles ou moyennes =
  // squelette sans valeurs ; expert = espace vide.
  function starterProgram(c) {
    if (c.difficulty === 'expert') return null;
    const boucle = { type: 'controls_forEach', fields: { VAR: { id: 'v_nombre' } }, next: { block: { type: 'envoyer_code' } } };
    const depart = { type: 'variables_set', x: 24, y: 24, fields: { VAR: { id: 'v_total' } }, next: { block: boucle } };
    if (c.difficulty === 'découverte' && c.challengeId === 'algo-1') {
      depart.inputs = { VALUE: { block: { type: 'math_number', fields: { NUM: 0 } } } };
      boucle.inputs = {
        LIST: { block: { type: 'ma_liste' } },
        DO: { block: { type: 'math_change', fields: { VAR: { id: 'v_total' } } } },
      };
    }
    return { variables: VARIABLES, blocks: { languageVersion: 0, blocks: [depart] } };
  }

  const STARTER_CODE = {
    javascript: '// `liste` contient tes nombres. Appelle envoyer(ton_résultat) à la fin.\nlet total = 0;\nfor (const nombre of liste) {\n  // ton calcul ici\n}\nenvoyer(total);\n',
    python: '# `liste` contient tes nombres. Appelle envoyer(ton_résultat) à la fin.\ntotal = 0\nfor nombre in liste:\n    pass  # ton calcul ici\nenvoyer(total)\n',
  };
  const MODE_LABEL = { blocs: 'Blocs', javascript: 'JavaScript', python: 'Python' };

  HQ.types.algo = {
    mount(zone, ctx) {
      const c = ctx.challenge;
      const liste = c.data.liste;
      const base = `hq-algo:${ctx.pseudo}:${c.challengeId}`;
      const modes = c.modes.filter((m) => MODE_LABEL[m]);
      let mode = HQ.load(base + ':mode');
      if (!modes.includes(mode)) mode = modes[0];
      let workspace = null;
      const code = { javascript: HQ.load(base + ':js') || STARTER_CODE.javascript, python: HQ.load(base + ':py') || STARTER_CODE.python };

      // Liste du joueur (abrégée quand elle est longue)
      const chips = el('div', { class: 'liste-nombres' });
      chips.append(el('strong', { text: `Ta liste (${liste.length} nombres) : ` }));
      for (const n of liste.slice(0, 40)) chips.append(el('span', { text: String(n) }));
      if (liste.length > 40) chips.append(el('em', { text: ` … et ${liste.length - 40} autres (utilise un programme)` }));

      const tabs = modes.length > 1
        ? HQ.tabs(modes.map((m) => ({ id: m, label: MODE_LABEL[m] })), mode, (m) => switchMode(m))
        : null;
      const blocsBox = el('div', { class: 'zone-blocs' });
      const codeBox = el('div', { class: 'zone-code cache' });
      const aide = el('p', { class: 'aide-code' });
      const editor = HQ.codeEditor('', null, () => ctx.runTest());
      codeBox.append(aide, editor);
      zone.append(chips);
      if (tabs) zone.append(tabs.bar);
      zone.append(blocsBox, codeBox);

      // ---- Blocs ----
      const blocsKey = base + ':blocs';
      let saveTimer = null;
      function saveBlocks() {
        if (workspace) HQ.save(blocsKey, Blockly.serialization.workspaces.save(workspace));
      }
      function loadStarter() {
        workspace.clear();
        const prog = starterProgram(c);
        if (prog) Blockly.serialization.workspaces.load(prog, workspace);
        workspace.scrollCenter();
      }
      // La boîte à blocs peut créer une variable par défaut (« élément ») : on retire celles que rien n'utilise.
      function purgeUnusedVariables() {
        const map = workspace.getVariableMap();
        for (const v of map.getAllVariables()) {
          if (VARIABLES.some((x) => x.id === v.getId())) continue;
          if (!Blockly.Variables.getVariableUsesById(workspace, v.getId()).length) map.deleteVariable(v);
        }
      }
      function ensureWorkspace() {
        if (workspace) { Blockly.svgResize(workspace); return; }
        const prepared = c.difficulty !== 'expert';
        workspace = Blockly.inject(blocsBox, {
          theme: THEME, toolbox: makeToolbox(prepared), media: '/vendor/blockly/media/', trashcan: true,
          grid: { spacing: 24, length: 2, colour: '#2c2c36', snap: true },
          zoom: { controls: true, wheel: false, startScale: 0.8 },
        });
        // Variables du départ créées tout de suite, avant que la boîte à blocs n'invente « élément ».
        if (prepared) for (const v of VARIABLES) workspace.getVariableMap().createVariable(v.name, '', v.id);
        const saved = HQ.load(blocsKey);
        let restored = false;
        if (saved) { try { Blockly.serialization.workspaces.load(saved, workspace); restored = true; } catch (e) { restored = false; } }
        if (!restored) loadStarter();
        purgeUnusedVariables();
        setTimeout(purgeUnusedVariables, 500);
        workspace.addChangeListener((e) => {
          if (e.isUiEvent) return;
          clearTimeout(saveTimer);
          saveTimer = setTimeout(saveBlocks, 400);
        });
      }

      function switchMode(m) {
        mode = m;
        HQ.save(base + ':mode', m);
        blocsBox.classList.toggle('cache', m !== 'blocs');
        codeBox.classList.toggle('cache', m === 'blocs');
        if (m === 'python') HQ.preloadPython();
        if (m === 'blocs') ensureWorkspace();
        else {
          editor.value = code[m];
          aide.textContent = m === 'javascript'
            ? 'Écris du JavaScript. `liste` contient tes nombres ; appelle envoyer(résultat). Ctrl+Entrée pour lancer.'
            : 'Écris du Python. `liste` contient tes nombres ; appelle envoyer(résultat). Ctrl+Entrée pour lancer. (Python se charge au premier essai.)';
        }
        ctx.clearFeedback();
      }
      editor.addEventListener('input', () => {
        if (mode === 'javascript') { code.javascript = editor.value; HQ.save(base + ':js', editor.value); }
        if (mode === 'python') { code.python = editor.value; HQ.save(base + ':py', editor.value); }
      });

      // ---- Vérifications et exécution ----
      const jsName = (v) => (typeof gen.getVariableName === 'function' ? gen.getVariableName(v.getName()) : v.getName());

      async function runBlocks() {
        const blocs = workspace.getAllBlocks(false).filter((b) => !b.isShadow());
        if (!blocs.length) {
          return { error: c.difficulty === 'expert'
            ? 'Ton espace de travail est vide : assemble tes blocs, et termine par « envoyer le code ».'
            : 'Ton espace de travail est vide. Clique sur « Recommencer » pour retrouver le programme de départ.' };
        }
        if (!blocs.some((b) => b.type === 'envoyer_code')) {
          return { error: 'Il manque le bloc « envoyer le code » (catégorie Porte) : c\'est lui qui donne la réponse, il va tout à la fin.' };
        }
        const pointer = (b) => { Blockly.common.setSelected(b); workspace.centerOnBlock(b.id); };
        const vide = blocs.find((b) => b.type === 'envoyer_code' && !b.getInputTargetBlock('VALEUR'));
        if (vide) { pointer(vide); return { error: 'Le bloc « envoyer le code » est vide : branche-y ta variable (par exemple total).' }; }
        const incomplet = blocs.find((b) => b.inputList.some((i) => i.connection && i.connection.type === Blockly.ConnectionType.INPUT_VALUE && !i.connection.targetBlock()));
        if (incomplet) { pointer(incomplet); return { error: 'Un bloc est incomplet : « ' + incomplet.toString(30) + ' » attend une valeur. Je l\'ai sélectionné.' }; }

        const src = gen.workspaceToCode(workspace);
        const variables = workspace.getVariableMap().getAllVariables()
          .filter((v) => VARIABLES.some((x) => x.id === v.getId()) || Blockly.Variables.getVariableUsesById(workspace, v.getId()).length)
          .map((v) => ({ nom: v.getName(), js: jsName(v) }));
        const epilogue = '\nreturn {' + variables.map((v) => JSON.stringify(v.nom) + ': (typeof ' + v.js + ' === "undefined" ? undefined : ' + v.js + ')').join(', ') + '};';
        const r = await HQ.runJs(src, { LISTE: liste.slice() }, epilogue);
        const vars = r.ret ? Object.keys(r.ret).map((nom) => ({ nom, valeur: r.ret[nom] })) : [];
        return finish(r, vars, 'blocs');
      }

      async function runCode() {
        const r = await HQ.runCode(mode, code[mode], { liste: liste.slice() }, (t) => ctx.setMsg(t, ''));
        return finish(r, [], mode);
      }

      // Transforme le résultat d'une exécution en réponse ou en message utile.
      function finish(r, vars, m) {
        const info = r.logs && r.logs.length ? 'Sortie : ' + r.logs.slice(0, 5).join(' | ') : '';
        const lus = r.lus || []; // cases de la liste lues : le décor les montre
        if (!r.ok) return { error: 'Ton programme a une erreur : ' + r.error, vars, info };
        if (!r.hasSent) {
          return { error: m === 'blocs' ? 'Ton programme n\'a pas atteint « envoyer le code ».' : 'Ton programme n\'a pas appelé envoyer(...) : il faut lui donner ta réponse.', vars, info, scene: { lus } };
        }
        const v = r.sent;
        if (typeof v !== 'number' || !Number.isFinite(v)) {
          return { error: m === 'blocs'
            ? 'Le code envoyé n\'est pas un nombre. Une variable est sûrement utilisée avant d\'avoir une valeur : pense à « définir total à 0 » au début.'
            : 'La réponse envoyée n\'est pas un nombre (' + HQ.format(v) + ').', vars, info };
        }
        return { value: v, vars, info, scene: { lus, valeur: v } };
      }

      const execute = () => (mode === 'blocs' ? runBlocks() : runCode());

      switchMode(mode);

      return {
        async test() {
          const r = await execute();
          if (r.error) return { error: r.error, vars: r.vars, info: r.info };
          return { message: 'Ton programme donne : ' + r.value + ' (pas encore envoyé)', vars: r.vars, info: r.info };
        },
        async answer() {
          const r = await execute();
          if (r.error) return { error: r.error, vars: r.vars, info: r.info, scene: r.scene };
          return { answer: r.value, mode, vars: r.vars, info: r.info, scene: r.scene };
        },
        reset() {
          ctx.confirm(mode === 'blocs' ? 'Remettre le programme de départ ? Tes blocs actuels seront effacés.' : 'Remettre le code de départ ? Ton code actuel sera effacé.', (ok) => {
            if (!ok) return;
            if (mode === 'blocs') { loadStarter(); saveBlocks(); } else {
              code[mode] = STARTER_CODE[mode]; editor.value = code[mode];
              HQ.save(base + (mode === 'javascript' ? ':js' : ':py'), code[mode]);
            }
            ctx.clearFeedback();
            ctx.setMsg('Départ remis.', '');
          });
        },
        resize() { if (workspace && mode === 'blocs') Blockly.svgResize(workspace); },
        destroy() { clearTimeout(saveTimer); saveBlocks(); if (workspace) { workspace.dispose(); workspace = null; } zone.textContent = ''; },
      };
    },
  };
})();
