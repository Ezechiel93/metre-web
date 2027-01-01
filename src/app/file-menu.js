/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Menu Fichier : thème, sécurité, reprise d'une sauvegarde, nouveau dossier.
// Script classique partagé avec les autres fichiers de src/app/ (portée globale commune),
// chargé avant src/app.js ; voir docs/architecture.md.

// Appelée par setupEvents (events.js), une fois Métré déverrouillé.
function setupFileMenu() {
  // 0.58.0 (lot A) : « Enregistrer maintenant » retiré (l'enregistrement est automatique) ;
  // Clair / Sombre retirés du menu (bouton lune / soleil) : reste le choix automatique.
  q('#mw-theme-auto').addEventListener('click', () => {
    const auto = (window.MetreTheme?.get() || 'auto') === 'auto';
    window.MetreTheme?.set(auto ? effectiveTheme() : 'auto');
    renderTheme();
  });
  q('#mw-theme-toggle').addEventListener('click', () => {
    window.MetreTheme?.set(effectiveTheme() === 'dark' ? 'light' : 'dark');
    renderTheme();
  });
  darkQuery?.addEventListener?.('change', renderTheme);
  renderTheme();
  if (window.MetrePlatform?.openDataFolder) {
    q('#mw-open-data').hidden = false;
    q('#mw-open-data').addEventListener('click', async () => {
      q('.file-menu').open = false;
      const ok = await window.MetrePlatform.openDataFolder().catch(() => false);
      if (!ok) message('Impossible d’ouvrir le dossier des sauvegardes.', true);
    });
  }
  q('#mw-import').addEventListener('click', () => q('#mw-file').click());
  if (typeof MetreLock !== 'undefined' && MetreLock.available) {
    q('#mw-security').hidden = false;
    q('#mw-security').addEventListener('click', () => {
      q('.file-menu')?.removeAttribute('open');
      MetreLock.openSettings();
    });
  }
  q('#mw-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      await importBackup(file);
    } catch (err) {
      message('Reprise impossible : ' + err.message, true);
    } finally {
      q('#mw-file').value = '';
    }
  });
  q('#mw-new').addEventListener('click', () => {
    if (
      !mutate(() => {
        tab = 'geometry';
        projects.push(U.project(C, 'Dossier ' + (projects.length + 1)));
        active = projects.length - 1;
        selectedB = selectedF = selectedR = null;
        bulkWalls.clear();
        editorOpen = false;
        resetOpening();
      })
    )
      return;
    message('Nouveau dossier créé. Les autres restent dans « Mes dossiers ».');
    q('#mw-project-name').focus();
    q('#mw-project-name').select();
  });
}
