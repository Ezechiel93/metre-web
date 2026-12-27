/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
/* UX policy only. All geometry, deductions and quantities come from MetreCore. */
const MetreUX = (() => {
  const policy = 'neutral-v2';
  function neutralize(item, core) {
    for (const room of core.roomsIn(item)) {
      room.type = '';
      for (const surface of Object.values(room.surfaces)) neutralizeSurface(surface);
    }
    return item;
  }
  function neutralizeSurface(surface) {
    for (const zone of surface.zones) {
      zone.support = '';
      zone.finish = '';
      zone.treat = false;
    }
  }
  function project(core, name) {
    const result = core.project(name);
    result.uxDefaults = policy;
    return neutralize(result, core);
  }
  function ensureSurfaces(core, room, neutral) {
    const existing = new Set(Object.keys(room.surfaces));
    core.ensureSurfaces(room);
    if (neutral)
      for (const [key, surface] of Object.entries(room.surfaces)) {
        if (!existing.has(key)) neutralizeSurface(surface);
      }
  }
  function parseDraft(core, input) {
    const raw = typeof input === 'string' ? JSON.parse(input) : input;
    const result = core.parseDraft(raw);
    if (raw?.uxDefaults === policy) {
      result.project.uxDefaults = policy;
      const sources = core.roomsIn(raw);
      core.roomsIn(result.project).forEach((room, index) => {
        for (const [key, surface] of Object.entries(room.surfaces)) {
          if (!sources[index]?.surfaces?.[key]) neutralizeSurface(surface);
        }
      });
    }
    return result;
  }
  function quantities(core, item) {
    const families = ['sol', 'plafond', 'murs'].map((key) => ({
      key,
      gross: 0,
      net: 0,
      treated: 0,
      applicable: false,
    }));
    let valid = true,
      estimated = false,
      ceilingEstimated = false,
      missingMaterials = 0,
      selectedZones = 0;
    const add = (a, b) => (a === null || b === null || !Number.isFinite(b) ? null : a + b);
    for (const room of core.roomsIn(item)) {
      const m = core.measure(room);
      estimated ||= !!m.estimated;
      ceilingEstimated ||= !!m.ceilingEstimated;
      if (m.error) {
        valid = false;
        for (const f of families)
          if (room.shape !== 'facade' || f.key === 'murs') {
            f.applicable = true;
            f.gross = f.net = f.treated = null;
          }
        continue;
      }
      valid &&= m.valid;
      for (const row of m.rows) {
        const f = families[row.wall ? 2 : /^floor/.test(row.key) ? 0 : 1];
        f.applicable = true;
        f.gross = add(f.gross, row.gross);
        f.net = add(f.net, m.valid ? row.net : null);
        f.treated = add(f.treated, m.valid ? row.treated : null);
        for (const z of row.zones)
          if (z.treat) {
            selectedZones++;
            if (!z.finish.trim()) missingMaterials++;
          }
      }
    }
    return { families, valid, estimated, ceilingEstimated, missingMaterials, selectedZones };
  }
  function cleanDrafts(input) {
    const result = {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) return result;
    for (const [id, draft] of Object.entries(input)) {
      if (!/^[a-zA-Z0-9-]{1,100}$/.test(id) || !draft || typeof draft !== 'object') continue;
      const d = {};
      for (const key of ['type', 'wall', 'width', 'height', 'bottom', 'qty', 'offset', 'editing']) {
        if (typeof draft[key] === 'string' && draft[key].length <= 120) d[key] = draft[key];
      }
      if (['Porte', 'Fenêtre', 'Porte-fenêtre', 'Autre ouverture'].includes(d.type)) result[id] = d;
    }
    return result;
  }
  return {
    policy,
    project,
    neutralize,
    neutralizeSurface,
    ensureSurfaces,
    parseDraft,
    quantities,
    cleanDrafts,
  };
})();
if (typeof module !== 'undefined') module.exports = MetreUX;
