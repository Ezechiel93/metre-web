/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Cage d'escalier (0.38.0, maquettes v1 à v8 validées par AvG le 16/12/2026).
// Script classique partagé avec les autres fichiers de src/app/ (portée globale commune),
// chargé avant src/app.js ; voir docs/architecture.md.
//
// Une cage = une seule « pièce » (r.shape 'stair', données dans r.stair, calculs dans
// src/core.js). L'étage est l'axe principal : barre des niveaux (RDC, R+1…), puis la carte du
// niveau choisi (marches vers le niveau suivant, palier, murs, garde-corps et main courante,
// note). Sens du relevé au choix (« Je monte » / « Je descends »). Rien d'obligatoire.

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

let stairOpen = 'steps', // section ouverte de la carte du niveau (une seule à la fois)
  stairDrawing = false,
  stairStroke = null,
  stairNaming = false; // « Renommer » touché : le nom du niveau devient un champ (tablette)
const stairSketchKept = new WeakMap(); // dessins rangés par modèle, le temps de la séance
const stairDismissed = new Set(); // « Comme R+4 ? » → Non : ne plus demander pour ce niveau
const stairBox = document.createElement('div');
// Main levée : on dessine tout de suite au doigt ; sur un modèle, après « Compléter au doigt ».
const stDrawOn = (r) => stairDrawing || r.stair.model === 'libre';
const stLevel = (r) => r.stair.levels.find((x) => x.lid === r.stair.current) || r.stair.levels[0];
const stNum = (v) => (v === null || v === undefined ? '' : String(v));
const stM2 = (v) => (v === null ? '—' : fmt(v) + ' m²');
const stMl = (v) => (v === null ? '—' : fmt(v) + ' ml');
// Niveaux dans l'ordre de la visite (du bas vers le haut, ou l'inverse).
const stOrder = (s) => (s.dir === 'down' ? [...s.levels].reverse() : s.levels);
// Volée affichée sur la carte du niveau : vers le niveau suivant dans le sens du relevé. Les
// marches sont toujours rangées sur le niveau du bas de la volée.
function stFlight(s, lv) {
  const i = s.levels.indexOf(lv);
  if (s.dir === 'down')
    return i > 0 ? { holder: s.levels[i - 1], from: lv, to: s.levels[i - 1] } : null;
  return i < s.levels.length - 1 ? { holder: lv, from: lv, to: s.levels[i + 1] } : null;
}
function stairPhotos(r, lv) {
  return (r.photos || []).filter(
    (ph) => ph.tag === 'niv_' + lv.lid || String(ph.tag || '').endsWith('_' + lv.lid),
  );
}
function stairLevelFilled(lv) {
  return (
    lv.steps !== null ||
    lv.guard !== null ||
    lv.rail !== null ||
    (lv.landings || []).some((x) => x.l !== null || x.w !== null) ||
    (lv.walls || []).some((x) => x.l !== null || x.h !== null)
  );
}
function renderStair(r) {
  const on = r?.shape === 'stair';
  stairBox.hidden = !on;
  if (!on) return;
  q('#mw-pane-geometry .section-head h3').textContent = 'Cage d’escalier';
  const s = r.stair,
    lv = stLevel(r),
    x = C.stairLevelSums(s, lv),
    order = stOrder(s),
    pos = order.indexOf(lv),
    prev = order[pos - 1],
    next = order[pos + 1],
    flight = stFlight(s, lv),
    fx = flight ? C.stairLevelSums(s, flight.holder) : null,
    smokeOn = smokeShown(ctx().p, { enfumage: lv.smoke }),
    photos = stairPhotos(r, lv),
    // 0.70.0 : sur la tablette, mêmes lignes et mêmes cases que les autres pièces.
    touch = compactTop(),
    none = touch ? 'à relever' : '—';
  if (stairOpen === 'steps' && !flight) stairOpen = 'landing';
  const acc = (key, icon, title, value, body) =>
    '<details class="st-acc" data-st-acc="' +
    key +
    '"' +
    (stairOpen === key ? ' open' : '') +
    '><summary class="cursor-interaction"><span class="st-ico" aria-hidden="true">' +
    icon +
    '</span><span class="st-t">' +
    title +
    '</span><span class="st-v">' +
    value +
    '</span></summary><div class="st-body">' +
    body +
    '</div></details>';
  const input = (field, value, unit, label, extra = '') =>
    '<label class="st-field">' +
    label +
    '<span class="unit-input"><input data-st="' +
    field +
    '" type="number" min="0" max="100000" step="' +
    (unit ? '0.01' : '1') +
    '" inputmode="' +
    (unit ? 'decimal' : 'numeric') +
    '" value="' +
    stNum(value) +
    '"' +
    extra +
    '>' +
    (unit ? '<span class="unit" aria-hidden="true">' + unit + '</span>' : '') +
    '</span></label>';
  // head : nom de la colonne, écrit au-dessus du champ quand le tableau devient des cases.
  const cellInput = (field, i, value, label, head = '') =>
    '<td' +
    (head ? ' data-head="' + head + '"' : '') +
    '>' +
    (touch ? '<span class="unit-input">' : '') +
    '<input data-st="' +
    field +
    '" data-i="' +
    i +
    '" type="number" min="0" max="100000" step="0.01" inputmode="decimal" aria-label="' +
    label +
    '" value="' +
    stNum(value) +
    '">' +
    (touch ? '<span class="unit" aria-hidden="true">m</span></span>' : '') +
    '</td>';
  const state = (y) => C.stairLevelState(r, y);
  const chip = (y) => {
    const st = state(y);
    return (
      '<button type="button" class="st-chip cursor-interaction' +
      (y === lv ? ' is-on' : '') +
      (Number.isInteger(y.smoke) ? ' has-smoke ' + SMOKE_CLASS[y.smoke] : '') +
      '" data-st-go="' +
      y.lid +
      '" data-state="' +
      (st === 'fait' ? 'ok' : st === 'vide' ? 'empty' : 'warn') +
      '" aria-pressed="' +
      (y === lv) +
      '"><b>' +
      esc(y.name) +
      '</b><small class="is-' +
      (st === 'fait' ? 'ok' : st === 'vide' ? 'todo' : 'part') +
      '">' +
      (y === lv
        ? 'en cours'
        : st === 'fait'
          ? '✓' + (Number.isInteger(y.smoke) ? ' ' + esc(C.ENFUMAGE[y.smoke].toLowerCase()) : '')
          : st === 'vide'
            ? 'à relever'
            : 'en partie') +
      '</small></button>'
    );
  };
  const same =
    !stairLevelFilled(lv) && prev && stairLevelFilled(prev) && !stairDismissed.has(lv.lid)
      ? '<div class="st-same"><span>Niveau vide. <b>Comme ' +
        esc(prev.name) +
        ' ?</b></span><button type="button" class="primary cursor-interaction" data-st-copy="' +
        prev.lid +
        '">Oui, recopier</button><button type="button" class="quiet cursor-interaction" data-st-nocopy>Non</button></div>'
      : '';
  const smoke = smokeOn
    ? '<div class="st-smoke" role="group" aria-label="Enfumage ' +
      esc(lv.name) +
      '"><span>Enfumage ' +
      esc(lv.name) +
      '</span>' +
      C.ENFUMAGE.map(
        (v, i) =>
          '<button type="button" class="chip smoke-chip ' +
          SMOKE_CLASS[i] +
          ' cursor-interaction" data-st-smoke="' +
          i +
          '" aria-pressed="' +
          (lv.smoke === i) +
          '"><span class="smoke-dot" aria-hidden="true"></span>' +
          v +
          '</button>',
      ).join('') +
      '</div>'
    : '';
  const stepsAcc = flight
    ? acc(
        'steps',
        s.dir === 'down' ? '↘' : '↗',
        'Marches ' + esc(flight.from.name) + ' → ' + esc(flight.to.name),
        fx.steps === null ? none : fx.steps + ' marches · <b>' + stM2(fx.stepArea) + '</b>',
        input(
          'steps',
          flight.holder.steps,
          '',
          'Nombre de marches',
          ' data-lid="' + flight.holder.lid + '"',
        ) +
          '<p class="field-help">' +
          fmt(s.perStep) +
          ' m² par marche, ' +
          (s.ceilingSame ? 'même surface en sous-face' : 'sous-face non comptée') +
          (touch ? '' : ' (réglage dans « ··· » en bas)') +
          '.</p>',
      )
    : '';
  const landings = lv.landings || [];
  const landingAcc = acc(
    'landing',
    '▭',
    landings.length > 1 ? 'Paliers' : 'Palier',
    x.landingArea === null ? none : '<b>' + stM2(x.landingArea) + '</b>',
    (landings.length
      ? '<table class="st-table"><thead><tr><th>Longueur</th><th>Largeur</th><th class="number">Surface</th><th></th></tr></thead><tbody>' +
        landings
          .map(
            (y, i) =>
              '<tr>' +
              cellInput('landing-l', i, y.l, 'Longueur du palier ' + (i + 1)) +
              cellInput('landing-w', i, y.w, 'Largeur du palier ' + (i + 1)) +
              '<td class="number st-m2">' +
              (y.l > 0 && y.w > 0 ? stM2(y.l * y.w) : '—') +
              '</td><td>' +
              trashBtn(
                'data-st-del="landing" data-i="' + i + '" aria-label="Supprimer ce palier"',
              ) +
              '</td></tr>',
          )
          .join('') +
        '</tbody></table>'
      : '<p class="muted">Pas de palier à ce niveau.</p>') +
      (landings.length < C.MAX_STAIR_LANDINGS
        ? '<button type="button" class="st-add cursor-interaction" data-st-add="landing">+ Palier</button>'
        : ''),
  );
  const walls = lv.walls || [];
  const wallAcc = acc(
    'walls',
    '▯',
    'Murs (volée + palier)',
    x.walls.length
      ? x.walls.length +
          ' mur' +
          (x.walls.length > 1 ? 's' : '') +
          ' · <b>' +
          stM2(x.wallArea) +
          '</b>'
      : none,
    '<table class="st-table"><thead><tr><th></th><th>Longueur</th><th>Hauteur au milieu</th><th class="number">Surface</th><th></th></tr></thead><tbody>' +
      walls
        .map(
          (y, i) =>
            '<tr><td><b>' +
            String.fromCharCode(65 + i) +
            '</b></td>' +
            cellInput('wall-l', i, y.l, 'Longueur du mur ' + String.fromCharCode(65 + i)) +
            cellInput('wall-h', i, y.h, 'Hauteur au milieu du mur ' + String.fromCharCode(65 + i)) +
            '<td class="number st-m2">' +
            (y.l > 0 && y.h > 0 ? stM2(y.l * y.h) : '—') +
            '</td><td>' +
            trashBtn(
              'data-st-del="wall" data-i="' +
                i +
                '" aria-label="Supprimer le mur ' +
                String.fromCharCode(65 + i) +
                '"',
            ) +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table>' +
      (walls.length < C.MAX_STAIR_WALLS
        ? '<button type="button" class="st-add cursor-interaction" data-st-add="wall">+ Mur</button>'
        : '') +
      '<p class="field-help">Hauteur prise au milieu du mur (rampant compris). Les lettres sont celles du schéma.</p>',
  );
  const opens = lv.openings || [];
  const letters = walls.map((_, i) => String.fromCharCode(65 + i));
  const sel = (field, i, value, opts, label, head) =>
    '<td data-head="' +
    head +
    '"><select data-st="' +
    field +
    '" data-i="' +
    i +
    '" aria-label="' +
    label +
    '">' +
    opts
      .map(
        ([v, t]) =>
          '<option value="' +
          esc(String(v)) +
          '"' +
          (v === value ? ' selected' : '') +
          '>' +
          esc(t) +
          '</option>',
      )
      .join('') +
    '</select></td>';
  const openCut = x.openings.reduce((a, o) => a + o.n * o.w * o.h, 0);
  const openAcc = acc(
    'openings',
    '▢',
    'Ouvertures',
    opens.length
      ? opens.length +
          ' ouverture' +
          (opens.length > 1 ? 's' : '') +
          (openCut ? ' · <b>−' + stM2(openCut) + '</b>' : '')
      : touch
        ? 'aucune'
        : '—',
    (opens.length
      ? '<table class="st-table st-open"><thead><tr><th>Type</th><th>Mur</th><th>Nb</th><th>Largeur</th><th>Hauteur</th><th></th></tr></thead><tbody>' +
        opens
          .map(
            (o, i) =>
              '<tr>' +
              sel(
                'open-type',
                i,
                o.type,
                C.STAIR_OPENING_TYPES.map((t) => [t, t]),
                'Type de l’ouverture ' + (i + 1),
                'Type',
              ) +
              sel(
                'open-wall',
                i,
                o.wall,
                (letters.length ? letters : ['A']).map((t, k) => [k, t]),
                'Mur de l’ouverture ' + (i + 1),
                'Mur',
              ) +
              '<td data-head="Nombre"><input data-st="open-n" data-i="' +
              i +
              '" type="number" min="1" max="100" step="1" inputmode="numeric" aria-label="Nombre" value="' +
              o.n +
              '"></td>' +
              cellInput('open-w', i, o.w, 'Largeur de l’ouverture ' + (i + 1), 'Largeur') +
              cellInput('open-h', i, o.h, 'Hauteur de l’ouverture ' + (i + 1), 'Hauteur') +
              '<td>' +
              trashBtn(
                'data-st-del="opening" data-i="' + i + '" aria-label="Supprimer cette ouverture"',
              ) +
              '</td></tr>',
          )
          .join('') +
        '</tbody></table>'
      : '<p class="muted">Aucune ouverture à ce niveau.</p>') +
      (opens.length < C.MAX_STAIR_OPENINGS
        ? '<button type="button" class="st-add cursor-interaction" data-st-add="opening">+ Ouverture</button>'
        : '') +
      '<p class="field-help">' +
      (touch ? '' : 'Largeur et hauteur en mètres. ') +
      'La surface est retirée du mur choisi.</p>',
  );
  const guardAcc = acc(
    'guard',
    '┃',
    'Garde-corps · main courante',
    x.guard === null && x.rail === null
      ? none
      : '<b>' + stMl(x.guard) + '</b> · <b>' + stMl(x.rail) + '</b>',
    '<div class="st-row">' +
      input('guard', lv.guard, 'ml', 'Garde-corps') +
      input('rail', lv.rail, 'ml', 'Main courante') +
      '</div>',
  );
  const noteAcc = acc(
    'note',
    '✎',
    'Notes ' + esc(lv.name),
    lv.note ? esc(lv.note.length > 28 ? lv.note.slice(0, 27) + '…' : lv.note) : touch ? '' : '—',
    '<textarea data-st="note" maxlength="4000" rows="3" placeholder="Ex. porte palière brûlée, compteur…">' +
      esc(lv.note || '') +
      '</textarea>',
  );
  const nextBtn = next
    ? '<button type="button" class="primary st-next cursor-interaction" data-st-go="' +
      next.lid +
      '">' +
      (touch
        ? 'Passer au ' + esc(next.name) + (s.dir === 'down' ? ' ↓' : ' ↑')
        : (s.dir === 'down' ? '↓ ' : '↑ ') + esc(next.name)) +
      '</button>'
    : '';
  // Nom du niveau, ajout de l'autre côté, suppression : « ··· » sur le PC, une ligne « Options
  // du niveau » sur la tablette (le nom se change avec « Renommer »).
  const nameInput = '<input data-st="name" maxlength="40" value="' + esc(lv.name) + '"',
    otherSide = s.dir === 'down' ? 'au-dessus' : 'en dessous',
    levelButtons =
      '<button type="button" class="quiet cursor-interaction" data-st-level-add="' +
      (s.dir === 'down' ? 'above' : 'below') +
      '">+ Niveau ' +
      otherSide +
      '</button>' +
      (s.levels.length > 1
        ? '<button type="button" class="quiet trash-text cursor-interaction" data-st-level-del>Supprimer ce niveau</button>'
        : '');
  const head = touch
    ? '<div class="st-bar"><div class="st-name">' +
      (stairNaming
        ? nameInput + ' aria-label="Nom du niveau">'
        : '<b>' +
          esc(lv.name) +
          '</b><span><small>' +
          (pos + 1) +
          '/' +
          order.length +
          '</small><button type="button" class="st-rename cursor-interaction" data-st-rename>' +
          PEN +
          'Renommer</button></span>') +
      '</div>' +
      (smokeOn && narrow.matches
        ? '<button type="button" class="smoke-pill cursor-interaction' +
          (Number.isInteger(lv.smoke) ? ' ' + SMOKE_CLASS[lv.smoke] : '') +
          '" data-st-smoke-open><span class="sp-label"><small>Enfumage ' +
          esc(lv.name) +
          '</small><span class="sp-level"><i class="smoke-dot" aria-hidden="true"></i><b class="sp-text">' +
          (Number.isInteger(lv.smoke) ? C.ENFUMAGE[lv.smoke] : 'À saisir') +
          '</b></span></span><i class="sheet-sign" aria-hidden="true"><i class="chev"></i></i></button>'
        : '') +
      '</div>'
    : '<div class="st-head"><b>' +
      esc(lv.name) +
      '</b><span>tout ce qui suit concerne ce niveau</span><details class="st-more"><summary class="cursor-interaction" aria-label="Options du niveau">···</summary><div class="st-menu"><label>Nom du niveau' +
      nameInput +
      '></label>' +
      levelButtons +
      '</div></details></div>';
  const optionsAcc = touch
    ? acc(
        'options',
        '',
        'Options du niveau',
        'ajouter ' + otherSide + (s.levels.length > 1 ? ', supprimer' : ''),
        '<div class="st-row">' + levelButtons + '</div>',
      )
    : '';
  const settingsText =
      fmt(s.perStep) +
      ' m² par marche · ' +
      (s.ceilingSame ? 'plafond = sol' : 'plafond non compté'),
    settingsBody =
      '<div class="st-row">' +
      input('perStep', s.perStep, 'm²', 'Surface par marche') +
      '</div><label class="check cursor-interaction"><input type="checkbox" data-st="ceilingSame"' +
      (s.ceilingSame ? ' checked' : '') +
      '> Mêmes surfaces au plafond (sous-face des marches et des paliers)</label>',
    settings = touch
      ? acc('settings', '', 'Réglages de la cage', settingsText, settingsBody)
      : '<details class="st-settings"><summary class="cursor-interaction">··· ' +
        settingsText +
        '</summary>' +
        settingsBody +
        '</details>';
  stairBox.innerHTML =
    '<details class="st-acc st-schema"' +
    (stairOpen === 'schema' ? ' open' : '') +
    ' data-st-acc="schema"><summary class="cursor-interaction"><span class="st-ico" aria-hidden="true">✐</span><span class="st-t">Schéma</span><span class="st-v">' +
    esc(STAIR_MODEL_LABEL[s.model]) +
    (s.sketch.length ? ' · annoté' : '') +
    '</span></summary><div class="st-body"><label class="st-field">Modèle<select data-st="model">' +
    C.STAIR_MODELS.filter((k) => k !== 'demi' || k === s.model)
      .map(
        (k) =>
          '<option value="' +
          k +
          '"' +
          (k === s.model ? ' selected' : '') +
          '>' +
          STAIR_MODEL_LABEL[k] +
          '</option>',
      )
      .join('') +
    '</select></label><div class="st-sketch-wrap' +
    (stDrawOn(r) ? ' is-drawing' : '') +
    '">' +
    stairSketchSvg(r, 'mw-stair-sketch') +
    '</div><div class="st-sketch-tools">' +
    (s.model === 'libre'
      ? '<span class="st-hint">Dessinez au doigt dans le cadre.</span>'
      : '<button type="button" class="' +
        (stairDrawing ? 'primary' : 'quiet') +
        ' cursor-interaction" data-st-draw>' +
        (stairDrawing
          ? '✓ Terminer le dessin'
          : (touch ? PEN + ' ' : '✏ ') + 'Compléter au doigt') +
        '</button>') +
    (s.sketch.length
      ? '<button type="button" class="quiet cursor-interaction" data-st-undo>↶ Dernier trait</button><button type="button" class="quiet cursor-interaction" data-st-clear>Tout effacer</button>'
      : '') +
    '</div></div></details>' +
    '<div class="st-dir" role="group" aria-label="Sens du relevé"><span>Sens du relevé</span><button type="button" class="cursor-interaction" data-st-dir="up" aria-pressed="' +
    (s.dir !== 'down') +
    '">↑ Je monte</button><button type="button" class="cursor-interaction" data-st-dir="down" aria-pressed="' +
    (s.dir === 'down') +
    '">↓ Je descends</button></div>' +
    '<div class="st-floors" role="group" aria-label="Niveaux de la cage">' +
    order.map(chip).join('') +
    '<button type="button" class="st-chip is-add cursor-interaction" data-st-level-add="' +
    (s.dir === 'down' ? 'below' : 'above') +
    '">+ Niveau</button></div>' +
    '<div class="st-card">' +
    head +
    same +
    (narrow.matches ? '' : smoke) +
    stepsAcc +
    landingAcc +
    wallAcc +
    openAcc +
    guardAcc +
    noteAcc +
    optionsAcc +
    '<div class="st-foot"><span class="st-photos">' +
    (touch ? '' : '📷 ') +
    (photos.length
      ? photos.length +
        ' photo' +
        (photos.length > 1 ? 's' : '') +
        ' rangée' +
        (photos.length > 1 ? 's' : '') +
        ' dans <b>' +
        esc(lv.name) +
        '</b>'
      : 'Les photos prises ici sont rangées dans <b>' + esc(lv.name) + '</b>') +
    '</span>' +
    nextBtn +
    '</div></div>' +
    settings;
  if (stairNaming) {
    const n = stairBox.querySelector('.st-name [data-st="name"]');
    n?.focus();
    n?.select();
  }
  refreshIcons();
}
// Feuille « Enfumage R+1 » (tablette debout) : même feuille du bas que les surfaces.
function openStairSmoke() {
  const lv = stLevel(ctx().r);
  actSheet.innerHTML =
    '<div class="sheet-head"><b>Enfumage ' +
    esc(lv.name) +
    '</b><button type="button" class="primary cursor-interaction" data-sheet-close>✓ OK</button></div>' +
    C.ENFUMAGE.map(
      (v, i) =>
        '<button type="button" class="act-opt st-smoke-opt ' +
        SMOKE_CLASS[i] +
        ' cursor-interaction" data-st-smoke="' +
        i +
        '" aria-pressed="' +
        (lv.smoke === i) +
        '"><span class="act-dot" aria-hidden="true"></span>' +
        v +
        '</button>',
    ).join('');
  closeSheets();
  root.classList.add('act-open');
}
function setStairSmoke(v) {
  mutate(() => {
    const lv = stLevel(ctx().r);
    lv.smoke = lv.smoke === v ? null : v;
  });
}
// Recopie d'un niveau vers un autre (« Comme R+4 ? ») : palier, murs, garde-corps, main
// courante, et les marches de la volée affichée si elle est vide. Pas l'enfumage ni la note.
function copyStairLevel(s, from, to) {
  to.landings = from.landings.map((y) => ({ ...y }));
  to.walls = from.walls.map((y) => ({ ...y }));
  to.openings = (from.openings || []).map((y) => ({ ...y }));
  to.guard = from.guard;
  to.rail = from.rail;
  const a = stFlight(s, from),
    b = stFlight(s, to);
  if (a && b && b.holder.steps === null && a.holder.steps !== null) b.holder.steps = a.holder.steps;
}
function stairPoint(e) {
  // Coordonnées du schéma via la matrice de l'écran : justes même quand le cadre est
  // plus large que le dessin (hauteur limitée, dessin centré).
  const svg = q('#mw-stair-sketch'),
    m = svg.getScreenCTM?.();
  if (m) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10];
  }
  const rect = svg.getBoundingClientRect();
  return [
    Math.round(((e.clientX - rect.left) / rect.width) * 3900) / 10,
    Math.round(((e.clientY - rect.top) / rect.height) * 2450) / 10,
  ];
}
function setupStair() {
  stairBox.id = 'mw-stair';
  stairBox.className = 'stair-editor';
  stairBox.hidden = true;
  q('#mw-pane-geometry .dimension-layout > div').prepend(stairBox);
  const r0 = () => ctx().r;
  // Une seule section ouverte à la fois, réglée tout de suite au toucher (pas d'attente de
  // l'événement « toggle », qui arrivait après un nouveau rendu).
  stairBox.addEventListener('click', (e) => {
    const sum = e.target.closest('summary');
    const d = sum?.parentElement;
    if (!d?.dataset?.stAcc || !stairBox.contains(d)) return;
    e.preventDefault();
    stairOpen = stairOpen === d.dataset.stAcc ? '' : d.dataset.stAcc;
    stairBox
      .querySelectorAll('[data-st-acc]')
      .forEach((n) => (n.open = n.dataset.stAcc === stairOpen));
  });
  stairBox.addEventListener('change', (e) => {
    const n = e.target,
      f = n.dataset.st;
    if (!f) return;
    mutate(() => {
      const r = r0(),
        s = r.stair,
        lv = stLevel(r),
        v = C.draftNumber(n.value),
        pos = v !== null && Number.isFinite(v) && v > 0 && v <= 100000 ? v : null,
        i = +n.dataset.i;
      if (f === 'model') {
        // Le dessin au doigt va avec son modèle : on le range en changeant de modèle et il
        // revient si on y retourne (pas de traits d'un autre modèle par-dessus).
        const next = C.STAIR_MODELS.includes(n.value) ? n.value : 'upal';
        if (next !== s.model) {
          const box = stairSketchKept.get(s) || {};
          box[s.model] = s.sketch;
          stairSketchKept.set(s, box);
          s.sketch = box[next] || [];
          s.model = next;
        }
      } else if (f === 'ceilingSame') s.ceilingSame = n.checked;
      else if (f === 'perStep') s.perStep = pos && pos <= 100 ? pos : 1;
      else if (f === 'steps') {
        const holder = s.levels.find((y) => y.lid === n.dataset.lid) || lv;
        holder.steps = pos ? Math.min(10000, Math.round(pos)) : null;
      } else if (f === 'landing-l') lv.landings[i].l = pos;
      else if (f === 'landing-w') lv.landings[i].w = pos;
      else if (f === 'wall-l') lv.walls[i].l = pos;
      else if (f === 'wall-h') lv.walls[i].h = pos;
      else if (f === 'open-type')
        lv.openings[i].type = C.STAIR_OPENING_TYPES.includes(n.value) ? n.value : 'Autre';
      else if (f === 'open-wall') lv.openings[i].wall = Math.max(0, parseInt(n.value, 10) || 0);
      else if (f === 'open-n') lv.openings[i].n = pos ? Math.min(100, Math.round(pos)) : 1;
      else if (f === 'open-w') lv.openings[i].w = pos;
      else if (f === 'open-h') lv.openings[i].h = pos;
      else if (f === 'guard') lv.guard = pos;
      else if (f === 'rail') lv.rail = pos;
      else if (f === 'note') lv.note = n.value.slice(0, 4000);
      else if (f === 'name') {
        const name = n.value.trim().slice(0, 40);
        if (!name) throw Error('Le niveau garde un nom (ex. RDC, R+1).');
        lv.name = name;
        stairNaming = false;
      }
    });
  });
  stairBox.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !stairBox.contains(b)) return;
    const d = b.dataset;
    if (d.stGo) {
      // Nouveau niveau : on repart des marches, dans l'ordre de la visite.
      stairOpen = 'steps';
      mutate(() => (r0().stair.current = d.stGo));
      stairBox.querySelector('.st-card')?.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    if (d.stDir) return mutate(() => (r0().stair.dir = d.stDir === 'down' ? 'down' : 'up'));
    if (d.stSmoke !== undefined) return setStairSmoke(+d.stSmoke);
    if (d.stSmokeOpen !== undefined) return openStairSmoke();
    if (d.stRename !== undefined) {
      stairNaming = true;
      renderStair(r0());
      return;
    }
    if (d.stCopy)
      return mutate(() => {
        const r = r0(),
          from = r.stair.levels.find((y) => y.lid === d.stCopy);
        if (from) copyStairLevel(r.stair, from, stLevel(r));
      });
    if (d.stNocopy !== undefined) {
      stairDismissed.add(r0().stair.current);
      renderStair(r0());
      return;
    }
    if (d.stAdd)
      return mutate(() => {
        const lv = stLevel(r0());
        if (d.stAdd === 'wall' && lv.walls.length < C.MAX_STAIR_WALLS)
          lv.walls.push({ l: null, h: null });
        if (d.stAdd === 'landing' && lv.landings.length < C.MAX_STAIR_LANDINGS)
          lv.landings.push({ l: null, w: null });
        if (d.stAdd === 'opening') {
          lv.openings ||= [];
          if (lv.openings.length < C.MAX_STAIR_OPENINGS)
            lv.openings.push({ type: 'Porte palière', wall: 0, n: 1, w: null, h: null });
        }
        stairOpen = d.stAdd === 'wall' ? 'walls' : d.stAdd === 'opening' ? 'openings' : 'landing';
      });
    if (d.stDel)
      return mutate(() => {
        const r = r0(),
          lv = stLevel(r),
          list = d.stDel === 'wall' ? lv.walls : d.stDel === 'opening' ? lv.openings : lv.landings,
          i = +d.i;
        if (d.stDel === 'wall') {
          // Les murs suivants changent de lettre : on décale leurs revêtements avec eux.
          for (let k = i; k < list.length; k++) {
            const from = 'wall' + String.fromCharCode(66 + k) + '_' + lv.lid,
              to = 'wall' + String.fromCharCode(65 + k) + '_' + lv.lid;
            if (r.surfaces[from]) r.surfaces[to] = r.surfaces[from];
            else delete r.surfaces[to];
          }
          delete r.surfaces['wall' + String.fromCharCode(65 + list.length - 1) + '_' + lv.lid];
          // Ouvertures du mur retiré : retirées aussi ; celles des murs suivants suivent leur mur.
          lv.openings = (lv.openings || [])
            .filter((o) => o.wall !== i)
            .map((o) => (o.wall > i ? { ...o, wall: o.wall - 1 } : o));
        }
        list.splice(i, 1);
      });
    if (d.stLevelAdd)
      return mutate(() => {
        const s = r0().stair;
        if (s.levels.length >= C.MAX_STAIR_LEVELS)
          throw Error('Une cage compte au plus 40 niveaux.');
        const above = d.stLevelAdd === 'above',
          lv = above
            ? C.stairLevel(C.stairNextName(s.levels.at(-1).name, s.levels.length))
            : C.stairLevel(C.stairBelowName(s.levels[0].name));
        if (above) s.levels.push(lv);
        else s.levels.unshift(lv);
        s.current = lv.lid;
      });
    if (d.stLevelDel !== undefined) {
      const r = r0(),
        lv = stLevel(r);
      if (stairLevelFilled(lv) && !confirmInline(b, 'Supprimer ' + lv.name + ' et ses mesures ?'))
        return;
      return mutate(() => {
        const s = r.stair,
          i = s.levels.indexOf(lv);
        s.levels.splice(i, 1);
        for (const k of Object.keys(r.surfaces)) if (k.endsWith('_' + lv.lid)) delete r.surfaces[k];
        s.current = (s.levels[i] || s.levels[i - 1]).lid;
      });
    }
    if (d.stDraw !== undefined) {
      stairDrawing = !stairDrawing;
      if (stairDrawing) stairOpen = 'schema';
      renderStair(r0());
      return;
    }
    if (d.stUndo !== undefined) return mutate(() => r0().stair.sketch.pop());
    if (d.stClear !== undefined) return mutate(() => (r0().stair.sketch = []));
  });
  actSheet.addEventListener('click', (e) => {
    const b = e.target.closest('[data-st-smoke]');
    if (!b) return;
    closeSheets();
    setStairSmoke(+b.dataset.stSmoke);
  });
  // Fin de « Renommer » : on quitte le champ, le nom revient.
  stairBox.addEventListener('focusout', (e) => {
    if (!stairNaming || e.target.dataset.st !== 'name' || !e.target.isConnected) return;
    stairNaming = false;
    setTimeout(() => ctx().r?.shape === 'stair' && renderStair(ctx().r), 0);
  });
  stairBox.addEventListener('keydown', (e) => {
    if (stairNaming && e.key === 'Enter') e.target.blur();
  });
  short.addEventListener?.('change', () => ctx().r && renderStair(ctx().r));
  // Dessin au doigt sur le schéma (traits simples, gardés en coordonnées du schéma).
  stairBox.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#mw-stair-sketch') || !stDrawOn(ctx().r)) return;
    e.preventDefault();
    stairStroke = { pts: stairPoint(e), id: e.pointerId };
    e.target.closest('svg').setPointerCapture?.(e.pointerId);
    const g = q('#mw-stair-sketch .st-strokes');
    g.insertAdjacentHTML('beforeend', '<path class="is-live" d=""/>');
  });
  stairBox.addEventListener('pointermove', (e) => {
    if (!stairStroke || e.pointerId !== stairStroke.id) return;
    const [x, y] = stairPoint(e),
      pts = stairStroke.pts;
    if (Math.hypot(x - pts.at(-2), y - pts.at(-1)) < 3 || pts.length >= 800) return;
    pts.push(x, y);
    const live = q('#mw-stair-sketch .is-live');
    if (live) live.outerHTML = strokePath(pts).replace('<path', '<path class="is-live"');
  });
  const end = (e) => {
    if (!stairStroke || e.pointerId !== stairStroke.id) return;
    const pts = stairStroke.pts;
    stairStroke = null;
    if (pts.length < 4) return renderStair(ctx().r);
    mutate(() => {
      const s = ctx().r.stair;
      if (s.sketch.length >= C.MAX_SKETCH) throw Error('Schéma plein : effacez des traits.');
      s.sketch.push(pts);
    });
  };
  stairBox.addEventListener('pointerup', end);
  stairBox.addEventListener('pointercancel', end);
}
// Confirmation sur place (pas de fenêtre du navigateur) : 2e appui dans les 4 s.
function confirmInline(button, text) {
  if (button.dataset.armed === '1') return true;
  button.dataset.armed = '1';
  const old = button.textContent;
  button.textContent = text + ' Appuyez encore.';
  setTimeout(() => {
    if (button.isConnected) {
      button.dataset.armed = '';
      button.textContent = old;
    }
  }, 4000);
  return false;
}
// Quantités en en-tête de la cage (renderUX) : marches, paliers, murs, garde-corps.
function renderStairHead(r, m) {
  const st = m.stair;
  q('#mw-hero-label').textContent = 'Marches';
  q('#mw-hero-area').innerHTML = st.steps
    ? st.steps + ' <small>· ' + fmt(st.stepArea) + ' m²</small>'
    : '—';
  q('#mw-head-walls-tile').hidden = false;
  q('#mw-head-walls').innerHTML = area(st.wallArea);
  q('#mw-head-volume').innerHTML = st.landingArea ? area(st.landingArea) : '—';
  q('#mw-head-volume').previousElementSibling.textContent = 'Paliers';
  q('#mw-head-ceiling-tile').hidden = false;
  q('#mw-stat-treated').innerHTML = st.guard ? fmt(st.guard) + ' <small>ml</small>' : '—';
  q('#mw-head-ceiling-tile span').textContent = 'Garde-corps';
}
