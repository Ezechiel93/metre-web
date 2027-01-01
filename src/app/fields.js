/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Champs de la pièce : formes, mesures, noms, bandes de revêtement.

import { C, U, message, q, qa, root } from './base.js';
import { chooseZone, ctx, tickWall, zoneWall } from './state.js';
import { ensureRoom, mutate } from './navigation.js';
import { refreshMeasurements, renderSurfaces } from './room.js';
import { renderBulk } from './visit-tools.js';
import { viewMeasure } from './stair-surfaces.js';

// Appelée par setupEvents (events.js), une fois Métré déverrouillé.
export function setupFields() {
  root.addEventListener('change', (e) => {
    const n = e.target,
      d = n.dataset;
    if (d.surfaceTreat) {
      mutate(() => ctx().r.surfaces[d.surfaceTreat].zones.forEach((z) => (z.treat = n.checked)));
      return;
    }
    if (d.bulkWall) {
      tickWall(d.bulkWall, n.checked);
      renderBulk(viewMeasure(ctx().r));
      return;
    }
    if (d.zoneField) {
      mutate(() => {
        const z = ctx().r.surfaces[zoneWall].zones[+d.zoneIndex];
        z[d.zoneField] =
          d.zoneField === 'treat'
            ? n.checked
            : d.zoneField === 'height'
              ? C.draftNumber(n.value)
              : n.value.trim();
      });
      return;
    }
  });
  q('#mw-quad-toggle').addEventListener('change', (e) =>
    mutate(() => {
      const r = ctx().r;
      r.quadByWalls = e.target.checked;
      delete r.measureConfirmation;
      if (r.quadByWalls && !r.quadWalls) {
        const w = r.shape === 'square' ? r.l : r.w;
        r.quadWalls = [r.l, w, r.l, w];
      }
    }),
  );
  qa('[data-quad-wall]').forEach((n) =>
    n.addEventListener('input', () =>
      mutate(() => {
        const r = ctx().r;
        delete r.measureConfirmation;
        r.quadWalls[+n.dataset.quadWall] = C.draftNumber(n.value);
        ensureRoom(r);
      }, refreshMeasurements),
    ),
  );
  qa('[data-l-wall]').forEach((n) =>
    n.addEventListener('input', (e) =>
      mutate(() => {
        const r = ctx().r;
        delete r.measureConfirmation;
        r.lWalls[+n.dataset.lWall] = C.draftNumber(n.value);
        const g = C.geometry({ ...r, h: 1 });
        if (!g.error && !g.warning) {
          r.l = g.l;
          r.w = g.w;
          r.cx = r.lWalls[2];
          r.cy = r.lWalls[3];
        }
        ensureRoom(r);
      }, refreshMeasurements),
    ),
  );
  ['l', 'w', 'h'].forEach((k) =>
    q('#mw-' + k).addEventListener('input', (e) =>
      mutate(() => {
        delete ctx().r.measureConfirmation;
        ctx().r[k] = C.draftNumber(e.target.value);
        ensureRoom(ctx().r);
      }, refreshMeasurements),
    ),
  );
  [
    ['#mw-room-name', 'r'],
    ['#mw-building-name', 'b'],
    ['#mw-floor-name', 'f'],
    ['#mw-project-name', 'p'],
  ].forEach(([sel, key]) =>
    q(sel).addEventListener('change', (e) => {
      const name = e.target.value.trim();
      // Bâtiment et étage peuvent rester sans nom ; la pièce et le relevé en gardent un.
      if (!name && key !== 'b' && key !== 'f') {
        message('Le nom ne peut pas être vide.', true);
        return;
      }
      mutate(() => (ctx()[key].name = name));
    }),
  );
  q('#mw-room-type').addEventListener('change', (e) =>
    mutate(() => (ctx().r.type = e.target.value.trim())),
  );
  q('#mw-zone-wall').addEventListener('change', (e) => {
    chooseZone(e.target.value);
    renderSurfaces(ctx().r, C.measure(ctx().r));
  });
  q('#mw-zone-add').addEventListener('click', () =>
    mutate(() => {
      C.addBand(ctx().r, zoneWall);
      if (ctx().p.uxDefaults === U.policy) {
        const zones = ctx().r.surfaces[zoneWall].zones;
        const z = zones[zones.length - 1];
        z.support = '';
        z.finish = '';
        z.treat = false;
      }
    }),
  );
}
