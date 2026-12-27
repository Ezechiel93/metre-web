/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Parcours mission : accueil, mission, appel client, visite, bureau.
// Script classique partagé avec les autres fichiers de src/app/ (portée globale commune),
// chargé avant src/app.js ; voir docs/architecture.md.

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
    // 0.61.0 : étiquette seulement quand le dossier est en retard (plus de 24 h).
    (overdue(pr)
      ? '<span class="tag backup-tag">⚠ Pas sauvegardé depuis ' + lateText(pr, true) + '</span>'
      : '') +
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
    '</span></span>' +
    // 0.61.0 : rassure d'un coup d'œil quand la dernière sauvegarde est à jour.
    (nudgeWanted && savedAt(pr) && !needsBackup(pr)
      ? '<span class="mission-saved">✓ ' + esc(savedText(savedAt(pr))) + '</span>'
      : '') +
    '<span class="mission-steps" aria-hidden="true">' +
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
  for (const [, list] of groups) list.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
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
function openOldReview() {
  const list = oldProjects();
  if (!list.length) return;
  const day = (iso) => new Date(iso).toLocaleDateString('fr-FR');
  oldDialog.innerHTML =
    '<h3 id="mw-old-title">Dossiers anciens</h3>' +
    '<p class="muted">Non modifiés depuis plus de ' +
    oldLabel +
    '. Cochez ceux à supprimer. Pensez à garder ce qui est utile dans Odoo, ou à faire une sauvegarde avant.</p>' +
    '<div class="old-list">' +
    list
      .map(
        (pr) =>
          '<label class="old-row"><input type="checkbox" data-old-id="' +
          esc(pr.id) +
          '"><span><strong>' +
          esc(pr.name || 'Dossier sans nom') +
          '</strong><small>Modifié le ' +
          esc(day(pr.updatedAt)) +
          ' · ' +
          T.photoFiles(pr).length +
          ' photo' +
          (T.photoFiles(pr).length > 1 ? 's' : '') +
          '</small></span></label>',
      )
      .join('') +
    '</div><p class="fineprint" id="mw-old-warn" hidden>Suppression définitive : le dossier et ses photos ne pourront pas être récupérés.</p>' +
    '<div class="delete-actions"><button type="button" data-old-close class="cursor-interaction" autofocus>Fermer</button>' +
    '<button type="button" data-old-delete class="danger-fill cursor-interaction" disabled>Supprimer la sélection</button></div>';
  oldDialog.showModal();
}
function selectedOld() {
  return [...oldDialog.querySelectorAll('[data-old-id]:checked')].map((n) => n.dataset.oldId);
}
// 0.32.0 (AvG, ergonomie lot 3) : en arrivant sur la fiche Mission, une carte déjà remplie se
// résume en une ligne avec « Modifier » (comme les Réglages de l'iPhone). Une carte incomplète
// reste ouverte, et rien ne se replie pendant qu'on la remplit.
let missionFoldFor = null;
const missionFolded = new Set();
function missionCardSummaries(m) {
  return [
    m.origine && m.ref && m.bpu ? [m.origine, m.ref, 'BPU ' + m.bpu] : null,
    m.sinistres.length && m.client && m.adresse
      ? [m.sinistres.join(', '), m.client, m.telephone, m.adresse]
      : null,
  ];
}
function renderMissionFolds(p, m) {
  const sums = missionCardSummaries(m);
  if (missionFoldFor !== p.id) {
    missionFoldFor = p.id;
    missionFolded.clear();
    sums.forEach((x, i) => x && missionFolded.add(i));
  }
  qa('#mw-page-mission .page-card').forEach((card, i) => {
    const folded = missionFolded.has(i) && !!sums[i];
    card.classList.toggle('is-folded', folded);
    const fold = card.querySelector('.card-fold');
    if (fold) {
      fold.hidden = !folded;
      fold.querySelector('.card-fold-text').textContent = folded
        ? sums[i].filter(Boolean).join(' · ')
        : '';
    }
  });
}
function renderJourney() {
  const p = ctx().p;
  const home = view === 'home' || !p;
  q('#mw-home').hidden = !home;
  // Menu Fichier : sur « Mes dossiers », aucun dossier n'est ouvert à sauvegarder ou supprimer.
  q('#mw-go-home').hidden = home;
  q('#mw-backup').hidden = home;
  q('#mw-delete-project').hidden = home;
  q('#mw-journey').hidden = home;
  q('#mw-page-mission').hidden = home || view !== 'mission';
  q('#mw-page-appel').hidden = home || view !== 'appel';
  q('.shell').hidden = home || view !== 'work';
  root.dataset.view = home ? 'home' : view;
  root.dataset.step = home ? '' : currentStep();
  // Dossier en cours : son nom remplace « Métré » à côté du logo (rien n'est ajouté à l'écran).
  const brandName = home ? 'Métré' : p.name || 'Dossier sans nom';
  q('#mw-brand-name').textContent = brandName;
  q('#mw-home-button').title = home ? 'Mes dossiers' : brandName + ' · retour à Mes dossiers';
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
    renderMissionFolds(p, m);
  } else missionFoldFor = null;
  if (view === 'appel') {
    q('#mw-occupant').innerHTML = chipButtons('occupant', C.OCCUPANTS, a.occupant);
    q('#mw-embel-wrap').hidden = a.occupant !== 'Locataire';
    q('#mw-embel').innerHTML = chipButtons('embellissements', C.OUI_NON, a.embellissements);
    q('#mw-degats').innerHTML = chipButtons('degats', C.OUI_NON, a.degats);
    q('#mw-conservatoires').innerHTML = chipButtons(
      'conservatoires',
      C.CONSERVATOIRES,
      C.conservatoiresOf(a),
      true,
    );
    q('#mw-habitation').innerHTML = chipButtons('habitation', C.OUI_NON, a.habitation);
    q('#mw-plus2ans-wrap').hidden = a.habitation !== 'Oui';
    q('#mw-plus2ans').innerHTML = chipButtons('plus2ans', C.OUI_NON, a.plus2ans);
    const tva = C.tvaHint(a);
    q('#mw-tva-hint').hidden = !tva;
    q('#mw-tva-hint').textContent = tva
      ? tva + '. ' + [C.tvaReason(a), 'À valider avec la comptabilité.'].filter(Boolean).join(' ')
      : '';
    qa('[data-appel]').forEach((n) => fillField(n, a[n.dataset.appel]));
    // 0.47.0 (audit du PDF) : conditions d'intervention, une ligne de puces par question.
    q('#mw-conditions').innerHTML = C.CONDITIONS.map(
      ([k, label, values]) =>
        '<div class="condition-row"><p class="question">' +
        esc(label) +
        '</p><div class="chips" role="group" aria-label="' +
        esc(label) +
        '">' +
        chipButtons(k, values, a[k]) +
        '</div></div>',
    ).join('');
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
    if (key === 'adresse' && value && /^(Mon relevé|Relevé \d+|Dossier \d+)$/.test(p.name))
      p.name = value;
  });
}
function setAppel(key, value, refresh) {
  const p = ctx().p;
  if (!p) return;
  mutate(() => (p.appel = { ...C.appelOf(p), [key]: value }), refresh);
}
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

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
function setupJourney() {
  oldDialog.id = 'mw-old-dialog';
  oldDialog.className = 'delete-dialog old-dialog';
  oldDialog.setAttribute('aria-labelledby', 'mw-old-title');
  root.append(oldDialog);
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
  qa('[data-step]').forEach((n) => n.addEventListener('click', () => goStep(n.dataset.step)));
  for (const id of ['#mw-home-button', '#mw-go-home'])
    q(id).addEventListener('click', () => {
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
      message('');
      if (fixMission) flashField(q('[data-mission="' + fixMission + '"]'));
    }
  });
  q('#mw-home-new').addEventListener('click', () => {
    if (
      mutate(() => {
        tab = 'geometry';
        projects.push(U.project(C, 'Dossier ' + (projects.length + 1)));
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
  qa('#mw-page-mission .page-card').forEach((card, i) => {
    const fold = document.createElement('div'),
      text = document.createElement('p'),
      edit = document.createElement('button');
    fold.className = 'card-fold';
    fold.hidden = true;
    text.className = 'card-fold-text';
    edit.type = 'button';
    edit.className = 'cursor-interaction';
    edit.textContent = 'Modifier';
    edit.addEventListener('click', () => {
      missionFolded.delete(i);
      renderJourney();
      card.querySelector('input, button.chip')?.focus();
    });
    fold.append(text, edit);
    const title = card.querySelector('h3');
    title.classList.add('card-title');
    title.after(fold);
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
      else if (field === 'conservatoires')
        setAppel(field, C.toggleConservatoire(C.appelOf(p), value));
      else setAppel(field, C.appelOf(p)[field] === value ? '' : value);
    }),
  );
  qa('[data-mission]').forEach((n) =>
    n.addEventListener('change', (e) => setMission(n.dataset.mission, e.target.value.trim())),
  );
  q('#mw-a-rdv').addEventListener('change', (e) => setAppel('rdv', e.target.value));
  q('#mw-a-notes').addEventListener('input', (e) => setAppel('notes', e.target.value, () => {}));
  q('#mw-announce-add').addEventListener('click', announceRoom);
  q('#mw-announce-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      announceRoom();
    }
  });
}
