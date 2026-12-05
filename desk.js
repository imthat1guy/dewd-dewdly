/*
 * Dewd Dewdly - Dewd Desk: a window of this computer, shown in your glasses.
 *
 * Your glasses cannot open Discord, TikTok LIVE and the like. This computer can. This page shares
 * a window, a tab or a whole screen that you pick in the browser's own dialog, cuts out the part
 * your glasses are looking at (600 x 600, their whole display) and sends it there the way a video
 * call does (WebRTC): straight from this computer to the glasses where the network allows, and
 * encrypted on the way. The two arrange that call through the Live link (link.js). Nothing is
 * shared before you choose Share, and nothing is sent unless your glasses have My computer open.
 *
 * It can also post what you write in your glasses to one Discord channel of yours, through a
 * webhook that you paste in here. Off until you do.
 *
 * What goes over the Live link (encrypted, through the relays): only the arranging. From the
 * glasses: look (on or off), move (a swipe or a zoom), rtc (their half of the call), say (words
 * to post). From here: desk (sharing or not, with sound or not, somewhere to say things or not),
 * rtc (this half of the call), said (posted or not). Never the picture, never the webhook.
 */
(function () {
  'use strict';

  var D = window.Dewdly;
  var $ = function (id) { return document.getElementById(id); };
  var CODE_KEY = 'dewdly.desk.code';         // the link code, so this browser stays linked
  var STREAM_CODE_KEY = 'dewdly.screen.code';   // the stream page's (live.html): typed there, known here
  var MODE_KEY = 'dewdly.desk.mode';
  var HOOK_KEY = 'dewdly.desk.hook';
  // Servers that tell each end its own address, so the two can find a way to each other. Every
  // video call uses some. The picture itself does not pass through them.
  // desk.html can name servers of your own instead (a relay for the picture, say): only well-formed ones are used.
  var GIVEN_ICE = Array.isArray(window.DEWD_ICE) ? window.DEWD_ICE : null;
  var OWN_ICE = GIVEN_ICE ? GIVEN_ICE.filter(function (server) {
    return server && typeof server.urls === 'string' && /^(stun|turn|turns):[\w.:\-\[\]?=]+$/.test(server.urls) &&
      (server.username == null || typeof server.username === 'string') &&
      (server.credential == null || typeof server.credential === 'string');
  }).slice(0, 4) : null;
  var ICE = OWN_ICE || [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
  var OUT = 600;                             // the glasses' display, in its own dots
  var ZOOMS = [0.5, 0.75, 1, 1.5, 2];        // glasses dots per screen dot; before these, the whole thing fitted
  var ANNOUNCE_MS = 10000, OFFER_WAIT_MS = 20000, GONE_MS = 8000;
  var HOOK = /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api(?:\/v\d{1,2})?\/webhooks\/(\d{6,25})\/([A-Za-z0-9_-]{30,120})$/;

  function stored(key) {
    try { return window.localStorage.getItem(key) || ''; } catch (error) { return ''; }
  }
  function store(key, value) {
    try {
      if (value) window.localStorage.setItem(key, value);
      else window.localStorage.removeItem(key);
    } catch (error) { /* storage is off: this visit works all the same */ }
  }
  function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }
  function nothing() { /* on purpose */ }

  var can = !!(D && D.link && D.link.supported);
  var canShare = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia && window.RTCPeerConnection && window.MediaStream);
  var code = '';
  var status = { on: false, relays: 0, peers: 0 };
  var share = null;                          // what is being shared, and the picture cut out of it
  var view = { x: 0.5, y: 0.5, zoom: 0 };    // where the glasses look: the middle of it, and how close (0: all of it)
  var mode = stored(MODE_KEY) === 'video' ? 'video' : 'text';
  var session = null;                        // the call to the glasses
  var hook = '';
  var asking = false, announcedAt = 0, beatAt = 0, mapAt = 0, calls = 0, refused = false;
  var missed = '';                           // why the last try did not reach the glasses: 'way' or 'silent'
  var sayTimes = [], said = [];

  function send(type, body) { return !!(can && D.link.isOn() && D.link.send(type, body)); }
  function rate() { return mode === 'video' ? 30 : 15; }

  // ------------------------------------------------------------------------------------------
  // The part the glasses see
  // ------------------------------------------------------------------------------------------

  function fitScale() { return Math.min(OUT / share.w, OUT / share.h); }
  function scaleNow() { return view.zoom > 0 ? view.zoom : fitScale(); }
  /** The steps of zoom that make sense for what is shared: all of it, then closer. */
  function zoomLevels() {
    var fit = fitScale();
    return [0].concat(ZOOMS.filter(function (zoom) { return zoom > fit * 1.12; }));
  }
  /** Which part of the shared picture goes where on the glasses' 600 x 600. */
  function crop() {
    var w = share.w, h = share.h, scale = scaleNow();
    var cw = Math.min(w, OUT / scale), ch = Math.min(h, OUT / scale);
    var cx = clamp(view.x * w, cw / 2, w - cw / 2), cy = clamp(view.y * h, ch / 2, h - ch / 2);
    view.x = cx / w;                         // the middle is kept inside, so the next move starts from what is seen
    view.y = cy / h;
    var dw = Math.round(cw * scale), dh = Math.round(ch * scale);
    return {
      sx: Math.round(cx - cw / 2), sy: Math.round(cy - ch / 2), sw: cw, sh: ch,
      dx: Math.round((OUT - dw) / 2), dy: Math.round((OUT - dh) / 2), dw: dw, dh: dh, scale: scale
    };
  }
  function paintCrop(context, source) {
    var part = crop();
    context.fillStyle = '#000';
    context.fillRect(0, 0, OUT, OUT);
    context.imageSmoothingEnabled = part.scale !== 1;
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, part.sx, part.sy, part.sw, part.sh, part.dx, part.dy, part.dw, part.dh);
  }
  /** A move from the glasses or from this page: steps sideways and up or down, and steps of zoom. */
  function move(dx, dy, steps) {
    if (!share || !share.w) return;
    if (steps) {
      var levels = zoomLevels(), at = levels.indexOf(view.zoom);
      if (at < 0) {                          // the window changed size under a zoom that no longer fits it
        at = 0;
        levels.forEach(function (zoom, index) { if (zoom > 0 && zoom <= view.zoom) at = index; });
      }
      view.zoom = levels[clamp(at + steps, 0, levels.length - 1)];
    }
    var scale = scaleNow();
    view.x = clamp(view.x + dx * 0.4 * Math.min(1, OUT / scale / share.w), 0, 1);
    view.y = clamp(view.y + dy * 0.4 * Math.min(1, OUT / scale / share.h), 0, 1);
    refresh();
  }
  function refresh() {
    if (!share) return;
    share.draw();
    drawMap();
    paintZoom();
  }

  // ------------------------------------------------------------------------------------------
  // Sharing: the browser's own dialog picks what; this cuts the glasses' part out of it
  // ------------------------------------------------------------------------------------------

  function startShare() {
    if (!canShare || asking) return;
    asking = true;
    navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30, max: 30 } },
      audio: true,                           // offered as a box to tick; a window alone has no sound to give
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      systemAudio: 'include'
    }).then(function (stream) {
      asking = false;
      stopShare();                           // one thing at a time: what was shared before is let go
      adopt(stream);
    }, function () {
      asking = false;                        // the dialog was closed: nothing new is shared
      paint();
    });
  }

  function adopt(stream) {
    var track = stream.getVideoTracks()[0];
    if (!track) {
      stream.getTracks().forEach(function (other) { other.stop(); });
      return paint();
    }
    var settings = track.getSettings ? track.getSettings() : {};
    var mine = share = {
      stream: stream, track: track, audio: stream.getAudioTracks()[0] || null,
      surface: settings.displaySurface || '', w: settings.width || 0, h: settings.height || 0,
      out: null, last: null, smooth: false, late: false, drawnAt: 0, draw: nothing, end: nothing, source: null
    };
    // The browser's own "Stop sharing", or the shared window closing, ends it here as well.
    track.addEventListener('ended', function () { if (share === mine) stopShare(); });
    view = { x: 0.5, y: 0.5, zoom: 0 };
    if (window.MediaStreamTrackProcessor && window.MediaStreamTrackGenerator && window.VideoFrame && window.OffscreenCanvas) byFrames(mine);
    else byCanvas(mine);
    var preview = $('preview');
    preview.srcObject = new window.MediaStream([mine.out]);
    var playing = preview.play();
    if (playing && playing.catch) playing.catch(nothing);
    announce();
    paint();
  }

  function sized(mine, w, h) {
    if (!w || !h || (mine.w === w && mine.h === h)) return;
    mine.w = w;
    mine.h = h;
    if (mine === share) {
      if (view.zoom > 0 && view.zoom <= fitScale() * 1.12) view.zoom = 0;     // it shrank: that zoom is now all of it
      paint();
      mapAt = 0;
    }
  }

  /**
   * Chrome and Edge: each frame of the shared picture is handed to this page as it is made, in the
   * foreground or not, and the glasses' part is cut out of it right then.
   */
  function byFrames(mine) {
    var processor = new window.MediaStreamTrackProcessor({ track: mine.track, maxBufferSize: 2 });
    var generator = new window.MediaStreamTrackGenerator({ kind: 'video' });
    var canvas = new window.OffscreenCanvas(OUT, OUT);
    var context = canvas.getContext('2d', { alpha: false });
    var reader = processor.readable.getReader(), writer = generator.writable.getWriter();
    var busy = false, stamp = 0, lateTimer = 0;
    mine.out = generator;
    mine.smooth = true;
    mine.draw = function () {
      var frame = mine.last;
      if (mine !== share || !frame || !mine.w) return;
      if (busy) {
        mine.late = true;
        return;
      }
      var made;
      try {
        paintCrop(context, frame);
        stamp = Math.max(stamp + 1, Math.round(window.performance.now() * 1000));
        made = new window.VideoFrame(canvas, { timestamp: stamp });
      } catch (error) {
        return;                              // a frame that could not be used: the next one will do
      }
      mine.drawnAt = window.performance.now();
      mine.late = false;
      busy = true;
      var done = function () {
        busy = false;
        try { made.close(); } catch (error) { /* already taken */ }
      };
      writer.write(made).then(done, done);
    };
    mine.source = function () { return mine.last; };
    mine.end = function () {
      window.clearTimeout(lateTimer);
      try { reader.cancel().catch(nothing); } catch (error) { /* already ended */ }
      try { writer.close().catch(nothing); } catch (error) { /* already ended */ }
      if (mine.last) {
        try { mine.last.close(); } catch (error) { /* already closed */ }
        mine.last = null;
      }
      try { generator.stop(); } catch (error) { /* already stopped */ }
    };
    (function pump() {
      reader.read().then(function (result) {
        if (mine !== share || result.done) {
          if (result.value) result.value.close();
          return;
        }
        if (mine.last) mine.last.close();
        mine.last = result.value;
        sized(mine, mine.last.displayWidth, mine.last.displayHeight);
        var gap = 1000 / rate() - 4;
        if (window.performance.now() - mine.drawnAt >= gap) {
          mine.draw();
        } else {
          // Too soon after the last one. Should no other frame follow (a screen gone still), this one is shown yet.
          mine.late = true;
          if (!lateTimer) {
            lateTimer = window.setTimeout(function () {
              lateTimer = 0;
              if (mine.late) mine.draw();
            }, gap);
          }
        }
        pump();
      }, nothing);
    })();
  }

  /** Other browsers: the shared picture plays in a video, and its part is copied to a canvas by a timer. */
  function byCanvas(mine) {
    var video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = new window.MediaStream([mine.track]);
    var playing = video.play();
    if (playing && playing.catch) playing.catch(nothing);
    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = OUT;
    var context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#000';
    context.fillRect(0, 0, OUT, OUT);
    mine.out = canvas.captureStream().getVideoTracks()[0];
    mine.smooth = false;
    mine.draw = function () {
      if (mine !== share || video.readyState < 2) return;
      sized(mine, video.videoWidth, video.videoHeight);
      if (!mine.w) return;
      try { paintCrop(context, video); } catch (error) { return; }
      mine.drawnAt = window.performance.now();
      mine.late = false;
    };
    mine.source = function () { return video.readyState >= 2 ? video : null; };
    var timer = window.setInterval(mine.draw, 66);
    mine.end = function () {
      window.clearInterval(timer);
      video.srcObject = null;
      try { mine.out.stop(); } catch (error) { /* already stopped */ }
    };
  }

  function stopShare() {
    var old = share;
    if (!old) return;
    endSession(true);
    share = null;
    missed = '';
    old.end();
    old.stream.getTracks().forEach(function (track) {
      try { track.stop(); } catch (error) { /* already stopped */ }
    });
    $('preview').srcObject = null;
    announce();
    paint();
  }

  // ------------------------------------------------------------------------------------------
  // The call to the glasses
  // ------------------------------------------------------------------------------------------

  function randomId() {
    var bytes = new Uint8Array(8), out = '';
    window.crypto.getRandomValues(bytes);
    for (var i = 0; i < bytes.length; i++) out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return out;
  }
  /**
   * Waits until this end knows its ways in, so that one message each way is enough: the browser
   * says it has them all, or it has found what is needed and nothing new has come for a moment.
   * servers: whether address servers are asked (then the address they see from outside is waited
   * for a little longer than this end's own).
   */
  function gathered(connection, servers) {
    return new Promise(function (resolve) {
      if (connection.iceGatheringState === 'complete') return resolve();
      var own = false, outside = false, done = false, quiet = 0;
      var limit = window.setTimeout(finish, 2500);
      function finish() {
        if (done) return;
        done = true;
        window.clearTimeout(limit);
        window.clearTimeout(quiet);
        resolve();
      }
      connection.addEventListener('icegatheringstatechange', function () {
        if (connection.iceGatheringState === 'complete') finish();
      });
      connection.addEventListener('icecandidate', function (event) {
        if (!event.candidate) return finish();
        var kind = / typ (\w+)/.exec(event.candidate.candidate || '');
        if (kind && kind[1] === 'host') own = true;
        else if (kind) outside = true;
        if (!own && !outside) return;
        window.clearTimeout(quiet);
        quiet = window.setTimeout(finish, outside || !servers ? 300 : 1000);
      });
    });
  }
  /** Sharp writing or smooth video: what the picture keeps when the way there is narrow. */
  function tune() {
    if (!share || !share.out) return;
    try { share.out.contentHint = mode === 'video' ? 'motion' : 'detail'; } catch (error) { /* no hints here */ }
    var sender = session && session.sender;
    if (!sender || !sender.getParameters) return;
    try {
      var parameters = sender.getParameters();
      if (!parameters.encodings || !parameters.encodings.length) return;       // not agreed yet
      parameters.encodings[0].maxBitrate = mode === 'video' ? 2500000 : 1800000;
      parameters.encodings[0].maxFramerate = rate();
      parameters.degradationPreference = mode === 'video' ? 'maintain-framerate' : 'maintain-resolution';
      sender.setParameters(parameters).catch(nothing);
    } catch (error) { /* the browser's own choices, then */ }
  }

  function startSession(to) {
    endSession(!!session && session.to !== to);      // other glasses that were looking are told it is over
    var connection;
    try {
      connection = new window.RTCPeerConnection({ iceServers: ICE });
    } catch (error) {
      refused = true;                        // this browser will not make the call (its servers, most likely)
      return paint();
    }
    refused = false;
    calls++;
    var mine = session = { peer: connection, sid: randomId(), to: to, state: 'offering', at: Date.now(), liveAt: 0, goneAt: 0, answered: false, sender: null };
    var stream = new window.MediaStream();
    mine.sender = connection.addTrack(share.out, stream);
    if (share.audio && share.audio.readyState === 'live') connection.addTrack(share.audio, stream);
    connection.onconnectionstatechange = function () {
      if (session !== mine) return;
      var now = connection.connectionState;
      mine.goneAt = now === 'disconnected' ? Date.now() : 0;
      if (now === 'connected') {
        mine.state = 'live';
        mine.liveAt = Date.now();
        missed = '';
        tune();
        if (share) share.draw();             // a still screen sends no frame of its own: here is one to begin with
        paint();
      } else if (now === 'failed' || now === 'closed') {
        if (!mine.liveAt) missed = 'way';    // it never got there: this page says so (see paint)
        endSession(false);
      }
    };
    connection.createOffer().then(function (offer) {
      return connection.setLocalDescription(offer);
    }).then(function () {
      return gathered(connection, ICE.length > 0);
    }).then(function () {
      if (session !== mine) return;
      mine.state = 'connecting';
      var body = { to: to, kind: 'offer', sid: mine.sid, sdp: connection.localDescription.sdp };
      if (OWN_ICE) body.ice = OWN_ICE;       // servers of your own (a relay, say) are passed on to the glasses
      send('rtc', body);
      paint();
    }).catch(function () {
      if (session === mine) endSession(false);
    });
    paint();
  }
  function endSession(sayBye) {
    var old = session;
    if (!old) return;
    session = null;
    old.peer.onconnectionstatechange = null;
    try { old.peer.close(); } catch (error) { /* already closed */ }
    if (sayBye) send('rtc', { to: old.to, kind: 'bye', sid: old.sid });
    paint();
  }

  // ------------------------------------------------------------------------------------------
  // What the glasses say to this page
  // ------------------------------------------------------------------------------------------

  function whole(value, limit) {
    var number = Math.round(Number(value));
    return isFinite(number) ? clamp(number, -limit, limit) : 0;
  }
  function onMessage(message, role) {
    if (role !== 'remote') return;           // only glasses are listened to; another page of this computer is not
    // Dewd Desk open twice on this computer? The glasses say which page they mean.
    if (typeof message.to === 'string' && message.to && message.to !== D.link.id()) return;
    if (message.t === 'look') {
      if (message.on === false) {
        if (session && session.to === message.id) endSession(false);
        return;
      }
      if (!share) return announce();         // nothing is shared: the glasses are told so
      if (session && session.to === message.id) {
        // Asked again while the picture is on its way, or just as it got there: one call is enough.
        if (session.state !== 'live' ? Date.now() - session.at < 12000 : Date.now() - session.liveAt < 5000) return;
      }
      startSession(message.id);
    } else if (message.t === 'move') {
      if (session && session.to === message.id) move(whole(message.dx, 12), whole(message.dy, 12), whole(message.zoom, 6));
    } else if (message.t === 'rtc') {
      if (!session || message.to !== D.link.id() || message.id !== session.to || message.sid !== session.sid) return;
      if (message.kind === 'bye') return endSession(false);      // they took the picture of another Dewd Desk page
      if (message.kind !== 'answer' || typeof message.sdp !== 'string' || session.answered || session.state !== 'connecting') return;
      var mine = session;
      mine.answered = true;
      mine.peer.setRemoteDescription({ type: 'answer', sdp: message.sdp }).then(function () {
        if (session === mine) tune();
      }, function () {
        if (session === mine) endSession(true);
      });
    } else if (message.t === 'say') {
      say(message);
    }
  }
  /** "This is what your computer has for you": on every change, when glasses turn up, and now and then. */
  function announce() {
    announcedAt = Date.now();
    send('desk', { sharing: !!share, sound: !!(share && share.audio && share.audio.readyState === 'live'), say: !!hook });
  }

  // ------------------------------------------------------------------------------------------
  // Say: words from the glasses, posted to one Discord channel through its webhook
  // ------------------------------------------------------------------------------------------

  /** A Discord webhook address and nothing else, or ''. Nothing is ever posted anywhere but Discord. */
  function cleanHook(text) {
    text = String(text == null ? '' : text).trim().split(/[?#]/)[0].replace(/\/+$/, '');
    return HOOK.test(text) ? text : '';
  }
  function post(text) {
    return window.fetch(hook + '?wait=true', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      // No names are pinged, whatever the words say: a slip of the tongue never wakes a whole server.
      body: JSON.stringify({ content: text, allowed_mentions: { parse: [] } })
    }).then(function (response) { return response.ok ? '' : 'refused'; }, function () { return 'offline'; });
  }
  function note(text, why) {
    said.unshift({ text: text, why: why, at: new Date() });
    said = said.slice(0, 6);
    paintSaid();
  }
  function say(message) {
    var ref = message.ref, to = message.id;
    var text = typeof message.text === 'string' ? message.text.replace(/\s+/g, ' ').trim().slice(0, 1800) : '';
    function reply(why) {
      send('said', { to: to, ref: ref, ok: !why, why: why });
      if (text) note(text, why);
    }
    if (!text) return reply('empty');
    if (!hook) return reply('none');
    var now = Date.now();
    sayTimes = sayTimes.filter(function (time) { return now - time < 10000; });
    if (sayTimes.length >= 5) return reply('busy');
    sayTimes.push(now);
    post(text).then(reply);
  }

  // ------------------------------------------------------------------------------------------
  // The link
  // ------------------------------------------------------------------------------------------

  function link(text) {
    var clean = can ? D.link.cleanCode(text) : '';
    if (!clean) return false;
    code = clean;
    store(CODE_KEY, code);
    D.link.start({
      code: code,
      role: 'screen',
      onMessage: onMessage,
      onPeer: function (role) { if (role === 'remote') announce(); },
      onStatus: function (now) {
        status = now;
        if (!now.peers) endSession(false);   // the glasses are gone: so is the call
        paint();
      }
    });
    paint();
    return true;
  }
  function unlink() {
    endSession(true);
    if (can) D.link.stop();
    code = '';
    store(CODE_KEY, '-');                    // unlinked on purpose: not linked again by itself
    status = { on: false, relays: 0, peers: 0 };
    paint();
  }

  /**
   * Once a second, whatever is due. A background tab's own timers are slowed to one a minute, and
   * this page is mostly in the background, so a worker keeps the beat (tick.js).
   */
  function beat() {
    var now = Date.now();
    if (now - beatAt < 800) return;
    beatAt = now;
    if (can && D.link.isOn()) D.link.beat();
    if (session) {
      if (session.state !== 'live' && now - session.at > OFFER_WAIT_MS) {
        missed = session.answered ? 'way' : 'silent';
        endSession(true);
      }
      else if (session.goneAt && now - session.goneAt > GONE_MS) endSession(false);
    }
    // A still screen sends no frames of its own. One a second keeps the picture in the glasses whole.
    if (share && (share.late || (session && session.state === 'live' && window.performance.now() - share.drawnAt > 900))) share.draw();
    if (status.peers > 0 && now - announcedAt >= ANNOUNCE_MS) announce();
    if (share && document.visibilityState === 'visible' && now - mapAt > 450) drawMap();
  }

  // ------------------------------------------------------------------------------------------
  // The page
  // ------------------------------------------------------------------------------------------

  function state(node, text, tone) {
    node.textContent = text;
    node.setAttribute('data-tone', tone || 'on');
  }
  function surfaceName() {
    return share.surface === 'monitor' ? 'screen' : share.surface === 'browser' ? 'tab' : 'window';
  }
  function paintZoom() {
    if (!share || !share.w) return;
    $('zoom-label').textContent = view.zoom > 0 ? Math.round(view.zoom * 100) + '%' : 'Whole ' + surfaceName();
    var levels = zoomLevels(), at = levels.indexOf(view.zoom);
    $('zoom-out').disabled = at === 0;
    $('zoom-in').disabled = at === levels.length - 1;
  }
  /** The whole shared picture, small, with the glasses' part of it marked. */
  function drawMap() {
    var canvas = $('map'), source = share && share.source ? share.source() : null;
    if (!share || !share.w || !source) return;
    mapAt = Date.now();
    var fit = Math.min(320 / share.w, 200 / share.h);
    var w = Math.max(40, Math.round(share.w * fit)), h = Math.max(40, Math.round(share.h * fit));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    var context = canvas.getContext('2d');
    try { context.drawImage(source, 0, 0, w, h); } catch (error) { return; }
    var part = crop(), x = part.sx * fit, y = part.sy * fit, pw = part.sw * fit, ph = part.sh * fit;
    context.fillStyle = 'rgba(8, 5, 12, 0.62)';
    context.fillRect(0, 0, w, y);
    context.fillRect(0, y + ph, w, h - y - ph);
    context.fillRect(0, y, x, ph);
    context.fillRect(x + pw, y, w - x - pw, ph);
    context.strokeStyle = '#CDBDFF';
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, Math.max(2, pw - 2), Math.max(2, ph - 2));
  }
  function paintSaid() {
    var list = $('said');
    list.textContent = '';
    said.forEach(function (entry) {
      var item = document.createElement('li'), small = document.createElement('small');
      item.textContent = entry.text;
      item.setAttribute('data-ok', entry.why ? 'no' : 'yes');
      var time = entry.at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      small.textContent = (entry.why === 'refused' ? 'Discord did not take it' : entry.why === 'offline' ? 'Discord could not be reached'
        : entry.why === 'busy' ? 'Too many at once' : entry.why ? 'Not posted' : 'Posted') + ' · ' + time;
      item.appendChild(small);
      list.appendChild(item);
    });
  }
  function paint() {
    $('d-cannot').hidden = can;
    $('d-old').hidden = canShare;
    $('d-code').hidden = !can || !!code;
    $('d-linked').hidden = !can || !code;
    if (code) {
      if (status.peers > 0) state($('link-state'), 'Linked to your glasses.');
      else if (status.relays > 0) state($('link-state'), 'Waiting for your glasses. On them, Live link has to be on and the display awake.', 'wait');
      else state($('link-state'), 'Connecting...', 'wait');
    }

    $('share').disabled = !canShare;
    $('share').textContent = share ? 'Share something else' : 'Share a window';
    $('stop').hidden = !share;
    $('views').hidden = !share;
    $('share-slow').hidden = !share || share.smooth;
    state($('share-state'), !share ? '' : 'Sharing a ' + surfaceName() + (share.w ? ', ' + share.w + ' × ' + share.h : '') +
      (share.audio && share.audio.readyState === 'live' ? ', with its sound.' : '.'));
    paintZoom();

    $('ice-wrong').hidden = !(GIVEN_ICE && OWN_ICE.length < GIVEN_ICE.length) && !refused;
    var look = $('look-state');
    if (session && session.state === 'live') state(look, 'Your glasses are looking.');
    else if (session) state(look, missed ? 'Trying again...' : 'Sending the picture...', 'wait');
    else if (!code) state(look, 'Link your glasses first.', 'off');
    else if (!share) state(look, 'Nothing is shared yet.', 'off');
    else if (status.peers > 0 && missed === 'silent') state(look, 'Last try: your glasses asked for the picture, then did not take it. On them, go back and open My computer again.', 'off');
    else if (status.peers > 0 && missed) state(look, 'Last try: the picture found no way to your glasses. Both on the same Wi-Fi works best.', 'off');
    else if (status.peers > 0) state(look, 'Ready. Open My computer on your glasses.', 'wait');
    else state(look, 'Shared, and waiting for your glasses.', 'wait');

    $('say-setup').hidden = !!hook;
    $('say-ready').hidden = !hook;
    if (hook) state($('hook-state'), 'On. Answers go to the channel of webhook ...' + HOOK.exec(hook)[1].slice(-4) + '.');
  }

  $('code-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var ok = link($('code-field').value);
    $('code-wrong').hidden = ok;
    if (ok) $('code-field').value = '';
  });
  $('unlink').addEventListener('click', unlink);
  $('share').addEventListener('click', startShare);
  $('stop').addEventListener('click', stopShare);
  $('mode').value = mode;
  $('mode').addEventListener('change', function () {
    mode = $('mode').value === 'video' ? 'video' : 'text';
    store(MODE_KEY, mode);
    tune();
  });
  $('zoom-in').addEventListener('click', function () { move(0, 0, 1); });
  $('zoom-out').addEventListener('click', function () { move(0, 0, -1); });
  (function () {
    var map = $('map');
    function point(event) {
      if (!share || !share.w) return;
      var box = map.getBoundingClientRect();
      if (!box.width || !box.height) return;
      view.x = clamp((event.clientX - box.left) / box.width, 0, 1);
      view.y = clamp((event.clientY - box.top) / box.height, 0, 1);
      refresh();
    }
    map.addEventListener('pointerdown', function (event) {
      try { map.setPointerCapture(event.pointerId); } catch (error) { /* a plain click, then */ }
      point(event);
    });
    map.addEventListener('pointermove', function (event) { if (event.buttons & 1) point(event); });
  })();
  $('hook-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var clean = cleanHook($('hook-field').value);
    $('hook-wrong').hidden = !!clean;
    if (!clean) return;
    hook = clean;
    store(HOOK_KEY, hook);
    $('hook-field').value = '';
    announce();
    paint();
  });
  $('hook-remove').addEventListener('click', function () {
    hook = '';
    store(HOOK_KEY, '');
    announce();
    paint();
  });
  $('hook-test').addEventListener('click', function () {
    var text = 'Dewd Desk is set up: answers from my glasses land here.';
    post(text).then(function (why) { note(text, why); });
  });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      mapAt = 0;
      paint();
    }
  });
  window.addEventListener('pagehide', function () {
    endSession(false);
    if (can) D.link.stop();                  // the glasses hear at once that this page is gone
  });
  window.addEventListener('pageshow', function (event) {
    if (event.persisted) window.location.reload();     // brought back by the Back button: start afresh
  });

  hook = cleanHook(stored(HOOK_KEY));
  var own = stored(CODE_KEY);
  var remembered = can ? D.link.cleanCode(own) || (own === '-' ? '' : D.link.cleanCode(stored(STREAM_CODE_KEY))) : '';
  if (!remembered || !link(remembered)) paint();

  try {
    var ticker = new window.Worker('tick.js');
    ticker.onmessage = beat;
  } catch (error) { /* this page's own timer alone, then */ }
  window.setInterval(beat, 1000);

  if (D) {
    D.desk = {
      state: function () {
        return {
          code: code, status: status, hook: !!hook, mode: mode, view: { x: view.x, y: view.y, zoom: view.zoom },
          share: share ? { w: share.w, h: share.h, surface: share.surface, sound: !!share.audio, smooth: share.smooth } : null,
          session: session ? { state: session.state, to: session.to } : null, calls: calls, missed: missed
        };
      },
      move: move,
      unlink: unlink
    };
  }
})();
