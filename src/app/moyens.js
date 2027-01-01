/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Moyens à prévoir (0.73.0, AvG 26/12) : personnes, jours, matériel, pour préparer le devis.
// Saisis en fin de visite (« Avant de quitter le chantier »), rappelés et corrigés au Bureau.
// Estimation interne : jamais dans le rapport PDF ni les CSV. Rien d'obligatoire.

import { C, esc, root } from './base.js';
import { ctx } from './state.js';
import { mutate } from './navigation.js';
import { leave } from './checks.js';
import { lowerFirst } from './bureau.js';

const moyensDialog = document.createElement('dialog');
export const joursText = (n) => String(n).replace('.', ',') + (n >= 2 ? ' jours' : ' jour');
// Résumé court de la ligne repliée : « 2 pers. · 3 jours · 2 matériels ».
function moyensShort(m) {
  const n = m.materiel.length;
  return [
    m.personnes && m.personnes + ' pers.',
    m.jours && joursText(m.jours),
    n && n + ' matériel' + (n > 1 ? 's' : ''),
  ]
    .filter(Boolean)
    .join(' · ');
}
// Texte complet, pour la ligne « À prévoir au devis » du Bureau.
export function moyensText(m) {
  return [
    m.personnes && m.personnes + ' personne' + (m.personnes > 1 ? 's' : ''),
    m.jours && joursText(m.jours),
    ...m.materiel.map(lowerFirst),
  ]
    .filter(Boolean)
    .join(', ');
}
function moyensFieldsHtml(m) {
  const stepper = (key, label, value) =>
    '<div class="moyens-field"><span class="fold-label">' +
    label +
    '</span><div class="moyens-step" role="group" aria-label="' +
    label +
    '"><button type="button" class="cursor-interaction" data-moyens-step="' +
    key +
    '" data-dir="-1" aria-label="Moins"' +
    (value ? '' : ' disabled') +
    '>−</button><output' +
    (value ? '' : ' class="is-empty"') +
    '>' +
    (value ? String(value).replace('.', ',') : '–') +
    '</output><button type="button" class="cursor-interaction" data-moyens-step="' +
    key +
    '" data-dir="1" aria-label="Plus">+</button></div></div>';
  // Le matériel ajouté à la main suit la liste ; le retoucher l'enlève.
  const list = [...C.MATERIELS, ...m.materiel.filter((x) => !C.MATERIELS.includes(x))];
  return (
    '<div class="moyens-two">' +
    stepper('personnes', 'Personnes', m.personnes) +
    stepper('jours', 'Jours', m.jours) +
    '</div><span class="fold-label">Matériel</span><div class="fold-chips">' +
    list
      .map(
        (x) =>
          '<button type="button" class="cursor-interaction" data-moyens-mat="' +
          esc(x) +
          '" aria-pressed="' +
          m.materiel.includes(x) +
          '">' +
          esc(x) +
          '</button>',
      )
      .join('') +
    '</div><div class="fold-line"><input type="text" data-moyens-other maxlength="60" placeholder="Autre matériel" aria-label="Autre matériel" autocomplete="off" enterkeyhint="done"><button type="button" class="cursor-interaction" data-moyens-add>+ Ajouter</button></div><p class="moyens-note">Pour vous seulement : n’apparaît pas dans le rapport PDF.</p>'
  );
}
const moyensValueHtml = (m) =>
  C.moyensEmpty(m) ? 'facultatif' : '<b>' + esc(moyensShort(m)) + '</b>';
// Ligne repliée de la fenêtre « Avant de quitter le chantier ».
export function moyensFoldHtml(p) {
  const m = C.moyensOf(p);
  return (
    '<details class="fold moyens-fold"><summary class="cursor-interaction"><span class="fold-t">Moyens à prévoir</span><span class="fold-v" data-moyens-value>' +
    moyensValueHtml(m) +
    '</span></summary><div class="fold-body" data-moyens>' +
    moyensFieldsHtml(m) +
    '</div></details>'
  );
}
export function openMoyens() {
  const { p } = ctx();
  if (!p) return;
  moyensDialog.innerHTML =
    '<h3 id="mw-moyens-title">Moyens à prévoir</h3><div class="fold-body" data-moyens>' +
    moyensFieldsHtml(C.moyensOf(p)) +
    '</div><div class="delete-actions"><button type="button" class="primary cursor-interaction" data-moyens-close>✓ OK</button></div>';
  moyensDialog.showModal();
}
// Enregistre puis redessine les champs sur place, sans perdre le bouton en cours.
// Un matériel en cours de frappe reste dans sa case.
function changeMoyens(box, change, focus, typed = box.querySelector('[data-moyens-other]').value) {
  const p = ctx().p,
    m = C.moyensOf(p);
  change(m);
  if (!mutate(() => (p.moyens = m))) return;
  const now = C.moyensOf(ctx().p);
  box.innerHTML = moyensFieldsHtml(now);
  box.querySelector('[data-moyens-other]').value = typed;
  const value = box.closest('dialog').querySelector('[data-moyens-value]');
  if (value) value.innerHTML = moyensValueHtml(now);
  const next = box.querySelector(focus);
  (next?.disabled ? next.parentElement.querySelector('[data-dir="1"]') : next)?.focus({
    preventScroll: true,
  });
}
function addMoyensOther(box) {
  const value = box.querySelector('[data-moyens-other]').value;
  if (!value.trim()) return;
  changeMoyens(
    box,
    (m) => (m.materiel = C.addMateriel(m.materiel, value)),
    '[data-moyens-other]',
    '',
  );
}
function moyensClick(e) {
  if (e.target.closest('[data-moyens-close], [data-leave-go], [data-leave-stay]')) {
    // Un matériel tapé sans toucher « + Ajouter » n'est pas perdu.
    addMoyensOther(e.currentTarget.querySelector('[data-moyens]'));
    return moyensDialog.close();
  }
  const box = e.target.closest('[data-moyens]');
  if (!box) return;
  const step = e.target.closest('[data-moyens-step]'),
    mat = e.target.closest('[data-moyens-mat]');
  if (step) {
    const key = step.dataset.moyensStep,
      dir = Number(step.dataset.dir);
    changeMoyens(
      box,
      (m) => (m[key] = C.stepMoyens(key, m[key], dir)),
      '[data-moyens-step="' + key + '"][data-dir="' + dir + '"]',
    );
  } else if (mat) {
    const name = mat.dataset.moyensMat;
    changeMoyens(
      box,
      (m) =>
        (m.materiel = m.materiel.includes(name)
          ? m.materiel.filter((x) => x !== name)
          : C.addMateriel(m.materiel, name)),
      '[data-moyens-mat="' + CSS.escape(name) + '"]',
    );
  } else if (e.target.closest('[data-moyens-add]')) addMoyensOther(box);
}
function moyensKey(e) {
  if (e.key !== 'Enter' || !e.target.matches('[data-moyens-other]')) return;
  e.preventDefault();
  addMoyensOther(e.target.closest('[data-moyens]'));
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupMoyens() {
  moyensDialog.id = 'mw-moyens-dialog';
  moyensDialog.className = 'delete-dialog leave-dialog';
  moyensDialog.setAttribute('aria-labelledby', 'mw-moyens-title');
  root.append(moyensDialog);
  for (const d of [leave, moyensDialog]) {
    d.addEventListener('click', moyensClick);
    d.addEventListener('keydown', moyensKey);
  }
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-moyens-open]')) openMoyens();
  });
}
