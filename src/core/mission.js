/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Mission et appel client : listes de choix, conditions, TVA, repérages, lecture des champs.
// Calculs sans affichage, réunis dans MetreCore par src/core.js ; voir docs/architecture.md.
const MetreMission = (() => {
  const { shortText, noteText } = MetreBase;

  // Export structuré : une ligne par quantité (mesures calculées, quantités saisies, notes).
  // Parcours mission : réception de la mission puis appel client, avant la visite.
  const ORIGINES = [
    'Responsable',
    'Repartim',
    'IMH',
    'Sinapps',
    'Expert',
    'Expert d’assuré',
    'Bailleur',
    'Autre',
  ];
  const SINISTRES = ['Suies / incendie', 'Dégât des eaux', 'Plomb', 'Amiante'];
  const OCCUPANTS = ['Propriétaire', 'Locataire', 'Syndic'];
  const OUI_NON = ['Oui', 'Non', 'À vérifier'];
  // 0.23.0 (AvG) : dégât des eaux → origine de la fuite, recherche de fuite, cause réparée,
  // humidimètre. Champs texte facultatifs, affichés seulement si le sinistre est DDE.
  const MISSION_TEXT = [
    'ref',
    'origine',
    'bpu',
    'client',
    'telephone',
    'adresse',
    'recueLe',
    'fuiteOrigine',
    'fuiteRecherche',
    'fuiteReparee',
    'humidimetre',
    'construction',
  ];
  const FUITE_ORIGINES = [
    'Colonne',
    'Canalisation',
    'Joint / sanitaire',
    'Voisin du dessus',
    'Toiture',
    'Infiltration',
    'Inconnue',
  ];
  const FUITE_RECHERCHE = ['Faite', 'À faire', 'Je ne sais pas'];
  // 0.26.0 (AvG) : suspicion plomb ou amiante, sur n'importe quel dossier (DDE, incendie…).
  // Posée sur une surface ou sur toute la pièce, avec la suite à donner. Les prélèvements sont
  // faits par un labo mandaté : on note la demande, puis le résultat quand il arrive.
  const CONSTRUCTION = ['Avant 1949', '1949 à 1997', 'Après juillet 1997', 'Je ne sais pas'];
  // 0.55.0 (AvG 20/12) : dans les rapports, « Je ne sais pas » ou vide = « Non renseignée ».
  const constructionText = (v) => (!v || v === 'Je ne sais pas' ? 'Non renseignée' : v);
  // 0.37.0 (AvG, lot D) : logement d'habitation, achevé depuis plus de 2 ans (Oui / Non /
  // À vérifier). Simple indication de TVA, jamais obligatoire, aucun prix ni calcul.
  const APPEL_TEXT = [
    'occupant',
    'embellissements',
    'degats',
    'rdv',
    'habitation',
    'plus2ans', // plus demandé depuis la 0.79.1, gardé pour relire les anciens dossiers
    // 0.47.0 (audit du PDF) : conditions d'intervention, facultatives.
    'eau',
    'electricite',
    'acces',
    'stationnement',
    'benne',
    // 0.72.0 (AvG 23/12) : camion déchets (une autre prestation que la benne) et mesures
    // conservatoires demandées (plusieurs choix, gardés en texte : « Bâchage, Étaiement »).
    'camion',
    'conservatoires',
    // 0.78.0 (AvG 27/12) : manutention, demandée en fin de visite.
    'manutention',
    // 0.81.0 (AvG 28/12) : « Pas nécessaire » ou « À vérifier » ; les pièces à assécher, elles,
    // portent le constat « Assèchement nécessaire » dans leurs notes.
    'assechement',
  ];
  // Conditions d'intervention : [champ, libellé, choix]. Rien d'obligatoire ; ce qui reste
  // vide est rappelé en fin de visite.
  const CONDITIONS = [
    ['eau', 'Eau', ['Disponible', 'Coupée', 'À confirmer']],
    ['electricite', 'Électricité', ['Disponible', 'Coupée', 'À confirmer']],
    ['acces', 'Accès', ['Facile', 'Étage sans ascenseur', 'Difficile']],
    ['stationnement', 'Stationnement', ['Facile', 'Difficile', 'Impossible']],
    ['benne', 'Benne', ['Possible', 'Impossible', 'À confirmer']],
    ['camion', 'Camion déchets', ['À prévoir', 'Pas nécessaire', 'À confirmer']],
  ];
  const CONSERVATOIRES = [
    'Bâchage',
    'Étaiement',
    'Pompage de l’eau',
    'Mise en sécurité',
    'Fermeture provisoire',
    'Aucune',
    'À vérifier', // 0.78.0 : on ne sait pas encore, redemandé en fin de visite et au Bureau
  ];
  // Réponse d'une pièce ; « Oui » est le constat « Assèchement nécessaire » dans ses notes.
  const ASSECHEMENT_PIECE = ['Non', 'À vérifier'];
  const ASSECHEMENT_AUCUN = ['Pas nécessaire', 'À vérifier'];
  const MANUTENTION = ['À prévoir', 'Pas nécessaire', 'À vérifier'];
  const conservatoiresOf = (a) => {
    const saved = String(a?.conservatoires || '').split(', ');
    return CONSERVATOIRES.filter((x) => saved.includes(x));
  };
  const CONSERVATOIRES_SEULS = ['Aucune', 'À vérifier'];
  // Vraies mesures seulement, sans « Aucune » ni « À vérifier ».
  const conservatoiresPrevues = (a) =>
    conservatoiresOf(a).filter((x) => !CONSERVATOIRES_SEULS.includes(x));
  // « Aucune » ou « À vérifier » et une vraie mesure s'excluent ; retoucher un choix l'enlève.
  function toggleConservatoire(a, value) {
    const list = conservatoiresOf(a);
    if (list.includes(value)) return list.filter((x) => x !== value).join(', ');
    if (CONSERVATOIRES_SEULS.includes(value)) return value;
    return CONSERVATOIRES.filter(
      (x) => !CONSERVATOIRES_SEULS.includes(x) && (x === value || list.includes(x)),
    ).join(', ');
  }
  const conditionsMissing = (a) =>
    CONDITIONS.filter(([k]) => !a[k] || a[k] === 'À confirmer').map(([, label]) => label);
  function tvaHint(a) {
    if (a.habitation === 'Non') return 'TVA 20 %';
    return a.habitation === 'Oui' ? 'TVA à confirmer (10 ou 20 %)' : '';
  }
  // Pourquoi c'est à confirmer (BOFiP TVA-LIQ-30-20-90-30, § 220 à 310) : une phrase. 0.79.1 :
  // l'âge du logement (2 ans) n'est plus demandé, il ne compte pas pour l'urgence après sinistre.
  const tvaReason = (a) =>
    a.habitation === 'Oui'
      ? 'Décontamination seule : plutôt 20 %. Avec des travaux, ou en urgence après sinistre : 10 % possible.'
      : '';
  // 0.79.0 : repérage avant travaux à demander, pour les pièces à traiter ({ name, suspicions }).
  // Une pièce est couverte si un rapport ou un résultat y est noté pour « Toute la pièce » :
  // un résultat sur une seule surface, ou dans une autre pièce, ne suffit pas.
  // Amiante : bâtiment d'avant juillet 1997 ou d'âge inconnu. Plomb : avant 1949. '' = rien à dire.
  function pollutionAlert(polluant, construction, rooms) {
    const unknown = constructionText(construction) === 'Non renseignée';
    if (
      polluant === 'Amiante' ? construction === 'Après juillet 1997' : construction !== 'Avant 1949'
    )
      return '';
    const received = (r) =>
        (r.suspicions || []).filter(
          (x) => x.polluant === polluant && (x.resultat || x.suite === 'Rapport déjà reçu'),
        ),
      open = rooms.filter((r) => !received(r).some((x) => x.ou === 'piece'));
    if (!open.length) return '';
    return (
      (unknown
        ? 'Date de construction inconnue'
        : 'Construction ' + construction[0].toLowerCase() + construction.slice(1)) +
      (rooms.some((r) => received(r).length)
        ? ' : vérifier que le rapport reçu couvre aussi ' + open.map((r) => r.name).join(', ') + '.'
        : ' : repérage ' +
          polluant.toLowerCase() +
          ' avant travaux à demander si aucun n’est fourni.')
    );
  }
  const tvaMissing = (a) => a.habitation !== 'Oui' && a.habitation !== 'Non';
  function missionOf(p) {
    const v = p?.mission && typeof p.mission === 'object' ? p.mission : {};
    const r = {};
    for (const k of MISSION_TEXT) r[k] = typeof v[k] === 'string' ? v[k] : '';
    r.sinistres = Array.isArray(v.sinistres)
      ? v.sinistres.filter((x) => SINISTRES.includes(x))
      : [];
    return r;
  }
  function appelOf(p) {
    const v = p?.appel && typeof p.appel === 'object' ? p.appel : {};
    const r = {};
    for (const k of APPEL_TEXT) r[k] = typeof v[k] === 'string' ? v[k] : '';
    r.notes = typeof v.notes === 'string' ? v.notes : '';
    return r;
  }
  function parseMission(v) {
    if (v === undefined) return undefined;
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('Mission invalide.');
    const r = {};
    for (const k of MISSION_TEXT) r[k] = shortText(v[k]);
    if (v.sinistres !== undefined && !Array.isArray(v.sinistres)) throw Error('Sinistre invalide.');
    r.sinistres = [...new Set((v.sinistres || []).filter((x) => SINISTRES.includes(x)))];
    return r;
  }
  function parseAppel(v) {
    if (v === undefined) return undefined;
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('Appel client invalide.');
    const r = {};
    for (const k of APPEL_TEXT) r[k] = shortText(v[k]);
    r.notes = noteText(v.notes ?? '');
    return r;
  }
  // Colonnes ajoutées en fin de tableau : les colonnes existantes ne bougent pas.
  const MISSION_COLUMNS = [
    ['dossier', 'N° de mission'],
    ['origine', 'Origine'],
    ['bpu', 'BPU'],
    ['sinistre', 'Sinistre'],
    ['client', 'Client'],
    ['adresseChantier', 'Adresse du sinistre'],
    ['occupant', 'Occupant'],
  ];
  function missionCells(p) {
    const m = missionOf(p),
      a = appelOf(p);
    return {
      dossier: m.ref,
      origine: m.origine,
      bpu: m.bpu,
      sinistre: m.sinistres.join(', '),
      client: m.client,
      adresseChantier: m.adresse,
      occupant: a.occupant,
    };
  }

  return {
    ORIGINES,
    SINISTRES,
    OCCUPANTS,
    OUI_NON,
    FUITE_ORIGINES,
    FUITE_RECHERCHE,
    CONSTRUCTION,
    constructionText,
    CONDITIONS,
    CONSERVATOIRES,
    ASSECHEMENT_PIECE,
    ASSECHEMENT_AUCUN,
    MANUTENTION,
    conservatoiresOf,
    conservatoiresPrevues,
    toggleConservatoire,
    conditionsMissing,
    tvaHint,
    tvaReason,
    pollutionAlert,
    tvaMissing,
    missionOf,
    appelOf,
    parseMission,
    parseAppel,
    MISSION_COLUMNS,
    missionCells,
  };
})();
