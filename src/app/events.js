/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Commandes générales : clics, puis mise en place des champs, des ouvertures et du menu.

import { C, q, qa, root } from './base.js';
import { closeEditor, ctx, editingOpening, tab, zoneWall } from './state.js';
import { mutate, navigate, tabsNow } from './navigation.js';
import { requestTab } from './checks.js';
import { renderPlan } from './plans.js';
import { openOpening, resetOpening } from './room.js';
import { renderOpeningPlan } from './visit-tools.js';
import { download } from './exports.js';
import { changeShape, createPlace } from './create.js';
import { setupFields } from './fields.js';
import { setupBulk } from './bulk.js';
import { editOpening, setupOpeningForm } from './opening-form.js';
import { setupFileMenu } from './file-menu.js';
import { requestDeletion } from './deletion.js';

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupEvents() {
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    if (btn.closest('.file-dropdown')) btn.closest('details').open = false;
    const d = btn.dataset;
    if (d.delete) {
      requestDeletion(d.delete);
      return;
    }
    if (d.createProject) {
      q('#mw-new').click();
      return;
    }
    if (d.newOpening) {
      openOpening(d.newOpening);
      return;
    }
    if (d.tab) {
      requestTab(d.tab);
      return;
    }
    if (d.lOrientation !== undefined) {
      mutate(() => (ctx().r.lOrientation = +d.lOrientation));
      return;
    }
    if (d.shape) {
      changeShape(btn, d);
      return;
    }
    if (d.export) {
      download(d.export);
      return;
    }
    if (d.action) {
      if (d.action === 'select-room') {
        navigate(d.bid, d.fid, d.rid);
        return;
      }
      if (d.action === 'select-building') {
        navigate(d.bid, null, null);
        return;
      }
      if (d.action === 'select-floor') {
        navigate(d.bid, d.fid, null);
        return;
      }
      createPlace(d);
      return;
    }
    if (d.zonePick !== undefined) {
      mutate(() => {
        const z = ctx().r.surfaces[zoneWall]?.zones[+d.zonePick];
        if (z) z.finish = d.value;
      });
      return;
    }
    if (d.removeZone !== undefined) {
      mutate(() => C.removeBand(ctx().r, zoneWall, +d.removeZone));
      return;
    }
    if (d.openingRemove) {
      mutate(() => {
        const r = ctx().r;
        r.openings = r.openings.filter((o) => o.id !== d.openingRemove);
        if (editingOpening === d.openingRemove) resetOpening(true);
      });
      return;
    }
    if (d.openingEdit) editOpening(d.openingEdit);
  });
  setupFields();
  setupBulk();
  q('#mw-deduct').addEventListener('change', (e) =>
    mutate(() => (ctx().r.deduct = e.target.checked)),
  );
  setupOpeningForm();
  setupFileMenu();
  q('#mw-building-select').addEventListener('change', (e) => navigate(e.target.value, null, null));
  q('#mw-floor-select').addEventListener('change', (e) =>
    navigate(ctx().b.id, e.target.value, null),
  );
  q('#mw-editor-close').addEventListener('click', () => {
    closeEditor();
    q('#mw-zones-panel').hidden = true;
  });
  qa('[data-tab]').forEach((n) =>
    n.addEventListener('keydown', (e) => {
      const TABS = tabsNow(),
        i = TABS.indexOf(tab);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        if (requestTab(next)) q('#mw-tab-' + next).focus();
      }
    }),
  );
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => {
      if (ctx().r) {
        renderPlan(ctx().r, C.measure(ctx().r));
        renderOpeningPlan();
      }
    });
    observer.observe(q('#mw-plan').parentElement);
  }
}
