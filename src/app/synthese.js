/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Page 1 « Synthèse » du rapport de visite et fenêtre « Pour qui ? » (0.54.0, AvG 19/12).
// Script classique partagé avec les autres fichiers de src/app/ (portée globale commune),
// chargé avant src/app.js ; voir docs/architecture.md.
//
// Une page lisible en 30 secondes, adaptée au destinataire : Expert (précis et chiffré),
// Bailleur / syndic (où, quoi, et ensuite ?), Assuré / occupant (en mots simples). Tout vient
// des saisies du dossier, rien à remplir en plus : le texte « En bref » est écrit par Métré et
// reste modifiable ; les photos clés sont celles marquées ★ pendant la visite. Aucun prix.
// Le reste du rapport (détail du dossier, plan d'ensemble, fiches pièce, bilan) ne change pas.

const RP_AUDIENCES = [
  ['expert', 'Expert', 'Précis et chiffré : m² par pièce, méthode'],
  ['bailleur', 'Bailleur / syndic', 'Où, quoi, conditions, prochaines étapes'],
  ['assure', 'Assuré / occupant', 'En mots simples, ce qu’il doit prévoir'],
];
const RP_FOR_KEY = 'metre-rapport-pour';
const RP_FAM_WORD = { floor: 'sol', walls: 'murs', ceiling: 'plafond' };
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
const rpAudienceLabel = (k) => (RP_AUDIENCES.find(([a]) => a === k) || RP_AUDIENCES[0])[1];
const rpList = (names) =>
  names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' et ' + names.at(-1);
const rpPlural = (n, one, many) => n + ' ' + (n > 1 ? many : one);

// Enfumage le plus fort d'une pièce (cage d'escalier : par niveau).
function synthSmoke(r) {
  if (r.shape === 'stair')
    return r.stair.levels.reduce(
      (a, lv) => (Number.isInteger(lv.smoke) && lv.smoke > (a ?? -1) ? lv.smoke : a),
      null,
    );
  return Number.isInteger(r.enfumage) ? r.enfumage : null;
}

// Données de la synthèse, calculées une fois pour les trois versions.
function synthData(p, rooms, surfaceLines) {
  const mission = C.missionOf(p),
    appel = C.appelOf(p);
  const rows = rooms.map((x) => {
    const sums = {};
    for (const fam of ['floor', 'walls', 'ceiling'])
      sums[fam] = { c: 0, r: 0, cu: false, ru: false };
    for (const l of surfaceLines(x)) {
      const fam = rpFamily(l);
      if (!fam) continue;
      const k = l.categorie === 'À déposer' ? 'r' : 'c';
      if (l.quantite === null || l.quantite === undefined) sums[fam][k + 'u'] = true;
      else sums[fam][k] += l.quantite;
    }
    const fams = (k) =>
      ['floor', 'walls', 'ceiling'].filter((f) => sums[f][k] > 0 || sums[f][k + 'u']);
    const smoke = synthSmoke(x.r),
      clean = fams('c'),
      remove = fams('r');
    return {
      ...x,
      smoke,
      sums,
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

// Phrases « En bref », en HTML (gras sur l'essentiel). plain = version sans chiffres (Assuré).
function synthBrief(d, plain = false) {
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
    let t =
      b(rpPlural(touched.length, 'pièce touchée', 'pièces touchées')) + ' sur ' + d.rows.length;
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
                  (plain
                    ? ''
                    : ' ' + (x.sums[f].ru ? 'à confirmer' : '<b>' + rpM2(x.sums[f].r) + '</b>')),
              )
              .join(', '),
        )
        .join(' ; ') + '.',
    ]);
  const cleans = touched.filter((x) => x.clean.length);
  if (cleans.length)
    lines.push([
      'À décontaminer',
      cleans.length === touched.length && removes.length
        ? 'toutes les pièces touchées' + (plain ? '.' : ', détail ci-dessous.')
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
const synthCustom = (p) => (typeof p.synthese?.bref === 'string' ? p.synthese.bref.trim() : '');
function synthBriefHtml(p, d, plain) {
  const own = synthCustom(p);
  if (own)
    return (
      '<ul>' +
      own
        .split(/\n+/)
        .filter((l) => l.trim())
        .map((l) => '<li>' + esc(l.trim()) + '</li>')
        .join('') +
      '</ul>'
    );
  const lines = synthBrief(d, plain);
  return lines.length
    ? '<ul>' +
        lines.map(([k, h]) => '<li><b>' + esc(k) + ' :</b> ' + h + '</li>').join('') +
        '</ul>'
    : '<p class="rp-muted">Rien de relevé pour l’instant.</p>';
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
function synthPlan(p, d) {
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
  if (!best) return '';
  const { svg, items } = sitePlanContent(best, { print: true }),
    bb = spBounds(items, best.marks),
    pad = 0.3,
    kinds = [...new Set((best.marks || []).map((m) => m.kind))];
  return (
    '<div class="rp-syn-plan"><svg viewBox="' +
    [bb.x - pad, bb.y - pad, bb.w + 2 * pad, bb.h + 2 * pad].map(spNum).join(' ') +
    '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Plan d’ensemble">' +
    svg +
    '</svg><div class="rp-syn-legend">' +
    C.ENFUMAGE.map(
      (l, i) =>
        '<span><i style="background:' +
        SP_PRINT_SMOKE[i] +
        ';opacity:.55"></i>' +
        esc(l) +
        '</span>',
    ).join('') +
    kinds
      .map((k) => '<span>' + SP_MARK[k].icon + ' ' + esc(SP_MARK[k].label) + '</span>')
      .join('') +
    (best.name ? '<span class="rp-syn-floor">' + esc(best.name) + '</span>' : '') +
    '</div></div>'
  );
}

const synthSmokeTag = (s) =>
  Number.isInteger(s)
    ? '<span class="rp-smoke s' + s + '">' + esc(C.ENFUMAGE[s]) + '</span>'
    : '<span class="rp-muted">—</span>';

// Tableau court (Expert) : une ligne par pièce touchée, m² nets à décontaminer / à déposer,
// sol, murs et plafond séparés ; ligne « Total par surface » comme le bilan final (jamais sol,
// murs et plafond mélangés). Les quantités à confirmer ne sont pas comptées.
function synthTable(d, cell) {
  if (!d.touched.length) return '';
  const several = new Set(d.touched.map((x) => x.place)).size > 1;
  const tot = {},
    unknown = new Set(),
    stairs = d.touched.some((x) => x.r.shape === 'stair');
  for (const x of d.touched) {
    if (x.r.shape === 'stair' || !x.complete) continue;
    for (const f of ['floor', 'walls', 'ceiling']) {
      const s = x.sums[f],
        t = (tot[f] ||= { c: 0, r: 0 });
      t.c += s.c;
      t.r += s.r;
      if (s.cu || s.ru) unknown.add(x.r.name);
    }
  }
  const totCell = (f) => {
    const t = tot[f];
    if (!t || (!(t.c > 0) && !(t.r > 0))) return '<td class="rp-muted">—</td>';
    return (
      '<td>' +
      (t.c > 0 ? '<div><span class="rp-c">Déc.</span> ' + rpM2(t.c) + '</div>' : '') +
      (t.r > 0 ? '<div><span class="rp-r">Dép.</span> ' + rpM2(t.r) + '</div>' : '') +
      '</td>'
    );
  };
  return (
    '<table class="rp-table rp-syn-table"><thead><tr><th>Pièce</th><th>Enfumage</th><th>Sol</th><th>Murs</th><th>Plafond</th></tr></thead><tbody>' +
    d.touched
      .map(
        (x) =>
          '<tr><td><b>' +
          esc(x.r.name) +
          '</b>' +
          (several && x.place ? '<br><small class="rp-muted">' + esc(x.place) + '</small>' : '') +
          (x.complete ? '' : '<br><small class="rp-todo">' + esc(x.reason) + '</small>') +
          '</td><td>' +
          synthSmokeTag(x.smoke) +
          '</td>' +
          cell(x, 'floor', true) +
          cell(x, 'walls', true) +
          cell(x, 'ceiling', true) +
          '</tr>',
      )
      .join('') +
    (Object.keys(tot).length
      ? '<tr class="rp-syn-total"><td colspan="2">Total par surface' +
        (stairs ? ' <small>(hors escalier)</small>' : '') +
        '</td>' +
        totCell('floor') +
        totCell('walls') +
        totCell('ceiling') +
        '</tr>'
      : '') +
    '</tbody></table><p class="rp-syn-key"><span class="rp-c">Déc.</span> à décontaminer · <span class="rp-r">Dép.</span> à déposer · m² nets, ouvertures déduites · sol, murs et plafond jamais additionnés entre eux' +
    (unknown.size ? ' · non comptées car à confirmer : ' + esc([...unknown].join(', ')) : '') +
    '.</p>'
  );
}

const RP_METHOD =
  '<p class="rp-syn-method"><b>Méthode :</b> mesures prises sur place, pièce par pièce · murs nets = longueur × hauteur − ouvertures (détail mur par mur dans chaque fiche) · enfumage noté sur 5 niveaux, d’aucun à très fort · <b>plan, fiches pièce et bilan des quantités dans les pages suivantes.</b></p>';

// Prochaines étapes (Bailleur) : déduites des points d'attention, sans prix ni délai.
function synthSteps(d) {
  const steps = [];
  for (const it of d.items) {
    if (it.kind === 'Amiante' && it.status !== 'Négatif')
      steps.push('Repérage amiante avant travaux (à fournir ou à commander).');
    else if (it.kind === 'Plomb' && it.status !== 'Négatif')
      steps.push('Diagnostic plomb (à fournir ou à commander).');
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
    out.push('L’eau est coupée : la faire rétablir avant l’intervention si possible.');
  if (a.electricite === 'Coupée')
    out.push('L’électricité est coupée : la faire rétablir avant l’intervention si possible.');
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

function synthHead(title, d, sub) {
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
const synthIcon = (m) =>
  (m.sinistres.some((s) => /incendie/i.test(s)) ? '🔥 ' : '') +
  (m.sinistres.includes('Dégât des eaux') ? '💧 ' : '');

// Page 1 du rapport, selon le destinataire.
function synthesisPage(p, rooms, surfaceLines, audience, cell) {
  const d = synthData(p, rooms, surfaceLines),
    m = d.mission,
    plan = synthPlan(p, d),
    touchedTxt = d.rows.length ? d.touched.length + ' sur ' + d.rows.length : '';
  const sinistre = (synthIcon(m) + m.sinistres.join(', ')).trim();
  const lead = (title, body) =>
    '<div class="rp-syn-lead' +
    (plan ? '' : ' is-alone') +
    '"><div class="rp-syn-brief"><h3>' +
    esc(title) +
    '</h3>' +
    body +
    '</div>' +
    plan +
    '</div>';
  if (audience === 'bailleur') {
    const removes = d.touched.filter((x) => x.remove.length);
    const bySmoke = [4, 3, 2, 1]
      .map((s) => [s, d.touched.filter((x) => x.clean.length && x.smoke === s)])
      .filter(([, l]) => l.length);
    const otherClean = d.touched.filter((x) => x.clean.length && !(x.smoke > 0));
    const conds = C.CONDITIONS.filter(([k]) => d.appel[k]);
    return (
      '<section class="rp-page rp-syn">' +
      synthHead('Synthèse des dommages', d, 'document sans prix') +
      synthIds(d, [
        ['Sinistre', sinistre],
        ['Occupant', d.appel.occupant],
        ['Construction', C.constructionText(m.construction)],
        ['Pièces touchées', touchedTxt],
      ]) +
      lead('Ce qui s’est passé', synthBriefHtml(p, d, false)) +
      (removes.length || bySmoke.length || otherClean.length
        ? '<div class="rp-syn-acts">' +
          (removes.length
            ? '<div class="rp-syn-act is-remove"><h3>À déposer (support abîmé)</h3><ul>' +
              removes
                .map((x) =>
                  x.remove
                    .map(
                      (f) =>
                        '<li>' +
                        esc(x.r.name) +
                        ' : ' +
                        RP_FAM_WORD[f] +
                        ' <b>' +
                        (x.sums[f].ru ? 'à confirmer' : rpM2(x.sums[f].r)) +
                        '</b></li>',
                    )
                    .join(''),
                )
                .join('') +
              d.deb
                .map(([n, v]) => '<li>Déblais ' + esc(n) + ' : <b>' + esc(fmt(v)) + ' m³</b></li>')
                .join('') +
              '</ul></div>'
            : '') +
          (bySmoke.length || otherClean.length
            ? '<div class="rp-syn-act is-clean"><h3>À décontaminer</h3><ul>' +
              bySmoke
                .map(
                  ([s, l]) =>
                    '<li>' +
                    esc(rpList(l.map((x) => x.r.name))) +
                    ' : enfumage <b>' +
                    esc(lowerFirst(C.ENFUMAGE[s])) +
                    '</b></li>',
                )
                .join('') +
              (otherClean.length
                ? '<li>' + esc(rpList(otherClean.map((x) => x.r.name))) + '</li>'
                : '') +
              (d.spared.length
                ? '<li class="rp-muted">Sans dégât : ' +
                  esc(rpList(d.spared.map((x) => x.r.name))) +
                  '</li>'
                : '') +
              '</ul></div>'
            : '') +
          '</div>'
        : '') +
      attentionBox(p, rooms, m) +
      (conds.length
        ? '<h3 class="rp-syn-h">Conditions d’intervention</h3><div class="rp-syn-conds">' +
          conds
            .map(
              ([k, label]) => '<div><small>' + esc(label) + '</small>' + esc(d.appel[k]) + '</div>',
            )
            .join('') +
          '</div>'
        : '') +
      '<h3 class="rp-syn-h">Prochaines étapes</h3><ol class="rp-syn-steps">' +
      synthSteps(d)
        .map((t) => '<li>' + esc(t) + '</li>')
        .join('') +
      '</ol>' +
      synthPhotosHtml(d.rows, 2) +
      RP_METHOD +
      '</section>'
    );
  }
  if (audience === 'assure') {
    const todo = synthToDo(d);
    return (
      '<section class="rp-page rp-syn is-assure">' +
      synthHead('Votre visite en résumé', d, '') +
      lead('Ce que nous avons constaté', synthBriefHtml(p, d, true)) +
      (d.touched.length || d.spared.length
        ? '<h3 class="rp-syn-h">Ce qui est prévu, pièce par pièce</h3><table class="rp-syn-rooms"><tbody>' +
          d.touched
            .map(
              (x) =>
                '<tr><th>' + esc(x.r.name) + '</th><td>' + esc(synthRoomSentence(x)) + '</td></tr>',
            )
            .join('') +
          d.spared
            .map(
              (x) =>
                '<tr><th>' + esc(x.r.name) + '</th><td class="rp-muted">Rien à faire.</td></tr>',
            )
            .join('') +
          '</tbody></table>'
        : '') +
      (todo.length
        ? '<div class="rp-syn-you"><h3>✔ À prévoir de votre côté</h3><ul>' +
          todo.map((t) => '<li>' + esc(t) + '</li>').join('') +
          '</ul></div>'
        : '') +
      synthPhotosHtml(d.rows, 3) +
      '<p class="rp-syn-method">Les surfaces mesurées pièce par pièce (en m²) et la photo principale de chaque pièce sont dans les pages suivantes. Ce document ne contient aucun prix : le devis est transmis séparément.</p>' +
      '</section>'
    );
  }
  return (
    '<section class="rp-page rp-syn">' +
    synthHead('Synthèse de la visite', d, 'document sans prix') +
    synthIds(d, [
      ['Sinistre', sinistre],
      ['Occupant', d.appel.occupant],
      ['Construction', C.constructionText(m.construction)],
      ['Pièces touchées', touchedTxt],
    ]) +
    lead('En bref', synthBriefHtml(p, d, false)) +
    synthTable(d, cell) +
    attentionBox(p, rooms, m) +
    synthPhotosHtml(d.rows, 3) +
    RP_METHOD +
    '</section>'
  );
}

// ── Fenêtre « Pour qui ? » : s'ouvre depuis Exporter → Rapport de visite (PDF) ─────────────
function rpForBriefAuto(p) {
  const rooms = reportRooms(p);
  const d = synthData(p, rooms, (x) =>
    x.lines.filter((l) => l.categorie === 'À nettoyer' || l.categorie === 'À déposer'),
  );
  return { d, text: synthBriefText(synthBrief(d, false)) };
}
function openReportFor() {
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
    '</div><h4>En bref (page 1)</h4><textarea id="mw-rp-for-brief" rows="4" maxlength="2000" aria-label="Texte En bref de la page 1">' +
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
      if (next) p.synthese = { bref: next };
      else delete p.synthese;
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

function setupSynthese() {
  rpForDialog.id = 'mw-rp-for-dialog';
  rpForDialog.className = 'delete-dialog rp-for-dialog';
  rpForDialog.setAttribute('aria-labelledby', 'mw-rp-for-title');
  root.append(rpForDialog);
  rpForDialog.addEventListener('click', (e) => {
    if (e.target === rpForDialog) return rpForDialog.close();
    const who = e.target.closest('[data-rp-for-who]')?.dataset.rpForWho,
      act = e.target.closest('[data-rp-for]')?.dataset.rpFor;
    if (who) {
      saveReportForBrief();
      if (rpFor.done.includes(who)) return;
      rpFor.list = rpFor.list.includes(who)
        ? rpFor.list.filter((k) => k !== who)
        : RP_AUDIENCES.map(([k]) => k).filter((k) => k === who || rpFor.list.includes(k));
      renderReportFor();
    } else if (act === 'auto') {
      mutate(
        () => delete ctx().p.synthese,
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
