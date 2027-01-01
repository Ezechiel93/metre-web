/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// 0.24.0 : démarre seulement une fois Métré déverrouillé (src/lock.js).
// Point d'entrée, seul fichier chargé par index.html : il appelle les écrans de src/app/*.js
// (modules fermés, voir docs/architecture.md) ; ici, seulement le démarrage.

import { APP_VERSION, message, q, qa, root } from './app/base.js';
import { recoveredMeasures, restored, setupState, storageAvailable } from './app/state.js';
import { compactNavigation, setupNavigation } from './app/navigation.js';
import { setupFreePlan } from './app/free-plan.js';
import { setupHeights } from './app/heights.js';
import { setupRoof } from './app/roof.js';
import { setupChecks } from './app/checks.js';
import { setupDiagnostics } from './app/diagnostics.js';
import { setupMoyens } from './app/moyens.js';
import { setupPrix } from './app/prix.js';
import { setupDecisions } from './app/decisions.js';
import { setupTabletBar, setupVisit } from './app/visit.js';
import { render, setupRoom } from './app/room.js';
import { setupSupports } from './app/supports.js';
import { setupNotes } from './app/notes.js';
import { setupVisitTools } from './app/visit-tools.js';
import { setupStair } from './app/stair-events.js';
import { setupStairSurfaces } from './app/stair-surfaces.js';
import { setupSitePlan } from './app/site-plan-gestures.js';
import { setupOpeningMove } from './app/opening-move.js';
import { setupPlanCote } from './app/plan-cote.js';
import { setupBureau } from './app/bureau.js';
import { setupPhotos } from './app/photos.js';
import { setupReport } from './app/report.js';
import { setupSynthese } from './app/synthese.js';
import { setupBackup, storageStateText } from './app/backup.js';
import { setupEvents } from './app/events.js';
import { setupJourney } from './app/journey.js';
import { setupDeletion } from './app/deletion.js';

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
  setupState();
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
