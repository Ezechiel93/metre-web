/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Mise en page de la Visite, tablette, suggestions, thème, niveaux et bâtiments.

import { C, area, esc, fmt, q, qa, refreshIcons, root } from './base.js';
import { ctx, openingDrafts, pickSupport, selectedR, tab } from './state.js';
import { ALL_TABS, floorOther, isStair, mutate, navigate, setTab, tabsNow } from './navigation.js';
import { blankRoom } from './free-plan.js';
import { nextRoomOf, requestTab, revealIssue, showStepAlert } from './checks.js';
import { editSusp, renderSusp } from './diagnostics.js';
import { declutterWallLabels } from './plans.js';
import { openOpening, render } from './room.js';
import {
  PEN,
  choicePressed,
  depositSub,
  focusWall,
  setSurfaceAction,
  setWallsAction,
  surfaceActionHtml,
  surfaceChoices,
  surfaceCurrent,
} from './supports.js';
import { editMob, openNote, renderMobilier, renderNotes } from './notes.js';
import { stLevel } from './stair.js';
import {
  STAIR_RAILS,
  renderRailSheet,
  stairShowPlace,
  stairSmokeTodo,
  viewMeasure,
} from './stair-surfaces.js';
import { omForget } from './opening-move.js';
import { currentStep, goStep } from './journey.js';

// ── 0.8.0 : Visite en deux colonnes (validé par AvG sur maquette) ─────────────────────────
// À gauche les quatre blocs de saisie, à droite le plan de la pièce toujours visible avec ce
// qui part au Bureau. Le nom de la pièce devient le titre, l'enfumage passe dans la bande.
const visitGrid = document.createElement('div'),
  visitMain = document.createElement('div'),
  visitPlan = document.createElement('aside');
let planColumn; // initialisé au démarrage (setup)
const planPick = document.createElement('div');
const planLegend = document.createElement('p');
const recap = document.createElement('div');
const prevRoom = document.createElement('button');
const roomPosition = document.createElement('span');
// 0.31.0 (AvG, ergonomie lot 2) : en bas, ‹ et › changent de pièce, le nom de la pièce est au
// milieu et un seul gros bouton mène à la suite. « Terminer la visite » seulement à la dernière.
const nextRoomArrow = document.createElement('button');
const roomNav = document.createElement('div');
// Onglet suivant, toujours au même endroit en bas : la visite se fait d'un bout à l'autre
// sans défiler. Sur le dernier onglet, le bouton « pièce suivante » reprend la main.
const nextTabButton = document.createElement('button');
// --- Tablette tenue en vertical (0.14.0) ---------------------------------------------
// Écran étroit : les étapes de la mission montent dans la ligne du logo (une ligne de moins).
export const narrow = window.matchMedia('(max-width: 900px)');
// Tablette tenue en paysage (0.30.0, AvG) : écran large mais bas (≈ 1000 × 520 une fois
// Chrome affiché). La mise en page PC y laissait 150 px pour travailler : les étapes montent
// dans la ligne du logo, l'enfumage passe sur la ligne du titre et le plan reste visible.
const short = window.matchMedia('(min-width: 901px) and (max-height: 640px)');
export const compactTop = () => narrow.matches || short.matches;
function placeJourney() {
  const top = q('header.top'),
    journey = q('#mw-journey');
  if (!top || !journey) return;
  if (compactTop()) {
    if (journey.parentElement !== top) top.insertBefore(journey, q('.top-actions'));
  } else if (journey.parentElement === top) top.after(journey);
  root.classList.toggle('is-narrow', narrow.matches);
  root.classList.toggle('is-short', short.matches);
  // 0.19.0 (AvG) : sur tablette, bâtiment et niveau se choisissent dans la pastille
  // « Maison · RDC ▾ » (ils prenaient une ligne entière en plus de la pastille).
  const place = q('.side-location'),
    organize = q('.side-panel-content .organize');
  if (place && organize) {
    if (narrow.matches) {
      if (place.parentElement !== organize) organize.querySelector('summary').after(place);
    } else if (place.parentElement === organize) q('#mw-tree').before(place);
  }
}
// ── 0.58.0 (AvG, lot A « un seul langage ») : les mesures s'écrivent 2,80 comme partout.
// Chrome affiche toujours « 2.8 » dans un champ nombre, quelle que soit la langue. Chaque champ
// nombre devient donc un champ texte (marqué data-num) qui AFFICHE la virgule mais dont .value
// rend toujours le point : le reste du code (calculs, pavé, brouillons) ne voit aucune
// différence. Un texte qui n'est pas un nombre se lit '' (comme un champ nombre de Chrome).
// Lu au premier champ (au chargement, un fichier ne fait que déclarer).
let NATIVE_VALUE = null;
const NUM_RE = /^\s*-?(\d+([.,]\d*)?|[.,]\d+)\s*$/;
const numSel = (extra = '', scope = '') =>
  scope + 'input[type="number"]' + extra + ',' + scope + 'input[data-num]' + extra;
const isNumField = (el) => !!el?.matches?.('input[type="number"],input[data-num]');
// Deux décimales pour les mesures au centième (2,80 · 6,00), sauf pendant la frappe au clavier.
function numShow(el, v) {
  const s = String(v ?? '').trim();
  if (!NUM_RE.test(s)) return s;
  const dot = s.replace(',', '.');
  if (el.dataset.num === 'dec2' && document.activeElement !== el && Number.isFinite(Number(dot)))
    return Number(dot).toFixed(2).replace('.', ',');
  return dot.replace('.', ',');
}
function numify(el) {
  if (el.dataset.num || el.type !== 'number') return;
  NATIVE_VALUE ||= Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const raw = NATIVE_VALUE.get.call(el);
  el.dataset.num = el.getAttribute('step') === '0.01' ? 'dec2' : '1';
  el.type = 'text';
  if (!el.getAttribute('inputmode')) el.setAttribute('inputmode', 'decimal');
  el.setAttribute('autocomplete', 'off');
  el.spellcheck = false;
  Object.defineProperty(el, 'value', {
    configurable: true,
    get() {
      const s = NATIVE_VALUE.get.call(this);
      // Forme canonique, comme un champ nombre : « 3,50 » se lit « 3.5 ».
      return NUM_RE.test(s) ? String(Number(s.trim().replace(',', '.'))) : '';
    },
    set(v) {
      NATIVE_VALUE.set.call(this, numShow(this, v));
    },
  });
  NATIVE_VALUE.set.call(el, numShow(el, raw));
  // Comme un champ nombre : les lettres ne s'écrivent pas.
  el.addEventListener('beforeinput', (e) => {
    if (e.data && /[^\d.,\s-]/.test(e.data)) e.preventDefault();
  });
}
function numifyAll(scope = document) {
  scope.querySelectorAll?.('input[type="number"]').forEach(numify);
}
function setupNumbers() {
  numifyAll();
  new MutationObserver((list) => {
    for (const m of list)
      for (const n of m.addedNodes)
        if (n.nodeType === 1) n.matches('input[type="number"]') ? numify(n) : numifyAll(n);
  }).observe(document.body, { childList: true, subtree: true });
  // Fin de frappe au clavier (PC) : 2,8 devient 2,80.
  document.addEventListener(
    'blur',
    (e) => e.target?.dataset?.num === 'dec2' && (e.target.value = e.target.value),
    true,
  );
}
// Clavier « Suivant » sur les mesures (l'Entrée enchaîne déjà les champs).
const markNext = () =>
  qa(numSel(':not([enterkeyhint])')).forEach((n) => n.setAttribute('enterkeyhint', 'next'));
// Clavier ouvert : l'appli cache le haut et la barre du bas, et garde le champ tapé visible
// juste au-dessus du clavier, avec le plan au-dessus.
const typing = (el) =>
  !!el &&
  root.contains(el) &&
  (el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'file'].includes(el.type)));
let fullHeight; // initialisé au démarrage (setup)
let fullWidth; // initialisé au démarrage (setup)
function keyboardCheck() {
  const vv = window.visualViewport,
    h = Math.min(vv?.height || window.innerHeight, window.innerHeight);
  if (window.innerWidth !== fullWidth) {
    fullWidth = window.innerWidth;
    fullHeight = h;
  }
  const focused = typing(document.activeElement);
  if (!focused) fullHeight = Math.max(fullHeight, h);
  const open = compactTop() && ((focused && fullHeight - h > 150) || !pad.hidden);
  if (open === root.classList.contains('kb-open')) return;
  // 0.34.0 (AvG, point 10) : ouvrir ou fermer le clavier masque ou remet l'en-tête au-dessus
  // du champ, et la page sautait. Le champ en cours (ou le dernier touché) reste à sa place.
  const anchor = focused ? document.activeElement : lastField,
    before = anchor?.isConnected && anchor.offsetParent ? anchor.getBoundingClientRect().top : null;
  root.classList.toggle('kb-open', open);
  if (open) requestAnimationFrame(() => keepFieldVisible(document.activeElement));
  else if (before !== null && anchor.offsetParent)
    window.scrollBy(0, anchor.getBoundingClientRect().top - before);
}
let lastField = null;
function keepFieldVisible(el) {
  // 0.83.0 : champ d'une fenêtre (« Mes coûts ») : c'est elle qui défile, pas la page.
  const dlg = !pad.hidden && el?.closest('dialog');
  if (dlg) {
    const over = el.getBoundingClientRect().bottom - (window.innerHeight - padHeight() - 16);
    if (over > 0) dlg.scrollTop += over;
    return;
  }
  if (!el || !root.classList.contains('kb-open') || root.classList.contains('note-mode')) return;
  // Hauteur de l'en-tête collé en haut : le plan d'une ouverture se colle juste dessous.
  root.style.setProperty('--kb-context-h', (q('.workspace-context')?.offsetHeight || 48) + 'px');
  // 0.34.0 (AvG, point 10) : on ne fait défiler que si le champ est caché (sous le clavier
  // ou sous l'en-tête collé), et juste ce qu'il faut. Avant, chaque champ touché était
  // ramené en bas de l'écran : la page montait ou descendait à chaque toucher.
  // 0.39.0 (AvG) : pour une ouverture, on garde aussi le choix du mur visible sous le plan.
  const form = el.closest('#mw-opening-form'),
    near = form?.querySelector('#mw-opening-wall')?.closest('label'),
    box = (el.closest('label') || el).getBoundingClientRect(),
    bottom = (window.visualViewport?.height || window.innerHeight) - padHeight() - 12,
    stuck = ['.workspace-context', root.classList.contains('is-opening') && '.visit-plan .plan-box']
      .filter(Boolean)
      .map((sel) => q(sel)?.getBoundingClientRect().bottom || 0),
    top = Math.max(0, ...stuck) + 8;
  const nb = near?.offsetParent ? near.getBoundingClientRect() : null,
    first = nb && box.bottom - nb.top <= bottom - top ? Math.min(nb.top, box.top) : box.top;
  if (box.bottom > bottom) window.scrollBy(0, box.bottom - bottom);
  else if (first < top) window.scrollBy(0, first - top);
}
// 0.73.3 : premier toucher après une saisie. Quitter un champ valide sa valeur, ce qui redessine
// les boutons et peut faire bouger la page ; si cela arrive entre l'appui et le clic, le bouton
// visé n'est plus sous le doigt et le toucher est perdu. On valide donc au moment du clic.
const tapTarget = (e) => {
  const b = e.target.closest?.('button, summary');
  if (!b || pad.contains(b)) return null;
  // Mode note : les constats gardent la note active (voir setupNoteMode).
  if (root.classList.contains('note-mode') && b.closest('label')?.contains(q('#mw-room-notes')))
    return null;
  return b;
};
function setupFirstTap() {
  root.addEventListener(
    'mousedown',
    (e) => {
      if ((typing(document.activeElement) || !pad.hidden) && tapTarget(e)) e.preventDefault();
    },
    true,
  );
  root.addEventListener(
    'click',
    (e) => {
      if (!tapTarget(e)) return;
      if (!pad.hidden) {
        padCommit();
        padClose();
      }
      if (typing(document.activeElement)) document.activeElement.blur();
    },
    true,
  );
}
// Le mur en cours de saisie est marqué sur le plan.
let wallInFocus = '';
// Longueur = murs A et C, largeur = murs B et D (rectangle) ; sinon la lettre du champ.
function wallOf(el) {
  // Ouverture en cours : son mur reste marqué sur le plan pendant toute la saisie.
  if (el?.closest?.('#mw-opening-form')) return q('#mw-opening-wall').value.slice(4);
  if (el?.id === 'mw-l') return 'AC';
  if (el?.id === 'mw-w') return 'BD';
  const v = el?.dataset?.freeLength ?? el?.dataset?.lWall ?? el?.dataset?.quadWall;
  return v === undefined ? '' : String.fromCharCode(65 + Number(v));
}
function paintWall() {
  qa('#mw-plan text, #mw-free-canvas text').forEach((t) => {
    const s = t.textContent.trim(),
      on = [...wallInFocus].some((l) => s === l || (/^[A-Z][\s·]/.test(s) && s[0] === l));
    t.classList.toggle('wall-focus', on);
  });
}
function markWall(el) {
  const w = wallOf(el);
  if (w === wallInFocus) return;
  wallInFocus = w;
  paintWall();
}
// Reprise en un toucher de la pièce précédente : rien n'est rempli d'office (AvG).
const heightSuggest = document.createElement('div');
const smokeSuggest = document.createElement('div');
// Pièce la plus proche avant celle-ci (même niveau) qui a déjà la valeur voulue.
function previousWith(test) {
  const { f, r } = ctx();
  if (!f || !r) return null;
  const i = f.rooms.findIndex((x) => x.id === r.id);
  for (let j = i - 1; j >= 0; j--) if (test(f.rooms[j])) return f.rooms[j];
  return null;
}
function suggestButton(attr, value, text, from) {
  return (
    '<button type="button" data-suggest-' +
    attr +
    '="' +
    value +
    '" class="chip cursor-interaction">' +
    text +
    ' comme « ' +
    esc(from.name || 'pièce précédente') +
    ' »</button>'
  );
}
export function renderSuggestions(r) {
  const hFrom =
    !(r.h > 0) && r.shape !== 'facade'
      ? previousWith((x) => x.h > 0 && x.shape !== 'facade')
      : null;
  heightSuggest.hidden = !hFrom;
  heightSuggest.innerHTML = hFrom
    ? suggestButton('height', hFrom.h, fmt(hFrom.h) + ' m', hFrom)
    : '';
  const sFrom = r.enfumage === undefined ? previousWith((x) => Number.isInteger(x.enfumage)) : null;
  smokeSuggest.hidden = !sFrom || !smokeShown(ctx().p, r);
  smokeSuggest.innerHTML = sFrom
    ? suggestButton('smoke', sFrom.enfumage, esc(C.ENFUMAGE[sFrom.enfumage]), sFrom)
    : '';
}
export let pickedWall = null;
export function unpickWall() {
  pickedWall = null;
}
// Ouverture en cours sur tablette : le plan, petit, est recadré sur la pièce (sans marges).
function fitPlan(svg, fresh = false) {
  // #mw-plan est redessiné avec son propre cadre : on le reprend comme cadre complet.
  if (fresh && svg.id === 'mw-plan') delete svg.dataset.fullBox;
  // 0.63.0 : onglet Ouvertures, le plan reste en haut, petit et recadré ; couché, clavier ouvert.
  const crop = matchMedia('(max-width: 900px)').matches
    ? root.dataset.tab === 'openings'
    : root.classList.contains('is-opening') &&
      root.classList.contains('is-short') &&
      root.classList.contains('kb-open');
  if (!crop) {
    if (svg.dataset.fullBox) svg.setAttribute('viewBox', svg.dataset.fullBox);
    delete svg.dataset.fullBox;
    return;
  }
  if (!svg.getClientRects().length) return;
  let box = null;
  for (const n of svg.children) {
    if (
      n.tagName === 'defs' ||
      (n.tagName === 'rect' && /url\(/.test(n.getAttribute('fill') || ''))
    )
      continue;
    const b = n.getBBox?.();
    if (!b || (!b.width && !b.height)) continue;
    box = box
      ? [
          Math.min(box[0], b.x),
          Math.min(box[1], b.y),
          Math.max(box[2], b.x + b.width),
          Math.max(box[3], b.y + b.height),
        ]
      : [b.x, b.y, b.x + b.width, b.y + b.height];
  }
  if (!box) return;
  if (!svg.dataset.fullBox) svg.dataset.fullBox = svg.getAttribute('viewBox') || '';
  const m = 14;
  svg.setAttribute(
    'viewBox',
    [box[0] - m, box[1] - m, box[2] - box[0] + 2 * m, box[3] - box[1] + 2 * m]
      .map(Math.round)
      .join(' '),
  );
}
// Longueurs des petits murs dont l'étiquette ne garde que la lettre (0.34.0).
const shortLengths = document.createElement('p');
function showShortLengths(svg) {
  if (svg.closest('[hidden]') || !svg.getClientRects().length) return;
  const list = declutterWallLabels(svg);
  shortLengths.hidden = !list.length;
  shortLengths.innerHTML = list.map(([k, v]) => '<b>' + esc(k) + '</b> ' + esc(v)).join(' · ');
}
export function renderVisitAside(r) {
  visitPlan.hidden = !r;
  if (!r) return;
  visitGrid.style.setProperty(
    '--visit-sticky',
    (q('.workspace-context')?.offsetHeight || 140) + 12 + 'px',
  );
  const { f } = ctx(),
    i = f.rooms.findIndex((x) => x.id === r.id);
  const before = f.rooms[i - 1],
    after = f.rooms[i + 1];
  // Classe plutôt que hidden : la flèche absente garde sa place (les autres ne bougent pas).
  prevRoom.classList.toggle('is-off', !before);
  nextRoomArrow.classList.toggle('is-off', !after);
  prevRoom.disabled = !before;
  nextRoomArrow.disabled = !after;
  prevRoom.setAttribute('aria-label', before ? 'Pièce précédente : ' + before.name : '');
  nextRoomArrow.setAttribute('aria-label', after ? 'Pièce suivante : ' + after.name : '');
  prevRoom.title = prevRoom.getAttribute('aria-label');
  nextRoomArrow.title = nextRoomArrow.getAttribute('aria-label');
  const name = document.createElement('strong'),
    count = document.createElement('small');
  name.textContent = r.name || 'Pièce sans nom';
  count.textContent = 'Pièce ' + (i + 1) + ' sur ' + f.rooms.length;
  roomPosition.replaceChildren(name, count);
  renderRoomBar(r);
  // 0.19.0 (AvG) : une ligne par surface et par action, comme au Bureau ; plus de total
  // « À nettoyer » qui additionnait sol, murs et plafond.
  const { p: rp, b: rb } = ctx(),
    recapLines = C.devisRoomLines(rp, rb, f, r).filter(
      (l) => l.categorie === 'À nettoyer' || l.categorie === 'À déposer',
    );
  q('#mw-recap-lines').innerHTML = recapLines.length
    ? recapLines
        .map(
          (l) =>
            '<div class="' +
            (l.categorie === 'À déposer' ? 'is-remove' : 'is-clean') +
            '"><dt>' +
            esc(l.libelle) +
            ' · ' +
            (l.categorie === 'À déposer' ? 'déposer' : 'décontaminer') +
            '</dt><dd>' +
            area(l.quantite === null ? NaN : l.quantite) +
            '</dd></div>',
        )
        .join('')
    : '<div class="is-empty"><dt>Rien à décontaminer ni à déposer pour l’instant</dt></div>';
  const pl = C.plinthes(r),
    plRow = q('#mw-recap-plinths').closest('div');
  if (r.shape === 'stair') {
    // Cage d'escalier : garde-corps et main courante à la place des plinthes.
    const st = C.measure(r).stair;
    plRow.querySelector('dt').textContent = 'Garde-corps · main courante';
    q('#mw-recap-plinths').textContent =
      (st.guard ? fmt(st.guard) + ' ml' : '—') + ' · ' + (st.rail ? fmt(st.rail) + ' ml' : '—');
  } else {
    plRow.querySelector('dt').textContent = 'Plinthes (calculées)';
    q('#mw-recap-plinths').textContent = pl === null ? '—' : fmt(pl) + ' ml';
  }
  if (pickedWall && !r.surfaces[pickedWall]) pickedWall = null;
  qa('[data-surface-key]').forEach((n) =>
    n.classList.toggle('is-picked', n.dataset.surfaceKey === pickedWall),
  );
  // 0.20.0 (AvG) : toucher un mur ouvre sa fiche : action, revêtement, + porte, + fenêtre.
  const pickedRow = pickedWall ? C.measure(r).rows?.find((x) => x.key === pickedWall) : null;
  q('#mw-plan-pick').classList.toggle('is-open', !!pickedRow);
  q('#mw-plan-pick').innerHTML = pickedRow
    ? '<div class="wall-card-head"><strong>' +
      esc(pickedRow.label) +
      '</strong> <span>' +
      area(pickedRow.zones.every((z) => z.valid) ? pickedRow.net : NaN) +
      '</span><button type="button" class="wall-card-close" data-plan-close aria-label="Fermer la fiche du mur">×</button></div>' +
      surfaceActionHtml(pickedRow).replace(/<div class="surface-parts"[\s\S]*$/, '') +
      '<button type="button" class="wall-card-finish' +
      (pickedRow.zones.some((z) => !z.finish) ? ' is-todo' : '') +
      '" data-plan-finish>' +
      esc(
        pickedRow.zones
          .map((z) => [z.support, z.finish].filter(Boolean).join(' · '))
          .filter(Boolean)
          .join(' / ') || 'Revêtement ?',
      ) +
      ' ›</button><div class="wall-card-add"><button type="button" data-plan-new="Porte">+ Porte</button><button type="button" data-plan-new="Fenêtre">+ Fenêtre</button></div>'
    : r.shape === 'facade' || blankRoom(r) || (r.shape === 'free' && !r.free?.closed)
      ? ''
      : 'Touchez un mur du plan pour régler son traitement ou y ajouter une porte ou une fenêtre.';
  q('#mw-plan-legend').hidden =
    r.shape === 'facade' || blankRoom(r) || (r.shape === 'free' && !r.free?.closed);
}
function planPickClick(e) {
  const hit = e.target.closest('[data-plan-pick]');
  if (!hit) return;
  pickedWall = pickedWall === hit.dataset.planPick ? null : hit.dataset.planPick;
  if (pickedWall) omForget();
  // Ouverture en cours de saisie : le mur touché devient son mur (comme l'ancien repère).
  if (!q('#mw-opening-form').hidden && pickedWall) {
    q('#mw-opening-wall').value = pickedWall;
    q('#mw-opening-wall').dispatchEvent(new Event('change', { bubbles: true }));
  }
  render();
}
function scrollToSection(value) {
  requestTab(value);
}

export function validateExport(p) {
  const pending = C.roomsIn(p).find((r) => openingDrafts[r.id]);
  if (pending && pending.id !== ctx().r?.id) {
    for (const b of p.buildings)
      for (const f of b.floors) if (f.rooms.includes(pending)) navigate(b.id, f.id, pending.id);
    setTab('openings');
  }
  if (!q('#mw-opening-form').hidden) {
    showStepAlert([
      {
        step: 'openings',
        field: '#mw-opening-submit',
        message: 'Une ouverture est en cours : ajoutez-la ou annulez sa saisie avant l’export.',
      },
    ]);
    return false;
  }
  for (const b of p.buildings)
    for (const f of b.floors)
      for (const r of f.rooms)
        for (const step of ['geometry', 'openings', 'surfaces']) {
          const errors = C.stepIssues(r, step);
          if (errors.length) {
            navigate(b.id, f.id, r.id);
            showStepAlert(errors.map((e) => ({ ...e, message: r.name + ' : ' + e.message })));
            return false;
          }
        }
  return true;
}

export function smokeShown(p, r) {
  const s = C.missionOf(p).sinistres;
  return (
    !s.includes('Dégât des eaux') || s.includes('Suies / incendie') || Number.isInteger(r?.enfumage)
  );
}
// 0.18.0 (AvG) : sinistre classé incendie → rappel pour chaque pièce sans niveau d'enfumage,
// en lien qui mène aux boutons du niveau. Jamais bloquant pour l'export.
export const SMOKE_CIBLE = { smoke: true },
  SMOKE_CLASS = ['s0', 's1', 's2', 's3', 's4'];
export const smokeMissing = (p, r) =>
  (r.shape === 'stair' ? !!stairSmokeTodo(r) : !Number.isInteger(r.enfumage)) &&
  C.missionOf(p).sinistres.includes('Suies / incendie');
// ── 0.10.2 : tout ce qui est « à préciser » mène au champ (demande AvG) ─────────────────
// Bonne pièce, bon onglet, éditeur ouvert, curseur dans le champ, champ surligné.
function firstIssue(r) {
  for (const step of ['geometry', 'openings', 'surfaces']) {
    const e = C.stepIssues(r, step);
    if (e.length) return e[0];
  }
  if (!C.measure(r).valid)
    return { step: 'geometry', field: r.shape === 'free' ? '#mw-free-canvas' : '#mw-l' };
  for (const list of ['meubles', 'elements', 'items']) {
    const x = (r[list] || []).find((x) => x.qty === null);
    if (x) return cibleIssue(r, { list, id: x.id });
  }
  return null;
}
function cibleIssue(r, c) {
  if (r.shape === 'stair') stairShowPlace(r, c);
  if (c.smoke)
    return r.shape === 'stair'
      ? { step: 'geometry', field: '#mw-stair :is([data-st-smoke-open], [data-st-smoke])' }
      : { field: '#mw-smoke button' };
  if (c.surface) {
    const z = r.surfaces?.[c.surface]?.zones?.[c.index || 0] || {};
    return {
      step: 'surfaces',
      surface: c.surface,
      index: c.index || 0,
      zoneField: !String(z.finish || '').trim() ? 'finish' : 'support',
    };
  }
  if (c.list === 'suspicions')
    return { step: 'surfaces', susp: c.id, field: '#mw-susp-edit [data-susp-set="suite"]' };
  if (c.list === 'meubles')
    return { step: 'mobilier', mob: c.id, field: '#mw-meubles [data-item-field="qty"]' };
  if (c.list)
    return {
      step: 'notes',
      item: c.id,
      field: '[data-item="' + CSS.escape(c.id) + '"] [data-item-field="qty"]',
    };
  return null;
}
export function flashField(el) {
  if (!el) return;
  const box = el.closest('label, .item-row, .mob-edit, .smoke-block') || el;
  el.scrollIntoView({ block: 'center' });
  el.focus({ preventScroll: true });
  if (el.matches('input:not([type=checkbox]), textarea')) el.select?.();
  box.classList.remove('fix-flash');
  void box.offsetWidth;
  box.classList.add('fix-flash');
  setTimeout(() => box.classList.remove('fix-flash'), 2600);
}
function goFix(bid, fid, rid, cible) {
  if (bid) navigate(bid, fid, rid);
  if (currentStep() !== 'visite') goStep('visite');
  const r = ctx().r;
  if (!r) return;
  const issue = (cible && cibleIssue(r, cible)) || firstIssue(r) || { step: 'geometry' };
  if (issue.item) {
    openNote('item', issue.item);
    renderNotes(ctx().r, C.measure(ctx().r));
    refreshIcons();
  }
  if (issue.mob) {
    editMob(issue.mob);
    renderMobilier(r);
  }
  if (issue.susp) {
    editSusp(issue.susp);
    renderSusp(r);
  }
  flashField(revealIssue(issue));
}
export const fixAttrs = (b, f, r, cible) =>
  ' data-fix data-bid="' +
  b.id +
  '" data-fid="' +
  f.id +
  '" data-rid="' +
  r.id +
  '"' +
  (cible ? ' data-cible="' + esc(JSON.stringify(cible)) + '"' : '');
function roomPill(m, r) {
  // Cage d'escalier : « complet » quand chaque niveau est relevé, sinon « en cours ».
  if (r?.shape === 'stair')
    return r.stair.levels.every((lv) => C.stairLevelState(r, lv) === 'fait')
      ? '<span class="room-pill ok">complet</span>'
      : '<span class="room-pill warn">en cours</span>';
  if (m.error) return '<span class="room-pill">à saisir</span>';
  if (!m.valid || m.estimated || m.warning)
    return '<span class="room-pill warn">à confirmer</span>';
  return '<span class="room-pill ok">complet</span>';
}
const SUN =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z"/></svg>';
export let darkQuery; // initialisé au démarrage (setup)
// Affichage réellement visible : choix forcé, sinon réglage du système.
export function effectiveTheme() {
  const cur = window.MetreTheme ? window.MetreTheme.get() : 'auto';
  return cur === 'auto' ? (darkQuery?.matches ? 'dark' : 'light') : cur;
}
export function renderTheme() {
  const cur = window.MetreTheme ? window.MetreTheme.get() : 'auto';
  q('#mw-theme-auto')?.setAttribute('aria-pressed', String(cur === 'auto'));
  const dark = effectiveTheme() === 'dark',
    btn = q('#mw-theme-toggle');
  if (!btn) return;
  btn.querySelector('.theme-toggle-icon').innerHTML = dark ? SUN : MOON;
  btn.querySelector('.theme-toggle-text').textContent = dark ? 'Clair' : 'Sombre';
  btn.setAttribute('aria-label', dark ? 'Passer en affichage clair' : 'Passer en affichage sombre');
  btn.dataset.tooltip = dark ? 'Passer en clair' : 'Passer en sombre';
}
export let askPlace = null;
export function askPlaceName(field) {
  askPlace = field;
}
// Ouvre « Niveaux et bâtiments » sur le champ demandé : on demande le nom, sans l'imposer.
export function showPlaceFields(selector) {
  const box = q('.organize');
  if (box) box.open = true;
  q(selector).scrollIntoView({ block: 'nearest' });
  q(selector).focus();
}
// Niveaux nommés par une liste (Sous-sol, RDC, Combles…) ou « Autre » en texte libre. Le bâtiment
// n'est qu'une option avancée (maison + dépendance, résidence) : rien ne suppose un immeuble.
const FLOOR_PRESETS = [
  'Sous-sol',
  'Rez-de-chaussée',
  '1er étage',
  '2e étage',
  '3e étage',
  'Combles',
  'Extérieur',
];
export function renderPlacePanel() {
  const { p, b, f } = ctx();
  const preset = !f?.name || FLOOR_PRESETS.includes(f.name);
  const other = !!f && (floorOther || !preset);
  q('#mw-floor-preset').value = other ? '__autre' : f?.name || '';
  q('#mw-floor-preset').disabled = !f;
  q('.floor-other').hidden = !other;
  if (document.activeElement !== q('#mw-floor-name')) q('#mw-floor-name').value = f?.name || '';
  const several = (p?.buildings || []).length > 1;
  q('.editable-building').hidden = !several;
  q('#mw-copy-building').hidden = !several;
  q('#mw-delete-building').hidden = !several;
  q('#mw-delete-floor').hidden = (b?.floors || []).length < 2;
  q('.building-advanced .advanced-help').hidden = several;
  q('#mw-place-hint').textContent = [
    several ? placeLabel(p.buildings, b, 'Bâtiment') : '',
    f?.name || ((b?.floors || []).length > 1 ? placeLabel(b.floors, f, 'Niveau') : ''),
  ]
    .filter(Boolean)
    .join(' · ');
}
// Libellé affiché d'un bâtiment ou d'un étage sans nom (rien n'est enregistré).
export function placeLabel(list, x, kind) {
  return x?.name || kind + ' ' + ((list || []).indexOf(x) + 1);
}
export function renderTree() {
  const { p, b, f } = ctx();
  q('#mw-building-select').innerHTML = (p?.buildings || [])
    .map(
      (x) =>
        '<option value="' + x.id + '">' + esc(placeLabel(p.buildings, x, 'Bâtiment')) + '</option>',
    )
    .join('');
  q('#mw-building-select').value = b?.id || '';
  q('#mw-building-select').disabled = !b;
  q('#mw-floor-select').innerHTML = (b?.floors || [])
    .map(
      (x) => '<option value="' + x.id + '">' + esc(placeLabel(b.floors, x, 'Niveau')) + '</option>',
    )
    .join('');
  q('#mw-floor-select').value = f?.id || '';
  q('#mw-floor-select').disabled = !f;
  // Un seul bâtiment ou un seul étage : pas de liste à choisir, l'en-tête de la pièce suffit.
  q('#mw-building-select').hidden = (p?.buildings || []).length < 2;
  q('#mw-floor-select').hidden = (b?.floors || []).length < 2;
  q('.side-location').hidden = q('#mw-building-select').hidden && q('#mw-floor-select').hidden;
  renderPlacePanel();
  q('#mw-copy-building').dataset.bid = b?.id || '';
  q('#mw-copy-building').disabled = !b;
  q('#mw-copy-floor').dataset.bid = b?.id || '';
  q('#mw-copy-floor').dataset.fid = f?.id || '';
  q('#mw-copy-floor').disabled = !f;
  q('#mw-tree').innerHTML =
    '<div class="room-list">' +
    (f?.rooms || [])
      .map((r) => {
        const m = C.measure(r);
        return (
          '<button class="room-link cursor-interaction' +
          (r.id === selectedR ? ' active' : '') +
          '" data-action="select-room" data-bid="' +
          b.id +
          '" data-fid="' +
          f.id +
          '" data-rid="' +
          r.id +
          '"' +
          (r.id === selectedR ? ' aria-current="page"' : '') +
          '><span class="room-name">' +
          esc(r.name) +
          '</span><span class="room-meta"><small>' +
          (r.shape === 'stair'
            ? m.stair.steps
              ? m.stair.steps + ' marches'
              : r.stair.levels.length + ' niveaux'
            : fmt(r.shape === 'facade' ? m.wallNet : m.area) +
              (r.shape === 'facade' ? ' m² de mur' : ' m²')) +
          '</small>' +
          (m.error || !m.valid || m.estimated || m.warning
            ? roomPill(m).replace(
                '<span class="room-pill',
                '<span role="link" title="Aller à ce qui manque"' +
                  fixAttrs(b, f, r) +
                  ' class="room-pill is-fix',
              )
            : roomPill(m, r)) +
          (smokeMissing(ctx().p, r)
            ? '<span role="link" title="Niveau d’enfumage à renseigner (sinistre incendie)"' +
              fixAttrs(b, f, r, SMOKE_CIBLE) +
              ' class="room-pill smoke-todo is-fix">enfumage ?</span>'
            : '') +
          '</span></button>'
        );
      })
      .join('') +
    '</div>';
  const t = f ? C.totals(f) : null;
  // 0.19.0 (AvG) : jamais d'addition entre pièces ; la colonne ne compte que les pièces.
  const measured = (f?.rooms || []).map(C.measure).filter((m) => !m.error && m.valid);
  const pending = (t?.count || 0) - measured.length;
  q('#mw-floor-count').textContent =
    (t?.count || 0) +
    (f?.rooms.some((room) => room.shape === 'facade') ? ' élément' : ' pièce') +
    (t?.count > 1 ? 's' : '') +
    (pending > 0 ? ' · ' + pending + ' à saisir' : '');
  q('#mw-tree .room-link.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
// 0.33.0 (AvG, ergonomie lot 5) : sur écran tactile, chaque choix de la visite est confirmé
// sans relire : petite coche verte en bas (« ✓ Plafond : Nettoyer ») et courte vibration.
const tapOk = document.createElement('div');
const coarse = window.matchMedia('(pointer: coarse)');
let tapOkTimer = 0;
function tapLabel(btn) {
  let text = (btn.textContent || '').replace(/^\+\s*/, '').trim();
  if (btn.closest('.deposit-sub')) text = 'Déposer ' + text.toLowerCase();
  if (btn.matches('[data-smoke]')) return 'Enfumage : ' + text;
  if (btn.matches('[data-walls-action]')) return 'Murs : ' + text;
  if (btn.matches('[data-surface-action]')) {
    const tile = btn.closest('[data-surface-key]'),
      name =
        tile?.querySelector('label')?.textContent.trim() ||
        btn.closest('#mw-act-sheet')?.dataset.name ||
        (btn.closest('#mw-plan-pick') &&
          q('#mw-plan-pick h3, #mw-plan-pick strong')?.textContent.trim());
    return (name ? name + ' : ' : '') + text;
  }
  if (btn.matches('[data-mob-add]')) return text === 'Autre…' ? '' : text + ' ajouté';
  if (btn.matches('[data-constat]'))
    return (btn.getAttribute('aria-pressed') === 'true' ? 'Retiré : ' : 'Noté : ') + text;
  return '';
}
function confirmTap(e) {
  if (!coarse.matches || root.dataset.step !== 'visite') return;
  const btn = e.target.closest(
    '[data-smoke], [data-walls-action], [data-surface-action], [data-mob-add], [data-constat]',
  );
  const label = btn && tapLabel(btn);
  if (!label) return;
  navigator.vibrate?.(15);
  tapOk.textContent = '✓ ' + label;
  tapOk.hidden = false;
  clearTimeout(tapOkTimer);
  tapOkTimer = setTimeout(() => (tapOk.hidden = true), 1400);
}
export function setupVisit() {
  tapOk.id = 'mw-tap-ok';
  tapOk.className = 'tap-ok';
  tapOk.setAttribute('role', 'status');
  tapOk.hidden = true;
  root.append(tapOk);
  root.addEventListener('click', confirmTap);
  visitGrid.className = 'visit-grid';
  visitMain.className = 'visit-main';
  visitPlan.className = 'visit-plan';
  visitPlan.id = 'mw-visit-plan';
  visitPlan.setAttribute('aria-label', 'Plan de la pièce');
  q('#mw-pane-geometry').before(visitGrid);
  visitGrid.append(visitMain, visitPlan);
  ALL_TABS.forEach((k) => visitMain.append(q('#mw-pane-' + k)));
  planColumn = q('.plan-box').parentElement;
  visitPlan.append(...planColumn.children);
  planColumn.remove();
  planPick.id = 'mw-plan-pick';
  planPick.className = 'plan-pick';
  q('#mw-plan').closest('.plan-box').append(planPick);
  shortLengths.id = 'mw-plan-lengths';
  shortLengths.className = 'plan-lengths';
  shortLengths.hidden = true;
  planPick.before(shortLengths);
  planLegend.id = 'mw-plan-legend';
  planLegend.className = 'plan-legend';
  planLegend.innerHTML =
    '<span class="is-nettoyer">décontaminer</span><span class="is-deposer">déposer</span><span class="is-mixte">déposer une partie</span><span class="is-depnet">déposer + décontaminer</span><span class="is-rien">rien</span><span class="is-todo">revêtement à préciser</span>';
  planPick.before(planLegend);
  recap.className = 'visit-recap';
  recap.innerHTML =
    '<h3>Ce qui part au Bureau</h3><dl id="mw-recap-lines"></dl><dl><div><dt>Plinthes (calculées)</dt><dd id="mw-recap-plinths">—</dd></div></dl>';
  visitPlan.append(recap);
  q('.room-title').prepend(q('#mw-room-name'));
  q('#mw-room-name').setAttribute('aria-label', 'Nom de la pièce');
  q('.room-identity').remove();
  // 0.63.0 (AvG 21/12) : dire où l'on change le nom, sans changer le menu. Feuille « Pièces » :
  // un titre au-dessus du champ et un au-dessus de la liste ; ailleurs, un crayon à côté du nom.
  const nameHint = document.createElement('label'),
    namePen = document.createElement('button'),
    listHint = document.createElement('p');
  nameHint.className = 'room-name-hint';
  nameHint.htmlFor = 'mw-room-name';
  nameHint.textContent = 'Nom de cette pièce';
  namePen.type = 'button';
  namePen.id = 'mw-room-name-pen';
  namePen.className = 'room-name-pen cursor-interaction';
  namePen.innerHTML = PEN;
  namePen.title = 'Changer le nom de la pièce';
  namePen.setAttribute('aria-label', namePen.title);
  namePen.addEventListener('click', editRoomName);
  q('.room-title').prepend(nameHint);
  q('#mw-room-name').after(namePen);
  listHint.className = 'room-list-hint';
  listHint.textContent = 'Aller à une autre pièce';
  q('#mw-tree').before(listHint);
  q('.workspace-context .room-metrics').after(q('.smoke-block'));
  prevRoom.type = 'button';
  prevRoom.id = 'mw-prev-room';
  prevRoom.className = 'room-arrow cursor-interaction';
  prevRoom.textContent = '‹';
  roomPosition.id = 'mw-room-position';
  nextRoomArrow.type = 'button';
  nextRoomArrow.id = 'mw-next-room-arrow';
  nextRoomArrow.className = 'room-arrow cursor-interaction';
  nextRoomArrow.textContent = '›';
  roomNav.className = 'room-nav';
  roomNav.append(prevRoom, roomPosition, nextRoomArrow);
  q('#mw-next-room-bar').prepend(roomNav);
  nextRoomArrow.addEventListener('click', () => {
    const next = nextRoomOf(),
      { b, f } = ctx();
    if (!next) return;
    navigate(b.id, f.id, next.id);
    requestTab('geometry');
  });
  prevRoom.addEventListener('click', () => {
    const { b, f, r } = ctx();
    const i = f.rooms.findIndex((x) => x.id === r.id);
    if (i > 0) {
      navigate(b.id, f.id, f.rooms[i - 1].id);
      requestTab('geometry');
    }
  });
  nextTabButton.type = 'button';
  nextTabButton.id = 'mw-next-tab';
  nextTabButton.className = 'primary cursor-interaction';
  q('#mw-next-room-bar').append(nextTabButton);
  nextTabButton.addEventListener('click', () =>
    requestTab(tabsNow()[Math.min(tabsNow().indexOf('notes'), tabsNow().indexOf(tab) + 1)]),
  );
  placeJourney();
  narrow.addEventListener?.('change', placeJourney);
  short.addEventListener?.('change', placeJourney);
  markNext();
  new MutationObserver(markNext).observe(q('#mw-pane-geometry'), {
    childList: true,
    subtree: true,
  });
  fullHeight = window.visualViewport?.height || window.innerHeight;
  fullWidth = window.innerWidth;
  window.visualViewport?.addEventListener('resize', keyboardCheck);
  window.addEventListener('resize', keyboardCheck);
  setupPad();
  setupNumbers();
  root.addEventListener('focusin', (e) => {
    if (typing(e.target)) lastField = e.target;
    keyboardCheck();
    if (root.classList.contains('kb-open')) requestAnimationFrame(() => keepFieldVisible(e.target));
    markWall(e.target);
  });
  setupFirstTap();
  root.addEventListener('focusout', () =>
    setTimeout(() => {
      keyboardCheck();
      markWall(document.activeElement);
    }, 60),
  );
  ['#mw-plan', '#mw-free-canvas'].forEach((sel) => {
    const svg = q(sel);
    if (svg)
      new MutationObserver(() => {
        showShortLengths(svg);
        if (wallInFocus) paintWall();
        fitPlan(svg, true);
      }).observe(svg, { childList: true });
  });
  // 0.34.0 (AvG, point 1) : pendant la saisie d'une ouverture, le plan passe au-dessus du
  // formulaire (tablette) et son mur est marqué ; toucher un autre mur le change.
  const openingForm = q('#mw-opening-form'),
    openingOn = () => {
      root.classList.toggle('is-opening', !openingForm.hidden);
      markWall(openingForm.hidden ? document.activeElement : openingForm);
      ['#mw-plan', '#mw-free-canvas'].forEach((sel) => q(sel) && fitPlan(q(sel)));
    };
  new MutationObserver(openingOn).observe(openingForm, {
    attributes: true,
    attributeFilter: ['hidden'],
  });
  q('#mw-opening-wall').addEventListener('change', () => {
    wallInFocus = '';
    markWall(openingForm);
    ['#mw-plan', '#mw-free-canvas'].forEach((sel) => q(sel) && fitPlan(q(sel)));
  });
  // Entrée dans une mesure : champ suivant, puis onglet suivant après la hauteur.
  q('#mw-pane-geometry').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !isNumField(e.target)) return;
    const fields = qa(numSel('', '#mw-pane-geometry ')).filter(
      (n) => n.offsetParent !== null && !n.disabled,
    );
    const i = fields.indexOf(e.target);
    if (i < 0) return;
    e.preventDefault();
    e.target.dispatchEvent(new Event('change', { bubbles: true }));
    if (i < fields.length - 1) fields[i + 1].focus();
    else requestTab('openings');
  });
  heightSuggest.id = 'mw-suggest-height';
  heightSuggest.className = 'suggest-line';
  heightSuggest.hidden = true;
  q('.height-field').after(heightSuggest);
  smokeSuggest.id = 'mw-suggest-smoke';
  smokeSuggest.className = 'suggest-line';
  smokeSuggest.hidden = true;
  q('#mw-smoke').after(smokeSuggest);
  heightSuggest.addEventListener('click', (e) => {
    const b = e.target.closest('[data-suggest-height]');
    if (!b) return;
    q('#mw-h').value = b.dataset.suggestHeight;
    q('#mw-h').dispatchEvent(new Event('input', { bubbles: true }));
    q('#mw-h').dispatchEvent(new Event('change', { bubbles: true }));
  });
  smokeSuggest.addEventListener('click', (e) => {
    const b = e.target.closest('[data-suggest-smoke]');
    if (b) mutate(() => (ctx().r.enfumage = +b.dataset.suggestSmoke));
  });
  q('#mw-free-canvas').addEventListener('click', (e) => planPickClick(e));
  q('#mw-plan').addEventListener('click', (e) => planPickClick(e));
  q('#mw-plan-pick').addEventListener('click', (e) => {
    const act = e.target.closest('[data-surface-action]');
    if (act) return setSurfaceAction(act.dataset.surfaceAction, act.dataset.value);
    if (e.target.closest('[data-plan-close]')) {
      pickedWall = null;
      return render();
    }
    if (e.target.closest('[data-plan-finish]')) {
      const key = pickedWall;
      requestTab('surfaces');
      pickSupport(key);
      render();
      q('#mw-surfaces [data-support-pick="' + key + '"]')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    const add = e.target.closest('[data-plan-new]');
    if (add && pickedWall) {
      openOpening(add.dataset.planNew);
      q('#mw-opening-wall').value = pickedWall;
      q('#mw-opening-wall').dispatchEvent(new Event('change', { bubbles: true }));
      scrollToSection('openings');
      return;
    }
    if (e.target.closest('[data-plan-surface]')) scrollToSection('surfaces');
  });
  root.addEventListener(
    'click',
    (e) => {
      const go = e.target.closest('[data-fix]');
      if (!go) return;
      e.preventDefault();
      e.stopPropagation();
      goFix(
        go.dataset.bid,
        go.dataset.fid,
        go.dataset.rid,
        go.dataset.cible ? JSON.parse(go.dataset.cible) : null,
      );
    },
    true,
  );
  darkQuery = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
}

// ── 0.39.0 : pavé Métré (vidéo AvG du 17/12) ───────────────────────────────────────────
// Sur tablette, le clavier Samsung prenait la moitié de l'écran et Chrome recadrait la page
// à chaque ouverture : « on voit plus du tout ce qu'on fait ». Au doigt, les mesures se
// tapent sur un pavé compact de l'appli : Chrome n'ouvre plus son clavier (inputmode none),
// la page ne bouge plus, le plan reste visible. Le clavier texte reste pour les noms/notes.
const pad = document.createElement('div');
let padField = null,
  padHeld = false,
  padBuf = '',
  padFresh = true;
export const padTouch = () => !!window.matchMedia?.('(pointer: coarse)').matches;
const padEligible = (el) =>
  isNumField(el) &&
  root.contains(el) &&
  (!el.readOnly || el.dataset.padRo === '1') &&
  !el.disabled &&
  padTouch();
// Retour AvG (0.39.0, Samsung) : inputmode « none » ne suffit pas, le clavier s'ouvrait aussi
// (surtout sur un champ atteint par « Suiv. »). Un champ en lecture seule n'ouvre jamais le
// clavier : pendant que le pavé sert, les champs nombre passent en lecture seule (marqués).
function padLock(el) {
  if (el.readOnly && el.dataset.padRo !== '1') return;
  el.readOnly = true;
  el.dataset.padRo = '1';
  el.setAttribute('inputmode', 'none');
}
function padLockAll() {
  qa(numSel()).forEach((n) => padEligible(n) && padLock(n));
}
function padUnlockAll() {
  qa('input[data-pad-ro="1"]').forEach((n) => {
    n.readOnly = false;
    delete n.dataset.padRo;
  });
}
function padHeight() {
  return pad.hidden ? 0 : pad.offsetHeight;
}
function padLabel(el) {
  const label = el.closest('label');
  let name = el.getAttribute('aria-label') || '';
  if (!name && label) {
    const span = label.querySelector(':scope > span:not(.unit-input)'),
      copy = (span || label).cloneNode(true);
    copy.querySelectorAll('.unit-input, input, select, small, .muted').forEach((n) => n.remove());
    name = copy.textContent.replace(/\s+/g, ' ').trim();
  }
  name = name.replace(/\s*\((m|cm|m²|ml|u|m³|%)\)\s*$/, '');
  const w = wallOf(el),
    walls =
      w.length > 1
        ? ' · murs <b>' + w[0] + '</b> et <b>' + w[1] + '</b>'
        : w && !/^mur\b/i.test(name)
          ? ' · mur <b>' + w + '</b>'
          : '';
  return esc(name || 'Mesure') + walls;
}
const padShown = () => (padBuf === '' ? '' : padBuf.replace('.', ','));
function padPaint() {
  if (!padField) return;
  pad.querySelector('.pad-name').innerHTML = padLabel(padField);
  pad.querySelector('.pad-value').textContent = padShown() || '—';
  pad.querySelector('.pad-unit').textContent = padUnit();
  pad.querySelector('[data-pad="prev"]').disabled = !padSibling(-1);
  // Raccourcis terrain : hauteur de la pièce d'avant ; « 360 » tapé en cm → 3,60 m.
  const quick = [],
    unit = pad.querySelector('.pad-unit').textContent,
    n = Number(padBuf);
  if (unit === 'm' && !padBuf.includes('.') && n >= 20 && n < 10000)
    quick.push([String(n / 100), 'en cm ? → ' + fmt(n / 100) + ' m', 'warn']);
  else if (padFresh) quick.push(...padSuggest(padField));
  const row = pad.querySelector('.pad-quick');
  row.hidden = !quick.length;
  // Beaucoup de valeurs (hauteurs) : elles passent sur leur propre ligne, toutes visibles.
  row.classList.toggle('is-wide', quick.length > 4);
  row.innerHTML = quick
    .map(
      ([v, t, cls]) =>
        '<button type="button" class="' +
        (cls || '') +
        '" data-pad="quick" data-quick="' +
        esc(v) +
        '" aria-pressed="' +
        (Number(v) === Number(padField.value) && padField.value !== '') +
        '">' +
        esc(t) +
        '</button>',
    )
    .join('');
}
// Valeurs du métier proposées en un toucher (rien n'est rempli d'office, AvG).
const PAD_USUAL = {
  h: ['2.3', '2.4', '2.5', '2.6', '2.7', '2.8', '2.9', '3'], // AvG : de 2,30 à 3 m
  Porte: { width: ['0.73', '0.83', '0.93', '0.63'], height: ['2.04', '2.15'] },
  Fenêtre: {
    width: ['0.6', '0.8', '1', '1.2'],
    height: ['1.15', '1.35', '0.95'],
    bottom: ['0.9', '1'],
  },
  'Porte-fenêtre': { width: ['1.2', '1.4', '0.8'], height: ['2.15', '2.25'] },
  marches: ['13', '14', '15', '16', '17'],
};
function padSuggest(el) {
  const out = [],
    add = (v, label) => {
      if (v === '' || v == null || out.some((x) => Number(x[0]) === Number(v))) return;
      out.push([String(v), label || fmt(Number(v))]);
    };
  if (el.id === 'mw-h') {
    const prev = q('#mw-suggest-height [data-suggest-height]');
    // ↺ = hauteur de la pièce d'avant.
    if (prev) add(prev.dataset.suggestHeight, fmt(+prev.dataset.suggestHeight) + ' ↺');
    PAD_USUAL.h.forEach((v) => add(v));
  } else if (/^mw-opening-(width|height|bottom)$/.test(el.id)) {
    const kind = PAD_USUAL[q('#mw-opening-type').value];
    (kind?.[el.id.slice(11)] || []).forEach((v) => add(v));
  } else if (el.id === 'mw-deb-qty') {
    ['0.5', '1', '2', '3', '5'].forEach((v) => add(v));
  } else if (el.dataset.st === 'steps') {
    PAD_USUAL.marches.forEach((v) => add(v));
  } else if (el.dataset.st === 'open-n') {
    ['1', '2', '3', '4'].forEach((v) => add(v));
  } else if (el.closest('#mw-pane-geometry')) {
    // Murs : les longueurs déjà tapées dans la pièce (mur opposé, même côté).
    qa(numSel('', '#mw-pane-geometry '))
      .filter((n) => n !== el && n.id !== 'mw-h' && n.offsetParent !== null && Number(n.value) > 0)
      .filter((n) => !['steps', 'open-n', 'perStep'].includes(n.dataset.st))
      .slice(0, 4)
      .forEach((n) => add(n.value));
  } else if (
    /marche/i.test(el.closest('label')?.textContent || el.getAttribute('aria-label') || '')
  )
    PAD_USUAL.marches.forEach((v) => add(v));
  return out.slice(0, 9);
}
function padGeoSibling(el, dir) {
  const fields = qa(numSel('', '#mw-pane-geometry ')).filter(
    (n) => n.offsetParent !== null && !n.disabled,
  );
  const i = fields.indexOf(el);
  return i < 0 ? null : fields[i + dir] || null;
}
function padSibling(dir) {
  if (!padField) return null;
  const scope = padField.closest('[role="tabpanel"], dialog, form, .card') || root;
  const list = [...scope.querySelectorAll(numSel())].filter(
    (n) => n.offsetParent !== null && !n.disabled && (!n.readOnly || n.dataset.padRo === '1'),
  );
  const i = list.indexOf(padField);
  return i < 0 ? null : list[i + dir] || null;
}
function padOpen(el) {
  padLockAll();
  padField?.classList.remove('pad-target');
  padField = el;
  el.classList.add('pad-target');
  // Aucun champ ne garde le focus : sans focus, Chrome n'a aucune raison d'ouvrir son clavier.
  const a = document.activeElement;
  if (a && a !== el && a !== document.body && !pad.contains(a) && a.blur) a.blur();
  markWall(el);
  padBuf = el.value;
  padHeld = false;
  padFresh = true;
  // Une fenêtre ouverte passe devant la page : le pavé s'y place pour rester visible.
  const host = el.closest('dialog') || root;
  if (pad.parentElement !== host) host.append(pad);
  pad.hidden = false;
  root.classList.add('pad-open');
  root.style.setProperty('--pad-h', pad.offsetHeight + 'px');
  padPaint();
  keyboardCheck();
  requestAnimationFrame(() => {
    keepFieldVisible(el);
    padShowPlan(el);
  });
}
// En Mesures, on garde le plan entier au-dessus des champs quand la place le permet.
function padShowPlan(el) {
  const plan = el.closest('#mw-pane-geometry') && q('.visit-plan .plan-box');
  if (!plan?.offsetParent) return;
  const top = (q('.workspace-context')?.getBoundingClientRect().bottom || 0) + 6,
    p = plan.getBoundingClientRect(),
    f = (el.closest('label') || el).getBoundingClientRect(),
    bottom = window.innerHeight - padHeight() - 8;
  if (p.top >= top || f.top < p.top) return;
  const shift = Math.min(top - p.top, bottom - f.bottom);
  if (shift > 0) window.scrollBy(0, -shift);
}
export function padClose() {
  if (pad.hidden) return;
  pad.hidden = true;
  padUnlockAll();
  padField?.classList.remove('pad-target');
  if (document.activeElement === padField) padField.blur();
  padField = null;
  markWall(document.activeElement);
  root.classList.remove('pad-open');
  keyboardCheck();
}
function padWrite() {
  const el = padField;
  if (!el) return;
  // « 3, » s'affiche sur le pavé ; le champ reçoit déjà « 3 » (un champ nombre refuse « 3. »).
  const v = padBuf.endsWith('.') ? padBuf.slice(0, -1) : padBuf;
  // Vidéo AvG : « 360 » tapé pour 3,60 m faisait passer le plan à 360 m le temps de la frappe.
  // Une mesure en mètres de 20 ou plus attend d'être confirmée (« en cm ? » ou Suivant).
  padHeld = padUnit() === 'm' && Number(v) >= 20;
  if (!padHeld) {
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  padPaint();
}
function padCommit() {
  const el = padField;
  if (!el) return;
  if (padHeld) {
    padHeld = false;
    el.value = padBuf.endsWith('.') ? padBuf.slice(0, -1) : padBuf;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
const padUnit = () =>
  padField?.closest('.unit-input')?.querySelector('.unit')?.textContent ||
  (padField?.closest('label')?.textContent.match(/\((m|cm|m²|ml|m³|%)\)/) || [])[1] ||
  '';
function padKey(k) {
  const el = padField;
  if (!el) return;
  if (k === 'ok') {
    padCommit();
    return padClose();
  }
  if (k === 'next' || k === 'prev') {
    padCommit();
    const geo = el.closest('#mw-pane-geometry');
    const to = geo ? padGeoSibling(el, k === 'next' ? 1 : -1) : padSibling(k === 'next' ? 1 : -1);
    if (to) return padOpen(to);
    padClose();
    // Après la dernière mesure de la pièce : onglet suivant (comme la touche Entrée).
    if (geo && k === 'next') requestTab('openings');
    return;
  }
  if (k === 'del') padBuf = padFresh ? '' : padBuf.slice(0, -1);
  else if (k === 'sep') {
    if (padFresh) padBuf = '0.';
    else if (!padBuf.includes('.')) padBuf = (padBuf || '0') + '.';
  } else if (/^\d$/.test(k)) {
    padBuf = padFresh ? k : padBuf === '0' ? k : padBuf + k;
    const [, dec = ''] = padBuf.split('.');
    if (dec.length > 2 || padBuf.length > 9) padBuf = padBuf.slice(0, -1);
  }
  padFresh = false;
  padWrite();
}
function setupPad() {
  pad.id = 'mw-pad';
  pad.className = 'num-pad';
  pad.hidden = true;
  pad.setAttribute('role', 'group');
  pad.setAttribute('aria-label', 'Pavé numérique');
  const key = (k, label, cls = '') =>
    '<button type="button" class="' + cls + '" data-pad="' + k + '">' + label + '</button>';
  // v2 (AvG : « pratique, pas toute la place, suggestions terrain et métier ») : touches
  // compactes, « Suivant » sous le pouce, valeurs usuelles du champ en un toucher.
  // v3 (AvG : « la tablette est petite ») : deux rangées seulement, valeurs du métier
  // sur la ligne du titre. ≈ 150 px de haut.
  pad.innerHTML =
    '<div class="pad-head"><span class="pad-name"></span><span class="pad-quick" hidden></span><strong class="pad-value"></strong><span class="pad-unit">m</span>' +
    key('ok', '✓ OK', 'pad-close') +
    '</div><div class="pad-keys">' +
    [1, 2, 3, 4, 5].map((n) => key(n, n)).join('') +
    key('sep', ',') +
    key('del', '⌫', 'pad-side" aria-label="Effacer') +
    [6, 7, 8, 9, 0].map((n) => key(n, n)).join('') +
    key('prev', '‹', 'pad-side" aria-label="Mesure précédente') +
    key('next', 'Suiv. ›', 'pad-next') +
    '</div>';
  root.append(pad);
  // Champs redessinés pendant la saisie : verrouillés aussitôt tant que le pavé sert.
  new MutationObserver(() => {
    if (!pad.hidden) padLockAll();
  }).observe(root, { childList: true, subtree: true });
  // Le pavé ne prend jamais le focus : le champ reste actif pendant la frappe.
  pad.addEventListener('pointerdown', (e) => e.preventDefault());
  pad.addEventListener('mousedown', (e) => e.preventDefault());
  pad.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pad]');
    if (!b || b.disabled) return;
    navigator.vibrate?.(8);
    if (b.dataset.quick !== undefined) {
      padBuf = b.dataset.quick;
      padFresh = false;
      return padWrite();
    }
    padKey(b.dataset.pad);
  });
  // 0.39.2 (AvG : « toujours pareil ») : au doigt, toucher une mesure NE LA FOCALISE PAS.
  // Le toucher est intercepté (touchend annulé : ni clic ni focus), le pavé s'ouvre sur ce
  // champ, encadré comme s'il était actif. Sans focus, aucun clavier ne peut s'ouvrir.
  let touchAt = null;
  root.addEventListener(
    'touchstart',
    (e) => {
      const t = e.touches[0];
      touchAt = t ? [t.clientX, t.clientY] : null;
    },
    { capture: true, passive: true },
  );
  root.addEventListener(
    'touchend',
    (e) => {
      const el = e.target.closest?.(numSel()),
        t = e.changedTouches[0];
      if (!el || !padEligible(el) || !t || !touchAt) return;
      if (Math.hypot(t.clientX - touchAt[0], t.clientY - touchAt[1]) > 12) return; // défilement
      e.preventDefault();
      if (padField && padField !== el) padCommit();
      padOpen(el);
    },
    { capture: true, passive: false },
  );
  // Toucher ailleurs (hors pavé et hors mesures) : la valeur est validée, le pavé se ferme.
  root.addEventListener(
    'pointerdown',
    (e) => {
      if (pad.hidden || pad.contains(e.target)) return;
      if (tapTarget(e)) return; // un bouton : la valeur est validée au clic (setupFirstTap)
      if (e.target.closest?.(numSel()) && e.pointerType !== 'mouse') return;
      padCommit();
      padClose();
    },
    true,
  );
  // Champ atteint autrement (lien « à préciser », clavier physique) : même pavé, verrouillé.
  root.addEventListener('focusin', (e) => {
    const el = e.target;
    if (padEligible(el)) {
      padLock(el);
      padOpen(el);
    } else if (!pad.contains(el)) padClose();
  });
}

// ── 0.43.0 (AvG, audit ergonomie 2, lots 1 et 2) : tablette en vertical ───────────────────
// En haut, une seule ligne « ‹ pièce ⌄ · enfumage ⌄ › » : la pièce s'ouvre en feuille du bas
// (liste des pièces, niveau, + Pièce…, nom et corbeille), l'enfumage aussi. En bas, sous le
// pouce : Photo à gauche, la suite à droite. Le PC et la tablette couchée ne changent pas.
const roomBar = document.createElement('div'),
  roomPick = document.createElement('button'),
  smokePill = document.createElement('button'),
  sheetShade = document.createElement('div'),
  sheetHead = document.createElement('div');
export function renderRoomBar(r) {
  // Niveau vide : la case restait blanche ; elle sert à changer de niveau ou à ajouter.
  if (!r) {
    roomPick.innerHTML =
      '<span class="rp-text"><b>Aucune pièce</b></span><i class="sheet-sign" aria-hidden="true"><i class="chev"></i></i>';
    roomPick.setAttribute('aria-label', 'Pièces : ajouter une pièce ou changer de niveau');
    smokePill.hidden = true;
    return;
  }
  const { f } = ctx(),
    i = f.rooms.findIndex((x) => x.id === r.id),
    m = C.measure(r),
    state = roomPill(m, r).match(/class="room-pill ?(\w*)">([^<]*)/) || [];
  // 0.59.0 (lot B) : une seule ligne, le nom et « 1/2 ». L'état ne s'affiche que s'il manque
  // quelque chose (● en jaune) ; le niveau et « complet » restent dans la liste des pièces.
  // 0.67.0 (AvG 22/12) : le crayon seul à côté du nom ne disait pas à quoi il sert. Le nom prend
  // toute la ligne ; dessous, en petit : « 1/8 » et « Renommer » écrit en toutes lettres.
  // 0.67.1 (AvG 22/12) : plus de flèches ‹ › ici (on ne savait pas à quoi elles servaient) ;
  // « Changer » ouvre la liste des pièces, et l'enfumage porte son nom au-dessus du niveau.
  roomPick.innerHTML =
    '<span class="rp-text"><b></b><span class="rp-sub"><small class="rp-pos"></small><span class="rp-pen">' +
    PEN +
    'Renommer</span></span></span><span class="sheet-sign rp-change">Changer<i class="chev" aria-hidden="true"></i></span>';
  roomPick.querySelector('b').textContent = r.name || 'Pièce sans nom';
  const small = roomPick.querySelector('.rp-pos');
  small.textContent = i + 1 + '/' + f.rooms.length;
  small.title = 'Pièce ' + (i + 1) + ' sur ' + f.rooms.length + (f.name ? ' · ' + f.name : '');
  if (state[1] !== 'ok') {
    const st = document.createElement('small');
    st.className = 'rp-state is-todo';
    st.textContent = '● ' + (state[2] || 'à saisir');
    small.after(st);
  }
  roomPick.setAttribute('aria-label', 'Pièces : ' + (r.name || '') + ', changer ou ajouter');
  const shown = r.shape !== 'stair' && smokeShown(ctx().p, r),
    todo = smokeMissing(ctx().p, r),
    lvl = Number.isInteger(r.enfumage) ? r.enfumage : null;
  smokePill.hidden = !shown;
  smokePill.className =
    'smoke-pill cursor-interaction' +
    (lvl !== null ? ' ' + SMOKE_CLASS[lvl] : '') +
    (todo ? ' is-todo' : '');
  smokePill.innerHTML =
    '<span class="sp-label"><small>Enfumage</small><span class="sp-level"><i class="smoke-dot" aria-hidden="true"></i><b class="sp-text"></b></span></span><i class="sheet-sign" aria-hidden="true"><i class="chev"></i></i>';
  smokePill.querySelector('.sp-text').textContent = lvl !== null ? C.ENFUMAGE[lvl] : 'À saisir';
  smokePill.setAttribute(
    'aria-label',
    'Niveau d’enfumage : ' + (lvl !== null ? C.ENFUMAGE[lvl] : 'à renseigner'),
  );
}
function editRoomName() {
  const n = q('#mw-room-name');
  n.focus();
  n.select();
}
const stepsSheet = document.createElement('div');
function renderStepsSheet() {
  const row = (n) => {
    const cur = n.getAttribute('aria-current') === 'step',
      done = n.classList.contains('is-done'),
      num = n.querySelector('.journey-num')?.textContent || '',
      what = cur ? 'en cours' : done ? 'fait' : n.querySelector('small')?.textContent || '';
    return (
      '<button type="button" class="steps-row cursor-interaction' +
      (cur ? ' is-current' : done ? ' is-done' : '') +
      '" data-go-step="' +
      esc(n.dataset.step) +
      '"><span class="journey-num">' +
      esc(done ? '✓' : num) +
      '</span><span><b>' +
      esc(n.querySelector('strong')?.textContent || '') +
      '</b><small>' +
      esc(what) +
      '</small></span></button>'
    );
  };
  stepsSheet.innerHTML =
    '<div class="sheet-head"><b>Étapes du dossier</b><button type="button" class="primary cursor-interaction" data-sheet-close>✓ OK</button></div>' +
    qa('#mw-journey .journey-step').map(row).join('');
}
// 0.60.0 (AvG, lot C piste 1) : feuille « que faire sur cette surface ? » : 4 grands choix
// de couleur (gris, bleu, orange, orange et bleu), puis « Tout / Une partie » si on dépose.
export const actSheet = document.createElement('div');
export function fillSheet(html) {
  actSheet.innerHTML = html;
}
let actKey = null;
function renderActSheet() {
  const r = ctx().r,
    m = r && viewMeasure(r);
  if (isStair() && STAIR_RAILS[actKey]) return renderRailSheet(actKey);
  const rows = m && !m.error ? m.rows : [],
    walls = actKey === 'walls',
    list = rows.filter((x) => (walls ? /^wall/.test(x.key) : x.key === actKey));
  if (!list.length) return closeSheets();
  const states = list.map(surfaceCurrent),
    cur = states.every((x) => x === states[0]) ? states[0] : null,
    ok = list.every((x) => x.zones.every((z) => z.valid)),
    total = list.reduce((t, x) => t + x.net, 0),
    name = walls ? (isStair() ? 'Murs ' + stLevel(r).name : 'Tous les murs') : list[0].label;
  const attr = (v) =>
    walls
      ? 'data-walls-action="' + v + '"'
      : 'data-surface-action="' + actKey + '" data-value="' + v + '"';
  actSheet.dataset.name = walls ? 'Murs' : list[0].label;
  actSheet.innerHTML =
    '<div class="sheet-head"><b>' +
    esc(name) +
    ' · ' +
    area(ok ? total : NaN) +
    '</b><button type="button" class="primary cursor-interaction" data-sheet-close>✓ OK</button></div>' +
    surfaceChoices()
      .map(
        ([v, label]) =>
          '<button type="button" class="act-opt is-' +
          v +
          ' cursor-interaction" ' +
          attr(v) +
          ' aria-pressed="' +
          choicePressed(v, cur) +
          '"><span class="act-dot" aria-hidden="true"></span>' +
          label +
          '</button>',
      )
      .join('') +
    (cur === 'deposer' || cur === 'mixte'
      ? '<div class="act-sub">Dépose sur :</div>' + depositSub(cur, attr)
      : '');
}
export function closeSheets() {
  root.classList.remove('rooms-open', 'smoke-open', 'export-open', 'steps-open', 'act-open');
}
// Lot 3 : au Bureau sur la tablette, Sauvegarder à gauche, « Exporter ⌄ » à droite.
const bureauBar = document.createElement('div');
function placeTablet() {
  const on = narrow.matches,
    ctxEl = q('.workspace-context'),
    aside = q('.shell > aside'),
    title = q('.room-title'),
    photo = q('#mw-photo-btn'),
    bar = q('#mw-next-room-bar');
  if (!ctxEl || !aside || !title || !bar) return;
  if (on) {
    if (roomBar.parentElement !== ctxEl) ctxEl.prepend(roomBar);
    if (title.parentElement !== aside) sheetHead.after(title);
    if (photo && photo.parentElement !== bar) bar.prepend(photo);
  } else {
    closeSheets();
    const heading = q('.workspace-context .heading > div');
    if (heading && title.parentElement !== heading) heading.prepend(title);
    if (photo && photo.parentElement === bar) q('.room-direct-actions').before(photo);
  }
  root.classList.toggle('is-tablet', on);
}
export function setupTabletBar() {
  roomBar.id = 'mw-roombar';
  roomBar.className = 'roombar';
  roomPick.type = 'button';
  roomPick.id = 'mw-room-pick';
  roomPick.className = 'room-pick cursor-interaction';
  smokePill.type = 'button';
  smokePill.id = 'mw-smoke-pill';
  smokePill.hidden = true;
  roomBar.append(roomPick, smokePill);
  sheetShade.className = 'sheet-shade';
  root.append(sheetShade);
  sheetHead.className = 'sheet-head';
  sheetHead.innerHTML =
    '<b>Pièces</b><button type="button" class="primary cursor-interaction" data-sheet-close>✓ OK</button>';
  q('.shell > aside')?.prepend(sheetHead);
  roomPick.addEventListener('click', (e) => {
    root.classList.remove('smoke-open');
    root.classList.toggle('rooms-open');
    // Toucher le crayon : la feuille s'ouvre avec le nom prêt à être retapé.
    if (e.target.closest('.rp-pen') && root.classList.contains('rooms-open')) editRoomName();
  });
  smokePill.addEventListener('click', () => {
    root.classList.remove('rooms-open');
    root.classList.toggle('smoke-open');
  });
  sheetShade.addEventListener('click', closeSheets);
  sheetHead.addEventListener(
    'click',
    (e) => e.target.closest('[data-sheet-close]') && closeSheets(),
  );
  // Choisir une pièce, en ajouter une ou choisir un niveau d'enfumage referme la feuille.
  q('.shell > aside')?.addEventListener('click', (e) => {
    if (e.target.closest('.room-link, .add-room-row button')) setTimeout(closeSheets, 0);
  });
  // 0.67.0 : même en-tête « titre · ✓ OK » que les autres feuilles du bas.
  const smokeOk = document.createElement('button');
  smokeOk.type = 'button';
  smokeOk.className = 'primary smoke-close cursor-interaction';
  smokeOk.dataset.sheetClose = '';
  smokeOk.textContent = '✓ OK';
  smokeOk.addEventListener('click', closeSheets);
  q('.smoke-block').prepend(smokeOk);
  q('#mw-smoke').addEventListener('click', (e) => {
    if (e.target.closest('[data-smoke]')) setTimeout(closeSheets, 0);
  });
  bureauBar.id = 'mw-bureau-bar';
  bureauBar.className = 'bureau-bar';
  bureauBar.innerHTML =
    '<button type="button" data-export-dossier class="cursor-interaction"><i data-lucide="save" aria-hidden="true"></i>Sauvegarder</button>' +
    '<button type="button" class="primary export-open cursor-interaction" data-export-open aria-label="Exporter : devis, rapport, lignes"><span>Exporter</span><i class="sheet-sign" aria-hidden="true"><i class="chev"></i></i></button>';
  root.append(bureauBar);
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-export-open]')) {
      root.classList.remove('rooms-open', 'smoke-open');
      root.classList.toggle('export-open');
    } else if (
      e.target.closest('[data-export-close]') ||
      (root.classList.contains('export-open') && e.target.closest('#mw-bureau-actions button'))
    )
      setTimeout(closeSheets, 0);
  });
  // 0.59.0 (lot B) : sur la tablette, seule l'étape en cours reste en haut (« 3 Visite ⌄ ») ;
  // la toucher ouvre la feuille des 4 étapes, avec ce qui est fait et ce qui reste.
  stepsSheet.id = 'mw-steps-sheet';
  stepsSheet.className = 'steps-sheet';
  stepsSheet.setAttribute('role', 'dialog');
  stepsSheet.setAttribute('aria-label', 'Étapes du dossier');
  root.append(stepsSheet);
  q('#mw-journey')?.addEventListener(
    'click',
    (e) => {
      const cur = e.target.closest('.journey-step[aria-current="step"]');
      if (!cur || !narrow.matches) return;
      e.stopImmediatePropagation();
      renderStepsSheet();
      root.classList.remove('rooms-open', 'smoke-open', 'export-open');
      root.classList.toggle('steps-open');
    },
    true,
  );
  stepsSheet.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go-step]');
    if (go) goStep(go.dataset.goStep);
    if (go || e.target.closest('[data-sheet-close]')) closeSheets();
  });
  actSheet.id = 'mw-act-sheet';
  actSheet.className = 'act-sheet';
  actSheet.setAttribute('role', 'dialog');
  actSheet.setAttribute('aria-label', 'Que faire sur cette surface');
  root.append(actSheet);
  q('#mw-surfaces').addEventListener('click', (e) => {
    const open = e.target.closest('[data-act-open]');
    if (!open) return;
    actKey = open.dataset.actOpen;
    renderActSheet();
    root.classList.remove('rooms-open', 'smoke-open', 'export-open', 'steps-open');
    root.classList.add('act-open');
  });
  actSheet.addEventListener('click', (e) => {
    if (e.target.closest('[data-sheet-close]')) return closeSheets();
    const w = e.target.closest('[data-walls-action]'),
      b = e.target.closest('[data-surface-action]');
    if (!w && !b) return;
    const v = w ? w.dataset.wallsAction : b.dataset.value;
    // « Déposer » garde la feuille ouverte pour choisir Tout / Une partie ; le reste la ferme.
    const stay = v === 'deposer' && !e.target.closest('.deposit-sub');
    if (!stay) closeSheets();
    const key = b?.dataset.surfaceAction;
    // Une partie d'un mur : on ouvre ce mur pour saisir les portions.
    if (v === 'mixte' && /^wall/.test(key || '')) focusWall(ctx().r.id, key);
    if (w) setWallsAction(v);
    else setSurfaceAction(key, v);
    // Après la coche de confirmation (même clic) : la feuille suit le nouveau choix.
    if (stay) setTimeout(renderActSheet, 0);
  });
  // Une seule feuille à la fois, et on la quitte en changeant d'étape.
  q('#mw-journey')?.addEventListener('click', closeSheets);
  placeTablet();
  narrow.addEventListener?.('change', placeTablet);
  // 0.48.0 : les murs en lignes (tablette) ou en détail (PC) suivent la largeur.
  narrow.addEventListener?.('change', () => render());
  short.addEventListener?.('change', () => render());
  const r = ctx().r;
  if (r) renderRoomBar(r);
}

export { padField, visitPlan };
