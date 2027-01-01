/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Cage d'escalier : modèles et dessin du schéma (0.38.0).
// Script classique partagé avec les autres fichiers de src/app/ (portée globale commune),
// chargé avant src/app.js ; voir docs/architecture.md.

const STAIR_MODEL_LABEL = {
  upal: 'Demi-tournant avec palier',
  ubal: 'Demi-tournant balancé',
  droit: 'Droit',
  quart: 'Quart tournant',
  demi: 'Deux volées (ancien modèle)',
  helico: 'Hélicoïdal',
  libre: 'Main levée',
};
// Modèles de schéma, vue de dessus (viewBox 0 0 390 245), lettres des murs déjà placées.
const STAIR_STEPS = (x, y, w, h, n, vertical = true) =>
  Array.from({ length: n }, (_, i) =>
    vertical
      ? 'M' + x + ' ' + (y + ((i + 1) * h) / (n + 1)) + 'h' + w
      : 'M' + (x + ((i + 1) * w) / (n + 1)) + ' ' + y + 'v' + h,
  ).join('');
// Demi-tournants « cas classique » (croquis d'AvG) : palier 1 en bas à gauche, volée qui
// monte, demi-palier ou marches balancées en haut, volée qui revient vers le palier 2.
const STAIR_MODELS_SVG = {
  upal:
    '<rect x="60" y="30" width="270" height="185"/><path d="M185 175V95H205V175M60 175H185M205 175H330M195 175V215' +
    STAIR_STEPS(60, 95, 125, 80, 6) +
    STAIR_STEPS(205, 95, 125, 80, 6) +
    'M122 165V108m-8 10l8-10l8 10M268 108V165m-8-10l8 10l8-10M60 95H185M205 95H330' +
    '"/>',
  ubal:
    '<rect x="60" y="30" width="270" height="185"/><path d="M185 175V95H205V175M60 175H185M205 175H330M195 175V215' +
    STAIR_STEPS(60, 95, 125, 80, 6) +
    STAIR_STEPS(205, 95, 125, 80, 6) +
    'M122 165V108m-8 10l8-10l8 10M268 108V165m-8-10l8 10l8-10' +
    [
      [60, 62],
      [95, 30],
      [150, 30],
      [195, 30],
      [240, 30],
      [295, 30],
      [330, 62],
    ]
      .map(([x, y]) => 'M195 95L' + x + ' ' + y)
      .join('') +
    '"/>',
  droit:
    '<rect x="60" y="30" width="270" height="185"/><path d="M150 32V213M240 32V213' +
    STAIR_STEPS(150, 32, 90, 181, 9) +
    '"/>',
  quart:
    '<rect x="60" y="30" width="270" height="185"/><path d="M70 140H250V213M70 213V140' +
    STAIR_STEPS(70, 140, 180, 73, 7, false) +
    'M250 40V140H320V40' +
    STAIR_STEPS(250, 40, 70, 100, 5) +
    '"/>',
  demi:
    '<rect x="60" y="30" width="270" height="185"/><path d="M90 205V60H170V205M220 205V60H300V205' +
    STAIR_STEPS(90, 60, 80, 145, 8) +
    STAIR_STEPS(220, 60, 80, 145, 8) +
    '"/><path d="M170 60Q195 38 220 60" stroke-dasharray="6 6"/>',
  helico:
    '<rect x="60" y="30" width="270" height="185"/><circle cx="195" cy="122" r="80"/><circle cx="195" cy="122" r="10"/><path d="' +
    Array.from({ length: 12 }, (_, i) => {
      const a = (i * Math.PI) / 6;
      return (
        'M' +
        (195 + 10 * Math.cos(a)).toFixed(1) +
        ' ' +
        (122 + 10 * Math.sin(a)).toFixed(1) +
        'L' +
        (195 + 80 * Math.cos(a)).toFixed(1) +
        ' ' +
        (122 + 80 * Math.sin(a)).toFixed(1)
      );
    }).join('') +
    '"/>',
  libre: '',
};
const STAIR_MODEL_TEXT = {
  upal: '<text x="122" y="202">P1</text><text x="268" y="202">P2</text><text x="195" y="68" font-size="12" font-weight="400">demi-palier</text>',
  ubal: '<text x="122" y="202">P1</text><text x="268" y="202">P2</text>',
};
const STAIR_LETTERS =
  '<text x="195" y="22">A</text><text x="345" y="127">B</text><text x="195" y="236">C</text><text x="45" y="127">D</text>';
// Schéma complet (modèle + traits au doigt) ; sert à l'écran et dans le rapport PDF.
function stairSketchSvg(r, id = '') {
  const s = r.stair;
  return (
    '<svg ' +
    (id ? 'id="' + id + '" ' : '') +
    'class="stair-sketch" viewBox="0 0 390 245" role="img" aria-label="Schéma de l’escalier : ' +
    esc(STAIR_MODEL_LABEL[s.model] || '') +
    '"><g class="st-model" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
    (STAIR_MODELS_SVG[s.model] || '') +
    '</g><g class="st-letters" text-anchor="middle" font-size="14" font-weight="700">' +
    (s.model === 'libre' ? '' : STAIR_LETTERS) +
    (STAIR_MODEL_TEXT[s.model] || '') +
    '</g><g class="st-strokes" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' +
    (s.sketch || []).map(strokePath).join('') +
    '</g></svg>'
  );
}
const strokePath = (st) =>
  st.length < 4
    ? ''
    : '<path d="M' +
      st.reduce((out, v, i) => (i % 2 ? out : [...out, v + ' ' + st[i + 1]]), []).join('L') +
      '"/>';
