/*
 * Dewd Dewdly - the live link between your glasses and your computer.
 *
 * Both ends are plain web pages, so they meet at relay servers on the internet: public MQTT
 * brokers, reached over a secure WebSocket. Nothing has to be installed or signed up for.
 *
 * Everything sent is encrypted with a key made from the link code (AES-GCM, the key by PBKDF2),
 * and the meeting place is named after a fingerprint of that code. A relay only ever carries
 * scrambled bytes; without the code nobody can read them or make a Dewd do anything. Each message
 * goes out over every relay that is up, and the other end keeps the first copy that arrives, so
 * one relay having a bad day does not matter.
 *
 * This file does not know what the messages mean. app.js and pc.js (the glasses), live.js and
 * desk.js (the computer) do: see "Live link" there.
 */
(function () {
  'use strict';

  var D = (window.Dewdly = window.Dewdly || {});

  // The relays. All of them are used at once. To use a relay of your own, put its address here.
  var RELAYS = window.DEWD_RELAYS || [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://test.mosquitto.org:8081/mqtt',
    'wss://broker.hivemq.com:8884/mqtt'
  ];

  var ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';    // no I, L, O, 0 or 1: nothing to misread
  var CODE_LENGTH = 12;
  var KEEP_ALIVE_S = 30;
  var PING_MS = 20000, SILENCE_MS = 50000, CONNECT_WAIT_MS = 15000;
  var HERE_MS = 15000, FRESH_MS = 50000;

  var subtle = window.crypto && window.crypto.subtle;
  var supported = !!(window.WebSocket && subtle && window.crypto.getRandomValues && window.TextEncoder && window.Uint8Array);
  var encoder = supported ? new window.TextEncoder() : null;
  var decoder = supported ? new window.TextDecoder() : null;

  // ------------------------------------------------------------------------------------------
  // The link code
  // ------------------------------------------------------------------------------------------

  /** A new link code: twelve letters and digits, about 59 bits of chance. */
  function newCode() {
    var out = '', bytes = new Uint8Array(1);
    while (out.length < CODE_LENGTH) {
      window.crypto.getRandomValues(bytes);
      if (bytes[0] < 248) out += ALPHABET.charAt(bytes[0] % 31);     // 248 = 8 x 31: every symbol equally likely
    }
    return out;
  }
  /** What was typed, tidied up; '' unless it is a whole code. */
  function cleanCode(text) {
    var out = '';
    String(text == null ? '' : text).toUpperCase().split('').forEach(function (c) {
      if (ALPHABET.indexOf(c) >= 0) out += c;
    });
    return out.length === CODE_LENGTH ? out : '';
  }
  /** 'K7QM 2XVP 9HDA': the code in three groups, to read out or copy by eye. */
  function showCode(code) {
    code = cleanCode(code);
    return code ? code.slice(0, 4) + ' ' + code.slice(4, 8) + ' ' + code.slice(8) : '';
  }

  function hex(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return out;
  }
  function randomHex(count) {
    var bytes = new Uint8Array(count);
    window.crypto.getRandomValues(bytes);
    return hex(bytes);
  }

  var made = null;     // { code, key, room }: the key takes a moment to make, so the last one is kept
  function derive(code) {
    if (made && made.code === code) return Promise.resolve(made);
    return subtle.importKey('raw', encoder.encode(code), 'PBKDF2', false, ['deriveBits']).then(function (base) {
      return subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode('dewdly-live-v1'), iterations: 150000 }, base, 384);
    }).then(function (bits) {
      var bytes = new Uint8Array(bits);
      return subtle.importKey('raw', bytes.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']).then(function (key) {
        made = { code: code, key: key, room: hex(bytes.slice(32, 48)) };
        return made;
      });
    });
  }

  // ------------------------------------------------------------------------------------------
  // One relay: just enough MQTT 3.1.1 to say hello, listen on one topic and publish to it
  // ------------------------------------------------------------------------------------------

  function text(string) {
    var bytes = encoder.encode(string), out = new Uint8Array(bytes.length + 2);
    out[0] = bytes.length >> 8;
    out[1] = bytes.length & 255;
    out.set(bytes, 2);
    return out;
  }
  /** A packet: its type byte, its length the MQTT way (seven bits at a time), then its parts. */
  function packet(type, parts) {
    var length = 0, i;
    for (i = 0; i < parts.length; i++) length += parts[i].length;
    var head = [type], left = length;
    do {
      var digit = left % 128;
      left = Math.floor(left / 128);
      head.push(left > 0 ? digit | 128 : digit);
    } while (left > 0);
    var out = new Uint8Array(head.length + length), at = head.length;
    out.set(head, 0);
    for (i = 0; i < parts.length; i++) {
      out.set(parts[i], at);
      at += parts[i].length;
    }
    return out;
  }

  function makeRelay(url, topic, events) {
    var socket = null, state = 'idle', wanted = false;
    var buffer = new Uint8Array(0), heardAt = 0, tries = 0;
    var openedAt = 0, pingedAt = 0, tryAt = 0;     // when it was opened and last pinged, and when to try again

    function drop() {
      var old = socket;
      socket = null;
      if (old) {
        old.onopen = old.onmessage = old.onerror = old.onclose = null;
        try { old.close(); } catch (error) { /* already closed */ }
      }
      var was = state;
      state = 'idle';
      if (was === 'ready') events.onChange();
    }
    function again() {
      drop();
      if (!wanted) return;
      // 2 s, 4 s, 8 s ... up to half a minute, with a little scatter so both ends do not march in step
      var wait = Math.min(30000, 2000 * Math.pow(2, Math.min(tries, 4))) * (0.8 + Math.random() * 0.4);
      tries++;
      tryAt = Date.now() + wait;
    }
    function send(bytes) {
      if (!socket || socket.readyState !== 1) return false;
      try {
        socket.send(bytes);
        return true;
      } catch (error) {
        return false;
      }
    }
    function open() {
      if (!wanted || socket) return;
      state = 'connecting';
      openedAt = Date.now();
      tryAt = 0;
      buffer = new Uint8Array(0);
      var mine;
      try {
        mine = socket = new window.WebSocket(url, 'mqtt');
      } catch (error) {
        socket = null;
        return again();
      }
      mine.binaryType = 'arraybuffer';
      mine.onopen = function () {
        if (socket !== mine) return;
        // CONNECT: protocol "MQTT" level 4, a clean session, keep-alive, and a client name of our own
        send(packet(0x10, [text('MQTT'), new Uint8Array([4, 2, KEEP_ALIVE_S >> 8, KEEP_ALIVE_S & 255]), text('dewd' + randomHex(8))]));
      };
      mine.onmessage = function (event) {
        if (socket !== mine || !event.data || typeof event.data.byteLength !== 'number') return;     // binary frames only
        heardAt = Date.now();
        var more = new Uint8Array(event.data), joined = new Uint8Array(buffer.length + more.length);
        joined.set(buffer, 0);
        joined.set(more, buffer.length);
        buffer = joined;
        read();
      };
      mine.onerror = mine.onclose = function () { if (socket === mine) again(); };
    }
    /** Takes whole packets off the front of what has arrived; a packet can come in pieces. */
    function read() {
      while (socket && buffer.length >= 2) {
        var length = 0, factor = 1, at = 1, digit;
        do {
          if (at >= buffer.length) return;            // the length itself has not all arrived
          digit = buffer[at++];
          length += (digit & 127) * factor;
          factor *= 128;
        } while (digit & 128 && at <= 4);
        if (digit & 128 || length > 262144) return again();    // not MQTT, or far too big to be ours
        if (buffer.length < at + length) return;
        var type = buffer[0] >> 4, flags = buffer[0] & 15, body = buffer.slice(at, at + length);
        buffer = buffer.slice(at + length);
        handle(type, flags, body);
      }
    }
    function handle(type, flags, body) {
      if (type === 2) {                                 // CONNACK
        if (body.length < 2 || body[1] !== 0) return again();
        send(packet(0x82, [new Uint8Array([0, 1]), text(topic), new Uint8Array([0])]));     // SUBSCRIBE, at most once
      } else if (type === 9) {                          // SUBACK
        if (body.length < 3 || body[2] === 0x80) return again();
        state = 'ready';
        tries = 0;
        heardAt = pingedAt = Date.now();
        events.onChange();
        events.onReady();
      } else if (type === 3) {                          // PUBLISH
        if (body.length < 2) return;
        var nameLength = (body[0] << 8) | body[1], start = 2 + nameLength;
        if (flags & 6) start += 2;                      // a packet id, when not sent "at most once"
        if (start > body.length) return;
        if (decoder.decode(body.slice(2, 2 + nameLength)) === topic) events.onPayload(body.slice(start));
      }
      // PINGRESP and anything else only count as a sign of life (heardAt above)
    }

    return {
      url: url,
      open: function () {
        wanted = true;
        tries = 0;
        open();
      },
      close: function () {
        wanted = false;
        if (socket && socket.readyState === 1) send(new Uint8Array([0xE0, 0]));      // DISCONNECT
        drop();
      },
      /** Does what is due: a ping, giving up on a relay gone quiet, another try after a wait. */
      beat: function (now) {
        if (!wanted) return;
        if (state === 'ready') {
          if (now - heardAt > SILENCE_MS) return again();
          if (now - pingedAt >= PING_MS) {
            pingedAt = now;
            send(new Uint8Array([0xC0, 0]));              // PINGREQ
          }
        } else if (state === 'connecting') {
          if (now - openedAt > CONNECT_WAIT_MS) again();
        } else if (now >= tryAt) {
          open();
        }
      },
      ready: function () { return state === 'ready'; },
      publish: function (payload) {
        return state === 'ready' && send(packet(0x30, [text(topic), payload]));
      }
    };
  }

  // ------------------------------------------------------------------------------------------
  // The link: encrypt, send by every relay, keep the first copy, and know who is really there
  // ------------------------------------------------------------------------------------------

  var on = false, role = '', handlers = {}, token = 0;
  var key = null, topic = '', bound = null, me = '', count = 0;
  var relays = [], peers = {}, beatTimer = 0, helloTimer = 0, hereAt = 0, helloAt = 0, lastStatus = '';
  var incoming = Promise.resolve(), outgoing = Promise.resolve();
  var farewell = null;      // "this end is leaving", sealed ahead of time so it can go out in one breath
  var LAST = 9007199254740000;

  function status() {
    var ready = 0, others = 0, now = Date.now();
    relays.forEach(function (relay) { if (relay.ready()) ready++; });
    Object.keys(peers).forEach(function (id) {
      var peer = peers[id];
      if (peer.trusted && peer.role !== role && now - peer.at < FRESH_MS) others++;
    });
    return { on: on, relays: ready, peers: others };
  }
  function report() {
    var now = status(), line = JSON.stringify(now);
    if (line === lastStatus) return;
    lastStatus = line;
    if (handlers.onStatus) {
      try { handlers.onStatus(now); } catch (error) { /* a listener's own trouble */ }
    }
  }

  /** Whom this end has heard from lately. Saying so is how the other end knows this end is live. */
  function known() {
    var now = Date.now();
    return Object.keys(peers).filter(function (id) { return now - peers[id].at < FRESH_MS; })
      .sort(function (a, b) { return peers[b].at - peers[a].at; }).slice(0, 8);
  }

  /** A message, encrypted: one byte of version, twelve of nonce, then the sealed text. */
  function seal(message) {
    var iv = new Uint8Array(12);
    window.crypto.getRandomValues(iv);
    return subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: bound }, key, encoder.encode(JSON.stringify(message))).then(function (sealed) {
      var bytes = new Uint8Array(sealed), payload = new Uint8Array(13 + bytes.length);
      payload[0] = 1;
      payload.set(iv, 1);
      payload.set(bytes, 13);
      return payload;
    });
  }
  function post(type, body) {
    if (!on || !key) return false;
    var message = { v: 1, id: me, n: ++count, role: role, t: type, knows: known() };
    if (body) Object.keys(body).forEach(function (name) { if (!(name in message)) message[name] = body[name]; });
    var mine = token;
    // One after another, so that messages leave in the order they were made.
    outgoing = outgoing.then(function () {
      return mine === token ? seal(message) : null;
    }).then(function (payload) {
      if (payload && mine === token) relays.forEach(function (relay) { relay.publish(payload); });
    }).catch(function () { /* this one is lost; the next goes out as usual */ });
    return true;
  }
  /** "I am here, and these are the ends I can hear": said at once when a new end shows up. */
  function hello() {
    if (!helloAt) helloAt = Date.now() + 120;
    window.clearTimeout(helloTimer);
    helloTimer = window.setTimeout(beat, 125);
  }
  /**
   * Does whatever is due: pings, another try at a relay, "I am here". A timer of the page runs it
   * every second. A page in a background tab has its timers slowed to one a minute, so a page that
   * must stay reachable there (Dewd Desk) also runs it from a worker, which is not slowed.
   */
  function beat() {
    if (!on) return;
    var now = Date.now();
    relays.forEach(function (relay) { relay.beat(now); });
    if (!key) return;
    if (helloAt && now >= helloAt) {
      helloAt = 0;
      post('here');
    }
    if (now - hereAt >= HERE_MS) {
      hereAt = now;
      forget();
      post('here');
      report();
    }
  }

  function receive(payload) {
    if (!on || !key || payload.length < 30 || payload[0] !== 1) return;
    var mine = token, openKey = key, aad = bound;
    incoming = incoming.then(function () {
      return subtle.decrypt({ name: 'AES-GCM', iv: payload.slice(1, 13), additionalData: aad }, openKey, payload.slice(13));
    }).then(function (plain) {
      if (mine !== token) return;
      var message = JSON.parse(decoder.decode(plain));
      if (!message || message.v !== 1 || typeof message.id !== 'string' || message.id === me) return;
      if (typeof message.n !== 'number' || typeof message.t !== 'string') return;
      var peer = peers[message.id];
      if (!peer) {
        if (Object.keys(peers).length >= 24) forget();
        peer = peers[message.id] = { role: message.role === 'screen' ? 'screen' : 'remote', trusted: false, max: 0, recent: {}, at: 0 };
      }
      // The same message comes by every relay: the first copy counts.
      if (peer.recent[message.n] || message.n <= peer.max - 64) return;
      peer.recent[message.n] = true;
      if (message.n > peer.max) {
        peer.max = message.n;
        delete peer.recent[message.n - 64];
      }
      peer.at = Date.now();
      // An end counts as really there once it shows that it hears this end, as it is right now.
      // A recording of an earlier session, played back by someone, never does.
      var was = peer.trusted;
      if (Array.isArray(message.knows) && message.knows.indexOf(me) >= 0) peer.trusted = true;
      if (!was) hello();
      if (!peer.trusted) return;
      if (message.t === 'bye') {                      // it said it is leaving: no need to wait for its silence
        delete peers[message.id];
        report();
        return;
      }
      if (!was && handlers.onPeer) handlers.onPeer(peer.role);
      report();
      if (message.t !== 'here' && handlers.onMessage) handlers.onMessage(message, peer.role);
    }).catch(function () { /* not ours, damaged, or a listener's own trouble */ });
  }
  /** Lets go of ends that have been silent longest. */
  function forget() {
    var now = Date.now();
    Object.keys(peers).forEach(function (id) {
      if (now - peers[id].at > 5 * 60000 || (!peers[id].trusted && now - peers[id].at > FRESH_MS)) delete peers[id];
    });
    var ids = Object.keys(peers).sort(function (a, b) { return peers[a].at - peers[b].at; });
    while (ids.length >= 24) delete peers[ids.shift()];
  }

  function stop() {
    token++;
    on = false;
    window.clearInterval(beatTimer);
    window.clearTimeout(helloTimer);
    helloAt = 0;
    if (farewell) relays.forEach(function (relay) { relay.publish(farewell); });
    farewell = null;
    relays.forEach(function (relay) { relay.close(); });
    relays = [];
    peers = {};
    key = null;
    report();
  }

  /**
   * Opens the link. options: code, role ('remote' on the glasses, 'screen' on the computer),
   * onMessage(message, fromRole), onPeer(role) when the other end is first really there, and
   * onStatus({ on, relays, peers }). False when the code is not a code or the browser cannot do it.
   */
  function start(options) {
    stop();
    var code = cleanCode(options && options.code);
    if (!supported || !code) return false;
    on = true;
    role = options.role === 'screen' ? 'screen' : 'remote';
    handlers = options;
    me = randomHex(8);
    count = 0;
    lastStatus = '';
    hereAt = Date.now();
    beatTimer = window.setInterval(beat, 1000);
    var mine = token;
    derive(code).then(function (ready) {
      if (mine !== token) return;
      key = ready.key;
      topic = 'dewdly1/' + ready.room;
      bound = encoder.encode(topic);
      seal({ v: 1, id: me, n: LAST, role: role, t: 'bye', knows: [] }).then(function (payload) {
        if (mine === token) farewell = payload;
      }, function () { /* it leaves without a word, and is missed after a while */ });
      var events = {
        onChange: report,
        onReady: function () { if (mine === token) post('here'); },
        onPayload: function (payload) { if (mine === token) receive(payload); }
      };
      relays = RELAYS.map(function (url) { return makeRelay(url, topic, events); });
      relays.forEach(function (relay) { relay.open(); });
    }, function () {
      if (mine === token) stop();
    });
    report();
    return true;
  }

  D.link = {
    supported: supported,
    relays: RELAYS,
    newCode: newCode,
    cleanCode: cleanCode,
    showCode: showCode,
    start: start,
    stop: stop,
    /** Sends a message of a type with a few fields; false when the link is not up yet. */
    send: post,
    status: status,
    isOn: function () { return on; },
    /** This end's own name for this session: how a message is addressed to one end only. */
    id: function () { return me; },
    /** Whether the end of that name is still there: heard from lately, and it has not said goodbye. */
    has: function (id) {
      var peer = peers[id];
      return !!(peer && peer.trusted && Date.now() - peer.at < FRESH_MS);
    },
    /** See beat() above: for a page that has to keep going in a background tab. */
    beat: beat
  };
})();
