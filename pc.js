/*
 * Dewd Dewdly - "My computer": a window or screen of your computer, shown in your glasses.
 *
 * The glasses cannot open Discord, TikTok LIVE and the like themselves. Your computer can. Its
 * Dewd Desk page (desk.html) shares a window, a tab or a whole screen that you pick there, and
 * the picture comes here the way a video call does (WebRTC): straight from the computer to the
 * glasses where the network allows, and encrypted on the way. The two ends arrange that call
 * through the Live link (link.js), so nothing comes unless Live link is on, the computer is
 * sharing, and this view is open.
 *
 * Only the part you are looking at is sent: 600 x 600 of it, the whole display here. You move and
 * zoom it from here, and the computer does the cutting, so small writing stays sharp.
 */
(function () {
  'use strict';

  var D = window.Dewdly;
  // Servers that tell each end its own address, so the two can find a way to each other. Every
  // video call uses some. The picture itself does not pass through them.
  var ICE = window.DEWD_ICE || [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
  var ASK_MS = 4000;                // how often the computer is asked again until its picture comes
  var CONNECT_WAIT_MS = 15000;      // how long a picture may take to get through
  var DESK_FRESH_MS = 26000;        // the computer says it is there every ten seconds
  var GONE_MS = 7000;               // a picture that stopped arriving is given this long to come back
  var PREFS_KEY = 'dewdly.glasses.pc';

  var refs = null, app = null;
  var wanted = false;               // the picture is wanted: the view is open, or only covered for a moment
  var shown = false;                // the view itself is on the display
  var peer = null, session = '', wasLive = false;
  var desk = { at: 0, sharing: false, sound: false, say: false };     // what the computer last said of itself
  var state = 'idle';               // idle, asking, connecting, live, failed
  var sound = false, invert = false, bar = false, hinted = false, probing = false;
  var offered = '';                 // the thing to press that the words on the display last came with
  var linkedAt = 0;                 // since when some page of the computer has been on the link
  var moves = { dx: 0, dy: 0, zoom: 0 };
  var askTimer = 0, waitTimer = 0, goneTimer = 0, barTimer = 0, moveTimer = 0, hintTimer = 0;

  function can() { return !!(window.RTCPeerConnection && D.link && D.link.supported); }
  function tell(type, body) { return !!(D.link && D.link.isOn() && D.link.send(type, body)); }
  function deskThere() { return Date.now() - desk.at < DESK_FRESH_MS; }

  try {
    invert = JSON.parse(window.localStorage.getItem(PREFS_KEY) || '{}').invert === true;
  } catch (error) { /* nothing kept: colours as they are */ }

  // ------------------------------------------------------------------------------------------
  // What is said while there is no picture, and the little bar over it when there is
  // ------------------------------------------------------------------------------------------

  function paint() {
    if (!refs) return;
    Array.prototype.forEach.call(refs.bar.querySelectorAll('[data-pc]'), function (node) {
      var what = node.getAttribute('data-pc');
      if (what === 'sound') {
        node.hidden = !desk.sound;
        node.textContent = sound ? 'Sound on' : 'Sound off';
      } else if (what === 'say') {
        node.hidden = !desk.say;
      }
    });
    refs.video.classList.toggle('invert', invert);
    if (!shown) return;
    var text = '', act = '', link = app.status();
    if (!window.RTCPeerConnection) {
      text = 'Showing your computer needs video calling, which this browser does not have.';
    } else if (!D.state.live.on) {
      text = 'My computer shows a window of your computer here. It comes over Live link, which is off.';
      act = 'link';
    } else if (state === 'live') {
      text = '';
    } else if (state === 'failed') {
      text = 'The picture could not get through. It works best with the glasses and the computer on the same Wi-Fi.';
      act = 'again';
    } else if (state === 'connecting') {
      text = 'Getting the picture...';
    } else if (!link.relays) {
      text = 'Connecting...';
    } else if (!deskThere()) {
      // A page of the computer is linked, and after a moment it still has not said it is Dewd Desk:
      // it is the stream page (Dewd Live), which only shows the Dewd.
      text = link.peers && linkedAt && Date.now() - linkedAt > 3000
        ? 'Your computer has Dewd Live open, which shows your Dewd. To see your computer, open ' + app.address() + ' on it.'
        : 'Looking for your computer. Open ' + app.address() + ' on it.';
    } else if (!desk.sharing) {
      text = 'Your computer is there. On its Dewd Desk page, choose Share.';
    } else {
      text = 'Getting the picture...';
    }
    refs.text.textContent = text;
    refs.note.hidden = !text;
    refs.act.hidden = !act;
    refs.act.textContent = act === 'link' ? 'Live link' : 'Try again';
    refs.act.setAttribute('data-act', act);
    // Words can still go to your computer when its picture cannot come (away from home, say).
    var say = !!text && act !== 'link' && deskThere() && desk.say;
    refs.say.hidden = !say;
    refs.video.style.visibility = state === 'live' ? 'visible' : 'hidden';
    if (state !== 'live') showBar(false);
    // A new thing to press gets the focus once; after that the focus stays where you put it.
    if (act && act !== offered) app.focus(refs.act);
    else if ((act || say) && !refs.note.contains(document.activeElement)) app.focus(act ? refs.act : refs.say);
    offered = act;
  }

  function showBar(open) {
    window.clearTimeout(barTimer);
    bar = !!open && shown && state === 'live';
    refs.bar.hidden = !bar;
    if (!bar) return;
    refs.hint.hidden = true;
    app.focus(refs.bar.querySelector('[data-pc="in"]'));
    armBar();
  }
  function armBar() {
    window.clearTimeout(barTimer);
    barTimer = window.setTimeout(function () { showBar(false); }, 8000);
  }
  /** Once each time the view is opened: how to look around. */
  function hint() {
    if (hinted || !shown) return;
    hinted = true;
    window.clearTimeout(hintTimer);
    refs.hint.textContent = 'swipe: look around · pinch: zoom and more';
    refs.hint.hidden = false;
    hintTimer = window.setTimeout(function () { refs.hint.hidden = true; }, 6000);
  }

  // ------------------------------------------------------------------------------------------
  // The picture
  // ------------------------------------------------------------------------------------------

  /** Asks the computer for its picture, and again every few seconds until it comes. */
  function ask() {
    window.clearTimeout(askTimer);
    if (!wanted) return;
    if (can() && D.state.live.on && (state === 'idle' || state === 'asking')) {
      state = 'asking';
      // A computer that is there and not sharing says so by itself the moment it starts.
      if (!deskThere() || desk.sharing) tell('look', { on: true });
      askTimer = window.setTimeout(ask, ASK_MS);
    }
    paint();
  }
  function hangUp(next) {
    window.clearTimeout(waitTimer);
    window.clearTimeout(goneTimer);
    var old = peer;
    peer = null;
    session = '';
    wasLive = false;
    if (old) {
      old.ontrack = old.onconnectionstatechange = null;
      try { old.close(); } catch (error) { /* already closed */ }
    }
    if (refs) refs.video.srcObject = null;
    state = next || 'idle';
  }
  /** Starts the picture; with sound if that was chosen and the browser allows it, else without. */
  function play() {
    refs.video.muted = !sound;
    var playing = refs.video.play();
    if (!playing || !playing.catch) return;
    playing.catch(function () {
      if (!sound || !peer) return;          // nothing to play yet, or it starts with the next press
      sound = false;                         // sound may only start from a press of your own: the picture comes first
      refs.video.muted = true;
      paint();
      var again = refs.video.play();
      if (again && again.catch) again.catch(function () { /* it starts with the next press */ });
    });
  }
  /** The picture is gone. One that was showing is simply asked for again; one that never came says so. */
  function lost() {
    var again = wasLive;
    hangUp(again ? 'idle' : 'failed');
    app.awake();
    if (again) ask();
    else paint();
  }
  /** How much of the picture has arrived so far. */
  function arrived(connection) {
    return connection.getStats().then(function (stats) {
      var packets = 0;
      stats.forEach(function (entry) { if (entry.type === 'inbound-rtp') packets += entry.packetsReceived || 0; });
      return packets;
    });
  }
  /**
   * The link says the computer's page has gone. A picture that is still arriving is left alone
   * (the link can drop while the picture is fine); one that has stopped as well is let go at once,
   * without waiting for the call itself to notice.
   */
  function probe() {
    var mine = peer;
    if (!mine || probing || !mine.getStats) return;
    probing = true;
    arrived(mine).then(function (before) {
      window.setTimeout(function () {
        arrived(mine).then(function (after) {
          probing = false;
          if (peer === mine && state === 'live' && !app.status().peers && after <= before) lost();
        }, function () { probing = false; });
      }, 2500);
    }, function () { probing = false; });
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
  /** Servers the computer would like used as well (a relay of your own, say): only well-formed ones. */
  function extraServers(list) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, 4).filter(function (server) {
      return server && typeof server.urls === 'string' && /^(stun|turn|turns):[\w.:\-\[\]?=]+$/.test(server.urls) &&
        (server.username == null || typeof server.username === 'string') &&
        (server.credential == null || typeof server.credential === 'string');
    }).map(function (server) {
      var out = { urls: server.urls };
      if (server.username != null) out.username = server.username;
      if (server.credential != null) out.credential = server.credential;
      return out;
    });
  }
  /** The computer offers its picture: take it. */
  function answer(message) {
    if (!wanted || !can() || typeof message.sdp !== 'string' || typeof message.sid !== 'string') return;
    hangUp('connecting');
    window.clearTimeout(askTimer);
    var mine, from = message.id, sid = message.sid;
    var servers = ICE.concat(extraServers(message.ice));
    try {
      mine = peer = new window.RTCPeerConnection({ iceServers: servers });
    } catch (error) {
      state = 'failed';
      return paint();
    }
    session = sid;
    mine.ontrack = function (event) {
      if (peer !== mine) return;
      var stream = event.streams[0] || new window.MediaStream([event.track]);
      if (refs.video.srcObject !== stream) refs.video.srcObject = stream;
      play();
    };
    mine.onconnectionstatechange = function () {
      if (peer !== mine) return;
      var now = mine.connectionState;
      window.clearTimeout(goneTimer);
      if (now === 'connected') {
        window.clearTimeout(waitTimer);
        state = 'live';
        wasLive = true;
        paint();
        hint();
        app.awake();
      } else if (now === 'disconnected') {
        goneTimer = window.setTimeout(function () { if (peer === mine) lost(); }, GONE_MS);
      } else if (now === 'failed' || now === 'closed') {
        lost();
      }
    };
    waitTimer = window.setTimeout(function () {
      if (peer === mine && state !== 'live') lost();
    }, CONNECT_WAIT_MS);
    paint();
    mine.setRemoteDescription({ type: 'offer', sdp: message.sdp }).then(function () {
      return mine.createAnswer();
    }).then(function (made) {
      return mine.setLocalDescription(made);
    }).then(function () {
      return gathered(mine, servers.length > 0);
    }).then(function () {
      if (peer === mine) tell('rtc', { to: from, kind: 'answer', sid: sid, sdp: mine.localDescription.sdp });
    }).catch(function () {
      if (peer === mine) lost();
    });
  }

  // ------------------------------------------------------------------------------------------
  // Looking around: the computer cuts out the part asked for, so it hears of every move
  // ------------------------------------------------------------------------------------------

  /** Many small moves in a moment go out as one. */
  function nudge(dx, dy, zoom) {
    moves.dx += dx;
    moves.dy += dy;
    moves.zoom += zoom;
    window.clearTimeout(moveTimer);
    moveTimer = window.setTimeout(function () {
      var going = moves;
      moves = { dx: 0, dy: 0, zoom: 0 };
      if (wanted && state === 'live' && (going.dx || going.dy || going.zoom)) tell('move', going);
    }, 60);
  }

  function choose(what) {
    armBar();
    if (what === 'in') nudge(0, 0, 1);
    else if (what === 'out') nudge(0, 0, -1);
    else if (what === 'sound') {
      sound = !sound;
      play();
      paint();
    } else if (what === 'invert') {
      invert = !invert;
      try { window.localStorage.setItem(PREFS_KEY, JSON.stringify({ invert: invert })); } catch (error) { /* this visit only */ }
      paint();
    } else if (what === 'say') {
      app.go('say');
    }
  }

  D.pc = {
    /** elements: the view's parts. host: what the app lends (go, focus, address, status, awake). */
    init: function (elements, host) {
      refs = elements;
      app = host;
      refs.act.addEventListener('click', function () {
        if (refs.act.getAttribute('data-act') === 'link') return app.go('link');
        hangUp('idle');
        ask();
      });
      refs.say.addEventListener('click', function () { app.go('say'); });
      Array.prototype.forEach.call(refs.bar.querySelectorAll('[data-pc]'), function (node) {
        node.addEventListener('click', function () { choose(node.getAttribute('data-pc')); });
      });
      paint();
    },
    /** The view is on the display: the picture is asked for, or shown again if it was only covered. */
    open: function () {
      if (!refs) return;
      if (!wanted) hinted = false;
      wanted = shown = true;
      offered = '';
      if (state !== 'live' && state !== 'connecting') state = 'idle';
      ask();
      app.awake();
    },
    /** Something is over the view for a moment (writing an answer): the picture is kept. */
    cover: function () {
      if (!refs || !wanted) return;
      shown = false;
      refs.hint.hidden = true;
      showBar(false);
      app.awake();
    },
    /** The view is left: the computer is told, and the picture is let go. */
    close: function () {
      if (!refs || !wanted) return;
      wanted = shown = false;
      window.clearTimeout(askTimer);
      window.clearTimeout(hintTimer);
      window.clearTimeout(moveTimer);
      moves = { dx: 0, dy: 0, zoom: 0 };
      tell('look', { on: false });
      hangUp('idle');
      refs.hint.hidden = true;
      refs.note.hidden = true;
      refs.video.style.visibility = 'hidden';
      showBar(false);
      app.awake();
    },
    /** A message from the computer, by the Live link. */
    message: function (message) {
      if (message.t === 'desk') {
        desk = { at: Date.now(), sharing: message.sharing === true, sound: message.sound === true, say: message.say === true };
        if (wanted) {
          if (!desk.sharing && (state === 'connecting' || state === 'live')) {
            hangUp('idle');
            app.awake();
          }
          if (state === 'idle' || state === 'asking') return ask();
        }
        paint();
      } else if (message.t === 'rtc' && D.link && message.to === D.link.id()) {
        if (message.kind === 'offer') {
          answer(message);
        } else if (message.kind === 'bye' && message.sid === session) {
          hangUp('idle');
          app.awake();
          ask();
        }
      }
    },
    /** The link's own state changed (the app says so): the words on the display follow. */
    status: function () {
      if (!app.status().peers) {                     // no computer on the link: what it last said no longer holds
        desk.at = 0;
        linkedAt = 0;
        if (state === 'live') probe();
      } else if (!linkedAt) {
        linkedAt = Date.now();
      }
      if (wanted && (state === 'idle' || state === 'asking')) ask();
      else paint();
    },
    /** A key press while the view is open. True when it was used here. */
    key: function (key) {
      if (!shown || state !== 'live') return false;
      if (bar) {
        armBar();
        if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'Escape') {
          showBar(false);
          return true;
        }
        return false;                 // left, right and Enter: the app's own way with buttons
      }
      if (key === 'Enter') {
        showBar(true);
        return true;
      }
      var move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
      if (!move) return false;
      refs.hint.hidden = true;
      nudge(move[0], move[1], 0);
      return true;
    },
    /** A picture is on the display right now (the display is kept on for it). */
    live: function () { return shown && state === 'live'; },
    /** Whether the computer has somewhere to send what you say. */
    canSay: function () { return deskThere() && desk.say; },
    state: function () { return { state: state, wanted: wanted, shown: shown, desk: desk, bar: bar, sound: sound, invert: invert }; }
  };
})();
