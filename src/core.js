/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Moteur de Métré : réunit les calculs de src/core/*.js (chargés avant, dans l’ordre de index.html).
// Le reste de l’appli ne passe que par MetreCore.
const MetreCore = {
  ...MetreBase,
  ...MetreGeometrie,
  ...MetreMission,
  ...MetreEscalier,
  ...MetreOuvertures,
  ...MetreSurfaces,
  ...MetreCarnet,
  ...MetrePlanEnsemble,
  ...MetrePrix,
  ...MetreReleve,
  ...MetreExports,
  ...MetreControles,
};
