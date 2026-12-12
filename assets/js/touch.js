// The things on the desk that answer the visitor (home.js starts this once
// the picture is up):
//   monitor   brightens; the project names show beside it; click: /projects/
//   laptop    the same, with its own screen: brightens, the names, /projects/
//   notebook  rises, its pages fanning open; click: /blog/
//   lamp      click: off, and on again
//   speakers  their cones move; click: the song starts, and stops
//   violin    lifts off the desk, and its bow with it
//   chips     float up, their stacks opening
// What is pointed at comes from the object map (objects.js) and the rules
// in pointing.js; the moving is clips drawn over the picture (clips.js,
// view.js). Each thing with a click also has a label in the page, a real
// link or button ([data-for] in index.html), shown while its thing is
// pointed at, so a keyboard reaches everything a mouse does.

import { loadObjects } from "./objects.js?v=45";
import { PASSES, CLIPS_URL, clipUrl } from "./light.js?v=45";
import { START, step } from "./pointing.js?v=45";
import { CLIPS, FRAME, advance, frameOf, waits } from "./clips.js?v=45";
import * as speakers from "./speakers.js?v=45";
import { loadSong, openPlayer } from "./song.js?v=45";

// How much brighter a screen is while pointed at.
const SCREEN_LIT = 1.8;
// Which light is each screen's (light.js): the laptop's is the "rest" pass.
const LIGHT_OF = { monitor: "monitor", laptop: "rest" };
// Where a click on a thing goes.
const GOES_TO = { monitor: "/projects/", laptop: "/projects/", notebook: "/blog/" };
// A thing whose label is another thing's: the laptop shows the monitor's
// project names, which sit between the two.
const LABEL_OF = { laptop: "monitor" };
const labelOf = (name) => LABEL_OF[name] ?? name;
// The speakers' label goes beside the one pointed at. Left of this share of
// the picture's width is the left speaker; each place is the label's left
// and top, in percent of the picture (the left one as in index.html).
const SPEAKERS_SPLIT = 0.41;
const SPEAKER_LABEL = { left: ["21.4%", "38%"], right: ["50.8%", "18.5%"] };
// A label stays this long after the pointer leaves its thing, so the
// pointer can cross the gap between a thing and its label.
const LINGER = 300;

// view: the picture (view.js). calm: the visitor asked for no motion.
// size: which size of the clips to fetch (light.js). lazy: fetch each clip
// only when it is first asked for. settled: resolves when the picture has
// finished loading.
// A finger has swiped once it has moved this far (px); the hint that
// follows the first swipe stays this long (ms).
const SWIPE_MIN = 30, HINT_STAYS = 6000;

export async function touch(view, { calm, size, lazy, settled }) {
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
  // 150 ms, the screens over 200
  const gain = { lamp: 1, monitor: 1, rest: 1 }, want = { lamp: 1, monitor: 1, rest: 1 };
  const TIME = { lamp: 150, monitor: 200, rest: 200 };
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
  let song = null;
  const clips = new Map(); // name -> { clip, place, p, images, loading }
  let ticking = false, tickedAt = 0;
  const wanted = (c) => (c.object === "speakers" ? speakers.moving(sound) : pointed === c.object);
  // Clips of one thing play together or not at all.
  const ready = (object) => {
    for (const c of clips.values()) if (c.clip.object === object && !c.images) return false;
    return true;
  };
  // One thing moves at a time where crops overlap: each crop shows its
  // neighbours at rest, so a thing waits at rest until the things its crop
  // touches are back down, and those hurry (HURRY times as fast).
  const HURRY = 2.5;
  // How far into the song the speakers are, in ms: the player's own clock
  // while it plays, carried on between its reports; any clock otherwise.
  let heard = null; // { ms, at }: what the player last said, and when
  const songTime = (now) => (sound.playing && heard ? heard.ms + (now - heard.at) : now);
  const read = (name) => {
    const c = clips.get(name);
    if (!c || c.loading) return c?.loading;
    c.loading = Promise.all(
      PASSES.map(async (pass) => {
        const img = new Image();
        img.src = clipUrl(name, pass, size);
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
  // How deep in the picture a thing that lifts is: the depth map's mean
  // over the thing at rest. Its clip moves in one piece at that depth as
  // the picture turns (view.js). 0 for a clip of something that stays put.
  const ownDepth = ({ clip, place }) => {
    if (clip.play !== "hold") return 0;
    let sum = 0, n = 0;
    for (let j = 0.5; j < 24; j++) {
      for (let i = 0.5; i < 24; i++) {
        const u = (place.x + (place.w * i) / 24) / FRAME.w, v = (place.y + (place.h * j) / 24) / FRAME.h;
        if (objectAt(u, v) !== clip.object) continue;
        sum += view.depth(u, v);
        n++;
      }
    }
    return n ? sum / n : 0;
  };
  const tick = (now) => {
    const dt = Math.max(0, Math.min(100, now - tickedAt));
    tickedAt = now;
    const draw = [];
    let more = false;
    for (const [name, c] of clips) {
      const on = wanted(c.clip);
      if (on && !c.images) read(name);
      const go = on && ready(c.clip.object) && !waits(c, clips.values());
      const hurry = !on && c.clip.play === "hold" && pointed && pointed !== c.clip.object ? HURRY : 1;
      c.p = advance(c.clip, c.p, go, dt * hurry);
      if (c.p > 0 || (on && ready(c.clip.object))) more = true; // also while it waits its turn
      const f = c.images && frameOf(c.clip, c.p, c.clip.play === "drive" ? speakers.bass(songTime(now), song?.bpm) : 0);
      if (f) draw.push({ name, object: c.clip.object, round: !!c.clip.round, own: (c.own ??= ownDepth(c)), images: c.images, ...c.place, ...f });
    }
    // the thing pointed at goes over the others, and the woofers, cut
    // round and always moving while the song plays, over everything
    const layer = (d) => (d.round ? 2 : d.object === pointed ? 1 : 0);
    draw.sort((a, b) => layer(a) - layer(b));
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
        // a thing with a clip missing (not rendered yet, or rendered for an
        // older motion) doesn't move at all: half of it would
        for (const [name, clip] of Object.entries(CLIPS)) {
          if (clips.has(name)) continue;
          for (const [other, c] of clips) if (c.clip.object === clip.object) clips.delete(other);
        }
        run();
        // once the picture is in, read the clips before they are asked for,
        // the small ones first (on a slow connection, `lazy`, only as each
        // is asked for)
        if (!lazy) {
          const size = ({ place }) => place.cols * place.w * place.rows * place.h;
          settled.then(async () => {
            for (const [name] of [...clips].sort((a, b) => size(a[1]) - size(b[1]))) await read(name);
          });
        }
      })
      .catch(() => {});
  }

  // ---- the labels and the cursor
  const clickable = (name) => name in GOES_TO || name === "lamp" || (name === "speakers" && sound.song);
  const lingering = new Map(); // label -> timer
  const showLabel = (name, on) => {
    const el = labels.get(labelOf(name));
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
    if (name) for (const [other, el] of labels) if (other !== labelOf(name)) (clearTimeout(lingering.get(el)), el.classList.remove("on"));
    showLabel(name, true);
    if ((pointed === "speakers") !== (name === "speakers")) sound = speakers.step(sound, name === "speakers" ? "enter" : "leave");
    pointed = name;
    for (const [screen, pass] of Object.entries(LIGHT_OF)) light(pass, name === screen ? SCREEN_LIT : 1);
    run();
  };
  // Puts the speakers' label beside the left or the right speaker. The
  // page's own rule for upright screens (site.css) overrides both places.
  let side = "left";
  const besideSpeaker = (which) => {
    if (which === side) return;
    side = which;
    [speakersLabel.style.left, speakersLabel.style.top] = SPEAKER_LABEL[side];
    speakersLabel.classList.toggle("left", side === "left");
  };

  // ---- the song
  let closePlayer = null;
  const hear = (event) => {
    const before = sound;
    sound = speakers.step(sound, event);
    if (before.open && !sound.open) (closePlayer?.(), (closePlayer = null), (heard = null));
    writeLabels();
    run();
  };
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
        position: (ms) => (heard = { ms, at: performance.now() }),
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
  // The thing under an event: its label counts as the thing itself (the
  // one pointed at, where two things share a label); the rest of the
  // page's links and the player are not the desk.
  const under = (e) => {
    const label = e.target.closest?.("[data-for]");
    if (label) return labelOf(state.hover) === label.dataset.for ? state.hover : label.dataset.for;
    if (e.target.closest?.("a, button, [data-player]")) return null;
    const p = view.at(e.clientX, e.clientY);
    const name = p && objectAt(p[0], p[1]);
    if (name === "speakers") besideSpeaker(p[0] < SPEAKERS_SPLIT ? "left" : "right");
    return name;
  };
  let finger = false; // whether the last press was a finger's
  // A finger's swipe turns the desk (view.js) and does nothing else. When
  // the first one ends, say once what there is to do; a tap on a thing
  // means it never needs saying.
  const hint = document.querySelector("[data-hint]");
  let swipe = null, said = false; // the swipe under way: where it began, how far it has gone
  const unsay = () => {
    hint.classList.remove("on");
    setTimeout(() => (hint.hidden = true), 700);
  };
  const say = () => {
    said = true;
    hint.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => hint.classList.add("on")));
    setTimeout(unsay, HINT_STAYS);
  };
  addEventListener("pointerdown", (e) => {
    finger = e.pointerType === "touch";
    swipe = finger && e.isPrimary ? { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 } : null;
  }, true);
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "touch") send({ type: "move", object: under(e) });
    else if (swipe?.id === e.pointerId) swipe.far = Math.max(swipe.far, Math.hypot(e.clientX - swipe.x, e.clientY - swipe.y));
  });
  addEventListener("pointerup", (e) => {
    if (swipe?.id !== e.pointerId) return;
    if (!said && hint && swipe.far > SWIPE_MIN) say();
    swipe = null;
  }, true);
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
    const object = under(e);
    if (finger && object && hint) {
      // they know: no need to say it, or to go on saying it
      if (said) hint.classList.remove("on");
      said = true;
    }
    send({ type: finger ? "tap" : "click", object });
  });
  for (const [name, el] of labels) {
    // focus from the keyboard points at the thing; a mouse's press doesn't
    el.addEventListener("focusin", (e) => {
      if (!e.target.matches(":focus-visible")) return;
      if (name === "speakers") besideSpeaker("left"); // the keyboard's place for it
      send({ type: "focus", object: name });
    });
    el.addEventListener("focusout", (e) => el.contains(e.relatedTarget) || send({ type: "blur" }));
  }
  lampLabel.hidden = false; // hidden in the page until it can do something
  writeLabels();
}
