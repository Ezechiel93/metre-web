/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Surfaces d’une pièce (measure), totaux et bandes de revêtement.
// Calculs sans affichage, réunis dans MetreCore par src/core.js ; voir docs/architecture.md.
const MetreSurfaces = (() => {
  const { uid, zone, roomsIn, lowerFirst, sumKnown } = MetreBase;
  const { wallKey, geometry, wallBandArea } = MetreGeometrie;
  const { missionOf } = MetreMission;
  const { stairMeasure, counted } = MetreEscalier;
  const {
    roofOf,
    panelArea,
    wallProfile,
    applyRoof,
    ceilingKeys,
    panelLabel,
    ceilingPanels,
    panelNet,
    ceilingIssues,
    openingFits,
    openingFitIssue,
    profileIssues,
  } = MetreOuvertures;

  // Rappel non bloquant quand le plafond et les murs ne vont pas ensemble ('' = rien à dire).
  function ceilingWarning(r, m = measure(r)) {
    if (m.error || ['facade', 'stair'].includes(r.shape) || roofOf(r)) return '';
    if (!r.ceiling?.enabled)
      return m.ceilingArea === null && m.area !== null
        ? 'plafond à mesurer (murs de hauteurs différentes)'
        : '';
    if (m.ceilingArea === null) return '';
    const whole = r.ceiling.panels.reduce((a, p) => a + panelArea(p), 0);
    if (m.area !== null && whole < m.area * 0.98) return 'plafond plus petit que le sol';
    return r.shape !== 'circle' &&
      r.ceiling.panels.some((p) => p.kind === 'sloped') &&
      m.lengths.every((_, i) => {
        const p = wallProfile(r, wallKey(i));
        return !p.sloped && Math.abs(p.start - r.h) < 1e-8;
      })
      ? 'murs comptés à pleine hauteur malgré la pente'
      : '';
  }
  function ensureSurfaces(r) {
    if (r.shape === 'stair') {
      stairMeasure(r);
      return;
    }
    const g = geometry(r);
    if (g.error) return;
    applyRoof(r);
    [
      ...(r.shape === 'facade' ? [] : ['floor', ...ceilingKeys(r)]),
      ...g.lengths.map((_, i) => wallKey(i)),
    ].forEach((k) => {
      // Nouveau rampant : même revêtement et même action que le plafond déjà réglé.
      if (!r.surfaces[k])
        r.surfaces[k] =
          roofOf(r) && k.startsWith('ceiling') && r.surfaces.ceiling
            ? { zones: r.surfaces.ceiling.zones.map((z) => ({ ...z, id: uid() })) }
            : { zones: [zone()] };
    });
  }
  // ── 0.81.0 (AvG 28/12) : BPU IMH, décontamination comptée « vide pour plein » ──────────────
  // Les ouvertures ne sont pas retirées des surfaces à décontaminer ; elles le restent des
  // surfaces à déposer. `r.vpp` est déduit du BPU de la mission (applyBpu), jamais saisi.
  const bpuVpp = (p) => /\bimh\b/i.test(missionOf(p).bpu);
  function applyBpu(p) {
    const on = bpuVpp(p);
    for (const r of roomsIn(p)) {
      if (on) r.vpp = true;
      else delete r.vpp;
    }
    return p;
  }
  function measure(r) {
    if (r.shape === 'stair') return stairMeasure(r);
    const g = geometry(r);
    if (g.error) return { error: g.error, rows: [] };
    const heightIssues = profileIssues(r);
    if (heightIssues.length) return { error: heightIssues[0].message, rows: [] };
    ensureSurfaces(r);
    const issues = ceilingIssues(r).map((i) => i.message);
    const panels = ceilingPanels(r);
    const ceilingArea =
      r.shape !== 'facade' && r.ceiling?.enabled
        ? panels.length
          ? sumKnown(panels.map((p) => panelNet(r, p)))
          : null
        : r.shape !== 'facade' &&
            g.lengths.some((_, i) => {
              const p = wallProfile(r, wallKey(i));
              return p.sloped || Math.abs(p.start - r.h) > 1e-8;
            })
          ? null
          : g.area;
    const keys = [
      ...(r.shape === 'facade' ? [] : ['floor', ...ceilingKeys(r)]),
      ...g.lengths.map((_, i) => wallKey(i)),
    ];
    const known = new Set(keys);
    for (const o of r.openings) {
      if (!known.has(o.wall)) issues.push('Ouverture sur un mur absent du plan.');
      const i = o.wall.charCodeAt(4) - 65;
      if (known.has(o.wall) && !openingFits(r, o, g.lengths[i]))
        issues.push(
          (o.type || 'Ouverture') +
            ' sur le mur ' +
            o.wall.slice(4) +
            ' : ' +
            lowerFirst(openingFitIssue(r, o, g.lengths[i])),
        );
    }
    const rows = keys.map((k) => {
      const wall = k.startsWith('wall'),
        i = wall ? k.charCodeAt(4) - 65 : -1;
      const panel = panels.find((p) => p.key === k);
      const surface = r.surfaces[k],
        length = wall ? g.lengths[i] : null;
      const profile = wall ? wallProfile(r, k) : null,
        horizontalArea = panel ? panelArea(panel) : k === 'ceiling' ? ceilingArea : g.area;
      const total = wall ? wallBandArea(length, profile, 0, profile.max) : horizontalArea;
      let bottom = 0;
      const zones = surface.zones.map((z, zi) => {
        const height = wall
          ? zi === surface.zones.length - 1
            ? profile.max - bottom
            : z.height
          : null;
        const gross = wall
          ? wallBandArea(length, profile, bottom, bottom + height)
          : horizontalArea;
        let deduction = 0;
        if (wall && r.deduct) {
          deduction = r.openings
            .filter((o) => o.wall === k)
            .reduce(
              (sum, o) =>
                sum +
                Math.max(
                  0,
                  Math.min(bottom + height, o.bottom + o.height) - Math.max(bottom, o.bottom),
                ) *
                  o.width *
                  o.qty,
              0,
            );
        }
        if (panel && gross !== null) deduction = gross - panelNet(r, panel);
        const pending = !wall && horizontalArea === null;
        // `clear` = surface sans les ouvertures (contrôles, dépose, « Murs nets ») ; `net` =
        // surface retenue pour les travaux (identique, sauf décontamination sous BPU IMH).
        const clear = pending ? null : gross - deduction,
          kept = pending ? deduction : counted(r, z, deduction),
          net = pending ? null : gross - kept,
          zero = (v) => (pending ? null : Math.abs(v) < 1e-8 ? 0 : v);
        // Mur bas à 0 : le toit touche le sol, ce mur n'existe pas (0 m²).
        const heightOk =
          !wall ||
          (Number.isFinite(height) &&
            (height > 0 || (profile.max === 0 && surface.zones.length === 1)));
        const valid = pending || (heightOk && clear >= -1e-8);
        // Cause précise, dite simplement (retour AvG : « Répartition ou déduction incompatible »
        // ne disait pas quoi corriger).
        const several = surface.zones.length > 1,
          nth = 'le revêtement n° ' + (zi + 1),
          m2 = (v) => (Math.round(v * 100) / 100).toLocaleString('fr-FR');
        const problem = valid
          ? ''
          : !heightOk
            ? zi < surface.zones.length - 1
              ? nth + ' (en partant du bas) n’a pas de hauteur'
              : 'les revêtements du dessous font déjà ' +
                m2(bottom) +
                ' m, plus que la hauteur du mur (' +
                m2(profile.max) +
                ' m)'
            : 'les ouvertures (' +
              m2(deduction) +
              ' m²) dépassent la surface ' +
              (several ? 'de ' + nth + ' (' : wall ? 'du mur (' : 'du rampant (') +
              m2(gross) +
              ' m²)';
        const result = {
          ...z,
          height,
          bottom,
          gross,
          deduction: kept,
          net: zero(net),
          clear: zero(clear),
          valid,
          problem,
          heightProblem: !heightOk,
        };
        if (wall) bottom += height;
        return result;
      });
      const bad = zones.find((z) => !z.valid);
      if (bad)
        issues.push(
          (wall ? 'Mur ' + k.slice(4) : panel ? panelLabel(r, k) : k) +
            ' : ' +
            (bad.problem || 'hauteurs des revêtements ou ouvertures à vérifier') +
            (bad.heightProblem
              ? '. Corrigez les hauteurs dans l’onglet Surfaces.'
              : '. Vérifiez la taille des ouvertures ou les hauteurs des revêtements.'),
        );
      return {
        key: k,
        label: panel
          ? panelLabel(r, k)
          : k === 'floor'
            ? g.estimated
              ? 'Sol (estimé)'
              : 'Sol'
            : k === 'ceiling'
              ? g.estimated
                ? 'Plafond (estimé)'
                : 'Plafond'
              : r.shape === 'circle'
                ? 'Paroi courbe A'
                : 'Mur ' + k.slice(4),
        wall,
        length,
        profile,
        panel,
        gross: total,
        deduction: zones.reduce((s, z) => s + z.deduction, 0),
        net: sumKnown(zones.map((z) => z.net)),
        clear: sumKnown(zones.map((z) => z.clear)),
        treated: sumKnown(zones.map((z) => (z.treat ? z.net : 0))),
        zones,
      };
    });
    const valid = issues.length === 0;
    return {
      ...g,
      ceilingArea,
      ceilingEstimated: !!g.estimated && !r.ceiling?.enabled,
      rows,
      issues: [...new Set(issues)],
      valid,
      wallGross: rows.filter((s) => s.wall).reduce((s, x) => s + x.gross, 0),
      wallNet: rows.filter((s) => s.wall).reduce((s, x) => s + x.clear, 0),
      treated: sumKnown(rows.map((x) => x.treated)),
    };
  }
  function totals(item) {
    const all = roomsIn(item).map(measure);
    const valid = all.every((m) => !m.error && m.valid);
    return {
      valid,
      estimated: all.some((m) => m.estimated),
      ceilingEstimated: all.some((m) => m.ceilingEstimated),
      count: all.length,
      sol: sumKnown(all.map((m) => m.area)),
      plafond: sumKnown(all.map((m) => m.ceilingArea)),
      murs: all.reduce((s, m) => s + (m.wallNet || 0), 0),
      traite: sumKnown(all.map((m) => m.treated)),
    };
  }
  function addBand(r, key) {
    if (!key.startsWith('wall')) throw Error('La répartition en hauteur concerne les murs.');
    ensureSurfaces(r);
    const surf = r.surfaces[key];
    if (surf.zones.length >= 30) throw Error('Ce mur contient déjà 30 zones.');
    const used = surf.zones.slice(0, -1).reduce((s, z) => s + z.height, 0);
    const remaining = wallProfile(r, key).max - used;
    if (remaining <= 0.02) throw Error('Hauteur restante insuffisante.');
    const last = surf.zones.at(-1);
    last.height = 0;
    surf.zones.push(zone(last.support, last.finish, last.treat));
  }
  function removeBand(r, key, index) {
    const zones = r.surfaces[key].zones;
    if (zones.length < 2) return;
    zones.splice(index, 1);
    zones.at(-1).height = null;
  }

  return { ceilingWarning, ensureSurfaces, bpuVpp, applyBpu, measure, totals, addBand, removeBand };
})();
