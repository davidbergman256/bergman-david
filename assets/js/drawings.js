// A small drawing for each project, and a line of type made from the essay.
// Make the grain once. Moving the same specks from frame to frame keeps
// them from flickering, and lets the whole drawing come to rest.
const { sin, cos, exp, PI } = Math;
const turn = PI * 2;
const gold = "#ffac60", ivory = "#ffebcd", blue = "#a4c5eb";

function pen(ctx, seed) {
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const noise = () => random() + random() + random() - 1.5;

  function dot(x, y, opacity, size = 1) {
    ctx.globalAlpha = Math.min(1, opacity);
    ctx.fillRect(x, y, size, size);
  }
  function light(x, y, size, color) {
    ctx.globalAlpha = 1;
    const radius = 9 * size;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, "#fffdf4");
    glow.addColorStop(0.09, color);
    glow.addColorStop(0.25, color + "55");
    glow.addColorStop(1, color + "00");
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  }
  return { ctx, random, noise, dot, light };
}

// Three sessions in separate orbits. Draw the trails in their own planes.
function orbits({ ctx, random, noise, dot, light }) {
  const tail = Array.from({ length: 1700 }, () => {
    const t = random();
    return { angle: t * turn, scatter: noise() * (1 + 13 * random() ** 4), alpha: (0.12 + 0.87 * exp(-5 * t)) * random() };
  });
  const paths = [[47, -0.44, 3.5, blue], [71, -0.33, 5.37, ivory], [93, -0.25, 1.3, gold]];
  return (time) => {
    for (const [radius, tilt, start, color] of paths) {
      ctx.save();
      ctx.translate(120, 72);
      ctx.rotate(tilt);
      const head = start + time * 68 / radius;
      ctx.fillStyle = color;
      for (const { angle, scatter, alpha } of tail) {
        const r = radius + scatter;
        dot(r * cos(head - angle), r * 0.36 * sin(head - angle), alpha, 1.15);
      }
      light(radius * cos(head), radius * 0.36 * sin(head), 2.6, color);
      ctx.restore();
    }
  };
}

// A soft envelope with three syllables. Two waves run through it.
function speech({ ctx, random, noise, dot }) {
  const grains = [[], []];
  for (let i = 0; i < 5400; i++) {
    const t = random(), phase = random() * 5 - 2.5;
    const peak = (at, width) => exp(-(((t - at) / width) ** 2));
    const height = 32 * peak(0.32, 0.14) + 20 * peak(0.61, 0.19) + 12 * peak(0.74, 0.07);
    const y = 72 + noise() * (1 + 12 * random() ** 4), alpha = (0.15 + random() * 0.6) * sin(PI * t);
    grains[t > 0.46 ? 1 : 0].push({ t, height, phase, y, alpha });
  }
  return (time) => {
    for (const [i, group] of grains.entries()) {
      ctx.fillStyle = i ? gold : ivory;
      for (const { t, phase, height, y, alpha } of group) {
        const wave = sin(t * 14 + phase - time * 2) + 0.3 * cos(t * 34 - phase + time * 3);
        dot(10 + t * 220, y + height * wave, alpha, 1.15);
      }
    }
  };
}

// A handful of possible paths, all starting at the same point.
function paths({ ctx, random, noise, dot, light }) {
  const lines = Array.from({ length: 10 }, (_, i) => ({
    height: 42 + random() * 48, width: 48 + 11 * i, color: i % 3 ? gold : blue,
    grains: Array.from({ length: 475 }, () => {
      const t = random(), spread = 0.8 + 9 * random() ** 4;
      return { x: t * t, y: 1 - (1 - t) ** 3, dx: noise() * spread, dy: noise() * spread, alpha: random() * (0.23 + t * 0.6) };
    }),
  }));
  return (time) => {
    for (const [i, { height, width, color, grains }] of lines.entries()) {
      const lift = height + 10 * sin(time * 1.4 + i * 2);
      const reach = width + 6 * cos(time + i);
      ctx.fillStyle = color;
      for (const p of grains) dot(54 + p.x * reach + p.dx, 121 - p.y * lift + p.dy, p.alpha);
      light(54 + reach, 121 - lift, 1.4, color);
    }
  };
}

// The globe turns around a tilted axis. Dim the links on its far side.
function globe({ ctx, random, dot, light }) {
  function point(longitude, latitude) {
    return { x: 51 * cos(latitude) * cos(longitude), y: 51 * sin(latitude), z: 51 * cos(latitude) * sin(longitude) };
  }
  const dust = Array.from({ length: 5400 }, () => point(random() * turn, Math.asin(random() * 2 - 1)));
  const places = Array.from({ length: 18 }, (_, i) => point(i * 2.4, (random() - 0.5) * 2.3));
  return (time) => {
    const c = cos(time * 0.47), s = sin(time * 0.47);
    const x = (p) => 120 + p.x * c - p.z * s;
    const z = (p) => p.z * c + p.x * s;
    const y = (p) => 72 + 0.92 * p.y + 0.392 * z(p);
    ctx.fillStyle = blue;
    for (const p of dust) dot(x(p), y(p), 0.18 + (120 - x(p)) * 0.0026);
    ctx.strokeStyle = gold;
    ctx.lineWidth = 0.85;
    for (const [i, p] of places.entries()) {
      const q = places[(i + 3) % places.length];
      ctx.globalAlpha = z(p) > 0 ? 0.6 : 0.15;
      ctx.beginPath();
      ctx.moveTo(x(p), y(p));
      ctx.quadraticCurveTo(120 + (x(p) + x(q) - 240) * 0.73, 72 + (y(p) + y(q) - 144) * 0.73, x(q), y(q));
      ctx.stroke();
      if (z(p) > 0) light(x(p), y(p), 0.65 + z(p) / 50, ivory);
    }
  };
}

// Set fragments of the post along a moving line. Near the pointer the
// letters part a little. The actual text below stays still and selectable.
function essay({ ctx, random, noise, dot }, text) {
  const letters = Array.from(text);
  const rows = Array.from({ length: 9 }, (_, i) => {
    const size = 7 + random() * 6;
    const glyphs = [];
    for (let x = random() * 60; x < 600; x += size * 0.64) {
      glyphs.push({ x, y: noise() * 14, angle: noise() * 0.5, alpha: random(), glyph: letters[Math.floor(random() * letters.length)] });
    }
    return { size, offset: noise(), color: i === 3 ? blue : i % 2 ? ivory : gold, glyphs };
  });
  const dust = Array.from({ length: 4800 }, () => ({
    x: random() * 600, y: noise() * (3 + random() ** 3 * 32), offset: noise() * 0.48, alpha: random() * 0.62,
  }));
  return (time, pointer) => {
    const envelope = (x) => sin(PI * x / 600) ** 2;
    const line = (x, offset) => {
      const wind = 24 * sin(x * 0.014 - time * 0.9 + offset) + 11 * sin(x * 0.025 + time * 0.7 + offset);
      const lift = 18 * pointer.strength * exp(-(((x - pointer.x) / 53) ** 2));
      return 64 + sin(PI * x / 600) * (wind + offset * 22 - lift);
    };
    ctx.fillStyle = ivory;
    for (const p of dust) dot(p.x, p.y + line(p.x, p.offset), p.alpha * envelope(p.x), 0.8);
    for (const { size, offset, color, glyphs } of rows) {
      ctx.font = size + 'px "Mozilla Text", sans-serif';
      ctx.fillStyle = color;
      for (const p of glyphs) {
        const x = (p.x + time * size) % 600, y = line(x, offset);
        ctx.save();
        ctx.translate(x, y + p.y);
        ctx.rotate(p.angle + Math.atan((line(x + 2, offset) - y) / 2));
        ctx.globalAlpha = p.alpha * envelope(x);
        ctx.fillText(p.glyph, 0, 0);
        ctx.restore();
      }
    }
  };
}

const drawings = { "agent-glance": orbits, booktr: speech, sociolaunch: paths, globalink: globe, essay };
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

function setup(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const writing = canvas.dataset.drawing === "essay";
  const text = writing ? document.querySelector(".prose").textContent.trim() || document.title : "";
  let seed = 111;
  for (const ch of text) seed = (Math.imul(31, seed) + ch.codePointAt(0)) >>> 0;
  const draw = drawings[canvas.dataset.drawing](pen(ctx, seed), text);
  const width = writing ? 600 : 240, height = writing ? 128 : 144;
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.globalCompositeOperation = "lighter";
  const pointer = { x: 300, strength: 0 };
  let time = 0, last = 0, until = 0, frame = 0, visible = false;
  function paint() {
    ctx.clearRect(0, 0, width, height);
    draw(time, pointer);
  }
  function tick(now) {
    frame = 0;
    const remaining = until - now;
    if (remaining <= 0 || now - last >= 32) {
      const dt = Math.min(0.08, (now - last) / 1000);
      last = now;
      time += dt * Math.max(0, Math.min(1, remaining / 1100));
      pointer.strength *= Math.exp(-dt * 3);
      paint();
    }
    if (remaining > 0) frame = requestAnimationFrame(tick);
  }
  function wake() {
    if (!visible || reduced.matches || document.hidden) return;
    const now = performance.now();
    until = now + 3800;
    if (!frame) {
      last = now;
      frame = requestAnimationFrame(tick);
    }
  }
  function refresh() {
    cancelAnimationFrame(frame);
    frame = 0;
    pointer.strength = 0;
    paint();
    wake();
  }

  const target = canvas.closest(".project") || canvas;
  target.addEventListener("pointerenter", wake);
  if (!writing) target.addEventListener("pointerdown", wake);
  if (!writing) target.addEventListener("focus", wake);
  if (writing) {
    const stir = (e) => {
      if (reduced.matches) return;
      const rect = canvas.getBoundingClientRect();
      pointer.x = width * (e.clientX - rect.left) / rect.width;
      pointer.strength = 1;
      wake();
    };
    canvas.addEventListener("pointermove", stir);
    canvas.addEventListener("pointerdown", stir);
    canvas.closest(".post").querySelector("h1 a")?.addEventListener("focus", wake);
    document.fonts.ready.then(paint);
  }
  reduced.addEventListener("change", refresh);
  document.addEventListener("visibilitychange", refresh);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(canvas);
}

document.querySelectorAll("[data-drawing]").forEach(setup);
