// The speakers: when their cones move and what their label says.
//
// The state is { song, hover, open, playing }:
//   song     there is a song to play (song.json was read)
//   hover    the visitor is pointing at the speakers
//   open     the visitor has started the song: Spotify's player is showing
//   playing  the player says sound is coming out
// Events: "song" (there is one), "broken" (the player could not be loaded),
// "enter", "leave", "press" (a click on the speakers or their label),
// "sound" (the player started), "silence" (it was paused), "ended" (the
// song, or its preview, ran out).

export const START = { song: false, hover: false, open: false, playing: false };

export function step(s, event) {
  switch (event) {
    case "song":
      return { ...s, song: true };
    case "broken":
      return { ...s, song: false, open: false, playing: false };
    case "enter":
      return { ...s, hover: true };
    case "leave":
      return { ...s, hover: false };
    case "press":
      if (!s.song) return s;
      return s.open ? { ...s, open: false, playing: false } : { ...s, open: true };
    case "sound":
      return s.open ? { ...s, playing: true } : s;
    case "silence":
      return { ...s, playing: false };
    case "ended":
      return { ...s, open: false, playing: false };
  }
  return s;
}

// ---- the bass: where a woofer's cone is while the speakers move
//
// The song plays in Spotify's own player, which gives the page no sound to
// listen to, and Spotify's rules for developers forbid analysing its
// recordings. So the cones don't follow the song's own bass: they play a
// bar of kicks at the song's tempo, where a catalogue knows it (song.json's
// bpm), kept in time with the player's clock.

// The furthest the cone goes in and out, in meters: the outermost frames
// the woofers were rendered at (CONES in clips.js).
export const REACH = [-0.006, 0.012];

// A tempo to move at: `bpm` doubled or halved into 80…160, where a kick
// drum usually sits; 120 with nothing to go on.
export function tempo(bpm) {
  if (!(bpm > 0) || !Number.isFinite(bpm)) return 120;
  let t = bpm;
  while (t < 80) t *= 2;
  while (t >= 160) t /= 2;
  return t;
}

// One bar: when each kick lands, in beats, and how hard. Strong on one and
// three, lighter on two and four, and a ghost of a kick just before three.
const BAR = [[0, 1], [1, 0.72], [1.75, 0.4], [2, 1], [3, 0.78]];
// A kick: the cone is thrown out, then rings a few swings and is still.
const RING = 130, DECAY = RING * 0.625; // one swing, and how fast it dies, in ms
const THROW = 0.011 / 0.692; // so a full kick's first swing peaks 11 mm out
const kick = (ms) => (ms < 0 ? 0 : THROW * Math.exp(-ms / DECAY) * Math.sin((2 * Math.PI * ms) / RING));

// The cone's place, in meters out of rest, `ms` into the song at `bpm`.
export function bass(ms, bpm) {
  const beat = 60000 / tempo(bpm), bar = 4 * beat;
  const t = ((ms % bar) + bar) % bar;
  let x = 0;
  // this bar's kicks so far, and what still rings of the bar before
  for (const [at, gain] of BAR) x += gain * (kick(t - at * beat) + kick(t + bar - at * beat));
  // a slow swell under the kicks, as a held bass note gives
  x += 0.0009 * Math.sin((2 * Math.PI * t) / (2 * beat)) + 0.0004 * Math.sin((2 * Math.PI * t) / (beat / 1.5));
  return Math.min(REACH[1], Math.max(REACH[0], x));
}

// One word for where the speakers are.
export function name(s) {
  if (s.playing) return "playing";
  if (!s.song) return "unavailable";
  return s.hover ? "hovering" : "idle";
}

// The cones move while pointed at and while the song plays.
export const moving = (s) => s.hover || s.playing;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// What the label says on `date` (the visitor's own), or null for no label:
// with no song there is nothing to offer.
export function label(s, date = new Date()) {
  if (!s.song) return null;
  return s.open ? "music off" : `play my song of ${MONTHS[date.getMonth()]}`;
}

// Whether song.json's song may be played on the site at `host`. The file
// starts out as a hand-written sample, marked as one; that plays on a
// developer's own machine only, so the site never calls a made-up song
// David's.
export function usable(song, host) {
  if (!song || typeof song.id !== "string" || !/^[A-Za-z0-9]{22}$/.test(song.id)) return false;
  const local = host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost");
  return !song.sample || local;
}
