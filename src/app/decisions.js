/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// À décider sur place (0.78.0, AvG 27/12) : assèchement (0.81.0), mesures conservatoires et
// manutention, reposés en
// fin de visite tant qu'elles sont vides ou « À vérifier », puis rappelées au Bureau.
// Rien d'obligatoire : on peut toujours partir sans répondre.

import { C, esc, q, root } from './base.js';
import { ASSECHEMENT } from './finitions.js';
import { ctx } from './state.js';
import { mutate } from './navigation.js';
import { leave } from './checks.js';
import { noteHas, togglePhrase } from './notes.js';
import { lowerFirst } from './bureau.js';
import { findRoomById } from './photos.js';
import { rpNotes } from './report.js';
import { goStep, setAppel } from './journey.js';

const decideDialog = document.createElement('dialog');
// Constat rapide « Prévoir manutention », ou la même phrase tapée à la main (sans le point).
const MANUTENTION_NOTE = /pr[ée]voir (?:une |de la |la )?manutention/i;
// Pièces dont les notes demandent déjà une manutention : elles comptent, quoi qu'on réponde.
export const manutentionRooms = (p) =>
  C.roomsIn(p).filter((r) => MANUTENTION_NOTE.test(rpNotes(r)));
export const manutentionOf = (p) =>
  manutentionRooms(p).length ? 'À prévoir' : C.appelOf(p).manutention;
// 0.81.0 (AvG 28/12) : assèchement demandé pour tout dossier (eau des pompiers comprise).
const dryRooms = (p) => C.roomsIn(p).filter((r) => noteHas(r.notes, ASSECHEMENT));
// Réponse d'une pièce : 'Oui', 'Non', 'À vérifier' ou ''.
export const dryOf = (r) => (noteHas(r.notes, ASSECHEMENT) ? 'Oui' : r.assechement || '');
export function setDry(r, value) {
  if ((value === 'Oui') !== noteHas(r.notes, ASSECHEMENT)) togglePhrase(r, ASSECHEMENT);
  if (C.ASSECHEMENT_PIECE.includes(value)) r.assechement = value;
  else delete r.assechement;
}
// Réponse du dossier : une pièce « À vérifier » garde la question ouverte ; toutes à « Non »
// valent « Pas nécessaire ».
function assechementOf(p) {
  const answers = C.roomsIn(p).map(dryOf);
  if (answers.includes('À vérifier')) return 'À vérifier';
  if (answers.includes('Oui')) return 'À prévoir';
  if (answers.length && answers.every((v) => v === 'Non')) return 'Pas nécessaire';
  return C.appelOf(p).assechement;
}
const undecided = (v) => !v || v === 'À vérifier';
// Questions sans réponse : [clé, libellé].
export function decisionsTodo(p) {
  return [
    ['assechement', 'assèchement', assechementOf(p)],
    ['conservatoires', 'mesures conservatoires', C.appelOf(p).conservatoires],
    ['manutention', 'manutention', manutentionOf(p)],
  ].filter(([, , v]) => undecided(v));
}
// Une pastille par pièce ; l'étage est ajouté quand deux pièces portent le même nom.
function dryRoomChips(p, dry) {
  const all = p.buildings.flatMap((b) => b.floors.flatMap((f) => f.rooms.map((r) => ({ f, r }))));
  return all
    .map(({ f, r }) => {
      const twin = all.some((x) => x.r !== r && x.r.name === r.name);
      return (
        '<button type="button" class="cursor-interaction" data-decide-dry="' +
        esc(r.id) +
        '" aria-pressed="' +
        dry.includes(r) +
        '">' +
        esc(
          (r.name || 'Pièce sans nom') +
            (twin && f.name ? ' · ' + f.name : '') +
            (dryOf(r) === 'À vérifier' ? ' ?' : ''),
        ) +
        '</button>'
      );
    })
    .join('');
}
function decideFieldsHtml(p, keys) {
  const a = C.appelOf(p),
    rooms = manutentionRooms(p),
    dry = dryRooms(p),
    chips = (key, values, on, locked) =>
      '<div class="fold-chips">' +
      values
        .map(
          (v) =>
            '<button type="button" class="cursor-interaction" data-decide-key="' +
            key +
            '" data-value="' +
            esc(v) +
            '" aria-pressed="' +
            on.includes(v) +
            '"' +
            (locked ? ' disabled' : '') +
            '>' +
            esc(v) +
            '</button>',
        )
        .join('') +
      '</div>';
  return keys
    .map((key) =>
      key === 'assechement'
        ? '<div role="group" aria-label="Assèchement"><b>Assèchement nécessaire ?</b><small>Touchez les pièces à assécher (une ou plusieurs).</small><div class="fold-chips">' +
          dryRoomChips(p, dry) +
          '</div>' +
          chips(key, C.ASSECHEMENT_AUCUN, [assechementOf(p)], dry.length > 0) +
          '</div>'
        : key === 'conservatoires'
          ? '<div role="group" aria-label="Mesures conservatoires"><b>Mesures conservatoires ?</b>' +
            chips(key, C.CONSERVATOIRES, C.conservatoiresOf(a)) +
            '</div>'
          : '<div role="group" aria-label="Manutention"><b>Manutention ?</b>' +
            (rooms.length
              ? '<small>Déjà notée dans : ' + esc(rooms.map((r) => r.name).join(', ')) + '</small>'
              : '') +
            chips(key, C.MANUTENTION, [manutentionOf(p)], rooms.length > 0) +
            '</div>',
    )
    .join('');
}
// Bloc de la fenêtre « Avant de quitter le chantier » : questions sans réponse, et la
// manutention déjà notée dans une pièce, pour la relire avant de partir.
export function decideBlockHtml(p) {
  const keys = decisionsTodo(p).map(([k]) => k);
  if (dryRooms(p).length) keys.unshift('assechement');
  if (manutentionRooms(p).length) keys.push('manutention');
  return keys.length
    ? '<fieldset class="leave-check leave-decide"><legend>À décider sur place</legend><div data-decide="' +
        keys.join(' ') +
        '">' +
        decideFieldsHtml(p, keys) +
        '</div></fieldset>'
    : '';
}
// Bureau : ce qui reste à vérifier avant le devis. Un toucher mène à la question.
export function pendingHtml(p) {
  const a = C.appelOf(p),
    cond = C.conditionsMissing(a),
    link = (attr, text) =>
      '<button type="button" class="link-action fix-link cursor-interaction" ' +
      attr +
      '>' +
      esc(text) +
      '</button>',
    out = decisionsTodo(p).map(([k, label]) => link('data-decide-open="' + k + '"', label));
  // Au-delà de deux, un seul lien : la ligne reste courte.
  if (cond.length > 2)
    out.push(link('data-pending="conditions"', 'conditions d’intervention (' + cond.length + ')'));
  else out.push(...cond.map((x) => link('data-pending="conditions"', lowerFirst(x))));
  if (C.tvaMissing(a)) out.push(link('data-pending="tva"', 'TVA'));
  return out.length
    ? '<p class="bureau-pending"><b>Encore à vérifier :</b> ' + out.join(' · ') + '</p>'
    : '';
}
function openDecide(key) {
  const { p } = ctx();
  if (!p) return;
  decideDialog.innerHTML =
    '<h3 id="mw-decide-title">Avant le devis</h3><div class="leave-decide" data-decide="' +
    key +
    '">' +
    decideFieldsHtml(p, [key]) +
    '</div><div class="delete-actions"><button type="button" class="primary cursor-interaction" data-decide-close>✓ OK</button></div>';
  decideDialog.showModal();
}
function decideClick(e) {
  if (e.target.closest('[data-decide-close]')) return decideDialog.close();
  const room = e.target.closest('[data-decide-dry]');
  if (room) {
    const rid = room.dataset.decideDry,
      box = room.closest('[data-decide]');
    mutate(() => {
      const { r } = findRoomById(rid);
      setDry(r, dryOf(r) === 'Oui' ? '' : 'Oui');
    });
    box.innerHTML = decideFieldsHtml(ctx().p, box.dataset.decide.split(' '));
    box
      .querySelector('[data-decide-dry="' + CSS.escape(rid) + '"]')
      ?.focus({ preventScroll: true });
    return;
  }
  const chip = e.target.closest('[data-decide-key]');
  if (!chip) return;
  const box = chip.closest('[data-decide]'),
    key = chip.dataset.decideKey,
    value = chip.dataset.value,
    a = C.appelOf(ctx().p);
  if (key === 'assechement') {
    // Réponse pour tout le dossier : elle remplace les réponses par pièce (sans « Oui » ici).
    const next = assechementOf(ctx().p) === value ? '' : value;
    mutate(() => {
      const p = ctx().p;
      for (const r of C.roomsIn(p)) delete r.assechement;
      p.appel = { ...C.appelOf(p), assechement: next };
    });
  } else
    setAppel(
      key,
      key === 'conservatoires' ? C.toggleConservatoire(a, value) : a[key] === value ? '' : value,
    );
  box.innerHTML = decideFieldsHtml(ctx().p, box.dataset.decide.split(' '));
  box
    .querySelector('[data-decide-key="' + key + '"][data-value="' + CSS.escape(value) + '"]')
    ?.focus({ preventScroll: true });
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupDecisions() {
  decideDialog.id = 'mw-decide-dialog';
  decideDialog.className = 'delete-dialog leave-dialog';
  decideDialog.setAttribute('aria-labelledby', 'mw-decide-title');
  root.append(decideDialog);
  for (const d of [leave, decideDialog]) d.addEventListener('click', decideClick);
  root.addEventListener('click', (e) => {
    const open = e.target.closest('[data-decide-open]'),
      pending = e.target.closest('[data-pending]');
    if (open) openDecide(open.dataset.decideOpen);
    else if (pending) {
      goStep('appel');
      q(pending.dataset.pending === 'tva' ? '#mw-habitation' : '#mw-conditions').scrollIntoView({
        block: 'center',
      });
    }
  });
}
