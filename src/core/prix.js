/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Prix minimum d’un chantier et comparaison des équipes.
// Calculs sans affichage, réunis dans MetreCore par src/core.js ; voir docs/architecture.md.
const MetrePrix = (() => {
  const { appelOf } = MetreMission;
  const { moyensOf, MAX_MOYENS } = MetreCarnet;

  // ── 0.83.0 (AvG 01/01) : prix minimum d'un chantier ─────────────────────────────────────
  // Marge sur le prix de vente (choix d'AvG) : à 60 %, 40 € sur 100 € facturés paient le
  // chantier, donc prix HT = coût ÷ (1 − marge). 100 % est impossible.
  // couts : « Mes coûts », enregistrés avec l'appli. Deux valeurs fixes (technicien à l'heure,
  // heures par jour) et une liste libre de lignes { id, nom, prix, compte } qu'on ajoute, renomme
  // ou supprime. compte : façon de compter (COMPTES) ; « majoration » = % sur la journée.
  // p.prix : marge, lignes utilisées sur ce chantier avec une copie de leur prix, et `n` (null =
  // suit les jours ou les personnes du chantier). `seul` : ligne propre à ce chantier (achat).
  // Un prix absent vaut null, jamais zéro : le prix du chantier reste alors inconnu.
  const COMPTES = [
    ['unite', 'l’unité'],
    ['jour', 'par jour'],
    ['personne', 'par personne et par jour'],
    ['chantier', 'par chantier'],
    ['majoration', '% en plus sur la journée'],
  ];
  const MAX_MARGE = 95;
  const MAX_LIGNES = 60;
  // Lignes de départ, sans prix. Identifiants fixes : les mêmes sur la tablette et sur le PC.
  const LIGNES_DEPART = [
    ['week-end', 'Jour de week-end', 'majoration'],
    ['ferie', 'Jour férié', 'majoration'],
    ['benne-8', 'Benne 8 m³', 'unite'],
    ['benne-15', 'Benne 15 m³', 'unite'],
    ['benne-20', 'Benne 20 m³', 'unite'],
    ['benne-30', 'Benne 30 m³', 'unite'],
    ['camion', 'Camion déchets', 'unite'],
    ['nacelle', 'Nacelle à louer', 'jour'],
    ['groupe', 'Groupe électrogène à louer', 'jour'],
    ['echafaudage', 'Échafaudage', 'chantier'],
  ].map(([id, nom, compte]) => ({ id, nom, prix: null, compte }));
  const numberIn = (v, max) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null;
  // Lecture tolérante : une ligne illisible disparaît, elle ne bloque jamais un dossier.
  function cleanLigne(v) {
    const nom = (typeof v?.nom === 'string' ? v.nom : '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!nom || typeof v.id !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(v.id)) return null;
    return {
      id: v.id,
      nom,
      prix: numberIn(v.prix, 1000000),
      compte: COMPTES.some(([k]) => k === v.compte) ? v.compte : 'unite',
    };
  }
  function cleanLignes(list, more = () => ({})) {
    const out = [];
    for (const v of Array.isArray(list) ? list : []) {
      const l = cleanLigne(v);
      if (l && out.length < MAX_LIGNES && !out.some((x) => x.id === l.id))
        out.push({ ...l, ...more(v) });
    }
    return out;
  }
  function cleanCouts(v) {
    const x = v && typeof v === 'object' ? v : {};
    return {
      heure: numberIn(x.heure, 100000),
      journee: x.journee === undefined ? 7 : numberIn(x.journee, 24),
      lignes: cleanLignes(Array.isArray(x.lignes) ? x.lignes : LIGNES_DEPART),
    };
  }
  function cleanPrix(v) {
    const x = v && typeof v === 'object' ? v : {};
    return {
      marge: Math.round(numberIn(x.marge, MAX_MARGE) ?? 0),
      heure: numberIn(x.heure, 100000),
      journee: numberIn(x.journee, 24),
      lignes: cleanLignes(x.lignes, (l) => ({
        n: numberIn(l.n, 9999) || null,
        ...(l.seul === true ? { seul: true } : {}),
      })),
    };
  }
  const prixOf = (p) => cleanPrix(p?.prix);
  const ligneIn = (couts, id) => couts.lignes.find((l) => l.id === id);
  // Copie des coûts dans le dossier : un prix déjà calculé ne bouge pas quand « Mes coûts »
  // change. `suivre` = « Mettre à jour » : les coûts du moment remplacent la copie.
  function prixFige(prix, couts, suivre = false) {
    const x = cleanPrix(prix),
      keep = (own, now) => (suivre ? (now ?? own) : (own ?? now));
    return {
      ...x,
      heure: keep(x.heure, couts.heure),
      journee: keep(x.journee, couts.journee),
      lignes: x.lignes.map((l) => {
        const now = l.seul ? null : ligneIn(couts, l.id);
        if (!now) return l;
        return suivre ? { ...l, ...now } : { ...l, prix: l.prix ?? now.prix };
      }),
    };
  }
  // Prix de vente en centimes, arrondi à l'euro du dessus : jamais sous la marge demandée.
  const sellCents = (cost, marge) => Math.ceil(cost / (100 - marge)) * 100;
  // Nombre compté d'une ligne : choisi, ou déduit des jours et des personnes du chantier.
  function nombreLigne(l, m) {
    if (l.compte === 'jour') return l.n ?? m.jours;
    if (l.compte === 'personne') return l.n ?? (m.personnes * m.jours || null);
    if (l.compte === 'majoration') return Math.min(l.n ?? 1, m.jours ?? Infinity);
    return l.n ?? 1;
  }
  function prixMinimum(p, couts, suivre = false) {
    const x = prixFige(p?.prix, couts, suivre),
      m = moyensOf(p),
      cents = (n) => Math.round(n * 100),
      manque = [],
      need = (ok, text, ou) => ok || manque.push({ text, ou });
    need(m.personnes, 'personnes', 'moyens');
    need(m.jours, 'jours', 'moyens');
    need(x.heure !== null, 'coût d’un technicien', 'couts');
    need(x.journee, 'heures par jour', 'couts');
    const known = !manque.length,
      day = known ? m.personnes * x.journee * x.heure : null,
      lignes = x.lignes.map((l) => {
        const n = nombreLigne(l, m);
        need(l.prix !== null, 'prix de « ' + l.nom + ' »', l.seul ? 'chantier' : 'couts');
        let total = null;
        if (l.prix !== null && n !== null)
          if (l.compte !== 'majoration') total = cents(n * l.prix);
          else if (known) total = cents((day * n * l.prix) / 100);
        return { ...l, n, total };
      }),
      res = {
        marge: x.marge,
        personnes: m.personnes,
        jours: m.jours,
        heure: x.heure,
        journee: x.journee,
        mainOeuvre: known ? cents(day * m.jours) : null,
        lignes,
        manque,
        cout: null,
        vente: null,
      };
    if (!manque.length) {
      res.cout = lignes.reduce((a, l) => a + l.total, res.mainOeuvre);
      res.vente = sellCents(res.cout, x.marge);
    }
    return res;
  }
  // « Comparer les équipes » (AvG) : le même nombre de journées de technicien, réparti autrement.
  // Jours entiers, ou demi-journées si le chantier en compte déjà. Pour un même nombre de jours,
  // seule la plus petite équipe est gardée : les autres coûtent forcément plus cher.
  function equipes(p, couts) {
    const m = moyensOf(p),
      work = m.personnes * m.jours,
      part = Number.isInteger(m.jours) ? 1 : 0.5,
      out = [];
    if (!work || prixMinimum(p, couts).cout === null) return out;
    for (let n = Math.max(1, m.personnes - 2); n <= m.personnes + 4; n++) {
      const mine = n === m.personnes,
        jours = mine ? m.jours : Math.ceil(work / n / part - 1e-9) * part;
      if (n > MAX_MOYENS.personnes || jours > MAX_MOYENS.jours) continue;
      if (!mine && out.some((e) => e.jours === jours)) continue;
      const x = prixMinimum({ ...p, moyens: { ...m, personnes: n, jours } }, couts);
      out.push({
        personnes: n,
        jours,
        choix: mine,
        enPlus: n * jours - work,
        cout: x.cout,
        vente: x.vente,
        auJour: x.lignes.filter((l) => l.compte === 'jour').map((l) => ({ nom: l.nom, n: l.n })),
      });
    }
    const low = Math.min(...out.map((e) => e.cout)),
      best = out.filter((e) => e.cout === low);
    // À égalité, aucune n'est mise en avant.
    return out.map((e) => ({ ...e, moinsCher: best.length === 1 && e === best[0] }));
  }
  // Lignes notées à la visite (matériel coché, camion à prévoir) mais pas encore comptées.
  const plainText = (t) =>
    t
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  function lignesNotees(p, couts) {
    const used = prixOf(p).lignes,
      words = moyensOf(p).materiel.map(plainText);
    if (appelOf(p).camion === 'À prévoir') words.push('camion');
    return couts.lignes.filter(
      (l) => !used.some((u) => u.id === l.id) && words.some((w) => plainText(l.nom).includes(w)),
    );
  }

  return {
    COMPTES,
    MAX_MARGE,
    cleanCouts,
    cleanPrix,
    prixOf,
    prixFige,
    sellCents,
    prixMinimum,
    equipes,
    lignesNotees,
  };
})();
