/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Page 1 « Synthèse » du rapport de visite et fenêtre « Pour qui ? » (0.54.0, AvG 19/12).
//
// Une page lisible en 30 secondes, adaptée au destinataire : Expert (précis et chiffré),
// Bailleur / syndic (où, quoi, et ensuite ?), Assuré / occupant (en mots simples). Tout vient
// des saisies du dossier, rien à remplir en plus : le texte « En bref » est écrit par Métré et
// reste modifiable ; les photos clés sont celles marquées ★ pendant la visite. Aucun prix.
// Le reste du rapport (détail du dossier, plan d'ensemble, fiches pièce, bilan) ne change pas.

import { C, esc, fmt, message, root } from './base.js';
import { ctx } from './state.js';
import { mutate } from './navigation.js';
import { SP_MARK, SP_PRINT_SMOKE, spBounds, spNum } from './site-plan-geometry.js';
import { sitePlanContent, sitePlanUsed } from './site-plan-draw.js';
import { lowerFirst } from './bureau.js';
import { PH, photoPdfImg, photoTagLabel } from './photos.js';
import {
  attentionItems,
  exportReport,
  reportRooms,
  rpDate,
  rpDeblais,
  rpFamily,
  rpM2,
} from './report.js';

const RP_AUDIENCES = [
  ['expert', 'Expert', 'Précis et chiffré : m² par pièce, méthode'],
  ['bailleur', 'Bailleur / syndic', 'Où, quoi, conditions, prochaines étapes'],
  ['assure', 'Assuré / occupant', 'En mots simples, ce qu’il doit prévoir'],
];
const RP_FOR_KEY = 'metre-rapport-pour';
export const RP_FAM_WORD = { floor: 'sol', walls: 'murs', ceiling: 'plafond' };
const rpForDialog = document.createElement('dialog');
let rpFor = null; // { list: [...], done: [...] } pendant que la fenêtre est ouverte

// Derniers destinataires cochés (réglage de l'appareil, pas du dossier). Expert par défaut.
function rpForGet() {
  try {
    const v = JSON.parse(localStorage.getItem(RP_FOR_KEY) || 'null');
    const ok = Array.isArray(v) ? RP_AUDIENCES.map(([k]) => k).filter((k) => v.includes(k)) : [];
    if (ok.length) return ok;
  } catch {
    // réglage illisible : on repart du défaut
  }
  return ['expert'];
}
function rpForSet(list) {
  try {
    localStorage.setItem(RP_FOR_KEY, JSON.stringify(list));
  } catch {
    // stockage indisponible : le choix vaut pour cette fois
  }
}
export const rpAudienceLabel = (k) => (RP_AUDIENCES.find(([a]) => a === k) || RP_AUDIENCES[0])[1];
const rpList = (names) =>
  names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' et ' + names.at(-1);
const rpPlural = (n, one, many) => n + ' ' + (n > 1 ? many : one);

// Enfumage le plus fort d'une pièce (cage d'escalier : par niveau).
export function synthSmoke(r) {
  if (r.shape === 'stair')
    return r.stair.levels.reduce(
      (a, lv) => (Number.isInteger(lv.smoke) && lv.smoke > (a ?? -1) ? lv.smoke : a),
      null,
    );
  return Number.isInteger(r.enfumage) ? r.enfumage : null;
}

// Somme d'une liste de lignes par famille : c = à décontaminer, r = à déposer (cu / ru : une
// quantité est à confirmer ; cn / rn : nombre de lignes).
export function synthSums(lines) {
  const sums = {};
  for (const fam of ['floor', 'walls', 'ceiling'])
    sums[fam] = { c: 0, r: 0, cu: false, ru: false, cn: 0, rn: 0 };
  for (const l of lines) {
    const fam = rpFamily(l);
    if (!fam) continue;
    const k = l.categorie === 'À déposer' ? 'r' : 'c';
    sums[fam][k + 'n']++;
    if (l.quantite === null || l.quantite === undefined) sums[fam][k + 'u'] = true;
    else sums[fam][k] += l.quantite;
  }
  return sums;
}
// « Déposer + décontaminer » : surface à décontaminer une fois le revêtement déposé. Elle est
// comptée dans les deux tableaux, avec la mention « après dépose ».
function synthAfter(r, sums, keep) {
  const m = C.measure(r);
  for (const fam of SYNTH_FAMS) sums[fam].after = 0;
  if (m.error) return sums;
  for (const row of m.rows) {
    if (keep && !keep(row.key)) continue;
    const fam = /^floor/.test(row.key) ? 'floor' : /^wall/.test(row.key) ? 'walls' : 'ceiling';
    for (const z of row.zones)
      if (z.treat && z.action === 'depnet' && z.valid) sums[fam].after += z.net;
  }
  return sums;
}
// Données de la synthèse, calculées une fois pour les trois versions.
function synthData(p, rooms, surfaceLines) {
  const mission = C.missionOf(p),
    appel = C.appelOf(p);
  const rows = rooms.map((x) => {
    const lines = surfaceLines(x),
      sums = synthAfter(x.r, synthSums(lines)),
      isLanding = (key) => /^(floor|ceiling)P/.test(key || ''),
      landing = (l) => isLanding(l.surfaces?.[0]);
    const fams = (k) =>
      ['floor', 'walls', 'ceiling'].filter((f) => sums[f][k] > 0 || sums[f][k + 'u']);
    const smoke = synthSmoke(x.r),
      clean = fams('c'),
      remove = fams('r');
    return {
      ...x,
      smoke,
      sums,
      // Cage d'escalier : marches et sous-face d'un côté, paliers de l'autre, jamais additionnés.
      parts:
        x.r.shape === 'stair'
          ? {
              steps: synthAfter(
                x.r,
                synthSums(lines.filter((l) => !landing(l))),
                (key) => !isLanding(key),
              ),
              landings: synthAfter(x.r, synthSums(lines.filter(landing)), isLanding),
            }
          : null,
      clean,
      remove,
      touched: clean.length > 0 || remove.length > 0 || smoke > 0,
    };
  });
  const touched = rows.filter((x) => x.touched),
    spared = rows.filter((x) => !x.touched && x.smoke === 0);
  // Départs du sinistre posés sur le plan d'ensemble : la pièce qui contient le repère.
  const origins = [];
  for (const b of p.buildings)
    for (const f of b.floors)
      for (const m of f.marks || []) {
        const it = C.planLayout(f).find(
          (i) => m.x >= i.x && m.x <= i.x + i.w && m.y >= i.y && m.y <= i.y + i.h,
        );
        origins.push({ kind: m.kind, room: it?.r.name || '', place: f.name || '' });
      }
  const smoked = touched.filter((x) => x.smoke > 0).sort((a, b) => b.smoke - a.smoke);
  const items = attentionItems(p, rooms, mission);
  const meubles = touched.filter((x) => x.lines.some((l) => l.categorie === 'Meuble libre'));
  const deb = rooms
    .map((x) => [x.r.name, rpDeblais(x.r).reduce((a, d) => a + d.qty, 0)])
    .filter(([, v]) => v > 0);
  return { mission, appel, rows, touched, spared, origins, smoked, items, meubles, deb };
}

// Phrases « En bref », en HTML (gras sur l'essentiel).
function synthBrief(d) {
  const { mission, touched, spared, origins, smoked } = d,
    b = (t) => '<b>' + esc(t) + '</b>',
    lines = [];
  const origin = origins
    .filter((o) => o.room)
    .map((o) => (o.kind === 'eau' ? 'départ des eaux' : 'départ du feu') + ' : ' + b(o.room));
  if (origin.length) lines.push(['Origine', origin.join(' ; ')]);
  else if (mission.sinistres.includes('Dégât des eaux') && mission.fuiteOrigine)
    lines.push([
      'Origine',
      'fuite · ' +
        b(mission.fuiteOrigine) +
        (mission.fuiteReparee ? ' · cause réparée : ' + esc(lowerFirst(mission.fuiteReparee)) : ''),
    ]);
  else if (smoked.length)
    lines.push(['Origine', 'pièce la plus touchée : ' + b(smoked[0].r.name) + ' (à confirmer)']);
  if (touched.length) {
    let t = b(rpPlural(touched.length, 'pièce touchée', 'pièces touchées'));
    if (smoked.length > 1 && smoked[0].smoke !== smoked.at(-1).smoke)
      t +=
        ', enfumage de ' +
        b(lowerFirst(C.ENFUMAGE[smoked.at(-1).smoke])) +
        ' (' +
        esc(smoked.at(-1).r.name) +
        ') à ' +
        b(lowerFirst(C.ENFUMAGE[smoked[0].smoke])) +
        ' (' +
        esc(smoked[0].r.name) +
        ')';
    else if (smoked.length) t += ', enfumage ' + b(lowerFirst(C.ENFUMAGE[smoked[0].smoke]));
    if (spared.length && spared.length <= 4)
      t += '. Sans dégât : ' + esc(rpList(spared.map((x) => x.r.name)));
    lines.push(['Étendue', t + '.']);
  }
  const removes = touched.filter((x) => x.remove.length);
  if (removes.length)
    lines.push([
      'À déposer',
      removes
        .map(
          (x) =>
            esc(x.r.name) +
            ' : ' +
            x.remove
              .map(
                (f) =>
                  RP_FAM_WORD[f] +
                  ' ' +
                  (x.sums[f].ru ? 'à confirmer' : '<b>' + rpM2(x.sums[f].r) + '</b>'),
              )
              .join(', '),
        )
        .join(' ; ') + '.',
    ]);
  const cleans = touched.filter((x) => x.clean.length);
  if (cleans.length)
    lines.push([
      'À décontaminer',
      cleans.length === touched.length && (removes.length || cleans.length > 3)
        ? 'toutes les pièces touchées, détail ci-dessous.'
        : esc(rpList(cleans.map((x) => x.r.name))) + '.',
    ]);
  return lines;
}
// Texte « En bref » modifiable (fenêtre « Pour qui ? ») : version texte des phrases.
function synthBriefText(lines) {
  const box = document.createElement('div');
  return lines
    .map(([k, html]) => {
      box.innerHTML = html;
      return k + ' : ' + box.textContent;
    })
    .join('\n');
}
// « En bref » saisi à la main : remplace le texte automatique dans les trois versions.
// 0.81.0 (AvG 28/12) : plan d'ensemble dans le PDF, oui ou non ; choix gardé avec le dossier.
export const rpPlanOn = (p) => p.synthese?.plan !== false;
const rpPlanMade = (p) => p.buildings.some((b) => b.floors.some(sitePlanUsed));
function saveSynthese(p, bref, plan) {
  const next = { ...(bref ? { bref } : {}), ...(plan ? {} : { plan: false }) };
  if (Object.keys(next).length) p.synthese = next;
  else delete p.synthese;
}
const synthCustom = (p) => (typeof p.synthese?.bref === 'string' ? p.synthese.bref.trim() : '');
function synthBriefHtml(p) {
  return (
    '<ul>' +
    synthCustom(p)
      .split(/\n+/)
      .filter((l) => l.trim())
      .map((l) => '<li>' + esc(l.trim()) + '</li>')
      .join('') +
    '</ul>'
  );
}

// Photos clés : celles marquées ★, dans l'ordre des pièces ; sans étoile, les premières photos
// des pièces les plus touchées. Au plus 3.
function synthPhotos(rows) {
  const all = [];
  for (const x of rows) for (const ph of x.r.photos || []) all.push({ x, ph });
  const keys = all.filter((a) => a.ph.key);
  if (keys.length) return { list: keys.slice(0, 3), auto: false };
  const rank = (x) => (x.remove.length ? 10 : 0) + (x.smoke || 0);
  return {
    list: all
      .filter((a) => a.x.touched)
      .sort((a, b) => rank(b.x) - rank(a.x))
      .slice(0, 3),
    auto: true,
  };
}
function synthPhotosHtml(rows, n = 3) {
  const { list } = synthPhotos(rows);
  if (!list.length) return '';
  return (
    '<div class="rp-syn-photos">' +
    list
      .slice(0, n)
      .map(
        ({ x, ph }, i) =>
          '<figure><div class="rp-syn-img">' +
          photoPdfImg(ph) +
          '</div><figcaption><b>' +
          (i + 1) +
          '.</b> ' +
          esc(
            [x.r.name, ph.note || (ph.tag ? photoTagLabel(x.r, ph.tag) : '')]
              .filter(Boolean)
              .join(' · '),
          ) +
          '</figcaption></figure>',
      )
      .join('') +
    '</div>'
  );
}

// Plan d'ensemble en miniature : l'étage du départ du sinistre, sinon celui où le plus de
// pièces touchées sont placées. Absent si le plan n'a pas été fait (il reste facultatif).
function synthPlanFloor(p, d) {
  if (!rpPlanOn(p)) return null;
  let best = null,
    score = -1;
  for (const b of p.buildings)
    for (const f of b.floors) {
      if (!sitePlanUsed(f)) continue;
      const s =
        (f.marks || []).length * 100 +
        f.rooms.filter((r) => r.plan && d.touched.some((x) => x.r === r)).length;
      if (s > score) ((best = f), (score = s));
    }
  return best;
}
function synthPlan(p, d) {
  const best = synthPlanFloor(p, d);
  if (!best) return '';
  const here = best.rooms.filter((x) => x.plan),
    levels = new Set(here.map(synthSmoke)),
    { svg, items } = sitePlanContent(best, { print: true }),
    bb = spBounds(items, best.marks),
    pad = 0.3,
    kinds = [...new Set((best.marks || []).map((m) => m.kind))];
  return (
    '<div class="rp-syn-plan"><svg viewBox="' +
    [bb.x - pad, bb.y - pad, bb.w + 2 * pad, bb.h + 2 * pad].map(spNum).join(' ') +
    '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Plan d’ensemble">' +
    svg +
    '</svg><div class="rp-syn-legend">' +
    // Seulement les niveaux présents sur ce plan.
    (C.ENFUMAGE.some((l, i) => levels.has(i)) ? '<span>Enfumage :</span>' : '') +
    C.ENFUMAGE.map((l, i) =>
      levels.has(i)
        ? '<span><i style="background:' +
          SP_PRINT_SMOKE[i] +
          ';opacity:.55"></i>' +
          esc(l) +
          '</span>'
        : '',
    ).join('') +
    kinds
      .map((k) => '<span>' + SP_MARK[k].icon + ' ' + esc(SP_MARK[k].label) + '</span>')
      .join('') +
    (best.name ? '<span class="rp-syn-floor">' + esc(best.name) + '</span>' : '') +
    '</div></div>'
  );
}

// Version Expert, 0.74.0 (choix d'AvG) : page 1 = points d'attention en bandeau, grand plan et
// totaux ; page 2 = surfaces par pièce, « À déposer » puis « À décontaminer » par étage, en m²
// nets. L'enfumage est écrit sans couleur (le plan a les siennes). Sol, murs et plafond ne sont
// jamais mélangés ; les quantités à confirmer ne sont pas comptées dans les totaux.
export const SYNTH_FAMS = ['floor', 'walls', 'ceiling'];
export const synthNum = (v) => esc(fmt(Math.round(v * 100) / 100)) + ' m²';
function synthTotals(d, list = d.touched) {
  const tot = synthSums([]),
    unknown = new Set();
  for (const x of list) {
    if (!x.complete) continue;
    for (const f of SYNTH_FAMS) {
      const s = x.sums[f];
      tot[f].c += s.c;
      tot[f].r += s.r;
      if (s.cu || s.ru) unknown.add(x.r.name);
    }
  }
  const any = (k) => SYNTH_FAMS.some((f) => tot[f][k] > 0);
  return {
    tot,
    any,
    unknown: [...unknown],
  };
}
// Points d'attention en bandeau, sur toute la largeur.
function synthBand(items) {
  if (!items.length) return '';
  return synthFrame(
    'is-warn',
    'Points d’attention',
    '<div class="rp-syn-band" style="--rp-cols:' +
      // Trois par ligne au plus ; le texte le plus long prend la colonne la plus large.
      (items.length > 3
        ? 'repeat(3, 1fr)'
        : items.map((it) => Math.round(Math.sqrt(it.text.length + 10)) + 'fr').join(' ')) +
      '">' +
      items
        .map(
          (it) =>
            '<div><b>' +
            esc(it.kind + (it.status === 'Recensés' ? '' : ' · ' + lowerFirst(it.status))) +
            '</b>' +
            esc(it.text) +
            '</div>',
        )
        .join('') +
      '</div>',
  );
}
// Un cadre par partie de la page 1, avec son titre.
export const synthFrame = (cls, title, body) =>
  body ? '<div class="rp-frame ' + cls + '"><h2>' + esc(title) + '</h2>' + body + '</div>' : '';
function synthContext(p, d, sinistre) {
  // « En bref » saisi à la main garde sa place.
  if (synthCustom(p)) return synthBriefHtml(p);
  const { smoked, touched, mission } = d,
    rooms = [...new Set(d.origins.map((o) => o.room).filter(Boolean))],
    low = smoked.at(-1)?.smoke,
    high = smoked[0]?.smoke;
  return synthIds(d, [
    ['Type', sinistre],
    [
      'Départ',
      rooms.length
        ? rpList(rooms)
        : mission.sinistres.includes('Dégât des eaux') && mission.fuiteOrigine,
    ],
    ['Pièces touchées', touched.length ? String(touched.length) : ''],
    [
      'Enfumage',
      smoked.length
        ? low === high
          ? C.ENFUMAGE[high]
          : C.ENFUMAGE[low] + ' à ' + lowerFirst(C.ENFUMAGE[high])
        : '',
    ],
    ['Occupant', d.appel.occupant],
    ['Construction', C.constructionText(mission.construction)],
  ]);
}
function synthTotalsHtml(d) {
  const { tot, any } = synthTotals(d),
    row = (k, label) =>
      any(k)
        ? '<tr class="is-' +
          k +
          '"><th>' +
          label +
          '</th>' +
          SYNTH_FAMS.map(
            (f) => '<td>' + (tot[f][k] > 0 ? synthNum(tot[f][k]) : '—') + '</td>',
          ).join('') +
          '</tr>'
        : '';
  if (!any('c') && !any('r')) return '';
  return (
    '<table class="rp-syn-sum"><thead><tr><th></th><th>Sol</th><th>Murs</th><th>Plafond</th></tr></thead><tbody>' +
    row('c', 'À décontaminer') +
    row('r', 'À déposer') +
    '</tbody></table>'
  );
}
// Un cadre de la page « Surfaces par pièce », repris par le bilan : même modèle, mêmes colonnes.
export function synthTable(k, title, body, stair) {
  return (
    '<table class="rp-syn-table is-' +
    k +
    (stair ? ' is-stair' : '') +
    '"><colgroup><col><col><col><col></colgroup><thead><tr><th>' +
    (k === 'r'
      ? 'À déposer' + (title ? ' <small>· ' + esc(title) + '</small>' : '')
      : title === null
        ? 'À décontaminer'
        : esc(title || 'Pièces') + ' <small>· À décontaminer</small>') +
    '</th><th>Sol</th><th>Murs</th><th>Plafond</th></tr></thead><tbody>' +
    body +
    '</tbody></table>'
  );
}
export function synthTotalRows(tot, any) {
  const row = (k, label) =>
    any(k)
      ? '<tr class="rp-syn-total is-' +
        k +
        '"><td>' +
        label +
        '</td>' +
        SYNTH_FAMS.map(
          (f) =>
            '<td class="is-' + k + '">' + (tot[f][k] > 0 ? synthNum(tot[f][k]) : '–') + '</td>',
        ).join('') +
        '</tr>'
      : '';
  const rows = row('c', 'Total à décontaminer') + row('r', 'Total à déposer');
  return rows
    ? '<table class="rp-syn-table is-t"><colgroup><col><col><col><col></colgroup><tbody>' +
        rows +
        '</tbody></table>'
    : '';
}
function synthTables(d) {
  const { tot, any, unknown } = synthTotals(d),
    removed = d.touched.filter((x) => SYNTH_FAMS.some((f) => x.sums[f].rn)),
    // Le nom de l'étage : dans le titre s'il n'y en a qu'un, sinon à côté de chaque pièce.
    places = new Set(removed.map((x) => x.place)),
    several = new Set(d.rows.map((x) => x.place)).size > 1;
  const value = (s, k) => {
    if (!s[k + 'n']) return '<small>' + (k === 'c' && s.rn ? 'déposé' : '–') + '</small>';
    if (s[k + 'u']) return '<small>à confirmer</small>';
    if (!(s[k] > 0)) return k === 'r' ? '<small>à préciser</small>' : '';
    if (k === 'r' || !(s.after > 0)) return synthNum(s[k]);
    return (
      synthNum(s[k]) +
      '<small class="rp-st-after">' +
      (s.after < s.c - 0.005 ? 'dont ' + synthNum(s.after) + ' ' : '') +
      'après dépose</small>'
    );
  };
  const has = (sums, k) => SYNTH_FAMS.some((f) => sums[f][k + 'n']);
  const line = (name, sums, k) =>
    '<tr><td>' +
    name +
    '</td>' +
    SYNTH_FAMS.map((f) => '<td class="is-' + k + '">' + value(sums[f], k) + '</td>').join('') +
    '</tr>';
  // Une pièce, pour une action (k : c à décontaminer, r à déposer).
  const roomRows = (x, k) => {
    const word = Number.isInteger(x.smoke) ? lowerFirst(C.ENFUMAGE[x.smoke]) : '',
      smoke =
        word && (k === 'c' || !has(x.sums, 'c'))
          ? 'enfumage ' + (x.r.shape === 'stair' ? 'jusqu’à ' : '') + word
          : '',
      label = (part) =>
        '<b>' +
        esc(x.r.name) +
        '</b> <small>' +
        esc(
          [part, k === 'r' && places.size > 1 ? x.place : '', smoke].filter(Boolean).join(' · '),
        ) +
        '</small>';
    if (!x.complete)
      return k === 'c'
        ? '<tr><td>' +
            label('') +
            '</td><td colspan="3"><small class="rp-todo">' +
            esc(x.reason) +
            '</small></td></tr>'
        : '';
    if (!x.parts) return has(x.sums, k) ? line(label(''), x.sums, k) : '';
    if (k === 'c')
      return (
        (has(x.parts.steps, k)
          ? line(
              '<b>' +
                (x.parts.steps.floor.cn || x.parts.steps.ceiling.cn
                  ? 'Marches et sous-face'
                  : 'Murs') +
                '</b> <small>' +
                esc(smoke) +
                '</small>',
              x.parts.steps,
              k,
            )
          : '') + (has(x.parts.landings, k) ? line('<b>Paliers</b>', x.parts.landings, k) : '')
      );
    // Le nom dit ce que contient la ligne (les murs de la cage y sont aussi).
    const { steps, landings } = x.parts,
      both = has(steps, k),
      what = [
        ['floor', 'marches'],
        ['walls', 'murs'],
        ['ceiling', 'sous-face'],
      ]
        .filter(([f]) => steps[f][k + 'n'])
        .map(([, t]) => t)
        .join(', ');
    return (
      (both ? line(label(what), steps, k) : '') +
      (has(landings, k)
        ? line(both ? '<small class="rp-st-sub">paliers</small>' : label('paliers'), landings, k)
        : '')
    );
  };
  const removes = d.touched.map((x) => roomRows(x, 'r')).join('');
  // Un bloc par étage (et par bâtiment), dans l'ordre du dossier.
  const groups = new Map();
  for (const x of d.touched) {
    const rows = roomRows(x, 'c');
    if (!rows) continue;
    // La cage d'escalier traverse les étages : elle a son propre cadre.
    const stair = !!x.parts && x.complete,
      at = stair ? x : x.f,
      g = groups.get(at) || { place: stair ? x.r.name : x.place, rows: '', list: [], stair };
    g.rows += rows;
    g.list.push(x);
    groups.set(at, g);
  }
  // Total de l'étage : seulement s'il apprend quelque chose (plusieurs étages, plusieurs pièces).
  const part = (g) => {
    const counted = g.list.filter((x) => x.complete);
    const parts = counted[0]?.parts;
    if (g.stair ? !has(parts.steps, 'c') || !has(parts.landings, 'c') : counted.length < 2)
      return '';
    if (groups.size < 2) return '';
    const { tot: sum } = synthTotals(d, counted);
    return (
      '<tr class="rp-syn-part"><td>Total de l’' +
      (g.stair ? 'escalier' : 'étage') +
      '</td>' +
      SYNTH_FAMS.map(
        (f) => '<td class="is-c">' + (sum[f].c > 0 ? synthNum(sum[f].c) : '–') + '</td>',
      ).join('') +
      '</tr>'
    );
  };
  const others = d.rows.filter((x) => !x.touched),
    names = (l) => esc(rpList(l.map((x) => x.r.name)));
  const idle = others.filter((x) => x.complete),
    todo = others.filter((x) => !x.complete);
  return (
    (removes ? synthTable('r', several && places.size === 1 ? [...places][0] : '', removes) : '') +
    (groups.size
      ? [...groups.values()]
          .sort((a, b) => a.stair - b.stair)
          .map((g) => synthTable('c', g.place || '', g.rows + part(g), g.stair))
          .join('')
      : '') +
    synthTotalRows(tot, any) +
    '<p class="rp-syn-key">' +
    [
      d.touched.length && !removes ? 'Rien à déposer.' : '',
      d.touched.some((x) => SYNTH_FAMS.some((f) => x.sums[f].after > 0))
        ? '« Après dépose » : la même surface est à déposer, puis à décontaminer dessous. Elle est dans les deux tableaux.'
        : '',
      unknown.length
        ? 'Non comptées dans les totaux car à confirmer : ' +
          names(d.touched.filter((x) => unknown.includes(x.r.name))) +
          '.'
        : '',
      idle.length ? 'Rien à faire : ' + names(idle) + '.' : '',
      todo.length ? 'Mesures à compléter : ' + names(todo) + '.' : '',
    ]
      .filter(Boolean)
      .join(' ') +
    '</p>'
  );
}

export const RP_HOW = (p) =>
  '<p class="rp-syn-method"><b>Méthode :</b> mesures prises sur place, pièce par pièce · ' +
  (C.bpuVpp(p)
    ? 'BPU IMH : murs à décontaminer = longueur × hauteur, ouvertures comptées (vide pour plein) ; murs à déposer = ouvertures déduites'
    : 'murs nets = longueur × hauteur − ouvertures') +
  ' (détail mur par mur dans chaque fiche) · enfumage noté sur 5 niveaux, d’aucun à très fort.</p>';
// Sous-titre des tableaux de m² : ce qui est compté, selon le BPU.
export const rpAreaText = (p, plain) =>
  C.bpuVpp(p) ? 'm², décontamination en vide pour plein (BPU IMH)' : plain;

// Prochaines étapes (Bailleur) : déduites des points d'attention, sans prix ni délai.
function synthSteps(d) {
  const steps = [];
  for (const it of d.items) {
    if (it.kind === 'Amiante' && it.status !== 'Négatif')
      steps.push('Repérage amiante avant travaux (à fournir ou à commander).');
    else if (it.kind === 'Plomb' && it.status !== 'Négatif')
      steps.push('Repérage plomb avant travaux (à fournir ou à commander).');
    else if (it.kind === 'Structure')
      steps.push('Vérification de la solidité : ' + it.text.replace(/^[^:]*:\s*/, ''));
  }
  steps.push('Devis transmis séparément.');
  return [...new Set(steps)];
}
// À prévoir côté occupant (Assuré) : d'après les conditions de l'appel et le relevé.
function synthToDo(d) {
  const a = d.appel,
    out = [];
  const names = rpList(d.touched.map((x) => x.r.name));
  if (d.meubles.length)
    out.push(
      'Libérer ou regrouper le mobilier des pièces concernées : ' +
        rpList(d.meubles.map((x) => x.r.name)) +
        '.',
    );
  else if (names)
    out.push('Libérer l’accès aux pièces concernées le jour de l’intervention : ' + names + '.');
  if (a.eau === 'Coupée')
    out.push(
      'L’eau est coupée : ne la rétablir qu’une fois ' +
        (d.mission.sinistres.includes('Dégât des eaux')
          ? 'la fuite réparée.'
          : 'l’installation vérifiée.'),
    );
  if (a.electricite === 'Coupée')
    // 0.79.0 : jamais demander de remettre le courant (installation mouillée ou brûlée).
    out.push('L’électricité est coupée : ne pas la remettre avant le contrôle d’un électricien.');
  if (a.acces === 'Difficile' || a.acces === 'Étage sans ascenseur')
    out.push('Prévoir l’accès le jour de l’intervention (clés, badge, gardien).');
  if (a.stationnement === 'Difficile' || a.stationnement === 'Impossible')
    out.push('Nous signaler une place pour notre véhicule si possible.');
  if (d.items.some((it) => it.kind === 'Amiante' && it.status !== 'Négatif'))
    out.push('Si vous avez un diagnostic amiante du logement, nous le transmettre.');
  return out;
}
// Ce qui est prévu, pièce par pièce, en mots simples (Assuré).
function synthRoomSentence(x) {
  const words = (fams) => rpList(fams.map((f) => RP_FAM_WORD[f]));
  if (x.remove.length)
    return (
      'Retrait ' +
      (x.remove.length === 1 && x.remove[0] === 'walls'
        ? 'des murs abîmés'
        : 'des surfaces abîmées (' + words(x.remove) + ')') +
      (x.clean.length ? ', puis décontamination du reste.' : '.')
    );
  if (x.clean.length === 3) return 'Décontamination complète : sol, murs et plafond.';
  if (x.clean.length) return 'Décontamination : ' + words(x.clean) + '.';
  return 'Pièce enfumée : à voir sur place.';
}

export function synthHead(title, d, sub) {
  const m = d.mission,
    rdv = d.appel.rdv ? rpDate(d.appel.rdv) : '';
  return (
    '<header class="rp-top rp-syn-head"><div><h1>' +
    esc(title) +
    '</h1><div class="rp-sub">' +
    esc([m.adresse || m.client, sub].filter(Boolean).join(' · ')) +
    '</div></div><div class="rp-ref">' +
    (m.ref ? 'Mission <b>' + esc(m.ref) + '</b><br>' : '') +
    (rdv ? 'Visite le <b>' + esc(rdv.replace(/ à .*/, '')) + '</b><br>' : '') +
    'Établi le ' +
    esc(new Date().toLocaleDateString('fr-FR')) +
    '</div></header>'
  );
}
function synthIds(d, cells) {
  const shown = cells.filter(([, v]) => v);
  return shown.length
    ? '<div class="rp-syn-ids">' +
        shown
          .map(([k, v]) => '<div><small>' + esc(k) + '</small><b>' + esc(v) + '</b></div>')
          .join('') +
        '</div>'
    : '';
}
// Intitulé au-dessus, valeur dessous, quatre par ligne.
export const synthCells = (cells) =>
  cells.length
    ? '<div class="rp-syn-file">' +
      cells
        .map(([k, v]) => '<div><small>' + esc(k) + '</small><b>' + esc(v) + '</b></div>')
        .join('') +
      '</div>'
    : '';
// Mission, appel client et notes (Expert) : un seul cadre, en fin de rapport.
export const synthFile = (rows, notes) =>
  synthFrame(
    'is-file',
    'Le dossier',
    synthCells(rows.filter(([, v]) => v)) +
      (notes
        ? '<div class="rp-syn-notes"><small>Notes de l’appel</small><p>' + esc(notes) + '</p></div>'
        : ''),
  );

// Bailleur : conditions d'intervention et prochaines étapes, côte à côte.
function synthNext(d) {
  const conds = C.CONDITIONS.filter(([k]) => d.appel[k]).map(([k, label]) => [label, d.appel[k]]);
  return (
    '<div class="rp-syn-next' +
    (conds.length ? '' : ' is-solo') +
    '">' +
    synthFrame('is-conds', 'Conditions d’intervention', synthCells(conds)) +
    synthFrame(
      'is-steps',
      'Prochaines étapes',
      '<ol>' +
        synthSteps(d)
          .map((t) => '<li>' + esc(t) + '</li>')
          .join('') +
        '</ol>',
    ) +
    '</div>'
  );
}
// Assuré : ce qui est prévu dans chaque pièce, en mots simples, un cadre par étage.
function synthPlanned(d) {
  const groups = new Map();
  for (const x of d.rows) {
    if (!x.touched && !d.spared.includes(x)) continue;
    if (!groups.has(x.f)) groups.set(x.f, []);
    groups.get(x.f).push(x);
  }
  return [...groups.values()]
    .map(
      (list) =>
        '<table class="rp-syn-table is-c is-words"><colgroup><col><col></colgroup><thead><tr><th>' +
        esc(list[0].place || 'Pièces') +
        '</th><th>Ce qui est prévu</th></tr></thead><tbody>' +
        list
          .map(
            (x) =>
              '<tr><td><b>' +
              esc(x.r.name) +
              '</b></td><td' +
              (x.remove.length ? ' class="rp-r"' : '') +
              '>' +
              (x.touched ? esc(synthRoomSentence(x)) : '<small>Rien à faire.</small>') +
              '</td></tr>',
          )
          .join('') +
        '</tbody></table>',
    )
    .join('');
}
// Début du rapport : même modèle pour les trois destinataires (0.76.0). Page 1 = points
// d'attention, sinistre, grand plan, puis ce qui compte pour le lecteur ; ensuite les surfaces.
export function synthesisPage(p, rooms, surfaceLines, audience) {
  const d = synthData(p, rooms, surfaceLines),
    plan = synthPlan(p, d),
    floor = synthPlanFloor(p, d)?.name,
    owner = audience === 'bailleur',
    client = audience === 'assure',
    todo = client ? synthToDo(d) : [],
    top =
      synthHead(
        client
          ? 'Votre visite en résumé'
          : owner
            ? 'Synthèse des dommages'
            : 'Synthèse de la visite',
        d,
        'document sans prix',
      ) +
      synthBand(d.items) +
      synthFrame(
        'is-info',
        client ? 'Ce que nous avons constaté' : 'Le sinistre',
        synthContext(p, d, d.mission.sinistres.join(', ')),
      ),
    foot =
      (owner ? synthNext(d) : '') +
      synthFrame(
        'is-you',
        'À prévoir de votre côté',
        todo.length ? '<ul>' + todo.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '',
      ) +
      synthPhotosHtml(d.rows, owner ? 2 : 3),
    planned = client ? synthPlanned(d) : '',
    short = d.touched.length < 6,
    detail = synthTables(d);
  // Le plan est facultatif : sans lui, les surfaces suivent sur la même page.
  if (!plan)
    return (
      '<section class="rp-page rp-syn rp-surf rp-cover">' +
      top +
      foot +
      planned +
      detail +
      '</section>'
    );
  return (
    '<section class="rp-page rp-syn is-plan">' +
    top +
    synthFrame('is-plan', 'Le plan' + (floor ? ' · ' + floor : ''), plan) +
    (client ? '' : synthFrame('is-total', 'Les surfaces en tout', synthTotalsHtml(d))) +
    foot +
    '</section>' +
    // Petit dossier : ce qui est prévu et les m² tiennent sur la même page.
    (planned && !short
      ? '<section class="rp-page rp-planned">' +
        synthHead('Ce qui est prévu, pièce par pièce', d) +
        planned +
        '</section>'
      : '') +
    '<section class="rp-page rp-surf rp-cover">' +
    synthHead(
      planned && short ? 'Ce qui est prévu, pièce par pièce' : 'Surfaces par pièce',
      d,
      rpAreaText(d, 'm² nets, ouvertures déduites'),
    ) +
    (short ? planned : '') +
    detail +
    '</section>'
  );
}
// ── Fenêtre « Pour qui ? » : s'ouvre depuis Exporter → Rapport de visite (PDF) ─────────────
function rpForBriefAuto(p) {
  const rooms = reportRooms(p);
  const d = synthData(p, rooms, (x) =>
    x.lines.filter((l) => l.categorie === 'À nettoyer' || l.categorie === 'À déposer'),
  );
  return { d, text: synthBriefText(synthBrief(d)) };
}
export function openReportFor() {
  const { p } = ctx();
  if (!p) return;
  rpFor = { list: rpForGet(), done: [] };
  renderReportFor();
  if (!rpForDialog.open) rpForDialog.showModal();
}
function renderReportFor() {
  const { p } = ctx();
  if (!p || !rpFor) return;
  const { d, text } = rpForBriefAuto(p),
    own = synthCustom(p),
    { list: photos, auto } = synthPhotos(d.rows),
    todo = rpFor.list.filter((k) => !rpFor.done.includes(k)),
    pc = !!window.MetrePlatform?.savePdf;
  const go = !todo.length
    ? 'Coche au moins un destinataire'
    : pc || rpFor.list.length === 1
      ? rpFor.list.length > 1
        ? 'Créer ' + rpFor.list.length + ' PDF'
        : 'Créer le PDF'
      : 'Créer le PDF ' +
        rpAudienceLabel(todo[0]) +
        ' (' +
        (rpFor.done.length + 1) +
        '/' +
        rpFor.list.length +
        ')';
  rpForDialog.innerHTML =
    '<div class="rp-for"><div class="rp-for-head"><h3 id="mw-rp-for-title">Rapport de visite</h3><button type="button" class="icon-action cursor-interaction" data-rp-for="close" aria-label="Fermer">✕</button></div>' +
    '<h4>Pour qui ?</h4><div class="rp-for-who" role="group" aria-label="Destinataires du rapport">' +
    RP_AUDIENCES.map(
      ([k, label, hint]) =>
        '<button type="button" class="rp-for-opt cursor-interaction' +
        (rpFor.list.includes(k) ? ' is-on' : '') +
        (rpFor.done.includes(k) ? ' is-done' : '') +
        '" data-rp-for-who="' +
        k +
        '" aria-pressed="' +
        rpFor.list.includes(k) +
        '"><span class="rp-for-box" aria-hidden="true">' +
        (rpFor.done.includes(k) ? '✓' : rpFor.list.includes(k) ? '✓' : '') +
        '</span><span><b>' +
        esc(label) +
        (rpFor.done.includes(k) ? ' · fait' : '') +
        '</b><small>' +
        esc(hint) +
        '</small></span></button>',
    ).join('') +
    '</div><h4>Inclure le plan d’ensemble ?</h4>' +
    (rpPlanMade(p)
      ? '<div class="rp-for-plan" role="group" aria-label="Inclure le plan d’ensemble">' +
        [
          ['oui', 'Oui', rpPlanOn(p)],
          ['non', 'Non', !rpPlanOn(p)],
        ]
          .map(
            ([k, label, on]) =>
              '<button type="button" class="rp-for-opt cursor-interaction' +
              (on ? ' is-on' : '') +
              '" data-rp-for-plan="' +
              k +
              '" aria-pressed="' +
              on +
              '"><b>' +
              label +
              '</b></button>',
          )
          .join('') +
        '</div>'
      : '<p class="muted rp-for-hint">Pas de plan dans ce dossier : le PDF n’en aura pas.</p>') +
    '<h4>En bref (page 1)</h4><textarea id="mw-rp-for-brief" rows="4" maxlength="2000" aria-label="Texte En bref de la page 1">' +
    esc(own || text) +
    '</textarea><div class="rp-for-auto"><span class="muted">' +
    (own ? 'Votre texte · repris dans les 3 versions' : 'Écrit par Métré · vous pouvez corriger') +
    '</span>' +
    (own
      ? '<button type="button" class="link-action cursor-interaction" data-rp-for="auto">↺ Texte automatique</button>'
      : '') +
    '</div><h4>Photos clés · ' +
    photos.length +
    (auto ? '' : ' ★') +
    '</h4>' +
    (photos.length
      ? '<div class="rp-for-photos">' +
        photos
          .map(
            ({ x, ph }) =>
              '<span class="rp-for-ph"><img alt="" src="' +
              esc(PH.url(ph.file, true)) +
              '">' +
              (ph.key ? '<i>★</i>' : '') +
              '<small>' +
              esc(x.r.name) +
              '</small></span>',
          )
          .join('') +
        '</div>'
      : '') +
    '<p class="muted rp-for-hint">' +
    (photos.length
      ? auto
        ? 'Choisies automatiquement (pièces les plus touchées). Pour choisir : touchez l’étoile ☆ d’une photo dans la Visite.'
        : 'Pour changer : touchez l’étoile d’une photo dans la Visite.'
      : 'Aucune photo dans ce dossier : la page 1 n’en aura pas.') +
    '</p><button type="button" class="primary rp-for-go cursor-interaction" data-rp-for="go"' +
    (todo.length ? '' : ' disabled') +
    '>' +
    esc(go) +
    (todo.length && (pc || rpFor.list.length === 1)
      ? '<small>' + esc(rpFor.list.map((k) => 'rapport-' + k + '.pdf').join(' · ')) + '</small>'
      : '') +
    '</button></div>';
}
// Enregistre le texte « En bref » : vide ou identique au texte automatique = automatique.
function saveReportForBrief() {
  const { p } = ctx(),
    area = rpForDialog.querySelector('#mw-rp-for-brief');
  if (!p || !area) return;
  const v = area.value.trim(),
    auto = rpForBriefAuto(p).text.trim();
  const next = v && v !== auto ? v : '';
  if (next === synthCustom(p)) return;
  mutate(
    () => {
      saveSynthese(p, next, rpPlanOn(p));
    },
    () => {},
  );
}
async function runReportFor() {
  saveReportForBrief();
  rpForSet(rpFor.list);
  const todo = rpFor.list.filter((k) => !rpFor.done.includes(k));
  if (!todo.length) return;
  if (window.MetrePlatform?.savePdf) {
    // PC : un PDF par destinataire, enregistrés l'un après l'autre.
    rpForDialog.close();
    for (const k of todo) await exportReport('report', k);
    rpFor = null;
    return;
  }
  // Tablette : une impression à la fois (Chrome) ; la fenêtre revient pour le suivant.
  const k = todo[0];
  rpFor.done.push(k);
  const more = rpFor.list.some((a) => !rpFor.done.includes(a));
  rpForDialog.close();
  if (more)
    window.addEventListener(
      'afterprint',
      () => {
        if (!rpFor) return;
        renderReportFor();
        if (!rpForDialog.open) rpForDialog.showModal();
      },
      { once: true },
    );
  else rpFor = null;
  await exportReport('report', k);
}

export function setupSynthese() {
  rpForDialog.id = 'mw-rp-for-dialog';
  rpForDialog.className = 'delete-dialog rp-for-dialog';
  rpForDialog.setAttribute('aria-labelledby', 'mw-rp-for-title');
  root.append(rpForDialog);
  rpForDialog.addEventListener('click', (e) => {
    if (e.target === rpForDialog) return rpForDialog.close();
    const who = e.target.closest('[data-rp-for-who]')?.dataset.rpForWho,
      act = e.target.closest('[data-rp-for]')?.dataset.rpFor;
    const plan = e.target.closest('[data-rp-for-plan]')?.dataset.rpForPlan;
    if (plan) {
      saveReportForBrief();
      mutate(
        () => saveSynthese(ctx().p, synthCustom(ctx().p), plan === 'oui'),
        () => {},
      );
      renderReportFor();
      rpForDialog.querySelector('[data-rp-for-plan="' + plan + '"]')?.focus();
    } else if (who) {
      saveReportForBrief();
      if (rpFor.done.includes(who)) return;
      rpFor.list = rpFor.list.includes(who)
        ? rpFor.list.filter((k) => k !== who)
        : RP_AUDIENCES.map(([k]) => k).filter((k) => k === who || rpFor.list.includes(k));
      renderReportFor();
    } else if (act === 'auto') {
      mutate(
        () => saveSynthese(ctx().p, '', rpPlanOn(ctx().p)),
        () => {},
      );
      renderReportFor();
    } else if (act === 'close') rpForDialog.close();
    else if (act === 'go') runReportFor().catch((err) => message(err.message, true));
  });
  rpForDialog.addEventListener('change', (e) => {
    if (e.target.id === 'mw-rp-for-brief') {
      saveReportForBrief();
      renderReportFor();
    }
  });
  rpForDialog.addEventListener('close', () => {
    saveReportForBrief();
  });
}
