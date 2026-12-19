/* ManiBoard — D-pad (remote) navigation.
 *
 * Arrow keys move focus to the nearest focusable element in that direction, based on
 * where things actually sit on screen, so new panels/buttons need no wiring.
 * OK/Enter clicks the focused element. Back closes the top layer (modal / photo mode)
 * via the browser history, which is what the remote's Back button triggers on Android TV.
 */
(function () {
  'use strict';

  var SELECTOR = '.focusable, input.input, textarea.input';
  // Groups (a panel like Calendar / To-do, or a multi-choice setting) are highlighted as one
  // block. OK goes inside; arrows then move between its items; Back — or moving past its
  // edge — comes back out. So reaching the top of the screen never walks through every task.
  var GROUP = '[data-group][tabindex]';
  var activeGroup = null;    // the group we are inside, if any
  var scope = null;          // when a modal is open, navigation is trapped inside it
  var lastFocused = null;
  var hooks = { key: null, back: null, activity: null, type: null };
  var rotation = 0;          // 90 / -90 when the page is rotated for a portrait-mounted TV

  // Element position as the viewer sees it (undoes the page rotation), so ▲ always means "up".
  function rectOf(el) {
    var r = el.getBoundingClientRect();
    if (rotation === 90) {
      var H = window.innerWidth;
      return { left: r.top, right: r.bottom, top: H - r.right, bottom: H - r.left, width: r.height, height: r.width };
    }
    if (rotation === -90) {
      var W = window.innerHeight;
      return { left: W - r.bottom, right: W - r.top, top: r.left, bottom: r.right, width: r.height, height: r.width };
    }
    return r;
  }

  function isVisible(el) {
    if (el.disabled) return false;
    var r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    if (el.closest('[hidden], .nav-off')) return false;
    return true;
  }

  function scrollerOf(el) { return el.closest('.scroll, .sheet'); }

  // Elements scrolled out of view inside a list may only be reached from inside that same list.
  function reachable(el, cur) {
    var sc = scrollerOf(el);
    if (!sc) return true;
    if (cur && scrollerOf(cur) === sc) return true;
    var r = rectOf(el), s = rectOf(sc);
    return r.bottom > s.top + 4 && r.top < s.bottom - 4;
  }

  function isGroup(el) { return !!el && el.matches && el.matches(GROUP); }
  // The group an item sits inside (not counting the item itself being a group).
  function parentGroup(el) {
    var p = el && el.parentElement;
    return p && p.closest ? p.closest(GROUP) : null;
  }

  function candidates(cur) {
    var root = scope || document;
    var inside = activeGroup && root.contains(activeGroup) ? activeGroup : null; // groups work inside dialogs too
    var all = root.querySelectorAll(SELECTOR + ', ' + GROUP), out = [];
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (inside) {
        if (el === inside || !inside.contains(el)) continue;   // inside a group: only its items
      } else {
        var pg = parentGroup(el);
        if (pg && root.contains(pg)) continue;                 // outside: a group's items are hidden behind it
      }
      if (isVisible(el) && reachable(el, cur)) out.push(el);
    }
    return out;
  }

  function enterGroup(g) {
    activeGroup = g;
    // A group that is just one text box: OK goes straight to typing.
    var only = g.querySelectorAll(SELECTOR);
    if (only.length === 1 && isTextField(only[0]) && !touchMode) {
      prepInputs(g);
      if (startTyping(only[0])) return true;
    }
    var last = g._lastItem;
    if (last && g.contains(last) && isVisible(last) && focus(last)) return true;
    var list = candidates(null);
    list.sort(function (x, y) { var a = rectOf(x), b = rectOf(y); return (a.top - b.top) || (a.left - b.left); });
    if (list[0]) return focus(list[0]);
    activeGroup = null;
    return false;
  }
  function leaveGroup() {
    var g = activeGroup;
    if (!g) return false;
    activeGroup = null;
    return focus(g);
  }
  // Keep track of which group the highlight is in, however it got there (arrows, a click,
  // or the page moving it after a list refresh).
  document.addEventListener('focusin', function (e) {
    var t = e.target;
    if (scope && !scope.contains(t)) return;
    if (isGroup(t)) { activeGroup = null; return; }
    var g = parentGroup(t);
    activeGroup = g;
    if (g) g._lastItem = t;
  });

  function gap(a1, a2, b1, b2) {
    if (b2 < a1) return a1 - b2;
    if (b1 > a2) return b1 - a2;
    return 0;
  }

  function score(a, b, dir) {
    var acx = (a.left + a.right) / 2, acy = (a.top + a.bottom) / 2;
    var bcx = (b.left + b.right) / 2, bcy = (b.top + b.bottom) / 2;
    var main, cross, drift;
    if (dir === 'right') {
      if (bcx <= acx + 1 || b.right <= a.right - 1) return null;
      main = Math.max(0, b.left - a.right); cross = gap(a.top, a.bottom, b.top, b.bottom); drift = Math.abs(bcy - acy);
    } else if (dir === 'left') {
      if (bcx >= acx - 1 || b.left >= a.left + 1) return null;
      main = Math.max(0, a.left - b.right); cross = gap(a.top, a.bottom, b.top, b.bottom); drift = Math.abs(bcy - acy);
    } else if (dir === 'down') {
      if (bcy <= acy + 1 || b.bottom <= a.bottom - 1) return null;
      main = Math.max(0, b.top - a.bottom); cross = gap(a.left, a.right, b.left, b.right); drift = Math.abs(bcx - acx);
    } else {
      if (bcy >= acy - 1 || b.top >= a.top + 1) return null;
      main = Math.max(0, a.top - b.bottom); cross = gap(a.left, a.right, b.left, b.right); drift = Math.abs(bcx - acx);
    }
    return main + cross * 2.5 + drift * 0.08;
  }

  function scrollIntoList(el) {
    var sc = scrollerOf(el);
    if (!sc) return;
    var r = rectOf(el), s = rectOf(sc);
    var pad = parseFloat(getComputedStyle(document.documentElement).fontSize) * 3;
    var delta = 0;
    if (r.top < s.top + pad) delta = r.top - s.top - pad;
    else if (r.bottom > s.bottom - pad) delta = r.bottom - s.bottom + pad;
    if (delta) {
      if (sc.scrollBy) sc.scrollBy({ top: delta, behavior: 'smooth' });
      else sc.scrollTop += delta;
    }
  }

  function focus(el) {
    // Only real buttons/fields can hold the highlight. Remembering the page itself (what is
    // "focused" after the highlight was hidden) would make every later key press do nothing.
    if (!el || !el.matches || !(el.matches(SELECTOR) || el.matches(GROUP))) return false;
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
    scrollIntoList(el);
    lastFocused = el;
    return true;
  }

  function current() {
    var a = document.activeElement;
    if (!a || a === document.body) return null;
    if (scope && !scope.contains(a)) return null;
    return a;
  }

  function focusDefault() {
    if (!scope && lastFocused && document.contains(lastFocused) && isVisible(lastFocused) && focus(lastFocused)) return true;
    var list = candidates(null);
    var pref = (scope || document).querySelector('[data-autofocus]');
    if (pref && isVisible(pref) && focus(pref)) return true;
    return focus(list[0]);
  }

  function move(dir) {
    var cur = current();
    if (!cur) return focusDefault();
    var a = rectOf(cur);
    var list = candidates(cur), best = null, bestScore = Infinity;
    // ◀ ▶ inside a row like the bottom bar stay in that row while it has somewhere to go.
    var row = (dir === 'left' || dir === 'right') && cur.closest('[data-nav-row]');
    if (row) {
      var inRow = list.filter(function (el) { return row.contains(el) && el !== cur && score(a, rectOf(el), dir) !== null; });
      if (inRow.length) list = inRow;
    }
    for (var i = 0; i < list.length; i++) {
      if (list[i] === cur) continue;
      var s = score(a, rectOf(list[i]), dir);
      if (s !== null && s < bestScore) { best = list[i]; bestScore = s; }
    }
    // Nothing further that way inside the group → step out to the next thing beyond it.
    if (!best && activeGroup && (!scope || scope.contains(activeGroup))) {
      var g = activeGroup;
      activeGroup = null;
      var ga = rectOf(g), outer = candidates(g);
      for (var j = 0; j < outer.length; j++) {
        if (outer[j] === g) continue;
        var s2 = score(ga, rectOf(outer[j]), dir);
        if (s2 !== null && s2 < bestScore) { best = outer[j]; bestScore = s2; }
      }
      if (!best) { activeGroup = g; return false; }
    }
    // Entering a group like the window tabs from outside lands on its current item, because
    // just highlighting a tab opens that window and the nearest tab may be a different one.
    var grp = best && best.closest('[data-nav-entry]');
    if (grp && !grp.contains(cur)) {
      var pref = grp.querySelector('[aria-current]');
      if (pref && isVisible(pref)) best = pref;
    }
    return best ? focus(best) : false;
  }

  // Date / time boxes use the device's own picker: OK opens it, arrows move between fields.
  function isPickerField(el) {
    return !!el && el.tagName === 'INPUT' && /^(date|time|datetime-local|month|week)$/i.test(el.type);
  }
  function openPicker(el) {
    try { if (el.showPicker) { el.showPicker(); return; } } catch (e) { /* not allowed here */ }
    el.focus(); el.click();
  }

  function isTextField(el) {
    return !!el && !isPickerField(el) &&
      (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(button|checkbox|radio|submit|range)$/i.test(el.type)));
  }
  var touchMode = false; // phones: normal keyboard behaviour, no remote tricks

  // ---- On-screen keyboard control -----------------------------------------------
  // On Android TV, focusing a text box pops up a full-screen keyboard that hides the page.
  // So text boxes start with inputmode="none" (no keyboard): arrowing onto one only highlights
  // it, and pressing OK on it brings the keyboard up.
  function prepInputs(root) {
    if (touchMode) return;
    var els = (root || document).querySelectorAll('input.input, textarea.input');
    for (var i = 0; i < els.length; i++) {
      if (isPickerField(els[i])) continue;
      var el = els[i];
      if (!el.hasAttribute('data-im')) el.setAttribute('data-im', el.getAttribute('inputmode') || 'text');
      el.setAttribute('inputmode', 'none');
    }
  }
  // The TV keyboard only appears when focus *arrives* at a text box from somewhere else —
  // blurring the box and focusing it again counts as "nothing changed" on Android TV. So OK
  // parks focus on an invisible button first, then moves it into the box a moment later
  // (the same route the old mic button took, which did bring the keyboard up on the Mi Box). If Fully Kiosk's
  // JavaScript Interface is on, it is also asked to show its keyboard.
  var sink = null;
  function focusSink() {
    if (!sink) {
      sink = document.createElement('button');
      sink.type = 'button';
      sink.tabIndex = -1;
      sink.setAttribute('aria-hidden', 'true');
      sink.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;border:0;padding:0;pointer-events:none';
      document.body.appendChild(sink);
    }
    try { sink.focus({ preventScroll: true }); } catch (e) { sink.focus(); }
  }
  // Start typing in a text box. On the TV the page's own on-screen keyboard is used
  // (hooks.type) — the TV's keyboard only ever appears for a mouse click or tap, never after
  // a remote OK press. Phones keep their normal keyboard.
  function startTyping(el) {
    if (!touchMode && hooks.type) { hooks.type(el); return true; }
    return openKeyboard(el);
  }
  function openKeyboard(el) {
    if (el.getAttribute('inputmode') !== 'none') return false; // keyboard already allowed
    focusSink(); // the box loses focus (its inputmode goes back to none via focusout below)
    el.setAttribute('inputmode', el.getAttribute('data-im') || 'text');
    setTimeout(function () {
      try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
      try { var n = el.value.length; el.setSelectionRange(n, n); } catch (e) { /* not supported */ }
      try { if (window.fully && typeof window.fully.showKeyboard === 'function') window.fully.showKeyboard(); } catch (e) { /* no JS interface */ }
    }, 120);
    return true;
  }
  // Leaving a text box switches its keyboard off again.
  document.addEventListener('focusout', function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('input') && t.hasAttribute('data-im')) t.setAttribute('inputmode', 'none');
  }, true);
  // Tapping a text box (touch screens, mouse) should still open the keyboard.
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('input') && t.getAttribute('inputmode') === 'none') startTyping(t);
  });

  var DIRS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Up: 'up', Down: 'down', Left: 'left', Right: 'right' };
  var CODES = { 38: 'up', 40: 'down', 37: 'left', 39: 'right', 19: 'up', 20: 'down', 21: 'left', 22: 'right' };

  document.addEventListener('keydown', function (e) {
    var dir = DIRS[e.key] || CODES[e.keyCode];
    var t = document.activeElement;
    var text = isTextField(t);
    if (hooks.activity) hooks.activity();
    // Every OK press can be followed by an echo tap (Fully Kiosk) — swallow it, even when the
    // page handled the key itself (e.g. OK leaving photo mode), or it clicks whatever is
    // highlighted next, like the Photo mode button.
    if (e.key === 'Enter' || e.keyCode === 13 || e.keyCode === 23 || e.keyCode === 66) lastKeyActivate = Date.now();

    if (hooks.key && hooks.key(e, dir) === true) { e.preventDefault(); return; }

    if (dir) {
      if (text && (dir === 'left' || dir === 'right')) {
        var len = t.value.length, s = t.selectionStart, en = t.selectionEnd;
        if (dir === 'left' && !(s === 0 && en === 0)) return;     // let the caret move
        if (dir === 'right' && !(s === len && en === len)) return;
      }
      e.preventDefault();
      move(dir);
      return;
    }

    var isEnter = e.key === 'Enter' || e.keyCode === 13 || e.keyCode === 23 || e.keyCode === 66;
    if (isEnter && isPickerField(t)) {
      e.preventDefault();
      if (!e.repeat) openPicker(t);
      return;
    }
    if (isEnter) {
      if (text) {
        // First OK on a text box opens the keyboard; after typing, Enter is handled by the page.
        if (!e.repeat && startTyping(t)) { e.preventDefault(); e.stopImmediatePropagation(); }
        return;
      }
      e.preventDefault();
      if (e.repeat) return;
      var c = current();
      lastKeyActivate = Date.now();
      if (isGroup(c)) { enterGroup(c); return; } // OK on a group goes inside it
      if (c && c.click) c.click(); else focusDefault();
      return;
    }

    var isBack = e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack' || e.keyCode === 27 || e.keyCode === 4 ||
                 (e.key === 'Backspace' && !text);
    if (isBack && !scope && activeGroup && current() && leaveGroup()) { e.preventDefault(); return; } // Back leaves a group first
    if (isBack && hooks.back && hooks.back()) e.preventDefault();
  }, true);

  // Some Android TV WebViews (Fully Kiosk) turn the remote's OK button into a key press AND a
  // fake tap at the same spot. We already acted on the key press, so swallow that echo tap —
  // otherwise it lands on whatever just opened (e.g. a dialog's backdrop) and closes it again.
  var lastKeyActivate = 0;
  function swallowEcho(e) {
    if (e.isTrusted && Date.now() - lastKeyActivate < 700) {
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    }
  }
  ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend'].forEach(function (t) {
    window.addEventListener(t, swallowEcho, { capture: true, passive: false });
  });

  // Mouse / pointer-cursor browsers: keep focus in sync with what was clicked.
  document.addEventListener('mousedown', function (e) {
    var el = e.target.closest && e.target.closest(SELECTOR);
    if (el) lastFocused = el;
    if (hooks.activity) hooks.activity();
  });

  window.Nav = {
    focus: focus,
    focusDefault: focusDefault,
    move: move,
    setScope: function (el) { scope = el || null; },
    setRotation: function (deg) { rotation = deg || 0; },
    prepInputs: prepInputs,
    leaveGroup: leaveGroup,
    setTouchMode: function (on) { touchMode = !!on; },
    getScope: function () { return scope; },
    forget: function () { lastFocused = null; },
    blur: function () {
      var a = document.activeElement;
      if (a && a !== document.body && a.blur) a.blur();
    },
    on: function (name, fn) { hooks[name] = fn; }
  };
})();
