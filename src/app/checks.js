/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Contrôles, pièce suivante, dialogue « Avant de quitter le chantier ».

import { C, esc, message, q, qa, refreshIcons, root } from './base.js';
import { ctx, openEditor, sealed } from './state.js';
import { navigate, setTab } from './navigation.js';
import { openCeiling, openHeights, openingSlope } from './heights.js';
import { departDone, departItems } from './diagnostics.js';
import { moyensFoldHtml } from './moyens.js';
import { decideBlockHtml, decisionsTodo } from './decisions.js';
import { SMOKE_CIBLE, fixAttrs, smokeMissing } from './visit.js';
import { rememberOpening, renderSurfaces } from './room.js';
import { renderOpeningPlan } from './visit-tools.js';
import { lowerFirst, roomState } from './bureau.js';
import { hhmm, needsBackup } from './backup.js';
import { goStep } from './journey.js';

const validationDialog = document.createElement('dialog');
let validationFocus = null;
// Ouvre l'onglet et l'éditeur qui portent le problème, renvoie le champ à compléter.
export function revealIssue(first) {
  if (first.step) setTab(first.step);
  qa('[aria-invalid="true"]').forEach((n) => n.removeAttribute('aria-invalid'));
  if (first.surface) {
    openEditor(first.surface);
    renderSurfaces(ctx().r, C.measure(ctx().r));
  }
  if (first.panel || first.field === '#mw-ceiling-add') {
    openCeiling(ctx().r, first.panel);
    if (first.panel) first.field = '#mw-pan-width';
  }
  if (first.wall) openHeights(ctx().r, first.wall);
  const target =
    first.field ||
    (first.surface
      ? '[data-zone-field="' + first.zoneField + '"][data-zone-index="' + first.index + '"]'
      : null);
  let el = target ? q(target) : q('#mw-tab-' + first.step);
  if (!el) el = q('#mw-zone-wall');
  if (el?.closest('details')) el.closest('details').open = true;
  return el;
}
export function showStepAlert(errors) {
  const first = errors[0];
  validationFocus = revealIssue(first);
  for (const error of errors) {
    if (error.field) q(error.field)?.setAttribute('aria-invalid', 'true');
  }
  if (validationFocus?.matches('input')) validationFocus.setAttribute('aria-invalid', 'true');
  q('#mw-validation-list').innerHTML = errors
    .map((e) => '<li>' + esc(e.message) + '</li>')
    .join('');
  if (!validationDialog.open) validationDialog.showModal();
  q('#mw-validation-close').focus();
}
export function openingFormIssues() {
  const errors = [];
  for (const [key, label] of [
    ['width', 'Largeur de l’ouverture'],
    ['height', 'Hauteur de l’ouverture'],
    ['bottom', 'Hauteur depuis le sol (0 si au sol)'],
    ['qty', 'Quantité'],
  ]) {
    const n = q('#mw-opening-' + key),
      v = Number(n.value);
    if (
      !n.value.trim() ||
      !Number.isFinite(v) ||
      v > 100000 ||
      (key === 'bottom' ? v < 0 : v <= 0) ||
      (key === 'qty' && !Number.isInteger(v))
    )
      errors.push({
        step: 'openings',
        field: '#mw-opening-' + key,
        message: label + ' : renseignez une valeur valide.',
      });
  }
  if (openingSlope() && !q('#mw-opening-offset').value.trim())
    errors.push({
      step: 'openings',
      field: '#mw-opening-offset',
      message: 'Renseignez la distance depuis le début H1 du mur.',
    });
  return errors;
}
export function requestTab(value) {
  rememberOpening();
  message('');
  setTab(value);
  renderOpeningPlan();
  const main = q('main');
  if (main && value !== 'summary') main.scrollTop = 0;
  return true;
}
// Bas de page : pièce suivante de l'étage, ou fin de visite vers le Bureau.
export function nextRoomOf() {
  const { f, r } = ctx();
  if (!f || !r) return null;
  const i = f.rooms.findIndex((x) => x.id === r.id);
  return f.rooms[i + 1] || null;
}
export function renderNextRoom() {
  const next = nextRoomOf();
  q('#mw-next-room').textContent = next ? next.name + ' →' : 'Terminer la visite → Bureau';
  q('#mw-add-next-room').hidden = !!next;
}
// ── 0.20.0 (AvG) : « Avant de quitter le chantier » ─────────────────────────────────────
// En fin de visite : ce qui manque, pièce par pièce, en liens qui mènent au champ, les pièces
// sans photo, et la sauvegarde au même endroit. Rien n'est bloquant.
export const leave = document.createElement('dialog');
function leaveRows(p) {
  const rows = [];
  for (const b of p.buildings)
    for (const f of b.floors)
      for (const r of f.rooms) {
        const st = roomState(r),
          asks = [];
        if (!st.complete) asks.push([st.reason, null]);
        else {
          for (const l of C.devisRoomLines(p, b, f, r))
            if (/^À /.test(l.categorie) && l.cible?.manque === 'revetement')
              asks.push([l.libelle + ' : revêtement ?', l.cible]);
            // 0.47.0 (audit du PDF) : « Déposer une partie » sans portion saisie.
            else if (l.categorie === 'À déposer' && l.quantite === 0)
              asks.push([l.libelle + ' : surface à déposer ?', l.cible]);
          // Contour qui ne se referme pas : simple information (angles rarement droits).
          const warn = r.shape === 'free' || r.shape === 'l' ? C.measure(r).warning : '';
          if (warn && /referm/i.test(warn)) asks.push([contourNote(warn), null]);
          // 0.80.0 : plafond et murs qui ne vont pas ensemble (pente oubliée d'un côté).
          const roof = C.ceilingWarning(r);
          if (roof) asks.push([roof + ' ?', null]);
        }
        if (smokeMissing(p, r)) asks.push(['enfumage ?', SMOKE_CIBLE]);
        rows.push({ b, f, r, asks, photos: (r.photos || []).length });
      }
  return rows;
}
// « Les longueurs ne referment pas le contour (écart de 0,2 m)… » → « contour : écart 20 cm ».
function contourNote(warn) {
  const m = /([\d,]+)\s*(cm|m)\b/.exec(warn);
  if (!m) return 'contour à vérifier';
  const cm = m[2] === 'm' ? Math.round(Number(m[1].replace(',', '.')) * 100) : Number(m[1]);
  return 'contour : écart de ' + cm + ' cm ?';
}
export function openLeave() {
  const { p } = ctx();
  if (!p) return;
  const rows = leaveRows(p),
    backup = needsBackup(p);
  const tva = C.tvaMissing(C.appelOf(p)),
    cond = C.conditionsMissing(C.appelOf(p));
  if (
    !tva &&
    !cond.length &&
    !decisionsTodo(p).length &&
    !backup &&
    departDone(p) &&
    // 0.73.0 : sans moyens notés, la fenêtre s'ouvre quand même pour les proposer.
    !C.moyensEmpty(C.moyensOf(p)) &&
    rows.every((x) => !x.asks.length && x.photos)
  )
    return goStep('bureau');
  const several = p.buildings.length > 1 || p.buildings.some((b) => b.floors.length > 1);
  leave.innerHTML =
    '<h3 id="mw-leave-title">Avant de quitter le chantier</h3><p class="muted">Ce qui manque encore, pièce par pièce. Touchez un lien pour y aller.</p><ul class="leave-list">' +
    rows
      .map(
        (x) =>
          '<li class="' +
          (x.asks.length ? 'is-todo' : 'is-ok') +
          '"><span class="leave-room"><span class="dot" aria-hidden="true"></span>' +
          esc(x.r.name) +
          (several && x.f.name ? ' <small>' + esc(x.f.name) + '</small>' : '') +
          '</span><span class="leave-asks">' +
          [
            ...x.asks.map(
              ([text, cible]) =>
                '<button type="button" class="link-action fix-link cursor-interaction"' +
                fixAttrs(x.b, x.f, x.r, cible) +
                '>' +
                esc(text) +
                '</button>',
            ),
            x.photos
              ? '<span class="muted">' + x.photos + ' photo' + (x.photos > 1 ? 's' : '') + '</span>'
              : '<button type="button" class="link-action fix-link cursor-interaction"' +
                fixAttrs(x.b, x.f, x.r, null) +
                '>aucune photo</button>',
            x.asks.length ? '' : '<span class="leave-ok">complet</span>',
          ]
            .filter(Boolean)
            .join(' · ') +
          '</span></li>',
      )
      .join('') +
    '</ul>' +
    decideBlockHtml(p) +
    '<fieldset class="leave-check"><legend>Avant de partir</legend>' +
    departItems(p)
      .map(
        ([k, label]) =>
          '<label class="check cursor-interaction"><input type="checkbox" data-depart="' +
          k +
          '"' +
          (p.depart?.[k] ? ' checked' : '') +
          '>' +
          esc(label) +
          '</label>',
      )
      .join('') +
    '</fieldset>' +
    moyensFoldHtml(p) +
    // 0.37.0 (AvG, lot D) : jamais bloquant, juste un rappel qui mène à l'appel client.
    (tva
      ? '<p class="leave-tva"><button type="button" data-leave-tva class="link-action fix-link cursor-interaction">TVA : logement d’habitation ?</button></p>'
      : '') +
    (cond.length
      ? '<p class="leave-tva"><button type="button" data-leave-tva class="link-action fix-link cursor-interaction">Conditions d’intervention : ' +
        esc(cond.map(lowerFirst).join(', ')) +
        ' ?</button></p>'
      : '') +
    // 0.61.0 (AvG) : pied collé en bas de la fenêtre, toujours visible : gros bouton de
    // sauvegarde (un toucher), puis l'encadré vert « Dossier sauvegardé à… » une fois fait.
    '<div class="leave-foot">' +
    (backup ? leaveSaveHtml(p) : '') +
    '<div class="leave-actions"><button type="button" data-leave-stay class="cursor-interaction">Rester sur la visite</button><button type="button" data-leave-go class="' +
    (backup ? '' : 'primary ') +
    'cursor-interaction">' +
    (rows.some((x) => x.asks.length) ? 'Bureau quand même' : 'Aller au Bureau') +
    ' →</button></div></div>';
  refreshIcons();
  leave.showModal();
}

const dossierPhotos = (p) => C.roomsIn(p).reduce((n, r) => n + (r.photos || []).length, 0);
function leaveSaveHtml(p) {
  const n = dossierPhotos(p);
  return (
    '<button type="button" data-export-dossier class="leave-save cursor-interaction"><i data-lucide="save" aria-hidden="true"></i><span>Sauvegarder le dossier maintenant<small>Un seul fichier' +
    (sealed ? ' protégé' : '') +
    (n ? ', avec ' + (n > 1 ? 'les ' + n + ' photos' : 'la photo') : '') +
    '</small></span></button>'
  );
}
export function showLeaveSaved(p, photos) {
  const btn = leave.querySelector('.leave-save');
  if (!btn) return;
  const done = document.createElement('div');
  done.className = 'leave-saved';
  done.setAttribute('role', 'status');
  done.innerHTML =
    '<span class="leave-saved-ic" aria-hidden="true">✓</span><span>Dossier sauvegardé à ' +
    esc(hhmm(new Date())) +
    '<small>' +
    (photos ? 'avec ' + photos + ' photo' + (photos > 1 ? 's' : '') + ' · ' : '') +
    (sealed ? 'fichier protégé (.metre)' : 'fichier .zip') +
    '</small></span>';
  btn.replaceWith(done);
  leave.querySelector('[data-leave-go]')?.classList.add('primary');
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupChecks() {
  validationDialog.id = 'mw-validation-dialog';
  validationDialog.className = 'delete-dialog';
  validationDialog.setAttribute('aria-labelledby', 'mw-validation-title');
  validationDialog.setAttribute('aria-describedby', 'mw-validation-list');
  validationDialog.innerHTML =
    '<h3 id="mw-validation-title">Des champs restent à compléter</h3><ul id="mw-validation-list"></ul><div class="delete-actions"><button id="mw-validation-close" class="primary" type="button">Compléter les champs</button></div>';
  root.appendChild(validationDialog);
  q('#mw-validation-close').addEventListener('click', () => validationDialog.close());
  validationDialog.addEventListener('close', () => {
    validationFocus?.focus();
    validationFocus?.scrollIntoView({ block: 'center' });
  });
  root.addEventListener('input', (e) => e.target.removeAttribute('aria-invalid'));
  q('#mw-next-room').addEventListener('click', () => {
    const next = nextRoomOf(),
      { b, f } = ctx();
    if (next) {
      navigate(b.id, f.id, next.id);
      const main = q('main');
      if (main) main.scrollTop = 0;
      requestTab('geometry');
    } else openLeave();
  });
  leave.id = 'mw-leave-dialog';
  leave.className = 'delete-dialog leave-dialog';
  leave.setAttribute('aria-labelledby', 'mw-leave-title');
  root.append(leave);
  document.addEventListener(
    'click',
    (e) => {
      if (leave.open && e.target.closest('#mw-leave-dialog [data-fix]')) leave.close();
    },
    true,
  );
  leave.addEventListener('click', (e) => {
    if (e.target.closest('[data-leave-go]')) {
      leave.close();
      goStep('bureau');
    } else if (e.target.closest('[data-leave-tva]')) {
      leave.close();
      goStep('appel');
    } else if (e.target.closest('[data-leave-stay]')) leave.close();
  });
}
