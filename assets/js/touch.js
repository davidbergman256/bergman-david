// The things on the desk that answer the visitor (home.js starts this once
// the picture is up):
//   monitor   brightens; the project names show beside it; click: /projects/
//   notebook  its pages turn; click: /blog/
//   lamp      click: off, and on again
//   speakers  their cones move; click: the song starts, and stops
//   violin    lifts off the desk
//   chips     their stacks split
// What is pointed at comes from the object map (objects.js) and the rules
// in pointing.js; the moving is clips drawn over the picture (clips.js,
// view.js). Each thing with a click also has a label in the page, a real
// link or button ([data-for] in index.html), shown while its thing is
// pointed at, so a keyboard reaches everything a mouse does.

import { loadObjects } from "./objects.js?v=37";
import { PASSES, CLIPS_URL, clipUrl } from "./light.js?v=37";
import { START, step } from "./pointing.js?v=37";
import { CLIPS, advance, frameOf } from "./clips.js?v=37";
import * as speakers from "./speakers.js?v=37";
import { loadSong, openPlayer } from "./song.js?v=37";

// How much brighter the monitor is while pointed at.
const MONITOR_LIT = 1.8;
// Where a click on a thing goes.
const GOES_TO = { monitor: "/projects/", notebook: "/blog/" };
// A label stays this long after the pointer leaves its thing, so the
// pointer can cross the gap between a thing and its label.
const LINGER = 300;

// view: the picture (view.js). calm: the visitor asked for no motion.
// settled: resolves when the picture has finished loading.
export async function touch(view, { calm, settled }) {
  let objectAt;
  try {
    objectAt = await loadObjects();
  } catch {
    return; // no map: the desk is a picture
  }
  const labels = new Map([...document.querySelectorAll("[data-for]")].map((el) => [el.dataset.for, el]));
  const lampLabel = labels.get("lamp"), speakersLabel = labels.get("speakers");
  const holder = document.querySelector("[data-player]");

  // ---- the lights: each eases to where it is wanted, the lamp over
  // 150 ms, the monitor over 200
  const gain = { lamp: 1, monitor: 1 }, want = { lamp: 1, monitor: 1 };
  const TIME = { lamp: 150, monitor: 200 };
  let easing = false, easedAt = 0;
  const ease = (now) => {
    const dt = Math.max(0, now - easedAt); // a frame can be stamped before the call that asked for it
    easedAt = now;
    let moving = false;
    for (const k in gain) {
      const by = calm ? 1 : 1 - Math.exp(-dt / (TIME[k] / 3));
      gain[k] += (want[k] - gain[k]) * by;
      if (Math.abs(want[k] - gain[k]) < 0.002) gain[k] = want[k];
      else moving = true;
    }
    view.light(gain);
    easing = moving;
    if (moving) requestAnimationFrame(ease);
  };
  const light = (k, to) => {
    if (want[k] === to) return;
    want[k] = to;
    if (easing) return;
    easing = true;
    easedAt = performance.now();
    requestAnimationFrame(ease);
  };

  // ---- the clips: where each is in its motion, and its pictures once read
  let pointed = null; // the thing pointed at
  let sound = speakers.START;
  const clips = new Map(); // name -> { clip, place, p, images, loading }
  let ticking = false, tickedAt = 0;
  const wanted = (c) => (c.object === "speakers" ? speakers.moving(sound) : pointed === c.object);
  const read = (name) => {
    const c = clips.get(name);
    if (!c || c.loading) return c?.loading;
    c.loading = Promise.all(
      PASSES.map(async (pass) => {
        const img = new Image();
        img.src = clipUrl(name, pass);
        await img.decode();
        return [pass, img];
      }),
    ).then(
      (pairs) => {
        c.images = Object.fromEntries(pairs);
        run();
      },
      () => {}, // a clip that can't be read doesn't move
    );
    return c.loading;
  };
  const tick = (now) => {
    const dt = Math.max(0, Math.min(100, now - tickedAt));
    tickedAt = now;
    const draw = [];
    let more = false;
    for (const [name, c] of clips) {
      const on = wanted(c.clip);
      if (on && !c.images) read(name);
      c.p = advance(c.clip, c.p, on && !!c.images, dt);
      if (c.p > 0 || (on && c.images)) more = true;
      const f = c.images && frameOf(c.clip, c.p, now);
      if (f) draw.push({ name, object: c.clip.object, images: c.images, ...c.place, ...f });
    }
    // crops overlap, and each shows its neighbours at rest: the thing
    // pointed at goes on last, so nothing is drawn over it
    draw.sort((a, b) => (a.object === pointed) - (b.object === pointed));
    view.clips(draw);
    ticking = more;
    if (more) requestAnimationFrame(tick);
  };
  function run() {
    if (ticking || !clips.size) return;
    ticking = true;
    tickedAt = performance.now();
    requestAnimationFrame(tick);
  }
  if (!calm) {
    fetch(CLIPS_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((index) => {
        for (const [name, clip] of Object.entries(CLIPS)) {
          const place = index?.clips?.[name];
          if (place && place.frames === clip.values.length) clips.set(name, { clip, place, p: 0, images: null, loading: null });
        }
        run();
        // once the picture is in, read the clips before they are asked for
        settled.then(async () => {
          for (const name of clips.keys()) await read(name);
        });
      })
      .catch(() => {});
  }

  // ---- the labels and the cursor
  const clickable = (name) => name in GOES_TO || name === "lamp" || (name === "speakers" && sound.song);
  const lingering = new Map(); // label -> timer
  const showLabel = (name, on) => {
    const el = labels.get(name);
    if (!el) return;
    clearTimeout(lingering.get(el));
    if (on) el.classList.add("on");
    else lingering.set(el, setTimeout(() => el.classList.remove("on"), LINGER));
  };
  const writeLabels = () => {
    lampLabel.textContent = want.lamp ? "lamp off" : "lamp on";
    const text = speakers.label(sound);
    speakersLabel.hidden = !text;
    if (text) speakersLabel.textContent = text;
  };
  const point = (name) => {
    document.documentElement.style.cursor = clickable(name) ? "pointer" : "";
    if (name === pointed) return;
    showLabel(pointed, false);
    // only one label at a time: the one left behind goes at once
    if (name) for (const [other, el] of labels) if (other !== name) (clearTimeout(lingering.get(el)), el.classList.remove("on"));
    showLabel(name, true);
    if ((pointed === "speakers") !== (name === "speakers")) sound = speakers.step(sound, name === "speakers" ? "enter" : "leave");
    pointed = name;
    light("monitor", name === "monitor" ? MONITOR_LIT : 1);
    run();
  };

  // ---- the song
  let closePlayer = null;
  const hear = (event) => {
    const before = sound;
    sound = speakers.step(sound, event);
    if (before.open && !sound.open) (closePlayer?.(), (closePlayer = null));
    writeLabels();
    run();
  };
  let song = null;
  loadSong().then((found) => {
    if (!found) return;
    song = found;
    hear("song");
  });
  const pressSpeakers = () => {
    const before = sound;
    hear("press");
    if (!before.open && sound.open) {
      closePlayer = openPlayer(holder, song.id, {
        sound: () => hear("sound"),
        silence: () => hear("silence"),
        ended: () => hear("ended"),
        broken: () => hear("broken"),
      });
    }
  };

  // ---- what a click does
  const act = (name) => {
    if (name in GOES_TO) location.assign(GOES_TO[name]);
    else if (name === "lamp") {
      light("lamp", want.lamp ? 0 : 1);
      writeLabels();
    } else if (name === "speakers") pressSpeakers();
  };

  // ---- the pointer, the finger and the keyboard
  let state = START;
  const send = (event) => {
    const next = step(state, event);
    state = next.state;
    point(state.hover);
    if (next.act) act(next.act);
  };
  // The thing under an event: its label counts as the thing itself; the
  // rest of the page's links and the player are not the desk.
  const under = (e) => {
    const label = e.target.closest?.("[data-for]");
    if (label) return label.dataset.for;
    if (e.target.closest?.("a, button, [data-player]")) return null;
    const p = view.at(e.clientX, e.clientY);
    return p && objectAt(p[0], p[1]);
  };
  let finger = false; // whether the last press was a finger's
  addEventListener("pointerdown", (e) => (finger = e.pointerType === "touch"), true);
  addEventListener("pointermove", (e) => e.pointerType === "touch" || send({ type: "move", object: under(e) }));
  document.addEventListener("pointerout", (e) => e.relatedTarget || e.pointerType === "touch" || send({ type: "leave" }));
  // on the scene itself, not the window: an iPhone makes a click of a tap
  // only for an element that listens for one
  document.querySelector("[data-scene]").addEventListener("click", (e) => {
    const label = e.target.closest("[data-for]");
    if (label) {
      // a label is a link or a button: links go where they say, buttons act
      if (label.tagName === "BUTTON") act(label.dataset.for);
      return;
    }
    if (e.target.closest("a, button, [data-player]")) return;
    send({ type: finger ? "tap" : "click", object: under(e) });
  });
  for (const [name, el] of labels) {
    // focus from the keyboard points at the thing; a mouse's press doesn't
    el.addEventListener("focusin", (e) => e.target.matches(":focus-visible") && send({ type: "focus", object: name }));
    el.addEventListener("focusout", (e) => el.contains(e.relatedTarget) || send({ type: "blur" }));
  }
  lampLabel.hidden = false; // hidden in the page until it can do something
  writeLabels();
}
