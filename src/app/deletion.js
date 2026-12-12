/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Suppression et restauration.
// Script classique partagé avec les autres fichiers de src/app/ (portée globale commune),
// chargé avant src/app.js ; voir docs/architecture.md.

let pendingDeletion = null;
function deletionTarget(kind, ids) {
  const p = projects.find((x) => x.id === ids.pid);
  if (!p) return null;
  if (kind === 'project') return { item: p, list: projects, index: projects.indexOf(p), p };
  const b = p.buildings.find((x) => x.id === ids.bid);
  if (!b) return null;
  if (kind === 'building')
    return { item: b, list: p.buildings, index: p.buildings.indexOf(b), p, b };
  const f = b.floors.find((x) => x.id === ids.fid);
  if (!f) return null;
  if (kind === 'floor') return { item: f, list: b.floors, index: b.floors.indexOf(f), p, b, f };
  const r = f.rooms.find((x) => x.id === ids.rid);
  if (!r) return null;
  return { item: r, list: f.rooms, index: f.rooms.indexOf(r), p, b, f, r };
}
function requestDeletion(kind) {
  const { p, b, f, r } = ctx();
  const ids = { pid: p?.id, bid: b?.id, fid: f?.id, rid: r?.id };
  const target = deletionTarget(kind, ids);
  if (!target) return;
  pendingDeletion = { kind, ids };
  const labels = {
    room: 'la pièce',
    floor: 'le niveau',
    building: 'le bâtiment',
    project: 'le relevé',
  };
  q('#mw-delete-title').textContent =
    'Supprimer ' + labels[kind] + ' « ' + target.item.name + ' » ?';
  let detail = 'Ses mesures, ouvertures et revêtements seront supprimés.';
  if (kind !== 'room') {
    const count = C.roomsIn(target.item).length;
    detail =
      'Cette suppression inclut ' +
      count +
      ' pièce' +
      (count > 1 ? 's' : '') +
      ' et toutes les mesures, ouvertures et revêtements associés.';
  }
  q('#mw-delete-description').textContent = detail;
  const dialog = q('#mw-delete-dialog');
  if (!dialog.open) dialog.showModal();
  q('#mw-delete-cancel').focus();
}
function closeDeletion() {
  pendingDeletion = null;
  q('#mw-delete-dialog').close();
}
function applyDeletion() {
  if (!pendingDeletion) return;
  const { kind, ids } = pendingDeletion,
    target = deletionTarget(kind, ids);
  if (!target) {
    closeDeletion();
    return;
  }
  if (
    !mutate(() => {
      lastDeleted = { kind, ids: { ...ids }, index: target.index, item: C.copy(target.item) };
      target.list.splice(target.index, 1);
      closeDeletion();
      if (kind === 'project') {
        active = Math.min(active, Math.max(0, projects.length - 1));
        selectedB = selectedF = selectedR = null;
      } else {
        active = projects.findIndex((p) => p.id === ids.pid);
        if (kind === 'building') {
          selectedB = null;
          selectedF = null;
          selectedR = null;
        } else if (kind === 'floor') {
          selectedB = ids.bid;
          selectedF = null;
          selectedR = null;
        } else {
          selectedB = ids.bid;
          selectedF = ids.fid;
          selectedR = null;
        }
      }
      bulkWalls.clear();
      editorOpen = false;
      resetOpening();
      tab = 'geometry';
    })
  )
    return;
  message('');
}
function undoDeletion() {
  if (!lastDeleted) return;
  const d = lastDeleted;
  if (d.kind === 'ceilingPan') {
    const p = projects.find((p) => p.id === d.ids.pid),
      b = p?.buildings.find((b) => b.id === d.ids.bid),
      f = b?.floors.find((f) => f.id === d.ids.fid),
      r = f?.rooms.find((r) => r.id === d.ids.rid);
    if (!r) {
      message('La pièce n’est plus disponible.', true);
      return;
    }
    if (r.ceiling.panels.length >= 16) {
      message('Retirez un pan avant de restaurer celui-ci : 16 pans maximum.', true);
      return;
    }
    if (
      !mutate(() => {
        const pan = C.copy(d.item.panel);
        if (r.ceiling.panels.some((p) => p.key === pan.key))
          pan.key = Array.from({ length: 16 }, (_, i) => 'ceiling' + (i + 1)).find(
            (k) => !r.ceiling.panels.some((p) => p.key === k),
          );
        r.ceiling.panels.splice(Math.min(d.item.index, r.ceiling.panels.length), 0, pan);
        r.surfaces[pan.key] = d.item.surface;
        ceilingKey = pan.key;
        active = projects.indexOf(p);
        selectedB = b.id;
        selectedF = f.id;
        selectedR = r.id;
        lastDeleted = null;
      })
    )
      return;
    message('Pan de plafond rétabli.');
    return;
  }
  if (d.kind === 'angle') {
    const p = projects.find((p) => p.id === d.ids.pid),
      b = p?.buildings.find((b) => b.id === d.ids.bid),
      f = b?.floors.find((f) => f.id === d.ids.fid),
      r = f?.rooms.find((r) => r.id === d.ids.rid);
    if (!r) {
      message('La pièce n’est plus disponible.', true);
      return;
    }
    if (
      !mutate(() => {
        for (const key of ['free', 'surfaces', 'openings', 'measureConfirmation', 'wallHeights'])
          r[key] = d.item[key];
        active = projects.indexOf(p);
        selectedB = b.id;
        selectedF = f.id;
        selectedR = r.id;
        freeSelected = -1;
        lastDeleted = null;
      })
    )
      return;
    message('Angle rétabli avec ses mesures et ses ouvertures.');
    return;
  }
  let list;
  if (d.kind === 'project') list = projects;
  else {
    const p = projects.find((x) => x.id === d.ids.pid);
    const b = p?.buildings.find((x) => x.id === d.ids.bid);
    const f = b?.floors.find((x) => x.id === d.ids.fid);
    list = d.kind === 'building' ? p?.buildings : d.kind === 'floor' ? b?.floors : f?.rooms;
  }
  if (!list) {
    message('Le parent de cet élément n’est plus disponible.', true);
    return;
  }
  if (
    !mutate(() => {
      list.splice(Math.min(d.index, list.length), 0, d.item);
      active = projects.findIndex((x) => x.id === (d.kind === 'project' ? d.item.id : d.ids.pid));
      selectedB = d.kind === 'building' ? d.item.id : d.kind === 'project' ? null : d.ids.bid;
      selectedF =
        d.kind === 'floor'
          ? d.item.id
          : d.kind === 'project' || d.kind === 'building'
            ? null
            : d.ids.fid;
      selectedR = d.kind === 'room' ? d.item.id : null;
      lastDeleted = null;
      bulkWalls.clear();
      editorOpen = false;
      resetOpening();
    })
  )
    return;
  message('Suppression annulée. Les modifications faites ailleurs ont été conservées.');
}
function renderDeletionControls() {
  const { p, b, f, r } = ctx();
  q('#mw-delete-project').disabled = !p;
  q('#mw-delete-building').disabled = !b;
  q('#mw-delete-floor').disabled = !f;
  q('#mw-delete-room').disabled = !r;
  q('.room-direct-actions').hidden = !r;
  // Bandeau « … supprimé » visible quelques secondes ; ensuite seul le bouton ↶ du haut reste.
  if (lastDeleted !== undoShownFor) {
    undoShownFor = lastDeleted;
    undoBarUntil = lastDeleted ? Date.now() + 8000 : 0;
    if (lastDeleted) setTimeout(renderDeletionControls, 8100);
  }
  q('#mw-undo-bar').hidden = !lastDeleted || Date.now() > undoBarUntil;
  q('#mw-undo-top').disabled = !lastDeleted;
  q('#mw-undo-top').setAttribute(
    'data-tooltip',
    lastDeleted
      ? 'Rétablir « ' + lastDeleted.item.name + ' » · Ctrl+Z hors des champs de saisie'
      : 'Aucune suppression à annuler.',
  );
  q('#mw-undo-label').textContent = lastDeleted
    ? '« ' +
      lastDeleted.item.name +
      (lastDeleted.replaced ? ' » : ancienne version remplacée.' : ' » supprimé.')
    : '';
  q('#mw-backup').disabled = !p;
  const total = p ? C.totals(p) : null;
  q('#mw-export').disabled = !total || !total.valid || total.count === 0;
  qa('[data-action="add-building"]').forEach((n) => (n.disabled = !p));
  qa('[data-action="add-floor"]').forEach((n) => (n.disabled = !b));
  qa('[data-action="add-room"]').forEach((n) => (n.disabled = !f));
  qa('.add-room-row [data-action="copy-room"]').forEach((n) => (n.disabled = !r));
}
function renderEmpty() {
  q('#mw-visit-plan').hidden = true;
  measureChoice.hidden = true;
  const { p, b, f } = ctx();
  q('.project-identity').hidden = !p;
  q('#mw-project-name').value = p?.name || '';
  q('#mw-context-label').textContent = 'Gestion du relevé';
  q('#mw-projects').innerHTML = projects.length
    ? projects.map((x, i) => '<option value="' + i + '">' + esc(x.name) + '</option>').join('')
    : '<option value="">Aucun relevé</option>';
  q('#mw-projects').value = projects.length ? String(active) : '';
  q('#mw-projects').disabled = !projects.length;
  q('#mw-title').textContent = f?.name || b?.name || p?.name || 'Vos relevés';
  q('#mw-breadcrumb').textContent = [b?.name, f?.name].filter(Boolean).join(' / ');
  q('#mw-building-name').value = b?.name || '';
  q('#mw-floor-name').value = f?.name || '';
  q('#mw-head-ceiling-tile').hidden = true;
  q('.room-tools').hidden = true;
  q('.steps').hidden = true;
  q('.next-bar').hidden = true;
  qa('[role="tabpanel"]').forEach((n) => (n.hidden = true));
  q('#mw-errors').textContent = '';
  q('#mw-empty-state').hidden = false;
  const kind = !p ? 'project' : !b ? 'building' : !f ? 'floor' : 'room';
  const titles = {
    project: 'Aucun relevé',
    building: 'Aucun bâtiment dans ce relevé',
    floor: 'Aucun niveau dans ce bâtiment',
    room: 'Aucune pièce sur ce niveau',
  };
  const descriptions = {
    project: 'Créez un relevé ou reprenez une sauvegarde depuis le menu Fichier.',
    building: 'Ajoutez un bâtiment pour commencer vos mesures.',
    floor: 'Ajoutez un niveau, puis ses pièces.',
    room: 'Ajoutez une pièce pour saisir ses dimensions.',
  };
  q('#mw-empty-title').textContent = titles[kind];
  q('#mw-empty-description').textContent = descriptions[kind];
  q('#mw-empty-actions').innerHTML =
    kind === 'project'
      ? '<button data-create-project="true" class="primary cursor-interaction">+ Créer un relevé</button>'
      : '<button data-action="add-' +
        kind +
        '" class="primary cursor-interaction">+ Ajouter ' +
        { building: 'un bâtiment', floor: 'un niveau', room: 'une pièce' }[kind] +
        '</button>';
  renderTree();
  renderDeletionControls();
  refreshIcons();
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
function setupDeletion() {
  q('#mw-delete-cancel').addEventListener('click', closeDeletion);
  q('#mw-delete-confirm').addEventListener('click', applyDeletion);
  q('#mw-delete-dialog').addEventListener('cancel', () => (pendingDeletion = null));
  q('#mw-undo-delete').addEventListener('click', undoDeletion);
  q('#mw-undo-top').addEventListener('click', undoDeletion);
  root.addEventListener('keydown', (e) => {
    if (
      (e.ctrlKey || e.metaKey) &&
      !e.shiftKey &&
      e.key.toLowerCase() === 'z' &&
      lastDeleted &&
      !e.target.closest('input,textarea,select,[contenteditable="true"]') &&
      !q('#mw-delete-dialog').open
    ) {
      e.preventDefault();
      undoDeletion();
    }
  });
}
