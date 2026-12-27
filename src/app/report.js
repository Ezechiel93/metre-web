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
// Plan de la pièce : rendu par le même code que l'écran Visite, puis copié. Les murs sont
// recolorés selon ce qui part au devis (orange = à déposer en tout ou partie, bleu = à nettoyer).
function reportPlan(r, lines) {
  renderPlan(r, C.measure(r));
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
  const outline = svg.querySelector('polygon.outline'),
    g = C.geometry({ ...r, h: 1 }),
    action = {};
  for (const l of lines)
    for (const k of l.surfaces || [])
      if (/^wall/.test(k))
        // 0.45.0 (audit du PDF) : une dépose à 0 m² (« une partie » sans portion saisie) ne
        // colore pas le mur en orange : le plan suit les mêmes quantités que les tableaux.
        // 0.55.0 : mur en partie déposé (dépose + décontamination) = « mixed », dessiné moitié
        // orange, moitié bleu (l'emplacement exact de la dépose n'est pas relevé).
        action[k] = (() => {
          const now = l.categorie === 'À déposer' && l.quantite !== 0 ? 'remove' : 'clean';
          return !action[k] || action[k] === now ? now : 'mixed';
        })();
  const circle = svg.querySelector('circle.outline');
  if (circle && action.wallA) circle.classList.add('rp-wall', 'is-' + action.wallA);
  let pts = outline?.points ? Array.from(outline.points, (p) => [p.x, p.y]) : [];
  // Le plan en L répète le premier angle pour fermer le contour.
  if (pts.length > 1 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1])
    pts = pts.slice(0, -1);
  if (pts.length && !g.error && r.shape !== 'facade' && pts.length === g.lengths.length) {
    outline.insertAdjacentHTML(
      'afterend',
      pts
        .map((a, i) => {
          const b = pts[(i + 1) % pts.length],
            k = C.wallKey(i);
          const seg = (cls, p1, p2) =>
            '<line class="rp-wall is-' +
            cls +
            '" x1="' +
            p1[0] +
            '" y1="' +
            p1[1] +
            '" x2="' +
            p2[0] +
            '" y2="' +
            p2[1] +
            '"/>';
          if (action[k] !== 'mixed') return action[k] ? seg(action[k], a, b) : '';
          const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          return seg('remove', a, mid) + seg('clean', mid, b);
        })
        .join(''),
    );
  }
  return (
    svg.outerHTML +
    (spread.length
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
  const extras = (x) => {
    const of = (test) => x.lines.filter((l) => test(l.categorie)),
      item = (l) =>
        esc(l.libelle) +
        (encastreText(l) ? ' ' + encastreText(l) : '') +
        (l.quantite === null || l.quantite === undefined
          ? ''
          : l.unite === 'u'
            ? ' ×' + esc(Number.isInteger(l.quantite) ? l.quantite : fmt(l.quantite))
            : ' <b>' + rpQty(l) + '</b>') +
        (l.note && l.note !== 'À compléter'
          ? ' <small class="rp-muted">(' + esc(l.note) + ')</small>'
          : ''),
      rowsOf = [
        ['Menuiseries', of((c) => c === 'Menuiserie')],
        ['Éléments', of((c) => c === 'Élément')],
        ['Mobilier fixe', of((c) => c === 'Meuble rattaché')],
        ['Mobilier libre', of((c) => c === 'Meuble libre')],
        // 0.55.0 : les déblais sont déjà dans le résumé chiffré en haut de la fiche.
        [
          'Quantités',
          of((c) => c === 'Quantité').filter(
            (l) => !(l.unite === 'm³' && /^d[ée]blais$/i.test((l.libelle || '').trim())),
          ),
        ],
      ].filter(([, ls]) => ls.length);
    return rowsOf.length
      ? '<div class="rp-extras">' +
          rowsOf
            .map(([k, ls]) => '<span>' + k + '</span><div>' + ls.map(item).join(' · ') + '</div>')
            .join('') +
          '</div>'
      : '';
  };
  const humTable = (x) => {
    const ls = x.lines.filter((l) => l.categorie === 'Humidité');
    return ls.length
      ? '<table class="rp-table rp-hum"><thead><tr><th>N°</th><th>Relevé d’humidité</th><th class="rp-num">Valeur</th></tr></thead><tbody>' +
          ls
            .map(
              (l, i) =>
                '<tr><td><span class="rp-hum-num">' +
                (i + 1) +
                '</span></td><td>' +
                esc(l.libelle) +
                '</td><td class="rp-num"><b>' +
                rpQty(l) +
                '</b></td></tr>',
            )
            .join('') +
          '</tbody></table>'
      : '';
  };
  // 0.26.0 : suspicions plomb / amiante de la pièce.
  // 0.55.0 : les suspicions et résultats positifs sont déjà dans l'alerte en haut de la fiche ;
  // le tableau ne garde que les résultats négatifs.
  const suspTable = (x) => {
    const ls = (x.r.suspicions || []).filter((y) => /n[ée]gatif/i.test(y.resultat || ''));
    return ls.length
      ? '<table class="rp-table rp-susp"><thead><tr><th>Suspicion</th><th>Où</th><th>Matériau</th><th>Suite / résultat</th></tr></thead><tbody>' +
          ls
            .map(
              (y) =>
                '<tr><td><b>' +
                esc(y.polluant) +
                '</b></td><td>' +
                esc(C.suspicionOuLabel(y.ou)) +
                '</td><td>' +
                esc(y.materiau) +
                '</td><td>' +
                esc(
                  [y.suite, [y.resultat, suspValeur(y)].filter(Boolean).join(' ')]
                    .filter(Boolean)
                    .join(' · '),
                ) +
                '</td></tr>',
            )
            .join('') +
          '</tbody></table>'
      : '';
  };
  // 0.55.0 (AvG 20/12, maquette « B + C ») : fiche pièce plus agréable à lire. En-tête façon
  // dossier (titre en sérif, filet), alerte de la pièce en haut si elle existe, résumé chiffré
  // sol / murs / plafond (jamais additionnés entre eux), grand plan + photo clé, « Ce qui est à
  // faire » en cartes, détail des murs. Les autres photos vont au dossier photographique.
  const smokeGauge = (r) => {
    const s = r.shape === 'stair' ? stairSmoke(r) : r.enfumage;
    if (!Number.isInteger(s)) return '';
    return (
      '<div class="rp-gauge s' +
      s +
      '"><span>Enfumage' +
      (r.shape === 'stair' ? ' jusqu’à' : '') +
      '</span>' +
      [1, 2, 3, 4].map((i) => '<i' + (i <= s ? ' class="on"' : '') + '></i>').join('') +
      '<b>' +
      esc(C.ENFUMAGE[s]) +
      '</b></div>'
    );
  };
  const roomAlerts = (x) => {
    const out = [];
    for (const y of x.r.suspicions || []) {
      const res = String(y.resultat || '').toLowerCase(),
        status = /positif/.test(res) ? 'confirmé' : /n[ée]gatif/.test(res) ? '' : 'suspicion';
      if (!status) continue;
      out.push([
        y.polluant + ' : ' + status + '.',
        [
          C.suspicionOuLabel(y.ou),
          y.materiau,
          [y.suite, [y.resultat, suspValeur(y)].filter(Boolean).join(' ')]
            .filter(Boolean)
            .join(' · '),
        ]
          .filter(Boolean)
          .join(' — '),
      ]);
    }
    for (const [, phrase] of RP_WATCH)
      if (noteHas(rpNotes(x.r), phrase)) out.push([phrase + '.', '']);
    if (!x.complete) out.push(['Relevé à compléter.', x.reason || '']);
    return out.length
      ? '<div class="rp-alert"><span class="rp-alert-ic" aria-hidden="true">⚠</span><div>' +
          out
            .map(
              ([b, t]) =>
                '<p><b>' + esc(b) + '</b>' + (t ? ' ' + esc(t.replace(/\.?$/, '.')) : '') + '</p>',
            )
            .join('') +
          '</div></div>'
      : '';
  };
  const FIG_LABEL = { floor: 'Sol', walls: 'Murs', ceiling: 'Plafond' };
  const roomFigs = (x, surfaces) => {
    const figs = [];
    for (const fam of ['floor', 'walls', 'ceiling']) {
      const ls = surfaces.filter((l) => rpFamily(l) === fam);
      if (!ls.length) continue;
      const parts = [];
      for (const cat of ['À déposer', 'À nettoyer']) {
        const c = ls.filter((l) => l.categorie === cat);
        if (!c.length) continue;
        parts.push({
          cat,
          q: c.some((l) => l.quantite === null)
            ? null
            : Math.round(c.reduce((s, l) => s + l.quantite, 0) * 100) / 100,
        });
      }
      const word = (cat) => (cat === 'À nettoyer' ? 'à décontaminer' : 'à déposer'),
        cls = (cat) => (cat === 'À nettoyer' ? 'rp-c' : 'rp-r');
      let body;
      if (parts.length === 1)
        body =
          '<b class="rp-fig-n">' +
          rpQty({ quantite: parts[0].q, unite: 'm²', categorie: parts[0].cat }) +
          '</b><em class="' +
          cls(parts[0].cat) +
          '">' +
          word(parts[0].cat) +
          '</em>';
      else {
        const tot = parts.every((y) => y.q > 0) ? parts[0].q + parts[1].q : 0;
        body =
          '<b class="rp-fig-mix">' +
          parts
            .map(
              (y) =>
                '<span class="' +
                cls(y.cat) +
                '">' +
                rpQty({ quantite: y.q, unite: 'm²', categorie: y.cat }) +
                ' ' +
                word(y.cat) +
                '</span>',
            )
            .join('') +
          '</b>' +
          (tot
            ? '<span class="rp-fig-bar"><i class="is-remove" style="width:' +
              Math.round((parts[0].q / tot) * 100) +
              '%"></i><i class="is-clean"></i></span>'
            : '');
      }
      figs.push([
        parts.length > 1 ? 1.5 : 1,
        '<div><small>' + FIG_LABEL[fam] + '</small>' + body + '</div>',
      ]);
    }
    const deb = rpDeblais(x.r).reduce((a, d) => a + d.qty, 0);
    if (deb > 0)
      figs.push([
        0.8,
        '<div><small>Déblais</small><b class="rp-fig-n">' +
          esc(fmt(Math.round(deb * 100) / 100)) +
          ' m³</b><em>recensés</em></div>',
      ]);
    return figs.length
      ? '<div class="rp-figs" style="grid-template-columns:' +
          figs.map(([w]) => w + 'fr').join(' ') +
          '">' +
          figs.map(([, h]) => h).join('') +
          '</div>'
      : '';
  };
  const roomPage = (x, idx) => {
    const ref = x.lines.filter((l) => l.categorie === 'Mesure' && l.quantite !== null),
      surfaces = surfaceLines(x)
        .map((l, i) => [l, i])
        .sort(
          // Déposes d'abord (ce qui change le chantier), puis sol, murs, plafond.
          (a, c) =>
            (a[0].categorie === 'À déposer' ? 0 : 1) - (c[0].categorie === 'À déposer' ? 0 : 1) ||
            ['floor', 'walls', 'ceiling', ''].indexOf(rpFamily(a[0])) -
              ['floor', 'walls', 'ceiling', ''].indexOf(rpFamily(c[0])) ||
            a[1] - c[1],
        )
        .map(([l]) => l),
      note = x.lines.find((l) => l.categorie === 'Note' && l.libelle === 'Note de la pièce'),
      stair = x.r.shape === 'stair',
      photos = x.r.photos || [],
      keyPh = photos.find((ph) => ph.key) || photos[0];
    const todo = surfaces.length
      ? '<h2 class="rp-h">Ce qui est à faire</h2><div class="rp-todo-list">' +
        surfaces
          .map((l) => {
            const clean = l.categorie === 'À nettoyer';
            return (
              '<div class="rp-todo-card"><span class="rp-tag ' +
              (clean ? 'is-clean' : 'is-remove') +
              '">' +
              (clean ? cleanVerb(l) : 'Déposer') +
              '</span><span class="rp-todo-what">' +
              esc(l.libelle) +
              (l.note && l.note !== 'À confirmer' ? '<small>' + esc(l.note) + '</small>' : '') +
              '</span><b class="rp-todo-q ' +
              (clean ? 'rp-c' : 'rp-r') +
              '">' +
              rpQty(l) +
              '</b></div>'
            );
          })
          .join('') +
        '</div>'
      : x.complete
        ? '<p class="rp-muted">Aucune surface à décontaminer ni à déposer.</p>'
        : '';
    const refLine =
      x.complete && ref.length
        ? '<p class="rp-refline"><b>Mesures</b> ' +
          ref
            .map((l) => esc(l.libelle) + ' ' + rpQty(l))
            .concat(
              x.r.h > 0 && x.r.shape !== 'facade' && !stair
                ? ['Hauteur ' + esc(fmt(x.r.h)) + ' m']
                : [],
            )
            .join(' · ') +
          '</p>' +
          // 0.73.1 : le plan d'une pièce en L (ou de travers) ne porte que les lettres des murs.
          (x.r.shape === 'l' || (C.quadMode(x.r) && x.r.quadWalls.every((v) => v > 0))
            ? '<p class="rp-refline"><b>Longueurs</b> ' +
              (x.r.shape === 'l' ? C.lWallValues(x.r) : x.r.quadWalls)
                .map((v, i) => String.fromCharCode(65 + i) + ' ' + esc(fmt(v)) + ' m')
                .join(' · ') +
              '</p>'
            : '')
        : '';
    const planBox = stair
      ? '<div class="rp-plan rp-plan-big rp-stair-sketch">' + stairSketchSvg(x.r) + '</div>'
      : '<div class="rp-plan rp-plan-big">' +
        (x.complete || x.r.free?.points?.length
          ? reportPlan(x.r, surfaces)
          : '<p class="rp-muted">Plan en attente de mesures.</p>') +
        '<div class="rp-legend"><span><i class="is-clean"></i>Décontaminer</span><span><i class="is-remove"></i>Déposer (tout ou partie)</span></div></div>';
    const photoBox = keyPh
      ? '<figure class="rp-keyph"><div class="rp-img">' +
        photoPdfImg(keyPh) +
        '</div><figcaption>' +
        (keyPh.key ? '★ ' : '') +
        esc(keyPh.note || (keyPh.tag ? photoTagLabel(x.r, keyPh.tag) : 'Photo de la pièce')) +
        (photos.length > 1
          ? '<small>' +
            (photos.length - 1) +
            ' autre' +
            (photos.length > 2 ? 's' : '') +
            ' photo' +
            (photos.length > 2 ? 's' : '') +
            ' dans le dossier photographique</small>'
          : '') +
        '</figcaption></figure>'
      : '';
    return (
      '<section class="rp-page rp-room">' +
      '<header class="rp-rh"><div class="rp-rh-meta"><span>' +
      esc(heading) +
      '</span><span>Pièce ' +
      (idx + 1) +
      ' / ' +
      rooms.length +
      (appel.rdv ? ' · visite du ' + esc(rpDate(appel.rdv).replace(/ à .*/, '')) : '') +
      '</span></div><div class="rp-rh-main"><div><h1>' +
      esc(x.r.name || 'Pièce') +
      '</h1>' +
      (x.place || x.r.type
        ? '<div class="rp-rh-sub">' +
          esc(
            [x.place, x.r.type && x.r.type !== x.r.name ? x.r.type : '']
              .filter(Boolean)
              .join(' · '),
          ) +
          '</div>'
        : '') +
      '</div>' +
      smokeGauge(x.r) +
      '</div></header>' +
      roomAlerts(x) +
      roomFigs(x, surfaces) +
      '<div class="rp-vis' +
      (photoBox ? '' : ' is-solo') +
      '">' +
      planBox +
      photoBox +
      '</div>' +
      refLine +
      (stair ? stairLevelTable(x.r) : '') +
      todo +
      (stair ? '' : wallDeductions(x)) +
      humTable(x) +
      suspTable(x) +
      extras(x) +
      (note ? '<p class="rp-note"><b>Notes :</b> ' + esc(note.note) + '</p>' : '') +
      '</section>'
    );
  };
  return {
    title,
    html:
      // 0.74.0 (Expert) : le tableau « Surfaces par pièce » remplace celui de la page « Détail du
      // dossier » ; le dossier (mission, appel, notes) est à la fin, avec le bilan.
      synthesisPage(p, rooms, surfaceLines, audience) +
      (audience === 'expert' ? '' : cover) +
      sitePlanReportPages(p) +
      rooms.map((x, i) => roomPage(x, i)).join('') +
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
// Fiche pièce : murs bruts − ouvertures = murs nets, mur par mur, avec les cotes de chaque
// ouverture. Seulement s'il y a des ouvertures (sinon brut = net, déjà dans les mesures).
function wallDeductions(x) {
  const r = x.r;
  if (!(r.openings || []).length || !x.complete) return '';
  const m = C.measure(r);
  if (m.error) return '';
  const walls = m.rows.filter((w) => w.wall);
  const ops = (key) =>
    (r.openings || [])
      .filter((o) => o.wall === key)
      .map(
        (o) =>
          esc(o.type || 'Ouverture') +
          ' ' +
          esc(fmt(o.width)) +
          ' × ' +
          esc(fmt(o.height)) +
          ' m' +
          (o.qty > 1 ? ' ×' + o.qty : ''),
      )
      .join('<br>');
  return (
    '<table class="rp-table rp-deduct"><thead><tr><th>Mur</th><th class="rp-num">Brut</th><th>Ouvertures</th><th class="rp-num">Déduit</th><th class="rp-num">Net</th></tr></thead><tbody>' +
    walls
      .map(
        (w) =>
          '<tr><td><b>' +
          esc(w.label.replace(/^Mur /, '')) +
          '</b>' +
          (w.length ? ' <span class="rp-muted">' + esc(fmt(w.length)) + ' m</span>' : '') +
          '</td><td class="rp-num">' +
          rpM2(w.gross) +
          '</td><td>' +
          (ops(w.key) || '<span class="rp-muted">—</span>') +
          '</td><td class="rp-num">' +
          (w.deduction > 0 ? '− ' + rpM2(w.deduction) : '<span class="rp-muted">—</span>') +
          '</td><td class="rp-num"><b>' +
          (w.net === null ? '<span class="rp-todo">à confirmer</span>' : rpM2(w.net)) +
          '</b></td></tr>',
      )
      .join('') +
    '<tr class="rp-fam"><td>Total</td><td class="rp-num">' +
    rpM2(m.wallGross) +
    '</td><td></td><td class="rp-num">− ' +
    rpM2(m.wallGross - m.wallNet) +
    '</td><td class="rp-num"><b>' +
    rpM2(m.wallNet) +
    '</b></td></tr></tbody></table>' +
    (r.deduct === false
      ? '<p class="rp-fine">Ouvertures non déduites pour cette pièce (choix du relevé).</p>'
      : '')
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
// 0.38.0 : cage d'escalier, un tableau par niveau (marches de la volée vers le niveau du dessus,
// palier, murs, garde-corps, main courante, enfumage, note).
function stairLevelTable(r) {
  const s = r.stair,
    n = (v, unit) => (v === null || v === undefined ? '—' : esc(fmt(v) + ' ' + unit));
  return (
    '<table class="rp-table rp-stair"><thead><tr><th>Niveau</th><th class="rp-num">Marches</th><th class="rp-num">Palier</th><th class="rp-num">Murs</th><th class="rp-num">Garde-corps</th><th class="rp-num">Main courante</th><th>Enfumage</th><th>Note</th></tr></thead><tbody>' +
    [...s.levels]
      .reverse()
      .map((lv) => {
        const x = C.stairLevelSums(s, lv);
        return (
          '<tr><td><b>' +
          esc(lv.name) +
          '</b></td><td class="rp-num">' +
          (x.steps === null ? '—' : x.steps + ' · ' + n(x.stepArea, 'm²')) +
          '</td><td class="rp-num">' +
          n(x.landingArea, 'm²') +
          '</td><td class="rp-num">' +
          (x.walls.length
            ? n(x.wallArea, 'm²') +
              '<br><small class="rp-muted">' +
              esc(x.walls.map((w) => w.letter + ' ' + fmt(w.l) + ' × ' + fmt(w.h)).join(' · ')) +
              (x.openings.length
                ? '<br>' +
                  esc(
                    'Ouvertures déduites : ' +
                      x.openings
                        .map(
                          (o) =>
                            (o.n > 1 ? o.n + ' × ' : '') +
                            o.type.toLowerCase() +
                            ' (' +
                            o.letter +
                            ') ' +
                            fmt(o.w) +
                            ' × ' +
                            fmt(o.h),
                        )
                        .join(' · '),
                  )
                : '') +
              '</small>'
            : '—') +
          '</td><td class="rp-num">' +
          n(x.guard, 'ml') +
          '</td><td class="rp-num">' +
          n(x.rail, 'ml') +
          '</td><td>' +
          (Number.isInteger(lv.smoke)
            ? '<span class="rp-smoke s' + lv.smoke + '">' + esc(C.ENFUMAGE[lv.smoke]) + '</span>'
            : '—') +
          '</td><td>' +
          esc(lv.note || '') +
          '</td></tr>'
        );
      })
      .join('') +
    '</tbody></table><p class="rp-fine">Marches comptées ' +
    esc(fmt(s.perStep)) +
    ' m² chacune' +
    (s.ceilingSame ? ', même surface en sous-face' : '') +
    ' ; murs = longueur × hauteur prise au milieu du mur.</p>'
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
// 0.73.5 : une fiche de pièce qui dépasse de quelques lignes laissait une page presque vide. Le
// plan rapetisse (jusqu'à la moitié) pour que tout tienne sur une page.
function fitRoomPages() {
  const old = reportBox.getAttribute('style');
  reportBox.style.cssText =
    'display:block;position:absolute;left:-10000px;top:0;width:184mm;visibility:hidden';
  for (const room of reportBox.querySelectorAll('.rp-room')) {
    const svg = room.querySelector('.rp-plan-big svg');
    if (!svg) continue;
    const mm = room.getBoundingClientRect().width / 184,
      over = room.getBoundingClientRect().height / mm - 268,
      tall = svg.getBoundingClientRect().height / mm;
    if (over > 0 && over <= tall / 2) svg.style.maxHeight = tall - over - 0.5 + 'mm';
  }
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
