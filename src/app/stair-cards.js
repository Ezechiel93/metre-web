/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Cage d'escalier : les blocs de la carte d'un niveau (marches, paliers, murs, ouvertures…).

import { C, esc, fmt, trashBtn } from './base.js';
import { SMOKE_CLASS, narrow } from './visit.js';
import { PEN } from './supports.js';
import { STAIR_MODEL_LABEL, stairSketchSvg } from './stair-schema.js';
import {
  stDrawOn,
  stM2,
  stMl,
  stNum,
  stairDismissed,
  stairDrawing,
  stairLevelFilled,
  stairNaming,
  stairOpen,
} from './stair.js';

// v : valeurs communes préparées par renderStair (stair.js).
const stAcc = (key, icon, title, value, body) =>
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
const stInput = (field, value, unit, label, extra = '') =>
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
const stCell = (touch, field, i, value, label, head = '') =>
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
const stSelect = (field, i, value, opts, label, head) =>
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
export function stairSameHtml(v) {
  const { s, lv, prev } = v;
  return !stairLevelFilled(s, lv) &&
    prev &&
    stairLevelFilled(s, prev) &&
    !stairDismissed.has(lv.lid)
    ? '<div class="st-same"><span>Niveau vide. <b>Comme ' +
        esc(prev.name) +
        ' ?</b><small>Mesures, actions et supports. Pas l’enfumage ni les notes.</small></span><button type="button" class="primary cursor-interaction" data-st-copy="' +
        prev.lid +
        '">Oui, recopier</button><button type="button" class="quiet cursor-interaction" data-st-nocopy>Non</button></div>'
    : '';
}
export function stairSmokeHtml(v) {
  const { lv, smokeOn } = v;
  return smokeOn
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
}
export function stairStepsHtml(v) {
  const { s, flight, fx, touch, none } = v;
  return flight
    ? stAcc(
        'steps',
        s.dir === 'down' ? '↘' : '↗',
        'Marches ' + esc(flight.from.name) + ' → ' + esc(flight.to.name),
        fx.steps === null ? none : fx.steps + ' marches · <b>' + stM2(fx.stepArea) + '</b>',
        stInput(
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
}
export function stairStrayHtml(v) {
  const { s, lv, x } = v;
  // Marches restées au niveau du haut (relevé d'avant 0.77.0) : comptées, donc montrées.
  const top = s.levels.at(-1);
  return lv === top && lv.steps !== null
    ? stAcc(
        'stray',
        '↗',
        'Marches au-dessus du ' + esc(lv.name),
        lv.steps + ' marches · <b>' + stM2(x.stepArea) + '</b>',
        stInput('steps', lv.steps, '', 'Nombre de marches', ' data-lid="' + lv.lid + '"') +
          '<p class="field-help">Aucun niveau au-dessus. Videz le champ si ces marches ne sont pas à compter.</p>',
      )
    : '';
}
export function stairLandingHtml(v) {
  const { lv, x, touch, none } = v;
  const landings = lv.landings || [];
  return stAcc(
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
              stCell(touch, 'landing-l', i, y.l, 'Longueur du palier ' + (i + 1)) +
              stCell(touch, 'landing-w', i, y.w, 'Largeur du palier ' + (i + 1)) +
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
}
export function stairWallsHtml(v) {
  const { lv, x, touch, none } = v;
  const walls = lv.walls || [];
  return stAcc(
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
            stCell(touch, 'wall-l', i, y.l, 'Longueur du mur ' + String.fromCharCode(65 + i)) +
            stCell(
              touch,
              'wall-h',
              i,
              y.h,
              'Hauteur au milieu du mur ' + String.fromCharCode(65 + i),
            ) +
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
}
export function stairOpeningsHtml(v) {
  const { lv, x, touch } = v;
  const walls = lv.walls || [];
  const opens = lv.openings || [];
  const letters = walls.map((_, i) => String.fromCharCode(65 + i));
  // Ce qui est vraiment retiré : rien pour un mur pas encore mesuré.
  const openCut = x.walls.reduce((a, w) => a + Math.min(w.cut, w.l * w.h), 0);
  return stAcc(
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
              stSelect(
                'open-type',
                i,
                o.type,
                C.STAIR_OPENING_TYPES.map((t) => [t, t]),
                'Type de l’ouverture ' + (i + 1),
                'Type',
              ) +
              stSelect(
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
              stCell(touch, 'open-w', i, o.w, 'Largeur de l’ouverture ' + (i + 1), 'Largeur') +
              stCell(touch, 'open-h', i, o.h, 'Hauteur de l’ouverture ' + (i + 1), 'Hauteur') +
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
}
export function stairGuardHtml(v) {
  const { lv, x, none } = v;
  return stAcc(
    'guard',
    '┃',
    'Garde-corps · main courante',
    x.guard === null && x.rail === null
      ? none
      : '<b>' + stMl(x.guard) + '</b> · <b>' + stMl(x.rail) + '</b>',
    '<div class="st-row">' +
      stInput('guard', lv.guard, 'ml', 'Garde-corps') +
      stInput('rail', lv.rail, 'ml', 'Main courante') +
      '</div>',
  );
}
export function stairNoteHtml(v) {
  const { lv, touch } = v;
  return stAcc(
    'note',
    '✎',
    'Notes ' + esc(lv.name),
    lv.note ? esc(lv.note.length > 28 ? lv.note.slice(0, 27) + '…' : lv.note) : touch ? '' : '—',
    '<textarea data-st="note" maxlength="4000" rows="3" placeholder="Ex. porte palière brûlée, compteur…">' +
      esc(lv.note || '') +
      '</textarea>',
  );
}
// Ajout d'un niveau de l'autre côté, suppression du niveau.
function stairLevelButtons({ s }) {
  const otherSide = s.dir === 'down' ? 'au-dessus' : 'en dessous',
    buttons =
      '<button type="button" class="quiet cursor-interaction" data-st-level-add="' +
      (s.dir === 'down' ? 'above' : 'below') +
      '">+ Niveau ' +
      otherSide +
      '</button>' +
      (s.levels.length > 1
        ? '<button type="button" class="quiet trash-text cursor-interaction" data-st-level-del>Supprimer ce niveau</button>'
        : '');
  return { otherSide, buttons };
}
// Nom du niveau, ajout de l'autre côté, suppression : « ··· » sur le PC, une ligne « Options
// du niveau » sur la tablette (le nom se change avec « Renommer »).
export function stairHeadHtml(v) {
  const { lv, order, pos, smokeOn, touch } = v;
  const nameInput = '<input data-st="name" maxlength="40" value="' + esc(lv.name) + '"',
    levelButtons = stairLevelButtons(v).buttons;
  return touch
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
}
export function stairOptionsHtml(v) {
  const { s, touch } = v;
  const { otherSide, buttons } = stairLevelButtons(v);
  return touch
    ? stAcc(
        'options',
        '',
        'Options du niveau',
        'ajouter ' + otherSide + (s.levels.length > 1 ? ', supprimer' : ''),
        '<div class="st-row">' + buttons + '</div>',
      )
    : '';
}
export function stairSettingsHtml(v) {
  const { s, touch } = v;
  const settingsText =
      fmt(s.perStep) +
      ' m² par marche · ' +
      (s.ceilingSame ? 'plafond = sol' : 'plafond non compté'),
    settingsBody =
      '<div class="st-row">' +
      stInput('perStep', s.perStep, 'm²', 'Surface par marche') +
      '</div><label class="check cursor-interaction"><input type="checkbox" data-st="ceilingSame"' +
      (s.ceilingSame ? ' checked' : '') +
      '> Mêmes surfaces au plafond (sous-face des marches et des paliers)</label>';
  return touch
    ? stAcc('settings', '', 'Réglages de la cage', settingsText, settingsBody)
    : '<details class="st-settings"><summary class="cursor-interaction">··· ' +
        settingsText +
        '</summary>' +
        settingsBody +
        '</details>';
}
export function stairSchemaHtml({ r, s, touch }) {
  return (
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
    '</div></div></details>'
  );
}
// Photos rangées à ce niveau, et bouton vers le niveau suivant.
export function stairFootHtml(v) {
  const { s, lv, next, photos, touch } = v;
  const nextBtn = next
    ? '<button type="button" class="primary st-next cursor-interaction" data-st-go="' +
      next.lid +
      '">' +
      (touch
        ? 'Passer au ' + esc(next.name) + (s.dir === 'down' ? ' ↓' : ' ↑')
        : (s.dir === 'down' ? '↓ ' : '↑ ') + esc(next.name)) +
      '</button>'
    : '';
  return (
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
    '</div>'
  );
}
