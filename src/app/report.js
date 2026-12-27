/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Rapport de visite (PDF).
// Script classique partagé avec les autres fichiers de src/app/ (portée globale commune),
// chargé avant src/app.js ; voir docs/architecture.md.

// ── 0.17.0 : Rapport de visite (PDF) ───────────────────────────────────────────────────
// Support pour le devis ou pour l'expert : page de garde (mission, appel, tableau des pièces
// par sol / murs / plafond, jamais additionnés entre eux ni entre pièces), puis une page par
// pièce (plan coté, murs colorés selon l'action, lignes du Bureau, notes, photos). Aucun prix.
// PC : PDF enregistré par Electron (printToPDF). Tablette : impression Chrome → « Enregistrer
// au format PDF ». Le rapport est construit dans #mw-report, hors de l'appli, et seul imprimé.
const reportBox = document.createElement('div');
// Dates lisibles : « 07/12/2026 », « 11/12/2026 à 12 h 39 » (0.22.1, retour terrain).
const rpDate = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(v || ''));
  if (!m) return v || '';
  return m[3] + '/' + m[2] + '/' + m[1] + (m[4] ? ' à ' + m[4] + ' h ' + m[5] : '');
};
const rpFamily = (l) => {
  const k = l.surfaces?.[0] || '';
  return /^wall/.test(k)
    ? 'walls'
    : /^floor([SP]_|$)/.test(k)
      ? 'floor'
      : /^ceiling([SP]_|\d+$|$)/.test(k)
        ? 'ceiling'
        : '';
};
const rpQty = (l) =>
  l.quantite === null || l.quantite === undefined
    ? '<span class="rp-todo">à confirmer</span>'
    : l.quantite === 0 && l.categorie === 'À déposer'
      ? '<span class="rp-todo">à préciser</span>'
      : l.unite === '%'
        ? esc(String(Math.round(l.quantite * 10) / 10).replace('.', ',') + ' %')
        : esc(
            (Number.isInteger(l.quantite) && l.unite !== 'm²' && l.unite !== 'ml'
              ? String(l.quantite)
              : fmt(l.quantite)) + (l.unite ? ' ' + l.unite : ''),
          );
// Plan de la pièce : rendu par le même code que l'écran Visite, puis copié.
function reportPlan(r) {
  const m = C.measure(r);
  renderPlan(r, m);
  const svg = q('#mw-plan').cloneNode(true);
  svg.removeAttribute('id');
  svg
    .querySelectorAll(
      '.plan-pick, .plan-opening-hit, .plan-opening-current, .plan-walls-data, .plan-wall-target',
    )
    .forEach((n) => n.remove());
  svg.querySelectorAll('*').forEach((n) => {
    for (const a of [...n.attributes])
      if (/^(data-|tabindex|role$)/.test(a.name)) n.removeAttribute(a.name);
  });
  svg.setAttribute('aria-label', 'Plan de ' + (r.name || 'la pièce'));
  // Numéros d'angles : utiles pour saisir les diagonales, pas dans un rapport (0.22.1).
  svg.querySelectorAll('.plan-corner').forEach((n) => n.remove());
  const spread = spreadWallLabels(svg);
  // 0.75.0 (AvG) : murs gris et fond de la couleur de l'enfumage, comme le plan de la synthèse ;
  // ce qui est à faire se lit dans les tableaux, pas sur le plan.
  for (const t of svg.querySelectorAll('text'))
    if (/^Plan (selon vos|défini par les) mesures$/.test(t.textContent)) t.remove();
  return (
    svg.outerHTML +
    // Pièce mesurée : les longueurs sont dans le détail des murs.
    (m.error && spread.length
      ? '<p class="rp-lengths">' +
        spread.map(([k, v]) => '<b>' + esc(k) + '</b> ' + esc(v)).join(' · ') +
        '</p>'
      : '')
  );
}
// Étiquettes « E · 0,90 m » des murs courts : sur un petit mur elles se chevauchent. Celles
// qui se gênent ne gardent que la lettre (longueurs listées sous le plan), puis s'écartent
// du centre du plan jusqu'à ne plus se toucher. Renvoie les longueurs à lister.
function spreadWallLabels(svg) {
  const labels = [...svg.querySelectorAll('text')]
    .map((t) => ({ t, m: /^([A-Z])(?: · (.+))?$/.exec(t.textContent.trim()) }))
    .filter((x) => x.m);
  if (labels.length < 2) return [];
  const shape = svg.querySelector('.outline');
  const pts = shape?.points ? Array.from(shape.points, (p) => [p.x, p.y]) : [];
  const box = ({ t }) => {
    const x = +t.getAttribute('x'),
      y = +t.getAttribute('y'),
      w = t.textContent.length * 6.6 + 4,
      h = 15,
      anchor = t.getAttribute('text-anchor') || 'start',
      rotated = /rotate/.test(t.getAttribute('transform') || ''),
      middle = t.getAttribute('dominant-baseline') === 'middle';
    if (rotated) return [x - h / 2, y - w / 2, x + h / 2, y + w / 2];
    const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x,
      y0 = middle ? y - h / 2 : y - 11;
    return [x0, y0, x0 + w, y0 + h];
  };
  const hit = (a, b) => {
    const p = box(a),
      q2 = box(b);
    return p[0] < q2[2] && q2[0] < p[2] && p[1] < q2[3] && q2[1] < p[3];
  };
  // 0.45.0 (audit du PDF) : une cote qui coupe le trait d'un mur compte aussi comme gênée.
  const inside = (b, x, y) => x > b[0] && x < b[2] && y > b[1] && y < b[3];
  const crosses = (b, [x1, y1], [x2, y2]) => {
    if (inside(b, x1, y1) || inside(b, x2, y2)) return true;
    const side = (x, y) => Math.sign((x2 - x1) * (y - y1) - (y2 - y1) * (x - x1)),
      corners = [side(b[0], b[1]), side(b[2], b[1]), side(b[0], b[3]), side(b[2], b[3])];
    return (
      Math.min(...corners) < 0 &&
      Math.max(...corners) > 0 &&
      Math.max(x1, x2) > b[0] &&
      Math.min(x1, x2) < b[2] &&
      Math.max(y1, y2) > b[1] &&
      Math.min(y1, y2) < b[3]
    );
  };
  const onWall = (a) => {
    const b = box(a);
    return pts.some((p, i) => crosses(b, p, pts[(i + 1) % pts.length]));
  };
  const clash = () => {
    const out = new Set();
    for (let i = 0; i < labels.length; i++) {
      if (onWall(labels[i])) out.add(labels[i]);
      for (let j = i + 1; j < labels.length; j++)
        if (hit(labels[i], labels[j])) out.add(labels[i]).add(labels[j]);
    }
    return [...out];
  };
  const crowded = clash();
  if (!crowded.length) return [];
  const short = new Set(crowded);
  for (const x of crowded) x.t.textContent = x.m[1];
  const others = [...svg.querySelectorAll('text')].filter((t) => !crowded.some((x) => x.t === t));
  placeWallLetters(
    svg,
    crowded.map((x) => x.t),
    others.map((t) => box({ t })),
  );
  return labels.filter((x) => short.has(x) && x.m[2]).map((x) => [x.m[1], x.m[2]]);
}
// Pièces du rapport, dans l'ordre du dossier, avec leurs lignes du Bureau (0.54.0 : partagé
// avec la page « Synthèse » et la fenêtre « Pour qui ? »).
function reportRooms(p) {
  const rooms = [];
  for (const b of p.buildings)
    for (const f of b.floors)
      for (const r of f.rooms) {
        const lines = C.devisRoomLines(p, b, f, r);
        rooms.push({
          b,
          f,
          r,
          ...roomState(r),
          lines,
          place: [
            p.buildings.length > 1 ? placeLabel(p.buildings, b, 'Bâtiment') : '',
            f.name || '',
          ]
            .filter(Boolean)
            .join(' · '),
        });
      }
  return rooms;
}
function reportHtml(p, audience = 'expert') {
  const mission = C.missionOf(p),
    appel = C.appelOf(p),
    today = new Date().toLocaleDateString('fr-FR'),
    rooms = reportRooms(p);
  const dl = (pairs) =>
    pairs.filter(([, v]) => v && String(v).trim()).length
      ? '<dl>' +
        pairs
          .filter(([, v]) => v && String(v).trim())
          .map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>')
          .join('') +
        '</dl>'
      : '<p class="rp-muted">Non renseigné.</p>';
  // Cage d'escalier : l'enfumage est par niveau ; en garde, le niveau le plus fort.
  const stairSmoke = (r) =>
    r.shape === 'stair'
      ? r.stair.levels.reduce(
          (a, lv) => (Number.isInteger(lv.smoke) && lv.smoke > (a ?? -1) ? lv.smoke : a),
          null,
        )
      : null;
  const smoke = (r, long) =>
    r.shape === 'stair'
      ? stairSmoke(r) === null
        ? ''
        : '<span class="rp-smoke s' +
          stairSmoke(r) +
          '">' +
          esc((long ? 'Enfumage jusqu’à ' : 'jusqu’à ') + lowerFirst(C.ENFUMAGE[stairSmoke(r)])) +
          '</span>'
      : Number.isInteger(r.enfumage)
        ? '<span class="rp-smoke s' +
          r.enfumage +
          '">' +
          esc(long ? 'Enfumage ' + lowerFirst(C.ENFUMAGE[r.enfumage]) : C.ENFUMAGE[r.enfumage]) +
          '</span>'
        : '';
  const surfaceLines = (x) =>
    x.lines.filter((l) => l.categorie === 'À nettoyer' || l.categorie === 'À déposer');
  // Tableau de garde : par pièce, par famille (sol, murs, plafond) et par action. Les murs
  // d'une même action sont regroupés (total des murs de la pièce, comme au Bureau).
  // Cage d'escalier : marches et paliers (ou sous-face et plafond des paliers) restent sur des
  // lignes séparées dans la même case, jamais additionnés.
  const STAIR_SUB = {
    floorS: 'Marches',
    floorP: 'Paliers',
    ceilingS: 'Sous-face',
    ceilingP: 'Paliers',
  };
  const stairSub = (l) => STAIR_SUB[(l.surfaces?.[0] || '').split('_')[0]] || '';
  const cell = (x, fam) => {
    if (!x.complete) return '<td class="rp-muted">—</td>';
    const out = [];
    const subs =
      x.r.shape === 'stair' && fam !== 'walls' ? ['Marches', 'Sous-face', 'Paliers'] : [''];
    for (const sub of subs)
      for (const cat of ['À nettoyer', 'À déposer']) {
        const ls = surfaceLines(x).filter(
          (l) => rpFamily(l) === fam && l.categorie === cat && (!sub || stairSub(l) === sub),
        );
        if (!ls.length) continue;
        const q0 = ls.some((l) => l.quantite === null)
          ? null
          : Math.round(ls.reduce((s, l) => s + l.quantite, 0) * 100) / 100;
        out.push(
          '<div class="rp-cell-line"><span class="' +
            (cat === 'À nettoyer' ? 'rp-c' : 'rp-r') +
            '">' +
            // 0.73.5 : « Décontaminer sous-face » élargissait le tableau au-delà de la page, et tout
            // le PDF était alors imprimé plus petit.
            (sub
              ? cat === 'À nettoyer'
                ? 'Déc.'
                : 'Dép.'
              : cat === 'À nettoyer'
                ? 'Décontaminer'
                : 'Déposer') +
            (sub ? ' ' + sub.toLowerCase() : '') +
            '</span>' +
            rpQty({ quantite: q0, unite: 'm²', categorie: cat }) +
            '</div>',
        );
      }
    return '<td>' + (out.join('') || '<span class="rp-muted">—</span>') + '</td>';
  };
  const title = [mission.client, mission.adresse].filter(Boolean).join(', ') || p.name || 'Relevé';
  // Titre de la page de garde : l'adresse du chantier (retour terrain 0.22.1).
  const heading = mission.adresse || mission.client || p.name || 'Rapport de visite',
    withPhotos = rooms.some((x) => (x.r.photos || []).length);
  const missionRows = [
      ['Client', mission.client],
      ['Adresse', mission.adresse],
      ['Sinistre', mission.sinistres.join(', ')],
      ['Origine', mission.origine],
      ['BPU', mission.bpu],
      ['Reçue le', rpDate(mission.recueLe)],
      ['Construction', C.constructionText(mission.construction)],
      ...(mission.sinistres.includes('Dégât des eaux')
        ? [
            ['Origine de la fuite', mission.fuiteOrigine],
            ['Recherche de fuite', mission.fuiteRecherche],
            ['Cause réparée', mission.fuiteReparee],
            ['Humidimètre', mission.humidimetre],
          ]
        : []),
    ],
    callRows = [
      ['Occupant', appel.occupant],
      ['Embellissements', appel.embellissements],
      ['Dégâts', appel.degats],
      ['Mesures conservatoires', appel.conservatoires],
      ['Logement d’habitation', appel.habitation],
      ['Achevé depuis plus de 2 ans', appel.habitation === 'Oui' ? appel.plus2ans : ''],
      ['TVA (indication)', C.tvaHint(appel)],
      // 0.47.0 : conditions d'intervention saisies à l'appel ou sur place.
      ...C.CONDITIONS.map(([k, label]) => [label, appel[k]]),
    ];
  const boxes =
    '<div class="rp-grid2"><div class="rp-box"><h3>Mission</h3>' +
    dl(missionRows) +
    '</div><div class="rp-box"><h3>Appel client</h3>' +
    dl(callRows) +
    '</div></div>';
  // 0.73.1 : notes internes (clés, digicode…), réservées à la version Expert.
  const file =
    audience === 'expert' ? synthFile([...missionRows, ...callRows], appel.notes.trim()) : '';
  const cover =
    '<section class="rp-page rp-cover">' +
    '<header class="rp-top"><div><h1>' +
    esc(heading) +
    '</h1><div class="rp-sub">Détail du dossier · relevé de surfaces, document sans prix</div></div><div class="rp-ref">' +
    (mission.ref ? 'Mission <b>' + esc(mission.ref) + '</b><br>' : '') +
    (appel.rdv ? 'Visite le ' + esc(rpDate(appel.rdv)) + '<br>' : '') +
    'Établi le ' +
    esc(today) +
    '</div></header>' +
    boxes +
    // 0.54.0 : les points d'attention sont en page 1 « Synthèse » (Expert, Bailleur).
    (audience === 'assure' ? attentionBox(p, rooms, mission) : '') +
    '<h2>Pièces visitées · ce qui est à faire</h2>' +
    (rooms.length
      ? '<table class="rp-table"><thead><tr><th>Pièce</th><th>Enfumage</th><th>Sol</th><th>Murs</th><th>Plafond</th>' +
        (withPhotos ? '<th class="rp-num">Photos</th>' : '') +
        '</tr></thead><tbody>' +
        rooms
          .map(
            (x, i) =>
              // 0.45.0 (audit du PDF) : une ligne d'en-tête par niveau au lieu de répéter le
              // niveau sous chaque pièce : tableau plus court, moins de page presque vide.
              (x.place && x.place !== rooms[i - 1]?.place
                ? '<tr class="rp-group"><td colspan="' +
                  (withPhotos ? 6 : 5) +
                  '">' +
                  esc(x.place) +
                  '</td></tr>'
                : '') +
              '<tr><td><b>' +
              esc(x.r.name) +
              '</b>' +
              (x.complete ? '' : '<br><small class="rp-todo">' + esc(x.reason) + '</small>') +
              '</td><td>' +
              (smoke(x.r) || '<span class="rp-muted">—</span>') +
              '</td>' +
              cell(x, 'floor') +
              cell(x, 'walls') +
              cell(x, 'ceiling') +
              (withPhotos
                ? '<td class="rp-num">' + ((x.r.photos || []).length || '') + '</td>'
                : '') +
              '</tr>',
          )
          .join('') +
        '</tbody></table><p class="rp-fine">Quantités par pièce et par surface, jamais additionnées entre pièces ni entre sol, murs et plafond. Détail et plan de chaque pièce dans les pages suivantes' +
        (withPhotos ? ', avec sa photo principale.' : '.') +
        '</p>'
      : '<p class="rp-muted">Aucune pièce.</p>') +
    '</section>';
  return {
    title,
    html:
      // 0.74.0 (Expert) : le tableau « Surfaces par pièce » remplace celui de la page « Détail du
      // dossier » ; le dossier (mission, appel, notes) est à la fin, avec le bilan.
      synthesisPage(p, rooms, surfaceLines, audience) +
      (audience === 'expert' ? '' : cover) +
      sitePlanReportPages(p) +
      rooms.map((x, i) => fichePage(x, i, rooms.length, { mission, appel })).join('') +
      summaryPage({ mission, appel }, rooms, surfaceLines, file && file + RP_HOW + '.</p>'),
  };
}

// ── 0.46.0 (audit du PDF, AvG 18/12) ──────────────────────────────────────────────────
const rpM2 = (v) => esc(fmt(Math.round(v * 100) / 100)) + ' m²';
const rpDeblais = (r) =>
  (r.items || []).filter(
    (x) => x.unit === 'm³' && /^d[ée]blais$/i.test((x.label || '').trim()) && x.qty > 0,
  );
// Textes de la pièce (note + notes des niveaux d'une cage) où chercher les constats.
const rpNotes = (r) =>
  [r.notes || '', ...(r.shape === 'stair' ? r.stair.levels.map((lv) => lv.note || '') : [])].join(
    '\n',
  );
// Constats rapides qui demandent une attention avant les travaux.
const RP_WATCH = [
  ['Structure', 'Solidité à vérifier'],
  ['Accès', 'Accès difficile'],
  ['Manutention', 'Prévoir manutention'],
  ['Manutention', 'Pièce encombrée'],
  ['Assèchement', ASSECHEMENT, 'À prévoir'],
];
// Encadré « Points d'attention » de la page 1 : seulement ce qui a été saisi (suspicions,
// constats, déblais, pièces à compléter), rien d'inventé. Absent si rien à signaler.
// 0.54.0 : les éléments servent aussi à la page « Synthèse » (prochaines étapes, à prévoir).
function attentionItems(p, rooms, mission) {
  const items = [];
  const add = (kind, status, text) => items.push({ kind, status, text });
  for (const x of rooms)
    for (const y of x.r.suspicions || []) {
      const res = String(y.resultat || '').toLowerCase();
      add(
        y.polluant,
        /positif/.test(res) ? 'Confirmé' : /n[ée]gatif/.test(res) ? 'Négatif' : 'Suspicion',
        [
          x.r.name + ' · ' + C.suspicionOuLabel(y.ou),
          y.materiau,
          [y.suite, [y.resultat, suspValeur(y)].filter(Boolean).join(' ')]
            .filter(Boolean)
            .join(' · '),
        ]
          .filter(Boolean)
          .join(' — '),
      );
    }
  // Amiante : bâtiment d'avant juillet 1997 (ou date inconnue) avec des déposes, sans
  // résultat amiante saisi : repérage avant travaux à vérifier (information, pas un diagnostic).
  const deposes = rooms.some((x) =>
      x.lines.some((l) => l.categorie === 'À déposer' && l.quantite !== 0),
    ),
    amianteKnown = rooms.some((x) =>
      (x.r.suspicions || []).some((y) => /amiante/i.test(y.polluant) && y.resultat),
    );
  if (deposes && !amianteKnown && mission.construction && !/après/i.test(mission.construction))
    add(
      'Amiante',
      'À vérifier',
      (/sais pas/i.test(mission.construction)
        ? 'Date de construction inconnue'
        : 'Construction ' + lowerFirst(mission.construction)) +
        ' et déposes prévues : repérage amiante avant travaux à demander si aucun n’est fourni.',
    );
  // 0.72.0 : mesures conservatoires demandées à l'appel.
  const urgent = C.conservatoiresOf(C.appelOf(p)).filter((x) => x !== 'Aucune');
  if (urgent.length) add('Mesures conservatoires', 'Demandées', urgent.join(', ') + '.');
  for (const [kind, phrase, status = 'À vérifier'] of RP_WATCH) {
    const where = rooms.filter((x) => noteHas(rpNotes(x.r), phrase)).map((x) => x.r.name);
    if (where.length) add(kind, status, phrase + ' : ' + where.join(', ') + '.');
  }
  const deb = rooms
    .map((x) => [x.r.name, rpDeblais(x.r).reduce((a, d) => a + d.qty, 0)])
    .filter(([, v]) => v > 0);
  if (deb.length)
    add(
      'Déblais',
      'Recensés',
      deb.length === 1
        ? deb[0][0] + ' : ' + fmt(deb[0][1]) + ' m³.'
        : fmt(Math.round(deb.reduce((a, [, v]) => a + v, 0) * 100) / 100) +
            ' m³ au total (' +
            deb.map(([n, v]) => n + ' ' + fmt(v) + ' m³').join(', ') +
            ').',
    );
  const todo = rooms.filter((x) => !x.complete).map((x) => x.r.name);
  if (todo.length) add('Relevé', 'À compléter', todo.join(', ') + '.');
  return items;
}
function attentionBox(p, rooms, mission) {
  const items = attentionItems(p, rooms, mission);
  if (!items.length) return '';
  const tone = (s) =>
    s === 'Confirmé' ? 'is-high' : s === 'Négatif' || s === 'Recensés' ? 'is-info' : 'is-warn';
  return (
    '<div class="rp-attention"><h2>⚠ Points d’attention</h2><table><tbody>' +
    items
      .map(
        (it) =>
          '<tr><th>' +
          esc(it.kind) +
          '</th><td><span class="rp-status ' +
          tone(it.status) +
          '">' +
          esc(it.status) +
          '</span></td><td>' +
          esc(it.text) +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table></div>'
  );
}
// Bilan final : toutes les pièces additionnées, par action et par surface (sol, murs, plafond
// jamais mélangés), par étage ; déblais en m³. Les quantités « à
// confirmer » ne sont pas comptées : les pièces concernées sont citées.
function summaryPage(head, rooms, surfaceLines, file) {
  // Même modèle que la page « Surfaces par pièce », une ligne par étage ; l'escalier, qui
  // traverse les étages, a la sienne. Les supports et revêtements sont dans les fiches pièce.
  const boxes = { r: new Map(), c: new Map() },
    tot = synthSums([]),
    unknown = new Set(),
    ordered = [...rooms].sort((a, b) => (a.r.shape === 'stair') - (b.r.shape === 'stair'));
  for (const x of ordered)
    for (const l of surfaceLines(x)) {
      const f = rpFamily(l);
      if (!f) continue;
      if (l.quantite === null || l.quantite === undefined) {
        unknown.add(x.r.name);
        continue;
      }
      if (!l.quantite) continue;
      const k = l.categorie === 'À déposer' ? 'r' : 'c',
        stair = x.r.shape === 'stair',
        key = stair ? x : x.f,
        row = boxes[k].get(key) || {
          name: (stair ? x.r.name || 'Escalier' : x.place) || 'Pièces',
          floor: 0,
          walls: 0,
          ceiling: 0,
        };
      row[f] += l.quantite;
      tot[f][k] += l.quantite;
      boxes[k].set(key, row);
    }
  const rowsOf = (k) =>
    [...boxes[k].values()]
      .map(
        (row) =>
          '<tr><td><b>' +
          esc(row.name) +
          '</b></td>' +
          SYNTH_FAMS.map(
            (f) =>
              '<td class="is-' +
              k +
              '">' +
              (row[f] > 0 ? synthNum(row[f]) : '<small>–</small>') +
              '</td>',
          ).join('') +
          '</tr>',
      )
      .join('');
  const any = (k) => SYNTH_FAMS.some((f) => tot[f][k] > 0),
    // Un seul étage : les totaux répéteraient ses lignes.
    several = new Set([...boxes.r.keys(), ...boxes.c.keys()]).size > 1;
  const deb = rooms
    .map((x) => [x.r.name, rpDeblais(x.r).reduce((a, d) => a + d.qty, 0)])
    .filter(([, v]) => v > 0);
  if (!any('c') && !any('r') && !deb.length)
    return file ? '<section class="rp-page rp-summary">' + file + '</section>' : '';
  return (
    '<section class="rp-page rp-summary">' +
    synthHead('Bilan des quantités', head, 'm² nets, toutes pièces additionnées') +
    (boxes.r.size ? synthTable('r', '', rowsOf('r')) : '') +
    (boxes.c.size ? synthTable('c', null, rowsOf('c')) : '') +
    (several ? synthTotalRows(tot, any) : '') +
    (unknown.size
      ? '<p class="rp-syn-key">Non comptées car à confirmer : ' +
        esc([...unknown].join(', ')) +
        '.</p>'
      : '') +
    (deb.length
      ? synthFrame(
          'is-file',
          'Déblais',
          synthCells([
            ...deb.map(([n, v]) => [n, fmt(v) + ' m³']),
            ...(deb.length > 1
              ? [
                  [
                    'Total recensé',
                    fmt(Math.round(deb.reduce((a, [, v]) => a + v, 0) * 100) / 100) + ' m³',
                  ],
                ]
              : []),
          ]),
        )
      : '') +
    file +
    '</section>'
  );
}
// ── 0.28.0 (AvG) : « Dossier photographique » ──────────────────────────────────────────
// Second PDF : seulement les photos, une section par pièce (nom, niveau), chaque photo avec
// son numéro, son repère (Mur A, Plafond…) et sa note. Pas de surfaces ni de plan : c'est le
// dossier photo qu'on joint tel quel. Photos entières (pas recadrées), 2 par ligne.
function photoDossierHtml(p) {
  const mission = C.missionOf(p),
    appel = C.appelOf(p),
    today = new Date().toLocaleDateString('fr-FR'),
    rooms = [];
  for (const b of p.buildings)
    for (const f of b.floors)
      for (const r of f.rooms)
        if ((r.photos || []).length)
          rooms.push({
            r,
            place: [
              p.buildings.length > 1 ? placeLabel(p.buildings, b, 'Bâtiment') : '',
              f.name || '',
            ]
              .filter(Boolean)
              .join(' · '),
          });
  if (!rooms.length) throw Error('Aucune photo dans ce relevé.');
  const total = rooms.reduce((s, x) => s + x.r.photos.length, 0),
    title = [mission.client, mission.adresse].filter(Boolean).join(', ') || p.name || 'Relevé',
    heading = mission.adresse || mission.client || p.name || 'Dossier photographique';
  const head =
    '<header class="rp-top"><div><h1>' +
    esc(heading) +
    '</h1><div class="rp-sub">Dossier photographique · ' +
    total +
    ' photo' +
    (total > 1 ? 's' : '') +
    ', ' +
    rooms.length +
    ' pièce' +
    (rooms.length > 1 ? 's' : '') +
    (mission.sinistres.length ? ' · ' + esc(mission.sinistres.join(', ')) : '') +
    '</div></div><div class="rp-ref">' +
    (mission.client && mission.adresse ? esc(mission.client) + '<br>' : '') +
    (mission.ref ? 'Mission <b>' + esc(mission.ref) + '</b><br>' : '') +
    (appel.rdv ? 'Visite le ' + esc(rpDate(appel.rdv)) + '<br>' : '') +
    'Établi le ' +
    esc(today) +
    '</div></header>';
  const section = (x, i) =>
    '<section class="rp-page rp-dossier">' +
    (i === 0 ? head : '') +
    '<header class="rp-room-head"><h1>' +
    esc(x.r.name || 'Pièce') +
    '</h1>' +
    (x.place ? '<span class="rp-muted">' + esc(x.place) + '</span>' : '') +
    '<span class="rp-muted">' +
    x.r.photos.length +
    ' photo' +
    (x.r.photos.length > 1 ? 's' : '') +
    '</span></header><div class="rp-photos rp-photos-big">' +
    x.r.photos
      .map(
        (ph, n) =>
          '<figure><div class="rp-img">' +
          photoPdfImg(ph) +
          '</div><figcaption><b>' +
          esc(x.r.name || 'Pièce') +
          ' · ' +
          (n + 1) +
          (ph.tag ? ' · ' + esc(photoTagLabel(x.r, ph.tag)) : '') +
          '</b>' +
          (ph.note ? ' <span>' + esc(ph.note) + '</span>' : '') +
          '</figcaption></figure>',
      )
      .join('') +
    '</div></section>';
  return { title, html: rooms.map(section).join('') };
}
// 0.55.0 : la page 1 « Synthèse » tient toujours sur une page (avant, la ligne « Méthode »
// partait seule en page 2). On mesure la page à la largeur imprimée (A4 moins les marges) ;
// si elle déborde, les photos clés rapetissent (jusqu'à 20 mm), puis sont retirées : elles
// restent dans les fiches pièce et le dossier photographique.
function fitSynthesisPage() {
  const syn = reportBox.querySelector('.rp-syn');
  if (!syn) return;
  const old = reportBox.getAttribute('style');
  reportBox.style.cssText =
    'display:block;position:absolute;left:-10000px;top:0;width:184mm;visibility:hidden';
  const mm = syn.getBoundingClientRect().width / 184,
    tooTall = () => syn.getBoundingClientRect().height > 268 * mm,
    imgs = [...syn.querySelectorAll('.rp-syn-img')];
  // 0.74.0 : le plan est aussi grand que la page le permet. Expert : il prend toute la largeur,
  // seule la hauteur change. Autres versions : colonne de droite, 80 mm de haut au plus.
  const box = syn.querySelector('.rp-syn-plan svg')?.viewBox.baseVal,
    ratio = box ? box.width / box.height : 1,
    big = syn.classList.contains('is-plan'),
    most = big ? Math.min(150, 177 / ratio) : Math.max(52, Math.min(86, 80 * ratio + 5)),
    fits = (least) => {
      for (let v = most; ; v = Math.max(v - 4, Math.min(least, most))) {
        syn.style.setProperty(big ? '--rp-plan-h' : '--rp-plan', v + 'mm');
        if (!tooTall()) return true;
        if (v <= least) return false;
      }
    };
  if (!fits(big ? 110 : 66) && imgs.length) {
    for (const el of imgs) el.style.maxHeight = '20mm';
    if (!fits(big ? 90 : 52)) syn.querySelector('.rp-syn-photos').remove();
  }
  if (tooTall()) fits(big ? 60 : 52);
  if (old === null) reportBox.removeAttribute('style');
  else reportBox.setAttribute('style', old);
}
async function exportReport(kind = 'report', audience = 'expert') {
  const { p } = ctx();
  if (!p) return;
  let built;
  try {
    built = kind === 'photos' ? photoDossierHtml(p) : reportHtml(p, audience);
  } finally {
    render(); // remet le plan de la pièce en cours
  }
  reportBox.innerHTML = built.html;
  const note =
    kind === 'photos' || /class="rp-(photos|keyph|syn-photos)/.test(built.html)
      ? CLEAR_PHOTOS_NOTE
      : '';
  reportBox.hidden = false;
  document.documentElement.classList.add('is-printing-report');
  const clear = () => {
    document.documentElement.classList.remove('is-printing-report');
    reportBox.hidden = true;
    reportBox.innerHTML = '';
  };
  // Photos chargées avant l'impression (sinon cadres vides dans le PDF).
  await Promise.all(
    [...reportBox.querySelectorAll('img')].map((img) =>
      img.complete ? null : new Promise((res) => ((img.onload = res), (img.onerror = res))),
    ),
  );
  fitSynthesisPage();
  fitRoomPages();
  // 0.54.0 : un PDF par destinataire (« rapport-expert … », « rapport-assure … »).
  const label =
      kind === 'photos'
        ? 'Dossier photographique'
        : 'Rapport de visite · ' + rpAudienceLabel(audience),
    name =
      fileSafe(
        (kind === 'photos' ? 'dossier photographique ' : 'rapport-' + audience + ' ') +
          (p.name || 'visite'),
      ).slice(0, 70) + '.pdf';
  if (window.MetrePlatform?.savePdf) {
    try {
      const saved = await window.MetrePlatform.savePdf(name, label + ' · ' + built.title);
      message(saved ? label + ' enregistré.' + note : 'Export annulé.');
    } finally {
      clear();
    }
    return;
  }
  // Tablette / navigateur : aperçu d'impression de Chrome → « Enregistrer au format PDF ».
  // Sur Android, print() rend la main avant la fin de l'aperçu : le rapport reste en place
  // (invisible à l'écran) jusqu'à « afterprint » ou jusqu'au rapport suivant.
  reportBox.prepend(reportFooterStyle(label + ' · ' + built.title));
  const before = document.title;
  document.title = name.replace(/\.pdf$/, '');
  window.addEventListener(
    'afterprint',
    () => {
      document.title = before;
      clear();
      if (note) message(label + ' prêt.' + note);
    },
    { once: true },
  );
  window.print();
}

// 0.45.0 (audit du PDF) : pied de page « Métré · Rapport de visite · … » et « Page X / Y »
// aussi sur la tablette. Le PC le met déjà par Electron (printToPDF) ; Chrome le dessine ici
// avec les zones de marge de @page. Texte passé en chaîne CSS échappée (aucune balise).
function reportFooterStyle(text) {
  const str = (v) =>
    '"' + String(v).replace(/[\\"\n\r]/g, (c) => '\\' + c.charCodeAt(0).toString(16) + ' ') + '"';
  const style = document.createElement('style');
  style.textContent =
    '@page{@bottom-left{content:' +
    str('Métré · ' + text.slice(0, 200)) +
    ';font:8pt "Segoe UI",system-ui,sans-serif;color:#5d6878}' +
    '@bottom-right{content:"Page " counter(page) " / " counter(pages);font:8pt "Segoe UI",system-ui,sans-serif;color:#5d6878}}';
  return style;
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
function setupReport() {
  reportBox.id = 'mw-report';
  reportBox.hidden = true;
  document.body.append(reportBox);
  root.addEventListener('click', (e) => {
    // 0.54.0 : d'abord « Pour qui ? » (Expert, Bailleur, Assuré), puis un PDF par case.
    if (e.target.closest('[data-export-report]')) openReportFor();
    if (e.target.closest('[data-export-photo-pdf]'))
      exportReport('photos').catch((err) => message(err.message, true));
  });
}
