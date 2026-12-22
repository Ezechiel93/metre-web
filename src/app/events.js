/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Commandes générales : clics, champs de mesure, ouvertures, fichiers.
// Script classique partagé avec les autres fichiers de src/app/ (portée globale commune),
// chargé avant src/app.js ; voir docs/architecture.md.

const bulkDialog = document.createElement('dialog');
let pendingBulk = null;
function commitBulk(changes) {
  if (
    mutate(() => {
      changes.forEach((change) => (change.zone[change.field] = change.value));
    })
  )
    message(changes.length + ' champ(s) mis à jour.');
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
// 0.33.0 : une pièce dupliquée garde mesures, ouvertures, revêtements, actions et mobilier,
// mais pas ce qui a été constaté dans la pièce d'origine : photos (même fichier partagé :
// supprimer la photo d'une copie l'effaçait aussi de l'autre) et relevés d'humidité.
function freshCopy(room) {
  if (room.photos) room.photos = [];
  if (room.humidite) room.humidite = [];
  return room;
}
function setupEvents() {
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    if (btn.closest('.file-dropdown')) btn.closest('details').open = false;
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
        if (d.action === 'add-stair') {
          const n = f.rooms.filter((room) => room.shape === 'stair').length;
          const x = C.stairRoom(n ? 'Cage d’escalier ' + (n + 1) : 'Cage d’escalier');
          prepareCreated(x);
          f.rooms.push(x);
          selectedR = x.id;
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
          C.roomsIn({ buildings: [x] }).forEach(freshCopy);
          p.buildings.push(x);
          selectedB = x.id;
          selectedF = null;
          selectedR = null;
        }
        if (d.action === 'copy-floor') {
          const sourceB = p.buildings.find((x) => x.id === d.bid);
          const source = sourceB.floors.find((x) => x.id === d.fid);
          const x = C.duplicate(source);
          x.rooms.forEach(freshCopy);
          sourceB.floors.push(x);
          selectedB = sourceB.id;
          selectedF = x.id;
          selectedR = null;
        }
        if (d.action === 'copy-room') {
          const x = freshCopy(C.duplicate(r));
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
    if (d.zonePick !== undefined) {
      mutate(() => {
        const z = ctx().r.surfaces[zoneWall]?.zones[+d.zonePick];
        if (z) z.finish = d.value;
      });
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
      // 0.63.0 : « Modifier » montre aussi l'ouverture sur le plan (cadre jaune, flèches).
      if (omSelected !== o.id) omSelect(o.id);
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
  bulkDialog.id = 'mw-bulk-dialog';
  bulkDialog.className = 'delete-dialog';
  bulkDialog.setAttribute('aria-labelledby', 'mw-bulk-title');
  bulkDialog.innerHTML =
    '<h3 id="mw-bulk-title">Remplacer les valeurs existantes ?</h3><p>Vérifiez les changements avant de les appliquer.</p><ul id="mw-bulk-preview" style="max-height:280px;overflow:auto"></ul><div class="delete-actions"><button id="mw-bulk-cancel" type="button">Annuler</button><button id="mw-bulk-confirm" type="button" class="primary">Confirmer les remplacements</button></div>';
  root.appendChild(bulkDialog);
  q('#mw-bulk-cancel').addEventListener('click', () => {
    pendingBulk = null;
    bulkDialog.close();
  });
  bulkDialog.addEventListener('cancel', () => (pendingBulk = null));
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
    // Ouverture déjà déplacée sur le plan : modifier ses mesures ne la remet pas au milieu.
    else {
      const old = r.openings.find((x) => x.id === o.id);
      if (old && old.wall === o.wall && Number.isFinite(old.offset)) {
        o.offset = old.offset;
        if (old.auto) o.auto = true;
      }
    }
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
    const at = candidate.openings.findIndex((x) => x.id === o.id);
    if (at < 0) candidate.openings.push(o);
    else candidate.openings[at] = o;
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
    message('Dossier ouvert.');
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
}
