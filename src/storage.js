/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
/* Persistence only: calculations and schema 2 projects stay in MetreCore. */
const MetreStorage = (() => {
  const key = 'metre-workbench-v2';
  function create(storage, parseDraft) {
    let previous = null,
      damaged = null,
      blocked = false;
    function decode(raw) {
      const saved = JSON.parse(raw);
      if (!saved || !Array.isArray(saved.projects)) throw Error('Sauvegarde illisible.');
      let repaired = 0;
      // Import intentionally renews IDs; local reopening must keep parent references
      // used by the persistent undo record. Restore only validated local identifiers.
      function keepLocalIds(parsed, source) {
        if (!parsed || typeof parsed !== 'object' || !source) return;
        if (
          Object.prototype.hasOwnProperty.call(parsed, 'id') &&
          typeof source.id === 'string' &&
          /^[a-zA-Z0-9-]{1,100}$/.test(source.id)
        ) {
          parsed.id = source.id;
        }
        for (const key of Object.keys(parsed)) keepLocalIds(parsed[key], source[key]);
      }
      const projects = saved.projects.map((value) => {
        const result = parseDraft(value);
        repaired += result.repaired;
        keepLocalIds(result.project, value);
        if (typeof value.updatedAt === 'string') result.project.updatedAt = value.updatedAt;
        return result.project;
      });
      const undo = saved.lastDeleted;
      if (
        undo != null &&
        (!['project', 'building', 'floor', 'room', 'angle', 'ceilingPan', 'stairLevel'].includes(
          undo.kind,
        ) ||
          !undo.ids ||
          !undo.item ||
          typeof undo.item.name !== 'string')
      )
        throw Error('Annulation illisible.');
      return {
        ...saved,
        projects,
        repaired,
        lastDeleted: undo || null,
        activeIndex: Number.isInteger(saved.activeIndex)
          ? Math.max(0, Math.min(projects.length - 1, saved.activeIndex))
          : 0,
      };
    }
    function load() {
      try {
        const raw = storage.getItem(key);
        if (raw !== null) {
          try {
            const value = decode(raw);
            previous = raw;
            return { value };
          } catch {
            damaged = raw;
          }
        }
        const backup = storage.getItem(key + '-backup');
        if (backup !== null) {
          const value = decode(backup);
          previous = backup;
          return { value, recovered: true };
        }
        if (raw !== null) throw Error('Sauvegarde illisible sans copie récupérable.');
        return {};
      } catch (error) {
        blocked = true;
        return { error };
      }
    }
    function save(value) {
      if (blocked)
        throw Error(
          'Sauvegarde protégée : les données locales illisibles ou inaccessibles n’ont pas été écrasées.',
        );
      // savedAt départage la copie fichier et la copie navigateur au chargement (0.11.0).
      const raw = JSON.stringify({ ...value, savedAt: Date.now() });
      // Preserve corrupt bytes before replacing them. A failed write aborts the commit.
      if (damaged !== null) {
        storage.setItem(key + '-recovery-' + Date.now(), damaged);
        damaged = null;
      }
      if (previous !== null) storage.setItem(key + '-backup', previous);
      // localStorage.setItem is atomic for a single key; primary is the commit point.
      storage.setItem(key, raw);
      previous = raw;
    }
    return { load, save };
  }
  return { create };
})();
if (typeof module !== 'undefined') module.exports = MetreStorage;
