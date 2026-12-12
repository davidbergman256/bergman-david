// The song the speakers play: the track in song.json, which
// .github/workflows/song.yml keeps as David's most played of the last four
// weeks. It plays through Spotify's own player, shown small while it plays.
// Nothing is asked of Spotify until the visitor starts the song.

import { usable } from "./speakers.js?v=45";

const SONG_URL = "/assets/song.json";
const API = "https://open.spotify.com/embed/iframe-api/v1";

// The song ({ name, artist, id } and, where a catalogue knows the tempo,
// bpm), or null if there is none to play.
export async function loadSong() {
  try {
    const r = await fetch(SONG_URL, { cache: "no-cache" });
    if (!r.ok) return null;
    const song = await r.json();
    return usable(song, location.hostname) ? song : null;
  } catch {
    return null;
  }
}

// Spotify's script, asked for once. It calls back when it is ready.
let api = null;
const loadApi = () =>
  (api ??= new Promise((resolve, reject) => {
    window.onSpotifyIframeApiReady = resolve;
    const s = document.createElement("script");
    s.src = API;
    s.async = true;
    s.onerror = () => {
      api = null;
      reject(new Error("Spotify's player didn't load"));
    };
    document.head.append(s);
  }));

// Opens the player for track `id` inside `holder` and asks it to start. The
// browser may not let it start by itself; then the visitor presses play in
// the player, and the callbacks follow what the player does either way:
// on.sound() when sound starts, on.silence() when it is paused, on.ended()
// when the song (or its preview) runs out, on.broken() if the player can't
// be loaded. While it plays, on.position(ms) says how far into the song the
// player is, each time the player reports it. Returns the function that
// closes it.
export function openPlayer(holder, id, on) {
  let closed = false, controller = null, sounding = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    controller?.destroy();
    holder.replaceChildren();
    holder.hidden = true;
  };
  const fail = () => {
    if (closed) return;
    close();
    on.broken();
  };
  const timer = setTimeout(fail, 12000);
  holder.hidden = false;
  loadApi().then((spotify) => {
    if (closed) return;
    const slot = document.createElement("div");
    holder.append(slot);
    spotify.createController(slot, { uri: `spotify:track:${id}`, width: "100%", height: 80 }, (c) => {
      if (closed) return c.destroy();
      controller = c;
      c.addListener("ready", () => {
        clearTimeout(timer);
        c.play();
      });
      c.addListener("playback_update", ({ data }) => {
        if (closed) return;
        if (!data.isPaused) {
          if (data.isBuffering || !(data.position > 0)) return;
          sounding = true;
          on.position?.(data.position);
          on.sound();
        } else if (sounding) {
          // it was playing and now isn't. Stopped at the start or the end,
          // it ran out; anywhere else, the visitor paused it
          sounding = false;
          const over = data.position === 0 || data.duration - data.position < 1000;
          over ? on.ended() : on.silence();
        }
      });
    });
  }, fail);
  return close;
}
