/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Formulaire d'une porte ou d'une fenêtre : saisie, contrôle, enregistrement.

import { C, fmt, message, q } from './base.js';
import { ctx, editOpeningId, editingOpening, ownDraft } from './state.js';
import { mutate } from './navigation.js';
import { openingSlope } from './heights.js';
import { openingFormIssues, showStepAlert } from './checks.js';
import { openingText, previewOpening, rememberOpening, resetOpening } from './room.js';
import { renderOpeningPlan } from './visit-tools.js';
import { omSelect, omSelected } from './opening-move.js';

// Reprend une ouverture enregistrée dans le formulaire (« Modifier »).
export function editOpening(id) {
  const o = ctx().r.openings.find((x) => x.id === id);
  editOpeningId(o.id);
  // 0.63.0 : « Modifier » montre aussi l'ouverture sur le plan (cadre jaune, flèches).
  if (omSelected !== o.id) omSelect(o.id);
  ownDraft(ctx().r.id);
  q('#mw-opening-type').value = o.type;
  q('#mw-opening-wall').value = o.wall;
  ['width', 'height', 'bottom', 'qty'].forEach((k) => (q('#mw-opening-' + k).value = o[k]));
  q('#mw-opening-offset').value = o.offset ?? '';
  q('#mw-opening-submit').textContent = 'Enregistrer';
  q('#mw-opening-form').hidden = false;
  openingText();
  q('#mw-opening-error').textContent = '';
  previewOpening();
  rememberOpening();
  q('#mw-opening-width').focus();
}
// Appelée par setupEvents (events.js), une fois Métré déverrouillé.
export function setupOpeningForm() {
  q('#mw-opening-wall').addEventListener('change', () =>
    mutate(
      () => rememberOpening(),
      () => {
        previewOpening();
        renderOpeningPlan();
      },
    ),
  );
  q('#mw-opening-type').addEventListener('change', () =>
    mutate(
      () => rememberOpening(),
      () => {
        openingText();
        previewOpening();
      },
    ),
  );
  ['width', 'height', 'bottom', 'qty', 'offset'].forEach((k) =>
    q('#mw-opening-' + k).addEventListener('input', () =>
      mutate(
        () => rememberOpening(),
        () => previewOpening(),
      ),
    ),
  );
  q('#mw-opening-cancel').addEventListener('click', () => mutate(() => resetOpening(true)));
  q('#mw-opening-form').addEventListener('submit', (e) => {
    e.preventDefault();
    message('');
    const errors = openingFormIssues();
    if (errors.length) {
      showStepAlert(errors);
      return;
    }
    const { r } = ctx();
    if (!editingOpening && r.openings.length >= 200) {
      q('#mw-opening-error').textContent = 'Cette pièce contient déjà 200 ouvertures.';
      return;
    }
    const o = {
      id: editingOpening || C.uid(),
      wall: q('#mw-opening-wall').value,
      type: q('#mw-opening-type').value,
    };
    ['width', 'height', 'bottom', 'qty'].forEach((k) => (o[k] = +q('#mw-opening-' + k).value));
    if (
      ![o.width, o.height, o.bottom, o.qty].every((v) => Number.isFinite(v) && v <= 100000) ||
      o.width <= 0 ||
      o.height <= 0 ||
      o.bottom < 0 ||
      !Number.isInteger(o.qty) ||
      o.qty <= 0
    ) {
      q('#mw-opening-error').textContent =
        'Saisir des dimensions positives, un bas ≥ 0 et une quantité entière.';
      return;
    }
    if (openingSlope())
      o.offset =
        q('#mw-opening-offset').value.trim() === '' ? NaN : Number(q('#mw-opening-offset').value);
    // Ouverture déjà déplacée sur le plan : modifier ses mesures ne la remet pas au milieu.
    else {
      const old = r.openings.find((x) => x.id === o.id);
      if (old && old.wall === o.wall && Number.isFinite(old.offset)) {
        o.offset = old.offset;
        if (old.auto) o.auto = true;
      }
    }
    // Valeurs saisies en cm (ex. 60 pour 0,60 m) : converties si c'est la seule façon de tenir.
    const g0 = C.geometry(r);
    const cm = g0.error ? null : C.openingInCm(r, o, g0.lengths[o.wall.charCodeAt(4) - 65]);
    if (cm) {
      Object.assign(o, cm.opening);
      for (const k of cm.keys) {
        const n = q('#mw-opening-' + k);
        if (n) n.value = String(o[k]);
      }
      message(
        'Valeurs lues en centimètres et converties en mètres : ' +
          cm.keys
            .map(
              (k) =>
                ({
                  width: 'largeur',
                  height: 'hauteur',
                  bottom: 'depuis le sol',
                  offset: 'distance',
                })[k] +
                ' ' +
                fmt(o[k]) +
                ' m',
            )
            .join(', ') +
          '.',
      );
    }
    const candidate = C.copy(r);
    const at = candidate.openings.findIndex((x) => x.id === o.id);
    if (at < 0) candidate.openings.push(o);
    else candidate.openings[at] = o;
    const m = C.measure(candidate);
    if (!m.valid) {
      q('#mw-opening-error').textContent =
        m.error || [m.warning, ...m.issues].filter(Boolean).join(' ');
      // Une hauteur de revêtement fausse se corrige dans Surfaces : le lien y mène directement
      // (l'ouverture en cours reste en brouillon).
      const row = !m.error && m.rows?.find((x) => x.zones.some((z) => z.heightProblem));
      const index = row ? row.zones.findIndex((z) => z.heightProblem) : -1;
      rememberOpening();
      showStepAlert([
        row
          ? {
              step: 'surfaces',
              message: q('#mw-opening-error').textContent,
              surface: row.key,
              index: row.zones.length > 1 ? Math.min(index, row.zones.length - 2) : index,
              zoneField: 'height',
            }
          : {
              step: 'openings',
              message: q('#mw-opening-error').textContent,
              field: '#mw-opening-width',
            },
      ]);
      return;
    }
    mutate(() => {
      r.openings = candidate.openings;
      resetOpening(true);
    });
  });
}
