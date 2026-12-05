/*
 * Dewd Dewdly - the stream screen: your Dewd on a computer, for a stream, a call or a shared window.
 *
 * This page shows the same Dewd as your glasses and nothing else: no menus, a background you can see
 * through (or black, or a colour to key out), as wide as whatever it is shown in. The glasses stay
 * in charge. The Dewd they send is the Dewd shown here, and what you do there (a swipe, a meal, the
 * care menu) happens here too. In between, the Dewd here roams by itself, by the same rules.
 *
 *   live.html#K7QM2XVP9HDA           linked by that code (the part after # never reaches the web host)
 *   live.html?bg=transparent#...     see-through: for OBS, Streamlabs, TikTok LIVE Studio
 *   live.html?bg=green#...           a colour to key out: green, blue, magenta, or six hex digits
 *   live.html?zoom=0.6#...           a smaller Dewd with more room to roam (0.3 to 3)
 *   live.html?hud=1#...              its name and mood too, when it walks on
 *   live.html?dot=1#...              a small light in the corner: grey, relays reached, glasses here
 *   live.html?voice=1#...            reads the bubbles aloud on this computer
 */
(function () {
  'use strict';

  var D = window.Dewdly;
  var $ = function (id) { return document.getElementById(id); };
  var params = new window.URLSearchParams(window.location.search);
  var CODE_KEY = 'dewdly.screen.code';     // the link code, so this browser stays linked
  var WHO_KEY = 'dewdly.screen.who';       // which Dewd was last shown here
  var world = $('world'), panel = $('panel'), gear = $('gear'), dot = $('dot');

  function stored(key) {
    try { return window.localStorage.getItem(key) || ''; } catch (error) { return ''; }
  }
  function store(key, value) {
    try {
      if (value) window.localStorage.setItem(key, value);
      else window.localStorage.removeItem(key);
    } catch (error) { /* storage is off: this visit works all the same */ }
  }

  // ------------------------------------------------------------------------------------------
  // How it is shown
  // ------------------------------------------------------------------------------------------

  var COLOURS = { black: '#000000', green: '#00B140', blue: '#0047BB', magenta: '#FF00FF' };
  function backgroundFor(asked) {
    asked = String(asked || '').toLowerCase();
    if (asked === 'transparent' || asked === 'clear' || asked === 'none') return 'transparent';
    if (COLOURS[asked]) return COLOURS[asked];
    if (/^[0-9a-f]{6}$/.test(asked)) return '#' + asked;
    // Not said: OBS shows what is behind the page, so see-through; a browser window shows black.
    return window.obsstudio ? 'transparent' : '#000000';
  }
  var zoom = D.clamp(parseFloat(params.get('zoom')) || 1, 0.3, 3);
  var width = 600;

  /** The world is 600 units tall, scaled to the shorter side of the window, and as wide as the window. */
  function measure() {
    var w = window.innerWidth || 600, h = window.innerHeight || 600;
    var scale = Math.max(0.05, Math.min(w, h) / 600 * zoom);
    width = Math.max(360, Math.round(w / scale));
    world.style.width = width + 'px';
    world.style.transform = 'scale(' + scale + ')';
  }

  document.documentElement.style.background = document.body.style.background = backgroundFor(params.get('bg'));
  if (params.get('hud') === '1') document.body.classList.add('with-hud');

  // ------------------------------------------------------------------------------------------
  // The Dewd on this screen
  // ------------------------------------------------------------------------------------------

  var loadedLook = '';        // the look the stage has settled on
  var loading = false;
  var makeshiftAt = 0;        // older artwork is standing in since then (0: it is not)
  var queued = null;          // a greeting asked for while artwork was loading
  var retryAt = 0;

  function lookKey(look) { return look ? JSON.stringify(look) : ''; }

  /** Makes sure the Dewd is here in what it should wear. greeting: '', 'hello' or 'laid'. */
  function show(greeting) {
    if (!D.state.look) {
      D.stage.pause();
      loadedLook = '';
      return;
    }
    if (document.visibilityState === 'hidden') return;
    if (loading) {
      queued = greeting || queued || '';
      return;
    }
    D.catchUp();
    var looks = D.lookChoices(), key = lookKey(looks[0]);
    if (key === loadedLook) {
      if (greeting) D.stage.pause();
      if (!D.stage.isOn()) appear(greeting);
      return;
    }
    loading = true;
    (function attempt(index) {
      D.stage.load(looks[index]).then(function (ok) {
        if (lookKey(D.currentLook()) !== key) {            // it grew or was changed meanwhile: go again
          loading = false;
          var next = queued === null ? greeting : (queued || greeting);
          queued = null;
          return show(next);
        }
        if (!ok && index + 1 < looks.length) return attempt(index + 1);
        loading = false;
        if (!ok) {
          loadedLook = '';
          retryAt = Date.now() + 15000;                    // out of reach: tried again in a while
          return;
        }
        loadedLook = key;
        makeshiftAt = index > 0 ? Date.now() : 0;
        var said = queued === null ? greeting : (queued || greeting);
        queued = null;
        if (D.state.look && document.visibilityState !== 'hidden') appear(said);
      });
    })(0);
  }

  /** It walks on. A new stage of life that this screen has not shown yet comes before any greeting. */
  function appear(greeting) {
    var state = D.state, news = '';
    if (state.mode === 'grow') {
      var stage = D.lifeStage(), before = state.stageSeen;
      if (stage !== before) {
        state.stageSeen = stage;
        D.save();
        if (before && stage !== 'egg') {
          news = stage === 'baby' ? 'hatched' : stage === 'adult' ? 'grown' : stage === 'elder' ? 'elder' : 'grew';
        }
      }
    }
    D.stage.appear(news || greeting || '');
  }

  /** Every few seconds: has it grown, or is it not here though it should be? */
  function watch() {
    if (!D.state.look || loading || document.visibilityState === 'hidden') return;
    D.catchUp();
    if (!D.stage.isOn()) {
      if (Date.now() >= retryAt) show('');
      return;
    }
    if (makeshiftAt && Date.now() - makeshiftAt > 5 * 60000) {
      loadedLook = '';                                     // artwork that could not be fetched is tried again
      makeshiftAt = 0;
    }
    var grew = D.state.mode === 'grow' && D.lifeStage() !== D.state.stageSeen;
    if (!grew && lookKey(D.currentLook()) === loadedLook) return;
    if (D.stage.mode() === 'egg' && D.lifeStage() !== 'egg') return D.stage.hatch();     // it cracks open first
    D.stage.pause();
    show('');
  }
  /** The stage (an egg has cracked open) or the console (Dewdly.age) says the Dewd has changed. */
  D.onLookChange = function () {
    D.stage.pause();
    show('');
  };

  // ------------------------------------------------------------------------------------------
  // What the glasses send
  // ------------------------------------------------------------------------------------------

  /** Takes on the Dewd the glasses sent. True when it is another Dewd than the one shown before. */
  function adopt(save) {
    if (!save || typeof save !== 'object') return false;
    var who = JSON.stringify([save.mode === 'grow' ? 'grow' : 'fixed', save.look || null, save.mode === 'grow' ? save.eggMs || 0 : 0]);
    var same = !!save.look && who === stored(WHO_KEY);
    var shown = same ? D.state.stageSeen : '';
    var before = D.state.settings.size + D.state.settings.glow;
    // The two clocks need not agree. Its times are moved onto this computer's clock, so that it is
    // the same age here and hatches and grows at the same moment as on the glasses.
    var ahead = typeof save.now === 'number' ? save.now - Date.now() : 0;
    if (Math.abs(ahead) > 1500) {
      ['updatedMs', 'eggMs', 'bornMs', 'lastPlayMs', 'playfulUntilMs'].forEach(function (name) {
        if (typeof save[name] === 'number' && save[name] > 0) save[name] -= ahead;
      });
    }
    D.adopt(save);
    D.state.settings.voice = params.get('voice') === '1';     // this computer speaks only when asked to, here
    D.state.settings.awake = false;
    // This screen tells its own news: what counts is the stage it last showed, not what the glasses saw.
    D.state.stageSeen = same ? shown : (D.state.look ? D.lifeStage() : '');
    D.save();
    if (!same) {
      store(WHO_KEY, D.state.look ? who : '');
      loadedLook = '';
      show(D.state.look ? (D.currentLook().kind === 'egg' ? 'laid' : 'hello') : '');
      return true;
    }
    if (before !== D.state.settings.size + D.state.settings.glow && D.stage.isOn()) D.stage.resize();
    show('');
    return false;
  }

  function onMessage(message) {
    if (message.t === 'state') {
      adopt(message.save);
    } else if (message.t === 'care') {
      // The Dewd as it is after the care comes with the news of it.
      window.clearTimeout(waitTimer);
      waiting = false;
      if (adopt(message.save) || !D.stage.isOn()) return;
      var action = message.action, outcome = message.outcome;
      if (['feed', 'play', 'clean'].indexOf(action) < 0 || ['applied', 'not_needed', 'not_hatched'].indexOf(outcome) < 0) return;
      D.stage.react({ action: action, outcome: outcome, reply: D.careReply(action, outcome) });
    } else if (message.t === 'do') {
      act(message.what, message.dir);
    } else if (message.t === 'menu') {
      waitFor(message.open === true);
    }
  }
  // The care menu is open on the glasses: the Dewd here comes to the middle and waits as well. If the
  // glasses then go quiet (taken off, out of reach), it is let go again instead of waiting for ever.
  var waitTimer = 0, waiting = false;
  function waitFor(open) {
    window.clearTimeout(waitTimer);
    if (open && D.stage.isOn()) {
      waiting = true;
      D.stage.attend();
      waitTimer = window.setTimeout(function () { waitFor(false); }, 30000);
    } else if (waiting) {
      waiting = false;
      if (D.stage.isOn()) D.stage.release();
    }
  }
  function act(what, direction) {
    if (!D.stage.isOn()) return;
    if (what === 'come') D.stage.come(direction < 0 ? -1 : 1);
    else if (what === 'trick') D.stage.trick();
    else if (what === 'pat') D.stage.pat();
  }

  // ------------------------------------------------------------------------------------------
  // The link, and setting it up
  // ------------------------------------------------------------------------------------------

  var code = '';
  var status = { on: false, relays: 0, peers: 0 };
  var can = !!(D.link && D.link.supported);

  function link(text) {
    var clean = can ? D.link.cleanCode(text) : '';
    if (!clean) return false;
    code = clean;
    store(CODE_KEY, code);
    D.link.start({
      code: code,
      role: 'screen',
      onMessage: onMessage,
      onStatus: function (now) {
        status = now;
        if (!now.peers) waitFor(false);
        paint();
      }
    });
    paint();
    return true;
  }
  function unlink() {
    if (can) D.link.stop();
    code = '';
    status = { on: false, relays: 0, peers: 0 };
    store(CODE_KEY, '');
    store(WHO_KEY, '');
    D.stage.pause();
    D.reset();
    D.save();
    loadedLook = '';
    try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch (error) { /* stays as it is */ }
    openPanel(true);
  }

  /** This page's address for a stream source: with the code, and the background asked for. */
  function address(bg) {
    var url = new window.URL(window.location.href);
    if (bg) url.searchParams.set('bg', bg);
    else url.searchParams.delete('bg');
    url.searchParams.delete('setup');
    url.hash = code;
    return url.href;
  }
  function paint() {
    $('p-cannot').hidden = can;
    $('p-link').hidden = !can || !!code;
    $('p-linked').hidden = !can || !code;
    if (code) {
      $('link-state').textContent = status.peers > 0 ? 'Linked: your glasses are here.'
        : status.relays > 0 ? 'Linked. Waiting for your glasses: open Dewd Dewdly there, with Live link on.'
          : 'Linked. Reaching the relays...';
      $('addr-clear').textContent = address('transparent');
      $('addr-black').textContent = address('');
      $('addr-green').textContent = address('green');
    }
    dot.setAttribute('data-state', status.peers > 0 ? 'linked' : status.relays > 0 ? 'relays' : 'off');
  }
  function openPanel(open) {
    panel.hidden = !open;
    paint();
    if (open && !code && can) $('code-field').focus();
  }

  $('code-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var ok = link($('code-field').value);
    $('code-wrong').hidden = ok;
    if (ok) $('code-field').value = '';
  });
  $('unlink').addEventListener('click', unlink);
  $('hide').addEventListener('click', function () { openPanel(false); });
  gear.addEventListener('click', function () { openPanel(true); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-copy]'), function (node) {
    node.addEventListener('click', function () {
      var text = $(node.getAttribute('data-copy')).textContent;
      var done = function () {
        node.textContent = 'Copied';
        window.setTimeout(function () { node.textContent = 'Copy'; }, 1600);
      };
      try {
        window.navigator.clipboard.writeText(text).then(done, function () { /* select it by hand */ });
      } catch (error) { /* select it by hand */ }
    });
  });

  // The Set up button only comes into view while the mouse moves, so it never sits on a stream.
  var gearTimer = 0;
  document.addEventListener('mousemove', function () {
    gear.classList.add('awake');
    window.clearTimeout(gearTimer);
    gearTimer = window.setTimeout(function () { gear.classList.remove('awake'); }, 2500);
  });

  var ARROWS = { ArrowLeft: ['come', -1], ArrowRight: ['come', 1], ArrowUp: ['trick', 0], ArrowDown: ['pat', 0] };
  document.addEventListener('keydown', function (event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    var target = event.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    var key = event.key;
    if (ARROWS[key]) {
      event.preventDefault();
      if (!event.repeat && panel.hidden) act(ARROWS[key][0], ARROWS[key][1]);      // here only: the glasses are not told
    } else if (key === 'h' || key === 'H') {
      openPanel(panel.hidden);
    } else if (key === 'Escape' && !panel.hidden && code) {
      openPanel(false);
    } else if (key === 'f' || key === 'F') {
      try {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen();
      } catch (error) { /* not allowed here */ }
    }
  });

  // ------------------------------------------------------------------------------------------
  // Coming and going
  // ------------------------------------------------------------------------------------------

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      D.catchUp();
      D.save();
      D.stage.pause();
    } else {
      show('');
    }
  });
  window.addEventListener('resize', function () {
    measure();
    D.stage.setWidth(width);
  });
  window.addEventListener('hashchange', function () {
    var given = can ? D.link.cleanCode(window.location.hash.slice(1)) : '';
    if (given && given !== code) link(given);
  });
  window.setInterval(watch, 4000);
  window.setInterval(function () {
    if (document.visibilityState !== 'visible') return;
    D.catchUp();
    D.save();
  }, 60000);

  // ------------------------------------------------------------------------------------------
  // Start
  // ------------------------------------------------------------------------------------------

  measure();
  D.load();                      // the Dewd this screen showed last, so it is here before the glasses are
  D.state.settings.voice = params.get('voice') === '1';
  D.state.settings.awake = false;
  D.catchUp();
  D.stage.init({
    world: world, actor: $('actor'), body: $('body'), sprite: $('sprite'), glow: $('glow'),
    emote: $('emote'), prop: $('prop'), bubble: $('bubble'), bubbleText: $('bubble-text'),
    hud: $('hud'), hudName: $('hud-name'), hudMood: $('hud-mood')
  }, { width: width });

  // The code: in the address (a stream source carries it there), else the one this browser remembers.
  var given = can ? D.link.cleanCode(window.location.hash.slice(1)) : '';
  var remembered = can ? D.link.cleanCode(stored(CODE_KEY)) : '';
  if (given || remembered) link(given || remembered);
  dot.hidden = params.get('dot') !== '1';
  gear.hidden = false;
  openPanel(params.has('setup') || !code);
  show('');

  D.live = { status: function () { return status; }, code: function () { return code; }, unlink: unlink };
})();
