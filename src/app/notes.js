/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Notes, constats, éléments et mobilier.

import { C, area, esc, fmt, message, q, qa, refreshIcons, root, trashBtn } from './base.js';
import { ASSECHEMENT } from './finitions.js';
import { ctx, projects } from './state.js';
import { mutate } from './navigation.js';
import { SMOKE_CLASS, compactTop, smokeMissing, smokeShown } from './visit.js';
import { ITEM_LABELS, LISTS, UNIT_NAMES } from './supports.js';

// 0.71.0 (lot 5) : sur la tablette, l'onglet Notes tient en lignes qui s'ouvrent. Une ligne de
// constats et une ligne d'élément ouvertes au plus ; rien n'est enregistré dans le dossier.
const notesOpen = { constat: '', item: '', suggest: '' };
// Déplie une partie des Notes (constat, item ou suggest).
export function openNote(kind, key) {
  notesOpen[kind] = key;
}
const foldRow = (kind, key, title, value, body, attrs = '') =>
  '<details class="fold" data-fold="' +
  kind +
  '" data-fold-key="' +
  esc(key) +
  '"' +
  attrs +
  (notesOpen[kind] === key ? ' open' : '') +
  '><summary class="cursor-interaction"><span class="fold-t">' +
  title +
  '</span><span class="fold-v">' +
  value +
  '</span></summary><div class="fold-body">' +
  body +
  '</div></details>';
function syncFolds() {
  q('#mw-pane-notes')
    .querySelectorAll('[data-fold]')
    .forEach((d) => (d.open = notesOpen[d.dataset.fold] === d.dataset.foldKey));
}
// Ce qui se lit sur la ligne fermée : « 2 unités · Déposer », ou « à compléter ».
function itemValue(x) {
  const n =
      x.qty === null
        ? '<span class="is-todo">à compléter</span>'
        : x.unit === 'u'
          ? String(x.qty).replace('.', ',') + (x.qty > 1 ? ' unités' : ' unité')
          : fmt(x.qty) + ' ' + x.unit,
    act = C.elementAction(x.action);
  return (
    n + (act ? ' · <b' + (act === 'Déposer' ? ' class="is-remove"' : '') + '>' + act + '</b>' : '')
  );
}
const itemTitle = (x) => esc(x.label.trim() || 'Sans nom');
// Élément ou quantité, la même ligne : l'action est facultative (« Aucune »).
function itemFold(x, list) {
  const act = C.elementAction(x.action),
    choice = (attr, on, label, cls = '') =>
      '<button type="button" ' +
      attr +
      ' aria-pressed="' +
      on +
      '" class="cursor-interaction' +
      cls +
      '">' +
      label +
      '</button>';
  return foldRow(
    'item',
    x.id,
    itemTitle(x),
    itemValue(x),
    '<div class="fold-line"><input data-item-field="label" list="' +
      LISTS[list].labels +
      '" maxlength="200" placeholder="Nom (radiateur, gaine…)" aria-label="Nom" value="' +
      esc(x.label) +
      '"><span class="unit-input"><input data-item-field="qty" type="number" min="0" max="100000" step="0.01" inputmode="decimal" aria-label="Quantité" placeholder="—" value="' +
      (x.qty === null ? '' : x.qty) +
      '"><span class="unit" aria-hidden="true">' +
      esc(x.unit) +
      '</span></span></div><span class="fold-label">Compté en</span><div class="fold-chips" role="group" aria-label="Unité">' +
      C.UNITS.map((u) => choice('data-item-unit="' + u + '"', u === x.unit, UNIT_NAMES[u])).join(
        '',
      ) +
      '</div><span class="fold-label">Action prévue</span><div class="fold-chips" role="group" aria-label="Action prévue">' +
      ['', ...C.ELEMENT_ACTIONS]
        .map((a) =>
          choice(
            'data-item-set-action="' + a + '"',
            a === act,
            a || 'Aucune',
            a === 'Déposer' ? ' is-remove' : '',
          ),
        )
        .join('') +
      '</div><div class="fold-line"><input data-item-field="note" maxlength="4000" placeholder="Précision (repère, matériau…)" aria-label="Précision" value="' +
      esc(x.note) +
      '">' +
      trashBtn('data-item-delete="' + esc(x.id) + '" aria-label="Supprimer cette ligne"') +
      '</div>',
    ' data-item="' + esc(x.id) + '" data-list="' + list + '"',
  );
}
function itemRow(x, list = 'items') {
  const extra =
    list === 'elements'
      ? '<button type="button" data-item-action class="item-act cursor-interaction' +
        (x.action ? ' is-set' + (x.action === 'Déposer' ? ' is-remove' : '') : '') +
        '" aria-label="Action prévue : ' +
        esc(C.elementAction(x.action) || 'à choisir') +
        '">' +
        esc(C.elementAction(x.action) || 'Action ?') +
        '</button>'
      : list === 'meubles'
        ? '<button type="button" data-item-kind class="item-act is-set cursor-interaction" aria-label="Type de meuble : ' +
          esc(x.kind) +
          '">' +
          esc(x.kind) +
          '</button>'
        : '';
  return (
    '<div class="item-row' +
    (extra ? ' has-act' : '') +
    '" data-item="' +
    esc(x.id) +
    '" data-list="' +
    list +
    '"><input data-item-field="label" list="' +
    LISTS[list].labels +
    '" maxlength="200" placeholder="Libellé" aria-label="Libellé ' +
    (list === 'items' ? 'de la quantité' : list === 'elements' ? 'de l’élément' : 'du meuble') +
    '" value="' +
    esc(x.label) +
    '"><span class="unit-input"><input data-item-field="qty" type="number" min="0" max="100000" step="0.01" inputmode="decimal" aria-label="Quantité" placeholder="—" value="' +
    (x.qty === null ? '' : x.qty) +
    '"><span class="unit" aria-hidden="true">' +
    esc(x.unit) +
    '</span></span><div class="item-units" role="group" aria-label="Unité">' +
    C.UNITS.map(
      (u) =>
        '<button type="button" data-item-unit="' +
        u +
        '" aria-pressed="' +
        (u === x.unit) +
        '" class="cursor-interaction">' +
        UNIT_NAMES[u] +
        '</button>',
    ).join('') +
    '</div>' +
    extra +
    '<input data-item-field="note" maxlength="4000" placeholder="Précision (repère, matériau…)" aria-label="Précision" value="' +
    esc(x.note) +
    '"><button type="button" data-item-delete="' +
    esc(x.id) +
    '" class="icon-action trash-action cursor-interaction" aria-label="Supprimer cette quantité" data-tooltip="Supprimer cette quantité"><i data-lucide="trash-2" aria-hidden="true"></i></button></div>'
  );
}
// 0.21.0 (AvG) : constats rapides selon le sinistre de la mission. Un toucher ajoute la
// phrase à la note de la pièce, un second toucher l'enlève. Liste à affiner avec AvG.
// 0.40.0 (AvG) : « Chantier » toujours proposé, quel que soit le sinistre.
const CONSTATS_CHANTIER = [
  'Pièce encombrée',
  'Prévoir manutention',
  'Meubles à protéger',
  'Accès difficile',
  'Papier peint irrécupérable',
  'Plafond irrécupérable',
  // 0.46.0 : repris dans les « Points d'attention » du rapport.
  'Solidité à vérifier',
];
const CONSTATS = {
  'Suies / incendie': [
    'Suie grasse',
    'Suie sèche',
    'Odeur de fumée',
    'Traces sur menuiseries',
    'Dépôts noirs aux angles',
    'Plastiques fondus',
  ],
  'Dégât des eaux': [
    'Auréoles',
    'Peinture cloquée',
    'Papier peint décollé',
    'Moisissures',
    'Bois gonflé',
    'Odeur d’humidité',
  ],
  Plomb: ['Peinture écaillée', 'Peintures anciennes', 'Enfants dans le logement'],
  Amiante: ['Matériau suspect', 'Repérage à demander', 'Prélèvement fait'],
};
// 0.80.0 (AvG 27/12) : toit et combles, proposés seulement dans une pièce sous le toit (ou si un
// de ces constats est déjà noté).
const CONSTATS_TOIT = [
  'Toit percé',
  'Charpente atteinte',
  'Isolant à déposer',
  'Plancher fragile',
  'Plaques fibres-ciment',
  'Accès par trappe',
];
const underRoof = (r, f) =>
  r.shape !== 'facade' &&
  (!!r.ceiling?.enabled ||
    /comble|grenier|mansard|sous[ -](le |les )?(toit|pente)|souspente/i.test(
      [r.name, r.type, f?.name].join(' '),
    ) ||
    CONSTATS_TOIT.some((c) => noteHas(r.notes, c)));
export const noteHas = (notes, phrase) =>
  new RegExp('(^|[\\n.] ?)' + phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\.', 'i').test(
    notes || '',
  );
// Ajoute la phrase aux notes de la pièce, ou l'enlève si elle y est déjà.
export function togglePhrase(r, phrase) {
  const notes = r.notes || '';
  if (noteHas(notes, phrase)) {
    const esc2 = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    r.notes = notes
      .replace(new RegExp('(^|\\n| )' + esc2 + '\\.', 'i'), '$1')
      .replace(/ {2,}/g, ' ')
      .replace(/^ +| +$/gm, '')
      .replace(/\n{2,}/g, '\n')
      .trim();
  } else {
    const sep = !notes.trim() ? '' : /[\n]$/.test(notes) ? '' : ' ';
    r.notes = (notes.replace(/\s+$/, '') + sep + phrase + '.').slice(0, 4000);
  }
}
function renderConstats(r) {
  let box = q('#mw-constats');
  if (!box) {
    box = document.createElement('div');
    box.id = 'mw-constats';
    box.className = 'constats';
    q('#mw-room-notes').closest('label').before(box);
  }
  const chosen = C.missionOf(ctx().p).sinistres,
    chantier = chosen.includes('Dégât des eaux')
      ? CONSTATS_CHANTIER
      : [...CONSTATS_CHANTIER, ASSECHEMENT],
    groups = (chosen.length ? chosen : Object.keys(CONSTATS)).filter((k) => CONSTATS[k]),
    lists = { Chantier: chantier, 'Toit et combles': CONSTATS_TOIT, ...CONSTATS },
    chip = (c) =>
      '<button type="button" class="cursor-interaction" data-constat="' +
      esc(c) +
      '" aria-pressed="' +
      noteHas(r.notes, c) +
      '">' +
      esc(c) +
      '</button>';
  groups.unshift('Chantier');
  if (underRoof(r, ctx().f)) groups.unshift('Toit et combles');
  // Mode note (clavier ouvert) : bandes à faire défiler, comme avant.
  if (compactTop() && !root.classList.contains('note-mode')) {
    box.innerHTML =
      '<span class="constats-title">Constats rapides</span><div class="folds">' +
      groups
        .map((k) => {
          const on = lists[k].filter((c) => noteHas(r.notes, c));
          return foldRow(
            'constat',
            k,
            esc(k),
            '<b>' + esc(on.join(', ')) + '</b>',
            '<div class="fold-chips">' + lists[k].map(chip).join('') + '</div>',
          );
        })
        .join('') +
      '</div>';
    return;
  }
  box.innerHTML =
    '<span class="constats-title">Constats rapides</span>' +
    groups
      .map(
        (k) =>
          '<div class="constats-group"><span>' +
          esc(k) +
          '</span>' +
          lists[k].map(chip).join('') +
          '</div>',
      )
      .join('');
}
// 0.42.0 (AvG) : déblais en m³ sans passer par la note. Rangés comme une quantité
// « Déblais » (m³) de la pièce : Bureau et export inchangés (ligne Quantité).
const debItem = (r) =>
  (r.items || []).find((x) => x.unit === 'm³' && /^d[ée]blais$/i.test((x.label || '').trim()));
let debDimsOpen = false;
function renderDeblais(r) {
  let box = q('#mw-deblais');
  if (!box) {
    box = document.createElement('div');
    box.id = 'mw-deblais';
    box.className = 'deblais';
    box.innerHTML =
      '<span class="deblais-title">Déblais</span>' +
      '<span class="unit-input"><input id="mw-deb-qty" type="number" min="0" max="100000" step="0.01" inputmode="decimal" placeholder="—" aria-label="Déblais (m³)"><span class="unit" aria-hidden="true">m³</span></span>' +
      '<span class="deblais-quick">' +
      ['0.5', '1', '2', '3']
        .map(
          (v) =>
            '<button type="button" class="cursor-interaction" data-deb-set="' +
            v +
            '">' +
            v.replace('.', ',') +
            '</button>',
        )
        .join('') +
      '</span><button type="button" class="deblais-dims-btn cursor-interaction" data-deb-dims aria-expanded="false">L × l × h</button>' +
      '<div class="deblais-dims" hidden>' +
      ['Long.', 'Larg.', 'Haut.']
        .map(
          (t, i) =>
            '<label>' +
            t +
            '<span class="unit-input"><input type="number" min="0" max="1000" step="0.01" inputmode="decimal" data-deb-dim="' +
            i +
            '" aria-label="' +
            t +
            ' du tas (m)"><span class="unit" aria-hidden="true">m</span></span></label>',
        )
        .join('') +
      '</div>';
    q('#mw-pane-notes .notes-main').prepend(box);
  }
  const x = debItem(r),
    input = q('#mw-deb-qty');
  if (document.activeElement !== input && !input.classList.contains('pad-target'))
    input.value = x?.qty ?? '';
  box
    .querySelectorAll('[data-deb-set]')
    .forEach((b) => b.setAttribute('aria-pressed', String(x?.qty === Number(b.dataset.debSet))));
  box.querySelector('.deblais-dims').hidden = !debDimsOpen;
  box.querySelector('[data-deb-dims]').setAttribute('aria-expanded', String(debDimsOpen));
}
function setDeblais(qty, note, quiet) {
  mutate(
    () => {
      const r = ctx().r;
      r.items ||= [];
      let x = debItem(r);
      if (qty === null && !(note ?? x?.note)) {
        if (x) r.items.splice(r.items.indexOf(x), 1);
        return;
      }
      if (!x) {
        x = { id: C.uid(), label: 'Déblais', qty: null, unit: 'm³', note: '' };
        r.items.push(x);
      }
      x.qty = qty;
      if (note !== undefined) x.note = note;
    },
    quiet ? () => renderDeblais(ctx().r) : undefined,
  );
}
function setupDeblais() {
  const pane = q('#mw-pane-notes');
  pane.addEventListener('input', (e) => {
    if (e.target.id === 'mw-deb-qty') {
      const raw = e.target.value.trim(),
        n = Number(raw);
      setDeblais(raw !== '' && Number.isFinite(n) && n >= 0 && n <= 100000 ? n : null, '', true);
    } else if (e.target.matches('[data-deb-dim]')) {
      const d = qa('#mw-deblais [data-deb-dim]').map((n) => Number(n.value));
      if (d.every((v) => v > 0)) {
        const v = Math.round(d[0] * d[1] * d[2] * 100) / 100;
        q('#mw-deb-qty').value = v;
        setDeblais(v, 'tas ' + d.map((n) => fmt(n)).join(' × ') + ' m', true);
      }
    }
  });
  pane.addEventListener('click', (e) => {
    const set = e.target.closest('[data-deb-set]');
    if (set) {
      const v = Number(set.dataset.debSet),
        x = debItem(ctx().r);
      setDeblais(x?.qty === v ? null : v, '');
      return;
    }
    if (e.target.closest('[data-deb-dims]')) {
      debDimsOpen = !debDimsOpen;
      renderDeblais(ctx().r);
    }
  });
}
// Tablette : une seule liste « Éléments et quantités ». Les deux listes du dossier (elements,
// items) restent séparées : le Bureau et l'export ne changent pas.
function placeItems(oneList) {
  const elements = q('#mw-elements'),
    items = q('#mw-items'),
    [head, headItems] = qa('#mw-pane-notes .items-head'),
    addItems = q('[data-item-add]').parentElement;
  if (oneList) elements.after(items);
  else addItems.before(items);
  headItems.hidden = addItems.hidden = oneList;
  head.querySelector('h3').textContent = oneList ? 'Éléments et quantités' : 'Éléments';
}
export function renderNotes(r, m) {
  const notes = q('#mw-room-notes');
  if (document.activeElement !== notes) notes.value = r.notes || '';
  renderDeblais(r);
  renderConstats(r);
  const deb = debItem(r),
    items = (r.items || []).filter((x) => x !== deb);
  renderVisitExtras(r);
  const oneList = compactTop();
  placeItems(oneList);
  q('#mw-items').innerHTML = oneList
    ? items.map((x) => itemFold(x, 'items')).join('') ||
      ((r.elements || []).length ? '' : '<p class="muted items-empty">Aucun élément.</p>')
    : items.length
      ? items.map((x) => itemRow(x, 'items')).join('')
      : '<p class="muted items-empty">Aucune quantité pour cette pièce. Choisissez une unité ci-dessous pour en ajouter une.</p>';
  const used = new Set(ITEM_LABELS);
  for (const pr of projects)
    for (const room of C.roomsIn(pr))
      for (const x of room.items || []) if (x.label.trim()) used.add(x.label.trim());
  q('#mw-item-labels').innerHTML = [...used]
    .slice(0, 300)
    .map((v) => '<option value="' + esc(v) + '"></option>')
    .join('');
  const facade = r.shape === 'facade',
    v = C.volume(r);
  q('#mw-notes-floor').innerHTML = facade ? 'Sans objet' : area(m.error ? NaN : m.area);
  q('#mw-notes-walls').innerHTML = area(m.valid ? m.wallNet : NaN);
  q('#mw-notes-volume').innerHTML = facade
    ? 'Sans objet'
    : v === null
      ? 'À confirmer'
      : fmt(v) + ' <small>m³</small>';
  q('#mw-volume-help').textContent = facade
    ? ''
    : v === null
      ? 'Volume calculé seulement pour un plafond horizontal à hauteur uniforme.'
      : 'Volume = sol × hauteur.';
}
function findItem(id) {
  const r = ctx().r;
  for (const list of Object.keys(LISTS)) {
    const x = (r[list] || []).find((y) => y.id === id);
    if (x) return x;
  }
  return null;
}
function listOf(id) {
  const r = ctx().r;
  return Object.keys(LISTS).find((list) => (r[list] || []).some((y) => y.id === id));
}
// Ajouts rapides selon le sinistre de la mission (les libellés restent modifiables).
const ELEMENT_SUGGESTIONS = {
  Plomb: ['Volets', 'Garde-corps', 'Huisserie', 'Canalisations apparentes', 'Escalier (marches)'],
  'Suies / incendie': [
    'Radiateur',
    'Luminaires',
    'Prises et interrupteurs',
    'Bouches VMC',
    'Volets',
  ],
  'Dégât des eaux': ['Radiateur', 'Doublage', 'Isolant', 'Faux-plafond', 'Canalisations'],
  Amiante: ['Dalles de sol', 'Conduit fibres-ciment', 'Colle de faïence', 'Joints', 'Flocage'],
};
// Mobilier (0.9.0, AvG) : rattaché = fixé au bâti (cuisine, salle de bain, radiateur,
// applique, plafonnier…), libre = qui se déplace. Deux blocs séparés, une puce par meuble.
const MOBILIER = {
  Rattaché: [
    'Meuble haut de cuisine',
    'Meuble bas de cuisine',
    'Meuble colonne',
    'Plan de travail',
    'Bloc WC',
    'Meuble vasque',
    'Placard',
    'Dressing',
    'Radiateur',
    'Applique',
    'Plafonnier',
    'Étagère fixée',
    // 0.36.0 (AvG, lot C) : salle de bains, WC, cuisine, buanderie, séjour.
    'Lavabo',
    'Baignoire',
    'Bac à douche',
    'Paroi de douche',
    'Sèche-serviettes',
    'Miroir',
    'Lave-mains',
    'Évier',
    'Bac à laver',
    'Cheminée',
  ],
  Libre: [
    'Canapé',
    'Fauteuil',
    'Table',
    'Chaise',
    'Lit',
    'Armoire',
    'Commode',
    'Buffet',
    'Bibliothèque',
    'Meuble TV',
    'Table de chevet',
    'Bureau (meuble)',
    'Meuble à chaussures',
    'Console',
    'Étagère',
    'Établi',
    // 0.63.0 (retour terrain AvG 21/12).
    'Table basse',
    'Tabouret',
    'Pouf',
    'Lampe',
    'Tapis',
    'Rideaux',
    'Matelas',
    'Porte-manteau',
    'Tableau / cadre',
  ],
};
// 0.36.0 (AvG, retours tablette lot C) : le mobilier proposé dépend de la pièce. Le type de
// pièce (ou, à défaut, son nom) donne l'ordre des boutons : les meubles habituels de la pièce
// d'abord, tout le reste derrière « Autres ». Fixe / libre : chaque meuble a sa famille.
export const PIECES = [
  // 0.81.0 (AvG 28/12) : dégâts dehors, surtout sur le mobilier de jardin. En premier, mais
  // seulement si le nom commence par là (« Séjour avec balcon » reste un séjour).
  {
    key: 'exterieur',
    nom: 'Balcon / extérieur',
    re: /^\s*((petit|grand)e? )?(balcon|terrasse|loggia|jardin|v[ée]randa|patio|cour|ext[ée]rieur)(?![a-zà-ÿ]{2})/i,
    Rattaché: ['Store banne', 'Applique', 'Garde-corps', 'Brise-vue'],
    Libre: [
      'Table de jardin',
      'Chaise de jardin',
      'Fauteuil de jardin',
      'Canapé de jardin',
      'Transat',
      'Parasol',
      'Coussins',
      'Pot de fleurs / jardinière',
    ],
    Appareil: ['Barbecue', 'Plancha', 'Climatisation (bloc extérieur)'],
  },
  {
    key: 'sdb',
    nom: 'Salle de bains',
    re: /salle (de )?bains?|salle d.eau|\bsdb\b|douche/i,
    Rattaché: [
      'Meuble vasque',
      'Lavabo',
      'Baignoire',
      'Bac à douche',
      'Paroi de douche',
      'Bloc WC',
      'Sèche-serviettes',
      'Miroir',
    ],
    Appareil: ['Lave-linge', 'Sèche-linge'],
  },
  {
    key: 'wc',
    nom: 'WC',
    re: /\bwc\b|toilettes/i,
    Rattaché: ['Bloc WC', 'Lave-mains', 'Étagère fixée'],
  },
  {
    key: 'cuisine',
    nom: 'Cuisine',
    re: /cuisine|kitchenette/i,
    Rattaché: [
      'Meuble bas de cuisine',
      'Meuble haut de cuisine',
      'Plan de travail',
      'Évier',
      'Meuble colonne',
    ],
    Libre: ['Table', 'Chaise', 'Tabouret'],
    Appareil: [
      'Réfrigérateur',
      'Four',
      'Plaque de cuisson',
      'Hotte',
      'Lave-vaisselle',
      'Micro-ondes',
      'Cafetière',
      'Mixeur',
      'Grille-pain',
      'Bouilloire',
    ],
  },
  {
    key: 'chambre',
    nom: 'Chambre',
    re: /chambre/i,
    Rattaché: ['Placard', 'Dressing', 'Radiateur', 'Plafonnier'],
    Libre: [
      'Lit',
      'Matelas',
      'Table de chevet',
      'Armoire',
      'Commode',
      'Bureau (meuble)',
      'Chaise',
      'Lampe',
    ],
    Appareil: ['Télévision', 'Ordinateur', 'Lecteur DVD', 'Console de jeux'],
  },
  {
    key: 'sejour',
    nom: 'Salon / séjour',
    re: /s[ée]jour|salon|salle à manger|living/i,
    Rattaché: ['Radiateur', 'Plafonnier', 'Applique', 'Cheminée'],
    Libre: [
      'Canapé',
      'Fauteuil',
      'Table basse',
      'Table',
      'Chaise',
      'Meuble TV',
      'Buffet',
      'Bibliothèque',
      'Lampe',
      'Tapis',
    ],
    Appareil: [
      'Télévision',
      'Lecteur DVD',
      'Ordinateur',
      'Console de jeux',
      'Box internet',
      'Enceinte / barre de son',
    ],
  },
  {
    key: 'entree',
    nom: 'Entrée',
    re: /entr[ée]e|couloir|d[ée]gagement|palier|\bhall\b/i,
    Rattaché: ['Placard', 'Radiateur', 'Plafonnier'],
    Libre: ['Meuble à chaussures', 'Console', 'Porte-manteau'],
  },
  {
    key: 'buanderie',
    nom: 'Buanderie',
    re: /buanderie|cellier/i,
    Rattaché: ['Bac à laver', 'Étagère fixée', 'Placard'],
    Appareil: ['Lave-linge', 'Sèche-linge', 'Réfrigérateur', 'Congélateur', 'Fer à repasser'],
  },
  {
    key: 'bureau',
    nom: 'Bureau',
    re: /^bureau\b/i,
    Rattaché: ['Placard', 'Étagère fixée'],
    Libre: ['Bureau (meuble)', 'Chaise', 'Bibliothèque', 'Étagère', 'Lampe'],
    Appareil: ['Ordinateur', 'Écran', 'Imprimante', 'Box internet'],
  },
  {
    key: 'cave',
    nom: 'Cave / garage',
    re: /cave|garage|sous-sol|combles|grenier/i,
    Rattaché: ['Étagère fixée'],
    Libre: ['Étagère', 'Établi'],
  },
];
// 0.63.0 (AvG 21/12) : « Autres » ne propose que ce qui peut se trouver dans la pièce ; tout le
// reste se trouve en tapant son nom (recherche en haut de l'onglet).
export const MOB_AUTRES = {
  exterieur: {
    Rattaché: ['Volet roulant', 'Étagère fixée', 'Boîte aux lettres', 'Bac à laver'],
    Libre: [
      'Table basse de jardin',
      'Salon de jardin',
      'Banc',
      'Pergola / tonnelle',
      'Coffre de rangement',
      'Tapis',
      'Lampe',
      'Vélo',
      'Jouets',
      'Outillage',
    ],
    Appareil: ['Réfrigérateur', 'Congélateur', 'Lave-linge', 'Enceinte / barre de son'],
  },
  sdb: {
    Rattaché: ['Lave-mains', 'Placard', 'Étagère fixée', 'Radiateur', 'Applique', 'Plafonnier'],
    Libre: ['Étagère', 'Tabouret', 'Tapis', 'Panier à linge', 'Rideaux'],
    Appareil: ['Sèche-cheveux', 'Chauffe-eau', 'Fer à repasser'],
  },
  wc: {
    Rattaché: ['Radiateur', 'Placard', 'Miroir', 'Applique', 'Plafonnier'],
    Libre: ['Étagère', 'Tapis'],
    Appareil: ['Chauffe-eau'],
  },
  cuisine: {
    Rattaché: ['Placard', 'Étagère fixée', 'Radiateur', 'Applique', 'Plafonnier'],
    Libre: ['Buffet', 'Étagère', 'Poubelle', 'Vaisselle', 'Rideaux', 'Tapis'],
    Appareil: [
      'Gazinière / cuisinière',
      'Congélateur',
      'Robot de cuisine',
      'Friteuse',
      'Petit électroménager',
      'Cave à vin',
      'Lave-linge',
      'Chauffe-eau',
      'Télévision',
    ],
  },
  chambre: {
    Rattaché: ['Applique', 'Étagère fixée', 'Miroir', 'Cheminée'],
    Libre: [
      'Lit bébé',
      'Bibliothèque',
      'Étagère',
      'Fauteuil',
      'Meuble TV',
      'Tapis',
      'Rideaux',
      'Tableau / cadre',
    ],
    Appareil: ['Écran', 'Imprimante', 'Enceinte / barre de son', 'Ventilateur', 'Radio-réveil'],
  },
  sejour: {
    Rattaché: ['Placard', 'Étagère fixée', 'Miroir'],
    Libre: [
      'Pouf',
      'Étagère',
      'Console',
      'Commode',
      'Bureau (meuble)',
      'Rideaux',
      'Tableau / cadre',
    ],
    Appareil: ['Écran', 'Imprimante', 'Ventilateur', 'Climatiseur mobile', 'Aspirateur'],
  },
  entree: {
    Rattaché: ['Étagère fixée', 'Miroir', 'Applique', 'Dressing'],
    Libre: ['Commode', 'Armoire', 'Étagère', 'Tapis', 'Tableau / cadre'],
    Appareil: ['Box internet', 'Aspirateur'],
  },
  buanderie: {
    Rattaché: ['Évier', 'Radiateur', 'Plafonnier'],
    Libre: ['Étagère', 'Armoire', 'Panier à linge', 'Table à repasser'],
    Appareil: ['Aspirateur', 'Chauffe-eau', 'Cave à vin'],
  },
  bureau: {
    Rattaché: ['Radiateur', 'Applique', 'Plafonnier', 'Dressing'],
    Libre: ['Fauteuil', 'Armoire', 'Commode', 'Table', 'Tapis', 'Rideaux', 'Tableau / cadre'],
    Appareil: ['Enceinte / barre de son', 'Télévision', 'Ventilateur', 'Climatiseur mobile'],
  },
  cave: {
    Rattaché: ['Placard', 'Bac à laver', 'Évier', 'Plafonnier'],
    Libre: ['Armoire', 'Table', 'Chaise', 'Vélo', 'Cartons', 'Outillage'],
    Appareil: [
      'Congélateur',
      'Réfrigérateur',
      'Lave-linge',
      'Sèche-linge',
      'Cave à vin',
      'Chauffe-eau',
    ],
  },
};
// Le type choisi compte d'abord, puis le nom de la pièce (« Salle de bains 1er », « Cuisine »).
const pieceOf = (r) =>
  PIECES.find((x) => x.re.test(r?.type || '')) || PIECES.find((x) => x.re.test(r?.name || ''));
let mobTypeOpen = false;
function renderMobRoom(r) {
  const piece = pieceOf(r),
    box = q('#mw-mob-room');
  box.innerHTML =
    (piece
      ? '<span class="mob-room-label">Pièce : <b>' +
        esc(piece.nom.toLowerCase()) +
        '</b>, ses meubles en premier</span><button type="button" class="link-action cursor-interaction" data-mob-type-toggle aria-expanded="' +
        mobTypeOpen +
        '">Changer</button>'
      : '<span class="mob-room-label">Quelle pièce ? Les meubles habituels viendront en premier.</span>') +
    (!piece || mobTypeOpen
      ? '<div class="chips mob-room-types" role="group" aria-label="Type de pièce">' +
        PIECES.map(
          (x) =>
            '<button type="button" class="chip cursor-interaction" data-mob-type="' +
            esc(x.nom) +
            '" aria-pressed="' +
            (piece === x) +
            '">' +
            esc(x.nom) +
            '</button>',
        ).join('') +
        '</div>'
      : '');
}
// 0.18.0 (AvG) : l'électroménager détaillé, dans son propre bloc. Libre par défaut (un four
// encastré passe en rattaché). « Électroménager » seul reste reconnu pour les anciens relevés.
const APPAREILS = [
  'Réfrigérateur',
  'Four',
  'Micro-ondes',
  'Plaque de cuisson',
  'Gazinière / cuisinière',
  'Hotte',
  'Lave-vaisselle',
  'Lave-linge',
  'Sèche-linge',
  'Petit électroménager',
  // 0.63.0 (retour terrain AvG 21/12) : petit électroménager détaillé, image, son, informatique.
  'Congélateur',
  'Cafetière',
  'Mixeur',
  'Grille-pain',
  'Bouilloire',
  'Robot de cuisine',
  'Friteuse',
  'Aspirateur',
  'Fer à repasser',
  'Ventilateur',
  'Télévision',
  'Lecteur DVD',
  'Console de jeux',
  'Box internet',
  'Enceinte / barre de son',
  'Ordinateur',
  'Écran',
  'Imprimante',
];
// Objets plus rares : jamais proposés en bouton hors de leur pièce, mais trouvés en tapant.
const MOB_RARES = {
  Rattaché: [
    'Volet roulant',
    'Store',
    'Boîte aux lettres',
    'Poêle',
    'Insert de cheminée',
    'Climatisation',
    'Store banne',
    'Garde-corps',
    'Brise-vue',
  ],
  Libre: [
    'Table de jardin',
    'Table basse de jardin',
    'Chaise de jardin',
    'Fauteuil de jardin',
    'Canapé de jardin',
    'Transat',
    'Parasol',
    'Coussins',
    'Pot de fleurs / jardinière',
    'Pergola / tonnelle',
    'Coffre de rangement',
    'Lit bébé',
    'Lit superposé',
    'Canapé-lit',
    'Sommier',
    'Banc',
    'Coiffeuse',
    'Vitrine',
    'Vaisselle',
    'Vêtements',
    'Linge de maison',
    'Livres',
    'Jouets',
    'Panier à linge',
    'Poubelle',
    'Table à repasser',
    'Table à langer',
    'Poussette',
    'Plante',
    'Aquarium',
    'Piano',
    'Instrument de musique',
    'Vélo',
    'Trottinette',
    'Cartons',
    'Outillage',
    'Salon de jardin',
  ],
  Appareil: [
    'Barbecue',
    'Plancha',
    'Climatisation (bloc extérieur)',
    'Cave à vin',
    'Chauffe-eau',
    'Sèche-cheveux',
    'Radio-réveil',
    'Climatiseur mobile',
    'Radiateur électrique mobile',
    'Déshumidificateur',
    'Machine à coudre',
    'Tablette',
    'Téléphone',
    'Vidéoprojecteur',
    'Chaîne hi-fi',
    'Appareil à raclette',
    'Balance',
  ],
};
const APPAREILS_TOUS = new Set([...APPAREILS, ...MOB_RARES.Appareil]);
// 0.71.2 (AvG 23/12) : fixe = fixé au bâti, seul critère commun (les assureurs se contredisent).
// Ces appareils sont presque toujours fixés : ils s'ajoutent en fixe, les autres en libre.
const APPAREILS_FIXES = new Set([
  'Hotte',
  'Plaque de cuisson',
  'Chauffe-eau',
  'Climatisation (bloc extérieur)',
]);
const appareilKind = (label) => (APPAREILS_FIXES.has(label) ? 'Rattaché' : 'Libre');
// Le mot juste pour un appareil fixe : on n'« encastre » pas un chauffe-eau.
const APPAREIL_FIXE_MOT = {
  Hotte: 'fixée',
  'Chauffe-eau': 'fixé',
  'Climatisation (bloc extérieur)': 'fixée',
  Télévision: 'fixée',
  'Plaque de cuisson': 'encastrée',
  'Cave à vin': 'encastrée',
};
const appareilMot = (label) => APPAREIL_FIXE_MOT[label] || 'encastré';
// Mots courants qui mènent au bon objet.
const MOB_SYNONYMES = {
  Télévision: 'tele tv televiseur ecran plat',
  Réfrigérateur: 'frigo frigidaire',
  'Lave-linge': 'machine a laver',
  'Lave-vaisselle': 'machine vaisselle',
  'Plaque de cuisson': 'induction gaz vitroceramique',
  Ordinateur: 'pc portable mac',
  Écran: 'moniteur pc',
  Cafetière: 'machine a cafe expresso nespresso',
  Mixeur: 'blender mixer',
  'Robot de cuisine': 'thermomix cookeo multicuiseur',
  'Grille-pain': 'toaster',
  'Console de jeux': 'playstation xbox nintendo ps5',
  'Box internet': 'wifi modem routeur',
  'Enceinte / barre de son': 'haut parleur home cinema',
  'Lecteur DVD': 'blu ray magnetoscope',
  Hotte: 'aspirante',
  'Bloc WC': 'toilettes cuvette',
  'Meuble vasque': 'lavabo evier',
  Canapé: 'sofa divan',
  Fauteuil: 'siege',
  Transat: 'chaise longue bain de soleil',
  Barbecue: 'bbq',
  'Salon de jardin': 'mobilier exterieur',
  'Pot de fleurs / jardinière': 'plante bac',
  Rideaux: 'voilage',
  Tapis: 'carpette',
  Armoire: 'penderie',
  Friteuse: 'airfryer',
  'Chauffe-eau': 'ballon cumulus',
  'Table de chevet': 'table de nuit',
  Lampe: 'lampadaire luminaire',
  Plafonnier: 'lustre suspension luminaire',
  'Porte-manteau': 'patere',
};
const mobNorm = (v) =>
  String(v)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
// Objets trouvés : chaque mot tapé doit commencer un mot de l'objet (ou d'un mot courant). Ceux
// de la pièce d'abord, puis ceux dont le nom commence par la saisie.
export function mobSearch(text, r) {
  const words = mobNorm(text).split(' ').filter(Boolean),
    key = pieceOf(r)?.key,
    out = [];
  if (!words.length) return out;
  for (const family of ['Rattaché', 'Libre', 'Appareil']) {
    const usual = [...(pieceOf(r)?.[family] || []), ...(MOB_AUTRES[key]?.[family] || [])],
      base = family === 'Appareil' ? APPAREILS : MOBILIER[family];
    for (const label of new Set([...base, ...MOB_RARES[family]])) {
      const name = mobNorm(label),
        all = (name + ' ' + (MOB_SYNONYMES[label] || '')).split(' ');
      if (!words.every((w) => all.some((x) => x.startsWith(w)))) continue;
      out.push({
        label,
        kind: family === 'Appareil' ? appareilKind(label) : family,
        rank: (name.startsWith(words.join(' ')) ? 0 : 2) + (usual.includes(label) ? 0 : 1),
      });
    }
  }
  return out.sort((a, b) => a.rank - b.rank).slice(0, 8);
}
function renderMobSearch() {
  const typed = q('#mw-mob-search').value.trim(),
    found = mobSearch(typed, ctx().r),
    own = typed.charAt(0).toUpperCase() + typed.slice(1),
    chip = (label, kind, text) =>
      '<button type="button" class="chip cursor-interaction" data-mob-add="' +
      esc(label) +
      '" data-kind="' +
      kind +
      '">+ ' +
      esc(text) +
      '</button>';
  q('#mw-mob-found').hidden = !typed;
  q('#mw-mob-found').innerHTML = !typed
    ? ''
    : found.map((x) => chip(x.label, x.kind, x.label)).join('') +
      (found.some((x) => mobNorm(x.label) === mobNorm(typed))
        ? ''
        : (found.length ? '' : '<p class="muted">Pas dans la liste, vous pouvez l’ajouter :</p>') +
          chip(own, 'Libre', '« ' + own + ' » (libre)') +
          chip(own, 'Rattaché', '« ' + own + ' » (fixe)'));
}
const isAppareil = (x) => APPAREILS_TOUS.has(x.label) || x.label === 'Électroménager';
// Bureau et rapport : « encastré » à côté d'un appareil encastré (l'export CSV ne change pas).
// « fixé » n'y est pas répété : la ligne s'appelle déjà « Mobilier fixe ».
export function encastreText(l) {
  if (l.categorie !== 'Meuble rattaché' || !isAppareil({ label: l.libelle })) return '';
  const mot = appareilMot(l.libelle);
  return mot.startsWith('encastr') ? mot : '';
}
// Meubles à façades : on demande tout de suite portes et tiroirs (cuisine haute ou basse).
const asksFronts = (label) => /^Meuble (haut|bas) de cuisine$|^Meuble colonne$/.test(label);
export const MEUBLE_LABELS = [
  ...new Set([
    ...MOBILIER.Rattaché,
    ...MOBILIER.Libre,
    ...APPAREILS,
    ...Object.values(MOB_RARES).flat(),
  ]),
];
let mobEdit = null;
export function editMob(id) {
  mobEdit = id;
}
// 0.32.0 (AvG, ergonomie lot 3) : 5 boutons par famille, les autres derrière « Autres ▾ ».
// Rien n'est retiré ; une famille dépliée le reste pendant la séance.
const MOB_SHOWN = 5;
const mobMore = new Set();
// Meuble compté à l'unité, ou relevé en longueur / surface (unit ml, m²…).
const mobMeasured = (x) => !!x.unit && x.unit !== 'u';
function mobPill(x) {
  const fronts = C.frontsText(x),
    detail = [fronts, x.note].filter((v) => v && v.trim()).join(' · ');
  return (
    '<div class="mob-pill' +
    (mobEdit === x.id ? ' is-open' : '') +
    '" data-meuble="' +
    esc(x.id) +
    '"><button type="button" data-mob-minus class="mob-step cursor-interaction" aria-label="Un ' +
    esc(x.label || 'meuble') +
    ' de moins">−</button><button type="button" data-mob-edit class="mob-name cursor-interaction" aria-expanded="' +
    (mobEdit === x.id) +
    '">' +
    esc(x.label || 'Sans nom') +
    // 0.58.0 : un meuble relevé en mètres (cuisine 4,20 ml) n'est pas « ×4.2 ».
    (mobMeasured(x)
      ? x.qty > 0
        ? ' <b>' + fmt(x.qty) + ' ' + esc(x.unit) + '</b>'
        : ''
      : x.qty > 1
        ? ' <b>×' + x.qty + '</b>'
        : '') +
    (isAppareil(x) && x.kind === 'Rattaché' ? ' <small>' + appareilMot(x.label) + '</small>' : '') +
    (detail ? ' <small>' + esc(detail) + '</small>' : '') +
    '</button><button type="button" data-mob-plus class="mob-step cursor-interaction" aria-label="Un ' +
    esc(x.label || 'meuble') +
    ' de plus">+</button></div>'
  );
}
export function renderMobilier(r) {
  const list = r.meubles || [],
    piece = pieceOf(r);
  renderMobRoom(r);
  renderMobSearch();
  for (const [kind, key] of [
    ['Rattaché', 'rattache'],
    ['Libre', 'libre'],
    ['Appareil', 'appareil'],
  ]) {
    const mine = list.filter((x) =>
        kind === 'Appareil' ? isAppareil(x) : !isAppareil(x) && (x.kind || 'Libre') === kind,
      ),
      count = mine.reduce((a, x) => a + (x.qty > 0 && !mobMeasured(x) ? x.qty : 1), 0);
    q('#mw-mob-count-' + key).textContent = count ? String(count) : '';
    q('#mw-mob-' + key).innerHTML = mine.length
      ? mine.map(mobPill).join('')
      : '<p class="muted mob-empty">Aucun.</p>';
    const addKind = (label) => (kind === 'Appareil' ? appareilKind(label) : kind),
      family = kind === 'Appareil' ? APPAREILS : MOBILIER[kind],
      first = piece ? piece[kind] || [] : family.slice(0, MOB_SHOWN),
      // Pièce connue : « Autres » reste dans la pièce ; sinon toute la famille.
      names = [...new Set([...first, ...(piece ? MOB_AUTRES[piece.key][kind] : family)])],
      // Pièce connue : seulement ses meubles habituels (même aucun), le reste dans « Autres ».
      folded = !mobMore.has(key) && names.length > first.length + 1,
      shown = folded ? first : names;
    q('#mw-mob-add-' + key).innerHTML =
      shown
        .map(
          (v) =>
            '<button type="button" class="chip cursor-interaction" data-mob-add="' +
            esc(v) +
            '" data-kind="' +
            addKind(v) +
            '">+ ' +
            esc(v) +
            '</button>',
        )
        .join('') +
      (folded
        ? '<button type="button" class="chip chip-more cursor-interaction" data-mob-more="' +
          key +
          '" aria-expanded="false">Autres (' +
          (names.length - first.length) +
          ')<i class="chev" aria-hidden="true"></i></button>'
        : '') +
      (kind === 'Appareil' || folded
        ? ''
        : '<button type="button" class="chip cursor-interaction" data-mob-add="" data-kind="' +
          kind +
          '">+ Autre…</button>');
  }
  const open = list.find((x) => x.id === mobEdit);
  if (!open) mobEdit = null;
  const num = (field, label) =>
    '<label class="mob-front">' +
    label +
    '<input data-item-field="' +
    field +
    '" type="number" min="0" max="' +
    C.MAX_FRONTS +
    '" step="1" inputmode="numeric" placeholder="—" value="' +
    (Number.isInteger(open[field]) ? open[field] : '') +
    '"></label>';
  q('#mw-meubles').innerHTML = open
    ? '<div class="mob-edit-row' +
      (isAppareil(open) ? ' is-appareil' : '') +
      '" data-item="' +
      esc(open.id) +
      '"><label>' +
      (isAppareil(open) ? 'Appareil' : 'Meuble') +
      '<input data-item-field="label" list="mw-meuble-labels" maxlength="200" value="' +
      esc(open.label) +
      '"></label><label>Nombre<input data-item-field="qty" type="number" min="0" max="100000" step="1" inputmode="numeric" value="' +
      (open.qty === null ? '' : open.qty) +
      '"></label>' +
      (isAppareil(open)
        ? ''
        : num('portes', 'Portes (en tout)') + num('tiroirs', 'Tiroirs (en tout)')) +
      '<label class="mob-note">Précision<input data-item-field="note" maxlength="4000" placeholder="Matériau, repère, état…" value="' +
      esc(open.note || '') +
      '"></label><div class="mob-edit-actions"><button type="button" data-item-kind class="cursor-interaction">' +
      (isAppareil(open)
        ? open.kind === 'Rattaché'
          ? 'Pas ' + appareilMot(open.label)
          : appareilMot(open.label).replace(/^./, (c) => c.toUpperCase())
        : 'Passer en ' + (open.kind === 'Rattaché' ? 'libre' : 'fixe')) +
      '</button>' +
      trashBtn(
        'data-mob-delete aria-label="Supprimer ' +
          (isAppareil(open) ? 'cet appareil' : 'ce meuble') +
          '"',
      ) +
      '<button type="button" data-mob-close class="primary cursor-interaction">✓ OK</button></div></div>'
    : '';
  refreshIcons();
}
function elementSuggestions() {
  const s = C.missionOf(ctx().p).sinistres;
  const list = s.length ? s : ['Suies / incendie'];
  return [...new Set(list.flatMap((x) => ELEMENT_SUGGESTIONS[x] || []))].slice(0, 8);
}
function renderVisitExtras(r) {
  const oneList = compactTop();
  q('#mw-elements').innerHTML = oneList
    ? (r.elements || []).map((x) => itemFold(x, 'elements')).join('')
    : (r.elements || []).length
      ? r.elements.map((x) => itemRow(x, 'elements')).join('')
      : '<p class="muted items-empty">Aucun élément. Plinthes et portes ou fenêtres se calculent depuis les mesures.</p>';
  renderMobilier(r);
  const sugg = elementSuggestions(),
    suggHtml = sugg
      .map(
        (v) =>
          '<button type="button" class="chip cursor-interaction" data-element-label="' +
          esc(v) +
          '">+ ' +
          esc(v) +
          '</button>',
      )
      .join('');
  q('#mw-element-suggest').innerHTML = oneList
    ? foldRow(
        'suggest',
        'oui',
        'Éléments fréquents',
        esc(sugg.slice(0, 3).join(', ').toLowerCase()) + '…',
        '<div class="fold-chips">' + suggHtml + '</div>',
      )
    : suggHtml;
  q('#mw-element-labels').innerHTML = ['Plinthes', 'Porte', 'Fenêtre', ...sugg]
    .map((v) => '<option value="' + esc(v) + '"></option>')
    .join('');
  q('#mw-meuble-labels').innerHTML = MEUBLE_LABELS.map(
    (v) => '<option value="' + esc(v) + '"></option>',
  ).join('');
  const plinth = C.plinthes(r);
  q('[data-element-quick="plinthes"]').disabled = plinth === null;
  q('[data-element-quick="menuiseries"]').disabled = !r.openings.length;
  // 0.18.0 (AvG) : niveau lisible d'un coup d'œil, du vert (aucun) au brun-noir (très fort).
  q('#mw-smoke').innerHTML = C.ENFUMAGE.map(
    (v, i) =>
      '<button type="button" class="chip smoke-chip ' +
      SMOKE_CLASS[i] +
      ' cursor-interaction" data-smoke="' +
      i +
      '" aria-pressed="' +
      (r.enfumage === i) +
      '"><span class="smoke-dot" aria-hidden="true"></span>' +
      v +
      '</button>',
  ).join('');
  const todo = smokeMissing(ctx().p, r);
  // 0.23.1 (AvG) : pas d'enfumage en dégât des eaux seul. Gardé si « Suies / incendie » est
  // aussi coché, ou si la pièce a déjà un niveau (pour pouvoir le voir et le changer).
  // Cage d'escalier : enfumage par niveau, dans la carte du niveau (0.38.0).
  q('.smoke-block').hidden = r.shape === 'stair' || !smokeShown(ctx().p, r);
  q('.smoke-block').classList.toggle('is-todo', todo);
  q('.smoke-block .question').textContent = todo ? 'Enfumage à renseigner' : 'Niveau d’enfumage';
}
function addToList(list, entry) {
  const r = ctx().r;
  if ((r[list] || []).length >= LISTS[list].max) {
    message('Cette pièce contient déjà ' + LISTS[list].max + ' lignes de ce type.', true);
    return false;
  }
  return mutate(() => (r[list] = [...(r[list] || []), ...[].concat(entry)]));
}
// Ajoute la ligne et l'ouvre (tablette) pour choisir tout de suite quantité et action.
function addOpen(list, entry) {
  const before = notesOpen.item;
  notesOpen.item = entry.id;
  const done = addToList(list, entry);
  if (!done) notesOpen.item = before;
  return done;
}
function setItemAction(id, action) {
  const list = listOf(id);
  if (list === 'items' && !action) return;
  if (list === 'items' && (ctx().r.elements || []).length >= LISTS.elements.max)
    return message('Cette pièce contient déjà ' + LISTS.elements.max + ' éléments.', true);
  mutate(() => {
    const r = ctx().r,
      x = findItem(id);
    if (list === 'items') {
      r.items = r.items.filter((y) => y !== x);
      r.elements = [...(r.elements || []), { ...x, action }];
    } else x.action = action;
  });
}
function itemInput(e) {
  const field = e.target.dataset.itemField;
  if (!field) return;
  const id = e.target.closest('[data-item]').dataset.item;
  mutate(
    () => {
      const x = findItem(id);
      if (!x) return;
      if (field === 'qty') {
        const raw = e.target.value.trim();
        const n = Number(raw);
        x.qty = raw !== '' && Number.isFinite(n) && n >= 0 && n <= 100000 ? n : null;
      } else if (field === 'portes' || field === 'tiroirs') {
        const n = Number(e.target.value.trim());
        if (e.target.value.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= C.MAX_FRONTS)
          x[field] = n;
        else delete x[field];
      } else x[field] = e.target.value.slice(0, field === 'label' ? 200 : 4000);
    },
    () => {},
  );
  // Ligne de la tablette : le titre suit la saisie sans redessiner le champ.
  const line = e.target.closest('.fold'),
    x = line && findItem(id);
  if (!x) return;
  line.querySelector('.fold-t').innerHTML = itemTitle(x);
  line.querySelector('.fold-v').innerHTML = itemValue(x);
}

// 0.40.0 (AvG, tablette) : toucher la note ouvre le « mode note » : la note et les constats
// seuls, collés au-dessus du clavier Samsung (gardé pour la dictée, les accents, la
// correction), avec « ✓ OK » pour revenir à la pièce. Plus rien ne saute ni ne se cache.
// Au doigt seulement ; sur PC, rien ne change.
let noteHead = null;
function noteModeOn() {
  const field = q('#mw-room-notes').closest('label');
  if (!noteHead) {
    noteHead = document.createElement('div');
    noteHead.className = 'note-head';
    noteHead.innerHTML =
      '<strong></strong><span class="note-mic">🎤 micro du clavier pour dicter</span>' +
      '<button type="button" class="note-ok cursor-interaction">✓ OK</button>';
  }
  noteHead.querySelector('strong').textContent = 'Notes · ' + (ctx().r.name || 'Pièce');
  field.prepend(noteHead);
  noteHead.after(q('#mw-constats'));
  root.style.setProperty('--note-h', (window.visualViewport?.height || window.innerHeight) + 'px');
  root.classList.add('note-mode');
  renderConstats(ctx().r);
}
function noteModeOff() {
  if (!root.classList.contains('note-mode')) return;
  const field = q('#mw-room-notes').closest('label');
  root.classList.remove('note-mode');
  noteHead?.remove();
  field.before(q('#mw-constats'));
  renderConstats(ctx().r);
}
function setupNoteMode() {
  const coarse = window.matchMedia?.('(pointer: coarse)'),
    ta = q('#mw-room-notes'),
    field = ta.closest('label');
  ta.addEventListener('focus', () => coarse?.matches && noteModeOn());
  ta.addEventListener('blur', noteModeOff);
  // Toucher un constat ou « ✓ OK » ne doit pas retirer le focus (le clavier resterait ouvert
  // puis se refermerait) : on garde la note active, le clic fait le reste.
  const keep = (e) => {
    if (root.classList.contains('note-mode') && e.target.closest('button')) e.preventDefault();
  };
  field.addEventListener('pointerdown', keep);
  field.addEventListener('mousedown', keep);
  field.addEventListener('click', (e) => {
    if (e.target.closest('.note-ok')) {
      e.preventDefault();
      ta.blur();
    }
  });
  window.visualViewport?.addEventListener('resize', () => {
    if (root.classList.contains('note-mode'))
      root.style.setProperty('--note-h', window.visualViewport.height + 'px');
  });
}
// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupNotes() {
  const toggleConstat = (e) => {
    const b = e.target.closest('[data-constat]');
    if (!b) return;
    mutate(() => togglePhrase(ctx().r, b.dataset.constat));
    // Mode note : la note garde le focus (clavier ouvert), on la met à jour ici.
    const ta = q('#mw-room-notes');
    if (document.activeElement === ta) {
      ta.value = ctx().r.notes || '';
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }
  };
  q('#mw-pane-notes').addEventListener('click', toggleConstat);
  setupNoteMode();
  setupDeblais();
  q('#mw-room-notes').addEventListener('input', (e) =>
    mutate(
      () => (ctx().r.notes = e.target.value.slice(0, 4000)),
      () => {},
    ),
  );
  q('#mw-pane-mobilier').addEventListener('input', itemInput);
  q('#mw-pane-notes').addEventListener('input', itemInput);
  q('#mw-pane-mobilier').addEventListener('change', () => renderMobilier(ctx().r));
  q('#mw-pane-mobilier').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const pill = btn.closest('[data-meuble]'),
      id = pill?.dataset.meuble || btn.closest('[data-item]')?.dataset.item;
    if (btn.hasAttribute('data-mob-type-toggle')) {
      mobTypeOpen = !mobTypeOpen;
      renderMobilier(ctx().r);
      return;
    }
    if (btn.hasAttribute('data-mob-type')) {
      mobTypeOpen = false;
      mobMore.clear();
      const type = btn.dataset.mobType;
      mutate(() => (ctx().r.type = type));
      return;
    }
    if (btn.hasAttribute('data-mob-more')) {
      const before = qa('#mw-mob-add-' + btn.dataset.mobMore + ' [data-mob-add]').length;
      mobMore.add(btn.dataset.mobMore);
      renderMobilier(ctx().r);
      q(
        '#mw-mob-add-' + btn.dataset.mobMore + ' [data-mob-add]:nth-child(' + (before + 1) + ')',
      )?.focus();
      return;
    }
    if (btn.hasAttribute('data-mob-add')) {
      const label = btn.dataset.mobAdd,
        kind = btn.dataset.kind,
        searched = !!btn.closest('#mw-mob-found'),
        // Hotte, plaque, chauffe-eau : ceux des anciens relevés, notés libres, comptent aussi.
        same =
          label &&
          (ctx().r.meubles || []).find(
            (x) => x.label === label && (x.kind === kind || APPAREILS_FIXES.has(label)),
          );
      // Objet trouvé : le champ se vide et reste prêt pour l'objet suivant.
      if (searched) {
        q('#mw-mob-search').value = '';
        q('#mw-mob-search').focus();
      }
      // Retoucher un meuble déjà noté en compte un de plus, plutôt qu'une seconde ligne.
      if (same) mutate(() => (same.qty = (same.qty > 0 ? same.qty : 1) + 1));
      else {
        const entry = { ...C.item(label, 'u'), qty: 1, kind };
        if (!label || asksFronts(label)) mobEdit = entry.id;
        if (addToList('meubles', entry) && mobEdit === entry.id)
          q('#mw-meubles [data-item-field="' + (label ? 'portes' : 'label') + '"]')?.focus();
      }
      return;
    }
    if (btn.hasAttribute('data-mob-plus') || btn.hasAttribute('data-mob-minus')) {
      const up = btn.hasAttribute('data-mob-plus');
      mutate(() => {
        const r = ctx().r,
          x = findItem(id);
        if (!x) return;
        const n = (x.qty > 0 ? x.qty : 1) + (up ? 1 : -1);
        if (n > 0) x.qty = Math.min(n, 100000);
        else r.meubles = r.meubles.filter((y) => y.id !== id);
      });
      return;
    }
    if (btn.hasAttribute('data-mob-edit')) {
      mobEdit = mobEdit === id ? null : id;
      renderMobilier(ctx().r);
      if (mobEdit) q('#mw-meubles [data-item-field="note"]')?.focus();
      return;
    }
    if (btn.hasAttribute('data-item-kind'))
      return mutate(() => {
        const x = findItem(id);
        if (x) x.kind = x.kind === 'Rattaché' ? 'Libre' : 'Rattaché';
      });
    if (btn.hasAttribute('data-mob-delete')) {
      mobEdit = null;
      return mutate(() => {
        const r = ctx().r;
        r.meubles = r.meubles.filter((y) => y.id !== id);
      });
    }
    if (btn.hasAttribute('data-mob-close')) {
      mobEdit = null;
      renderMobilier(ctx().r);
    }
  });
  q('#mw-mob-search').addEventListener('input', renderMobSearch);
  // Entrée ajoute le premier objet trouvé (ou l'objet tapé s'il n'est pas dans la liste).
  q('#mw-mob-search').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    q('#mw-mob-found [data-mob-add]')?.click();
  });
  // Lignes de la tablette : une seule ouverte par groupe, gardée ouverte après un choix.
  q('#mw-pane-notes').addEventListener('click', (e) => {
    const d = e.target.closest('summary')?.parentElement;
    if (!d?.dataset.fold) return;
    e.preventDefault();
    const { fold, foldKey } = d.dataset;
    notesOpen[fold] = notesOpen[fold] === foldKey ? '' : foldKey;
    syncFolds();
  });
  q('#mw-pane-notes').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    // Tablette, « + Autre » : une quantité simple ; lui donner une action en fait un élément.
    if (btn.dataset.elementAdd && compactTop()) {
      const entry = C.item('', btn.dataset.elementAdd);
      if (addOpen('items', entry)) q('#mw-items .fold[open] [data-item-field="label"]')?.focus();
      return;
    }
    if (btn.dataset.itemSetAction !== undefined) {
      setItemAction(btn.closest('[data-item]').dataset.item, btn.dataset.itemSetAction);
      return;
    }
    if (btn.dataset.itemAdd || btn.dataset.elementAdd) {
      const unit = btn.dataset.itemAdd || btn.dataset.elementAdd,
        list = btn.dataset.elementAdd ? 'elements' : 'items';
      if (
        addToList(list, {
          ...C.item('', unit),
          ...(list === 'elements' ? { action: '' } : {}),
        })
      )
        qa('#mw-' + list + ' [data-item-field="label"]')
          .at(-1)
          ?.focus();
      return;
    }
    if (btn.dataset.meubleAdd) {
      if (addToList('meubles', { ...C.item('', 'u'), qty: 1, kind: btn.dataset.meubleAdd }))
        qa('#mw-meubles [data-item-field="label"]').at(-1)?.focus();
      return;
    }
    if (btn.dataset.elementLabel) {
      addOpen('elements', { ...C.item(btn.dataset.elementLabel, 'u'), action: '' });
      return;
    }
    if (btn.dataset.elementQuick === 'plinthes') {
      const r = ctx().r,
        v = C.plinthes(r);
      if (v === null) return;
      if (
        addOpen('elements', {
          ...C.item('Plinthes', 'ml'),
          qty: v,
          action: '',
          note: 'Périmètre moins les portes',
        })
      )
        message('Plinthes ajoutées : ' + fmt(v) + ' ml.');
      return;
    }
    if (btn.dataset.elementQuick === 'menuiseries') {
      const r = ctx().r;
      const rows = r.openings.map((o) => ({
        ...C.item(o.type + ' (mur ' + o.wall.replace('wall', '') + ')', 'u'),
        qty: o.qty || 1,
        action: '',
        note: fmt(o.width) + ' × ' + fmt(o.height) + ' m',
      }));
      if (addToList('elements', rows))
        message(
          rows.length +
            ' menuiserie' +
            (rows.length > 1 ? 's' : '') +
            ' ajoutée' +
            (rows.length > 1 ? 's' : '') +
            '.',
        );
      return;
    }
    if (btn.hasAttribute('data-item-action')) {
      const id = btn.closest('[data-item]').dataset.item;
      mutate(() => {
        const x = findItem(id);
        const order = ['', ...C.ELEMENT_ACTIONS];
        if (x) x.action = order[(order.indexOf(C.elementAction(x.action)) + 1) % order.length];
      });
      return;
    }
    if (btn.hasAttribute('data-item-kind')) {
      const id = btn.closest('[data-item]').dataset.item;
      mutate(() => {
        const x = findItem(id);
        if (x) x.kind = x.kind === 'Rattaché' ? 'Libre' : 'Rattaché';
      });
      return;
    }
    if (btn.dataset.itemUnit) {
      const id = btn.closest('[data-item]').dataset.item;
      mutate(() => {
        const x = findItem(id);
        if (x) x.unit = btn.dataset.itemUnit;
      });
      return;
    }
    if (btn.dataset.itemDelete) {
      const id = btn.dataset.itemDelete,
        x = findItem(id);
      if (!x) return;
      const empty = !x.label.trim() && x.qty === null && !x.note.trim();
      // Deux appuis pour supprimer une ligne remplie : pas de boîte de dialogue au doigt.
      if (!empty && btn.dataset.armed !== 'true') {
        btn.dataset.armed = 'true';
        btn.classList.add('armed');
        btn.setAttribute('aria-label', 'Appuyer encore pour supprimer');
        message(
          'Appuyez une seconde fois sur la poubelle pour supprimer « ' +
            (x.label || 'cette quantité') +
            ' ».',
        );
        return;
      }
      const list = listOf(id);
      mutate(() => {
        const r = ctx().r;
        r[list] = r[list].filter((y) => y.id !== id);
      });
      message(
        LISTS[list].name[0].toUpperCase() +
          LISTS[list].name.slice(1) +
          ' supprimé' +
          (list === 'items' ? 'e' : '') +
          '.',
      );
    }
  });
}
