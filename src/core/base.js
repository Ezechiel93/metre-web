/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Bases : identifiants, copies, création des pièces / étages / dossiers, lectures de champs.
// Calculs sans affichage, réunis dans MetreCore par src/core.js ; voir docs/architecture.md.
const MetreBase = (() => {
  const uid = () =>
    globalThis.crypto?.randomUUID?.() ||
    'm' + Date.now().toString(36) + Math.random().toString(36).slice(2);
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const zone = (support = 'BA13', finish = 'Peinture mate', treat = true, height = null) => ({
    id: uid(),
    support,
    finish,
    treat,
    height,
  });
  function room(name = 'Nouvelle pièce') {
    return {
      id: uid(),
      name,
      type: 'Salon / séjour',
      shape: 'rect',
      l: 0,
      w: 0,
      h: 0,
      cx: 0,
      cy: 0,
      deduct: true,
      openings: [],
      surfaces: { floor: { zones: [zone('Chape ciment', 'Lino')] }, ceiling: { zones: [zone()] } },
    };
  }
  // Bâtiment et étage sans nom par défaut : AvG les précise s'il le veut (pas de préremplissage).
  function floor(name = '') {
    return { id: uid(), name, rooms: [room('Pièce 1')] };
  }
  function building(name = '') {
    return { id: uid(), name, floors: [floor()] };
  }
  function project(name = 'Mon relevé') {
    return {
      schema: 2,
      id: uid(),
      name,
      buildings: [building()],
      updatedAt: new Date().toISOString(),
    };
  }
  const isLength = (v, min = 0) => Number.isFinite(v) && v >= min && v <= 100000;
  const lowerFirst = (t) => (t ? t[0].toLowerCase() + t.slice(1) : t);
  function roomsIn(item) {
    if (item.buildings) return item.buildings.flatMap(roomsIn);
    if (item.floors) return item.floors.flatMap(roomsIn);
    if (item.rooms) return item.rooms;
    return [item];
  }
  function sumKnown(values) {
    return values.some((v) => v === null) ? null : values.reduce((s, v) => s + (v || 0), 0);
  }
  function duplicate(item) {
    const c = copy(item);
    function renew(x) {
      if (x && typeof x === 'object') {
        if (x.id) x.id = uid();
        Object.values(x).forEach(renew);
      }
    }
    renew(c);
    // Une pièce copiée n'a pas encore de place sur le plan d'ensemble (sinon superposée).
    if (c.shape) delete c.plan;
    if (c.name) c.name += ' · copie';
    return c;
  }
  const optionalSize = (v) => {
    if (v === null || v === undefined) return null;
    if (!isLength(v)) throw Error('Dimension invalide.');
    return v;
  };
  const MAX_NOTE = 4000;
  function noteText(v) {
    if (typeof v !== 'string' || v.length > MAX_NOTE) throw Error('Note invalide.');
    return v;
  }
  function shortText(v, max = 200) {
    if (v === undefined || v === null) return '';
    if (typeof v !== 'string' || v.length > max) throw Error('Champ de mission invalide.');
    return v;
  }
  const MAX_MEASURE = 100000;

  return {
    uid,
    copy,
    zone,
    room,
    floor,
    building,
    project,
    isLength,
    lowerFirst,
    roomsIn,
    sumKnown,
    duplicate,
    optionalSize,
    noteText,
    shortText,
    MAX_MEASURE,
  };
})();
