/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Revêtements, supports et actions par surface.

import { C, area, esc, fmt, q, qa } from './base.js';
import { FINISH_BY, SUPPORT_BY, surfaceFamily } from './finitions.js';
import {
  closeEditor,
  ctx,
  editorOpen,
  finishes,
  openEditor,
  pickSupport,
  supportPick,
  supports,
  tab,
  unfoldWalls,
  wallsOpen,
  zoneWall,
} from './state.js';
import { mutate } from './navigation.js';
import { requestTab } from './checks.js';
import { suspBadges } from './diagnostics.js';
import { padTouch } from './visit.js';
import { render } from './room.js';
import { viewMeasure } from './stair-surfaces.js';

// Carnet de chantier : notes et quantités libres de la pièce.
export const ITEM_LABELS = [
  'Plinthes',
  'Joints de fenêtre',
  'Calorifuge',
  'Conduit',
  'Trappe de visite',
  'Bouche de ventilation',
  'Mobilier',
  'Objets',
  'Dalles de sol',
  'Protection polyane',
];
export const UNIT_NAMES = { 'm²': 'm²', ml: 'ml', u: 'unité', 'm³': 'm³' };
// Trois listes partagent la même ligne : quantités (items), éléments (avec action) et meubles.
const SURFACE_CHOICES = [
  ['rien', 'Rien', ' is-none'],
  ['nettoyer', 'Décontaminer', ''],
  ['deposer', 'Déposer', ' is-remove'],
  // 0.19.0 : « Les deux » devient « Déposer une partie » (AvG : le reste est nettoyé).
  // 0.41.0 (AvG) : plus de bouton à part, c'est « Déposer » puis « Une partie » (depositSub).
  // 0.41.0 (AvG) : dépose du revêtement puis nettoyage du support, sur toute la surface.
  ['depnet', 'Déposer + décontaminer', ' is-depnet'],
];
// 0.47.0 (AvG) : en dégât des eaux, on décontamine sous la dépose.
// 0.54.0 (AvG) : « décontaminer » partout, plus seulement en dégât des eaux.
export const surfaceChoices = () => SURFACE_CHOICES;
export function surfaceCurrent(s) {
  const treated = s.zones.filter((z) => z.treat);
  return !treated.length
    ? 'rien'
    : treated.every((z) => z.action === 'deposer')
      ? 'deposer'
      : treated.every((z) => z.action === 'mixte')
        ? 'mixte'
        : treated.every((z) => z.action === 'depnet')
          ? 'depnet'
          : 'nettoyer';
}
// 0.22.0 (AvG) : une seule ligne « Murs » par défaut ; le détail mur par mur sur demande.
// Les murs restent dépliés d'office quand ils sont réglés différemment (rien de caché).
// 0.41.0 (AvG, place) : « Déposer » reste allumé pour une dépose partielle ; dessous, deux
// petits choix « Tout » / « Une partie ». attr = data-surface-action="clé" data-value ou
// data-walls-action.
export const choicePressed = (v, current) =>
  v === current || (v === 'deposer' && current === 'mixte');
export function depositSub(current, attr) {
  if (current !== 'deposer' && current !== 'mixte') return '';
  return (
    '<div class="deposit-sub" role="group" aria-label="Déposer">' +
    [
      ['deposer', 'Tout'],
      ['mixte', 'Une partie'],
    ]
      .map(
        ([v, text]) =>
          '<button type="button" class="cursor-interaction" ' +
          attr(v) +
          ' aria-pressed="' +
          (v === current) +
          '">' +
          text +
          '</button>',
      )
      .join('') +
    '</div>'
  );
}
const zoneKey = (z) => (z.support || '') + '\u0001' + (z.finish || '');
export function wallsDiffer(r, wallRows) {
  const surfs = wallRows.map((w) => r.surfaces[w.key]);
  if (surfs.some((x) => !x || x.zones.length !== 1)) return true;
  const states = wallRows.map(surfaceCurrent);
  if (states.some((x) => x !== states[0]) || states[0] === 'mixte') return true;
  return surfs.some((x) => zoneKey(x.zones[0]) !== zoneKey(surfs[0].zones[0]));
}
export function wallsUnfolded(r, wallRows) {
  if (editorOpen && /^wall/.test(zoneWall)) return true;
  if (/^wall/.test(supportPick || '')) return true;
  if (r.id in wallsOpen) return wallsOpen[r.id];
  return wallsDiffer(r, wallRows);
}
export const PEN =
  '<svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2.5l2 2L5 11H3V9z"/></svg>';
const CHEVRON =
  '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg>';
// Bouton « Définir le support » : orange tant que le revêtement manque, puis affiche le choix.
function supportLabel(zone) {
  if (!zone.finish)
    return {
      todo: true,
      // 0.43.0 (charte) : ⌄ à droite comme les autres listes ; le texte peut passer à la ligne.
      html:
        PEN +
        '<span class="sb-text">' +
        (zone.support ? esc(zone.support) + ' · ' : '') +
        'Définir le support</span>' +
        CHEVRON,
    };
  return {
    html:
      (zone.support ? '<span>' + esc(zone.support) + ' · </span>' : '') +
      '<b>' +
      esc(zone.finish) +
      '</b>' +
      CHEVRON,
  };
}
export function supportButtonHtml(s, key = s.key, label) {
  let l;
  if (label) l = label;
  else if (s.zones.length > 1)
    l = {
      todo: s.zones.some((z) => !z.finish),
      html:
        '<span>' +
        s.zones.length +
        ' revêtements · </span><b>' +
        s.zones.map((z) => esc(z.finish || 'À renseigner')).join(' / ') +
        '</b>' +
        CHEVRON,
    };
  else l = supportLabel(s.zones[0] || {});
  return (
    '<button type="button" class="support-btn cursor-interaction' +
    (l.todo ? ' is-todo' : '') +
    (supportPick === key ? ' is-open' : '') +
    '" data-support-pick="' +
    key +
    '" aria-expanded="' +
    (supportPick === key) +
    '" aria-label="Support et revêtement : ' +
    esc(s.label) +
    '">' +
    l.html +
    '</button>'
  );
}
export function allWallsHtml(m, walls, unfold, compact = false) {
  const r = ctx().r;
  const states = walls.map(surfaceCurrent),
    same = states.every((x) => x === states[0]) ? states[0] : null;
  const surfs = walls.map((w) => r.surfaces[w.key]);
  const single = surfs.every((x) => x?.zones.length === 1);
  const sameZone = single && surfs.every((x) => zoneKey(x.zones[0]) === zoneKey(surfs[0].zones[0]));
  const label = sameZone
    ? supportLabel(surfs[0].zones[0])
    : {
        todo: walls.some((w) => w.zones.some((z) => !z.finish)),
        html: '<span>Différent selon les murs</span>' + CHEVRON,
      };
  const ok = walls.every((w) => w.zones.every((z) => z.valid));
  // 0.67.0 : sur la tablette, le bouton est à côté des m² (sous « Murs », il les décalait).
  const toggle =
    '<button type="button" class="walls-toggle cursor-interaction" data-walls-toggle aria-expanded="' +
    unfold +
    '">' +
    (unfold ? 'Regrouper' : walls.length + ' murs') +
    '<i class="chev' +
    (unfold ? ' is-up' : '') +
    '" aria-hidden="true"></i></button>';
  return (
    '<div class="surface-tile all-walls' +
    (unfold ? ' is-unfolded' : '') +
    (compact ? ' is-compact' : '') +
    '"><span class="all-walls-label">Murs' +
    (compact ? '' : toggle) +
    '</span>' +
    (compact ? toggle : '') +
    '<strong class="surface-area">' +
    area(ok ? m.wallNet : NaN) +
    '</strong>' +
    (compact
      ? actPillHtml('walls', 'tous les murs', same ? pillFor(same) : ['is-none', 'Selon le mur'])
      : '<div class="surface-action" role="group" aria-label="Action sur tous les murs">' +
        surfaceChoices()
          .map(
            ([v, text, cls]) =>
              '<button type="button" class="cursor-interaction' +
              cls +
              '" data-walls-action="' +
              v +
              '" aria-pressed="' +
              choicePressed(v, same) +
              '">' +
              text +
              '</button>',
          )
          .join('') +
        depositSub(same, (v) => 'data-walls-action="' + v + '"') +
        '</div>') +
    supportButtonHtml({ label: 'tous les murs', zones: [] }, 'walls', label) +
    '</div>'
  );
}
// 0.48.0 (AvG, piste A) : sur la tablette, les murs dépliés tiennent chacun sur une ligne
// (lettre, m², revêtement, action en pastille de couleur). On touche un mur pour l'ouvrir ;
// un seul mur ouvert à la fois. Le PC garde le détail complet.
const wallFocus = {};
export function focusWall(rid, key) {
  wallFocus[rid] = key;
}
export function wallOpenKey(r) {
  if (/^wall/.test(supportPick || '')) return supportPick;
  if (editorOpen && /^wall/.test(zoneWall)) return zoneWall;
  return wallFocus[r.id] || null;
}
// 0.60.0 (AvG, lot C piste 1) : une pastille par action, mêmes couleurs partout
// (gris Rien, bleu Décontaminer, orange Déposer, orange et bleu Déposer + décontaminer).
export const PILLS = {
  rien: ['is-none', 'Rien'],
  nettoyer: ['is-clean', 'Décontaminer'],
  deposer: ['is-remove', 'Déposer'],
  mixte: ['is-remove', 'Déposer une partie'],
  depnet: ['is-depnet', 'Déposer + décont.'],
};
function pillFor(cur, parts) {
  if (cur === 'mixte' && !C.partsArea(parts || [])) return ['is-todo', 'Déposer : à préciser'];
  return PILLS[cur] || PILLS.rien;
}
function wallPill(r, s) {
  return pillFor(surfaceCurrent(s), r.surfaces[s.key]?.parts);
}
// Sur la tablette debout, l'action se lit sur la pastille ; la toucher ouvre la feuille de
// choix (#mw-act-sheet, visit.js).
export function actPillHtml(key, name, [cls, text]) {
  return (
    '<button type="button" class="wall-pill act-pill cursor-interaction ' +
    cls +
    '" data-act-open="' +
    key +
    '" aria-label="Que faire sur ' +
    esc(name) +
    ' : ' +
    esc(text) +
    '">' +
    esc(text) +
    '<i class="chev" aria-hidden="true"></i></button>'
  );
}
export function wallRowHtml(r, s, open = false) {
  const todo = s.zones.some((z) => z.treat && !z.finish),
    desc =
      s.zones.length === 1
        ? [s.zones[0].support, s.zones[0].finish].filter(Boolean).map(esc).join(' · ')
        : s.zones.length + ' revêtements · ' + s.zones.map((z) => esc(z.finish || '?')).join(' / ');
  const inner =
    '<span class="wall-letter">' +
    esc(s.label.replace(/^Mur\s*/, '')) +
    '</span><span class="wall-text"><b>' +
    area(s.zones.every((z) => z.valid) ? s.net : NaN) +
    '</b><small' +
    (todo ? ' class="is-todo"' : '') +
    '>' +
    (todo ? 'Revêtement ?' : desc || '—') +
    '</small>' +
    suspBadges(r, s.key) +
    '</span>';
  if (open)
    return (
      '<button type="button" class="wall-row cursor-interaction is-open" data-wall-close aria-label="Replier le ' +
      esc(s.label) +
      '">' +
      inner +
      '<span class="wall-pill is-close">Replier<i aria-hidden="true">▴</i></span></button>'
    );
  // 0.60.0 (lot C) : toucher le mur l'ouvre (revêtements, portions) ; toucher la pastille
  // ouvre directement le choix de l'action.
  return (
    '<div class="wall-row"><button type="button" class="wall-main cursor-interaction" data-wall-open="' +
    s.key +
    '" aria-label="Ouvrir le ' +
    esc(s.label) +
    '">' +
    inner +
    '</button>' +
    actPillHtml(s.key, s.label, wallPill(r, s)) +
    '</div>'
  );
}
// Petite liste sous le bouton : revêtements puis supports courants de la surface.
export function renderSupportPop(r, m) {
  let pop = q('#mw-support-pop');
  if (!pop) {
    pop = document.createElement('div');
    pop.id = 'mw-support-pop';
    pop.className = 'support-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Support et revêtement');
    q('#mw-pane-surfaces').appendChild(pop);
  }
  const key = supportPick;
  const btn = key && q('#mw-surfaces [data-support-pick="' + key + '"]');
  const keys =
    key === 'walls' ? m.rows.filter((x) => /^wall/.test(x.key)).map((x) => x.key) : [key];
  // Un mur à plusieurs revêtements garde les siens : il se règle dans son éditeur.
  const skipped = keys.filter((k) => r?.surfaces[k] && r.surfaces[k].zones.length !== 1);
  const surfs = keys
    .filter((k) => !skipped.includes(k))
    .map((k) => r?.surfaces[k])
    .filter(Boolean);
  if (!btn || !surfs.length) {
    pop.hidden = true;
    pop.innerHTML = '';
    return;
  }
  const fam = surfaceFamily(keys[0], r);
  const zone = surfs.every((x) => zoneKey(x.zones[0]) === zoneKey(surfs[0].zones[0]))
    ? surfs[0].zones[0]
    : {};
  const title =
    key === 'walls'
      ? 'des murs'
      : fam === 'sol'
        ? 'du sol'
        : fam === 'plafond'
          ? 'du plafond'
          : fam === 'facade'
            ? 'de la façade'
            : 'du ' + (m.rows.find((x) => x.key === key)?.label || 'mur').toLowerCase();
  const chips = (list, field, cur) =>
    [...new Set([...list, ...(cur && !list.includes(cur) ? [cur] : [])])]
      .map(
        (v) =>
          '<button type="button" class="cursor-interaction" data-pick-' +
          field +
          '="' +
          esc(v) +
          '" aria-pressed="' +
          (v === cur) +
          '">' +
          esc(v) +
          '</button>',
      )
      .join('');
  pop.innerHTML =
    '<div class="support-pop-head"><span>Revêtement ' +
    title +
    '</span><button type="button" class="icon cursor-interaction" data-pick-close aria-label="Fermer">×</button></div>' +
    '<div class="support-pop-chips">' +
    chips([...FINISH_BY[fam], ...finishes], 'finish', zone.finish) +
    '</div><div class="support-pop-sub">Support <small>(facultatif)</small></div><div class="support-pop-chips">' +
    chips([...SUPPORT_BY[fam], ...supports], 'support', zone.support) +
    '</div>' +
    (skipped.length
      ? '<p class="support-pop-note">' +
        skipped.map((k) => esc(m.rows.find((x) => x.key === k)?.label || k)).join(', ') +
        ' : plusieurs revêtements, non modifié ici.</p>'
      : '') +
    '<div class="support-pop-foot"><button type="button" class="quiet cursor-interaction" data-pick-other>Autre…</button>' +
    (key !== 'walls' && /^wall/.test(key)
      ? '<button type="button" class="quiet cursor-interaction" data-pick-bands>Plusieurs revêtements</button>'
      : '') +
    '<button type="button" class="primary cursor-interaction" data-pick-close>✓ OK</button></div>';
  pop.hidden = false;
  // Sous le bouton, aligné à droite (PC) ; en bas de l'écran sur tablette (CSS).
  const pane = q('#mw-pane-surfaces').getBoundingClientRect(),
    b = btn.getBoundingClientRect();
  pop.style.top = Math.round(b.bottom - pane.top + 6) + 'px';
  pop.style.right = Math.max(0, Math.round(pane.right - b.right)) + 'px';
}
export function surfaceActionHtml(s, compact = false) {
  const treated = s.zones.filter((z) => z.treat);
  // 0.8.0 : une ligne par surface, « Rien » remplace la case à cocher.
  const current = surfaceCurrent(s);
  let html = compact
    ? actPillHtml(s.key, s.label, pillFor(current, ctx().r.surfaces[s.key]?.parts))
    : '<div class="surface-action" role="group" aria-label="Action sur ' +
      esc(s.label) +
      '">' +
      surfaceChoices()
        .map(
          ([v, label, cls]) =>
            '<button type="button" class="cursor-interaction' +
            cls +
            '" data-surface-action="' +
            s.key +
            '" data-value="' +
            v +
            '" aria-pressed="' +
            choicePressed(v, current) +
            '">' +
            label +
            '</button>',
        )
        .join('') +
      depositSub(current, (v) => 'data-surface-action="' + s.key + '" data-value="' + v + '"') +
      '</div>';
  if (current !== 'mixte') return html;
  const parts = ctx().r.surfaces[s.key]?.parts || [];
  const dep = C.partsArea(parts);
  const total = treated.every((z) => z.valid) ? s.treated : null;
  const over = total !== null && dep > C.removableArea(treated) + 0.005;
  html +=
    '<div class="surface-parts" data-parts="' +
    s.key +
    '">' +
    parts
      .map(
        (x) =>
          '<div class="part-row"><input type="text" inputmode="decimal" data-part="' +
          x.id +
          '" value="' +
          esc(C.partText(x).replace(' m²', '')) +
          '" placeholder="L × H ou m²" aria-label="Portion à déposer (L × H ou m²)"><span>' +
          (C.partArea(x) === null ? '—' : fmt(C.partArea(x)) + ' m²') +
          '</span><button type="button" class="icon cursor-interaction" data-part-del="' +
          x.id +
          '" aria-label="Supprimer la portion">×</button></div>',
      )
      .join('') +
    (parts.length < C.MAX_PARTS
      ? '<button type="button" class="part-add cursor-interaction" data-part-add="' +
        s.key +
        '">+ Portion à déposer</button>'
      : '') +
    '<div class="part-sum' +
    (over ? ' is-error' : dep === 0 ? ' is-warn' : '') +
    '">' +
    (over
      ? 'Les portions dépassent la surface'
      : dep === 0
        ? 'Déposer : <b>à préciser</b>'
        : 'Déposer <b>' +
          fmt(dep) +
          '</b> · Décontaminer <b>' +
          (total === null ? 'À confirmer' : fmt(Math.round((total - dep) * 100) / 100)) +
          '</b> m²') +
    '</div></div>';
  return html;
}
// « 1,2 x 2,5 » → L × H ; « 3 » → 3 m². null si illisible.
function parsePart(text) {
  const t = String(text).trim().replace(/m²|m2/gi, '').replace(/,/g, '.');
  if (!t) return { l: null, h: null };
  const m = t.match(/^(\d+(?:\.\d+)?)\s*(?:[x×*]\s*(\d+(?:\.\d+)?))?$/i);
  if (!m) return null;
  const l = +m[1],
    h = m[2] === undefined ? null : +m[2];
  if (!(l > 0 && l <= 100000) || (h !== null && !(h > 0 && h <= 100000))) return null;
  return { l, h };
}
export const LISTS = {
  items: { labels: 'mw-item-labels', name: 'quantité', max: 100 },
  elements: { labels: 'mw-element-labels', name: 'élément', max: 100 },
  meubles: { labels: 'mw-meuble-labels', name: 'meuble', max: 100 },
};
const wallKeys = () =>
  viewMeasure(ctx().r)
    .rows.filter((x) => /^wall/.test(x.key))
    .map((x) => x.key);
// Choix dans la liste « Définir le support » : s'applique à la surface, ou à tous les murs.
function applySupportPick(field, value) {
  const key = supportPick;
  if (!key) return;
  mutate(() => {
    const r = ctx().r;
    for (const k of key === 'walls' ? wallKeys() : [key]) {
      const zones = r.surfaces[k]?.zones;
      if (zones?.length === 1) zones[0][field] = value;
    }
  });
}
export function setSurfaceAction(key, value) {
  mutate(() => {
    const surf = ctx().r.surfaces[key];
    if (!surf) return;
    for (const z of surf.zones) {
      z.treat = value !== 'rien';
      if (value === 'nettoyer' || value === 'rien') delete z.action;
      else z.action = value;
    }
    if (value === 'mixte' && !surf.parts?.length) surf.parts = [{ id: C.uid(), l: null, h: null }];
  });
  if (value !== 'mixte') return;
  // Les portions se saisissent dans Surfaces (depuis le plan, on y emmène).
  if (tab !== 'surfaces') requestTab('surfaces');
  q('[data-parts="' + key + '"] [data-part]')?.focus();
}
function surfacePartsClick(e) {
  const add = e.target.closest('[data-part-add]');
  const del = e.target.closest('[data-part-del]');
  if (add)
    mutate(() => {
      const surf = ctx().r.surfaces[add.dataset.partAdd];
      if (!surf) return;
      surf.parts = surf.parts || [];
      if (surf.parts.length < C.MAX_PARTS) surf.parts.push({ id: C.uid(), l: null, h: null });
    });
  if (add)
    qa('[data-parts="' + add.dataset.partAdd + '"] [data-part]')
      .at(-1)
      ?.focus();
  if (del)
    mutate(() => {
      for (const surf of Object.values(ctx().r.surfaces))
        if (surf.parts) surf.parts = surf.parts.filter((x) => x.id !== del.dataset.partDel);
    });
}

// Une action pour tous les murs de la pièce (bouton « Murs » ou feuille de choix).
export function setWallsAction(v) {
  mutate(() => {
    for (const k of wallKeys()) {
      const surf = ctx().r.surfaces[k];
      for (const z of surf.zones) {
        z.treat = v !== 'rien';
        if (v === 'rien' || v === 'nettoyer') delete z.action;
        else z.action = v;
      }
      if (v === 'mixte' && !surf.parts?.length) surf.parts = [{ id: C.uid(), l: null, h: null }];
    }
  });
  // Les portions se saisissent mur par mur : on déplie et on va sur le premier.
  if (v === 'mixte') {
    unfoldWalls(ctx().r.id, true);
    wallFocus[ctx().r.id] = wallKeys()[0];
    render();
    q('#mw-surfaces [data-parts^="wall"] [data-part]')?.focus();
  }
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupSupports() {
  q('#mw-surfaces').addEventListener('click', (e) => {
    if (e.target.closest('[data-walls-toggle]')) {
      const r = ctx().r;
      const rows = viewMeasure(r).rows.filter((x) => /^wall/.test(x.key));
      unfoldWalls(r.id, !wallsUnfolded(r, rows));
      if (!wallsOpen[r.id]) {
        if (/^wall/.test(supportPick || '')) pickSupport(null);
        if (/^wall/.test(zoneWall)) closeEditor();
      }
      return render();
    }
    const openWall = e.target.closest('[data-wall-open]');
    if (openWall) {
      const r = ctx().r;
      pickSupport(null);
      closeEditor();
      wallFocus[r.id] = openWall.dataset.wallOpen;
      render();
      q('#mw-surfaces [data-surface-key="' + openWall.dataset.wallOpen + '"]')?.scrollIntoView({
        block: 'nearest',
      });
      return;
    }
    const closeWall = e.target.closest('[data-wall-close]');
    if (closeWall) {
      const r = ctx().r;
      if (/^wall/.test(supportPick || '')) pickSupport(null);
      if (/^wall/.test(zoneWall)) closeEditor();
      wallFocus[r.id] = null;
      return render();
    }
    const pick = e.target.closest('[data-support-pick]');
    if (pick) {
      const key = pick.dataset.supportPick,
        r = ctx().r;
      const keys = key === 'walls' ? wallKeys() : [key];
      // Plusieurs revêtements sur un mur : on ouvre l'éditeur détaillé, comme avant.
      if (keys.every((k) => r.surfaces[k]?.zones.length !== 1)) {
        pickSupport(null);
        if (key === 'walls') unfoldWalls(r.id, true);
        else {
          openEditor(key);
        }
        return render();
      }
      pickSupport(supportPick === key ? null : key);
      return render();
    }
    const all = e.target.closest('[data-walls-action]');
    if (all) return setWallsAction(all.dataset.wallsAction);
    const b = e.target.closest('[data-surface-action]');
    if (!b) return surfacePartsClick(e);
    setSurfaceAction(b.dataset.surfaceAction, b.dataset.value);
  });
  q('#mw-pane-surfaces').addEventListener('click', (e) => {
    const pop = e.target.closest('#mw-support-pop');
    if (!pop) return;
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.pickFinish !== undefined) return applySupportPick('finish', d.pickFinish);
    if (d.pickSupport !== undefined) return applySupportPick('support', d.pickSupport);
    const key = supportPick;
    pickSupport(null);
    if (d.pickOther !== undefined && key === 'walls') {
      render();
      const bulk = q('#mw-bulk-details');
      bulk.open = true;
      q('#mw-bulk-mode').value = 'all';
      q('#mw-bulk-mode').dispatchEvent(new Event('change', { bubbles: true }));
      q('#mw-bulk-finish').focus();
      return;
    }
    if (d.pickOther !== undefined || d.pickBands !== undefined) {
      openEditor(key);
      render();
      if (d.pickBands !== undefined) q('#mw-zone-add')?.click();
      // Au doigt, la liste s'affiche sous le champ : pas de clavier tant qu'on n'écrit pas.
      const field = q('[data-zone-field="finish"][data-zone-index="0"]');
      if (padTouch()) field?.closest('.zone-row')?.scrollIntoView({ block: 'nearest' });
      else field?.focus();
      return;
    }
    render();
  });
  // Clic ailleurs ou Échap : la liste se ferme.
  document.addEventListener('click', (e) => {
    if (!supportPick || !document.contains(e.target)) return;
    if (e.target.closest('#mw-support-pop, [data-support-pick], [data-plan-finish]')) return;
    pickSupport(null);
    render();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !supportPick) return;
    const key = supportPick;
    pickSupport(null);
    render();
    q('#mw-surfaces [data-support-pick="' + key + '"]')?.focus();
  });
  q('#mw-surfaces').addEventListener('change', (e) => {
    const input = e.target.closest('[data-part]');
    if (!input) return;
    const v = parsePart(input.value);
    if (!v) {
      input.setCustomValidity('Saisir L × H (ex. 1,2 x 2,5) ou une surface en m²');
      input.reportValidity();
      return;
    }
    input.setCustomValidity('');
    mutate(() => {
      for (const surf of Object.values(ctx().r.surfaces))
        for (const x of surf.parts || []) if (x.id === input.dataset.part) Object.assign(x, v);
    });
  });
  q('#mw-smoke').addEventListener('click', (e) => {
    const b = e.target.closest('[data-smoke]');
    if (!b) return;
    const i = +b.dataset.smoke;
    mutate(() => {
      const r = ctx().r;
      if (r.enfumage === i) delete r.enfumage;
      else r.enfumage = i;
    });
  });
}
