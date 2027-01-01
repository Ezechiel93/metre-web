/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Menu Fichier : thème, sécurité, reprise d'une sauvegarde, nouveau dossier.

import { C, U, message, q } from './base.js';
import { addProject, closeEditor, keepTab, projects, untickWalls } from './state.js';
import { mutate } from './navigation.js';
import { darkQuery, effectiveTheme, renderTheme } from './visit.js';
import { resetOpening } from './room.js';
import { importBackup } from './backup.js';

// Appelée par setupEvents (events.js), une fois Métré déverrouillé.
export function setupFileMenu() {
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
        keepTab('geometry');
        addProject(U.project(C, 'Dossier ' + (projects.length + 1)));
        untickWalls();
        closeEditor();
        resetOpening();
      })
    )
      return;
    message('Nouveau dossier créé. Les autres restent dans « Mes dossiers ».');
    q('#mw-project-name').focus();
    q('#mw-project-name').select();
  });
}
