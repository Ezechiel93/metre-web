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
const RP_FAMILY = { floor: 'Sol', walls: 'Murs', ceiling: 'Plafond' };
const rpFamily = (l) => {
  const k = l.surfaces?.[0] || '';
  return /^wall/.test(k)
    ? 'walls'
    : /^floor([SP]_|$)/.test(k)
      ? 'floor'
      : /^ceiling([SP]_|$)/.test(k)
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
  svg.querySelectorAll('.plan-pick').forEach((n) => n.remove());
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
        action[k] =
          l.categorie === 'À déposer' && l.quantite !== 0 ? 'remove' : action[k] || 'clean';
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
          return action[k]
            ? '<line class="rp-wall is-' +
                action[k] +
                '" x1="' +
                a[0] +
                '" y1="' +
                a[1] +
                '" x2="' +
                b[0] +
                '" y2="' +
                b[1] +
                '"/>'
            : '';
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
  const cx = pts.length ? pts.reduce((a, p) => a + p[0], 0) / pts.length : 0,
    cy = pts.length ? pts.reduce((a, p) => a + p[1], 0) / pts.length : 0;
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
  let crowded = clash();
  if (!crowded.length) return [];
  const short = new Set(crowded);
  for (const x of crowded) x.t.textContent = x.m[1];
  for (let step = 0; step < 8 && (crowded = clash()).length; step++)
    for (const x of crowded.filter((x, i) => i > 0 || onWall(x))) {
      const tx = +x.t.getAttribute('x'),
        ty = +x.t.getAttribute('y'),
        d = Math.hypot(tx - cx, ty - cy) || 1;
      x.t.setAttribute('x', tx + ((tx - cx) / d) * 7);
      x.t.setAttribute('y', ty + ((ty - cy) / d) * 7);
      x.t.removeAttribute('transform');
    }
  return labels.filter((x) => short.has(x) && x.m[2]).map((x) => [x.m[1], x.m[2]]);
}
function reportHtml(p) {
  const mission = C.missionOf(p),
    appel = C.appelOf(p),
    today = new Date().toLocaleDateString('fr-FR'),
    rooms = [];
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
            (cat === 'À nettoyer' ? 'Nettoyer' : 'Déposer') +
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
  const cover =
    '<section class="rp-page rp-cover">' +
    '<header class="rp-top"><div><h1>' +
    esc(heading) +
    '</h1><div class="rp-sub">Rapport de visite · relevé de surfaces, document sans prix</div></div><div class="rp-ref">' +
    (mission.ref ? 'Mission <b>' + esc(mission.ref) + '</b><br>' : '') +
    (appel.rdv ? 'Visite le ' + esc(rpDate(appel.rdv)) + '<br>' : '') +
    'Établi le ' +
    esc(today) +
    '</div></header>' +
    '<div class="rp-grid2"><div class="rp-box"><h3>Mission</h3>' +
    dl([
      ['Client', mission.client],
      ['Adresse', mission.adresse],
      ['Sinistre', mission.sinistres.join(', ')],
      ['Origine', mission.origine],
      ['BPU', mission.bpu],
      ['Reçue le', rpDate(mission.recueLe)],
      ['Construction', mission.construction],
      ...(mission.sinistres.includes('Dégât des eaux')
        ? [
            ['Origine de la fuite', mission.fuiteOrigine],
            ['Recherche de fuite', mission.fuiteRecherche],
            ['Cause réparée', mission.fuiteReparee],
            ['Humidimètre', mission.humidimetre],
          ]
        : []),
    ]) +
    '</div><div class="rp-box"><h3>Appel client</h3>' +
    dl([
      ['Occupant', appel.occupant],
      ['Embellissements', appel.embellissements],
      ['Dégâts', appel.degats],
      ['Logement d’habitation', appel.habitation],
      ['Achevé depuis plus de 2 ans', appel.habitation === 'Oui' ? appel.plus2ans : ''],
      ['TVA (indication)', C.tvaHint(appel)],
    ]) +
    '</div></div>' +
    // 0.45.0 (audit du PDF) : notes de l'appel avant le tableau, pour qu'elles ne partent pas
    // seules sur une page 2 presque vide.
    (appel.notes.trim()
      ? '<h2>Notes de l’appel</h2><p class="rp-note">' + esc(appel.notes.trim()) + '</p>'
      : '') +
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
        '</tbody></table><p class="rp-fine">Quantités par pièce et par surface, jamais additionnées entre pièces ni entre sol, murs et plafond. Détail' +
        (withPhotos ? ', plan et photos' : ' et plan') +
        ' de chaque pièce dans les pages suivantes.</p>'
      : '<p class="rp-muted">Aucune pièce.</p>') +
    '</section>';
  const extras = (x) => {
    const of = (test) => x.lines.filter((l) => test(l.categorie)),
      item = (l) =>
        esc(l.libelle) +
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
        ['Quantités', of((c) => c === 'Quantité')],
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
  const suspTable = (x) => {
    const ls = x.r.suspicions || [];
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
  const roomPage = (x) => {
    const ref = x.lines.filter((l) => l.categorie === 'Mesure' && l.quantite !== null),
      surfaces = surfaceLines(x)
        .map((l, i) => [l, i])
        .sort(
          (a, c) =>
            ['floor', 'walls', 'ceiling', ''].indexOf(rpFamily(a[0])) -
              ['floor', 'walls', 'ceiling', ''].indexOf(rpFamily(c[0])) || a[1] - c[1],
        )
        .map(([l]) => l),
      wallLines = surfaces.filter((l) => rpFamily(l) === 'walls'),
      wallRef = ref.find((l) => /^Murs/.test(l.libelle)),
      note = x.lines.find((l) => l.categorie === 'Note' && l.libelle === 'Note de la pièce'),
      stair = x.r.shape === 'stair',
      photos = x.r.photos || [];
    const table = surfaces.length
      ? '<table class="rp-table rp-lines"><thead><tr><th>Action</th><th>Surface</th><th>Revêtement · support</th><th class="rp-num">Quantité</th></tr></thead><tbody>' +
        surfaces
          .map((l, i) => {
            const clean = l.categorie === 'À nettoyer';
            return (
              (wallLines.length > 1 && wallRef && l === wallLines[0]
                ? '<tr class="rp-fam"><td></td><td>Murs</td><td class="rp-muted">total des murs de la pièce</td><td class="rp-num">' +
                  rpQty(wallRef) +
                  '</td></tr>'
                : '') +
              '<tr><td><span class="rp-tag ' +
              (clean ? 'is-clean' : 'is-remove') +
              '">' +
              (clean ? 'Nettoyer' : 'Déposer') +
              '</span></td><td><b>' +
              esc(l.libelle) +
              '</b></td><td>' +
              esc(l.note && l.note !== 'À confirmer' ? l.note : '') +
              '</td><td class="rp-num"><b class="' +
              (clean ? '' : 'rp-r') +
              '">' +
              rpQty(l) +
              '</b></td></tr>'
            );
          })
          .join('') +
        '</tbody></table>'
      : x.complete
        ? '<p class="rp-muted">Aucune surface à nettoyer ni à déposer.</p>'
        : '';
    const refBox =
      '<div class="rp-box rp-refs"><h3>Mesures de ' +
      (stair ? 'la cage' : 'la pièce') +
      '</h3>' +
      (x.complete && ref.length
        ? '<dl>' +
          ref.map((l) => '<dt>' + esc(l.libelle) + '</dt><dd>' + rpQty(l) + '</dd>').join('') +
          (x.r.h > 0 && x.r.shape !== 'facade' && !stair
            ? '<dt>Hauteur des murs</dt><dd>' + esc(fmt(x.r.h)) + ' m</dd>'
            : '') +
          '</dl>'
        : '<p class="rp-todo">' + esc(x.reason) + '</p>') +
      (x.r.type ? '<p class="rp-muted rp-type">' + esc(x.r.type) + '</p>' : '') +
      '</div>';
    const planBox = stair
      ? '<div class="rp-box rp-plan rp-stair-sketch">' + stairSketchSvg(x.r) + '</div>'
      : '<div class="rp-box rp-plan">' +
        (x.complete || x.r.free?.points?.length
          ? reportPlan(x.r, surfaces)
          : '<p class="rp-muted">Plan en attente de mesures.</p>') +
        '<div class="rp-legend"><span><i class="is-clean"></i>À nettoyer</span><span><i class="is-remove"></i>À déposer (tout ou partie)</span></div></div>';
    return (
      '<section class="rp-page rp-room">' +
      '<header class="rp-room-head"><h1>' +
      esc(x.r.name || 'Pièce') +
      '</h1>' +
      (x.place ? '<span class="rp-muted">' + esc(x.place) + '</span>' : '') +
      smoke(x.r, true) +
      '</header>' +
      '<div class="rp-plan-row">' +
      planBox +
      refBox +
      '</div>' +
      (stair ? stairLevelTable(x.r) : '') +
      table +
      humTable(x) +
      suspTable(x) +
      extras(x) +
      (note ? '<p class="rp-note"><b>Notes :</b> ' + esc(note.note) + '</p>' : '') +
      (photos.length
        ? '<h2>Photos (' +
          photos.length +
          ')</h2><div class="rp-photos">' +
          photos
            .map(
              (ph, i) =>
                '<figure><div class="rp-img">' +
                photoPdfImg(ph) +
                '</div><figcaption><b>' +
                (i + 1) +
                (ph.tag ? ' · ' + esc(photoTagLabel(x.r, ph.tag)) : '') +
                '</b>' +
                (ph.note ? ' <span>' + esc(ph.note) + '</span>' : '') +
                '</figcaption></figure>',
            )
            .join('') +
          '</div>'
        : '') +
      '</section>'
    );
  };
  return {
    title,
    html: cover + rooms.map(roomPage).join(''),
  };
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
async function exportReport(kind = 'report') {
  const { p } = ctx();
  if (!p) return;
  let built;
  try {
    built = kind === 'photos' ? photoDossierHtml(p) : reportHtml(p);
  } finally {
    render(); // remet le plan de la pièce en cours
  }
  reportBox.innerHTML = built.html;
  const note = kind === 'photos' || /class="rp-photos/.test(built.html) ? CLEAR_PHOTOS_NOTE : '';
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
  const label = kind === 'photos' ? 'Dossier photographique' : 'Rapport de visite',
    name =
      fileSafe(
        (kind === 'photos' ? 'dossier photographique ' : 'rapport ') + (p.name || 'visite'),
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
    if (e.target.closest('[data-export-report]'))
      exportReport().catch((err) => message(err.message, true));
    if (e.target.closest('[data-export-photo-pdf]'))
      exportReport('photos').catch((err) => message(err.message, true));
  });
}
