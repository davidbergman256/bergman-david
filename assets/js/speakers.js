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
