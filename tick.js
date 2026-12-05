/*
 * Dewd Dewdly - a steady tick for Dewd Desk (desk.js).
 *
 * A page in a background tab has its own timers slowed to one a minute after a few minutes. Dewd
 * Desk mostly sits in a background tab, behind the window it is sharing, and still has to stay
 * reachable. A worker's timers are not slowed, so this one ticks once a second.
 */
setInterval(function () { postMessage(0); }, 1000);
