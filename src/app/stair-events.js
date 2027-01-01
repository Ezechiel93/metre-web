/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Cage d'escalier : enfumage, recopie d'un niveau, dessin au doigt, champs et boutons.

import { C, esc, q, root } from './base.js';
import { ctx } from './state.js';
import { mutate } from './navigation.js';
import { SMOKE_CLASS, actSheet, closeSheets, fillSheet } from './visit.js';
import { strokePath } from './stair-schema.js';
import {
  drawStair,
  holdStairStroke,
  nameStair,
  openStairPart,
  renderStair,
  stDrawOn,
  stLevel,
  stairBox,
  stairDismissed,
  stairDrawing,
  stairLevelFilled,
  stairNaming,
  stairOpen,
  stairSketchKept,
  stairStroke,
} from './stair.js';
import { copySurface, goStairLevel, removeStairLevel, removeStairWall } from './stair-surfaces.js';

// Feuille « Enfumage R+1 » (tablette debout) : même feuille du bas que les surfaces.
function openStairSmoke() {
  const lv = stLevel(ctx().r);
  fillSheet(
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
      ).join(''),
  );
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
// courante, leurs actions et supports, et les marches de la volée affichée si elle est vide. Pas
// l'enfumage ni la note.
function copyStairLevel(r, from, to) {
  const s = r.stair;
  to.landings = from.landings.map((y) => ({ ...y }));
  to.walls = from.walls.map((y) => ({ ...y }));
  to.openings = (from.openings || []).map((y) => ({ ...y }));
  to.guard = from.guard;
  to.rail = from.rail;
  to.guardAction = from.guardAction;
  to.railAction = from.railAction;
  const a = C.stairFlight(s, from),
    b = C.stairFlight(s, to),
    moves = [
      ['floorP_', from, to],
      ['ceilingP_', from, to],
      ...from.walls.map((_, i) => ['wall' + String.fromCharCode(65 + i) + '_', from, to]),
    ];
  if (a && b && b.holder.steps === null && a.holder.steps !== null) {
    b.holder.steps = a.holder.steps;
    moves.push(['floorS_', a.holder, b.holder], ['ceilingS_', a.holder, b.holder]);
  }
  // 0.77.0 : les actions et les supports suivent les mesures.
  for (const [part, x, y] of moves)
    if (r.surfaces[part + x.lid])
      r.surfaces[part + y.lid] = copySurface(r.surfaces[part + x.lid], true);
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
export function setupStair() {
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
    openStairPart(stairOpen === d.dataset.stAcc ? '' : d.dataset.stAcc);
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
        nameStair(false);
      }
    });
  });
  stairBox.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !stairBox.contains(b)) return;
    const d = b.dataset;
    if (d.stGo) {
      goStairLevel(d.stGo);
      stairBox.querySelector('.st-card')?.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    if (d.stDir) return mutate(() => (r0().stair.dir = d.stDir === 'down' ? 'down' : 'up'));
    if (d.stSmoke !== undefined) return setStairSmoke(+d.stSmoke);
    if (d.stSmokeOpen !== undefined) return openStairSmoke();
    if (d.stRename !== undefined) {
      nameStair(true);
      renderStair(r0());
      return;
    }
    if (d.stCopy)
      return mutate(() => {
        const r = r0(),
          from = r.stair.levels.find((y) => y.lid === d.stCopy);
        if (from) copyStairLevel(r, from, stLevel(r));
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
        openStairPart(
          d.stAdd === 'wall' ? 'walls' : d.stAdd === 'opening' ? 'openings' : 'landing',
        );
      });
    if (d.stDel)
      return mutate(() => {
        const r = r0(),
          lv = stLevel(r),
          list = d.stDel === 'opening' ? lv.openings : lv.landings,
          i = +d.i;
        if (d.stDel === 'wall') return removeStairWall(r, lv, i);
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
      if (
        stairLevelFilled(r.stair, lv) &&
        !confirmInline(b, 'Supprimer ' + lv.name + ' et ses mesures ?')
      )
        return;
      return mutate(() => removeStairLevel(lv));
    }
    if (d.stDraw !== undefined) {
      drawStair(!stairDrawing);
      if (stairDrawing) openStairPart('schema');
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
    nameStair(false);
    setTimeout(() => ctx().r?.shape === 'stair' && renderStair(ctx().r), 0);
  });
  stairBox.addEventListener('keydown', (e) => {
    if (stairNaming && e.key === 'Enter') e.target.blur();
  });
  // Dessin au doigt sur le schéma (traits simples, gardés en coordonnées du schéma).
  stairBox.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#mw-stair-sketch') || !stDrawOn(ctx().r)) return;
    e.preventDefault();
    holdStairStroke({ pts: stairPoint(e), id: e.pointerId });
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
    holdStairStroke(null);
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
