/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Supports et revêtements appliqués à plusieurs surfaces à la fois.

import { esc, message, q, root } from './base.js';
import { addChoices, bulkWalls, ctx, keepInHistory } from './state.js';
import { mutate } from './navigation.js';
import { renderBulk } from './visit-tools.js';
import { viewMeasure } from './stair-surfaces.js';

const bulkDialog = document.createElement('dialog');
let pendingBulk = null;
keepInHistory(
  () => null,
  () => (pendingBulk = null),
);
function commitBulk(changes) {
  if (
    mutate(() => {
      changes.forEach((change) => (change.zone[change.field] = change.value));
    })
  )
    message(changes.length + ' champ(s) mis à jour.');
}

// Appelée par setupEvents (events.js), une fois Métré déverrouillé.
export function setupBulk() {
  bulkDialog.id = 'mw-bulk-dialog';
  bulkDialog.className = 'delete-dialog';
  bulkDialog.setAttribute('aria-labelledby', 'mw-bulk-title');
  bulkDialog.innerHTML =
    '<h3 id="mw-bulk-title">Remplacer les valeurs existantes ?</h3><p>Vérifiez les changements avant de les appliquer.</p><ul id="mw-bulk-preview" style="max-height:280px;overflow:auto"></ul><div class="delete-actions"><button id="mw-bulk-cancel" type="button">Annuler</button><button id="mw-bulk-confirm" type="button" class="primary">Confirmer les remplacements</button></div>';
  root.appendChild(bulkDialog);
  q('#mw-bulk-cancel').addEventListener('click', () => {
    pendingBulk = null;
    bulkDialog.close();
  });
  bulkDialog.addEventListener('cancel', () => (pendingBulk = null));
  q('#mw-bulk-confirm').addEventListener('click', () => {
    const changes = pendingBulk;
    pendingBulk = null;
    bulkDialog.close();
    if (changes) commitBulk(changes);
  });
  q('#mw-bulk-mode').addEventListener('change', () => renderBulk(viewMeasure(ctx().r)));
  q('#mw-bulk-apply').addEventListener('click', () => {
    const { r } = ctx(),
      m = viewMeasure(r),
      mode = q('#mw-bulk-mode').value,
      replace = q('#mw-bulk-policy').value === 'replace';
    const values = {
      support: q('#mw-bulk-support').value.trim(),
      finish: q('#mw-bulk-finish').value.trim(),
    };
    if (!values.support && !values.finish) {
      message('Saisissez un support ou un revêtement à appliquer.', true);
      return;
    }
    const keys =
      mode === 'all'
        ? m.rows.filter((s) => s.wall).map((s) => s.key)
        : mode === 'selected'
          ? [...bulkWalls]
          : mode === 'ceiling'
            ? m.rows.filter((s) => s.key.startsWith('ceiling')).map((s) => s.key)
            : m.rows.filter((s) => s.key.startsWith('floor')).map((s) => s.key);
    const changes = [];
    keys.forEach((key) =>
      r.surfaces[key]?.zones.forEach((zone, index) =>
        Object.entries(values).forEach(([field, value]) => {
          if (value && value !== zone[field] && (replace || !zone[field].trim()))
            changes.push({
              zone,
              field,
              value,
              previous: zone[field],
              label: (m.rows.find((s) => s.key === key)?.label || key) + ' · zone ' + (index + 1),
            });
        }),
      ),
    );
    if (!changes.length) {
      message(
        'Aucun changement : les champs sont déjà renseignés. Choisissez « Remplacer les valeurs existantes » si nécessaire.',
      );
      return;
    }
    if (changes.some((change) => change.previous.trim())) {
      pendingBulk = changes;
      q('#mw-bulk-preview').innerHTML = changes
        .map(
          (c) =>
            '<li>' +
            esc(c.label) +
            ' — ' +
            (c.field === 'support' ? 'Support' : 'Revêtement') +
            ' : ' +
            esc(c.previous || 'Non renseigné') +
            ' → ' +
            esc(c.value) +
            '</li>',
        )
        .join('');
      bulkDialog.showModal();
      q('#mw-bulk-cancel').focus();
    } else commitBulk(changes);
  });
  q('#mw-add-choices').addEventListener('click', () => {
    if (
      !mutate(() => {
        const s = q('#mw-bulk-support').value.trim(),
          f = q('#mw-bulk-finish').value.trim();
        addChoices(s, f);
      })
    )
      return;
    message('Libellés ajoutés aux choix.');
  });
}
