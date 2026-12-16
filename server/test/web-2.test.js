'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const challenge = require('../src/challenges/web-2');

const DIFFICULTIES = ['découverte', 'explorateur', 'expert'];
const CODE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/;

// Petit évaluateur statique adapté aux balises et sélecteurs émis par cette épreuve.
// Il vérifie les nœuds, le texte, les attributs et les déclarations CSS directes; un vrai navigateur
// reste nécessaire pour valider le comportement exact de son parseur HTML et getComputedStyle().
function parseHtml(html) {
  const root = { tag: '#root', attrs: {}, text: '', children: [], parent: null };
  const stack = [root];
  const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
  const tokens = html.match(/<!--[\s\S]*?-->|<![^>]*>|<\/?[a-zA-Z][^>]*>|[^<]+/g) || [];
  for (const token of tokens) {
    if (token.startsWith('<!--') || token.startsWith('<!')) continue;
    const tagMatch = token.match(/^<\s*(\/)?\s*([a-zA-Z][\w-]*)/);
    if (!tagMatch) {
      stack[stack.length - 1].text += token;
      continue;
    }
    const tag = tagMatch[2].toLowerCase();
    if (tagMatch[1]) {
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const attrs = {};
    const attrText = token.slice(tagMatch[0].length, token.length - (token.endsWith('/>') ? 2 : 1));
    const attrPattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    for (const match of attrText.matchAll(attrPattern)) attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
    const node = { tag, attrs, text: '', children: [], parent: stack[stack.length - 1] };
    node.parent.children.push(node);
    if (!voidTags.has(tag) && !token.endsWith('/>')) stack.push(node);
  }
  return root;
}

function parseSelector(selector) {
  const parts = [];
  const relations = [];
  let buffer = '';
  let pending = null;
  let brackets = 0;
  let quote = '';
  const flush = () => {
    const value = buffer.trim();
    if (!value) return;
    if (parts.length) relations.push(pending || ' ');
    parts.push(value);
    buffer = '';
    pending = null;
  };
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];
    if (quote) {
      buffer += ch;
      if (ch === quote) quote = '';
      continue;
    }
    if ((ch === '"' || ch === "'") && brackets) { quote = ch; buffer += ch; continue; }
    if (ch === '[') brackets++;
    if (ch === ']') brackets--;
    if (!brackets && /\s/.test(ch)) {
      flush();
      if (parts.length && !pending && !/[>+]/.test(selector.slice(i + 1).match(/^\s*./)?.[0] || '')) pending = ' ';
      continue;
    }
    if (!brackets && (ch === '>' || ch === '+')) {
      flush();
      pending = ch;
      continue;
    }
    buffer += ch;
  }
  flush();
  if (!parts.length || relations.length !== parts.length - 1) throw new Error(`Sélecteur non pris en charge : ${selector}`);
  return { parts, relations };
}

function matchesCompound(node, compound) {
  let rest = compound;
  const tag = rest.match(/^(\*|[a-zA-Z][\w-]*)/);
  if (tag) {
    if (tag[1] !== '*' && node.tag !== tag[1].toLowerCase()) return false;
    rest = rest.slice(tag[0].length);
  }
  while (rest) {
    let match = rest.match(/^\.([\w-]+)/);
    if (match) {
      if (!(node.attrs.class || '').split(/\s+/).includes(match[1])) return false;
      rest = rest.slice(match[0].length);
      continue;
    }
    match = rest.match(/^\[([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\]]+))\]/);
    if (match) {
      const wanted = match[2] ?? match[3] ?? match[4].trim();
      if (node.attrs[match[1].toLowerCase()] !== wanted) return false;
      rest = rest.slice(match[0].length);
      continue;
    }
    match = rest.match(/^:nth-child\((\d+)\)/);
    if (match) {
      const siblings = node.parent ? node.parent.children : [];
      if (siblings.indexOf(node) + 1 !== Number(match[1])) return false;
      rest = rest.slice(match[0].length);
      continue;
    }
    throw new Error(`Sélecteur non pris en charge : ${compound}`);
  }
  return true;
}

function matchesSelector(node, selector) {
  const { parts, relations } = typeof selector === 'string' ? parseSelector(selector) : selector;
  function at(current, partIndex) {
    if (!current || !matchesCompound(current, parts[partIndex])) return false;
    if (partIndex === 0) return true;
    const relation = relations[partIndex - 1];
    if (relation === '>') return at(current.parent, partIndex - 1);
    if (relation === '+') {
      const siblings = current.parent ? current.parent.children : [];
      const previous = siblings[siblings.indexOf(current) - 1];
      return at(previous, partIndex - 1);
    }
    for (let parent = current.parent; parent; parent = parent.parent) if (at(parent, partIndex - 1)) return true;
    return false;
  }
  return at(node, parts.length - 1);
}

function allElements(root) {
  const result = [];
  function visit(node) {
    for (const child of node.children) { result.push(child); visit(child); }
  }
  visit(root);
  return result;
}

function textContent(node) {
  return `${node.text}${node.children.map(textContent).join('')}`.replace(/\s+/g, ' ').trim();
}

function cssRules(css) {
  return Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g), (match) => ({
    selectors: match[1].split(',').map((x) => parseSelector(x.trim())),
    declarations: Object.fromEntries(Array.from(match[2].matchAll(/([\w-]+)\s*:\s*([^;]+)/g), (decl) => [decl[1].trim(), decl[2].trim()])),
  }));
}

function computedStyles(node, rules) {
  const result = {};
  for (const rule of rules) {
    if (rule.selectors.some((selector) => matchesSelector(node, selector))) Object.assign(result, rule.declarations);
  }
  return result;
}

function evaluate(files, tests) {
  const root = parseHtml(files.html);
  const elements = allElements(root);
  const rules = cssRules(files.css);
  return tests.map((spec) => {
    const nodes = elements.filter((node) => matchesSelector(node, spec.selector));
    if (typeof spec.count === 'number' && nodes.length !== spec.count) return false;
    if (spec.count && typeof spec.count === 'object' && (nodes.length < spec.count.min || nodes.length > spec.count.max)) return false;
    if (spec.count === undefined && nodes.length < 1) return false;
    const first = nodes[0];
    if ((spec.text || spec.styles || spec.attrs) && !first) return false;
    if (spec.text?.equals !== undefined && textContent(first) !== spec.text.equals.replace(/\s+/g, ' ').trim()) return false;
    if (spec.text?.contains !== undefined && !textContent(first).includes(spec.text.contains.replace(/\s+/g, ' ').trim())) return false;
    if (spec.attrs && Object.entries(spec.attrs).some(([name, value]) => first.attrs[name] !== value)) return false;
    if (spec.styles) {
      const got = computedStyles(first, rules);
      if (Object.entries(spec.styles).some(([name, value]) => got[name] !== value)) return false;
    }
    return true;
  });
}

test('web-2 : métadonnées du gouffre et contrôle navigateur', () => {
  assert.strictEqual(challenge.id, 'web-2');
  assert.strictEqual(challenge.type, 'web');
  assert.strictEqual(challenge.title, 'Le gouffre à franchir');
  assert.deepStrictEqual(challenge.modes, ['html']);
  assert.strictEqual(challenge.clientVerified, true);
  assert.strictEqual(typeof challenge.reference, 'function');
});

test('web-2 : chaque difficulté a une page courte, cassée et des tests dans la grammaire', () => {
  for (const difficulty of DIFFICULTIES) {
    const built = challenge.build(7124, difficulty);
    const { data } = built;
    assert.ok(built.statement.length >= 20);
    assert.deepStrictEqual(Object.keys(data.files).sort(), ['css', 'html', 'js']);
    assert.ok(data.files.html.length + data.files.css.length + data.files.js.length <= 4000);
    assert.deepStrictEqual(data.editable, ['html', 'css']);
    assert.strictEqual(data.files.js, '');
    assert.ok(data.tests.length >= 3);
    for (const spec of data.tests) {
      assert.deepStrictEqual(Object.keys(spec).filter((key) => !['description', 'selector', 'count', 'text', 'styles', 'attrs'].includes(key)), []);
      assert.ok(spec.description.length >= 5);
      parseSelector(spec.selector);
      if (spec.styles) for (const value of Object.values(spec.styles)) assert.ok(/^(?:rgb\(\d+, \d+, \d+\)|\d+px|flex|center|700)$/.test(value), `style non calculable par le test : ${value}`);
    }
  }
});

test('web-2 : les passages changent avec la graine', () => {
  const first = challenge.build(101, 'découverte');
  const repeated = challenge.build(101, 'découverte');
  assert.deepStrictEqual(first, repeated);
  const signatures = new Set(Array.from({ length: 30 }, (_, i) => JSON.stringify(challenge.build(i + 700, 'découverte').data)));
  assert.ok(signatures.size >= 25, `seulement ${signatures.size} pages distinctes sur 30`);
  assert.ok(first.data.scene.steps.length >= 3 && first.data.scene.steps.length <= 5);
});

test('web-2 : énoncés et données changent réellement entre les difficultés', () => {
  const built = DIFFICULTIES.map((difficulty) => challenge.build(14587, difficulty));
  assert.strictEqual(new Set(built.map((x) => x.statement)).size, 3);
  assert.strictEqual(new Set(built.map((x) => JSON.stringify(x.data.scene))).size, 3);
});

test('web-2 : tous les tests échouent au départ et passent sur la référence', () => {
  for (const difficulty of DIFFICULTIES) {
    for (const seed of [19, 833, 6021]) {
      const { data } = challenge.build(seed, difficulty);
      const reference = challenge.reference(data, difficulty);
      assert.deepStrictEqual(evaluate(data.files, data.tests), data.tests.map(() => false), `${difficulty}: la page de départ devrait échouer à chaque test`);
      assert.deepStrictEqual(evaluate(reference, data.tests), data.tests.map(() => true), `${difficulty}: la référence devrait passer chaque test`);
    }
  }
});

test('web-2 : découverte corrige les balises de corde et les teintes', () => {
  const { data } = challenge.build(345, 'découverte');
  assert.match(data.files.html, /<ul class="steps"><div class="step">/);
  assert.match(data.files.html, /<header><h2>/);
  assert.match(data.files.css, /rgb\(255, 0, 0\)/);
  assert.match(data.tests.find((x) => x.selector === 'section.gorge').styles['background-color'], /^rgb\(/);
  assert.ok(data.scene.steps.length >= 3);
});

test('web-2 : explorateur exige flex, marges et centrage en pixels', () => {
  const { data } = challenge.build(1991, 'explorateur');
  assert.ok(data.tests.some((x) => x.styles?.display === 'flex' && x.styles?.['justify-content'] === 'center'));
  assert.ok(data.tests.some((x) => x.styles?.['margin-top']?.endsWith('px')));
  assert.ok(data.tests.some((x) => x.styles?.['margin-left']?.endsWith('px')));
  assert.ok(data.tests.some((x) => x.styles?.['text-align'] === 'center'));
});

test('web-2 : expert utilise enfant direct, rang, voisin et attribut', () => {
  const { data } = challenge.build(271, 'expert');
  const selectors = data.tests.map((x) => x.selector).join(' ');
  assert.match(selectors, />/);
  assert.match(selectors, /:nth-child\(/);
  assert.match(selectors, /\+/);
  assert.match(selectors, /\[data-/);
  const ref = challenge.reference(data, 'expert');
  assert.match(ref.css, /\[data-ready="true"\] > ol\.trail > li:nth-child\(2\)/);
});

test('web-2 : code consonant, solve, check, refus des entrées absurdes et indices', () => {
  const built = challenge.build(5884, 'expert');
  assert.match(built.answer, CODE);
  assert.strictEqual(built.data.revealCode, built.answer);
  assert.strictEqual(challenge.solve(JSON.parse(JSON.stringify(built.data)), 'expert'), built.answer);
  assert.strictEqual(challenge.check(`  ${built.answer.toLowerCase()} `, built.answer), true);
  for (const bad of [undefined, null, '', ' ', {}, [], NaN, Infinity, true, 'x'.repeat(1000), 'AAAA-1111']) assert.strictEqual(challenge.check(bad, built.answer), false);
  const hints = challenge.hints('expert', built);
  assert.strictEqual(hints.length, 3);
  assert.strictEqual(new Set(hints).size, 3);
  assert.ok(hints.every((hint) => hint.length >= 15 && !hint.includes(built.answer)));
});
