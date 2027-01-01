/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Étape Bureau.

import { C, area, esc, fmt, message, q, qa, root } from './base.js';
import { ASSECHEMENT } from './finitions.js';
import { allSuspicions, suspTag, suspText, suspValeur } from './diagnostics.js';
import { moyensText } from './moyens.js';
import { prixHtml } from './prix.js';
import { manutentionOf, manutentionRooms, pendingHtml } from './decisions.js';
import { SMOKE_CIBLE, SMOKE_CLASS, fixAttrs, placeLabel, smokeMissing } from './visit.js';
import { encastreText, noteHas } from './notes.js';
import { stairSmokeRange } from './stair-surfaces.js';
import { planCoteFloors } from './plan-cote.js';
import { bureauPhotos, photoCount } from './photos.js';
import { synthSmoke } from './synthese.js';
import { backupBannerHtml, overdue } from './backup.js';

// ── 0.10.1 : Bureau par pièce (retour AvG) ─────────────────────────────────────────────
// AvG n'additionne jamais entre pièces ni entre sol, murs et plafond pour son devis : pas de
// total mélangé. Une fiche par pièce, une ligne par surface × action × support (nettoyer en
// bleu, déposer en orange), puis menuiseries, éléments et mobilier. Ce qui bloque reste en
// orange en tête.
export const bureau = document.createElement('div');
const bureauMore = document.createElement('details');
export function roomState(r) {
  const m = C.measure(r);
  // Cage d'escalier encore vide : à saisir, comme une pièce sans mesures.
  const empty = r.shape === 'stair' && !m.rows.length && !m.stair.guard && !m.stair.rail;
  return {
    complete: !m.error && m.valid && !empty,
    reason:
      !(r.l > 0) && !(r.w > 0) && !(r.h > 0) && !r.free?.points?.length
        ? 'mesures à saisir'
        : (m.error || 'mesures à confirmer').replace(/\.$/, ''),
  };
}
// 0.54.0 (AvG) : toujours « Décontaminer », jamais « Nettoyer » (la catégorie CSV « À nettoyer »
// reste la même pour garder un format d'export stable).
const cleanVerb = () => 'Décontaminer';
export const lowerFirst = (t) => (t ? t[0].toLowerCase() + t.slice(1) : t);
// Renvoie du HTML (area() met l'unité en <small>).
const qtyText = (l) =>
  l.quantite === null || l.quantite === undefined
    ? 'à compléter'
    : l.unite === '%'
      ? esc(String(Math.round(l.quantite * 10) / 10).replace('.', ',') + ' %')
      : l.unite === 'm²'
        ? area(l.quantite)
        : esc(
            (Number.isInteger(l.quantite) ? String(l.quantite) : fmt(l.quantite)) +
              (l.unite ? ' ' + l.unite : ''),
          );
// 0.21.0 (AvG) : au Bureau, un clic sur une quantité la copie (à coller dans Odoo).
const copyAttr = (l) =>
  l && Number.isFinite(l.quantite)
    ? ' data-copy="' +
      esc(fmt(l.quantite)) +
      '" title="Copier ' +
      esc(fmt(l.quantite)) +
      '" tabindex="0" role="button"'
    : '';
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const t = document.createElement('textarea');
    t.value = text;
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.append(t);
    t.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {}
    t.remove();
    return ok;
  }
}
// 0.72.0 (AvG 23/12) : prestations qui ne se lisent pas dans les m², rappelées pour le devis.
function prestationsHtml(p, rows) {
  const a = C.appelOf(p),
    urgent = C.conservatoiresPrevues(a),
    dry = rows.filter((x) => noteHas(x.r.notes, ASSECHEMENT)).map((x) => x.r.name),
    out = [];
  if (urgent.length) out.push('mesures conservatoires (' + urgent.map(lowerFirst).join(', ') + ')');
  // 0.78.0 (AvG 27/12) : manutention, et eau ou électricité coupée (l'expert n'en parle pas).
  if (manutentionOf(p) === 'À prévoir') {
    const where = manutentionRooms(p).map((r) => r.name);
    out.push('manutention' + (where.length ? ' (' + where.join(', ') + ')' : ''));
  }
  if (dry.length) out.push('assèchement (' + dry.join(', ') + ')');
  if (a.camion === 'À prévoir') out.push('camion déchets');
  if (a.eau === 'Coupée') out.push('eau coupée');
  if (a.electricite === 'Coupée') out.push('électricité coupée');
  // 0.73.0 (AvG 26/12) : moyens notés en fin de visite, à corriger ici si besoin.
  const moyens = C.moyensOf(p),
    html = out.map(esc);
  if (!C.moyensEmpty(moyens))
    html.push(
      'moyens (' +
        esc(moyensText(moyens)) +
        ') <button type="button" class="link-action moyens-edit cursor-interaction" data-moyens-open aria-label="Modifier les moyens à prévoir">Modifier</button>',
    );
  return (
    (html.length ? '<p><b>À prévoir au devis :</b> ' + html.join(' · ') + '</p>' : '') +
    (C.bpuVpp(p)
      ? '<p><b>BPU IMH :</b> m² à décontaminer en vide pour plein (ouvertures comptées), m² à déposer sans les ouvertures.</p>'
      : '')
  );
}
export function renderBureau(p) {
  const rows = [];
  for (const b of p.buildings)
    for (const f of b.floors)
      for (const r of f.rooms)
        rows.push({ b, f, r, ...roomState(r), lines: C.devisRoomLines(p, b, f, r) });
  const todo = rows.filter((x) => !x.complete),
    mission = C.missionOf(p),
    place = (x) =>
      [p.buildings.length > 1 ? placeLabel(p.buildings, x.b, 'Bâtiment') : '', x.f.name || '']
        .filter(Boolean)
        .join(' · '),
    open = (x, text, cls = '') =>
      '<button type="button" class="link-action cursor-interaction' +
      cls +
      '" data-bureau-open data-bid="' +
      x.b.id +
      '" data-fid="' +
      x.f.id +
      '" data-rid="' +
      x.r.id +
      '">' +
      text +
      '</button>',
    fix = (x, text, cible, cls = '') =>
      '<button type="button" class="link-action fix-link cursor-interaction' +
      cls +
      '"' +
      fixAttrs(x.b, x.f, x.r, cible) +
      '>' +
      text +
      '</button>';
  const head =
    '<div class="bureau-head"><div><h3>Bureau' +
    (mission.client || mission.adresse
      ? ' · ' + esc([mission.client, mission.adresse].filter(Boolean).join(', '))
      : '') +
    '</h3><p class="muted">' +
    esc(
      [
        mission.sinistres.join(', '),
        mission.bpu && 'BPU ' + mission.bpu,
        C.tvaHint(C.appelOf(p)),
        rows.length + ' pièce' + (rows.length > 1 ? 's' : ''),
      ]
        .filter(Boolean)
        .join(' · '),
    ) +
    '</p>' +
    prestationsHtml(p, rows) +
    pendingHtml(p) +
    '</div><div class="bureau-actions" id="mw-bureau-actions">' +
    // 0.43.0 (audit ergonomie, lot 3) : sur la tablette, ces boutons s'ouvrent en feuille du
    // bas depuis « Exporter ⌄ », l'export devis en premier, chacun avec une ligne d'aide.
    '<div class="sheet-head export-head"><b>Exporter</b><button type="button" class="primary cursor-interaction" data-export-close>✓ OK</button></div>' +
    '<button type="button" data-export-dossier class="cursor-interaction" title="Un seul fichier avec le dossier et ses photos, à reprendre sur un autre appareil">Sauvegarder le dossier<small class="exp-hint">Le fichier à garder, avec les photos</small></button>' +
    (rows.some((x) => x.r.photos?.length)
      ? '<button type="button" data-export-photo-pdf class="cursor-interaction" title="Seulement les photos, rangées et nommées par pièce">Dossier photographique (PDF)<small class="exp-hint">Seulement les photos, rangées par pièce</small></button><button type="button" data-export-photos class="cursor-interaction">Photos (ZIP)<small class="exp-hint">Les photos en fichiers, par pièce</small></button>'
      : '') +
    (planCoteFloors(p).length
      ? '<button type="button" data-export-plan-cote class="cursor-interaction" title="Une image JPEG légère par étage, cotée, pour les plateformes">Plan coté (JPEG)<small class="exp-hint">Une image par étage, moins de 1 Mo</small></button>'
      : '') +
    '<button type="button" data-export-report class="cursor-interaction" title="Plan, surfaces, notes et photos de chaque pièce, sans prix">Rapport de visite (PDF)<small class="exp-hint">Plans, surfaces, notes et photos, sans prix</small></button><button type="button" data-export="lines" class="cursor-interaction">Lignes détaillées (CSV)<small class="exp-hint">Tout le détail, mur par mur</small></button><button type="button" data-export="devis" class="primary cursor-interaction">Exporter pour le devis (CSV)<small class="exp-hint">Pour Odoo : une ligne par surface et par action</small></button></div></div>';
  // 0.10.3 : un revêtement manquant est une alerte (il compte pour le devis), pas le support.
  const noFinish = rows
    .filter((x) => x.complete)
    .map((x) => ({
      ...x,
      surfaces: x.lines.filter((l) => /^À /.test(l.categorie) && l.cible?.manque === 'revetement'),
    }))
    .filter((x) => x.surfaces.length);
  // 0.18.0 (AvG) : sinistre incendie → chaque pièce doit avoir son niveau d'enfumage.
  const noSmoke = rows.filter((x) => smokeMissing(p, x.r));
  const asks = [
    ...todo.map((x) => fix(x, '<b>' + esc(x.r.name) + '</b> (' + esc(lowerFirst(x.reason)) + ')')),
    ...noFinish.map((x) =>
      fix(
        x,
        '<b>' +
          esc(x.r.name) +
          '</b> (revêtement à préciser : ' +
          esc(x.surfaces.map((l) => l.libelle).join(', ')) +
          ')',
        x.surfaces[0].cible,
      ),
    ),
    ...(noSmoke.length
      ? [
          'niveau d’enfumage (incendie) de ' +
            noSmoke.map((x) => fix(x, '<b>' + esc(x.r.name) + '</b>', SMOKE_CIBLE)).join(', '),
        ]
      : []),
  ];
  const first = todo[0] || noFinish[0] || noSmoke[0];
  const alert = asks.length
    ? '<div class="bureau-alert" role="status"><span class="bureau-alert-mark" aria-hidden="true">!</span><span><b>À compléter avant le devis</b> : ' +
      asks.join(', ') +
      '</span>' +
      fix(
        first,
        'Compléter ' + esc(first.r.name) + ' →',
        todo[0] ? null : noFinish[0] ? first.surfaces[0].cible : SMOKE_CIBLE,
        ' bureau-alert-go',
      ) +
      '</div>'
    : '';
  const list = (x, label, items) =>
    items.length
      ? '<p class="room-extra"><span>' +
        label +
        '</span> ' +
        items
          .map(
            (l) =>
              esc(l.libelle) +
              (encastreText(l) ? ' ' + encastreText(l) : '') +
              ' <b>' +
              (l.quantite === null && l.cible
                ? fix(x, 'à compléter', l.cible)
                : l.unite === 'u' && Number.isFinite(l.quantite)
                  ? '×' + (Number.isInteger(l.quantite) ? l.quantite : fmt(l.quantite))
                  : qtyText(l)) +
              '</b>' +
              (l.note && l.note !== 'À compléter' ? ' <small>(' + esc(l.note) + ')</small>' : ''),
          )
          .join(' · ') +
        '</p>'
      : '';
  // Relevés d'humidité (0.23.0) : « 1 Mur A 42 % · 2 Sol 35 % », jamais additionnés.
  const humList = (ls) =>
    ls.length
      ? '<p class="room-extra"><span>Humidité</span> ' +
        ls
          .map(
            (l, i) =>
              '<i class="hum-item"><i class="hum-num">' +
              (i + 1) +
              '</i> ' +
              esc(l.libelle) +
              ' <b>' +
              qtyText(l) +
              '</b></i>',
          )
          .join(' · ') +
        '</p>'
      : '';
  const card = (x) => {
    const of = (test) => x.lines.filter((l) => test(l.categorie)),
      ref = of((c) => c === 'Mesure').filter((l) => l.quantite !== null),
      // 0.13.3 (AvG) : murs regroupés, avec leur total quand le détail tient sur plusieurs
      // lignes (Mur A à déposer, Murs B, C, D à nettoyer…). Total des murs de la pièce
      // seulement, jamais additionné avec le sol ou le plafond.
      family = (l) =>
        /^wall/.test(l.surfaces?.[0] || '')
          ? 1
          : /^ceiling/.test(l.surfaces?.[0] || '')
            ? 2
            : /^floor/.test(l.surfaces?.[0] || '')
              ? 0
              : 3,
      surfaces = of((c) => c === 'À nettoyer' || c === 'À déposer')
        .map((l, i) => [l, i])
        .sort((a, b) => family(a[0]) - family(b[0]) || a[1] - b[1])
        .map(([l]) => l),
      // Garde-corps et main courante d'une cage, avec leur action : en ml, après les surfaces.
      rails = of((c) => c === 'Élément').filter((l) => l.cible?.rail),
      railLine = (l) =>
        '<div class="room-line ' +
        (l.cible.action === 'Déposer' ? 'is-remove' : 'is-clean') +
        '"><span class="tag">' +
        esc(l.cible.action) +
        '</span><b>' +
        esc(l.cible.label + ' · ' + l.cible.niveaux.join(', ')) +
        '</b><strong' +
        copyAttr(l) +
        '>' +
        qtyText(l) +
        '</strong></div>',
      wallLines = surfaces.filter((l) => family(l) === 1).length,
      // 0.81.0 : sous BPU IMH, le total suit les m² retenus (vide pour plein), pas « Murs nets ».
      wallNet = ref.find((l) => /^Murs/.test(l.libelle)),
      wallRef =
        wallNet && x.r.vpp
          ? {
              ...wallNet,
              quantite: C.measure(x.r)
                .rows.filter((s) => s.wall)
                .reduce((a, s) => a + s.net, 0),
            }
          : wallNet,
      wallTotal =
        wallLines > 1 && wallRef
          ? '<div class="room-family"><b>Murs</b><span>total des murs de la pièce' +
            (x.r.vpp ? ' (BPU IMH)' : '') +
            '</span><strong' +
            copyAttr(wallRef) +
            '>' +
            qtyText(wallRef) +
            '</strong></div>'
          : '',
      // Cage d'escalier : « moyen à fort », dans la couleur du niveau le plus enfumé.
      strongest = synthSmoke(x.r),
      ask = smokeMissing(p, x.r) ? fix(x, 'Enfumage ?', SMOKE_CIBLE, ' smoke is-todo') : '',
      smoke = Number.isInteger(strongest)
        ? '<span class="smoke ' +
          SMOKE_CLASS[strongest] +
          '">Enfumage ' +
          esc(lowerFirst(x.r.shape === 'stair' ? stairSmokeRange(x.r) : C.ENFUMAGE[strongest])) +
          '</span>' +
          ask
        : ask;
    const title =
      '<header><span class="dot' +
      (x.complete ? ' is-ok' : ' is-todo') +
      '" aria-hidden="true"></span>' +
      open(x, esc(x.r.name), ' room-open') +
      (place(x) ? ' <small>' + esc(place(x)) + '</small>' : '') +
      smoke +
      '</header>';
    if (!x.complete)
      return (
        '<section class="room-card is-todo" data-room-card="' +
        x.r.id +
        '">' +
        title +
        '<p class="todo-text">' +
        fix(x, esc(x.reason) + ' · compléter →') +
        '</p>' +
        bureauPhotos(x.r) +
        '</section>'
      );
    return (
      '<section class="room-card" data-room-card="' +
      x.r.id +
      '">' +
      title +
      (ref.length
        ? '<p class="room-ref">' +
          ref
            .map((l) => esc(l.libelle) + ' <b' + copyAttr(l) + '>' + qtyText(l) + '</b>')
            .join('<span aria-hidden="true"> · </span>') +
          '</p>'
        : '') +
      (surfaces.length || rails.length
        ? '<div class="room-lines">' +
          surfaces
            .map((l, i) => {
              const clean = l.categorie === 'À nettoyer';
              return (
                (family(l) === 1 && surfaces.findIndex((y) => family(y) === 1) === i
                  ? wallTotal
                  : '') +
                '<div class="room-line ' +
                (wallTotal && family(l) === 1 ? 'is-wall ' : '') +
                (clean ? 'is-clean' : 'is-remove') +
                '"><span class="tag">' +
                (clean ? cleanVerb(l) : 'Déposer') +
                '</span><b>' +
                esc(l.libelle) +
                '</b>' +
                (l.quantite === null
                  ? '<span>' + fix(x, 'à confirmer →', l.cible, ' is-todo') + '</span>'
                  : l.cible?.manque === 'revetement'
                    ? '<span>' +
                      (l.note ? '<span class="muted">' + esc(l.note) + '</span> ' : '') +
                      fix(x, 'revêtement à préciser →', l.cible, ' is-todo') +
                      '</span>'
                    : '<span class="muted">' +
                      esc(l.note) +
                      (photoCount(x.r, l.surfaces)
                        ? ' · <span class="photo-count">📷 ' +
                          photoCount(x.r, l.surfaces) +
                          '</span>'
                        : '') +
                      (l.cible?.manque === 'support' && /^Murs? /.test(l.libelle)
                        ? ' ' + fix(x, '+ support', l.cible, ' is-quiet')
                        : '') +
                      '</span>') +
                '<strong' +
                copyAttr(l) +
                '>' +
                qtyText(l) +
                '</strong></div>'
              );
            })
            .join('') +
          rails.map(railLine).join('') +
          '</div>'
        : '<p class="muted room-none">Aucune surface à décontaminer ni à déposer.</p>') +
      list(
        x,
        'Menuiseries',
        of((c) => c === 'Menuiserie'),
      ) +
      list(
        x,
        'Éléments',
        of((c) => c === 'Élément').filter((l) => !l.cible?.rail),
      ) +
      list(
        x,
        'Mobilier fixe',
        of((c) => c === 'Meuble rattaché'),
      ) +
      list(
        x,
        'Mobilier libre',
        of((c) => c === 'Meuble libre'),
      ) +
      list(
        x,
        'Quantités',
        of((c) => c === 'Quantité'),
      ) +
      humList(of((c) => c === 'Humidité')) +
      ((x.r.suspicions || []).length
        ? '<p class="room-extra"><span>Suspicion</span> ' +
          x.r.suspicions
            .map(
              (y) =>
                suspTag(y)
                  .replace(/^<span/, '<i')
                  .replace(/<\/span>$/, '</i>') +
                ' ' +
                fix(x, esc(C.suspicionOuLabel(y.ou, x.r)), { list: 'suspicions', id: y.id }) +
                (suspText(y) ? ' <small>(' + suspText(y) + ')</small>' : ''),
            )
            .join(' · ') +
          '</p>'
        : '') +
      bureauPhotos(x.r) +
      '</section>'
    );
  };
  // 0.21.0 (AvG) : sommaire des pièces (la colonne « Mes pièces » est masquée au Bureau).
  const index =
    rows.length > 1
      ? '<nav class="bureau-index" aria-label="Pièces du dossier">' +
        rows
          .map(
            (x) =>
              '<button type="button" class="cursor-interaction' +
              (x.complete ? '' : ' is-todo') +
              '" data-bureau-jump="' +
              x.r.id +
              '">' +
              esc(x.r.name) +
              '</button>',
          )
          .join('') +
        '</nav><p class="bureau-copy-help muted">' +
        // 0.57.0 : sur tablette on touche, on ne clique pas.
        (window.matchMedia('(pointer: coarse)').matches ? 'Touchez' : 'Cliquez sur') +
        ' un chiffre en m² pour le copier, puis collez-le dans Odoo.</p>'
      : '';
  // 0.26.0 (AvG) : suspicions plomb / amiante encore ouvertes = ce qu'il reste à demander.
  // Un toucher sur la ligne mène à la suspicion pour noter le résultat du labo.
  const susp = allSuspicions(p),
    openSusp = susp.filter(({ x }) => !x.resultat),
    doneSusp = susp.filter(({ x }) => x.resultat),
    suspLi = ({ b, f, r, x }) =>
      '<li>' +
      suspTag(x) +
      ' ' +
      fix(
        { b, f, r },
        '<b>' +
          esc(r.name) +
          '</b> · ' +
          esc(C.suspicionOuLabel(x.ou, r)) +
          (x.materiau ? ' · ' + esc(x.materiau) : ''),
        { list: 'suspicions', id: x.id },
      ) +
      ' <span class="susp-state">' +
      (x.resultat
        ? '<b>' + esc(x.resultat) + '</b>' + (suspValeur(x) ? ' ' + esc(suspValeur(x)) : '')
        : esc(x.suite || 'Suite à préciser')) +
      '</span></li>',
    suspBox = susp.length
      ? '<section class="bureau-susp" aria-label="Plomb et amiante"><h4>Plomb / amiante' +
        (openSusp.length ? ' · à demander' : '') +
        '</h4><ul>' +
        [...openSusp, ...doneSusp].map(suspLi).join('') +
        '</ul></section>'
      : '';
  bureau.innerHTML =
    head +
    // 0.61.0 : dossier pas sauvegardé depuis plus de 24 h (tablette) : bandeau jaune.
    backupBannerHtml(overdue(p) ? [p] : [], true) +
    index +
    alert +
    suspBox +
    '<div class="room-cards">' +
    (rows.map(card).join('') || '<p class="muted">Aucune pièce.</p>') +
    '</div>' +
    // 0.83.0 (AvG) : tout à la fin, ce que coûte le chantier et le prix HT à atteindre.
    prixHtml(p);
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupBureau() {
  bureau.id = 'mw-bureau';
  bureau.className = 'bureau';
  q('#mw-pane-summary .summary-hero').before(bureau);
  bureauMore.className = 'advanced bureau-more';
  bureauMore.innerHTML =
    '<summary class="cursor-interaction">Détail des calculs (pour vérifier)</summary>';
  q('#mw-pane-summary').append(bureauMore);
  qa(
    '#mw-pane-summary > .summary-hero, #mw-pane-summary > .quantity-summary, #mw-pane-summary > .summary-section, #mw-pane-summary > details.advanced:not(.bureau-more), #mw-pane-summary > .fineprint',
  ).forEach((n) => bureauMore.append(n));
  root.addEventListener('click', (e) => {
    const c = e.target.closest('[data-copy]');
    if (c) {
      copyText(c.dataset.copy).then((ok) => {
        if (!ok) return message('Copie impossible sur cet appareil.', true);
        message(c.dataset.copy + ' copié : collez-le dans Odoo.');
        qa('[data-copy].is-copied').forEach((n) => n.classList.remove('is-copied'));
        c.classList.add('is-copied');
      });
      return;
    }
    const j = e.target.closest('[data-bureau-jump]');
    if (j)
      q('[data-room-card="' + j.dataset.bureauJump + '"]')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
  });
  root.addEventListener('keydown', (e) => {
    const c = e.target.closest?.('[data-copy]');
    if (c && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      c.click();
    }
  });
}
