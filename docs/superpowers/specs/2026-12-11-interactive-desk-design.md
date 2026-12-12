# The desk you can touch

## Why

The homepage is a pre-rendered, path-traced desk that converges while a counter
climbs. It is static, and David finds it dead: nothing responds, and the only
words on it were a line he now hates. He wants every object on the desk to do
something, with the projects and the blog reachable through the desk itself.

This doc covers the interactive desk. The projects page ("the real thing, not
a paragraph") is a separate design that follows this one.

## Goals

- Each object on the desk responds to the pointer, as listed under
  "What each object does".
- The monitor leads to the projects, the notebook leads to the blog.
- The picture stays path traced and stays cheap: the visitor's GPU draws a
  few textured quads, nothing more.
- The counter stays honest: it never shows more samples than the picture has.
- Works on phones (no hover) and with a keyboard.

Non-goals (this round): a person at the desk (dropped by David); the monitor's
picture changing over time; the panel and transition when the monitor is
clicked (David: later, once we know the most rewarding transition); anything
happening when the violin, chips or laptop are clicked.

Anti-goals: anything that reads as pseudo-philosophy or role-play (no slogans,
no invented "thoughts"); noise drawn on top to fake convergence; a hidden
audio player that plays music the visitor did not ask for.

## Approaches

1. **Layers rendered in advance, combined on the page.** Chosen. Light adds
   up, so the scene is rendered once per light source and the page sums the
   renders; moving objects are short pre-rendered clips of a small crop.
   Keeps the path-traced look, real shadows and the counter. Costs about three
   times the render time and download.
2. **Draw the 3D scene live in the browser (ordinary rasterising).** Any
   interaction is possible, but the look drops to game-engine lighting, the
   1 MB three.js bundle and GPU load come back, and the counter means nothing.
3. **Pre-render every combination of states as whole frames.** Lamp × monitor
   × each object's motion multiplies into hundreds of full frames. Not viable.

David went through approach 1 point by point and corrected the behaviours; the
corrections are folded in below.

## How the picture is built

**Light passes.** Three renders of the same scene and camera, each with only
one group of light sources on:

| Pass | What is lit |
|---|---|
| `lamp` | the lamp's spot light and its glowing bulb |
| `monitor` | the monitor's screen |
| `rest` | the laptop's screen, the power strip's switch light, and the faint surrounding light (`scene.environment`) |

The fog is in every pass: it scatters whichever light is on. So with the lamp
off the haze under the lamp goes too, and the desk is near black with only the
screens glowing. That is the faithful result; David sees it in stage 1.

Each pass is saved at every checkpoint (1, 2, 4 … 4096 samples; since round
four only the first and the last: see below), in linear
light, before tone mapping. The page computes
`lamp × L + monitor × M + rest`, then applies the same tone mapping the
renders use today (AgX, exposure 1.0) in its shader. With L = M = 1 the result
must match today's single render. L goes to 0 when the lamp is off; M rises
when the monitor is hovered. The existing combined frames go away.

The linear values need an encoding that survives 8-bit images, since the
scene is mostly near black and the screens are brighter than white. That
encoding is the builder's call (a cube root over a fixed range is the starting
point); it is proven in stage 1 before anything else is built on it.

**Clips.** For each moving object, a sequence of small crops, rendered with
that object at each step of its motion, again as three light passes so a clip
is right whether the lamp is on or off. Clips are rendered once, at one fixed
sample count, not per checkpoint. The page draws the current clip frame over
its crop, feathered at the edges. While the main picture is still noisy, a
hovered object will look cleaner than its surroundings. My call: accept that.
It never shows fewer samples than the counter claims, and waiting for the
picture to settle before anything responds would be worse.

**Object map.** One more render, like the depth map: each interactive object
in a flat colour, saved without loss. The page reads it to know what the
pointer is over. Hit areas are grown by a few pixels because the objects are
small. The pointer position is corrected for the parallax shift before the
lookup.

**Parallax** stays as it is and applies to the combined picture.

## What each object does

Labels are plain small text in the site's type, beside the object.

| Object | Hover | Click |
|---|---|---|
| Monitor | Screen brightens (and so does the desk around it). The project names appear as text beside it: no panel, no box. Each name links to that project. | Goes to `/projects/`. |
| Notebook | Lies open with handwriting in it. Pages flip, one after another, for as long as it is hovered. Label: "blog". | Goes to `/blog/`. |
| Lamp | Label: "lamp off" (or "lamp on" when it is off). | Turns the lamp off or on, with a short fade. |
| Speakers (both, one target) | The cones start moving. Label: "play my song of December" (the current month). While music plays the label is "music off". | Starts the song; a second click stops it. The cones keep moving while it plays. |
| Violin | Lifts a little off the desk and hangs there. | Nothing. |
| Chips | The stack splits: the lowest chips stay on the desk, the ones above rise, each a little higher than the last. | Nothing. |

Moving the pointer from the monitor onto the project names must not make them
disappear: the names are part of the monitor's hover area. The names are kept
in one small list the homepage reads; it duplicates the projects page for now
(my call: that page is redesigned next).

The notebook is open at rest (David); hovering only adds the flipping.

**Phones and touch.** The first tap on an object does what hover does; a
second tap on the same object does what click does; a tap elsewhere clears it.
A project name is an ordinary link: once the names are showing, one tap on a
name goes to that project.

**Framing.** Every object stays in frame on every screen. On a narrow upright
screen the picture is enlarged and centred on the desk so the desk spans the
full width, cropping the black to either side (today the whole 3:2 frame is
shrunk to fit, which would leave the chips about 12 px wide). My call.

**Keyboard and screen readers.** Each object with a click action is also a
real link or button in the page, focusable in order; focus shows the same
state as hover.

**Knowing it's interactive.** The cursor becomes a pointer over an object and
its label fades in. Nothing else.

**Reduced motion.** No floating, flipping or cone movement, and the lamp
switches without a fade. Labels and clicks still work.

## The song

- A scheduled GitHub Action runs daily, asks Spotify for David's most played
  track of the last four weeks (`time_range=short_term`), and commits its
  name, artist and Spotify ID to a small JSON file in the site. "Song of
  December" therefore means: most played in the four weeks up to today. The
  label always names the visitor's current month, even in the first days of a
  month when most of those four weeks belong to the last one. My call.
- The song plays through Spotify's own embed. Visitors not logged in to
  Spotify hear a 30-second preview (David: fine). When it ends, the speakers
  stop.
- The embed is shown, small, while the song plays. My call, for two reasons:
  Spotify's terms expect its player and attribution to be visible, and a
  hidden cross-site player may be refused playback by the browser.
- The embed is loaded only on the click that starts the song: nothing is
  requested from Spotify before that.
- If the JSON file is missing or the embed fails to load, the speakers have no
  label and no click action.
- Until David's secrets exist, the JSON file is a hand-written sample so the
  rest can be built and tested.

Needed from David, once: create a Spotify developer app, run a small local
script that signs him in and prints a refresh token, and store the client ID,
secret and token as repository secrets. He enters those himself.

Risk, checked early: whether a click on the desk counts as permission for the
embedded player to start. If not, the click reveals the embed and the visitor
presses play there.

## Scene changes

- **Notebook** where the violin lies now (front left, in the lamp's light):
  open, about A5, handwriting on both pages. The larger words are the real
  titles of the published blog posts (one today); the rest is its opening
  lines and handwriting-like lines. The writing is baked into the render, so
  a new post shows in the notebook only after a re-render. Written with
  Bradley Hand, which ships with macOS, where the render runs; only its
  pixels end up in the picture, so nothing is downloaded or shipped.
- **Violin** moves. The desk is nearly full, so the builder tries three
  placements in the model view and David picks from snapshots.
- **Camera** about 1.5× closer and re-centred, so the objects are big enough
  to hover. The chips are roughly 35 px wide on a laptop today.
- **Speakers** get a cone that can move (for their clip).
- The line "there is no last nine." is removed. My call: it is the same kind
  of sentence as the one David threw out. The counter stays.
- The nav words "made" and "wrote" become "projects" and "blog". My call:
  David calls them that, and plain words fit what he asked for.

## Cost

- **Render:** three passes to 4096 samples, about half an hour each on
  David's Mac going by the last render, plus the clips (small crops, cheap).
  No rented GPU needed.
- **Download:** about three times today's (roughly 1.5–2 MB of frames,
  streamed in order as now). Clips load on first hover or when idle.
- **Visitor's GPU:** one shader summing three textures and a few small quads.

## Build order

Each stage ends with something David can look at on localhost. Nothing waits
on David mid-stage: the violin sits in a provisional spot until he picks, and
the song runs on the sample file until his secrets exist.

1. **Proof.** Light passes at 256 samples on the current scene, the object
   map, lamp click and monitor brightening. Settles the encoding and the tone
   mapping match.
2. **Scene.** Notebook, violin placement (David picks), closer camera,
   speaker cones. Checked in the model view, then a quick render.
3. **Clips.** Violin, chips, notebook pages, speaker cones.
4. **Labels, touch, keyboard, reduced motion.**
5. **The song.** The scheduled job, the embed, the speakers' states.
6. **Full render** of everything, tests, README.

## Left to the builder

The linear encoding and image format; how much the monitor brightens; frame
counts and timing of each clip; how far things lift; label positions; how many
pixels hit areas grow; whether clips load on hover or when idle; how the
passes are read out of the path tracer before tone mapping.

## Testing

Unit tests (the existing `node --test` suite) for: the encode/decode round
trip; that the three passes at full strength reproduce a reference render of
the whole scene within a small tolerance; the object lookup including the
parallax correction; the tap/hover/click state machine; the speakers' states
(idle, hovering, playing, ended, unavailable); the month in the label.
Each stage is also checked in the browser at desktop and phone size.

## As built

The calls made while building, where the design left them open or the build
found a reason to differ:

- **Clips** are rendered at 2048 samples, half the picture's last checkpoint.
  At the first try (48, then 1024) the dim surfaces lit only by bounced
  light were visibly grainier inside a clip's crop than around it. The
  violin lifts 3 cm in 8 frames. (The other motions were redone: see Round
  two.)
- **The pen** moved off the notebook's right page to the desk in front of
  it: the turning page went through it.
- **The monitor's label** is the word "projects" (to `/projects/`) above the
  four names, so every click the desk offers is also a link or button a
  keyboard can reach, and each label says what its click does.
- **The cursor** becomes a pointer only over things with a click (monitor,
  notebook, lamp, speakers). The violin and chips answer by moving; a
  pointer there would promise a click that does nothing.
- **Clear coat** is left out of every material in the render: Chrome's
  Metal backend on this Mac draws those materials black. Without it the
  picture is within 1% of the earlier frames.
- **The song's label** shows while the speakers are pointed at, like the
  other labels, also while music plays; Spotify's player, shown while the
  song is open, has its own pause.
- **The sample song** in `assets/song.json` plays on localhost only. On the
  live site, until the workflow has written a real one, the speakers move
  when pointed at and offer nothing to click.
- **On an upright screen** the speakers' label sits above the left speaker
  on two lines, and the project names sit higher, clear of the laptop.
- **The lamp's haze is smoothed.** Traced like everything else, the beam
  under the lamp was a spray of bright dots even at 4096 samples: the haze
  is thin, a ray seldom scatters in it, and near the bulb each scatter is
  very bright. So the lamp's pass is traced without the haze, and the haze
  is added from a map: the difference between that pass with and without
  the haze, traced at a quarter of the size with 65536 samples, then
  blurred over about 12 of the picture's pixels (`tools/render-desk/haze.js`,
  `hazemap.js`). It is the one part of the picture that is filtered and not
  only traced. The monitor's pass and the rest keep the haze in the scene
  as designed; their light is spread out and leaves no dots.

## Round two

What David asked for after living with the first version (11 December), and
how each was done. Where this differs from the sections above, this is how
it is now.

- **Speakers.** New models: an oak cabinet, a black baffle, a pale paper
  cone in a rubber surround, a small horn tweeter. The woofer is rendered at
  six places of its cone, from 6 mm in to 12 mm out, and the page draws the
  place the bass has it at, mixing the two nearest (`coneFrame` in
  `clips.js`). The bass is not the song's own: the player is Spotify's
  frame, a page can't hear it, and Spotify's terms for developers forbid
  analysing its recordings. The cones play a bar of kicks (`bass` in
  `speakers.js`: strong on one and three, lighter on two and four, a ghost
  before three, each kick ringing down), kept in time with the player's
  clock, at the song's tempo when Deezer's catalogue has one for the
  recording and at 120 otherwise. Only the woofer is in the crop, cut
  round, so the things beside a speaker can move while the song plays.
- **The speakers' label** sits beside whichever speaker the pointer is on.
- **The laptop** is a thing like the monitor: its screen brightens (its
  light is the "rest" pass, which the page can now turn up like the other
  two), the project names show where they already were, above and left of
  it, and a click goes to `/projects/`. The power strip's switch is in the
  same pass and brightens with it.
- **The bow** rises with the violin, tip first, in the same clip.
- **The keyboard** is a new model: an aluminium case with a bevelled rim
  and sculpted caps, pushed back toward the monitor.
- **The chips.** The loose ones sit beside the stacks. On hover every chip
  takes part: the lower 45% of each stack stays, the chips above open from
  the top down, tilting more the higher they are (as in David's reference
  picture), and the loose chips lift and tilt too. Twelve frames, shown one
  at a time: mixing two would show each chip twice.
- **The notebook** rises about a centimetre and seven pages leave the right
  side one after another, coming to rest fanned between the two sides. It
  stays open while pointed at and closes when left. Eighteen frames, shown
  one at a time.
- **One thing at a time.** The crops of neighbouring things overlap, and
  each crop shows its neighbours at rest. So a thing waits until the things
  its crop touches are back down, and those come down two and a half times
  as fast as they would alone. The woofers are the exception: their round
  crops hold nothing else, and they go over everything.

## Round three (11 December, later)

Two things David found on the live site.

- **The bow was lying through the keyboard**: round two moved the keyboard
  back and left the bow where it was. It now lies in the gap between the
  keyboard and the monitor's foot, parallel to the keyboard, its far half
  resting over the laptop's charging cable.
- **On a phone, swiping did next to nothing**, and a swipe is the first
  thing a hand does there. A swipe now turns the desk four times as far as
  the cursor does (`SWIPE` in `parallax.js`), the near edge going with the
  finger, and keeps up with it closely; it eases back when the finger
  lifts. When the first swipe ends, "tap the things on the desk" shows
  under the desk for six seconds, once per visit, and not at all if a thing
  has already been tapped.

A turn that large broke the old way of shifting the picture (a per-pixel
guess at where each pixel came from, which doubled the edges of whatever
slid over something else). Considered:

1. Keep it and turn less. Rejected: David asked for a turn that shows.
2. March through the depths per pixel for the nearest thing that lands
   there. Right, but dozens of texture reads per pixel on a phone.
3. **Chosen:** draw the picture as a sheet of 480 × 320 squares, each corner
   pushed sideways by its depth in the vertex shader, with the depth buffer
   deciding what is in front. What a near thing uncovers is filled by the
   stretched square at its edge. Each corner takes the nearest depth around
   it, so a thing's own edge moves with it and the stretched square holds
   only what is behind.

What follows from it:

- The depth map is saved lossless, with hard edges, and black where there
  is nothing (it used to hold the camera's focus depth there, which now
  would hide the laptop as it slid behind "nothing").
- In a clip of something lifted, the thing is drawn at one depth, its own:
  the chips float in front of the monitor's foot, and shifted by the map
  there they tore. First the whole crop moved at that depth, which bent the
  monitor's stand wherever it showed inside a crop. Now only the thing
  does: the page compares each frame of a clip with the picture at rest,
  at a quarter of the size, and where they differ is the thing (and its
  shadow). The rest of the crop follows the map.
- The power strip's red switch squashed and stretched as the desk turned:
  its glow is one patch in the picture but several depths in the map (the
  switch, the strip, nothing, the desk's leg in front). The depth map now
  writes everything within 5 cm of it at one depth, the nearest there.
- The floor stays out of the depth map. In it, the black under the desk
  slid a long way and dragged the lamp's beam along.
- On a hard swipe the lamp's beam came apart (David, on his phone, after
  the merge): stretched into a slab one way, pinched thin the other. The
  beam is haze, so the depth map had nothing where it crosses the dark, and
  nothing stays put while the shade and the desk turn. The map now fills
  that dark (the part of the light's cone that connects to the lamp's
  opening) with a depth that runs smoothly between the things at its
  edges. Tried first: the beam as a flat surface at its own depth, which
  kept its shape but also filled the dark under the monitor and made the
  monitor's edges jagged where the nearer beam met them.
- The desk sat high on the page (David: "most of the things is happening
  on the top 3/5"). The picture was centered, but the lit desk's middle is
  37% of the way down it. The picture is now lowered by `--drop` of its
  height (`site.css`): 12% on a wide screen, which puts the desk's middle
  at 49% of the page; 8% on an upright tablet; 4% (16 px) on a phone, where
  David wanted only a very small move, the hint under the desk already
  balancing it. Left and right are as they were.

## Round four: the night of 12 December

David, going to bed: "Make this better. Make it much faster. The rendering,
it's interesting, but we have the full render. Just display the full render,
or make the loading faster. Make stuff more detailed, nicer."

### Loading

Measured first (headless Chrome, throttled): the page fetched 39 frames
(3.3 MB) one after another and played them at 30 samples a second, so the
finished picture took 137 seconds to appear however fast the connection,
and the clips (3.6 MB) only started after the last frame: 40 seconds on a
slow phone before anything on the desk could move.

- The picture now comes in over one second. Only two frames are fetched:
  the render's first sample and the finished one. The page mixes them in
  linear light, less and less of the first. A mix with share a of the first
  frame holds 1 / (a² + (1 − a)² / 4096) samples, and that is what the
  counter shows on the way to 99.84%, so it still never claims more than
  the picture has.
- The finished frames, the depth map and every script are asked for in the
  page's head, at once, instead of each script asking for the next. The
  first sample is asked for at low priority and not at all on a slow or
  metered connection or with reduced motion; if the finished picture gets
  there first, it is shown as it is.
- The clips start as soon as the finished picture is in, the small ones
  first. On a slow connection each is fetched when its thing is first
  pointed at.
- Considered and dropped: keeping a few middle checkpoints for a longer,
  truer reveal (more bytes for a second nobody waits for), and skipping
  the reveal altogether (David called it interesting; one second of it
  costs 170 KB that arrive after the finished picture).

### Detail

Looked at closely, the picture's weakest point was not a model but its
size: 1920 pixels across, shown on a laptop's sharp screen at 2700. The
monitor's text and the keys were soft before any of the modelling was.

- The picture and the clips are traced at 2880 × 1920 and kept at three
  sizes: 2880, 1920 and 1440 wide. The smaller two are the traced picture
  averaged down in linear light, so they hold 2¼ and 4 times the samples
  a pixel. A phone takes the smallest (about half the bytes it fetched
  before), an ordinary screen the middle one, a sharp or large screen the
  largest (8 MB with its clips against 3 MB, so never on a connection
  the browser calls 2g or 3g). The canvas follows, up to 2880 wide; on a GPU that then takes
  more than 40 ms a frame while the desk turns it goes back to 1920.
- Fireflies are taken out when a render is saved: a pixel more than four
  times as bright as its brightest neighbour becomes the mean of its
  neighbours. The screens are left alone (a full stop in the terminal is
  such a pixel).
- Clips are traced at 1024 samples at the largest size, which is the
  2048 of before at the old size, and rather more at the phone's.
- The keyboard's caps have legends, heavy ones: from the camera a key is
  a dozen pixels wide. The speakers' drivers have their screws. The
  wood's grain is drawn at twice the size.
- Not done, and why: new things on the desk (what is there is David's;
  nothing invented), depth of field (it would fight the parallax at
  every edge), a longer or cleverer reveal.

### Renting

Of seven machines asked for that night, two never finished booting, one
could not reach Google to fetch Chrome, and one in California accepted
connections but took minutes to receive 17 MB, twice. `linux-setup.sh`
now gives up on the Chrome download after 20 seconds instead of five
minutes. Machines in Ontario, Quebec and Norway worked at once. The
whole night's renting, failures included, cost $1.01.

### What was measured

Before the night: the finished picture 137 seconds after the page opened,
on any connection; 7.1 MB in 73 requests. After, on the live site's first
stage (one size): first picture 0.5 s and finished 1.4 s on a desktop,
0.7 s and 1.8 s on a phone at 4G speed. After the three sizes, served
from this machine: a phone fetches 2.1 MB in all (4.2 MB before), an
ordinary desktop screen the same, a sharp one 8.6 MB, of which 7.8 MB is
clips that arrive after the picture is finished.

Not checked: a real phone, a browser without WebGL, a GPU slow enough to
make the canvas fall back to 1920.
