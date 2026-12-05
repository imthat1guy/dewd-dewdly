/*
 * Dewd Dewdly for Meta Ray-Ban Display - the screens and the controls.
 *
 * The glasses send the touchpad and the Neural Band to a page as plain key presses: the four
 * arrow keys and Enter. That is the whole input model here. On the stage the arrows play with the
 * Dewd and Enter opens the care menu; everywhere else the arrows move the focus and Enter chooses.
 * Back is the system's own gesture: it walks the page's history, so every screen is a history entry.
 */
(function () {
  'use strict';

  var D = window.Dewdly;
  var C = D.catalog;
  var $ = function (id) { return document.getElementById(id); };

  var world = $('world');
  var stageEl = $('stage'), menuEl = $('menu'), screenEl = $('screen'), pcEl = $('pc');
  var screenTitle = $('screen-title'), screenSub = $('screen-sub');
  var screenTop = $('screen-top'), screenBody = $('screen-body');
  var hint = $('hint');

  var MAX_DEPTH = 4;          // the glasses keep five history entries, the first page included
  var MENU_IDLE_MS = 20000;   // an untouched care menu closes by itself
  var current = { v: 'stage', d: 0, p: null };
  var loadedLook = '';        // the look whose artwork is on the stage
  var loading = false;
  var loadFailed = false;     // the artwork could not be fetched (offline before it was ever saved)
  var previousDewd = null;    // the Dewd that stays if a newly chosen one cannot be fetched
  var makeshift = false;      // older artwork is standing in for artwork that could not be fetched
  var fetchedAhead = {};      // artwork already fetched for the stage it grows into next
  var greeting = '';          // how the Dewd says hello the next time it walks on
  var menuTimer = 0, hintTimer = 0;
  var wakeLock = null;
  var pendingReaction = null; // care chosen in the menu, acted out once the menu has closed

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function button(className, label, onClick) {
    var node = el('button', className, label);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }
  function lookKey(look) { return look ? JSON.stringify(look) : ''; }
  /** The elements an egg can be hatched from: the pure ones this build has egg and baby artwork for. */
  function hatchable() {
    return (C.elements || []).filter(function (element) {
      return (C.eggs || []).indexOf(element) >= 0 && C.babies.indexOf(element) >= 0;
    });
  }

  // ------------------------------------------------------------------------------------------
  // Fitting the 600 x 600 stage to whatever it is shown on
  // ------------------------------------------------------------------------------------------

  function fit() {
    var width = window.innerWidth || 600, height = window.innerHeight || 600;
    var scale = Math.min(width, height) / 600;
    world.style.transform = Math.abs(scale - 1) < 0.001 ? '' : 'scale(' + scale + ')';
    world.style.left = Math.max(0, (width - 600 * scale) / 2) + 'px';
    world.style.top = Math.max(0, (height - 600 * scale) / 2) + 'px';
  }

  // ------------------------------------------------------------------------------------------
  // Screens are history entries, so the system's Back gesture always goes one step back
  // ------------------------------------------------------------------------------------------

  function rootView() { return D.state.look ? 'stage' : 'welcome'; }

  function go(view, params) {
    var next = { v: view, d: current.d + 1, p: params || null };
    try {
      if (current.d >= MAX_DEPTH) {
        next.d = current.d;
        window.history.replaceState(next, '');
      } else {
        window.history.pushState(next, '');
      }
    } catch (error) { /* history is unavailable (a sandboxed preview): the screens still work */ }
    current = next;
    render();
  }
  function back() {
    if (current.d > 0) {
      try { window.history.back(); return; } catch (error) { /* fall through */ }
    }
    if (current.v !== rootView()) {
      current = { v: rootView(), d: 0, p: null };
      render();
    }
  }
  function home() {
    if (current.d > 0) {
      try { window.history.go(-current.d); return; } catch (error) { /* fall through */ }
    }
    current = { v: rootView(), d: 0, p: null };
    render();
  }
  function remember(params) {
    current = { v: current.v, d: current.d, p: params };
    try { window.history.replaceState(current, ''); } catch (error) { /* see go() */ }
  }

  window.addEventListener('popstate', function (event) {
    var state = event.state;
    current = state && typeof state.v === 'string' ? { v: state.v, d: state.d | 0, p: state.p || null }
      : { v: rootView(), d: 0, p: null };
    render();
  });

  var SCREENS = {};

  function render() {
    var view = current.v;
    // The first page is the stage once a Dewd lives here, and the welcome until then.
    if (current.d === 0 || !SCREENS[view] && view !== 'stage' && view !== 'menu') view = rootView();
    if ((view === 'stage' || view === 'menu') && !D.state.look) view = 'welcome';
    current.v = view;
    world.setAttribute('data-view', view);
    window.clearTimeout(menuTimer);

    var onStage = view === 'stage' || view === 'menu', onPc = view === 'pc';
    stageEl.hidden = !onStage;
    menuEl.hidden = view !== 'menu';
    screenEl.hidden = onStage || onPc;
    pcEl.hidden = !onPc;
    // My computer keeps its picture while an answer is written over it, and lets go of it anywhere else.
    if (D.pc && !onPc) {
      if (view === 'say') D.pc.cover();
      else D.pc.close();
    }
    // A linked stream screen follows the care menu: its Dewd comes to the middle and waits, too.
    if ((view === 'menu') !== menuTold) {
      menuTold = view === 'menu';
      tell('menu', { open: menuTold });
    }

    if (!onStage) {
      D.stage.pause();
      hideHint();
      screenTop.textContent = '';
      screenBody.textContent = '';
      screenBody.scrollTop = 0;
      screenSub.textContent = '';
      SCREENS[view](current.p || {});
      return;
    }
    walkOn();
    if (view === 'menu') {
      hideHint();
      D.stage.hideHud();
      if (D.stage.isOn()) D.stage.attend();
      renderMenu();
      armMenuTimer();
    } else {
      var reaction = pendingReaction;
      pendingReaction = null;
      if (D.stage.isOn()) {
        if (reaction) D.stage.react(reaction);
        else D.stage.release();
        backOnStage(!!reaction);
      }
      focus($('stage-btn'));
    }
  }

  // ------------------------------------------------------------------------------------------
  // The stage
  // ------------------------------------------------------------------------------------------

  /** Makes sure the Dewd is on the stage: loads its artwork if needed, then lets it walk on. */
  function walkOn() {
    if (D.stage.isOn() || loading) return;
    D.catchUp();
    // What it should wear now; a Dewd that has grown can fall back on what it wore before.
    var looks = D.lookChoices();
    if (!looks.length) return;
    var key = lookKey(looks[0]);
    if (loadedLook === key) {
      D.stage.appear(takeGreeting());
      afterAppear();
      return;
    }
    loading = true;
    loadFailed = false;
    hideHint();
    (function attempt(index) {
      D.stage.load(looks[index]).then(function (ok) {
        if (lookKey(D.currentLook()) !== key) {          // it grew or was changed meanwhile: go again
          loading = false;
          return walkOnIfStage();
        }
        if (!ok && index + 1 < looks.length) return attempt(index + 1);
        loading = false;
        if (!ok) {
          loadedLook = '';
          var missing = looks[0].kind === 'egg' ? 'The egg' : D.displayName();
          if (previousDewd) {
            // A newly chosen Dewd could not be fetched: the one that lived here stays, just as it was.
            D.restore(previousDewd);
            previousDewd = null;
            greeting = '';
            D.save();
            walkOn();
            showHint(missing + " can't be reached right now, so " + D.displayName() + ' stays.', 7000);
            return;
          }
          loadFailed = true;
          showHint(missing + " can't be reached right now. Pinch to try again, or swipe for More.", 0);
          return;
        }
        previousDewd = null;
        loadedLook = key;
        makeshift = index > 0;
        walkOnIfStage();
      });
    })(0);
  }
  function walkOnIfStage() {
    if (current.v !== 'stage' && current.v !== 'menu') return;
    if (document.visibilityState === 'hidden' || D.stage.isOn()) return;
    if (loadedLook === lookKey(D.currentLook())) {
      D.stage.appear(takeGreeting());
      afterAppear();
      if (current.v === 'menu') D.stage.attend();
    } else {
      walkOn();
    }
  }

  /**
   * How it says hello this time. A new stage of life comes first: the Dewd tells you once, the next
   * time it stands on the open stage (not under the care menu, where it would be cut short).
   */
  function takeGreeting() {
    var said = greeting;
    greeting = '';
    var state = D.state;
    if (state.mode !== 'grow' || !state.look || current.v !== 'stage') return said;
    var stage = D.lifeStage(), before = state.stageSeen;
    if (stage === before) return said;
    state.stageSeen = stage;
    D.save();
    if (!before || stage === 'egg') return said;
    return stage === 'baby' ? 'hatched' : stage === 'adult' ? 'grown' : stage === 'elder' ? 'elder' : 'grew';
  }
  function afterAppear() {
    armGrowth();
    fetchAhead();
    if (current.v !== 'stage') return;
    // The controls: for an egg every time (it is only an egg for ten minutes), else the first few times.
    var egg = D.stage.mode() === 'egg';
    var seen = D.state.hints | 0;
    if (!egg && seen >= 3) return;
    if (!egg) {
      D.state.hints = seen + 1;
      D.save();
    }
    window.setTimeout(function () {
      if (current.v !== 'stage' || !D.stage.isOn() || (D.stage.mode() === 'egg') !== egg) return;
      showHint(egg ? 'it hatches by itself · swipe: say hi' : 'pinch: care · swipe: play', 6000);
    }, 5200);
  }

  // ------------------------------------------------------------------------------------------
  // Growing up while you watch
  // ------------------------------------------------------------------------------------------

  var growTimer = 0;

  /** True when a growing Dewd has reached a stage that it has not shown yet. */
  function growthPending() {
    var state = D.state;
    if (state.mode !== 'grow' || !state.look) return false;
    return D.lifeStage() !== state.stageSeen || (!!loadedLook && lookKey(D.currentLook()) !== loadedLook);
  }

  /** Sets the alarm for its next change, so that it hatches and grows in front of you. */
  function armGrowth() {
    window.clearTimeout(growTimer);
    var next = D.nextMilestone(Date.now());
    if (!next) return;
    // A little after the moment itself: an egg on the stage cracks open by its own timer first.
    growTimer = window.setTimeout(checkGrowth, Math.min(Math.max(0, next.atMs - Date.now()) + 1500, 0x7fffffff));
  }

  /** Has it reached a new stage? Then it shows it: new artwork if it has any, and a word about it. */
  function checkGrowth() {
    D.catchUp();
    if (!growthPending()) return armGrowth();
    window.clearTimeout(growTimer);
    if (document.visibilityState !== 'visible') return;       // coming back walks it on afresh
    if (current.v === 'menu' || loading) {
      growTimer = window.setTimeout(checkGrowth, 4000);       // not over the care menu: look again shortly
      return;
    }
    if (current.v !== 'stage' || !D.stage.isOn()) return;     // it tells you when the stage is next shown
    if (D.stage.mode() === 'egg') return D.stage.hatch();     // it cracks open, then asks for its new look
    showGrown();
  }
  function showGrown() {
    D.stage.pause();
    walkOn();
  }
  /** The stage (an egg has cracked open) or the console (Dewdly.age) says the Dewd has changed. */
  D.onLookChange = function () {
    if (current.v === 'stage' && document.visibilityState === 'visible' && !loading && D.stage.isOn()) showGrown();
    else checkGrowth();
  };

  /** The artwork of the stage it grows into next is fetched ahead, so growing up needs no connection. */
  function fetchAhead() {
    if (D.state.mode !== 'grow' || !D.state.look || !window.fetch) return;
    var look = D.lookAhead(Date.now());
    if (!look || lookKey(look) === loadedLook) return;
    var url = D.sheetPath(look);
    if (fetchedAhead[url]) return;
    fetchedAhead[url] = true;
    try {
      window.fetch(url).then(function (response) {
        if (!response.ok) delete fetchedAhead[url];
      }, function () { delete fetchedAhead[url]; });
    } catch (error) { delete fetchedAhead[url]; }
  }

  function showHint(text, ms) {
    window.clearTimeout(hintTimer);
    hint.textContent = text;
    hint.hidden = false;
    if (ms) hintTimer = window.setTimeout(hideHint, ms);
  }
  function hideHint() {
    window.clearTimeout(hintTimer);
    hint.hidden = true;
  }

  function stageSelect() {
    if (loading) return;
    if (!D.stage.isOn()) return walkOn();          // the artwork did not load: try again
    go('menu');
  }
  /** Back on the open stage: news that waited is told (once a care reaction has played out), and artwork is fetched ahead. */
  function backOnStage(reacting) {
    fetchAhead();
    if (growthPending()) {
      window.clearTimeout(growTimer);
      growTimer = window.setTimeout(checkGrowth, reacting ? 4200 : 700);
    }
  }
  function stageArrow(direction) {
    if (loadFailed && !loading && !D.stage.isOn()) return go('more');   // a way out while the artwork is unreachable
    if (!D.stage.isOn()) return;
    hideHint();
    if (direction === 'left') D.stage.come(-1);
    else if (direction === 'right') D.stage.come(1);
    else if (direction === 'up') D.stage.trick();
    else D.stage.pat();
    var sideways = direction === 'left' || direction === 'right';
    tell('do', { what: sideways ? 'come' : direction === 'up' ? 'trick' : 'pat', dir: direction === 'left' ? -1 : direction === 'right' ? 1 : 0 });
  }

  // ------------------------------------------------------------------------------------------
  // The care menu
  // ------------------------------------------------------------------------------------------

  var METERS = [
    ['hunger', 'Fed', 'var(--amber)'],
    ['happiness', 'Happy', 'var(--rose)'],
    ['cleanliness', 'Clean', 'var(--lavender)'],
    ['energy', 'Energy', 'var(--mint)']
  ];

  function renderMenu() {
    var mind = D.mind();
    $('menu-name').textContent = D.displayName();
    $('menu-mood').textContent = D.moodSentence(mind.reason);
    var meters = $('meters');
    meters.textContent = '';
    METERS.forEach(function (meter) {
      var value = Math.round(mind.stats[meter[0]]);
      var box = el('div', 'meter');
      box.appendChild(el('b', '', meter[1]));
      var bar = el('i');
      bar.style.setProperty('--value', value + '%');
      bar.style.setProperty('--colour', meter[2]);
      bar.setAttribute('role', 'img');
      bar.setAttribute('aria-label', meter[1] + ' ' + value + ' of 100');
      box.appendChild(bar);
      meters.appendChild(box);
    });
    // Start on what it needs most. An egg needs nothing yet, so there it is More.
    var wanted = mind.reason === 'low_cleanliness' ? 'clean' : mind.reason === 'low_hunger' ? 'feed'
      : mind.reason === 'neglected' ? 'feed' : 'play';
    focus(menuEl.querySelector(mind.reason === 'incubating' ? '[data-more]' : '[data-care="' + wanted + '"]'));
  }
  function armMenuTimer() {
    window.clearTimeout(menuTimer);
    menuTimer = window.setTimeout(function () { if (current.v === 'menu') back(); }, MENU_IDLE_MS);
  }

  Array.prototype.forEach.call(menuEl.querySelectorAll('[data-care]'), function (node) {
    node.addEventListener('click', function () {
      if (current.v !== 'menu') return;
      // An egg that hatched under the menu shows itself first; care comes after that.
      if (D.stage.mode() !== 'egg' || D.lifeStage() === 'egg') pendingReaction = D.care(node.getAttribute('data-care'));
      // The Dewd as it now is travels with the news of the care, so the screen shows both together.
      if (pendingReaction) tell('care', { action: pendingReaction.action, outcome: pendingReaction.outcome, save: D.mirror() });
      back();
    });
  });
  menuEl.querySelector('[data-more]').addEventListener('click', function () {
    if (current.v === 'menu') go('more');
  });
  $('stage-btn').addEventListener('click', function () { if (current.v === 'stage') stageSelect(); });

  // ------------------------------------------------------------------------------------------
  // Screens
  // ------------------------------------------------------------------------------------------

  function title(text, sub) {
    screenTitle.textContent = text;
    screenSub.textContent = sub || '';
  }
  function thumb(atlas, index, sizePx) {
    var node = el('span', 'thumb');
    var column = index % C.columns, row = Math.floor(index / C.columns);
    node.style.backgroundImage = 'url("' + D.artUrl('art/thumbs/' + atlas + '.webp') + '")';
    node.style.backgroundSize = (C.columns * sizePx) + 'px auto';
    node.style.backgroundPosition = (-column * sizePx) + 'px ' + (-row * sizePx) + 'px';
    return node;
  }
  function tile(atlas, index, label, isCurrent, onClick) {
    var node = button('tile', '', onClick);
    node.appendChild(thumb(atlas, index, 92));
    node.appendChild(el('span', '', label));
    if (isCurrent) {
      node.appendChild(el('small', '', 'yours'));
      node.setAttribute('aria-current', 'true');
    }
    return node;
  }

  SCREENS.welcome = function () {
    title('Dewd Dewdly', 'a little Dewd would love to live in your glasses');
    var box = el('div', 'stack');
    if (!C.babies.length && !C.originals.length) {
      box.appendChild(el('p', '', 'The Dewd artwork is missing. Run tools/build_glasses.py, then put the glasses folder online again.'));
      screenBody.appendChild(box);
      return;
    }
    var parade = el('div', 'parade');
    [0, 1, 2].forEach(function (index) {
      if (index >= C.babies.length) return;
      var one = thumb('babies', index, 96);
      one.className = '';
      parade.appendChild(one);
    });
    box.appendChild(parade);
    var hatchButton = hatchable().length ? button('btn main', 'Hatch an egg', function () { go('egg'); }) : null;
    var bringButton = button(hatchButton ? 'btn' : 'btn main', 'Bring my Dewd', function () { go('pick', { tab: 'eggs' }); });
    if (hatchButton) box.appendChild(hatchButton);
    box.appendChild(bringButton);
    box.appendChild(el('p', '', 'It stays on your glasses: no account, nothing sent anywhere unless you ask.'));
    screenBody.appendChild(box);
    focus(hatchButton || bringButton);
  };

  SCREENS.egg = function (params) {
    title('Hatch an egg', 'It hatches in 10 minutes, then grows up here');
    var grid = el('div', 'grid');
    var first = null, last = null;
    hatchable().forEach(function (element) {
      var node = tile('eggs', C.eggs.indexOf(element), D.elementName(element), false, function () {
        remember({ at: element });        // coming back lands on the egg you picked
        pickEgg(element);
      });
      grid.appendChild(node);
      first = first || node;
      if (params.at === element) last = node;
    });
    screenBody.appendChild(grid);
    focus(last || first);
  };

  SCREENS.pick = function (params) {
    var tab = params.tab === 'originals' ? 'originals' : 'eggs';
    var look = D.state.look;
    title('Choose your Dewd', tab === 'eggs' ? 'Pick its element first' : 'The ' + C.originals.length + ' Dewd originals');

    var tabs = el('div', 'tabs');
    var grid = el('div', 'grid');
    var first = null, mine = null;
    function tabButton(key, label) {
      var node = button('tab', label, function () {
        if (tab === key) return;
        remember({ tab: key });
        render();
        focus(screenEl.querySelector('.tab[aria-pressed="true"]'));
      });
      node.setAttribute('aria-pressed', tab === key ? 'true' : 'false');
      return node;
    }
    tabs.appendChild(tabButton('eggs', 'Egg-raised'));
    tabs.appendChild(tabButton('originals', 'Originals'));

    if (tab === 'eggs') {
      C.babies.forEach(function (element, index) {
        var isMine = !!look && D.state.mode === 'fixed' && look.kind === 'sheet' && look.element === element;
        var node = tile('babies', index, D.elementName(element), isMine, function () {
          remember({ tab: 'eggs', at: element });   // coming back lands on the element you opened
          go('pick2', { element: element });
        });
        grid.appendChild(node);
        first = first || node;
        if (params.at ? params.at === element : isMine) mine = node;
      });
    } else {
      C.originals.forEach(function (original, index) {
        var isMine = !!look && D.state.mode === 'fixed' && look.kind === 'original' && look.key === original.key;
        var node = tile('originals', index, original.name, isMine, function () {
          pickOne({ kind: 'original', key: original.key });
        });
        grid.appendChild(node);
        first = first || node;
        if (isMine) mine = node;
      });
    }
    // The tabs stay put above the scrolling grid.
    screenTop.appendChild(tabs);
    screenBody.appendChild(grid);
    focus(mine || first);
  };

  SCREENS.pick2 = function (params) {
    var element = params.element;
    var look = D.state.look;
    var babyIndex = C.babies.indexOf(element), teenIndex = C.teens.indexOf(element);
    var adults = C.adults[element] || [];
    if (babyIndex < 0 && teenIndex < 0 && !adults.length) return back();
    title(D.elementName(element) + ' Dewd', 'Which one is yours?');
    var grid = el('div', 'grid four');
    var first = null, mine = null;
    function add(atlas, index, label, candidate) {
      var isMine = D.state.mode === 'fixed' && lookKey(D.validLook(look)) === lookKey(candidate);
      var node = tile(atlas, index, label, isMine, function () { pickOne(candidate); });
      grid.appendChild(node);
      first = first || node;
      if (isMine) mine = node;
    }
    if (babyIndex >= 0) add('babies', babyIndex, 'Baby', { kind: 'sheet', stage: 'baby', element: element });
    if (teenIndex >= 0) add('teens', teenIndex, 'Teen', { kind: 'sheet', stage: 'teen', element: element });
    C.personalities.forEach(function (personality) {
      var forms = adults.filter(function (key) { return D.formOf(key).personality === personality; });
      if (!forms.length) return;
      grid.appendChild(el('div', 'group', D.title(personality)));
      forms.forEach(function (key) {
        add('adult-' + element, adults.indexOf(key), D.title(key),
          { kind: 'sheet', stage: 'adult', element: element, form: key });
      });
    });
    screenBody.appendChild(grid);
    focus(mine || first);
  };

  /** A Dewd was picked. One that is growing up here is asked about first; otherwise the new one moves in. */
  function pickOne(look) {
    if (D.state.mode === 'grow' && D.state.look) go('swap', { look: look });
    else choose(look);
  }
  /** An egg was picked. A Dewd that lives here is asked about first. */
  function pickEgg(element) {
    if (D.state.look) go('swap', { egg: element });
    else hatchEgg(element);
  }

  /** The picked Dewd moves in. Its care, name and settings carry over. */
  function choose(look) {
    look = D.validLook(look);
    if (!look || look.kind === 'egg') return;
    if (D.state.mode !== 'fixed' || lookKey(D.state.look) !== lookKey(look)) {
      previousDewd = D.state.look ? D.snapshot() : null;
      loadedLook = '';
      greeting = 'hello';
    }
    D.pickLook(look);
    D.save();
    D.stage.pause();
    home();
  }

  /** A new egg: it hatches in ten minutes and then grows up here, by its age and by its care. */
  function hatchEgg(element) {
    var kept = D.state.look ? D.snapshot() : null;
    if (!D.startEgg(element)) return;
    previousDewd = kept;
    D.save();
    loadedLook = '';
    greeting = 'laid';
    D.stage.pause();
    home();
  }

  /** Before a Dewd that lives here makes room for another: asked once, and keeping it is one press. */
  SCREENS.swap = function (params) {
    var egg = typeof params.egg === 'string' && C.babies.indexOf(params.egg) >= 0 ? params.egg : null;
    var look = egg ? null : D.validLook(params.look);
    if (!D.state.look || (!egg && !look)) return back();
    var name = D.displayName();
    title(egg ? 'Hatch a new egg?' : 'Change Dewd?');
    var box = el('div', 'stack');
    var text = el('p', '', '');
    text.appendChild(el('strong', '', name));
    text.appendChild(document.createTextNode(egg
      ? ' goes back to the nest. The new egg starts over, with fresh care and no name yet.'
      : ' goes back to the nest, and the Dewd you picked moves in with the same name and care.'));
    box.appendChild(text);
    var keep = button('btn main', 'Keep ' + name, back);
    box.appendChild(keep);
    box.appendChild(button('btn', egg ? 'Hatch the egg' : 'Change Dewd', function () {
      if (egg) hatchEgg(egg);
      else choose(look);
    }));
    screenBody.appendChild(box);
    focus(keep);
  };

  /** Where a Dewd that grows here stands: its stage, what comes next, and the care that has counted. */
  SCREENS.growth = function () {
    if (D.state.mode !== 'grow' || !D.state.look) return back();
    D.catchUp();
    var state = D.state, now = Date.now();
    var stage = D.lifeStage(), next = D.nextMilestone(now);
    title('Growing up', D.displayName() + ' · ' + D.lookLabel(D.currentLook()));
    var copy = el('div', 'copy');
    function line(text) { copy.appendChild(el('p', '', text)); }
    function some(count, one, many) { return count + ' ' + (count === 1 ? one : many); }
    var soon = next ? D.howLong(next.atMs - now) : '';
    if (stage === 'egg') line('Still an egg. It hatches in ' + soon + '.');
    else if (next) line(D.title(stage) + ' now, ' + (/^[aeiou]/.test(next.stage) ? 'an ' : 'a ') + next.stage + ' in ' + soon + '.');
    else line('An elder: it has grown all the way up.');

    var grownUp = stage === 'adult' || stage === 'elder';
    if (stage === 'egg' || stage === 'baby') line('Its personality shows when it becomes a kid.');
    else if (state.personality) line('Personality: ' + D.title(state.personality) + (grownUp ? '.' : '. It can still change with your care.'));
    else line(grownUp ? 'It grew up without a personality of its own.' : 'No personality yet: it comes with your care.');

    var growth = state.growth, total = { feeds: 0, cleans: 0, plays: 0, rests: 0 };
    ['baby', 'kid', 'teen'].forEach(function (key) {
      Object.keys(total).forEach(function (moment) { total[moment] += growth[key][moment]; });
    });
    if (stage !== 'egg') {
      line('Counted while growing: ' + some(total.feeds, 'meal', 'meals') + ', ' + some(total.cleans, 'bath', 'baths') + ', ' +
        some(total.plays, 'game', 'games') + ', ' + some(total.rests, "night's sleep", 'nights of sleep') + '.');
    }
    if (!grownUp) line('How you care for it while it grows shapes its personality and the adult it becomes.');
    screenBody.appendChild(copy);
    var box = el('div', 'stack');
    var done = button('btn main', 'Done', back);
    box.appendChild(done);
    screenBody.appendChild(box);
    focus(done, true);
  };

  var CYCLES = {
    size: [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']],
    chatter: [['off', 'Off'], ['sometimes', 'Sometimes'], ['chatty', 'Chatty']],
    level: [['calm', 'Calm'], ['normal', 'Normal'], ['restless', 'Restless']],
    glow: [['off', 'Off'], ['soft', 'Soft'], ['bright', 'Bright']]
  };
  function labelOf(setting) {
    var value = D.state.settings[setting];
    var match = CYCLES[setting].filter(function (option) { return option[0] === value; })[0];
    return match ? match[1] : '';
  }

  SCREENS.more = function (params) {
    title('More', D.displayName() + ' · ' + D.lookLabel(D.currentLook()));
    var rows = [];
    function row(key, label, value, onClick) {
      var node = button('row', '', function () {
        remember({ row: key });          // coming back lands on the row you left from
        onClick();
      });
      node.setAttribute('data-row', key);
      node.appendChild(el('span', '', label));
      if (value != null) node.appendChild(el('em', '', value));
      screenBody.appendChild(node);
      rows.push(node);
      return node;
    }
    function cycle(key, label) {
      var node = row(key, label, labelOf(key), function () {
        var options = CYCLES[key];
        var at = options.map(function (option) { return option[0]; }).indexOf(D.state.settings[key]);
        D.state.settings[key] = options[(at + 1) % options.length][0];
        D.save();
        node.lastChild.textContent = labelOf(key);
      });
    }
    function toggle(key, label, onChange) {
      var node = row(key, label, D.state.settings[key] ? 'On' : 'Off', function () {
        D.state.settings[key] = !D.state.settings[key];
        D.save();
        node.lastChild.textContent = D.state.settings[key] ? 'On' : 'Off';
        if (onChange) onChange(D.state.settings[key]);
      });
    }
    if (D.state.mode === 'grow') {
      row('growth', 'Growing up', D.title(D.lifeStage()), function () { go('growth'); });
    }
    row('dewd', 'Change Dewd', null, function () {
      go('pick', { tab: D.state.look && D.state.look.kind === 'original' ? 'originals' : 'eggs' });
    });
    if (hatchable().length) row('egg', 'Hatch an egg', null, function () { go('egg'); });
    row('name', 'Name', D.displayName(), function () { go('name'); });
    cycle('size', 'Size');
    cycle('chatter', 'Chatter');
    cycle('level', 'Liveliness');
    cycle('glow', 'Glow');
    if ('speechSynthesis' in window && window.SpeechSynthesisUtterance) {
      toggle('voice', 'Voice', function (on) {
        // Turning it on is the wearer's own action, so it may say hello right away.
        if (on) D.stage.speak('hello! this is my voice');
        else D.stage.hush();
      });
    }
    if (navigator.wakeLock && navigator.wakeLock.request) {
      toggle('awake', 'Stay awake', syncWakeLock);
    }
    if (D.link && D.link.supported) {
      row('link', 'Live link', !D.state.live.on ? 'Off' : linkStatus.peers > 0 ? 'Linked' : 'On', function () { go('link'); });
      if (D.pc) row('pc', 'My computer', null, function () { go('pc'); });
    }
    row('about', 'About and privacy', null, function () { go('about'); });
    row('reset', 'Start over', null, function () { go('reset'); });
    var wanted = params.row ? screenBody.querySelector('[data-row="' + params.row + '"]') : null;
    focus(wanted || rows[0]);
  };

  /** Live link: this Dewd on your computer, for a stream or a call. Off until it is turned on here. */
  SCREENS.link = function () {
    if (!D.link || !D.link.supported) return back();
    var live = D.state.live;
    title('Live link', linkLine());
    var box = el('div', 'stack');
    function words(text, className) { box.appendChild(el('p', className || '', text)); }
    if (!live.on) {
      words('Your Dewd on your computer, for a stream or a call: it shows up there and does what you do here.');
      words('While it is on, your Dewd and your swipes and care go to your computer through relay servers on the internet, encrypted with a code only you have.');
      var turnOn = button('btn main', 'Turn on', function () {
        if (!live.code) live.code = D.link.newCode();
        live.on = true;
        D.save();
        syncLink();
        render();
      });
      box.appendChild(turnOn);
      box.appendChild(button('btn', 'Not now', back));
      screenBody.appendChild(box);
      focus(turnOn);
      return;
    }
    words('On your computer, open');
    words(liveAddress(), 'where');
    words('and type this code:');
    words(D.link.showCode(live.code), 'code');
    var done = button('btn main', 'Done', back);
    box.appendChild(done);
    box.appendChild(button('btn', 'Turn off', function () {
      live.on = false;
      D.save();
      syncLink();
      render();
    }));
    box.appendChild(button('btn', 'New code', function () {
      live.code = D.link.newCode();        // every screen linked with the old code is let go
      D.save();
      D.link.stop();
      syncLink();
      render();
    }));
    screenBody.appendChild(box);
    focus(done, true);
  };

  /** My computer: a window of your computer, shown here (pc.js). Only while this view is open. */
  SCREENS.pc = function () {
    if (!D.pc) return back();
    D.pc.open();
  };

  /**
   * Say: a few words, written with the glasses' own composer, that your computer posts to the
   * Discord channel you set up on its Dewd Desk page. The words go to your computer over Live link.
   */
  var sayCount = 0, saying = null;
  var SAY_WHY = {
    none: 'No Discord channel is set on your computer.',
    refused: 'Discord did not take it.',
    offline: 'Your computer could not reach Discord.',
    busy: 'That was a lot at once. Try again in a moment.',
    silent: 'Your computer did not answer.',
    unlinked: 'Live link is not connected.'
  };
  SCREENS.say = function () {
    title('Say', 'To your Discord channel');
    var box = el('div', 'stack');
    var field = el('input', 'field');
    field.type = 'text';
    field.maxLength = 1000;
    field.autocomplete = 'off';
    field.setAttribute('aria-label', 'Your message');
    field.placeholder = 'Your message';
    var note = el('p', '', '');
    note.setAttribute('role', 'status');
    function finish(ok, why) {
      if (saying) window.clearTimeout(saying.timer);
      saying = null;
      if (current.v !== 'say' || !box.isConnected) return;
      if (!ok) {
        note.textContent = 'Not sent. ' + (SAY_WHY[why] || 'It did not go through.');
        return focus(send);
      }
      note.textContent = 'Sent';
      field.value = '';
      window.setTimeout(function () { if (current.v === 'say' && box.isConnected) back(); }, 900);
    }
    var send = button('btn main', 'Send', function () {
      if (saying) return;
      var text = field.value.replace(/\s+/g, ' ').trim();
      if (!text) return focus(field);
      var ref = ++sayCount;               // which of the things said the computer's answer is about
      note.textContent = 'Sending...';
      saying = { ref: ref, done: finish, timer: window.setTimeout(function () { finish(false, 'silent'); }, 9000) };
      var words = { text: text, ref: ref }, to = D.pc && D.pc.sayTo ? D.pc.sayTo() : '';
      if (to) words.to = to;              // Dewd Desk open twice on the computer: one page posts it, not both
      if (!tell('say', words)) finish(false, 'unlinked');
    });
    // The glasses' own composer (dictation, handwriting, keyboard) writes into the field and
    // reports the finished text; then Send is one press away.
    field.addEventListener('change', function () { focus(send); });
    box.appendChild(field);
    box.appendChild(send);
    box.appendChild(button('btn', 'Back', back));
    box.appendChild(note);
    screenBody.appendChild(box);
    focus(field);
  };
  function heardSaid(message) {
    if (saying && message.to === D.link.id() && message.ref === saying.ref) saying.done(message.ok === true, String(message.why || ''));
  }

  SCREENS.name = function () {
    title('Name', 'What is your Dewd called?');
    var box = el('div', 'stack');
    var field = el('input', 'field');
    field.type = 'text';
    field.maxLength = 24;
    field.autocomplete = 'off';
    field.spellcheck = false;
    field.setAttribute('aria-label', 'Name');
    field.placeholder = D.defaultName(D.state.look);
    field.value = D.state.name;
    var save = button('btn main', 'Save', function () {
      D.state.name = field.value.replace(/\s+/g, ' ').trim().slice(0, 24);
      D.save();
      back();
    });
    var keep = button('btn', 'Keep ' + D.displayName(), back);
    // The glasses' own composer (dictation, handwriting, keyboard) writes into the field and
    // reports the finished text; then Save is one press away.
    field.addEventListener('change', function () { focus(save); });
    box.appendChild(field);
    box.appendChild(save);
    box.appendChild(keep);
    screenBody.appendChild(box);
    focus(field);
  };

  SCREENS.about = function () {
    title('About and privacy');
    var copy = el('div', 'copy');
    [
      "Your Dewd's look, name, care and settings are saved on these glasses only. There is no account, and the app only downloads its own pictures. Nothing is sent anywhere unless you turn on Live link.",
      'It is not linked to the Dewd Dewdly phone app yet, so care here and care on your phone are separate for now.',
      'Voice, Stay awake and Live link are off until you turn them on. Voice reads the bubbles aloud through the speakers, where people nearby can hear. Stay awake asks the glasses to keep the display on, which uses more battery.',
      'Live link shows this Dewd on your own computer, for a stream or a call. While it is on, your Dewd (its look, name, care and settings) and your swipes and care go to your computer through public relay servers on the internet. They are encrypted with your link code, so the relays cannot read them. Anyone you give the code to can see and move your Dewd.',
      'My computer shows a window of your own computer here, over Live link: only what you choose to share on its Dewd Desk page, and only while you have My computer open. The picture goes from your computer to these glasses the way a video call does, encrypted; to find a way to each other, both ends ask address servers run by Google and Cloudflare, as video calls do. The display stays on while a picture shows. With your link code, someone else could see what you share.',
      'Say sends the words you write to your computer, which posts them to the Discord channel you set up there.'
    ].forEach(function (text) { copy.appendChild(el('p', '', text)); });
    copy.appendChild(el('p', 'fine', 'Developer preview 0.6 · Nunito font © The Nunito Project Authors, SIL Open Font License 1.1.'));
    screenBody.appendChild(copy);
    var box = el('div', 'stack');
    var done = button('btn main', 'Done', back);
    box.appendChild(done);
    screenBody.appendChild(box);
    focus(done, true);
  };

  SCREENS.reset = function () {
    var name = D.displayName();
    title('Start over?');
    var box = el('div', 'stack');
    var text = el('p', '', '');
    text.appendChild(el('strong', '', name));
    text.appendChild(document.createTextNode(' goes back to the nest, and its care, name and settings on these glasses are cleared.'));
    box.appendChild(text);
    var keep = button('btn main', 'Keep ' + name, back);
    box.appendChild(keep);
    box.appendChild(button('btn', 'Start over', function () {
      D.stage.pause();
      D.reset();
      D.save();
      loadedLook = '';
      greeting = '';
      previousDewd = null;
      makeshift = false;
      window.clearTimeout(growTimer);
      syncWakeLock();
      window.setTimeout(syncLink, 900);     // a linked screen is told the Dewd is gone, then the link is off
      home();
    }));
    screenBody.appendChild(box);
    focus(keep);
  };

  // ------------------------------------------------------------------------------------------
  // Focus and keys
  // ------------------------------------------------------------------------------------------

  function scope() { return current.v === 'menu' ? menuEl : current.v === 'pc' ? pcEl : screenEl; }
  function isField(node) { return !!node && (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA' || node.isContentEditable); }

  function focus(node, keepScroll) {
    if (!node) return;
    try { node.focus({ preventScroll: true }); } catch (error) { node.focus(); }
    if (!keepScroll && node.scrollIntoView && screenBody.contains(node)) {
      node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  function focusable() {
    return Array.prototype.filter.call(scope().querySelectorAll('button, input, a[href]'), function (node) {
      return !node.disabled && node.getClientRects().length > 0;
    });
  }
  function scrollBody(direction) {
    if (current.v === 'menu') return;
    var step = direction === 'down' ? 150 : direction === 'up' ? -150 : 0;
    if (step) screenBody.scrollTop += step;
  }

  /**
   * Moves the focus to the nearest control in a direction, by where things are on screen. Sideways
   * only along the same row; up and down prefer the same column. With nothing to move to, a long
   * page scrolls instead.
   */
  function moveFocus(direction) {
    var list = focusable();
    if (!list.length) return scrollBody(direction);
    var active = document.activeElement;
    if (list.indexOf(active) < 0) return focus(list[0]);
    var a = active.getBoundingClientRect();
    var ax = (a.left + a.right) / 2, ay = (a.top + a.bottom) / 2;
    var sideways = direction === 'left' || direction === 'right';
    var best = null, bestScore = Infinity;
    list.forEach(function (node) {
      if (node === active) return;
      var r = node.getBoundingClientRect();
      var cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
      var along, across, overlap;
      if (sideways) {
        if (direction === 'right' ? cx <= ax + 1 : cx >= ax - 1) return;
        overlap = Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 0;
        if (!overlap) return;
        along = direction === 'right' ? r.left - a.right : a.left - r.right;
        across = Math.abs(cy - ay);
      } else {
        if (direction === 'down' ? cy <= ay + 1 : cy >= ay - 1) return;
        overlap = Math.min(a.right, r.right) - Math.max(a.left, r.left) > 0;
        along = direction === 'down' ? r.top - a.bottom : a.top - r.bottom;
        across = Math.abs(cx - ax);
      }
      var score = Math.max(0, along) + across * (overlap ? 0.3 : 2.2) + (overlap ? 0 : 400);
      if (score < bestScore) {
        bestScore = score;
        best = node;
      }
    });
    if (best) focus(best);
    else scrollBody(direction);
  }

  var ARROWS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

  // One press chooses once. If a device ever delivers the same press twice (a key and a tap, say),
  // the second one is dropped, so a switch does not flip straight back.
  var lastChoice = { node: null, at: 0 };
  document.addEventListener('click', function (event) {
    var node = event.target && event.target.closest ? event.target.closest('button') : null;
    if (!node) return;
    var now = Date.now();
    if (lastChoice.node === node && now - lastChoice.at < 280) {
      event.stopImmediatePropagation();
      event.preventDefault();
      return;
    }
    lastChoice = { node: node, at: now };
  }, true);

  document.addEventListener('keydown', function (event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    var key = event.key;
    var active = document.activeElement;
    var typing = isField(active);
    if (current.v === 'menu') armMenuTimer();
    // My computer: while a picture shows, the arrows look around it and Enter opens its little bar.
    if (current.v === 'pc' && D.pc && D.pc.key(key)) {
      event.preventDefault();
      return;
    }

    if (key === 'Enter') {
      if (typing) return;                 // the field opens the glasses' own text composer
      event.preventDefault();             // we choose once ourselves, so nothing is chosen twice
      if (event.repeat) return;
      if (current.v === 'stage') return stageSelect();
      if (active && scope().contains(active) && typeof active.click === 'function') active.click();
      else focus(focusable()[0]);
      return;
    }
    var direction = ARROWS[key];
    if (direction) {
      if (typing && (direction === 'left' || direction === 'right')) return;   // the caret, on a keyboard
      event.preventDefault();
      if (current.v === 'stage') {
        if (!event.repeat) stageArrow(direction);
        return;
      }
      moveFocus(direction);
      return;
    }
    // A keyboard's Escape stands in for the Back gesture when previewing on a computer.
    if (key === 'Escape') {
      event.preventDefault();
      back();
    }
  });

  // ------------------------------------------------------------------------------------------
  // Coming and going
  // ------------------------------------------------------------------------------------------

  function syncWakeLock() {
    if (!navigator.wakeLock || !navigator.wakeLock.request) return;
    // Stay awake is a setting; a picture of your computer keeps the display on while it shows.
    var want = (D.state.settings.awake || !!(D.pc && D.pc.live())) && document.visibilityState === 'visible';
    if (want && !wakeLock) {
      try {
        navigator.wakeLock.request('screen').then(function (lock) {
          wakeLock = lock;
          lock.addEventListener('release', function () { if (wakeLock === lock) wakeLock = null; });
          syncWakeLock();                   // it may no longer be wanted by the time it is granted
        }).catch(function () { /* the glasses said no: the display sleeps as usual */ });
      } catch (error) { /* same */ }
    } else if (!want && wakeLock) {
      var lock = wakeLock;
      wakeLock = null;
      try { lock.release().catch(function () {}); } catch (error) { /* already released */ }
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      D.catchUp();
      D.save();
      D.stage.pause();
      window.clearTimeout(menuTimer);
      if (D.pc) D.pc.close();             // the display is off: no picture is asked for
    } else {
      D.catchUp();
      if (makeshift) loadedLook = '';     // artwork that could not be fetched before is tried again
      // The Dewd walks back on; any other screen is left exactly as it was.
      if (current.v === 'stage' || current.v === 'menu') render();
    }
    syncWakeLock();
    syncLink();
    if (D.pc && current.v === 'pc' && document.visibilityState === 'visible') D.pc.open();
  });
  window.addEventListener('online', function () {
    // Back in reach: what could not be fetched before is tried again without being asked.
    if (loading || current.v !== 'stage' || document.visibilityState !== 'visible') return;
    if (loadFailed && !D.stage.isOn()) return walkOn();
    if (!makeshift || !D.stage.isOn()) return;
    loadedLook = '';
    greeting = 'back';
    showGrown();
  });
  window.addEventListener('pagehide', function () {
    D.catchUp();
    D.save();
  });
  window.addEventListener('resize', fit);
  window.setInterval(function () {
    if (document.visibilityState !== 'visible') return;
    D.catchUp();
    D.save();
    if (growthPending()) checkGrowth();     // a safety net under the growth alarm
  }, 60000);

  // ------------------------------------------------------------------------------------------
  // Live link: this Dewd on your computer, for a stream or a call (see link.js and live.js)
  // ------------------------------------------------------------------------------------------
  // Off until it is turned on in More. Turned on, the Dewd itself and what you do with it here go
  // to the computer, encrypted with the link code. The glasses stay the one place the Dewd is kept.
  // The same link is how My computer (pc.js) and the computer's Dewd Desk page arrange a picture.

  var linkStatus = { on: false, relays: 0, peers: 0 };
  var menuTold = false, stateTimer = 0;

  function pageAddress(page) {
    return window.location.host + window.location.pathname.replace(/[^/]*$/, '') + page;
  }
  function liveAddress() { return pageAddress('live.html'); }
  function deskAddress() { return pageAddress('desk.html'); }
  function linkLine() {
    if (!D.state.live.on) return 'Off';
    if (linkStatus.peers > 0) return 'Linked to your computer';
    return linkStatus.relays > 0 ? 'Waiting for your computer' : 'Connecting';
  }
  /** The link runs while it is turned on and the display is on; otherwise it is closed. */
  function syncLink() {
    if (!D.link || !D.link.supported) return;
    var want = D.state.live.on && !!D.state.live.code && document.visibilityState === 'visible';
    if (want && !D.link.isOn()) {
      D.link.start({
        code: D.state.live.code,
        role: 'remote',
        onPeer: function () { sendState(); },             // a screen has turned up: it gets the Dewd at once
        onMessage: function (message, role) {
          if (role !== 'screen') return;                  // only the computer's pages are listened to
          if (D.pc) D.pc.message(message);
          if (message.t === 'said') heardSaid(message);
        },
        onStatus: function (status) {
          linkStatus = status;
          if (current.v === 'link') screenSub.textContent = linkLine();
          if (D.pc) D.pc.status();
        }
      });
    } else if (!want && D.link.isOn()) {
      D.link.stop();
      linkStatus = { on: false, relays: 0, peers: 0 };
      if (D.pc) D.pc.status();
    }
  }
  /** Sends to the computer; false when the link is not up. */
  function tell(type, body) {
    return !!(D.link && D.link.isOn() && D.link.send(type, body));
  }
  function sendState() { tell('state', { save: D.mirror() }); }
  // Whenever the Dewd is saved, a linked screen hears of it a moment later (many saves, one message).
  var saveDewd = D.save;
  D.save = function () {
    saveDewd();
    if (!D.link || !D.link.isOn()) return;
    window.clearTimeout(stateTimer);
    stateTimer = window.setTimeout(sendState, 300);
  };

  // ------------------------------------------------------------------------------------------
  // Start
  // ------------------------------------------------------------------------------------------

  D.load();
  D.catchUp();
  D.stage.init({
    world: world, actor: $('actor'), body: $('body'), sprite: $('sprite'), glow: $('glow'),
    emote: $('emote'), prop: $('prop'), bubble: $('bubble'), bubbleText: $('bubble-text'),
    hud: $('hud'), hudName: $('hud-name'), hudMood: $('hud-mood')
  });
  if (D.pc) {
    D.pc.init({ video: $('pc-video'), note: $('pc-note'), text: $('pc-text'), act: $('pc-act'), say: $('pc-say'), bar: $('pc-bar'), hint: $('pc-hint') },
      { go: go, focus: focus, address: deskAddress, status: function () { return linkStatus; }, awake: syncWakeLock });
  }
  fit();
  current = { v: rootView(), d: 0, p: null };
  try { window.history.replaceState(current, ''); } catch (error) { /* see go() */ }
  render();
  syncWakeLock();
  syncLink();

  // Offline: after the first visit the app opens without a connection.
  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* the app works without it */ });
      window.setTimeout(forgetOldArtwork, 8000);
    });
    // On a first visit the keeper of offline copies takes over a moment after the page has started.
    // Artwork fetched before that moment is fetched once more, through it, so that it is kept as well.
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      try {
        var root = new URL('art/', window.location.href).href, again = {};
        window.performance.getEntriesByType('resource').forEach(function (entry) {
          if (entry.name.indexOf(root) === 0) again[entry.name] = true;
        });
        Object.keys(again).forEach(function (url) { window.fetch(url).catch(function () { /* a nicety */ }); });
      } catch (error) { /* a nicety */ }
      fetchedAhead = {};
      fetchAhead();
    });
  }

  /** Kept artwork from an earlier build of the art is let go, so the glasses' storage does not fill up. */
  function forgetOldArtwork() {
    if (!window.caches || !C.art) return;
    var mark = 'v=' + encodeURIComponent(C.art);
    window.caches.keys().then(function (names) {
      names.filter(function (name) { return name.indexOf('dewdly-art-') === 0; }).forEach(function (name) {
        window.caches.open(name).then(function (cache) {
          cache.keys().then(function (requests) {
            requests.forEach(function (request) {
              var query = request.url.split('?')[1] || '';
              if (query.indexOf('v=') === 0 && query !== mark) cache.delete(request);
            });
          });
        });
      });
    }).catch(function () { /* nothing kept, nothing to forget */ });
  }

  D.app = { go: go, back: back, home: home, current: function () { return current; } };
})();
