/*
 * Dewd Dewdly for Meta Ray-Ban Display - the stage: drawing the Dewd and bringing it to life.
 *
 * The display is additive: a black pixel is see-through, so the Dewd is drawn on black and seems to
 * stand in the room. There are only seven pictures of an egg-raised Dewd (front, left, right, back,
 * blink, closed eyes, open mouth), so everything lively is done by moving, squashing, stretching
 * and tilting them, exactly as Roam mode does on the phone (roam/RoamMotion.kt, RoamDirector.kt,
 * RoamBrain.kt). Nothing is animated while it stands still.
 */
(function () {
  'use strict';

  var D = window.Dewdly;
  var W = 600;            // the stage is authored 600 x 600 and scaled to fit the display;
                          // the stream screen on a computer (live.html) makes it wider
  var FLOOR = 478;        // where its feet stand
  var EDGE = 600;         // the bottom edge it ducks behind
  var FRAMES = { front: 0, left: 1, right: 2, back: 3, blink: 4, closed: 5, mouth: 6 };
  var BUBBLE_MS = 3600;
  var LOAD_WAIT_MS = 12000;   // artwork that has not come by then counts as out of reach

  var refs = {};
  var size = 152;
  var reduced = false;
  var canAnimate = typeof Element !== 'undefined' && !!Element.prototype.animate;

  // ------------------------------------------------------------------------------------------
  // Emotes: the phone app's little vector drawings (res/drawable/emote_*.xml), as SVG
  // ------------------------------------------------------------------------------------------

  var EMOTES = {
    heart: '<svg viewBox="0 0 48 48"><defs><radialGradient id="eh" gradientUnits="userSpaceOnUse" cx="17" cy="13" r="36">' +
      '<stop offset="0" stop-color="#FFD6E2"/><stop offset="1" stop-color="#EE7A9E"/></radialGradient></defs>' +
      '<path d="M24,42.7 L21.1,40.06 C10.8,30.72 4,24.56 4,17 C4,10.84 8.84,6 15,6 C18.48,6 21.82,7.62 24,10.18 C26.18,7.62 29.52,6 33,6 C39.16,6 44,10.84 44,17 C44,24.56 37.2,30.72 26.9,40.08 Z" fill="url(#eh)" stroke="#D25C82" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M10.5,17 C9.6,13.2 12.4,10 15.8,10 C18,10 18.6,11.8 16.9,13.4 C15,15.1 11.4,18.8 10.5,17 Z" fill="#fff" fill-opacity=".7"/></svg>',
    zzz: '<svg viewBox="0 0 48 48"><path d="M6,25 L20,25 L6,41 L20,41 M24,13 L34,13 L24,25 L34,25 M36.5,4 L43,4 L36.5,11.5 L43,11.5" fill="none" stroke="#7A63C6" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M6,25 L20,25 L6,41 L20,41 M24,13 L34,13 L24,25 L34,25 M36.5,4 L43,4 L36.5,11.5 L43,11.5" fill="none" stroke="#DCD1FF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    sparkle: '<svg viewBox="0 0 48 48"><defs><linearGradient id="es" gradientUnits="userSpaceOnUse" x1="8" y1="6" x2="34" y2="36">' +
      '<stop offset="0" stop-color="#FFF8CC"/><stop offset="1" stop-color="#F4BE3E"/></linearGradient></defs>' +
      '<path d="M21,3 C22.5,15 27,19.5 39,21 C27,22.5 22.5,27 21,39 C19.5,27 15,22.5 3,21 C15,19.5 19.5,15 21,3 Z" fill="url(#es)" stroke="#DDA032" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<path d="M38,29 C38.7,34 40,35.3 45,36 C40,36.7 38.7,38 38,43 C37.3,38 36,36.7 31,36 C36,35.3 37.3,34 38,29 Z" fill="#F9DC7C" stroke="#DDA032" stroke-width="1.4" stroke-linejoin="round"/>' +
      '<circle cx="40" cy="8" r="2.2" fill="#F6C452"/></svg>',
    music: '<svg viewBox="0 0 48 48"><defs><linearGradient id="em" gradientUnits="userSpaceOnUse" x1="10" y1="8" x2="40" y2="40">' +
      '<stop offset="0" stop-color="#C4F0DC"/><stop offset="1" stop-color="#4FB48A"/></linearGradient></defs>' +
      '<path d="M7.5,36 a6.5,5 0 1,0 13,0 a6.5,5 0 1,0 -13,0 Z M27.5,32 a6.5,5 0 1,0 13,0 a6.5,5 0 1,0 -13,0 Z M17.8,36 L17.8,11.2 L41,6.4 L41,32 L38,32 L38,12.62 L20.8,16.18 L20.8,36 Z" fill="url(#em)" stroke="#3A9A72" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    sweat: '<svg viewBox="0 0 48 48"><defs><linearGradient id="ew" gradientUnits="userSpaceOnUse" x1="24" y1="6" x2="24" y2="44">' +
      '<stop offset="0" stop-color="#E4F6FF"/><stop offset="1" stop-color="#79C0EE"/></linearGradient></defs>' +
      '<path d="M24,4.5 C24,4.5 11,21 11,30.5 C11,37.7 16.8,43.5 24,43.5 C31.2,43.5 37,37.7 37,30.5 C37,21 24,4.5 24,4.5 Z" fill="url(#ew)" stroke="#57A3D6" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M16.5,31 C16.5,26 19.4,22 21,21.6 C22.2,21.3 22.5,22.6 21.8,24 C20.4,26.8 19.5,29.6 19.5,32 C19.5,33.8 16.5,33.6 16.5,31 Z" fill="#fff" fill-opacity=".8"/></svg>',
    bubbles: '<svg viewBox="0 0 48 48"><g fill="#D9CCFF" fill-opacity=".55" stroke="#C9B8F5">' +
      '<circle cx="18" cy="29" r="11.5" stroke-width="1.8"/><circle cx="35" cy="15" r="7.5" stroke-width="1.6"/><circle cx="37" cy="35" r="5" stroke-width="1.4"/></g>' +
      '<path d="M11,26.5 C11.8,23.4 14,21.2 17,20.4 M31,12.6 C31.5,11 32.7,9.9 34.3,9.5 M34.6,33.8 C34.9,32.8 35.6,32.1 36.6,31.8" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="2" stroke-linecap="round"/></svg>'
  };
  D.EMOTES = EMOTES;

  // ------------------------------------------------------------------------------------------
  // Motion maths (RoamMotion.kt): where its feet are, which picture shows, squash, stretch, tilt
  // ------------------------------------------------------------------------------------------

  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return Math.sin(t * Math.PI / 2); }
  function easeInOut(t) { return (1 - Math.cos(Math.PI * t)) / 2; }
  function progress(t, duration) { return duration <= 0 ? 1 : D.clamp(t / duration, 0, 1); }
  function P(x, y, frame, sx, sy, rot) {
    return { x: x, y: y, frame: frame || 'front', sx: sx == null ? 1 : sx, sy: sy == null ? 1 : sy, rot: rot || 0 };
  }
  function squashed(x, y, frame, amount) { return P(x, y, frame, 1 + amount * 0.8, 1 - amount); }

  /** Stands still: set once, then nothing happens until it ends. */
  function Hold(pose, ms) {
    return { duration: ms, still: true, at: function () { return pose; } };
  }

  /**
   * A hop or a jump along an arc: it crouches first (a squash), stretches as it flies, leans into
   * the jump or spins (a flip), and lands with a squash that springs back.
   */
  function Arc(o) {
    var squash = o.squash == null ? 0.12 : o.squash;
    var crouch = o.crouchShare == null ? 0.14 : o.crouchShare;
    var land = o.landShare == null ? 0.2 : o.landShare;
    var tilt = o.tilt || 0, spin = o.spin || 0;
    var landFrame = o.landFrame || o.frame;
    return {
      duration: o.ms,
      travels: Math.abs(o.toX - o.fromX) > 2,
      swapAt: 1 - land,
      swapTo: landFrame,
      at: function (t) {
        var p = progress(t, o.ms), flightEnd = 1 - land;
        if (p < crouch) return squashed(o.fromX, o.fromY, o.frame, squash * easeOut(p / crouch));
        if (p <= flightEnd) {
          var u = (p - crouch) / (flightEnd - crouch);
          var stretch = squash * 0.6 * Math.abs(2 * u - 1);
          return P(lerp(o.fromX, o.toX, u), lerp(o.fromY, o.toY, u) - 4 * o.height * u * (1 - u), o.frame,
            1 - stretch * 0.6, 1 + stretch, tilt * Math.sin(Math.PI * u) + spin * easeInOut(u));
        }
        var q = (p - flightEnd) / land;
        // Hardest at the impact, then a soft spring back with a tiny overshoot.
        var amount = squash * 1.2 * (1 - q) * (1 - q) - squash * 0.25 * Math.sin(Math.PI * q) * (1 - q);
        return squashed(o.toX, o.toY, landFrame, amount);
      }
    };
  }

  /** A straight, eased slide: ducking out of sight, peeking out. */
  function Slide(fromX, fromY, toX, toY, ms, frame) {
    return {
      duration: ms, sampleMs: 33,
      at: function (t) {
        var e = easeInOut(progress(t, ms));
        return P(lerp(fromX, toX, e), lerp(fromY, toY, e), frame);
      }
    };
  }

  /** One gentle breath where it stands. */
  function Breath(pose, ms, depth) {
    ms = ms || 1600;
    depth = depth || 0.03;
    return {
      duration: ms, sampleMs: 200,
      at: function (t) {
        var s = depth * Math.sin(Math.PI * progress(t, ms));
        return P(pose.x, pose.y, pose.frame, 1 - s * 0.5, 1 + s);
      }
    };
  }

  /** A wobble around its middle that fades out: a shake after a bath, a happy wiggle. */
  function Wobble(pose, ms, degrees, cycles) {
    ms = ms || 900;
    degrees = degrees == null ? 9 : degrees;
    cycles = cycles || 2.5;
    return {
      duration: ms, sampleMs: 33,
      at: function (t) {
        var p = progress(t, ms);
        return P(pose.x, pose.y, pose.frame, 1, 1, degrees * Math.sin(2 * Math.PI * cycles * p) * (1 - p));
      }
    };
  }

  D.motion = { Hold: Hold, Arc: Arc, Slide: Slide, Breath: Breath, Wobble: Wobble, P: P };

  // ------------------------------------------------------------------------------------------
  // The sprite: a pose sheet (egg-raised Dewds) or animated clips (Dewd originals)
  // ------------------------------------------------------------------------------------------

  var sprite = {
    look: null,
    original: null,
    egg: false,
    moving: false,
    frame: 'front',
    clip: '',
    oneShotUntil: 0,
    blobs: {},
    url: '',
    stale: [],
    token: 0,

    /** Loads the look's first picture. Resolves true when it can be shown. */
    setLook: function (look) {
      var self = this, token = ++this.token;
      this.look = look;
      this.original = look.kind === 'original' ? D.originalOf(look.key) : null;
      this.egg = look.kind === 'egg';
      this.blobs = {};
      this.clip = '';
      this.frame = 'front';
      this.moving = false;
      this.oneShotUntil = 0;
      this.release();
      refs.sprite.innerHTML = '';
      this.layout();
      if (this.egg) {
        var shell = document.createElement('div');
        shell.className = 'eggart';
        refs.sprite.appendChild(shell);
        this.sheet = shell;
        this.img = null;
        this.layout();
        var eggPath = D.eggPath(look.element);
        return new Promise(function (resolve) {
          var eggProbe = new Image();
          eggProbe.onload = function () {
            if (token !== self.token) return resolve(false);
            shell.style.backgroundImage = 'url("' + eggPath + '")';
            resolve(true);
          };
          eggProbe.onerror = function () { resolve(false); };
          eggProbe.src = eggPath;
        });
      }
      if (this.original) {
        var img = document.createElement('img');
        img.className = 'clip';
        img.alt = '';
        img.decoding = 'async';
        refs.sprite.appendChild(img);
        this.img = img;
        this.layout();
        return this.fetchClip('idle').then(function (blob) {
          if (token !== self.token) return false;
          if (!blob) return false;
          self.setClip('idle');
          // The clips it is most likely to need next, fetched quietly behind the first one.
          ['move', 'rest'].forEach(function (name) { self.fetchClip(name); });
          return true;
        });
      }
      var sheet = document.createElement('div');
      sheet.className = 'sheet';
      refs.sprite.appendChild(sheet);
      this.sheet = sheet;
      this.layout();
      var path = D.sheetPath(look);
      return new Promise(function (resolve) {
        var probe = new Image();
        probe.onload = function () {
          if (token !== self.token) return resolve(false);
          sheet.style.backgroundImage = 'url("' + path + '")';
          self.show('front');
          resolve(true);
        };
        probe.onerror = function () { resolve(false); };
        probe.src = path;
      });
    },

    /** Sizes and places the picture so that what is drawn stands on the feet point. */
    layout: function () {
      var box = refs.sprite.style;
      if (this.egg) {
        // An egg stands a little smaller than the Dewd it becomes; its portrait is drawn to the edges.
        var eggSide = size * 0.92;
        box.width = box.height = eggSide + 'px';
        box.left = -eggSide / 2 + 'px';
        box.top = -eggSide * 0.98 + 'px';
        return;
      }
      if (this.original) {
        var o = this.original, b = o.box;
        var scale = (size * 0.93) / Math.max(1, b[3] - b[1]);
        var side = o.size * scale;
        box.width = box.height = side + 'px';
        box.left = -((b[0] + b[2]) / 2) * scale + 'px';
        box.top = -(b[3] * scale) + 'px';
      } else {
        box.width = box.height = size + 'px';
        box.left = -size / 2 + 'px';
        box.top = -(size * 186 / 192) + 'px';   // every sheet's baseline is 6 px above the bottom of 192
      }
    },

    fetchClip: function (name) {
      var self = this, key = this.original.key + '/' + name;
      if (this.blobs[key]) return this.blobs[key];
      if (!this.original.clips[name]) return Promise.resolve(null);
      this.blobs[key] = fetch(D.clipPath(this.original.key, name)).then(function (response) {
        return response.ok ? response.blob() : null;
      }).catch(function () { return null; }).then(function (blob) {
        if (!blob) delete self.blobs[key];   // a failed fetch may be tried again later
        return blob;
      });
      return this.blobs[key];
    },

    /** Lets go of object URLs that are no longer on screen. */
    release: function (keepCurrent) {
      var urls = this.stale;
      this.stale = [];
      if (!keepCurrent && this.url) {
        urls.push(this.url);
        this.url = '';
      }
      urls.forEach(function (url) {
        try { URL.revokeObjectURL(url); } catch (error) { /* already gone */ }
      });
    },

    /** Shows a clip from its first frame. A fresh object URL is what restarts an animated image. */
    setClip: function (name) {
      var self = this, token = this.token;
      this.clip = name;
      this.fetchClip(name).then(function (blob) {
        if (!blob || token !== self.token || self.clip !== name || !self.img) return;
        if (self.url) self.stale.push(self.url);
        self.url = URL.createObjectURL(blob);
        // The picture before stays up until the new one is ready; only then is it let go.
        self.img.onload = self.img.onerror = function () { if (token === self.token) self.release(true); };
        self.img.src = self.url;
      });
    },

    /** The picture for a pose. Originals have no directions: they idle, move or rest. */
    show: function (frame) {
      this.frame = frame;
      if (this.egg) return;
      if (this.original) {
        if (Date.now() < this.oneShotUntil) return;
        var ambient = frame === 'closed' ? 'rest' : this.moving ? 'move' : 'idle';
        if (this.clip !== ambient) this.setClip(ambient);
        return;
      }
      if (this.sheet) this.sheet.style.backgroundPosition = (FRAMES[frame] || 0) * (100 / 6) + '% 0';
    },

    /** Plays one of an original's own little acts once; returns how long it lasts (0 if it has none). */
    act: function (name) {
      if (this.egg || !this.original || !this.original.clips[name]) return 0;
      var ms = this.original.clips[name][0];
      this.oneShotUntil = Date.now() + ms;
      this.setClip(name);
      var self = this, token = this.token;
      window.setTimeout(function () {
        if (token !== self.token) return;
        self.oneShotUntil = 0;
        self.show(self.frame);
      }, ms + 30);
      return ms;
    }
  };
  D.sprite = sprite;

  // ------------------------------------------------------------------------------------------
  // Applying a pose, and playing a move without a script running on every frame
  // ------------------------------------------------------------------------------------------

  var pose = P(W / 2, FLOOR, 'front');
  var playing = null;       // { move, start, anims, timers }
  var holdTimer = 0;

  function actorTransform(p) { return 'translate(' + p.x.toFixed(2) + 'px,' + p.y.toFixed(2) + 'px)'; }
  function bodyTransform(p) {
    var middle = size * 0.45;
    return 'translateY(' + (-middle) + 'px) rotate(' + p.rot.toFixed(2) + 'deg) translateY(' + middle + 'px) scale(' +
      p.sx.toFixed(4) + ',' + p.sy.toFixed(4) + ')';
  }
  function lift(p) { return D.clamp((FLOOR - p.y) / 220, 0, 1); }
  function glowTransform(p) { return 'translate(' + p.x.toFixed(2) + 'px,' + FLOOR + 'px) scale(' + (1 - 0.45 * lift(p)).toFixed(3) + ')'; }
  function glowOpacity(p) { return p.y > FLOOR + 6 ? 0 : 1 - 0.55 * lift(p); }

  function setPose(p) {
    pose = P(p.x, p.y, p.frame, p.sx, p.sy, p.rot);
    refs.actor.style.transform = actorTransform(p);
    refs.body.style.transform = bodyTransform(p);
    refs.glow.style.transform = glowTransform(p);
    refs.glow.style.opacity = glowOpacity(p);
    sprite.show(p.frame);
  }

  /** Stops the move in progress and leaves the Dewd exactly where it had got to. */
  function stopMove() {
    window.clearTimeout(holdTimer);
    holdTimer = 0;
    if (!playing) return;
    var now = playing;
    playing = null;
    now.timers.forEach(function (timer) { window.clearTimeout(timer); });
    var elapsed = Math.min(now.move.duration, performance.now() - now.start);
    setPose(now.move.at(elapsed));
    now.anims.forEach(function (anim) { try { anim.cancel(); } catch (error) { /* already finished */ } });
  }

  function play(move, done) {
    var first = move.at(0);
    if (move.duration <= 0) {
      setPose(move.at(0));
      done();
      return;
    }
    if (move.still) {
      sprite.moving = false;
      setPose(first);
      holdTimer = window.setTimeout(done, move.duration);
      return;
    }
    sprite.moving = !!move.travels;
    if (reduced || !canAnimate) {
      // Reduced motion: keep the destination and a beat of time, skip the frames in between.
      setPose(move.at(move.duration));
      holdTimer = window.setTimeout(done, Math.min(move.duration, 220));
      return;
    }
    var step = move.sampleMs || 34;
    var count = D.clamp(Math.ceil(move.duration / step), 2, 48);
    var a = [], b = [], g = [];
    for (var i = 0; i <= count; i++) {
      var p = move.at(move.duration * i / count);
      a.push({ transform: actorTransform(p) });
      b.push({ transform: bodyTransform(p) });
      g.push({ transform: glowTransform(p), opacity: glowOpacity(p) });
    }
    var options = { duration: move.duration, easing: 'linear', fill: 'forwards' };
    sprite.show(first.frame);
    var current = { move: move, start: performance.now(), anims: [], timers: [] };
    playing = current;
    try {
      current.anims = [refs.actor.animate(a, options), refs.body.animate(b, options), refs.glow.animate(g, options)];
    } catch (error) {
      playing = null;
      setPose(move.at(move.duration));
      holdTimer = window.setTimeout(done, Math.min(move.duration, 220));
      return;
    }
    if (move.swapTo && move.swapTo !== first.frame) {
      current.timers.push(window.setTimeout(function () {
        if (playing === current) sprite.show(move.swapTo);
      }, move.duration * move.swapAt));
    }
    // A timer, not the animation's own finish event, ends the move: the timer still fires while the
    // display is off, the event may not.
    current.timers.push(window.setTimeout(function () {
      if (playing !== current) return;
      playing = null;
      // Mid-walk the next hop follows at once: an original keeps its "move" clip running.
      var upcoming = queue[0];
      sprite.moving = !!(upcoming && typeof upcoming !== 'function' && upcoming.travels);
      setPose(move.at(move.duration));
      current.anims.forEach(function (anim) { try { anim.cancel(); } catch (error) { /* done */ } });
      done();
    }, move.duration + 8));
  }

  // A script is a list of moves and functions, played one after another.
  var queue = [];
  var scriptToken = 0;

  function cancelScript() {
    scriptToken++;
    queue = [];
    stopMove();
  }
  function nextStep() {
    var token = scriptToken;
    var step = queue.shift();
    if (!step) return;
    if (typeof step === 'function') {
      step();
      if (token === scriptToken) nextStep();
      return;
    }
    play(step, function () { if (token === scriptToken) nextStep(); });
  }
  function startScript(steps) {
    cancelScript();
    queue = steps.slice();
    nextStep();
  }

  // ------------------------------------------------------------------------------------------
  // Emote, prop, speech bubble, the little status line
  // ------------------------------------------------------------------------------------------

  var emoteTimer = 0, bubbleTimer = 0, hudTimer = 0, propTimer = 0, speechId = 0;

  function showEmote(name, ms) {
    window.clearTimeout(emoteTimer);
    if (!name || !EMOTES[name]) {
      refs.emote.hidden = true;
      return;
    }
    refs.emote.innerHTML = EMOTES[name];
    // Beside its head, on whichever side has room.
    refs.emote.className = 'emote emote-' + name + (pose.x > W * 0.64 ? ' emote-left' : '');
    refs.emote.hidden = false;
    if (ms) emoteTimer = window.setTimeout(function () { refs.emote.hidden = true; }, ms);
  }

  function showProp(name, ms) {
    window.clearTimeout(propTimer);
    if (!name) {
      refs.prop.hidden = true;
      return;
    }
    // Offered from whichever side has room.
    refs.prop.className = 'prop prop-' + name + (pose.x < W * 0.36 ? ' prop-right' : '');
    refs.prop.style.backgroundImage = 'url("art/cozy/props/' + name + '.webp")';
    refs.prop.hidden = false;
    propTimer = window.setTimeout(function () { refs.prop.hidden = true; }, ms || 2300);
  }

  function hideBubble() {
    window.clearTimeout(bubbleTimer);
    refs.bubble.hidden = true;
  }

  function speak(text) {
    if (!D.state.settings.voice || !('speechSynthesis' in window) || !window.SpeechSynthesisUtterance) return;
    if (/[*~]|zz/.test(text)) return;                  // sound effects and snores are not read out
    var id = ++speechId;
    try {
      window.speechSynthesis.cancel();
      var utterance = new window.SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.rate = 1.05;
      utterance.pitch = 1.7;
      utterance.onerror = function () { if (id === speechId) speechId++; };
      window.speechSynthesis.speak(utterance);
    } catch (error) { /* speech is a nicety */ }
  }
  function hush() {
    speechId++;
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (error) { /* nothing playing */ }
  }

  /** Says something in a bubble above its head (and aloud, if its voice is switched on). */
  function say(line, ms) {
    if (!line) return;
    var text = typeof line === 'string' ? line : line.text;
    if (typeof line !== 'string' && line.id) D.state.lastLine = line.id;
    var bubble = refs.bubble;
    refs.bubbleText.textContent = text;
    bubble.style.left = '0px';              // measured where it has the whole width to itself
    bubble.hidden = false;
    var width = bubble.offsetWidth, height = bubble.offsetHeight;
    var headY = Math.min(pose.y, EDGE + size * 0.62) - size * 0.96;
    var left = D.clamp(pose.x - width / 2, 14, W - 14 - width);
    var top = Math.max(10, headY - height - 16);
    bubble.style.left = left + 'px';
    bubble.style.top = top + 'px';
    bubble.style.setProperty('--tail', D.clamp(pose.x - left, 26, width - 26) + 'px');
    bubble.classList.remove('pop');
    void bubble.offsetWidth;
    bubble.classList.add('pop');
    window.clearTimeout(bubbleTimer);
    bubbleTimer = window.setTimeout(function () { bubble.hidden = true; }, ms || BUBBLE_MS);
    speak(text);
  }

  function showHud(ms, message) {
    window.clearTimeout(hudTimer);
    var mind = D.mind();
    refs.hudName.textContent = D.displayName();
    refs.hudMood.textContent = message || D.moodSentence(mind.reason);
    refs.hud.hidden = false;
    if (ms) hudTimer = window.setTimeout(function () { refs.hud.hidden = true; }, ms);
  }
  function hideHud() {
    window.clearTimeout(hudTimer);
    refs.hud.hidden = true;
  }

  // ------------------------------------------------------------------------------------------
  // The brain (RoamBrain.kt): what it does next, weighed by personality, age, mood and energy
  // ------------------------------------------------------------------------------------------

  var BASE = { idle: 3.0, hop: 3.0, jump: 1.2, leave: 0.7, hide: 0.9 };
  var BY_PERSONALITY = {
    'cuddlebug': { idle: 1.5, jump: 0.8, leave: 0.5, hide: 0.7 },
    'trouble-tot': { idle: 0.7, hop: 1.3, jump: 1.2, leave: 2.0, hide: 1.5 },
    'rowdy-sprout': { idle: 0.5, hop: 1.6, jump: 3.2, leave: 1.2, hide: 0.6 },
    'bashful-bean': { idle: 1.1, hop: 0.8, jump: 0.4, leave: 1.1, hide: 3.5 },
    'moody-munch': { idle: 1.8, hop: 0.8, jump: 0.6, leave: 0.9 },
    'snappy-snapper': { idle: 0.8, hop: 1.4, jump: 1.5, hide: 0.8 },
    'daydream-dot': { idle: 2.0, hop: 0.9, jump: 0.6, leave: 1.6, hide: 0.8 }
  };
  var BY_STAGE = {
    baby: { hop: 1.2, jump: 0.7 }, kid: { hop: 1.2, jump: 0.7 }, teen: { jump: 1.3 },
    elder: { idle: 1.6, hop: 0.8, jump: 0.4, leave: 0.7 }
  };
  var BY_MOOD = {
    playful: { idle: 0.7, hop: 1.3, jump: 1.6, hide: 1.3 },
    happy: { jump: 1.1 },
    sad: { idle: 1.8, jump: 0.4, leave: 0.7, hide: 1.3 },
    hungry: { idle: 1.6, jump: 0.4, leave: 0.6 },
    sick: { idle: 2.2, hop: 0.6, jump: 0.2, leave: 0.4 }
  };
  var BY_LEVEL = {
    calm: { idle: 2.0, jump: 0.5, leave: 0.5, hide: 0.8 },
    restless: { idle: 0.5, hop: 1.2, jump: 1.5, leave: 1.5, hide: 1.2 }
  };
  var FLIPPERS = { 'rowdy-sprout': true, 'trouble-tot': true };

  function factor(table, key, behaviour) {
    var row = table[key];
    return row && row[behaviour] != null ? row[behaviour] : 1;
  }
  function energyFactor(energy, behaviour) {
    if (energy < 30) return ({ idle: 1.6, hop: 0.6, jump: 0.2, leave: 0.4, hide: 0.7 })[behaviour];
    if (energy < 50) return ({ jump: 0.6, leave: 0.8 })[behaviour] || 1;
    return 1;
  }
  function behaviourWeights(mind) {
    var weights = {};
    Object.keys(BASE).forEach(function (behaviour) {
      weights[behaviour] = BASE[behaviour] *
        factor(BY_PERSONALITY, mind.personality, behaviour) *
        factor(BY_STAGE, mind.stage, behaviour) *
        factor(BY_MOOD, mind.mood, behaviour) *
        energyFactor(mind.stats.energy, behaviour) *
        factor(BY_LEVEL, mind.level, behaviour);
    });
    return weights;
  }
  D.behaviourWeights = behaviourWeights;

  /** How long it idles in place between behaviours. */
  function restMs(mind) {
    var range = mind.level === 'calm' ? [7000, 16000] : mind.level === 'restless' ? [1500, 4500] : [3500, 9000];
    var f = mind.stats.energy < 30 ? 1.8 : mind.stats.energy < 50 ? 1.3 : 1;
    f *= mind.stage === 'elder' ? 1.4 : mind.stage === 'baby' || mind.stage === 'kid' ? 0.9 : 1;
    f *= ({ 'daydream-dot': 1.3, 'moody-munch': 1.2, 'rowdy-sprout': 0.7, 'snappy-snapper': 0.8 })[mind.personality] || 1;
    return D.rand(range[0], range[1]) * f;
  }
  /** How bold its moves are, 0.5 (calm, tired) to 1.6 (restless Rowdy Sprout). */
  function bounceOf(mind) {
    var bounce = mind.level === 'calm' ? 0.8 : mind.level === 'restless' ? 1.2 : 1;
    bounce *= mind.stage === 'elder' ? 0.7 : mind.stage === 'baby' || mind.stage === 'kid' ? 0.85
      : mind.stage === 'teen' ? 1.1 : 1;
    if (mind.personality === 'rowdy-sprout') bounce *= 1.25;
    if (mind.stats.energy < 30) bounce *= 0.7;
    return D.clamp(bounce, 0.5, 1.6);
  }
  /** A glance at the glasses is short, so "another page" and hiding last seconds, not minutes. */
  function awayMs(mind) {
    var f = ({ 'daydream-dot': 1.6, 'trouble-tot': 1.2, 'cuddlebug': 0.6 })[mind.personality] || 1;
    f *= mind.level === 'calm' ? 1.3 : mind.level === 'restless' ? 0.8 : 1;
    return D.rand(5000, 11000) * f;
  }
  function hideMs(mind) { return D.rand(9000, 17000) * (mind.personality === 'bashful-bean' ? 1.5 : 1); }

  // ------------------------------------------------------------------------------------------
  // The director (RoamDirector.kt): little scripts of moves
  // ------------------------------------------------------------------------------------------

  var mode = 'off';          // off, roaming, away, hidden, napping, attending, egg
  var previous = null;
  var settled = 0;           // decisions made since it walked on
  var firstPeek = true;
  var hideX = 0;
  var timers = {};           // named one-off timers: comeBack, peek, giveUp, napCheck, sleepTalk

  function later(name, ms, fn) {
    window.clearTimeout(timers[name]);
    timers[name] = window.setTimeout(fn, ms);
  }
  function cancelTimers() {
    Object.keys(timers).forEach(function (name) { window.clearTimeout(timers[name]); });
    timers = {};
  }
  function cancelAll() {
    cancelTimers();
    cancelScript();
  }

  function dp(value) { return value * size / 100; }
  function minX() { return size * 0.6; }
  function maxX() { return W - size * 0.6; }
  function here(frame) { return P(D.clamp(pose.x, minX(), maxX()), FLOOR, frame || 'front'); }

  function hops(fromX, toX, step, height, ms, frame, landFront) {
    var steps = [];
    var distance = Math.abs(toX - fromX);
    var count = Math.max(1, Math.ceil(distance / Math.max(1, step)));
    var x = fromX;
    for (var i = 1; i <= count; i++) {
      var next = lerp(fromX, toX, i / count);
      steps.push(Arc({
        fromX: x, fromY: FLOOR, toX: next, toY: FLOOR, height: height, ms: ms, frame: frame, squash: 0.1,
        landFrame: i === count && landFront ? 'front' : frame
      }));
      x = next;
    }
    return steps;
  }
  function hopInPlace(where, height, ms) {
    return Arc({ fromX: where.x, fromY: where.y, toX: where.x, toY: where.y, height: height, ms: ms, frame: where.frame, squash: 0.15 });
  }

  function maybeSay(moment, always) {
    var chatter = D.state.settings.chatter;
    if (chatter === 'off') return;
    if (!always && Math.random() >= (chatter === 'chatty' ? 0.85 : 0.55)) return;
    say(D.momentLine(moment));
  }

  function moodEmote(mind) {
    return ({ happy: 'heart', playful: 'music', hungry: 'sweat', sick: 'sweat', sad: 'sweat' })[mind.mood] || null;
  }

  function idleChatter(mind) {
    if (!refs.bubble.hidden) return;          // it is still saying something
    if (Math.random() < D.showChance(mind.chatter)) {
      say(D.idleLine(mind, false));
    } else if (Math.random() < 0.18) {
      showEmote(moodEmote(mind), 2400);
    }
  }

  /** Comes in from an edge with a few hops, says hello, and settles. */
  function enter(greeting) {
    if (sprite.egg) return eggLife(greeting);
    cancelAll();
    var mind = D.mind();
    // A new stage of life it has reached: hatched, grew (a kid, a teen), grown (an adult), elder.
    var news = greeting === 'hatched' || greeting === 'grew' || greeting === 'grown' || greeting === 'elder';
    refs.actor.style.visibility = 'visible';
    refs.glow.style.visibility = 'visible';
    hideBubble();
    showEmote(null);
    if (mind.wantsNap) {
      // Opened at night (or worn out): it is already curled up in a corner. One that hatched or
      // grew in the night sleeps on where it was.
      var corner = Math.random() < 0.5 ? minX() + dp(6) : maxX() - dp(6);
      var napX = greeting === 'hatched' ? W / 2 : news ? D.clamp(pose.x, minX(), maxX()) : corner;
      setPose(P(napX, FLOOR, 'closed'));
      settleNap();
      showHud(news ? 6500 : 4500, news ? D.stageSentence(mind.stage) : null);
      return;
    }
    if (news) return arrive(greeting, mind);
    mode = 'roaming';
    if (greeting !== 'back') settled = 0;
    var fromLeft = Math.random() < 0.5;
    var startX = fromLeft ? -size * 0.7 : W + size * 0.7;
    var target = D.rand(W * 0.36, W * 0.64);
    var frame = fromLeft ? 'right' : 'left';
    setPose(P(startX, FLOOR, frame));
    var steps = hops(startX, target, dp(44), dp(14), 280, frame, true);
    steps.push(function () {
      if (greeting === 'hello') {
        showEmote('sparkle', 2600);
        sprite.act('celebrate');
        say(D.momentLine('hello'));
      } else if (D.state.settings.chatter !== 'off') {
        say(greeting === 'back' ? D.momentLine('back') : D.idleLine(D.mind(), true));
      }
      if (greeting !== 'back') showHud(4500);   // its name and mood, when you have just looked
    });
    steps.push(Hold(P(target, FLOOR, 'front'), 900));
    steps.push(rest);
    startScript(steps);
  }

  /** A new stage of life: it is simply there, where it stood, with a sparkle and a word about it. */
  function arrive(news, mind) {
    mode = 'roaming';
    settled = 0;
    var where = P(news === 'hatched' ? W / 2 : D.clamp(pose.x, minX(), maxX()), FLOOR, 'front');
    setPose(where);
    showEmote('sparkle', 2800);
    showHud(6500, D.stageSentence(mind.stage));
    sprite.act('celebrate');
    startScript([
      hopInPlace(where, dp(24), 380),
      function () { say(D.momentLine(news === 'elder' ? 'elderly' : news)); },
      hopInPlace(where, dp(14), 300),
      Hold(where, 1300),
      rest
    ]);
  }

  /** An egg cannot walk or be cared for: it sits in the middle and rocks until it hatches. */
  function eggLife(greeting) {
    cancelAll();
    mode = 'egg';
    refs.actor.style.visibility = 'visible';
    refs.glow.style.visibility = 'visible';
    hideBubble();
    showEmote(null);
    setPose(P(W / 2, FLOOR, 'front'));
    showHud(5000);
    var left = D.state.bornMs - Date.now();
    if (left <= 0) {
      hatch();
      return;
    }
    later('hatch', Math.min(left, 0x7fffffff), hatch);
    if (greeting === 'laid') {
      showEmote('sparkle', 2200);
      say(D.momentLine('egg'));
    }
    eggRock();
  }
  function eggRock() {
    if (mode !== 'egg') return;
    var where = P(W / 2, FLOOR, 'front');
    startScript([
      Hold(where, D.rand(1500, 2600)),
      Wobble(where, 1200, 7, 3),
      function () {
        if (D.state.settings.chatter !== 'off' && refs.bubble.hidden && Math.random() < 0.3) say(D.momentLine('egg'));
      },
      eggRock
    ]);
  }
  function eggPoke() {
    if (mode !== 'egg') return;
    if (D.lifeStage() !== 'egg') return hatch();      // it is time: a touch, and out it comes
    startScript([
      Wobble(P(W / 2, FLOOR, 'front'), 700, 10, 2.5),
      function () { if (D.state.settings.chatter !== 'off' && Math.random() < 0.7) say(D.momentLine('egg')); },
      eggRock
    ]);
  }
  /** The egg cracks open and the baby is there. */
  function hatch() {
    if (mode !== 'egg') return;
    cancelAll();
    mode = 'egg';
    startScript([
      Wobble(P(W / 2, FLOOR, 'front'), 900, 14, 5),
      function () { if (mode === 'egg' && D.onLookChange) D.onLookChange(); }
    ]);
  }

  /** Idles where it is: holds, blinks, breathes, glances about; then decides what to do. */
  function rest() {
    var mind = D.mind();
    if (mind.wantsNap) {
      nap();
      return;
    }
    mode = 'roaming';
    var where = here('front');
    var total = restMs(mind);
    idleChatter(mind);
    var steps = [], left = total, plain = !sprite.original;
    while (left > 0) {
      var gap = Math.min(D.rand(1200, 2600), left);
      steps.push(Hold(where, gap));
      left -= gap;
      if (left <= 0) break;
      var roll = D.randInt(0, 9);
      if (roll <= 3 && plain) {
        steps.push(Hold(P(where.x, FLOOR, 'blink'), 70), Hold(P(where.x, FLOOR, 'closed'), 90), Hold(P(where.x, FLOOR, 'blink'), 70));
        left -= 230;
      } else if (roll <= 5) {
        var breath = Math.min(1600, left);
        steps.push(Breath(where, breath));
        left -= breath;
      } else if (roll <= 7 && plain) {
        var glance = Math.min(D.rand(700, 1400), left);
        steps.push(Hold(P(where.x, FLOOR, Math.random() < 0.5 ? 'left' : 'right'), glance));
        left -= glance;
      }
    }
    steps.push(decide);
    startScript(steps);
  }

  function decide() {
    var mind = D.mind();
    if (mind.wantsNap) {
      nap();
      return;
    }
    var weights = behaviourWeights(mind);
    // Leaving and hiding are moments, not habits: never twice in a row, and never the first thing
    // it does when you have only just looked.
    if (previous === 'leave' || previous === 'hide') delete weights[previous];
    if (settled++ < 2) {
      delete weights.leave;
      delete weights.hide;
    }
    var behaviour = D.weighted(weights) || 'idle';
    previous = behaviour;
    if (behaviour === 'hop') hopWalk(mind);
    else if (behaviour === 'jump') bigJump(mind);
    else if (behaviour === 'leave') leavePage(mind);
    else if (behaviour === 'hide') hideAndSeek(mind);
    else rest();
  }

  /** Small hops along the floor; direction 0 picks a side by itself. */
  function hopWalk(mind, direction, distance) {
    var bounce = bounceOf(mind);
    var where = here();
    distance = distance || dp(D.randInt(80, 260)) * bounce;
    direction = direction || (Math.random() < 0.5 ? 1 : -1);
    var wanted = where.x + direction * distance;
    if (wanted < minX() || wanted > maxX()) {
      if (arguments.length < 2) direction = -direction;      // wandering turns round at the edge
      wanted = where.x + direction * distance;
    }
    var target = D.clamp(wanted, minX(), maxX());
    if (Math.abs(target - where.x) < 4) {
      // Asked to go further than the edge: a little shake of the head instead.
      startScript([Wobble(where, 520, 6, 2), rest]);
      return;
    }
    var frame = target >= where.x ? 'right' : 'left';
    var steps = [Hold(P(where.x, FLOOR, frame), 140)];
    steps = steps.concat(hops(where.x, target, dp(30) * Math.min(bounce, 1.3), dp(12) * bounce, 270, frame, true));
    steps.push(rest);
    mode = 'roaming';
    startScript(steps);
  }

  /** A big arc across the stage, landing with a squash. */
  function bigJump(mind) {
    var where = here();
    var bounce = bounceOf(mind);
    var roomRight = maxX() - where.x, roomLeft = where.x - minX();
    var direction = roomRight >= roomLeft ? 1 : -1;
    var room = direction > 0 ? roomRight : roomLeft;
    var distance = Math.min(W * D.rand(0.35, 0.7), room);
    var target = where.x + direction * distance;
    var apex = Math.min(dp(D.rand(140, 260)) * bounce, (FLOOR - size) * 0.6);
    var ms = D.clamp(620 + apex / dp(1) * 1.1, 620, 950);
    var flips = FLIPPERS[mind.personality] && Math.random() < 0.3;
    var frame = direction > 0 ? 'right' : 'left';
    mode = 'roaming';
    hideBubble();
    startScript([
      Hold(P(where.x, FLOOR, frame), 160),
      Arc({
        fromX: where.x, fromY: FLOOR, toX: target, toY: FLOOR, height: apex, ms: ms, frame: frame, squash: 0.16,
        tilt: flips ? 0 : 12 * direction, spin: flips ? 360 * direction : 0, crouchShare: 0.16, landFrame: 'front'
      }),
      function () { maybeSay('whee'); },
      Hold(P(target, FLOOR, 'front'), 260),
      rest
    ]);
  }

  /** Leaps off the nearer edge, is gone for a little while, and hops back in. */
  function leavePage(mind) {
    var where = here();
    var bounce = bounceOf(mind);
    var toRight = Math.random() < 0.8 ? where.x >= W / 2 : where.x < W / 2;
    var exitX = toRight ? W + size : -size;
    var frame = toRight ? 'right' : 'left';
    var edge = toRight ? maxX() : minX();
    var steps = [Hold(P(where.x, FLOOR, frame), 160)];
    if (Math.abs(edge - where.x) > dp(60)) {
      steps = steps.concat(hops(where.x, edge, dp(34), dp(12) * bounce, 250, frame, false));
    }
    steps.push(Arc({
      fromX: edge, fromY: FLOOR, toX: exitX, toY: FLOOR - dp(40), height: dp(120) * bounce, ms: 720, frame: frame,
      squash: 0.15, tilt: toRight ? 14 : -14
    }));
    steps.push(function () {
      mode = 'away';
      refs.actor.style.visibility = 'hidden';
      refs.glow.style.visibility = 'hidden';
      later('comeBack', awayMs(mind), function () { enter('back'); });
    });
    mode = 'roaming';
    hideBubble();
    startScript(steps);
  }

  function hiddenPose() { return P(hideX, EDGE + size * 1.06, 'back'); }
  function peekPose() { return P(hideX, EDGE + size * 0.6, 'front'); }

  /** Ducks below the bottom edge of the display and peeks out now and then, until it is found. */
  function hideAndSeek(mind) {
    var where = here();
    hideX = D.clamp(where.x + D.rand(-dp(120), dp(120)), minX(), maxX());
    var frame = hideX >= where.x ? 'right' : 'left';
    var steps = [];
    if (Math.abs(hideX - where.x) > 6) {
      steps = steps.concat(hops(where.x, hideX, dp(30), dp(10), 260, frame, false));
    }
    steps.push(Hold(P(hideX, FLOOR, 'back'), 380));
    steps.push(Slide(hideX, FLOOR, hideX, hiddenPose().y, 560, 'back'));
    steps.push(function () {
      mode = 'hidden';
      firstPeek = true;
      later('peek', D.rand(2200, 4000), peekOut);
      later('giveUp', hideMs(mind), function () { comeOut(false); });
    });
    mode = 'roaming';
    hideBubble();
    startScript(steps);
  }

  function peekOut() {
    if (mode !== 'hidden') return;
    var hidden = hiddenPose(), peeking = peekPose();
    var first = firstPeek;
    firstPeek = false;
    startScript([
      Slide(hidden.x, hidden.y, peeking.x, peeking.y, 420, 'front'),
      function () { if (first) maybeSay('peek', true); },
      Hold(peeking, first ? 2800 : D.rand(1200, 2300)),
      Slide(peeking.x, peeking.y, hidden.x, hidden.y, 420, 'back'),
      function () { later('peek', D.rand(3000, 5500), peekOut); }
    ]);
  }

  function comeOut(found) {
    cancelAll();
    hideBubble();
    mode = 'roaming';
    var out = P(hideX, FLOOR, 'front');
    var steps = [Slide(pose.x, pose.y, out.x, out.y, 420, 'front')];
    if (found) {
      steps.push(function () {
        showEmote('heart', 2400);
        sprite.act('celebrate');
        maybeSay('found', true);
      });
      steps.push(hopInPlace(out, dp(26), 360), hopInPlace(out, dp(16), 300));
    } else {
      steps.push(function () { maybeSay('unhide'); });
      steps.push(Hold(out, 400));
    }
    steps.push(rest);
    startScript(steps);
  }

  /** Settles in a corner with its eyes closed. */
  function nap() {
    var where = here();
    var corner = where.x < W / 2 ? minX() + dp(6) : maxX() - dp(6);
    var frame = corner >= where.x ? 'right' : 'left';
    var steps = [];
    if (Math.abs(corner - where.x) > dp(12)) {
      steps = steps.concat(hops(where.x, corner, dp(24), dp(7), 340, frame, true));
    }
    steps.push(Hold(P(corner, FLOOR, 'blink'), 400));
    steps.push(settleNap);
    mode = 'roaming';
    startScript(steps);
  }

  function settleNap() {
    cancelScript();
    mode = 'napping';
    sprite.moving = false;
    setPose(P(pose.x, FLOOR, 'closed'));
    showEmote('zzz');
    later('napCheck', 15000, checkNap);
    later('sleepTalk', D.rand(7000, 14000), sleepTalk);
  }
  function sleepTalk() {
    if (mode !== 'napping') return;
    var mind = D.mind();
    if (mind.chatter !== 'off' && Math.random() < 0.5) say(D.idleLine(mind, false), 3000);
    later('sleepTalk', D.rand(9000, 16000), sleepTalk);
  }
  function checkNap() {
    if (mode !== 'napping') return;
    if (D.mind().wantsNap) later('napCheck', 15000, checkNap);
    else wakeUp();
  }
  function wakeUp() {
    cancelTimers();
    showEmote(null);
    mode = 'roaming';
    var where = here('front');
    startScript([
      Hold(P(where.x, FLOOR, 'blink'), 300),
      Breath(where, 900, 0.07),
      function () { maybeSay('waking'); },
      rest
    ]);
  }

  // ------------------------------------------------------------------------------------------
  // What the wearer does
  // ------------------------------------------------------------------------------------------

  /** A pat: hearts and a happy wiggle. A sleeping Dewd only stirs; a hiding one is found. */
  function pat() {
    if (mode === 'off') return;
    if (mode === 'egg') return eggPoke();
    if (mode === 'hidden') return comeOut(true);
    if (mode === 'away') return enter('back');
    if (mode === 'napping') {
      startScript([Hold(P(pose.x, FLOOR, 'blink'), 520), function () {
        setPose(P(pose.x, FLOOR, 'closed'));
        if (D.state.settings.chatter !== 'off' && Math.random() < 0.6) say(D.idleLine(D.mind(), false), 2600);
      }]);
      return;
    }
    cancelAll();
    mode = 'roaming';
    var where = here('front');
    showEmote(D.pick(['heart', 'heart', 'sparkle', 'music']), 2200);
    maybeSay('tapped');
    startScript(Math.random() < 0.5
      ? [Wobble(where, 700, 12), rest]
      : [hopInPlace(where, dp(20), 320), Hold(where, 300), rest]);
  }

  /** A trick: a big happy jump on the spot (an original does its signature move). */
  function trick() {
    if (mode === 'off') return;
    if (mode === 'egg') return eggPoke();
    if (mode === 'hidden') return comeOut(true);
    if (mode === 'away') return enter('back');
    if (mode === 'napping') return pat();
    cancelAll();
    mode = 'roaming';
    var mind = D.mind();
    var where = here('front');
    var height = Math.min(dp(78) * bounceOf(mind), (FLOOR - size) * 0.5);
    hideBubble();
    var acted = sprite.act('signature');
    var steps = [hopInPlace(where, height, 640)];
    steps.push(function () {
      showEmote('sparkle', 2000);
      maybeSay('whee');
    });
    steps.push(Hold(where, Math.max(300, acted - 640)));
    steps.push(rest);
    startScript(steps);
  }

  /** Called over to one side: -1 left, 1 right. */
  function come(direction) {
    if (mode === 'off') return;
    if (mode === 'egg') return eggPoke();
    if (mode === 'hidden') return comeOut(true);
    if (mode === 'away') return enter('back');
    if (mode === 'napping') return pat();
    cancelAll();
    hideBubble();
    hopWalk(D.mind(), direction, dp(92));
  }

  /** The care menu opened: it comes to the middle and waits, looking at you. */
  function attend() {
    if (mode === 'off') return;
    if (mode === 'egg') {
      hideBubble();
      return;                               // it rocks on under the menu; care waits until it hatches
    }
    var wasNapping = mode === 'napping';
    var wasGone = mode === 'away' || mode === 'hidden';
    cancelAll();
    hideBubble();
    refs.actor.style.visibility = 'visible';
    refs.glow.style.visibility = 'visible';
    if (wasNapping) {
      // It sleeps on; care still works at night.
      mode = 'napping';
      setPose(P(pose.x, FLOOR, 'closed'));
      showEmote('zzz');
      return;
    }
    mode = 'attending';
    showEmote(null);
    // An original's care clips are fetched now, so they are ready when care is chosen.
    if (sprite.original) ['feed', 'play', 'clean'].forEach(function (name) { sprite.fetchClip(name); });
    var middle = W / 2, steps = [];
    if (wasGone) {
      setPose(P(middle, EDGE + size * 1.06, 'front'));
      steps.push(Slide(middle, pose.y, middle, FLOOR, 380, 'front'));
    } else {
      var where = here();
      if (Math.abs(where.x - middle) > dp(16)) {
        var frame = middle >= where.x ? 'right' : 'left';
        steps = steps.concat(hops(where.x, middle, dp(40), dp(12), 230, frame, true));
      } else {
        steps.push(Hold(P(where.x, FLOOR, 'front'), 60));
      }
    }
    steps.push(wait);
    startScript(steps);
  }
  function wait() {
    if (mode !== 'attending') return;
    var where = here('front'), steps = [Hold(where, D.rand(1400, 2600))];
    if (!sprite.original && Math.random() < 0.6) {
      steps.push(Hold(P(where.x, FLOOR, 'blink'), 70), Hold(P(where.x, FLOOR, 'closed'), 90), Hold(P(where.x, FLOOR, 'blink'), 70));
    } else {
      steps.push(Breath(where, 1600));
    }
    steps.push(wait);
    startScript(steps);
  }
  /** The care menu closed without any care. */
  function release() {
    if (mode === 'egg') return;
    if (mode === 'attending') rest();
    else if (mode === 'napping') settleNap();
  }

  /**
   * Reacts to care: an open mouth and the moonberry after a meal, hearts and hops after play,
   * bubbles and a wiggle after a bath, and its reply in a bubble.
   */
  function react(result) {
    if (mode === 'off') return;
    if (mode === 'egg') {
      cancelScript();
      say(result.reply, 3000);
      startScript([Wobble(P(W / 2, FLOOR, 'front'), 700, 10, 2.5), eggRock]);
      return;
    }
    var napping = mode === 'napping';
    cancelAll();
    refs.actor.style.visibility = 'visible';
    refs.glow.style.visibility = 'visible';
    var where = here('front');
    var applied = result.outcome === 'applied';
    var mind = D.mind();
    var bounce = bounceOf(mind);
    var back = napping && mind.wantsNap ? settleNap : rest;
    mode = 'roaming';
    showEmote(null);
    if (!applied) {
      say(result.reply, 3400);
      startScript([Hold(napping ? P(where.x, FLOOR, 'blink') : where, 1700), back]);
      return;
    }
    var acted = sprite.act(result.action);
    if (result.action === 'feed') {
      showProp('moonberry', 2300);
      startScript([
        Hold(P(where.x, FLOOR, 'mouth'), Math.max(2300, acted)),
        function () { say(result.reply, 3400); },
        Hold(where, 900),
        back
      ]);
    } else if (result.action === 'play') {
      showProp('ball', 2400);
      showEmote('heart', 2600);
      say(result.reply, 3400);
      startScript([
        hopInPlace(where, dp(26) * bounce, 360),
        hopInPlace(where, dp(16) * bounce, 300),
        Hold(where, Math.max(600, acted - 660)),
        back
      ]);
    } else {
      showProp('soap', 2400);
      showEmote('bubbles', 2600);
      say(result.reply, 3400);
      startScript([
        Wobble(where, 800, 7, 4),
        Hold(where, Math.max(700, acted - 800)),
        back
      ]);
    }
  }

  // ------------------------------------------------------------------------------------------
  // Starting, stopping, resizing
  // ------------------------------------------------------------------------------------------

  function applySettings() {
    size = D.sizePx();
    refs.world.style.setProperty('--size', size + 'px');
    refs.world.style.setProperty('--floor', FLOOR + 'px');
    refs.actor.setAttribute('data-glow', D.state.settings.glow);
    sprite.layout();
  }

  D.stage = {
    FLOOR: FLOOR,
    init: function (elements, options) {
      refs = elements;
      if (options && options.width > 0) W = options.width;
      try {
        var query = window.matchMedia('(prefers-reduced-motion: reduce)');
        reduced = query.matches;
        var onChange = function (event) { reduced = event.matches; };
        if (query.addEventListener) query.addEventListener('change', onChange);
      } catch (error) { reduced = false; }
    },
    /**
     * Loads a look's artwork: what the Dewd wears now, unless another look is given. Resolves true
     * when it can be shown, false when the artwork is out of reach.
     */
    load: function (look) {
      applySettings();
      mode = 'off';
      cancelAll();
      refs.actor.style.visibility = 'hidden';
      refs.glow.style.visibility = 'hidden';
      look = look || D.currentLook();
      if (!look) return Promise.resolve(false);
      var patience = new Promise(function (resolve) {
        window.setTimeout(function () { resolve(false); }, LOAD_WAIT_MS);
      });
      return Promise.race([sprite.setLook(look), patience]);
    },
    /** The Dewd walks on. */
    appear: function (greeting) {
      applySettings();
      enter(greeting);
    },
    /** Everything stops and is put away (another screen, or the display went off). */
    pause: function () {
      cancelAll();
      hush();
      hideBubble();
      hideHud();
      showEmote(null);
      showProp(null);
      mode = 'off';
      refs.actor.style.visibility = 'hidden';
      refs.glow.style.visibility = 'hidden';
    },
    resize: function () {
      applySettings();
      if (mode === 'egg') {
        cancelScript();
        setPose(P(W / 2, FLOOR, 'front'));
        eggRock();
      } else if (mode !== 'off' && mode !== 'away' && mode !== 'hidden') {
        cancelScript();
        setPose(P(D.clamp(pose.x, minX(), maxX()), FLOOR, mode === 'napping' ? 'closed' : 'front'));
        if (mode === 'roaming') rest();
        else if (mode === 'attending') wait();
      }
    },
    /** The stream screen is as wide as its window; the Dewd is kept inside the new width. */
    setWidth: function (width) {
      if (!(width > 0) || width === W) return;
      W = width;
      D.stage.resize();
    },
    isOn: function () { return mode !== 'off'; },
    mode: function () { return mode; },
    pose: function () { return pose; },
    size: function () { return size; },
    pat: pat, trick: trick, come: come, attend: attend, release: release, react: react, hatch: hatch,
    say: say, speak: speak, showHud: showHud, hideHud: hideHud, hush: hush,
    /** For trying a behaviour by hand from the console: Dewdly.stage.try('hide'). */
    try: function (behaviour) {
      if (mode === 'off' || mode === 'away' || mode === 'hidden' || mode === 'egg') return;
      cancelAll();
      var mind = D.mind();
      ({ hop: hopWalk, jump: bigJump, leave: leavePage, hide: hideAndSeek, nap: nap, rest: rest })[behaviour](mind);
    }
  };
})();
