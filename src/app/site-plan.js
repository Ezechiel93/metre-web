/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Plan d'ensemble d'un étage (0.49.0, AvG 19/12, piste A) : les pièces arrivent à l'échelle
// d'après leurs cotes, on les fait glisser au doigt ; couleurs d'enfumage ; repères du départ
// du sinistre (feu ou eau). Rien d'obligatoire : sans y toucher, les pièces sont rangées seules.
// Script classique partagé avec les autres fichiers de src/app/ (portée globale commune),
// chargé avant src/app.js ; voir docs/architecture.md.

const sitePlanDialog = document.createElement('dialog');
// État d'affichage seulement (rien d'enregistré) : étage, couleurs, sélection, repère à poser,
// cadrage (viewBox en mètres).
let sitePlan = null;
const SP_SNAP = 0.05;
const SP_PRINT_SMOKE = ['#2f8a4e', '#c99a00', '#e07800', '#c62d1f', '#3b2420'];
const SP_MARK = {
  feu: { icon: '🔥', label: 'Départ du feu', color: '#c62d1f' },
  eau: { icon: '💧', label: 'Départ des eaux', color: '#1f5fbf' },
};
const spRound = (v) => Number((Math.round(v / SP_SNAP) * SP_SNAP).toFixed(2));
const spNum = (v) => String(Math.round(v * 1000) / 1000);

// Enfumage affiché d'une pièce (cage d'escalier : le niveau le plus fort).
function spSmoke(r) {
  if (r.shape === 'stair')
    return r.stair.levels.reduce(
      (a, lv) => (Number.isInteger(lv.smoke) && lv.smoke > (a ?? -1) ? lv.smoke : a),
      null,
    );
  return Number.isInteger(r.enfumage) ? r.enfumage : null;
}
function spDone(r) {
  const m = C.measure(r);
  return !m.error && m.valid;
}
function spBounds(items, marks) {
  const xs = [],
    ys = [];
  for (const it of items)
    for (const [x, y] of it.points) {
      xs.push(x);
      ys.push(y);
    }
  for (const m of marks || []) {
    xs.push(m.x - 0.5, m.x + 0.5);
    ys.push(m.y - 0.5, m.y + 0.5);
  }
  if (!xs.length) return { x: 0, y: 0, w: 8, h: 6 };
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
// Dessin du plan (contenu SVG, en mètres). print : couleurs fixes pour le PDF.
function sitePlanContent(f, opts = {}) {
  const items = C.planLayout(f),
    marks = f.marks || [],
    span = opts.span || Math.max(4, ...[spBounds(items, marks)].map((b) => Math.max(b.w, b.h))),
    fs = Math.max(0.2, Math.min(0.42, span / 32));
  const out = [];
  for (const it of items) {
    const r = it.r,
      smoke = spSmoke(r),
      done = spDone(r),
      local = it.points.map(([x, y]) => spNum(x - it.x) + ',' + spNum(y - it.y)).join(' ');
    const level =
      opts.mode === 'progress' ? (done ? 'p-done' : 'p-todo') : smoke === null ? 'sx' : 's' + smoke;
    const fill = opts.print
      ? opts.mode === 'progress'
        ? done
          ? '#2f8a4e'
          : '#c99a00'
        : smoke === null
          ? '#9aa3ad'
          : SP_PRINT_SMOKE[smoke]
      : null;
    const m = it.fp.measured && r.shape !== 'stair' ? C.measure(r) : null;
    const sub =
      r.shape === 'stair'
        ? 'escalier'
        : !it.fp.measured
          ? 'à relever'
          : m && Number.isFinite(m.area)
            ? fmt(m.area) + ' m²'
            : '';
    const small = Math.min(it.w, it.h) < fs * 4.5;
    out.push(
      '<g class="sp-room ' +
        level +
        (it.fp.measured ? '' : ' is-todo') +
        (opts.sel === r.id ? ' is-sel' : '') +
        '" data-sp-room="' +
        esc(r.id) +
        '" transform="translate(' +
        spNum(it.x) +
        ' ' +
        spNum(it.y) +
        ')"><polygon class="sp-shape" points="' +
        local +
        '"' +
        (fill ? ' fill="' + fill + '" fill-opacity="0.38" stroke="#14181f"' : '') +
        ' stroke-width="' +
        (opts.sel === r.id ? 3 : 1.6) +
        '" vector-effect="non-scaling-stroke"' +
        (it.fp.measured ? '' : ' stroke-dasharray="6 4"') +
        '/><text class="sp-name" x="' +
        spNum(it.w / 2) +
        '" y="' +
        spNum(it.h / 2 - (small ? 0 : fs * 0.2)) +
        '" font-size="' +
        spNum(small ? fs * 0.8 : fs) +
        '" text-anchor="middle"' +
        (opts.print ? ' fill="#14181f"' : '') +
        '>' +
        esc(r.name || 'Pièce') +
        '</text>' +
        (sub && !small
          ? '<text class="sp-sub" x="' +
            spNum(it.w / 2) +
            '" y="' +
            spNum(it.h / 2 + fs * 0.95) +
            '" font-size="' +
            spNum(fs * 0.75) +
            '" text-anchor="middle"' +
            (opts.print ? ' fill="#4a5361"' : '') +
            '>' +
            esc(sub) +
            '</text>'
          : '') +
        '</g>',
    );
  }
  marks.forEach((mk, i) => {
    const k = SP_MARK[mk.kind],
      rad = Math.max(0.28, fs * 1.05);
    out.push(
      '<g class="sp-mark' +
        (opts.selMark === i ? ' is-sel' : '') +
        '" data-sp-mark="' +
        i +
        '" transform="translate(' +
        spNum(mk.x) +
        ' ' +
        spNum(mk.y) +
        ')"><circle r="' +
        spNum(rad) +
        '" fill="#fff" stroke="' +
        k.color +
        '" stroke-width="' +
        (opts.selMark === i ? 4 : 2.5) +
        '" vector-effect="non-scaling-stroke"/><text y="' +
        spNum(rad * 0.38) +
        '" font-size="' +
        spNum(rad * 1.1) +
        '" text-anchor="middle">' +
        k.icon +
        '</text></g>',
    );
  });
  return { svg: out.join(''), items };
}

// Page du rapport PDF : un plan par étage dont le plan a été utilisé (pièce placée ou repère).
function sitePlanUsed(f) {
  return (f.marks || []).length > 0 || f.rooms.some((r) => r.plan);
}
function sitePlanReportPages(p) {
  const pages = [];
  for (const b of p.buildings)
    for (const f of b.floors) {
      if (!sitePlanUsed(f)) continue;
      const { svg, items } = sitePlanContent(f, { print: true }),
        bb = spBounds(items, f.marks),
        pad = 0.4;
      const place = [
        p.buildings.length > 1 ? placeLabel(p.buildings, b, 'Bâtiment') : '',
        f.name || (b.floors.length > 1 ? placeLabel(b.floors, f, 'Niveau') : ''),
      ]
        .filter(Boolean)
        .join(' · ');
      const kinds = [...new Set((f.marks || []).map((m) => m.kind))];
      pages.push(
        '<section class="rp-page rp-site-plan"><header class="rp-room-head"><h1>Plan d’ensemble' +
          (place ? ' — ' + esc(place) : '') +
          '</h1><span class="rp-muted">assemblé à partir des relevés de chaque pièce · échelle approximative</span></header>' +
          '<div class="rp-box rp-site-svg"><svg viewBox="' +
          [bb.x - pad, bb.y - pad, bb.w + 2 * pad, bb.h + 2 * pad].map(spNum).join(' ') +
          '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Plan d’ensemble">' +
          svg +
          '</svg></div><div class="rp-legend rp-site-legend">' +
          C.ENFUMAGE.map(
            (l, i) =>
              '<span><i style="background:' +
              SP_PRINT_SMOKE[i] +
              ';opacity:.55"></i>' +
              esc(l) +
              '</span>',
          ).join('') +
          '<span><i style="background:#9aa3ad;opacity:.55"></i>Non renseigné</span>' +
          kinds
            .map((k) => '<span>' + SP_MARK[k].icon + ' ' + esc(SP_MARK[k].label) + '</span>')
            .join('') +
          '</div></section>',
      );
    }
  return pages.join('');
}

// ── Écran « Plan d'ensemble » ─────────────────────────────────────────────────────────────
function spFloor() {
  const { b } = ctx();
  return b?.floors.find((x) => x.id === sitePlan?.fid) || null;
}
function spFit(f) {
  const bb = spBounds(C.planLayout(f), f.marks),
    pad = 1;
  sitePlan.vb = {
    x: bb.x - pad,
    y: bb.y - pad,
    w: Math.max(6, bb.w + 2 * pad),
    h: Math.max(5, bb.h + 2 * pad),
  };
}
function openSitePlan() {
  const { f } = ctx();
  if (!f) return;
  if (typeof closeSheets === 'function') closeSheets();
  sitePlan = { fid: f.id, mode: 'smoke', sel: null, selMark: null, arm: null, vb: null };
  spFit(f);
  renderSitePlan();
  if (!sitePlanDialog.open) sitePlanDialog.showModal();
}
function renderSitePlan() {
  if (!sitePlan) return;
  const { b } = ctx(),
    f = spFloor();
  if (!f) {
    if (sitePlanDialog.open) sitePlanDialog.close();
    return;
  }
  if (sitePlan.sel && !f.rooms.some((r) => r.id === sitePlan.sel)) sitePlan.sel = null;
  if (sitePlan.selMark !== null && !(f.marks || [])[sitePlan.selMark]) sitePlan.selMark = null;
  const vb = sitePlan.vb,
    { svg, items } = sitePlanContent(f, {
      mode: sitePlan.mode,
      sel: sitePlan.sel,
      selMark: sitePlan.selMark,
      span: Math.max(vb.w, vb.h) * 0.75,
    }),
    sel = items.find((x) => x.r.id === sitePlan.sel);
  const floors =
    b.floors.length > 1
      ? '<div class="sp-floors" role="group" aria-label="Étage">' +
        b.floors
          .map(
            (x) =>
              '<button type="button" class="chip cursor-interaction' +
              (x.id === f.id ? ' on' : '') +
              '" data-sp-floor="' +
              esc(x.id) +
              '" aria-pressed="' +
              (x.id === f.id) +
              '">' +
              esc(placeLabel(b.floors, x, 'Niveau')) +
              '</button>',
          )
          .join('') +
        '</div>'
      : '';
  const legend =
    sitePlan.mode === 'progress'
      ? '<span><i class="p-done"></i>Mesurée</span><span><i class="p-todo"></i>À relever</span>'
      : C.ENFUMAGE.map((l, i) => '<span class="s' + i + '"><i></i>' + esc(l) + '</span>').join('') +
        '<span class="sx"><i></i>Non renseigné</span>';
  const actions = sel
    ? '<button type="button" class="cursor-interaction" data-sp-rotate>↻ Tourner</button>' +
      '<button type="button" class="cursor-interaction" data-sp-flip>⇄ Retourner</button>' +
      '<button type="button" class="primary cursor-interaction" data-sp-open="' +
      esc(sel.r.id) +
      '">Ouvrir ' +
      esc(sel.r.name || 'la pièce') +
      ' ›</button>'
    : sitePlan.selMark !== null
      ? '<button type="button" class="cursor-interaction" data-sp-unmark>Retirer ce repère</button>'
      : '<p class="sp-hint">' +
        (sitePlan.arm
          ? 'Touchez le plan à l’endroit du ' +
            (sitePlan.arm === 'feu' ? 'départ du feu.' : 'départ des eaux.')
          : 'Faites glisser les pièces au doigt. Deux doigts : zoom. Touchez une pièce pour la tourner ou l’ouvrir.') +
        '</p>';
  sitePlanDialog.innerHTML =
    '<div class="sp-head"><button type="button" class="cursor-interaction" data-sp-close aria-label="Fermer le plan d’ensemble">‹ Retour</button><div class="sp-title"><b>Plan d’ensemble</b><small>' +
    esc(placeLabel(b.floors, f, 'Niveau')) +
    ' · ' +
    items.length +
    ' pièce' +
    (items.length > 1 ? 's' : '') +
    '</small></div><button type="button" class="cursor-interaction" data-sp-fit title="Voir tout le plan">⤢ Tout voir</button></div>' +
    floors +
    '<div class="sp-bar"><div class="sp-seg" role="group" aria-label="Couleurs">' +
    [
      ['smoke', 'Enfumage'],
      ['progress', 'Avancement'],
    ]
      .map(
        ([k, l]) =>
          '<button type="button" class="cursor-interaction' +
          (sitePlan.mode === k ? ' on' : '') +
          '" data-sp-mode="' +
          k +
          '" aria-pressed="' +
          (sitePlan.mode === k) +
          '">' +
          l +
          '</button>',
      )
      .join('') +
    '</div>' +
    Object.entries(SP_MARK)
      .map(
        ([k, v]) =>
          '<button type="button" class="sp-arm cursor-interaction' +
          (sitePlan.arm === k ? ' on' : '') +
          '" data-sp-arm="' +
          k +
          '" aria-pressed="' +
          (sitePlan.arm === k) +
          '">' +
          v.icon +
          ' ' +
          esc(v.label) +
          '</button>',
      )
      .join('') +
    '</div><div class="sp-canvas' +
    (sitePlan.arm ? ' is-arm' : '') +
    '"><svg class="sp-svg" viewBox="' +
    [vb.x, vb.y, vb.w, vb.h].map(spNum).join(' ') +
    '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Plan d’ensemble de l’étage"><defs><pattern id="sp-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M 1 0 L 0 0 0 1" fill="none" class="sp-gridline" stroke-width="1" vector-effect="non-scaling-stroke"/></pattern></defs><rect class="sp-bg" x="' +
    spNum(vb.x - vb.w * 4) +
    '" y="' +
    spNum(vb.y - vb.h * 4) +
    '" width="' +
    spNum(vb.w * 9) +
    '" height="' +
    spNum(vb.h * 9) +
    '" fill="url(#sp-grid)"/>' +
    svg +
    '</svg></div><div class="sp-legend">' +
    legend +
    ((f.marks || []).length
      ? [...new Set(f.marks.map((m) => m.kind))]
          .map((k) => '<span>' + SP_MARK[k].icon + ' ' + esc(SP_MARK[k].label) + '</span>')
          .join('')
      : '') +
    '</div><div class="sp-actions">' +
    actions +
    '</div>';
}
function spSvg() {
  return sitePlanDialog.querySelector('.sp-svg');
}
function spPoint(e, matrix) {
  const svg = spSvg(),
    m = matrix || svg.getScreenCTM().inverse(),
    pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
  return { x: pt.x, y: pt.y };
}
function spSetViewBox() {
  const vb = sitePlan.vb;
  spSvg()?.setAttribute('viewBox', [vb.x, vb.y, vb.w, vb.h].map(spNum).join(' '));
}
function spZoom(factor, at) {
  const vb = sitePlan.vb,
    w = Math.min(200, Math.max(2, vb.w * factor)),
    k = w / vb.w;
  sitePlan.vb = { x: at.x - (at.x - vb.x) * k, y: at.y - (at.y - vb.y) * k, w, h: vb.h * k };
  spSetViewBox();
}
// Enregistre la place d'une pièce. Premier déplacement sur l'étage : les autres pièces gardent
// la place où elles étaient rangées (elles ne sautent pas ailleurs).
function spPlace(f, rid, place) {
  mutate(
    () => {
      for (const it of C.planLayout(f))
        if (!it.r.plan) it.r.plan = { x: spRound(it.x), y: spRound(it.y), rot: 0, flip: false };
      const r = f.rooms.find((x) => x.id === rid);
      if (r) r.plan = { ...r.plan, ...place };
    },
    () => {
      render();
      renderSitePlan();
    },
  );
}
// Aimant : bords alignés ou collés aux pièces voisines (moins de 12 px à l'écran).
function spMagnet(items, it, x, y, tol) {
  let bx = null,
    by = null;
  for (const o of items) {
    if (o.r.id === it.r.id) continue;
    for (const c of [o.x - it.w, o.x + o.w, o.x, o.x + o.w - it.w])
      if (Math.abs(c - x) < tol && (bx === null || Math.abs(c - x) < Math.abs(bx - x))) bx = c;
    for (const c of [o.y - it.h, o.y + o.h, o.y, o.y + o.h - it.h])
      if (Math.abs(c - y) < tol && (by === null || Math.abs(c - y) < Math.abs(by - y))) by = c;
  }
  return { x: bx ?? x, y: by ?? y };
}
let spGesture = null;
const spPointers = new Map();
function spDown(e) {
  if (!sitePlan || e.button > 0) return;
  const svg = spSvg();
  if (!svg || !svg.contains(e.target)) return;
  e.preventDefault();
  svg.setPointerCapture?.(e.pointerId);
  spPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const f = spFloor();
  if (spPointers.size === 2) {
    const [a, b] = [...spPointers.values()];
    spGesture = {
      kind: 'pinch',
      dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      vb: { ...sitePlan.vb },
      mid: spPoint({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }),
    };
    return;
  }
  const matrix = svg.getScreenCTM().inverse(),
    pt = spPoint(e, matrix),
    roomEl = e.target.closest('[data-sp-room]'),
    markEl = e.target.closest('[data-sp-mark]');
  if (sitePlan.arm) {
    const kind = sitePlan.arm;
    sitePlan.arm = null;
    if ((f.marks || []).length >= C.MAX_PLAN_MARKS) {
      message('Pas plus de ' + C.MAX_PLAN_MARKS + ' repères par étage.', true);
      renderSitePlan();
      return;
    }
    mutate(
      () => {
        if (!f.marks) f.marks = [];
        f.marks.push({ x: spRound(pt.x), y: spRound(pt.y), kind });
        sitePlan.selMark = f.marks.length - 1;
        sitePlan.sel = null;
      },
      () => {
        render();
        renderSitePlan();
      },
    );
    spGesture = null;
    return;
  }
  if (markEl) {
    const i = Number(markEl.dataset.spMark);
    spGesture = {
      kind: 'mark',
      i,
      el: markEl,
      matrix,
      start: pt,
      orig: { ...f.marks[i] },
      moved: false,
    };
    return;
  }
  if (roomEl) {
    const items = C.planLayout(f),
      it = items.find((x) => x.r.id === roomEl.dataset.spRoom);
    if (!it) return;
    spGesture = {
      kind: 'room',
      it,
      items,
      el: roomEl,
      matrix,
      start: pt,
      pos: { x: it.x, y: it.y },
      moved: false,
    };
    return;
  }
  spGesture = { kind: 'pan', cx: e.clientX, cy: e.clientY, vb: { ...sitePlan.vb }, moved: false };
}
function spMove(e) {
  if (!spGesture || !spPointers.has(e.pointerId)) return;
  spPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const g = spGesture,
    svg = spSvg();
  if (g.kind === 'pinch') {
    if (spPointers.size < 2) return;
    const [a, b] = [...spPointers.values()],
      d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    sitePlan.vb = { ...g.vb };
    spZoom(g.dist / d, g.mid);
    return;
  }
  if (g.kind === 'pan') {
    const dx = e.clientX - g.cx,
      dy = e.clientY - g.cy;
    if (Math.hypot(dx, dy) > 4) g.moved = true;
    const ratio = Math.max(g.vb.w / (svg.clientWidth || 1), g.vb.h / (svg.clientHeight || 1));
    sitePlan.vb = { ...g.vb, x: g.vb.x - dx * ratio, y: g.vb.y - dy * ratio };
    spSetViewBox();
    return;
  }
  const pt = spPoint(e, g.matrix),
    dx = pt.x - g.start.x,
    dy = pt.y - g.start.y;
  const px = Math.max(
    sitePlan.vb.w / (svg.clientWidth || 1),
    sitePlan.vb.h / (svg.clientHeight || 1),
  );
  if (Math.hypot(dx, dy) / px > 6) g.moved = true;
  if (!g.moved) return;
  if (g.kind === 'mark') {
    g.to = { x: spRound(g.orig.x + dx), y: spRound(g.orig.y + dy) };
    g.el.setAttribute('transform', 'translate(' + spNum(g.to.x) + ' ' + spNum(g.to.y) + ')');
    return;
  }
  const m = spMagnet(g.items, g.it, spRound(g.pos.x + dx), spRound(g.pos.y + dy), px * 14);
  g.to = m;
  g.el.setAttribute('transform', 'translate(' + spNum(m.x) + ' ' + spNum(m.y) + ')');
}
function spUp(e) {
  spPointers.delete(e.pointerId);
  const g = spGesture;
  if (!g) return;
  if (g.kind === 'pinch') {
    if (!spPointers.size) spGesture = null;
    return;
  }
  spGesture = null;
  const f = spFloor();
  if (g.kind === 'pan') {
    if (!g.moved && (sitePlan.sel || sitePlan.selMark !== null)) {
      sitePlan.sel = null;
      sitePlan.selMark = null;
      renderSitePlan();
    }
    return;
  }
  if (g.kind === 'mark') {
    sitePlan.sel = null;
    sitePlan.selMark = g.i;
    if (g.moved && g.to)
      mutate(
        () => Object.assign(f.marks[g.i], g.to),
        () => {
          render();
          renderSitePlan();
        },
      );
    else renderSitePlan();
    return;
  }
  sitePlan.selMark = null;
  sitePlan.sel = g.it.r.id;
  if (g.moved && g.to)
    spPlace(f, g.it.r.id, { x: g.to.x, y: g.to.y, rot: g.it.rot, flip: g.it.flip });
  else renderSitePlan();
}
// Tourner / retourner autour du centre de la pièce.
function spTurn(turn, flip) {
  const f = spFloor(),
    it = C.planLayout(f).find((x) => x.r.id === sitePlan.sel);
  if (!it) return;
  const rot = (it.rot + turn) & 3,
    fl = flip ? !it.flip : it.flip,
    t = C.turnedFootprint(it.fp, rot, fl);
  spPlace(f, it.r.id, {
    x: spRound(it.x + it.w / 2 - t.w / 2),
    y: spRound(it.y + it.h / 2 - t.h / 2),
    rot,
    flip: fl,
  });
}
function spClick(e) {
  const t = e.target.closest('button');
  if (!t || !sitePlan) return;
  const d = t.dataset,
    f = spFloor();
  if (d.spClose !== undefined) {
    sitePlanDialog.close();
    return;
  }
  if (d.spFit !== undefined) {
    spFit(f);
    renderSitePlan();
    return;
  }
  if (d.spFloor) {
    sitePlan = { ...sitePlan, fid: d.spFloor, sel: null, selMark: null, arm: null };
    spFit(spFloor());
    renderSitePlan();
    return;
  }
  if (d.spMode) {
    sitePlan.mode = d.spMode;
    renderSitePlan();
    return;
  }
  if (d.spArm) {
    sitePlan.arm = sitePlan.arm === d.spArm ? null : d.spArm;
    sitePlan.sel = null;
    sitePlan.selMark = null;
    renderSitePlan();
    return;
  }
  if (d.spRotate !== undefined) return spTurn(1, false);
  if (d.spFlip !== undefined) return spTurn(0, true);
  if (d.spUnmark !== undefined) {
    const i = sitePlan.selMark;
    sitePlan.selMark = null;
    mutate(
      () => {
        f.marks.splice(i, 1);
        if (!f.marks.length) delete f.marks;
      },
      () => {
        render();
        renderSitePlan();
      },
    );
    return;
  }
  if (d.spOpen) {
    const { b } = ctx();
    sitePlanDialog.close();
    navigate(b.id, f.id, d.spOpen);
  }
}
function setupSitePlan() {
  sitePlanDialog.id = 'mw-site-plan';
  sitePlanDialog.className = 'site-plan-dialog';
  sitePlanDialog.setAttribute('aria-label', 'Plan d’ensemble');
  root.append(sitePlanDialog);
  sitePlanDialog.addEventListener('click', spClick);
  sitePlanDialog.addEventListener('pointerdown', spDown);
  sitePlanDialog.addEventListener('pointermove', spMove);
  sitePlanDialog.addEventListener('pointerup', spUp);
  sitePlanDialog.addEventListener('pointercancel', spUp);
  sitePlanDialog.addEventListener(
    'wheel',
    (e) => {
      if (!sitePlan || !spSvg()?.contains(e.target)) return;
      e.preventDefault();
      spZoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, spPoint(e));
    },
    { passive: false },
  );
  sitePlanDialog.addEventListener('close', () => {
    sitePlan = null;
    spGesture = null;
    spPointers.clear();
  });
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-site-plan]')) openSitePlan();
  });
}
