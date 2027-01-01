/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Raccourcis et petits outils utilisés par tous les écrans.

const C = MetreCore,
  U = MetreUX,
  T = MetreTransfer,
  root = document.getElementById('metre-workbench'),
  q = (s) => root.querySelector(s),
  qa = (s) => [...root.querySelectorAll(s)];
// Doit rester égale à « version » de package.json (vérifié par tests/desktop.test.cjs).
export const APP_VERSION = '0.83.3';
export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const fmt = (n) =>
  n === null || n === 'À confirmer'
    ? 'À confirmer'
    : Number.isFinite(n)
      ? n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : '—';
export const area = (n) => (n === null ? 'À confirmer' : fmt(n) + ' <small>m²</small>');
// 0.68.0 : supprimer = toujours la même corbeille rouge (`attrs` : data-…, aria-label).
export const trashBtn = (attrs) =>
  '<button type="button" class="icon-action trash-action cursor-interaction" ' +
  attrs +
  '><i data-lucide="trash-2" aria-hidden="true"></i></button>';
export function refreshIcons() {
  if (typeof lucide !== 'undefined')
    lucide.createIcons({ attrs: { width: 16, height: 16, 'stroke-width': 1.7 } });
}
// 0.28.1 (AvG) : rappel non bloquant quand des photos sortent de Métré sans chiffrement.
export const CLEAR_PHOTOS_NOTE =
  ' Ces photos ne sont plus chiffrées : envoyez-les par un canal pro et supprimez le fichier après l’envoi.';
export function message(text, error = false) {
  const el = q('#mw-message');
  el.textContent = text;
  el.style.color = error ? 'var(--danger)' : 'var(--sub)';
  // 0.67.0 : sur la tablette debout, une confirmation passe en bulle quelques secondes
  // (11-tablette-debout.css) ; une erreur reste à sa place, sous les onglets.
  el.classList.remove('is-note');
  void el.offsetWidth;
  el.classList.toggle('is-note', !error && !!text);
}

export { C, T, U, q, qa, root };
