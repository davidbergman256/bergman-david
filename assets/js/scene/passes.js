// Turns the scene's light sources on one group at a time, for the renders
// the homepage adds up (see ../light.js for why and for the groups).

import { PASSES } from "../light.js";

// Every source with the pass it belongs to and its full strength, found once.
function sources(scene, lamp) {
  if (scene.userData.sources) return scene.userData.sources;
  const list = [
    { pass: "lamp", full: lamp.intensity, set: (v) => (lamp.intensity = v) },
    { pass: "rest", full: scene.environmentIntensity, set: (v) => (scene.environmentIntensity = v) },
  ];
  const seen = new Set();
  scene.traverse((o) => {
    const m = o.isMesh && o.material;
    if (!m || !m.emissive || seen.has(m)) return;
    if (!m.emissiveIntensity || m.emissive.getHex() === 0) return;
    seen.add(m);
    // the lamp's bulb; the monitor's screen; anything else that glows
    const pass = m.name.endsWith("_light") ? "lamp" : o.userData.screen === "monitor" ? "monitor" : "rest";
    list.push({ pass, full: m.emissiveIntensity, set: (v) => (m.emissiveIntensity = v) });
  });
  return (scene.userData.sources = list);
}

// Leaves only `pass`'s sources lit; "all" lights everything again.
// `lamp` is the light buildDesk returns.
export function only(scene, lamp, pass) {
  if (pass !== "all" && !PASSES.includes(pass)) throw new Error(`no such pass: ${pass}`);
  const list = sources(scene, lamp);
  for (const s of list) s.set(pass === "all" || s.pass === pass ? s.full : 0);
  return list.filter((s) => s.pass === pass).length;
}
