# Dewd Dewdly on Meta Ray-Ban Display

Your Dewd, living in your glasses. This folder is a Web App for the Meta Ray-Ban Display: a plain
static site (HTML, CSS, JavaScript, no build step, no server code) that the glasses load from a web
address.

The display adds light to what you see, so black is see-through. The app is drawn on black and the
Dewd looks as if it is standing in the room. It hops in when you open the app, says hello, wanders,
jumps, nips off to "another page", ducks below the edge of the display and peeks out, and curls up
in a corner from 22:00 to 07:00. Feed, Play and Bath use the phone app's own care rules.

You can hatch an egg and raise it here (see "Growing up"), or bring a Dewd you already have: pick
its look and it moves in just as it is.

With Live link the same Dewd also stands on your computer screen, for a stream or a call, and does
there what you do on the glasses (see "Live link").

With My computer the glasses show a window of your computer: Discord, a TikTok LIVE, a stream,
whatever is open there, which the glasses cannot open themselves (see "My computer").

It has not been run on real glasses yet. See "Check on the glasses" at the end.

## Controls

The glasses send the touchpad and the Neural Band to a page as arrow keys and Enter.

| On the glasses | Key | With your Dewd on screen | In a menu |
| --- | --- | --- | --- |
| Pinch or tap | Enter | Open the care menu | Choose |
| Swipe left or right | Left, Right | Call it over that way | Move |
| Swipe up | Up | A trick (an original does its signature move) | Move |
| Swipe down | Down | A pat | Move |
| Back | (history) | Leave the app | One step back |

A hiding or wandering Dewd comes back on any swipe. The care menu closes by itself after 20 seconds.

**More** holds: Growing up (for a Dewd hatched here), Change Dewd, Hatch an egg, Name, Size,
Chatter, Liveliness, Glow, Voice, Stay awake, Live link, About and privacy, Start over. Voice, Stay
awake and Live link are off until you turn them on. Change Dewd offers the nine elements as baby, teen or any of their 28
adult forms, the 28 two-element hybrids as baby or teen, and the 55 originals; a Dewd picked there
keeps that look. Before a Dewd that lives here makes room for another, the app asks, and keeping it
is the first choice.

## Growing up

Hatch an egg (one of the nine elements) and it grows up on the glasses by the phone app's own rules
(`DewdGrowth.kt`, `PetEngine.kt`):

| Age since hatching | Stage | What it wears |
| --- | --- | --- |
| the first 10 minutes | Egg | its element's egg |
| under 24 hours | Baby | the baby sheet |
| under 48 hours | Kid | the baby sheet, a little bigger; its personality shows |
| under 72 hours | Teen | the teen sheet |
| under 120 hours | Adult | its adult form |
| after that | Elder | the same adult form; it moves more calmly |

It ages whether the app is open or not, and tells you once about each new stage the next time it is
on the stage. Its personality comes from the care that counted while it grew (a meal, a bath or a
game it needed), keeps following that care as a kid and a teen, and is settled when it is grown up.
Its adult form comes from its teen days: enough meals and baths and a night's sleep give the care
form, otherwise the default one. A night it sleeps through (22:00 to 07:00) counts as a rest.

Two things from the phone are out of reach here because the glasses do not count steps and have no
Battle Tower: journeys (so no Snappy Snapper or Daydream Dot) and the all-round and battle adult
forms. A Dewd raised on the glasses becomes a Moody Munch, Bashful Bean, Cuddlebug, Rowdy Sprout or
Trouble Tot, in its care form or its default form.

The artwork for the next stage is fetched ahead of time. If it still cannot be fetched when the day
comes, the Dewd stays on the stage in what it wore before and changes the next time it can.

To try a stage without waiting, open the browser console on your computer and type `Dewdly.age(24)`:
that makes the Dewd 24 hours older.

## Live link: your Dewd on a stream

`live.html` is a second page of the same site, made for a computer: only the Dewd, as wide as the
window, on a background you can see through. It shows the Dewd from your glasses, and what you do on
the glasses happens there too. A swipe calls it over, makes it jump or pats it; the care menu makes
it come to the middle and wait; a meal, a game or a bath plays out with the moonberry, the ball or
the soap. In between it roams by itself, and it hatches and grows there at the same moment as on
the glasses.

**Link them once.**

1. On the glasses: More, Live link, Turn on. It shows an address and a twelve-character code.
2. On the computer: open that address (wherever the app is hosted, plus `live.html`) in a browser
   and type the code. The Dewd walks on, and the page shows three ready-made addresses with the code
   in them, each with a Copy button.

**Put it where people can see it.**

| Where | How |
| --- | --- |
| OBS, Streamlabs | Add a Browser source with the see-through address, 1920 x 1080 (or 1080 x 1920 for a tall stream) |
| TikTok LIVE Studio | Add source, Link, and paste the see-through address. If the Link source shows nothing, which some versions do, put the Dewd in OBS instead, start OBS's Virtual Camera and add that in LIVE Studio as a Camera |
| Discord, or any call | Open the plain address in a browser window of its own and share that window. Keep it on screen: a minimised window stops drawing, and a fully covered one can. Or send OBS's Virtual Camera as your camera |
| Anything with a chroma key | The green address |

More can go in the address, before the `#`: `?bg=` with `transparent`, `black`, `green`, `blue`,
`magenta` or six hex digits; `&zoom=0.6` for a smaller Dewd with more room to roam (0.3 to 3);
`&hud=1` for its name and mood when it walks on; `&dot=1` for a small light that shows whether the
glasses are linked; `&voice=1` to have the computer read the bubbles aloud. On the page itself the
arrow keys move the Dewd, F fills the screen and H opens the set-up panel.

**What goes where.** The glasses stay the one place your Dewd is kept, and the link goes one way:
the page on the computer shows the Dewd and cannot care for it. While Live link is on and the app is
open, the glasses send the Dewd (look, name, care, settings) and your swipes and care. Two web pages
cannot reach each other directly, so they meet at public relay servers on the internet: MQTT brokers
run by EMQX, Mosquitto and HiveMQ, reached over a secure WebSocket (the list is at the top of
`link.js`). Everything is encrypted on the way with a key made from the code, so a relay carries
only scrambled bytes, and each message goes over all three so that one of them having a bad day
does not matter. Anyone who has the code, or an address with the code in it, can see and move your
Dewd; New code on the glasses lets every linked screen go. The relays are free test servers that
promise nothing. For something you depend on, put a relay of your own in that list.

The page on the computer keeps the last Dewd it was sent. So the Dewd stays on your stream when the
glasses are off, and carries on by the same rules until they are back. On the glasses the link holds
three connections open while the app is on screen, which costs some battery: turn it off when you
are not using it.

## My computer: Discord, TikTok LIVE and the rest, in your glasses

The glasses do not come with Discord or TikTok LIVE, and a Web App cannot add them. Your computer
has both. So the computer shows them to the glasses: its page `desk.html` (Dewd Desk) shares one window, tab
or screen, and the glasses show it under More, My computer. Whatever you can see on the computer
you can read on the glasses: every Discord server and message you have open, the chat and gifts of
your TikTok LIVE, someone else's stream, a file.

**Set it up.**

1. Turn Live link on (above). That is how the two find each other.
2. On the computer open Dewd Desk: wherever the app is hosted, plus `desk.html`. Use Chrome or Edge.
   Type the link code if it asks (it knows the code already if the stream page was linked in the
   same browser). Dewd Desk and the stream page (Dewd Live) are two different pages, each with a
   link to the other; if only Dewd Live is open, My computer on the glasses says so.
3. Choose **Share a window**. The browser asks which window, tab or screen. For sound as well, pick
   a tab (or the whole screen) and tick its sound box; a single window usually has no sound to give.
4. On the glasses: More, My computer. The picture comes by itself, and comes back by itself
   whenever you open My computer again.

Keep the shared window open on the computer. It can be behind other windows, but a minimised
window stops changing.

**On the glasses.**

| Do | What happens |
| --- | --- |
| Swipe | Look around the window |
| Pinch | A little bar: **+** and **-** zoom, **Sound**, **Invert**, **Say** |
| Swipe up or down, with the bar open | Close the bar |
| Back | Leave; the computer stops sending |

The glasses show 600 x 600 dots, and a window is bigger than that. So you start with the whole
window, small, and zoom in to read: at 100% one dot of the computer's screen is one dot on the
glasses, as sharp as it gets. Invert turns a white page dark, which is far easier on a display
that adds light. Sound is off until you turn it on, and is only there if you ticked the sound box
when sharing. On the computer, Dewd Desk shows the window with the glasses' part marked: click
there to point the glasses somewhere, which is the quick way to park them on a chat.

| To | Share |
| --- | --- |
| Read Discord | The Discord window (or Discord in a browser tab) |
| Read your TikTok LIVE chat and gifts | The TikTok LIVE Studio window, or the tab with your LIVE |
| Watch a stream | Its tab, with the sound box ticked; set Picture to Smooth video |
| Anything else | Its window |

**Answering (Say).** Dewd Desk can post what you write on the glasses to one Discord channel. In
Discord: Edit Channel, Integrations, Webhooks, New Webhook, Copy Webhook URL, and paste that into
step 4 of Dewd Desk. From then on the bar on the glasses has **Say**: select the field, write with
the glasses' own composer (dictation or handwriting), Send. Say is also there when no picture is
(nothing shared, or it could not get through), since the words only need Live link.

Three things to know. The message appears under the webhook's name, not as your own account. It
only works in a server where you may manage webhooks, so not in direct messages and not in other
people's servers. And the webhook address is a password to that channel: it is kept in that browser
only, is never sent to the glasses, and the field hides it, so it does not end up on a stream.

There is no such thing for TikTok. TikTok publishes no way for another app to read or write a
LIVE's chat. The tools that do it are unofficial: they imitate TikTok's own app and get around its
checks, and this app does not do that. Reading is the picture above. Answering TikTok chat still
means the phone or the computer.

**What goes where.** The picture goes from the computer to the glasses the way a video call does
(WebRTC): encrypted, and directly between the two when the network lets them. Nothing is sent
before you share, and nothing unless My computer is open on the glasses. Only the part you are
looking at is sent. The Live link carries just the arranging (who is there, the two halves of the
call, your swipes, the words you Say), encrypted as always; no picture goes through the relays. To
find a way to each other, both ends ask two address servers (STUN servers run by Google and
Cloudflare) what their own internet address is, as every video call does; those servers see an
address, never the picture. Anyone with your link code could see what you share, so keep it to
yourself, and use New code on the glasses if it gets out.

It works best with the glasses and the computer on the same Wi-Fi. Away from home, with the glasses
on the phone's connection, it depends on the two networks: sometimes the picture gets through, and
when it cannot, the glasses say so. A relay for the picture (a TURN server, which you would have to
rent or run) fixes that: there is a line near the end of `desk.html` to put its address in, and
Dewd Desk passes it on to the glasses.

Dewd Desk can sit in a background tab. In Chrome and Edge the picture stays smooth there. Other
browsers send a slower picture from a background tab, and the page says so. While a picture shows,
the glasses keep their display on and decode video, which uses battery: Back when you are done.

Dewd Desk may be open twice (a tab left open yesterday, say). The glasses keep the pages apart:
they show the one that is sharing, stay with it, and what you Say is posted once. And when a
picture does not reach the glasses, Dewd Desk says so under "Look from your glasses": that the
picture found no way to them (the network between the two), or that they asked and then did not
take it.

**Going live from the glasses' camera** is not something this app can do: a Web App gets neither
the camera nor the microphone. Two ways that do work. Phone apps built on Meta's Wearables Device
Access Toolkit can take the camera and send it on to TikTok, Twitch and others; several exist, so
check that the one you pick supports the Display model. Or video-call a second account of your own
from the glasses (WhatsApp, Messenger or Instagram: the other side sees through the glasses'
camera), answer on the computer, and capture that call window in OBS or TikTok LIVE Studio, or
share it on Discord.

## Try it on your computer

```powershell
python -m http.server 8000 --directory glasses
```

Open <http://localhost:8000> in Chrome and make the page 600 x 600 (DevTools device toolbar). Arrow
keys and Enter work as on the glasses, and Esc stands in for Back. Meta's "Meta Ray-Ban Display
Simulator" Chrome extension shows the page over a real scene with the display's additive blending.

Opening `index.html` straight from the disk does not work; it has to be served.

To try Live link without the glasses, open <http://localhost:8000> in one window (it plays the
glasses) and <http://localhost:8000/live.html> in another.

To try My computer the same way, open <http://localhost:8000/desk.html> in a third, share a window
there, and choose More, My computer in the first.

## Put it on your glasses

Meta's requirements in December 2026: glasses software v125 or later, Meta AI app v272 or later. Web
Apps from outside developers are added by hand in Developer Mode; Meta has not opened a store yet.

**1. Put this folder online.** The glasses only load a public `https://` address. Upload the whole
`glasses` folder, including the hidden `.well-known` folder and the `.nojekyll` file, to any static
host: GitHub Pages, Cloudflare Pages, Netlify, Vercel. It is about 120 MB in 800 files, nearly all
artwork, and anything you put online this way is public. With GitHub Pages:

```powershell
cd glasses
git init -b main
git add -A
git commit -m "Dewd Dewdly for Meta Ray-Ban Display"
gh repo create dewd-glasses --public --source . --push
```

Then in the repository on github.com: Settings, Pages, "Deploy from a branch", `main`, `/ (root)`.
The address is `https://<your-name>.github.io/dewd-glasses/`.

Check it: that address should show the app in a browser, and
`https://<your-name>.github.io/dewd-glasses/.well-known/meta-wearables-manifest.json` should show a
few lines of JSON (that file gives the app its name and icon on the glasses).

**2. Turn on Developer Mode.** In the Meta AI app: Settings, App Info, tap the App version number
five times, Enable.

**3. Add the app.** In the Meta AI app: App Settings, Apps (called App connections in some versions),
Web Apps, Connect Web App, enter the address, Save. Dewd Dewdly appears at the bottom of the app grid
on the glasses, where you can pin it.

A link or QR code can do step 3 for someone else:
`fb-viewapp://web_app_deep_link?appName=Dewd%20Dewdly&appUrl=<the https address>`.

## The files

| File | What it is |
| --- | --- |
| `index.html`, `app.css` | The page, in the app's dusk colours on black |
| `engine.js` | The Dewd: saved state, care rules, growing up, mood, what it says. Ported from `PetRules.kt`, `PetEngine.kt`, `DewdGrowth.kt` and `DewdBubbles.kt` |
| `stage.js` | Drawing and movement. Ported from `RoamMotion.kt`, `RoamBrain.kt` and `RoamDirector.kt` |
| `app.js` | Screens, keys, focus, Back |
| `link.js` | Live link: the code, the encryption, the relays |
| `live.html`, `live.js`, `live.css` | The stream screen for a computer |
| `pc.js` | My computer, on the glasses: asks for the picture, shows it, sends your swipes |
| `desk.html`, `desk.js`, `desk.css` | Dewd Desk, on the computer: shares a window, cuts out the glasses' part, posts what you Say |
| `tick.js` | Keeps Dewd Desk reachable in a background tab, where a page's own timers are slowed |
| `404.html` | For a mistyped address: a capital letter (`Desk.html`) or a missing `.html` still opens the page |
| `sw.js` | Opens without a connection after the first visit; keeps artwork it has shown |
| `.well-known/meta-wearables-manifest.json`, `dewd-icon.svg` | Name and icon in the glasses' app grid |
| `catalog.js`, `art/` | Generated: the Dewd artwork and its index |
| `fonts/` | Nunito, cut down to the letters used, with its licence |

`catalog.js` and `art/` are made by `tools/build_glasses.py`, which copies the artwork out of
`app/src/main/assets` unchanged (the eggs included) and adds the picker previews. Run it again
whenever the artwork changes, then upload again:

```powershell
python tools\build_glasses.py
```

Everything is saved on the glasses in `localStorage` under `dewdly.glasses.v1`. The app makes no
requests except for its own files, until you turn something on: Live link talks to the relays, My
computer asks the two address servers and then talks to your computer, and Dewd Desk posts to
Discord when you Say something.

## Not there yet

- **No link to the phone app.** The Dewd here is picked by hand and its care is separate from the
  phone's. Linking them without a server means the Meta Wearables Device Access Toolkit in the
  Android app, which draws layouts of text, pictures and buttons from the phone rather than a free
  roaming pet. A useful first step would be a button in the phone app that opens the install link
  above.
- **Only what a web page on the glasses can know.** Steps and journeys, the calendar, the market,
  calls and music, the alarm, the Battle Tower, the trainer, breeding and the nest of other Dewds
  are not here. Most of them need the phone: its sensors, its notifications, or running while the
  app is closed, none of which a Web App has.
- **One Dewd at a time.** Hatching a new egg or picking another Dewd replaces the one that lives
  here (after asking).
- **My computer shows; it does not click.** You can look, zoom, listen and Say something to one
  Discord channel. You cannot scroll, click or type in the shared window from the glasses. Typing
  into whatever window is active (which would also answer TikTok chat and Discord messages as
  yourself) needs a small helper program on the computer; a web page is not allowed to do it.
- **No going live from the glasses' camera.** See the end of "My computer". Doing it inside Dewd
  Dewdly means adding Meta's Device Access Toolkit to the Android app.
- **No terms or consent pages.** Fine while it is only on your own glasses. Add them before sharing
  the address, as the phone app does.

## Check on the glasses

These could only be tested in desktop Chrome at 600 x 600:

- Readability in daylight, and which Glow setting suits dark Dewds.
- The app's icon in the grid. A plain placeholder there means the glasses did not accept
  `.well-known/dewd-icon.svg`.
- That Back closes the care menu and the screens one step at a time.
- Name: that selecting the field opens the glasses' text composer and the typed name arrives.
- Stay awake: whether the glasses honour a screen wake lock at all.
- Voice: how the glasses' speech sounds at the pitch set in `stage.js`.
- How smooth the hops are, and how long the first load takes over the phone's connection.
- Growing up over real days: whether the glasses keep the saved Dewd between sessions for that long
  (it is in `localStorage`), and that a new stage is told when you next open the app.
- Live link over the phone's connection. The relays answer on ports 8084, 8081 and 8884, which some
  networks block. The Live link screen says Connecting, Waiting for your computer, or Linked to your
  computer.
- My computer, first of all: whether the glasses' browser can receive a video call at all. Meta's
  pages do not say. If it cannot, My computer says "Showing your computer needs video calling,
  which this browser does not have", and nothing else is affected. If the picture never arrives on
  the same Wi-Fi, it says "The picture could not get through".
- My computer, then: how smooth the picture is, whether writing is readable at 100%, whether Sound
  plays, whether the display really stays on, and how long the battery lasts with it.
- Say: that selecting the field opens the glasses' text composer, and that Send posts to Discord.
  It was tested against a stand-in for Discord, not the real thing.
