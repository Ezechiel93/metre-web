/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Cage d'escalier hors de l'onglet Mesures : un niveau à la fois dans Surfaces et Humidité,
// garde-corps, recopie des choix, suppression et retour d'un niveau.
//
// 0.77.0 (audit du 27/12, maquette validée par AvG) : ce qu'on règle à un niveau ne touche que
// ce niveau. Recopier sur d'autres niveaux est un geste à part.

import { C, esc, fmt, message, q, root } from './base.js';
import {
  closeEditor,
  ctx,
  forgetWalls,
  pickSupport,
  projects,
  rememberDeleted,
  selectRoomOf,
  untickWalls,
} from './state.js';
import { mutate } from './navigation.js';
import { editSusp } from './diagnostics.js';
import { SMOKE_CLASS, actSheet, closeSheets, fillSheet } from './visit.js';
import { render } from './room.js';
import { PILLS, actPillHtml, focusWall, surfaceCurrent, wallsDiffer } from './supports.js';
import { openStairPart, stLevel, stOrder } from './stair.js';
import { lowerFirst } from './bureau.js';

export const STAIR_RAILS = { guard: 'Garde-corps', rail: 'Main courante' };
const stLid = (key) => String(key || '').split('_')[1] || '';
const stPart = (key) => String(key || '').split('_')[0];
// Niveau où une clé est rangée (les marches de la volée affichée peuvent être rangées sur le
// niveau du dessous quand on descend).
const stHolderLid = (s, lv, part) =>
  /^(floor|ceiling)S$/.test(part) ? C.stairFlight(s, lv)?.holder.lid || '' : lv.lid;
// Mesures montrées à l'écran : la pièce entière, sauf pour une cage (niveau choisi, sans le nom
// du niveau devant chaque surface, total des murs de ce niveau).
export function viewMeasure(r, m = C.measure(r), lv = null) {
  if (r?.shape !== 'stair') return m;
  const s = r.stair,
    level = lv || stLevel(r),
    flight = C.stairFlight(s, level),
    top = s.levels.at(-1);
  const rows = m.rows
    .filter((x) =>
      /^(floor|ceiling)S$/.test(stPart(x.key))
        ? x.lid === flight?.holder.lid || (level === top && x.lid === top.lid)
        : x.lid === level.lid,
    )
    .map((x) => {
      const short = x.label.startsWith(x.niveau + ' · ')
        ? x.label.slice(x.niveau.length + 3)
        : x.label;
      const steps = C.stairLevelSums(
        s,
        s.levels.find((y) => y.lid === x.lid),
      ).steps;
      return {
        ...x,
        label:
          stPart(x.key) === 'floorS'
            ? 'Marches' +
              (x.lid === flight?.holder.lid ? ' → ' + flight.to.name : '') +
              ' (' +
              steps +
              ')'
            : short,
      };
    });
  return {
    ...m,
    rows,
    wallNet: rows.filter((x) => x.wall).reduce((a, x) => a + x.clear, 0),
  };
}

// ── Barre des niveaux, en haut de Surfaces et d'Humidité ────────────────────────────────
const stairBars = {}, // une barre par onglet
  stairCopyBar = document.createElement('div'),
  stairCopyDialog = document.createElement('dialog');
export function stairChip(r, y) {
  const on = y === stLevel(r),
    st = C.stairLevelState(r, y);
  return (
    '<button type="button" class="st-chip cursor-interaction' +
    (on ? ' is-on' : '') +
    (Number.isInteger(y.smoke) ? ' has-smoke ' + SMOKE_CLASS[y.smoke] : '') +
    '" data-st-go="' +
    y.lid +
    '" data-state="' +
    (st === 'fait' ? 'ok' : st === 'vide' ? 'empty' : 'warn') +
    '" aria-pressed="' +
    on +
    '"><b>' +
    esc(y.name) +
    '</b><small class="is-' +
    (st === 'fait' ? 'ok' : st === 'vide' ? 'todo' : 'part') +
    '">' +
    (on
      ? 'en cours'
      : st === 'fait'
        ? '✓' + (Number.isInteger(y.smoke) ? ' ' + esc(C.ENFUMAGE[y.smoke].toLowerCase()) : '')
        : st === 'vide'
          ? 'à relever'
          : 'en partie') +
    '</small></button>'
  );
}
export function renderStairPlaces(r) {
  const on = r?.shape === 'stair';
  for (const [pane, bar] of Object.entries(stairBars)) {
    bar.hidden = !on;
    if (on)
      bar.innerHTML =
        '<div class="st-floors" role="group" aria-label="Niveaux de la cage">' +
        stOrder(r.stair)
          .map((y) => stairChip(r, y))
          .join('') +
        '</div>';
    const title = q('#mw-pane-' + pane + ' .section-head h3');
    title.textContent =
      (pane === 'surfaces' ? 'Surfaces ' : 'Relevés d’humidité ') +
      (on ? '· ' + stLevel(r).name : pane === 'surfaces' ? 'à traiter' : '');
  }
  stairCopyBar.hidden = !on || !viewMeasure(r).rows.length;
  if (stairCopyBar.hidden) return;
  const order = stOrder(r.stair),
    next = order[order.indexOf(stLevel(r)) + 1];
  stairCopyBar.innerHTML =
    (stairCopyTargets(r).length
      ? '<button type="button" class="st-copy cursor-interaction" data-st-copy-open>Recopier sur d’autres niveaux…</button>'
      : '<span></span>') +
    (next
      ? '<button type="button" class="primary st-next cursor-interaction" data-st-go="' +
        next.lid +
        '">Passer au ' +
        esc(next.name) +
        (r.stair.dir === 'down' ? ' ↓' : ' ↑') +
        '</button>'
      : '');
}
// Changer de niveau : les listes ouvertes étaient celles de l'autre niveau.
export function goStairLevel(lid) {
  const r = ctx().r;
  pickSupport(null);
  closeEditor();
  editSusp(null);
  untickWalls();
  forgetWalls(r.id);
  focusWall(r.id, null);
  openStairPart('steps'); // on repart des marches, dans l'ordre de la visite
  mutate(() => (r.stair.current = lid));
}
// Lien « à préciser » : se placer sur le niveau de la surface, du relevé ou de la suspicion.
export function stairShowPlace(r, c) {
  const s = r.stair,
    key =
      c.surface ||
      (c.list === 'suspicions' && (r.suspicions || []).find((x) => x.id === c.id)?.ou) ||
      '';
  let lv = s.levels.find((y) => y.lid === stLid(key));
  if (c.smoke) lv = stairSmokeTodo(r);
  else if (lv && /^(floor|ceiling)S$/.test(stPart(key)))
    lv = s.levels.find((y) => C.stairFlight(s, y)?.holder === lv) || lv;
  if (!lv || lv === stLevel(r)) return;
  s.current = lv.lid;
  render();
}

// ── Enfumage de la cage ─────────────────────────────────────────────────────────────────
// Premier niveau relevé sans enfumage ; à défaut de tout relevé, le niveau en cours.
export function stairSmokeTodo(r) {
  const s = r.stair,
    without = s.levels.filter((y) => !Number.isInteger(y.smoke));
  return (
    stOrder(s).find((y) => without.includes(y) && C.stairLevelState(r, y) !== 'vide') ||
    (without.length === s.levels.length ? stLevel(r) : null)
  );
}
// « Moyen », ou « Moyen à fort » quand les niveaux diffèrent.
export function stairSmokeRange(r) {
  const seen = r.stair.levels.map((y) => y.smoke).filter(Number.isInteger);
  if (!seen.length) return '';
  const min = C.ENFUMAGE[Math.min(...seen)],
    max = C.ENFUMAGE[Math.max(...seen)];
  return min === max ? min : min + ' à ' + lowerFirst(max);
}

// ── Garde-corps et main courante : une action, comme une surface ────────────────────────
const RAIL_CHOICES = [
  ['', 'Rien', ' is-none', 'rien'],
  ['Décontaminer', 'Décontaminer', '', 'nettoyer'],
  ['Déposer', 'Déposer', ' is-remove', 'deposer'],
];
export function stairRailsHtml(r, pill) {
  if (r?.shape !== 'stair') return '';
  const lv = stLevel(r),
    x = C.stairLevelSums(r.stair, lv);
  return Object.entries(STAIR_RAILS)
    .filter(([k]) => x[k] !== null)
    .map(([k, name]) => {
      const cur = lv[k + 'Action'] || '';
      return (
        '<div class="surface-tile st-rail' +
        (cur ? ' is-treated' : '') +
        (pill ? ' is-compact' : '') +
        '"><label>' +
        name +
        '</label><strong class="surface-area">' +
        fmt(x[k]) +
        ' <small>ml</small></strong>' +
        (pill
          ? actPillHtml(k, name, PILLS[RAIL_CHOICES.find(([v]) => v === cur)[3]])
          : '<div class="surface-action" role="group" aria-label="Action sur ' +
            name +
            '">' +
            RAIL_CHOICES.map(
              ([v, label, cls]) =>
                '<button type="button" class="cursor-interaction' +
                cls +
                '" data-st-rail="' +
                k +
                '" data-value="' +
                v +
                '" aria-pressed="' +
                (v === cur) +
                '">' +
                label +
                '</button>',
            ).join('') +
            '</div>') +
        '</div>'
      );
    })
    .join('');
}
export function renderRailSheet(k) {
  const lv = stLevel(ctx().r),
    cur = lv[k + 'Action'] || '';
  fillSheet(
    '<div class="sheet-head"><b>' +
      STAIR_RAILS[k] +
      ' · ' +
      esc(lv.name) +
      '</b><button type="button" class="primary cursor-interaction" data-sheet-close>✓ OK</button></div>' +
      RAIL_CHOICES.map(
        ([v, label, , cls]) =>
          '<button type="button" class="act-opt is-' +
          cls +
          ' cursor-interaction" data-st-rail="' +
          k +
          '" data-value="' +
          v +
          '" aria-pressed="' +
          (v === cur) +
          '"><span class="act-dot" aria-hidden="true"></span>' +
          label +
          '</button>',
      ).join(''),
  );
}
const setStairRail = (k, v) => mutate(() => (stLevel(ctx().r)[k + 'Action'] = v));

// ── Lieux d'un relevé d'humidité ou d'une suspicion : ceux du niveau choisi ─────────────
export function stairPlaces(r, all = false) {
  const lv = stLevel(r),
    holder = C.stairFlight(r.stair, lv)?.holder.lid,
    walls = (lv.walls || []).map((_, i) => 'wall' + String.fromCharCode(65 + i) + '_' + lv.lid);
  return [
    ...(holder ? ['floorS_' + holder] : []),
    'floorP_' + lv.lid,
    ...(all && walls.length > 1 ? ['walls_' + lv.lid] : []),
    ...walls,
    ...(holder ? ['ceilingS_' + holder] : []),
    'ceilingP_' + lv.lid,
  ];
}
// Pastille d'une suspicion : sur la surface de son niveau (« Murs R+1 » : sur chaque mur).
export const stairSuspOn = (r, ou, key, anyWall) => {
  if (r.shape !== 'stair' || !/_/.test(ou)) return false;
  if (anyWall) return /^wall/.test(ou) && stLid(ou) === r.stair.current;
  return stPart(ou) === 'walls' && /^wall/.test(key) && stLid(ou) === stLid(key);
};
// Photos, relevés et suspicions suivent leur surface : to(clé) donne la nouvelle clé.
function stairMoveRefs(r, to) {
  for (const ph of r.photos || []) ph.tag = to(ph.tag || '');
  for (const x of r.humidite || []) x.surface = to(x.surface);
  for (const x of r.suspicions || []) x.ou = to(x.ou);
}
// Un mur retiré : les suivants changent de lettre, tout ce qui leur est rattaché suit. Ce qui
// était sur le mur retiré reste sur le niveau.
export function removeStairWall(r, lv, i) {
  const key = (k) => 'wall' + String.fromCharCode(65 + k) + '_' + lv.lid;
  for (let k = i; k < lv.walls.length; k++) {
    if (r.surfaces[key(k + 1)]) r.surfaces[key(k)] = r.surfaces[key(k + 1)];
    else delete r.surfaces[key(k)];
  }
  stairMoveRefs(r, (k) => {
    const n = /^wall[A-P]$/.test(stPart(k)) && stLid(k) === lv.lid ? k.charCodeAt(4) - 65 : -1;
    return n < i ? k : n === i ? 'niv_' + lv.lid : key(n - 1);
  });
  lv.openings = (lv.openings || [])
    .filter((o) => o.wall !== i)
    .map((o) => (o.wall > i ? { ...o, wall: o.wall - 1 } : o));
  lv.walls.splice(i, 1);
}

// ── Suppression d'un niveau, et retour arrière (↶) ──────────────────────────────────────
export function removeStairLevel(lv) {
  const { p, b, f, r } = ctx(),
    s = r.stair,
    i = s.levels.indexOf(lv);
  rememberDeleted({
    kind: 'stairLevel',
    ids: { pid: p.id, bid: b.id, fid: f.id, rid: r.id },
    index: i,
    item: {
      name: lv.name,
      lid: lv.lid,
      room: C.copy({
        stair: s,
        surfaces: r.surfaces,
        humidite: r.humidite || [],
        suspicions: r.suspicions || [],
      }),
      photos: (r.photos || []).map((ph) => [ph.id, ph.tag || '']),
    },
  });
  const gone = new Set([lv.lid]);
  s.levels.splice(i, 1);
  // Niveau du haut supprimé : la volée qui y montait part avec lui.
  if (i === s.levels.length) {
    const top = s.levels[i - 1];
    top.steps = null;
    for (const k of ['floorS_', 'ceilingS_']) delete r.surfaces[k + top.lid];
  }
  for (const k of Object.keys(r.surfaces)) if (gone.has(stLid(k))) delete r.surfaces[k];
  // Les relevés d'humidité du niveau partent avec lui ; photos et suspicions restent, sur la cage.
  if (r.humidite) r.humidite = r.humidite.filter((x) => !gone.has(stLid(x.surface)));
  for (const ph of r.photos || []) if (gone.has(stLid(ph.tag))) ph.tag = 'general';
  for (const x of r.suspicions || []) if (gone.has(stLid(x.ou))) x.ou = 'piece';
  s.current = (s.levels[i] || s.levels[i - 1]).lid;
}
export function undoStairLevel(d) {
  const p = projects.find((x) => x.id === d.ids.pid),
    b = p?.buildings.find((x) => x.id === d.ids.bid),
    f = b?.floors.find((x) => x.id === d.ids.fid),
    r = f?.rooms.find((x) => x.id === d.ids.rid);
  if (!r?.stair) return message('La cage d’escalier n’est plus disponible.', true);
  const old = d.item.room,
    lid = d.item.lid,
    was = old.stair.levels.find((x) => x.lid === lid);
  if (!was || r.stair.levels.some((x) => x.lid === lid)) return;
  const ok = mutate(() => {
    const s = r.stair;
    if (s.levels.length >= C.MAX_STAIR_LEVELS) throw Error('Une cage compte au plus 40 niveaux.');
    // Seul ce qui était supprimé revient : ce qui a été saisi depuis ailleurs est gardé.
    const below = old.stair.levels[d.index - 1],
      at = s.levels.findIndex((x) => x.lid === below?.lid),
      wasTop = d.index === old.stair.levels.length - 1;
    s.levels.splice(at + 1, 0, C.copy(was));
    const back = [lid];
    if (wasTop && at >= 0 && s.levels[at].steps === null) {
      s.levels[at].steps = below.steps;
      for (const k of ['floorS_', 'ceilingS_'])
        if (old.surfaces[k + below.lid])
          r.surfaces[k + below.lid] = C.copy(old.surfaces[k + below.lid]);
    }
    for (const [k, v] of Object.entries(old.surfaces))
      if (back.includes(stLid(k))) r.surfaces[k] = C.copy(v);
    const lost = old.humidite.filter((x) => stLid(x.surface) === lid);
    if (lost.length) r.humidite = [...(r.humidite || []), ...lost].slice(0, C.MAX_HUMIDITE);
    const tags = new Map(d.item.photos);
    for (const ph of r.photos || [])
      if (ph.tag === 'general' && stLid(tags.get(ph.id)) === lid) ph.tag = tags.get(ph.id);
    for (const x of r.suspicions || []) {
      const before = old.suspicions.find((y) => y.id === x.id);
      if (x.ou === 'piece' && before && stLid(before.ou) === lid) x.ou = before.ou;
    }
    s.current = lid;
    selectRoomOf(p, b, f, r);
    rememberDeleted(null);
  });
  if (ok) message('Niveau « ' + was.name + ' » rétabli avec ses mesures.');
}

// ── Recopier les choix (actions, supports) d'un niveau sur d'autres ─────────────────────
// Les mesures des niveaux d'arrivée ne changent pas. « Déposer une partie » : les portions sont
// propres à chaque niveau, elles restent à préciser.
const stairCopyTargets = (r) => {
  const m = C.measure(r);
  return stOrder(r.stair).filter((y) => y !== stLevel(r) && viewMeasure(r, m, y).rows.length > 0);
};
export const copySurface = (surface, withParts) => {
  const out = C.copy(surface);
  if (out.parts)
    out.parts = withParts
      ? out.parts.map((x) => ({ ...x, id: C.uid() }))
      : out.parts.length
        ? [{ id: C.uid(), l: null, h: null }]
        : [];
  return out;
};
function copyStairChoices(r, from, to) {
  const s = r.stair,
    m = C.measure(r),
    source = viewMeasure(r, m, from).rows,
    walls = source.filter((x) => x.wall),
    alike = walls.length > 0 && !wallsDiffer(r, walls) && surfaceCurrent(walls[0]) !== 'mixte';
  for (const x of viewMeasure(r, m, to).rows) {
    const part = stPart(x.key),
      src =
        r.surfaces[part + '_' + stHolderLid(s, from, part)] &&
        source.some((y) => stPart(y.key) === part)
          ? r.surfaces[part + '_' + stHolderLid(s, from, part)]
          : // Un mur de plus en face : il suit si tous les murs du niveau sont réglés pareil.
            x.wall && alike
            ? r.surfaces[walls[0].key]
            : null;
    if (!src) continue;
    // Plusieurs revêtements en hauteur : seulement s'ils tiennent dans le mur d'arrivée.
    const bands = src.zones.slice(0, -1).reduce((a, z) => a + (z.height || 0), 0);
    if (src.zones.length > 1 && !(x.wall && bands < x.profile.max - 0.02)) continue;
    r.surfaces[x.key] = copySurface(src, false);
  }
  for (const k of Object.keys(STAIR_RAILS))
    if (to[k] !== null) to[k + 'Action'] = from[k + 'Action'];
}
function openStairCopy() {
  const r = ctx().r,
    from = stLevel(r);
  stairCopyDialog.innerHTML =
    '<h3 id="mw-stair-copy-title">Recopier les choix du ' +
    esc(from.name) +
    '</h3><p class="muted">Les actions et les supports de chaque surface remplacent ceux des niveaux cochés. Leurs mesures ne changent pas.</p><div class="st-copy-list">' +
    stairCopyTargets(r)
      .map(
        (y) =>
          '<label class="check cursor-interaction"><input type="checkbox" value="' +
          y.lid +
          '"> ' +
          esc(y.name) +
          '</label>',
      )
      .join('') +
    '</div><div class="delete-actions"><button type="button" class="cursor-interaction" data-copy-cancel>Annuler</button><button type="button" class="primary cursor-interaction" data-copy-apply disabled>Recopier</button></div>';
  stairCopyDialog.showModal();
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupStairSurfaces() {
  for (const pane of ['surfaces', 'humidite']) {
    const bar = (stairBars[pane] = document.createElement('div'));
    bar.className = 'stair-editor stair-places';
    bar.hidden = true;
    q('#mw-pane-' + pane + ' .section-head').after(bar);
  }
  stairCopyBar.className = 'stair-copy-bar';
  stairCopyBar.hidden = true;
  q('#mw-surfaces').after(stairCopyBar);
  for (const pane of ['surfaces', 'humidite'])
    q('#mw-pane-' + pane).addEventListener('click', (e) => {
      const go = e.target.closest('[data-st-go]');
      if (go) {
        goStairLevel(go.dataset.stGo);
        if (go.closest('.stair-copy-bar'))
          stairBars[pane].closest('section').scrollIntoView({ block: 'start' });
        return;
      }
      if (e.target.closest('[data-st-copy-open]')) return openStairCopy();
      const rail = e.target.closest('[data-st-rail]');
      if (rail) setStairRail(rail.dataset.stRail, rail.dataset.value);
    });
  actSheet.addEventListener('click', (e) => {
    const rail = e.target.closest('[data-st-rail]');
    if (!rail) return;
    closeSheets();
    setStairRail(rail.dataset.stRail, rail.dataset.value);
  });
  stairCopyDialog.id = 'mw-stair-copy-dialog';
  stairCopyDialog.className = 'delete-dialog';
  stairCopyDialog.setAttribute('aria-labelledby', 'mw-stair-copy-title');
  root.append(stairCopyDialog);
  const picked = () => [...stairCopyDialog.querySelectorAll('input:checked')].map((n) => n.value);
  stairCopyDialog.addEventListener('change', () => {
    stairCopyDialog.querySelector('[data-copy-apply]').disabled = !picked().length;
  });
  stairCopyDialog.addEventListener('click', (e) => {
    if (e.target.closest('[data-copy-cancel]')) return stairCopyDialog.close();
    if (!e.target.closest('[data-copy-apply]')) return;
    const lids = picked();
    stairCopyDialog.close();
    const ok = mutate(() => {
      const r = ctx().r;
      for (const lv of r.stair.levels)
        if (lids.includes(lv.lid)) copyStairChoices(r, stLevel(r), lv);
    });
    if (ok)
      message('Choix recopiés sur ' + lids.length + (lids.length > 1 ? ' niveaux.' : ' niveau.'));
  });
}
