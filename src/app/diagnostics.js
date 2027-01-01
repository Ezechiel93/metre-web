/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Humidité (DDE) et suspicions plomb / amiante.

import { C, esc, message, q, refreshIcons, trashBtn } from './base.js';
import { ctx } from './state.js';
import { isDde, mutate } from './navigation.js';
import { leave } from './checks.js';
import { dryOf, setDry } from './decisions.js';
import { stLevel } from './stair.js';
import { renderStairPlaces, stairPlaces, stairSuspOn } from './stair-surfaces.js';
import { spInside } from './site-plan-geometry.js';
import { photoBtn } from './photos.js';

// ── 0.23.0 (AvG) : relevés d'humidité, seulement en dégât des eaux ───────────────────────
// Un relevé = le mur (ou le sol, le plafond) et la valeur en % de l'humidimètre. Pas de
// hauteur, pas de seuil, pas de point de référence, rien d'obligatoire. Numérotés dans
// l'ordre de saisie, posés sur le plan, repris dans le Bureau, le rapport et les CSV.
let humSurface = 'wallA';
const pct = (v) => String(Math.round(v * 10) / 10).replace('.', ',') + ' %';
function humSurfaces(r) {
  if (r.shape === 'stair') return stairPlaces(r);
  const g = C.geometry({ ...r, h: 1 });
  const walls = g.error ? 4 : g.lengths.length;
  return [
    ...Array.from({ length: walls }, (_, i) => C.wallKey(i)),
    ...(r.shape === 'facade' ? [] : ['floor', ...C.ceilingKeys(r)]),
  ];
}
// 0.81.0 (AvG 28/12) : la question en grand, en haut de l'onglet, avec un point orange sur
// l'onglet tant qu'on n'a pas répondu. « Oui » reste le constat « Assèchement nécessaire ».
function renderAssechement(r) {
  const answer = dryOf(r),
    todo = !answer || answer === 'À vérifier',
    settled = C.appelOf(ctx().p).assechement === 'Pas nécessaire' && !answer;
  q('#mw-assechement').innerHTML =
    '<div class="dry-ask' +
    (todo && !settled ? ' is-todo' : '') +
    '" role="group" aria-labelledby="mw-dry-title"><b id="mw-dry-title">Assèchement nécessaire dans cette pièce ?</b><div>' +
    ['Oui', ...C.ASSECHEMENT_PIECE]
      .map(
        (v) =>
          '<button type="button" class="cursor-interaction" data-dry="' +
          v +
          '" aria-pressed="' +
          (answer === v || (settled && v === 'Non')) +
          '">' +
          v +
          '</button>',
      )
      .join('') +
    '</div></div>';
  q('#mw-tab-humidite').classList.toggle('is-dry-todo', todo && !settled);
}
export function renderHumidite(r) {
  const list = r.humidite || [],
    keys = humSurfaces(r);
  renderStairPlaces(r);
  renderAssechement(r);
  if (!keys.includes(humSurface)) humSurface = keys[0];
  q('#mw-hum-list').innerHTML = list.length
    ? '<table class="hum-table"><thead><tr><th>N°</th><th>Où</th><th class="number">Valeur</th><th><span class="sr-only">Supprimer</span></th></tr></thead><tbody>' +
      list
        .map(
          (x, i) =>
            '<tr><td><span class="hum-num">' +
            (i + 1) +
            '</span></td><td>' +
            esc(C.humiditeLabel(x.surface, r)) +
            '</td><td class="number"><b>' +
            esc(pct(x.valeur)) +
            '</b></td><td class="number">' +
            trashBtn(
              'data-hum-remove="' +
                esc(x.id) +
                '" aria-label="Supprimer le relevé ' +
                (i + 1) +
                '"',
            ) +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table>'
    : '<p class="muted items-empty">Aucun relevé dans cette pièce.</p>';
  q('#mw-hum-surfaces').innerHTML = keys
    .map(
      (k) =>
        '<button type="button" class="chip cursor-interaction" data-hum-surface="' +
        k +
        '" aria-pressed="' +
        (k === humSurface) +
        '">' +
        esc(/^wall/.test(k) ? k[4] : C.stairPlaceLabel(k, r, true) || C.humiditeLabel(k, r)) +
        '</button>',
    )
    .join('');
  q('#mw-hum-add').disabled = list.length >= C.MAX_HUMIDITE;
}
function addHumidite() {
  const input = q('#mw-hum-value'),
    raw = input.value.trim().replace(',', '.'),
    v = Number(raw);
  if (!raw || !Number.isFinite(v) || v < 0 || v > 1000) {
    message('Tapez la valeur lue sur l’humidimètre (en %).', true);
    input.focus();
    return;
  }
  const r = ctx().r;
  if (
    mutate(() => {
      if ((r.humidite || []).length >= C.MAX_HUMIDITE)
        throw Error('100 relevés au plus par pièce.');
      r.humidite = [
        ...(r.humidite || []),
        { id: C.item().id, surface: humSurface, valeur: Math.round(v * 10) / 10 },
      ];
    })
  ) {
    input.value = '';
    input.focus();
  }
}
// Distance d'un point à un mur (segment).
function segmentGap(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
    u = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
}
// Points sur le plan : sur le mur, répartis s'il y en a plusieurs, légèrement à l'intérieur ;
// sol et plafond au centre (plafond en cercle vide). Numéros = ordre de saisie.
export function humidityMarkup(r, svg) {
  const list = r.humidite || [];
  if (!list.length) return '';
  const outline = svg.querySelector('polygon.outline');
  if (!outline?.points) return '';
  let pts = Array.from(outline.points, (p) => [p.x, p.y]);
  if (pts.length > 1 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1])
    pts = pts.slice(0, -1);
  if (pts.length < 3) return '';
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length,
    cy = pts.reduce((a, p) => a + p[1], 0) / pts.length,
    count = {},
    seen = {};
  list.forEach((x) => (count[x.surface] = (count[x.surface] || 0) + 1));
  const mid = list.filter((x) => !/^wall/.test(x.surface)).length;
  let centre = 0,
    base = [cx, cy + 24];
  // Pièce en L : le centre peut tomber hors de la pièce. Les numéros du sol et du plafond se
  // mettent alors là où il y a le plus de place, sur la même ligne.
  if (!spInside(base, pts)) {
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]),
      x0 = Math.min(...xs),
      y0 = Math.min(...ys),
      dx = (Math.max(...xs) - x0) / 24,
      dy = (Math.max(...ys) - y0) / 24;
    let room = -1;
    for (let i = 1; i < 24; i++)
      for (let j = 1; j < 24; j++) {
        const p = [x0 + dx * i, y0 + dy * j];
        if (!spInside(p, pts)) continue;
        const gap = Math.min(...pts.map((a, n) => segmentGap(p, a, pts[(n + 1) % pts.length])));
        if (gap > room) [room, base] = [gap, p];
      }
  }
  // La surface écrite au milieu : dans un couloir, le numéro d'un mur tombait dessus (0.76.0).
  const labels = [...svg.querySelectorAll('text')]
      .filter((t) => /^[\d\s,]+m²$/.test(t.textContent.trim()))
      .map((t) => [+t.getAttribute('x'), +t.getAttribute('y'), t.textContent.trim().length * 4.5]),
    placed = [],
    free = (p) =>
      labels.every(([x, y, w]) => Math.abs(p[0] - x) > w + 11 || Math.abs(p[1] - y) > 20) &&
      placed.every((o) => Math.hypot(p[0] - o[0], p[1] - o[1]) > 19);
  return list
    .map((x, i) => {
      const k = x.surface,
        j = (seen[k] = (seen[k] || 0) + 1) - 1;
      let px, py;
      if (/^wall/.test(k)) {
        const w = k.charCodeAt(4) - 65;
        if (w >= pts.length) return '';
        const a = pts[w],
          b = pts[(w + 1) % pts.length],
          t = (j + 1) / (count[k] + 1),
          len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        let nx = -(b[1] - a[1]) / len,
          ny = (b[0] - a[0]) / len;
        px = a[0] + (b[0] - a[0]) * t;
        py = a[1] + (b[1] - a[1]) * t;
        // Côté intérieur : pour une pièce en L, le centre peut être de l'autre côté du mur.
        if (!spInside([px + nx * 0.5, py + ny * 0.5], pts)) [nx, ny] = [-nx, -ny];
        px += nx * 13;
        py += ny * 13;
        // Place prise : le numéro glisse le long de son mur, au plus près.
        const from = [px, py];
        for (let s = 0; s <= len && !free([px, py]); s += 4)
          for (const way of [-1, 1]) {
            const at = t + (way * s) / len,
              q = [
                from[0] + ((b[0] - a[0]) * way * s) / len,
                from[1] + ((b[1] - a[1]) * way * s) / len,
              ];
            if (at * len > 12 && (1 - at) * len > 12 && free(q)) {
              [px, py] = q;
              break;
            }
          }
        placed.push([px, py]);
      } else {
        px = base[0] + (centre++ - (mid - 1) / 2) * 24;
        py = base[1];
      }
      return (
        '<g class="hum-pt' +
        (/^ceiling/.test(k) ? ' is-ceiling' : '') +
        '" aria-hidden="true"><circle cx="' +
        px.toFixed(1) +
        '" cy="' +
        py.toFixed(1) +
        '" r="9"/><text x="' +
        px.toFixed(1) +
        '" y="' +
        (py + 4).toFixed(1) +
        '" text-anchor="middle">' +
        (i + 1) +
        '</text></g>'
      );
    })
    .join('');
}
// ── 0.26.0 (AvG) : suspicion plomb ou amiante, sur n'importe quel dossier ───────────────
// Une suspicion = plomb ou amiante, sur une surface ou toute la pièce, avec la suite à donner
// (rapport déjà reçu, diagnostic à demander, labo à envoyer). Rien d'obligatoire.
let suspEdit = null,
  suspPhotoTag = '';
export function editSusp(id) {
  suspEdit = id;
}
export function forgetSuspPhoto() {
  suspPhotoTag = '';
}
export function pollutionHint(construction) {
  if (construction === 'Avant 1949')
    return 'Bâtiment d’avant 1949 : <b>pensez au plomb</b> (peintures) et <b>à l’amiante</b> avant d’intervenir.';
  if (construction === '1949 à 1997')
    return 'Bâtiment d’avant juillet 1997 : <b>pensez à l’amiante</b> avant d’intervenir (plaques et ardoises de toit, conduits, colles, dalles, enduits). Du <b>plomb</b> reste possible dans les peintures.';
  return '';
}
export const suspTag = (x) =>
  '<span class="susp-tag is-' +
  (x.polluant === 'Plomb' ? 'plomb' : 'amiante') +
  '">' +
  esc(x.polluant) +
  '</span>';
export const suspValeur = (x) =>
  x.valeur === null || x.valeur === undefined
    ? ''
    : x.valeur.toLocaleString('fr-FR', { maximumFractionDigits: 2 }).replace(/\u202f/g, ' ') +
      (x.polluant === 'Plomb' ? ' µg/m²' : '');
// Texte court : « Dalles + colle · Labo à envoyer », « Rapport déjà reçu · Positif 2 400 µg/m² ».
export const suspText = (x) =>
  [x.materiau, x.suite, [x.resultat, suspValeur(x)].filter(Boolean).join(' ')]
    .filter(Boolean)
    .map(esc)
    .join(' · ');
// Pastilles sous la ligne d'une surface (Surfaces) : la suspicion reste visible.
// Murs repliés : toutes les suspicions posées sur un mur remontent sur la ligne « Murs ».
export const suspRow = (r, key, anyWall = false) => {
  const html = suspBadges(r, key, anyWall);
  return html ? '<div class="surface-susp">' + html + '</div>' : '';
};
export const suspBadges = (r, key, anyWall = false) =>
  (r.suspicions || [])
    .filter(
      (x) =>
        x.ou === key ||
        (x.ou === 'walls' && /^wall/.test(key)) ||
        (anyWall && /^walls?[A-Z]?$/.test(x.ou)) ||
        stairSuspOn(r, x.ou, key, anyWall),
    )
    .map(
      (x) =>
        '<span class="susp-tag is-' +
        (x.polluant === 'Plomb' ? 'plomb' : 'amiante') +
        '">' +
        esc(x.polluant) +
        ' suspecté' +
        (anyWall && /^wall[A-Z](_|$)/.test(x.ou) ? ' · mur ' + x.ou[4] : '') +
        (x.suite && !x.resultat ? ' · ' + esc(x.suite.toLowerCase()) : '') +
        (x.resultat ? ' · ' + esc(x.resultat.toLowerCase()) : '') +
        '</span> ',
    )
    .join('');
function suspPlaces(r) {
  if (r.shape === 'stair') return ['piece', 'niv_' + stLevel(r).lid, ...stairPlaces(r, true)];
  const m = C.measure(r),
    walls = (m.error ? [] : m.rows).filter((x) => /^wall/.test(x.key)).map((x) => x.key);
  return [
    'piece',
    ...(r.shape === 'facade' ? [] : ['floor']),
    ...(walls.length > 1 ? ['walls'] : []),
    ...(walls.length
      ? walls
      : r.shape === 'facade'
        ? ['wallA']
        : ['wallA', 'wallB', 'wallC', 'wallD']),
    ...(r.shape === 'facade' ? [] : ['ceiling', ...C.ceilingPanels(r).map((p) => p.key)]),
  ];
}
const suspChips = (field, values, current, label = (v) => v) =>
  values
    .map(
      (v) =>
        '<button type="button" class="chip cursor-interaction" data-susp-set="' +
        field +
        '" data-value="' +
        esc(v) +
        '" aria-pressed="' +
        (v === current) +
        '">' +
        esc(label(v)) +
        '</button>',
    )
    .join('');
export function renderSusp(r) {
  const box = q('#mw-susp');
  if (!box || !r) return;
  const list = r.suspicions || [],
    hint = pollutionHint(C.missionOf(ctx().p).construction);
  if (suspEdit && !list.some((x) => x.id === suspEdit)) suspEdit = null;
  const x = list.find((y) => y.id === suspEdit);
  box.innerHTML =
    '<div class="susp-head"><h4>Suspicion plomb / amiante</h4><span class="susp-add">' +
    C.POLLUANTS.map(
      (v) =>
        '<button type="button" class="quiet cursor-interaction" data-susp-new="' +
        v +
        '"' +
        (list.length >= C.MAX_SUSPICIONS ? ' disabled' : '') +
        '>+ ' +
        v +
        '</button>',
    ).join('') +
    '</span></div>' +
    (hint ? '<p class="pollution-hint">' + hint + '</p>' : '') +
    (list.length
      ? '<ul class="susp-list">' +
        list
          .map(
            (y) =>
              '<li' +
              (y.id === suspEdit ? ' class="is-open"' : '') +
              '><button type="button" class="susp-line cursor-interaction" data-susp-open="' +
              esc(y.id) +
              '" aria-expanded="' +
              (y.id === suspEdit) +
              '">' +
              suspTag(y) +
              ' <b>' +
              esc(C.suspicionOuLabel(y.ou, r)) +
              '</b> <span>' +
              (suspText(y) || '<i>suite à préciser</i>') +
              '</span></button>' +
              trashBtn('data-susp-remove="' + esc(y.id) + '" aria-label="Supprimer la suspicion"') +
              '</li>',
          )
          .join('') +
        '</ul>'
      : '') +
    (x
      ? '<div class="susp-edit is-' +
        (x.polluant === 'Plomb' ? 'plomb' : 'amiante') +
        '" id="mw-susp-edit"><div class="dde-row"><span>Quoi</span><div class="chips">' +
        suspChips('polluant', C.POLLUANTS, x.polluant) +
        '</div></div><div class="dde-row"><span>Où</span><div class="chips">' +
        suspChips('ou', suspPlaces(r), x.ou, (k) =>
          /^wall[A-Z](_|$)/.test(k)
            ? k[4]
            : /^niv_/.test(k)
              ? 'Tout le ' + stLevel(r).name
              : C.stairPlaceLabel(k, r, true) || C.suspicionOuLabel(k, r),
        ) +
        '</div></div><label>Matériau (facultatif)<input data-susp-field="materiau" maxlength="120" value="' +
        esc(x.materiau) +
        '" placeholder="Ex. : dalles + colle, peinture des huisseries" autocomplete="off"></label><div class="dde-row"><span>Suite</span><div class="chips">' +
        suspChips('suite', C.SUSPICION_SUITES, x.suite) +
        '</div></div>' +
        (x.suite === 'Rapport déjà reçu' || x.resultat || x.valeur !== null
          ? '<div class="dde-row"><span>Résultat</span><div class="chips">' +
            suspChips('resultat', C.SUSPICION_RESULTATS, x.resultat) +
            '</div></div>' +
            (x.polluant === 'Plomb' || x.valeur !== null
              ? '<label class="hum-value">Valeur du labo (facultatif)<span><input data-susp-field="valeur" type="number" min="0" step="any" inputmode="decimal" value="' +
                (x.valeur === null ? '' : x.valeur) +
                '" autocomplete="off"> ' +
                (x.polluant === 'Plomb' ? 'µg/m²' : '') +
                '</span></label>'
              : '')
          : '') +
        '<div class="susp-actions"><button type="button" class="cursor-interaction" data-susp-photo><i data-lucide="camera" aria-hidden="true"></i>Photo du matériau</button><button type="button" class="primary cursor-interaction" data-susp-close>✓ OK</button></div></div>'
      : '');
  refreshIcons();
}
// Toutes les suspicions du relevé, pour le Bureau et le départ du chantier.
export function allSuspicions(p) {
  const out = [];
  for (const b of p.buildings)
    for (const f of b.floors)
      for (const r of f.rooms) for (const x of r.suspicions || []) out.push({ b, f, r, x });
  return out;
}
// Départ du chantier (0.23.0, AvG) : rappel à cocher, jamais bloquant.
export const departItems = (p) =>
  [
    ['photos', 'Photos du sinistre prises'],
    ['taux', 'Relevés de taux d’humidité pris'],
    ['materiel', 'Tout le matériel récupéré'],
    ['suspicions', 'Suspicions plomb / amiante : photos prises et demande notée'],
  ].filter(([k]) => (k !== 'taux' || isDde(p)) && (k !== 'suspicions' || allSuspicions(p).length));
export const departDone = (p) => departItems(p).every(([k]) => p.depart?.[k]);

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupDiagnostics() {
  q('#mw-assechement').addEventListener('click', (e) => {
    const v = e.target.closest('[data-dry]')?.dataset.dry;
    if (!v) return;
    mutate(() => setDry(ctx().r, dryOf(ctx().r) === v ? '' : v));
    q('#mw-assechement [data-dry="' + v + '"]')?.focus({ preventScroll: true });
  });
  q('#mw-hum-add').addEventListener('click', addHumidite);
  q('#mw-hum-value').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    addHumidite();
  });
  q('#mw-pane-humidite').addEventListener('click', (e) => {
    const pick = e.target.closest('[data-hum-surface]');
    if (pick) {
      humSurface = pick.dataset.humSurface;
      renderHumidite(ctx().r);
      q('#mw-hum-value').focus();
      return;
    }
    const del = e.target.closest('[data-hum-remove]');
    if (del) {
      const r = ctx().r;
      mutate(() => (r.humidite = (r.humidite || []).filter((x) => x.id !== del.dataset.humRemove)));
    }
  });
  q('#mw-susp').addEventListener('click', (e) => {
    const r = ctx().r;
    if (!r) return;
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.suspNew) {
      const id = C.item().id;
      mutate(() => {
        if ((r.suspicions || []).length >= C.MAX_SUSPICIONS)
          throw Error('50 suspicions au plus par pièce.');
        r.suspicions = [
          ...(r.suspicions || []),
          {
            id,
            polluant: d.suspNew,
            ou: 'piece',
            materiau: '',
            suite: '',
            resultat: '',
            valeur: null,
          },
        ];
        suspEdit = id;
      });
      return;
    }
    if (d.suspOpen) {
      suspEdit = suspEdit === d.suspOpen ? null : d.suspOpen;
      renderSusp(r);
      return;
    }
    if (d.suspRemove) {
      mutate(() => (r.suspicions = (r.suspicions || []).filter((x) => x.id !== d.suspRemove)));
      return;
    }
    if (d.suspClose !== undefined) {
      suspEdit = null;
      renderSusp(r);
      return;
    }
    const x = (r.suspicions || []).find((y) => y.id === suspEdit);
    if (!x) return;
    if (d.suspPhoto !== undefined) {
      suspPhotoTag =
        /^(floor|ceiling\d*|wall[A-Z]|(floor|ceiling)[SP]_.+|wall[A-Z]_.+|niv_.+)$/.test(x.ou)
          ? x.ou
          : '';
      photoBtn.click();
      return;
    }
    if (d.suspSet) {
      const field = d.suspSet,
        value = field === 'polluant' || field === 'ou' || x[field] !== d.value ? d.value : '';
      mutate(() => {
        x[field] = value;
        if (field === 'polluant' && value !== 'Plomb' && x.suite !== 'Rapport déjà reçu')
          x.valeur = null;
      });
    }
  });
  q('#mw-susp').addEventListener('change', (e) => {
    const input = e.target.closest('[data-susp-field]'),
      r = ctx().r,
      x = (r?.suspicions || []).find((y) => y.id === suspEdit);
    if (!input || !x) return;
    if (input.dataset.suspField === 'materiau')
      mutate(() => (x.materiau = input.value.trim().slice(0, 120)));
    else {
      const raw = input.value.trim().replace(',', '.'),
        v = Number(raw);
      if (raw && (!Number.isFinite(v) || v < 0)) {
        message('Tapez le chiffre du rapport du labo.', true);
        return;
      }
      mutate(() => (x.valeur = raw ? v : null));
    }
  });
  leave.addEventListener('change', (e) => {
    const box = e.target.closest('[data-depart]');
    if (!box) return;
    const p = ctx().p;
    mutate(() => (p.depart = { ...(p.depart || {}), [box.dataset.depart]: box.checked }));
  });
}

export { suspPhotoTag };
