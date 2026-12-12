/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// 0.24.0 : démarre seulement une fois Métré déverrouillé (src/lock.js).
(typeof MetreLock !== 'undefined' ? MetreLock.run : (fn) => fn())(() => {
  const C = MetreCore,
    U = MetreUX,
    T = MetreTransfer,
    root = document.getElementById('metre-workbench'),
    q = (s) => root.querySelector(s),
    qa = (s) => [...root.querySelectorAll(s)],
    storageKey = 'metre-workbench-v2';
  // Doit rester égale à « version » de package.json (vérifié par tests/desktop.test.cjs).
  const APP_VERSION = '0.27.1';
  const esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const fmt = (n) =>
    n === null || n === 'À confirmer'
      ? 'À confirmer'
      : Number.isFinite(n)
        ? n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : '—';
  const area = (n) => (n === null ? 'À confirmer' : fmt(n) + ' <small>m²</small>');
  let projects = [],
    active = 0,
    selectedB = null,
    selectedF = null,
    selectedR = null,
    tab = 'geometry',
    zoneWall = 'wallA',
    editorOpen = false,
    // 0.22.0 : murs dépliés (choix par pièce, sinon dépliés seulement s'ils diffèrent) ;
    // surface dont la liste « Définir le support » est ouverte.
    wallsOpen = {},
    supportPick = null,
    bulkWalls = new Set(),
    editingOpening = null,
    storageAvailable = true,
    loadedWorkspace = false,
    recoveredMeasures = 0,
    // Étape affichée (accueil, mission, appel ou travail sur les pièces) : état d'affichage seulement.
    view = 'work';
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
  const surfaceFamily = (key, r) =>
    r?.shape === 'facade'
      ? 'facade'
      : key === 'floor'
        ? 'sol'
        : /^ceiling/.test(key || '')
          ? 'plafond'
          : 'murs';
  let supports = [],
    finishes = [];
  let lastDeleted = null,
    undoShownFor = null,
    undoBarUntil = 0,
    openingDrafts = {},
    draftOwner = null;
  // 0.11.0 : sur PC, les relevés sont écrits dans un fichier (copies horodatées gérées par
  // l'application de bureau) ET dans le navigateur, qui reste la copie de repli et permet de
  // revenir à une ancienne version. Au chargement, la copie la plus récente gagne ; un premier
  // lancement reprend les relevés du navigateur sans perte (migration).
  // 0.24.0 : Métré protégé par un code → seul le stockage chiffré est utilisé ; plus aucune
  // copie en clair dans la mémoire du navigateur.
  const sealed = typeof MetreLock !== 'undefined' && MetreLock.active;
  const fileStore = window.MetrePlatform?.storage || null,
    savedAtOf = (raw) => {
      try {
        return Number(JSON.parse(raw).savedAt) || 0;
      } catch {
        return -1;
      }
    };
  const persistence = MetreStorage.create(
      {
        getItem: (key) => {
          if (sealed) return fileStore.getItem(key);
          const local = localStorage.getItem(key);
          if (!fileStore) return local;
          const disk = fileStore.getItem(key);
          if (disk === null || local === null) return disk ?? local;
          return savedAtOf(local) > savedAtOf(disk) ? local : disk;
        },
        setItem: (key, value) => {
          if (sealed) return fileStore.setItem(key, value);
          localStorage.setItem(key, value);
          if (fileStore) fileStore.setItem(key, value);
          else window.MetrePlatform?.mirror?.(key, value);
        },
      },
      (input) => U.parseDraft(C, input),
    ),
    restored = persistence.load();
  if (restored.value) {
    const saved = restored.value;
    openingDrafts = U.cleanDrafts(saved.openingDrafts);
    projects = saved.projects;
    active = saved.activeIndex;
    lastDeleted = saved.lastDeleted;
    undoShownFor = lastDeleted;
    recoveredMeasures = saved.repaired;
    loadedWorkspace = true;
    if (Array.isArray(saved.supports))
      supports = [...new Set(customOnly(saved.supports, SUPPORT_BY))];
    if (Array.isArray(saved.finishes))
      finishes = [...new Set(customOnly(saved.finishes, FINISH_BY))];
  }
  if (restored.error) storageAvailable = false;
  if (!loadedWorkspace) projects = [U.project(C)];
  function ctx() {
    const p = projects[active] || null;
    const b = p?.buildings.find((x) => x.id === selectedB) || p?.buildings[0] || null;
    const f = b?.floors.find((x) => x.id === selectedF) || b?.floors[0] || null;
    const r = f?.rooms.find((x) => x.id === selectedR) || f?.rooms[0] || null;
    selectedB = b?.id || null;
    selectedF = f?.id || null;
    selectedR = r?.id || null;
    return { p, b, f, r };
  }
  function refreshIcons() {
    if (typeof lucide !== 'undefined')
      lucide.createIcons({ attrs: { width: 16, height: 16, 'stroke-width': 1.7 } });
  }
  function message(text, error = false) {
    q('#mw-message').textContent = text;
    q('#mw-message').style.color = error ? 'var(--danger)' : 'var(--sub)';
  }
  let keepDates = false; // reprise d'une sauvegarde : garder la date du fichier (0.16.0)
  function save() {
    if (projects[active] && !keepDates) projects[active].updatedAt = new Date().toISOString();
    try {
      persistence.save({
        projects,
        activeIndex: active,
        supports,
        finishes,
        lastDeleted,
        openingDrafts,
      });
    } catch (error) {
      storageAvailable = false;
      q('#mw-save-state').textContent = 'Modification non enregistrée';
      throw Error(
        'Modification annulée : ' + error.message + ' Vérifiez le stockage de cet appareil.',
      );
    }
    storageAvailable = true;
    q('#mw-save-state').textContent =
      'Enregistré · ' +
      new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  function cloneState(value) {
    if (value instanceof Set) return new Set(value);
    if (Array.isArray(value)) return value.map(cloneState);
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, cloneState(item)]),
      );
    return value;
  }
  function snapshot() {
    return cloneState({
      projects,
      active,
      supports,
      finishes,
      lastDeleted,
      openingDrafts,
      selectedB,
      selectedF,
      selectedR,
      tab,
      zoneWall,
      editorOpen,
      bulkWalls,
      editingOpening,
      freeSelected,
      freeRoomId,
      heightWall,
      ceilingKey,
      ceilingGuideKey,
      ceilingGuideStep,
    });
  }
  function restore(state) {
    ({
      projects,
      active,
      supports,
      finishes,
      lastDeleted,
      openingDrafts,
      selectedB,
      selectedF,
      selectedR,
      tab,
      zoneWall,
      editorOpen,
      bulkWalls,
      editingOpening,
      freeSelected,
      freeRoomId,
      heightWall,
      ceilingKey,
      ceilingGuideKey,
      ceilingGuideStep,
    } = state);
    freeDrag = null;
    pendingBulk = null;
    draftOwner = null;
  }

  function ensureRoom(room) {
    U.ensureSurfaces(C, room, ctx().p?.uxDefaults === U.policy);
  }
  function prepareCreated(item) {
    return ctx().p?.uxDefaults === U.policy ? U.neutralize(item, C) : item;
  }
  function checkCreation(action, data) {
    if (action === 'add-facade') action = 'add-room';
    const { p, b, f, r } = ctx();
    let added = 0;
    if (action === 'add-building' || action === 'copy-building') {
      if (p.buildings.length >= 100) throw Error('Ce relevé contient déjà 100 bâtiments.');
      const source = action === 'copy-building' ? p.buildings.find((x) => x.id === data.bid) : null;
      added = source ? C.roomsIn(source).length : 1;
    }
    if (action === 'add-floor' || action === 'copy-floor') {
      const parent = action === 'copy-floor' ? p.buildings.find((x) => x.id === data.bid) : b;
      if (parent.floors.length >= 100) throw Error('Ce bâtiment contient déjà 100 niveaux.');
      const source = action === 'copy-floor' ? parent.floors.find((x) => x.id === data.fid) : null;
      added = source ? C.roomsIn(source).length : 1;
    }
    if (action === 'add-room' || action === 'copy-room') {
      if (f.rooms.length >= 200) throw Error('Ce niveau contient déjà 200 pièces.');
      added = 1;
    }
    if (C.roomsIn(p).length + added > 1000)
      throw Error('Ce relevé atteindrait la limite de 1 000 pièces.');
  }

  function mutate(fn, refresh = render, before = snapshot()) {
    try {
      rememberOpening();
      fn();
      if (ctx().r) ensureRoom(ctx().r);
      refresh();
      save();
      return true;
    } catch (e) {
      restore(before);
      try {
        render();
      } catch {}
      message(e.message, true);
      return false;
    }
  }
  // 0.13.1 : sur petit écran, les pièces sont un bandeau toujours visible (plus de panneau à
  // replier après chaque choix de pièce).
  function compactNavigation() {}
  let floorOther = false;
  function navigate(bid, fid, rid) {
    floorOther = false;
    rememberOpening();
    compactNavigation();
    selectedB = bid;
    selectedF = fid;
    selectedR = rid;
    editorOpen = false;
    bulkWalls.clear();
    resetOpening();
    message('');
    render();
  }
  // 0.23.0 : onglet Humidité seulement quand le sinistre est un dégât des eaux.
  const ALL_TABS = ['geometry', 'openings', 'surfaces', 'mobilier', 'humidite', 'notes', 'summary'];
  const isDde = (p = ctx().p) => C.missionOf(p).sinistres.includes('Dégât des eaux');
  const tabsNow = () => ALL_TABS.filter((t) => t !== 'humidite' || isDde());
  function setTab(value) {
    if (value === 'humidite' && !isDde()) value = 'geometry';
    tab = value;
    const TABS = tabsNow();
    q('#mw-tab-humidite').hidden = !TABS.includes('humidite');
    qa('.steps [data-tab]:not([hidden]) .step-number').forEach(
      (n, i) => (n.textContent = String(i + 1)),
    );
    root.dataset.tab = tab;
    q('#mw-head-ceiling-tile').hidden = tab === 'summary';
    q('.side-total').hidden = tab === 'summary';
    const index = TABS.indexOf(tab);
    // Visite (0.9.0, demande AvG) : un onglet = une section, le plan reste à droite. Le long
    // défilement de 0.7.0 rendait la visite longue et compliquée sur ordinateur.
    qa('[data-tab]').forEach((n) => {
      const yes = n.dataset.tab === tab;
      n.setAttribute('aria-selected', String(yes));
      q('#mw-pane-' + n.dataset.tab).hidden = !yes;
    });
    const nextTab = q('#mw-next-tab');
    if (nextTab) {
      const after = {
        geometry: 'Ouvertures',
        openings: 'Surfaces',
        surfaces: 'Mobilier',
        mobilier: TABS.includes('humidite') ? 'Humidité' : 'Notes',
        humidite: 'Notes',
      }[tab];
      nextTab.hidden = !after;
      nextTab.textContent = after ? after + ' →' : '';
      q('#mw-next-room').classList.toggle('primary', !after);
      // « + Pièce suivante » seulement en fin de pièce : le bas reste simple pendant la saisie.
      q('#mw-add-next-room').hidden = !!after || !!nextRoomOf();
    }
    q('#mw-back').hidden = index === 0;
    q('#mw-next').hidden = index === TABS.length - 1;
    q('#mw-next').textContent =
      {
        geometry: 'Ouvertures →',
        openings: 'Traitements →',
        surfaces: 'Mobilier →',
        mobilier: TABS.includes('humidite') ? 'Humidité →' : 'Carnet →',
        humidite: 'Carnet →',
        notes: 'Bureau →',
      }[tab] || '';
    q('#mw-next').disabled = false;
    q('#mw-step-hint').textContent =
      {
        geometry: 'Toutes les mesures sont en mètres',
        openings: 'Sans ouverture ? Passez à la suite.',
        surfaces: 'Seules les surfaces cochées seront à traiter',
        mobilier: 'Mobilier rattaché et libre',
        humidite: 'Valeurs en %, sans seuil',
        notes: 'Notes et quantités de la pièce',
        summary: 'Sauvegarde locale sur cet appareil',
      }[tab] || '';
    if (q('#mw-journey')) renderJourney();
  }
  const measureChoice = document.createElement('div');
  measureChoice.id = 'mw-measure-choice';
  measureChoice.className = 'measure-choice';
  measureChoice.hidden = true;
  measureChoice.innerHTML =
    '<strong>Doute sur les mesures détecté</strong><p>Valider conserve vos mesures et calcule une estimation du sol et du plafond.</p><div class="actions"><button id="mw-confirm-measures" type="button" class="primary">Valider les mesures</button><button id="mw-review-measures" type="button">Reprendre les mesures</button></div><details><summary>Détail de l’estimation</summary><p>Deux rectangles sont additionnés : E × F + C × B. Cette approximation ne reproduit pas les angles réels de la pièce. Les murs utilisent chacun leur longueur saisie.</p></details>';
  q('#mw-errors').after(measureChoice);
  q('#mw-confirm-measures').addEventListener('click', () =>
    mutate(() => {
      const r = ctx().r;
      r.measureConfirmation = C.measureSignature(r);
    }),
  );
  q('#mw-review-measures').addEventListener('click', () => {
    setTab('geometry');
    const field = q(
      ctx().r.shape === 'free'
        ? '#mw-free-canvas'
        : C.quadMode(ctx().r)
          ? '#mw-quad-0'
          : '#mw-wall-0',
    );
    field.focus();
    field.scrollIntoView({ block: 'center' });
  });
  function renderMeasureChoice(m) {
    q('#mw-confirm-measures').disabled =
      ctx().r.shape === 'free' &&
      (!m.freeFit ||
        C.freeLayout(ctx().r).diagonals.every((key) => ctx().r.free.diagonals?.[key] > 0));
    q('#mw-measure-choice details p').textContent =
      ctx().r.shape === 'free'
        ? 'Les longueurs mesurées sont ajustées sur un contour guidé par les angles du croquis. Sans diagonales suffisantes, plusieurs formes sont possibles : la surface reste une estimation.'
        : C.quadMode(ctx().r)
          ? 'Estimation : moyenne de A et C × moyenne de B et D. Les angles réels ne sont pas connus ; les murs utilisent leurs longueurs saisies.'
          : 'Deux rectangles sont additionnés : E × F + C × B. Cette approximation ne reproduit pas les angles réels de la pièce. Les murs utilisent chacun leur longueur saisie.';
    measureChoice.hidden = !m.warning || !!m.estimated;
  }
  let freeSelected = -1,
    freeDrag = null,
    freeRoomId = null;
  const freeGridStep = 20;
  const freeGridOption = document.createElement('label');
  freeGridOption.className = 'check';
  freeGridOption.innerHTML =
    '<input id="mw-free-snap" type="checkbox" checked>Aligner les points sur le quadrillage';
  q('#mw-free-canvas').before(freeGridOption);
  const freeGridHelp = document.createElement('p');
  freeGridHelp.className = 'field-help';
  freeGridHelp.textContent =
    'Les carreaux ne sont pas des mètres : ce sont vos mesures qui comptent.';
  q('#mw-free-canvas').after(freeGridHelp);
  function freeData() {
    const r = ctx().r;
    if (!r.free) r.free = { points: [], closed: false, diagonals: {} };
    return r.free;
  }
  function invalidateFree() {
    delete ctx().r.measureConfirmation;
  }
  function freeChange(fn) {
    mutate(() => {
      invalidateFree();
      fn(freeData());
    });
  }
  function freeTopology(index, remove) {
    const r = ctx().r,
      data = freeData(),
      old = data.points.length;
    if (!remove && old >= 16) {
      message('Le dessin libre est limité à 16 angles.', true);
      return;
    }
    // Keep each surviving wall's materials and openings attached to its starting vertex.
    const map = (i) =>
      remove ? (i === index ? null : i > index ? i - 1 : i) : i >= index ? i + 1 : i;
    const surfaces = {};
    for (const [key, value] of Object.entries(r.surfaces)) {
      if (!key.startsWith('wall')) {
        surfaces[key] = value;
        continue;
      }
      const next = map(key.charCodeAt(4) - 65);
      if (next !== null) surfaces[C.wallKey(next)] = value;
    }
    r.surfaces = surfaces;
    r.openings = r.openings.flatMap((o) => {
      const next = map(o.wall.charCodeAt(4) - 65);
      return next === null ? [] : [{ ...o, wall: C.wallKey(next) }];
    });
    if (r.wallHeights) {
      const heights = {};
      for (const [key, value] of Object.entries(r.wallHeights)) {
        const next = map(key.charCodeAt(4) - 65);
        if (next !== null) heights[C.wallKey(next)] = value;
      }
      r.wallHeights = heights;
      const previous = C.wallKey(
        (index - 1 + (remove ? old - 1 : old + 1)) % (remove ? old - 1 : old + 1),
      );
      if (r.wallHeights[previous]) r.wallHeights[previous] = [0, 0];
    }
    if (remove) data.points.splice(index, 1);
    else {
      const a = data.points[(index - 1 + old) % old],
        b = data.points[index % old];
      data.points.splice(index, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, length: 0 });
    }
    if (data.points.length)
      data.points[(index - 1 + data.points.length) % data.points.length].length = 0;
    if (data.points.length < 3) data.closed = false;
    data.diagonals = {};
    freeSelected = Math.min(index, data.points.length - 1);
    invalidateFree();
  }
  const freeDelete = document.createElement('dialog');
  freeDelete.className = 'delete-dialog';
  freeDelete.id = 'mw-free-delete-dialog';
  freeDelete.innerHTML =
    '<h3>Supprimer cet angle ?</h3><p>Les longueurs des murs adjacents et les diagonales seront à reprendre. Les ouvertures du mur supprimé seront retirées ; celles des autres murs seront conservées.</p><div class="delete-actions"><button id="mw-free-delete-cancel">Annuler</button><button id="mw-free-delete-confirm">Supprimer cet angle</button></div>';
  root.appendChild(freeDelete);
  q('#mw-free-delete-cancel').addEventListener('click', () => freeDelete.close());
  q('#mw-free-delete-confirm').addEventListener('click', () => {
    freeDelete.close();
    mutate(() => {
      const { p, b, f, r } = ctx();
      lastDeleted = {
        kind: 'angle',
        ids: { pid: p.id, bid: b.id, fid: f.id, rid: r.id },
        item: {
          name: 'Angle ' + (freeSelected + 1),
          wallHeights: C.copy(r.wallHeights || {}),
          free: C.copy(r.free),
          surfaces: C.copy(r.surfaces),
          openings: C.copy(r.openings),
          measureConfirmation: r.measureConfirmation,
        },
      };
      freeTopology(freeSelected, true);
    });
  });
  q('#mw-free-close').addEventListener('click', () =>
    freeChange((data) => {
      if (data.points.length < 3) throw Error('Placez au moins trois angles.');
      if (!C.freeSimple(data.points.map((p) => [p.x, p.y])))
        throw Error('Le contour se croise ou est aplati. Déplacez les points.');
      data.closed = true;
    }),
  );
  q('#mw-free-insert').addEventListener('click', () => {
    if (freeSelected >= 0 && freeData().points.length > 1)
      mutate(() => freeTopology(freeSelected + 1, false));
  });
  q('#mw-free-remove').addEventListener('click', () => {
    if (freeSelected >= 0 && freeSelected < freeData().points.length) freeDelete.showModal();
  });
  let freeShowShapes = false;
  // Canevas du contour libre : murs nommés A, B, C… avec leur longueur dès qu'elle est saisie.
  // Numéros d'angles seulement quand des diagonales sont à mesurer (contour non orthogonal).
  // Ouvertures posées sur le plan : un trait épais sur le mur, à sa distance réelle (ou centré si
  // la distance n'est pas relevée). Portes en orange, fenêtres en bleu clair.
  function openingMarks(r, points, lengths) {
    let html = '';
    for (const o of r.openings || []) {
      const i = String(o.wall || '').charCodeAt(4) - 65,
        a = points[i],
        b = points[(i + 1) % points.length],
        L = lengths[i];
      if (!a || !b || !(L > 0) || !(o.width > 0)) continue;
      const w = Math.min(o.width, L),
        start =
          Number.isFinite(o.offset) && o.offset >= 0 ? Math.min(o.offset, L - w) : (L - w) / 2,
        t0 = start / L,
        t1 = (start + w) / L,
        at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        [x1, y1] = at(t0),
        [x2, y2] = at(t1),
        door = /porte/i.test(o.type);
      html +=
        '<line class="plan-opening' +
        (door ? ' door' : ' window') +
        '" x1="' +
        x1 +
        '" y1="' +
        y1 +
        '" x2="' +
        x2 +
        '" y2="' +
        y2 +
        '"><title>' +
        esc(o.type + ' ' + fmt(o.width) + ' m' + (o.qty > 1 ? ' × ' + o.qty : '')) +
        '</title></line>';
    }
    return html;
  }
  // Contour à angles droits entièrement coté : le croquis est remis à l'échelle des mesures, pour
  // que le plan de la pièce soit juste (réutilisable tel quel dans un rapport de visite).
  function toScale(r) {
    const data = r.free,
      pts = data?.points || [];
    const ortho = pts.every((p, i) => {
      const b = pts[(i + 1) % pts.length];
      return p.x === b.x || p.y === b.y;
    });
    if (!data?.closed || !ortho) return;
    const g = C.geometry({ ...r, h: 1 });
    if (g.error || !g.freeExact) return;
    // Marche le long des directions du croquis avec les longueurs mesurées (même ordre d'angles).
    const walk = [[0, 0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i],
        b = pts[i + 1],
        d = Math.hypot(b.x - a.x, b.y - a.y) || 1,
        last = walk.at(-1);
      walk.push([
        last[0] + ((b.x - a.x) / d) * pts[i].length,
        last[1] + ((b.y - a.y) / d) * pts[i].length,
      ]);
    }
    const xs = walk.map((p) => p[0]),
      ys = walk.map((p) => p[1]),
      minX = Math.min(...xs),
      minY = Math.min(...ys),
      spanX = Math.max(...xs) - minX || 1,
      spanY = Math.max(...ys) - minY || 1,
      k = Math.min(520 / spanX, 300 / spanY),
      ox = (600 - spanX * k) / 2,
      oy = (360 - spanY * k) / 2;
    walk.forEach(([x, y], i) => {
      pts[i].x = Math.round(ox + (x - minX) * k);
      pts[i].y = Math.round(oy + (y - minY) * k);
    });
  }
  // Pièce encore vide, en rectangle par défaut : le plan sert directement de zone de dessin.
  function blankRoom(r) {
    return r.shape === 'rect' && !C.quadMode(r) && !(r.l > 0) && !(r.w > 0);
  }
  function gridMarkup() {
    return '<defs><pattern id="mw-free-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="var(--line)" stroke-opacity="0.6" stroke-width="1"/></pattern></defs><rect x="-70" y="-24" width="740" height="408" fill="url(#mw-free-grid)" pointer-events="none"/>';
  }
  function drawFreeCanvas(r) {
    const data = freeData(),
      points = data.points,
      layout = C.freeLayout(r);
    const ortho = points.every((p, i) => {
      const b = points[(i + 1) % points.length];
      return p.x === b.x || p.y === b.y;
    });
    const numbered = data.closed && !ortho;
    const cx = points.reduce((a, p) => a + p.x, 0) / (points.length || 1),
      cy = points.reduce((a, p) => a + p.y, 0) / (points.length || 1);
    let html =
      gridMarkup() +
      '<' +
      (data.closed ? 'polygon' : 'polyline') +
      ' points="' +
      points.map((p) => p.x + ',' + p.y).join(' ') +
      '" fill="' +
      (data.closed ? 'var(--sel-soft)' : 'none') +
      '" stroke="var(--brand)" stroke-width="3" stroke-linejoin="round"/>';
    if (numbered)
      for (const key of layout.diagonals) {
        const [a, b] = key.split('-').map(Number);
        html +=
          '<line x1="' +
          points[a].x +
          '" y1="' +
          points[a].y +
          '" x2="' +
          points[b].x +
          '" y2="' +
          points[b].y +
          '" stroke="var(--sub)" stroke-dasharray="5 5"/>';
      }
    points.forEach((p, i) => {
      const b = points[(i + 1) % points.length];
      if (!(data.closed || i < points.length - 1)) return;
      const mx = (p.x + b.x) / 2,
        my = (p.y + b.y) / 2,
        len = Math.hypot(b.x - p.x, b.y - p.y) || 1;
      let nx = -(b.y - p.y) / len,
        ny = (b.x - p.x) / len;
      if (nx * (mx - cx) + ny * (my - cy) < 0) [nx, ny] = [-nx, -ny];
      const label = String.fromCharCode(65 + i) + (p.length > 0 ? '  ' + fmt(p.length) + ' m' : '');
      const vertical = Math.abs(nx) > 0.7;
      html +=
        '<text class="free-wall" x="' +
        (mx + nx * (vertical ? 12 : 18)) +
        '" y="' +
        (my + ny * 18 + 5) +
        '" text-anchor="' +
        (vertical ? (nx > 0 ? 'start' : 'end') : 'middle') +
        '">' +
        esc(label) +
        '</text>';
    });
    if (data.closed) {
      const pts = points.map((p) => [p.x, p.y]);
      html += wallStateMarkup(r, C.measure(r), pts);
      html += openingMarks(
        r,
        pts,
        points.map((p) => p.length),
      );
    }
    points.forEach((p, i) => {
      html +=
        '<circle data-free-point="' +
        i +
        '" cx="' +
        p.x +
        '" cy="' +
        p.y +
        '" r="' +
        (numbered ? 10 : 7) +
        '" fill="' +
        (i === freeSelected ? 'var(--brand)' : 'var(--panel)') +
        '" stroke="var(--brand)" stroke-width="2"/>' +
        (numbered
          ? '<text x="' +
            p.x +
            '" y="' +
            (p.y + 4) +
            '" text-anchor="middle" style="pointer-events:none;font-size:11px;fill:var(--ink)">' +
            (i + 1) +
            '</text>'
          : '');
    });
    q('#mw-free-canvas').innerHTML = html;
    return { ortho, numbered, layout };
  }
  function renderFreeEditor(r) {
    if (freeRoomId !== r.id) {
      freeSelected = -1;
      freeDrag = null;
      freeRoomId = r.id;
      freeShowShapes = false;
    }
    q('#mw-free-editor').hidden = r.shape !== 'free';
    q('#mw-shapes').hidden = false;
    // Le plan de la pièce EST le dessin : contour libre, ou pièce encore vide (on trace
    // directement dedans). Le plan calculé n'apparaît que pour les autres formes mesurées.
    const board = r.shape === 'free' || blankRoom(r);
    q('#mw-free-board').hidden = !board;
    q('.plan-box .plan').hidden = board;
    q('#mw-draw-shape').hidden = board || r.shape === 'facade';
    if (r.shape !== 'free') {
      if (!board) return;
      q('#mw-free-canvas').innerHTML = gridMarkup();
      ['#mw-free-close', '#mw-free-insert', '#mw-free-remove', '#mw-free-redraw', '#mw-free-other']
        .map(q)
        .forEach((n) => (n.hidden = true));
      freeGridOption.hidden = freeGridHelp.hidden = true;
      q('#mw-free-status').textContent =
        'Tracez la pièce ici d’un seul trait, au doigt ou à la souris : l’appli redresse les murs. Ou saisissez simplement longueur et largeur.';
      return;
    }
    const data = freeData(),
      points = data.points,
      layout = C.freeLayout(r);
    // Contour à angles droits : les longueurs suffisent, les diagonales sont inutiles.
    const ortho = points.every((p, i) => {
      const b = points[(i + 1) % points.length];
      return p.x === b.x || p.y === b.y;
    });
    drawFreeCanvas(r);
    freeGridOption.hidden = data.closed || !points.length;
    freeGridHelp.hidden = data.closed;
    q('#mw-shapes').hidden = data.closed && !freeShowShapes;
    q('#mw-free-other').hidden = !data.closed || freeShowShapes;
    q('#mw-free-close').hidden = data.closed || !points.length;
    q('#mw-free-close').disabled = points.length < 3;
    q('#mw-free-insert').hidden = freeSelected < 0 || points.length < 2 || points.length >= 16;
    q('#mw-free-remove').hidden = freeSelected < 0 || freeSelected >= points.length;
    q('#mw-free-status').textContent = data.closed
      ? 'Saisissez la longueur de chaque mur. Touchez un angle pour le déplacer.'
      : points.length
        ? 'Cliquez pour placer les angles suivants, puis fermez le contour. 16 angles maximum.'
        : 'Tracez la forme de la pièce d’un seul trait, au doigt ou à la souris : l’appli redresse les murs et ferme le contour. Ou cliquez angle par angle.';
    q('#mw-free-redraw').hidden = !points.length;
    q('#mw-free-lengths').innerHTML = data.closed
      ? points
          .map(
            (p, i) =>
              '<label>Mur ' +
              String.fromCharCode(65 + i) +
              (ortho ? '' : ' · ' + (i + 1) + ' → ' + (((i + 1) % points.length) + 1)) +
              ' (m)<input id="mw-free-wall-' +
              i +
              '" data-free-length="' +
              i +
              '" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal" value="' +
              (p.length || '') +
              '"></label>',
          )
          .join('')
      : '';
    q('#mw-free-diagonals').innerHTML = data.closed
      ? layout.diagonals
          .map((key) => {
            const [a, b] = key.split('-').map(Number);
            return (
              '<label>Diagonale ' +
              (a + 1) +
              ' ↔ ' +
              (b + 1) +
              ' (m)<input data-free-diagonal="' +
              key +
              '" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal" value="' +
              (data.diagonals?.[key] || '') +
              '"></label>'
            );
          })
          .join('')
      : '';
    q('#mw-free-diagonal-wrap').hidden = !data.closed || !layout.diagonals.length || ortho;
  }
  function freeSvgPosition(event) {
    const svg = q('#mw-free-canvas'),
      matrix = svg.getScreenCTM();
    if (!matrix) return null;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const snap = q('#mw-free-snap').checked,
      position = (v, max) =>
        snap
          ? Math.max(
              freeGridStep,
              Math.min(max - freeGridStep, Math.round(v / freeGridStep) * freeGridStep),
            )
          : Math.max(15, Math.min(max - 15, v));
    return { x: position(p.x, 600), y: position(p.y, 360) };
  }
  q('#mw-free-canvas').addEventListener('pointerdown', (event) => {
    if (ctx().r.shape !== 'free') {
      if (!blankRoom(ctx().r)) return;
      ctx().r.free = { points: [], closed: false, diagonals: {} };
    }
    const p = freeSvgPosition(event);
    if (!p) return;
    const data = freeData(),
      hit = event.target.closest('[data-free-point]');
    if (hit) {
      freeSelected = +hit.dataset.freePoint;
      freeDrag = { index: freeSelected, start: p, moved: false, before: snapshot() };
      event.currentTarget.setPointerCapture(event.pointerId);
      renderFreeEditor(ctx().r);
    } else if (!data.closed && !data.points.length) {
      // Premier appui : si le doigt glisse, c'est un tracé ; sinon un angle est posé (mode
      // clic) au relâchement. Rien n'est redessiné pendant le geste : sur tablette, un message
      // qui apparaît au-dessus déplaçait le plan sous le doigt et faussait le tracé.
      const canvas = event.currentTarget;
      if (event.pointerType !== 'mouse') event.preventDefault();
      // Repère figé au début du tracé : un message qui décale la page pendant le geste ne
      // déforme pas le dessin.
      const ctm = canvas.getScreenCTM();
      freeStroke = {
        raw: [freeRawPosition(event)],
        inverse: ctm ? ctm.inverse() : null,
        first: p,
      };
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Événement synthétique sans pointeur actif : pas de capture nécessaire.
      }
    } else if (!data.closed) {
      if (data.points.length >= 16) {
        message('16 angles maximum.', true);
        return;
      }
      freeChange((d) => {
        d.points.push({ ...p, length: 0 });
        freeSelected = d.points.length - 1;
      });
    }
  });
  // Tracé à main levée : on garde le trait brut, puis MetreCore.sketchPolygon le redresse.
  let freeStroke = null;
  function freeRawPosition(event, inverse = null) {
    const matrix = inverse ? null : q('#mw-free-canvas').getScreenCTM();
    if (!inverse && !matrix) return [0, 0];
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      inverse || matrix.inverse(),
    );
    return [Math.max(0, Math.min(600, p.x)), Math.max(0, Math.min(360, p.y))];
  }
  function drawStroke() {
    const svg = q('#mw-free-canvas');
    let path = svg.querySelector('.free-stroke');
    if (!path) {
      path = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      path.setAttribute('class', 'free-stroke');
      svg.appendChild(path);
    }
    path.setAttribute('points', freeStroke.raw.map((p) => p.join(',')).join(' '));
  }
  function endFreeStroke(event) {
    if (!freeStroke) return false;
    const { raw, first } = freeStroke;
    freeStroke = null;
    const length = raw.reduce(
      (a, p, i) => (i ? a + Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]) : 0),
      0,
    );
    if (length < 40) {
      // Simple clic : premier angle posé.
      q('#mw-free-canvas .free-stroke')?.remove();
      freeChange((d) => {
        ctx().r.shape = 'free';
        d.points.push({ ...first, length: 0 });
        freeSelected = 0;
      });
      return true;
    }
    // Tablette : un geste interrompu par le système (pointercancel) garde le tracé déjà fait.
    const poly = C.sketchPolygon(raw);
    if (!poly) {
      freeChange((d) => {
        d.points = [];
        freeSelected = -1;
      });
      message(
        'Forme non reconnue : retracez le contour d’un seul trait, en revenant au point de départ.',
        true,
      );
      return true;
    }
    mutate(() => {
      const r = ctx().r;
      r.shape = 'free';
      const data = freeData();
      invalidateFree();
      data.points = poly.map(([x, y]) => ({ x, y, length: 0 }));
      data.closed = true;
      data.diagonals = {};
      r.openings = r.openings.filter((o) => o.wall.charCodeAt(4) - 65 < poly.length);
      freeSelected = -1;
      ensureRoom(r);
    });
    // Au doigt, pas de clavier qui surgit et fait sauter la page : les longueurs sont juste
    // sous le plan, on les touche quand on veut. À la souris, le curseur va dans le premier mur.
    if (event.pointerType === 'mouse') q('#mw-free-lengths input')?.focus();
    message(
      'Contour redressé : ' +
        poly.length +
        ' murs (A à ' +
        String.fromCharCode(64 + poly.length) +
        '). Saisissez leurs longueurs.',
    );
    return true;
  }
  q('#mw-draw-shape').addEventListener('click', () =>
    requestAnimationFrame(() =>
      q('#mw-free-canvas').scrollIntoView({ block: 'center', behavior: 'smooth' }),
    ),
  );
  q('#mw-free-other').addEventListener('click', () => {
    freeShowShapes = true;
    render();
  });
  q('#mw-free-redraw').addEventListener('click', () =>
    freeChange((d) => {
      d.points = [];
      d.closed = false;
      d.diagonals = {};
      freeSelected = -1;
    }),
  );
  q('#mw-free-canvas').addEventListener('pointermove', (event) => {
    if (freeStroke) return;
    if (!freeDrag) return;
    const p = freeSvgPosition(event);
    if (!p) return;
    if (Math.hypot(p.x - freeDrag.start.x, p.y - freeDrag.start.y) < 2 && !freeDrag.moved) return;
    freeDrag.moved = true;
    Object.assign(freeData().points[freeDrag.index], p);
    invalidateFree();
    renderFreeEditor(ctx().r);
  });
  function endFreeDrag() {
    if (!freeDrag) return;
    const { moved, before } = freeDrag;
    freeDrag = null;
    if (moved)
      mutate(
        () => {
          freeData().diagonals = {};
        },
        render,
        before,
      );
  }
  // Le tracé suit le doigt même s'il sort du plan ou si le plan bouge : écoute sur la fenêtre.
  window.addEventListener('pointermove', (event) => {
    if (!freeStroke) return;
    freeStroke.raw.push(freeRawPosition(event, freeStroke.inverse));
    drawStroke();
  });
  window.addEventListener('pointerup', (e) => {
    if (freeStroke) endFreeStroke(e);
  });
  window.addEventListener('pointercancel', (e) => {
    if (freeStroke) endFreeStroke(e);
  });
  q('#mw-free-canvas').addEventListener('pointerup', (e) => endFreeStroke(e) || endFreeDrag());
  q('#mw-free-canvas').addEventListener('pointercancel', (e) => endFreeStroke(e) || endFreeDrag());
  q('#mw-free-editor').addEventListener('input', (event) =>
    mutate(
      () => {
        const el = event.target,
          data = freeData();
        if (el.dataset.freeLength !== undefined)
          data.points[+el.dataset.freeLength].length = C.draftNumber(el.value);
        else if (el.dataset.freeDiagonal)
          data.diagonals[el.dataset.freeDiagonal] = C.draftNumber(el.value);
        else return;
        invalidateFree();
        ensureRoom(ctx().r);
        toScale(ctx().r);
      },
      (...args) => {
        refreshMeasurements(...args);
        drawFreeCanvas(ctx().r);
      },
    ),
  );
  function renderFreePlan(r, m, svg, width) {
    const g = C.geometry({ ...r, h: 1 }),
      draft = r.free?.points || [],
      source = g.error ? draft.map((p) => [p.x, p.y]) : g.points;
    if (!source.length) {
      svg.innerHTML =
        '<text x="' +
        width / 2 +
        '" y="120" text-anchor="middle">Dessinez le contour à gauche</text>';
      q('#mw-perimeter').textContent = '';
      return;
    }
    const minX = Math.min(...source.map((p) => p[0])),
      minY = Math.min(...source.map((p) => p[1])),
      spanX = Math.max(...source.map((p) => p[0])) - minX || 1,
      spanY = Math.max(...source.map((p) => p[1])) - minY || 1;
    const scale = Math.min((width - 170) / spanX, 140 / spanY),
      ox = (width - spanX * scale) / 2,
      oy = 60;
    const points = source.map((p) => [ox + (p[0] - minX) * scale, oy + (p[1] - minY) * scale]);
    svg.innerHTML =
      '<text x="' +
      width / 2 +
      '" y="20" text-anchor="middle">' +
      (g.freeExact
        ? 'Plan défini par les mesures'
        : g.freeFit
          ? 'Contour ajusté · angles estimés'
          : 'Croquis · non à l’échelle') +
      '</text><' +
      (r.free?.closed ? 'polygon' : 'polyline') +
      ' class="outline" points="' +
      points.map((p) => p.join(',')).join(' ') +
      '"/>';
    // Murs « A · 5,00 m » à l'extérieur du contour ; numéros d'angles seulement s'il reste des
    // diagonales à mesurer (contour qui n'est pas à angles droits).
    const cx = points.reduce((a, p) => a + p[0], 0) / points.length,
      cy = points.reduce((a, p) => a + p[1], 0) / points.length,
      lengths = draft.map((p) => p.length);
    let html = '';
    points.forEach((p, i) => {
      if (!g.freeExact && r.free?.closed)
        html +=
          '<text x="' +
          p[0] +
          '" y="' +
          (p[1] - 8) +
          '" class="plan-corner" text-anchor="middle">' +
          (i + 1) +
          '</text>';
      const b = points[(i + 1) % points.length];
      if (!r.free?.closed && i === points.length - 1) return;
      const mx = (p[0] + b[0]) / 2,
        my = (p[1] + b[1]) / 2,
        len = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
      let nx = -(b[1] - p[1]) / len,
        ny = (b[0] - p[0]) / len;
      if (nx * (mx - cx) + ny * (my - cy) < 0) [nx, ny] = [-nx, -ny];
      const vertical = Math.abs(nx) > 0.7;
      html +=
        '<text x="' +
        (mx + nx * (vertical ? 10 : 14)) +
        '" y="' +
        (my + ny * 14 + 4) +
        '" text-anchor="' +
        (vertical ? (nx > 0 ? 'start' : 'end') : 'middle') +
        '">' +
        String.fromCharCode(65 + i) +
        (lengths[i] > 0 ? ' · ' + fmt(lengths[i]) + ' m' : '') +
        '</text>';
    });
    svg.innerHTML += html;
    q('#mw-perimeter').textContent = m.error
      ? 'Complétez le contour et les longueurs.'
      : 'Périmètre mesuré : ' + fmt(m.perimeter) + ' m';
  }

  let heightWall = 'wallA';
  const heightEditor = document.createElement('details');
  heightEditor.id = 'mw-height-details';
  heightEditor.className = 'advanced';
  heightEditor.innerHTML =
    '<summary>Hauteurs particulières par mur</summary><p class="field-help">Pour un mur dont le haut monte ou descend en ligne droite. Choisissez le mur, puis relevez les hauteurs à ses deux extrémités. Le plafond incliné se renseigne dans « Plafond incliné / mansardé ».</p><label>Mur à mesurer<select id="mw-height-wall"></select></label><label class="check"><input id="mw-height-custom" type="checkbox">Saisir les hauteurs de ce mur</label><div id="mw-height-fields" hidden><div class="l-wall-inputs"><label>Hauteur au début H1 (m)<input id="mw-wall-height-start" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal"></label><label>Hauteur à la fin H2 (m)<input id="mw-wall-height-end" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal"></label></div><svg id="mw-wall-elevation" viewBox="0 0 440 220" role="img" aria-label="Mur vu de face, hauteur H1 au début et H2 à la fin" style="width:100%;max-height:250px"></svg><p class="field-help" id="mw-height-orientation"></p><p class="field-help">Sans cette option, le mur utilise la hauteur générale. Désactiver l’option conserve les ouvertures et les revêtements.</p></div>';
  q('#mw-h').closest('label').after(heightEditor);
  const offsetField = document.createElement('label');
  offsetField.id = 'mw-opening-offset-wrap';
  offsetField.hidden = true;
  offsetField.innerHTML =
    'Distance depuis le début H1 du mur (m)<input id="mw-opening-offset" type="number" min="0" max="100000" step="0.01" inputmode="decimal"><span class="field-help">Mesurez horizontalement de l’extrémité H1 au bord le plus proche de l’ouverture. Saisissez 0 si elle commence au bord du mur.</span>';
  q('#mw-opening-form .opening-fields').after(offsetField);
  function openingSlope() {
    return C.wallProfile(ctx().r, q('#mw-opening-wall').value).sloped;
  }
  function renderWallHeights(r) {
    heightEditor.hidden = r.shape === 'circle';
    if (r.shape === 'circle') return;
    const g = C.geometry({ ...r, h: 1 });
    if (g.error) {
      q('#mw-height-wall').innerHTML = '';
      q('#mw-height-custom').disabled = true;
      q('#mw-height-fields').hidden = true;
      return;
    }
    const keys = g.lengths.map((_, i) => C.wallKey(i));
    if (!keys.includes(heightWall)) heightWall = keys[0];
    q('#mw-height-wall').innerHTML = keys
      .map((k) => '<option value="' + k + '">Mur ' + k.slice(4) + '</option>')
      .join('');
    q('#mw-height-wall').value = heightWall;
    q('#mw-height-custom').disabled = false;
    const custom = r.wallHeights?.[heightWall];
    q('#mw-height-custom').checked = !!custom;
    q('#mw-height-fields').hidden = !custom;
    if (!custom) return;
    q('#mw-wall-height-start').value = custom[0] || '';
    q('#mw-wall-height-end').value = custom[1] || '';
    const index = heightWall.charCodeAt(4) - 65,
      length = g.lengths[index],
      valid = custom.every((h) => h > 0),
      h1 = valid ? custom[0] : 2,
      h2 = valid ? custom[1] : 3,
      scale = Math.min(180 / length, 120 / Math.max(h1, h2)),
      x = (440 - length * scale) / 2,
      y = 170;
    q('#mw-wall-elevation').innerHTML =
      '<polygon points="' +
      [
        [x, y],
        [x, y - h1 * scale],
        [x + length * scale, y - h2 * scale],
        [x + length * scale, y],
      ]
        .map((p) => p.join(','))
        .join(' ') +
      '" fill="var(--soft)" stroke="var(--brand)" stroke-width="2"/><g stroke="var(--sub)" fill="none"><path d="M' +
      (x - 12) +
      ' ' +
      y +
      'V' +
      (y - h1 * scale) +
      ' M' +
      (x - 17) +
      ' ' +
      y +
      'h10 M' +
      (x - 17) +
      ' ' +
      (y - h1 * scale) +
      'h10 M' +
      (x + length * scale + 12) +
      ' ' +
      y +
      'V' +
      (y - h2 * scale) +
      ' M' +
      (x + length * scale + 7) +
      ' ' +
      y +
      'h10 M' +
      (x + length * scale + 7) +
      ' ' +
      (y - h2 * scale) +
      'h10"/></g><text x="12" y="100" fill="var(--ink)" style="font-size:13px"><tspan x="12">H1 · Début</tspan><tspan x="12" dy="22">' +
      (custom[0] > 0 ? fmt(custom[0]) + ' m' : 'À saisir') +
      '</tspan></text><text x="428" y="100" fill="var(--ink)" text-anchor="end" style="font-size:13px"><tspan x="428">H2 · Fin</tspan><tspan x="428" dy="22">' +
      (custom[1] > 0 ? fmt(custom[1]) + ' m' : 'À saisir') +
      '</tspan></text><text x="220" y="200" text-anchor="middle" fill="var(--ink)" style="font-size:12px">Mur ' +
      heightWall.slice(4) +
      ' · ' +
      fmt(length) +
      ' m' +
      (!valid ? ' · schéma indicatif' : '') +
      '</text>';
    q('#mw-height-orientation').textContent =
      r.shape === 'facade'
        ? 'Vue de face : H1 à gauche, H2 à droite.'
        : 'Suivez le contour du plan dans l’ordre des murs : H1 au début du mur ' +
          heightWall.slice(4) +
          ', H2 à sa fin' +
          (r.shape === 'free'
            ? ' (angle ' + (index + 1) + ' → ' + (((index + 1) % keys.length) + 1) + ')'
            : '') +
          '.';
  }
  q('#mw-height-wall').addEventListener('change', (e) => {
    heightWall = e.target.value;
    renderWallHeights(ctx().r);
  });
  q('#mw-height-custom').addEventListener('change', (e) =>
    mutate(() => {
      const r = ctx().r;
      r.wallHeights ||= {};
      if (e.target.checked) r.wallHeights[heightWall] = [0, 0];
      else delete r.wallHeights[heightWall];
    }),
  );
  ['start', 'end'].forEach((key, i) =>
    q('#mw-wall-height-' + key).addEventListener('input', (e) =>
      mutate(() => {
        ctx().r.wallHeights[heightWall][i] = C.draftNumber(e.target.value);
      }, refreshMeasurements),
    ),
  );

  let ceilingKey = 'ceiling1';
  const ceilingEditor = document.createElement('details');
  ceilingEditor.id = 'mw-ceiling-details';
  ceilingEditor.className = 'advanced';
  ceilingEditor.innerHTML =
    '<summary>Plafond incliné / mansardé</summary><label class="check"><input id="mw-ceiling-enabled" type="checkbox">Mesurer un plafond en pente</label><p class="field-help">Choisissez le dessin qui ressemble à votre pièce. Pour deux pentes, relevez chaque côté séparément : leurs dimensions peuvent être différentes.</p><div id="mw-ceiling-fields" hidden><label>Partie du plafond à mesurer<select id="mw-ceiling-select"></select></label><div class="actions"><button id="mw-ceiling-add" type="button">+ Ajouter une autre partie</button><button id="mw-ceiling-remove" type="button" class="icon-action" aria-label="Supprimer ce pan" title="Supprimer ce pan">×</button></div><div id="mw-ceiling-panel-fields"><details class="pan-limits"><summary>Nom et type de cette partie</summary><label>Nom de cette partie<input id="mw-pan-name" maxlength="120"></label><label>Cette partie est…<select id="mw-pan-kind"><option value="sloped">En pente (rampant)</option><option value="horizontal">Plate (horizontale)</option></select></label></details><div id="mw-pan-guide" class="pan-guide"></div><div class="l-wall-inputs"><label><span class="measure-number">2</span> De l’avant au fond (m)<input id="mw-pan-length" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal"></label><label><span class="measure-number">1</span> <span id="mw-pan-width-label">Largeur le long de la pente (m)</span><input id="mw-pan-width" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal"></label></div><details class="pan-limits"><summary>Quelles formes sont prises en charge ?</summary><p class="field-help">Parties rectangulaires uniquement. Les fenêtres de toit et les parties triangulaires restent à ajouter.</p></details><p id="mw-pan-area" class="field-help"></p></div><p id="mw-ceiling-total" class="field-help"></p></div>';
  heightEditor.after(ceilingEditor);
  let ceilingGuideKey = null,
    ceilingGuideStep = 0;
  const ceilingChoices = document.createElement('div');
  ceilingChoices.id = 'mw-ceiling-choices';
  ceilingChoices.innerHTML =
    '<p class="field-help">À quoi ressemble le plafond ?</p><div class="ceiling-presets"><button type="button" data-ceiling-preset="1"><svg viewBox="0 0 160 90" aria-hidden="true"><path d="M20 75V50L140 20V75Z"/><path class="roof" d="M20 50L140 20"/></svg>Une pente</button><button type="button" data-ceiling-preset="2"><svg viewBox="0 0 160 90" aria-hidden="true"><path d="M20 75V50L80 15L140 50V75Z"/><path class="roof" d="M20 50L80 15L140 50"/></svg>Deux pentes</button></div>';
  q('#mw-ceiling-fields').before(ceilingChoices);
  const ceilingSides = document.createElement('div');
  ceilingSides.id = 'mw-ceiling-sides';
  ceilingSides.className = 'ceiling-sides';
  q('#mw-ceiling-fields').prepend(ceilingSides);
  const ceilingGuideActions = document.createElement('div');
  ceilingGuideActions.className = 'actions';
  ceilingGuideActions.id = 'mw-ceiling-guide-actions';
  ceilingGuideActions.innerHTML =
    '<button id="mw-ceiling-guide-back" type="button">← Mesure précédente</button><button id="mw-ceiling-guide-next" type="button" class="primary">Continuer</button>';
  q('#mw-pan-area').before(ceilingGuideActions);
  function chooseCeilingPart(key) {
    ceilingKey = key;
    ceilingGuideKey = null;
    renderCeiling(ctx().r);
  }
  ceilingChoices.addEventListener('click', (event) => {
    const button = event.target.closest('[data-ceiling-preset]');
    if (!button) return;
    mutate(() => {
      const r = ctx().r;
      r.ceiling ||= { enabled: false, panels: [] };
      const untouched =
        r.ceiling.panels.length <= 1 && r.ceiling.panels.every((p) => !p.length && !p.width);
      if (r.ceiling.panels.length && !untouched) {
        r.ceiling.enabled = true;
        return;
      }
      r.ceiling.enabled = true;
      const count = +button.dataset.ceilingPreset;
      while (r.ceiling.panels.length < count) addCeilingPanel();
      r.ceiling.panels.forEach((p, i) => {
        p.kind = 'sloped';
        p.name = count === 1 ? 'Pente du plafond' : i === 0 ? 'Pente gauche' : 'Pente droite';
      });
      ceilingKey = r.ceiling.panels[0].key;
      ceilingGuideKey = null;
    });
  });
  ceilingSides.addEventListener('click', (event) => {
    const button = event.target.closest('[data-ceiling-side]');
    if (button) chooseCeilingPart(button.dataset.ceilingSide);
  });
  q('#mw-ceiling-guide-back').addEventListener('click', () => {
    ceilingGuideStep = Math.max(0, ceilingGuideStep - 1);
    renderCeiling(ctx().r);
  });
  q('#mw-ceiling-guide-next').addEventListener('click', () => {
    if (ceilingGuideStep === 2) {
      ceilingGuideStep = 0;
      renderCeiling(ctx().r);
      return;
    }
    const field = q(ceilingGuideStep === 0 ? '#mw-pan-width' : '#mw-pan-length');
    if (!Number.isFinite(+field.value) || +field.value <= 0 || +field.value > 100000) {
      message('Renseignez cette mesure avant de continuer.', true);
      field.focus();
      return;
    }
    ceilingGuideStep++;
    renderCeiling(ctx().r);
    if (ceilingGuideStep === 1) q('#mw-pan-length').focus();
  });
  function renderCeilingNavigation(r) {
    const panels = r.ceiling?.panels || [];
    ceilingChoices.hidden = panels.length > 0;
    q('#mw-ceiling-enabled').closest('label').hidden = !panels.length;
    ceilingSides.innerHTML =
      '<p class="field-help">Choisissez la partie à mesurer :</p>' +
      panels
        .map(
          (p) =>
            '<button type="button" data-ceiling-side="' +
            p.key +
            '" aria-pressed="' +
            (p.key === ceilingKey) +
            '">' +
            esc(p.name) +
            '<small>' +
            (C.panelArea(p) === null ? 'À compléter' : fmt(C.panelArea(p)) + ' m²') +
            '</small></button>',
        )
        .join('');
    q('#mw-ceiling-select').closest('label').hidden = true;
  }
  function renderGuidedPan(p) {
    const key = ctx().r.id + ':' + p.key;
    if (ceilingGuideKey !== key) {
      ceilingGuideKey = key;
      ceilingGuideStep = 0;
    }
    const slope = p.kind === 'sloped',
      step = ceilingGuideStep,
      panels = C.ceilingPanels(ctx().r),
      double = panels.length === 2 && panels.every((p) => p.kind === 'sloped'),
      right = double && panels[1].key === p.key;
    q('#mw-pan-width').closest('label').hidden = step !== 0;
    q('#mw-pan-length').closest('label').hidden = step !== 1;
    q('#mw-ceiling-guide-back').hidden = step === 0;
    q('#mw-ceiling-guide-next').textContent =
      step === 0
        ? 'Continuer · deuxième mesure →'
        : step === 1
          ? 'Valider cette partie'
          : 'Modifier les mesures';
    const title =
      step === 0
        ? slope
          ? '1. Mesurez du bas au haut de la pente'
          : '1. Mesurez la largeur de cette partie'
        : step === 1
          ? '2. Mesurez de l’avant au fond de la pièce'
          : 'Cette partie est mesurée';
    const instruction =
      step === 0
        ? slope
          ? 'Suivez le trait vert avec votre mètre, directement contre le plafond.'
          : 'Mesurez la largeur du rectangle sur le plafond.'
        : step === 1
          ? 'Mesurez la longueur de cette même partie, de l’avant jusqu’au fond.'
          : panels.length > 1
            ? 'Vous pouvez choisir l’autre partie ci-dessus.'
            : 'Les mesures sont enregistrées. Passez ensuite aux ouvertures et aux surfaces.';
    const roof = double ? 'M75 125L220 45L365 125' : slope ? 'M75 125L365 45' : 'M75 70H365';
    const selected = double ? (right ? 'M220 45L365 125' : 'M75 125L220 45') : roof;
    const section =
      '<text x="220" y="22" text-anchor="middle">Pièce vue de côté</text><path d="M75 ' +
      (slope ? 125 : 70) +
      'V185H365V' +
      (slope ? (double ? 125 : 45) : 70) +
      '" fill="none" stroke="var(--sub)"/><path d="' +
      roof +
      '" fill="none" stroke="var(--line)" stroke-width="5"/><path d="' +
      selected +
      '" fill="none" stroke="var(--brand)" stroke-width="7"/><text x="220" y="210" text-anchor="middle" class="diagram-sub">Sol</text>';
    const depth =
      '<text x="220" y="22" text-anchor="middle">La même partie, de l’avant au fond</text><polygon points="70,170 175,65 365,65 260,170" fill="var(--soft)" stroke="var(--sub)"/><path d="M70 170L175 65" stroke="var(--brand)" stroke-width="7"/><text x="55" y="195">Avant</text><text x="155" y="47">Fond</text><text x="270" y="210" text-anchor="middle" class="diagram-sub">Longueur de la partie choisie</text>';
    q('#mw-pan-guide').innerHTML =
      '<p><strong>' +
      esc(p.name) +
      ' · ' +
      title +
      '</strong></p>' +
      (step < 2
        ? '<svg viewBox="0 0 440 235" role="img" aria-label="' +
          esc(title) +
          '">' +
          (step === 0 ? section : depth) +
          '</svg>'
        : '') +
      '<p class="field-help">' +
      instruction +
      '</p>' +
      (step < 2
        ? '<p class="diagram-sub">Dessin de repérage, sans échelle. Chaque côté a ses propres mesures.</p>'
        : '');
  }

  function activeCeilingPanel() {
    return ctx().r.ceiling?.panels.find((p) => p.key === ceilingKey);
  }
  function addCeilingPanel() {
    const r = ctx().r;
    r.ceiling ||= { enabled: true, panels: [] };
    if (r.ceiling.panels.length >= 16) throw Error('16 pans maximum par pièce.');
    const key = Array.from({ length: 16 }, (_, i) => 'ceiling' + (i + 1)).find(
      (k) => !r.ceiling.panels.some((p) => p.key === k),
    );
    r.ceiling.panels.push({
      key,
      name: 'Partie ' + key.slice(7),
      kind: 'sloped',
      length: 0,
      width: 0,
    });
    r.surfaces[key] = C.copy(r.surfaces.ceiling || { zones: [C.zone()] });
    if (ctx().p.uxDefaults === U.policy) U.neutralizeSurface(r.surfaces[key]);
    ceilingKey = key;
  }
  function renderCeiling(r) {
    renderCeilingNavigation(r);
    ceilingEditor.hidden = r.shape === 'facade';
    q('#mw-ceiling-enabled').checked = !!r.ceiling?.enabled;
    q('#mw-ceiling-fields').hidden = !r.ceiling?.enabled;
    if (!r.ceiling?.enabled) return;
    const panels = r.ceiling.panels;
    if (!panels.some((p) => p.key === ceilingKey)) ceilingKey = panels[0]?.key;
    q('#mw-ceiling-select').innerHTML = panels
      .map(
        (p) =>
          '<option value="' +
          p.key +
          '">' +
          esc(p.name) +
          ' · ' +
          (C.panelArea(p) === null ? 'à mesurer' : fmt(C.panelArea(p)) + ' m²') +
          '</option>',
      )
      .join('');
    q('#mw-ceiling-select').value = ceilingKey || '';
    q('#mw-ceiling-add').disabled = panels.length >= 16;
    q('#mw-ceiling-remove').disabled = !panels.length;
    q('#mw-ceiling-panel-fields').hidden = !panels.length;
    const p = panels.find((p) => p.key === ceilingKey);
    if (p) {
      renderGuidedPan(p);
      q('#mw-pan-name').value = p.name;
      q('#mw-pan-kind').value = p.kind;
      q('#mw-pan-length').value = p.length || '';
      q('#mw-pan-width').value = p.width || '';
      q('#mw-pan-width-label').textContent =
        p.kind === 'sloped' ? 'Du bas au haut, contre la pente (m)' : 'Largeur de cette partie (m)';
      q('#mw-pan-area').textContent =
        C.panelArea(p) === null
          ? 'Complétez les deux mesures pour obtenir les m².'
          : fmt(p.length) +
            ' × ' +
            fmt(p.width) +
            ' = ' +
            fmt(C.panelArea(p)) +
            ' m² pour cette partie';
    }
    const m = C.measure(r);
    q('#mw-ceiling-total').textContent =
      'Total plafond et rampants : ' +
      fmt(m.ceilingArea) +
      ' m². Les supports et revêtements se règlent pour chaque pan à l’étape Surfaces.';
  }
  q('#mw-ceiling-enabled').addEventListener('change', (e) =>
    mutate(() => {
      const r = ctx().r;
      r.ceiling ||= { enabled: false, panels: [] };
      r.ceiling.enabled = e.target.checked;
      if (r.ceiling.enabled && !r.ceiling.panels.length) addCeilingPanel();
    }),
  );
  q('#mw-ceiling-add').addEventListener('click', () => mutate(addCeilingPanel));
  q('#mw-ceiling-select').addEventListener('change', (e) => {
    ceilingKey = e.target.value;
    ceilingGuideKey = null;
    renderCeiling(ctx().r);
  });
  for (const field of ['length', 'width'])
    q('#mw-pan-' + field).addEventListener('input', (e) =>
      mutate(() => {
        activeCeilingPanel()[field] = C.draftNumber(e.target.value);
      }, refreshMeasurements),
    );
  q('#mw-pan-name').addEventListener('change', (e) =>
    mutate(() => {
      const name = e.target.value.trim();
      if (!name) throw Error('Renseignez le nom du pan.');
      activeCeilingPanel().name = name;
    }),
  );
  q('#mw-pan-kind').addEventListener('change', (e) =>
    mutate(() => (activeCeilingPanel().kind = e.target.value)),
  );
  const ceilingDelete = document.createElement('dialog');
  ceilingDelete.id = 'mw-ceiling-delete';
  ceilingDelete.className = 'delete-dialog';
  ceilingDelete.innerHTML =
    '<h3>Supprimer ce pan ?</h3><p>Ses dimensions et son revêtement seront retirés. Vous pourrez annuler cette suppression avec la flèche de retour.</p><div class="delete-actions"><button id="mw-ceiling-delete-cancel">Annuler</button><button id="mw-ceiling-delete-confirm">Supprimer</button></div>';
  root.appendChild(ceilingDelete);
  q('#mw-ceiling-remove').addEventListener('click', () => ceilingDelete.showModal());
  q('#mw-ceiling-delete-cancel').addEventListener('click', () => ceilingDelete.close());
  q('#mw-ceiling-delete-confirm').addEventListener('click', () => {
    ceilingDelete.close();
    mutate(() => {
      const { p, b, f, r } = ctx();
      lastDeleted = {
        kind: 'ceilingPan',
        ids: { pid: p.id, bid: b.id, fid: f.id, rid: r.id },
        item: {
          name: activeCeilingPanel().name,
          panel: C.copy(activeCeilingPanel()),
          index: r.ceiling.panels.findIndex((p) => p.key === ceilingKey),
          surface: C.copy(r.surfaces[ceilingKey]),
        },
      };
      r.ceiling.panels = r.ceiling.panels.filter((p) => p.key !== ceilingKey);
      delete r.surfaces[ceilingKey];
    });
  });

  const validationDialog = document.createElement('dialog');
  validationDialog.id = 'mw-validation-dialog';
  validationDialog.className = 'delete-dialog';
  validationDialog.setAttribute('aria-labelledby', 'mw-validation-title');
  validationDialog.setAttribute('aria-describedby', 'mw-validation-list');
  validationDialog.innerHTML =
    '<h3 id="mw-validation-title">Des champs restent à compléter</h3><ul id="mw-validation-list"></ul><div class="delete-actions"><button id="mw-validation-close" class="primary" type="button">Compléter les champs</button></div>';
  root.appendChild(validationDialog);
  let validationFocus = null;
  // Ouvre l'onglet et l'éditeur qui portent le problème, renvoie le champ à compléter.
  function revealIssue(first) {
    if (first.step) setTab(first.step);
    qa('[aria-invalid="true"]').forEach((n) => n.removeAttribute('aria-invalid'));
    if (first.surface) {
      zoneWall = first.surface;
      editorOpen = true;
      renderSurfaces(ctx().r, C.measure(ctx().r));
    }
    if (first.panel || first.field === '#mw-ceiling-add') {
      ceilingKey = first.panel;
      ceilingEditor.open = true;
      renderCeiling(ctx().r);
      if (first.panel) {
        ceilingGuideKey = null;
        renderCeiling(ctx().r);
        first.field = '#mw-pan-width';
      }
    }
    if (first.wall) {
      heightWall = first.wall;
      heightEditor.open = true;
      renderWallHeights(ctx().r);
    }
    const target =
      first.field ||
      (first.surface
        ? '[data-zone-field="' + first.zoneField + '"][data-zone-index="' + first.index + '"]'
        : null);
    let el = target ? q(target) : q('#mw-tab-' + first.step);
    if (!el) el = q('#mw-zone-wall');
    if (el?.closest('details')) el.closest('details').open = true;
    return el;
  }
  function showStepAlert(errors) {
    const first = errors[0];
    validationFocus = revealIssue(first);
    for (const error of errors) {
      if (error.field) q(error.field)?.setAttribute('aria-invalid', 'true');
    }
    if (validationFocus?.matches('input')) validationFocus.setAttribute('aria-invalid', 'true');
    q('#mw-validation-list').innerHTML = errors
      .map((e) => '<li>' + esc(e.message) + '</li>')
      .join('');
    if (!validationDialog.open) validationDialog.showModal();
    q('#mw-validation-close').focus();
  }
  q('#mw-validation-close').addEventListener('click', () => validationDialog.close());
  validationDialog.addEventListener('close', () => {
    validationFocus?.focus();
    validationFocus?.scrollIntoView({ block: 'center' });
  });
  root.addEventListener('input', (e) => e.target.removeAttribute('aria-invalid'));
  function openingFormIssues() {
    const errors = [];
    for (const [key, label] of [
      ['width', 'Largeur de l’ouverture'],
      ['height', 'Hauteur de l’ouverture'],
      ['bottom', 'Hauteur depuis le sol (0 si au sol)'],
      ['qty', 'Quantité'],
    ]) {
      const n = q('#mw-opening-' + key),
        v = Number(n.value);
      if (
        !n.value.trim() ||
        !Number.isFinite(v) ||
        v > 100000 ||
        (key === 'bottom' ? v < 0 : v <= 0) ||
        (key === 'qty' && !Number.isInteger(v))
      )
        errors.push({
          step: 'openings',
          field: '#mw-opening-' + key,
          message: label + ' : renseignez une valeur valide.',
        });
    }
    if (openingSlope() && !q('#mw-opening-offset').value.trim())
      errors.push({
        step: 'openings',
        field: '#mw-opening-offset',
        message: 'Renseignez la distance depuis le début H1 du mur.',
      });
    return errors;
  }
  function requestTab(value) {
    rememberOpening();
    message('');
    setTab(value);
    renderOpeningPlan();
    const main = q('main');
    if (main && value !== 'summary') main.scrollTop = 0;
    return true;
  }
  // Bas de page : pièce suivante de l'étage, ou fin de visite vers le Bureau.
  function nextRoomOf() {
    const { f, r } = ctx();
    if (!f || !r) return null;
    const i = f.rooms.findIndex((x) => x.id === r.id);
    return f.rooms[i + 1] || null;
  }
  function renderNextRoom() {
    const next = nextRoomOf();
    q('#mw-next-room').textContent = next ? next.name + ' →' : 'Terminer la visite → Bureau';
    q('#mw-add-next-room').hidden = !!next;
  }
  q('#mw-next-room').addEventListener('click', () => {
    const next = nextRoomOf(),
      { b, f } = ctx();
    if (next) {
      navigate(b.id, f.id, next.id);
      const main = q('main');
      if (main) main.scrollTop = 0;
      requestTab('geometry');
    } else openLeave();
  });
  // ── 0.20.0 (AvG) : « Avant de quitter le chantier » ─────────────────────────────────────
  // En fin de visite : ce qui manque, pièce par pièce, en liens qui mènent au champ, les pièces
  // sans photo, et la sauvegarde au même endroit. Rien n'est bloquant.
  const leave = document.createElement('dialog');
  leave.id = 'mw-leave-dialog';
  leave.className = 'delete-dialog leave-dialog';
  leave.setAttribute('aria-labelledby', 'mw-leave-title');
  root.append(leave);
  document.addEventListener(
    'click',
    (e) => {
      if (leave.open && e.target.closest('#mw-leave-dialog [data-fix]')) leave.close();
    },
    true,
  );
  leave.addEventListener('click', (e) => {
    if (e.target.closest('[data-leave-go]')) {
      leave.close();
      goStep('bureau');
    } else if (e.target.closest('[data-leave-stay]')) leave.close();
  });
  function leaveRows(p) {
    const rows = [];
    for (const b of p.buildings)
      for (const f of b.floors)
        for (const r of f.rooms) {
          const st = roomState(r),
            asks = [];
          if (!st.complete) asks.push([st.reason, null]);
          else
            for (const l of C.devisRoomLines(p, b, f, r))
              if (/^À /.test(l.categorie) && l.cible?.manque === 'revetement')
                asks.push([l.libelle + ' : revêtement ?', l.cible]);
          if (smokeMissing(p, r)) asks.push(['enfumage ?', SMOKE_CIBLE]);
          rows.push({ b, f, r, asks, photos: (r.photos || []).length });
        }
    return rows;
  }
  function openLeave() {
    const { p } = ctx();
    if (!p) return;
    const rows = leaveRows(p),
      backup = needsBackup(p);
    if (!backup && departDone(p) && rows.every((x) => !x.asks.length && x.photos))
      return goStep('bureau');
    const several = p.buildings.length > 1 || p.buildings.some((b) => b.floors.length > 1);
    leave.innerHTML =
      '<h3 id="mw-leave-title">Avant de quitter le chantier</h3><p class="muted">Ce qui manque encore, pièce par pièce. Touchez un lien pour y aller.</p><ul class="leave-list">' +
      rows
        .map(
          (x) =>
            '<li class="' +
            (x.asks.length ? 'is-todo' : 'is-ok') +
            '"><span class="leave-room"><span class="dot" aria-hidden="true"></span>' +
            esc(x.r.name) +
            (several && x.f.name ? ' <small>' + esc(x.f.name) + '</small>' : '') +
            '</span><span class="leave-asks">' +
            [
              ...x.asks.map(
                ([text, cible]) =>
                  '<button type="button" class="link-action fix-link cursor-interaction"' +
                  fixAttrs(x.b, x.f, x.r, cible) +
                  '>' +
                  esc(text) +
                  '</button>',
              ),
              x.photos
                ? '<span class="muted">' +
                  x.photos +
                  ' photo' +
                  (x.photos > 1 ? 's' : '') +
                  '</span>'
                : '<button type="button" class="link-action fix-link cursor-interaction"' +
                  fixAttrs(x.b, x.f, x.r, null) +
                  '>aucune photo</button>',
              x.asks.length ? '' : '<span class="leave-ok">complet</span>',
            ]
              .filter(Boolean)
              .join(' · ') +
            '</span></li>',
        )
        .join('') +
      '</ul>' +
      '<fieldset class="leave-check"><legend>Avant de partir</legend>' +
      departItems(p)
        .map(
          ([k, label]) =>
            '<label class="check cursor-interaction"><input type="checkbox" data-depart="' +
            k +
            '"' +
            (p.depart?.[k] ? ' checked' : '') +
            '>' +
            esc(label) +
            '</label>',
        )
        .join('') +
      '</fieldset>' +
      (backup
        ? '<p class="leave-backup">Ce relevé n’est enregistré que sur cet appareil. <button type="button" data-export-dossier class="primary cursor-interaction">Sauvegarder relevé + photos</button></p>'
        : '') +
      '<div class="delete-actions"><button type="button" data-leave-stay class="cursor-interaction">Rester sur la visite</button><button type="button" data-leave-go class="' +
      (backup ? '' : 'primary ') +
      'cursor-interaction">Aller au Bureau' +
      (rows.some((x) => x.asks.length) ? ' quand même' : '') +
      ' →</button></div>';
    leave.showModal();
  }
  // ── 0.23.0 (AvG) : relevés d'humidité, seulement en dégât des eaux ───────────────────────
  // Un relevé = le mur (ou le sol, le plafond) et la valeur en % de l'humidimètre. Pas de
  // hauteur, pas de seuil, pas de point de référence, rien d'obligatoire. Numérotés dans
  // l'ordre de saisie, posés sur le plan, repris dans le Bureau, le rapport et les CSV.
  let humSurface = 'wallA';
  const pct = (v) => String(Math.round(v * 10) / 10).replace('.', ',') + ' %';
  function humSurfaces(r) {
    const g = C.geometry({ ...r, h: 1 });
    const walls = g.error ? 4 : g.lengths.length;
    return [
      ...Array.from({ length: walls }, (_, i) => C.wallKey(i)),
      ...(r.shape === 'facade' ? [] : ['floor', 'ceiling']),
    ];
  }
  function renderHumidite(r) {
    const list = r.humidite || [],
      keys = humSurfaces(r);
    if (!keys.includes(humSurface)) humSurface = keys[0];
    q('#mw-hum-list').innerHTML = list.length
      ? '<table class="hum-table"><thead><tr><th>N°</th><th>Où</th><th class="number">Valeur</th><th><span class="sr-only">Retirer</span></th></tr></thead><tbody>' +
        list
          .map(
            (x, i) =>
              '<tr><td><span class="hum-num">' +
              (i + 1) +
              '</span></td><td>' +
              esc(C.humiditeLabel(x.surface)) +
              '</td><td class="number"><b>' +
              esc(pct(x.valeur)) +
              '</b></td><td class="number"><button type="button" class="link-action cursor-interaction" data-hum-remove="' +
              esc(x.id) +
              '" aria-label="Retirer le relevé ' +
              (i + 1) +
              '">✕</button></td></tr>',
          )
          .join('') +
        '</tbody></table>'
      : '<p class="muted items-empty">Aucun relevé dans cette pièce.</p>';
    q('#mw-hum-surfaces').innerHTML = keys
      .map(
        (k) =>
          '<button type="button" class="chip cursor-interaction" data-hum-surface="' +
          k +
          '" aria-pressed="' +
          (k === humSurface) +
          '">' +
          esc(/^wall/.test(k) ? k.slice(4) : C.humiditeLabel(k)) +
          '</button>',
      )
      .join('');
    q('#mw-hum-add').disabled = list.length >= C.MAX_HUMIDITE;
  }
  function addHumidite() {
    const input = q('#mw-hum-value'),
      raw = input.value.trim().replace(',', '.'),
      v = Number(raw);
    if (!raw || !Number.isFinite(v) || v < 0 || v > 1000) {
      message('Tapez la valeur lue sur l’humidimètre (en %).', true);
      input.focus();
      return;
    }
    const r = ctx().r;
    if (
      mutate(() => {
        if ((r.humidite || []).length >= C.MAX_HUMIDITE)
          throw Error('100 relevés au plus par pièce.');
        r.humidite = [
          ...(r.humidite || []),
          { id: C.item().id, surface: humSurface, valeur: Math.round(v * 10) / 10 },
        ];
      })
    ) {
      input.value = '';
      input.focus();
    }
  }
  q('#mw-hum-add').addEventListener('click', addHumidite);
  q('#mw-hum-value').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    addHumidite();
  });
  q('#mw-pane-humidite').addEventListener('click', (e) => {
    const pick = e.target.closest('[data-hum-surface]');
    if (pick) {
      humSurface = pick.dataset.humSurface;
      renderHumidite(ctx().r);
      q('#mw-hum-value').focus();
      return;
    }
    const del = e.target.closest('[data-hum-remove]');
    if (del) {
      const r = ctx().r;
      mutate(() => (r.humidite = (r.humidite || []).filter((x) => x.id !== del.dataset.humRemove)));
    }
  });
  // Points sur le plan : sur le mur, répartis s'il y en a plusieurs, légèrement à l'intérieur ;
  // sol et plafond au centre (plafond en cercle vide). Numéros = ordre de saisie.
  function humidityMarkup(r, svg) {
    const list = r.humidite || [];
    if (!list.length) return '';
    const outline = svg.querySelector('polygon.outline');
    if (!outline?.points) return '';
    let pts = Array.from(outline.points, (p) => [p.x, p.y]);
    if (pts.length > 1 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1])
      pts = pts.slice(0, -1);
    if (pts.length < 3) return '';
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length,
      cy = pts.reduce((a, p) => a + p[1], 0) / pts.length,
      count = {},
      seen = {};
    list.forEach((x) => (count[x.surface] = (count[x.surface] || 0) + 1));
    const mid = list.filter((x) => !/^wall/.test(x.surface)).length;
    let centre = 0;
    return list
      .map((x, i) => {
        const k = x.surface,
          j = (seen[k] = (seen[k] || 0) + 1) - 1;
        let px, py;
        if (/^wall/.test(k)) {
          const w = k.charCodeAt(4) - 65;
          if (w >= pts.length) return '';
          const a = pts[w],
            b = pts[(w + 1) % pts.length],
            t = (j + 1) / (count[k] + 1),
            len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          let nx = -(b[1] - a[1]) / len,
            ny = (b[0] - a[0]) / len;
          px = a[0] + (b[0] - a[0]) * t;
          py = a[1] + (b[1] - a[1]) * t;
          if (nx * (cx - px) + ny * (cy - py) < 0) [nx, ny] = [-nx, -ny];
          px += nx * 13;
          py += ny * 13;
        } else {
          px = cx + (centre++ - (mid - 1) / 2) * 24;
          py = cy + 24;
        }
        return (
          '<g class="hum-pt' +
          (k === 'ceiling' ? ' is-ceiling' : '') +
          '" aria-hidden="true"><circle cx="' +
          px.toFixed(1) +
          '" cy="' +
          py.toFixed(1) +
          '" r="9"/><text x="' +
          px.toFixed(1) +
          '" y="' +
          (py + 4).toFixed(1) +
          '" text-anchor="middle">' +
          (i + 1) +
          '</text></g>'
        );
      })
      .join('');
  }
  // ── 0.26.0 (AvG) : suspicion plomb ou amiante, sur n'importe quel dossier ───────────────
  // Une suspicion = plomb ou amiante, sur une surface ou toute la pièce, avec la suite à donner
  // (rapport déjà reçu, diagnostic à demander, labo à envoyer). Rien d'obligatoire.
  let suspEdit = null,
    suspPhotoTag = '';
  function pollutionHint(construction) {
    if (construction === 'Avant 1949')
      return 'Bâtiment d’avant 1949 : <b>pense au plomb</b> (peintures) et <b>à l’amiante</b> avant de déposer.';
    if (construction === '1949 à 1997')
      return 'Bâtiment d’avant juillet 1997 : <b>pense à l’amiante</b> avant de déposer (colles, dalles, enduits, conduits).';
    return '';
  }
  const suspTag = (x) =>
    '<span class="susp-tag is-' +
    (x.polluant === 'Plomb' ? 'plomb' : 'amiante') +
    '">' +
    esc(x.polluant) +
    '</span>';
  const suspValeur = (x) =>
    x.valeur === null || x.valeur === undefined
      ? ''
      : x.valeur.toLocaleString('fr-FR', { maximumFractionDigits: 2 }).replace(/\u202f/g, ' ') +
        (x.polluant === 'Plomb' ? ' µg/m²' : '');
  // Texte court : « Dalles + colle · Labo à envoyer », « Rapport déjà reçu · Positif 2 400 µg/m² ».
  const suspText = (x) =>
    [x.materiau, x.suite, [x.resultat, suspValeur(x)].filter(Boolean).join(' ')]
      .filter(Boolean)
      .map(esc)
      .join(' · ');
  // Pastilles sous la ligne d'une surface (Surfaces) : la suspicion reste visible.
  // Murs repliés : toutes les suspicions posées sur un mur remontent sur la ligne « Murs ».
  const suspRow = (r, key, anyWall = false) => {
    const html = suspBadges(r, key, anyWall);
    return html ? '<div class="surface-susp">' + html + '</div>' : '';
  };
  const suspBadges = (r, key, anyWall = false) =>
    (r.suspicions || [])
      .filter(
        (x) =>
          x.ou === key ||
          (x.ou === 'walls' && /^wall/.test(key)) ||
          (anyWall && /^wall/.test(x.ou)),
      )
      .map(
        (x) =>
          '<span class="susp-tag is-' +
          (x.polluant === 'Plomb' ? 'plomb' : 'amiante') +
          '">' +
          esc(x.polluant) +
          ' suspecté' +
          (anyWall && /^wall[A-Z]$/.test(x.ou) ? ' · mur ' + x.ou.slice(4) : '') +
          (x.suite && !x.resultat ? ' · ' + esc(x.suite.toLowerCase()) : '') +
          (x.resultat ? ' · ' + esc(x.resultat.toLowerCase()) : '') +
          '</span> ',
      )
      .join('');
  function suspPlaces(r) {
    const m = C.measure(r),
      walls = (m.error ? [] : m.rows).filter((x) => /^wall/.test(x.key)).map((x) => x.key);
    return [
      'piece',
      ...(r.shape === 'facade' ? [] : ['floor']),
      ...(walls.length > 1 ? ['walls'] : []),
      ...(walls.length
        ? walls
        : r.shape === 'facade'
          ? ['wallA']
          : ['wallA', 'wallB', 'wallC', 'wallD']),
      ...(r.shape === 'facade' ? [] : ['ceiling']),
    ];
  }
  const suspChips = (field, values, current, label = (v) => v) =>
    values
      .map(
        (v) =>
          '<button type="button" class="chip cursor-interaction" data-susp-set="' +
          field +
          '" data-value="' +
          esc(v) +
          '" aria-pressed="' +
          (v === current) +
          '">' +
          esc(label(v)) +
          '</button>',
      )
      .join('');
  function renderSusp(r) {
    const box = q('#mw-susp');
    if (!box || !r) return;
    const list = r.suspicions || [],
      hint = pollutionHint(C.missionOf(ctx().p).construction);
    if (suspEdit && !list.some((x) => x.id === suspEdit)) suspEdit = null;
    const x = list.find((y) => y.id === suspEdit);
    box.innerHTML =
      '<div class="susp-head"><h4>Suspicion plomb / amiante</h4><span class="susp-add">' +
      C.POLLUANTS.map(
        (v) =>
          '<button type="button" class="quiet cursor-interaction" data-susp-new="' +
          v +
          '"' +
          (list.length >= C.MAX_SUSPICIONS ? ' disabled' : '') +
          '>+ ' +
          v +
          '</button>',
      ).join('') +
      '</span></div>' +
      (hint ? '<p class="pollution-hint">' + hint + '</p>' : '') +
      (list.length
        ? '<ul class="susp-list">' +
          list
            .map(
              (y) =>
                '<li' +
                (y.id === suspEdit ? ' class="is-open"' : '') +
                '><button type="button" class="susp-line cursor-interaction" data-susp-open="' +
                esc(y.id) +
                '" aria-expanded="' +
                (y.id === suspEdit) +
                '">' +
                suspTag(y) +
                ' <b>' +
                esc(C.suspicionOuLabel(y.ou)) +
                '</b> <span>' +
                (suspText(y) || '<i>suite à préciser</i>') +
                '</span></button><button type="button" class="link-action cursor-interaction" data-susp-remove="' +
                esc(y.id) +
                '" aria-label="Retirer la suspicion">✕</button></li>',
            )
            .join('') +
          '</ul>'
        : '') +
      (x
        ? '<div class="susp-edit is-' +
          (x.polluant === 'Plomb' ? 'plomb' : 'amiante') +
          '" id="mw-susp-edit"><div class="dde-row"><span>Quoi</span><div class="chips">' +
          suspChips('polluant', C.POLLUANTS, x.polluant) +
          '</div></div><div class="dde-row"><span>Où</span><div class="chips">' +
          suspChips('ou', suspPlaces(r), x.ou, (k) =>
            /^wall[A-Z]$/.test(k) ? k.slice(4) : C.suspicionOuLabel(k),
          ) +
          '</div></div><label>Matériau (facultatif)<input data-susp-field="materiau" maxlength="120" value="' +
          esc(x.materiau) +
          '" placeholder="Ex. : dalles + colle, peinture des huisseries" autocomplete="off"></label><div class="dde-row"><span>Suite</span><div class="chips">' +
          suspChips('suite', C.SUSPICION_SUITES, x.suite) +
          '</div></div>' +
          (x.suite === 'Rapport déjà reçu' || x.resultat || x.valeur !== null
            ? '<div class="dde-row"><span>Résultat</span><div class="chips">' +
              suspChips('resultat', C.SUSPICION_RESULTATS, x.resultat) +
              '</div></div>' +
              (x.polluant === 'Plomb' || x.valeur !== null
                ? '<label class="hum-value">Valeur du labo (facultatif)<span><input data-susp-field="valeur" type="number" min="0" step="any" inputmode="decimal" value="' +
                  (x.valeur === null ? '' : x.valeur) +
                  '" autocomplete="off"> ' +
                  (x.polluant === 'Plomb' ? 'µg/m²' : '') +
                  '</span></label>'
                : '')
            : '') +
          '<div class="susp-actions"><button type="button" class="cursor-interaction" data-susp-photo>📷 Photo du matériau</button><button type="button" class="primary cursor-interaction" data-susp-close>OK</button></div></div>'
        : '');
  }
  q('#mw-susp').addEventListener('click', (e) => {
    const r = ctx().r;
    if (!r) return;
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.suspNew) {
      const id = C.item().id;
      mutate(() => {
        if ((r.suspicions || []).length >= C.MAX_SUSPICIONS)
          throw Error('50 suspicions au plus par pièce.');
        r.suspicions = [
          ...(r.suspicions || []),
          {
            id,
            polluant: d.suspNew,
            ou: 'piece',
            materiau: '',
            suite: '',
            resultat: '',
            valeur: null,
          },
        ];
        suspEdit = id;
      });
      return;
    }
    if (d.suspOpen) {
      suspEdit = suspEdit === d.suspOpen ? null : d.suspOpen;
      renderSusp(r);
      return;
    }
    if (d.suspRemove) {
      mutate(() => (r.suspicions = (r.suspicions || []).filter((x) => x.id !== d.suspRemove)));
      return;
    }
    if (d.suspClose !== undefined) {
      suspEdit = null;
      renderSusp(r);
      return;
    }
    const x = (r.suspicions || []).find((y) => y.id === suspEdit);
    if (!x) return;
    if (d.suspPhoto !== undefined) {
      suspPhotoTag = /^(floor|ceiling|wall[A-Z])$/.test(x.ou) ? x.ou : '';
      photoBtn.click();
      return;
    }
    if (d.suspSet) {
      const field = d.suspSet,
        value = field === 'polluant' || field === 'ou' || x[field] !== d.value ? d.value : '';
      mutate(() => {
        x[field] = value;
        if (field === 'polluant' && value !== 'Plomb' && x.suite !== 'Rapport déjà reçu')
          x.valeur = null;
      });
    }
  });
  q('#mw-susp').addEventListener('change', (e) => {
    const input = e.target.closest('[data-susp-field]'),
      r = ctx().r,
      x = (r?.suspicions || []).find((y) => y.id === suspEdit);
    if (!input || !x) return;
    if (input.dataset.suspField === 'materiau')
      mutate(() => (x.materiau = input.value.trim().slice(0, 120)));
    else {
      const raw = input.value.trim().replace(',', '.'),
        v = Number(raw);
      if (raw && (!Number.isFinite(v) || v < 0)) {
        message('Tapez le chiffre du rapport du labo.', true);
        return;
      }
      mutate(() => (x.valeur = raw ? v : null));
    }
  });
  // Toutes les suspicions du relevé, pour le Bureau et le départ du chantier.
  function allSuspicions(p) {
    const out = [];
    for (const b of p.buildings)
      for (const f of b.floors)
        for (const r of f.rooms) for (const x of r.suspicions || []) out.push({ b, f, r, x });
    return out;
  }
  // Départ du chantier (0.23.0, AvG) : rappel à cocher, jamais bloquant.
  const departItems = (p) =>
    [
      ['photos', 'Photos du sinistre prises'],
      ['taux', 'Relevés de taux d’humidité pris'],
      ['materiel', 'Tout le matériel récupéré'],
      ['suspicions', 'Suspicions plomb / amiante : photos prises et demande notée'],
    ].filter(
      ([k]) => (k !== 'taux' || isDde(p)) && (k !== 'suspicions' || allSuspicions(p).length),
    );
  const departDone = (p) => departItems(p).every(([k]) => p.depart?.[k]);
  leave.addEventListener('change', (e) => {
    const box = e.target.closest('[data-depart]');
    if (!box) return;
    const p = ctx().p;
    mutate(() => (p.depart = { ...(p.depart || {}), [box.dataset.depart]: box.checked }));
  });
  // ── 0.8.0 : Visite en deux colonnes (validé par AvG sur maquette) ─────────────────────────
  // À gauche les quatre blocs de saisie, à droite le plan de la pièce toujours visible avec ce
  // qui part au Bureau. Le nom de la pièce devient le titre, l'enfumage passe dans la bande.
  const visitGrid = document.createElement('div'),
    visitMain = document.createElement('div'),
    visitPlan = document.createElement('aside');
  visitGrid.className = 'visit-grid';
  visitMain.className = 'visit-main';
  visitPlan.className = 'visit-plan';
  visitPlan.id = 'mw-visit-plan';
  visitPlan.setAttribute('aria-label', 'Plan de la pièce');
  q('#mw-pane-geometry').before(visitGrid);
  visitGrid.append(visitMain, visitPlan);
  ALL_TABS.forEach((k) => visitMain.append(q('#mw-pane-' + k)));
  const planColumn = q('.plan-box').parentElement;
  visitPlan.append(...planColumn.children);
  planColumn.remove();
  const planPick = document.createElement('div');
  planPick.id = 'mw-plan-pick';
  planPick.className = 'plan-pick';
  q('#mw-plan').closest('.plan-box').append(planPick);
  const planLegend = document.createElement('p');
  planLegend.id = 'mw-plan-legend';
  planLegend.className = 'plan-legend';
  planLegend.innerHTML =
    '<span class="is-nettoyer">nettoyer</span><span class="is-deposer">déposer</span><span class="is-mixte">déposer une partie</span><span class="is-rien">rien</span><span class="is-todo">revêtement à préciser</span>';
  planPick.before(planLegend);
  const recap = document.createElement('div');
  recap.className = 'visit-recap';
  recap.innerHTML =
    '<h3>Ce qui part au Bureau</h3><dl id="mw-recap-lines"></dl><dl><div><dt>Plinthes (calculées)</dt><dd id="mw-recap-plinths">—</dd></div></dl>';
  visitPlan.append(recap);
  q('.room-title').prepend(q('#mw-room-name'));
  q('#mw-room-name').setAttribute('aria-label', 'Nom de la pièce');
  q('.room-identity').remove();
  q('.workspace-context .room-metrics').after(q('.smoke-block'));
  const prevRoom = document.createElement('button');
  prevRoom.type = 'button';
  prevRoom.id = 'mw-prev-room';
  prevRoom.className = 'cursor-interaction';
  prevRoom.textContent = '← Pièce précédente';
  q('#mw-next-room-bar').prepend(prevRoom);
  const roomPosition = document.createElement('span');
  roomPosition.id = 'mw-room-position';
  roomPosition.className = 'muted';
  q('#mw-next-room-bar').prepend(roomPosition);
  prevRoom.addEventListener('click', () => {
    const { b, f, r } = ctx();
    const i = f.rooms.findIndex((x) => x.id === r.id);
    if (i > 0) {
      navigate(b.id, f.id, f.rooms[i - 1].id);
      requestTab('geometry');
    }
  });
  // Onglet suivant, toujours au même endroit en bas : la visite se fait d'un bout à l'autre
  // sans défiler. Sur le dernier onglet, le bouton « pièce suivante » reprend la main.
  const nextTabButton = document.createElement('button');
  nextTabButton.type = 'button';
  nextTabButton.id = 'mw-next-tab';
  nextTabButton.className = 'primary cursor-interaction';
  q('#mw-next-room-bar').append(nextTabButton);
  nextTabButton.addEventListener('click', () =>
    requestTab(tabsNow()[Math.min(tabsNow().indexOf('notes'), tabsNow().indexOf(tab) + 1)]),
  );
  // --- Tablette tenue en vertical (0.14.0) ---------------------------------------------
  // Écran étroit : les étapes de la mission montent dans la ligne du logo (une ligne de moins).
  const narrow = window.matchMedia('(max-width: 900px)');
  function placeJourney() {
    const top = q('header.top'),
      journey = q('#mw-journey');
    if (!top || !journey) return;
    if (narrow.matches) {
      if (journey.parentElement !== top) top.insertBefore(journey, q('.top-actions'));
    } else if (journey.parentElement === top) top.after(journey);
    root.classList.toggle('is-narrow', narrow.matches);
    // 0.19.0 (AvG) : sur tablette, bâtiment et niveau se choisissent dans la pastille
    // « Maison · RDC ▾ » (ils prenaient une ligne entière en plus de la pastille).
    const place = q('.side-location'),
      organize = q('.side-panel-content .organize');
    if (place && organize) {
      if (narrow.matches) {
        if (place.parentElement !== organize) organize.querySelector('summary').after(place);
      } else if (place.parentElement === organize) q('#mw-tree').before(place);
    }
  }
  placeJourney();
  narrow.addEventListener?.('change', placeJourney);
  // Clavier « Suivant » sur les mesures (l'Entrée enchaîne déjà les champs).
  const markNext = () =>
    qa('input[type=number]:not([enterkeyhint])').forEach((n) =>
      n.setAttribute('enterkeyhint', 'next'),
    );
  markNext();
  new MutationObserver(markNext).observe(q('#mw-pane-geometry'), {
    childList: true,
    subtree: true,
  });
  // Clavier ouvert : l'appli cache le haut et la barre du bas, et garde le champ tapé visible
  // juste au-dessus du clavier, avec le plan au-dessus.
  const typing = (el) =>
    !!el &&
    root.contains(el) &&
    (el.tagName === 'TEXTAREA' ||
      (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'file'].includes(el.type)));
  let fullHeight = window.visualViewport?.height || window.innerHeight,
    fullWidth = window.innerWidth;
  function keyboardCheck() {
    const vv = window.visualViewport,
      h = Math.min(vv?.height || window.innerHeight, window.innerHeight);
    if (window.innerWidth !== fullWidth) {
      fullWidth = window.innerWidth;
      fullHeight = h;
    }
    const focused = typing(document.activeElement);
    if (!focused) fullHeight = Math.max(fullHeight, h);
    const open = narrow.matches && focused && fullHeight - h > 150;
    if (open === root.classList.contains('kb-open')) return;
    root.classList.toggle('kb-open', open);
    if (open) requestAnimationFrame(() => keepFieldVisible(document.activeElement));
  }
  function keepFieldVisible(el) {
    if (!el || !root.classList.contains('kb-open')) return;
    const box = el.closest('label') || el;
    box.scrollIntoView({ block: 'end' });
    window.scrollBy(0, 16);
  }
  window.visualViewport?.addEventListener('resize', keyboardCheck);
  window.addEventListener('resize', keyboardCheck);
  root.addEventListener('focusin', (e) => {
    keyboardCheck();
    if (root.classList.contains('kb-open')) requestAnimationFrame(() => keepFieldVisible(e.target));
    markWall(e.target);
  });
  root.addEventListener('focusout', () =>
    setTimeout(() => {
      keyboardCheck();
      markWall(document.activeElement);
    }, 60),
  );
  // Le mur en cours de saisie est marqué sur le plan.
  let wallInFocus = '';
  // Longueur = murs A et C, largeur = murs B et D (rectangle) ; sinon la lettre du champ.
  function wallOf(el) {
    if (el?.id === 'mw-l') return 'AC';
    if (el?.id === 'mw-w') return 'BD';
    const v = el?.dataset?.freeLength ?? el?.dataset?.lWall ?? el?.dataset?.quadWall;
    return v === undefined ? '' : String.fromCharCode(65 + Number(v));
  }
  function paintWall() {
    qa('#mw-plan text, #mw-free-canvas text').forEach((t) => {
      const s = t.textContent.trim(),
        on = [...wallInFocus].some((l) => s === l || (/^[A-Z][\s·]/.test(s) && s[0] === l));
      t.classList.toggle('wall-focus', on);
    });
  }
  function markWall(el) {
    const w = wallOf(el);
    if (w === wallInFocus) return;
    wallInFocus = w;
    paintWall();
  }
  ['#mw-plan', '#mw-free-canvas'].forEach((sel) => {
    const svg = q(sel);
    if (svg)
      new MutationObserver(() => wallInFocus && paintWall()).observe(svg, { childList: true });
  });
  // Entrée dans une mesure : champ suivant, puis onglet suivant après la hauteur.
  q('#mw-pane-geometry').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.type !== 'number') return;
    const fields = qa('#mw-pane-geometry input[type=number]').filter(
      (n) => n.offsetParent !== null && !n.disabled,
    );
    const i = fields.indexOf(e.target);
    if (i < 0) return;
    e.preventDefault();
    e.target.dispatchEvent(new Event('change', { bubbles: true }));
    if (i < fields.length - 1) fields[i + 1].focus();
    else requestTab('openings');
  });
  // Reprise en un toucher de la pièce précédente : rien n'est rempli d'office (AvG).
  const heightSuggest = document.createElement('div');
  heightSuggest.id = 'mw-suggest-height';
  heightSuggest.className = 'suggest-line';
  heightSuggest.hidden = true;
  q('.height-field').after(heightSuggest);
  const smokeSuggest = document.createElement('div');
  smokeSuggest.id = 'mw-suggest-smoke';
  smokeSuggest.className = 'suggest-line';
  smokeSuggest.hidden = true;
  q('#mw-smoke').after(smokeSuggest);
  // Pièce la plus proche avant celle-ci (même niveau) qui a déjà la valeur voulue.
  function previousWith(test) {
    const { f, r } = ctx();
    if (!f || !r) return null;
    const i = f.rooms.findIndex((x) => x.id === r.id);
    for (let j = i - 1; j >= 0; j--) if (test(f.rooms[j])) return f.rooms[j];
    return null;
  }
  function suggestButton(attr, value, text, from) {
    return (
      '<button type="button" data-suggest-' +
      attr +
      '="' +
      value +
      '" class="chip cursor-interaction">' +
      text +
      ' comme « ' +
      esc(from.name || 'pièce précédente') +
      ' »</button>'
    );
  }
  function renderSuggestions(r) {
    const hFrom =
      !(r.h > 0) && r.shape !== 'facade'
        ? previousWith((x) => x.h > 0 && x.shape !== 'facade')
        : null;
    heightSuggest.hidden = !hFrom;
    heightSuggest.innerHTML = hFrom
      ? suggestButton('height', hFrom.h, fmt(hFrom.h) + ' m', hFrom)
      : '';
    const sFrom =
      r.enfumage === undefined ? previousWith((x) => Number.isInteger(x.enfumage)) : null;
    smokeSuggest.hidden = !sFrom || !smokeShown(ctx().p, r);
    smokeSuggest.innerHTML = sFrom
      ? suggestButton('smoke', sFrom.enfumage, esc(C.ENFUMAGE[sFrom.enfumage]), sFrom)
      : '';
  }
  heightSuggest.addEventListener('click', (e) => {
    const b = e.target.closest('[data-suggest-height]');
    if (!b) return;
    q('#mw-h').value = b.dataset.suggestHeight;
    q('#mw-h').dispatchEvent(new Event('input', { bubbles: true }));
    q('#mw-h').dispatchEvent(new Event('change', { bubbles: true }));
  });
  smokeSuggest.addEventListener('click', (e) => {
    const b = e.target.closest('[data-suggest-smoke]');
    if (b) mutate(() => (ctx().r.enfumage = +b.dataset.suggestSmoke));
  });
  let pickedWall = null;
  function renderVisitAside(r) {
    visitPlan.hidden = !r;
    if (!r) return;
    visitGrid.style.setProperty(
      '--visit-sticky',
      (q('.workspace-context')?.offsetHeight || 140) + 12 + 'px',
    );
    const { f } = ctx(),
      i = f.rooms.findIndex((x) => x.id === r.id);
    prevRoom.hidden = i <= 0;
    roomPosition.textContent = 'Pièce ' + (i + 1) + ' sur ' + f.rooms.length;
    // 0.19.0 (AvG) : une ligne par surface et par action, comme au Bureau ; plus de total
    // « À nettoyer » qui additionnait sol, murs et plafond.
    const { p: rp, b: rb } = ctx(),
      recapLines = C.devisRoomLines(rp, rb, f, r).filter(
        (l) => l.categorie === 'À nettoyer' || l.categorie === 'À déposer',
      );
    q('#mw-recap-lines').innerHTML = recapLines.length
      ? recapLines
          .map(
            (l) =>
              '<div class="' +
              (l.categorie === 'À déposer' ? 'is-remove' : 'is-clean') +
              '"><dt>' +
              esc(l.libelle) +
              ' · ' +
              (l.categorie === 'À déposer' ? 'déposer' : 'nettoyer') +
              '</dt><dd>' +
              area(l.quantite === null ? NaN : l.quantite) +
              '</dd></div>',
          )
          .join('')
      : '<div class="is-empty"><dt>Rien à nettoyer ni à déposer pour l’instant</dt></div>';
    const pl = C.plinthes(r);
    q('#mw-recap-plinths').textContent = pl === null ? '—' : fmt(pl) + ' ml';
    if (pickedWall && !r.surfaces[pickedWall]) pickedWall = null;
    qa('[data-surface-key]').forEach((n) =>
      n.classList.toggle('is-picked', n.dataset.surfaceKey === pickedWall),
    );
    // 0.20.0 (AvG) : toucher un mur ouvre sa fiche : action, revêtement, + porte, + fenêtre.
    const pickedRow = pickedWall ? C.measure(r).rows?.find((x) => x.key === pickedWall) : null;
    q('#mw-plan-pick').classList.toggle('is-open', !!pickedRow);
    q('#mw-plan-pick').innerHTML = pickedRow
      ? '<div class="wall-card-head"><strong>' +
        esc(pickedRow.label) +
        '</strong> <span>' +
        area(pickedRow.zones.every((z) => z.valid) ? pickedRow.net : NaN) +
        '</span><button type="button" class="wall-card-close" data-plan-close aria-label="Fermer la fiche du mur">×</button></div>' +
        surfaceActionHtml(pickedRow).replace(/<div class="surface-parts"[\s\S]*$/, '') +
        '<button type="button" class="wall-card-finish' +
        (pickedRow.zones.some((z) => !z.finish) ? ' is-todo' : '') +
        '" data-plan-finish>' +
        esc(
          pickedRow.zones
            .map((z) => [z.support, z.finish].filter(Boolean).join(' · '))
            .filter(Boolean)
            .join(' / ') || 'Revêtement ?',
        ) +
        ' ›</button><div class="wall-card-add"><button type="button" data-plan-new="Porte">+ Porte</button><button type="button" data-plan-new="Fenêtre">+ Fenêtre</button></div>'
      : r.shape === 'facade' || blankRoom(r) || (r.shape === 'free' && !r.free?.closed)
        ? ''
        : 'Touchez un mur du plan pour régler son traitement ou y ajouter une porte ou une fenêtre.';
    q('#mw-plan-legend').hidden =
      r.shape === 'facade' || blankRoom(r) || (r.shape === 'free' && !r.free?.closed);
  }
  q('#mw-free-canvas').addEventListener('click', (e) => planPickClick(e));
  q('#mw-plan').addEventListener('click', (e) => planPickClick(e));
  function planPickClick(e) {
    const hit = e.target.closest('[data-plan-pick]');
    if (!hit) return;
    pickedWall = pickedWall === hit.dataset.planPick ? null : hit.dataset.planPick;
    // Ouverture en cours de saisie : le mur touché devient son mur (comme l'ancien repère).
    if (!q('#mw-opening-form').hidden && pickedWall) {
      q('#mw-opening-wall').value = pickedWall;
      rememberOpening();
      previewOpening();
    }
    render();
  }
  q('#mw-plan-pick').addEventListener('click', (e) => {
    const act = e.target.closest('[data-surface-action]');
    if (act) return setSurfaceAction(act.dataset.surfaceAction, act.dataset.value);
    if (e.target.closest('[data-plan-close]')) {
      pickedWall = null;
      return render();
    }
    if (e.target.closest('[data-plan-finish]')) {
      const key = pickedWall;
      requestTab('surfaces');
      supportPick = key;
      render();
      q('#mw-surfaces [data-support-pick="' + key + '"]')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    const add = e.target.closest('[data-plan-new]');
    if (add && pickedWall) {
      openOpening(add.dataset.planNew);
      q('#mw-opening-wall').value = pickedWall;
      q('#mw-opening-wall').dispatchEvent(new Event('change', { bubbles: true }));
      scrollToSection('openings');
      return;
    }
    if (e.target.closest('[data-plan-surface]')) scrollToSection('surfaces');
  });
  function scrollToSection(value) {
    requestTab(value);
  }

  function validateExport(p) {
    const pending = C.roomsIn(p).find((r) => openingDrafts[r.id]);
    if (pending && pending.id !== ctx().r?.id) {
      for (const b of p.buildings)
        for (const f of b.floors) if (f.rooms.includes(pending)) navigate(b.id, f.id, pending.id);
      setTab('openings');
    }
    if (!q('#mw-opening-form').hidden) {
      showStepAlert([
        {
          step: 'openings',
          field: '#mw-opening-submit',
          message: 'Une ouverture est en cours : ajoutez-la ou annulez sa saisie avant l’export.',
        },
      ]);
      return false;
    }
    for (const b of p.buildings)
      for (const f of b.floors)
        for (const r of f.rooms)
          for (const step of ['geometry', 'openings', 'surfaces']) {
            const errors = C.stepIssues(r, step);
            if (errors.length) {
              navigate(b.id, f.id, r.id);
              showStepAlert(errors.map((e) => ({ ...e, message: r.name + ' : ' + e.message })));
              return false;
            }
          }
    return true;
  }

  function smokeShown(p, r) {
    const s = C.missionOf(p).sinistres;
    return (
      !s.includes('Dégât des eaux') ||
      s.includes('Suies / incendie') ||
      Number.isInteger(r?.enfumage)
    );
  }
  // 0.18.0 (AvG) : sinistre classé incendie → rappel pour chaque pièce sans niveau d'enfumage,
  // en lien qui mène aux boutons du niveau. Jamais bloquant pour l'export.
  const SMOKE_CIBLE = { smoke: true },
    SMOKE_CLASS = ['s0', 's1', 's2', 's3', 's4'];
  const smokeMissing = (p, r) =>
    !Number.isInteger(r.enfumage) && C.missionOf(p).sinistres.includes('Suies / incendie');
  // ── 0.10.2 : tout ce qui est « à préciser » mène au champ (demande AvG) ─────────────────
  // Bonne pièce, bon onglet, éditeur ouvert, curseur dans le champ, champ surligné.
  function firstIssue(r) {
    for (const step of ['geometry', 'openings', 'surfaces']) {
      const e = C.stepIssues(r, step);
      if (e.length) return e[0];
    }
    if (!C.measure(r).valid)
      return { step: 'geometry', field: r.shape === 'free' ? '#mw-free-canvas' : '#mw-l' };
    for (const list of ['meubles', 'elements', 'items']) {
      const x = (r[list] || []).find((x) => x.qty === null);
      if (x) return cibleIssue(r, { list, id: x.id });
    }
    return null;
  }
  function cibleIssue(r, c) {
    if (c.smoke) return { field: '#mw-smoke button' };
    if (c.surface) {
      const z = r.surfaces?.[c.surface]?.zones?.[c.index || 0] || {};
      return {
        step: 'surfaces',
        surface: c.surface,
        index: c.index || 0,
        zoneField: !String(z.finish || '').trim() ? 'finish' : 'support',
      };
    }
    if (c.list === 'suspicions')
      return { step: 'surfaces', susp: c.id, field: '#mw-susp-edit [data-susp-set="suite"]' };
    if (c.list === 'meubles')
      return { step: 'mobilier', mob: c.id, field: '#mw-meubles [data-item-field="qty"]' };
    if (c.list)
      return {
        step: 'notes',
        field: '[data-item="' + CSS.escape(c.id) + '"] [data-item-field="qty"]',
      };
    return null;
  }
  function flashField(el) {
    if (!el) return;
    const box = el.closest('label, .item-row, .mob-edit, .smoke-block') || el;
    el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true });
    if (el.matches('input:not([type=checkbox]), textarea')) el.select?.();
    box.classList.remove('fix-flash');
    void box.offsetWidth;
    box.classList.add('fix-flash');
    setTimeout(() => box.classList.remove('fix-flash'), 2600);
  }
  function goFix(bid, fid, rid, cible) {
    if (bid) navigate(bid, fid, rid);
    if (currentStep() !== 'visite') goStep('visite');
    const r = ctx().r;
    if (!r) return;
    const issue = (cible && cibleIssue(r, cible)) || firstIssue(r) || { step: 'geometry' };
    if (issue.mob) {
      mobEdit = issue.mob;
      renderMobilier(r);
    }
    if (issue.susp) {
      suspEdit = issue.susp;
      renderSusp(r);
    }
    flashField(revealIssue(issue));
  }
  const fixAttrs = (b, f, r, cible) =>
    ' data-fix data-bid="' +
    b.id +
    '" data-fid="' +
    f.id +
    '" data-rid="' +
    r.id +
    '"' +
    (cible ? ' data-cible="' + esc(JSON.stringify(cible)) + '"' : '');
  root.addEventListener(
    'click',
    (e) => {
      const go = e.target.closest('[data-fix]');
      if (!go) return;
      e.preventDefault();
      e.stopPropagation();
      goFix(
        go.dataset.bid,
        go.dataset.fid,
        go.dataset.rid,
        go.dataset.cible ? JSON.parse(go.dataset.cible) : null,
      );
    },
    true,
  );
  function roomPill(m) {
    if (m.error) return '<span class="room-pill">à saisir</span>';
    if (!m.valid || m.estimated || m.warning)
      return '<span class="room-pill warn">à confirmer</span>';
    return '<span class="room-pill ok">complet</span>';
  }
  const SUN =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const MOON =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z"/></svg>';
  const darkQuery = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  // Affichage réellement visible : choix forcé, sinon réglage du système.
  function effectiveTheme() {
    const cur = window.MetreTheme ? window.MetreTheme.get() : 'auto';
    return cur === 'auto' ? (darkQuery?.matches ? 'dark' : 'light') : cur;
  }
  function renderTheme() {
    const cur = window.MetreTheme ? window.MetreTheme.get() : 'auto';
    document
      .querySelectorAll('[data-theme-choice]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeChoice === cur)));
    const dark = effectiveTheme() === 'dark',
      btn = q('#mw-theme-toggle');
    if (!btn) return;
    btn.querySelector('.theme-toggle-icon').innerHTML = dark ? SUN : MOON;
    btn.querySelector('.theme-toggle-text').textContent = dark ? 'Clair' : 'Sombre';
    btn.setAttribute(
      'aria-label',
      dark ? 'Passer en affichage clair' : 'Passer en affichage sombre',
    );
    btn.dataset.tooltip = dark ? 'Passer en clair' : 'Passer en sombre';
  }
  let askPlace = null;
  // Ouvre « Niveaux et bâtiments » sur le champ demandé : on demande le nom, sans l'imposer.
  function showPlaceFields(selector) {
    const box = q('.organize');
    if (box) box.open = true;
    q(selector).scrollIntoView({ block: 'nearest' });
    q(selector).focus();
  }
  // Niveaux nommés par une liste (Sous-sol, RDC, Combles…) ou « Autre » en texte libre. Le bâtiment
  // n'est qu'une option avancée (maison + dépendance, résidence) : rien ne suppose un immeuble.
  const FLOOR_PRESETS = [
    'Sous-sol',
    'Rez-de-chaussée',
    '1er étage',
    '2e étage',
    '3e étage',
    'Combles',
    'Extérieur',
  ];
  function renderPlacePanel() {
    const { p, b, f } = ctx();
    const preset = !f?.name || FLOOR_PRESETS.includes(f.name);
    const other = !!f && (floorOther || !preset);
    q('#mw-floor-preset').value = other ? '__autre' : f?.name || '';
    q('#mw-floor-preset').disabled = !f;
    q('.floor-other').hidden = !other;
    if (document.activeElement !== q('#mw-floor-name')) q('#mw-floor-name').value = f?.name || '';
    const several = (p?.buildings || []).length > 1;
    q('.editable-building').hidden = !several;
    q('#mw-copy-building').hidden = !several;
    q('#mw-delete-building').hidden = !several;
    q('#mw-delete-floor').hidden = (b?.floors || []).length < 2;
    q('.building-advanced .advanced-help').hidden = several;
    q('#mw-place-hint').textContent = [
      several ? placeLabel(p.buildings, b, 'Bâtiment') : '',
      f?.name || ((b?.floors || []).length > 1 ? placeLabel(b.floors, f, 'Niveau') : ''),
    ]
      .filter(Boolean)
      .join(' · ');
  }
  // Libellé affiché d'un bâtiment ou d'un étage sans nom (rien n'est enregistré).
  function placeLabel(list, x, kind) {
    return x?.name || kind + ' ' + ((list || []).indexOf(x) + 1);
  }
  function renderTree() {
    const { p, b, f } = ctx();
    q('#mw-building-select').innerHTML = (p?.buildings || [])
      .map(
        (x) =>
          '<option value="' +
          x.id +
          '">' +
          esc(placeLabel(p.buildings, x, 'Bâtiment')) +
          '</option>',
      )
      .join('');
    q('#mw-building-select').value = b?.id || '';
    q('#mw-building-select').disabled = !b;
    q('#mw-floor-select').innerHTML = (b?.floors || [])
      .map(
        (x) =>
          '<option value="' + x.id + '">' + esc(placeLabel(b.floors, x, 'Niveau')) + '</option>',
      )
      .join('');
    q('#mw-floor-select').value = f?.id || '';
    q('#mw-floor-select').disabled = !f;
    // Un seul bâtiment ou un seul étage : pas de liste à choisir, l'en-tête de la pièce suffit.
    q('#mw-building-select').hidden = (p?.buildings || []).length < 2;
    q('#mw-floor-select').hidden = (b?.floors || []).length < 2;
    q('.side-location').hidden = q('#mw-building-select').hidden && q('#mw-floor-select').hidden;
    renderPlacePanel();
    q('#mw-copy-building').dataset.bid = b?.id || '';
    q('#mw-copy-building').disabled = !b;
    q('#mw-copy-floor').dataset.bid = b?.id || '';
    q('#mw-copy-floor').dataset.fid = f?.id || '';
    q('#mw-copy-floor').disabled = !f;
    q('#mw-tree').innerHTML =
      '<div class="room-list">' +
      (f?.rooms || [])
        .map((r) => {
          const m = C.measure(r);
          return (
            '<button class="room-link cursor-interaction' +
            (r.id === selectedR ? ' active' : '') +
            '" data-action="select-room" data-bid="' +
            b.id +
            '" data-fid="' +
            f.id +
            '" data-rid="' +
            r.id +
            '"' +
            (r.id === selectedR ? ' aria-current="page"' : '') +
            '><span class="room-name">' +
            esc(r.name) +
            '</span><span class="room-meta"><small>' +
            fmt(r.shape === 'facade' ? m.wallNet : m.area) +
            (r.shape === 'facade' ? ' m² de mur' : ' m²') +
            '</small>' +
            (m.error || !m.valid || m.estimated || m.warning
              ? roomPill(m).replace(
                  '<span class="room-pill',
                  '<span role="link" title="Aller à ce qui manque"' +
                    fixAttrs(b, f, r) +
                    ' class="room-pill is-fix',
                )
              : roomPill(m)) +
            (smokeMissing(ctx().p, r)
              ? '<span role="link" title="Niveau d’enfumage à renseigner (sinistre incendie)"' +
                fixAttrs(b, f, r, SMOKE_CIBLE) +
                ' class="room-pill smoke-todo is-fix">enfumage ?</span>'
              : '') +
            '</span></button>'
          );
        })
        .join('') +
      '</div>';
    const t = f ? C.totals(f) : null;
    // 0.19.0 (AvG) : jamais d'addition entre pièces ; la colonne ne compte que les pièces.
    const measured = (f?.rooms || []).map(C.measure).filter((m) => !m.error && m.valid);
    const pending = (t?.count || 0) - measured.length;
    q('#mw-floor-count').textContent =
      (t?.count || 0) +
      (f?.rooms.some((room) => room.shape === 'facade') ? ' élément' : ' pièce') +
      (t?.count > 1 ? 's' : '') +
      (pending > 0 ? ' · ' + pending + ' à saisir' : '');
    q('#mw-tree .room-link.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function renderLPlan(r, m, svg, width) {
    const quad = C.quadMode(r),
      actual = C.geometry({ ...r, h: 1 }),
      illustration = !!actual.error;
    const g = illustration
      ? C.geometry(
          quad
            ? { shape: 'rect', quadByWalls: true, quadWalls: [5, 4, 5, 4], h: 1 }
            : { shape: 'l', lWalls: [5, 2, 3, 2, 2, 4], h: 1, lOrientation: r.lOrientation || 0 },
        )
      : actual;
    const [a, b, c, d, e, f] = g.lengths,
      orientation = quad ? 0 : r.lOrientation || 0;
    // Trace every measured wall without silently adjusting a length to close the L.
    const path = (
      quad
        ? [
            [0, 0],
            [a, 0],
            [a, b],
            [a - c, b],
            [a - c, b - d],
          ]
        : [
            [0, 0],
            [a, 0],
            [a, b],
            [a - c, b],
            [a - c, b + d],
            [a - c - e, b + d],
            [a - c - e, b + d - f],
          ]
    ).map(([x, y]) => [orientation & 1 ? -x : x, orientation & 2 ? -y : y]);
    const minX = Math.min(...path.map((p) => p[0])),
      minY = Math.min(...path.map((p) => p[1]));
    const spanX = Math.max(...path.map((p) => p[0])) - minX,
      spanY = Math.max(...path.map((p) => p[1])) - minY;
    const scale = Math.min((width - 100) / spanX, 140 / spanY),
      ox = (width - spanX * scale) / 2 - minX * scale,
      oy = 58 - minY * scale;
    const points = path.map(([x, y]) => [ox + x * scale, oy + y * scale]);
    svg.dataset.illustration = String(illustration);
    svg.dataset.scale = String(scale);
    svg.setAttribute(
      'aria-label',
      quad ? 'Quatre murs repérés de A à D.' : 'Plan en L : six murs repérés de A à F.',
    );
    const uncertain = !illustration && !!actual.warning;
    svg.innerHTML =
      '<text x="' +
      width / 2 +
      '" y="18" text-anchor="middle">' +
      (illustration
        ? 'Schéma de repérage · non à l’échelle'
        : uncertain
          ? 'Longueurs à l’échelle · angles supposés droits'
          : 'Plan selon vos mesures') +
      '</text><' +
      (uncertain ? 'polyline' : 'polygon') +
      ' class="outline"' +
      (uncertain ? ' style="fill:none"' : '') +
      ' points="' +
      points.map((p) => p.join(',')).join(' ') +
      '"/>';
    if (uncertain)
      svg.innerHTML +=
        '<line data-closure-gap="true" x1="' +
        points.at(-1)[0] +
        '" y1="' +
        points.at(-1)[1] +
        '" x2="' +
        points[0][0] +
        '" y2="' +
        points[0][1] +
        '" stroke="var(--danger)" stroke-width="2" stroke-dasharray="5 4"/><text x="' +
        width / 2 +
        '" y="230" text-anchor="middle">Pointillés : écart de fermeture, pas un mur</text>';
    const sign = orientation === 1 || orientation === 2 ? -1 : 1;
    path.slice(0, -1).forEach(([x, y], i) => {
      const b = path[i + 1],
        dx = b[0] - x,
        dy = b[1] - y,
        len = Math.hypot(dx, dy),
        tx = ox + ((x + b[0]) * scale) / 2 + ((sign * dy) / len) * 17,
        ty = oy + ((y + b[1]) * scale) / 2 - ((sign * dx) / len) * 17;
      svg.innerHTML +=
        '<text data-plan-wall="' +
        i +
        '" x="' +
        tx +
        '" y="' +
        ty +
        '" dominant-baseline="middle" text-anchor="middle" style="font-weight:700">' +
        String.fromCharCode(65 + i) +
        '</text>';
    });
    q('#mw-l-walls summary').textContent = quad
      ? 'Longueurs des murs A à D'
      : 'Longueurs des murs A à F';
    q('#mw-l-wall-lengths').textContent = (quad ? r.quadWalls : C.lWallValues(r))
      .map((v, i) => String.fromCharCode(65 + i) + ' : ' + (v > 0 ? fmt(v) + ' m' : 'à saisir'))
      .join(' · ');
    q('#mw-perimeter').textContent = m.error
      ? 'Surfaces en attente de six mesures cohérentes et de la hauteur.'
      : 'Périmètre : ' + fmt(m.perimeter) + ' m';
  }
  function renderCalculationDetails(r, m) {
    const host = q('#mw-calculation-content');
    const opened = new Set(
      [...host.querySelectorAll('.calculation-wall')].flatMap((node, index) =>
        node.open ? [index] : [],
      ),
    );
    if (m.error) {
      host.innerHTML =
        '<p class="muted">' +
        esc(m.error) +
        ' Les calculs seront détaillés une fois les mesures complétées.</p>';
      return;
    }
    const number = (n) =>
      Number.isFinite(n) ? n.toLocaleString('fr-FR', { maximumFractionDigits: 6 }) : fmt(n);
    const square = (n) => (n === null ? 'À confirmer' : number(n) + ' m²');
    const line = (text) => '<p>' + esc(text) + '</p>';
    let formula, substitution;
    if (r.shape === 'free') {
      formula = 'Somme des aires des triangles du contour';
      substitution = m.triangles
        .map((t) => {
          const p = t.map((i) => m.points[i]);
          return number(C.freeArea(p));
        })
        .join(' + ');
    } else if (C.quadMode(r)) {
      const [a, b, c, d] = r.quadWalls;
      formula = 'Moyenne de A et C × moyenne de B et D';
      substitution =
        '((' +
        number(a) +
        ' + ' +
        number(c) +
        ') ÷ 2) × ((' +
        number(b) +
        ' + ' +
        number(d) +
        ') ÷ 2)';
    } else if (r.shape === 'l') {
      if (r.lWalls) {
        const [, b, c, , e, f] = r.lWalls;
        formula = 'E × F + C × B (addition de deux rectangles)';
        substitution = number(e) + ' × ' + number(f) + ' + ' + number(c) + ' × ' + number(b);
      } else {
        formula = 'Longueur × largeur − largeur du retrait × profondeur du retrait';
        substitution =
          number(r.l) + ' × ' + number(r.w) + ' − ' + number(r.cx) + ' × ' + number(r.cy);
      }
    } else if (r.shape === 'circle') {
      formula = 'π × (diamètre ÷ 2)²';
      substitution = 'π × (' + number(r.l) + ' ÷ 2)²';
    } else {
      formula = r.shape === 'square' ? 'Côté × côté' : 'Longueur × largeur';
      substitution = number(r.l) + ' × ' + number(r.shape === 'square' ? r.l : r.w);
    }
    let html = '<h4>Sol et plafond — calculés séparément</h4>' + line('Formule : ' + formula);
    if (m.area === null)
      html += line(
        'À confirmer : le contour présente un écart. Complétez les mesures ou validez une estimation lorsque celle-ci est disponible.',
      );
    else
      html +=
        line('Sol : ' + substitution + ' = ' + square(m.area)) +
        (m.ceilingArea === null
          ? line(
              'Plafond à confirmer : les hauteurs des murs ne définissent pas sa surface inclinée.',
            )
          : line('Plafond : ' + substitution + ' = ' + square(m.ceilingArea))) +
        (m.estimated
          ? line(
              r.shape === 'free'
                ? 'Estimation validée : les angles sont guidés par le croquis ; les longueurs mesurées sont respectées.'
                : 'Estimation validée : cette formule suppose des angles droits et ne détermine pas les angles réels.',
            )
          : '');
    if (r.ceiling?.enabled && r.shape !== 'facade') {
      html =
        '<h4>Sol</h4>' +
        line('Formule : ' + formula) +
        line('Sol : ' + substitution + ' = ' + square(m.area)) +
        '<h4>Plafond et rampants — pans mesurés</h4>';
      for (const p of C.ceilingPanels(r))
        html += line(
          (p.kind === 'sloped' ? 'Rampant · ' : 'Partie horizontale · ') +
            p.name +
            ' : ' +
            number(p.length) +
            ' × ' +
            number(p.width) +
            ' = ' +
            square(C.panelArea(p)),
        );
      html += line(
        'Total : somme des pans, sans ajouter la surface du sol = ' + square(m.ceilingArea),
      );
    }
    if (r.shape === 'facade')
      html = line('Mur isolé : aucun sol ni plafond dans ce relevé de surface.');
    html +=
      '<h4>Murs</h4>' +
      line(
        'Surface brute = longueur du mur × hauteur. Surface nette = surface brute − ouvertures déduites.',
      );
    if (r.shape === 'circle')
      html += line(
        'Longueur de la paroi courbe : π × ' + number(r.l) + ' = ' + number(m.lengths[0]) + ' m.',
      );
    html += line(
      (r.shape === 'facade' ? 'Longueur du mur : ' : 'Périmètre : ') +
        m.lengths.map(number).join(' + ') +
        ' = ' +
        number(m.perimeter) +
        ' m.',
    );
    for (const wall of m.rows.filter((row) => row.wall)) {
      html +=
        '<details class="calculation-wall"><summary>' +
        esc(wall.label) +
        ' · ' +
        esc(square(wall.net)) +
        ' nets</summary>';
      html += line(
        wall.profile.sloped
          ? 'Brut : ' +
              number(wall.length) +
              ' × (' +
              number(wall.profile.start) +
              ' + ' +
              number(wall.profile.end) +
              ') ÷ 2 = ' +
              square(wall.gross)
          : 'Brut : ' +
              number(wall.length) +
              ' × ' +
              number(wall.profile.start) +
              ' = ' +
              square(wall.gross),
      );
      const openings = r.openings.filter((o) => o.wall === wall.key);
      if (!r.deduct) html += line('Déduction des ouvertures désactivée : aucune surface retirée.');
      for (const o of openings)
        html += line(
          o.type +
            ' : ' +
            number(o.width) +
            ' × ' +
            number(o.height) +
            ' × ' +
            o.qty +
            ' = ' +
            square(C.openingArea(o)) +
            ' ; bas à ' +
            number(o.bottom) +
            ' m du sol' +
            (!r.deduct ? ' (non déduite).' : '.'),
        );
      if (!openings.length) html += line('Aucune ouverture sur ce mur.');
      html += line(
        'Net : ' + number(wall.gross) + ' − ' + number(wall.deduction) + ' = ' + square(wall.net),
      );
      if (wall.zones.length > 1)
        for (const [index, z] of wall.zones.entries()) {
          html +=
            '<h5>Zone ' +
            (index + 1) +
            ' · ' +
            esc(z.finish || 'Revêtement non renseigné') +
            '</h5>';
          html += line(
            'Du sol : ' +
              number(z.bottom) +
              ' à ' +
              number(z.bottom + z.height) +
              ' m. Hauteur : ' +
              number(z.height) +
              ' m' +
              (index === wall.zones.length - 1 ? ' (hauteur restante du mur).' : '.'),
          );
          html += line(
            wall.profile.sloped
              ? 'Brut de la zone : aire du profil comprise entre ' +
                  number(z.bottom) +
                  ' et ' +
                  number(z.bottom + z.height) +
                  ' m = ' +
                  square(z.gross)
              : 'Brut de la zone : ' +
                  number(wall.length) +
                  ' × ' +
                  number(z.height) +
                  ' = ' +
                  square(z.gross),
          );
          if (r.deduct)
            for (const o of openings) {
              const intersection = Math.max(
                0,
                Math.min(z.bottom + z.height, o.bottom + o.height) - Math.max(z.bottom, o.bottom),
              );
              html += line(
                o.type +
                  ' — hauteur commune : max(0 ; min(' +
                  number(z.bottom + z.height) +
                  ' ; ' +
                  number(o.bottom + o.height) +
                  ') − max(' +
                  number(z.bottom) +
                  ' ; ' +
                  number(o.bottom) +
                  ')) = ' +
                  number(intersection) +
                  ' m. Déduction : ' +
                  number(o.width) +
                  ' × ' +
                  number(intersection) +
                  ' × ' +
                  o.qty +
                  ' = ' +
                  square(o.width * intersection * o.qty),
              );
            }
          html += line(
            'Net de la zone : ' +
              number(z.gross) +
              ' − ' +
              number(z.deduction) +
              ' = ' +
              square(z.net) +
              (z.treat ? ' · zone à traiter.' : ' · zone non retenue pour les travaux.'),
          );
        }
      html +=
        line('Surface du mur à traiter : somme des zones cochées = ' + square(wall.treated)) +
        (!wall.zones.every((z) => z.valid)
          ? line('Répartition ou déduction incohérente : résultat à corriger.')
          : '') +
        '</details>';
    }
    html += line(
      'Murs nets : ' +
        m.rows
          .filter((row) => row.wall)
          .map((row) => number(row.net))
          .join(' + ') +
        ' = ' +
        square(m.wallNet),
    );
    html +=
      '<p class="muted">Dimensions en mètres, surfaces en m². Valeurs détaillées arrondies à six décimales au maximum ; les calculs conservent leur précision interne. Les ouvertures sont réparties entre les zones selon leur hauteur commune.</p>';
    host.innerHTML = html;
    host
      .querySelectorAll('.calculation-wall')
      .forEach((node, index) => (node.open = opened.has(index)));
  }
  function renderFacadePlan(r, m, svg, width) {
    const valid = !m.error,
      p = C.wallProfile(r, 'wallA'),
      l = valid ? r.l : 5,
      h1 = valid ? p.start : 3,
      h2 = valid ? p.end : 3,
      h = Math.max(h1, h2),
      scale = Math.min((width - 110) / l, 130 / h),
      x = (width - l * scale) / 2,
      y = 185;
    svg.setAttribute('aria-label', 'Façade vue de face, H1 à gauche et H2 à droite');
    svg.innerHTML =
      '<text x="' +
      width / 2 +
      '" y="20" text-anchor="middle">' +
      (valid ? 'Vue de face · mur A' : 'Schéma de façade · mesures à compléter') +
      '</text><polygon class="outline" points="' +
      [
        [x, y],
        [x, y - h1 * scale],
        [x + l * scale, y - h2 * scale],
        [x + l * scale, y],
      ]
        .map((p) => p.join(','))
        .join(' ') +
      '"/><text x="' +
      width / 2 +
      '" y="215" text-anchor="middle">Longueur : ' +
      (r.l > 0 ? fmt(r.l) + ' m' : 'à saisir') +
      '</text><text x="' +
      x +
      '" y="' +
      (y - h1 * scale - 12) +
      '">H1 · ' +
      (valid ? fmt(h1) + ' m' : 'à saisir') +
      '</text><text x="' +
      (x + l * scale) +
      '" y="' +
      (y - h2 * scale - 12) +
      '" text-anchor="end">H2 · ' +
      (valid ? fmt(h2) + ' m' : 'à saisir') +
      '</text>';
    q('#mw-perimeter').textContent = valid
      ? 'Surface brute : ' +
        fmt(m.wallGross) +
        ' m² · ouvertures déduites : ' +
        fmt(m.wallGross - m.wallNet) +
        ' m²'
      : '';
  }
  // 0.20.0 (AvG) : le plan montre l'état de chaque mur (bleu nettoyer, orange déposer, gris
  // rien, pointillé = revêtement à préciser), comme dans le rapport de visite. Chaque mur se
  // touche pour ouvrir sa fiche (action, revêtement, + porte, + fenêtre).
  function wallStateMarkup(r, m, pts) {
    const rows = Object.fromEntries((m.rows || []).map((x) => [x.key, x])),
      seg = (cls, a, b, extra = '') =>
        '<line class="' +
        cls +
        '"' +
        extra +
        ' x1="' +
        a[0] +
        '" y1="' +
        a[1] +
        '" x2="' +
        b[0] +
        '" y2="' +
        b[1] +
        '"';
    return pts
      .map((a, i) => {
        const b = pts[(i + 1) % pts.length],
          key = C.wallKey(i),
          row = rows[key];
        let html = '';
        if (row) {
          const state = surfaceCurrent(row),
            todo = state !== 'rien' && row.zones.some((z) => z.treat && !z.finish);
          html += seg('plan-state is-' + state + (todo ? ' is-todo' : ''), a, b) + '/>';
        }
        return (
          html +
          seg(
            'plan-pick' + (key === pickedWall ? ' is-picked' : ''),
            a,
            b,
            ' data-plan-pick="' + key + '"',
          ) +
          '><title>Mur ' +
          key.slice(4) +
          '</title></line>'
        );
      })
      .join('');
  }
  function renderPlan(r, m) {
    if (!r) return;
    renderPlanShape(r, m);
    if (isDde()) q('#mw-plan').insertAdjacentHTML('beforeend', humidityMarkup(r, q('#mw-plan')));
  }
  function renderPlanShape(r, m) {
    renderPlanBody(r, m);
    // Ouvertures sur le plan calculé (rectangle, L, murs saisis) ; le contour libre les dessine
    // sur son propre canevas.
    const svg = q('#mw-plan'),
      g = C.geometry({ ...r, h: 1 }),
      outline = svg.querySelector('polygon.outline');
    if (r.shape === 'free' || r.shape === 'facade' || g.error || !outline?.points) return;
    if (svg.dataset.illustration === 'true') return;
    const pts = Array.from(outline.points, (p) => [p.x, p.y]);
    if (pts.length !== g.lengths.length) return;
    svg.insertAdjacentHTML('beforeend', openingMarks(r, pts, g.lengths));
    // Murs cliquables, colorés selon leur traitement (0.20.0).
    svg.insertAdjacentHTML('beforeend', wallStateMarkup(r, m, pts));
  }
  function renderPlanBody(r, m) {
    renderWallHeights(r);
    renderCeiling(r);
    renderCalculationDetails(r, m);
    q('#mw-pane-geometry .section-head h3').textContent =
      r.shape === 'facade' ? 'Façade ou mur isolé' : 'Forme et mesures';
    q('#mw-pane-geometry .section-head p').textContent =
      r.shape === 'facade'
        ? 'Renseignez la longueur et la hauteur. Pour un haut en pente, ouvrez les hauteurs particulières.'
        : 'Saisissez les mesures en mètres. Les autres formes sont disponibles dans les mesures avancées.';
    q('#mw-stat-floor').parentElement.hidden = r.shape === 'facade';
    q('#mw-stat-ceiling').parentElement.hidden = r.shape === 'facade';
    q('.plan-heading span:last-child').textContent =
      r.shape === 'facade' ? 'Vue de face' : 'Vue de dessus';
    const svg = q('#mw-plan');
    q('#mw-l-walls').hidden = r.shape !== 'l' && !C.quadMode(r);
    const width = Math.max(240, Math.round(svg.parentElement.clientWidth || 390)),
      height = 245;
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    if (r.shape === 'free') {
      renderFreePlan(r, m, svg, width);
      return;
    }
    if (r.shape === 'facade') {
      renderFacadePlan(r, m, svg, width);
      return;
    }
    if (r.shape === 'l' || C.quadMode(r)) {
      renderLPlan(r, m, svg, width);
      return;
    }
    svg.removeAttribute('data-illustration');
    svg.setAttribute('aria-label', 'Plan coté de la pièce');
    if (m.error) {
      svg.innerHTML =
        '<text x="' +
        width / 2 +
        '" y="122" text-anchor="middle">Plan en attente de mesures</text>';
      q('#mw-perimeter').textContent = '';
      return;
    }
    let markup = '';
    if (r.shape === 'circle')
      markup =
        '<circle class="outline" cx="' +
        width / 2 +
        '" cy="118" r="70"/><text x="' +
        width / 2 +
        '" y="115" text-anchor="middle">Ø ' +
        fmt(r.l) +
        ' m</text><text x="' +
        width / 2 +
        '" y="140" text-anchor="middle">' +
        fmt(m.area) +
        ' m²</text><text x="' +
        width / 2 +
        '" y="220" text-anchor="middle">A · paroi courbe</text>';
    else {
      const scale = Math.min((width - 115) / m.l, 140 / m.w),
        ox = (width - m.l * scale) / 2,
        oy = (height - m.w * scale) / 2;
      const points = m.points.map(([x, y]) => [ox + x * scale, oy + y * scale]);
      markup =
        '<polygon class="outline" points="' + points.map((p) => p.join(',')).join(' ') + '"/>';
      points.forEach((a, i) => {
        const b = points[(i + 1) % points.length],
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          len = Math.hypot(dx, dy);
        let x = (a[0] + b[0]) / 2 + (dy / len) * 23,
          y = (a[1] + b[1]) / 2 - (dx / len) * 23;
        const vertical = Math.abs(dy) > Math.abs(dx);
        markup +=
          '<text x="' +
          x +
          '" y="' +
          y +
          '" dominant-baseline="middle" text-anchor="middle"' +
          (vertical ? ' transform="rotate(-90 ' + x + ' ' + y + ')"' : '') +
          '>' +
          String.fromCharCode(65 + i) +
          ' · ' +
          fmt(m.lengths[i]) +
          ' m</text>';
      });
      markup +=
        '<text x="' +
        (ox + m.l * scale * 0.35) +
        '" y="' +
        (oy + m.w * scale * 0.42) +
        '" text-anchor="middle" style="font-size:17px;font-weight:500">' +
        fmt(m.area) +
        ' m²</text>';
    }
    svg.innerHTML = markup;
    q('#mw-perimeter').textContent = 'Périmètre : ' + fmt(m.perimeter) + ' m';
  }
  let supportRoom = null;
  function renderSurfaces(r, m) {
    if (r?.id !== supportRoom) supportPick = null;
    supportRoom = r?.id;
    renderBulk(m);
    let checked = 0;
    const firstWall = m.rows.find((x) => /^wall/.test(x.key))?.key;
    const wallRows = m.rows.filter((x) => /^wall/.test(x.key));
    const grouped = wallRows.length > 1;
    const unfold = grouped && wallsUnfolded(r, wallRows);
    if (grouped && !unfold && /^wall/.test(supportPick || '')) supportPick = null;
    q('#mw-surfaces').innerHTML =
      m.rows
        .map((s) => {
          const isWall = grouped && /^wall/.test(s.key);
          const before =
            s.key === firstWall && grouped
              ? allWallsHtml(m, wallRows, unfold).replace(
                  /<\/div>$/,
                  unfold ? '</div>' : suspRow(r, 'walls', true) + '</div>',
                )
              : '';
          const n = s.zones.filter((z) => z.treat).length;
          if (n) checked++;
          const description =
            s.zones.length === 1
              ? [s.zones[0].support, s.zones[0].finish].filter(Boolean).map(esc).join(' · ')
              : s.zones.length +
                ' revêtements · ' +
                s.zones.map((z) => esc(z.finish || 'À renseigner')).join(' / ');
          return (
            before +
            '<div class="surface-tile' +
            (n ? ' is-treated' : '') +
            (isWall ? ' is-wall-detail' : '') +
            '" data-surface-key="' +
            s.key +
            '"' +
            (isWall && !unfold ? ' hidden' : '') +
            '><label class="check cursor-interaction"><input type="checkbox" data-surface-treat="' +
            s.key +
            '" aria-label="Traiter ' +
            s.label +
            '"' +
            (n === s.zones.length ? ' checked' : '') +
            '>' +
            s.label +
            '</label><strong class="surface-area">' +
            area(s.zones.every((z) => z.valid) ? s.net : NaN) +
            '</strong><div class="surface-description">' +
            description +
            (n > 0 && n < s.zones.length ? '<br>Partiellement à traiter' : '') +
            '</div>' +
            surfaceActionHtml(s) +
            supportButtonHtml(s) +
            suspRow(r, s.key) +
            '</div>'
          );
        })
        .join('') || '<div class="muted">Renseignez les dimensions de la pièce.</div>';
    renderSupportPop(r, m);
    renderSusp(r);
    qa('[data-surface-treat]').forEach((n) => {
      const zones = r.surfaces[n.dataset.surfaceTreat].zones;
      n.indeterminate = zones.some((z) => z.treat) && !zones.every((z) => z.treat);
    });
    q('#mw-selection-count').textContent =
      checked +
      ' surface' +
      (checked > 1 ? 's' : '') +
      ' cochée' +
      (checked > 1 ? 's' : '') +
      ' sur ' +
      m.rows.length;
    q('#mw-surface-calculations').innerHTML = m.rows
      .map(
        (s) =>
          '<tr><td>' +
          s.label +
          '</td><td class="number">' +
          fmt(s.gross) +
          '</td><td class="number">' +
          fmt(s.deduction) +
          '</td><td class="number">' +
          fmt(s.net) +
          '</td><td class="number">' +
          fmt(s.treated) +
          '</td></tr>',
      )
      .join('');
    const choices = m.rows;
    if (!choices.some((s) => s.key === zoneWall)) zoneWall = choices[0]?.key || 'wallA';
    q('#mw-zone-wall').innerHTML = choices
      .map((s) => '<option value="' + s.key + '">' + s.label + '</option>')
      .join('');
    q('#mw-zone-wall').value = zoneWall;
    const surf = choices.find((s) => s.key === zoneWall);
    q('#mw-zones-panel').hidden = !editorOpen || !surf;
    q('#mw-zone-add').disabled = !surf?.wall;
    q('#mw-zone-add').hidden = !surf?.wall;
    q('#mw-zone-add').textContent =
      surf?.zones.length > 1
        ? '+ Ajouter une zone en hauteur'
        : '+ Plusieurs revêtements sur ce mur';
    q('#mw-zone-rows').innerHTML = surf
      ? surf.zones
          .map((z, i) => {
            const multiple = surf.zones.length > 1;
            const label = multiple
              ? surf.zones.length === 2
                ? i === 0
                  ? 'Bas du mur'
                  : 'Haut du mur'
                : 'Zone ' + (i + 1)
              : 'Toute la surface';
            return (
              '<div class="zone-row"><div class="zone-title"><strong>' +
              label +
              '</strong><span>' +
              fmt(z.valid ? z.net : NaN) +
              ' m² nets</span></div><label>Revêtement<input data-zone-field="finish" data-zone-index="' +
              i +
              '" list="mw-finishes-' +
              surfaceFamily(zoneWall, r) +
              '" maxlength="120" value="' +
              esc(z.finish) +
              '" placeholder="Choisir ou écrire…"></label>' +
              // 0.10.3 (AvG) : le revêtement compte ; le support est facultatif. 0.18.0 : toujours
              // affiché à côté du revêtement (replié, il tombait de travers sur PC).
              '<label>Support <small class="muted">(facultatif)</small><input data-zone-field="support" data-zone-index="' +
              i +
              '" list="mw-supports-' +
              surfaceFamily(zoneWall, r) +
              '" maxlength="120" value="' +
              esc(z.support) +
              '" placeholder="' +
              (/^wall/.test(zoneWall)
                ? 'Ex. BA13, plâtre, brique…'
                : 'Ex. chape, plancher, BA13…') +
              '"></label>' +
              (multiple
                ? '<div class="zone-extra"><label class="height-zone">' +
                  (surf.profile.sloped && i === surf.zones.length - 1
                    ? 'Hauteur maximale restante (m)'
                    : 'Hauteur (m)') +
                  (i === surf.zones.length - 1
                    ? '<input value="' +
                      fmt(z.height) +
                      '" readonly aria-label="Hauteur restante calculée"><span class="muted">Reste calculé</span>'
                    : '<input data-zone-field="height" data-zone-index="' +
                      i +
                      '" type="number" step="0.01" min="0.01" inputmode="decimal" value="' +
                      (z.height || '') +
                      '">') +
                  '</label><label class="check"><input data-zone-field="treat" data-zone-index="' +
                  i +
                  '" type="checkbox"' +
                  (z.treat ? ' checked' : '') +
                  '>À traiter</label><button data-remove-zone="' +
                  i +
                  '" class="icon-action trash-action cursor-interaction" aria-label="Supprimer la zone ' +
                  (i + 1) +
                  '" data-tooltip="Retirer cette zone"><i data-lucide="trash-2" aria-hidden="true"></i></button></div>'
                : '') +
              '</div>'
            );
          })
          .join('')
      : '';
    q('#mw-zone-total').textContent =
      surf?.wall && surf.zones.length > 1
        ? 'Du bas vers le haut · total ' +
          fmt(surf.profile.max) +
          ' m' +
          (surf.profile.sloped
            ? ' au point le plus haut ; bandes horizontales découpées par la pente'
            : '')
        : 'Saisie libre acceptée';
    refreshIcons();
  }
  function openingText() {
    const type = q('#mw-opening-type').value;
    const what =
      type === 'Porte'
        ? 'la porte'
        : type === 'Fenêtre'
          ? 'la fenêtre'
          : type === 'Porte-fenêtre'
            ? 'la porte-fenêtre'
            : 'l’ouverture';
    q('#mw-opening-form-title').textContent = editingOpening ? 'Modifier' : 'Ajouter';
    q('#mw-opening-submit').textContent = editingOpening ? 'Enregistrer' : 'Ajouter ' + what;
  }
  function previewOpening() {
    q('#mw-opening-offset-wrap').hidden = !openingSlope();
    const read = (k) => {
        const v = q('#mw-opening-' + k).value.trim();
        return v === '' ? NaN : Number(v);
      },
      o = {
        wall: q('#mw-opening-wall').value,
        type: q('#mw-opening-type').value,
        width: read('width'),
        height: read('height'),
        bottom: read('bottom'),
        qty: read('qty'),
      };
    if (openingSlope()) o.offset = read('offset');
    q('#mw-opening-on-floor').setAttribute('aria-pressed', String(o.bottom === 0));
    // Lecture en direct : ce que l’appli va enregistrer, cm convertis compris.
    const filled = o.width > 0 && o.height > 0 && o.bottom >= 0;
    const r = ctx().r,
      g = r && filled && o.wall ? C.geometry(r) : null,
      length = g && !g.error ? g.lengths[o.wall.charCodeAt(4) - 65] : NaN,
      cm = g && !g.error ? C.openingInCm(r, o, length) : null,
      v = cm ? cm.opening : o,
      n = Number.isInteger(o.qty) && o.qty > 0 ? o.qty : 1;
    q('#mw-opening-preview').textContent = filled
      ? fmt(v.width * v.height * n) + ' m² à déduire'
      : '';
    const readLine = q('#mw-opening-read');
    readLine.classList.toggle('is-converted', !!cm);
    if (!filled) {
      readLine.textContent = '';
      return;
    }
    let issue = g && !g.error && !cm ? C.openingFitIssue(r, o, length) : null;
    // Saisie en cm qui ne tient pas même convertie : expliquer avec les valeurs converties.
    if (issue && ['width', 'height', 'bottom'].some((k) => o[k] >= 10)) {
      const fixed = { ...o };
      for (const k of ['width', 'height', 'bottom', 'offset'])
        if (fixed[k] >= 10) fixed[k] = Math.round(fixed[k]) / 100;
      issue =
        'Lu en cm : ' +
        fmt(fixed.width) +
        ' × ' +
        fmt(fixed.height) +
        ' m, bas à ' +
        fmt(fixed.bottom) +
        ' m. ' +
        (C.openingFitIssue(r, fixed, length) || '');
    }
    readLine.classList.toggle('is-issue', !!issue);
    if (issue) q('#mw-opening-preview').textContent = '';
    readLine.textContent = issue
      ? issue
      : (cm ? 'Lu en cm → ' : 'Enregistré : ') +
        fmt(v.width) +
        ' × ' +
        fmt(v.height) +
        ' m, ' +
        (v.bottom === 0 ? 'au sol' : 'bas à ' + fmt(v.bottom) + ' m du sol') +
        (n > 1 ? ', ×' + n : '');
  }
  q('#mw-opening-on-floor').addEventListener('click', () => {
    mutate(
      () => {
        q('#mw-opening-bottom').value = '0';
        rememberOpening();
      },
      () => previewOpening(),
    );
    q('#mw-opening-bottom').focus();
  });
  q('#mw-floor-preset').addEventListener('change', (e) => {
    const v = e.target.value;
    floorOther = v === '__autre';
    if (floorOther) {
      renderPlacePanel();
      q('#mw-floor-name').focus();
      return;
    }
    mutate(() => (ctx().f.name = v));
  });
  ['#mw-project-name', '#mw-building-name', '#mw-floor-name', '#mw-room-name'].forEach(
    (selector) => {
      q(selector).addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      });
    },
  );
  function rememberOpening() {
    const r = ctx().r;
    if (!r || draftOwner !== r.id || q('#mw-opening-form').hidden) return;
    const draft = {
      type: q('#mw-opening-type').value,
      wall: q('#mw-opening-wall').value,
      editing: editingOpening || '',
    };
    for (const key of ['width', 'height', 'bottom', 'qty', 'offset'])
      draft[key] = q('#mw-opening-' + key).value;
    openingDrafts[r.id] = draft;
  }
  function resetOpening(discard = false) {
    if (discard && ctx().r) delete openingDrafts[ctx().r.id];
    editingOpening = null;
    draftOwner = null;
    q('#mw-opening-form').hidden = true;
    q('#mw-opening-error').textContent = '';
    openingText();
  }
  function restoreOpening(r) {
    if (draftOwner === r.id) return;
    draftOwner = r.id;
    const d = openingDrafts[r.id];
    editingOpening = d?.editing || null;
    q('#mw-opening-form').hidden = !d;
    q('#mw-opening-error').textContent = '';
    if (d) {
      q('#mw-opening-type').value = d.type;
      if (d.wall && !Array.from(q('#mw-opening-wall').options).some((o) => o.value === d.wall))
        q('#mw-opening-wall').add(
          new Option('Mur ' + d.wall.slice(4) + ' — absent du plan', d.wall),
        );
      q('#mw-opening-wall').value = d.wall || q('#mw-opening-wall').value;
      for (const key of ['width', 'height', 'bottom', 'qty', 'offset'])
        q('#mw-opening-' + key).value = d[key] ?? '';
    }
    openingText();
  }
  function openOpening(type) {
    mutate(() => {
      rememberOpening();
      const d = openingDrafts[ctx().r.id];
      editingOpening = null;
      draftOwner = ctx().r.id;
      q('#mw-opening-type').value = type;
      for (const key of ['width', 'height', 'bottom', 'qty', 'offset'])
        q('#mw-opening-' + key).value =
          d?.[key] ?? (key === 'qty' ? '1' : key === 'bottom' && type === 'Porte' ? '0' : '');
      q('#mw-opening-form').hidden = false;
      q('#mw-opening-error').textContent = '';
      rememberOpening();
    });
    // Le bouton suit le type choisi (vu par AvG : « Fenêtre » avec « Ajouter la porte »).
    openingText();
    previewOpening();
    q('#mw-opening-width').focus();
  }

  function renderOpenings(r, m) {
    q('#mw-deduct').checked = r.deduct;
    const prev = q('#mw-opening-wall').value;
    q('#mw-opening-wall').innerHTML = m.rows
      .filter((s) => s.wall)
      .map((s) => '<option value="' + s.key + '">' + s.label + '</option>')
      .join('');
    if (m.rows.some((s) => s.key === prev)) q('#mw-opening-wall').value = prev;
    restoreOpening(r);
    q('#mw-opening-submit').disabled = !!m.error;
    q('#mw-openings').innerHTML =
      r.openings
        .map(
          (o) =>
            '<div class="opening-item"><div><h4>' +
            esc(o.type) +
            ' · Mur ' +
            o.wall.slice(4) +
            (o.qty > 1 ? ' · ×' + o.qty : '') +
            '</h4><div class="muted">' +
            fmt(o.width) +
            ' × ' +
            fmt(o.height) +
            ' m' +
            (o.bottom ? ' · bas à ' + fmt(o.bottom) + ' m du sol' : '') +
            '</div></div><div class="opening-side"><strong>' +
            fmt(C.openingArea(o)) +
            ' m²</strong><div class="opening-item-actions"><button data-opening-edit="' +
            o.id +
            '" class="quiet cursor-interaction">Modifier</button><button data-opening-remove="' +
            o.id +
            '" class="icon-action trash-action cursor-interaction" aria-label="Retirer ' +
            esc(o.type) +
            ' sur le mur ' +
            o.wall.slice(4) +
            '" data-tooltip="Retirer cette ouverture"><i data-lucide="trash-2" aria-hidden="true"></i></button></div></div></div>',
        )
        .join('') || '<div class="opening-empty">Aucune ouverture.</div>';
    q('#mw-opening-total').textContent = r.deduct
      ? 'Total déduit : ' + fmt(m.valid ? m.wallGross - m.wallNet : NaN) + ' m²'
      : 'Déduction désactivée';
    previewOpening();
    renderOpeningPlan();
    refreshIcons();
  }
  function refreshMeasurements() {
    const { p, b, f, r } = ctx();
    ensureRoom(r);
    const m = C.measure(r);
    const untouched = !(r.l > 0) && !(r.w > 0) && !(r.h > 0) && !r.free?.points?.length;
    q('#mw-errors').textContent =
      m.error === 'Dimensions positives requises.'
        ? untouched
          ? ''
          : 'Renseignez les dimensions et la hauteur de la pièce.'
        : m.error || [m.warning, ...m.issues].filter(Boolean).join(' ');
    renderMeasureChoice(m);
    q('#mw-stat-floor').innerHTML =
      area(m.error ? NaN : m.area) + (m.estimated ? ' <small>estimés</small>' : '');
    q('#mw-stat-ceiling').innerHTML =
      area(m.error ? NaN : m.ceilingArea) +
      (m.estimated && !r.ceiling?.enabled ? ' <small>estimés</small>' : '');
    q('#mw-stat-walls').innerHTML = area(m.valid ? m.wallNet : NaN);
    // 0.19.0 (AvG) : plus de total « À traiter » mélangeant sol, murs et plafond.
    q('#mw-stat-treated').innerHTML =
      r.shape === 'facade' ? 'Sans objet' : area(m.error ? NaN : m.ceilingArea);
    renderTree();
    // Pièce vide puis longueur et largeur saisies : le plan calculé remplace la zone de dessin.
    if (r.shape !== 'free') renderFreeEditor(r);
    renderPlan(r, m);
    renderSurfaces(r, m);
    renderOpenings(r, m);
    renderSummary(p, b, f);
    renderDeletionControls();
    renderUX(r);
    renderNotes(r, m);
    renderNextRoom();
    renderVisitAside(r);
    renderVisitPhotos(r);
    if (r) renderSuggestions(r);
    setTab(tab);
    refreshIcons();
  }

  function render() {
    renderJourney();
    renderNudge();
    const { p, b, f, r } = ctx();
    if (r) {
      q('#mw-shape-current').textContent = {
        rect: 'Rectangle',
        square: 'Carré',
        circle: 'Rond',
        l: 'En L',
        facade: 'Façade / mur',
        free: 'Libre',
      }[r.shape];
      if (r.shape !== 'rect' || C.quadMode(r)) q('#mw-shape-methods').open = true;
    }
    q('.project-identity').hidden = !p;
    if (!r) {
      renderEmpty();
      return;
    }
    q('#mw-empty-state').hidden = true;
    q('#mw-context-label').textContent =
      r.shape === 'facade' ? 'Relevé du mur isolé' : 'Relevé de la pièce';
    q('#mw-projects').disabled = false;
    q('#mw-head-ceiling-tile').hidden = false;
    q('.room-tools').hidden = false;
    q('.steps').hidden = false;
    q('.next-bar').hidden = false;
    if (r.shape === 'l' && !Array.isArray(r.lWalls)) r.lWalls = C.lWallValues(r);
    ensureRoom(r);
    const m = C.measure(r);
    q('#mw-projects').innerHTML = projects
      .map((x, i) => '<option value="' + i + '">' + esc(x.name) + '</option>')
      .join('');
    q('#mw-projects').value = String(active);
    q('#mw-title').textContent = r.name;
    q('#mw-breadcrumb').textContent = [b.name, f.name].filter(Boolean).join('  /  ');
    q('#mw-building-name').value = b.name;
    q('#mw-floor-name').value = f.name;
    q('#mw-room-name').value = r.name;
    q('#mw-project-name').value = p.name;
    q('#mw-room-type').value = r.type;
    ['l', 'w', 'h'].forEach((k) => (q('#mw-' + k).value = r[k] || ''));
    q('#mw-quad-toggle-wrap').hidden = !['rect', 'square'].includes(r.shape);
    q('#mw-quad-toggle').checked = C.quadMode(r);
    q('#mw-quad-fields').hidden = !C.quadMode(r);
    if (C.quadMode(r)) r.quadWalls.forEach((v, i) => (q('#mw-quad-' + i).value = v || ''));
    renderFreeEditor(r);
    q('.dimension-inputs').hidden = ['l', 'free'].includes(r.shape) || C.quadMode(r);
    if (r.shape === 'l') {
      r.lWalls.forEach((v, i) => (q('#mw-wall-' + i).value = v || ''));
      qa('[data-l-orientation]').forEach((n) =>
        n.setAttribute('aria-pressed', String(+n.dataset.lOrientation === (r.lOrientation || 0))),
      );
    }
    q('#mw-l-label').textContent =
      r.shape === 'facade'
        ? 'Longueur du mur'
        : r.shape === 'circle'
          ? 'Diamètre'
          : r.shape === 'square'
            ? 'Côté'
            : r.shape === 'l'
              ? 'Longueur totale'
              : 'Longueur';
    q('#mw-w-label').textContent = r.shape === 'l' ? 'Largeur totale' : 'Largeur';
    q('#mw-w-wrap').hidden = ['circle', 'square', 'facade'].includes(r.shape);
    q('#mw-cut').hidden = r.shape !== 'l';
    root.dataset.shape = r.shape;
    qa('[data-shape]').forEach((n) =>
      n.setAttribute('aria-pressed', String(n.dataset.shape === r.shape)),
    );
    const untouched = !(r.l > 0) && !(r.w > 0) && !(r.h > 0) && !r.free?.points?.length;
    q('#mw-errors').textContent =
      m.error === 'Dimensions positives requises.'
        ? untouched
          ? ''
          : 'Renseignez les dimensions et la hauteur de la pièce.'
        : m.error || [m.warning, ...m.issues].filter(Boolean).join(' ');
    renderMeasureChoice(m);
    q('#mw-stat-floor').innerHTML =
      area(m.error ? NaN : m.area) + (m.estimated ? ' <small>estimés</small>' : '');
    q('#mw-stat-ceiling').innerHTML =
      area(m.error ? NaN : m.ceilingArea) +
      (m.estimated && !r.ceiling?.enabled ? ' <small>estimés</small>' : '');
    q('#mw-stat-walls').innerHTML = area(m.valid ? m.wallNet : NaN);
    // 0.19.0 (AvG) : plus de total « À traiter » mélangeant sol, murs et plafond.
    q('#mw-stat-treated').innerHTML =
      r.shape === 'facade' ? 'Sans objet' : area(m.error ? NaN : m.ceilingArea);
    renderTree();
    renderPlan(r, m);
    renderSurfaces(r, m);
    renderOpenings(r, m);
    renderSummary(p, b, f);
    renderDeletionControls();
    const options = (list) =>
      [...new Set(list)].map((v) => '<option value="' + esc(v) + '"></option>').join('');
    for (const fam of Object.keys(FINISH_BY)) {
      q('#mw-supports-' + fam).innerHTML = options([...SUPPORT_BY[fam], ...supports]);
      q('#mw-finishes-' + fam).innerHTML = options([...FINISH_BY[fam], ...finishes]);
    }
    renderUX(r);
    renderNotes(r, m);
    renderNextRoom();
    renderVisitAside(r);
    renderVisitPhotos(r);
    if (r) renderSuggestions(r);
    setTab(tab);
    refreshIcons();
  }

  // Carnet de chantier : notes et quantités libres de la pièce.
  const ITEM_LABELS = [
    'Plinthes',
    'Joints de fenêtre',
    'Calorifuge',
    'Conduit',
    'Trappe de visite',
    'Bouche de ventilation',
    'Mobilier',
    'Objets',
    'Dalles de sol',
    'Protection polyane',
  ];
  const UNIT_NAMES = { 'm²': 'm²', ml: 'ml', u: 'unité', 'm³': 'm³' };
  // Trois listes partagent la même ligne : quantités (items), éléments (avec action) et meubles.
  const SURFACE_CHOICES = [
    ['rien', 'Rien', ' is-none'],
    ['nettoyer', 'Nettoyer', ''],
    ['deposer', 'Déposer', ' is-remove'],
    // 0.19.0 : « Les deux » devient « Déposer une partie » (AvG : le reste est nettoyé).
    ['mixte', 'Déposer une partie', ' is-mixed'],
  ];
  function surfaceCurrent(s) {
    const treated = s.zones.filter((z) => z.treat);
    return !treated.length
      ? 'rien'
      : treated.every((z) => z.action === 'deposer')
        ? 'deposer'
        : treated.every((z) => z.action === 'mixte')
          ? 'mixte'
          : 'nettoyer';
  }
  // 0.22.0 (AvG) : une seule ligne « Murs » par défaut ; le détail mur par mur sur demande.
  // Les murs restent dépliés d'office quand ils sont réglés différemment (rien de caché).
  const zoneKey = (z) => (z.support || '') + '\u0001' + (z.finish || '');
  function wallsDiffer(r, wallRows) {
    const surfs = wallRows.map((w) => r.surfaces[w.key]);
    if (surfs.some((x) => !x || x.zones.length !== 1)) return true;
    const states = wallRows.map(surfaceCurrent);
    if (states.some((x) => x !== states[0]) || states[0] === 'mixte') return true;
    return surfs.some((x) => zoneKey(x.zones[0]) !== zoneKey(surfs[0].zones[0]));
  }
  function wallsUnfolded(r, wallRows) {
    if (editorOpen && /^wall/.test(zoneWall)) return true;
    if (/^wall/.test(supportPick || '')) return true;
    if (r.id in wallsOpen) return wallsOpen[r.id];
    return wallsDiffer(r, wallRows);
  }
  const PEN =
    '<svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2.5l2 2L5 11H3V9z"/></svg>';
  const CHEVRON =
    '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg>';
  // Bouton « Définir le support » : orange tant que le revêtement manque, puis affiche le choix.
  function supportLabel(zone) {
    if (!zone.finish)
      return {
        todo: true,
        html: PEN + (zone.support ? esc(zone.support) + ' · ' : '') + 'Définir le support',
      };
    return {
      html:
        (zone.support ? '<span>' + esc(zone.support) + ' · </span>' : '') +
        '<b>' +
        esc(zone.finish) +
        '</b>' +
        CHEVRON,
    };
  }
  function supportButtonHtml(s, key = s.key, label) {
    let l;
    if (label) l = label;
    else if (s.zones.length > 1)
      l = {
        todo: s.zones.some((z) => !z.finish),
        html:
          '<span>' +
          s.zones.length +
          ' revêtements · </span><b>' +
          s.zones.map((z) => esc(z.finish || 'À renseigner')).join(' / ') +
          '</b>' +
          CHEVRON,
      };
    else l = supportLabel(s.zones[0] || {});
    return (
      '<button type="button" class="support-btn cursor-interaction' +
      (l.todo ? ' is-todo' : '') +
      (supportPick === key ? ' is-open' : '') +
      '" data-support-pick="' +
      key +
      '" aria-expanded="' +
      (supportPick === key) +
      '" aria-label="Support et revêtement : ' +
      esc(s.label) +
      '">' +
      l.html +
      '</button>'
    );
  }
  function allWallsHtml(m, walls, unfold) {
    const r = ctx().r;
    const states = walls.map(surfaceCurrent),
      same = states.every((x) => x === states[0]) ? states[0] : null;
    const surfs = walls.map((w) => r.surfaces[w.key]);
    const single = surfs.every((x) => x?.zones.length === 1);
    const sameZone =
      single && surfs.every((x) => zoneKey(x.zones[0]) === zoneKey(surfs[0].zones[0]));
    const label = sameZone
      ? supportLabel(surfs[0].zones[0])
      : {
          todo: walls.some((w) => w.zones.some((z) => !z.finish)),
          html: '<span>Différent selon les murs</span>' + CHEVRON,
        };
    const ok = walls.every((w) => w.zones.every((z) => z.valid));
    return (
      '<div class="surface-tile all-walls' +
      (unfold ? ' is-unfolded' : '') +
      '"><span class="all-walls-label">Murs<button type="button" class="walls-toggle cursor-interaction" data-walls-toggle aria-expanded="' +
      unfold +
      '">' +
      (unfold ? 'Regrouper ▴' : walls.length + ' murs ▾') +
      '</button></span><strong class="surface-area">' +
      area(ok ? m.wallNet : NaN) +
      '</strong><div class="surface-action" role="group" aria-label="Action sur tous les murs">' +
      SURFACE_CHOICES.map(
        ([v, text, cls]) =>
          '<button type="button" class="cursor-interaction' +
          cls +
          '" data-walls-action="' +
          v +
          '" aria-pressed="' +
          (v === same) +
          '">' +
          text +
          '</button>',
      ).join('') +
      '</div>' +
      supportButtonHtml({ label: 'tous les murs', zones: [] }, 'walls', label) +
      '</div>'
    );
  }
  // Petite liste sous le bouton : revêtements puis supports courants de la surface.
  function renderSupportPop(r, m) {
    let pop = q('#mw-support-pop');
    if (!pop) {
      pop = document.createElement('div');
      pop.id = 'mw-support-pop';
      pop.className = 'support-pop';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'Support et revêtement');
      q('#mw-pane-surfaces').appendChild(pop);
    }
    const key = supportPick;
    const btn = key && q('#mw-surfaces [data-support-pick="' + key + '"]');
    const keys =
      key === 'walls' ? m.rows.filter((x) => /^wall/.test(x.key)).map((x) => x.key) : [key];
    // Un mur à plusieurs revêtements garde les siens : il se règle dans son éditeur.
    const skipped = keys.filter((k) => r?.surfaces[k] && r.surfaces[k].zones.length !== 1);
    const surfs = keys
      .filter((k) => !skipped.includes(k))
      .map((k) => r?.surfaces[k])
      .filter(Boolean);
    if (!btn || !surfs.length) {
      pop.hidden = true;
      pop.innerHTML = '';
      return;
    }
    const fam = surfaceFamily(keys[0], r);
    const zone = surfs.every((x) => zoneKey(x.zones[0]) === zoneKey(surfs[0].zones[0]))
      ? surfs[0].zones[0]
      : {};
    const title =
      key === 'walls'
        ? 'des murs'
        : fam === 'sol'
          ? 'du sol'
          : fam === 'plafond'
            ? 'du plafond'
            : fam === 'facade'
              ? 'de la façade'
              : 'du ' + (m.rows.find((x) => x.key === key)?.label || 'mur').toLowerCase();
    const chips = (list, field, cur) =>
      [...new Set([...list, ...(cur && !list.includes(cur) ? [cur] : [])])]
        .map(
          (v) =>
            '<button type="button" class="cursor-interaction" data-pick-' +
            field +
            '="' +
            esc(v) +
            '" aria-pressed="' +
            (v === cur) +
            '">' +
            esc(v) +
            '</button>',
        )
        .join('');
    pop.innerHTML =
      '<div class="support-pop-head"><span>Revêtement ' +
      title +
      '</span><button type="button" class="icon cursor-interaction" data-pick-close aria-label="Fermer">×</button></div>' +
      '<div class="support-pop-chips">' +
      chips([...FINISH_BY[fam], ...finishes], 'finish', zone.finish) +
      '</div><div class="support-pop-sub">Support <small>(facultatif)</small></div><div class="support-pop-chips">' +
      chips([...SUPPORT_BY[fam], ...supports], 'support', zone.support) +
      '</div>' +
      (skipped.length
        ? '<p class="support-pop-note">' +
          skipped.map((k) => esc(m.rows.find((x) => x.key === k)?.label || k)).join(', ') +
          ' : plusieurs revêtements, non modifié ici.</p>'
        : '') +
      '<div class="support-pop-foot"><button type="button" class="quiet cursor-interaction" data-pick-other>Autre…</button>' +
      (key !== 'walls' && /^wall/.test(key)
        ? '<button type="button" class="quiet cursor-interaction" data-pick-bands>Plusieurs revêtements</button>'
        : '') +
      '<button type="button" class="primary cursor-interaction" data-pick-close>OK</button></div>';
    pop.hidden = false;
    // Sous le bouton, aligné à droite (PC) ; en bas de l'écran sur tablette (CSS).
    const pane = q('#mw-pane-surfaces').getBoundingClientRect(),
      b = btn.getBoundingClientRect();
    pop.style.top = Math.round(b.bottom - pane.top + 6) + 'px';
    pop.style.right = Math.max(0, Math.round(pane.right - b.right)) + 'px';
  }
  function surfaceActionHtml(s) {
    const treated = s.zones.filter((z) => z.treat);
    // 0.8.0 : une ligne par surface, « Rien » remplace la case à cocher.
    const current = surfaceCurrent(s);
    let html =
      '<div class="surface-action" role="group" aria-label="Action sur ' +
      esc(s.label) +
      '">' +
      SURFACE_CHOICES.map(
        ([v, label, cls]) =>
          '<button type="button" class="cursor-interaction' +
          cls +
          '" data-surface-action="' +
          s.key +
          '" data-value="' +
          v +
          '" aria-pressed="' +
          (v === current) +
          '">' +
          label +
          '</button>',
      ).join('') +
      '</div>';
    if (current !== 'mixte') return html;
    const parts = ctx().r.surfaces[s.key]?.parts || [];
    const dep = C.partsArea(parts);
    const total = treated.every((z) => z.valid) ? s.treated : null;
    const over = total !== null && dep > total + 0.005;
    html +=
      '<div class="surface-parts" data-parts="' +
      s.key +
      '">' +
      parts
        .map(
          (x) =>
            '<div class="part-row"><input type="text" inputmode="decimal" data-part="' +
            x.id +
            '" value="' +
            esc(C.partText(x).replace(' m²', '')) +
            '" placeholder="L × H ou m²" aria-label="Portion à déposer (L × H ou m²)"><span>' +
            (C.partArea(x) === null ? '—' : fmt(C.partArea(x)) + ' m²') +
            '</span><button type="button" class="icon cursor-interaction" data-part-del="' +
            x.id +
            '" aria-label="Supprimer la portion">×</button></div>',
        )
        .join('') +
      (parts.length < C.MAX_PARTS
        ? '<button type="button" class="part-add cursor-interaction" data-part-add="' +
          s.key +
          '">+ Portion à déposer</button>'
        : '') +
      '<div class="part-sum' +
      (over ? ' is-error' : '') +
      '">' +
      (over
        ? 'Les portions dépassent la surface'
        : 'Déposer <b>' +
          fmt(dep) +
          '</b> · Nettoyer <b>' +
          (total === null ? 'À confirmer' : fmt(Math.round((total - dep) * 100) / 100)) +
          '</b> m²') +
      '</div></div>';
    return html;
  }
  // « 1,2 x 2,5 » → L × H ; « 3 » → 3 m². null si illisible.
  function parsePart(text) {
    const t = String(text).trim().replace(/m²|m2/gi, '').replace(/,/g, '.');
    if (!t) return { l: null, h: null };
    const m = t.match(/^(\d+(?:\.\d+)?)\s*(?:[x×*]\s*(\d+(?:\.\d+)?))?$/i);
    if (!m) return null;
    const l = +m[1],
      h = m[2] === undefined ? null : +m[2];
    if (!(l > 0 && l <= 100000) || (h !== null && !(h > 0 && h <= 100000))) return null;
    return { l, h };
  }
  const LISTS = {
    items: { labels: 'mw-item-labels', name: 'quantité', max: 100 },
    elements: { labels: 'mw-element-labels', name: 'élément', max: 100 },
    meubles: { labels: 'mw-meuble-labels', name: 'meuble', max: 100 },
  };
  const wallKeys = () =>
    C.measure(ctx().r)
      .rows.filter((x) => /^wall/.test(x.key))
      .map((x) => x.key);
  q('#mw-surfaces').addEventListener('click', (e) => {
    if (e.target.closest('[data-walls-toggle]')) {
      const r = ctx().r;
      const rows = C.measure(r).rows.filter((x) => /^wall/.test(x.key));
      wallsOpen[r.id] = !wallsUnfolded(r, rows);
      if (!wallsOpen[r.id]) {
        if (/^wall/.test(supportPick || '')) supportPick = null;
        if (/^wall/.test(zoneWall)) editorOpen = false;
      }
      return render();
    }
    const pick = e.target.closest('[data-support-pick]');
    if (pick) {
      const key = pick.dataset.supportPick,
        r = ctx().r;
      const keys = key === 'walls' ? wallKeys() : [key];
      // Plusieurs revêtements sur un mur : on ouvre l'éditeur détaillé, comme avant.
      if (keys.every((k) => r.surfaces[k]?.zones.length !== 1)) {
        supportPick = null;
        if (key === 'walls') wallsOpen[r.id] = true;
        else {
          zoneWall = key;
          editorOpen = true;
        }
        return render();
      }
      supportPick = supportPick === key ? null : key;
      return render();
    }
    const all = e.target.closest('[data-walls-action]');
    if (all) {
      const v = all.dataset.wallsAction;
      mutate(() => {
        for (const k of wallKeys()) {
          const surf = ctx().r.surfaces[k];
          for (const z of surf.zones) {
            z.treat = v !== 'rien';
            if (v === 'rien' || v === 'nettoyer') delete z.action;
            else z.action = v;
          }
          if (v === 'mixte' && !surf.parts?.length)
            surf.parts = [{ id: C.uid(), l: null, h: null }];
        }
      });
      // Les portions se saisissent mur par mur : on déplie et on va sur le premier.
      if (v === 'mixte') {
        wallsOpen[ctx().r.id] = true;
        render();
        q('#mw-surfaces [data-parts^="wall"] [data-part]')?.focus();
      }
      return;
    }
    const b = e.target.closest('[data-surface-action]');
    if (!b) return surfacePartsClick(e);
    setSurfaceAction(b.dataset.surfaceAction, b.dataset.value);
  });
  // Choix dans la liste « Définir le support » : s'applique à la surface, ou à tous les murs.
  function applySupportPick(field, value) {
    const key = supportPick;
    if (!key) return;
    mutate(() => {
      const r = ctx().r;
      for (const k of key === 'walls' ? wallKeys() : [key]) {
        const zones = r.surfaces[k]?.zones;
        if (zones?.length === 1) zones[0][field] = value;
      }
    });
  }
  q('#mw-pane-surfaces').addEventListener('click', (e) => {
    const pop = e.target.closest('#mw-support-pop');
    if (!pop) return;
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.pickFinish !== undefined) return applySupportPick('finish', d.pickFinish);
    if (d.pickSupport !== undefined) return applySupportPick('support', d.pickSupport);
    const key = supportPick;
    supportPick = null;
    if (d.pickOther !== undefined && key === 'walls') {
      render();
      const bulk = q('#mw-bulk-details');
      bulk.open = true;
      q('#mw-bulk-mode').value = 'all';
      q('#mw-bulk-mode').dispatchEvent(new Event('change', { bubbles: true }));
      q('#mw-bulk-finish').focus();
      return;
    }
    if (d.pickOther !== undefined || d.pickBands !== undefined) {
      zoneWall = key;
      editorOpen = true;
      render();
      if (d.pickBands !== undefined) q('#mw-zone-add')?.click();
      q('[data-zone-field="finish"][data-zone-index="0"]')?.focus();
      return;
    }
    render();
  });
  // Clic ailleurs ou Échap : la liste se ferme.
  document.addEventListener('click', (e) => {
    if (!supportPick || !document.contains(e.target)) return;
    if (e.target.closest('#mw-support-pop, [data-support-pick], [data-plan-finish]')) return;
    supportPick = null;
    render();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !supportPick) return;
    const key = supportPick;
    supportPick = null;
    render();
    q('#mw-surfaces [data-support-pick="' + key + '"]')?.focus();
  });
  function setSurfaceAction(key, value) {
    mutate(() => {
      const surf = ctx().r.surfaces[key];
      if (!surf) return;
      for (const z of surf.zones) {
        z.treat = value !== 'rien';
        if (value === 'nettoyer' || value === 'rien') delete z.action;
        else z.action = value;
      }
      if (value === 'mixte' && !surf.parts?.length)
        surf.parts = [{ id: C.uid(), l: null, h: null }];
    });
    if (value !== 'mixte') return;
    // Les portions se saisissent dans Surfaces (depuis le plan, on y emmène).
    if (tab !== 'surfaces') requestTab('surfaces');
    q('[data-parts="' + key + '"] [data-part]')?.focus();
  }
  function surfacePartsClick(e) {
    const add = e.target.closest('[data-part-add]');
    const del = e.target.closest('[data-part-del]');
    if (add)
      mutate(() => {
        const surf = ctx().r.surfaces[add.dataset.partAdd];
        if (!surf) return;
        surf.parts = surf.parts || [];
        if (surf.parts.length < C.MAX_PARTS) surf.parts.push({ id: C.uid(), l: null, h: null });
      });
    if (add)
      qa('[data-parts="' + add.dataset.partAdd + '"] [data-part]')
        .at(-1)
        ?.focus();
    if (del)
      mutate(() => {
        for (const surf of Object.values(ctx().r.surfaces))
          if (surf.parts) surf.parts = surf.parts.filter((x) => x.id !== del.dataset.partDel);
      });
  }
  q('#mw-surfaces').addEventListener('change', (e) => {
    const input = e.target.closest('[data-part]');
    if (!input) return;
    const v = parsePart(input.value);
    if (!v) {
      input.setCustomValidity('Saisir L × H (ex. 1,2 x 2,5) ou une surface en m²');
      input.reportValidity();
      return;
    }
    input.setCustomValidity('');
    mutate(() => {
      for (const surf of Object.values(ctx().r.surfaces))
        for (const x of surf.parts || []) if (x.id === input.dataset.part) Object.assign(x, v);
    });
  });
  q('#mw-smoke').addEventListener('click', (e) => {
    const b = e.target.closest('[data-smoke]');
    if (!b) return;
    const i = +b.dataset.smoke;
    mutate(() => {
      const r = ctx().r;
      if (r.enfumage === i) delete r.enfumage;
      else r.enfumage = i;
    });
  });
  function itemRow(x, list = 'items') {
    const extra =
      list === 'elements'
        ? '<button type="button" data-item-action class="item-act cursor-interaction' +
          (x.action ? ' is-set' + (x.action === 'Déposer' ? ' is-remove' : '') : '') +
          '" aria-label="Action prévue : ' +
          esc(x.action || 'à choisir') +
          '">' +
          esc(x.action || 'Action ?') +
          '</button>'
        : list === 'meubles'
          ? '<button type="button" data-item-kind class="item-act is-set cursor-interaction" aria-label="Type de meuble : ' +
            esc(x.kind) +
            '">' +
            esc(x.kind) +
            '</button>'
          : '';
    return (
      '<div class="item-row' +
      (extra ? ' has-act' : '') +
      '" data-item="' +
      esc(x.id) +
      '" data-list="' +
      list +
      '"><input data-item-field="label" list="' +
      LISTS[list].labels +
      '" maxlength="200" placeholder="Libellé" aria-label="Libellé ' +
      (list === 'items' ? 'de la quantité' : list === 'elements' ? 'de l’élément' : 'du meuble') +
      '" value="' +
      esc(x.label) +
      '"><span class="unit-input"><input data-item-field="qty" type="number" min="0" max="100000" step="0.01" inputmode="decimal" aria-label="Quantité" placeholder="—" value="' +
      (x.qty === null ? '' : x.qty) +
      '"><span class="unit" aria-hidden="true">' +
      esc(x.unit) +
      '</span></span><div class="item-units" role="group" aria-label="Unité">' +
      C.UNITS.map(
        (u) =>
          '<button type="button" data-item-unit="' +
          u +
          '" aria-pressed="' +
          (u === x.unit) +
          '" class="cursor-interaction">' +
          UNIT_NAMES[u] +
          '</button>',
      ).join('') +
      '</div>' +
      extra +
      '<input data-item-field="note" maxlength="4000" placeholder="Précision (repère, matériau…)" aria-label="Précision" value="' +
      esc(x.note) +
      '"><button type="button" data-item-delete="' +
      esc(x.id) +
      '" class="icon-action trash-action cursor-interaction" aria-label="Supprimer cette quantité" data-tooltip="Supprimer cette quantité"><i data-lucide="trash-2" aria-hidden="true"></i></button></div>'
    );
  }
  // 0.21.0 (AvG) : constats rapides selon le sinistre de la mission. Un toucher ajoute la
  // phrase à la note de la pièce, un second toucher l'enlève. Liste à affiner avec AvG.
  const CONSTATS = {
    'Suies / incendie': [
      'Suie grasse',
      'Suie sèche',
      'Odeur de fumée',
      'Traces sur menuiseries',
      'Dépôts noirs aux angles',
      'Plastiques fondus',
    ],
    'Dégât des eaux': [
      'Auréoles',
      'Peinture cloquée',
      'Papier peint décollé',
      'Moisissures',
      'Bois gonflé',
      'Odeur d’humidité',
    ],
    Plomb: ['Peinture écaillée', 'Peintures anciennes', 'Enfants dans le logement'],
    Amiante: ['Matériau suspect', 'Repérage à demander', 'Prélèvement fait'],
  };
  const noteHas = (notes, phrase) =>
    new RegExp('(^|[\\n.] ?)' + phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\.', 'i').test(
      notes || '',
    );
  function renderConstats(r) {
    let box = q('#mw-constats');
    if (!box) {
      box = document.createElement('div');
      box.id = 'mw-constats';
      box.className = 'constats';
      q('#mw-room-notes').closest('label').before(box);
    }
    const chosen = C.missionOf(ctx().p).sinistres,
      groups = (chosen.length ? chosen : Object.keys(CONSTATS)).filter((k) => CONSTATS[k]);
    box.innerHTML =
      '<span class="constats-title">Constats rapides</span>' +
      groups
        .map(
          (k) =>
            '<div class="constats-group"><span>' +
            esc(k) +
            '</span>' +
            CONSTATS[k]
              .map(
                (c) =>
                  '<button type="button" class="cursor-interaction" data-constat="' +
                  esc(c) +
                  '" aria-pressed="' +
                  noteHas(r.notes, c) +
                  '">' +
                  esc(c) +
                  '</button>',
              )
              .join('') +
            '</div>',
        )
        .join('');
  }
  q('#mw-pane-notes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-constat]');
    if (!b) return;
    const phrase = b.dataset.constat;
    mutate(() => {
      const r = ctx().r,
        notes = r.notes || '';
      if (noteHas(notes, phrase)) {
        const esc2 = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        r.notes = notes
          .replace(new RegExp('(^|\\n| )' + esc2 + '\\.', 'i'), '$1')
          .replace(/ {2,}/g, ' ')
          .replace(/^ +| +$/gm, '')
          .replace(/\n{2,}/g, '\n')
          .trim();
      } else {
        const sep = !notes.trim() ? '' : /[\n]$/.test(notes) ? '' : ' ';
        r.notes = (notes.replace(/\s+$/, '') + sep + phrase + '.').slice(0, 4000);
      }
    });
  });
  function renderNotes(r, m) {
    const notes = q('#mw-room-notes');
    if (document.activeElement !== notes) notes.value = r.notes || '';
    renderConstats(r);
    const items = r.items || [];
    renderVisitExtras(r);
    q('#mw-items').innerHTML = items.length
      ? items.map((x) => itemRow(x, 'items')).join('')
      : '<p class="muted items-empty">Aucune quantité pour cette pièce. Choisissez une unité ci-dessous pour en ajouter une.</p>';
    const used = new Set(ITEM_LABELS);
    for (const pr of projects)
      for (const room of C.roomsIn(pr))
        for (const x of room.items || []) if (x.label.trim()) used.add(x.label.trim());
    q('#mw-item-labels').innerHTML = [...used]
      .slice(0, 300)
      .map((v) => '<option value="' + esc(v) + '"></option>')
      .join('');
    const facade = r.shape === 'facade',
      v = C.volume(r);
    q('#mw-notes-floor').innerHTML = facade ? 'Sans objet' : area(m.error ? NaN : m.area);
    q('#mw-notes-walls').innerHTML = area(m.valid ? m.wallNet : NaN);
    q('#mw-notes-volume').innerHTML = facade
      ? 'Sans objet'
      : v === null
        ? 'À confirmer'
        : fmt(v) + ' <small>m³</small>';
    q('#mw-volume-help').textContent = facade
      ? ''
      : v === null
        ? 'Volume calculé seulement pour un plafond horizontal à hauteur uniforme.'
        : 'Volume = sol × hauteur.';
  }
  function findItem(id) {
    const r = ctx().r;
    for (const list of Object.keys(LISTS)) {
      const x = (r[list] || []).find((y) => y.id === id);
      if (x) return x;
    }
    return null;
  }
  function listOf(id) {
    const r = ctx().r;
    return Object.keys(LISTS).find((list) => (r[list] || []).some((y) => y.id === id));
  }
  // Ajouts rapides selon le sinistre de la mission (les libellés restent modifiables).
  const ELEMENT_SUGGESTIONS = {
    Plomb: ['Volets', 'Garde-corps', 'Huisserie', 'Canalisations apparentes', 'Escalier (marches)'],
    'Suies / incendie': [
      'Radiateur',
      'Luminaires',
      'Prises et interrupteurs',
      'Bouches VMC',
      'Volets',
    ],
    'Dégât des eaux': ['Radiateur', 'Doublage', 'Isolant', 'Faux-plafond', 'Canalisations'],
    Amiante: ['Dalles de sol', 'Conduit fibres-ciment', 'Colle de faïence', 'Joints', 'Flocage'],
  };
  // Mobilier (0.9.0, AvG) : rattaché = fixé au bâti (cuisine, salle de bain, radiateur,
  // applique, plafonnier…), libre = qui se déplace. Deux blocs séparés, une puce par meuble.
  const MOBILIER = {
    Rattaché: [
      'Meuble haut de cuisine',
      'Meuble bas de cuisine',
      'Meuble colonne',
      'Plan de travail',
      'Bloc WC',
      'Meuble vasque',
      'Placard',
      'Dressing',
      'Radiateur',
      'Applique',
      'Plafonnier',
      'Étagère fixée',
    ],
    Libre: [
      'Canapé',
      'Fauteuil',
      'Table',
      'Chaise',
      'Lit',
      'Armoire',
      'Commode',
      'Buffet',
      'Bibliothèque',
      'Meuble TV',
    ],
  };
  // 0.18.0 (AvG) : l'électroménager détaillé, dans son propre bloc. Libre par défaut (un four
  // encastré passe en rattaché). « Électroménager » seul reste reconnu pour les anciens relevés.
  const APPAREILS = [
    'Réfrigérateur',
    'Four',
    'Micro-ondes',
    'Plaque de cuisson',
    'Hotte',
    'Lave-vaisselle',
    'Lave-linge',
    'Sèche-linge',
    'Petit électroménager',
  ];
  const isAppareil = (x) => APPAREILS.includes(x.label) || x.label === 'Électroménager';
  // Meubles à façades : on demande tout de suite portes et tiroirs (cuisine haute ou basse).
  const asksFronts = (label) => /^Meuble (haut|bas) de cuisine$|^Meuble colonne$/.test(label);
  const MEUBLE_LABELS = [...MOBILIER.Rattaché, ...MOBILIER.Libre, ...APPAREILS];
  let mobEdit = null;
  function mobPill(x) {
    const fronts = C.frontsText(x),
      detail = [fronts, x.note].filter((v) => v && v.trim()).join(' · ');
    return (
      '<div class="mob-pill' +
      (mobEdit === x.id ? ' is-open' : '') +
      '" data-meuble="' +
      esc(x.id) +
      '"><button type="button" data-mob-minus class="mob-step cursor-interaction" aria-label="Un ' +
      esc(x.label || 'meuble') +
      ' de moins">−</button><button type="button" data-mob-edit class="mob-name cursor-interaction" aria-expanded="' +
      (mobEdit === x.id) +
      '">' +
      esc(x.label || 'Sans nom') +
      (x.qty > 1 ? ' <b>×' + x.qty + '</b>' : '') +
      (isAppareil(x) && x.kind === 'Rattaché' ? ' <small>encastré</small>' : '') +
      (detail ? ' <small>' + esc(detail) + '</small>' : '') +
      '</button><button type="button" data-mob-plus class="mob-step cursor-interaction" aria-label="Un ' +
      esc(x.label || 'meuble') +
      ' de plus">+</button></div>'
    );
  }
  function renderMobilier(r) {
    const list = r.meubles || [];
    for (const [kind, key] of [
      ['Rattaché', 'rattache'],
      ['Libre', 'libre'],
      ['Appareil', 'appareil'],
    ]) {
      const mine = list.filter((x) =>
          kind === 'Appareil' ? isAppareil(x) : !isAppareil(x) && (x.kind || 'Libre') === kind,
        ),
        count = mine.reduce((a, x) => a + (x.qty > 0 ? x.qty : 1), 0);
      q('#mw-mob-count-' + key).textContent = count ? String(count) : '';
      q('#mw-mob-' + key).innerHTML = mine.length
        ? mine.map(mobPill).join('')
        : '<p class="muted mob-empty">Aucun.</p>';
      const addKind = kind === 'Appareil' ? 'Libre' : kind;
      q('#mw-mob-add-' + key).innerHTML =
        (kind === 'Appareil' ? APPAREILS : MOBILIER[kind])
          .map(
            (v) =>
              '<button type="button" class="chip cursor-interaction" data-mob-add="' +
              esc(v) +
              '" data-kind="' +
              addKind +
              '">+ ' +
              esc(v) +
              '</button>',
          )
          .join('') +
        (kind === 'Appareil'
          ? ''
          : '<button type="button" class="chip cursor-interaction" data-mob-add="" data-kind="' +
            kind +
            '">+ Autre…</button>');
    }
    const open = list.find((x) => x.id === mobEdit);
    if (!open) mobEdit = null;
    const num = (field, label) =>
      '<label class="mob-front">' +
      label +
      '<input data-item-field="' +
      field +
      '" type="number" min="0" max="' +
      C.MAX_FRONTS +
      '" step="1" inputmode="numeric" placeholder="—" value="' +
      (Number.isInteger(open[field]) ? open[field] : '') +
      '"></label>';
    q('#mw-meubles').innerHTML = open
      ? '<div class="mob-edit-row' +
        (isAppareil(open) ? ' is-appareil' : '') +
        '" data-item="' +
        esc(open.id) +
        '"><label>' +
        (isAppareil(open) ? 'Appareil' : 'Meuble') +
        '<input data-item-field="label" list="mw-meuble-labels" maxlength="200" value="' +
        esc(open.label) +
        '"></label><label>Nombre<input data-item-field="qty" type="number" min="0" max="100000" step="1" inputmode="numeric" value="' +
        (open.qty === null ? '' : open.qty) +
        '"></label>' +
        (isAppareil(open)
          ? ''
          : num('portes', 'Portes (en tout)') + num('tiroirs', 'Tiroirs (en tout)')) +
        '<label class="mob-note">Précision<input data-item-field="note" maxlength="4000" placeholder="Matériau, repère, état…" value="' +
        esc(open.note || '') +
        '"></label><div class="mob-edit-actions"><button type="button" data-item-kind class="cursor-interaction">' +
        (isAppareil(open)
          ? open.kind === 'Rattaché'
            ? 'Pas encastré'
            : 'Encastré'
          : 'Passer en ' + (open.kind === 'Rattaché' ? 'libre' : 'rattaché')) +
        '</button><button type="button" data-mob-delete class="quiet cursor-interaction">Retirer</button><button type="button" data-mob-close class="primary cursor-interaction">OK</button></div></div>'
      : '';
  }
  function elementSuggestions() {
    const s = C.missionOf(ctx().p).sinistres;
    const list = s.length ? s : ['Suies / incendie'];
    return [...new Set(list.flatMap((x) => ELEMENT_SUGGESTIONS[x] || []))].slice(0, 8);
  }
  function renderVisitExtras(r) {
    q('#mw-elements').innerHTML = (r.elements || []).length
      ? r.elements.map((x) => itemRow(x, 'elements')).join('')
      : '<p class="muted items-empty">Aucun élément. Plinthes et portes ou fenêtres se calculent depuis les mesures.</p>';
    renderMobilier(r);
    const sugg = elementSuggestions();
    q('#mw-element-suggest').innerHTML = sugg
      .map(
        (v) =>
          '<button type="button" class="chip cursor-interaction" data-element-label="' +
          esc(v) +
          '">+ ' +
          esc(v) +
          '</button>',
      )
      .join('');
    q('#mw-element-labels').innerHTML = ['Plinthes', 'Porte', 'Fenêtre', ...sugg]
      .map((v) => '<option value="' + esc(v) + '"></option>')
      .join('');
    q('#mw-meuble-labels').innerHTML = MEUBLE_LABELS.map(
      (v) => '<option value="' + esc(v) + '"></option>',
    ).join('');
    const plinth = C.plinthes(r);
    q('[data-element-quick="plinthes"]').disabled = plinth === null;
    q('[data-element-quick="menuiseries"]').disabled = !r.openings.length;
    // 0.18.0 (AvG) : niveau lisible d'un coup d'œil, du vert (aucun) au brun-noir (très fort).
    q('#mw-smoke').innerHTML = C.ENFUMAGE.map(
      (v, i) =>
        '<button type="button" class="chip smoke-chip ' +
        SMOKE_CLASS[i] +
        ' cursor-interaction" data-smoke="' +
        i +
        '" aria-pressed="' +
        (r.enfumage === i) +
        '"><span class="smoke-dot" aria-hidden="true"></span>' +
        v +
        '</button>',
    ).join('');
    const todo = smokeMissing(ctx().p, r);
    // 0.23.1 (AvG) : pas d'enfumage en dégât des eaux seul. Gardé si « Suies / incendie » est
    // aussi coché, ou si la pièce a déjà un niveau (pour pouvoir le voir et le changer).
    q('.smoke-block').hidden = !smokeShown(ctx().p, r);
    q('.smoke-block').classList.toggle('is-todo', todo);
    q('.smoke-block .question').textContent = todo ? 'Enfumage à renseigner' : 'Niveau d’enfumage';
  }
  function addToList(list, entry) {
    const r = ctx().r;
    if ((r[list] || []).length >= LISTS[list].max) {
      message('Cette pièce contient déjà ' + LISTS[list].max + ' lignes de ce type.', true);
      return false;
    }
    return mutate(() => (r[list] = [...(r[list] || []), ...[].concat(entry)]));
  }
  q('#mw-room-notes').addEventListener('input', (e) =>
    mutate(
      () => (ctx().r.notes = e.target.value.slice(0, 4000)),
      () => {},
    ),
  );
  q('#mw-pane-mobilier').addEventListener('input', itemInput);
  q('#mw-pane-notes').addEventListener('input', itemInput);
  function itemInput(e) {
    const field = e.target.dataset.itemField;
    if (!field) return;
    const id = e.target.closest('[data-item]').dataset.item;
    mutate(
      () => {
        const x = findItem(id);
        if (!x) return;
        if (field === 'qty') {
          const raw = e.target.value.trim();
          const n = Number(raw);
          x.qty = raw !== '' && Number.isFinite(n) && n >= 0 && n <= 100000 ? n : null;
        } else if (field === 'portes' || field === 'tiroirs') {
          const n = Number(e.target.value.trim());
          if (e.target.value.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= C.MAX_FRONTS)
            x[field] = n;
          else delete x[field];
        } else x[field] = e.target.value.slice(0, field === 'label' ? 200 : 4000);
      },
      () => {},
    );
  }
  q('#mw-pane-mobilier').addEventListener('change', () => renderMobilier(ctx().r));
  q('#mw-pane-mobilier').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const pill = btn.closest('[data-meuble]'),
      id = pill?.dataset.meuble || btn.closest('[data-item]')?.dataset.item;
    if (btn.hasAttribute('data-mob-add')) {
      const label = btn.dataset.mobAdd,
        kind = btn.dataset.kind,
        same = label && (ctx().r.meubles || []).find((x) => x.label === label && x.kind === kind);
      // Retoucher un meuble déjà noté en compte un de plus, plutôt qu'une seconde ligne.
      if (same) mutate(() => (same.qty = (same.qty > 0 ? same.qty : 1) + 1));
      else {
        const entry = { ...C.item(label, 'u'), qty: 1, kind };
        if (!label || asksFronts(label)) mobEdit = entry.id;
        if (addToList('meubles', entry) && mobEdit === entry.id)
          q('#mw-meubles [data-item-field="' + (label ? 'portes' : 'label') + '"]')?.focus();
      }
      return;
    }
    if (btn.hasAttribute('data-mob-plus') || btn.hasAttribute('data-mob-minus')) {
      const up = btn.hasAttribute('data-mob-plus');
      mutate(() => {
        const r = ctx().r,
          x = findItem(id);
        if (!x) return;
        const n = (x.qty > 0 ? x.qty : 1) + (up ? 1 : -1);
        if (n > 0) x.qty = Math.min(n, 100000);
        else r.meubles = r.meubles.filter((y) => y.id !== id);
      });
      return;
    }
    if (btn.hasAttribute('data-mob-edit')) {
      mobEdit = mobEdit === id ? null : id;
      renderMobilier(ctx().r);
      if (mobEdit) q('#mw-meubles [data-item-field="note"]')?.focus();
      return;
    }
    if (btn.hasAttribute('data-item-kind'))
      return mutate(() => {
        const x = findItem(id);
        if (x) x.kind = x.kind === 'Rattaché' ? 'Libre' : 'Rattaché';
      });
    if (btn.hasAttribute('data-mob-delete')) {
      mobEdit = null;
      return mutate(() => {
        const r = ctx().r;
        r.meubles = r.meubles.filter((y) => y.id !== id);
      });
    }
    if (btn.hasAttribute('data-mob-close')) {
      mobEdit = null;
      renderMobilier(ctx().r);
    }
  });
  q('#mw-pane-notes').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.itemAdd || btn.dataset.elementAdd) {
      const unit = btn.dataset.itemAdd || btn.dataset.elementAdd,
        list = btn.dataset.elementAdd ? 'elements' : 'items';
      if (
        addToList(list, {
          ...C.item('', unit),
          ...(list === 'elements' ? { action: '' } : {}),
        })
      )
        qa('#mw-' + list + ' [data-item-field="label"]')
          .at(-1)
          ?.focus();
      return;
    }
    if (btn.dataset.meubleAdd) {
      if (addToList('meubles', { ...C.item('', 'u'), qty: 1, kind: btn.dataset.meubleAdd }))
        qa('#mw-meubles [data-item-field="label"]').at(-1)?.focus();
      return;
    }
    if (btn.dataset.elementLabel) {
      addToList('elements', { ...C.item(btn.dataset.elementLabel, 'u'), action: '' });
      return;
    }
    if (btn.dataset.elementQuick === 'plinthes') {
      const r = ctx().r,
        v = C.plinthes(r);
      if (v === null) return;
      if (
        addToList('elements', {
          ...C.item('Plinthes', 'ml'),
          qty: v,
          action: '',
          note: 'Périmètre moins les portes',
        })
      )
        message('Plinthes ajoutées : ' + fmt(v) + ' ml.');
      return;
    }
    if (btn.dataset.elementQuick === 'menuiseries') {
      const r = ctx().r;
      const rows = r.openings.map((o) => ({
        ...C.item(o.type + ' (mur ' + o.wall.replace('wall', '') + ')', 'u'),
        qty: o.qty || 1,
        action: '',
        note: fmt(o.width) + ' × ' + fmt(o.height) + ' m',
      }));
      if (addToList('elements', rows))
        message(
          rows.length +
            ' menuiserie' +
            (rows.length > 1 ? 's' : '') +
            ' ajoutée' +
            (rows.length > 1 ? 's' : '') +
            '.',
        );
      return;
    }
    if (btn.hasAttribute('data-item-action')) {
      const id = btn.closest('[data-item]').dataset.item;
      mutate(() => {
        const x = findItem(id);
        const order = ['', ...C.ELEMENT_ACTIONS];
        if (x) x.action = order[(order.indexOf(x.action || '') + 1) % order.length];
      });
      return;
    }
    if (btn.hasAttribute('data-item-kind')) {
      const id = btn.closest('[data-item]').dataset.item;
      mutate(() => {
        const x = findItem(id);
        if (x) x.kind = x.kind === 'Rattaché' ? 'Libre' : 'Rattaché';
      });
      return;
    }
    if (btn.dataset.itemUnit) {
      const id = btn.closest('[data-item]').dataset.item;
      mutate(() => {
        const x = findItem(id);
        if (x) x.unit = btn.dataset.itemUnit;
      });
      return;
    }
    if (btn.dataset.itemDelete) {
      const id = btn.dataset.itemDelete,
        x = findItem(id);
      if (!x) return;
      const empty = !x.label.trim() && x.qty === null && !x.note.trim();
      // Deux appuis pour supprimer une ligne remplie : pas de boîte de dialogue au doigt.
      if (!empty && btn.dataset.armed !== 'true') {
        btn.dataset.armed = 'true';
        btn.classList.add('armed');
        btn.setAttribute('aria-label', 'Appuyer encore pour supprimer');
        message(
          'Appuyez une seconde fois sur la poubelle pour supprimer « ' +
            (x.label || 'cette quantité') +
            ' ».',
        );
        return;
      }
      const list = listOf(id);
      mutate(() => {
        const r = ctx().r;
        r[list] = r[list].filter((y) => y.id !== id);
      });
      message(
        LISTS[list].name[0].toUpperCase() +
          LISTS[list].name.slice(1) +
          ' supprimé' +
          (list === 'items' ? 'e' : '') +
          '.',
      );
    }
  });

  function quantityTable(item) {
    const totals = U.quantities(C, item),
      names = { sol: 'Sol', plafond: 'Plafond et rampants', murs: 'Murs' };
    return (
      '<div class="table-wrap"><table class="quantity-table"><thead><tr><th>Famille</th><th class="number">Brut mesuré m²</th><th class="number">Net après ouvertures m²</th><th class="number">Sélection à traiter m²</th></tr></thead><tbody>' +
      totals.families
        .map(
          (f) =>
            '<tr data-family="' +
            f.key +
            '"><th scope="row">' +
            names[f.key] +
            ((f.key === 'sol' && totals.estimated) ||
            (f.key === 'plafond' && totals.ceilingEstimated)
              ? ' · estimé'
              : '') +
            '</th>' +
            ['gross', 'net', 'treated']
              .map(
                (k) =>
                  '<td class="number" data-quantity="' +
                  k +
                  '">' +
                  (f.applicable ? fmt(f[k]) : 'Sans objet') +
                  '</td>',
              )
              .join('') +
            '</tr>',
        )
        .join('') +
      '</tbody></table></div>'
    );
  }
  // Pastilles d'état des onglets : ok = rempli, warn = à vérifier, vide = rien saisi.
  function dot(id, state, label) {
    const n = q('#mw-dot-' + id);
    if (!n) return;
    n.dataset.state = state || '';
    n.closest('[role=tab]').title = label || '';
  }
  function renderTabDots(r, m, t) {
    dot(
      'geometry',
      m.error ? '' : m.valid && !m.estimated && !m.warning ? 'ok' : 'warn',
      m.error
        ? 'Dimensions à saisir'
        : m.valid && !m.estimated
          ? 'Mesures complètes'
          : 'Mesures à confirmer',
    );
    const n = r.openings.length;
    dot('openings', n ? 'ok' : '', n ? n + ' ouverture' + (n > 1 ? 's' : '') : 'Aucune ouverture');
    dot(
      'surfaces',
      !t.selectedZones ? '' : t.missingMaterials ? 'warn' : 'ok',
      !t.selectedZones
        ? 'Aucune surface à traiter'
        : t.missingMaterials
          ? 'Revêtements à renseigner'
          : 'Traitements renseignés',
    );
    const nm = (r.meubles || []).length;
    dot('mobilier', nm ? 'ok' : '', nm ? nm + ' meuble' + (nm > 1 ? 's' : '') : 'Aucun meuble');
    const items = [...(r.items || []), ...(r.elements || [])],
      open = items.some((x) => x.qty === null);
    dot(
      'notes',
      !items.length && !(r.notes || '').trim() ? '' : open ? 'warn' : 'ok',
      open ? 'Quantités à compléter' : items.length || r.notes ? 'Carnet rempli' : 'Carnet vide',
    );
  }
  function renderUX(r) {
    const m = C.measure(r),
      t = U.quantities(C, r);
    const facade = r.shape === 'facade',
      v = C.volume(r);
    q('#mw-hero-label').textContent = facade ? 'Mur net' : 'Sol' + (m.estimated ? ' · estimé' : '');
    q('#mw-hero-area').innerHTML = area(
      m.error ? NaN : facade ? (m.valid ? m.wallNet : NaN) : m.area,
    );
    q('#mw-head-walls-tile').hidden = facade;
    q('#mw-head-walls').innerHTML = area(m.valid ? m.wallNet : NaN);
    q('#mw-head-volume').innerHTML = facade
      ? 'Sans objet'
      : v === null
        ? m.error
          ? '—'
          : 'À confirmer'
        : fmt(v) + ' <small>m³</small>';
    renderTabDots(r, m, t);
    if (q('#mw-tab-humidite').hidden === isDde() || (tab === 'humidite' && !isDde())) setTab(tab);
    renderHumidite(r);
    const nh = (r.humidite || []).length;
    dot('humidite', nh ? 'ok' : '', nh ? nh + ' relevé' + (nh > 1 ? 's' : '') : 'Aucun relevé');
    q('#mw-treatment-metrics').innerHTML = quantityTable(r);
    q('#mw-summary-piece').innerHTML = quantityTable(r);
    q('#mw-summary-project').innerHTML = quantityTable(ctx().p);
    const missing = t.missingMaterials && C.stepIssues(r, 'surfaces').find((e) => e.surface);
    q('#mw-material-status').innerHTML = !t.selectedZones
      ? 'Aucun traitement présumé. Sélectionnez les surfaces concernées.'
      : t.missingMaterials
        ? esc(t.missingMaterials + ' zone(s) à traiter sans revêtement.') +
          (missing
            ? ' <button type="button" class="link-action fix-link is-todo cursor-interaction"' +
              fixAttrs(ctx().b, ctx().f, r, { surface: missing.surface, index: missing.index }) +
              '>Compléter →</button>'
            : '')
        : 'Revêtements renseignés pour les zones sélectionnées.';
  }
  function renderOpeningPlan() {
    const r = ctx().r;
    if (!r) return;
    const original = q('#mw-plan'),
      host = q('#mw-opening-plan-host');
    const svg = original.cloneNode(true);
    svg.querySelectorAll('[data-plan-wall],[data-closure-gap]').forEach((n) => {
      n.removeAttribute('data-plan-wall');
      n.removeAttribute('data-closure-gap');
    });
    svg.id = 'mw-opening-plan';
    svg.setAttribute('aria-label', 'Plan de la pièce — choisir le mur de l’ouverture');
    host.replaceChildren(svg);
    const selected = q('#mw-opening-wall').value;
    q('#mw-opening-plan-selected').textContent = selected
      ? 'Mur ' + selected.slice(4) + ' sélectionné'
      : 'Renseignez la géométrie dans Dimensions.';
    const g = C.geometry(r);
    if (g.error || original.dataset.illustration === 'true') return;
    const add = (node, key) => {
      node.dataset.openingPlanWall = key;
      node.setAttribute('class', 'opening-wall-target' + (selected === key ? ' selected' : ''));
      node.setAttribute('tabindex', '0');
      node.setAttribute('role', 'button');
      node.setAttribute('aria-label', 'Choisir le mur ' + key.slice(4));
      node.setAttribute('aria-pressed', String(selected === key));
      svg.appendChild(node);
    };
    const ns = 'http://www.w3.org/2000/svg';
    if (r.shape === 'circle') {
      const c = svg.querySelector('circle.outline');
      if (c) add(c.cloneNode(), 'wallA');
    } else if (r.shape === 'facade') {
      const p = svg.querySelector('polygon.outline');
      if (p) add(p.cloneNode(), 'wallA');
    } else {
      const outline = svg.querySelector('.outline');
      if (!outline?.points) return;
      const points = Array.from(outline.points, (p) => [p.x, p.y]);
      for (let i = 0; i < g.lengths.length; i++) {
        const a = points[i],
          b = points[(i + 1) % points.length];
        if (!a || !b) continue;
        const line = document.createElementNS(ns, 'line');
        for (const [k, v] of Object.entries({ x1: a[0], y1: a[1], x2: b[0], y2: b[1] }))
          line.setAttribute(k, v);
        add(line, C.wallKey(i));
      }
    }
  }
  function chooseOpeningWall(event) {
    const target = event.target.closest('[data-opening-plan-wall]');
    if (!target) return;
    if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    mutate(
      () => {
        q('#mw-opening-wall').value = target.dataset.openingPlanWall;
        rememberOpening();
      },
      () => {
        previewOpening();
        renderOpeningPlan();
      },
    );
  }
  q('#mw-opening-plan-host').addEventListener('click', chooseOpeningWall);
  q('#mw-opening-plan-host').addEventListener('keydown', chooseOpeningWall);

  function renderBulk(m) {
    const facade = ctx().r?.shape === 'facade';
    q('#mw-bulk-mode option[value="floor"]').disabled = facade;
    q('#mw-bulk-mode option[value="ceiling"]').disabled = facade;
    // Pas d'événement « change » ici : son écouteur rappelle renderBulk (boucle sans fin,
    // corrigée en 0.22.1).
    if (facade && ['floor', 'ceiling'].includes(q('#mw-bulk-mode').value))
      q('#mw-bulk-mode').value = 'all';
    const walls = (m.rows || []).filter((s) => s.wall),
      mode = q('#mw-bulk-mode').value;
    const valid = new Set(walls.map((s) => s.key));
    bulkWalls.forEach((k) => {
      if (!valid.has(k)) bulkWalls.delete(k);
    });
    q('#mw-bulk-checks').hidden = mode !== 'selected';
    q('#mw-bulk-checks').innerHTML = walls
      .map(
        (s) =>
          '<label class="check cursor-interaction"><input type="checkbox" data-bulk-wall="' +
          s.key +
          '"' +
          (bulkWalls.has(s.key) ? ' checked' : '') +
          '>' +
          s.label +
          '</label>',
      )
      .join('');
    q('#mw-bulk-apply').disabled = !!m.error || (mode === 'selected' && bulkWalls.size === 0);
    const bulkFam = surfaceFamily(
      mode === 'floor' ? 'floor' : mode === 'ceiling' ? 'ceiling' : 'wallA',
      ctx().r,
    );
    q('#mw-bulk-support').setAttribute('list', 'mw-supports-' + bulkFam);
    q('#mw-bulk-finish').setAttribute('list', 'mw-finishes-' + bulkFam);
    q('#mw-bulk-apply').textContent =
      mode === 'selected'
        ? 'Appliquer (' + bulkWalls.size + ')'
        : mode === 'all'
          ? 'Appliquer à tous'
          : 'Appliquer';
  }
  // ── 0.10.1 : Bureau par pièce (retour AvG) ─────────────────────────────────────────────
  // AvG n'additionne jamais entre pièces ni entre sol, murs et plafond pour son devis : pas de
  // total mélangé. Une fiche par pièce, une ligne par surface × action × support (nettoyer en
  // bleu, déposer en orange), puis menuiseries, éléments et mobilier. Ce qui bloque reste en
  // orange en tête.
  const bureau = document.createElement('div');
  bureau.id = 'mw-bureau';
  bureau.className = 'bureau';
  q('#mw-pane-summary .summary-hero').before(bureau);
  const bureauMore = document.createElement('details');
  bureauMore.className = 'advanced bureau-more';
  bureauMore.innerHTML =
    '<summary class="cursor-interaction">Détail des calculs (pour vérifier)</summary>';
  q('#mw-pane-summary').append(bureauMore);
  qa(
    '#mw-pane-summary > .summary-hero, #mw-pane-summary > .quantity-summary, #mw-pane-summary > .summary-section, #mw-pane-summary > details.advanced:not(.bureau-more), #mw-pane-summary > .fineprint',
  ).forEach((n) => bureauMore.append(n));
  function roomState(r) {
    const m = C.measure(r);
    return {
      complete: !m.error && m.valid,
      reason:
        !(r.l > 0) && !(r.w > 0) && !(r.h > 0) && !r.free?.points?.length
          ? 'mesures à saisir'
          : (m.error || 'mesures à confirmer').replace(/\.$/, ''),
    };
  }
  const lowerFirst = (t) => (t ? t[0].toLowerCase() + t.slice(1) : t);
  // Renvoie du HTML (area() met l'unité en <small>).
  const qtyText = (l) =>
    l.quantite === null || l.quantite === undefined
      ? 'à compléter'
      : l.unite === '%'
        ? esc(String(Math.round(l.quantite * 10) / 10).replace('.', ',') + ' %')
        : l.unite === 'm²'
          ? area(l.quantite)
          : esc(
              (Number.isInteger(l.quantite) ? String(l.quantite) : fmt(l.quantite)) +
                (l.unite ? ' ' + l.unite : ''),
            );
  // 0.21.0 (AvG) : au Bureau, un clic sur une quantité la copie (à coller dans Odoo).
  const copyAttr = (l) =>
    l && Number.isFinite(l.quantite)
      ? ' data-copy="' +
        esc(fmt(l.quantite)) +
        '" title="Copier ' +
        esc(fmt(l.quantite)) +
        '" tabindex="0" role="button"'
      : '';
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const t = document.createElement('textarea');
      t.value = text;
      t.style.position = 'fixed';
      t.style.opacity = '0';
      document.body.append(t);
      t.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {}
      t.remove();
      return ok;
    }
  }
  root.addEventListener('click', (e) => {
    const c = e.target.closest('[data-copy]');
    if (c) {
      copyText(c.dataset.copy).then((ok) => {
        if (!ok) return message('Copie impossible sur cet appareil.', true);
        message(c.dataset.copy + ' copié : collez-le dans Odoo.');
        qa('[data-copy].is-copied').forEach((n) => n.classList.remove('is-copied'));
        c.classList.add('is-copied');
      });
      return;
    }
    const j = e.target.closest('[data-bureau-jump]');
    if (j)
      q('[data-room-card="' + j.dataset.bureauJump + '"]')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
  });
  root.addEventListener('keydown', (e) => {
    const c = e.target.closest?.('[data-copy]');
    if (c && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      c.click();
    }
  });
  function renderBureau(p) {
    const rows = [];
    for (const b of p.buildings)
      for (const f of b.floors)
        for (const r of f.rooms)
          rows.push({ b, f, r, ...roomState(r), lines: C.devisRoomLines(p, b, f, r) });
    const todo = rows.filter((x) => !x.complete),
      mission = C.missionOf(p),
      place = (x) =>
        [p.buildings.length > 1 ? placeLabel(p.buildings, x.b, 'Bâtiment') : '', x.f.name || '']
          .filter(Boolean)
          .join(' · '),
      open = (x, text, cls = '') =>
        '<button type="button" class="link-action cursor-interaction' +
        cls +
        '" data-bureau-open data-bid="' +
        x.b.id +
        '" data-fid="' +
        x.f.id +
        '" data-rid="' +
        x.r.id +
        '">' +
        text +
        '</button>',
      fix = (x, text, cible, cls = '') =>
        '<button type="button" class="link-action fix-link cursor-interaction' +
        cls +
        '"' +
        fixAttrs(x.b, x.f, x.r, cible) +
        '>' +
        text +
        '</button>';
    const head =
      '<div class="bureau-head"><div><h3>Bureau' +
      (mission.client || mission.adresse
        ? ' · ' + esc([mission.client, mission.adresse].filter(Boolean).join(', '))
        : '') +
      '</h3><p class="muted">' +
      esc(
        [
          mission.sinistres.join(', '),
          mission.bpu && 'BPU ' + mission.bpu,
          rows.length + ' pièce' + (rows.length > 1 ? 's' : ''),
        ]
          .filter(Boolean)
          .join(' · '),
      ) +
      '</p></div><div class="bureau-actions">' +
      '<button type="button" data-export-dossier class="cursor-interaction" title="Un seul fichier avec le relevé et ses photos, à reprendre sur un autre appareil">Sauvegarder relevé + photos</button>' +
      (rows.some((x) => x.r.photos?.length)
        ? '<button type="button" data-export-photos class="cursor-interaction">Photos (ZIP)</button>'
        : '') +
      '<button type="button" data-export-report class="cursor-interaction" title="Plan, surfaces, notes et photos de chaque pièce, sans prix">Rapport de visite (PDF)</button><button type="button" data-export="lines" class="cursor-interaction">Lignes détaillées (CSV)</button><button type="button" data-export="devis" class="primary cursor-interaction">Exporter pour le devis (CSV)</button></div></div>';
    // 0.10.3 : un revêtement manquant est une alerte (il compte pour le devis), pas le support.
    const noFinish = rows
      .filter((x) => x.complete)
      .map((x) => ({
        ...x,
        surfaces: x.lines.filter(
          (l) => /^À /.test(l.categorie) && l.cible?.manque === 'revetement',
        ),
      }))
      .filter((x) => x.surfaces.length);
    // 0.18.0 (AvG) : sinistre incendie → chaque pièce doit avoir son niveau d'enfumage.
    const noSmoke = rows.filter((x) => smokeMissing(p, x.r));
    const asks = [
      ...todo.map((x) =>
        fix(x, '<b>' + esc(x.r.name) + '</b> (' + esc(lowerFirst(x.reason)) + ')'),
      ),
      ...noFinish.map((x) =>
        fix(
          x,
          '<b>' +
            esc(x.r.name) +
            '</b> (revêtement à préciser : ' +
            esc(x.surfaces.map((l) => l.libelle).join(', ')) +
            ')',
          x.surfaces[0].cible,
        ),
      ),
      ...(noSmoke.length
        ? [
            'niveau d’enfumage (incendie) de ' +
              noSmoke.map((x) => fix(x, '<b>' + esc(x.r.name) + '</b>', SMOKE_CIBLE)).join(', '),
          ]
        : []),
    ];
    const first = todo[0] || noFinish[0] || noSmoke[0];
    const alert = asks.length
      ? '<div class="bureau-alert" role="status"><span class="bureau-alert-mark" aria-hidden="true">!</span><span><b>À compléter avant le devis</b> : ' +
        asks.join(', ') +
        '.</span>' +
        fix(
          first,
          'Compléter ' + esc(first.r.name) + ' →',
          todo[0] ? null : noFinish[0] ? first.surfaces[0].cible : SMOKE_CIBLE,
          ' bureau-alert-go',
        ) +
        '</div>'
      : '';
    const list = (x, label, items) =>
      items.length
        ? '<p class="room-extra"><span>' +
          label +
          '</span> ' +
          items
            .map(
              (l) =>
                esc(l.libelle) +
                ' <b>' +
                (l.quantite === null && l.cible
                  ? fix(x, 'à compléter', l.cible)
                  : l.unite === 'u' && Number.isFinite(l.quantite)
                    ? '×' + (Number.isInteger(l.quantite) ? l.quantite : fmt(l.quantite))
                    : qtyText(l)) +
                '</b>' +
                (l.note && l.note !== 'À compléter' ? ' <small>(' + esc(l.note) + ')</small>' : ''),
            )
            .join(' · ') +
          '</p>'
        : '';
    // Relevés d'humidité (0.23.0) : « 1 Mur A 42 % · 2 Sol 35 % », jamais additionnés.
    const humList = (ls) =>
      ls.length
        ? '<p class="room-extra"><span>Humidité</span> ' +
          ls
            .map(
              (l, i) =>
                '<i class="hum-item"><i class="hum-num">' +
                (i + 1) +
                '</i> ' +
                esc(l.libelle) +
                ' <b>' +
                qtyText(l) +
                '</b></i>',
            )
            .join(' · ') +
          '</p>'
        : '';
    const card = (x) => {
      const of = (test) => x.lines.filter((l) => test(l.categorie)),
        ref = of((c) => c === 'Mesure').filter((l) => l.quantite !== null),
        // 0.13.3 (AvG) : murs regroupés, avec leur total quand le détail tient sur plusieurs
        // lignes (Mur A à déposer, Murs B, C, D à nettoyer…). Total des murs de la pièce
        // seulement, jamais additionné avec le sol ou le plafond.
        family = (l) =>
          /^wall/.test(l.surfaces?.[0] || '')
            ? 1
            : l.surfaces?.[0] === 'ceiling'
              ? 2
              : l.surfaces?.[0] === 'floor'
                ? 0
                : 3,
        surfaces = of((c) => c === 'À nettoyer' || c === 'À déposer')
          .map((l, i) => [l, i])
          .sort((a, b) => family(a[0]) - family(b[0]) || a[1] - b[1])
          .map(([l]) => l),
        wallLines = surfaces.filter((l) => family(l) === 1).length,
        wallRef = ref.find((l) => /^Murs/.test(l.libelle)),
        wallTotal =
          wallLines > 1 && wallRef
            ? '<div class="room-family"><b>Murs</b><span>total des murs de la pièce</span><strong' +
              copyAttr(wallRef) +
              '>' +
              qtyText(wallRef) +
              '</strong></div>'
            : '',
        smoke = Number.isInteger(x.r.enfumage)
          ? '<span class="smoke ' +
            SMOKE_CLASS[x.r.enfumage] +
            '">Enfumage ' +
            esc(lowerFirst(C.ENFUMAGE[x.r.enfumage])) +
            '</span>'
          : smokeMissing(p, x.r)
            ? fix(x, 'Enfumage ?', SMOKE_CIBLE, ' smoke is-todo')
            : '';
      const title =
        '<header><span class="dot' +
        (x.complete ? ' is-ok' : ' is-todo') +
        '" aria-hidden="true"></span>' +
        open(x, esc(x.r.name), ' room-open') +
        (place(x) ? ' <small>' + esc(place(x)) + '</small>' : '') +
        smoke +
        '</header>';
      if (!x.complete)
        return (
          '<section class="room-card is-todo" data-room-card="' +
          x.r.id +
          '">' +
          title +
          '<p class="todo-text">' +
          fix(x, esc(x.reason) + ' · compléter →') +
          '</p>' +
          bureauPhotos(x.r) +
          '</section>'
        );
      return (
        '<section class="room-card" data-room-card="' +
        x.r.id +
        '">' +
        title +
        (ref.length
          ? '<p class="room-ref">' +
            ref
              .map((l) => esc(l.libelle) + ' <b' + copyAttr(l) + '>' + qtyText(l) + '</b>')
              .join('<span aria-hidden="true"> · </span>') +
            '</p>'
          : '') +
        (surfaces.length
          ? '<div class="room-lines">' +
            surfaces
              .map((l, i) => {
                const clean = l.categorie === 'À nettoyer';
                return (
                  (family(l) === 1 && surfaces.findIndex((y) => family(y) === 1) === i
                    ? wallTotal
                    : '') +
                  '<div class="room-line ' +
                  (wallTotal && family(l) === 1 ? 'is-wall ' : '') +
                  (clean ? 'is-clean' : 'is-remove') +
                  '"><span class="tag">' +
                  (clean ? 'Nettoyer' : 'Déposer') +
                  '</span><b>' +
                  esc(l.libelle) +
                  '</b>' +
                  (l.quantite === null
                    ? '<span>' + fix(x, 'à confirmer →', l.cible, ' is-todo') + '</span>'
                    : l.cible?.manque === 'revetement'
                      ? '<span>' +
                        (l.note ? '<span class="muted">' + esc(l.note) + '</span> ' : '') +
                        fix(x, 'revêtement à préciser →', l.cible, ' is-todo') +
                        '</span>'
                      : '<span class="muted">' +
                        esc(l.note) +
                        (photoCount(x.r, l.surfaces)
                          ? ' · <span class="photo-count">📷 ' +
                            photoCount(x.r, l.surfaces) +
                            '</span>'
                          : '') +
                        (l.cible?.manque === 'support' && /^Murs? /.test(l.libelle)
                          ? ' ' + fix(x, '+ support', l.cible, ' is-quiet')
                          : '') +
                        '</span>') +
                  '<strong' +
                  copyAttr(l) +
                  '>' +
                  qtyText(l) +
                  '</strong></div>'
                );
              })
              .join('') +
            '</div>'
          : '<p class="muted room-none">Aucune surface à nettoyer ni à déposer.</p>') +
        list(
          x,
          'Menuiseries',
          of((c) => c === 'Menuiserie'),
        ) +
        list(
          x,
          'Éléments',
          of((c) => c === 'Élément'),
        ) +
        list(
          x,
          'Mobilier rattaché',
          of((c) => c === 'Meuble rattaché'),
        ) +
        list(
          x,
          'Mobilier libre',
          of((c) => c === 'Meuble libre'),
        ) +
        list(
          x,
          'Quantités',
          of((c) => c === 'Quantité'),
        ) +
        humList(of((c) => c === 'Humidité')) +
        ((x.r.suspicions || []).length
          ? '<p class="room-extra"><span>Suspicion</span> ' +
            x.r.suspicions
              .map(
                (y) =>
                  suspTag(y)
                    .replace(/^<span/, '<i')
                    .replace(/<\/span>$/, '</i>') +
                  ' ' +
                  fix(x, esc(C.suspicionOuLabel(y.ou)), { list: 'suspicions', id: y.id }) +
                  (suspText(y) ? ' <small>(' + suspText(y) + ')</small>' : ''),
              )
              .join(' · ') +
            '</p>'
          : '') +
        bureauPhotos(x.r) +
        '</section>'
      );
    };
    // 0.21.0 (AvG) : sommaire des pièces (la colonne « Mes pièces » est masquée au Bureau).
    const index =
      rows.length > 1
        ? '<nav class="bureau-index" aria-label="Pièces du relevé">' +
          rows
            .map(
              (x) =>
                '<button type="button" class="cursor-interaction' +
                (x.complete ? '' : ' is-todo') +
                '" data-bureau-jump="' +
                x.r.id +
                '">' +
                esc(x.r.name) +
                '</button>',
            )
            .join('') +
          '</nav><p class="bureau-copy-help muted">Cliquez sur un chiffre en m² pour le copier, puis collez-le dans Odoo.</p>'
        : '';
    // 0.26.0 (AvG) : suspicions plomb / amiante encore ouvertes = ce qu'il reste à demander.
    // Un toucher sur la ligne mène à la suspicion pour noter le résultat du labo.
    const susp = allSuspicions(p),
      openSusp = susp.filter(({ x }) => !x.resultat),
      doneSusp = susp.filter(({ x }) => x.resultat),
      suspLi = ({ b, f, r, x }) =>
        '<li>' +
        suspTag(x) +
        ' ' +
        fix(
          { b, f, r },
          '<b>' +
            esc(r.name) +
            '</b> · ' +
            esc(C.suspicionOuLabel(x.ou)) +
            (x.materiau ? ' · ' + esc(x.materiau) : ''),
          { list: 'suspicions', id: x.id },
        ) +
        ' <span class="susp-state">' +
        (x.resultat
          ? '<b>' + esc(x.resultat) + '</b>' + (suspValeur(x) ? ' ' + esc(suspValeur(x)) : '')
          : esc(x.suite || 'Suite à préciser')) +
        '</span></li>',
      suspBox = susp.length
        ? '<section class="bureau-susp" aria-label="Plomb et amiante"><h4>Plomb / amiante' +
          (openSusp.length ? ' · à demander' : '') +
          '</h4><ul>' +
          [...openSusp, ...doneSusp].map(suspLi).join('') +
          '</ul></section>'
        : '';
    bureau.innerHTML =
      head +
      index +
      alert +
      suspBox +
      '<div class="room-cards">' +
      (rows.map(card).join('') || '<p class="muted">Aucune pièce.</p>') +
      '</div>';
  }
  // ── 0.12.0 : Photos par pièce (maquette validée par AvG) ───────────────────────────────
  // Les images sont des fichiers gérés par la plateforme (PC : %APPDATA%\Metre\donnees\photos,
  // tablette : fichiers privés de l'application) ; la pièce ne garde que leurs références
  // (fichier, repère, note). Jamais dans le JSON ni dans les sauvegardes horodatées.
  const PH =
    window.MetrePlatform?.photos ||
    (() => {
      // Version navigateur (développement) : photos en mémoire seulement.
      const mem = new Map();
      return {
        memory: true,
        bytes: new Map(),
        read: async function (name) {
          return this.bytes.get(name) || null;
        },
        save: async function (name, full, thumb) {
          this.bytes.set(name, full);
          mem.set(
            name,
            [full, thumb].map((b) => URL.createObjectURL(new Blob([b], { type: 'image/jpeg' }))),
          );
          return true;
        },
        remove: async (name) => mem.delete(name),
        url: (name, thumb) => mem.get(name)?.[thumb ? 1 : 0] || '',
      };
    })();
  function findRoomById(rid) {
    for (const b of ctx().p?.buildings || [])
      for (const f of b.floors) for (const r of f.rooms) if (r.id === rid) return { b, f, r };
    return null;
  }
  function photoTags(r) {
    const m = C.measure(r),
      rows = m.error ? [] : m.rows;
    return [
      ['general', 'Vue générale'],
      // Pièce pas encore mesurée : repères usuels quand même.
      ...(rows.length
        ? rows.map((s) => [s.key, s.label])
        : [
            ['floor', 'Sol'],
            ...['A', 'B', 'C', 'D'].map((x) => ['wall' + x, 'Mur ' + x]),
            ['ceiling', 'Plafond'],
          ]),
      ['meuble', 'Meuble'],
    ];
  }
  const photoTagLabel = (r, tag) => photoTags(r).find(([k]) => k === tag)?.[1] || '';
  async function shrinkImage(file, max, quality) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height)),
      c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
    if (!blob) throw Error('Image illisible.');
    return new Uint8Array(await blob.arrayBuffer());
  }
  const photoName = () =>
    'ph-' +
    Date.now().toString(36) +
    '-' +
    Array.from(crypto.getRandomValues(new Uint8Array(5)), (x) => (x % 36).toString(36)).join('') +
    '.jpg';
  // État de la grande vue : pièce, index, et mode « vient d'être prise ».
  let photoView = null;
  const photoDialog = document.createElement('dialog');
  photoDialog.id = 'mw-photo-dialog';
  photoDialog.className = 'photo-dialog';
  root.append(photoDialog);
  const photoInput = document.createElement('input');
  photoInput.type = 'file';
  photoInput.accept = 'image/*';
  photoInput.hidden = true;
  photoInput.id = 'mw-photo-input';
  if (window.MetrePlatform?.name === 'android') photoInput.setAttribute('capture', 'environment');
  else photoInput.multiple = true;
  root.append(photoInput);
  const photoBtn = document.createElement('button');
  photoBtn.type = 'button';
  photoBtn.id = 'mw-photo-btn';
  photoBtn.className = 'primary photo-btn cursor-interaction';
  photoBtn.innerHTML = '<span aria-hidden="true">📷</span> Photo';
  q('.room-direct-actions').before(photoBtn);
  photoBtn.addEventListener('click', () => {
    photoInput.value = '';
    photoInput.click();
  });
  photoInput.addEventListener('change', async () => {
    const files = [...photoInput.files].filter((f) => /^image\//.test(f.type) || !f.type);
    const r0 = ctx().r;
    if (!files.length || !r0) return;
    const rid = r0.id;
    photoBtn.disabled = true;
    let added = 0;
    try {
      for (const file of files) {
        const name = photoName(),
          full = await shrinkImage(file, 1600, 0.82),
          thumb = await shrinkImage(file, 360, 0.7);
        await PH.save(name, full, thumb);
        const ok = mutate(() => {
          const hit = findRoomById(rid);
          if (!hit) throw Error('Pièce introuvable.');
          hit.r.photos = hit.r.photos || [];
          hit.r.photos.push({
            id: crypto.randomUUID ? crypto.randomUUID() : name,
            file: name,
            tag: '',
            note: '',
            at: new Date().toISOString(),
          });
        });
        if (ok) added++;
      }
    } catch (e) {
      message('Photo non enregistrée : ' + e.message, true);
    } finally {
      photoBtn.disabled = false;
    }
    if (!added) return;
    if (PH.memory) message('Version navigateur : les photos ne sont pas conservées.', true);
    const hit = findRoomById(rid);
    openPhoto(rid, hit.r.photos.length - added, true);
  });
  // Mur ou surface en cours : proposé en premier, jamais choisi d'office.
  const suggestedTag = () =>
    suspPhotoTag || pickedWall || (tab === 'surfaces' && editorOpen ? zoneWall : '') || '';
  function openPhoto(rid, index, fresh = false) {
    photoView = { rid, index, fresh, confirmDelete: false };
    renderPhotoDialog();
    if (!photoDialog.open) photoDialog.showModal();
  }
  function renderPhotoDialog() {
    const hit = photoView && findRoomById(photoView.rid),
      list = hit?.r.photos || [];
    if (!hit || !list.length) {
      if (photoDialog.open) photoDialog.close();
      return;
    }
    photoView.index = Math.max(0, Math.min(list.length - 1, photoView.index));
    const ph = list[photoView.index],
      sug = suggestedTag(),
      tags = photoTags(hit.r).sort((a, b) => (b[0] === sug) - (a[0] === sug));
    const tool = photoView.tool || '',
      dims = ph.marks || photoView.dims;
    photoDialog.innerHTML =
      '<div class="photo-view"><div class="photo-frame' +
      (tool ? ' is-annotating' : '') +
      '">' +
      (dims
        ? marksSvg(
            PH.url(ph.file),
            { w: dims.w, h: dims.h, items: ph.marks?.items || [] },
            'mw-photo-svg',
          )
        : '<img alt="" src="' + esc(PH.url(ph.file)) + '" data-photo-img>') +
      '</div><div class="photo-side"><div class="photo-head"><b>' +
      esc(hit.r.name) +
      '</b><span class="muted">' +
      (photoView.index + 1) +
      ' / ' +
      list.length +
      '</span><button type="button" class="icon-action cursor-interaction" data-photo="close" aria-label="Fermer">✕</button></div><p class="muted photo-q">' +
      (photoView.fresh ? 'À quoi correspond-elle ? (un toucher, ou rien)' : 'Repère') +
      '</p><div class="chips photo-tags">' +
      tags
        .map(
          ([k, label]) =>
            '<button type="button" class="chip cursor-interaction' +
            (k === sug && ph.tag !== k ? ' is-suggested' : '') +
            '" data-photo-tag="' +
            k +
            '" aria-pressed="' +
            (ph.tag === k) +
            '">' +
            esc(label) +
            '</button>',
        )
        .join('') +
      '</div><div class="photo-annotate"><span class="muted">Annoter</span><div class="chips">' +
      [
        ['circle', 'Cercle'],
        ['arrow', 'Flèche'],
        ['text', 'Texte'],
      ]
        .map(
          ([k, label]) =>
            '<button type="button" class="chip cursor-interaction" data-photo-tool="' +
            k +
            '" aria-pressed="' +
            (tool === k) +
            '">' +
            label +
            '</button>',
        )
        .join('') +
      '<button type="button" class="chip cursor-interaction" data-photo="undo-mark"' +
      (ph.marks?.items.length ? '' : ' disabled') +
      '>↶ Annuler</button></div>' +
      (tool === 'text'
        ? '<input id="mw-photo-mark-text" maxlength="80" placeholder="Texte, puis touchez la photo" value="' +
          esc(photoView.markText || '') +
          '">'
        : '') +
      (tool
        ? '<p class="muted photo-tool-help">' +
          (tool === 'text'
            ? 'Touchez la photo là où placer le texte.'
            : tool === 'circle'
              ? 'Glissez du centre vers le bord de la zone.'
              : 'Glissez de la pointe vers l’endroit du texte.') +
          ' La photo d’origine est conservée.</p>'
        : '') +
      '</div><label class="photo-note">Note (facultatif)<input id="mw-photo-note" maxlength="4000" placeholder="Ex. BA13 cloqué derrière le radiateur" value="' +
      esc(ph.note || '') +
      '"></label><div class="photo-actions">' +
      (photoView.fresh
        ? '<button type="button" class="primary cursor-interaction" data-photo="next-shot">📷 Photo suivante</button><button type="button" class="cursor-interaction" data-photo="close">Terminé</button>'
        : '<button type="button" class="cursor-interaction" data-photo="prev"' +
          (photoView.index ? '' : ' disabled') +
          '>←</button><button type="button" class="cursor-interaction" data-photo="next"' +
          (photoView.index < list.length - 1 ? '' : ' disabled') +
          '>→</button>') +
      '<button type="button" class="icon-action trash-action cursor-interaction' +
      (photoView.confirmDelete ? ' is-armed' : '') +
      '" data-photo="delete" aria-label="Supprimer cette photo">' +
      (photoView.confirmDelete ? 'Supprimer ?' : '🗑') +
      '</button></div></div></div>';
  }
  photoDialog.addEventListener('click', async (e) => {
    if (e.target === photoDialog) return photoDialog.close();
    const tagBtn = e.target.closest('[data-photo-tag]'),
      act = e.target.closest('[data-photo]')?.dataset.photo;
    if (!photoView) return;
    const { rid } = photoView,
      at = photoView.index;
    if (tagBtn) {
      const tag = tagBtn.dataset.photoTag;
      mutate(() => {
        const ph = findRoomById(rid).r.photos[at];
        ph.tag = ph.tag === tag ? '' : tag;
      });
      renderPhotoDialog();
      return;
    }
    const toolBtn = e.target.closest('[data-photo-tool]');
    if (toolBtn) {
      photoView.tool =
        photoView.tool === toolBtn.dataset.photoTool ? '' : toolBtn.dataset.photoTool;
      renderPhotoDialog();
      if (photoView.tool === 'text') photoDialog.querySelector('#mw-photo-mark-text')?.focus();
      return;
    }
    if (act === 'undo-mark') {
      mutate(() => {
        const ph = findRoomById(rid).r.photos[at];
        ph.marks?.items.pop();
        if (ph.marks && !ph.marks.items.length) delete ph.marks;
      });
      renderPhotoDialog();
      return;
    }
    if (act === 'close') photoDialog.close();
    else if (act === 'next-shot') {
      photoDialog.close();
      photoBtn.click();
    } else if (act === 'prev' || act === 'next') {
      photoView.index += act === 'next' ? 1 : -1;
      photoView.confirmDelete = false;
      photoView.dims = null;
      renderPhotoDialog();
    } else if (act === 'delete') {
      if (!photoView.confirmDelete) {
        photoView.confirmDelete = true;
        renderPhotoDialog();
        return;
      }
      const file = findRoomById(rid).r.photos[at]?.file;
      if (mutate(() => findRoomById(rid).r.photos.splice(at, 1))) {
        if (file) PH.remove(file).catch(() => {});
        message('Photo supprimée.');
      }
      photoView.confirmDelete = false;
      photoView.fresh = false;
      photoView.dims = null;
      renderPhotoDialog();
    }
  });
  // ── 0.21.0 (AvG) : annoter une photo d'un trait (cercle, flèche, texte) ────────────────
  // Les annotations sont une couche en pixels de l'image d'origine, dessinée par-dessus en SVG
  // (visionneuse, rapport PDF) ; le fichier photo n'est jamais modifié.
  function marksSvg(url, marks, id = '') {
    const { w, h } = marks,
      sw = Math.max(3, Math.round(Math.max(w, h) / 220)),
      fs = Math.max(14, Math.round(Math.max(w, h) / 32));
    const items = marks.items
      .map((m) => {
        if (m.t === 'circle')
          return (
            '<circle cx="' +
            m.x1 +
            '" cy="' +
            m.y1 +
            '" r="' +
            Math.max(sw * 3, Math.hypot(m.x2 - m.x1, m.y2 - m.y1)) +
            '" fill="none" stroke="#e53935" stroke-width="' +
            sw +
            '"/>'
          );
        if (m.t === 'arrow') {
          const a = Math.atan2(m.y1 - m.y2, m.x1 - m.x2),
            L = sw * 5,
            p = (d) => m.x1 - L * Math.cos(a + d) + ',' + (m.y1 - L * Math.sin(a + d));
          return (
            '<line x1="' +
            m.x2 +
            '" y1="' +
            m.y2 +
            '" x2="' +
            m.x1 +
            '" y2="' +
            m.y1 +
            '" stroke="#e53935" stroke-width="' +
            sw +
            '" stroke-linecap="round"/><polygon points="' +
            m.x1 +
            ',' +
            m.y1 +
            ' ' +
            p(0.45) +
            ' ' +
            p(-0.45) +
            '" fill="#e53935"/>'
          );
        }
        return (
          '<text x="' +
          m.x1 +
          '" y="' +
          m.y1 +
          '" font-size="' +
          fs +
          '" font-weight="700" fill="#fff" stroke="#e53935" stroke-width="' +
          Math.round(fs / 4) +
          '" paint-order="stroke" stroke-linejoin="round" font-family="system-ui, sans-serif">' +
          esc(m.text) +
          '</text>'
        );
      })
      .join('');
    return (
      '<svg class="marks-svg"' +
      (id ? ' id="' + id + '"' : '') +
      ' viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '" width="' +
      w +
      '" height="' +
      h +
      '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Photo annotée"><image href="' +
      esc(url) +
      '" x="0" y="0" width="' +
      w +
      '" height="' +
      h +
      '"/>' +
      items +
      '</svg>'
    );
  }
  photoDialog.addEventListener(
    'load',
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || !img.hasAttribute('data-photo-img') || !photoView)
        return;
      if (!img.naturalWidth) return;
      photoView.dims = { w: img.naturalWidth, h: img.naturalHeight };
      renderPhotoDialog();
    },
    true,
  );
  let markStart = null;
  const svgPoint = (svg, e) => {
    const m = svg.getScreenCTM();
    if (!m) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: Math.round(pt.x), y: Math.round(pt.y) };
  };
  photoDialog.addEventListener('pointerdown', (e) => {
    const svg = e.target.closest('#mw-photo-svg');
    if (!svg || !photoView?.tool) return;
    e.preventDefault();
    markStart = svgPoint(svg, e);
    try {
      svg.setPointerCapture(e.pointerId);
    } catch {}
  });
  photoDialog.addEventListener('pointerup', (e) => {
    const svg = e.target.closest('#mw-photo-svg') || photoDialog.querySelector('#mw-photo-svg');
    if (!svg || !markStart || !photoView?.tool) return (markStart = null);
    const end = svgPoint(svg, e) || markStart,
      start = markStart,
      tool = photoView.tool,
      text = (photoView.markText || '').trim();
    markStart = null;
    if (tool === 'text' && !text) {
      message('Écrivez d’abord le texte, puis touchez la photo.', true);
      photoDialog.querySelector('#mw-photo-mark-text')?.focus();
      return;
    }
    const { rid, index } = photoView,
      dims = photoView.dims;
    const ok = mutate(() => {
      const ph = findRoomById(rid).r.photos[index];
      const marks = ph.marks || { w: dims.w, h: dims.h, items: [] };
      if (marks.items.length >= C.MAX_MARKS) throw Error('30 annotations au plus par photo.');
      marks.items.push({
        t: tool,
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
        ...(tool === 'text' ? { text: text.slice(0, 80) } : {}),
      });
      ph.marks = marks;
    });
    if (ok && tool === 'text') photoView.markText = '';
    renderPhotoDialog();
  });
  photoDialog.addEventListener('input', (e) => {
    if (e.target.id === 'mw-photo-mark-text' && photoView) photoView.markText = e.target.value;
  });
  photoDialog.addEventListener('change', (e) => {
    if (e.target.id !== 'mw-photo-note' || !photoView) return;
    const { rid, index } = photoView,
      v = e.target.value.trim();
    mutate(() => (findRoomById(rid).r.photos[index].note = v));
  });
  photoDialog.addEventListener('close', () => {
    suspPhotoTag = '';
    photoView = null;
    render();
  });
  // Colonne de droite : photos de la pièce.
  const photoAside = document.createElement('section');
  photoAside.className = 'visit-photos';
  photoAside.id = 'mw-visit-photos';
  visitPlan.append(photoAside);
  const thumbHtml = (rid, ph, i, r) =>
    '<button type="button" class="photo-thumb cursor-interaction" data-photo-open="' +
    rid +
    '" data-index="' +
    i +
    '"><img loading="lazy" decoding="async" alt="" src="' +
    esc(PH.url(ph.file, true)) +
    '">' +
    (ph.tag ? '<span>' + esc(photoTagLabel(r, ph.tag)) + '</span>' : '') +
    (ph.marks?.items.length ? '<i class="photo-marked" title="Photo annotée">✎</i>' : '') +
    '</button>';
  function renderVisitPhotos(r) {
    const list = r?.photos || [];
    photoAside.hidden = !r;
    if (!r) return;
    photoAside.innerHTML =
      '<h3>Photos de la pièce <span class="muted">' +
      (list.length || '') +
      '</span></h3>' +
      (list.length
        ? '<div class="photo-grid">' +
          list.map((ph, i) => thumbHtml(r.id, ph, i, r)).join('') +
          '</div>'
        : '<p class="muted">Aucune photo. Le bouton « Photo » en haut les ajoute ici.</p>');
  }
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-photo-open]');
    if (!t) return;
    openPhoto(t.dataset.photoOpen, +t.dataset.index || 0);
  });
  // Bureau : bande de vignettes et nombre de photos par surface.
  function bureauPhotos(r) {
    const list = r.photos || [];
    if (!list.length) return '';
    const shown = list.slice(0, 10);
    return (
      '<div class="room-photos">' +
      shown.map((ph, i) => thumbHtml(r.id, ph, i, r)).join('') +
      (list.length > shown.length
        ? '<button type="button" class="photo-more cursor-interaction" data-photo-open="' +
          r.id +
          '" data-index="' +
          shown.length +
          '">+' +
          (list.length - shown.length) +
          '</button>'
        : '') +
      '</div>'
    );
  }
  const photoCount = (r, keys) =>
    (r.photos || []).filter((ph) => ph.tag && (keys || []).includes(ph.tag)).length;
  // Export « dossier photos » : un ZIP par mission, un dossier par pièce,
  // fichiers nommés pièce_repère_n.jpg.
  const fileSafe = (t) =>
    (t || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 50) || 'x';
  // Octets d'une photo enregistrée sur cet appareil, ou null si elle n'y est pas.
  async function photoBytes(file) {
    try {
      const data = PH.read ? await PH.read(file) : null;
      if (data) return data;
      const url = PH.url(file);
      if (!url) return null;
      const res = await fetch(url);
      return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
    } catch {
      return null;
    }
  }
  async function saveZipFile(name, bytes, kind) {
    if (window.MetrePlatform?.saveZip) return window.MetrePlatform.saveZip(name, bytes, kind);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
    a.download = name;
    root.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return true;
  }
  async function exportPhotos() {
    const { p } = ctx(),
      entries = [];
    let missing = 0;
    const used = new Set();
    for (const b of p.buildings)
      for (const f of b.floors)
        for (const r of f.rooms) {
          const folder = fileSafe([f.name, r.name].filter(Boolean).join(' '));
          const counts = {};
          for (const ph of r.photos || []) {
            const label = fileSafe(photoTagLabel(r, ph.tag) || 'photo');
            counts[label] = (counts[label] || 0) + 1;
            let name = folder + '/' + fileSafe(r.name) + '_' + label + '_' + counts[label] + '.jpg';
            while (used.has(name)) name = name.replace(/\.jpg$/, '-b.jpg');
            used.add(name);
            const data = await photoBytes(ph.file);
            if (data) entries.push({ name, data });
            else missing++;
          }
        }
    if (!entries.length) {
      message('Aucune photo à exporter sur cet appareil.', true);
      return;
    }
    const bytes = T.zip(entries),
      name = fileSafe(p.name || 'releve').slice(0, 60) + '-photos.zip';
    const saved = await saveZipFile(name, bytes, 'photos');
    message(
      saved
        ? entries.length +
            ' photo' +
            (entries.length > 1 ? 's' : '') +
            ' exportée' +
            (entries.length > 1 ? 's' : '') +
            (missing
              ? ' (' + missing + ' absente' + (missing > 1 ? 's' : '') + ' sur cet appareil)'
              : '') +
            '.'
        : 'Export annulé.',
    );
  }
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-export-photos]'))
      exportPhotos().catch((err) => message(err.message, true));
  });
  window.addEventListener('metre-photos-ready', () => render());

  // ── 0.17.0 : Rapport de visite (PDF) ───────────────────────────────────────────────────
  // Support pour le devis ou pour l'expert : page de garde (mission, appel, tableau des pièces
  // par sol / murs / plafond, jamais additionnés entre eux ni entre pièces), puis une page par
  // pièce (plan coté, murs colorés selon l'action, lignes du Bureau, notes, photos). Aucun prix.
  // PC : PDF enregistré par Electron (printToPDF). Tablette : impression Chrome → « Enregistrer
  // au format PDF ». Le rapport est construit dans #mw-report, hors de l'appli, et seul imprimé.
  const reportBox = document.createElement('div');
  reportBox.id = 'mw-report';
  reportBox.hidden = true;
  document.body.append(reportBox);
  // Dates lisibles : « 07/12/2026 », « 11/12/2026 à 12 h 39 » (0.22.1, retour terrain).
  const rpDate = (v) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(v || ''));
    if (!m) return v || '';
    return m[3] + '/' + m[2] + '/' + m[1] + (m[4] ? ' à ' + m[4] + ' h ' + m[5] : '');
  };
  const RP_FAMILY = { floor: 'Sol', walls: 'Murs', ceiling: 'Plafond' };
  const rpFamily = (l) => {
    const k = l.surfaces?.[0] || '';
    return /^wall/.test(k) ? 'walls' : k === 'floor' ? 'floor' : k === 'ceiling' ? 'ceiling' : '';
  };
  const rpQty = (l) =>
    l.quantite === null || l.quantite === undefined
      ? '<span class="rp-todo">à confirmer</span>'
      : l.unite === '%'
        ? esc(String(Math.round(l.quantite * 10) / 10).replace('.', ',') + ' %')
        : esc(
            (Number.isInteger(l.quantite) && l.unite !== 'm²' && l.unite !== 'ml'
              ? String(l.quantite)
              : fmt(l.quantite)) + (l.unite ? ' ' + l.unite : ''),
          );
  // Plan de la pièce : rendu par le même code que l'écran Visite, puis copié. Les murs sont
  // recolorés selon ce qui part au devis (orange = à déposer en tout ou partie, bleu = à nettoyer).
  function reportPlan(r, lines) {
    renderPlan(r, C.measure(r));
    const svg = q('#mw-plan').cloneNode(true);
    svg.removeAttribute('id');
    svg.querySelectorAll('.plan-pick').forEach((n) => n.remove());
    svg.querySelectorAll('*').forEach((n) => {
      for (const a of [...n.attributes])
        if (/^(data-|tabindex|role$)/.test(a.name)) n.removeAttribute(a.name);
    });
    svg.setAttribute('aria-label', 'Plan de ' + (r.name || 'la pièce'));
    // Numéros d'angles : utiles pour saisir les diagonales, pas dans un rapport (0.22.1).
    svg.querySelectorAll('.plan-corner').forEach((n) => n.remove());
    const spread = spreadWallLabels(svg);
    const outline = svg.querySelector('polygon.outline'),
      g = C.geometry({ ...r, h: 1 }),
      action = {};
    for (const l of lines)
      for (const k of l.surfaces || [])
        if (/^wall/.test(k))
          action[k] = l.categorie === 'À déposer' ? 'remove' : action[k] || 'clean';
    const circle = svg.querySelector('circle.outline');
    if (circle && action.wallA) circle.classList.add('rp-wall', 'is-' + action.wallA);
    let pts = outline?.points ? Array.from(outline.points, (p) => [p.x, p.y]) : [];
    // Le plan en L répète le premier angle pour fermer le contour.
    if (pts.length > 1 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1])
      pts = pts.slice(0, -1);
    if (pts.length && !g.error && r.shape !== 'facade' && pts.length === g.lengths.length) {
      outline.insertAdjacentHTML(
        'afterend',
        pts
          .map((a, i) => {
            const b = pts[(i + 1) % pts.length],
              k = C.wallKey(i);
            return action[k]
              ? '<line class="rp-wall is-' +
                  action[k] +
                  '" x1="' +
                  a[0] +
                  '" y1="' +
                  a[1] +
                  '" x2="' +
                  b[0] +
                  '" y2="' +
                  b[1] +
                  '"/>'
              : '';
          })
          .join(''),
      );
    }
    return (
      svg.outerHTML +
      (spread.length
        ? '<p class="rp-lengths">' +
          spread.map(([k, v]) => '<b>' + esc(k) + '</b> ' + esc(v)).join(' · ') +
          '</p>'
        : '')
    );
  }
  // Étiquettes « E · 0,90 m » des murs courts : sur un petit mur elles se chevauchent. Celles
  // qui se gênent ne gardent que la lettre (longueurs listées sous le plan), puis s'écartent
  // du centre du plan jusqu'à ne plus se toucher. Renvoie les longueurs à lister.
  function spreadWallLabels(svg) {
    const labels = [...svg.querySelectorAll('text')]
      .map((t) => ({ t, m: /^([A-Z])(?: · (.+))?$/.exec(t.textContent.trim()) }))
      .filter((x) => x.m);
    if (labels.length < 2) return [];
    const shape = svg.querySelector('.outline');
    const pts = shape?.points ? Array.from(shape.points, (p) => [p.x, p.y]) : [];
    const cx = pts.length ? pts.reduce((a, p) => a + p[0], 0) / pts.length : 0,
      cy = pts.length ? pts.reduce((a, p) => a + p[1], 0) / pts.length : 0;
    const box = ({ t }) => {
      const x = +t.getAttribute('x'),
        y = +t.getAttribute('y'),
        w = t.textContent.length * 6.6 + 4,
        h = 15,
        anchor = t.getAttribute('text-anchor') || 'start',
        rotated = /rotate/.test(t.getAttribute('transform') || ''),
        middle = t.getAttribute('dominant-baseline') === 'middle';
      if (rotated) return [x - h / 2, y - w / 2, x + h / 2, y + w / 2];
      const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x,
        y0 = middle ? y - h / 2 : y - 11;
      return [x0, y0, x0 + w, y0 + h];
    };
    const hit = (a, b) => {
      const p = box(a),
        q2 = box(b);
      return p[0] < q2[2] && q2[0] < p[2] && p[1] < q2[3] && q2[1] < p[3];
    };
    const clash = () => {
      const out = new Set();
      for (let i = 0; i < labels.length; i++)
        for (let j = i + 1; j < labels.length; j++)
          if (hit(labels[i], labels[j])) out.add(labels[i]).add(labels[j]);
      return [...out];
    };
    let crowded = clash();
    if (!crowded.length) return [];
    const short = new Set(crowded);
    for (const x of crowded) x.t.textContent = x.m[1];
    for (let step = 0; step < 8 && (crowded = clash()).length; step++)
      for (const x of crowded.slice(1)) {
        const tx = +x.t.getAttribute('x'),
          ty = +x.t.getAttribute('y'),
          d = Math.hypot(tx - cx, ty - cy) || 1;
        x.t.setAttribute('x', tx + ((tx - cx) / d) * 7);
        x.t.setAttribute('y', ty + ((ty - cy) / d) * 7);
        x.t.removeAttribute('transform');
      }
    return labels.filter((x) => short.has(x) && x.m[2]).map((x) => [x.m[1], x.m[2]]);
  }
  function reportHtml(p) {
    const mission = C.missionOf(p),
      appel = C.appelOf(p),
      today = new Date().toLocaleDateString('fr-FR'),
      rooms = [];
    for (const b of p.buildings)
      for (const f of b.floors)
        for (const r of f.rooms) {
          const lines = C.devisRoomLines(p, b, f, r);
          rooms.push({
            b,
            f,
            r,
            ...roomState(r),
            lines,
            place: [
              p.buildings.length > 1 ? placeLabel(p.buildings, b, 'Bâtiment') : '',
              f.name || '',
            ]
              .filter(Boolean)
              .join(' · '),
          });
        }
    const dl = (pairs) =>
      pairs.filter(([, v]) => v && String(v).trim()).length
        ? '<dl>' +
          pairs
            .filter(([, v]) => v && String(v).trim())
            .map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>')
            .join('') +
          '</dl>'
        : '<p class="rp-muted">Non renseigné.</p>';
    const smoke = (r, long) =>
      Number.isInteger(r.enfumage)
        ? '<span class="rp-smoke s' +
          r.enfumage +
          '">' +
          esc(long ? 'Enfumage ' + lowerFirst(C.ENFUMAGE[r.enfumage]) : C.ENFUMAGE[r.enfumage]) +
          '</span>'
        : '';
    const surfaceLines = (x) =>
      x.lines.filter((l) => l.categorie === 'À nettoyer' || l.categorie === 'À déposer');
    // Tableau de garde : par pièce, par famille (sol, murs, plafond) et par action. Les murs
    // d'une même action sont regroupés (total des murs de la pièce, comme au Bureau).
    const cell = (x, fam) => {
      if (!x.complete) return '<td class="rp-muted">—</td>';
      const out = [];
      for (const cat of ['À nettoyer', 'À déposer']) {
        const ls = surfaceLines(x).filter((l) => rpFamily(l) === fam && l.categorie === cat);
        if (!ls.length) continue;
        const q0 = ls.some((l) => l.quantite === null)
          ? null
          : Math.round(ls.reduce((s, l) => s + l.quantite, 0) * 100) / 100;
        out.push(
          '<div class="rp-cell-line"><span class="' +
            (cat === 'À nettoyer' ? 'rp-c' : 'rp-r') +
            '">' +
            (cat === 'À nettoyer' ? 'Nettoyer' : 'Déposer') +
            '</span>' +
            rpQty({ quantite: q0, unite: 'm²' }) +
            '</div>',
        );
      }
      return '<td>' + (out.join('') || '<span class="rp-muted">—</span>') + '</td>';
    };
    const title =
      [mission.client, mission.adresse].filter(Boolean).join(', ') || p.name || 'Relevé';
    // Titre de la page de garde : l'adresse du chantier (retour terrain 0.22.1).
    const heading = mission.adresse || mission.client || p.name || 'Rapport de visite',
      withPhotos = rooms.some((x) => (x.r.photos || []).length);
    const cover =
      '<section class="rp-page rp-cover">' +
      '<header class="rp-top"><div><h1>' +
      esc(heading) +
      '</h1><div class="rp-sub">Rapport de visite · relevé de surfaces, document sans prix</div></div><div class="rp-ref">' +
      (mission.ref ? 'Mission <b>' + esc(mission.ref) + '</b><br>' : '') +
      (appel.rdv ? 'Visite le ' + esc(rpDate(appel.rdv)) + '<br>' : '') +
      'Établi le ' +
      esc(today) +
      '</div></header>' +
      '<div class="rp-grid2"><div class="rp-box"><h3>Mission</h3>' +
      dl([
        ['Client', mission.client],
        ['Adresse', mission.adresse],
        ['Sinistre', mission.sinistres.join(', ')],
        ['Origine', mission.origine],
        ['BPU', mission.bpu],
        ['Reçue le', rpDate(mission.recueLe)],
        ['Construction', mission.construction],
        ...(mission.sinistres.includes('Dégât des eaux')
          ? [
              ['Origine de la fuite', mission.fuiteOrigine],
              ['Recherche de fuite', mission.fuiteRecherche],
              ['Cause réparée', mission.fuiteReparee],
              ['Humidimètre', mission.humidimetre],
            ]
          : []),
      ]) +
      '</div><div class="rp-box"><h3>Appel client</h3>' +
      dl([
        ['Occupant', appel.occupant],
        ['Embellissements', appel.embellissements],
        ['Dégâts', appel.degats],
      ]) +
      '</div></div>' +
      '<h2>Pièces visitées · ce qui est à faire</h2>' +
      (rooms.length
        ? '<table class="rp-table"><thead><tr><th>Pièce</th><th>Enfumage</th><th>Sol</th><th>Murs</th><th>Plafond</th>' +
          (withPhotos ? '<th class="rp-num">Photos</th>' : '') +
          '</tr></thead><tbody>' +
          rooms
            .map(
              (x) =>
                '<tr><td><b>' +
                esc(x.r.name) +
                '</b>' +
                (x.place ? '<br><small class="rp-muted">' + esc(x.place) + '</small>' : '') +
                (x.complete ? '' : '<br><small class="rp-todo">' + esc(x.reason) + '</small>') +
                '</td><td>' +
                (smoke(x.r) || '<span class="rp-muted">—</span>') +
                '</td>' +
                cell(x, 'floor') +
                cell(x, 'walls') +
                cell(x, 'ceiling') +
                (withPhotos
                  ? '<td class="rp-num">' + ((x.r.photos || []).length || '') + '</td>'
                  : '') +
                '</tr>',
            )
            .join('') +
          '</tbody></table><p class="rp-fine">Quantités par pièce et par surface, jamais additionnées entre pièces ni entre sol, murs et plafond. Détail, plan et photos de chaque pièce dans les pages suivantes.</p>'
        : '<p class="rp-muted">Aucune pièce.</p>') +
      (appel.notes.trim()
        ? '<h2>Notes de l’appel</h2><p class="rp-note">' + esc(appel.notes.trim()) + '</p>'
        : '') +
      '</section>';
    const extras = (x) => {
      const of = (test) => x.lines.filter((l) => test(l.categorie)),
        item = (l) =>
          esc(l.libelle) +
          (l.quantite === null || l.quantite === undefined
            ? ''
            : l.unite === 'u'
              ? ' ×' + esc(Number.isInteger(l.quantite) ? l.quantite : fmt(l.quantite))
              : ' <b>' + rpQty(l) + '</b>') +
          (l.note && l.note !== 'À compléter'
            ? ' <small class="rp-muted">(' + esc(l.note) + ')</small>'
            : ''),
        rowsOf = [
          ['Menuiseries', of((c) => c === 'Menuiserie')],
          ['Éléments', of((c) => c === 'Élément')],
          ['Mobilier rattaché', of((c) => c === 'Meuble rattaché')],
          ['Mobilier libre', of((c) => c === 'Meuble libre')],
          ['Quantités', of((c) => c === 'Quantité')],
        ].filter(([, ls]) => ls.length);
      return rowsOf.length
        ? '<div class="rp-extras">' +
            rowsOf
              .map(([k, ls]) => '<span>' + k + '</span><div>' + ls.map(item).join(' · ') + '</div>')
              .join('') +
            '</div>'
        : '';
    };
    const humTable = (x) => {
      const ls = x.lines.filter((l) => l.categorie === 'Humidité');
      return ls.length
        ? '<table class="rp-table rp-hum"><thead><tr><th>N°</th><th>Relevé d’humidité</th><th class="rp-num">Valeur</th></tr></thead><tbody>' +
            ls
              .map(
                (l, i) =>
                  '<tr><td><span class="rp-hum-num">' +
                  (i + 1) +
                  '</span></td><td>' +
                  esc(l.libelle) +
                  '</td><td class="rp-num"><b>' +
                  rpQty(l) +
                  '</b></td></tr>',
              )
              .join('') +
            '</tbody></table>'
        : '';
    };
    // 0.26.0 : suspicions plomb / amiante de la pièce.
    const suspTable = (x) => {
      const ls = x.r.suspicions || [];
      return ls.length
        ? '<table class="rp-table rp-susp"><thead><tr><th>Suspicion</th><th>Où</th><th>Matériau</th><th>Suite / résultat</th></tr></thead><tbody>' +
            ls
              .map(
                (y) =>
                  '<tr><td><b>' +
                  esc(y.polluant) +
                  '</b></td><td>' +
                  esc(C.suspicionOuLabel(y.ou)) +
                  '</td><td>' +
                  esc(y.materiau) +
                  '</td><td>' +
                  esc(
                    [y.suite, [y.resultat, suspValeur(y)].filter(Boolean).join(' ')]
                      .filter(Boolean)
                      .join(' · '),
                  ) +
                  '</td></tr>',
              )
              .join('') +
            '</tbody></table>'
        : '';
    };
    const roomPage = (x) => {
      const ref = x.lines.filter((l) => l.categorie === 'Mesure' && l.quantite !== null),
        surfaces = surfaceLines(x)
          .map((l, i) => [l, i])
          .sort(
            (a, c) =>
              ['floor', 'walls', 'ceiling', ''].indexOf(rpFamily(a[0])) -
                ['floor', 'walls', 'ceiling', ''].indexOf(rpFamily(c[0])) || a[1] - c[1],
          )
          .map(([l]) => l),
        wallLines = surfaces.filter((l) => rpFamily(l) === 'walls'),
        wallRef = ref.find((l) => /^Murs/.test(l.libelle)),
        note = x.lines.find((l) => l.categorie === 'Note'),
        photos = x.r.photos || [];
      const table = surfaces.length
        ? '<table class="rp-table rp-lines"><thead><tr><th>Action</th><th>Surface</th><th>Revêtement · support</th><th class="rp-num">Quantité</th></tr></thead><tbody>' +
          surfaces
            .map((l, i) => {
              const clean = l.categorie === 'À nettoyer';
              return (
                (wallLines.length > 1 && wallRef && l === wallLines[0]
                  ? '<tr class="rp-fam"><td></td><td>Murs</td><td class="rp-muted">total des murs de la pièce</td><td class="rp-num">' +
                    rpQty(wallRef) +
                    '</td></tr>'
                  : '') +
                '<tr><td><span class="rp-tag ' +
                (clean ? 'is-clean' : 'is-remove') +
                '">' +
                (clean ? 'Nettoyer' : 'Déposer') +
                '</span></td><td><b>' +
                esc(l.libelle) +
                '</b></td><td>' +
                esc(l.note && l.note !== 'À confirmer' ? l.note : '') +
                '</td><td class="rp-num"><b class="' +
                (clean ? '' : 'rp-r') +
                '">' +
                rpQty(l) +
                '</b></td></tr>'
              );
            })
            .join('') +
          '</tbody></table>'
        : x.complete
          ? '<p class="rp-muted">Aucune surface à nettoyer ni à déposer.</p>'
          : '';
      const refBox =
        '<div class="rp-box rp-refs"><h3>Mesures de la pièce</h3>' +
        (x.complete && ref.length
          ? '<dl>' +
            ref.map((l) => '<dt>' + esc(l.libelle) + '</dt><dd>' + rpQty(l) + '</dd>').join('') +
            (x.r.h > 0 && x.r.shape !== 'facade'
              ? '<dt>Hauteur des murs</dt><dd>' + esc(fmt(x.r.h)) + ' m</dd>'
              : '') +
            '</dl>'
          : '<p class="rp-todo">' + esc(x.reason) + '</p>') +
        (x.r.type ? '<p class="rp-muted rp-type">' + esc(x.r.type) + '</p>' : '') +
        '</div>';
      const planBox =
        '<div class="rp-box rp-plan">' +
        (x.complete || x.r.free?.points?.length
          ? reportPlan(x.r, surfaces)
          : '<p class="rp-muted">Plan en attente de mesures.</p>') +
        '<div class="rp-legend"><span><i class="is-clean"></i>À nettoyer</span><span><i class="is-remove"></i>À déposer (tout ou partie)</span></div></div>';
      return (
        '<section class="rp-page rp-room">' +
        '<header class="rp-room-head"><h1>' +
        esc(x.r.name || 'Pièce') +
        '</h1>' +
        (x.place ? '<span class="rp-muted">' + esc(x.place) + '</span>' : '') +
        smoke(x.r, true) +
        '</header>' +
        '<div class="rp-plan-row">' +
        planBox +
        refBox +
        '</div>' +
        table +
        humTable(x) +
        suspTable(x) +
        extras(x) +
        (note ? '<p class="rp-note"><b>Notes :</b> ' + esc(note.note) + '</p>' : '') +
        (photos.length
          ? '<h2>Photos (' +
            photos.length +
            ')</h2><div class="rp-photos">' +
            photos
              .map(
                (ph, i) =>
                  '<figure><div class="rp-img">' +
                  (PH.url(ph.file) && ph.marks
                    ? marksSvg(PH.url(ph.file), ph.marks)
                    : PH.url(ph.file)
                      ? '<img alt="" src="' + esc(PH.url(ph.file)) + '">'
                      : '<span>photo absente sur cet appareil</span>') +
                  '</div><figcaption><b>' +
                  (i + 1) +
                  (ph.tag ? ' · ' + esc(photoTagLabel(x.r, ph.tag)) : '') +
                  '</b>' +
                  (ph.note ? ' <span>' + esc(ph.note) + '</span>' : '') +
                  '</figcaption></figure>',
              )
              .join('') +
            '</div>'
          : '') +
        '</section>'
      );
    };
    return {
      title,
      html: cover + rooms.map(roomPage).join(''),
    };
  }
  async function exportReport() {
    const { p } = ctx();
    if (!p) return;
    let built;
    try {
      built = reportHtml(p);
    } finally {
      render(); // remet le plan de la pièce en cours
    }
    reportBox.innerHTML = built.html;
    reportBox.hidden = false;
    document.documentElement.classList.add('is-printing-report');
    const clear = () => {
      document.documentElement.classList.remove('is-printing-report');
      reportBox.hidden = true;
      reportBox.innerHTML = '';
    };
    // Photos chargées avant l'impression (sinon cadres vides dans le PDF).
    await Promise.all(
      [...reportBox.querySelectorAll('img')].map((img) =>
        img.complete ? null : new Promise((res) => ((img.onload = res), (img.onerror = res))),
      ),
    );
    const name = fileSafe('rapport ' + (p.name || 'visite')).slice(0, 70) + '.pdf';
    if (window.MetrePlatform?.savePdf) {
      try {
        const saved = await window.MetrePlatform.savePdf(
          name,
          'Rapport de visite · ' + built.title,
        );
        message(saved ? 'Rapport de visite enregistré.' : 'Rapport annulé.');
      } finally {
        clear();
      }
      return;
    }
    // Tablette / navigateur : aperçu d'impression de Chrome → « Enregistrer au format PDF ».
    // Sur Android, print() rend la main avant la fin de l'aperçu : le rapport reste en place
    // (invisible à l'écran) jusqu'à « afterprint » ou jusqu'au rapport suivant.
    const before = document.title;
    document.title = name.replace(/\.pdf$/, '');
    window.addEventListener(
      'afterprint',
      () => {
        document.title = before;
        clear();
      },
      { once: true },
    );
    window.print();
  }
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-export-report]'))
      exportReport().catch((err) => message(err.message, true));
  });

  // ── 0.16.0 : sauvegarde « relevé + photos » en un seul fichier (tablette → PC) ─────────
  // Sur la tablette, les données ne vivent que dans le navigateur : un rappel discret
  // (Bureau et Mes missions, jamais pendant la visite) propose d'en faire une copie tant que
  // le relevé a changé depuis la dernière sauvegarde. Sur le PC, sauvegardes automatiques.
  const SENT_KEY = 'metre-dossiers-sauvegardes';
  const nudgeWanted = window.MetrePlatform?.name !== 'windows';
  const signatures = new Map();
  let nudgeDismissed = null;
  function signature(pr) {
    const cached = signatures.get(pr);
    if (cached && cached.at === pr.updatedAt) return cached.sig;
    const { updatedAt, ...rest } = pr;
    const text = JSON.stringify(rest);
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    const sig = text.length + '-' + (h >>> 0).toString(36);
    signatures.set(pr, { at: pr.updatedAt, sig });
    return sig;
  }
  function sentList() {
    try {
      const v = JSON.parse(localStorage.getItem(SENT_KEY) || '{}');
      return v && typeof v === 'object' ? v : {};
    } catch {
      return {};
    }
  }
  function needsBackup(pr) {
    if (!nudgeWanted || !pr) return false;
    const m = C.missionOf(pr),
      used =
        m.ref ||
        m.client ||
        m.adresse ||
        C.roomsIn(pr).some((r) => (r.photos || []).length || C.measure(r).valid);
    if (!used) return false;
    return sentList()[pr.id] !== signature(pr);
  }
  function markSent(pr) {
    const list = sentList(),
      ids = new Set(projects.map((x) => x.id));
    for (const k of Object.keys(list)) if (!ids.has(k)) delete list[k];
    list[pr.id] = signature(pr);
    try {
      localStorage.setItem(SENT_KEY, JSON.stringify(list));
    } catch {}
  }
  function renderNudge() {
    const bar = q('#mw-backup-nudge');
    if (!bar) return;
    const p = ctx().p,
      home = view === 'home' || !p,
      show =
        !!p &&
        (home || currentStep() === 'bureau') &&
        needsBackup(p) &&
        nudgeDismissed !== signature(p);
    bar.hidden = !show;
    if (show)
      q('#mw-nudge-text').textContent =
        '« ' +
        p.name +
        ' » n’est enregistré que sur cet appareil. Sauvegardez-le (relevé + photos) pour le reprendre sur le PC.';
  }
  async function exportDossier() {
    const { p } = ctx();
    if (!p) return;
    message('Préparation de la sauvegarde…');
    const out = await T.exportDossier(p, photoBytes, APP_VERSION);
    // 0.24.0 : Métré protégé → sauvegarde chiffrée (.metre), lisible seulement avec la clé.
    let name = fileSafe(p.name || 'releve').slice(0, 60) + '-metre.zip',
      bytes = out.bytes;
    if (sealed) {
      bytes = await MetreLock.sealBackup(bytes);
      name = name.replace(/\.zip$/, '.metre');
    }
    const saved = await saveZipFile(name, bytes, 'dossier');
    if (!saved) {
      message('Sauvegarde annulée.');
      return;
    }
    markSent(p);
    render();
    message(
      'Sauvegarde prête : relevé + ' +
        out.photos +
        ' photo' +
        (out.photos > 1 ? 's' : '') +
        (out.missing
          ? ' (' + out.missing + ' absente' + (out.missing > 1 ? 's' : '') + ' sur cet appareil)'
          : '') +
        '. Sur le PC : Fichier → Reprendre une sauvegarde.',
      out.missing > 0,
    );
  }
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-export-dossier]'))
      exportDossier().catch((err) => message('Sauvegarde impossible : ' + err.message, true));
    if (e.target.closest('#mw-nudge-later')) {
      nudgeDismissed = ctx().p ? signature(ctx().p) : null;
      renderNudge();
    }
  });

  // Reprise d'une sauvegarde : ZIP « relevé + photos » (0.16.0) ou ancien fichier JSON.
  const validId = (v) => typeof v === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(v);
  const frDate = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(+d)
      ? 'date inconnue'
      : d.toLocaleDateString('fr-FR') +
          ' à ' +
          d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  };
  const countText = (pr) => {
    const rooms = C.roomsIn(pr),
      photos = rooms.reduce((n, r) => n + (r.photos || []).length, 0);
    return (
      rooms.length +
      ' pièce' +
      (rooms.length > 1 ? 's' : '') +
      ', ' +
      photos +
      ' photo' +
      (photos > 1 ? 's' : '')
    );
  };
  function askImportMode(local, incoming) {
    const dialog = q('#mw-import-dialog');
    q('#mw-import-local').textContent =
      'Sur cet appareil : modifié le ' + frDate(local.updatedAt) + ' (' + countText(local) + ').';
    q('#mw-import-incoming').textContent =
      'Dans le fichier : modifié le ' +
      frDate(incoming.updatedAt) +
      ' (' +
      countText(incoming) +
      ').';
    q('#mw-import-older').hidden = !(Date.parse(incoming.updatedAt) < Date.parse(local.updatedAt));
    return new Promise((resolve) => {
      const done = (mode) => {
        dialog.removeEventListener('close', onClose);
        if (dialog.open) dialog.close();
        resolve(mode);
      };
      const onClose = () => done(null);
      dialog.addEventListener('close', onClose);
      q('#mw-import-replace').onclick = () => done('replace');
      q('#mw-import-both').onclick = () => done('both');
      q('#mw-import-cancel').onclick = () => done(null);
      dialog.showModal();
    });
  }
  async function importPhotos(pr, photos) {
    let added = 0,
      missing = 0;
    for (const file of T.photoFiles(pr)) {
      const data = photos.get(file);
      if (await photoBytes(file)) continue;
      if (!data) {
        missing++;
        continue;
      }
      try {
        const thumb = await shrinkImage(new Blob([data], { type: 'image/jpeg' }), 360, 0.7);
        await PH.save(file, data, thumb);
        added++;
      } catch {
        missing++;
      }
    }
    return { added, missing };
  }
  async function importBackup(file) {
    let bytes = new Uint8Array(await file.arrayBuffer());
    // 0.24.0 : sauvegarde chiffrée (.metre) → déchiffrée en mémoire, puis lue comme un ZIP.
    if (typeof MetreVault !== 'undefined' && MetreVault.isBackup(bytes)) {
      if (typeof MetreLock === 'undefined' || !MetreLock.available)
        throw Error('sauvegarde chiffrée : à ouvrir avec Métré sur le PC ou la tablette.');
      bytes = await MetreLock.openBackup(bytes);
    }
    let raw,
      photos = new Map();
    if (T.isZip(bytes)) ({ project: raw, photos } = await T.readDossier(bytes));
    else {
      if (bytes.length > 2 * 1024 * 1024) throw Error('Le fichier dépasse 2 Mo.');
      try {
        raw = JSON.parse(new TextDecoder().decode(bytes));
      } catch {
        throw Error('ce fichier n’est pas une sauvegarde Métré.');
      }
    }
    const loaded = U.parseDraft(C, raw),
      p = loaded.project,
      origin = validId(raw?.origin) ? raw.origin : validId(raw?.id) ? raw.id : null;
    if (origin) p.origin = origin;
    if (typeof raw?.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt)))
      p.updatedAt = raw.updatedAt;
    const existing = origin
      ? projects.findIndex((x) => x.origin === origin || x.id === origin)
      : -1;
    const mode = existing >= 0 ? await askImportMode(projects[existing], p) : 'add';
    if (!mode) {
      message('Reprise annulée : rien n’a changé.');
      return;
    }
    const ph = await importPhotos(p, photos);
    const at = mode === 'replace' ? existing : -1;
    keepDates = true;
    let done;
    try {
      done = mutate(() => {
        tab = 'geometry';
        if (at >= 0) {
          // La version remplacée reste récupérable avec « Annuler la dernière suppression ».
          lastDeleted = {
            kind: 'project',
            ids: { pid: projects[at].id },
            index: at,
            item: C.copy(projects[at]),
            replaced: true,
          };
          projects.splice(at, 1, p);
          active = at;
        } else {
          projects.push(p);
          active = projects.length - 1;
        }
        selectedB = selectedF = selectedR = null;
        bulkWalls.clear();
        editorOpen = false;
        resetOpening();
      });
    } finally {
      keepDates = false;
    }
    if (!done) return;
    // Le relevé vient d'un fichier : il existe déjà ailleurs, pas besoin de le rappeler.
    markSent(p);
    renderNudge();
    const parts = [
      at >= 0
        ? 'Relevé remplacé par la version du fichier (l’ancienne reste récupérable avec ↶).'
        : 'Relevé repris. Les autres relevés ont été conservés.',
    ];
    if (ph.added)
      parts.push(
        ph.added +
          ' photo' +
          (ph.added > 1 ? 's' : '') +
          ' ajoutée' +
          (ph.added > 1 ? 's' : '') +
          '.',
      );
    if (ph.missing)
      parts.push(
        ph.missing +
          ' photo' +
          (ph.missing > 1 ? 's' : '') +
          ' absente' +
          (ph.missing > 1 ? 's' : '') +
          ' du fichier.',
      );
    if (loaded.repaired) parts.push(loaded.repaired + ' mesure(s) invalide(s) à compléter.');
    message(parts.join(' '), loaded.repaired > 0 || ph.missing > 0);
  }
  // Photo absente (relevé repris d'un autre appareil) : on le dit, sans image cassée.
  root.addEventListener(
    'error',
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || !img.closest('.photo-thumb, .photo-frame')) return;
      img.closest('.photo-thumb, .photo-frame').classList.add('is-missing');
      img.remove();
    },
    true,
  );
  bureau.addEventListener('click', (e) => {
    const go = e.target.closest('[data-bureau-open]');
    if (!go) return;
    navigate(go.dataset.bid, go.dataset.fid, go.dataset.rid);
    goStep('visite');
    requestTab('geometry');
  });
  function renderSummary(p, b, f) {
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
      ['Relevé · ' + p.name, p],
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
  async function download(requested) {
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
            .slice(0, 72) || 'releve') +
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
          .slice(0, 72) || 'releve') +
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
          : 'Sauvegarde téléchargée. Utilisez Fichier → Reprendre une sauvegarde pour l’ouvrir.',
      );
    } catch (e) {
      message(e.message, true);
    }
  }
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    if (btn.closest('.file-dropdown')) btn.closest('details').open = false;
    const roomTools = btn.closest('.room-tools');
    if (roomTools) roomTools.open = false;
    const d = btn.dataset;
    if (d.delete) {
      requestDeletion(d.delete);
      return;
    }
    if (d.createProject) {
      q('#mw-new').click();
      return;
    }
    if (d.newOpening) {
      openOpening(d.newOpening);
      return;
    }
    if (d.tab) {
      requestTab(d.tab);
      return;
    }
    if (d.lOrientation !== undefined) {
      mutate(() => (ctx().r.lOrientation = +d.lOrientation));
      return;
    }
    if (d.shape) {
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
        freeSelected = -1;
        if (d.shape === 'l' && !Array.isArray(r.lWalls)) r.lWalls = [0, 0, 0, 0, 0, 0];
      });
      return;
    }
    if (d.export) {
      download(d.export);
      return;
    }
    if (d.action) {
      const { p, b, f, r } = ctx();
      if (d.action === 'select-room') {
        navigate(d.bid, d.fid, d.rid);
        return;
      }
      if (d.action === 'select-building') {
        navigate(d.bid, null, null);
        return;
      }
      if (d.action === 'select-floor') {
        navigate(d.bid, d.fid, null);
        return;
      }
      mutate(() => {
        checkCreation(d.action, d);
        if (d.action === 'add-building') {
          const x = C.building();
          askPlace = '#mw-building-name';
          C.roomsIn(x).forEach((v) => {
            v.name = 'Pièce 1';
            v.l = v.w = v.h = 0;
          });
          prepareCreated(x);
          p.buildings.push(x);
          selectedB = x.id;
          selectedF = null;
          selectedR = null;
        }
        if (d.action === 'add-floor') {
          const x = C.floor();
          askPlace = '#mw-floor-preset';
          floorOther = false;
          C.roomsIn(x).forEach((v) => {
            v.name = 'Pièce 1';
            v.l = v.w = v.h = 0;
          });
          prepareCreated(x);
          b.floors.push(x);
          selectedF = x.id;
          selectedR = null;
        }
        if (d.action === 'add-facade') {
          const x = C.room(
            'Façade ' + (f.rooms.filter((room) => room.shape === 'facade').length + 1),
          );
          x.shape = 'facade';
          x.type = 'Façade';
          prepareCreated(x);
          f.rooms.push(x);
          selectedR = x.id;
        }
        if (d.action === 'add-room') {
          const x = C.room('Pièce ' + (f.rooms.length + 1));
          x.l = x.w = x.h = 0;
          q('#mw-room-details').open = true;
          prepareCreated(x);
          f.rooms.push(x);
          selectedR = x.id;
        }
        if (d.action === 'copy-building') {
          const source = p.buildings.find((x) => x.id === d.bid);
          const x = C.duplicate(source);
          p.buildings.push(x);
          selectedB = x.id;
          selectedF = null;
          selectedR = null;
        }
        if (d.action === 'copy-floor') {
          const sourceB = p.buildings.find((x) => x.id === d.bid);
          const source = sourceB.floors.find((x) => x.id === d.fid);
          const x = C.duplicate(source);
          sourceB.floors.push(x);
          selectedB = sourceB.id;
          selectedF = x.id;
          selectedR = null;
        }
        if (d.action === 'copy-room') {
          const x = C.duplicate(r);
          f.rooms.push(x);
          selectedR = x.id;
        }
        bulkWalls.clear();
        editorOpen = false;
        resetOpening();
        tab = 'geometry';
        compactNavigation();
      });
      if (askPlace) showPlaceFields(askPlace);
      askPlace = null;
      return;
    }
    if (d.treatment) {
      mutate(() => {
        const r = ctx().r;
        C.measure(r).rows.forEach((s) =>
          r.surfaces[s.key].zones.forEach((z) => (z.treat = d.treatment === 'all')),
        );
      });
      return;
    }
    if (d.editZones) {
      zoneWall = d.editZones;
      editorOpen = true;
      renderSurfaces(ctx().r, C.measure(ctx().r));
      q('#mw-zone-wall').focus();
      return;
    }
    if (d.removeZone !== undefined) {
      mutate(() => C.removeBand(ctx().r, zoneWall, +d.removeZone));
      return;
    }
    if (d.openingRemove) {
      mutate(() => {
        const r = ctx().r;
        r.openings = r.openings.filter((o) => o.id !== d.openingRemove);
        if (editingOpening === d.openingRemove) resetOpening(true);
      });
      return;
    }
    if (d.openingEdit) {
      const o = ctx().r.openings.find((x) => x.id === d.openingEdit);
      editingOpening = o.id;
      draftOwner = ctx().r.id;
      q('#mw-opening-type').value = o.type;
      q('#mw-opening-wall').value = o.wall;
      ['width', 'height', 'bottom', 'qty'].forEach((k) => (q('#mw-opening-' + k).value = o[k]));
      q('#mw-opening-offset').value = o.offset ?? '';
      q('#mw-opening-submit').textContent = 'Enregistrer';
      q('#mw-opening-form').hidden = false;
      openingText();
      q('#mw-opening-error').textContent = '';
      previewOpening();
      rememberOpening();
      q('#mw-opening-width').focus();
    }
  });
  root.addEventListener('change', (e) => {
    const n = e.target,
      d = n.dataset;
    if (d.surfaceTreat) {
      mutate(() => ctx().r.surfaces[d.surfaceTreat].zones.forEach((z) => (z.treat = n.checked)));
      return;
    }
    if (d.bulkWall) {
      if (n.checked) bulkWalls.add(d.bulkWall);
      else bulkWalls.delete(d.bulkWall);
      renderBulk(C.measure(ctx().r));
      return;
    }
    if (d.zoneField) {
      mutate(() => {
        const z = ctx().r.surfaces[zoneWall].zones[+d.zoneIndex];
        z[d.zoneField] =
          d.zoneField === 'treat'
            ? n.checked
            : d.zoneField === 'height'
              ? C.draftNumber(n.value)
              : n.value.trim();
      });
      return;
    }
  });
  q('#mw-quad-toggle').addEventListener('change', (e) =>
    mutate(() => {
      const r = ctx().r;
      r.quadByWalls = e.target.checked;
      delete r.measureConfirmation;
      if (r.quadByWalls && !r.quadWalls) {
        const w = r.shape === 'square' ? r.l : r.w;
        r.quadWalls = [r.l, w, r.l, w];
      }
    }),
  );
  qa('[data-quad-wall]').forEach((n) =>
    n.addEventListener('input', () =>
      mutate(() => {
        const r = ctx().r;
        delete r.measureConfirmation;
        r.quadWalls[+n.dataset.quadWall] = C.draftNumber(n.value);
        ensureRoom(r);
      }, refreshMeasurements),
    ),
  );
  qa('[data-l-wall]').forEach((n) =>
    n.addEventListener('input', (e) =>
      mutate(() => {
        const r = ctx().r;
        delete r.measureConfirmation;
        r.lWalls[+n.dataset.lWall] = C.draftNumber(n.value);
        const g = C.geometry({ ...r, h: 1 });
        if (!g.error && !g.warning) {
          r.l = g.l;
          r.w = g.w;
          r.cx = r.lWalls[2];
          r.cy = r.lWalls[3];
        }
        ensureRoom(r);
      }, refreshMeasurements),
    ),
  );
  ['l', 'w', 'h'].forEach((k) =>
    q('#mw-' + k).addEventListener('input', (e) =>
      mutate(() => {
        delete ctx().r.measureConfirmation;
        ctx().r[k] = C.draftNumber(e.target.value);
        ensureRoom(ctx().r);
      }, refreshMeasurements),
    ),
  );
  [
    ['#mw-room-name', 'r'],
    ['#mw-building-name', 'b'],
    ['#mw-floor-name', 'f'],
    ['#mw-project-name', 'p'],
  ].forEach(([sel, key]) =>
    q(sel).addEventListener('change', (e) => {
      const name = e.target.value.trim();
      // Bâtiment et étage peuvent rester sans nom ; la pièce et le relevé en gardent un.
      if (!name && key !== 'b' && key !== 'f') {
        message('Le nom ne peut pas être vide.', true);
        return;
      }
      mutate(() => (ctx()[key].name = name));
    }),
  );
  q('#mw-room-type').addEventListener('change', (e) =>
    mutate(() => (ctx().r.type = e.target.value.trim())),
  );
  q('#mw-zone-wall').addEventListener('change', (e) => {
    zoneWall = e.target.value;
    renderSurfaces(ctx().r, C.measure(ctx().r));
  });
  q('#mw-zone-add').addEventListener('click', () =>
    mutate(() => {
      C.addBand(ctx().r, zoneWall);
      if (ctx().p.uxDefaults === U.policy) {
        const zones = ctx().r.surfaces[zoneWall].zones;
        const z = zones[zones.length - 1];
        z.support = '';
        z.finish = '';
        z.treat = false;
      }
    }),
  );
  const bulkDialog = document.createElement('dialog');
  bulkDialog.id = 'mw-bulk-dialog';
  bulkDialog.className = 'delete-dialog';
  bulkDialog.setAttribute('aria-labelledby', 'mw-bulk-title');
  bulkDialog.innerHTML =
    '<h3 id="mw-bulk-title">Remplacer les valeurs existantes ?</h3><p>Vérifiez les changements avant de les appliquer.</p><ul id="mw-bulk-preview" style="max-height:280px;overflow:auto"></ul><div class="delete-actions"><button id="mw-bulk-cancel" type="button">Annuler</button><button id="mw-bulk-confirm" type="button" class="primary">Confirmer les remplacements</button></div>';
  root.appendChild(bulkDialog);
  let pendingBulk = null;
  q('#mw-bulk-cancel').addEventListener('click', () => {
    pendingBulk = null;
    bulkDialog.close();
  });
  bulkDialog.addEventListener('cancel', () => (pendingBulk = null));
  function commitBulk(changes) {
    if (
      mutate(() => {
        changes.forEach((change) => (change.zone[change.field] = change.value));
      })
    )
      message(changes.length + ' champ(s) mis à jour.');
  }
  q('#mw-bulk-confirm').addEventListener('click', () => {
    const changes = pendingBulk;
    pendingBulk = null;
    bulkDialog.close();
    if (changes) commitBulk(changes);
  });
  q('#mw-bulk-mode').addEventListener('change', () => renderBulk(C.measure(ctx().r)));
  q('#mw-bulk-apply').addEventListener('click', () => {
    const { r } = ctx(),
      m = C.measure(r),
      mode = q('#mw-bulk-mode').value,
      replace = q('#mw-bulk-policy').value === 'replace';
    const values = {
      support: q('#mw-bulk-support').value.trim(),
      finish: q('#mw-bulk-finish').value.trim(),
    };
    if (!values.support && !values.finish) {
      message('Saisissez un support ou un revêtement à appliquer.', true);
      return;
    }
    const keys =
      mode === 'all'
        ? m.rows.filter((s) => s.wall).map((s) => s.key)
        : mode === 'selected'
          ? [...bulkWalls]
          : mode === 'ceiling'
            ? m.rows.filter((s) => s.key.startsWith('ceiling')).map((s) => s.key)
            : [mode];
    const changes = [];
    keys.forEach((key) =>
      r.surfaces[key]?.zones.forEach((zone, index) =>
        Object.entries(values).forEach(([field, value]) => {
          if (value && value !== zone[field] && (replace || !zone[field].trim()))
            changes.push({
              zone,
              field,
              value,
              previous: zone[field],
              label: (m.rows.find((s) => s.key === key)?.label || key) + ' · zone ' + (index + 1),
            });
        }),
      ),
    );
    if (!changes.length) {
      message(
        'Aucun changement : les champs sont déjà renseignés. Choisissez « Remplacer les valeurs existantes » si nécessaire.',
      );
      return;
    }
    if (changes.some((change) => change.previous.trim())) {
      pendingBulk = changes;
      q('#mw-bulk-preview').innerHTML = changes
        .map(
          (c) =>
            '<li>' +
            esc(c.label) +
            ' — ' +
            (c.field === 'support' ? 'Support' : 'Revêtement') +
            ' : ' +
            esc(c.previous || 'Non renseigné') +
            ' → ' +
            esc(c.value) +
            '</li>',
        )
        .join('');
      bulkDialog.showModal();
      q('#mw-bulk-cancel').focus();
    } else commitBulk(changes);
  });
  q('#mw-add-choices').addEventListener('click', () => {
    if (
      !mutate(() => {
        const s = q('#mw-bulk-support').value.trim(),
          f = q('#mw-bulk-finish').value.trim();
        if (s && !supports.includes(s) && !builtIn(SUPPORT_BY).has(s)) supports.push(s);
        if (f && !finishes.includes(f) && !builtIn(FINISH_BY).has(f)) finishes.push(f);
      })
    )
      return;
    message('Libellés ajoutés aux choix.');
  });
  q('#mw-deduct').addEventListener('change', (e) =>
    mutate(() => (ctx().r.deduct = e.target.checked)),
  );
  q('#mw-opening-wall').addEventListener('change', () =>
    mutate(
      () => rememberOpening(),
      () => {
        previewOpening();
        renderOpeningPlan();
      },
    ),
  );
  q('#mw-opening-type').addEventListener('change', () =>
    mutate(
      () => rememberOpening(),
      () => {
        openingText();
        previewOpening();
      },
    ),
  );
  ['width', 'height', 'bottom', 'qty', 'offset'].forEach((k) =>
    q('#mw-opening-' + k).addEventListener('input', () =>
      mutate(
        () => rememberOpening(),
        () => previewOpening(),
      ),
    ),
  );
  q('#mw-opening-cancel').addEventListener('click', () => mutate(() => resetOpening(true)));
  q('#mw-opening-form').addEventListener('submit', (e) => {
    e.preventDefault();
    message('');
    const errors = openingFormIssues();
    if (errors.length) {
      showStepAlert(errors);
      return;
    }
    const { r } = ctx();
    if (!editingOpening && r.openings.length >= 200) {
      q('#mw-opening-error').textContent = 'Cette pièce contient déjà 200 ouvertures.';
      return;
    }
    const o = {
      id: editingOpening || C.uid(),
      wall: q('#mw-opening-wall').value,
      type: q('#mw-opening-type').value,
    };
    ['width', 'height', 'bottom', 'qty'].forEach((k) => (o[k] = +q('#mw-opening-' + k).value));
    if (
      ![o.width, o.height, o.bottom, o.qty].every((v) => Number.isFinite(v) && v <= 100000) ||
      o.width <= 0 ||
      o.height <= 0 ||
      o.bottom < 0 ||
      !Number.isInteger(o.qty) ||
      o.qty <= 0
    ) {
      q('#mw-opening-error').textContent =
        'Saisir des dimensions positives, un bas ≥ 0 et une quantité entière.';
      return;
    }
    if (openingSlope())
      o.offset =
        q('#mw-opening-offset').value.trim() === '' ? NaN : Number(q('#mw-opening-offset').value);
    // Valeurs saisies en cm (ex. 60 pour 0,60 m) : converties si c'est la seule façon de tenir.
    const g0 = C.geometry(r);
    const cm = g0.error ? null : C.openingInCm(r, o, g0.lengths[o.wall.charCodeAt(4) - 65]);
    if (cm) {
      Object.assign(o, cm.opening);
      for (const k of cm.keys) {
        const n = q('#mw-opening-' + k);
        if (n) n.value = String(o[k]);
      }
      message(
        'Valeurs lues en centimètres et converties en mètres : ' +
          cm.keys
            .map(
              (k) =>
                ({
                  width: 'largeur',
                  height: 'hauteur',
                  bottom: 'depuis le sol',
                  offset: 'distance',
                })[k] +
                ' ' +
                fmt(o[k]) +
                ' m',
            )
            .join(', ') +
          '.',
      );
    }
    const candidate = C.copy(r);
    candidate.openings = candidate.openings.filter((x) => x.id !== o.id).concat(o);
    const m = C.measure(candidate);
    if (!m.valid) {
      q('#mw-opening-error').textContent =
        m.error || [m.warning, ...m.issues].filter(Boolean).join(' ');
      // Une hauteur de revêtement fausse se corrige dans Surfaces : le lien y mène directement
      // (l'ouverture en cours reste en brouillon).
      const row = !m.error && m.rows?.find((x) => x.zones.some((z) => z.heightProblem));
      const index = row ? row.zones.findIndex((z) => z.heightProblem) : -1;
      rememberOpening();
      showStepAlert([
        row
          ? {
              step: 'surfaces',
              message: q('#mw-opening-error').textContent,
              surface: row.key,
              index: row.zones.length > 1 ? Math.min(index, row.zones.length - 2) : index,
              zoneField: 'height',
            }
          : {
              step: 'openings',
              message: q('#mw-opening-error').textContent,
              field: '#mw-opening-width',
            },
      ]);
      return;
    }
    mutate(() => {
      r.openings = candidate.openings;
      resetOpening(true);
    });
  });
  q('#mw-save').addEventListener('click', () => {
    if (mutate(() => {})) message('Relevé enregistré sur cet appareil.');
  });
  document.querySelectorAll('[data-theme-choice]').forEach((b) =>
    b.addEventListener('click', () => {
      window.MetreTheme?.set(b.dataset.themeChoice);
      renderTheme();
    }),
  );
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
  q('#mw-export').addEventListener('click', () => download('csv'));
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
  q('#mw-projects').addEventListener('change', (e) => {
    if (
      !mutate(() => {
        tab = 'geometry';
        active = +e.target.value;
        selectedB = selectedF = selectedR = null;
        bulkWalls.clear();
        editorOpen = false;
        resetOpening();
      })
    )
      return;
    message('Relevé repris.');
  });
  q('#mw-new').addEventListener('click', () => {
    if (
      !mutate(() => {
        tab = 'geometry';
        projects.push(U.project(C, 'Relevé ' + (projects.length + 1)));
        active = projects.length - 1;
        selectedB = selectedF = selectedR = null;
        bulkWalls.clear();
        editorOpen = false;
        resetOpening();
      })
    )
      return;
    message(
      'Nouveau relevé ajouté. Pour retrouver le précédent, choisissez-le dans la liste des relevés en haut.',
    );
    q('#mw-project-name').focus();
    q('#mw-project-name').select();
  });

  q('#mw-building-select').addEventListener('change', (e) => navigate(e.target.value, null, null));
  q('#mw-floor-select').addEventListener('change', (e) =>
    navigate(ctx().b.id, e.target.value, null),
  );
  q('#mw-editor-close').addEventListener('click', () => {
    editorOpen = false;
    q('#mw-zones-panel').hidden = true;
  });
  q('#mw-next').addEventListener('click', () => {
    const TABS = tabsNow();
    requestTab(TABS[Math.min(TABS.length - 1, TABS.indexOf(tab) + 1)]);
  });
  q('#mw-back').addEventListener('click', () => {
    const TABS = tabsNow();
    setTab(TABS[Math.max(0, TABS.indexOf(tab) - 1)]);
  });
  qa('[data-tab]').forEach((n) =>
    n.addEventListener('keydown', (e) => {
      const TABS = tabsNow(),
        i = TABS.indexOf(tab);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        if (requestTab(next)) q('#mw-tab-' + next).focus();
      }
    }),
  );
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => {
      if (ctx().r) {
        renderPlan(ctx().r, C.measure(ctx().r));
        renderOpeningPlan();
      }
    });
    observer.observe(q('#mw-plan').parentElement);
  }

  // ---- Parcours mission : accueil, mission, appel client, visite, bureau ----
  function currentStep() {
    if (view === 'mission' || view === 'appel') return view;
    return tab === 'summary' ? 'bureau' : 'visite';
  }
  function goStep(step) {
    if (!ctx().p) return;
    if (step === 'mission' || step === 'appel') view = step;
    else {
      view = 'work';
      if (step === 'bureau') setTab('summary');
      else if (tab === 'summary') setTab('geometry');
    }
    render();
    root.scrollTop = 0;
    const main = q('main');
    if (main) main.scrollTop = 0;
  }
  function chipButtons(field, values, selected, multi = false) {
    return values
      .map((v) => {
        const on = multi ? selected.includes(v) : selected === v;
        return (
          '<button type="button" class="chip cursor-interaction" data-chip="' +
          field +
          '" data-value="' +
          esc(v) +
          '" aria-pressed="' +
          on +
          '">' +
          esc(v) +
          '</button>'
        );
      })
      .join('');
  }
  function fillField(input, value) {
    if (document.activeElement !== input && input.value !== value) input.value = value;
  }
  function journeySummary(pr) {
    const m = C.missionOf(pr),
      a = C.appelOf(pr),
      rooms = C.roomsIn(pr),
      measured = rooms.filter((r) => C.measure(r).valid).length;
    let at = 0;
    if (m.ref || m.client || m.sinistres.length || m.origine) at = 1;
    if (a.occupant || a.notes || a.rdv) at = 2;
    if (measured) at = 2;
    const office = rooms.length > 0 && measured === rooms.length;
    return { m, a, rooms: rooms.length, measured, at, office, step: office ? 3 : at };
  }
  // 0.21.0 (AvG) : Mes missions comme liste du jour. Couleur du sinistre, étape, date du
  // rendez-vous, rangées en Aujourd'hui / À venir / En cours / Au bureau.
  const SINISTRE_CLASS = {
    'Suies / incendie': 'is-suies',
    'Dégât des eaux': 'is-dde',
    Plomb: 'is-plomb',
    Amiante: 'is-amiante',
  };
  const localDay = (d) =>
    d.getFullYear() +
    '-' +
    String(d.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getDate()).padStart(2, '0');
  function rdvText(rdv, today) {
    const d = new Date(rdv);
    if (!rdv || Number.isNaN(+d)) return '';
    const time = /T\d/.test(rdv)
      ? ' ' +
        d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ')
      : '';
    if (localDay(d) === today) return 'RDV aujourd’hui' + time;
    return (
      'RDV ' +
      d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) +
      time
    );
  }
  function missionCard(pr, i, today) {
    const s = journeySummary(pr);
    const tags = s.m.sinistres.map((x) => '<span class="tag">' + esc(x) + '</span>').join('');
    const meta = [s.m.origine, s.m.bpu && 'BPU ' + s.m.bpu].filter(Boolean).join(' · ');
    const stage = s.office
        ? 'Visite faite · au bureau'
        : s.measured
          ? 'Visite · ' + s.measured + ' / ' + s.rooms + ' pièce' + (s.rooms > 1 ? 's' : '')
          : s.a.occupant || s.a.notes || s.a.rdv
            ? 'Appel fait'
            : s.m.ref || s.m.client || s.m.sinistres.length || s.m.origine
              ? 'Mission reçue'
              : 'À commencer',
      bars = [0, 1, 2, 3]
        .map(
          (k) =>
            '<i class="' + (k < s.step ? 'is-done' : k === s.step ? 'is-current' : '') + '"></i>',
        )
        .join('');
    return (
      '<button type="button" class="mission-card cursor-interaction ' +
      (SINISTRE_CLASS[s.m.sinistres[0]] || '') +
      '" data-open-project="' +
      i +
      '"' +
      (i === active ? ' aria-current="true"' : '') +
      '><span class="mission-tags">' +
      (needsBackup(pr) ? '<span class="tag backup-tag">À sauvegarder</span>' : '') +
      tags +
      (meta ? '<span class="tag quiet-tag">' + esc(meta) + '</span>' : '') +
      '</span><span class="mission-title"><strong>' +
      esc(pr.name) +
      '</strong>' +
      (s.a.rdv ? '<span class="mission-rdv">' + esc(rdvText(s.a.rdv, today)) + '</span>' : '') +
      '</span>' +
      ([s.m.client, s.m.adresse].filter(Boolean).length
        ? '<span class="muted">' +
          esc([s.m.client, s.m.adresse].filter(Boolean).join(' · ')) +
          '</span>'
        : '<span role="link" class="fix-link is-todo" data-fix-mission="client">Client et adresse à renseigner →</span>') +
      '<span class="mission-meta"><span>' +
      esc(s.m.ref || 'Sans n° de mission') +
      '</span><span>' +
      esc(stage) +
      '</span></span><span class="mission-steps" aria-hidden="true">' +
      bars +
      '</span></button>'
    );
  }
  function renderHome() {
    const today = localDay(new Date()),
      groups = [
        ['Aujourd’hui', []],
        ['À venir', []],
        ['En cours', []],
        ['Au bureau', []],
      ];
    projects.forEach((pr, i) => {
      const s = journeySummary(pr),
        d = s.a.rdv ? new Date(s.a.rdv) : null,
        day = d && !Number.isNaN(+d) ? localDay(d) : '';
      const g = s.office ? 3 : day === today ? 0 : day > today ? 1 : 2;
      groups[g][1].push({ pr, i, key: day ? s.a.rdv : '~' });
    });
    for (const [, list] of groups)
      list.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const shown = groups.filter(([, list]) => list.length);
    q('#mw-home-list').innerHTML = projects.length
      ? shown
          .map(
            ([title, list]) =>
              (shown.length > 1 ? '<h3 class="mission-group">' + title + '</h3>' : '') +
              list.map((x) => missionCard(x.pr, x.i, today)).join(''),
          )
          .join('')
      : '<p class="muted">Aucune mission pour l’instant.</p>';
  }
  // ── 0.25.0 : dossiers anciens (RGPD, durée de conservation) ─────────────────────────────
  // Un dossier non modifié depuis OLD_MONTHS mois est signalé dans Mes missions. Rien n'est
  // supprimé sans confirmation, rien ne bloque ; « Plus tard » masque le rappel 30 jours.
  // Une suppression ici est définitive (relevé + photos) : c'est le but, et c'est annoncé.
  const OLD_MONTHS = 12,
    OLD_LATER = 'metre-anciens-plus-tard';
  const oldLabel =
    OLD_MONTHS % 12 ? OLD_MONTHS + ' mois' : OLD_MONTHS === 12 ? '1 an' : OLD_MONTHS / 12 + ' ans';
  function oldProjects() {
    const limit = new Date();
    limit.setMonth(limit.getMonth() - OLD_MONTHS);
    return projects.filter((pr) => {
      const t = Date.parse(pr.updatedAt || '');
      return Number.isFinite(t) && t < +limit;
    });
  }
  function renderOldBanner() {
    let bar = q('#mw-old-banner');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'mw-old-banner';
      bar.className = 'old-banner';
      bar.setAttribute('role', 'status');
      q('#mw-home-list').before(bar);
    }
    const list = oldProjects(),
      later = Number(localStorage.getItem(OLD_LATER)) || 0;
    bar.hidden = !list.length || Date.now() < later;
    if (bar.hidden) return;
    bar.innerHTML =
      '<span>' +
      (list.length > 1
        ? list.length + ' dossiers n’ont pas été modifiés depuis plus de ' + oldLabel + '.'
        : '1 dossier n’a pas été modifié depuis plus de ' + oldLabel + '.') +
      ' Les données clients ne doivent pas être gardées plus que nécessaire.</span>' +
      '<button type="button" data-old-review class="cursor-interaction">Faire le tri</button>' +
      '<button type="button" data-old-later class="icon-action cursor-interaction" aria-label="Plus tard" data-tooltip="Plus tard (30 jours)">×</button>';
  }
  const oldDialog = document.createElement('dialog');
  oldDialog.id = 'mw-old-dialog';
  oldDialog.className = 'delete-dialog old-dialog';
  oldDialog.setAttribute('aria-labelledby', 'mw-old-title');
  root.append(oldDialog);
  function openOldReview() {
    const list = oldProjects();
    if (!list.length) return;
    const day = (iso) => new Date(iso).toLocaleDateString('fr-FR');
    oldDialog.innerHTML =
      '<h3 id="mw-old-title">Dossiers anciens</h3>' +
      '<p class="muted">Non modifiés depuis plus de ' +
      oldLabel +
      '. Coche ceux à supprimer. Pense à garder ce qui est utile dans Odoo, ou à faire une sauvegarde avant.</p>' +
      '<div class="old-list">' +
      list
        .map(
          (pr) =>
            '<label class="old-row"><input type="checkbox" data-old-id="' +
            esc(pr.id) +
            '"><span><strong>' +
            esc(pr.name || 'Relevé sans nom') +
            '</strong><small>Modifié le ' +
            esc(day(pr.updatedAt)) +
            ' · ' +
            T.photoFiles(pr).length +
            ' photo' +
            (T.photoFiles(pr).length > 1 ? 's' : '') +
            '</small></span></label>',
        )
        .join('') +
      '</div><p class="fineprint" id="mw-old-warn" hidden>Suppression définitive : le relevé et ses photos ne pourront pas être récupérés.</p>' +
      '<div class="delete-actions"><button type="button" data-old-close class="cursor-interaction" autofocus>Fermer</button>' +
      '<button type="button" data-old-delete class="danger-fill cursor-interaction" disabled>Supprimer la sélection</button></div>';
    oldDialog.showModal();
  }
  function selectedOld() {
    return [...oldDialog.querySelectorAll('[data-old-id]:checked')].map((n) => n.dataset.oldId);
  }
  oldDialog.addEventListener('change', () => {
    const n = selectedOld().length,
      btn = oldDialog.querySelector('[data-old-delete]');
    btn.disabled = !n;
    btn.textContent = n
      ? 'Supprimer ' + n + ' dossier' + (n > 1 ? 's' : '')
      : 'Supprimer la sélection';
    btn.dataset.confirm = '';
    oldDialog.querySelector('#mw-old-warn').hidden = true;
  });
  oldDialog.addEventListener('click', (e) => {
    if (e.target.closest('[data-old-close]')) return oldDialog.close();
    const btn = e.target.closest('[data-old-delete]');
    if (!btn) return;
    const ids = new Set(selectedOld());
    if (!ids.size) return;
    // Deux appuis : le premier affiche l'avertissement, le second supprime.
    if (!btn.dataset.confirm) {
      btn.dataset.confirm = '1';
      btn.textContent = 'Confirmer la suppression définitive';
      oldDialog.querySelector('#mw-old-warn').hidden = false;
      return;
    }
    const gone = projects.filter((pr) => ids.has(pr.id)),
      files = gone.flatMap((pr) => T.photoFiles(pr));
    const keep = projects[active];
    if (
      !mutate(() => {
        projects = projects.filter((pr) => !ids.has(pr.id));
        if (!projects.length) projects = [U.project(C)];
        if (lastDeleted?.kind === 'project' && ids.has(lastDeleted.item?.id)) lastDeleted = null;
        active = Math.max(0, projects.indexOf(keep));
        selectedB = selectedF = selectedR = null;
      })
    )
      return;
    for (const f of files) PH.remove(f).catch(() => {});
    oldDialog.close();
    message(
      gone.length +
        ' dossier' +
        (gone.length > 1 ? 's supprimés' : ' supprimé') +
        ' définitivement.',
    );
  });
  q('#mw-home').addEventListener('click', (e) => {
    if (e.target.closest('[data-old-review]')) openOldReview();
    else if (e.target.closest('[data-old-later]')) {
      localStorage.setItem(OLD_LATER, String(Date.now() + 30 * 24 * 3600 * 1000));
      renderOldBanner();
    }
  });
  function renderJourney() {
    const p = ctx().p;
    const home = view === 'home' || !p;
    q('#mw-home').hidden = !home;
    q('#mw-journey').hidden = home;
    q('#mw-page-mission').hidden = home || view !== 'mission';
    q('#mw-page-appel').hidden = home || view !== 'appel';
    q('.shell').hidden = home || view !== 'work';
    root.dataset.view = home ? 'home' : view;
    root.dataset.step = home ? '' : currentStep();
    // Dossier en cours : son nom remplace « Métré » à côté du logo (rien n'est ajouté à l'écran).
    const brandName = home ? 'Métré' : p.name || 'Relevé sans nom';
    q('#mw-brand-name').textContent = brandName;
    q('#mw-home-button').title = home ? 'Mes missions' : brandName + ' · retour à Mes missions';
    if (home) {
      renderHome();
      renderOldBanner();
      return;
    }
    const step = currentStep(),
      steps = ['mission', 'appel', 'visite', 'bureau'],
      at = steps.indexOf(step);
    const m = C.missionOf(p),
      a = C.appelOf(p),
      done = {
        mission: !!(m.ref || m.client || m.origine || m.sinistres.length),
        appel: !!(a.occupant || a.notes.trim() || a.rdv),
        visite: C.roomsIn(p).some((r) => C.measure(r).valid),
        bureau: false,
      };
    qa('.journey-step').forEach((n) => {
      const i = steps.indexOf(n.dataset.step),
        ok = i !== at && done[n.dataset.step];
      n.setAttribute('aria-current', i === at ? 'step' : 'false');
      n.classList.toggle('is-done', ok);
      n.querySelector('.journey-num').textContent = ok ? '✓' : String(i + 1);
    });
    if (view === 'mission') {
      q('#mw-origine').innerHTML = chipButtons('origine', C.ORIGINES, m.origine);
      q('#mw-bpu-chips').innerHTML = chipButtons(
        'bpu',
        ['MAIF', 'IMH', 'Repartim', 'Hors BPU'],
        m.bpu,
      );
      q('#mw-sinistres').innerHTML = chipButtons('sinistres', C.SINISTRES, m.sinistres, true);
      q('#mw-dde').hidden = !m.sinistres.includes('Dégât des eaux');
      if (!q('#mw-dde').hidden) {
        q('#mw-fuite-origine').innerHTML = chipButtons(
          'fuiteOrigine',
          C.FUITE_ORIGINES,
          m.fuiteOrigine,
        );
        q('#mw-fuite-recherche').innerHTML = chipButtons(
          'fuiteRecherche',
          C.FUITE_RECHERCHE,
          m.fuiteRecherche,
        );
        q('#mw-fuite-reparee').innerHTML = chipButtons('fuiteReparee', C.OUI_NON, m.fuiteReparee);
        // Appareils des autres missions, proposés en un toucher (jamais préremplis).
        const known = [
          ...new Set(
            projects
              .filter((x) => x !== p)
              .map((x) => C.missionOf(x).humidimetre.trim())
              .filter(Boolean)
              .reverse(),
          ),
        ]
          .filter((x) => x !== m.humidimetre)
          .slice(0, 3);
        q('#mw-humidimetre-suggest').innerHTML = known
          .map(
            (x) =>
              '<button type="button" class="chip cursor-interaction" data-chip="humidimetre" data-value="' +
              esc(x) +
              '">' +
              esc(x) +
              '</button>',
          )
          .join('');
      }
      q('#mw-construction').innerHTML = chipButtons('construction', C.CONSTRUCTION, m.construction);
      const hint = pollutionHint(m.construction);
      q('#mw-construction-hint').hidden = !hint;
      q('#mw-construction-hint').innerHTML = hint;
      qa('[data-mission]').forEach((n) => fillField(n, m[n.dataset.mission]));
    }
    if (view === 'appel') {
      q('#mw-occupant').innerHTML = chipButtons('occupant', C.OCCUPANTS, a.occupant);
      q('#mw-embel-wrap').hidden = a.occupant !== 'Locataire';
      q('#mw-embel').innerHTML = chipButtons('embellissements', C.OUI_NON, a.embellissements);
      q('#mw-degats').innerHTML = chipButtons('degats', C.OUI_NON, a.degats);
      qa('[data-appel]').forEach((n) => fillField(n, a[n.dataset.appel]));
      const { f } = ctx();
      q('#mw-announced').innerHTML = (f?.rooms || [])
        .map((r) => '<span class="chip is-static">' + esc(r.name) + '</span>')
        .join('');
    }
  }
  function setMission(key, value) {
    const p = ctx().p;
    if (!p) return;
    mutate(() => {
      const before = C.missionOf(p);
      p.mission = { ...before, [key]: value };
      if (key === 'adresse' && value && /^(Mon relevé|Relevé \d+)$/.test(p.name)) p.name = value;
    });
  }
  function setAppel(key, value, refresh) {
    const p = ctx().p;
    if (!p) return;
    mutate(() => (p.appel = { ...C.appelOf(p), [key]: value }), refresh);
  }
  qa('[data-step]').forEach((n) => n.addEventListener('click', () => goStep(n.dataset.step)));
  q('#mw-home-button').addEventListener('click', () => {
    view = 'home';
    render();
  });
  q('#mw-home-list').addEventListener('click', (e) => {
    const card = e.target.closest('[data-open-project]');
    if (!card) return;
    const index = +card.dataset.openProject,
      fixMission = e.target.closest('[data-fix-mission]')?.dataset.fixMission;
    if (
      mutate(() => {
        active = index;
        selectedB = selectedF = selectedR = null;
        bulkWalls.clear();
        editorOpen = false;
        resetOpening();
        const s = journeySummary(projects[index]);
        view = fixMission ? 'mission' : s.measured ? 'work' : s.at >= 1 ? 'appel' : 'mission';
        if (view === 'work') setTab('geometry');
      })
    ) {
      message('Mission reprise.');
      if (fixMission) flashField(q('[data-mission="' + fixMission + '"]'));
    }
  });
  q('#mw-home-new').addEventListener('click', () => {
    if (
      mutate(() => {
        tab = 'geometry';
        projects.push(U.project(C, 'Relevé ' + (projects.length + 1)));
        active = projects.length - 1;
        selectedB = selectedF = selectedR = null;
        bulkWalls.clear();
        editorOpen = false;
        resetOpening();
        view = 'mission';
      })
    )
      q('#mw-m-ref').focus();
  });
  ['#mw-page-mission', '#mw-page-appel'].forEach((sel) =>
    q(sel).addEventListener('click', (e) => {
      const chip = e.target.closest('[data-chip]');
      if (!chip) return;
      const field = chip.dataset.chip,
        value = chip.dataset.value,
        p = ctx().p;
      if (field === 'sinistres') {
        const list = C.missionOf(p).sinistres;
        setMission(
          'sinistres',
          list.includes(value) ? list.filter((x) => x !== value) : [...list, value],
        );
      } else if (
        [
          'origine',
          'bpu',
          'fuiteOrigine',
          'fuiteRecherche',
          'fuiteReparee',
          'humidimetre',
          'construction',
        ].includes(field)
      )
        setMission(field, C.missionOf(p)[field] === value ? '' : value);
      else setAppel(field, C.appelOf(p)[field] === value ? '' : value);
    }),
  );
  qa('[data-mission]').forEach((n) =>
    n.addEventListener('change', (e) => setMission(n.dataset.mission, e.target.value.trim())),
  );
  q('#mw-a-rdv').addEventListener('change', (e) => setAppel('rdv', e.target.value));
  q('#mw-a-notes').addEventListener('input', (e) => setAppel('notes', e.target.value, () => {}));
  function announceRoom() {
    const input = q('#mw-announce-input'),
      name = input.value.trim();
    if (!name) return;
    const { f } = ctx();
    if (!f) return;
    if (
      mutate(() => {
        checkCreation('add-room', {});
        const blank =
          f.rooms.length === 1 &&
          /^Pièce 1$/.test(f.rooms[0].name) &&
          !C.measure(f.rooms[0]).valid &&
          !(f.rooms[0].notes || '').trim() &&
          !(f.rooms[0].items || []).length;
        if (blank) f.rooms[0].name = name;
        else {
          const x = C.room(name);
          x.l = x.w = x.h = 0;
          prepareCreated(x);
          f.rooms.push(x);
        }
      })
    ) {
      input.value = '';
      input.focus();
    }
  }
  q('#mw-announce-add').addEventListener('click', announceRoom);
  q('#mw-announce-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      announceRoom();
    }
  });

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
  const aboutDialog = q('#mw-about-dialog'),
    openAbout = () => {
      q('.file-menu')?.removeAttribute('open');
      if (!aboutDialog.open) aboutDialog.showModal();
    };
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
