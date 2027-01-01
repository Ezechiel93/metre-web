/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Bâtiments, niveaux, pièces : ajouter et dupliquer. Forme d'une pièce.

import { C, q } from './base.js';
import { closeEditor, ctx, keepTab, selectPlace, untickWalls } from './state.js';
import {
  checkCreation,
  compactNavigation,
  mutate,
  prepareCreated,
  typeFloorName,
} from './navigation.js';
import { unselectFree } from './free-plan.js';
import { askPlace, askPlaceName, showPlaceFields } from './visit.js';
import { resetOpening } from './room.js';

// 0.33.0 : une pièce dupliquée garde mesures, ouvertures, revêtements, actions et mobilier,
// mais pas ce qui a été constaté dans la pièce d'origine : photos (même fichier partagé :
// supprimer la photo d'une copie l'effaçait aussi de l'autre) et relevés d'humidité.
function freshCopy(room) {
  if (room.photos) room.photos = [];
  if (room.humidite) room.humidite = [];
  return room;
}
// Ajoute ou duplique un bâtiment, un niveau, une pièce (boutons data-action).
export function createPlace(d) {
  const { p, b, f, r } = ctx();
  mutate(() => {
    checkCreation(d.action, d);
    if (d.action === 'add-building') {
      const x = C.building();
      askPlaceName('#mw-building-name');
      C.roomsIn(x).forEach((v) => {
        v.name = 'Pièce 1';
        v.l = v.w = v.h = 0;
      });
      prepareCreated(x);
      p.buildings.push(x);
      selectPlace(x.id);
    }
    if (d.action === 'add-floor') {
      const x = C.floor();
      askPlaceName('#mw-floor-preset');
      typeFloorName(false);
      C.roomsIn(x).forEach((v) => {
        v.name = 'Pièce 1';
        v.l = v.w = v.h = 0;
      });
      prepareCreated(x);
      b.floors.push(x);
      selectPlace(b.id, x.id);
    }
    if (d.action === 'add-stair') {
      const n = f.rooms.filter((room) => room.shape === 'stair').length;
      const x = C.stairRoom(n ? 'Cage d’escalier ' + (n + 1) : 'Cage d’escalier');
      prepareCreated(x);
      f.rooms.push(x);
      selectPlace(b.id, f.id, x.id);
    }
    if (d.action === 'add-facade') {
      const x = C.room('Façade ' + (f.rooms.filter((room) => room.shape === 'facade').length + 1));
      x.shape = 'facade';
      x.type = 'Façade';
      prepareCreated(x);
      f.rooms.push(x);
      selectPlace(b.id, f.id, x.id);
    }
    if (d.action === 'add-room') {
      const x = C.room('Pièce ' + (f.rooms.length + 1));
      x.l = x.w = x.h = 0;
      q('#mw-room-details').open = true;
      prepareCreated(x);
      f.rooms.push(x);
      selectPlace(b.id, f.id, x.id);
    }
    if (d.action === 'copy-building') {
      const source = p.buildings.find((x) => x.id === d.bid);
      const x = C.duplicate(source);
      C.roomsIn({ buildings: [x] }).forEach(freshCopy);
      p.buildings.push(x);
      selectPlace(x.id);
    }
    if (d.action === 'copy-floor') {
      const sourceB = p.buildings.find((x) => x.id === d.bid);
      const source = sourceB.floors.find((x) => x.id === d.fid);
      const x = C.duplicate(source);
      x.rooms.forEach(freshCopy);
      sourceB.floors.push(x);
      selectPlace(sourceB.id, x.id);
    }
    if (d.action === 'copy-room') {
      const x = freshCopy(C.duplicate(r));
      f.rooms.push(x);
      selectPlace(b.id, f.id, x.id);
    }
    untickWalls();
    closeEditor();
    resetOpening();
    keepTab('geometry');
    compactNavigation();
  });
  if (askPlace) showPlaceFields(askPlace);
  askPlaceName(null);
}
// Change la forme de la pièce (bouton data-shape touché).
export function changeShape(btn, d) {
  // 0.39.0 (AvG) : changer de forme ne fait plus sauter la page ; le bouton touché
  // reste sous le doigt même si le dessin au-dessus change de hauteur.
  const sel = '#mw-shapes [data-shape="' + d.shape + '"]',
    before = btn.closest('#mw-shapes') ? btn.getBoundingClientRect().top : null;
  requestAnimationFrame(() => {
    const after = before === null ? null : q(sel)?.getBoundingClientRect();
    if (after?.height) window.scrollBy(0, after.top - before);
  });
  mutate(() => {
    const r = ctx().r,
      previous = r.shape;
    r.shape = d.shape;
    if (d.shape === 'free' && !r.free) r.free = { points: [], closed: false, diagonals: {} };
    // Pièce déjà mesurée en rectangle : le dessin démarre avec ce rectangle et ses longueurs,
    // au lieu de repartir de zéro (la surface ne disparaît pas en ouvrant le dessin).
    if (d.shape === 'free' && !r.free.points.length && previous !== 'free') {
      const l = previous === 'square' ? r.l : r.w > 0 && r.l > 0 ? r.l : null,
        w = previous === 'square' ? r.l : r.w;
      if (['rect', 'square'].includes(previous) && !C.quadMode(r) && l > 0 && w > 0) {
        const k = Math.min(440 / l, 280 / w),
          x0 = Math.round((300 - (l * k) / 2) / 20) * 20,
          y0 = Math.round((180 - (w * k) / 2) / 20) * 20,
          x1 = Math.max(x0 + 40, Math.round((300 + (l * k) / 2) / 20) * 20),
          y1 = Math.max(y0 + 40, Math.round((180 + (w * k) / 2) / 20) * 20);
        r.free = {
          points: [
            { x: x0, y: y0, length: l },
            { x: x1, y: y0, length: w },
            { x: x1, y: y1, length: l },
            { x: x0, y: y1, length: w },
          ],
          closed: true,
          diagonals: {},
        };
      }
    }
    unselectFree();
    if (d.shape === 'l' && !Array.isArray(r.lWalls)) r.lWalls = [0, 0, 0, 0, 0, 0];
  });
}
