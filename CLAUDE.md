# ManiBoard: notes for Claude

A family dashboard for a TV. It's plain HTML/CSS/JS with no build step, served by GitHub Pages from
`main` of the **public** repo `teckcm/ManiBoard` at https://teckcm.github.io/ManiBoard/. It runs
fullscreen in **Fully Kiosk Browser** on a **Mi Box 4K** (Android TV), driven only by the TV remote.
The display is a **24" monitor mounted in portrait** (Settings → Screen → Portrait ↻). It also has
a phone layout. The backend is the owner's own Google Apps Script (`apps-script/`).

Everything below was learned by testing on the real TV. Several items caused long debugging loops.
Read the whole file before changing input handling, focus, photo mode, music or releases.

## Files

| File | What it is |
|---|---|
| `index.html` | All markup: 6 windows (`.page[data-page]`), the bottom bar, the photo-mode overlays |
| `js/nav.js` | D-pad navigation: spatial focus movement, groups, OK/Back, echo-tap guard, keyboard hooks |
| `js/app.js` | Everything else: data loading, rendering, dialogs, on-screen keyboard, photos, music, weather, self-update |
| `css/style.css` | Styles. Sized in `rem`, where 1rem = 1/120 of screen width in landscape or 1/67.5 in portrait (set in JS) |
| `js/stations.js` | The Radio page's station list |
| `config.js` | Public defaults. **Never put the Apps Script URL or key here**: the repo is public |
| `apps-script/Code.gs` | Backend logic (Calendar, Tasks, Sheet with meals/groceries/music, Photos shared albums) |
| `apps-script/Settings.gs` | **Template only.** The real KEY and album links live in the owner's Apps Script project |

Useful URLs: `?demo=1` gives sample data and no backend. `?view=mobile` or `?view=tv` forces a layout.
`#api=<exec url>&key=<key>` is the one-time setup link.

## Release rules (do these every time)

1. **Bump the version tag** `?v=YYYY-MM-DDx` on *all* CSS/JS URLs in `index.html`, for example
   `2026-12-27a` → `2026-12-27b`. GitHub Pages sends `max-age=600`, and without a bump the TV mixes
   a new `index.html` with an old `app.js`.
2. **Scan the diff for secrets** before committing: an Apps Script `/exec` URL, a `photos.app.goo.gl` link,
   or a real `KEY`. `Settings.gs` must stay the template. Example:
   `git diff | grep -nE "script\.google\.com/macros/s/[A-Za-z0-9_-]{20,}|photos\.app\.goo\.gl/[A-Za-z0-9]+|KEY\s*[:=]\s*'[^C']"`
3. **Only commit and push when the owner says so.** They say "commit and push" explicitly.
   After pushing, poll the live site until it serves the new `?v=` tag (usually 30–60 s) and report that.
4. The page **updates itself**: every 5 min it fetches `index.html` with no cache, and if the `?v=`
   tag differs it reloads. It only reloads when idle: no open dialog, no key for 60 s, and no music
   playing. It resumes photo mode after the reload. Settings shows "ManiBoard version …". When the
   owner says "not updated on TV", ask them to read that line.
5. **Apps Script changes don't go live by pushing.** The owner pastes `Code.gs` into their project, then
   **Deploy → Manage deployments → ✏ → Version: New version → Deploy**. Never tell them to use
   "New deployment", because that changes the URL. Say clearly when a change needs this step. Keep
   the frontend working with an older backend: check whether a response field exists before using it.
   For example, `j.music` missing means the TV keeps its own list.

## Fully Kiosk / Android TV quirks (each one caused a real bug)

- **Echo tap.** One OK press arrives as a keydown **plus** a real tap at the focused element.
  `nav.js` swallows trusted pointer/click events for 700 ms after any Enter (`swallowEcho`).
  Anything new that reacts to clicks after OK must respect this.
- **The TV's own keyboard never opens after a remote OK press.** It only opens for a mouse click.
  Blur+refocus, delayed focus, focusing from another element and letting the echo tap through were
  all tried and all failed. So the TV uses **ManiBoard's own on-screen keyboard** (`openTvKeyboard`
  in app.js, reached through `Nav.on('type')`). It has letters, numbers, symbols and a number pad for
  `inputmode="numeric"` boxes. Add `data-noshift` to an input to stop the automatic capital letter
  (links). Phones keep their normal keyboard. Don't go back to coaxing the native keyboard.
- **While a text input itself is focused, the TV swallows the OK keydown.** The page never hears it.
  So on the TV a text input must **never** hold the highlight: its `.field` is made a focusable group
  (`groupTextFields()` for dialogs, `renderSettings()` for Settings), and OK on the field opens the
  on-screen keyboard. Inputs keep `inputmode="none"`.
- **The highlight must never land on `document.body`/the page.** `Nav.focus()` only accepts real
  focusables. An old bug saved "nothing highlighted" before auto photo mode, and afterwards every key
  did nothing.
- **Remote keys:** arrows, OK (13/23/66), Back (Escape/GoBack/4). Back closes layers through the
  history API (`pushLayer`). Media Play/Pause toggles music if a sound is loaded, otherwise it starts
  photo mode.
- TV Bro was dropped earlier: its mouse-cursor mode bypasses page D-pad handling.

## Navigation model (`js/nav.js`)

- Arrows move to the nearest `.focusable` in that direction, using the rectangles the viewer sees.
  This includes undoing the portrait rotation (`rectOf`).
- **Groups** (`[data-group][tabindex]`): Calendar, To-do, Next meals, Groceries, every Settings field
  and every dialog text field are highlighted as one block. **OK** goes inside, **Back** or moving past
  the edge comes back out. A group that is a single text box: OK opens the keyboard straight away.
  Groups only get `tabindex` on the TV; phones don't use them. This exists because the owner hated
  walking through every task to reach the top.
- **Window tabs:** just *highlighting* a tab opens that window (focusin), with no OK. The bar is
  `data-nav-row` (◀ ▶ stay in it) and the tabs are `data-nav-entry` (coming down from a window lands
  on the *current* tab). Because highlighting switches windows, **don't put other buttons in the
  bottom bar**: Refresh, Photo mode and Next photo sit beside the greeting on Home instead.
- Back from any window goes to Home.
- Owner's goal: **as few OK presses as possible.** Settings save immediately, with no Save button. A
  choice saves and steps back out of its group.

## Windows

- **Home:** clock, date, weather on the left. A compact right column with Calendar, To-do and
  Next meals. Icons beside the greeting: Refresh, Photo mode, Next photo.
- **Month**, **Meals** (planner + Groceries): from the shared Google Sheet.
- **Music:** tiles of YouTube links. OK plays inside the page with the YouTube IFrame API; the kiosk
  must never leave the page. See Music below.
- **Radio:** Favourites, Hindi, Hindi devotional and Sindhi stations. See Radio below.
- **Settings:** a full window, every field a group. The clock font is fixed (Poppins thin through
  `--clock-font`); there is no font picker any more.

## Photo mode

- Opens automatically after `autoPhotoMinutes` idle (default 5), from the Home icon, or with
  Play/Pause. Any key returns; ◀ ▶ change the photo.
- Photos: `photoFit` defaults to `'fit'` (whole photo, never cropped or stretched, blurred copy behind).
  `'fill'` is optional.
- Optional overlays (`settings.photoInfo` = events, todos, meals, calendar, weather), switched on in
  Settings → Show in photo mode:
  - Top-left column: Coming up, To-do (all open tasks), Next meals.
  - Top-right: the month **calendar square**. Today's big solid yellow date sits behind the grid. It
    always has two digits, and `fitBigDate()` sizes it so the widest date ("06") is 18 px from the
    sides. Today has a very thin circle in the grid.
  - Bottom row `.photo-bar`: **weather** (now + 5 days, one line) on the left, the **clock** on the
    right. They share one flex row so they can't overlap. `fitWeatherDays()` hides whole days if
    space runs out; never use fixed heights there, because that clipped the numbers on the TV.
  - **No backgrounds or boxes** on any overlay (the owner's choice): text and icons with a soft shadow,
    plus a gentle dark fade at the top and bottom. Top and bottom margins are equal (`--pm`).

## Music (YouTube)

- List source: the sheet's **Music** tab (A = name, optional; B = YouTube link; C = hidden ID). The
  backend creates the tab on first use. With an older backend, the TV keeps its own list in
  localStorage. Names missing from the sheet are looked up client-side through YouTube oEmbed (CORS allowed).
- The Music page is **never `display:none`**. It gets `visibility:hidden` + `.nav-off`, so the player
  keeps playing in other windows and in photo mode. The iframe has `pointer-events:none` and
  `tabindex=-1`, and a `window` blur guard pulls focus back if it ever enters the iframe (otherwise
  the remote goes dead).
- The owner wants a music player and would rather not see the video. YouTube's API rules forbid hiding or covering
  the player and require at least 200 x 200 px, so on 2026-12-27 they chose a small square video beside the title and
  buttons (`.music-video`). Keep it uncovered and never below 200 px. A player with no video needs non-YouTube audio links.
- Don't reload (self-update or the 4 am daily reload) while music is playing.
- YouTube Premium normally does **not** apply: it needs the browser signed in to the Premium account with
  YouTube cookies allowed, and Google usually blocks sign-in in kiosk WebViews (Fully's FAQ has a workaround: Fake
  User Agent = Edge, not tested on this TV). The page uses the normal youtube.com player, not youtube-nocookie. Errors 101/150 mean the owner disallows embedding: show a message, pick another.
- Settings → Play music in (`settings.musicIn`): `here` (default, embedded player), `app` or `app-stay`. The last two hand
  the link to the TV's YouTube app (`com.google.android.youtube.tv`) with `fully.startApplication`, so Premium applies.
  `app` also calls `fully.bringToForeground(10000)`. Needs Fully's JavaScript Interface; without it the sound plays here and a
  toast says why. `music.app` is true then, and the page can't see or control playback. **Not tested on the TV yet:** whether
  the YouTube app keeps playing in the background (2020 articles say it stopped) and whether Fully comes back by itself.
- If audio won't start on the TV, the owner should turn on Fully → Web Content Settings → Autoplay Videos.
- YouTube embeds don't work from `file://`. Test over `http://` (for example `python -m http.server`).

## Radio

- Stations are in `js/stations.js`; the owner wants only Hindi (including devotional) and Sindhi, and no ads where possible. Streams must be
  https and plain MP3/AAC (no `.m3u8`). Zeno-hosted and commercial stations can carry ads, so their notes say so.
- One `Audio` object plays everything. Keep reusing it: a new one would need a fresh key press to be allowed to start,
  which breaks reconnecting after a drop. Four tries, then "Not reachable".
- Music and Radio never play together: starting one stops the other. Both block the self-update and 4 am reloads.
- Favourites are station ids in localStorage (`mb.radioFavs`), per device. Never change a used id.
- The playing station's card and the header show the current song (`nowPlayingSource()` in app.js). Zeno has a live feed;
  AzuraCast, Centova and Triton have an address to ask; uber.radio and Airtime need a short second connection to the stream
  (`readIcyTitle`). Lyca, DesiZone and Mahakatha give a web page no title. All but the Zeno feed are only asked while the Radio page shows.
- TuneIn's own player is an iframe with no remote control, so its stations are played from their own streams.

## Backend (`apps-script/Code.gs`)

- `doGet` with `key` and `action`: `dashboard`, `events`, `event.add/update/delete`, `photos`,
  `task.add/toggle/delete`, `meals`, `meal.set`, `grocery.add/toggle/delete/clear`, `music`,
  `music.add`, `music.delete`.
- Sheet tabs: Meals, Groceries, Music. Changes from the TV show in the sheet immediately; phone
  edits reach the TV within about 3 minutes (dashboard refresh). Everything also refreshes hourly
  (`refreshAll`).
- Google Tasks can't be shared between accounts, so To-do is the owner's own list.

## Testing without the TV

There is no test suite. Changes were checked by driving **headless Chrome over the DevTools
protocol** (`--headless=new --remote-debugging-port=…`) with a small Node script:
- Send real keys with `Input.dispatchKeyEvent` (arrows, Enter, Escape) and read
  `document.activeElement`, the visible page and `aria-current` after each key.
- Take screenshots at `--window-size=1920,1080` (landscape), `1080,1920` (the owner's portrait
  monitor) and about `420,900` with `?view=mobile`. Also test Settings → Screen → Portrait ↻, which
  rotates `#stage`. Inside the rotated stage, measure with `offsetWidth/Height`, not
  `getBoundingClientRect`.
- Simulate Fully's echo tap: an Enter keydown followed by `Input.dispatchMouseEvent` at the element.
- For music, add `--autoplay-policy=no-user-gesture-required` and serve over http.
- Measure instead of eyeballing: overlaps, gaps, margins, whether text is clipped.

Headless Chrome is not the TV. Say what was verified in Chrome and what only the TV can confirm
(keyboard behaviour, autoplay, the Fully settings).

## Working with the owner

- Messages are short and informal, often with typos ("calender", "photo mode calender"). Read them
  generously, and state your interpretation in one line when it's ambiguous.
- They test on the real TV and report back. Reply in plain language: what changed, what was checked,
  what they need to do on the TV, and whether it's pushed. Times in IST.
- Things already looked into and declined or deferred: a Roku app (no Fully Kiosk on Roku); running
  Whisper or speech-to-text on the Mi Box (no microphone, too slow); a mic button (removed). For
  scheduled sleep and wake of the Mi Box the options were Fully PLUS scheduling, a smart plug, or
  Tasker + ADB; nothing has been set up.
