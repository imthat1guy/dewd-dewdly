/*
 * Dewd Dewdly for Meta Ray-Ban Display - the Dewd itself: its saved state, its life stage, its care
 * rules, its mood and what it says. No drawing in here.
 *
 * The rules are the phone app's own (domain/PetRules.kt, PetEngine.kt, DewdGrowth.kt) and the lines
 * are its own voice (widget/living/DewdBubbles.kt), so a Dewd behaves the same in your glasses as on
 * your phone. What the glasses cannot know (steps, calendar, coins) is left out.
 */
(function () {
  'use strict';

  var D = (window.Dewdly = window.Dewdly || {});
  var CATALOG = window.DEWD_CATALOG || {
    art: 'none', thumb: 96, columns: 8, elements: [], personalities: [], forms: [],
    babies: [], teens: [], adults: {}, originals: []
  };
  D.catalog = CATALOG;

  // ------------------------------------------------------------------------------------------
  // Small helpers
  // ------------------------------------------------------------------------------------------

  D.clamp = function (value, min, max) { return value < min ? min : value > max ? max : value; };
  D.rand = function (min, max) { return min + Math.random() * (max - min); };
  D.randInt = function (min, maxInclusive) { return Math.floor(D.rand(min, maxInclusive + 1)); };
  D.pick = function (list) { return list[Math.floor(Math.random() * list.length)]; };

  /** Picks a key of {key: weight}; null when nothing has weight. */
  D.weighted = function (weights) {
    var total = 0, key;
    for (key in weights) if (weights[key] > 0) total += weights[key];
    if (total <= 0) return null;
    var roll = Math.random() * total, last = null;
    for (key in weights) {
      if (!(weights[key] > 0)) continue;
      last = key;
      roll -= weights[key];
      if (roll < 0) return key;
    }
    return last;
  };

  /** 'fire-water' -> 'Fire + Water'; 'guardian-cuddlebug' -> 'Guardian Cuddlebug'. */
  D.title = function (key) {
    return String(key).split('-').map(function (word) {
      return word.charAt(0).toUpperCase() + word.slice(1);
    }).join(' ');
  };
  D.elementName = function (key) {
    return String(key).split('-').map(function (word) {
      return word.charAt(0).toUpperCase() + word.slice(1);
    }).join(' + ');
  };

  // ------------------------------------------------------------------------------------------
  // Looks: which artwork a Dewd wears
  // ------------------------------------------------------------------------------------------
  // { kind: 'sheet', stage: 'baby' | 'teen' | 'adult', element, form }   an egg-raised Dewd
  // { kind: 'original', key }                                             one of the Dewd originals
  // { kind: 'egg', element }                                              an egg, before it hatches
  //
  // A Dewd is either "fixed" (it keeps the look that was picked, to match a phone Dewd) or it
  // "grows": it is saved as the egg it started as, and what it wears follows from its age and from
  // the care it got (see D.currentLook).

  var formByKey = {};
  CATALOG.forms.forEach(function (form) { formByKey[form.key] = form; });
  var originalByKey = {};
  CATALOG.originals.forEach(function (original) { originalByKey[original.key] = original; });
  D.formOf = function (key) { return formByKey[key] || null; };
  D.originalOf = function (key) { return originalByKey[key] || null; };

  /** The look if the catalog really has it, else null. */
  D.validLook = function (look) {
    if (!look || typeof look !== 'object') return null;
    if (look.kind === 'original') {
      return originalByKey[look.key] ? { kind: 'original', key: look.key } : null;
    }
    if (look.kind === 'egg') {
      return CATALOG.babies.indexOf(look.element) >= 0 ? { kind: 'egg', element: look.element } : null;
    }
    if (look.kind !== 'sheet') return null;
    if (look.stage === 'baby' && CATALOG.babies.indexOf(look.element) >= 0) {
      return { kind: 'sheet', stage: 'baby', element: look.element };
    }
    if (look.stage === 'teen' && CATALOG.teens.indexOf(look.element) >= 0) {
      return { kind: 'sheet', stage: 'teen', element: look.element };
    }
    if (look.stage === 'adult' && formByKey[look.form] &&
        (CATALOG.adults[look.element] || []).indexOf(look.form) >= 0) {
      return { kind: 'sheet', stage: 'adult', element: look.element, form: look.form };
    }
    return null;
  };

  D.lookPersonality = function (look) {
    if (look && look.kind === 'sheet' && look.stage === 'adult' && formByKey[look.form]) {
      return formByKey[look.form].personality;
    }
    return null;
  };

  /**
   * Artwork is kept on the glasses after its first download. The build's fingerprint rides along
   * in the address, so re-made artwork is fetched afresh instead of the kept copy.
   */
  D.artUrl = function (path) { return path + '?v=' + encodeURIComponent(CATALOG.art); };

  /** The pose sheet of an egg-raised look (the same paths as the phone app's DewdArt). */
  D.sheetPath = function (look) {
    var root = 'art/dewds/animations/';
    if (look.stage === 'adult') {
      return D.artUrl(root + 'adult/' + look.element + '/' + formByKey[look.form].personality + '/' + look.form + '.webp');
    }
    return D.artUrl(root + look.stage + '/' + look.element + '.webp');
  };
  D.clipPath = function (key, clip) { return D.artUrl('art/dewds/originals/' + key + '/' + clip + '.webp'); };
  D.eggPath = function (element) { return D.artUrl('art/dewds/portraits/egg/' + element + '.webp'); };

  /** What to call a look before its owner has named it. */
  D.defaultName = function (look) {
    if (look && look.kind === 'original' && originalByKey[look.key]) return originalByKey[look.key].name;
    return 'Dewd';
  };

  /**
   * One line saying which Dewd this is: 'Fire · Guardian Cuddlebug', 'Water · Baby', 'Original · Fire',
   * 'Fire · Egg'. For a Dewd that grows here, pass D.currentLook(): the stage is the one it has reached.
   */
  D.lookLabel = function (look) {
    if (!look) return '';
    if (look.kind === 'original') {
      var original = originalByKey[look.key];
      return 'Original' + (original && original.element ? ' · ' + D.elementName(original.element) : '');
    }
    if (look.kind === 'egg') return D.elementName(look.element) + ' · Egg';
    var growing = D.state.mode === 'grow';
    var stage = growing ? D.lifeStage() : look.stage;
    var form = growing ? D.state.adultForm : look.form;
    var what = (stage === 'adult' || stage === 'elder') && form
      ? (stage === 'elder' ? 'Elder ' : '') + D.title(form) : D.title(stage);
    return D.elementName(look.element) + ' · ' + what;
  };

  // ------------------------------------------------------------------------------------------
  // Saved state (localStorage; everything stays on the glasses)
  // ------------------------------------------------------------------------------------------

  // The stream screen on the computer (live.html) keeps its copy of the Dewd under a key of its own.
  var STORE_KEY = window.DEWD_STORE_KEY || 'dewdly.glasses.v1';
  var SIZES = { s: 120, m: 152, l: 184 };
  D.SIZES = SIZES;

  function freshStats() {
    // A newly hatched Dewd's stats (PetStats defaults).
    return { hunger: 80, happiness: 85, cleanliness: 90, energy: 90, bond: 0 };
  }

  function moments() { return { feeds: 0, cleans: 0, plays: 0, journeys: 0, rests: 0 }; }
  function freshGrowth() { return { baby: moments(), kid: moments(), teen: moments() }; }

  function freshState() {
    return {
      v: 1,
      look: null,
      name: '',
      stats: freshStats(),
      updatedMs: Date.now(),
      lastPlayMs: 0,
      playfulUntilMs: 0,
      lastLine: '',
      hints: 0,
      mode: 'fixed',
      element: '',
      bornMs: 0,
      eggMs: 0,
      growth: freshGrowth(),
      personality: null,
      personalityLocked: false,
      adultForm: null,
      stageSeen: '',
      settings: { size: 'm', chatter: 'sometimes', level: 'normal', glow: 'soft', voice: false, awake: false },
      live: { on: false, code: '' }
    };
  }

  function number(value, fallback, min, max) {
    return typeof value === 'number' && isFinite(value) ? D.clamp(value, min, max) : fallback;
  }
  function oneOf(value, options, fallback) { return options.indexOf(value) >= 0 ? value : fallback; }

  /** Whatever was saved, made safe: wrong or missing values fall back to a fresh Dewd's. */
  function sanitize(raw) {
    var state = freshState();
    if (!raw || typeof raw !== 'object') return state;
    state.look = D.validLook(raw.look);
    state.name = typeof raw.name === 'string' ? raw.name.slice(0, 24) : '';
    var stats = raw.stats || {};
    state.stats = {
      hunger: number(stats.hunger, 80, 0, 100),
      happiness: number(stats.happiness, 85, 0, 100),
      cleanliness: number(stats.cleanliness, 90, 0, 100),
      energy: number(stats.energy, 90, 0, 100),
      bond: number(stats.bond, 0, 0, 100)
    };
    var now = Date.now();
    state.updatedMs = number(raw.updatedMs, now, 0, now);
    state.lastPlayMs = number(raw.lastPlayMs, 0, 0, now);
    state.playfulUntilMs = number(raw.playfulUntilMs, 0, 0, now + 3600000);
    state.lastLine = typeof raw.lastLine === 'string' ? raw.lastLine.slice(0, 40) : '';
    state.hints = number(raw.hints, 0, 0, 99);
    // A Dewd hatched here: its look follows from its age and its early care, as on the phone.
    var count = function (value) { return Math.round(number(value, 0, 0, 100000)); };
    var rawGrowth = raw.growth || {};
    ['baby', 'kid', 'teen'].forEach(function (stage) {
      var m = rawGrowth[stage] || {};
      state.growth[stage] = {
        feeds: count(m.feeds), cleans: count(m.cleans), plays: count(m.plays),
        journeys: count(m.journeys), rests: count(m.rests)
      };
    });
    var personalities = CATALOG.personalities || [];
    // A Dewd that grows here is saved as the egg it came from. An egg that is not growing cannot
    // be: it is let go, and the welcome is shown again.
    state.mode = raw.mode === 'grow' && state.look && state.look.kind === 'egg' ? 'grow' : 'fixed';
    if (state.mode === 'fixed' && state.look && state.look.kind === 'egg') state.look = null;
    if (state.mode === 'grow') {
      state.element = state.look.element;
      state.eggMs = number(raw.eggMs, now, 0, now);
      state.bornMs = number(raw.bornMs, state.eggMs + EGG_MS, state.eggMs, now + EGG_MS);
      state.personality = personalities.indexOf(raw.personality) >= 0 ? raw.personality : null;
      state.personalityLocked = raw.personalityLocked === true;
      state.adultForm = formByKey[raw.adultForm] && formByKey[raw.adultForm].personality === state.personality
        ? raw.adultForm : null;
      state.stageSeen = oneOf(raw.stageSeen, ['egg', 'baby', 'kid', 'teen', 'adult', 'elder'], '');
    } else {
      state.growth = freshGrowth();
    }
    var settings = raw.settings || {};
    state.settings = {
      size: oneOf(settings.size, ['s', 'm', 'l'], 'm'),
      chatter: oneOf(settings.chatter, ['off', 'sometimes', 'chatty'], 'sometimes'),
      level: oneOf(settings.level, ['calm', 'normal', 'restless'], 'normal'),
      glow: oneOf(settings.glow, ['off', 'soft', 'bright'], 'soft'),
      voice: settings.voice === true,
      awake: settings.awake === true
    };
    // The live link to the computer: off unless it was turned on, and never without a whole code.
    var live = raw.live || {};
    var code = typeof live.code === 'string' && /^[A-HJKMNP-Z2-9]{12}$/.test(live.code) ? live.code : '';
    state.live = { on: live.on === true && !!code, code: code };
    return state;
  }

  var memoryOnly = false;
  D.load = function () {
    var raw = null;
    try {
      raw = JSON.parse(window.localStorage.getItem(STORE_KEY) || 'null');
    } catch (error) {
      raw = null;
    }
    D.state = sanitize(raw);
    return D.state;
  };
  D.save = function () {
    if (memoryOnly) return;
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(D.state));
    } catch (error) {
      // Storage is full or switched off: carry on from memory, the Dewd is fine for this visit.
      memoryOnly = true;
    }
  };
  D.reset = function () {
    try { window.localStorage.removeItem(STORE_KEY); } catch (error) { /* nothing to remove */ }
    D.state = freshState();
    return D.state;
  };

  /** The whole Dewd as it is now, to put back if the one chosen instead cannot be fetched. */
  D.snapshot = function () { return JSON.parse(JSON.stringify(D.state)); };
  D.restore = function (kept) {
    var settings = D.state.settings;
    D.state = sanitize(kept);
    D.state.settings = settings;
    return D.state;
  };
  /** The Dewd as the stream screen needs it: all that makes it itself, and nothing about the link. */
  D.mirror = function () {
    var copy = D.snapshot();
    delete copy.live;
    delete copy.hints;
    copy.now = Date.now();       // this end's clock, so the other end can allow for the difference
    return copy;
  };
  /** The stream screen takes on the Dewd its glasses sent (made safe like any saved Dewd). */
  D.adopt = function (raw) {
    D.state = sanitize(raw);
    return D.state;
  };

  D.displayName = function () { return D.state.name || D.defaultName(D.state.look); };
  /** How tall it stands: the chosen size, a little smaller while it is still growing. */
  D.sizePx = function () {
    var look = D.currentLook();
    var stage = !look ? 'adult' : look.kind === 'original' ? 'original' : look.kind === 'egg' ? 'egg'
      : D.state.mode === 'grow' ? D.lifeStage() : look.stage;
    var grown = stage === 'egg' ? 0.8 : stage === 'baby' ? 0.86 : stage === 'kid' ? 0.9 : stage === 'teen' ? 0.94 : 1;
    return Math.round(SIZES[D.state.settings.size] * grown);
  };

  // ------------------------------------------------------------------------------------------
  // Care rules (PetRules.kt, PetEngine.kt)
  // ------------------------------------------------------------------------------------------

  var HOUR = 3600000;
  var RULES = {
    SLEEP_START_HOUR: 22, SLEEP_END_HOUR: 7,
    SLICE_MS: 5 * 60000, MAX_ELAPSED_MS: 14 * 24 * HOUR,
    HUNGER_DECAY: 1.25, HAPPINESS_DECAY: 1.0, CLEANLINESS_DECAY: 0.75,
    ASLEEP_DECAY_FACTOR: 0.5, CARE_DECAY_FLOOR: 20,
    CUDDLEBUG_HAPPINESS: 0.75, DAYDREAM_DOT_HAPPINESS: 0.25,
    ENERGY_DECAY_AWAKE: 3.0, ENERGY_REST_ASLEEP: 15.0,
    FEED_HUNGER: 16, FEED_HAPPINESS: 2, FEED_REFUSED_ABOVE: 90,
    CLEAN_CLEANLINESS: 20, CLEAN_REFUSED_FROM: 99,
    PLAY_HAPPINESS: 6, PLAY_BOND: 1, PLAY_COOLDOWN_MS: 30000,
    NEGLECTED_CARE_BELOW: 30, SICK_BELOW: 25, HUNGRY_BELOW: 25, WORN_OUT_BELOW: 20, SAD_BELOW: 25,
    PLAYFUL_MIN_ENERGY: 50, PLAYFUL_MIN_HAPPINESS: 50, HAPPY_OVERALL_FROM: 65,
    // Glasses only: a game of ball leaves it playful for a little while.
    PLAYFUL_AFTER_PLAY_MS: 6 * 60000
  };
  D.RULES = RULES;

  /** True during the Dewd's night, 22:00 to 07:00 local time. */
  D.isNight = function (ms) {
    var hour = new Date(ms).getHours();
    return hour >= RULES.SLEEP_START_HOUR || hour < RULES.SLEEP_END_HOUR;
  };

  function stat(value) { return value !== value ? 0 : D.clamp(value, 0, 100); }

  /** Time alone never takes a care stat below the floor, and one already below it stays put. */
  function careDecay(value, loss) {
    return value <= RULES.CARE_DECAY_FLOOR ? value : Math.max(RULES.CARE_DECAY_FLOOR, stat(value - loss));
  }

  /**
   * The stats after the time from fromMs to nowMs, replayed in five-minute slices on a fixed grid so
   * the night starts and ends on time inside a long gap. Only the last 14 days count.
   */
  D.advanceStats = function (stats, fromMs, nowMs, personality) {
    var start = Math.max(fromMs, nowMs - RULES.MAX_ELAPSED_MS);
    var out = {
      hunger: stat(stats.hunger), happiness: stat(stats.happiness), cleanliness: stat(stats.cleanliness),
      energy: stat(stats.energy), bond: stat(stats.bond)
    };
    if (!(nowMs > start)) return out;
    var trait = personality === 'cuddlebug' ? RULES.CUDDLEBUG_HAPPINESS
      : personality === 'daydream-dot' ? RULES.DAYDREAM_DOT_HAPPINESS : 1;
    var sliceStart = start;
    while (sliceStart < nowMs) {
      var sliceEnd = Math.min(sliceStart - (sliceStart % RULES.SLICE_MS) + RULES.SLICE_MS, nowMs);
      var hours = (sliceEnd - sliceStart) / HOUR;
      var asleep = D.isNight(sliceStart);
      var factor = asleep ? RULES.ASLEEP_DECAY_FACTOR : 1;
      out.hunger = careDecay(out.hunger, RULES.HUNGER_DECAY * factor * hours);
      out.happiness = careDecay(out.happiness, RULES.HAPPINESS_DECAY * trait * factor * hours);
      out.cleanliness = careDecay(out.cleanliness, RULES.CLEANLINESS_DECAY * factor * hours);
      out.energy = stat(out.energy + (asleep ? RULES.ENERGY_REST_ASLEEP : -RULES.ENERGY_DECAY_AWAKE) * hours);
      sliceStart = sliceEnd;
    }
    return out;
  };

  /** The moments a night ended (07:00) after fromMs, up to and including toMs. */
  function wakeUpsBetween(fromMs, toMs) {
    var out = [], day = new Date(fromMs);
    day.setHours(RULES.SLEEP_END_HOUR, 0, 0, 0);
    for (var n = 0; n < 40 && day.getTime() <= toMs; n++) {
      if (day.getTime() > fromMs) out.push(day.getTime());
      day.setDate(day.getDate() + 1);       // the same hour tomorrow, also across a clock change
    }
    return out;
  }

  /**
   * Brings the saved Dewd up to now, the way PetEngine.advance does: its stats, the nights it slept
   * through, and how far it has grown. The time spent as an egg costs nothing, and a clock that was
   * set back never takes anything away.
   */
  D.catchUp = function (nowMs) {
    var state = D.state;
    nowMs = nowMs || Date.now();
    if (!state.look) {
      state.updatedMs = nowMs;
      return;
    }
    var growing = state.mode === 'grow';
    var from = Math.max(state.updatedMs, growing ? state.bornMs : 0, nowMs - RULES.MAX_ELAPSED_MS);
    if (nowMs > from) {
      if (!growing) {
        state.stats = D.advanceStats(state.stats, from, nowMs, D.lookPersonality(state.look));
      } else {
        // A personality's trait applies from the moment it shows, at the start of the kid stage.
        var revealAt = state.bornMs + STAGE_HOURS.kid * HOUR;
        var trait = state.personality || developingPersonality();
        if (!state.personality && revealAt > from && revealAt < nowMs) {
          state.stats = D.advanceStats(D.advanceStats(state.stats, from, revealAt, null), revealAt, nowMs, trait);
        } else {
          state.stats = D.advanceStats(state.stats, from, nowMs, state.personality || (from >= revealAt ? trait : null));
        }
        // Every morning it wakes from a proper night's sleep counts as a rest.
        wakeUpsBetween(from, nowMs).forEach(function (at) {
          if (at - MIN_REST_SLEEP_MS >= state.bornMs) record('rests', at);
        });
      }
    }
    state.updatedMs = nowMs;
    if (growing) D.grow(nowMs);
  };

  // ------------------------------------------------------------------------------------------
  // Growing up (DewdGrowth.kt): an egg hatched here becomes a baby, a kid, a teen, an adult, an elder
  // ------------------------------------------------------------------------------------------

  var EGG_MS = 10 * 60000;             // PetRules.EGG_INCUBATION_MS
  var MIN_REST_SLEEP_MS = 3 * HOUR;    // PetRules.MIN_REST_SLEEP_MS
  var STAGE_HOURS = { baby: 0, kid: 24, teen: 48, adult: 72, elder: 120 };   // PetRules.*_FROM_HOURS
  var LATER_STAGES = ['kid', 'teen', 'adult', 'elder'];
  var PLAY_SCORE = 3;
  D.EGG_MS = EGG_MS;

  /**
   * The stage of life at a moment. A Dewd that grows here: by its age since hatching (a baby under
   * 24 h, a kid under 48 h, a teen under 72 h, an adult under 120 h, then an elder). A picked Dewd:
   * the stage of the look that was picked.
   */
  D.stageAt = function (nowMs) {
    var state = D.state, look = state.look;
    if (!look) return 'adult';
    if (state.mode !== 'grow') return look.kind === 'original' ? 'original' : look.kind === 'egg' ? 'egg' : look.stage;
    if (nowMs < state.bornMs) return 'egg';
    var hours = (nowMs - state.bornMs) / HOUR, stage = 'baby';
    LATER_STAGES.forEach(function (name) { if (hours >= STAGE_HOURS[name]) stage = name; });
    return stage;
  };
  D.lifeStage = function () { return D.stageAt(Date.now()); };

  /** The next change of a growing Dewd, its hatch included: { stage, atMs }; null once it is an elder. */
  D.nextMilestone = function (nowMs) {
    var state = D.state;
    if (state.mode !== 'grow' || !state.look) return null;
    if (nowMs < state.bornMs) return { stage: 'baby', atMs: state.bornMs };
    for (var i = 0; i < LATER_STAGES.length; i++) {
      var atMs = state.bornMs + STAGE_HOURS[LATER_STAGES[i]] * HOUR;
      if (atMs > nowMs) return { stage: LATER_STAGES[i], atMs: atMs };
    }
    return null;
  };

  /**
   * The artwork a Dewd wears right now. A picked Dewd wears what was picked. One that grows here
   * wears what its age calls for, as on the phone (DewdArt.kt): the egg, the baby sheet as a baby
   * and a kid, the teen sheet, then its adult form as an adult and an elder. A two-element Dewd has
   * no adult artwork and keeps its teen look, and so does an adult that never got a form.
   */
  D.currentLook = function (nowMs) {
    var state = D.state, look = state.look;
    if (!look) return null;
    if (state.mode !== 'grow') return look;
    var element = look.element;
    var stage = D.stageAt(nowMs || Date.now());
    if (stage === 'egg') return { kind: 'egg', element: element };
    if (stage === 'adult' || stage === 'elder') {
      var form = state.adultForm;
      if (form && formByKey[form] && formByKey[form].personality === state.personality &&
          (CATALOG.adults[element] || []).indexOf(form) >= 0) {
        return { kind: 'sheet', stage: 'adult', element: element, form: form };
      }
    }
    var art = stage === 'baby' || stage === 'kid' || CATALOG.teens.indexOf(element) < 0 ? 'baby' : 'teen';
    return { kind: 'sheet', stage: art, element: element };
  };

  /** What it should wear now, then what it wore before: older artwork stands in when newer cannot be fetched. */
  D.lookChoices = function (nowMs) {
    var look = D.currentLook(nowMs), out = look ? [look] : [];
    if (!look || D.state.mode !== 'grow' || look.kind !== 'sheet') return out;
    var element = look.element;
    if (look.stage === 'adult' && CATALOG.teens.indexOf(element) >= 0) out.push({ kind: 'sheet', stage: 'teen', element: element });
    if (look.stage !== 'baby') out.push({ kind: 'sheet', stage: 'baby', element: element });
    return out;
  };

  /** What it will most likely wear after its next change, so that artwork can be fetched ahead of time. */
  D.lookAhead = function (nowMs) {
    var state = D.state, next = D.nextMilestone(nowMs);
    if (!next) return null;
    var element = state.look.element;
    if (next.stage === 'baby' || next.stage === 'kid') return { kind: 'sheet', stage: 'baby', element: element };
    if (next.stage === 'teen') {
      return CATALOG.teens.indexOf(element) >= 0 ? { kind: 'sheet', stage: 'teen', element: element } : null;
    }
    if (next.stage !== 'adult') return null;
    var personality = developingPersonality();
    var form = personality ? D.chooseAdultForm(personality, state.growth.teen) : null;
    return form && (CATALOG.adults[element] || []).indexOf(form) >= 0
      ? { kind: 'sheet', stage: 'adult', element: element, form: form } : null;
  };

  /** The personality that decides its happiness and its lines; a growing Dewd's shows at the kid stage. */
  D.effectivePersonality = function () {
    var state = D.state;
    return state.mode === 'grow' ? state.personality : D.lookPersonality(state.look);
  };

  /**
   * What each personality scores from the care it got (DewdGrowth.personalityScores): meals make a
   * Moody Munch, baths a Bashful Bean, both together a Cuddlebug, games a Rowdy Sprout, games and
   * meals a Trouble Tot. Journeys (a Snappy Snapper) and a mellow daily rhythm (a Daydream Dot) come
   * from the phone's step counting, which the glasses do not have.
   */
  D.personalityScores = function (care) {
    return {
      'moody-munch': care.feeds,
      'bashful-bean': care.cleans,
      'cuddlebug': 2 * Math.min(care.feeds, care.cleans),
      'rowdy-sprout': PLAY_SCORE * care.plays,
      'trouble-tot': 4 * Math.min(care.plays, care.feeds),
      'snappy-snapper': care.journeys || 0
    };
  };

  /** The personality its care points to: the highest score, the phone's own order deciding a tie. */
  D.choosePersonality = function (care, current) {
    var scores = D.personalityScores(care), leader = null;
    (CATALOG.personalities || []).forEach(function (key) {
      if (leader === null || (scores[key] || 0) > (scores[leader] || 0)) leader = key;
    });
    if (leader === null) return current || null;
    // An established personality stays through ties and small swings.
    if (current && (scores[leader] || 0) - (scores[current] || 0) < 2) return current;
    return (scores[leader] || 0) > 0 ? leader : null;
  };

  /** Its personality as its care so far shapes it; once it is grown up it no longer changes. */
  function developingPersonality() {
    var state = D.state;
    if (state.personalityLocked || state.adultForm) return state.personality;
    var growth = state.growth, care = {};
    ['feeds', 'cleans', 'plays', 'journeys'].forEach(function (key) {
      care[key] = growth.baby[key] + growth.kid[key] + growth.teen[key];
    });
    return D.choosePersonality(care, state.personality);
  }

  /**
   * The adult form within its personality, from its teen care, in Unity's priority: the all-round
   * form (3 care, 3 play, 3 journeys, 1 rest), the battle form (3 battles, 1 rest), the care form
   * (5 care, 1 rest), else the default. With no steps and no battles here, a Dewd raised on the
   * glasses grows into the care form or the default one.
   */
  D.chooseAdultForm = function (personality, teenCare) {
    var forms = (CATALOG.forms || []).filter(function (form) { return form.personality === personality; });
    if (!forms.length) return null;
    var bySlot = {};
    forms.forEach(function (form) { bySlot[form.slot] = form.key; });
    var care = teenCare.feeds + teenCare.cleans, pick;
    if (care >= 3 && teenCare.plays >= 3 && teenCare.journeys >= 3 && teenCare.rests >= 1) pick = 3;
    else if ((teenCare.battles || 0) >= 3 && teenCare.rests >= 1) pick = 2;
    else if (care >= 5 && teenCare.rests >= 1) pick = 0;
    else pick = 1;
    return bySlot[pick] || bySlot[1] || forms[0].key;
  };

  /**
   * Moves a growing Dewd on (DewdGrowth.resolve): from the kid stage its personality shows and keeps
   * following its care; as an adult the personality is settled and its teen care picks its form.
   */
  D.grow = function (nowMs) {
    var state = D.state;
    if (state.mode !== 'grow' || !state.look || state.personalityLocked) return;
    var stage = D.stageAt(nowMs);
    if (stage === 'egg' || stage === 'baby') return;
    state.personality = developingPersonality();
    state.personalityLocked = stage === 'adult' || stage === 'elder';
    if (state.personalityLocked && !state.adultForm && state.personality) {
      state.adultForm = D.chooseAdultForm(state.personality, state.growth.teen);
    }
  };

  /** Counts a shared moment toward the stage it happened in; a grown-up's history is closed. */
  function record(moment, atMs) {
    var state = D.state;
    if (state.mode !== 'grow' || state.personalityLocked || state.adultForm) return;
    var stage = D.stageAt(atMs);
    if (stage === 'baby' || stage === 'kid' || stage === 'teen') state.growth[stage][moment] += 1;
  }

  /** A new egg in the nest: it hatches in ten minutes and grows up here. Care and name start afresh. */
  D.startEgg = function (element, nowMs) {
    if (CATALOG.babies.indexOf(element) < 0) return false;
    var state = D.state;
    nowMs = nowMs || Date.now();
    state.look = { kind: 'egg', element: element };
    state.mode = 'grow';
    state.element = element;
    state.eggMs = nowMs;
    state.bornMs = nowMs + EGG_MS;
    state.stats = freshStats();
    state.updatedMs = nowMs;
    state.lastPlayMs = 0;
    state.playfulUntilMs = 0;
    state.growth = freshGrowth();
    state.personality = null;
    state.personalityLocked = false;
    state.adultForm = null;
    state.stageSeen = 'egg';
    state.name = '';
    return true;
  };

  /** A picked Dewd moves in just as it is and does not grow. Its care, name and settings carry over. */
  D.pickLook = function (look) {
    look = D.validLook(look);
    if (!look || look.kind === 'egg') return false;
    var state = D.state;
    if (!state.look) state.updatedMs = Date.now();     // a first Dewd starts fresh from now
    state.look = look;
    state.mode = 'fixed';
    state.element = '';
    state.eggMs = 0;
    state.bornMs = 0;
    state.growth = freshGrowth();
    state.personality = null;
    state.personalityLocked = false;
    state.adultForm = null;
    state.stageSeen = '';
    return true;
  };

  /** For trying another age from the browser console: Dewdly.age(30) makes it 30 hours older. */
  D.age = function (hours) {
    var state = D.state;
    if (!state.look || state.mode !== 'grow') return 'only a Dewd hatched here has an age';
    var shift = hours * HOUR;
    state.eggMs -= shift;
    state.bornMs -= shift;
    state.updatedMs -= shift;
    D.catchUp();
    D.save();
    if (D.onLookChange) D.onLookChange();
    return D.lookLabel(D.currentLook());
  };

  /** The mood and why; the first rule that matches wins, the Dewd's own needs first. */
  D.resolveMood = function (stats, asleep, playful) {
    var careLevel = (stats.hunger + stats.happiness + stats.cleanliness) / 3;
    var overall = (stats.hunger + stats.happiness + stats.cleanliness + stats.energy) / 4;
    if (careLevel < RULES.NEGLECTED_CARE_BELOW) return { mood: 'sad', reason: 'neglected' };
    if (stats.cleanliness < RULES.SICK_BELOW) return { mood: 'sick', reason: 'low_cleanliness' };
    if (stats.hunger < RULES.HUNGRY_BELOW) return { mood: 'hungry', reason: 'low_hunger' };
    if (asleep) return { mood: 'sleepy', reason: 'asleep' };
    if (stats.energy < RULES.WORN_OUT_BELOW) return { mood: 'sleepy', reason: 'low_energy' };
    if (stats.happiness < RULES.SAD_BELOW) return { mood: 'sad', reason: 'low_happiness' };
    if (playful && stats.energy >= RULES.PLAYFUL_MIN_ENERGY && stats.happiness >= RULES.PLAYFUL_MIN_HAPPINESS) {
      return { mood: 'playful', reason: 'played' };
    }
    if (overall >= RULES.HAPPY_OVERALL_FROM) return { mood: 'happy', reason: 'well_cared' };
    return { mood: 'content', reason: 'doing_okay' };
  };

  var MOOD_SENTENCES = {
    low_cleanliness: '{n} would love a bubble bath',
    low_hunger: "{n}'s tummy is rumbling",
    asleep: '{n} is dreaming sweet dreams',
    low_energy: '{n} is having a little nap',
    low_happiness: '{n} would love some playtime',
    neglected: '{n} is so happy to see you',
    incubating: '{n} is snug in its egg',
    played: '{n} is feeling playful',
    well_cared: '{n} is happy and cozy',
    doing_okay: '{n} is pottering about'
  };
  /** '7 min', '5 h', '2 days': roughly how long until something. */
  D.howLong = function (ms) {
    var minutes = Math.max(1, Math.ceil(ms / 60000));
    if (minutes < 60) return minutes + ' min';
    var hours = Math.round(minutes / 60);
    return hours < 48 ? hours + ' h' : Math.round(hours / 24) + ' days';
  };
  D.moodSentence = function (reason) {
    if (reason === 'incubating' && D.state.bornMs > Date.now()) {
      return D.displayName() + ' hatches in ' + D.howLong(D.state.bornMs - Date.now());
    }
    return (MOOD_SENTENCES[reason] || MOOD_SENTENCES.doing_okay).replace('{n}', D.displayName());
  };

  var STAGE_SENTENCES = {
    baby: '{n} has hatched!', kid: '{n} is a kid now', teen: '{n} is a teen now',
    adult: '{n} is all grown up', elder: '{n} is an elder now'
  };
  /** The status line for a stage it has just reached; a kid's personality and an adult's form show with it. */
  D.stageSentence = function (stage) {
    var state = D.state, text = (STAGE_SENTENCES[stage] || '').replace('{n}', D.displayName());
    if (!text) return '';
    if (stage === 'kid' && state.personality) text += ' · ' + D.title(state.personality);
    if (stage === 'adult' && state.adultForm) text += ' · ' + D.title(state.adultForm);
    return text;
  };

  /** Everything the rest of the app needs to know about the Dewd right now. */
  D.mind = function () {
    var now = Date.now();
    D.catchUp(now);
    var state = D.state;
    var asleep = D.isNight(now);
    var mood = D.resolveMood(state.stats, asleep, now < state.playfulUntilMs);
    var incubating = D.lifeStage() === 'egg';
    if (incubating) mood = { mood: 'content', reason: 'incubating' };
    return {
      now: now,
      stats: state.stats,
      asleep: asleep && !incubating,
      mood: mood.mood,
      reason: mood.reason,
      eyesClosed: !incubating && (asleep || state.stats.energy < RULES.WORN_OUT_BELOW),
      wantsNap: !incubating && (asleep || state.stats.energy < RULES.WORN_OUT_BELOW || mood.mood === 'sleepy'),
      stage: D.lifeStage(),
      personality: D.effectivePersonality(),
      level: state.settings.level,
      chatter: state.settings.chatter
    };
  };

  var FEEDBACK = {
    feed: { applied: 'mmm, moonberries!', not_needed: 'too full for one more' },
    play: { applied: 'wheee! that was fun', not_needed: "let's catch our breath first" },
    clean: { applied: 'squeaky clean!', not_needed: 'already sparkly clean' }
  };

  /** The words that go with a care result; the stream screen says them without doing the caring. */
  D.careReply = function (action, outcome) {
    if (outcome === 'not_hatched') return 'shh, still snug in its egg';
    return (FEEDBACK[action] && FEEDBACK[action][outcome]) || '';
  };

  /** Feed, play or clean. Only an 'applied' action changes the stats. */
  D.care = function (action) {
    var now = Date.now();
    D.catchUp(now);
    var state = D.state, stats = state.stats, needed;
    if (D.lifeStage() === 'egg') {
      return { action: action, outcome: 'not_hatched', reply: D.careReply(action, 'not_hatched') };
    }
    if (action === 'feed') needed = stats.hunger <= RULES.FEED_REFUSED_ABOVE;
    else if (action === 'clean') needed = stats.cleanliness < RULES.CLEAN_REFUSED_FROM;
    else {
      var since = now - state.lastPlayMs;
      needed = state.lastPlayMs <= 0 || since < 0 || since >= RULES.PLAY_COOLDOWN_MS;
    }
    if (needed) {
      if (action === 'feed') {
        stats.hunger = stat(stats.hunger + RULES.FEED_HUNGER);
        stats.happiness = stat(stats.happiness + RULES.FEED_HAPPINESS);
      } else if (action === 'clean') {
        stats.cleanliness = stat(stats.cleanliness + RULES.CLEAN_CLEANLINESS);
      } else {
        stats.happiness = stat(stats.happiness + RULES.PLAY_HAPPINESS);
        stats.bond = stat(stats.bond + RULES.PLAY_BOND);
        state.lastPlayMs = now;
        state.playfulUntilMs = now + RULES.PLAYFUL_AFTER_PLAY_MS;
      }
    }
    // Care that was needed is a shared moment: it shapes who a growing Dewd becomes.
    if (needed) {
      record(action === 'feed' ? 'feeds' : action === 'clean' ? 'cleans' : 'plays', now);
      D.grow(now);
    }
    D.save();
    var outcome = needed ? 'applied' : 'not_needed';
    return { action: action, outcome: outcome, reply: D.careReply(action, outcome) };
  };

  // ------------------------------------------------------------------------------------------
  // What the Dewd says (DewdBubbles.kt): short lowercase lines in a warm, cozy voice
  // ------------------------------------------------------------------------------------------

  function partOfDay(ms) {
    var hour = new Date(ms).getHours();
    if (hour >= 5 && hour <= 10) return 'morning';
    if (hour >= 11 && hour <= 16) return 'afternoon';
    if (hour >= 17 && hour <= 21) return 'evening';
    return 'night';
  }

  function pool(key, weight, applies, lines) {
    return {
      key: key, weight: weight, applies: applies,
      lines: lines.map(function (text, index) { return { id: key + '-' + index, text: text }; })
    };
  }
  function personalityPool(personality, key, lines) {
    return pool(key, 1.8, function (c) { return c.personality === personality; }, lines);
  }

  var sleepPool = pool('sleep', 1, function (c) { return c.asleep; }, [
    'zzz', 'zzz... moonberries...', 'mmm... five more minutes', '*snore*', 'zzz... so cozy...',
    'dreaming of clouds...', 'zz... hehe... zzz', 'mm... the ball... zzz'
  ]);

  var awakePools = [
    pool('arrive', 4, function (c) { return c.justArrived; }, [
      'hi again!', 'came to visit you', 'ooh, it\'s nice up here', 'i found a cozy corner', 'hello, you!',
      'i missed this view'
    ]),
    pool('hungry', 3, function (c) { return c.reason === 'low_hunger'; }, [
      "i'm hungry...", 'tummy rumbles...', 'moonberry, please?', 'is it snack time?', 'my tummy says hi',
      'something yummy, maybe?', 'i dreamed of berries', 'nom nom time?'
    ]),
    pool('grubby', 3, function (c) { return c.reason === 'low_cleanliness'; }, [
      'bubble bath?', 'i feel a bit sticky', 'splish splash time?', 'can we use the soap?',
      'i rolled in something', 'my fluff needs a wash', 'bubbles would be nice'
    ]),
    pool('tired', 3, function (c) { return c.reason === 'low_energy'; }, [
      'so sleepy...', 'nap time?', '*yawn*', 'my eyes are heavy', 'just resting my eyes',
      'a little nap, maybe', 'tired but happy'
    ]),
    pool('company', 3, function (c) { return c.reason === 'low_happiness' || c.reason === 'neglected'; }, [
      'want to play?', "i like when you're here", "hi! you're here!", 'pat pat?', 'stay a while?',
      'wanna hang out?', 'i saved you a spot', 'hug break?'
    ]),
    pool('happy', 1.5, function (c) { return c.mood === 'happy'; }, [
      'life is good', 'i feel so cozy', 'best day ever', 'everything is nice', "i'm so happy here",
      'la la la~', 'cozy cozy cozy', "you're the best"
    ]),
    pool('playful', 2, function (c) { return c.mood === 'playful'; }, [
      'play with me?', 'catch the ball!', "let's play!", "tag, you're it!", 'bounce bounce!',
      'i have so much energy', 'wanna roll the ball?'
    ]),
    pool('morning', 1, function (c) { return c.partOfDay === 'morning'; }, [
      'good morning!', 'rise and shine!', 'is it breakfast yet?', 'morning sun is nice',
      'i slept so well', 'hello, new day!', 'morning stretch!'
    ]),
    pool('afternoon', 1, function (c) { return c.partOfDay === 'afternoon'; }, [
      'nice afternoon, huh?', 'snack time soon?', 'sunny and cozy', 'afternoon wiggles',
      'time for a little break?', 'the day is going well'
    ]),
    pool('evening', 1, function (c) { return c.partOfDay === 'evening'; }, [
      'the lamps are so cozy', 'almost pajama time', 'what a nice day', 'evening snuggles?',
      'the sky is so pretty', 'winding down now', 'cozy evening vibes'
    ]),
    pool('baby', 1, function (c) { return c.stage === 'baby'; }, [
      'goo!', 'everything is new!', "i'm tiny but mighty", "what's that? and that?",
      "i'm still learning", 'baby steps!'
    ]),
    pool('kid', 1, function (c) { return c.stage === 'kid'; }, [
      'why is the sky up?', 'i learned a new thing', "i'm getting bigger!", 'can i stay up late?',
      "let's go explore!"
    ]),
    pool('teen', 1, function (c) { return c.stage === 'teen'; }, [
      "i'm not little anymore", 'whatever... ok, hug', 'being a teen is a lot', 'cool. very cool.',
      "i'm figuring stuff out"
    ]),
    pool('adult', 1, function (c) { return c.stage === 'adult'; }, [
      "i've grown so much", 'thanks for raising me', 'all grown up now', "i'll look after you too",
      "we've been through a lot"
    ]),
    pool('elder', 1, function (c) { return c.stage === 'elder'; }, [
      'i remember being an egg', 'slow and cozy wins', 'back in my day...', 'wise and fluffy',
      'every day is a gift'
    ]),
    // Small talk, with the phone's wallpaper line swapped for life in a pair of glasses.
    pool('chat', 1, function () { return true; }, [
      'hi!', 'hello there', "what's up?", 'boop!', 'hmm hmm hmm', "i'm just vibing", 'do you like berries?',
      'this spot is nice', "i'm a good dewd", 'what are you up to?', 'just saying hi', 'you look nice today'
    ]),
    pool('glasses', 1.3, function () { return true; }, [
      'i can see what you see!', 'the world is so big', "ooh, what's that over there?", 'i like riding up here',
      'your glasses are cozy', "don't mind me, just floating", 'where are we going?', 'nice view today'
    ]),
    personalityPool('cuddlebug', 'cuddlebug', [
      'can we cuddle?', "you're my favorite", 'i saved you a hug', 'hugs make it all better',
      'snuggle time?', "i'm right here for you", 'love you lots', 'warm fuzzy feelings'
    ]),
    personalityPool('trouble-tot', 'troubletot', [
      "i didn't break it!", 'hehe, guess what i did', "let's make a mess", 'who, me? nothing!',
      'i hid something. hehe', 'mischief time!', 'rules are more like hints', 'catch me if you can!'
    ]),
    personalityPool('rowdy-sprout', 'rowdysprout', [
      'race you!', "let's go go go!", 'i can jump so high', 'adventure time!', 'zoom zoom!',
      'i climbed the couch!', 'more running, please', "let's explore everything"
    ]),
    personalityPool('bashful-bean', 'bashfulbean', [
      'um... hi', 'i like it here with you', 'is it okay if i stay?', '*peeks out*',
      'i was a bit brave today', 'thanks for being gentle', 'i made a tiny wish', 'hello... hehe'
    ]),
    personalityPool('moody-munch', 'moodymunch', [
      "snack o'clock?", 'hmph. feed me', 'not grumpy. hungry.', 'food fixes everything',
      "i'll smile for a snack", 'is that a moonberry?', 'grumble grumble', 'fine. you can pat me'
    ]),
    personalityPool('snappy-snapper', 'snappysnapper', [
      "i'm fine alone. mostly", 'you may pat me. once', "don't make it weird", "i guess you're okay",
      'hmph. hi.', "i wasn't waiting for you", 'okay, one hug. quick', 'i do my own thing'
    ]),
    personalityPool('daydream-dot', 'daydreamdot', [
      'clouds look like snacks', 'i was thinking of stars', 'what if moons are berries?',
      '*stares at the sky*', 'i had the dreamiest nap', 'the world is so soft', "shh, i'm imagining",
      'do clouds get sleepy?'
    ])
  ];

  var eggPool = pool('egg', 1, null, [
    '*wiggle wiggle*', "it's warm in here", 'almost ready...', 'tap tap tap', 'is it time yet?',
    'i can hear you!', 'so snug in my shell', '*happy egg noises*'
  ]);

  // Said right when something happens, never picked at random.
  var momentPools = {
    found: pool('found', 1, null, [
      'you found me!', 'hehe, found!', "aw, you're good at this", 'peekaboo!', 'how did you know?',
      'again, again!', 'i was so well hidden!', 'found me already?'
    ]),
    whee: pool('whee', 1, null, [
      'wheee!', 'boing!', 'look how high!', 'zoom!', 'did you see that?', 'i can fly!', 'hop hop hop!', 'big jump!'
    ]),
    tapped: pool('tapped', 1, null, [
      'hi hi!', 'hehe, tickles', 'oh! hello', 'you poked me!', '*happy wiggle*', 'hello, friend', 'eep!', "that's me!"
    ]),
    peek: pool('peek', 1, null, ['just my ears...', 'can you spot me?', 'shh... tiny paws', 'is my tail showing?']),
    unhide: pool('unhide', 1, null, ['here i am!', 'kept you a spot', 'that corner tickles', 'missed your company']),
    waking: pool('waking', 1, null, ['one big stretch', 'i dreamt of jam', 'hello again, world', 'warm paws, cold nose']),
    back: pool('back', 1, null, [
      'hi again!', 'came to visit you', "ooh, it's nice up here", 'i found a cozy corner', 'hello, you!',
      'i missed this view'
    ]),
    hello: pool('hello', 1, null, ['hi! i live here now', 'ooh, your glasses!', 'this is my new spot', 'hello, hello!']),
    hatched: pool('hatched', 1, null, ['hello, world!', 'goo!', 'i hatched!', "it's so bright out here"]),
    grew: pool('grew', 1, null, ["i'm getting bigger!", 'look at me now!', 'i grew a little']),
    grown: pool('grown', 1, null, ['all grown up now', 'look how big i am', 'thanks for raising me']),
    elderly: pool('elderly', 1, null, ['older and cozier now', 'still me, just wiser', 'so many mornings together']),
    egg: eggPool
  };

  var textById = {};
  [sleepPool].concat(awakePools).forEach(function (p) {
    p.lines.forEach(function (line) { textById[line.id] = line.text; });
  });
  Object.keys(momentPools).forEach(function (key) {
    momentPools[key].lines.forEach(function (line) { textById[line.id] = line.text; });
  });

  /** How often a rest brings a bubble at all. */
  D.showChance = function (chatter) { return chatter === 'chatty' ? 0.75 : chatter === 'sometimes' ? 0.4 : 0; };

  /** A line for a moment, never the last one again; null if none is left. */
  D.momentLine = function (moment) {
    var p = momentPools[moment];
    if (!p) return null;
    var last = D.state.lastLine, lastText = textById[last];
    var choices = p.lines.filter(function (line) { return line.id !== last && line.text !== lastText; });
    return choices.length ? D.pick(choices) : null;
  };

  /** A random line for right now, weighted by what is true; never the same line twice in a row. */
  D.idleLine = function (mind, justArrived) {
    var context = {
      asleep: mind.asleep, mood: mind.mood, reason: mind.reason, stage: mind.stage,
      personality: mind.personality, partOfDay: partOfDay(mind.now), justArrived: !!justArrived
    };
    // An egg only talks from its shell, and a sleeping Dewd only talks in its sleep.
    var pools = context.stage === 'egg' ? [eggPool]
      : context.asleep ? [sleepPool] : awakePools.filter(function (p) { return p.applies(context); });
    var last = D.state.lastLine, lastText = textById[last];
    var weights = {}, lines = {};
    pools.forEach(function (p) {
      p.lines.forEach(function (line) {
        if (line.id === last || line.text === lastText) return;
        // The same words in two pools count once, with both weights.
        var key = line.text;
        weights[key] = (weights[key] || 0) + p.weight;
        lines[key] = lines[key] || line;
      });
    });
    var chosen = D.weighted(weights);
    return chosen ? lines[chosen] : null;
  };

  D.allLines = function () { return Object.keys(textById).map(function (id) { return { id: id, text: textById[id] }; }); };
})();
