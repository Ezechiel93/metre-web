/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Photos et annotations.

import { C, CLEAR_PHOTOS_NOTE, T, esc, message, q, refreshIcons, root } from './base.js';
import { ctx, editorOpen, tab, zoneWall } from './state.js';
import { mutate } from './navigation.js';
import { forgetSuspPhoto, suspPhotoTag } from './diagnostics.js';
import { pickedWall, visitPlan } from './visit.js';
import { render } from './room.js';

// ── 0.12.0 : Photos par pièce (maquette validée par AvG) ───────────────────────────────
// Les images sont des fichiers gérés par la plateforme (PC : %APPDATA%\Metre\donnees\photos,
// tablette : fichiers privés de l'application) ; la pièce ne garde que leurs références
// (fichier, repère, note). Jamais dans le JSON ni dans les sauvegardes horodatées.
export let PH; // initialisé au démarrage (setup)
export function findRoomById(rid) {
  for (const b of ctx().p?.buildings || [])
    for (const f of b.floors) for (const r of f.rooms) if (r.id === rid) return { b, f, r };
  return null;
}
function photoTags(r) {
  const m = C.measure(r),
    rows = m.error ? [] : m.rows;
  // Cage d'escalier : photo rangée dans le niveau, ou sur une surface d'un niveau.
  if (r.shape === 'stair')
    return [
      ['general', 'Vue générale'],
      ...r.stair.levels.map((lv) => ['niv_' + lv.lid, lv.name]),
      ...rows.map((s) => [s.key, s.label]),
    ];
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
export const photoTagLabel = (r, tag) => photoTags(r).find(([k]) => k === tag)?.[1] || '';
export async function shrinkImage(file, max, quality) {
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
const photoCamInput = document.createElement('input');
function pickPhotos(input) {
  input.value = '';
  input.click();
}
// Enregistre des images (fichiers choisis ou prises de vue) dans une pièce : réduites
// (1600 px), ré-encodées en JPEG donc sans métadonnées (GPS, appareil), chiffrées par la
// plateforme quand le coffre est actif. Renvoie le nombre de photos ajoutées.
async function addPhotos(rid, blobs, tag = '', refresh = render) {
  let added = 0;
  // 0.38.0 : dans une cage d'escalier, la photo va dans le niveau en cours.
  const stairHit = findRoomById(rid)?.r;
  if (stairHit?.shape === 'stair' && (!tag || tag === 'general'))
    tag = 'niv_' + stairHit.stair.current;
  for (const file of blobs) {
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
        tag,
        note: '',
        at: new Date().toISOString(),
      });
    }, refresh);
    if (ok) added++;
  }
  return added;
}
async function addPickedPhotos(input) {
  const files = [...input.files].filter((f) => /^image\//.test(f.type) || !f.type);
  const r0 = ctx().r;
  if (!files.length || !r0) return;
  const rid = r0.id;
  photoBtn.disabled = true;
  let added = 0;
  try {
    added = await addPhotos(rid, files, input === photoCamInput ? cam.tag || '' : '');
  } catch (e) {
    message('Photo non enregistrée : ' + e.message, true);
  } finally {
    photoBtn.disabled = false;
  }
  if (!added) return;
  if (PH.memory) message('Version navigateur : les photos ne sont pas conservées.', true);
  const hit = findRoomById(rid);
  openPhoto(rid, hit.r.photos.length - added, true);
}

// ── 0.28.0 (AvG) : appareil photo dans Métré, pour la tablette ─────────────────────────
// Depuis Android 14, Chrome ne propose plus la caméra pour <input type=file accept=image/*>
// (seulement la galerie). Prise de vue directe dans Métré (getUserMedia) : on enchaîne les
// photos, rangées dans la pièce avec un repère facultatif qui reste choisi. Rien ne passe par
// la galerie de la tablette (confidentialité, tablette d'entreprise). Caméra refusée ou absente :
// fenêtre de repli (appli photo de la tablette ou galerie), jamais bloquant.
// 0.81.0 (retour de visite AvG 28/12 : « j'appuie 3 ou 4 fois ») : trois causes corrigées.
// - Le doigt qui glisse un peu annulait l'appui (« click ») : la photo part dès qu'il se pose.
// - Appui pendant l'ouverture de la caméra perdu sans rien dire : il est gardé (cam.wanted).
// - Compteur et vignette attendaient l'enregistrement (1 s) : ils changent tout de suite.
const cam = {
  stream: null,
  rid: '',
  tag: '',
  queue: Promise.resolve(),
  busy: 0,
  wanted: false,
  shotAt: 0,
  preview: '',
};
const SHOT_GAP = 300; // ms : rebond du doigt sur le déclencheur
const camDialog = document.createElement('dialog');
const inAppCamera = () =>
  window.MetrePlatform?.name === 'web' && !!navigator.mediaDevices?.getUserMedia;
function stopCamera() {
  for (const t of cam.stream?.getTracks() || []) t.stop();
  cam.stream = null;
  camDialog.classList.remove('is-ready');
  const v = camDialog.querySelector('video');
  if (v) v.srcObject = null;
}
async function startCamera() {
  stopCamera();
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: 2560 },
      height: { ideal: 1920 },
    },
  });
  if (!camDialog.open) {
    for (const t of stream.getTracks()) t.stop();
    return;
  }
  cam.stream = stream;
  const v = camDialog.querySelector('video');
  v.srcObject = stream;
  // Caméra reprise par une autre appli : l'image se fige, on la rouvre.
  stream.getVideoTracks()[0]?.addEventListener('ended', () => {
    if (cam.stream === stream && camDialog.open && !document.hidden)
      startCamera().catch(camFallback);
  });
  await v.play().catch(() => {});
  camReady();
}
const camCanShoot = () =>
  !!cam.stream &&
  camDialog.querySelector('video').readyState >= 2 &&
  camDialog.querySelector('video').videoWidth > 0;
// Première image reçue : le déclencheur s'allume, et l'appui fait trop tôt part maintenant.
function camReady() {
  if (!camCanShoot()) return;
  camDialog.classList.add('is-ready');
  if (!cam.wanted) return;
  cam.wanted = false;
  camDialog.classList.remove('is-waiting');
  shoot();
}
function camRoomPhotos() {
  return findRoomById(cam.rid)?.r.photos || [];
}
function renderCamera() {
  const hit = findRoomById(cam.rid);
  if (!hit) return;
  const list = hit.r.photos || [],
    last = list[list.length - 1],
    tags = photoTags(hit.r);
  camDialog.querySelector('.cam-room').textContent = hit.r.name;
  camDialog.querySelector('.cam-tags').innerHTML = tags
    .map(
      ([k, label]) =>
        '<button type="button" class="cam-chip" data-cam-tag="' +
        k +
        '" aria-pressed="' +
        (cam.tag === k) +
        '">' +
        esc(label) +
        '</button>',
    )
    .join('');
  const lab = camDialog.querySelector('.cam-label');
  lab.textContent = cam.tag ? photoTagLabel(hit.r, cam.tag) : '';
  lab.hidden = !cam.tag;
  // Photos en cours d'enregistrement comprises : le compteur suit l'appui, pas le disque.
  const lastBtn = camDialog.querySelector('[data-cam="last"]'),
    src = cam.busy ? cam.preview : last && (PH.url(last.file, true) || PH.url(last.file));
  lastBtn.classList.toggle('is-empty', !src);
  lastBtn.innerHTML = src
    ? '<img alt="" src="' + esc(src) + '"><span>' + (list.length + cam.busy) + '</span>'
    : '';
}
async function openCamera() {
  const r = ctx().r;
  if (!r) return;
  cam.rid = r.id;
  cam.tag = suggestedTag();
  renderCamera();
  if (!camDialog.open) camDialog.showModal();
  try {
    await startCamera();
  } catch (e) {
    camFallback(e);
  }
}
function camFallback(e) {
  stopCamera();
  if (camDialog.open) camDialog.close();
  const denied = e && /NotAllowed|Security|Permission/.test(e.name || '');
  camSheet.querySelector('.cam-sheet-title').textContent = denied
    ? 'Caméra non autorisée'
    : 'Caméra indisponible';
  camSheet.querySelector('.cam-how').hidden = !denied;
  if (!camSheet.open) camSheet.showModal();
}
const camSheet = document.createElement('dialog');
function shoot() {
  const v = camDialog.querySelector('video');
  if (!camCanShoot()) {
    // Caméra pas encore prête : l'appui est gardé, la photo part à la première image.
    cam.wanted = true;
    camDialog.classList.add('is-waiting');
    return;
  }
  if (performance.now() - cam.shotAt < SHOT_GAP) return;
  cam.shotAt = performance.now();
  const c = document.createElement('canvas');
  c.width = v.videoWidth;
  c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  const rid = cam.rid,
    tag = cam.tag;
  navigator.vibrate?.(25);
  const fl = camDialog.querySelector('.cam-flash');
  fl.classList.remove('is-on');
  void fl.offsetWidth;
  fl.classList.add('is-on');
  const mini = document.createElement('canvas');
  mini.width = mini.height = 120;
  const side = Math.min(c.width, c.height);
  mini
    .getContext('2d')
    .drawImage(c, (c.width - side) / 2, (c.height - side) / 2, side, side, 0, 0, 120, 120);
  cam.preview = mini.toDataURL('image/jpeg', 0.7);
  cam.busy++;
  renderCamera();
  // Enregistrement à la file : on peut appuyer plusieurs fois de suite sans attendre.
  cam.queue = cam.queue
    // Caméra ouverte : la page cachée derrière n'est pas redessinée à chaque photo (elle l'est
    // à la fermeture), l'appareil photo reste réactif.
    .then(() => addPhotos(rid, [c], tag, () => camDialog.open || render()))
    .catch((err) => message('Photo non enregistrée : ' + err.message, true))
    .finally(() => {
      cam.busy--;
      c.width = c.height = 0;
      if (camDialog.open) renderCamera();
    });
}
function setupCamera() {
  camDialog.id = 'mw-camera';
  camDialog.className = 'cam-dialog';
  // 0.28.2 (retour AvG) : aperçu plein écran, commandes posées dessus comme un appareil photo.
  camDialog.innerHTML =
    '<div class="cam"><div class="cam-view"><video playsinline muted autoplay></video><div class="cam-flash"></div></div>' +
    '<div class="cam-top"><b class="cam-room"></b><span class="cam-label" hidden></span>' +
    '<button type="button" class="cam-x" data-cam="close" aria-label="Fermer">✕</button></div>' +
    '<div class="cam-bottom"><div class="cam-tags" role="group" aria-label="Repère (facultatif)"></div>' +
    '<div class="cam-bar"><button type="button" class="cam-last is-empty" data-cam="last" aria-label="Voir la dernière photo"></button>' +
    '<button type="button" class="cam-shutter" data-cam="shoot" aria-label="Prendre la photo"><i></i></button>' +
    '<button type="button" class="cam-done" data-cam="close">Terminé</button></div>' +
    '<p class="cam-safe">🔒 Reste dans Métré : pas dans la galerie, chiffrée, sans GPS · <button type="button" class="cam-alt" data-cam="gallery">Galerie</button></p></div></div>';
  root.append(camDialog);
  camSheet.id = 'mw-camera-sheet';
  camSheet.className = 'cam-sheet';
  camSheet.innerHTML =
    '<h3 class="cam-sheet-title">Caméra non autorisée</h3><p>Pas grave, deux autres façons :</p>' +
    '<button type="button" class="cam-big primary" data-cam="system">📷 Appareil photo de la tablette<small>Ouvre l’appli photo, puis revient dans Métré</small></button>' +
    '<button type="button" class="cam-big" data-cam="gallery">🖼 Choisir dans la galerie<small>Une ou plusieurs photos déjà prises</small></button>' +
    '<p class="cam-how">Pour autoriser : touchez le cadenas à gauche de l’adresse, puis « Autorisations » → « Appareil photo ».</p>' +
    '<button type="button" class="cam-cancel" data-cam="sheet-close">Annuler</button>';
  root.append(camSheet);
  camDialog.querySelector('video').addEventListener('loadeddata', camReady);
  const shutter = camDialog.querySelector('.cam-shutter');
  shutter.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    shoot();
  });
  shutter.addEventListener('contextmenu', (e) => e.preventDefault());
  camDialog.addEventListener('click', (e) => {
    const tagBtn = e.target.closest('[data-cam-tag]');
    if (tagBtn) {
      cam.tag = cam.tag === tagBtn.dataset.camTag ? '' : tagBtn.dataset.camTag;
      renderCamera();
      return;
    }
    const act = e.target.closest('[data-cam]')?.dataset.cam;
    // Le doigt a déjà déclenché (pointerdown) ; ici, clavier et lecteur d'écran (detail 0).
    if (act === 'shoot') e.detail || shoot();
    else if (act === 'close') camDialog.close();
    else if (act === 'gallery') {
      camDialog.close();
      pickPhotos(photoInput);
    } else if (act === 'last') {
      const rid = cam.rid;
      cam.queue.then(() => {
        camDialog.close();
        const n = camRoomPhotos().length;
        if (n) openPhoto(rid, n - 1);
      });
    }
  });
  camDialog.addEventListener('close', () => {
    cam.wanted = false;
    camDialog.classList.remove('is-waiting');
    stopCamera();
    render();
  });
  camSheet.addEventListener('click', (e) => {
    const act = e.target.closest('[data-cam]')?.dataset.cam;
    if (e.target === camSheet || act === 'sheet-close') return camSheet.close();
    if (act === 'system') {
      camSheet.close();
      pickPhotos(photoCamInput);
    } else if (act === 'gallery') {
      camSheet.close();
      pickPhotos(photoInput);
    }
  });
  // Tablette mise en veille ou autre appli : la caméra est rendue, puis reprise au retour.
  document.addEventListener('visibilitychange', () => {
    if (!camDialog.open) return;
    if (document.hidden) stopCamera();
    else startCamera().catch(camFallback);
  });
}
// État de la grande vue : pièce, index, et mode « vient d'être prise ».
let photoView = null;
const photoDialog = document.createElement('dialog');
const photoInput = document.createElement('input');
export const photoBtn = document.createElement('button');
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
    '<div class="photo-view' +
    (tool ? ' is-annotating' : '') +
    '"><div class="photo-frame' +
    (tool ? ' is-annotating' : '') +
    '">' +
    (dims
      ? marksSvg(
          PH.url(ph.file),
          { w: dims.w, h: dims.h, items: !tool && photoView.orig ? [] : ph.marks?.items || [] },
          'mw-photo-svg',
        )
      : '<img alt="" src="' + esc(PH.url(ph.file)) + '" data-photo-img>') +
    '</div><div class="photo-side"><div class="photo-head"><b>' +
    esc(hit.r.name) +
    '</b><span class="muted">' +
    (photoView.index + 1) +
    ' / ' +
    list.length +
    '</span><button type="button" class="photo-key-toggle cursor-interaction' +
    (ph.key ? ' is-on' : '') +
    '" data-photo="star" aria-pressed="' +
    !!ph.key +
    '">' +
    (ph.key ? '★ Photo clé' : '☆ Photo clé') +
    '</button></div><p class="muted photo-q">' +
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
    '</div>' +
    annotateHtml(ph, tool) +
    '<label class="photo-note">Note (facultatif)<input id="mw-photo-note" maxlength="4000" placeholder="Ex. BA13 cloqué derrière le radiateur" value="' +
    esc(ph.note || '') +
    '"></label><div class="photo-actions">' +
    (photoView.fresh
      ? '<button type="button" class="primary cursor-interaction" data-photo="next-shot"><i data-lucide="camera" aria-hidden="true"></i>Photo suivante</button><button type="button" class="cursor-interaction" data-photo="close">✓ OK</button>'
      : '<button type="button" class="cursor-interaction" data-photo="prev"' +
        (photoView.index ? '' : ' disabled') +
        '>←</button><button type="button" class="cursor-interaction" data-photo="next"' +
        (photoView.index < list.length - 1 ? '' : ' disabled') +
        '>→</button><button type="button" class="primary cursor-interaction" data-photo="close">✓ OK</button>') +
    '<button type="button" class="icon-action trash-action cursor-interaction' +
    (photoView.confirmDelete ? ' is-armed' : '') +
    '" data-photo="delete" aria-label="Supprimer cette photo">' +
    (photoView.confirmDelete ? 'Supprimer ?' : '<i data-lucide="trash-2" aria-hidden="true"></i>') +
    '</button></div></div></div>';
  refreshIcons();
}
// ── 0.21.0 (AvG) : annoter une photo d'un trait (cercle, flèche, texte) ────────────────
// Les annotations sont une couche en pixels de l'image d'origine, dessinée par-dessus en SVG
// (visionneuse, rapport PDF) ; le fichier photo n'est jamais modifié.
// 0.29.0 : + cadre, 5 couleurs (rouge par défaut), gomme, aperçu en direct, texte en étiquette,
// « voir l'originale » et choix de la version mise dans les PDF.
const MARK_HEX = {
  red: '#e53935',
  yellow: '#fdd835',
  blue: '#1e88e5',
  white: '#ffffff',
  black: '#212121',
};
const MARK_COLOR_LABEL = {
  red: 'Rouge',
  yellow: 'Jaune',
  blue: 'Bleu',
  white: 'Blanc',
  black: 'Noir',
};
const MARK_TOOLS = [
  ['arrow', '↗', 'Flèche'],
  ['circle', '◯', 'Cercle'],
  ['rect', '▭', 'Cadre'],
  ['text', 'T', 'Texte'],
  ['erase', '⌫', 'Gomme'],
];
let markColor = 'red';
const markSizes = (w, h) => ({
  sw: Math.max(3, Math.round(Math.max(w, h) / 220)),
  fs: Math.max(14, Math.round(Math.max(w, h) / 32)),
});
// Étiquette de texte : boîte colorée, texte blanc (noir sur jaune/blanc).
const textBox = (m, fs) => {
  const pad = Math.round(fs * 0.3);
  return {
    x: m.x1 - pad,
    y: m.y1 - Math.round(fs * 0.95),
    w: Math.round(fs * 0.58 * m.text.length) + 2 * pad,
    h: Math.round(fs * 1.3),
  };
};
function markItemSvg(m, sw, fs) {
  const col = MARK_HEX[m.c] || MARK_HEX.red,
    halo = 'rgba(0,0,0,.35)';
  // Un liseré sombre sous chaque trait : lisible même en blanc ou jaune sur un mur clair.
  const both = (shape) =>
    shape.replace('STROKE', halo).replace('SW', sw + 2) +
    shape.replace('STROKE', col).replace('SW', sw);
  if (m.t === 'circle')
    return both(
      '<circle cx="' +
        m.x1 +
        '" cy="' +
        m.y1 +
        '" r="' +
        Math.max(sw * 3, Math.hypot(m.x2 - m.x1, m.y2 - m.y1)) +
        '" fill="none" stroke="STROKE" stroke-width="SW"/>',
    );
  if (m.t === 'rect')
    return both(
      '<rect x="' +
        Math.min(m.x1, m.x2) +
        '" y="' +
        Math.min(m.y1, m.y2) +
        '" width="' +
        Math.max(sw * 2, Math.abs(m.x2 - m.x1)) +
        '" height="' +
        Math.max(sw * 2, Math.abs(m.y2 - m.y1)) +
        '" rx="' +
        sw +
        '" fill="none" stroke="STROKE" stroke-width="SW"/>',
    );
  if (m.t === 'arrow') {
    const a = Math.atan2(m.y1 - m.y2, m.x1 - m.x2),
      L = sw * 5,
      p = (d) => m.x1 - L * Math.cos(a + d) + ',' + (m.y1 - L * Math.sin(a + d));
    return (
      both(
        '<line x1="' +
          m.x2 +
          '" y1="' +
          m.y2 +
          '" x2="' +
          m.x1 +
          '" y2="' +
          m.y1 +
          '" stroke="STROKE" stroke-width="SW" stroke-linecap="round"/>',
      ) +
      '<polygon points="' +
      m.x1 +
      ',' +
      m.y1 +
      ' ' +
      p(0.45) +
      ' ' +
      p(-0.45) +
      '" fill="' +
      col +
      '" stroke="' +
      halo +
      '" stroke-width="1"/>'
    );
  }
  const box = textBox(m, fs),
    ink = m.c === 'yellow' || m.c === 'white' ? '#111' : '#fff';
  return (
    '<rect x="' +
    box.x +
    '" y="' +
    box.y +
    '" width="' +
    box.w +
    '" height="' +
    box.h +
    '" rx="' +
    Math.round(fs / 5) +
    '" fill="' +
    col +
    '" stroke="' +
    halo +
    '" stroke-width="1"/><text x="' +
    m.x1 +
    '" y="' +
    m.y1 +
    '" font-size="' +
    fs +
    '" font-weight="700" fill="' +
    ink +
    '" font-family="system-ui, sans-serif">' +
    esc(m.text) +
    '</text>'
  );
}
function marksSvg(url, marks, id = '') {
  const { w, h } = marks,
    { sw, fs } = markSizes(w, h);
  const items = marks.items.map((m) => markItemSvg(m, sw, fs)).join('');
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
    (id ? '<g class="mark-preview"></g>' : '') +
    '</svg>'
  );
}
// Image d'une photo dans les PDF, selon la version choisie (annotée par défaut).
export function photoPdfImg(ph) {
  const url = PH.url(ph.file);
  if (!url) return '<span>photo absente sur cet appareil</span>';
  const img = '<img alt="" src="' + esc(url) + '">';
  if (!ph.marks?.items.length || ph.show === 'orig') return img;
  if (ph.show === 'both') return '<div class="rp-both">' + img + marksSvg(url, ph.marks) + '</div>';
  return marksSvg(url, ph.marks);
}
// Gomme : l'annotation la plus proche du doigt (dans un rayon raisonnable).
const segDist = (p, a, b) => {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    L = dx * dx + dy * dy,
    t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
function markDist(m, p, fs) {
  const A = { x: m.x1, y: m.y1 },
    B = { x: m.x2, y: m.y2 };
  if (m.t === 'arrow') return segDist(p, A, B);
  if (m.t === 'circle')
    return Math.abs(Math.hypot(p.x - A.x, p.y - A.y) - Math.hypot(B.x - A.x, B.y - A.y));
  const r =
    m.t === 'text'
      ? textBox(m, fs)
      : {
          x: Math.min(A.x, B.x),
          y: Math.min(A.y, B.y),
          w: Math.abs(B.x - A.x),
          h: Math.abs(B.y - A.y),
        };
  if (m.t === 'text' && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return 0;
  const c = [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ];
  return Math.min(...c.map((q, i) => segDist(p, q, c[(i + 1) % 4])));
}
function nearestMark(marks, p) {
  const { fs } = markSizes(marks.w, marks.h),
    lim = Math.max(marks.w, marks.h) / 14;
  let best = -1,
    bestD = lim;
  marks.items.forEach((m, i) => {
    const d = markDist(m, p, fs);
    if (d <= bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}
function annotateHtml(ph, tool) {
  const has = !!ph.marks?.items.length,
    chip = (attr, label, pressed, extra = '') =>
      '<button type="button" class="chip cursor-interaction' +
      extra +
      '" ' +
      attr +
      (pressed === null ? '' : ' aria-pressed="' + pressed + '"') +
      '>' +
      label +
      '</button>';
  let html =
    '<div class="photo-annotate"><span class="muted">Annoter</span><div class="chips mark-tools">' +
    MARK_TOOLS.map(([k, icon, label]) =>
      k === 'erase' && !has
        ? ''
        : chip(
            'data-photo-tool="' + k + '"',
            '<b aria-hidden="true">' + icon + '</b> ' + label,
            tool === k,
          ),
    ).join('') +
    chip(
      'data-photo="undo-mark"' + (has ? '' : ' disabled'),
      '<i data-lucide="undo-2" aria-hidden="true"></i>Annuler',
      null,
    ) +
    (tool ? chip('data-photo="end-annotate"', '✓ Terminé', null, ' mark-done') : '') +
    '</div>';
  if (tool && tool !== 'erase')
    html +=
      '<div class="mark-colors" role="group" aria-label="Couleur">' +
      Object.keys(MARK_HEX)
        .map(
          (c) =>
            '<button type="button" class="mark-color cursor-interaction" data-mark-color="' +
            c +
            '" style="background:' +
            MARK_HEX[c] +
            '" aria-label="' +
            MARK_COLOR_LABEL[c] +
            '" aria-pressed="' +
            (markColor === c) +
            '"></button>',
        )
        .join('') +
      '</div>';
  if (tool === 'text')
    html +=
      '<input id="mw-photo-mark-text" maxlength="80" placeholder="Texte, puis touchez la photo" value="' +
      esc(photoView.markText || '') +
      '">';
  if (tool)
    html +=
      '<p class="muted photo-tool-help">' +
      ({
        text: 'Touchez la photo là où placer le texte.',
        circle: 'Glissez du centre vers le bord de la zone.',
        rect: 'Glissez d’un coin à l’autre.',
        arrow: 'Glissez de la pointe vers l’endroit du texte.',
        erase: 'Touchez l’annotation à enlever.',
      }[tool] || '') +
      ' La photo d’origine est conservée.</p>';
  if (has && !tool)
    html +=
      '<div class="chips">' +
      chip('data-photo="orig"', photoView.orig ? '✎ Voir annotée' : '👁 Voir l’originale', null) +
      chip(
        'data-photo="clear-marks"',
        photoView.confirmClear ? 'Tout enlever ?' : 'Enlever les annotations',
        null,
        photoView.confirmClear ? ' is-armed' : '',
      ) +
      '</div><div class="photo-pdf"><span class="muted">Dans les PDF</span><div class="chips">' +
      [
        ['', 'Annotée'],
        ['orig', 'Originale'],
        ['both', 'Les deux'],
      ]
        .map(([k, label]) => chip('data-photo-show="' + k + '"', label, (ph.show || '') === k))
        .join('') +
      '</div></div>';
  return html + '</div>';
}
let markStart = null;
const svgPoint = (svg, e) => {
  const m = svg.getScreenCTM();
  if (!m) return null;
  const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  return { x: Math.round(pt.x), y: Math.round(pt.y) };
};
// Colonne de droite : photos de la pièce.
const photoAside = document.createElement('section');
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
  (ph.key ? '<i class="photo-key" title="Photo clé (page 1 du rapport)">★</i>' : '') +
  '</button>';
// 0.54.0 (AvG) : photos clés ★ du dossier, reprises en page 1 « Synthèse » du rapport.
const keyPhotoCount = (p) =>
  p.buildings.reduce(
    (a, b) =>
      a +
      b.floors.reduce(
        (c, f) => c + f.rooms.reduce((d, r) => d + (r.photos || []).filter((x) => x.key).length, 0),
        0,
      ),
    0,
  );
// Étoile posée sur la vignette (Visite) : un toucher = photo clé, un autre = retirée.
const starBtn = (rid, ph, i) =>
  '<button type="button" class="photo-star cursor-interaction' +
  (ph.key ? ' is-on' : '') +
  '" data-photo-star="' +
  rid +
  '" data-index="' +
  i +
  '" aria-pressed="' +
  !!ph.key +
  '" aria-label="Photo clé pour la page 1 du rapport">' +
  (ph.key ? '★' : '☆') +
  '</button>';
export function renderVisitPhotos(r) {
  const list = r?.photos || [];
  photoAside.hidden = !r;
  if (!r) return;
  photoAside.innerHTML =
    '<h3>Photos de la pièce <span class="muted">' +
    (list.length || '') +
    '</span></h3>' +
    (list.length
      ? '<div class="photo-grid">' +
        list
          .map(
            (ph, i) =>
              '<div class="photo-cell">' +
              thumbHtml(r.id, ph, i, r) +
              starBtn(r.id, ph, i) +
              '</div>',
          )
          .join('') +
        '</div>' +
        (keyPhotoCount(ctx().p)
          ? '<p class="photo-key-hint">★ ' +
            list.filter((x) => x.key).length +
            ' photo(s) clé(s) dans cette pièce · ' +
            keyPhotoCount(ctx().p) +
            ' dans le dossier. Les 3 premières vont en page 1 du rapport.</p>'
          : '<p class="photo-key-hint muted">☆ Touchez l’étoile d’une photo pour la mettre en page 1 du rapport (facultatif).</p>')
      : '<p class="muted">Aucune photo. Le bouton « Photo » les ajoute ici.</p>');
}
// Bureau : bande de vignettes et nombre de photos par surface.
export function bureauPhotos(r) {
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
export const photoCount = (r, keys) =>
  (r.photos || []).filter((ph) => ph.tag && (keys || []).includes(ph.tag)).length;
// Export « dossier photos » : un ZIP par mission, un dossier par pièce,
// fichiers nommés pièce_repère_n.jpg.
export const fileSafe = (t) =>
  (t || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50) || 'x';
// Octets d'une photo enregistrée sur cet appareil, ou null si elle n'y est pas.
export async function photoBytes(file) {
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
export async function saveZipFile(name, bytes, kind) {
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
    name = fileSafe(p.name || 'dossier').slice(0, 60) + '-photos.zip';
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
          '.' +
          CLEAR_PHOTOS_NOTE
      : 'Export annulé.',
  );
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupPhotos() {
  PH =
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
  photoDialog.id = 'mw-photo-dialog';
  photoDialog.className = 'photo-dialog';
  root.append(photoDialog);
  photoInput.type = 'file';
  photoInput.accept = 'image/*';
  photoInput.hidden = true;
  photoInput.id = 'mw-photo-input';
  if (window.MetrePlatform?.name === 'android') photoInput.setAttribute('capture', 'environment');
  else photoInput.multiple = true;
  root.append(photoInput);
  // Repli si la caméra est refusée : l'appli photo de la tablette (une photo à la fois).
  photoCamInput.type = 'file';
  photoCamInput.accept = 'image/*';
  photoCamInput.hidden = true;
  photoCamInput.id = 'mw-photo-cam-input';
  photoCamInput.setAttribute('capture', 'environment');
  root.append(photoCamInput);
  setupCamera();
  photoBtn.type = 'button';
  photoBtn.id = 'mw-photo-btn';
  photoBtn.className = 'primary photo-btn cursor-interaction';
  photoBtn.innerHTML = '<i data-lucide="camera" aria-hidden="true"></i>Photo';
  q('.room-direct-actions').before(photoBtn);
  photoBtn.addEventListener('click', () => {
    // 0.28.0 : tablette (Chrome) → appareil photo intégré ; PC → choix de fichiers.
    if (inAppCamera()) return openCamera();
    pickPhotos(photoInput);
  });
  photoInput.addEventListener('change', () => addPickedPhotos(photoInput));
  photoCamInput.addEventListener('change', () => addPickedPhotos(photoCamInput));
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
      photoView.orig = false;
      photoView.confirmClear = false;
      renderPhotoDialog();
      if (photoView.tool === 'text') photoDialog.querySelector('#mw-photo-mark-text')?.focus();
      return;
    }
    const colorBtn = e.target.closest('[data-mark-color]');
    if (colorBtn) {
      if (MARK_HEX[colorBtn.dataset.markColor]) markColor = colorBtn.dataset.markColor;
      renderPhotoDialog();
      if (photoView.tool === 'text') photoDialog.querySelector('#mw-photo-mark-text')?.focus();
      return;
    }
    const showBtn = e.target.closest('[data-photo-show]');
    if (showBtn) {
      const v = showBtn.dataset.photoShow;
      mutate(() => {
        const ph = findRoomById(rid).r.photos[at];
        if (v === 'orig' || v === 'both') ph.show = v;
        else delete ph.show;
      });
      renderPhotoDialog();
      return;
    }
    if (act === 'star') {
      mutate(() => {
        const ph = findRoomById(rid).r.photos[at];
        if (ph.key) delete ph.key;
        else ph.key = true;
      });
      renderPhotoDialog();
      return;
    }
    if (act === 'end-annotate') {
      photoView.tool = '';
      renderPhotoDialog();
      return;
    }
    if (act === 'orig') {
      photoView.orig = !photoView.orig;
      renderPhotoDialog();
      return;
    }
    if (act === 'clear-marks') {
      if (!photoView.confirmClear) {
        photoView.confirmClear = true;
        renderPhotoDialog();
        return;
      }
      photoView.confirmClear = false;
      photoView.orig = false;
      if (
        mutate(() => {
          const ph = findRoomById(rid).r.photos[at];
          delete ph.marks;
          delete ph.show;
        })
      )
        message('Annotations enlevées. La photo est conservée.');
      renderPhotoDialog();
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
      photoView.confirmClear = false;
      photoView.orig = false;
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
  photoDialog.addEventListener('pointerdown', (e) => {
    const svg = e.target.closest('#mw-photo-svg');
    if (!svg || !photoView?.tool) return;
    e.preventDefault();
    if (photoView.tool === 'erase') {
      const p = svgPoint(svg, e),
        { rid, index } = photoView,
        ph = findRoomById(rid)?.r.photos[index],
        i = p && ph?.marks ? nearestMark(ph.marks, p) : -1;
      if (i < 0) return message('Touchez un trait ou un texte pour l’enlever.');
      mutate(() => {
        const cur = findRoomById(rid).r.photos[index];
        cur.marks.items.splice(i, 1);
        if (!cur.marks.items.length) {
          delete cur.marks;
          delete cur.show;
          photoView.tool = '';
        }
      });
      renderPhotoDialog();
      return;
    }
    markStart = svgPoint(svg, e);
    try {
      svg.setPointerCapture(e.pointerId);
    } catch {}
  });
  // Aperçu en direct pendant le geste (rien n'est enregistré avant de lever le doigt).
  photoDialog.addEventListener('pointermove', (e) => {
    if (!markStart || !photoView?.tool || photoView.tool === 'text') return;
    const svg = photoDialog.querySelector('#mw-photo-svg'),
      g = svg?.querySelector('.mark-preview'),
      end = svg && svgPoint(svg, e),
      dims = photoView.dims || findRoomById(photoView.rid)?.r.photos[photoView.index]?.marks;
    if (!g || !end || !dims) return;
    const { sw, fs } = markSizes(dims.w, dims.h);
    g.innerHTML = markItemSvg(
      { t: photoView.tool, x1: markStart.x, y1: markStart.y, x2: end.x, y2: end.y, c: markColor },
      sw,
      fs,
    );
  });
  photoDialog.addEventListener('pointercancel', () => {
    markStart = null;
    const g = photoDialog.querySelector('#mw-photo-svg .mark-preview');
    if (g) g.innerHTML = '';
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
        ...(markColor === 'red' ? {} : { c: markColor }),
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
    forgetSuspPhoto();
    photoView = null;
    render();
  });
  photoAside.className = 'visit-photos';
  photoAside.id = 'mw-visit-photos';
  visitPlan.append(photoAside);
  root.addEventListener('click', (e) => {
    const s = e.target.closest('[data-photo-star]');
    if (!s) return;
    e.stopPropagation();
    const at = +s.dataset.index || 0;
    mutate(() => {
      const ph = findRoomById(s.dataset.photoStar)?.r.photos[at];
      if (!ph) return;
      if (ph.key) delete ph.key;
      else ph.key = true;
    });
  });
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-photo-open]');
    if (!t) return;
    openPhoto(t.dataset.photoOpen, +t.dataset.index || 0);
  });
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-export-photos]'))
      exportPhotos().catch((err) => message(err.message, true));
  });
  window.addEventListener('metre-photos-ready', () => render());
}
