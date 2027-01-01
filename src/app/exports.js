/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Synthèse et exports CSV / JSON.

import { C, esc, fmt, message, q, root } from './base.js';
import { ctx } from './state.js';
import { placeLabel, validateExport } from './visit.js';
import { renderBureau } from './bureau.js';

export function renderSummary(p, b, f) {
  renderBureau(p);
  const total = C.totals(p);
  q('#mw-project-count').textContent =
    total.count +
    ' pièce' +
    (total.count > 1 ? 's' : '') +
    ' · ' +
    p.buildings.length +
    ' bâtiment' +
    (p.buildings.length > 1 ? 's' : '');
  const levels = [
    ['Dossier · ' + p.name, p],
    ['Bâtiment · ' + placeLabel(p.buildings, b, 'Bâtiment'), b],
    ['Niveau · ' + placeLabel(b.floors, f, 'Niveau'), f],
    [(ctx().r.shape === 'facade' ? 'Façade · ' : 'Pièce · ') + ctx().r.name, ctx().r],
  ];
  const row = (label, item) => {
    const t = C.totals(item);
    return (
      '<tr><td>' +
      esc(label) +
      '</td><td class="number">' +
      t.count +
      '</td>' +
      ['sol', 'plafond', 'murs']
        .map(
          (k) =>
            '<td class="number">' +
            fmt(t.valid ? t[k] : NaN) +
            (t.valid && ((k === 'sol' && t.estimated) || (k === 'plafond' && t.ceilingEstimated))
              ? ' (estimé)'
              : '') +
            '</td>',
        )
        .join('') +
      '</tr>'
    );
  };
  q('#mw-totals').innerHTML = levels.map(([label, item]) => row(label, item)).join('');
  q('#mw-room-totals').innerHTML = p.buildings
    .flatMap((b) =>
      b.floors.flatMap((f) =>
        f.rooms.map((r) => {
          const t = C.totals(r);
          return (
            '<tr><td>' +
            esc(placeLabel(p.buildings, b, 'Bâtiment')) +
            ' / ' +
            esc(placeLabel(b.floors, f, 'Niveau')) +
            '</td><td><button data-action="select-room" data-bid="' +
            b.id +
            '" data-fid="' +
            f.id +
            '" data-rid="' +
            r.id +
            '" class="cursor-interaction">' +
            esc(r.name) +
            '</button></td>' +
            ['sol', 'plafond', 'murs']
              .map(
                (k) =>
                  '<td class="number">' +
                  (r.shape === 'facade' && k !== 'murs'
                    ? 'Sans objet'
                    : fmt(t.valid ? t[k] : NaN)) +
                  (t.valid &&
                  ((k === 'sol' && t.estimated) || (k === 'plafond' && t.ceilingEstimated))
                    ? ' (estimé)'
                    : '') +
                  '</td>',
              )
              .join('') +
            '</tr>'
          );
        }),
      ),
    )
    .join('');
  try {
    q('#mw-export-preview').innerHTML = C.exportRows(p)
      .map(
        (x) =>
          '<tr><td>' +
          esc(x.piece) +
          ' / ' +
          esc(x.surface) +
          (x.zone === 'Entier' ? '' : ' / ' + x.zone) +
          '</td><td>' +
          esc(x.support) +
          '</td><td>' +
          esc(x.revetement) +
          '</td><td class="number">' +
          fmt(x.net) +
          '</td><td class="number">' +
          fmt(x.chantier) +
          '</td></tr>',
      )
      .join('');
  } catch (e) {
    q('#mw-export-preview').innerHTML =
      '<tr><td colspan="5" class="error">' + esc(e.message) + '</td></tr>';
  }
}
export async function download(requested) {
  const lines = requested === 'lines',
    devis = requested === 'devis',
    kind = lines || devis ? 'csv' : requested;
  try {
    const { p } = ctx();
    if (kind === 'csv' && !lines && !validateExport(p)) return;
    const content = lines
      ? C.csvLines(p)
      : devis
        ? C.csvDevis(p)
        : kind === 'csv'
          ? C.csv(p)
          : JSON.stringify(p, null, 2);
    const suffix = lines ? '-lignes' : devis ? '-devis' : '';
    if (window.MetrePlatform) {
      const name =
        (p.name
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/gi, '-')
          .slice(0, 72) || 'dossier') +
        suffix +
        '.' +
        kind;
      const saved = await window.MetrePlatform.saveFile(name, content);
      message(
        saved
          ? window.MetrePlatform.name === 'android'
            ? 'Fichier transmis au menu de partage. Choisissez sa destination.'
            : 'Fichier enregistré.'
          : 'Enregistrement annulé.',
      );
      return;
    }
    const blob = new Blob([content], {
        type: kind === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
      }),
      url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      (p.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/gi, '-')
        .slice(0, 72) || 'dossier') +
      suffix +
      '.' +
      kind;
    root.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    message(
      kind === 'csv'
        ? lines
          ? 'Export CSV préparé, avec une ligne par quantité.'
          : 'Export CSV préparé, avec une ligne par surface ou zone.'
        : 'Sauvegarde téléchargée. Utilisez Fichier → Ouvrir une sauvegarde pour l’ouvrir.',
    );
  } catch (e) {
    message(e.message, true);
  }
}
