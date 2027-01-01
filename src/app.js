/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// 0.24.0 : démarre seulement une fois Métré déverrouillé (src/lock.js).
// Point d'entrée. Le code de l'appli est rangé par écran dans src/app/*.js (scripts classiques
// chargés avant celui-ci, voir index.html et docs/architecture.md) ; ici, seulement le démarrage.

let aboutDialog; // initialisé au démarrage (setup)
const openAbout = () => {
  q('.file-menu')?.removeAttribute('open');
  if (!aboutDialog.open) aboutDialog.showModal();
  // 0.61.0 : état du stockage protégé (tablette).
  storageStateText().then((text) => {
    const line = q('#mw-about-storage');
    line.hidden = !text;
    line.textContent = text;
  });
};

(typeof MetreLock !== 'undefined' ? MetreLock.run : (fn) => fn())(() => {
  setupBase();
  setupNavigation();
  setupFreePlan();
  setupHeights();
  setupRoof();
  setupChecks();
  setupDiagnostics();
  setupMoyens();
  setupPrix();
  setupDecisions();
  setupVisit();
  setupRoom();
  setupStair();
  setupStairSurfaces();
  setupSitePlan();
  setupPlanCote();
  setupOpeningMove();
  setupSupports();
  setupNotes();
  setupVisitTools();
  setupBureau();
  setupPhotos();
  setupReport();
  setupSynthese();
  setupBackup();
  setupEvents();
  setupJourney();
  setupDeletion();
  setupTabletBar();

  // Les fenêtres de confirmation sont rangées hors de l'écran Visite : sinon, ouvertes depuis
  // Mission, Appel client ou l'accueil (où cet écran est masqué), elles restaient invisibles
  // tout en bloquant l'appli (vu par AvG : « supprimer un relevé… l'appli plante »).
  qa('.shell dialog').forEach((dialog) => root.append(dialog));
  compactNavigation();
  render();
  // Version visible dans l'en-tête : permet de vérifier d'un coup d'œil ce qui est installé.
  q('#mw-version').textContent = 'v' + APP_VERSION;
  // À propos : auteur et droits (demande AvG 2026-12-11 : montrer que Métré est son projet).
  q('#mw-about-version').textContent = APP_VERSION;
  aboutDialog = q('#mw-about-dialog');
  q('#mw-version').addEventListener('click', openAbout);
  q('#mw-about').addEventListener('click', openAbout);
  q('#mw-about-close').addEventListener('click', () => aboutDialog.close());
  if (!storageAvailable) {
    q('#mw-save-state').textContent = 'Sauvegarde locale indisponible';
    message(
      'Les données locales sont illisibles ou inaccessibles. Elles ont été conservées sans écrasement. Fermez cette fenêtre et récupérez une sauvegarde JSON avant de poursuivre.',
      true,
    );
  } else {
    q('#mw-save-state').textContent = 'Sauvegarde auto · cet appareil';
    if (restored.recovered)
      message(
        'Copie de récupération chargée. La dernière modification peut être absente. Les données illisibles seront conservées séparément.',
        true,
      );
    else if (recoveredMeasures)
      message(
        recoveredMeasures +
          ' mesure(s) invalide(s) à compléter dans les relevés restaurés. Les autres données ont été conservées.',
        true,
      );
  }
});
