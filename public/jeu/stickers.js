'use strict';
// Stickers originaux (dessinés en SVG, aucune image externe ni photo). Chaque sticker tient dans un carré arrondi
// centré en (0, 0). C'est le serveur qui attribue { perso, fond } à chaque joueur (server/src/stickers.js).
const AVATAR = (() => {
  const FONDS = ['#ff7a1a', '#00a86b', '#e8364f', '#2f6bff', '#8b3dff', '#00b8d4', '#ff4fa3', '#14213d'];
  const noir = '#17131f';
  const rond = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
  const ovale = (x, y, rx, ry, c, a = 0) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}" transform="rotate(${a} ${x} ${y})"/>`;
  const forme = (d, c) => `<path d="${d}" fill="${c}"/>`;
  const rect = (x, y, l, h, r, c) => `<rect x="${x}" y="${y}" width="${l}" height="${h}" rx="${r}" fill="${c}"/>`;
  const trait = (d, c, e = 1.6) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${e}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const yeux = (x, y, r = 2.4) => [-x, x].map((e) => rond(e, y, r, noir) + rond(e + r * .32, y - r * .35, r * .34, '#fff')).join('');
  const sourire = (y, l = 4, c = noir) => trait(`M${-l} ${y} Q0 ${y + l} ${l} ${y}`, c);
  const solaires = (y) => rect(-12, y - 3.5, 10.5, 7, 3, noir) + rect(1.5, y - 3.5, 10.5, 7, 3, noir) + trait(`M-2 ${y - 1.5} H2`, noir) + trait(`M-9.5 ${y - 1.5} l3 -.5 M4 ${y - 1.5} l3 -.5`, '#fff', 1);
  const casque = (y) => trait(`M-17 ${y} Q-18 ${y - 23} 0 ${y - 23} Q18 ${y - 23} 17 ${y}`, '#17131f', 3.4) + rect(-21, y - 5, 7, 12, 3, '#3df5a0') + rect(14, y - 5, 7, 12, 3, '#3df5a0');

  // [nom, expression, dessin]
  const PERSOS = [
    ['Robot', 'Y’a pas drap', () => trait('M0 -13 V-19', '#cfd8e8', 2.2) + rond(0, -19.5, 2.6, '#3df5a0') + rect(-19, -5, 4, 9, 2, '#9aa8c4') + rect(15, -5, 4, 9, 2, '#9aa8c4') + rect(-16, -13, 32, 27, 8, '#e4ebf7') + rect(-12, -8, 24, 14, 6, noir) + trait('M-8 -1 q3 -4 6 0 M2 -1 q3 -4 6 0', '#3df5a0', 2.2) + trait('M-6 10 H6', '#7d8aa8', 2)],
    ['Codeur', 'C’est comment ?', () => forme('M-20 19 Q-21 -20 0 -20 Q21 -20 20 19Z', '#2b2f45') + ovale(0, 1, 12, 13, '#8d5a3a') + yeux(4.8, -1) + sourire(5) + trait('M-5 14 V20 M5 14 V20', '#fff', 1.4) + trait('M-12 -12 Q0 -19 12 -12', '#3df5a0', 1.8)],
    ['Éléphant', 'On est ensemble', () => ovale(-14, -1, 9, 13, '#8f9bb5') + ovale(14, -1, 9, 13, '#8f9bb5') + ovale(-14, -1, 5, 8, '#f2a7b8') + ovale(14, -1, 5, 8, '#f2a7b8') + ovale(0, -2, 13, 13, '#a9b4cc') + forme('M-4 2 Q-5 16 3 17 Q9 17 8 11 Q6 14 3 12 Q3 7 4 2Z', '#a9b4cc') + yeux(6, -4) + forme('M-7 5 q-3 6 2 8 q-1 -4 1 -7Z M7 5 q3 5 0 8 q0 -4 -2 -7Z', '#fff') + casque(-3)],
    ['Lion de l’Atlas', 'Yallah !', () => [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((a) => ovale(0, -14, 5.5, 8, '#a5461c', 0).replace('rotate(0 0 -14)', `rotate(${a} 0 1)`)).join('') + rond(0, 1, 14, '#f4a62a') + ovale(0, 7, 8, 6, '#ffe1ad') + solaires(-2) + forme('M-3 4 H3 L0 7Z', noir) + trait('M0 7 V9 M-4 10 q4 3 8 0', noir)],
    ['Fennec', 'Wakha', () => forme('M-21 -20 Q-4 -18 -6 -6 L-15 0Z M21 -20 Q4 -18 6 -6 L15 0Z', '#eab676') + forme('M-17 -16 Q-8 -14 -8 -7 L-13 -3Z M17 -16 Q8 -14 8 -7 L13 -3Z', '#ffd9c2') + forme('M-15 -3 Q-10 -12 0 -11 Q10 -12 15 -3 Q12 9 0 16 Q-12 9 -15 -3Z', '#f2c787') + forme('M-9 4 Q0 2 9 4 L0 16Z', '#fff5e6') + yeux(6, -1, 2.8) + ovale(0, 10, 2.6, 2, noir) + casque(0)],
    ['PC content', 'Ça va aller', () => rect(-18, -15, 36, 26, 4, '#cfd8e8') + rect(-15, -12, 30, 20, 2, noir) + trait('M-8 -5 l4 3 l-4 3', '#3df5a0', 2) + trait('M1 1 H9', '#3df5a0', 2) + forme('M-22 13 H22 L19 18 H-19Z', '#9aa8c4') + trait('M-4 -9 l2 4 l-3 2 l2 3', '#fff', .9)],
    ['Verre de thé', 'Mzyan !', () => trait('M-4 -12 q-3 -4 0 -8 M4 -12 q3 -4 0 -8', '#fff', 1.8) + forme('M-12 -9 H12 L8 18 H-8Z', '#d9f4ff') + forme('M-10.6 -1 H10.6 L8 18 H-8Z', '#d99a1e') + forme('M5 -12 q10 -5 13 2 q-8 5 -13 -2Z M2 -11 q3 -9 10 -8 q-1 9 -10 8Z', '#2fb45a') + trait('M-9 -5 H9', '#e8364f', 2) + yeux(4, 6) + sourire(10, 3.5)],
    ['Garba', 'C’est doux !', () => ovale(0, -4, 15, 11, '#f7e3a1') + [[-9, -8], [-3, -12], [5, -11], [10, -6], [-6, -4], [3, -6]].map(([x, y]) => rond(x, y, 2.4, '#fff2c4')).join('') + forme('M-3 -13 q9 -8 17 1 q-9 6 -17 -1Z', '#8a5a34') + rond(-8, -11, 2.6, '#e8364f') + rond(-1, -7, 2, '#2fb45a') + forme('M-19 -2 H19 Q18 18 0 18 Q-18 18 -19 -2Z', '#e8364f') + yeux(6, 6) + sourire(10)],
    ['Chat geek', 'Safi !', () => forme('M-17 -18 L-4 -12 L-15 0Z M17 -18 L4 -12 L15 0Z', '#3a3550') + ovale(0, 1, 16, 14, '#4b4568') + rond(-7, -2, 6.2, '#fff') + rond(7, -2, 6.2, '#fff') + yeux(6.6, -2) + trait('M-13 -2 a6.2 6.2 0 1 0 12.4 0 a6.2 6.2 0 1 0 -12.4 0 M.8 -2 a6.2 6.2 0 1 0 12.4 0 a6.2 6.2 0 1 0 -12.4 0 M-1 -3 H1', '#ffc94d', 1.6) + forme('M-2.5 6 H2.5 L0 9Z', '#ff7d9c') + sourire(10, 3, '#fff')],
    ['Bug', 'Oups, un bug !', () => trait('M-6 -12 L-11 -20 M6 -12 L11 -20', noir, 2) + rond(-11, -20, 2, noir) + rond(11, -20, 2, noir) + trait('M-13 -1 L-21 -6 M-14 6 L-22 7 M-11 12 L-18 18 M13 -1 L21 -6 M14 6 L22 7 M11 12 L18 18', noir, 2.2) + ovale(0, 3, 14, 15, '#8ee63b') + trait('M0 6 V18', '#3d7d15') + rond(-7, 9, 2.4, '#3d7d15') + rond(7, 12, 2.4, '#3d7d15') + rond(-5, -4, 5, '#fff') + rond(5, -4, 5, '#fff') + yeux(4.5, -3.5)],
    ['Ballon', 'Zwin !', () => rond(0, 1, 17, '#fff') + forme('M0 -16 L6 -12 L4 -7 H-4 L-6 -12Z M-17 -1 L-11 -4 L-8 2 L-11 8 L-16 6Z M17 -1 L11 -4 L8 2 L11 8 L16 6Z M-5 17 L-4 12 H4 L5 17 L0 18Z', noir) + yeux(4.5, -1) + sourire(4, 5) + trait('M-12 -13 Q0 -21 12 -13', '#ff7a1a', 3)],
    ['Puce', 'Enjaillement !', () => [-9, -3, 3, 9].map((v) => trait(`M${v} -14 V-20 M${v} 14 V20 M-14 ${v} H-20 M14 ${v} H20`, '#ffd34d', 2.2)).join('') + rect(-15, -15, 30, 30, 5, '#1d2440') + rect(-11, -11, 22, 22, 3, '#2b3563') + trait('M-8 -3 l3 -3 l3 3 M2 -3 l3 -3 l3 3', '#3df5a0', 2.2) + forme('M-7 2 Q0 13 7 2Z', '#fff')],
    ['Crocodile', 'Ça gère !', () => rond(-8, -10, 6, '#4f9d3a') + rond(8, -10, 6, '#4f9d3a') + ovale(0, 2, 17, 12, '#5fb846') + rect(-13, 6, 26, 12, 6, '#8ed06f') + rond(-8, -10, 3.6, '#fff') + rond(8, -10, 3.6, '#fff') + yeux(8, -10, 2) + rond(-3, 9, 1.2, noir) + rond(3, 9, 1.2, noir) + forme('M-10 13 l2 3 l2 -3 l2 3 l2 -3 M2 13 l2 3 l2 -3 l2 3 l2 -3', '#fff')],
    ['Dromadaire', 'Hania !', () => ovale(-10, -11, 3.5, 6, '#c68a4e', -30) + ovale(10, -11, 3.5, 6, '#c68a4e', 30) + ovale(0, -2, 11, 14, '#dba565') + ovale(0, 9, 12, 9, '#eec48a') + yeux(5, -5) + trait('M-8 -9 l5 -1 M8 -9 l-5 -1', noir, 1) + rond(-3.5, 8, 1.4, noir) + rond(3.5, 8, 1.4, noir) + sourire(12, 4) + forme('M-12 -15 Q0 -26 12 -15 L12 -12 Q0 -18 -12 -12Z', '#e8364f')],
    ['Tortue', 'Doucement doucement', () => ovale(0, 6, 19, 13, '#2f8f6b') + trait('M-10 0 L-6 8 L-11 15 M10 0 L6 8 L11 15 M-6 8 H6', '#8fe0bd', 1.6) + ovale(0, -5, 11, 10, '#a6d65c') + yeux(4.5, -7) + sourire(-2, 3.5) + rond(-7, -3, 2, '#ff9aa8') + rond(7, -3, 2, '#ff9aa8')],
    ['Caméléon', 'C’est propre !', () => forme('M-15 4 Q-16 -18 4 -15 Q18 -12 17 4 Q15 16 -2 15 Q-15 14 -15 4Z', '#3fd2a0') + rond(5, -5, 8, '#ffd34d') + rond(5, -5, 4.5, '#fff') + rond(6, -5, 2.4, noir) + sourire(7, 6) + trait('M-12 -4 q4 -2 6 1 M-12 3 q4 -2 6 1', '#e8364f', 2) + trait('M-14 12 q-8 6 -2 8 q5 1 3 -4', '#3fd2a0', 3)],
    ['Manette', 'C’est chaud !', () => forme('M-20 -4 Q-19 -14 -8 -11 L8 -11 Q19 -14 20 -4 L22 9 Q20 19 11 11 L-11 11 Q-20 19 -22 9Z', '#e4ebf7') + rect(-15, -4, 10, 3, 1, noir) + rect(-11.5, -7.5, 3, 10, 1, noir) + rond(10, -6, 2.4, '#e8364f') + rond(14, -2, 2.4, '#2f6bff') + rond(10, 2, 2.4, '#00a86b') + yeux(3.5, 2, 2) + sourire(6, 3)],
    ['Fusée', 'Chap chap !', () => forme('M-6 12 Q0 26 6 12Z', '#ffb02e') + forme('M-9 4 L-17 15 L-7 12Z M9 4 L17 15 L7 12Z', '#e8364f') + forme('M0 -22 Q13 -10 9 12 H-9 Q-13 -10 0 -22Z', '#eef2fa') + rond(0, -6, 6.5, '#2f6bff') + yeux(2.6, -6.5, 1.6) + sourire(-4, 2, '#fff') + rect(-9, 6, 18, 3, 1, '#e8364f')],
    ['Théière', 'Bsahtek !', () => trait('M14 -2 q10 0 6 10 l-8 2', '#cfd8e8', 3.4) + forme('M-13 -4 Q-24 -10 -22 -17 L-18 -16 Q-18 -8 -10 -10Z', '#cfd8e8') + forme('M-14 -6 H14 Q19 16 0 17 Q-19 16 -14 -6Z', '#e9eef9') + forme('M-10 -7 Q0 -20 10 -7Z', '#cfd8e8') + rond(0, -17, 3, '#ffc94d') + trait('M-13 -2 H13', '#ffc94d', 2) + yeux(5, 5) + sourire(9, 3.5)],
    ['Mangue', 'C’est sucré !', () => forme('M2 -14 Q20 -12 16 6 Q10 20 -6 17 Q-20 12 -16 -2 Q-10 -16 2 -14Z', '#ffa61a') + forme('M-16 -2 Q-18 10 -6 17 Q-14 8 -12 -6Z', '#e8364f') + forme('M2 -14 q2 -10 13 -9 q-2 11 -13 9Z', '#2fb45a') + yeux(5.5, 0) + sourire(5, 5)],
    ['Souris', 'Clic clic !', () => trait('M0 -16 q0 -7 8 -6', '#9aa8c4', 2.4) + rect(-13, -17, 26, 35, 13, '#eef2fa') + trait('M-13 -3 H13 M0 -17 V-3', '#9aa8c4', 1.6) + rect(-2.5, -13, 5, 8, 2.5, '#3df5a0') + yeux(5, 5) + sourire(10, 4) + rond(-9, 9, 2, '#ff9aa8') + rond(9, 9, 2, '#ff9aa8')],
    ['Panthère', 'Nadi !', () => forme('M-17 -17 L-5 -12 L-15 -2Z M17 -17 L5 -12 L15 -2Z', '#1f1b2e') + ovale(0, 1, 16, 15, '#2a2540') + ovale(-6.5, -2, 4.6, 3.4, '#d8ff3d', 14) + ovale(6.5, -2, 4.6, 3.4, '#d8ff3d', -14) + ovale(-6.5, -2, 1.2, 3, noir) + ovale(6.5, -2, 1.2, 3, noir) + forme('M-3 5 H3 L0 8.5Z', '#ff7d9c') + trait('M-7 11 q7 5 14 0', '#fff') + forme('M-5 12 l1.5 4 l1.5 -3Z M5 12 l-1.5 4 l-1.5 -3Z', '#fff')],
    ['Singe', 'Faut pas te fâcher', () => rond(-15, 0, 6, '#7a4a2b') + rond(15, 0, 6, '#7a4a2b') + rond(-15, 0, 3, '#f2c79c') + rond(15, 0, 3, '#f2c79c') + ovale(0, 0, 15, 15, '#7a4a2b') + forme('M0 -7 Q-9 -14 -11 -2 Q-13 13 0 14 Q13 13 11 -2 Q9 -14 0 -7Z', '#f2c79c') + yeux(5, -1) + rond(-1.6, 5, 1, noir) + rond(1.6, 5, 1, noir) + sourire(8, 5)],
    ['Wi-Fi', 'Tu captes ?', () => trait('M-18 -5 Q0 -23 18 -5', '#fff', 4.5) + trait('M-12 2 Q0 -10 12 2', '#fff', 4.5) + rond(0, 11, 9, '#3df5a0') + yeux(3.2, 9.5, 1.8) + sourire(13, 2.8)],
  ];

  function dessin(a) {
    const [, , corps] = PERSOS[a.perso % PERSOS.length], fond = FONDS[a.fond % FONDS.length];
    // Un sticker découpé : bord blanc, fond vif et quelques pistes de circuit.
    return rect(-25, -25, 50, 50, 15, '#fff') + rect(-22.5, -22.5, 45, 45, 13, fond)
      + trait('M-22 -8 H-16 L-11 -14 M22 10 H16 L11 16 V22 M10 -22 V-18 L15 -13', 'rgba(255,255,255,.35)', 1.2)
      + `<g transform="scale(.9)">${corps()}</g>`;
  }
  const nom = (a) => PERSOS[a.perso % PERSOS.length][0];
  const phrase = (a) => PERSOS[a.perso % PERSOS.length][1];
  const svg = (a, taille) => `<svg viewBox="-28 -28 56 56" width="${taille}" height="${taille}">${dessin(a)}</svg>`;
  const total = PERSOS.length;
  return { dessin, svg, nom, phrase, total };
})();
