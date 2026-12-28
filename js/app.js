/* ManiBoard — home dashboard for Android TV boxes (Mi Box 4K etc.)
 * Data comes from your own Google Apps Script (see apps-script/Code.gs):
 *   Google Calendar events, Google Tasks, and photos from a shared Google Photos album.
 * Without a backend it still works: the to-do list is saved on the TV itself.
 */
(function () {
  'use strict';

  // ------------------------------------------------------------------ basics
  var LS = {
    settings: 'mb.settings', todos: 'mb.todos', cache: 'mb.cache', photos: 'mb.photos', geo: 'mb.geo', weather: 'mb.weather',
    meals: 'mb.meals', groceries: 'mb.groceries', spotify: 'mb.spotify', spotifyAuth: 'mb.spotifyAuth', spotifyDevice: 'mb.spotifyDevice',
    radioFavs: 'mb.radioFavs', waterQueue: 'mb.waterQueue', waterTap: 'mb.waterTap'
  };
  var DEMO = /[?&]demo=1\b/.test(location.search);
  var $ = function (id) { return document.getElementById(id); };
  var body = document.body;

  function lsGet(k, fb) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function startOfDay(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function safeColor(c) { return /^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#f5b94a'; }

  importSetupFromHash();
  var settings = Object.assign({}, window.MANIBOARD_CONFIG || {}, lsGet(LS.settings, {}));
  settings.slideSeconds = clamp(+settings.slideSeconds || 30, 5, 3600);
  settings.calendarDays = clamp(+settings.calendarDays || 7, 1, 60);
  settings.refreshMinutes = settings.refreshMinutes || { dashboard: 3, photos: 360, weather: 30 };

  function mode() { return DEMO ? 'demo' : (settings.apiUrl && settings.apiKey ? 'google' : 'local'); }

  function fmtTime(d) {
    var h = d.getHours(), m = d.getMinutes();
    if (settings.use24h) return pad(h) + ':' + pad(m);
    return ((h % 12) || 12) + ':' + pad(m) + ' ' + (h < 12 ? 'AM' : 'PM');
  }

  // ---- Screen orientation --------------------------------------------------
  // Android TV always outputs landscape, so for a TV mounted on its side the whole page
  // (#stage) is rotated 90°. 'portrait-cw' / 'portrait-ccw' pick the direction.
  var ROT = 0, stage = $('stage');
  function logicalSize() {
    return ROT ? { w: window.innerHeight, h: window.innerWidth } : { w: window.innerWidth, h: window.innerHeight };
  }
  // Root font size follows the screen; portrait uses 1rem = width/67.5, landscape width/120.
  // Height-only shrinks are ignored (that's the on-screen keyboard opening).
  var lastW = 0, lastH = 0;

  // ---- Phone layout ------------------------------------------------------------
  // Phones (touch screen, small) get a scrolling, app-like layout instead of the TV screen.
  // Force it either way with ?view=mobile or ?view=tv in the address.
  var VIEW = (location.search.match(/[?&]view=(mobile|tv)\b/) || [])[1] || '';
  var MOBILE = false;
  function detectMobile() {
    if (VIEW) return VIEW === 'mobile';
    var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    return !!coarse && Math.min(window.innerWidth, window.innerHeight) < 600;
  }

  function applyOrientation(force) {
    var vw = window.innerWidth, vh = window.innerHeight;
    if (!force && vw === lastW && vh < lastH) return;
    lastW = vw; lastH = vh;
    MOBILE = detectMobile();
    body.classList.toggle('mobile', MOBILE);
    document.documentElement.classList.toggle('mobile-root', MOBILE);
    Nav.setTouchMode(MOBILE);
    // On the TV, panels marked data-group are highlighted as one block (OK goes inside).
    // Phones are tapped directly, so they don't need it.
    var groups = document.querySelectorAll('[data-group]');
    for (var gi = 0; gi < groups.length; gi++) {
      if (MOBILE) groups[gi].removeAttribute('tabindex'); else groups[gi].setAttribute('tabindex', '0');
    }
    if (MOBILE) {
      ROT = 0;
      body.classList.remove('rot-cw', 'rot-ccw', 'portrait');
      stage.style.width = ''; stage.style.height = '';
      document.documentElement.style.fontSize = clamp(vw / 38, 9.5, 11.5) + 'px';
      Nav.setRotation(0);
      return;
    }
    var o = settings.orientation;
    ROT = o === 'portrait-cw' ? 90 : o === 'portrait-ccw' ? -90 : 0;
    body.classList.toggle('rot-cw', ROT === 90);
    body.classList.toggle('rot-ccw', ROT === -90);
    var L = logicalSize();
    stage.style.width = ROT ? L.w + 'px' : '';
    stage.style.height = ROT ? L.h + 'px' : '';
    var portrait = L.h > L.w;
    body.classList.toggle('portrait', portrait);
    document.documentElement.style.fontSize = (portrait ? Math.min(L.w / 67.5, L.h / 120) : Math.min(L.w / 120, L.h / 67.5)) + 'px';
    Nav.setRotation(ROT);
  }
  applyOrientation(true);
  window.addEventListener('resize', function () { applyOrientation(false); });

  // ------------------------------------------------------------------ icons
  var ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>',
    meal: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
    next: '<path d="M5 4l10 8-10 8z"/><path d="M19 5v14"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    sliders: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    radio: '<path d="M4 9h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1Z"/><path d="M7 9 17 3"/><circle cx="8.5" cy="15" r="2.5"/><path d="M15 13h3M15 17h3"/>',
    star: '<path d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2-5.6-3.1L6.4 20l1.2-6.2L3 9.5l6.3-.8Z"/>',
    play: '<path d="M7 4.5v15l12.5-7.5z"/>',
    pause: '<path d="M8 4.5v15M16 4.5v15"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
    prev: '<path d="M19 4 9 12l10 8z"/><path d="M5 5v14"/>',
    shuffle: '<path d="m18 14 4 4-4 4M18 2l4 4-4 4"/><path d="M2 18h2a6 6 0 0 0 5-2.7l4-6.6A6 6 0 0 1 18 6h4"/><path d="M2 6h2a6 6 0 0 1 4.6 2.2M22 18h-4a6 6 0 0 1-4.6-2.2"/>',
    speaker: '<rect width="14" height="20" x="5" y="2" rx="2"/><circle cx="12" cy="14" r="4"/><path d="M12 6h.01"/>',
    heart: '<path d="M12 20.5 4.2 12.7a5 5 0 0 1 7.1-7.1l.7.7.7-.7a5 5 0 0 1 7.1 7.1Z"/>',
    trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/>',
    drop: '<path d="M12 2.7 6.3 8.4a8 8 0 1 0 11.4 0Z"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    pin: '<path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
    cloudSun: '<path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M19.07 4.93l-1.41 1.41M15.95 12.65a4 4 0 0 0-5.93-4.13"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/>',
    rain: '<path d="M4 14.9A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.24"/><path d="M16 14v6M8 14v6M12 16v6"/>',
    snow: '<path d="M4 14.9A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.24"/><path d="M8 15h.01M8 19h.01M12 17h.01M12 21h.01M16 15h.01M16 19h.01"/>',
    storm: '<path d="M6 16.33A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.97"/><path d="m13 12-3 5h4l-3 5"/>',
    fog: '<path d="M4 14.9A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.24"/><path d="M16 17H7M17 21H9"/>'
  };
  function icon(name) {
    return '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }
  function fillIcons(root) {
    var els = (root || document).querySelectorAll('[data-icon]');
    for (var i = 0; i < els.length; i++) els[i].outerHTML = icon(els[i].getAttribute('data-icon'));
  }
  fillIcons();

  // ------------------------------------------------------------------ toast / status
  var toastTimer;
  function toast(msg, ms) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, ms || 2600);
  }
  function setStatus(text, isErr) {
    var s = $('status');
    s.textContent = text || '';
    s.classList.toggle('err', !!isErr);
  }

  // ------------------------------------------------------------------ layers (modal / photo mode) + Back button
  // Each layer pushes a history entry, so the remote's Back button (browser "back") closes it.
  var layers = [];
  function pushLayer(name, onClose) {
    layers.push({ name: name, onClose: onClose });
    try { history.pushState({ mb: name }, ''); } catch (e) { /* ignore */ }
  }
  function closeTop() {
    var top = layers[layers.length - 1];
    if (!top) return;
    try { history.back(); } catch (e) { /* ignore */ }
    setTimeout(function () { // fallback if popstate never fires
      if (layers[layers.length - 1] === top) { layers.pop(); top.onClose(); }
    }, 450);
  }
  window.addEventListener('popstate', function () {
    var top = layers.pop();
    if (top) top.onClose();
  });
  Nav.on('back', function () {
    if (layers.length) { closeTop(); return true; }
    if (!MOBILE && ui.page !== 'home') { goToPage('home', true); return true; } // Back from any window → Home
    return false;
  });

  var modal = $('modal'), sheet = $('sheet'), modalReturnFocus = null;
  function openModal(html) {
    var wasOpen = !modal.hidden;
    sheet.innerHTML = html;
    groupTextFields(sheet);
    fillIcons(sheet);
    Nav.prepInputs(sheet); // no pop-up keyboard until OK is pressed on a text box
    modalOpenedAt = Date.now();
    if (!wasOpen) {
      modalReturnFocus = document.activeElement !== document.body ? document.activeElement : null;
      modal.hidden = false;
      Nav.setScope(sheet);
      pushLayer('modal', function () {
        modal.hidden = true;
        sheet.innerHTML = '';
        Nav.setScope(null);
        if (modalReturnFocus && document.contains(modalReturnFocus)) Nav.focus(modalReturnFocus);
        if (pendingTodoRender) renderTodos();
      });
    }
    setTimeout(function () { Nav.focusDefault(); }, 40);
  }
  function closeModal() { if (!modal.hidden) closeTop(); }

  // On the TV a text box must never hold the highlight itself: while a text box is focused,
  // the TV keeps the OK press to itself and the page never hears it. So each text box's
  // field becomes a block that holds the highlight, and OK on it opens the on-screen keyboard.
  function groupTextFields(root) {
    if (MOBILE) return;
    var inputs = root.querySelectorAll('.field input.input:not([type="date"]):not([type="time"])');
    for (var i = 0; i < inputs.length; i++) {
      var field = inputs[i].closest('.field');
      if (field.hasAttribute('data-group')) continue;
      field.setAttribute('data-group', '');
      field.setAttribute('data-text', '');
      field.setAttribute('tabindex', '0');
      field.setAttribute('aria-label', field.firstChild ? field.firstChild.textContent : 'Text');
      if (inputs[i].hasAttribute('data-autofocus')) { // the dialog opens on the box, not inside it
        inputs[i].removeAttribute('data-autofocus');
        field.setAttribute('data-autofocus', '');
      }
    }
  }

  // ---- On-screen keyboard (TV) ---------------------------------------------------------
  // The TV's own keyboard never appears after a remote OK press, so text boxes on the TV use
  // this one: a panel of keys at the bottom, moved around with the arrows, OK types a key.
  // Back or Done closes it. Number boxes get a number pad.
  var kb = { el: null, input: null, prevScope: null, shift: false, sym: false, numeric: false, lastKey: 'q' };
  var KB_ROWS = [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
    ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', '\''],
    ['z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.', '-']
  ];
  var KB_SYM = [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['@', '#', '&', '/', ':', '_', '=', '+', '%', '?'],
    ['!', '(', ')', '"', ';', '*', '~', '$', '<', '>'],
    ['[', ']', '{', '}', '|', '\\', '^', '`', ',', '.']
  ];
  function kbKey(k, label, cls) {
    return '<button type="button" class="kb-key focusable' + (cls ? ' ' + cls : '') + '" data-action="kb" data-k="' + esc(k) + '">' + (label || esc(k)) + '</button>';
  }
  function kbRender() {
    var html = '<div class="kb-text"><span class="kb-label"></span><span class="kb-value"></span><span class="kb-caret"></span></div><div class="kb-keys">';
    if (kb.numeric) {
      html += '<div class="kb-row">' + ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map(function (k) { return kbKey(k); }).join('') + '</div>';
      html += '<div class="kb-row">' + kbKey('back', icon('left') + 'Delete', 'wide') + kbKey('clear', 'Clear', 'wide') + kbKey('done', icon('check') + 'Done', 'wide primary') + '</div>';
    } else {
      (kb.sym ? KB_SYM : KB_ROWS).forEach(function (row) {
        html += '<div class="kb-row">' + row.map(function (k) {
          var shown = !kb.sym && kb.shift ? k.toUpperCase() : k;
          return kbKey(shown);
        }).join('') + '</div>';
      });
      html += '<div class="kb-row">' +
        kbKey('shift', kb.shift ? 'ABC' : 'abc', 'mid' + (kb.shift ? ' on' : '')) +
        kbKey('sym', kb.sym ? 'abc' : '#+=', 'mid') +
        kbKey(' ', 'Space', 'space') +
        kbKey('back', icon('left') + 'Delete', 'mid') +
        kbKey('clear', 'Clear', 'mid') +
        kbKey('done', icon('check') + 'Done', 'mid primary') + '</div>';
    }
    kb.el.innerHTML = html + '</div>';
    kbShowText();
  }
  function kbShowText() {
    var inp = kb.input, label = '';
    var field = inp.closest('.field');
    if (field && field.firstChild && field.firstChild.textContent) label = field.firstChild.textContent;
    kb.el.querySelector('.kb-label').textContent = label;
    var v = kb.el.querySelector('.kb-value');
    v.textContent = inp.value;
    v.classList.toggle('placeholder', !inp.value);
    if (!inp.value) v.textContent = inp.getAttribute('placeholder') || '';
  }
  function kbFocusKey(k) {
    var keys = kb.el.querySelectorAll('.kb-key'), want = null;
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].getAttribute('data-k').toLowerCase() === String(k).toLowerCase()) { want = keys[i]; break; }
    }
    Nav.focus(want || keys[0]);
  }
  function kbAutoShift() { // capital letter at the start of a task, meal, item or city
    var n = kb.input.name || kb.input.id;
    kb.shift = !kb.input.value && n !== 'apiUrl' && n !== 'apiKey' && !kb.input.hasAttribute('data-noshift');
  }
  function openTvKeyboard(input) {
    if (kb.input) return;
    if (!kb.el) {
      kb.el = document.createElement('div');
      kb.el.className = 'tv-kb';
      kb.el.setAttribute('role', 'dialog');
      kb.el.setAttribute('aria-label', 'Keyboard');
      $('stage').appendChild(kb.el);
    }
    kb.input = input;
    kb.orig = input.value;
    kb.numeric = (input.getAttribute('data-im') || input.getAttribute('inputmode')) === 'numeric';
    kb.sym = false;
    kbAutoShift();
    kbRender();
    kb.el.hidden = false;
    body.classList.add('kb-open');
    kb.prevScope = Nav.getScope();
    Nav.setScope(kb.el);
    pushLayer('kb', closeTvKeyboard);
    kbFocusKey(kb.numeric ? '1' : kb.lastKey);
  }
  function closeTvKeyboard() {
    var input = kb.input;
    if (!input) return;
    kb.input = null;
    kb.el.hidden = true;
    body.classList.remove('kb-open');
    Nav.setScope(kb.prevScope);
    // Settings boxes save on "change"; dialogs move on to their main button.
    if (input.value !== kb.orig) { try { input.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) { /* old browser */ } }
    var inSheet = sheet.contains(input), primary = inSheet && sheet.querySelector('.btn.primary');
    var single = inSheet && sheet.querySelectorAll('input.input:not([type="date"]):not([type="time"])').length === 1;
    var group = input.closest('[data-group][tabindex]');
    if (single && primary && input.value.trim()) Nav.focus(primary);       // next OK saves it
    else if (group) Nav.focus(group);
    else Nav.focus(input);
  }
  function kbPress(k) {
    var inp = kb.input;
    if (!inp) return;
    var max = +inp.getAttribute('maxlength') || 1000;
    if (k === 'done') { closeTop(); return; }
    if (k === 'shift') { kb.shift = !kb.shift; kb.sym = false; kbRender(); kbFocusKey('shift'); return; }
    if (k === 'sym') { kb.sym = !kb.sym; kbRender(); kbFocusKey('sym'); return; }
    if (k === 'back') inp.value = inp.value.slice(0, -1);
    else if (k === 'clear') inp.value = '';
    else if (inp.value.length < max) inp.value += k;
    inp._edited = true;
    if (k !== 'back' && k !== 'clear') kb.lastKey = k;
    var wasShift = kb.shift;
    if (k.length === 1 && /[a-z]/i.test(k) && kb.shift) kb.shift = false; // one capital, then lower case
    if (!inp.value) kbAutoShift();
    if (wasShift !== kb.shift) { kbRender(); kbFocusKey(k === ' ' ? ' ' : k); } else kbShowText();
  }
  Nav.on('type', function (input) {
    if (MOBILE) return false;
    openTvKeyboard(input);
    return true;
  });
  // Clicking the dark backdrop closes the dialog — but not in the first moment after it opened,
  // so a stray tap from the same button press can't close it straight away.
  var modalOpenedAt = 0;
  modal.addEventListener('click', function (e) {
    if (e.target === modal && Date.now() - modalOpenedAt > 600) closeModal();
  });

  // ------------------------------------------------------------------ clock, greeting, night dim
  var lastMinuteKey = '', lastDayKey = '', undimUntil = 0;
  function tick(force) {
    var d = new Date();
    var key = d.getHours() + ':' + d.getMinutes();
    if (!force && key === lastMinuteKey) return;
    lastMinuteKey = key;

    var h = d.getHours(), m = d.getMinutes();
    $('clockTime').textContent = settings.use24h ? pad(h) + ':' + pad(m) : ((h % 12) || 12) + ':' + pad(m);
    $('clockAmPm').textContent = settings.use24h ? '' : (h < 12 ? 'AM' : 'PM');
    var dateText = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    $('clockDate').textContent = dateText;
    $('greeting').textContent = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 22 ? 'Good evening' : 'Good night';
    $('miniClock').innerHTML = esc(fmtTime(d)) + '<small>' + esc(dateText) + '</small>';
    var clocks = document.querySelectorAll('[data-clock]');
    for (var i = 0; i < clocks.length; i++) clocks[i].textContent = fmtTime(d);
    applyNightDim(d);

    var dayKey = ymd(d);
    var newDay = lastDayKey && dayKey !== lastDayKey;
    lastDayKey = dayKey;
    if (newDay) { // new day → new agenda window, new "today" on every page
      loadDashboard();
      if (ui.page === 'month') renderMonth();
      if (ui.page === 'meals') renderMealsPage();
    }
    if (body.classList.contains('photo-mode')) ensureThisMonth();
    renderCalendar();   // drops finished events, updates "Now"
    renderNextMeals();  // switches meals at 10am and 9pm
    renderWater();      // starts again from zero at midnight
  }
  function applyNightDim(d) {
    var nd = settings.nightDim || {}, on = false;
    if (nd.enabled && !MOBILE && Date.now() > undimUntil) {
      var h = d.getHours();
      on = nd.from > nd.to ? (h >= nd.from || h < nd.to) : (h >= nd.from && h < nd.to);
    }
    $('nightDim').style.opacity = on ? (nd.opacity || 0.6) : 0;
  }

  // ------------------------------------------------------------------ network
  function fetchJson(url, ms) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms || 20000);
    return fetch(url, ctrl ? { signal: ctrl.signal, cache: 'no-store' } : { cache: 'no-store' })
      .then(function (r) {
        clearTimeout(timer);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json().catch(function () {
          throw new Error('Backend did not return data — check the deployment is shared with "Anyone"');
        });
      }, function (e) {
        clearTimeout(timer);
        throw new Error(e && e.name === 'AbortError' ? 'Request timed out' : 'Can’t reach the backend');
      });
  }

  function api(action, params) {
    var url = String(settings.apiUrl).trim();
    var q = ['action=' + encodeURIComponent(action), 'key=' + encodeURIComponent(settings.apiKey), '_=' + Date.now()];
    params = params || {};
    for (var k in params) {
      if (params.hasOwnProperty(k) && params[k] !== undefined && params[k] !== null) q.push(k + '=' + encodeURIComponent(params[k]));
    }
    return fetchJson(url + (url.indexOf('?') < 0 ? '?' : '&') + q.join('&'), 30000).then(function (j) {
      if (j && j.error) throw new Error(j.error);
      return j;
    });
  }

  // Setup link: https://you.github.io/ManiBoard/#api=<exec url>&key=<key>&city=<city>
  function importSetupFromHash() {
    var h = location.hash.replace(/^#/, '');
    if (!h) return;
    var p = {};
    h.split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i > 0) { try { p[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); } catch (e) { /* bad encoding */ } }
    });
    if (!p.api && !p.key && !p.city && !p.rotate) return;
    var o = lsGet(LS.settings, {});
    if (p.api) o.apiUrl = p.api;
    if (p.key) o.apiKey = p.key;
    if (p.city) o.weatherCity = p.city;
    if (p.rotate) o.orientation = p.rotate === 'cw' ? 'portrait-cw' : p.rotate === 'ccw' ? 'portrait-ccw' : 'landscape';
    lsSet(LS.settings, o);
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
    setTimeout(function () { toast('Setup saved on this TV'); }, 600);
  }

  // ------------------------------------------------------------------ dashboard data (calendar + tasks)
  var state = {
    events: [], tasks: [], updated: null, errShown: false, demoLoaded: false,
    meals: {},        // 'yyyy-mm-dd' → { breakfast, lunch, snack, dinner }
    mealDates: {},    // dates already fetched from the sheet
    groceries: [],    // [{ id, item, done }]
    water: [],        // today's drinks in the sheet [{ id, date, time, ml }]
    monthCache: {},   // 'yyyy-mm' → { at, events }
    calendars: []     // calendars you can add events to [{ id, name, color, primary }]
  };

  function renderAll() {
    renderCalendar(); renderTodos(); renderNextMeals(); renderGroceries(); renderWater();
    if (ui.page === 'meals') renderMealsPage();
    if (ui.page === 'month') renderMonth();
    if (ui.page === 'music') renderMusic();
  }

  function mergeMeals(list) {
    (list || []).forEach(function (r) {
      if (!r || !r.date) return;
      state.meals[r.date] = { breakfast: r.breakfast || '', lunch: r.lunch || '', snack: r.snack || '', dinner: r.dinner || '' };
      state.mealDates[r.date] = true;
    });
  }

  function objToMealList(o) {
    return Object.keys(o || {}).map(function (k) { return Object.assign({ date: k }, o[k]); });
  }

  function loadDashboard() {
    var m = mode();
    if (m === 'demo') {
      if (!state.demoLoaded) {
        var d = demoData();
        state.events = d.events; state.tasks = d.tasks; state.groceries = d.groceries;
        state.water = d.water;
        mergeMeals(d.meals);
        state.calendars = [
          { id: 'demo-family', name: 'Family', color: '#8e24aa', primary: true },
          { id: 'demo-work', name: 'Work', color: '#039be5', primary: false }
        ];
        state.demoLoaded = true;
      }
      renderAll(); setStatus('Demo mode');
      return Promise.resolve();
    }
    if (m === 'local') {
      renderAll(); setStatus('Not connected · open Settings');
      return Promise.resolve();
    }
    if (!state.updated) setStatus('Loading…');
    var monday = mondayOf(new Date()), waterSeen = waterVersion;
    flushWater();
    return api('dashboard', {
      from: startOfDay(new Date()).toISOString(), days: settings.calendarDays,
      mealsFrom: ymd(monday), mealDays: 14, waterDate: ymd(new Date())
    })
      .then(function (j) {
        state.updated = new Date();
        state.events = j.events || [];
        state.tasks = j.tasks || [];
        if (j.meals) mergeMeals(j.meals);
        if (j.groceries) state.groceries = j.groceries;
        if (j.calendars) state.calendars = j.calendars;
        if (j.water && waterSeen === waterVersion) state.water = j.water; // else a newer answer already arrived
        purgeOldDoneTasks(); // completed > 24 h ago → deleted
        lsSet(LS.cache, {
          events: state.events, tasks: state.tasks, meals: j.meals || [], groceries: state.groceries, water: state.water,
          at: Date.now(), api: settings.apiUrl
        });
        renderAll();
        if (ui.page === 'month') loadMonth();
        if (j.errors && j.errors.length) {
          setStatus(j.errors[0], true);
          if (!state.errShown) { state.errShown = true; toast(j.errors[0], 7000); }
        } else {
          setStatus('Updated ' + fmtTime(state.updated));
        }
      })
      .catch(function (err) {
        setStatus(state.updated ? 'Offline · last update ' + fmtTime(state.updated) : err.message, true);
      });
  }

  function restoreCache() {
    if (mode() !== 'google') return;
    var c = lsGet(LS.cache, null);
    if (c && c.api === settings.apiUrl) {
      state.events = c.events || [];
      state.tasks = c.tasks || [];
      state.groceries = c.groceries || [];
      state.water = c.water || [];
      mergeMeals(c.meals);
      state.updated = new Date(c.at);
    }
  }

  // Re-render a list without losing the remote's focus or scroll position.
  function rerender(container, html) {
    var a = document.activeElement, key = null;
    if (a && container.contains(a)) key = a.getAttribute('data-key');
    var top = container.scrollTop;
    container.innerHTML = html;
    fillIcons(container);
    container.scrollTop = top;
    if (key !== null) {
      var els = container.querySelectorAll('[data-key]'), target = null;
      for (var i = 0; i < els.length; i++) if (els[i].getAttribute('data-key') === key) { target = els[i]; break; }
      Nav.focus(target || container.querySelector('.focusable'));
    }
  }

  // ------------------------------------------------------------------ calendar
  function dayLabel(d, i) {
    if (i === 0) return 'Today';
    if (i === 1) return 'Tomorrow';
    return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
  }

  function buildAgenda() {
    var now = new Date(), today = startOfDay(now), days = settings.calendarDays, buckets = [];
    for (var i = 0; i < days; i++) buckets.push({ date: addDays(today, i), items: [] });
    state.events.forEach(function (ev, idx) {
      if (ev.allDay) {
        var s = parseYmd(ev.startDate), e = parseYmd(ev.endDate || ev.startDate);
        if (e <= s) e = addDays(s, 1);
        for (var j = 0; j < days; j++) {
          var d = buckets[j].date;
          if (d >= s && d < e) buckets[j].items.push({ ev: ev, idx: idx, sort: -1 });
        }
      } else {
        var st = new Date(ev.start), en = new Date(ev.end);
        if (isNaN(st) || en <= now) return; // finished → hide
        var di = Math.round((startOfDay(st) - today) / 864e5);
        if (di < 0) di = 0;
        if (di >= days) return;
        buckets[di].items.push({ ev: ev, idx: idx, sort: st.getTime(), now: st <= now && en > now });
      }
    });
    buckets.forEach(function (b) { b.items.sort(function (a, c) { return a.sort - c.sort; }); });
    return buckets;
  }

  function renderCalendar() {
    var el = $('calList'), m = mode();
    var addBtn = document.querySelector('[data-action="add-event"]');
    if (addBtn) addBtn.hidden = m === 'local';
    if (m === 'local') {
      $('calSub').textContent = '';
      rerender(el,
        '<div class="empty"><strong>Connect your Google account</strong>' +
        'Your Google Calendar, Google Tasks and Google Photos show up here once the Apps Script backend is connected.' +
        '<br><button class="btn focusable" data-action="settings" data-key="setup">' + icon('sliders') + 'Open Settings</button></div>');
      renderPhotoInfo();
      return;
    }
    var buckets = buildAgenda(), html = '';
    buckets.forEach(function (b, i) {
      if (!b.items.length && i > 0) return;
      html += '<div class="day-label' + (i === 0 ? ' today' : '') + '">' + esc(dayLabel(b.date, i)) + '</div>';
      if (!b.items.length) html += '<div class="empty">Nothing else on today.</div>';
      b.items.forEach(function (it) {
        var ev = it.ev, time;
        if (ev.allDay) time = 'All day';
        else if (it.now) time = 'Now<small>until ' + esc(fmtTime(new Date(ev.end)).replace(/ (AM|PM)$/, '')) + '</small>';
        else time = esc(fmtTime(new Date(ev.start))) + '<small>' + esc(fmtTime(new Date(ev.end))) + '</small>';
        var meta = [ev.location, ev.calendar].filter(Boolean).join(' · ');
        html += '<div class="event focusable' + (it.now ? ' now' : '') + '" tabindex="0" data-action="event" data-idx="' + it.idx + '"' +
          ' data-key="ev:' + esc(ev.id) + ':' + i + '" style="--c:' + safeColor(ev.color) + '">' +
          '<div class="ev-time">' + time + '</div><div class="ev-bar"></div>' +
          '<div class="ev-main"><div class="ev-title">' + esc(ev.title) + '</div>' +
          (meta ? '<div class="ev-meta">' + esc(meta) + '</div>' : '') + '</div></div>';
      });
    });
    var todayCount = buckets[0] ? buckets[0].items.length : 0;
    $('calSub').textContent = todayCount ? todayCount + ' today' : 'Free today';
    rerender(el, html);
    renderPhotoInfo();
  }

  // Small month calendar for the top-right corner in photo mode: today ringed, and a coloured
  // dot under days that have events (whole month once loaded, otherwise the coming week).
  // Size today's big date so the widest date sits exactly 18px from the left and right edges
  // of the calendar square (or top and bottom, if that is tighter), centred.
  var BIG_DATE_GAP = 18;
  function fitBigDate() {
    var num = document.querySelector('.pi-today .pt-num'), card = num && num.closest('.pi-cal');
    if (!num || !card || !card.offsetWidth) return;
    // One size for every date: measured on "06", the widest date, so it gets exactly the 18px
    // gap and every other date (11, 22…) uses the same size, centred.
    var text = num.textContent;
    num.style.fontSize = '100px'; // measure at a known size (offset sizes ignore the portrait rotation)
    num.textContent = '06';
    var w = num.offsetWidth, h = num.offsetHeight;
    num.textContent = text;
    if (!w || !h) return;
    var fs = 100 * Math.min((card.offsetWidth - 2 * BIG_DATE_GAP) / w, (card.offsetHeight - 2 * BIG_DATE_GAP) / h);
    num.style.fontSize = Math.max(10, Math.floor(fs)) + 'px';
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitBigDate); // the clock font may arrive late
  window.addEventListener('resize', function () { setTimeout(fitBigDate, 100); });

  function miniMonth() {
    var now = new Date(), ms = new Date(now.getFullYear(), now.getMonth(), 1), gs = mondayOf(ms);
    var c = state.monthCache[monthKey(ms)], events = c ? c.events : state.events, today = ymd(now);
    // One square: today's date as a big number filling it, with the month grid laid over the top.
    // Two digits for every date (05, 22) so all dates look the same and fill the square alike.
    var html = '<div class="pi-card pi-cal"><div class="pi-today" aria-hidden="true"><span class="pt-num">' + pad(now.getDate()) + '</span></div>' +
      '<div class="pi-month"><div class="pi-head">' + esc(ms.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })) + '</div><div class="pi-grid">';
    for (var k = 0; k < 7; k++) html += '<b>' + esc(addDays(gs, k).toLocaleDateString(undefined, { weekday: 'narrow' })) + '</b>';
    var weeks = Math.ceil((((ms.getDay() + 6) % 7) + new Date(ms.getFullYear(), ms.getMonth() + 1, 0).getDate()) / 7);
    for (var i = 0; i < weeks * 7; i++) {
      var d = addDays(gs, i), inMonth = d.getMonth() === ms.getMonth();
      var evs = inMonth && mode() !== 'local' ? eventsOnDay(events, d) : [];
      html += '<span class="' + (inMonth ? '' : 'out') + (ymd(d) === today ? ' ring' : '') + '">' + d.getDate() +
        (evs.length ? '<i style="--c:' + safeColor(evs[0].color) + '"></i>' : '') + '</span>';
    }
    return html + '</div></div></div>';
  }

  // Keep this month's events loaded for the photo-mode calendar (at most one request per 10 min).
  var thisMonthLoading = false;
  function ensureThisMonth() {
    if (mode() !== 'google' || thisMonthLoading || !(settings.photoInfo || {}).calendar) return;
    var now = new Date(), ms = new Date(now.getFullYear(), now.getMonth(), 1), key = monthKey(ms), c = state.monthCache[key];
    if (c && Date.now() - c.at < 10 * 60e3) return;
    thisMonthLoading = true;
    api('events', { from: mondayOf(ms).toISOString(), days: 42 })
      .then(function (j) { state.monthCache[key] = { at: Date.now(), events: j.events || [] }; renderPhotoInfo(); })
      .catch(function () { /* the coming week from the dashboard still shows */ })
      .then(function () { thisMonthLoading = false; });
  }

  // Show as many forecast days as fit beside the clock; hide the rest whole (never cut in half).
  function fitWeatherDays() {
    var card = document.querySelector('#photoWeather .pw');
    if (!card) return;
    var days = card.querySelectorAll('.pw-day');
    for (var i = 0; i < days.length; i++) days[i].hidden = false;
    for (var j = days.length - 1; j > 0 && card.scrollWidth > card.clientWidth + 1; j--) days[j].hidden = true;
  }
  window.addEventListener('resize', function () { setTimeout(fitWeatherDays, 120); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fitWeatherDays(); });

  function photoWeatherHtml() {
    if (!lastWeather || !String(settings.weatherCity || '').trim()) return '';
    var w = lastWeather.w, c = w.current || {}, d = w.daily || {}, info = wmo(c.weather_code, c.is_day !== 0);
    var hi = d.temperature_2m_max, lo = d.temperature_2m_min, codes = d.weather_code, days = d.time || [];
    var html = '<div class="pi-card pw"><div class="pw-now"><span class="pw-icon">' + icon(info.i) + '</span>' +
      '<span class="pw-temp">' + Math.round(c.temperature_2m) + '°</span><span class="pw-text"><b>' + esc(info.t) + '</b>' +
      '<small>' + (hi ? 'H ' + Math.round(hi[0]) + '° · L ' + Math.round(lo[0]) + '° · ' : '') + esc(lastWeather.g.name) + '</small></span></div>';
    if (days.length > 1) {
      html += '<div class="pw-days">';
      for (var i = 1; i < Math.min(days.length, 6); i++) {
        var di = wmo(codes[i], true), dd = parseYmd(days[i]);
        html += '<div class="pw-day"><span class="pw-dn">' + esc(dd.toLocaleDateString(undefined, { weekday: 'short' })) + '</span>' +
          '<span class="pw-di">' + icon(di.i) + '</span><span class="pw-hl"><b>' + Math.round(hi[i]) + '°</b><small>' + Math.round(lo[i]) + '°</small></span></div>';
      }
      html += '</div>';
    }
    return html + '</div>';
  }

  // ---- Photo mode cards: small see-through summaries along the top of the photo ----------
  function renderPhotoInfo() {
    var box = $('photoInfo');
    var pi = settings.photoInfo || {}, cards = [];
    function card(title, rows) {
      if (!rows.length) return '';
      return '<div class="pi-card"><div class="pi-head">' + esc(title) + '</div>' + rows.map(function (r) {
        return '<div class="pi-row"' + (r.c ? ' style="--c:' + r.c + '"' : '') + '>' +
          (r.t ? '<span class="pi-time">' + esc(r.t) + '</span>' : '') + '<span class="pi-text">' + esc(r.x) + '</span></div>';
      }).join('') + '</div>';
    }
    if (pi.events && mode() !== 'local') {
      var rows = [];
      buildAgenda().some(function (b, i) {
        b.items.forEach(function (it) {
          if (rows.length >= 3) return;
          var ev = it.ev, when = ev.allDay ? 'All day' : it.now ? 'Now' : fmtTime(new Date(ev.start));
          if (i === 1) when = 'Tmrw ' + (ev.allDay ? '' : when);
          else if (i > 1) when = b.date.toLocaleDateString(undefined, { weekday: 'short' }) + (ev.allDay ? '' : ' ' + when);
          rows.push({ t: when.trim(), x: ev.title, c: safeColor(ev.color) });
        });
        return rows.length >= 3;
      });
      cards.push(card('Coming up', rows));
    }
    if (pi.todos) {
      cards.push(card('To-do', todos().filter(function (t) { return !t.done; })
        .map(function (t) { return { x: t.title }; })));
    }
    if (pi.meals) {
      var n = nextMealSlots(new Date()), day = state.meals[n.date] || {};
      cards.push(card(n.label === 'Today' ? 'Next meals' : 'Tomorrow', n.slots.filter(function (s) { return day[s]; })
        .map(function (s) { return { t: SLOT_NAME[s].replace('Evening snack', 'Snack'), x: day[s] }; })));
    }
    if (pi.water !== false) cards.push('<div class="pi-card"><div class="pi-head">Water</div>' + waterMeter() + '</div>');
    // Events, to-do, meals and water stack down the left; the month calendar sits on its own at the right.
    var left = cards.join('');
    var html = (left ? '<div class="pi-left">' + left + '</div>' : '') + (pi.calendar ? miniMonth() : '');
    if (box.innerHTML !== html) box.innerHTML = html;
    fitBigDate();
    // Weather: bottom-left corner, opposite the clock — now, then the next five days' high / low.
    var wbox = $('photoWeather'), whtml = pi.weather ? photoWeatherHtml() : '';
    if (wbox.innerHTML !== whtml) wbox.innerHTML = whtml;
    body.classList.toggle('pw-on', !!whtml);
    fitWeatherDays();
    body.classList.toggle('pi-on', !!html);
  }

  // ---- Calendar editing -------------------------------------------------------
  // Only single-day, non-repeating events are edited here; everything else says
  // "change it in Google Calendar" so a one-date form can't damage it.
  function isEditable(ev) {
    if (!ev || ev.recurring || mode() === 'local') return false;
    if (mode() === 'google' && !ev.calendarId) return false; // older backend
    if (ev.allDay) {
      var next = ymd(addDays(parseYmd(ev.startDate), 1));
      return !ev.endDate || ev.endDate === next;
    }
    var s = new Date(ev.start), e = new Date(ev.end);
    return ymd(s) === ymd(e) || (ymd(addDays(s, 1)) === ymd(e) && e.getHours() === 0 && e.getMinutes() === 0);
  }
  function hm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  // Calendars for new events, with the default one (config.js → defaultCalendar, e.g. "Family") first.
  function orderedCalendars() {
    var cals = (state.calendars || []).slice();
    var want = String(settings.defaultCalendar || '').trim().toLowerCase();
    if (!want) return cals;
    var i = -1;
    cals.forEach(function (c, k) { if (i < 0 && String(c.name).toLowerCase() === want) i = k; });
    if (i < 0) cals.forEach(function (c, k) { if (i < 0 && String(c.name).toLowerCase().indexOf(want) === 0) i = k; });
    if (i > 0) cals.unshift(cals.splice(i, 1)[0]);
    return cals;
  }

  var eventForm = null; // { ev } while the add/edit form is open
  function openEventForm(opts) {
    if (mode() === 'local') { toast('Connect your Google account in Settings first'); return; }
    var ev = opts.ev || null, now = new Date();
    var date = ev ? (ev.allDay ? ev.startDate : ymd(new Date(ev.start))) : (opts.date || ymd(now));
    var allDay = ev ? !!ev.allDay : false;
    var start, end;
    if (ev && !ev.allDay) { start = hm(new Date(ev.start)); end = hm(new Date(ev.end)); }
    else {
      var h = date === ymd(now) ? Math.min(now.getHours() + 1, 22) : 9;
      start = pad(h) + ':00'; end = pad(h + 1) + ':00';
    }
    eventForm = { ev: ev };
    var cals = orderedCalendars();
    var calPick = !ev && cals.length > 1
      ? '<div class="field"><span>Calendar</span>' + seg('cal', cals.slice(0, 4).map(function (c) { return [c.id, esc(c.name)]; }), cals[0].id) + '</div>'
      : '';
    openModal(
      '<h3>' + (ev ? 'Edit event' : 'New event') + '</h3>' +
      '<form id="eventForm" autocomplete="off" onsubmit="return false">' +
      '<label class="field"><span>Title</span><input class="input" id="evTitle" maxlength="200" placeholder="e.g. Dinner with friends" value="' + esc(ev ? ev.title : '') + '" data-autofocus></label>' +
      '<div class="grid2">' +
      '<label class="field"><span>Date</span><input class="input" type="date" id="evDate" value="' + date + '"></label>' +
      '<div class="field"><span>All day</span>' + seg('allday', [['0', 'No'], ['1', 'Yes']], allDay ? '1' : '0') + '</div>' +
      '<label class="field ev-time-field"' + (allDay ? ' hidden' : '') + '><span>Starts</span><input class="input" type="time" id="evStart" value="' + start + '"></label>' +
      '<label class="field ev-time-field"' + (allDay ? ' hidden' : '') + '><span>Ends</span><input class="input" type="time" id="evEnd" value="' + end + '"></label>' +
      '</div>' +
      '<label class="field"><span>Location (optional)</span><input class="input" id="evLocation" maxlength="200" value="' + esc(ev ? ev.location || '' : '') + '"></label>' +
      calPick +
      '<div class="btn-row"><button type="button" class="btn focusable" data-action="close">Cancel</button>' +
      '<button type="button" class="btn primary focusable" data-action="event-save">' + icon('check') + 'Save</button></div>' +
      '</form>');
  }

  function saveEventFromForm() {
    var title = $('evTitle').value.trim(), date = $('evDate').value;
    var allDay = segValue('allday') === '1';
    var start = $('evStart').value, end = $('evEnd').value, location = $('evLocation').value.trim();
    if (!title) { toast('Give the event a title'); Nav.focus($('evTitle')); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Pick a date'); Nav.focus($('evDate')); return; }
    if (!allDay && (!start || !end)) { toast('Pick a start and end time'); return; }
    var ev = eventForm && eventForm.ev;
    var firstCal = orderedCalendars()[0];
    var cal = ev ? ev.calendarId : (segValue('cal') || (firstCal && firstCal.id) || '');
    closeModal();
    var m = mode();
    if (m === 'demo') { demoSaveEvent(ev, cal, title, date, allDay, start, end, location); return; }
    toast('Saving…');
    api(ev ? 'event.update' : 'event.add', {
      cal: cal, id: ev ? ev.id : undefined, title: title, date: date,
      allDay: allDay ? 1 : 0, start: allDay ? undefined : start, end: allDay ? undefined : end, location: location
    })
      .then(function () { toast(ev ? 'Event updated' : 'Event added to Google Calendar'); afterCalendarChange(); })
      .catch(function (err) { toast('Couldn’t save — ' + err.message, 6000); });
  }

  var deleteArmedAt = 0;
  function deleteEventFromDetail(btn) {
    var ev = ui.detailEvent;
    if (!ev) return;
    if (Date.now() - deleteArmedAt > 4000) { // first press asks, second press deletes
      deleteArmedAt = Date.now();
      btn.classList.add('armed');
      btn.textContent = 'Press again to delete';
      return;
    }
    deleteArmedAt = 0;
    closeModal();
    if (mode() === 'demo') {
      state.events = state.events.filter(function (x) { return x !== ev; });
      renderAll(); toast('Event deleted');
      return;
    }
    toast('Deleting…');
    api('event.delete', { cal: ev.calendarId, id: ev.id })
      .then(function () { toast('Event deleted'); afterCalendarChange(); })
      .catch(function (err) { toast('Couldn’t delete — ' + err.message, 6000); });
  }

  function afterCalendarChange() {
    state.monthCache = {};
    loadDashboard();
    if (ui.page === 'month') loadMonth(true);
  }

  function demoSaveEvent(ev, calId, title, date, allDay, start, end, location) {
    var cal = (state.calendars || []).filter(function (c) { return c.id === (calId || (ev && ev.calendarId)); })[0] || {};
    var target = ev || { id: 'demo' + Date.now(), calendarId: cal.id, calendar: cal.name || 'Family', color: cal.color || '#8e24aa', description: '' };
    target.title = title; target.location = location; target.allDay = allDay;
    if (allDay) {
      target.startDate = date; target.endDate = ymd(addDays(parseYmd(date), 1)); delete target.start; delete target.end;
    } else {
      var s = parseYmd(date), e = parseYmd(date), sp = start.split(':'), ep = end.split(':');
      s.setHours(+sp[0], +sp[1]); e.setHours(+ep[0], +ep[1]);
      if (e <= s) e = addDays(e, 1);
      target.start = s.toISOString(); target.end = e.toISOString(); delete target.startDate; delete target.endDate;
    }
    if (!ev) state.events.push(target);
    renderAll();
    toast(ev ? 'Event updated (demo)' : 'Event added (demo)');
  }

  function openEvent(idx) { openEventDetail(state.events[idx]); }

  function openEventDetail(ev) {
    if (!ev) return;
    ui.detailEvent = ev;
    deleteArmedAt = 0;
    var when;
    if (ev.allDay) {
      var s = parseYmd(ev.startDate), e = addDays(parseYmd(ev.endDate || ev.startDate), -1);
      var o = { weekday: 'long', day: 'numeric', month: 'long' };
      when = s.toLocaleDateString(undefined, o) + (e > s ? ' – ' + e.toLocaleDateString(undefined, o) : '') + ' · All day';
    } else {
      var st = new Date(ev.start), en = new Date(ev.end);
      when = st.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + fmtTime(st) + ' – ' +
        (ymd(st) === ymd(en) ? '' : en.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' ') + fmtTime(en);
    }
    openModal(
      '<h3>' + esc(ev.title) + '</h3>' +
      '<div class="detail-line">' + icon('clock') + esc(when) + '</div>' +
      (ev.location ? '<div class="detail-line">' + icon('pin') + esc(ev.location) + '</div>' : '') +
      (ev.calendar ? '<div class="detail-line"><span style="color:' + safeColor(ev.color) + '">' + icon('calendar') + '</span>' + esc(ev.calendar) + '</div>' : '') +
      (ev.description ? '<p class="body-text">' + esc(ev.description) + '</p>' : '') +
      (mode() !== 'local' && !isEditable(ev) ? '<p class="hint">' + (ev.recurring ? 'Repeating event' : 'Multi-day event') + ' — change it in Google Calendar.</p>' : '') +
      '<div class="btn-row">' +
      (isEditable(ev)
        ? '<button class="btn focusable danger" data-action="event-delete">' + icon('x') + 'Delete</button>' +
          '<button class="btn focusable" data-action="event-edit">Edit</button>'
        : '') +
      '<button class="btn primary focusable" data-action="close" data-autofocus>Close</button></div>');
  }

  // ------------------------------------------------------------------ to-do
  var localTodos = lsGet(LS.todos, []);
  var pendingTodoRender = false;

  function todos() { return mode() === 'local' ? localTodos : state.tasks; }
  function saveLocal() { lsSet(LS.todos, localTodos); }

  function visibleTodos() {
    var cutoff = Date.now() - 24 * 3600e3;
    if (mode() === 'local') {
      var before = localTodos.length;
      localTodos = localTodos.filter(function (t) { return !t.done || !t.completed || new Date(t.completed).getTime() > cutoff; });
      if (localTodos.length !== before) saveLocal();
    }
    return todos().filter(function (t) {
      return !t.done || !t.completed || new Date(t.completed).getTime() > cutoff;
    }).sort(function (a, b) {
      if (!!a.done !== !!b.done) return a.done ? 1 : -1;
      if (a.done) return (b.completed || '') > (a.completed || '') ? 1 : -1;
      var ad = a.due || '9999', bd = b.due || '9999';
      if (ad !== bd) return ad < bd ? -1 : 1;
      var ap = a.position || a.created || '', bp = b.position || b.created || '';
      return ap < bp ? -1 : ap > bp ? 1 : 0;
    });
  }

  function dueLabel(due) {
    if (!due) return '';
    var today = ymd(new Date()), tomorrow = ymd(addDays(new Date(), 1));
    if (due < today) return '<span class="todo-due overdue">Overdue</span>';
    if (due === today) return '<span class="todo-due">Today</span>';
    if (due === tomorrow) return '<span class="todo-due">Tomorrow</span>';
    return '<span class="todo-due">' + esc(parseYmd(due).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })) + '</span>';
  }

  function updateTodoSub() {
    var left = todos().filter(function (t) { return !t.done; }).length;
    $('todoSub').textContent = (left ? left + ' left' : 'All done') + (mode() === 'local' ? ' · saved on this TV' : '');
  }

  function renderTodos(force) {
    var el = $('todoList');
    // Don't reshuffle the list under the user's focus — wait until they leave it.
    if (!force && el.contains(document.activeElement)) { pendingTodoRender = true; updateTodoSub(); return; }
    pendingTodoRender = false;
    var list = visibleTodos(), html = '';
    if (!list.length) {
      html = '<div class="empty"><strong>All clear</strong>Nothing on the list. Choose <em>Add task</em>' +
        (mode() === 'google' ? ', or add one in Google Tasks on your phone.' : ' to add one.') + '</div>';
    }
    // Open tasks first, then a "Completed" section (cleared automatically after 24 hours).
    var open = list.filter(function (t) { return !t.done; }), done = list.filter(function (t) { return t.done; });
    open.forEach(function (t) { html += todoRow(t); });
    if (done.length) {
      html += '<div class="todo-section">Completed · ' + done.length + '<span>clears after 24 h</span></div>';
      done.forEach(function (t) { html += todoRow(t); });
    }
    rerender(el, html);
    updateTodoSub();
  }

  function todoRow(t) {
    return '<div class="todo-row">' +
      '<button class="todo focusable' + (t.done ? ' done' : '') + '" data-action="toggle" data-id="' + esc(t.id) + '" data-key="t:' + esc(t.id) + '">' +
      '<span class="check">' + icon('check') + '</span><span class="todo-title">' + esc(t.title) + '</span>' + (t.done ? '' : dueLabel(t.due)) + '</button>' +
      '<button class="todo-del focusable" data-action="delete" data-id="' + esc(t.id) + '" data-key="d:' + esc(t.id) + '" aria-label="Delete">' + icon('x') + '</button>' +
      '</div>';
  }

  // Completed tasks older than 24 hours are deleted for good (in Google Tasks too).
  var purging = {};
  function purgeOldDoneTasks() {
    var cutoff = Date.now() - 24 * 3600e3, m = mode();
    if (m === 'local') return; // local list is already trimmed in visibleTodos()
    var old = state.tasks.filter(function (t) {
      return t.done && t.completed && new Date(t.completed).getTime() < cutoff && !purging[t.id];
    });
    if (!old.length) return;
    state.tasks = state.tasks.filter(function (t) { return old.indexOf(t) < 0; });
    if (m !== 'google') return;
    old.forEach(function (t) {
      purging[t.id] = true;
      // Quietly ignore failures: another screen may already have deleted it.
      api('task.delete', { id: t.id }).catch(function () { /* ignore */ });
    });
  }

  document.addEventListener('focusin', function (e) {
    if (pendingTodoRender && !$('todoList').contains(e.target)) renderTodos();
  });

  function findTodo(id) {
    var l = todos();
    for (var i = 0; i < l.length; i++) if (String(l[i].id) === String(id)) return l[i];
    return null;
  }

  function toggleTodo(btn) {
    var t = findTodo(btn.getAttribute('data-id'));
    if (!t) return;
    t.done = !t.done;
    t.completed = t.done ? new Date().toISOString() : '';
    // Move it to (or out of) the Completed section now, keeping the highlight at the same
    // place in the list so several tasks can be ticked in a row with the remote.
    var list = $('todoList'), had = list.contains(document.activeElement);
    var buttons = list.querySelectorAll('.todo'), pos = Array.prototype.indexOf.call(buttons, btn);
    renderTodos(true);
    if (had) {
      var now = list.querySelectorAll('.todo');
      if (now.length) Nav.focus(now[Math.min(Math.max(pos, 0), now.length - 1)]);
    }
    var m = mode();
    if (m === 'local') { saveLocal(); return; }
    if (m === 'demo') return;
    api('task.toggle', { id: t.id, done: t.done ? 1 : 0 })
      .then(function (j) { if (j.tasks) { state.tasks = j.tasks; renderTodos(); } })
      .catch(function (err) {
        t.done = !t.done;
        renderTodos(true);
        toast('Couldn’t update task — ' + err.message, 5000);
      });
  }

  // First press on a ✕ arms it ("Delete?"), a second press within 3.5 s confirms.
  var armedTimer;
  function confirmDelete(btn) {
    if (btn.classList.contains('armed')) return true;
    btn.classList.add('armed');
    btn.innerHTML = icon('x') + 'Delete?';
    clearTimeout(armedTimer);
    armedTimer = setTimeout(function () {
      if (document.contains(btn)) { btn.classList.remove('armed'); btn.innerHTML = icon('x'); }
    }, 3500);
    return false;
  }
  // After deleting a row, keep the highlight on a neighbouring row.
  function focusNeighbour(btn, fallback) {
    var row = btn.closest('.todo-row');
    var next = row && (row.nextElementSibling || row.previousElementSibling);
    Nav.focus(next && next.querySelector('.todo') ? next.querySelector('.todo') : fallback);
  }

  function deleteTodo(btn) {
    if (!confirmDelete(btn)) return;
    var id = btn.getAttribute('data-id'), m = mode();
    focusNeighbour(btn, document.querySelector('[data-action="add-task"]'));
    if (m === 'local') {
      localTodos = localTodos.filter(function (t) { return String(t.id) !== id; });
      saveLocal(); renderTodos(true); return;
    }
    var backup = state.tasks.slice();
    state.tasks = state.tasks.filter(function (t) { return String(t.id) !== id; });
    renderTodos(true);
    if (m === 'demo') return;
    api('task.delete', { id: id })
      .then(function (j) { if (j.tasks) { state.tasks = j.tasks; renderTodos(); } })
      .catch(function (err) { state.tasks = backup; renderTodos(true); toast('Couldn’t delete — ' + err.message, 5000); });
  }

  function openAddTask() {
    openModal(
      '<h3>New task</h3>' +
      '<p class="lead">Press OK on the box to type with the on-screen keyboard' +
      (mode() === 'google' ? ', or add tasks straight in Google Tasks on your phone.' : '.') + '</p>' +
      '<form id="taskForm" autocomplete="off" onsubmit="return false">' +
      '<label class="field"><span>Task</span><input class="input" id="taskTitle" name="taskTitle" maxlength="200" placeholder="e.g. Buy milk" data-autofocus></label>' +
      '<label class="field"><span>Due</span></label>' +
      '<div class="seg" style="margin-bottom:1.3rem">' +
      '<button type="button" class="btn focusable" data-action="seg" data-name="due" data-val="" aria-pressed="true">No date</button>' +
      '<button type="button" class="btn focusable" data-action="seg" data-name="due" data-val="' + ymd(new Date()) + '" aria-pressed="false">Today</button>' +
      '<button type="button" class="btn focusable" data-action="seg" data-name="due" data-val="' + ymd(addDays(new Date(), 1)) + '" aria-pressed="false">Tomorrow</button>' +
      '</div>' +
      '<div class="btn-row"><button type="button" class="btn focusable" data-action="close">Cancel</button>' +
      '<button type="button" class="btn primary focusable" data-action="submit-task">' + icon('plus') + 'Add task</button></div>' +
      '</form>');
  }

  function segValue(name, root) {
    var b = (root || sheet).querySelector('[data-action="seg"][data-name="' + name + '"][aria-pressed="true"]');
    return b ? b.getAttribute('data-val') : '';
  }

  function submitTask() {
    var input = $('taskTitle');
    var title = input ? input.value.trim() : '';
    if (!title) { toast('Type a task first'); if (input) Nav.focus(input); return; }
    var due = segValue('due');
    closeModal();
    var m = mode();
    if (m === 'local') {
      localTodos.push({ id: 'l' + Date.now(), title: title, done: false, due: due, created: new Date().toISOString() });
      saveLocal(); renderTodos(true); toast('Task added');
      return;
    }
    var temp = { id: 'tmp' + Date.now(), title: title, done: false, due: due, position: '99999999999999999999' };
    state.tasks.push(temp);
    renderTodos(true);
    toast('Task added');
    if (m === 'demo') return;
    api('task.add', { title: title, due: due })
      .then(function (j) { if (j.tasks) { state.tasks = j.tasks; renderTodos(); } })
      .catch(function (err) {
        state.tasks = state.tasks.filter(function (t) { return t !== temp; });
        renderTodos(true);
        toast('Couldn’t add task — ' + err.message, 5000);
      });
  }

  // Enter inside a text box: only acts once the user has actually typed something,
  // because on Android TV the OK button on a text box is what opens the keyboard.
  document.addEventListener('input', function (e) { e.target._edited = true; });
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (!(e.key === 'Enter' || e.keyCode === 13) || !t || !t.classList || !t.classList.contains('input')) return;
    if (!t._edited) return;
    e.preventDefault();
    t._edited = false;
    if (t.id === 'taskTitle') submitTask();
    else if (t.id === 'mealText') saveMealFromModal();
    else if (t.id === 'groceryText') submitGrocery();
    else Nav.move('down');
  });

  // ------------------------------------------------------------------ pages
  var ui = { page: 'home', monthOffset: 0, weekOffset: 0 };
  var PAGE_NAMES = ['home', 'month', 'meals', 'music', 'radio', 'settings'];
  var pageLoadTimer = null;

  function showPage(name, force) {
    if (PAGE_NAMES.indexOf(name) < 0) name = 'home';
    if (name === ui.page && !force) return;
    ui.page = name;
    var pages = document.querySelectorAll('.page');
    for (var i = 0; i < pages.length; i++) {
      var off = pages[i].getAttribute('data-page') !== name;
      pages[i].hidden = off;
    }
    var tabs = document.querySelectorAll('.tab');
    for (var j = 0; j < tabs.length; j++) {
      if (tabs[j].getAttribute('data-page') === name) tabs[j].setAttribute('aria-current', 'page');
      else tabs[j].removeAttribute('aria-current');
    }
    PAGE_NAMES.forEach(function (p) { body.classList.toggle('on-' + p, p === name); });
    if (name === 'home') { renderCalendar(); renderTodos(); renderNextMeals(); }
    if (name === 'month') renderMonth();
    if (name === 'meals') { renderMealsPage(); renderGroceries(); }
    if (name === 'settings') renderSettings();
    if (name === 'music') { sp.takeSince = Date.now(); renderMusic(); }
    if (name === 'radio') renderRadio();
    // Fetch only once the highlight stops on a window, not for every tab passed on the way.
    clearTimeout(pageLoadTimer);
    pageLoadTimer = setTimeout(function () {
      if (ui.page === 'month') loadMonth();
      if (ui.page === 'meals') ensureWeekLoaded();
      if (ui.page === 'music') { spLoadLists(); if (spConnected()) spBegin(); else if (!MOBILE) spTake(false); }
    }, 350);
  }

  function goToPage(name, focusTab) {
    showPage(name);
    if (focusTab) Nav.focus(document.querySelector('.tab[data-page="' + ui.page + '"]'));
  }

  // Highlighting a window tab with the arrows opens it straight away — no OK press needed.
  document.addEventListener('focusin', function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('tab')) showPage(t.getAttribute('data-page'));
  });

  function mondayOf(d) {
    var x = startOfDay(d);
    return addDays(x, -((x.getDay() + 6) % 7)); // Monday = start of week
  }

  // ------------------------------------------------------------------ meals
  var SLOTS = ['breakfast', 'lunch', 'snack', 'dinner'];
  var SLOT_NAME = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Evening snack', dinner: 'Dinner' };

  // Before 10am: today's breakfast + lunch. 10am–9pm: evening snack + dinner. After 9pm: tomorrow's breakfast + lunch.
  function nextMealSlots(now) {
    var h = now.getHours();
    if (h < 10) return { date: ymd(now), label: 'Today', slots: ['breakfast', 'lunch'] };
    if (h < 21) return { date: ymd(now), label: 'Today', slots: ['snack', 'dinner'] };
    return { date: ymd(addDays(now, 1)), label: 'Tomorrow', slots: ['breakfast', 'lunch'] };
  }

  function renderNextMeals() {
    var n = nextMealSlots(new Date()), day = state.meals[n.date] || {};
    $('nextMealsSub').textContent = n.label;
    rerender($('nextMeals'), n.slots.map(function (s) {
      var text = day[s] || '';
      return '<button class="meal-tile focusable" data-action="meal" data-date="' + n.date + '" data-slot="' + s + '" data-key="nm:' + s + '">' +
        '<span class="meal-slot">' + SLOT_NAME[s] + '</span>' +
        '<span class="meal-dish' + (text ? '' : ' empty') + '">' + esc(text || 'Not planned yet') + '</span></button>';
    }).join(''));
  }

  function weekStart() { return addDays(mondayOf(new Date()), ui.weekOffset * 7); }

  function renderMealsPage() {
    var ws = weekStart(), we = addDays(ws, 6), today = ymd(new Date());
    var range = ws.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' – ' +
      we.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    var label = ui.weekOffset === 0 ? 'This week' : ui.weekOffset === 1 ? 'Next week' : ui.weekOffset === -1 ? 'Last week' : 'Week';
    $('weekTitle').textContent = label + ' · ' + range;
    var html = '<div></div>' + SLOTS.map(function (s) { return '<div class="mt-head">' + SLOT_NAME[s] + '</div>'; }).join('');
    for (var i = 0; i < 7; i++) {
      var d = addDays(ws, i), key = ymd(d), isToday = key === today, day = state.meals[key] || {};
      html += '<div class="mt-day' + (isToday ? ' today' : '') + '"><b>' + esc(d.toLocaleDateString(undefined, { weekday: 'short' })) +
        '</b><small>' + esc(d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })) + '</small></div>';
      SLOTS.forEach(function (s) {
        var text = day[s] || '';
        html += '<button class="mt-cell focusable' + (isToday ? ' today' : '') + (text ? '' : ' empty') + '" data-action="meal" data-date="' + key +
          '" data-slot="' + s + '" data-label="' + SLOT_NAME[s] + '" data-key="mt:' + key + ':' + s + '"><span>' + esc(text || '+ Add') + '</span></button>';
      });
    }
    rerender($('mealTable'), html);
  }

  // Fetch the shown week from the sheet if we don't have it yet (weeks beyond the 2 the dashboard loads).
  function ensureWeekLoaded() {
    if (mode() !== 'google') return;
    var ws = weekStart(), missing = false;
    for (var i = 0; i < 7; i++) if (!state.mealDates[ymd(addDays(ws, i))]) missing = true;
    if (!missing) return;
    api('meals', { from: ymd(ws), days: 7 })
      .then(function (j) { mergeMeals(j.meals); if (ui.page === 'meals') renderMealsPage(); renderNextMeals(); })
      .catch(function (err) { toast('Meals: ' + err.message, 5000); });
  }

  function openMealEdit(date, slot) {
    var cur = (state.meals[date] || {})[slot] || '';
    var d = parseYmd(date);
    openModal(
      '<h3>' + SLOT_NAME[slot] + '</h3>' +
      '<p class="lead">' + esc(d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })) +
      ' · press OK on the box to type</p>' +
      '<form autocomplete="off" onsubmit="return false">' +
      '<label class="field"><span>Dish</span><input class="input" id="mealText" maxlength="120" placeholder="e.g. Poha and chai" value="' + esc(cur) + '"' +
      ' data-date="' + date + '" data-slot="' + slot + '" data-autofocus></label>' +
      '<div class="btn-row">' +
      (cur ? '<button type="button" class="btn focusable" data-action="meal-clear">Clear</button>' : '') +
      '<button type="button" class="btn focusable" data-action="close">Cancel</button>' +
      '<button type="button" class="btn primary focusable" data-action="meal-save">Save</button></div></form>');
  }

  function saveMealFromModal(clear) {
    var input = $('mealText');
    if (!input) return;
    var date = input.getAttribute('data-date'), slot = input.getAttribute('data-slot');
    var text = clear ? '' : input.value.trim();
    closeModal();
    setMeal(date, slot, text);
  }

  function setMeal(date, slot, text) {
    var m = mode();
    var day = state.meals[date] || (state.meals[date] = { breakfast: '', lunch: '', snack: '', dinner: '' });
    var old = day[slot] || '';
    if (old === text) return;
    day[slot] = text;
    renderNextMeals();
    if (ui.page === 'meals') renderMealsPage();
    if (m === 'local') { lsSet(LS.meals, state.meals); return; }
    if (m === 'demo') return;
    api('meal.set', { date: date, slot: slot, text: text })
      .catch(function (err) {
        day[slot] = old;
        renderNextMeals();
        if (ui.page === 'meals') renderMealsPage();
        toast('Couldn’t save meal — ' + err.message, 5000);
      });
  }

  // ------------------------------------------------------------------ groceries
  function saveLocalGroceries() { if (mode() === 'local') lsSet(LS.groceries, state.groceries); }

  function renderGroceries() {
    var list = state.groceries, html = '';
    if (!list.length) {
      html = '<div class="empty"><strong>Nothing to buy</strong>Choose <em>Add item</em>' +
        (mode() === 'google' ? ', or add to the Groceries tab of the shared sheet on your phone.' : '.') + '</div>';
    }
    list.forEach(function (g) {
      html += '<div class="todo-row">' +
        '<button class="todo focusable' + (g.done ? ' done' : '') + '" data-action="g-toggle" data-id="' + esc(g.id) + '" data-key="g:' + esc(g.id) + '">' +
        '<span class="check">' + icon('check') + '</span><span class="todo-title">' + esc(g.item) + '</span></button>' +
        '<button class="todo-del focusable" data-action="g-delete" data-id="' + esc(g.id) + '" data-key="gd:' + esc(g.id) + '" aria-label="Delete">' + icon('x') + '</button>' +
        '</div>';
    });
    rerender($('groceryList'), html);
    var left = list.filter(function (g) { return !g.done; }).length;
    $('grocerySub').textContent = list.length ? (left ? left + ' to buy' : 'All bought') : '';
  }

  function findGrocery(id) {
    for (var i = 0; i < state.groceries.length; i++) if (String(state.groceries[i].id) === String(id)) return state.groceries[i];
    return null;
  }

  // Run a grocery change on the sheet; on failure put the list back and say so.
  function syncGroceries(action, params, backup, failMsg) {
    var m = mode();
    if (m === 'local') { saveLocalGroceries(); return; }
    if (m === 'demo') return;
    api(action, params)
      .then(function (j) { if (j.groceries) { state.groceries = j.groceries; renderGroceries(); } })
      .catch(function (err) { state.groceries = backup; renderGroceries(); toast(failMsg + ' — ' + err.message, 5000); });
  }

  function toggleGrocery(btn) {
    var g = findGrocery(btn.getAttribute('data-id'));
    if (!g) return;
    var backup = JSON.parse(JSON.stringify(state.groceries));
    g.done = !g.done;
    renderGroceries();
    syncGroceries('grocery.toggle', { id: g.id, done: g.done ? 1 : 0 }, backup, 'Couldn’t update item');
  }

  function deleteGrocery(btn) {
    if (!confirmDelete(btn)) return;
    var id = btn.getAttribute('data-id');
    focusNeighbour(btn, document.querySelector('[data-action="add-grocery"]'));
    var backup = state.groceries.slice();
    state.groceries = state.groceries.filter(function (g) { return String(g.id) !== id; });
    renderGroceries();
    syncGroceries('grocery.delete', { id: id }, backup, 'Couldn’t delete item');
  }

  function clearTickedGroceries() {
    var backup = state.groceries.slice();
    var before = state.groceries.length;
    state.groceries = state.groceries.filter(function (g) { return !g.done; });
    if (state.groceries.length === before) { toast('Nothing ticked yet'); return; }
    renderGroceries();
    toast('Cleared ' + (before - state.groceries.length) + ' ticked item' + (before - state.groceries.length > 1 ? 's' : ''));
    syncGroceries('grocery.clear', {}, backup, 'Couldn’t clear items');
  }

  function openAddGrocery() {
    openModal(
      '<h3>Add to groceries</h3>' +
      '<p class="lead">Press OK on the box to type' + (mode() === 'google' ? ' — or add it in the shared sheet on your phone.' : '.') + '</p>' +
      '<form autocomplete="off" onsubmit="return false">' +
      '<label class="field"><span>Item</span><input class="input" id="groceryText" maxlength="120" placeholder="e.g. Milk 2L" data-autofocus></label>' +
      '<div class="btn-row"><button type="button" class="btn focusable" data-action="close">Cancel</button>' +
      '<button type="button" class="btn primary focusable" data-action="submit-grocery">' + icon('plus') + 'Add</button></div></form>');
  }

  function submitGrocery() {
    var input = $('groceryText');
    var item = input ? input.value.trim() : '';
    if (!item) { toast('Type an item first'); if (input) Nav.focus(input); return; }
    closeModal();
    var backup = state.groceries.slice();
    state.groceries.push({ id: 'tmp' + Date.now(), item: item, done: false });
    renderGroceries();
    toast('Added ' + item);
    syncGroceries('grocery.add', { item: item }, backup, 'Couldn’t add item');
  }

  // ------------------------------------------------------------------ music (Spotify)
  // Needs Spotify Premium. Sound comes out of one of two places, picked with "Plays on":
  //   • here: Spotify's Web Playback SDK inside this page. It needs DRM (Widevine) in the browser, so in
  //     Fully Kiosk "Enable DRM protected content" has to be on, and some TV boxes can't do it at all;
  //   • any other Spotify Connect device on the account, for example the TV's own Spotify app running
  //     behind Fully Kiosk. This page is then only the remote control.
  // Sign-in happens on a phone, because the TV remote can't type into Spotify's login page. The phone
  // leaves the login with the Apps Script backend for up to an hour and the TV collects it (and deletes it).
  // The login and the client ID are only ever kept in localStorage: the repo is public.
  var SP_SCOPES = 'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state ' +
    'user-read-currently-playing playlist-read-private playlist-read-collaborative user-library-read';
  var SP_TAKE_EVERY = 8e3, SP_TAKE_FOR = 20 * 60e3; // how often / how long the open Music window asks for a phone's login
  var sp = {
    access: '', exp: 0, refreshing: null,
    lists: null, listsAt: 0, listsError: '',
    now: null,        // { playing, uri, title, artist, art, ctx, deviceId, deviceName, shuffle }
    player: null, hereId: '', hereError: '', loading: false, connectAt: 0,
    startedKey: '',   // tile started from this page: Liked Songs has no address of its own to recognise it by
    quietUntil: 0,    // just paused for the radio: ignore late "still playing" news
    busy: false, takeSince: 0
  };

  function spLogin() { return DEMO ? { client: 'demo', refresh: 'demo' } : lsGet(LS.spotify, {}); }
  function spConnected() { return !!spLogin().refresh; }
  function spSaveLogin(client, refresh) { lsSet(LS.spotify, { client: client, refresh: refresh }); }
  function spRedirect() { return location.origin + location.pathname.replace(/index\.html$/, ''); }

  // ---- Login (PKCE: no secret is needed in the page)
  function spForm(params) {
    return fetch('https://accounts.spotify.com/api/token', { method: 'POST', body: new URLSearchParams(params) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (r.ok) return j;
          var e = new Error(j.error_description || j.error || 'Spotify answered ' + r.status);
          e.code = j.error;
          throw e;
        });
      });
  }
  function spToken() {
    if (DEMO) return Promise.resolve('demo');
    if (sp.access && Date.now() < sp.exp) return Promise.resolve(sp.access);
    if (sp.refreshing) return sp.refreshing;
    var l = spLogin();
    if (!l.refresh) return Promise.reject(new Error('Spotify isn’t connected'));
    sp.refreshing = spForm({ grant_type: 'refresh_token', refresh_token: l.refresh, client_id: l.client }).then(function (j) {
      sp.refreshing = null;
      sp.access = j.access_token; sp.exp = Date.now() + (j.expires_in - 120) * 1000;
      if (j.refresh_token) spSaveLogin(l.client, j.refresh_token); // the old one stops working
      return sp.access;
    }, function (e) {
      sp.refreshing = null;
      if (e.code === 'invalid_grant') { // Spotify logins last 6 months, then someone has to sign in again
        spDisconnect();
        toast('The Spotify login has run out. Connect it again from your phone', 8000);
      }
      throw e;
    });
    return sp.refreshing;
  }
  function spApi(method, path, data, again) {
    return spToken().then(function (t) {
      return fetch('https://api.spotify.com/v1' + path, {
        method: method, cache: 'no-store',
        headers: Object.assign({ Authorization: 'Bearer ' + t }, data ? { 'Content-Type': 'application/json' } : {}),
        body: data ? JSON.stringify(data) : undefined
      });
    }).then(function (r) {
      if (r.status === 401 && !again) { sp.access = ''; return spApi(method, path, data, true); }
      return r.text().then(function (txt) {
        var j = null;
        try { j = txt ? JSON.parse(txt) : null; } catch (e) { /* some player calls answer with plain text */ }
        if (r.ok) return j;
        var e = new Error(r.status === 429 ? 'Spotify is busy, try again in a minute' : (j && j.error && j.error.message) || 'Spotify answered ' + r.status);
        e.status = r.status;
        throw e;
      });
    });
  }

  function spRandom(n) {
    var a = crypto.getRandomValues(new Uint8Array(n)), s = '';
    for (var i = 0; i < n; i++) s += String.fromCharCode(a[i]);
    return spB64(s);
  }
  function spB64(s) { return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }

  function openSpotifySetup() {
    var saved = spLogin().client || '';
    openModal(
      '<h3>Connect Spotify</h3>' +
      '<ol class="sp-steps"><li>Open <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a>, sign in and press <b>Create app</b>. Any name will do.</li>' +
      '<li>As the <b>Redirect URI</b>, paste exactly:<br><span class="tag-link">' + esc(spRedirect()) + '</span></li>' +
      '<li>Tick <b>Web API</b> and <b>Web Playback SDK</b>, then save.</li>' +
      '<li>Copy the app’s <b>Client ID</b> into this box.</li></ol>' +
      '<form autocomplete="off" onsubmit="return false">' +
      '<label class="field"><span>Client ID</span><input class="input" id="spClient" maxlength="64" spellcheck="false" data-noshift value="' + esc(saved) + '"></label>' +
      '<div class="btn-row"><button type="button" class="btn focusable" data-action="close">Cancel</button>' +
      '<button type="button" class="btn focusable" data-action="sp-login" data-for="here">Use on this device</button>' +
      (mode() === 'google' ? '<button type="button" class="btn primary focusable" data-action="sp-login" data-for="tv">Connect the TV</button>' : '') +
      '</div></form>');
  }
  function spStartLogin(forTv) {
    var client = (($('spClient') || {}).value || '').trim();
    if (!/^[0-9a-f]{32}$/i.test(client)) { toast('The Client ID is 32 letters and numbers. Copy it from your Spotify app’s page', 5000); return; }
    // Ask the backend first: finding out after signing in that it is too old would waste the login.
    (forTv ? api('spotify.ready') : Promise.resolve()).then(function () {
      var verifier = spRandom(48), st = spRandom(12);
      return crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)).then(function (h) {
        lsSet(LS.spotifyAuth, { verifier: verifier, state: st, client: client, forTv: forTv, at: Date.now() });
        location.href = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
          response_type: 'code', client_id: client, scope: SP_SCOPES, redirect_uri: spRedirect(), state: st,
          code_challenge_method: 'S256', code_challenge: spB64(String.fromCharCode.apply(null, new Uint8Array(h)))
        });
      });
    }).catch(function (e) {
      toast(/unknown action/i.test(e.message) ? 'First update Code.gs in Apps Script and deploy a new version' : 'Couldn’t start: ' + e.message, 8000);
    });
  }
  // Back from Spotify's login page: …/ManiBoard/?code=…&state=…
  function spFinishLogin() {
    var q = new URLSearchParams(location.search), a = lsGet(LS.spotifyAuth, null);
    if (!q.get('state') || !(q.get('code') || q.get('error'))) return;
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
    localStorage.removeItem(LS.spotifyAuth);
    showPage('music');
    if (!a || a.state !== q.get('state')) { toast('That Spotify sign-in was started somewhere else. Please try again', 6000); return; }
    if (q.get('error')) { toast('Spotify wasn’t connected', 5000); return; }
    toast('Connecting Spotify…', 15000);
    spForm({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: spRedirect(), client_id: a.client, code_verifier: a.verifier })
      .then(function (j) {
        if (!a.forTv) { spSaveLogin(a.client, j.refresh_token); spBegin(); toast('Spotify is connected'); return; }
        return api('spotify.put', { client: a.client, token: j.refresh_token }).then(function () {
          openModal('<h3>Now look at the TV</h3><p class="lead">Open the <b>Spotify</b> window on the TV within an hour. It connects by itself in a few seconds.</p>' +
            '<div class="btn-row"><button type="button" class="btn primary focusable" data-action="close">Done</button></div>');
        });
      })
      .catch(function (e) { toast('Couldn’t connect Spotify: ' + e.message, 8000); });
  }
  // TV: collect the login a phone left with the backend.
  function spTake(asked) {
    if (spConnected() || sp.busy || mode() !== 'google') return;
    sp.busy = true;
    api('spotify.take').then(function (j) {
      sp.busy = false;
      if (j.spotify) { spSaveLogin(j.spotify.client, j.spotify.token); spBegin(); toast('Spotify is connected'); }
      else if (asked) toast('Nothing yet. Start on your phone', 4000);
    }, function (e) {
      sp.busy = false;
      if (asked) toast(/unknown action/i.test(e.message) ? 'First update Code.gs in Apps Script and deploy a new version' : e.message, 6000);
    });
  }
  function spDisconnect() {
    if (sp.player) { try { sp.player.disconnect(); } catch (e) { /* ignore */ } }
    lsSet(LS.spotify, { client: spLogin().client || '' }); // the client ID stays, so only the sign-in has to be repeated
    sp.access = ''; sp.lists = null; sp.listsAt = 0; sp.now = null; sp.player = null; sp.hereId = ''; sp.hereError = '';
    if (ui.page === 'music') renderMusic(); else updateMusicNow();
  }
  function spBegin() { // connected: get the player ready, so that ManiBoard also shows up in the phone's Spotify app
    if (DEMO || !spConnected()) return;
    if (!MOBILE || ui.page === 'music') spLoadPlayer();
    if (ui.page === 'music') { renderMusic(); spLoadLists(); spPoll(); }
  }

  // ---- The player inside this page
  function spLoadPlayer() {
    if (sp.player || sp.loading) return;
    if (window.Spotify && window.Spotify.Player) { spMakePlayer(); return; }
    sp.loading = true;
    window.onSpotifyWebPlaybackSDKReady = function () { sp.loading = false; if (spConnected()) spMakePlayer(); };
    var sc = document.createElement('script');
    sc.src = 'https://sdk.scdn.co/spotify-player.js';
    sc.onerror = function () { sp.loading = false; sc.remove(); }; // offline: tried again when the window is opened
    document.head.appendChild(sc);
  }
  function spMakePlayer() {
    var p = sp.player = new window.Spotify.Player({
      name: MOBILE ? 'ManiBoard (phone)' : 'ManiBoard', volume: 1,
      getOAuthToken: function (cb) { spToken().then(cb, function () { /* already reported */ }); }
    });
    function failed(e) { sp.hereId = ''; sp.hereError = e.message || 'unknown'; updateMusicNow(); }
    p.addListener('ready', function (d) { sp.hereId = d.device_id; sp.hereError = ''; updateMusicNow(); });
    p.addListener('not_ready', function () { sp.hereId = ''; updateMusicNow(); });
    p.addListener('initialization_error', failed); // no DRM in this browser
    p.addListener('authentication_error', failed);
    p.addListener('account_error', function () { failed({ message: 'premium' }); toast('Spotify says this account isn’t Premium', 6000); });
    p.addListener('playback_error', function (e) { toast('Spotify couldn’t play that here: ' + e.message, 6000); });
    p.addListener('autoplay_failed', function () { toast('Press Play to start the music', 5000); });
    p.addListener('player_state_changed', function (s) {
      if (!s) { // moved to another device, or stopped
        if (sp.now && sp.now.deviceId === sp.hereId) { spSetNow(null); setTimeout(spPoll, 1000); }
        return;
      }
      var t = s.track_window.current_track;
      spSetNow({
        playing: !s.paused, uri: t && t.uri, title: t && t.name, artist: spArtists(t), art: spArt(t && t.album && t.album.images, 300),
        ctx: s.context && s.context.uri, deviceId: sp.hereId, deviceName: 'here', shuffle: s.shuffle
      });
    });
    sp.connectAt = Date.now();
    p.connect();
  }

  // After a night's sleep, or a start before the Wi-Fi was up, the player has dropped its connection.
  function spReconnect() {
    if (!sp.player || sp.hereId || sp.hereError || Date.now() - sp.connectAt < 5000) return;
    sp.connectAt = Date.now();
    sp.player.connect();
  }
  setInterval(function () { if (!document.hidden && navigator.onLine !== false) spReconnect(); }, 60e3);

  // ---- What is playing
  function spArtists(t) { return ((t && t.artists) || []).map(function (a) { return a.name; }).join(', '); }
  function spArt(images, want) { // the smallest cover that is still big enough; playlists give no sizes for own covers
    var best = '';
    (images || []).forEach(function (i, n) { if (!n || !i.width || i.width >= want) best = i.url; });
    return best;
  }
  function spIsHere(n) { return !!(n && sp.hereId && n.deviceId === sp.hereId); }
  function spSetNow(n) {
    if (n && n.playing && Date.now() < sp.quietUntil) n.playing = false;
    if (n && n.playing && spIsHere(n) && radio.cur) radioClear(); // started from the phone's Spotify app
    var before = sp.now;
    sp.now = n;
    if (ui.page === 'music' && (!before || !n || before.ctx !== n.ctx || before.playing !== n.playing)) renderMusic();
    else updateMusicNow();
  }
  function spPoll() {
    if (DEMO || !spConnected() || (spIsHere(sp.now) && sp.now.playing)) return; // the player in this page reports by itself
    spApi('GET', '/me/player').then(function (j) {
      if (!j || !j.device) { spSetNow(null); return; }
      var t = j.item || {};
      spSetNow({
        playing: !!j.is_playing, uri: t.uri, title: t.name, artist: spArtists(t) || (t.show && t.show.name) || '',
        art: spArt((t.album && t.album.images) || t.images, 300),
        ctx: j.context && j.context.uri, deviceId: j.device.id, deviceName: j.device.name, shuffle: j.shuffle_state
      });
    }, function () { /* offline or busy: keep what is shown */ });
  }
  var spTicks = 0;
  setInterval(function () {
    if (document.hidden || DEMO) return;
    var open = ui.page === 'music' && !body.classList.contains('photo-mode');
    spTicks++;
    if (spConnected()) { if (open || (sp.now && sp.now.playing && spTicks % 4 === 0)) spPoll(); } // in the background, now and then
    else if (open && !MOBILE && Date.now() - sp.takeSince < SP_TAKE_FOR) spTake(false);
  }, SP_TAKE_EVERY);

  // ---- The tiles
  function spLoadLists() {
    if (DEMO) { sp.lists = DEMO_PLAYLISTS; renderMusic(); return; }
    if (!spConnected() || Date.now() - sp.listsAt < 5 * 60e3) return;
    sp.listsAt = Date.now();
    spApi('GET', '/me/playlists?limit=50').then(function (j) {
      sp.listsError = '';
      sp.lists = (j.items || []).filter(Boolean).map(function (p) { return { uri: p.uri, name: p.name, art: spArt(p.images, 300) }; });
      if (ui.page === 'music') renderMusic();
    }, function (e) {
      sp.listsAt = 0; sp.listsError = e.message;
      if (ui.page === 'music') renderMusic();
    });
  }
  function spTile(key, name, art, ic) {
    var n = sp.now, on = n && n.uri && (key === 'liked' ? sp.startedKey === 'liked' && !/^spotify:(playlist|album|artist|show):/.test(n.ctx || '') : n.ctx === key);
    return '<button class="mtile focusable' + (on ? ' playing' : '') + '" data-action="sp-play" data-id="' + esc(key) + '" data-key="sp:' + esc(key) + '">' +
      '<span class="mthumb">' + (art ? '<img src="' + esc(art) + '" alt="">' : icon(ic)) + '</span>' +
      '<span class="mname">' + esc(name) + '</span></button>';
  }
  function renderMusic() {
    var on = spConnected(), html = '';
    if (!on) {
      html = '<div class="sp-connect"><h3>Play your Spotify here</h3>' + (MOBILE || mode() !== 'google'
        ? '<p class="lead">You need Spotify Premium. It takes about five minutes, once.</p><button class="btn primary focusable" data-action="sp-setup" data-key="sp:setup">Connect Spotify</button>'
        : '<p class="lead">Do this once, on your phone: open ManiBoard there, go to the Spotify window and press <b>Connect Spotify</b>. Leave this window open, and it connects by itself.</p>' +
          '<button class="btn primary focusable" data-action="sp-take" data-key="sp:take">Check now</button>') + '</div>';
    } else if (sp.lists) {
      html = spTile('liked', 'Liked Songs', '', 'heart') + sp.lists.map(function (p) { return spTile(p.uri, p.name, p.art, 'music'); }).join('');
    } else {
      html = '<div class="empty">' + (sp.listsError ? 'Couldn’t load your playlists: ' + esc(sp.listsError) : 'Loading your playlists…') + '</div>';
    }
    document.querySelector('.music-now').hidden = !on;
    rerender($('musicGrid'), html);
    $('musicSub').textContent = on && sp.lists ? 'Your playlists' + (DEMO ? ' · demo' : '') : '';
    updateMusicNow();
  }
  function updateMusicNow() {
    var n = sp.now, where = spChosen(), tg = $('musicToggle');
    $('musicTitle').textContent = (n && n.title) || 'Pick a playlist below';
    $('musicArtist').textContent = (n && n.artist) || '\u00a0';
    $('musicState').textContent = !n || !n.uri ? 'Nothing playing' : n.playing ? 'Playing' : 'Paused';
    if (tg.getAttribute('data-on') !== String(!!(n && n.playing))) {
      tg.setAttribute('data-on', String(!!(n && n.playing)));
      tg.innerHTML = n && n.playing ? icon('pause') + 'Pause' : icon('play') + 'Play';
    }
    $('musicShuffle').setAttribute('aria-pressed', String(!!(n && n.shuffle)));
    $('musicWhere').textContent = 'Plays on: ' + (where ? where.name : MOBILE ? 'this phone' : 'this screen');
    var art = (n && n.art) || '', box = $('musicArt');
    if (box.getAttribute('data-src') !== art) {
      box.setAttribute('data-src', art);
      box.innerHTML = art ? '<img src="' + esc(art) + '" alt="">' : icon('music');
    }
    var note = $('musicNote');
    note.hidden = !(sp.hereError && !where);
    note.textContent = 'This browser can’t play Spotify by itself. In Fully Kiosk, turn on Advanced Web Settings → Enable DRM protected content, then reload. ' +
      'Or open the Spotify app on the TV once, come back, and choose it under “Plays on”.';
  }
  // Only sound made by this page would be cut off by a reload.
  function musicIsPlaying() { return !!(sp.now && sp.now.playing && spIsHere(sp.now)); }

  // ---- Buttons
  function spChosen() { return lsGet(LS.spotifyDevice, null); } // { id, name }, or null = this page
  function spWake() { try { if (sp.player) sp.player.activateElement(); } catch (e) { /* ignore */ } } // must run inside the key press
  function spTarget() {
    var c = spChosen();
    if (!c) {
      return spHereReady(Date.now() + 10e3);
    }
    return spFindDevice(c).then(function (id) {
      if (id) return id;
      // After a night switched off, the TV's Spotify app isn't running. Fully Kiosk can start it, then come back here.
      if (!spStartTvApp(c)) throw new Error('Spotify isn’t running on ' + c.name + '. Open the Spotify app there, then try again');
      toast('Starting Spotify on the TV…', 25000);
      return spWaitDevice(c, Date.now() + 25e3);
    });
  }
  function spFindDevice(c) {
    return spApi('GET', '/me/player/devices').then(function (j) { // ids can change, so fall back to the name
      var l = j.devices || [], d = l.filter(function (x) { return x.id === c.id; })[0] || l.filter(function (x) { return x.name === c.name; })[0];
      return d ? d.id : '';
    });
  }
  function spWaitDevice(c, until) {
    return new Promise(function (ok) { setTimeout(ok, 2000); }).then(function () { return spFindDevice(c); }).then(function (id) {
      if (id) return id;
      if (Date.now() > until) throw new Error('Spotify didn’t start on ' + c.name + '. Try once more');
      return spWaitDevice(c, until);
    });
  }
  // Needs Fully Kiosk's JavaScript Interface (PLUS). False when it isn't there or the device isn't this TV.
  function spStartTvApp(c) {
    if (/^(speaker|smartphone|computer|tablet|automobile)$/i.test(c.type || '')) return false;
    try {
      if (!window.fully || !window.fully.startApplication || !window.fully.bringToForeground) return false;
      window.fully.startApplication('com.spotify.tv.android');
      window.fully.bringToForeground(5000); // ms
      return true;
    } catch (e) { return false; }
  }
  function spHereReady(until) { // the player needs a few seconds after the page opens
    if (sp.hereId) return Promise.resolve(sp.hereId);
    if (sp.hereError) {
      openSpotifyDevices();
      return Promise.reject(new Error('This browser can’t play Spotify by itself. Choose another device'));
    }
    if (Date.now() > until) return Promise.reject(new Error('Spotify isn’t ready yet. Try again in a few seconds'));
    spLoadPlayer();
    spReconnect();
    return new Promise(function (ok) { setTimeout(ok, 300); }).then(function () { return spHereReady(until); });
  }
  function spFail(e) { toast(e.status === 403 ? 'Spotify didn’t allow that: ' + e.message : e.message, 6000); }
  function spAfter() { setTimeout(spPoll, 700); }

  function musicPlay(key) {
    if (sp.busy) return;
    var n = sp.now;
    if (n && n.uri && (n.ctx === key || (key === 'liked' && document.querySelector('.mtile.playing[data-id="liked"]')))) { musicToggle(); return; } // the playing tile: pause / resume
    if (DEMO) {
      var d = DEMO_PLAYLISTS.filter(function (p) { return p.uri === key; })[0];
      sp.startedKey = key; radioClear();
      spSetNow({ playing: true, uri: 'demo', title: 'First song', artist: d ? d.name : 'Liked Songs', art: '', ctx: d ? key : '', deviceId: 'demo', shuffle: false });
      return;
    }
    spWake();
    radioClear(); sp.quietUntil = 0; sp.busy = true;
    toast('Starting…', 6000);
    spTarget().then(function (id) {
      var what = key === 'liked' ? spLiked() : Promise.resolve({ context_uri: key });
      return what.then(function (data) { return spApi('PUT', '/me/player/play?device_id=' + encodeURIComponent(id), data); });
    }).then(function () {
      sp.busy = false; sp.startedKey = key;
      $('toast').classList.remove('show');
      spAfter();
    }, function (e) { sp.busy = false; spFail(e); });
  }
  function spLiked() { // the newest 100: Spotify has no address for "Liked Songs" that apps may play
    var get = function (o) { return spApi('GET', '/me/tracks?limit=50&offset=' + o); };
    return get(0).then(function (a) {
      return (a.next ? get(50) : Promise.resolve({ items: [] })).then(function (b) {
        var uris = a.items.concat(b.items).map(function (i) { return i.track && i.track.uri; }).filter(Boolean);
        if (!uris.length) throw new Error('There are no Liked Songs yet');
        return { uris: uris };
      });
    });
  }
  function spSend(method, path) {
    if (DEMO) return;
    spWake();
    spApi(method, path).then(spAfter, spFail);
  }
  function spPause() {
    if (DEMO) { sp.now.playing = false; renderMusic(); return; }
    spSend('PUT', '/me/player/pause?device_id=' + encodeURIComponent(sp.now.deviceId));
  }
  function musicToggle() {
    var n = sp.now;
    if (!n || !n.uri) { toast('Pick a playlist below'); return; }
    if (n.playing) { spPause(); return; }
    radioClear(); sp.quietUntil = 0;
    if (DEMO) { n.playing = true; renderMusic(); return; }
    spWake();
    spTarget().then(function (id) { // carries on where it was, on the chosen device
      return n.deviceId === id ? spApi('PUT', '/me/player/play?device_id=' + encodeURIComponent(id))
        : spApi('PUT', '/me/player', { device_ids: [id], play: true });
    }).then(spAfter, spFail);
  }
  function musicSkip(way) { if (sp.now && sp.now.uri) spSend('POST', '/me/player/' + way + '?device_id=' + encodeURIComponent(sp.now.deviceId)); else toast('Pick a playlist below'); }
  function musicShuffle() {
    var n = sp.now;
    if (!n || !n.uri) { toast('Pick a playlist first'); return; }
    n.shuffle = !n.shuffle;
    updateMusicNow();
    spSend('PUT', '/me/player/shuffle?state=' + n.shuffle + '&device_id=' + encodeURIComponent(n.deviceId));
  }
  // The radio starts: be quiet, but leave a phone or speaker in another room alone.
  function musicHush() {
    var n = sp.now, c = spChosen();
    if (!n || !n.playing || !(DEMO || spIsHere(n) || (c && (c.id === n.deviceId || c.name === n.deviceName)))) return;
    sp.quietUntil = Date.now() + 5000;
    spPause();
    n.playing = false;
  }

  function openSpotifyDevices() {
    var html = function (list) {
      var c = spChosen(), row = function (id, name, on, type) {
        return '<button type="button" class="btn focusable" data-action="sp-device" data-id="' + esc(id) + '" data-name="' + esc(name) + '" data-type="' + esc(type || '') + '" aria-pressed="' + on + '">' + (on ? icon('check') : '') + esc(name) + '</button>';
      };
      return '<h3>Play Spotify on</h3><div class="sp-devices">' +
        (sp.hereError ? '' : row('', MOBILE ? 'This phone' : 'This screen (ManiBoard)', !c)) +
        (list || []).filter(function (d) { return d.id && d.id !== sp.hereId && !d.is_restricted; }).map(function (d) { return row(d.id, d.name, !!c && (c.id === d.id || c.name === d.name), d.type); }).join('') + '</div>' +
        '<p class="lead">' + (list ? 'Is the TV’s own Spotify app missing? Open it once, come back here and look again.' : 'Looking for devices…') + '</p>' +
        '<div class="btn-row"><button type="button" class="btn danger focusable" data-action="sp-disconnect">Disconnect Spotify</button>' +
        '<button type="button" class="btn focusable" data-action="close">Close</button></div>';
    };
    openModal(html(null));
    if (DEMO) { openModal(html([{ id: 'd1', name: 'Living room TV' }])); return; }
    var stillOpen = function () { return !modal.hidden && sheet.querySelector('.sp-devices'); };
    spApi('GET', '/me/player/devices').then(function (j) { if (stillOpen()) openModal(html(j.devices || [])); }, function (e) { if (stillOpen()) spFail(e); });
  }
  function spPickDevice(id, name, type) {
    if (id) lsSet(LS.spotifyDevice, { id: id, name: name, type: type }); else localStorage.removeItem(LS.spotifyDevice);
    var n = sp.now, to = id || sp.hereId;
    closeModal();
    updateMusicNow();
    if (!DEMO && n && n.playing && to && n.deviceId !== to) { // music is on: move it over
      spWake();
      spApi('PUT', '/me/player', { device_ids: [to], play: true }).then(spAfter, spFail);
    }
  }

  // If anything ever puts the highlight inside an iframe (Spotify's player adds one), take it back: the
  // remote's keys would otherwise go there and the dashboard would stop responding.
  window.addEventListener('blur', function () {
    setTimeout(function () {
      var a = document.activeElement;
      if (a && a.tagName === 'IFRAME') { try { a.blur(); window.focus(); } catch (e) { /* ignore */ } Nav.focusDefault(); }
    }, 0);
  });

  // ------------------------------------------------------------------ radio
  // Live stations from js/stations.js, played by a plain Audio object, so it keeps going in the other
  // windows and in photo mode. Radio is live: "stop" drops the connection and "play" joins again now.
  // Only one of Music and Radio plays at a time.
  var RADIO_TRIES = 4, RADIO_WAIT = 15e3;
  var radio = { cur: null, state: 'stopped', audio: null, live: false, tries: 0, timer: null };

  function radioIsPlaying() { return radio.state === 'playing' || radio.state === 'connecting'; }
  function soundIsPlaying() { return musicIsPlaying() || radioIsPlaying(); }
  function findStation(id) {
    return (window.MANIBOARD_STATIONS || []).filter(function (s) { return s.id === id; })[0] || null;
  }

  // Favourites are station ids, saved on this device, in the order they were added.
  function radioFavs() { return lsGet(LS.radioFavs, []); }
  function isRadioFav(s) { return radioFavs().indexOf(s.id) >= 0; }

  // Under the name: the song that's on now, or else the station's note.
  function radioSub(s) {
    var song = radioSongOf(s);
    return song ? '<span class="rsong">' + esc(song) + '</span>' : '<span class="rnote">' + esc(s.note) + '</span>';
  }
  function radioTile(s, section) { // a favourite is listed twice, so the section is part of its key
    var on = radio.cur === s && radioIsPlaying();
    return '<button class="rtile focusable' + (on ? ' playing' : '') + '" data-action="radio-play" data-id="' + esc(s.id) + '" data-key="ra:' + section + ':' + esc(s.id) + '">' +
      '<span class="rhead">' + (on ? icon('stop') : '') + '<span class="rname">' + esc(s.name) + '</span>' + (s.ads ? '<span class="rads">Ads?</span>' : '') + '</span>' +
      '<span class="rsub">' + radioSub(s) + '</span></button>';
  }
  function radioSection(title, list, empty) {
    return '<h3 class="radio-lang">' + title + (list.length ? '' : '<small>' + empty + '</small>') + '</h3>' +
      (list.length ? '<div class="radio-grid">' + list.map(function (s) { return radioTile(s, title); }).join('') + '</div>' : '');
  }
  function renderRadio() {
    var all = window.MANIBOARD_STATIONS || [];
    var html = radioSection('Favourites', radioFavs().map(findStation).filter(Boolean), 'Play a station, then press Favourite above to keep it here.');
    ['Hindi', 'Hindi devotional', 'Sindhi'].forEach(function (lang) {
      html += radioSection(lang, all.filter(function (s) { return s.lang === lang; }), 'No stations');
    });
    rerender($('radioList'), html);
    var busy = radioIsPlaying(), tg = $('radioToggle');
    $('radioTitle').textContent = radio.cur ? radio.cur.name : 'Pick a station below';
    renderRadioSong();
    $('radioState').textContent = { playing: 'On air', connecting: 'Connecting…', failed: 'Not reachable', stopped: radio.cur ? 'Stopped' : 'Nothing playing' }[radio.state];
    tg.innerHTML = icon(busy ? 'stop' : 'play') + (busy ? 'Stop' : 'Play');
    tg.disabled = !radio.cur;
    var fb = $('radioFav'), fav = !!radio.cur && isRadioFav(radio.cur);
    fb.disabled = !radio.cur;
    fb.setAttribute('aria-pressed', String(fav));
    fb.innerHTML = icon('star') + (fav ? 'Remove favourite' : 'Favourite');
  }
  function renderRadioSong() {
    var song = radio.cur && radioIsPlaying() ? radioSongOf(radio.cur) : '';
    $('radioSong').textContent = song ? '♪ ' + song : '\u00a0';
  }
  function setRadioState(s) {
    if (radio.state === s) return;
    radio.state = s;
    if (ui.page === 'radio') renderRadio();
  }

  // ---- What's playing, on every card, so a station can be picked by its song. Asked for in the way each
  // radio host offers. A host not listed here (Lyca, DesiZone, Mahakatha) gives a web page no title.
  var NP_PLAYING = 20e3, NP_OTHERS = 90e3, NP_KEEP = 5 * 60e3, NP_AT_ONCE = 6, ICY_GAP = 16000; // ICY_GAP: bytes of sound before each title on uber.radio and Airtime
  var radioNp = { songs: {}, asked: {}, busy: 0 }; // songs: station id → { t: title, at: when it was heard }

  function radioSongOf(s) { var x = radioNp.songs[s.id]; return x ? x.t : ''; }

  function nowPlayingSource(url) { // → a function returning a promise of a title, or null
    // Where the host tells song and artist apart, the song goes first: a card may have no room for all the artists.
    var m;
    if ((m = /^https:\/\/stream\.zeno\.fm\/(\w+)/.exec(url))) return function () { return readZenoTitle(m[1]); };
    if ((m = /^(https:\/\/[^/]+)\/listen\/(\w+)\//.exec(url))) return function () { // AzuraCast
      return fetchJson(m[1] + '/api/nowplaying/' + m[2], 10000).then(function (j) { return j.now_playing.song.text; });
    };
    if ((m = /^(https:\/\/[^/]+)\/proxy\/(\w+)/.exec(url))) return function () { // Centova Cast
      return fetchJson(m[1] + '/rpc/' + m[2] + '/streaminfo.get', 10000).then(function (j) {
        var t = j.data[0].track;
        return [t.title, t.artist].filter(Boolean).join(' - ');
      });
    };
    if ((m = /\/livestream-redirect\/(\w+)\.aac/.exec(url))) return function () { // Triton (Radio Mirchi)
      return fetch('https://np.tritondigital.com/public/nowplaying?mountName=' + m[1] + '&numberToFetch=1&eventType=track', { cache: 'no-store' })
        .then(function (r) { return r.text(); })
        .then(function (x) {
          var doc = new DOMParser().parseFromString(x, 'text/xml');
          return ['cue_title', 'track_artist_name'].map(function (n) {
            var el = doc.querySelector('property[name="' + n + '"]');
            return el ? el.textContent.trim() : '';
          }).filter(Boolean).join(' - ');
        });
    };
    if (/^https:\/\/drive\.uber\.radio\//.test(url)) return function () {
      return readIcyTitle(url).then(function (t) { return t.replace(/^(.+?) - (.+)$/, '$2 - $1'); }); // always sends "artists - song"
    };
    if (/^https:\/\/\w+\.out\.airtime\.pro\//.test(url)) return function () { return readIcyTitle(url); };
    return null;
  }
  // Zeno's feed says the current title first. It's closed right after: a browser may allow only 6 open feeds
  // for one site, and there are 12 Zeno stations.
  function readZenoTitle(mount) {
    return new Promise(function (resolve, reject) {
      var f = new EventSource('https://api.zeno.fm/mounts/metadata/subscribe/' + mount);
      var timer = setTimeout(function () { f.close(); reject(new Error('timeout')); }, 10000);
      function end(fn, v) { clearTimeout(timer); f.close(); fn(v); }
      f.onmessage = function (e) {
        try { end(resolve, JSON.parse(e.data).streamTitle); } catch (x) { end(reject, x); }
      };
      f.onerror = function () { end(reject, new Error('no feed')); };
    });
  }
  // Opens the stream a second time, reads as far as the first title inside it, and hangs up.
  function readIcyTitle(url) {
    var ctrl = new AbortController(), timer = setTimeout(function () { ctrl.abort(); }, 10000);
    function done() { clearTimeout(timer); ctrl.abort(); }
    return fetch(url, { headers: { 'Icy-MetaData': '1' }, signal: ctrl.signal, cache: 'no-store' }).then(function (r) {
      var reader = r.body.getReader(), skip = ICY_GAP, meta = [], need = -1;
      function next() {
        return reader.read().then(function (c) {
          if (c.done) return '';
          for (var i = 0; i < c.value.length; i++) {
            if (skip) { var jump = Math.min(skip, c.value.length - i); skip -= jump; i += jump - 1; }
            else if (need < 0) need = c.value[i] * 16;
            else meta.push(c.value[i]);
            if (need >= 0 && meta.length >= need) {
              var t = /StreamTitle='([\s\S]*?)';/.exec(new TextDecoder().decode(new Uint8Array(meta)));
              return t ? t[1] : '';
            }
          }
          return next();
        });
      }
      return next();
    }).then(function (t) { done(); return t; }, function (e) { done(); throw e; });
  }
  function cleanSong(t) { // titles are often file names
    if (/^airtime - offline$/i.test(t)) return 'Off air right now'; // Airtime's own words when a station sends nothing
    t = String(t || '').replace(/\.(mp3|m4a|wav)\s*$/i, '').replace(/_+/g, ' ')
      .replace(/^[\s-]*BW\s*-?\s*OFF\w+\s*-?\s*/i, '')     // Bhakti World: " - BW-OFFICIAL- …"
      .replace(/^\s*unknown\s+-\s+/i, '').replace(/\s*\[\w{4}\]\s*$/, '')
      .replace(/\s+/g, ' ').replace(/^[\s.-]+|[\s-]+$/g, '');
    return /[a-z0-9\u0080-\uffff]/i.test(t) && !/^(none|unknown)$/i.test(t) ? t : '';
  }
  function setSong(s, title) {
    var before = radioSongOf(s), t = cleanSong(title);
    radioNp.songs[s.id] = { t: t, at: Date.now() };
    if (t !== before) showSong(s);
  }
  function showSong(s) { // changes only this text: redrawing the list for every title would disturb the highlight
    if (ui.page !== 'radio') return;
    var subs = $('radioList').querySelectorAll('[data-id="' + s.id + '"] .rsub'); // two, for a favourite
    for (var i = 0; i < subs.length; i++) subs[i].innerHTML = radioSub(s);
    if (radio.cur === s) renderRadioSong();
  }
  // Runs every second. Nothing is asked for unless the cards can be seen.
  function checkSongs() {
    if (ui.page !== 'radio' || document.hidden || body.classList.contains('photo-mode')) return;
    var now = Date.now();
    (window.MANIBOARD_STATIONS || []).forEach(function (s) {
      var ask = nowPlayingSource(s.url), x = radioNp.songs[s.id];
      if (!ask) return;
      if (x && now - x.at > NP_KEEP) { delete radioNp.songs[s.id]; showSong(s); } // too old to be true
      var every = radio.cur === s && radioIsPlaying() ? NP_PLAYING : NP_OTHERS;
      if (radioNp.busy >= NP_AT_ONCE || now - (radioNp.asked[s.id] || 0) < every) return;
      radioNp.busy++;
      radioNp.asked[s.id] = now;
      var done = function () { radioNp.busy--; };
      ask().then(function (t) { setSong(s, t); }).then(done, done);
    });
  }
  setInterval(checkSongs, 1000);

  // One Audio object for everything: once a press on the remote has started it, the browser also lets it
  // start again without a press, which reconnecting after a dropped stream needs.
  function dropRadioAudio() {
    clearTimeout(radio.timer);
    var a = radio.audio;
    if (a && radio.live) { radio.live = false; a.pause(); a.removeAttribute('src'); a.load(); } // without this the stream keeps downloading
  }
  function watchRadio() { clearTimeout(radio.timer); radio.timer = setTimeout(retryRadio, RADIO_WAIT); }
  function radioAudio() {
    if (radio.audio) return radio.audio;
    var a = radio.audio = new Audio();
    function live(f) { return function () { if (radio.live) f(); }; }
    a.addEventListener('playing', live(function () {
      clearTimeout(radio.timer);
      setRadioState('playing');
      radio.timer = setTimeout(function () { radio.tries = 0; }, 30e3); // steady again: a later drop gets fresh tries
    }));
    a.addEventListener('waiting', live(watchRadio));
    a.addEventListener('error', live(retryRadio));
    a.addEventListener('ended', live(retryRadio)); // a live stream only "ends" when the connection drops
    return a;
  }
  function connectRadio() {
    dropRadioAudio();
    var a = radioAudio();
    radio.live = true;
    a.src = radio.cur.url;
    watchRadio();
    var pr = a.play();
    if (pr && pr.catch) pr.catch(function (e) {
      if (e.name !== 'NotAllowedError' || !radio.live) return; // anything else also arrives as an error event
      radioStop();
      toast('The browser blocked the sound. In Fully, turn on Web Content Settings → Autoplay Videos', 8000);
    });
  }
  function retryRadio() {
    var s = radio.cur;
    dropRadioAudio();
    if (++radio.tries >= RADIO_TRIES) {
      setRadioState('failed');
      toast(s.name + ' isn’t reachable right now. Try another station', 6000);
      return;
    }
    setRadioState('connecting');
    radio.timer = setTimeout(connectRadio, radio.tries * 1000);
  }

  function radioStart(s) {
    musicHush();
    radio.cur = s; radio.tries = 0; radio.state = 'connecting';
    connectRadio();
    if (ui.page === 'radio') renderRadio();
  }
  function radioStop() { dropRadioAudio(); setRadioState('stopped'); }
  function radioClear() { dropRadioAudio(); radio.cur = null; radio.state = 'stopped'; }
  function radioToggle() {
    if (!radio.cur) return;
    if (radioIsPlaying()) radioStop(); else radioStart(radio.cur);
  }
  function radioFavToggle() {
    var s = radio.cur;
    if (!s) return;
    var had = isRadioFav(s), favs = radioFavs().filter(function (id) { return id !== s.id; });
    if (!had) favs.push(s.id);
    lsSet(LS.radioFavs, favs);
    renderRadio();
    toast(s.name + (had ? ' removed from favourites' : ' added to favourites'));
  }
  function radioPlay(id) {
    var s = findStation(id);
    if (!s) return;
    if (radio.cur === s) radioToggle(); else radioStart(s);
  }

  // ------------------------------------------------------------------ water
  // Every drink is first written to a queue on this device, then sent to the sheet, so a tap on an
  // NFC tag is never lost to a bad connection. Each has its own id, so sending twice counts once.
  // Without a backend the queue simply stays here (and is sent if one is connected later).
  var waterVersion = 0, waterSending = false, waterError = '', waterNote = '';

  function waterQueue() { return lsGet(LS.waterQueue, []); } // re-read each time: a tag opens a second tab
  function waterToday() {
    var today = ymd(new Date()), list = state.water.slice();
    waterQueue().forEach(function (q) {
      list = list.filter(function (w) { return w.id !== q.id; });
      if (q.op === 'add') list.push(q);
    });
    return list.filter(function (w) { return w.date === today; });
  }
  function waterTotal() { return waterToday().reduce(function (n, w) { return n + (+w.ml || 0); }, 0); }
  function waterGoal() { return clamp(+settings.waterGoalMl || 2500, 250, 10000); }
  function waterGlass() { return clamp(+settings.waterGlassMl || 250, 10, 2000); }
  function litres(ml) { return String(Math.round(ml / 10) / 100); }

  function waterMeter() {
    var total = waterTotal(), goal = waterGoal(), pct = Math.min(100, Math.round(total / goal * 100));
    return '<div class="water-now"><b>' + litres(total) + '</b> of ' + litres(goal) + ' L</div>' +
      '<div class="water-bar"><i style="width:' + pct + '%"></i></div>';
  }

  function renderWater() {
    var n = waterToday().length, left = waterGoal() - waterTotal();
    $('waterSub').textContent = left <= 0 ? 'Goal reached' : litres(left) + ' L to go';
    rerender($('waterBody'), waterMeter() +
      '<div class="water-actions"><button class="add-btn focusable" data-action="water-add" data-key="w:add">' + icon('plus') + waterGlass() + ' ml</button>' +
      (n ? '<button class="add-btn focusable" data-action="water-undo" data-key="w:undo">' + icon('undo') + 'Undo last</button>' : '') + '</div>');
    var tap = $('waterTap');
    if (tap) tap.innerHTML = waterTapHtml();
    renderPhotoInfo();
  }

  function queueWater(op) {
    if (mode() === 'demo') {
      state.water = state.water.filter(function (w) { return w.id !== op.id; });
      if (op.op === 'add') state.water.push(op);
    } else {
      var q = waterQueue();
      if (mode() === 'local') { // nothing empties the queue here, so keep only the last week
        var oldest = ymd(addDays(new Date(), -7));
        q = q.filter(function (x) { return x.date >= oldest; });
      }
      q.push(op);
      lsSet(LS.waterQueue, q);
    }
    renderWater();
    flushWater();
  }

  function addWater(ml) {
    var d = new Date();
    queueWater({ op: 'add', id: d.getTime().toString(36) + Math.random().toString(36).slice(2, 7), date: ymd(d), time: hm(d), ml: ml });
  }

  function undoWater() {
    var list = waterToday().sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; }), last = list[list.length - 1];
    if (!last) return;
    waterNote = 'Removed ' + last.ml + ' ml';
    queueWater({ op: 'delete', id: last.id, date: last.date });
    if (modal.hidden) toast(waterNote);
  }

  // Send the queue to the sheet, oldest first. What fails stays queued and goes with the next refresh.
  function flushWater() {
    if (mode() !== 'google' || waterSending) return;
    var q = waterQueue()[0];
    if (!q) return;
    waterSending = true;
    api('water.' + q.op, { id: q.id, date: q.date, time: q.time, ml: q.ml, today: ymd(new Date()) })
      .then(function (j) {
        waterVersion++;
        state.water = j.water || [];
        lsSet(LS.waterQueue, waterQueue().filter(function (x) { return x.id !== q.id || x.op !== q.op; }));
        waterSending = false; waterError = '';
        renderWater();
        flushWater();
      })
      .catch(function (err) {
        waterSending = false;
        var msg = err.message === 'Unknown action' ? 'update Code.gs in Apps Script to save water' : err.message;
        if (msg !== waterError) { waterError = msg; toast('Water not sent yet — ' + msg, 6000); }
        renderWater();
      });
  }

  // ---- NFC tags -----------------------------------------------------------------
  // A tag holds nothing but this page's address with ?water=250. The phone that taps it opens the
  // page, which logs the drink with the settings already saved on that phone (no key on the tag).
  function waterLink(ml) { return location.origin + location.pathname + '?water=' + ml; }

  function waterTapHtml() {
    var m = mode(), status = m === 'local' ? 'Saved on this phone only. Open your ManiBoard setup link once on this phone and it will reach the board.'
      : m === 'demo' ? 'Demo mode' : !waterQueue().length ? 'Saved' : waterError ? 'Not sent yet — ' + waterError + '. It will be tried again.' : 'Saving…';
    return '<h3>' + esc(waterNote) + '</h3>' + waterMeter() + '<p class="lead">' + esc(status) + '</p>' +
      '<div class="btn-row">' + (waterToday().length ? '<button type="button" class="btn focusable" data-action="water-undo">' + icon('undo') + 'Undo last</button>' : '') +
      '<button type="button" class="btn primary focusable" data-action="close" data-autofocus>Done</button></div>';
  }

  function logWaterFromTag() {
    var m = /[?&]water=(\d+)/.exec(location.search);
    if (!m) return;
    // Take it out of the address first, so reloading the page can't log it again.
    var rest = location.search.slice(1).split('&').filter(function (kv) { return !/^water=/.test(kv); }).join('&');
    try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '')); } catch (e) { return; }
    var ml = clamp(+m[1], 10, 2000), last = lsGet(LS.waterTap, 0), now = Date.now();
    if (now - last >= 0 && now - last < 8000) { // phone held on the tag: some read it twice
      waterNote = 'Already counted';
    } else {
      lsSet(LS.waterTap, now);
      waterNote = 'Added ' + ml + ' ml';
      addWater(ml);
    }
    openModal('<div id="waterTap">' + waterTapHtml() + '</div>');
  }

  function openNfcSetup() {
    var glass = waterGlass(), sizes = [150, 200, 250, 500, 750, 1000];
    if (sizes.indexOf(glass) < 0) sizes.unshift(glass);
    openModal('<h3>Set up an NFC tag</h3>' +
      '<p class="lead">Tapping the tag with a phone logs this much water.</p>' +
      '<div class="field"><span>Amount</span>' + seg('tagMl', sizes.map(function (v) { return [String(v), v + ' ml']; }), String(glass)) + '</div>' +
      '<div class="field"><span>Link for the tag</span><div class="tag-link" id="tagLink">' + esc(waterLink(glass)) + '</div>' +
      '<div class="hint">' + ('NDEFReader' in window ? 'Press Write tag, then hold the tag to the back of the phone.'
        : 'This browser can’t write tags. Copy the link and write it as a URL with a free app such as NFC Tools, or open this page in Chrome on Android.') + '</div></div>' +
      '<div class="btn-row"><button type="button" class="btn focusable" data-action="close">Close</button>' +
      '<button type="button" class="btn focusable" data-action="tag-copy">Copy link</button>' +
      ('NDEFReader' in window ? '<button type="button" class="btn primary focusable" data-action="tag-write">Write tag</button>' : '') + '</div>');
  }

  function copyTagLink() {
    var text = $('tagLink').textContent;
    var failed = function () { toast('Couldn’t copy — press and hold the link instead', 5000); };
    if (!navigator.clipboard) { failed(); return; }
    navigator.clipboard.writeText(text).then(function () { toast('Link copied'); }, failed);
  }

  function writeTag(btn) {
    var url = $('tagLink').textContent;
    btn.disabled = true; btn.textContent = 'Hold the tag to the phone…';
    var done = function (msg) {
      toast(msg, 6000);
      if (document.contains(btn)) { btn.disabled = false; btn.textContent = 'Write tag'; }
    };
    var ctrl = new AbortController(), timer = setTimeout(function () { ctrl.abort(); }, 30000);
    new window.NDEFReader().write({ records: [{ recordType: 'url', data: url }] }, { signal: ctrl.signal }).then(function () {
      clearTimeout(timer);
      done('Tag ready. Take it away, then tap it to try');
    }, function (e) {
      clearTimeout(timer);
      done(e.name === 'AbortError' ? 'No tag found — try again' : e.name === 'NotAllowedError' ? 'Allow NFC for this site in Chrome, then try again'
        : e.name === 'NotSupportedError' ? 'This phone has no NFC' : e.name === 'NotReadableError' ? 'Turn on NFC in the phone’s settings' : 'Couldn’t write the tag — ' + e.message);
    });
  }

  // ------------------------------------------------------------------ month calendar
  function monthStart() { var n = new Date(); return new Date(n.getFullYear(), n.getMonth() + ui.monthOffset, 1); }
  function monthKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1); }

  function monthEvents() {
    var m = mode();
    if (m === 'demo') return state.events;
    if (m === 'local') return [];
    var c = state.monthCache[monthKey(monthStart())];
    return c ? c.events : (ui.monthOffset === 0 ? state.events : []);
  }

  function loadMonth(force) {
    if (mode() !== 'google') return;
    var ms = monthStart(), key = monthKey(ms), c = state.monthCache[key];
    if (!force && c && Date.now() - c.at < 10 * 60e3) return; // fresh enough
    api('events', { from: mondayOf(ms).toISOString(), days: 42 })
      .then(function (j) {
        state.monthCache[key] = { at: Date.now(), events: j.events || [] };
        if (ui.page === 'month' && monthKey(monthStart()) === key) renderMonth();
      })
      .catch(function (err) { toast('Month: ' + err.message, 5000); });
  }

  function eventsOnDay(events, d) {
    var s0 = startOfDay(d), s1 = addDays(s0, 1);
    return events.filter(function (ev) {
      if (ev.allDay) {
        var a = parseYmd(ev.startDate), b = parseYmd(ev.endDate || ev.startDate);
        if (b <= a) b = addDays(a, 1);
        return a < s1 && b > s0;
      }
      var st = new Date(ev.start), en = new Date(ev.end);
      return st < s1 && en > s0;
    }).sort(function (x, y) {
      if (!!x.allDay !== !!y.allDay) return x.allDay ? -1 : 1;
      return (x.start || '') < (y.start || '') ? -1 : 1;
    });
  }

  function renderMonth() {
    var ms = monthStart(), gs = mondayOf(ms), today = ymd(new Date()), events = monthEvents();
    $('monthTitle').textContent = ms.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    var dow = '';
    for (var k = 0; k < 7; k++) dow += '<div>' + esc(addDays(gs, k).toLocaleDateString(undefined, { weekday: 'short' })) + '</div>';
    $('monthDow').innerHTML = dow;
    // Landscape cells are wide but short (2 events + "more"); portrait cells are narrow but tall
    // (4 events, names wrap, no time so the name gets the room).
    var portrait = body.classList.contains('portrait'), maxShow = portrait ? 4 : 2, html = '';
    for (var i = 0; i < 42; i++) {
      var d = addDays(gs, i), key = ymd(d), list = eventsOnDay(events, d);
      var cls = (d.getMonth() !== ms.getMonth() ? ' other' : '') + (key === today ? ' today' : '') + (i % 7 >= 5 ? ' weekend' : '');
      html += '<div class="mday focusable' + cls + '" tabindex="0" data-action="day" data-date="' + key + '" data-key="md:' + key + '">' +
        '<div class="mhead"><div class="mnum">' + d.getDate() + '</div>' +
        (!MOBILE && list.length > maxShow ? '<div class="mmore">+' + (list.length - maxShow) + ' more</div>' : '') + '</div>';
      if (MOBILE) { // phones: coloured dots, tap the day for details
        html += '<div class="mdots">' + list.slice(0, 5).map(function (ev) {
          return '<i style="--c:' + safeColor(ev.color) + '"></i>';
        }).join('') + '</div></div>';
        continue;
      }
      list.slice(0, maxShow).forEach(function (ev) {
        html += '<div class="mev" style="--c:' + safeColor(ev.color) + '"><span>' +
          (ev.allDay || portrait ? '' : esc(fmtTime(new Date(ev.start)).replace(/:00(?= )/, '').replace(/ (AM|PM)$/, function (x) { return x.toLowerCase().trim(); })) + ' ') +
          esc(ev.title) + '</span></div>';
      });
      html += '</div>';
    }
    rerender($('monthGrid'), html);
  }

  function openDay(date) {
    var d = parseYmd(date), list = eventsOnDay(monthEvents(), d), rows = '';
    ui.dayEvents = list;
    ui.dayDate = date;
    list.forEach(function (ev, i) {
      var time = ev.allDay ? 'All day' : esc(fmtTime(new Date(ev.start))) + '<small>' + esc(fmtTime(new Date(ev.end))) + '</small>';
      var meta = [ev.location, ev.calendar].filter(Boolean).join(' · ');
      rows += '<div class="event focusable" tabindex="0" data-action="day-event" data-i="' + i + '" style="--c:' + safeColor(ev.color) + '">' +
        '<div class="ev-time">' + time + '</div><div class="ev-bar"></div>' +
        '<div class="ev-main"><div class="ev-title">' + esc(ev.title) + '</div>' + (meta ? '<div class="ev-meta">' + esc(meta) + '</div>' : '') + '</div></div>';
    });
    openModal(
      '<h3>' + esc(d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })) + '</h3>' +
      (rows || '<p class="lead">Nothing on this day.</p>') +
      '<div class="btn-row">' +
      (mode() !== 'local' ? '<button class="btn focusable" data-action="day-add-event">' + icon('plus') + 'Add event</button>' : '') +
      '<button class="btn primary focusable" data-action="close" data-autofocus>Close</button></div>');
  }

  // ------------------------------------------------------------------ settings
  function seg(name, options, current) {
    return '<div class="seg">' + options.map(function (o) {
      return '<button type="button" class="btn focusable" data-action="seg" data-name="' + name + '" data-val="' + o[0] + '" aria-pressed="' + (String(current) === o[0]) + '">' + o[1] + '</button>';
    }).join('') + '</div>';
  }

  // Settings is its own window. Every choice saves the moment it's made (a button press, or
  // leaving a text box), so there is no Save button to reach.
  function renderSettings() {
    var box = $('settingsBody');
    box.innerHTML =
      '<p class="lead">Saved on this TV only. To type, press OK on a box — an on-screen keyboard opens.</p>' +
      '<form id="settingsForm" autocomplete="off" onsubmit="return false">' +
      '<label class="field"><span>Apps Script URL</span><input class="input" name="apiUrl" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(settings.apiUrl || '') + '"></label>' +
      '<div class="grid2">' +
      '<label class="field"><span>Key</span><input class="input" name="apiKey" spellcheck="false" value="' + esc(settings.apiKey || '') + '"></label>' +
      '<label class="field"><span>Weather city</span><input class="input" name="weatherCity" placeholder="e.g. London" value="' + esc(settings.weatherCity || '') + '"></label>' +
      '<label class="field"><span>Seconds per photo</span><input class="input" name="slideSeconds" inputmode="numeric" value="' + esc(settings.slideSeconds) + '"></label>' +
      '<div class="field"><span>Clock</span>' + seg('use24h', [['0', '12-hour'], ['1', '24-hour']], settings.use24h ? '1' : '0') + '</div>' +
      '<div class="field"><span>Temperature</span>' + seg('tempUnit', [['celsius', '°C'], ['fahrenheit', '°F']], settings.tempUnit === 'fahrenheit' ? 'fahrenheit' : 'celsius') + '</div>' +
      '<div class="field"><span>Water goal</span>' + seg('waterGoalMl', withCurrent([1500, 2000, 2500, 3000, 3500], waterGoal(), function (v) { return litres(v) + ' L'; }), String(waterGoal())) + '</div>' +
      '<div class="field"><span>Water per press</span>' + seg('waterGlassMl', withCurrent([150, 200, 250, 500], waterGlass(), function (v) { return v + ' ml'; }), String(waterGlass())) + '</div>' +
      '<div class="field"><span>Photo zoom</span>' + seg('kenBurns', [['1', 'On'], ['0', 'Off']], settings.kenBurns === false ? '0' : '1') + '</div>' +
      '<div class="field"><span>Photo fit</span>' + seg('photoFit', [['fit', 'Whole photo'], ['fill', 'Fill screen']], settings.photoFit === 'fill' ? 'fill' : 'fit') + '</div>' +
      '</div>' +
      '<div class="hint field-hint">Whole photo shows every picture uncropped and unzoomed, with a soft blurred edge filling any gap. Photo zoom only applies to Fill screen.</div>' +
      '<div class="field"><span>Show in photo mode</span><div class="seg">' +
        piToggle('events', 'Events') + piToggle('todos', 'To-do') + piToggle('meals', 'Next meals') + piToggle('water', 'Water') + piToggle('calendar', 'Calendar') + piToggle('weather', 'Weather') + '</div>' +
      '<div class="hint">Small see-through cards on the photo: events, to-do, meals and water top-left, the month calendar top-right, weather bottom-left. OK turns each one on or off.</div></div>' +
      '<div class="field"><span>Water NFC tag</span><div class="seg"><button type="button" class="btn focusable" data-action="nfc-setup">' + icon('drop') + 'Set up a tag</button></div>' +
      '<div class="hint">Do this on your phone. Tapping the tag then logs a drink, and it shows here within about 3 minutes.</div></div>' +
      '<div class="field"><span>Screen</span>' + seg('orientation',
        [['landscape', 'Landscape'], ['portrait-cw', 'Portrait ↻'], ['portrait-ccw', 'Portrait ↺']],
        settings.orientation === 'portrait-cw' || settings.orientation === 'portrait-ccw' ? settings.orientation : 'landscape') +
      '<div class="hint">For a TV on its side. Upside down? Pick the other portrait option.</div></div>' +
      '<div class="field"><span>Auto photo mode</span>' + seg('autoPhotoMinutes', autoPhotoOptions(), String(+settings.autoPhotoMinutes || 0)) +
      '<div class="hint">After this long with no button pressed. Any button brings the dashboard back.</div></div>' +
      '</form>' +
      '<div class="hint app-version">ManiBoard version ' + esc(myVersion || 'local') + ' · updates itself within about 5 minutes of a new release</div>';
    fillIcons(box);
    Nav.prepInputs(box); // no pop-up keyboard until OK is pressed on a text box
    // On the TV every setting is one block: highlight it, OK to change it. For a text box,
    // OK goes straight to typing (the keyboard comes up in the same press).
    if (!MOBILE) {
      var fields = box.querySelectorAll('.field');
      for (var fi = 0; fi < fields.length; fi++) {
        var isText = !!fields[fi].querySelector('input.input');
        if (!fields[fi].querySelector('.seg') && !isText) continue;
        if (isText) fields[fi].setAttribute('data-text', '');
        fields[fi].setAttribute('data-group', '');
        fields[fi].setAttribute('tabindex', '0');
        fields[fi].setAttribute('aria-label', fields[fi].firstChild.textContent);
      }
    }
    box.scrollTop = 0;
  }

  // A text box saves when you leave it (or press Enter on the TV keyboard).
  document.addEventListener('change', function (e) {
    var f = $('settingsForm');
    if (f && f.contains(e.target)) saveSettings();
  });

  // On/off buttons (any mix) for what photo mode shows along the top.
  function piToggle(key, label) {
    var val = (settings.photoInfo || {})[key], on = key === 'water' ? val !== false : !!val; // water shows unless turned off
    return '<button type="button" class="btn focusable" data-action="pi-toggle" data-key="' + key + '" aria-pressed="' + on + '">' +
      icon(on ? 'check' : 'plus') + label + '</button>';
  }

  // Setting choices, plus the current value if it's a custom one from config.js.
  function withCurrent(values, cur, label) {
    if (values.indexOf(cur) < 0) values = values.concat(cur);
    return values.map(function (v) { return [String(v), label(v)]; });
  }

  function autoPhotoOptions() {
    var opts = [['0', 'Off'], ['0.5', '30 sec'], ['2', '2 min'], ['5', '5 min'], ['15', '15 min'], ['30', '30 min']];
    var cur = String(+settings.autoPhotoMinutes || 0);
    var known = opts.some(function (o) { return o[0] === cur; });
    if (!known) opts.push([cur, cur + ' min']); // a custom value set in config.js
    return opts;
  }

  function saveSettings() {
    var f = $('settingsForm');
    if (!f) return;
    var val = function (n) { return f.elements[n].value.trim(); };
    var next = {
      apiUrl: val('apiUrl'),
      apiKey: val('apiKey'),
      weatherCity: val('weatherCity'),
      slideSeconds: clamp(parseInt(val('slideSeconds'), 10) || 30, 5, 3600),
      use24h: segValue('use24h', f) === '1',
      waterGoalMl: +segValue('waterGoalMl', f) || 2500,
      waterGlassMl: +segValue('waterGlassMl', f) || 250,
      tempUnit: segValue('tempUnit', f) || 'celsius',
      kenBurns: segValue('kenBurns', f) !== '0',
      orientation: segValue('orientation', f) || 'landscape',
      autoPhotoMinutes: Math.max(0, parseFloat(segValue('autoPhotoMinutes', f)) || 0),
      photoFit: segValue('photoFit', f) === 'fill' ? 'fill' : 'fit',
      photoInfo: {}
    };
    var pis = f.querySelectorAll('[data-action="pi-toggle"]');
    for (var pi = 0; pi < pis.length; pi++) next.photoInfo[pis[pi].getAttribute('data-key')] = pis[pi].getAttribute('aria-pressed') === 'true';
    var fitChanged = next.photoFit !== (settings.photoFit === 'fill' ? 'fill' : 'fit');
    var rotChanged = next.orientation !== (settings.orientation || 'landscape');
    if (next.apiUrl && !/^https:\/\//i.test(next.apiUrl)) { toast('The Apps Script URL should start with https://'); return; }
    var apiChanged = next.apiUrl !== settings.apiUrl || next.apiKey !== settings.apiKey;
    var weatherChanged = next.weatherCity !== settings.weatherCity || next.tempUnit !== settings.tempUnit;
    var stored = lsGet(LS.settings, {});
    Object.assign(stored, next);
    lsSet(LS.settings, stored);
    Object.assign(settings, next);
    toast('Saved');
    if (rotChanged) { applyOrientation(true); setTimeout(fitBigDate, 100); }
    if ((rotChanged || fitChanged) && show.photos.length) setTimeout(function () { showPhoto(1); }, 300); // refit photo
    renderPhotoInfo();
    tick(true);
    if (weatherChanged) loadWeather();
    if (apiChanged) {
      state.events = []; state.tasks = []; state.updated = null; state.errShown = false;
      state.meals = {}; state.mealDates = {}; state.monthCache = {};
      state.groceries = []; state.water = [];
      if (mode() === 'local') { mergeMeals(objToMealList(lsGet(LS.meals, {}))); state.groceries = lsGet(LS.groceries, []); }
      loadDashboard();
      loadPhotos(true);
    }
    schedulePhoto();
  }

  // ------------------------------------------------------------------ weather (Open-Meteo, no key needed)
  function wmo(code, day) {
    if (code === 0) return { t: 'Clear', i: day ? 'sun' : 'moon' };
    if (code === 1) return { t: 'Mostly clear', i: day ? 'cloudSun' : 'moon' };
    if (code === 2) return { t: 'Partly cloudy', i: day ? 'cloudSun' : 'cloud' };
    if (code === 3) return { t: 'Overcast', i: 'cloud' };
    if (code === 45 || code === 48) return { t: 'Fog', i: 'fog' };
    if (code >= 51 && code <= 57) return { t: 'Drizzle', i: 'rain' };
    if (code >= 61 && code <= 67) return { t: 'Rain', i: 'rain' };
    if (code >= 71 && code <= 77) return { t: 'Snow', i: 'snow' };
    if (code >= 80 && code <= 82) return { t: 'Showers', i: 'rain' };
    if (code === 85 || code === 86) return { t: 'Snow showers', i: 'snow' };
    if (code >= 95) return { t: 'Thunderstorm', i: 'storm' };
    return { t: '', i: 'cloud' };
  }

  var lastWeather = null; // { g, w } — also used by the photo-mode weather card
  function renderWeather(g, w) {
    lastWeather = { g: g, w: w };
    setTimeout(renderPhotoInfo, 0);
    var c = w.current || {}, d = w.daily || {}, info = wmo(c.weather_code, c.is_day !== 0);
    var hi = d.temperature_2m_max ? Math.round(d.temperature_2m_max[0]) : null;
    var lo = d.temperature_2m_min ? Math.round(d.temperature_2m_min[0]) : null;
    var box = $('weather');
    box.innerHTML = '<span class="w-icon">' + icon(info.i) + '</span>' +
      '<span class="w-temp">' + Math.round(c.temperature_2m) + '°</span>' +
      '<span class="w-text"><span class="w-desc">' + esc(info.t) + '</span>' +
      '<span class="w-range">' + (hi !== null ? 'H ' + hi + '° · L ' + lo + '° · ' : '') + esc(g.name) + '</span></span>';
    box.hidden = false;
  }

  function loadWeather() {
    var city = String(settings.weatherCity || '').trim();
    var box = $('weather');
    if (!city) { box.hidden = true; return; }
    var q = city.split(',')[0].trim().toLowerCase();
    var unit = settings.tempUnit === 'fahrenheit' ? 'fahrenheit' : 'celsius';
    var geo = lsGet(LS.geo, null);
    var geoP = geo && geo.q === q ? Promise.resolve(geo) :
      fetchJson('https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=' + encodeURIComponent(q))
        .then(function (j) {
          var r = j.results && j.results[0];
          if (!r) throw new Error('City not found');
          var g = { q: q, lat: r.latitude, lon: r.longitude, name: r.name };
          lsSet(LS.geo, g);
          return g;
        });
    geoP.then(function (g) {
      return fetchJson('https://api.open-meteo.com/v1/forecast?latitude=' + g.lat + '&longitude=' + g.lon +
        '&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min' +
        '&timezone=auto&forecast_days=6&temperature_unit=' + unit)
        .then(function (w) { renderWeather(g, w); lsSet(LS.weather, { g: g, w: w, unit: unit, at: Date.now() }); });
    }).catch(function (err) {
      var c = lsGet(LS.weather, null);
      if (c && c.g && c.g.q === q && c.unit === unit) renderWeather(c.g, c.w);
      else if (/not found/.test(err.message)) { box.hidden = true; toast('Weather: couldn’t find “' + city + '”'); }
    });
  }

  // ------------------------------------------------------------------ photo slideshow
  var slides = [$('slideA'), $('slideB')];
  var show = { photos: [], order: [], pos: -1, layer: 0, timer: null, fails: 0, loading: false, started: false };
  var ORIGINS = ['50% 50%', '30% 40%', '70% 40%', '40% 65%', '60% 30%'];

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  function photoUrl(p, w, h) {
    if (p.src) return p.src;
    return String(p.u).replace(/=[whs]\d[^\/]*$/, '') + '=w' + w + '-h' + h;
  }

  function setPhotos(list) {
    list = (list || []).filter(function (p) { return p && (p.u || p.src); });
    var sig = list.map(function (p) { return p.u || p.src; }).join('|');
    if (sig === show.sig) return;
    show.sig = sig;
    show.photos = list;
    show.order = shuffle(list.map(function (_, i) { return i; }));
    show.pos = -1;
    if (!list.length) { body.classList.add('no-photos'); return; }
    if (!show.started) { show.started = true; showPhoto(1); }
  }

  function showPhoto(step) {
    if (!show.photos.length || show.loading) return;
    clearTimeout(show.timer);
    var n = show.order.length, pos = show.pos + step;
    if (pos >= n) { shuffle(show.order); pos = 0; }
    if (pos < 0) pos = n - 1;
    show.pos = pos;
    var p = show.photos[show.order[pos]];
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var L = logicalSize();
    var w = Math.min(1920, Math.round(L.w * dpr)), h = Math.min(1920, Math.round(L.h * dpr));
    var url = photoUrl(p, w, h);
    show.loading = true;
    var img = new Image();
    img.onload = function () { show.loading = false; show.fails = 0; swapTo(p, url); schedulePhoto(); };
    img.onerror = function () {
      show.loading = false;
      if (++show.fails >= 5) { show.fails = 0; loadPhotos(true); } // links probably expired → re-fetch album
      schedulePhoto(4000);
    };
    img.src = url;
  }

  function schedulePhoto(ms) {
    clearTimeout(show.timer);
    if (!show.photos.length) return;
    show.timer = setTimeout(function () { showPhoto(1); }, ms || settings.slideSeconds * 1000);
  }

  function swapTo(p, url) {
    var next = slides[1 - show.layer], cur = slides[show.layer];
    var aspect = p.w && p.h ? p.w / p.h : 16 / 9;
    var L = logicalSize(), screenAspect = L.w / L.h;
    // "Whole photo" (default): never crop, zoom or stretch — the photo keeps its own shape and
    // any gap is filled with a blurred copy of itself. "Fill screen": crop to fill when the
    // photo's shape is close to the screen's, otherwise fall back to the whole photo.
    var ratio = aspect / screenAspect;
    var contain = settings.photoFit !== 'fill' || ratio < 0.7 || ratio > 1.45;
    var img = next.querySelector('.slide-img'), bg = next.querySelector('.slide-bg');
    next.classList.toggle('contain', contain);
    img.style.backgroundImage = 'url("' + url.replace(/"/g, '%22') + '")';
    bg.style.backgroundImage = contain ? 'url("' + photoUrl(p, 64, 64).replace(/"/g, '%22') + '")' : 'none';
    next.classList.remove('kb');
    if (settings.kenBurns !== false) {
      next.style.setProperty('--kb-dur', (settings.slideSeconds + 5) + 's');
      img.style.transformOrigin = ORIGINS[Math.floor(Math.random() * ORIGINS.length)];
      void next.offsetWidth; // restart animation
      next.classList.add('kb');
    }
    next.classList.add('show');
    cur.classList.remove('show');
    show.layer = 1 - show.layer;
    body.classList.remove('no-photos');
  }

  function loadPhotos(force) {
    if (MOBILE) return; // phones: no slideshow, saves data and battery
    if (mode() === 'demo') { setPhotos(DEMO_PHOTOS); return; }
    if (mode() !== 'google') { setPhotos([]); return; }
    api('photos', force ? { refresh: 1 } : {})
      .then(function (j) {
        var list = j.photos || [];
        lsSet(LS.photos, list);
        setPhotos(list);
        if (!list.length) toast(j.errors && j.errors[0] ? j.errors[0] : 'No photos found — add a shared album link in the Apps Script', 6000);
      })
      .catch(function (err) { if (!show.photos.length) toast('Photos: ' + err.message, 5000); });
  }

  // ------------------------------------------------------------------ photo mode
  var photoReturnFocus = null, photoExitAt = 0;
  function enterPhotoMode(auto) {
    if (MOBILE || body.classList.contains('photo-mode')) return;
    // If the highlight was already hidden (idle), there's nothing to go back to: the next arrow
    // press brings the highlight back where it last was.
    var a = document.activeElement;
    photoReturnFocus = a && a !== document.body ? a : null;
    ensureThisMonth();
    renderPhotoInfo();
    body.classList.add('photo-mode');
    Nav.blur();
    pushLayer('photo', function () {
      body.classList.remove('photo-mode');
      lastActivity = photoExitAt = Date.now(); // leaving photo mode restarts the auto-photo countdown
      if (photoReturnFocus && document.contains(photoReturnFocus)) Nav.focus(photoReturnFocus);
    });
    if (!auto && !show.photos.length) toast('No photos yet — showing the clock');
  }

  // A click or tap anywhere in photo mode brings the dashboard back (pointer-cursor browsers, PCs).
  document.addEventListener('mousedown', function () {
    if (body.classList.contains('photo-mode') && modal.hidden) closeTop();
  });

  // ------------------------------------------------------------------ remote keys (app level)
  Nav.on('key', function (e, dir) {
    var enter = e.key === 'Enter' || e.keyCode === 13 || e.keyCode === 23;
    if (kb.input && !e.ctrlKey && !e.altKey && !e.metaKey) { // a real keyboard types into the on-screen one too
      if (e.key && e.key.length === 1) { kbPress(e.key); return true; }
      if (e.key === 'Backspace') { kbPress('back'); return true; }
      return false;
    }
    if (!modal.hidden) return false;
    if ((e.key === 'MediaPlayPause' || e.keyCode === 179) && radio.cur) { radioToggle(); return true; } // remote play/pause = radio
    if ((e.key === 'MediaPlayPause' || e.keyCode === 179) && sp.now && sp.now.uri) { musicToggle(); return true; } // … or music
    if (body.classList.contains('photo-mode')) {
      if (dir === 'right') { showPhoto(1); return true; }
      if (dir === 'left') { showPhoto(-1); return true; }
      if (dir === 'up' || dir === 'down' || enter) { closeTop(); return true; }
      return false;
    }
    if (e.key === 'MediaTrackNext' || e.keyCode === 176 || e.key === 'MediaFastForward') { showPhoto(1); return true; }
    if (e.key === 'MediaTrackPrevious' || e.keyCode === 177 || e.key === 'MediaRewind') { showPhoto(-1); return true; }
    if (e.key === 'MediaPlayPause' || e.keyCode === 179) { enterPhotoMode(); return true; } // nothing is loaded that it could pause (see above)
    return false;
  });

  // ------------------------------------------------------------------ full refresh
  // Reloads calendar, tasks, meals, groceries, weather and re-reads the photo album.
  // Runs by itself every hour (quietly), and from the refresh icon on Home.
  function refreshAll(quiet) {
    if (!quiet) toast('Refreshing…');
    state.monthCache = {}; state.mealDates = {};
    loadDashboard(); loadPhotos(true); loadWeather();
    if (ui.page === 'month') loadMonth(true);
    if (ui.page === 'meals') ensureWeekLoaded();
    if (body.classList.contains('photo-mode')) ensureThisMonth();
  }

  // ------------------------------------------------------------------ click / OK actions
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');
    switch (a) {
      case 'photo-mode': if (Date.now() - photoExitAt > 1500) enterPhotoMode(); break; // ignore echo taps right after leaving photo mode
      case 'next-photo':
        if (show.photos.length) showPhoto(1);
        else toast(mode() === 'google' ? 'No photos yet — add a shared album link in the Apps Script' : 'Connect Google Photos in Settings first');
        break;
      case 'kb': kbPress(el.getAttribute('data-k')); break;
      case 'refresh': // refresh icon on Home
        refreshAll(false);
        el.classList.remove('spin'); void el.offsetWidth; el.classList.add('spin');
        break;
      case 'settings': goToPage('settings', true); break;
      case 'add-task': openAddTask(); break;
      case 'submit-task': submitTask(); break;
      case 'close': closeModal(); break;
      case 'toggle': toggleTodo(el); break;
      case 'delete': deleteTodo(el); break;
      case 'event': openEvent(+el.getAttribute('data-idx')); break;
      // calendar editing
      case 'add-event': openEventForm({}); break;
      case 'day-add-event': openEventForm({ date: ui.dayDate }); break;
      case 'day-event': openEventDetail((ui.dayEvents || [])[+el.getAttribute('data-i')]); break;
      case 'event-edit': openEventForm({ ev: ui.detailEvent }); break;
      case 'event-save': saveEventFromForm(); break;
      case 'event-delete': deleteEventFromDetail(el); break;
      // pages
      case 'page': showPage(el.getAttribute('data-page')); break;
      case 'month-prev': ui.monthOffset--; renderMonth(); loadMonth(); break;
      case 'month-next': ui.monthOffset++; renderMonth(); loadMonth(); break;
      case 'month-today': ui.monthOffset = 0; renderMonth(); loadMonth(); break;
      case 'day': openDay(el.getAttribute('data-date')); break;
      case 'week-prev': ui.weekOffset--; renderMealsPage(); ensureWeekLoaded(); break;
      case 'week-next': ui.weekOffset++; renderMealsPage(); ensureWeekLoaded(); break;
      case 'week-today': ui.weekOffset = 0; renderMealsPage(); ensureWeekLoaded(); break;
      // meals
      case 'meal': openMealEdit(el.getAttribute('data-date'), el.getAttribute('data-slot')); break;
      case 'meal-save': saveMealFromModal(false); break;
      case 'meal-clear': saveMealFromModal(true); break;
      // groceries
      case 'g-toggle': toggleGrocery(el); break;
      case 'g-delete': deleteGrocery(el); break;
      // music
      case 'sp-play': musicPlay(el.getAttribute('data-id')); break;
      case 'music-toggle': musicToggle(); break;
      case 'music-prev': musicSkip('previous'); break;
      case 'music-next': musicSkip('next'); break;
      case 'music-shuffle': musicShuffle(); break;
      case 'music-where': openSpotifyDevices(); break;
      case 'sp-device': spPickDevice(el.getAttribute('data-id'), el.getAttribute('data-name'), el.getAttribute('data-type')); break;
      case 'sp-setup': openSpotifySetup(); break;
      case 'sp-login': spStartLogin(el.getAttribute('data-for') === 'tv'); break;
      case 'sp-take': spTake(true); break;
      case 'sp-disconnect': closeModal(); spDisconnect(); break;
      // radio
      case 'radio-play': radioPlay(el.getAttribute('data-id')); break;
      case 'radio-fav': radioFavToggle(); break;
      case 'radio-toggle': radioToggle(); break;
      case 'add-grocery': openAddGrocery(); break;
      case 'submit-grocery': submitGrocery(); break;
      case 'clear-groceries': clearTickedGroceries(); break;
      // water
      case 'water-add': addWater(waterGlass()); break;
      case 'water-undo': undoWater(); break;
      case 'nfc-setup': openNfcSetup(); break;
      case 'tag-copy': copyTagLink(); break;
      case 'tag-write': writeTag(el); break;
      case 'seg': {
        var sibs = el.parentNode.querySelectorAll('[data-action="seg"]');
        for (var i = 0; i < sibs.length; i++) sibs[i].setAttribute('aria-pressed', String(sibs[i] === el));
        if (el.closest('#settingsForm')) { // Settings window: a choice saves at once, then back out to the setting
          saveSettings();
          if (el.closest('[data-group][tabindex]')) Nav.leaveGroup();
        }
        if (el.getAttribute('data-name') === 'tagMl') $('tagLink').textContent = waterLink(el.getAttribute('data-val'));
        if (el.getAttribute('data-name') === 'allday') { // all-day events have no times
          var tf = sheet.querySelectorAll('.ev-time-field');
          for (var k = 0; k < tf.length; k++) tf[k].hidden = el.getAttribute('data-val') === '1';
        }
        break;
      }
      case 'pi-toggle': {
        var on = el.getAttribute('aria-pressed') !== 'true';
        el.setAttribute('aria-pressed', String(on));
        el.querySelector('.ic').outerHTML = icon(on ? 'check' : 'plus');
        saveSettings();
        break;
      }
    }
  });

  // ------------------------------------------------------------------ idle, wake lock, refresh loops
  var lastActivity = Date.now();
  Nav.on('activity', function () {
    lastActivity = Date.now();
    if (+$('nightDim').style.opacity > 0) { undimUntil = Date.now() + 60e3; applyNightDim(new Date()); }
  });
  setInterval(function () {
    var idleMs = (settings.idleBlurSeconds || 40) * 1000;
    if (Date.now() - lastActivity > idleMs && modal.hidden) {
      Nav.blur(); // hide the focus ring; the next arrow press brings it back where it was
      if (pendingTodoRender) renderTodos();
    }
    if (undimUntil && Date.now() > undimUntil) { undimUntil = 0; applyNightDim(new Date()); }

    // Auto photo mode after N minutes without input (0 = off). Not while a dialog is open.
    var autoMin = +settings.autoPhotoMinutes || 0;
    if (autoMin > 0 && modal.hidden && !kb.input && !body.classList.contains('photo-mode') && Date.now() - photoExitAt > 10e3 &&
        Date.now() - lastActivity > autoMin * 60e3) {
      enterPhotoMode(true);
    }
  }, 5000);
  // Phones: drop the highlight after a tap so buttons don't stay lit up.
  document.addEventListener('click', function (e) {
    if (!MOBILE) return;
    var a = document.activeElement;
    if (a && a !== document.body && a.tagName === 'BUTTON' && modal.hidden) setTimeout(function () { a.blur(); }, 150);
  });
  // On a PC, moving the mouse also counts as "someone is using it".
  var lastMove = 0;
  document.addEventListener('mousemove', function () {
    var now = Date.now();
    if (now - lastMove > 1000) { lastMove = now; lastActivity = now; }
  });

  var wakeLock = null;
  function keepAwake() {
    if (MOBILE || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; }).catch(function () { /* not supported here */ });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { keepAwake(); loadDashboard(); }
  });
  window.addEventListener('online', function () { loadDashboard(); });

  // ---- Auto-update ---------------------------------------------------------------
  // Every 5 minutes, fetch a fresh copy of index.html (bypassing the browser's 10-minute
  // cache) and compare its ?v= tag with the one this page loaded. When a new version is
  // live, reload — but only when nobody is mid-way through something (no open dialog, no
  // remote press for a minute). Photo mode is resumed after the reload.
  var myVersion = (function () {
    var s = document.querySelector('script[src*="js/app.js"]'), m = s && /[?&]v=([^&]+)/.exec(s.getAttribute('src'));
    return m ? m[1] : '';
  })();
  var pendingVersion = '';
  function checkForUpdate() {
    if (!myVersion || location.protocol === 'file:' || navigator.onLine === false) return;
    var url = location.pathname + '?update-check=' + Date.now();
    fetch(url, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (html) {
        var m = /js\/app\.js\?v=([^"'&]+)/.exec(html || '');
        if (m && m[1] !== myVersion) { pendingVersion = m[1]; reloadIfIdle(); }
      })
      .catch(function () { /* offline — try again next time */ });
  }
  function reloadIfIdle() {
    if (!pendingVersion) return;
    if (!modal.hidden || Date.now() - lastActivity < 60e3 || soundIsPlaying()) { setTimeout(reloadIfIdle, 30e3); return; } // never cut off the music
    try { sessionStorage.setItem('mb.resumePhoto', body.classList.contains('photo-mode') ? '1' : ''); } catch (e) { /* ignore */ }
    location.reload();
  }
  setTimeout(checkForUpdate, 60e3);
  setInterval(checkForUpdate, 5 * 60e3);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') checkForUpdate(); });

  // Reload once a day (04:00) so the page picks up new versions and starts fresh.
  (function scheduleReload() {
    var n = new Date(), t = new Date(n);
    t.setHours(4, 0, 0, 0);
    if (t <= n) t.setDate(t.getDate() + 1);
    setTimeout(function () {
      if (soundIsPlaying()) { setTimeout(scheduleReload, 30 * 60e3); return; } // music or radio on at 4am: try again later
      if (navigator.onLine !== false) location.reload(); else scheduleReload();
    }, t - n);
  })();

  // ------------------------------------------------------------------ demo data (?demo=1)
  var DEMO_PLAYLISTS = ['Morning bhajans', 'Bollywood 90s', 'Sindhi songs', 'Dinner time', 'Road trip', 'Kishore Kumar', 'Rain sounds', 'Party']
    .map(function (n, i) { return { uri: 'spotify:playlist:demo' + i, name: n, art: '' }; });
  var DEMO_PHOTOS = [
    { src: 'https://picsum.photos/id/1015/1920/1080', w: 1920, h: 1080 },
    { src: 'https://picsum.photos/id/1036/1920/1080', w: 1920, h: 1080 },
    { src: 'https://picsum.photos/id/1043/1920/1080', w: 1920, h: 1080 },
    { src: 'https://picsum.photos/id/1039/1920/1080', w: 1920, h: 1080 }
  ];
  function demoData() {
    var now = new Date(), t0 = startOfDay(now);
    function at(day, h, m, mins) {
      var s = addDays(t0, day); s.setHours(h, m, 0, 0);
      return { start: s.toISOString(), end: new Date(s.getTime() + mins * 6e4).toISOString() };
    }
    function ev(id, title, when, color, cal, loc) { return Object.assign({ id: id, title: title, color: color, calendar: cal, location: loc || '' }, when); }
    function allDay(id, title, d1, d2, color, cal) {
      return { id: id, title: title, allDay: true, startDate: ymd(addDays(t0, d1)), endDate: ymd(addDays(t0, d2)), color: color, calendar: cal, location: '' };
    }
    var h = now.getHours();
    return {
      events: [
        ev('d1', 'Team stand-up', at(0, h, 0, 75), '#039be5', 'Work', 'Video call'),
        ev('d2', 'Pick up dry cleaning', at(0, Math.min(h + 2, 22), 30, 30), '#33b679', 'Home', 'Main Street'),
        ev('d3', 'Dinner with friends', at(0, Math.min(h + 3, 23), 0, 45), '#8e24aa', 'Family', 'Trattoria Roma'),
        allDay('d4', 'Grandma’s birthday', 1, 2, '#f6bf26', 'Birthdays'),
        ev('d5', 'Dentist appointment', at(1, 10, 0, 45), '#e67c73', 'Family', 'Smile Dental, 2nd floor'),
        ev('d6', 'Football practice', at(1, 17, 0, 90), '#7986cb', 'Kids', 'City Park field 3'),
        allDay('d7', 'Pay electricity bill', 3, 4, '#f4511e', 'Home'),
        ev('d8', 'Parent–teacher meeting', at(4, 16, 30, 60), '#7986cb', 'Kids', 'Greenwood School'),
        allDay('d9', 'Weekend trip to the hills', 5, 8, '#0b8043', 'Family')
      ],
      tasks: [
        { id: 't1', title: 'Buy milk and eggs', done: false, due: ymd(now), position: '1' },
        { id: 't2', title: 'Return library books', done: false, due: ymd(addDays(now, -1)), position: '2' },
        { id: 't3', title: 'Book train tickets for the trip', done: false, due: ymd(addDays(now, 1)), position: '3' },
        { id: 't4', title: 'Call the plumber about the kitchen tap', done: false, position: '4' },
        { id: 't5', title: 'Water the plants', done: true, completed: new Date().toISOString(), position: '5' }
      ],
      meals: demoMeals(mondayOf(now)),
      water: [
        { id: 'w1', date: ymd(now), time: '00:01', ml: 500 },
        { id: 'w2', date: ymd(now), time: '00:02', ml: 250 },
        { id: 'w3', date: ymd(now), time: '00:03', ml: 500 }
      ],
      groceries: [
        { id: 'g1', item: 'Milk 2L', done: false },
        { id: 'g2', item: 'Eggs (12)', done: false },
        { id: 'g3', item: 'Tomatoes 1kg', done: true },
        { id: 'g4', item: 'Basmati rice', done: false },
        { id: 'g5', item: 'Paneer 200g', done: false },
        { id: 'g6', item: 'Bananas', done: false }
      ]
    };
  }

  function demoMeals(monday) {
    var plan = [
      ['Poha and chai', 'Dal, rice and salad', 'Fruit chaat', 'Paneer tikka with roti'],
      ['Idli sambar', 'Rajma chawal', 'Roasted makhana', 'Veg pulao and raita'],
      ['Upma', 'Chole with jeera rice', 'Sprouts salad', 'Palak paneer and roti'],
      ['Paratha and curd', 'Veg biryani', 'Dhokla', 'Dal tadka and rice'],
      ['Oats with fruit', 'Kadhi chawal', 'Bhel puri', 'Pasta night'],
      ['Masala dosa', 'Lunch out', 'Samosa', 'Homemade pizza'],
      ['Pancakes', 'Aloo paratha', '', 'Khichdi']
    ];
    var out = [];
    for (var w = 0; w < 2; w++) {
      for (var i = 0; i < 7; i++) {
        var p = plan[i];
        out.push({ date: ymd(addDays(monday, w * 7 + i)), breakfast: p[0], lunch: p[1], snack: p[2], dinner: w ? '' : p[3] });
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ start
  restoreCache();
  if (mode() === 'local') { mergeMeals(objToMealList(lsGet(LS.meals, {}))); state.groceries = lsGet(LS.groceries, []); }
  showPage('home', true);
  tick(true);
  setInterval(tick, 1000);
  renderTodos(true);
  renderGroceries();
  logWaterFromTag();
  spFinishLogin();
  setTimeout(spBegin, 3000); // after the calendar and photos
  if (mode() === 'google') setPhotos(lsGet(LS.photos, []));
  loadDashboard();
  loadPhotos(false);
  loadWeather();
  keepAwake();
  // Came back from an auto-update reload while in photo mode → go straight back to it.
  try {
    if (sessionStorage.getItem('mb.resumePhoto') === '1') setTimeout(function () { enterPhotoMode(true); }, 1500);
    sessionStorage.removeItem('mb.resumePhoto');
  } catch (e) { /* ignore */ }

  var rm = settings.refreshMinutes;
  setInterval(loadDashboard, Math.max(1, rm.dashboard || 3) * 60e3);
  setInterval(function () { loadPhotos(true); }, Math.max(30, rm.photos || 180) * 60e3); // re-read the album for new photos
  setInterval(loadWeather, Math.max(10, rm.weather || 30) * 60e3);
  setInterval(function () { refreshAll(true); }, 60 * 60e3); // full refresh every hour, album included
})();
