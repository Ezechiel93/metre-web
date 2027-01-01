/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Prix minimum d'un chantier (0.83.0, AvG 01/01) : « Mes coûts », une liste de lignes qu'on
// ajoute, renomme ou supprime, et la carte en bas du Bureau (lignes utilisées sur le chantier,
// jauge de marge, prix HT à atteindre).
// Le calcul est dans core.js (prixMinimum). Jamais dans le rapport PDF ni les CSV.

import { C, esc, q, refreshIcons, root, trashBtn } from './base.js';
import { couts, ctx, keepCouts, withDatesKept } from './state.js';
import { mutate } from './navigation.js';
import { joursText } from './moyens.js';
import { padClose } from './visit.js';
import { lowerFirst } from './bureau.js';

const coutsDialog = document.createElement('dialog');
let coutsFromCard = false; // ouvert depuis la carte : le dossier suit aussitôt
// Ligne en cours de modification : { id, nom, prix, compte, where } ; where = 'couts' (ma liste)
// ou 'chantier' (achat de ce chantier). id null = nouvelle ligne.
let coutsEdit = null;
const euros = (cents) =>
  (cents / 100).toLocaleString('fr-FR', {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }) + ' €';
const frNum = (n) => String(n).replace('.', ',');
const TOP_MARGE = C.MAX_MARGE; // bout de la jauge
const compteText = (k) => C.COMPTES.find(([x]) => x === k)[1];
const ligneText = (l) =>
  l.compte === 'majoration'
    ? '+ ' + frNum(l.prix) + ' % sur la journée'
    : euros(Math.round(l.prix * 100)) + ' ' + compteText(l.compte);

// ── Carte du Bureau ───────────────────────────────────────────────────────────────────────
function prixResultHtml(x) {
  if (x.vente === null) {
    const ask = (where, attr, label) => {
      const list = x.manque.filter((m) => m.ou === where).map((m) => esc(m.text));
      return list.length
        ? '<span class="prix-ask"><span>' +
            list.join(', ') +
            '</span>' +
            (label
              ? '<button type="button" class="cursor-interaction" ' +
                attr +
                '>' +
                label +
                '</button>'
              : '') +
            '</span>'
        : '';
    };
    return (
      '<b>Pour avoir le prix, il manque :</b>' +
      ask('moyens', 'data-moyens-open', 'Moyens à prévoir') +
      ask('couts', 'data-couts-open="card"', 'Mes coûts') +
      ask('chantier')
    );
  }
  return (
    '<span>À vendre au minimum</span><strong>' +
    euros(x.vente) +
    ' HT</strong><small>' +
    euros(x.cout) +
    ' de coût + <b>' +
    euros(x.vente - x.cout) +
    '</b> de marge</small>'
  );
}
function prixLineHtml(l) {
  const detail =
      l.prix === null
        ? 'prix à remplir'
        : l.seul
          ? 'seulement ce chantier'
          : l.compte === 'jour' && l.n
            ? joursText(l.n) + ' × ' + euros(Math.round(l.prix * 100))
            : ligneText(l),
    step =
      '<div class="prix-step" role="group" aria-label="' +
      esc(l.nom) +
      '"><button type="button" class="cursor-interaction" data-prix-step="' +
      l.id +
      '" data-dir="-1" aria-label="Moins">−</button><output>' +
      (l.n ? frNum(l.n) : '–') +
      '</output><button type="button" class="cursor-interaction" data-prix-step="' +
      l.id +
      '" data-dir="1" aria-label="Plus">+</button></div>',
    middle = l.seul
      ? '<button type="button" class="link-action cursor-interaction" data-prix-edit="' +
        l.id +
        '" aria-label="Modifier ' +
        esc(l.nom) +
        '">Modifier</button>'
      : l.compte === 'chantier'
        ? trashBtn('data-prix-remove="' + l.id + '" aria-label="Retirer ' + esc(l.nom) + '"')
        : step;
  return prixRowHtml(esc(l.nom), detail, middle, l.total);
}
const prixRowHtml = (title, detail, middle, cents) =>
  '<div class="prix-line"><span><b>' +
  title +
  '</b><small>' +
  detail +
  '</small></span>' +
  middle +
  '<strong' +
  (cents === null ? ' class="is-empty"' : '') +
  '>' +
  (cents === null ? '?' : euros(cents)) +
  '</strong></div>';
function prixCardHtml(p) {
  const x = C.prixMinimum(p, couts),
    now = C.prixMinimum(p, couts, true),
    changed = now.cout !== null && now.cout !== x.cout,
    noted = C.lignesNotees(p, couts).length,
    people =
      (x.personnes ? x.personnes + ' pers.' : '? pers.') +
      ' × ' +
      (x.jours ? joursText(x.jours) : '? jour') +
      ' × ' +
      (x.journee ? frNum(x.journee) : '?') +
      ' h × ' +
      (x.heure === null ? '? €' : euros(Math.round(x.heure * 100))),
    fill = Math.min(x.marge, TOP_MARGE) / TOP_MARGE,
    extra = (l) => l.compte === 'majoration';
  return (
    '<div class="prix-head"><h4>Prix minimum du chantier</h4><button type="button" class="cursor-interaction" data-couts-open="card">Mes coûts</button></div>' +
    (changed
      ? '<div class="prix-changed"><span>Vos coûts ont changé depuis ce dossier.</span><button type="button" class="cursor-interaction" data-prix-update>Mettre à jour</button></div>'
      : '') +
    '<div>' +
    prixRowHtml(
      'Main-d’œuvre',
      people,
      '<button type="button" class="link-action cursor-interaction" data-moyens-open aria-label="Modifier les personnes et les jours">Modifier</button>',
      x.mainOeuvre,
    ) +
    (C.equipes(p, couts).length > 1
      ? '<button type="button" class="link-action prix-teams cursor-interaction" data-prix-teams>Comparer les équipes</button>'
      : '') +
    // Les majorations suivent la main-d'œuvre, puis les lignes dans l'ordre d'ajout.
    [...x.lignes.filter(extra), ...x.lignes.filter((l) => !extra(l))].map(prixLineHtml).join('') +
    '<button type="button" class="prix-add cursor-interaction" data-prix-add>+ Ajouter une ligne' +
    (noted ? ' <small>' + noted + ' notée' + (noted > 1 ? 's' : '') + ' en visite</small>' : '') +
    '</button><div class="prix-line is-total"><b>Coût du chantier</b><i></i><strong>' +
    (x.cout === null ? '?' : euros(x.cout)) +
    '</strong></div></div><div class="prix-marge-head"><b id="mw-marge-label">Marge sur le prix de vente</b><span class="unit-input"><input type="number" min="0" max="' +
    C.MAX_MARGE +
    '" step="any" inputmode="numeric" data-prix-marge aria-label="Marge sur le prix de vente (%)" value="' +
    x.marge +
    '"><span class="unit" aria-hidden="true">%</span></span></div><div class="prix-gauge"><button type="button" class="cursor-interaction" data-prix-step="marge" data-dir="-1" aria-label="1 % de moins"' +
    (x.marge ? '' : ' disabled') +
    '>−</button><span><input type="range" min="0" max="' +
    TOP_MARGE +
    '" step="5" data-prix-range aria-labelledby="mw-marge-label" style="--fill:' +
    fill +
    '" value="' +
    x.marge +
    '"><span class="prix-marks" aria-hidden="true"><i>0 %</i><i>25 %</i><i>50 %</i><i>75 %</i><i>95 %</i></span></span><button type="button" class="cursor-interaction" data-prix-step="marge" data-dir="1" aria-label="1 % de plus">+</button></div><div class="prix-result' +
    (x.vente === null ? ' is-todo' : '') +
    '" role="status">' +
    prixResultHtml(x) +
    '</div><p class="prix-note">Pour vous seulement : n’apparaît ni dans le rapport PDF ni dans les CSV.</p>'
  );
}
export const prixHtml = (p) =>
  '<section class="room-card prix-card" id="mw-prix" aria-label="Prix minimum du chantier">' +
  prixCardHtml(p) +
  '</section>';
function refreshPrix() {
  const { p } = ctx(),
    card = q('#mw-prix');
  if (!p || !card) return;
  card.innerHTML = prixCardHtml(p);
  refreshIcons();
}
// Enregistre un choix du dossier, avec une copie des coûts utilisés.
function changePrix(change, focus) {
  const { p } = ctx();
  if (!p) return false;
  const x = C.prixOf(p);
  change(x);
  const ok = mutate(() => (p.prix = C.prixFige(x, couts)), refreshPrix);
  if (ok && focus) {
    const next = q('#mw-prix ' + focus) || q('#mw-prix [data-prix-add]');
    (next.disabled ? next.parentElement.querySelector('[data-dir="1"]') : next).focus({
      preventScroll: true,
    });
  }
  return ok;
}
const dropLigne = (id) => (x) => (x.lignes = x.lignes.filter((l) => l.id !== id));
function stepPrix(key, dir) {
  const focus = '[data-prix-step="' + key + '"][data-dir="' + dir + '"]';
  if (key === 'marge')
    return changePrix((x) => (x.marge = Math.max(0, Math.min(C.MAX_MARGE, x.marge + dir))), focus);
  const shown = C.prixMinimum(ctx().p, couts).lignes.find((l) => l.id === key);
  if (!shown) return;
  const days = shown.compte === 'jour' || shown.compte === 'majoration',
    n = days ? C.stepMoyens('jours', shown.n, dir) : Math.min((shown.n || 0) + dir, 999);
  // Sous le minimum, la ligne se retire du chantier (elle reste dans « Mes coûts »).
  changePrix(n > 0 ? (x) => (x.lignes.find((l) => l.id === key).n = n) : dropLigne(key), focus);
}
// Pendant qu'on glisse ou qu'on tape : le prix suit, rien n'est encore enregistré.
function previewMarge(value, from) {
  const { p } = ctx(),
    marge = C.cleanPrix({ marge: Math.min(Number(value) || 0, C.MAX_MARGE) }).marge,
    x = C.prixMinimum({ ...p, prix: { ...C.prixOf(p), marge } }, couts),
    range = q('#mw-prix [data-prix-range]'),
    field = q('#mw-prix [data-prix-marge]');
  range.style.setProperty('--fill', Math.min(marge, TOP_MARGE) / TOP_MARGE);
  if (from === range) field.value = marge;
  else range.value = marge;
  if (x.vente !== null) q('#mw-prix .prix-result').innerHTML = prixResultHtml(x);
}

// ── Fenêtre : « Mes coûts », modifier une ligne, ajouter au chantier ──────────────────────
const coutsTitle = (text) => '<h3 id="mw-couts-title" tabindex="-1" autofocus>' + text + '</h3>';
const euroField = (attr, value, label, unit = '€') =>
  '<span class="unit-input"><input type="number" min="0" step="any" inputmode="decimal" ' +
  attr +
  ' aria-label="' +
  esc(label) +
  '" value="' +
  (value ?? '') +
  '"><span class="unit" aria-hidden="true">' +
  unit +
  '</span></span>';
function coutsListHtml() {
  const row = (id, nom, value) =>
    '<button type="button" class="couts-row cursor-interaction" data-cout-edit="' +
    id +
    '"><b>' +
    esc(nom) +
    '</b><span' +
    (value ? '' : ' class="is-empty"') +
    '>' +
    (value || 'à remplir') +
    '</span><i class="chev" aria-hidden="true"></i></button>';
  const rows = (list) =>
    list.map((l) => row(l.id, l.nom, l.prix === null ? '' : ligneText(l))).join('');
  return (
    coutsTitle('Mes coûts') +
    '<p class="prix-note">Touchez une ligne pour la modifier. Enregistrés sur cet appareil, repris dans tous vos dossiers.</p><p class="couts-part">Main-d’œuvre</p>' +
    row(
      'heure',
      'Technicien',
      couts.heure === null ? '' : euros(Math.round(couts.heure * 100)) + ' par heure',
    ) +
    row(
      'journee',
      'Journée de travail',
      couts.journee ? frNum(couts.journee) + ' h par technicien' : '',
    ) +
    rows(couts.lignes.filter((l) => l.compte === 'majoration')) +
    '<p class="couts-part">Mes lignes</p>' +
    rows(couts.lignes.filter((l) => l.compte !== 'majoration')) +
    '<button type="button" class="prix-add cursor-interaction" data-cout-new>+ Ajouter une ligne</button><p class="prix-note">Pour vous seulement : n’apparaît ni dans le rapport PDF ni dans les CSV.</p><div class="delete-actions"><button type="button" class="primary cursor-interaction" data-couts-close>✓ OK</button></div>'
  );
}
function coutsEditHtml() {
  const l = coutsEdit,
    fixed = l.id === 'heure' || l.id === 'journee',
    unit = l.id === 'journee' ? 'h' : l.compte === 'majoration' ? '%' : '€';
  return (
    coutsTitle(fixed ? esc(l.nom) : l.id ? 'Modifier la ligne' : 'Nouvelle ligne') +
    (fixed
      ? ''
      : '<label class="couts-field">Nom<input type="text" maxlength="60" data-ligne-nom autocomplete="off" enterkeyhint="done" value="' +
        esc(l.nom) +
        '"></label>') +
    '<div class="couts-field"><span>' +
    (l.id === 'journee'
      ? 'Heures par jour'
      : l.id === 'heure'
        ? 'Coût d’une heure'
        : l.compte === 'majoration'
          ? 'Majoration'
          : 'Prix') +
    '</span>' +
    euroField('data-ligne-prix', l.prix, l.nom || 'Prix', unit) +
    '</div>' +
    (fixed || l.where === 'chantier'
      ? ''
      : '<div class="couts-field"><span>Compté</span><div class="fold-chips" role="group" aria-label="Façon de compter">' +
        C.COMPTES.map(
          ([k, text]) =>
            '<button type="button" class="cursor-interaction" data-ligne-compte="' +
            k +
            '" aria-pressed="' +
            (l.compte === k) +
            '">' +
            text +
            '</button>',
        ).join('') +
        '</div></div>') +
    '<div class="couts-foot">' +
    (fixed || !l.id
      ? '<button type="button" class="cursor-interaction" data-ligne-cancel>Annuler</button>'
      : '<button type="button" class="danger-text cursor-interaction" data-ligne-delete>' +
        (l.sure ? 'Confirmer la suppression' : 'Supprimer la ligne') +
        '</button>') +
    '<button type="button" class="primary cursor-interaction" data-ligne-ok>✓ OK</button></div>'
  );
}
function prixAddHtml() {
  const { p } = ctx(),
    used = C.prixOf(p).lignes,
    noted = C.lignesNotees(p, couts),
    free = couts.lignes.filter((l) => !noted.includes(l) && !used.some((u) => u.id === l.id)),
    buy = C.conservatoiresPrevues(C.appelOf(p)).filter((x) =>
      ['Bâchage', 'Fermeture provisoire', 'Étaiement'].includes(x),
    ),
    chips = (list, cls = '') =>
      '<div class="fold-chips' +
      cls +
      '">' +
      list
        .map(
          (l) =>
            '<button type="button" class="cursor-interaction" data-prix-pick="' +
            l.id +
            '">' +
            esc(l.nom) +
            '</button>',
        )
        .join('') +
      '</div>';
  return (
    coutsTitle('Ajouter au chantier') +
    (noted.length ? '<p class="couts-part">Noté en visite</p>' + chips(noted, ' is-noted') : '') +
    (free.length ? '<p class="couts-part">Mes lignes</p>' + chips(free) : '') +
    '<p class="couts-part">Seulement pour ce chantier (achat, imprévu…)</p>' +
    (buy.length
      ? '<p class="prix-note">Noté à l’appel : ' +
        esc(buy.map(lowerFirst).join(', ')) +
        '. Pensez au matériel à acheter.</p>'
      : '') +
    '<div class="couts-once"><input type="text" maxlength="60" data-once-nom aria-label="Nom de l’achat" placeholder="Ex. bâches, panneaux" autocomplete="off" enterkeyhint="done">' +
    euroField('data-once-prix', null, 'Montant') +
    '<button type="button" class="cursor-interaction" data-once-add>+ Ajouter</button></div><div class="delete-actions"><button type="button" class="primary cursor-interaction" data-couts-close>✓ OK</button></div>'
  );
}
// 0.83.0 (AvG) : le même travail fait par d'autres équipes, avec le prix de chacune.
function equipesHtml() {
  const list = C.equipes(ctx().p, couts),
    mine = list.find((e) => e.choix),
    work = mine.personnes * mine.jours,
    same = list.every((e) => e.cout === mine.cout),
    days = (n) => frNum(n) + (n >= 2 ? ' journées' : ' journée');
  return (
    coutsTitle('Comparer les équipes') +
    '<p class="prix-note">Même travail : ' +
    days(work) +
    ' de technicien. Touchez une équipe pour la choisir.</p>' +
    list
      .map(
        (e) =>
          '<button type="button" class="prix-team cursor-interaction' +
          (e.moinsCher ? ' is-best' : '') +
          '" data-team="' +
          e.personnes +
          '" data-days="' +
          e.jours +
          '" aria-pressed="' +
          e.choix +
          '"><span><b>' +
          e.personnes +
          ' technicien' +
          (e.personnes > 1 ? 's' : '') +
          ' · ' +
          joursText(e.jours) +
          '</b>' +
          (e.choix ? '<i>votre choix</i>' : '') +
          (e.moinsCher ? '<i class="is-best">le moins cher</i>' : '') +
          '</span><strong>' +
          euros(e.vente) +
          ' HT</strong><small>' +
          [
            ...e.auJour.map((l) => esc(l.nom) + ' : ' + joursText(l.n)),
            ...(e.enPlus > 0
              ? [days(e.enPlus) + ' payée' + (e.enPlus >= 2 ? 's' : '') + ' en plus']
              : []),
          ].join(' · ') +
          '</small><small>coût ' +
          euros(e.cout) +
          '</small></button>',
      )
      .join('') +
    '<p class="prix-note">' +
    (same ? 'Même prix partout : rien ne se paie au jour sur ce chantier. ' : '') +
    'Métré compte seulement l’argent. À vous de voir si l’équipe tient dans le logement, et si le travail va aussi vite à plusieurs.</p><div class="delete-actions"><button type="button" class="primary cursor-interaction" data-couts-close>✓ OK</button></div>'
  );
}
function showCouts(html) {
  padClose();
  coutsDialog.innerHTML = html;
  refreshIcons();
  if (!coutsDialog.open) coutsDialog.showModal();
  else {
    coutsDialog.scrollTop = 0;
    coutsDialog.querySelector('#mw-couts-title').focus();
  }
}
export function openCouts(fromCard) {
  coutsFromCard = fromCard;
  coutsEdit = null;
  showCouts(coutsListHtml());
}
function editLigne(line) {
  coutsEdit = { where: 'couts', ...line };
  showCouts(coutsEditHtml());
}
function changeCouts(change) {
  const next = C.cleanCouts(couts);
  change(next);
  const { p } = ctx(),
    follow = coutsFromCard && p?.prix;
  // Seuls les coûts changent : la date du dossier ouvert ne bouge pas (sauf s'il les reprend).
  return withDatesKept(!follow, () =>
    mutate(() => {
      keepCouts(C.cleanCouts(next));
      if (follow) p.prix = C.prixFige(p.prix, couts, true);
    }, refreshPrix),
  );
}
// La fenêtre garde ce qui est tapé quand on change la façon de compter.
function readLigne() {
  const nom = coutsDialog.querySelector('[data-ligne-nom]'),
    prix = coutsDialog.querySelector('[data-ligne-prix]').value;
  if (nom) coutsEdit.nom = nom.value.trim();
  coutsEdit.prix = prix === '' ? null : Number(prix);
}
function closeLigne() {
  const { where } = coutsEdit;
  coutsEdit = null;
  if (where === 'chantier') coutsDialog.close();
  else showCouts(coutsListHtml());
}
function saveLigne() {
  readLigne();
  const { id, nom, prix, compte, where } = coutsEdit,
    fixed = id === 'heure' || id === 'journee';
  if (!fixed && !nom) return coutsDialog.querySelector('[data-ligne-nom]').focus();
  const line = { nom, prix, compte },
    put = (list) => {
      const old = list.find((l) => l.id === id);
      if (old) Object.assign(old, line);
      else list.push({ id: C.uid(), ...line });
    };
  const ok =
    where === 'chantier'
      ? changePrix((x) => put(x.lignes))
      : changeCouts((c) => (fixed ? (c[id] = prix) : put(c.lignes)));
  if (ok) closeLigne();
}
function deleteLigne() {
  const { id, where } = coutsEdit;
  if (!coutsEdit.sure) {
    readLigne();
    coutsEdit.sure = true;
    return showCouts(coutsEditHtml());
  }
  const ok =
    where === 'chantier'
      ? changePrix(dropLigne(id))
      : changeCouts((c) => (c.lignes = c.lignes.filter((l) => l.id !== id)));
  if (ok) closeLigne();
}
function addOnce() {
  const nom = coutsDialog.querySelector('[data-once-nom]'),
    prix = coutsDialog.querySelector('[data-once-prix]');
  if (!nom.value.trim() && prix.value === '') return true;
  const line = {
    id: C.uid(),
    nom: nom.value.trim() || 'Achat',
    prix: prix.value === '' ? null : Number(prix.value),
    compte: 'chantier',
    seul: true,
  };
  return changePrix((x) => x.lignes.push(line));
}
function coutsClick(e) {
  const at = (sel) => e.target.closest(sel),
    edit = at('[data-cout-edit]'),
    compte = at('[data-ligne-compte]'),
    pick = at('[data-prix-pick]'),
    team = at('[data-team]');
  if (at('[data-couts-close]')) {
    // Un achat tapé sans toucher « + Ajouter » n'est pas perdu.
    if (!coutsDialog.querySelector('[data-once-nom]') || addOnce()) coutsDialog.close();
  } else if (edit) {
    const id = edit.dataset.coutEdit,
      fixed = { heure: 'Technicien', journee: 'Journée de travail' }[id];
    editLigne(
      fixed
        ? { id, nom: fixed, prix: couts[id], compte: 'unite' }
        : couts.lignes.find((l) => l.id === id),
    );
  } else if (at('[data-cout-new]')) editLigne({ id: null, nom: '', prix: null, compte: 'unite' });
  else if (compte) {
    readLigne();
    coutsEdit.compte = compte.dataset.ligneCompte;
    showCouts(coutsEditHtml());
  } else if (at('[data-ligne-ok]')) saveLigne();
  else if (at('[data-ligne-cancel]')) closeLigne();
  else if (at('[data-ligne-delete]')) deleteLigne();
  else if (pick) {
    const line = couts.lignes.find((l) => l.id === pick.dataset.prixPick);
    if (changePrix((x) => x.lignes.push({ ...line }))) coutsDialog.close();
  } else if (team) {
    const { p } = ctx(),
      m = {
        ...C.moyensOf(p),
        personnes: Number(team.dataset.team),
        jours: Number(team.dataset.days),
      };
    if (mutate(() => (p.moyens = m))) coutsDialog.close();
  } else if (at('[data-once-add]')) {
    if (addOnce()) coutsDialog.close();
  }
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupPrix() {
  coutsDialog.id = 'mw-couts-dialog';
  coutsDialog.className = 'delete-dialog leave-dialog';
  coutsDialog.setAttribute('aria-labelledby', 'mw-couts-title');
  root.append(coutsDialog);
  coutsDialog.addEventListener('click', coutsClick);
  coutsDialog.addEventListener('close', padClose);
  coutsDialog.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.matches('input')) return;
    e.preventDefault();
    if (coutsEdit) saveLigne();
    else if (addOnce()) coutsDialog.close();
  });
  root.addEventListener('click', (e) => {
    const at = (sel) => e.target.closest(sel),
      step = at('[data-prix-step]'),
      edit = at('[data-prix-edit]'),
      remove = at('[data-prix-remove]');
    if (at('#mw-couts')) openCouts(false);
    else if (at('[data-couts-open]')) openCouts(true);
    else if (step) stepPrix(step.dataset.prixStep, Number(step.dataset.dir));
    else if (at('[data-prix-teams]')) {
      coutsEdit = null;
      showCouts(equipesHtml());
    } else if (at('[data-prix-add]')) {
      coutsEdit = null;
      showCouts(prixAddHtml());
    } else if (edit)
      editLigne({
        ...C.prixOf(ctx().p).lignes.find((l) => l.id === edit.dataset.prixEdit),
        where: 'chantier',
      });
    else if (remove) changePrix(dropLigne(remove.dataset.prixRemove), '[data-prix-add]');
    else if (at('[data-prix-update]')) {
      const { p } = ctx();
      mutate(() => (p.prix = C.prixFige(p.prix, couts, true)), refreshPrix);
    }
  });
  root.addEventListener('input', (e) => {
    if (e.target.matches('[data-prix-marge], [data-prix-range]'))
      previewMarge(e.target.value, e.target);
  });
  root.addEventListener('change', (e) => {
    const range = e.target.matches('[data-prix-range]');
    if (!range && !e.target.matches('[data-prix-marge]')) return;
    const value = Math.min(Number(e.target.value) || 0, C.MAX_MARGE);
    changePrix((x) => (x.marge = value), range ? '[data-prix-range]' : '');
  });
}
