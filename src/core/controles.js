/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Contrôles d’une étape : ce qui manque avant de continuer.
// Calculs sans affichage, réunis dans MetreCore par src/core.js ; voir docs/architecture.md.
const MetreControles = (() => {
  const { lowerFirst, MAX_MEASURE } = MetreBase;
  const { quadMode, geometry } = MetreGeometrie;
  const { roofOf, ceilingIssues, openingFits, openingFitIssue, profileIssues } = MetreOuvertures;
  const { measure } = MetreSurfaces;

  function stepIssues(r, step) {
    // Cage d'escalier : aucune mesure obligatoire (règle AvG) ; seul le revêtement est rappelé.
    if (r.shape === 'stair' && step !== 'surfaces') return [];
    const issues = step === 'geometry' ? [...profileIssues(r), ...ceilingIssues(r)] : [];
    const add = (message, field, extra = {}) => issues.push({ step, message, field, ...extra });
    if (step === 'geometry' && r.shape === 'free') {
      const g = geometry(r);
      if (g.error) add(g.error, '#mw-free-canvas');
      return issues;
    }
    if (step === 'geometry' && quadMode(r)) {
      for (let i = 0; i < 4; i++) {
        const v = r.quadWalls?.[i];
        if (!Number.isFinite(v) || v <= 0 || v > MAX_MEASURE)
          add(
            'Mur ' + String.fromCharCode(65 + i) + ' : renseignez une longueur positive.',
            '#mw-quad-' + i,
          );
      }
      if (!Number.isFinite(r.h) || r.h <= 0 || r.h > MAX_MEASURE)
        add('Hauteur des murs : renseignez une mesure positive.', '#mw-h');
      return issues;
    }
    if (step === 'geometry' && r.shape === 'l' && Array.isArray(r.lWalls)) {
      r.lWalls.forEach((v, i) => {
        if (!Number.isFinite(v) || v <= 0 || v > MAX_MEASURE)
          add(
            'Mur ' + String.fromCharCode(65 + i) + ' : renseignez une longueur positive.',
            '#mw-wall-' + i,
          );
      });
      if (!Number.isFinite(r.h) || r.h <= 0 || r.h > MAX_MEASURE)
        add('Hauteur des murs : renseignez une mesure positive.', '#mw-h');
      if (!issues.length && geometry(r).error) add(geometry(r).error, '#mw-wall-0');
      return issues;
    }
    if (step === 'geometry') {
      const fields = [
        ['l', r.shape === 'circle' ? 'Diamètre' : r.shape === 'square' ? 'Côté' : 'Longueur'],
        ['h', roofOf(r) ? 'Hauteur au plus haut' : 'Hauteur des murs'],
      ];
      if (!['circle', 'square', 'facade'].includes(r.shape)) fields.splice(1, 0, ['w', 'Largeur']);
      if (r.shape === 'l')
        fields.push(['cx', 'Largeur du retrait'], ['cy', 'Profondeur du retrait']);
      for (const [key, label] of fields) {
        if (!Number.isFinite(r[key]) || r[key] <= 0 || r[key] > MAX_MEASURE)
          add(
            label + ' : renseignez une mesure positive (maximum 100 000 m).',
            key === 'h' && roofOf(r) ? '#mw-roof-top' : '#mw-' + key,
          );
      }
      if (!issues.length && geometry(r).error)
        add(geometry(r).error, r.shape === 'l' ? '#mw-cx' : '#mw-l');
    }
    if (step === 'openings') {
      const g = geometry(r);
      if (g.error) return issues;
      for (const o of r.openings) {
        const length = g.lengths[o.wall.charCodeAt(4) - 65];
        if (
          !length ||
          ![o.width, o.height, o.bottom, o.qty].every(Number.isFinite) ||
          o.width <= 0 ||
          o.height <= 0 ||
          o.bottom < 0 ||
          !Number.isInteger(o.qty) ||
          o.qty <= 0 ||
          !openingFits(r, o, length)
        )
          add(
            o.type +
              ' sur le mur ' +
              o.wall.slice(4) +
              ' : ' +
              (lowerFirst(openingFitIssue(r, o, length)) ||
                'vérifiez les dimensions, la quantité et la hauteur depuis le sol.'),
            null,
          );
      }
    }
    if (step === 'surfaces') {
      const m = measure(r);
      if (m.error) {
        add(m.error, null);
        return issues;
      }
      for (const s of m.rows)
        for (const [index, z] of s.zones.entries()) {
          const label = s.label + (s.zones.length > 1 ? ' · zone ' + (index + 1) : '');
          if (!z.valid)
            add(
              s.label + ' : ' + (z.problem || 'vérifiez les hauteurs et les ouvertures') + '.',
              null,
              {
                surface: s.key,
                index,
                zoneField: 'height',
              },
            );
          // Règle AvG (0.10.3) : le revêtement compte pour le devis, le support est secondaire
          // (utile surtout sur les murs, ex. BA13) et ne bloque jamais.
          if (z.treat && !String(z.finish || '').trim())
            add(label + ' : renseignez le revêtement (ou choisissez « Non identifié »).', null, {
              surface: s.key,
              index,
              zoneField: 'finish',
            });
        }
      if (!issues.length && !m.valid) add(m.issues.join(' '), null);
    }
    return issues;
  }

  return { stepIssues };
})();
