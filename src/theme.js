/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Thème d'affichage : chargé de façon bloquante dans <head> pour éviter un flash de couleurs.
// Valeurs : 'auto' (suit le système, par défaut), 'light', 'dark'. Stocké hors des relevés.
(function () {
  'use strict';
  const KEY = 'metre-theme';
  const CHOICES = ['auto', 'light', 'dark'];
  function read() {
    try {
      const v = localStorage.getItem(KEY);
      return CHOICES.includes(v) ? v : 'auto';
    } catch {
      return 'auto';
    }
  }
  function apply(v) {
    const root = document.documentElement;
    if (v === 'light' || v === 'dark') root.dataset.theme = v;
    else delete root.dataset.theme;
  }
  function set(v) {
    const choice = CHOICES.includes(v) ? v : 'auto';
    try {
      localStorage.setItem(KEY, choice);
    } catch {
      /* stockage indisponible : le choix vaut pour la session */
    }
    apply(choice);
    return choice;
  }
  apply(read());
  window.MetreTheme = Object.freeze({ get: read, set, choices: CHOICES.slice() });
})();
