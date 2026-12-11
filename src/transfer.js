/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
/* Transfert d'un relevé entre appareils (0.16.0) : tablette → PC sans rien perdre.
 *
 * Un « dossier Métré » est un fichier ZIP qui contient :
 *   - metre-dossier.json : { format: 'metre-dossier-1', exportedAt, version, project }
 *   - photos/<fichier>.jpg : les photos du relevé, telles qu'enregistrées sur l'appareil.
 * Le relevé garde son format schema 2 : rien ne change pour les exports CSV ni pour Odoo.
 *
 * Lecture défensive : le fichier peut venir de n'importe où (messagerie, clé USB).
 * Seuls les noms attendus sont lus, les tailles sont bornées et chaque fichier est vérifié
 * par son CRC. Les photos doivent être de vrais JPEG au nom attendu.
 */
const MetreTransfer = (() => {
  const FORMAT = 'metre-dossier-1';
  const MANIFEST = 'metre-dossier.json';
  const PHOTO_ENTRY = /^photos\/(ph-[a-z0-9-]{6,60}\.jpg)$/;
  const MAX_ENTRIES = 1000;
  const MAX_PHOTO = 25 * 1024 * 1024;
  const MAX_MANIFEST = 10 * 1024 * 1024;
  const MAX_TOTAL = 1024 * 1024 * 1024;

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  // ZIP sans compression (les JPEG sont déjà compressés) : lisible par Windows tel quel.
  function zip(entries, date = new Date()) {
    const enc = new TextEncoder(),
      parts = [],
      central = [];
    let offset = 0;
    const d = date,
      dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
      dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const { name, data } of entries) {
      const n = enc.encode(name),
        crc = crc32(data),
        local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true);
      local.setUint16(10, dosTime, true);
      local.setUint16(12, dosDate, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, data.length, true);
      local.setUint32(22, data.length, true);
      local.setUint16(26, n.length, true);
      parts.push(new Uint8Array(local.buffer), n, data);
      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true);
      cd.setUint16(4, 20, true);
      cd.setUint16(6, 20, true);
      cd.setUint16(8, 0x0800, true);
      cd.setUint16(12, dosTime, true);
      cd.setUint16(14, dosDate, true);
      cd.setUint32(16, crc, true);
      cd.setUint32(20, data.length, true);
      cd.setUint32(24, data.length, true);
      cd.setUint16(28, n.length, true);
      cd.setUint32(42, offset, true);
      central.push(new Uint8Array(cd.buffer), n);
      offset += 30 + n.length + data.length;
    }
    const size = central.reduce((a, b) => a + b.length, 0),
      end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, size, true);
    end.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)],
      out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let at = 0;
    for (const b of all) {
      out.set(b, at);
      at += b.length;
    }
    return out;
  }

  async function inflateRaw(data) {
    if (typeof DecompressionStream !== 'function') throw Error('ZIP compressé non pris en charge.');
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  // Lit seulement les entrées dont le nom passe `wanted` ; les autres sont ignorées.
  async function unzip(bytes, wanted = () => true) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    const bad = () => Error('Fichier ZIP illisible ou abîmé.');
    if (bytes.length < 22 || bytes.length > MAX_TOTAL) throw bad();
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--)
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    if (eocd < 0) throw bad();
    const count = view.getUint16(eocd + 10, true),
      cdSize = view.getUint32(eocd + 12, true),
      cdOffset = view.getUint32(eocd + 16, true);
    if (count > MAX_ENTRIES) throw Error('Fichier ZIP trop volumineux.');
    if (cdOffset + cdSize > eocd) throw bad();
    const dec = new TextDecoder('utf-8', { fatal: true }),
      out = new Map();
    let at = cdOffset;
    for (let i = 0; i < count; i++) {
      if (at + 46 > eocd || view.getUint32(at, true) !== 0x02014b50) throw bad();
      const flags = view.getUint16(at + 8, true),
        method = view.getUint16(at + 10, true),
        crc = view.getUint32(at + 16, true),
        packed = view.getUint32(at + 20, true),
        size = view.getUint32(at + 24, true),
        nameLen = view.getUint16(at + 28, true),
        extraLen = view.getUint16(at + 30, true),
        commentLen = view.getUint16(at + 32, true),
        local = view.getUint32(at + 42, true);
      if (at + 46 + nameLen > eocd) throw bad();
      let name;
      try {
        name = dec.decode(bytes.subarray(at + 46, at + 46 + nameLen));
      } catch {
        throw bad();
      }
      at += 46 + nameLen + extraLen + commentLen;
      if (!wanted(name)) continue;
      if (out.has(name)) throw bad();
      if (flags & 1) throw Error('ZIP protégé par mot de passe : non pris en charge.');
      if (method !== 0 && method !== 8) throw Error('ZIP compressé non pris en charge.');
      const limit = name === MANIFEST ? MAX_MANIFEST : MAX_PHOTO;
      if (size > limit || packed > limit) throw Error('Fichier trop volumineux dans le ZIP.');
      if (local + 30 > cdOffset || view.getUint32(local, true) !== 0x04034b50) throw bad();
      const start =
        local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      if (start + packed > cdOffset) throw bad();
      const raw = bytes.subarray(start, start + packed),
        data = method === 0 ? raw.slice() : await inflateRaw(raw);
      if (data.length !== size || crc32(data) !== crc) throw bad();
      out.set(name, data);
    }
    return out;
  }

  const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  // 0.25.0 : métadonnées retirées des photos reprises (position GPS, appareil, date EXIF…).
  // Les segments APP1 à APP13 et APP15 (EXIF, XMP, IPTC…) et les commentaires sont enlevés ;
  // APP0 (JFIF), le profil couleur ICC et APP14 (Adobe) sont gardés, l'image elle-même n'est pas touchée.
  // Les photos prises dans Métré n'en ont déjà pas (réduites et réencodées avant d'être gardées).
  function stripJpegMeta(b) {
    if (!isJpeg(b)) return b;
    const keep = [b.subarray(0, 2)];
    let i = 2;
    while (i + 4 <= b.length) {
      if (b[i] !== 0xff) return b; // structure inattendue : photo laissée telle quelle
      const marker = b[i + 1];
      if (marker === 0xda) break; // début de l'image : la suite est recopiée sans changement
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        keep.push(b.subarray(i, i + 2));
        i += 2;
        continue;
      }
      const len = (b[i + 2] << 8) | b[i + 3];
      if (len < 2 || i + 2 + len > b.length) return b;
      // APP2 « ICC_PROFILE » (couleurs) gardé ; tout autre APP2 (MPF, aperçus) retiré.
      const icc =
        marker === 0xe2 && String.fromCharCode(...b.subarray(i + 4, i + 15)) === 'ICC_PROFILE';
      const meta =
        ((marker >= 0xe1 && marker <= 0xed) || marker === 0xef || marker === 0xfe) && !icc;
      if (!meta) keep.push(b.subarray(i, i + 2 + len));
      i += 2 + len;
    }
    if (i >= b.length) return b;
    keep.push(b.subarray(i));
    const out = new Uint8Array(keep.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of keep) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }
  const photoFiles = (project) => {
    const files = new Set();
    for (const b of project.buildings || [])
      for (const f of b.floors || [])
        for (const r of f.rooms || []) for (const ph of r.photos || []) files.add(ph.file);
    return [...files];
  };

  // readPhoto(nom) → Uint8Array | null. Renvoie le ZIP et le nombre de photos absentes.
  async function exportDossier(project, readPhoto, version, date = new Date()) {
    const entries = [],
      enc = new TextEncoder();
    let missing = 0;
    entries.push({
      name: MANIFEST,
      data: enc.encode(
        JSON.stringify(
          { format: FORMAT, exportedAt: date.toISOString(), version, project },
          null,
          2,
        ),
      ),
    });
    for (const file of photoFiles(project)) {
      let data = null;
      try {
        data = await readPhoto(file);
      } catch {}
      if (data && data.length) entries.push({ name: 'photos/' + file, data });
      else missing++;
    }
    return { bytes: zip(entries, date), photos: entries.length - 1, missing };
  }

  // Renvoie { project (brut, à valider par parseDraft), exportedAt, photos: Map nom → octets }.
  async function readDossier(bytes) {
    const files = await unzip(bytes, (n) => n === MANIFEST || PHOTO_ENTRY.test(n));
    const manifest = files.get(MANIFEST);
    if (!manifest)
      throw Error(
        'Ce ZIP n’est pas une sauvegarde Métré (c’est peut-être l’export « Photos » du Bureau).',
      );
    let data;
    try {
      data = JSON.parse(new TextDecoder().decode(manifest));
    } catch {
      throw Error('Sauvegarde Métré illisible.');
    }
    if (!data || data.format !== FORMAT || !data.project || typeof data.project !== 'object')
      throw Error('Sauvegarde Métré d’une version inconnue : mettez Métré à jour.');
    const photos = new Map();
    for (const [name, b] of files) {
      const m = PHOTO_ENTRY.exec(name);
      if (m && isJpeg(b)) photos.set(m[1], stripJpegMeta(b));
    }
    return {
      project: data.project,
      exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : '',
      photos,
    };
  }

  const isZip = (bytes) =>
    bytes.length > 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04;

  return {
    FORMAT,
    MANIFEST,
    zip,
    unzip,
    crc32,
    exportDossier,
    readDossier,
    photoFiles,
    isZip,
    stripJpegMeta,
  };
})();
if (typeof module !== 'undefined') module.exports = MetreTransfer;
