/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
/* Verrou de Métré (0.24.0, maquette validée par AvG le 11/12/2026).
 *
 * - Au lancement : si Métré est protégé, rien n'est lu ni affiché avant le bon code ; app.js
 *   n'est chargé qu'après. Sinon, la protection est proposée (« Plus tard » possible).
 * - Après 5 minutes sans toucher l'appli (ou au retour sur la tablette après 5 minutes),
 *   l'écran se verrouille par-dessus l'appli, sans rien perdre de ce qui est en cours.
 * - Code oublié : la clé de secours permet d'en choisir un nouveau.
 * Le chiffrement lui-même est fait par la plateforme (PC : processus principal ; tablette :
 * mobile/web-platform.js) avec src/vault.js.
 */
const MetreLock = (() => {
  const IDLE = 5 * 60 * 1000;
  const LATER = 'metre-coffre-plus-tard';
  const DATA_KEY = /^metre-workbench-v2(?:-backup|-recovery-\d{1,16})?$/;
  const vault = window.MetrePlatform?.vault || null;
  const state = { active: false, configured: false, appLoaded: false, locked: false };
  let overlay = null,
    lastInput = Date.now(),
    hiddenAt = 0;

  const call = (op, args) => vault.call(op, args);
  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props))
      if (k === 'class') node.className = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
    node.append(...children.flat().filter((c) => c != null && c !== false));
    return node;
  };
  const waitText = (ms) => {
    const s = Math.ceil(ms / 1000);
    return s < 60 ? s + ' s' : Math.ceil(s / 60) + ' min';
  };

  // ── Fenêtre plein écran ──────────────────────────────────────────────────────────────
  function show(content) {
    overlay?.remove();
    overlay = el(
      'div',
      { id: 'mw-lock', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Métré' },
      el('div', { class: 'lock-card' }, content),
    );
    document.body.append(overlay);
    document.documentElement.classList.add('metre-locked');
    overlay.querySelector('[data-focus]')?.focus();
  }
  function hide() {
    overlay?.remove();
    overlay = null;
    document.documentElement.classList.remove('metre-locked');
  }
  const brand = () =>
    el('div', { class: 'lock-brand' }, el('span', { class: 'logo' }, 'm²'), 'Métré');

  // Saisie d'un code à 6 chiffres : pavé tactile + clavier du PC. Envoie dès le 6e chiffre.
  function pinPad({ title, text, onPin, links = [], icon = false }) {
    let pin = '',
      busy = false,
      waitUntil = 0,
      timer = null;
    const dots = el('div', { class: 'lock-dots', 'aria-hidden': 'true' });
    const live = el('p', { class: 'lock-error', role: 'status', 'aria-live': 'polite' });
    const counter = el('span', { class: 'sr-only', 'aria-live': 'polite' });
    const paint = () => {
      dots.replaceChildren(
        ...Array.from({ length: 6 }, (_, i) => el('i', { class: i < pin.length ? 'f' : '' })),
      );
      counter.textContent = pin.length + ' chiffre' + (pin.length > 1 ? 's' : '') + ' sur 6';
    };
    const tick = () => {
      const left = waitUntil - Date.now();
      if (left > 0) {
        live.textContent = 'Trop de codes faux. Réessayez dans ' + waitText(left) + '.';
        timer = setTimeout(tick, 1000);
      } else {
        live.textContent = '';
        timer = null;
      }
    };
    async function submit() {
      if (busy) return;
      busy = true;
      live.textContent = 'Vérification…';
      try {
        await onPin(pin);
        document.removeEventListener('keydown', onKey, true);
      } catch (error) {
        pin = '';
        paint();
        live.textContent = error.message || 'Code incorrect.';
        if (error.wait) {
          waitUntil = Date.now() + error.wait;
          clearTimeout(timer);
          tick();
        }
        card.classList.remove('shake');
        void card.offsetWidth;
        card.classList.add('shake');
      } finally {
        busy = false;
      }
    }
    function press(d) {
      if (busy || waitUntil > Date.now()) return;
      if (d === 'del') pin = pin.slice(0, -1);
      else if (pin.length < 6) pin += d;
      paint();
      if (pin.length === 6) submit();
    }
    function onKey(e) {
      if (!card.isConnected) return document.removeEventListener('keydown', onKey, true);
      if (e.target.closest?.('input,textarea')) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('del');
      else return;
      e.preventDefault();
    }
    document.addEventListener('keydown', onKey, true);
    const keys = el(
      'div',
      { class: 'lock-pad' },
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((d) =>
        d === ''
          ? el('span')
          : el(
              'button',
              {
                type: 'button',
                class: d === 'del' ? 'lock-key lock-del' : 'lock-key',
                'aria-label': d === 'del' ? 'Effacer le dernier chiffre' : d,
                onclick: () => press(d),
              },
              d === 'del' ? 'Effacer' : d,
            ),
      ),
    );
    paint();
    const card = el(
      'div',
      { class: 'lock-body', tabindex: '-1', 'data-focus': true },
      // 0.63.1 (retour terrain AvG 21/12) : liens en haut à droite, loin des touches du pavé.
      el(
        'div',
        { class: 'lock-top' },
        icon ? el('div', { class: 'lock-icon', 'aria-hidden': 'true' }) : brand(),
        links,
      ),
      el('h2', {}, title),
      text ? el('p', { class: 'lock-text' }, text) : null,
      dots,
      counter,
      live,
      keys,
    );
    return card;
  }
  const link = (label, onclick) =>
    el('button', { type: 'button', class: 'lock-link', onclick }, label);

  // Choisir un code (deux fois). Résout avec le code, ou null si « Plus tard » / « Annuler ».
  function choosePin({ title, text, cancelLabel }) {
    return new Promise((resolve) => {
      const cancel = cancelLabel ? [link(cancelLabel, () => resolve(null))] : [];
      show(
        pinPad({
          title,
          text,
          links: cancel,
          onPin: async (first) => {
            show(
              pinPad({
                title: 'Tapez-le une deuxième fois',
                text: 'Pour être sûr de ne pas vous tromper.',
                links: [
                  link('Recommencer', () => resolve(choosePin({ title, text, cancelLabel }))),
                ],
                onPin: async (second) => {
                  if (second !== first) throw Error('Les deux codes sont différents.');
                  resolve(first);
                },
              }),
            );
          },
        }),
      );
    });
  }

  // Saisie d'une clé de secours. Résout avec la clé normalisée, ou null.
  function askRecoveryKey({ title, text, action = 'Continuer', check }) {
    return new Promise((resolve) => {
      const input = el('input', {
        class: 'lock-key-input',
        'aria-label': 'Clé de secours',
        placeholder: 'XXXXX-XXXXX-XXXXX-XXXXX',
        autocomplete: 'off',
        autocapitalize: 'characters',
        spellcheck: 'false',
        maxlength: '40',
        'data-focus': true,
      });
      const live = el('p', { class: 'lock-error', role: 'status', 'aria-live': 'polite' });
      const go = async () => {
        const key = MetreVault.normalizeRecoveryKey(input.value);
        if (!key) {
          live.textContent = 'La clé a 20 caractères (lettres et chiffres).';
          return;
        }
        live.textContent = 'Vérification…';
        try {
          if (check) await check(key);
          resolve(key);
        } catch (error) {
          live.textContent = error.message;
        }
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') go();
      });
      show(
        el(
          'div',
          { class: 'lock-body' },
          brand(),
          el('h2', {}, title),
          el('p', { class: 'lock-text' }, text),
          input,
          live,
          el('button', { type: 'button', class: 'lock-primary', onclick: go }, action),
          el(
            'div',
            { class: 'lock-links' },
            link('Annuler', () => resolve(null)),
          ),
        ),
      );
    });
  }

  // Afficher une clé de secours, avec impression.
  function showKey({ key, title, text, needConfirm }) {
    return new Promise((resolve) => {
      const go = el(
        'button',
        {
          type: 'button',
          class: 'lock-primary',
          disabled: needConfirm,
          onclick: () => resolve(true),
        },
        needConfirm ? 'Continuer' : 'Fermer',
      );
      const box = el('input', {
        type: 'checkbox',
        onchange: (e) => (go.disabled = !e.target.checked),
      });
      show(
        el(
          'div',
          { class: 'lock-body' },
          brand(),
          el('h2', {}, title),
          el('div', { class: 'lock-recovery', 'data-focus': true, tabindex: '-1' }, key),
          el('p', { class: 'lock-warn' }, text),
          el(
            'button',
            { type: 'button', class: 'lock-ghost', onclick: () => printKey(key) },
            'Imprimer la clé',
          ),
          needConfirm ? el('label', { class: 'lock-check' }, box, 'Je l’ai notée') : null,
          go,
        ),
      );
    });
  }
  function printKey(key) {
    document.getElementById('mw-key-print')?.remove();
    const sheet = el(
      'div',
      { id: 'mw-key-print' },
      el('h1', {}, 'Métré · clé de secours'),
      el('p', { class: 'k' }, key),
      el(
        'p',
        {},
        'Imprimée le ' +
          new Date().toLocaleDateString('fr-FR') +
          '. À garder hors de la tablette et du PC.',
      ),
      el(
        'p',
        {},
        'Elle sert si le code de Métré est oublié, et pour ouvrir les sauvegardes .metre sur un autre appareil. Sans le code ET sans cette clé, les dossiers ne peuvent plus être ouverts.',
      ),
    );
    document.body.append(sheet);
    document.documentElement.classList.add('printing-key');
    const done = () => {
      document.documentElement.classList.remove('printing-key');
      sheet.remove();
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    try {
      window.print();
    } catch {
      done();
    }
  }

  // ── Création du coffre ───────────────────────────────────────────────────────────────
  // Résout true si Métré est maintenant protégé, false si « Plus tard ».
  async function setup(laterLabel) {
    const pin = await choosePin({
      title: 'Protéger vos dossiers',
      text: 'Choisissez un code à 6 chiffres. Il sera demandé à chaque ouverture de Métré.',
      cancelLabel: laterLabel,
    });
    if (!pin) return false;
    let key = MetreVault.newRecoveryKey();
    const chosen = await new Promise((resolve) => {
      showKey({
        key,
        title: 'Notez votre clé de secours',
        text: 'Sans le code ET sans cette clé, personne ne peut ouvrir vos dossiers. Gardez-la sur papier, hors de l’appareil. Elle ouvre aussi vos sauvegardes .metre.',
        needConfirm: true,
      }).then(() => resolve('new'));
      overlay.querySelector('.lock-body').append(
        el(
          'div',
          { class: 'lock-links' },
          link('J’ai déjà une clé de secours (créée sur l’autre appareil)', () => resolve('own')),
        ),
      );
    });
    if (chosen === 'own') {
      key = await askRecoveryKey({
        title: 'Votre clé de secours',
        text: 'Tapez la clé notée quand vous avez protégé Métré sur votre autre appareil. Les sauvegardes passeront d’un appareil à l’autre sans rien demander.',
        action: 'Protéger Métré',
      });
      if (!key) return setup(laterLabel);
    }
    show(
      el(
        'div',
        { class: 'lock-body' },
        brand(),
        el('h2', {}, 'Chiffrement de vos dossiers…'),
        el(
          'p',
          { class: 'lock-text' },
          'Ne fermez pas Métré, c’est l’affaire de quelques secondes.',
        ),
      ),
    );
    // PC : la copie « navigateur » peut être plus récente que le fichier ; elle y est d'abord
    // recopiée, puis effacée par la plateforme. Le thème d'affichage est conservé.
    const keep = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!DATA_KEY.test(k)) keep[k] = localStorage.getItem(k);
    }
    const files = window.MetrePlatform?.storage;
    if (files && window.MetrePlatform.name === 'windows')
      for (const k of Object.keys(localStorage).filter((k) => DATA_KEY.test(k))) {
        const local = localStorage.getItem(k),
          disk = files.getItem(k);
        if (disk === null || savedAt(local) > savedAt(disk)) files.setItem(k, local);
      }
    try {
      await call('setup', { pin, recoveryKey: key });
    } catch (error) {
      await notice('Protection impossible', error.message + ' Rien n’a été modifié.');
      return false;
    }
    for (const [k, v] of Object.entries(keep))
      if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
    for (const k of Object.keys(localStorage)) if (DATA_KEY.test(k)) localStorage.removeItem(k);
    state.configured = true;
    return true;
  }
  const savedAt = (raw) => {
    try {
      return Number(JSON.parse(raw).savedAt) || 0;
    } catch {
      return -1;
    }
  };
  function notice(title, text, action = 'OK') {
    return new Promise((resolve) =>
      show(
        el(
          'div',
          { class: 'lock-body' },
          brand(),
          el('h2', {}, title),
          el('p', { class: 'lock-text' }, text),
          el(
            'button',
            { type: 'button', class: 'lock-primary', 'data-focus': true, onclick: () => resolve() },
            action,
          ),
        ),
      ),
    );
  }

  // 0.83.1 : coffre illisible au lancement. Rien n'est ouvert ni proposé, donc rien n'est écrasé.
  function unreadable(error) {
    return notice(
      'Vos dossiers ne s’ouvrent pas pour l’instant',
      error.message +
        ' Rien n’a été effacé. Si cela continue, fermez complètement le navigateur puis rouvrez Métré.',
      'Réessayer',
    ).then(() => location.reload());
  }

  // ── Déverrouillage ───────────────────────────────────────────────────────────────────
  // op = 'unlock' au lancement (déchiffre), 'verify' quand l'appli est déjà ouverte.
  function unlockScreen(op, blocked = false) {
    return new Promise((resolve) => {
      const forgot = async (needed = false) => {
        const key = await askRecoveryKey(
          needed === true
            ? {
                title: 'Clé de secours nécessaire',
                text: 'Après 10 codes faux, ou sur un autre PC, le code ne suffit plus. Tapez votre clé de secours (20 caractères), puis choisissez un nouveau code.',
              }
            : {
                title: 'Code oublié',
                text: 'Tapez votre clé de secours (20 caractères), puis choisissez un nouveau code.',
              },
        );
        if (!key) return show(pad());
        const pin = await choosePin({
          title: 'Nouveau code',
          text: 'Choisissez un nouveau code à 6 chiffres.',
          cancelLabel: 'Annuler',
        });
        if (!pin) return show(pad());
        try {
          await call('recover', { recoveryKey: key, pin });
          resolve();
        } catch (error) {
          await notice('Clé refusée', error.message);
          show(pad());
        }
      };
      const pad = () =>
        pinPad({
          icon: true,
          title: 'Métré est verrouillé',
          text: 'Tapez votre code.',
          links: [link('Code oublié ?', () => forgot())],
          onPin: async (pin) => {
            try {
              await call(op, { pin });
            } catch (error) {
              // 10 codes faux : on passe directement à la clé de secours.
              if (error.needRecovery) setTimeout(() => forgot(true), 1500);
              throw error;
            }
            resolve();
          },
        });
      show(pad());
      if (blocked) setTimeout(() => forgot(true), 0);
    });
  }
  async function lockNow() {
    if (!state.active || state.locked) return;
    state.locked = true;
    document.activeElement?.blur?.();
    // Une fenêtre ouverte (photo, appareil photo…) passerait au-dessus de l'écran verrouillé.
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    await unlockScreen('verify');
    state.locked = false;
    lastInput = Date.now();
    hide();
  }

  // ── Inactivité ───────────────────────────────────────────────────────────────────────
  function watchIdle() {
    const touch = () => (lastInput = Date.now());
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'input'])
      document.addEventListener(type, touch, { capture: true, passive: true });
    setInterval(() => {
      if (!document.hidden && Date.now() - lastInput > IDLE) lockNow();
    }, 15000);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - Math.max(hiddenAt, lastInput) > IDLE) lockNow();
    });
  }

  // ── Démarrage ────────────────────────────────────────────────────────────────────────
  // app.js s'inscrit avec MetreLock.run(…) : il ne démarre qu'une fois Métré déverrouillé.
  // Sans coffre (ou PC déjà décidé de façon synchrone), il démarre tout de suite, comme avant.
  let appStart = null,
    appAllowed = false;
  function flush() {
    if (appAllowed && appStart) {
      const fn = appStart;
      appStart = null;
      state.appLoaded = true;
      fn();
    }
  }
  function loadApp() {
    hide();
    if (state.active && !state.watching) {
      state.watching = true;
      watchIdle();
    }
    appAllowed = true;
    flush();
  }
  function run(fn) {
    appStart = fn;
    flush();
  }
  async function decide(status) {
    state.configured = status.configured;
    if (status.configured && !status.unlocked) {
      await unlockScreen('unlock', !!status.needRecovery);
      state.active = true;
    } else if (status.configured) state.active = true;
    else if (status.offer !== false && !sessionStorage.getItem(LATER)) {
      if (await setup('Plus tard')) state.active = true;
      else sessionStorage.setItem(LATER, '1');
    }
    loadApp();
  }
  function start() {
    if (!vault) return loadApp();
    // PC : réponse immédiate (aucun délai au lancement quand rien n'est à demander).
    if (vault.statusSync) {
      let status;
      try {
        status = vault.statusSync();
      } catch {
        return loadApp();
      }
      if (!status.configured && (status.offer === false || sessionStorage.getItem(LATER)))
        return loadApp();
      return decide(status);
    }
    return call('status').then(decide, (error) =>
      error.unreadable ? unreadable(error) : loadApp(),
    );
  }

  // ── Menu « Sécurité » (appelé depuis app.js) ──────────────────────────────────────────
  async function openSettings() {
    if (!vault) return notice('Sécurité', 'Le verrou par code n’est pas disponible ici.');
    if (!state.configured) {
      const ok = await setup('Annuler');
      if (ok) {
        // Relance : l'appli relit les dossiers depuis le stockage chiffré.
        await notice(
          'Métré est protégé',
          'Vos dossiers sont chiffrés. Métré va redémarrer : tapez votre nouveau code pour vérifier.',
        );
        await call('close');
        location.reload();
      } else hide();
      return;
    }
    const choice = await new Promise((resolve) =>
      show(
        el(
          'div',
          { class: 'lock-body' },
          brand(),
          el('h2', {}, 'Sécurité'),
          el(
            'p',
            { class: 'lock-ok' },
            'Métré est protégé par un code. Vos dossiers et vos photos sont chiffrés sur cet appareil.',
          ),
          el(
            'button',
            {
              type: 'button',
              class: 'lock-primary',
              'data-focus': true,
              onclick: () => resolve('lock'),
            },
            'Verrouiller maintenant',
          ),
          el(
            'button',
            { type: 'button', class: 'lock-ghost', onclick: () => resolve('pin') },
            'Changer le code',
          ),
          el(
            'button',
            { type: 'button', class: 'lock-ghost', onclick: () => resolve('key') },
            'Afficher ma clé de secours',
          ),
          el(
            'div',
            { class: 'lock-links' },
            link('Fermer', () => resolve(null)),
          ),
        ),
      ),
    );
    if (choice === 'lock') {
      hide();
      return lockNow();
    }
    if (choice === 'pin') {
      const old = await askPin('Code actuel', 'Tapez votre code actuel.', 'verify');
      if (old) {
        const pin = await choosePin({
          title: 'Nouveau code',
          text: 'Choisissez un nouveau code à 6 chiffres.',
          cancelLabel: 'Annuler',
        });
        if (pin) {
          await call('changePin', { pin: old, newPin: pin });
          await notice('Code changé', 'Votre nouveau code sera demandé à la prochaine ouverture.');
        }
      }
    }
    if (choice === 'key') {
      const pin = await askPin('Afficher ma clé de secours', 'Tapez votre code.', null);
      if (pin) {
        const key = await call('showRecovery', { pin });
        await showKey({
          key,
          title: 'Votre clé de secours',
          text: 'Gardez-la sur papier, hors de l’appareil.',
        });
      }
    }
    hide();
  }
  // Demande le code (vérifié). Résout avec le code, ou null.
  function askPin(title, text, op) {
    return new Promise((resolve) =>
      show(
        pinPad({
          title,
          text,
          links: [link('Annuler', () => resolve(null))],
          onPin: async (pin) => {
            if (op) await call(op, { pin });
            else await call('showRecovery', { pin });
            resolve(pin);
          },
        }),
      ),
    );
  }

  // ── Sauvegardes .metre (appelé depuis app.js) ─────────────────────────────────────────
  const sealBackup = (bytes) => call('sealBackup', { bytes });
  async function openBackup(bytes) {
    try {
      if (state.active) return await call('openBackup', { bytes });
    } catch (error) {
      if (!error.wrongSecret) throw error;
    }
    let opened = null;
    const key = await askRecoveryKey({
      title: 'Sauvegarde d’un autre appareil',
      text: 'Cette sauvegarde a été chiffrée avec une autre clé de secours. Tapez la clé de l’appareil qui l’a faite.',
      action: 'Ouvrir la sauvegarde',
      check: async (recoveryKey) => {
        opened = await call('openBackup', { bytes, recoveryKey });
      },
    });
    hide();
    if (!key) throw Error('sauvegarde chiffrée, clé de secours non saisie.');
    return opened;
  }

  Promise.resolve()
    .then(start)
    .catch((error) => {
      console.error(error);
      notice('Métré', 'Démarrage du verrou impossible : ' + error.message);
    });
  return {
    run,
    get active() {
      return state.active;
    },
    get available() {
      return !!vault;
    },
    openSettings,
    lockNow,
    sealBackup,
    openBackup,
  };
})();
