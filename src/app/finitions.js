/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Listes de revêtements et de supports proposées selon la surface, phrases communes.

// 0.72.0 (AvG 23/12) : « Assèchement nécessaire », par pièce. En dégât des eaux, la case est en
// haut de l'onglet Humidité ; sinon (eau des pompiers…) dans les constats « Chantier ».
export const ASSECHEMENT = 'Assèchement nécessaire';
// 0.10.4 (AvG) : listes logiques selon la surface (pas de parquet au mur). Toujours en saisie
// libre ; les valeurs déjà saisies restent telles quelles. `supports` / `finishes` ne gardent
// plus que les libellés ajoutés par l'utilisateur (proposés partout, à la fin).
const FINISH_BY = {
    sol: [
      'Carrelage',
      'Parquet',
      'Parquet flottant',
      'Stratifié',
      'Lino',
      'Sol PVC',
      'Moquette',
      'Tomettes',
      'Béton ciré',
      'Résine',
      'Sans revêtement',
      'Non identifié',
    ],
    murs: [
      'Peinture mate',
      'Peinture satinée',
      'Peinture brillante',
      'Papier peint',
      'Toile de verre',
      'Faïence',
      'Lambris',
      'Tissu mural',
      'Enduit décoratif',
      'Crépi',
      'Sans revêtement',
      'Non identifié',
    ],
    plafond: [
      'Peinture mate',
      'Peinture satinée',
      'Papier peint',
      'Toile de verre',
      'Dalles de faux plafond',
      'Lambris',
      'Plâtre',
      'Enduit',
      'Crépi',
      'Dalles polystyrène',
      'Sans revêtement',
      'Non identifié',
    ],
    facade: [
      'Enduit',
      'Crépi',
      'Peinture façade',
      'Bardage',
      'Pierre apparente',
      'Brique apparente',
      'Sans revêtement',
      'Non identifié',
    ],
  },
  SUPPORT_BY = {
    sol: ['Chape ciment', 'Dalle béton', 'Plancher bois', 'Ancien carrelage', 'Non identifié'],
    murs: [
      'BA13',
      'BA13 hydrofuge',
      'Plâtre',
      'Carreau de plâtre',
      'Béton',
      'Brique',
      'Parpaing',
      'Pierre',
      'Bois',
      'Non identifié',
    ],
    plafond: ['BA13', 'Plâtre', 'Hourdis', 'Béton', 'Bois', 'Non identifié'],
    facade: ['Parpaing', 'Brique', 'Béton', 'Pierre', 'Bois', 'Non identifié'],
  },
  OLD_DEFAULTS = new Set([
    'BA13',
    'BA13 hydrofuge',
    'Plâtre',
    'Béton',
    'Brique',
    'Parpaing',
    'Bois',
    'Enduit',
    'Chape ciment',
    'Non identifié',
    'Lino',
    'Sol PVC',
    'Moquette',
    'Papier peint',
    'Toile de verre',
    'Peinture mate',
    'Peinture satinée',
    'Peinture brillante',
    'Carrelage',
    'Faïence',
    'Parquet',
    'Stratifié',
    'Sans revêtement',
  ]),
  builtIn = (by) => new Set(Object.values(by).flat()),
  customOnly = (list, by) =>
    list.filter(
      (x) =>
        typeof x === 'string' &&
        x.length < 121 &&
        x.trim() &&
        !OLD_DEFAULTS.has(x) &&
        !builtIn(by).has(x),
    );
// Famille d'une surface : sol, plafond (et pans), murs, ou façade.
export const surfaceFamily = (key, r) =>
  r?.shape === 'facade'
    ? 'facade'
    : /^floor/.test(key || '')
      ? 'sol'
      : /^ceiling/.test(key || '')
        ? 'plafond'
        : 'murs';

export { FINISH_BY, SUPPORT_BY, builtIn, customOnly };
