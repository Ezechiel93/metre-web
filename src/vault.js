/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
/* Coffre de Métré (0.24.0) : verrou par code et chiffrement des données sur l'appareil.
 *
 * Principe (le même sur le PC et sur la tablette) :
 *   - Une clé de données aléatoire (AES-256-GCM) chiffre les relevés, les copies
 *     horodatées et les photos. Elle n'est jamais écrite en clair.
 *   - Elle est enveloppée deux fois : par le code à 6 chiffres (PBKDF2-SHA256, 600 000 tours)
 *     et par la clé de secours (20 caractères, 100 bits, HKDF-SHA256).
 *   - La clé de secours donne aussi la clé des sauvegardes (.metre). Le même utilisateur a la
 *     même clé de secours sur tous ses appareils : une sauvegarde faite sur la tablette
 *     s'ouvre sur le PC sans rien demander.
 * Code ET clé de secours perdus = données illisibles, par construction.
 *
 * Écrit pour WebCrypto (navigateur, Electron, Node ≥ 20). Aucune dépendance.
 */
const MetreVault = (() => {
  const FORMAT = 'metre-coffre-1';
  const PIN_ITERATIONS = 600000;
  const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // base32 de Crockford
  const TEXT_MARK = 'metre-chiffre';
  const BYTES_MAGIC = [0x4d, 0x54, 0x52, 0x43]; // « MTRC » : photo ou fichier chiffré
  const BACKUP_MAGIC = [0x4d, 0x54, 0x52, 0x5a]; // « MTRZ » : sauvegarde .metre
  const enc = new TextEncoder(),
    dec = new TextDecoder();
  const subtle = () => {
    const s = globalThis.crypto?.subtle;
    if (!s) throw Error('Chiffrement indisponible sur cet appareil.');
    return s;
  };
  const random = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
  const b64 = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000)
      s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const unb64 = (text) => {
    const s = atob(text),
      out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  };
  const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

  // ── Code et clé de secours ────────────────────────────────────────────────────────────
  const validPin = (pin) => typeof pin === 'string' && /^\d{6}$/.test(pin);
  function newRecoveryKey() {
    const bytes = random(20);
    let s = '';
    for (const b of bytes) s += ALPHABET[b & 31];
    return formatRecoveryKey(s);
  }
  const formatRecoveryKey = (s) => s.match(/.{5}/g).join('-');
  // Tolère minuscules, espaces, tirets, et les confusions O/0, I/L/1 (Crockford).
  function normalizeRecoveryKey(input) {
    if (typeof input !== 'string') return null;
    const s = input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    if (s.length !== 20 || [...s].some((c) => !ALPHABET.includes(c))) return null;
    return formatRecoveryKey(s);
  }
  async function hkdf(secret, info, length = 32) {
    const base = await subtle().importKey('raw', secret, 'HKDF', false, ['deriveBits']);
    const bits = await subtle().deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('metre'), info: enc.encode(info) },
      base,
      length * 8,
    );
    return new Uint8Array(bits);
  }
  async function recoverySecrets(recoveryKey) {
    const key = normalizeRecoveryKey(recoveryKey);
    if (!key) throw Error('Clé de secours incomplète.');
    const raw = enc.encode(key);
    return {
      wrap: await hkdf(raw, 'metre-coffre-secours-1'),
      backup: await hkdf(raw, 'metre-sauvegarde-1'),
      id: hex(await hkdf(raw, 'metre-identifiant-1', 6)),
    };
  }
  async function pinKey(pin, salt, iterations) {
    if (!validPin(pin)) throw Error('Le code doit avoir 6 chiffres.');
    const base = await subtle().importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await subtle().deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      base,
      256,
    );
    return new Uint8Array(bits);
  }

  // ── AES-256-GCM sur des octets ────────────────────────────────────────────────────────
  async function aes(rawKey, usage) {
    return subtle().importKey('raw', rawKey, 'AES-GCM', false, [usage]);
  }
  async function seal(rawKey, bytes, purpose) {
    const iv = random(12);
    const ct = await subtle().encrypt(
      { name: 'AES-GCM', iv, additionalData: enc.encode(purpose) },
      await aes(rawKey, 'encrypt'),
      bytes,
    );
    return { iv, ct: new Uint8Array(ct) };
  }
  async function unseal(rawKey, iv, ct, purpose) {
    const out = await subtle().decrypt(
      { name: 'AES-GCM', iv, additionalData: enc.encode(purpose) },
      await aes(rawKey, 'decrypt'),
      ct,
    );
    return new Uint8Array(out);
  }
  const wrapOf = async (kek, secret, purpose) => {
    const { iv, ct } = await seal(kek, secret, purpose);
    return { iv: b64(iv), ct: b64(ct) };
  };
  const unwrapOf = (kek, w, purpose) => unseal(kek, unb64(w.iv), unb64(w.ct), purpose);

  // ── Coffre : création, ouverture, changement de code ──────────────────────────────────
  // record = ce qui est écrit sur l'appareil (aucun secret en clair).
  async function create(pin, recoveryKey, iterations = PIN_ITERATIONS) {
    const dek = random(32),
      pinSalt = random(16),
      rec = await recoverySecrets(recoveryKey);
    const record = {
      format: FORMAT,
      createdAt: new Date().toISOString(),
      keyId: rec.id,
      pin: {
        salt: b64(pinSalt),
        iterations,
        wrap: await wrapOf(await pinKey(pin, pinSalt, iterations), dek, 'coffre-code'),
      },
      recovery: {
        wrap: await wrapOf(rec.wrap, dek, 'coffre-secours'),
        // Copie de la clé de secours, lisible seulement une fois Métré déverrouillé
        // (« Afficher ma clé de secours ») : elle n'ouvre rien de plus que le code.
        copy: await wrapOf(dek, enc.encode(normalizeRecoveryKey(recoveryKey)), 'coffre-cle'),
      },
      backup: await wrapOf(dek, rec.backup, 'coffre-sauvegarde'),
    };
    return { record, keys: { data: dek, backup: rec.backup, keyId: rec.id } };
  }
  function checkRecord(record) {
    if (
      !record ||
      record.format !== FORMAT ||
      !(record.pin?.wrap || record.pin?.os) || // os : enveloppe liée au PC (desktop/vault-host.cjs)
      !record.recovery?.wrap ||
      !record.recovery?.copy ||
      !record.backup ||
      !Number.isInteger(record.pin.iterations) ||
      record.pin.iterations < 100000
    )
      throw Error('Coffre illisible.');
  }
  async function keysFrom(record, dek) {
    const backup = await unwrapOf(dek, record.backup, 'coffre-sauvegarde');
    return { data: dek, backup, keyId: record.keyId };
  }
  async function unlockWithPin(record, pin) {
    checkRecord(record);
    const kek = await pinKey(pin, unb64(record.pin.salt), record.pin.iterations);
    let dek;
    try {
      dek = await unwrapOf(kek, record.pin.wrap, 'coffre-code');
    } catch {
      throw Object.assign(Error('Code incorrect.'), { wrongSecret: true });
    }
    return keysFrom(record, dek);
  }
  async function unlockWithRecovery(record, recoveryKey) {
    checkRecord(record);
    const rec = await recoverySecrets(recoveryKey);
    let dek;
    try {
      dek = await unwrapOf(rec.wrap, record.recovery.wrap, 'coffre-secours');
    } catch {
      throw Object.assign(Error('Clé de secours incorrecte.'), { wrongSecret: true });
    }
    return keysFrom(record, dek);
  }
  async function changePin(record, keys, pin, iterations = PIN_ITERATIONS) {
    checkRecord(record);
    const salt = random(16);
    return {
      ...record,
      pin: {
        salt: b64(salt),
        iterations,
        wrap: await wrapOf(await pinKey(pin, salt, iterations), keys.data, 'coffre-code'),
      },
    };
  }
  async function recoveryKeyOf(record, keys) {
    checkRecord(record);
    return dec.decode(await unwrapOf(keys.data, record.recovery.copy, 'coffre-cle'));
  }
  // Clé de secours seule (sans coffre) : pour ouvrir une sauvegarde d'un autre appareil.
  async function backupKeysFromRecovery(recoveryKey) {
    const rec = await recoverySecrets(recoveryKey);
    return { backup: rec.backup, keyId: rec.id };
  }

  // ── Texte chiffré (relevés, copies horodatées) ─────────────────────────────────────────
  // Une chaîne JSON reconnaissable : '{"metre-chiffre":1,"iv":"…","ct":"…"}'.
  const isSealedText = (raw) =>
    typeof raw === 'string' && raw.startsWith('{"' + TEXT_MARK + '":1,');
  async function sealText(keys, text) {
    const { iv, ct } = await seal(keys.data, enc.encode(text), 'releves');
    return JSON.stringify({ [TEXT_MARK]: 1, iv: b64(iv), ct: b64(ct) });
  }
  async function openText(keys, raw) {
    if (!isSealedText(raw)) return raw; // ancienne copie en clair : lue telle quelle
    const v = JSON.parse(raw);
    return dec.decode(await unseal(keys.data, unb64(v.iv), unb64(v.ct), 'releves'));
  }

  // ── Octets chiffrés (photos) : MTRC 01 | iv(12) | chiffré+tag ───────────────────────────
  const startsWith = (bytes, magic) =>
    bytes instanceof Uint8Array &&
    bytes.length > magic.length + 1 &&
    magic.every((b, i) => bytes[i] === b);
  const isSealedBytes = (bytes) => startsWith(bytes, BYTES_MAGIC) && bytes[4] === 1;
  async function sealBytes(keys, bytes) {
    const { iv, ct } = await seal(keys.data, bytes, 'photo');
    const out = new Uint8Array(5 + 12 + ct.length);
    out.set(BYTES_MAGIC);
    out[4] = 1;
    out.set(iv, 5);
    out.set(ct, 17);
    return out;
  }
  async function openBytes(keys, bytes) {
    if (!isSealedBytes(bytes)) return bytes;
    return unseal(keys.data, bytes.subarray(5, 17), bytes.subarray(17), 'photo');
  }

  // ── Sauvegarde .metre : MTRZ 01 | identifiant clé (6) | iv(12) | ZIP chiffré+tag ──────
  const isBackup = (bytes) => startsWith(bytes, BACKUP_MAGIC) && bytes[4] === 1;
  const backupKeyId = (bytes) => (isBackup(bytes) ? hex(bytes.subarray(5, 11)) : null);
  async function sealBackup(keys, zipBytes) {
    const { iv, ct } = await seal(keys.backup, zipBytes, 'sauvegarde');
    const id = keys.keyId.match(/../g).map((h) => parseInt(h, 16));
    const out = new Uint8Array(5 + 6 + 12 + ct.length);
    out.set(BACKUP_MAGIC);
    out[4] = 1;
    out.set(id, 5);
    out.set(iv, 11);
    out.set(ct, 23);
    return out;
  }
  async function openBackup(keys, bytes) {
    if (!isBackup(bytes)) throw Error('Ce fichier n’est pas une sauvegarde Métré chiffrée.');
    try {
      return await unseal(keys.backup, bytes.subarray(11, 23), bytes.subarray(23), 'sauvegarde');
    } catch {
      throw Object.assign(Error('Cette sauvegarde a été faite avec une autre clé de secours.'), {
        wrongSecret: true,
      });
    }
  }

  return {
    FORMAT,
    PIN_ITERATIONS,
    validPin,
    newRecoveryKey,
    normalizeRecoveryKey,
    create,
    unlockWithPin,
    unlockWithRecovery,
    changePin,
    recoveryKeyOf,
    backupKeysFromRecovery,
    isSealedText,
    sealText,
    openText,
    isSealedBytes,
    sealBytes,
    openBytes,
    isBackup,
    backupKeyId,
    sealBackup,
    openBackup,
  };
})();
if (typeof module !== 'undefined') module.exports = MetreVault;
