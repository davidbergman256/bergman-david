// The architect's lamp and the light it throws. lamp(parent) adds both and
// returns the light (a SpotLight); the scene uses it for the homepage glow.

import { T, TOP, V, RoundedBoxGeometry, mergeGeometries, physical, canvasTexture, rng, mesh, rod, woodTexture } from "./util.js";

// An architect's lamp on the back left corner, its shade over the desk and
// aimed steeply down, so the desk itself shadows the floor in front of it.
export const LAMP = { head: V(-0.55, 1.13, 0.02), aim: V(-0.3, TOP, 0.1) };

export async function lamp(scene) {
  const black = physical(0x18191c, 0.4, { metalness: 0.6 });
  const base = V(-0.68, TOP, -0.24);
  mesh(new T.CylinderGeometry(0.075, 0.08, 0.02, 40), black, scene, V(base.x, TOP + 0.01, base.z));
  const p0 = V(base.x, TOP + 0.03, base.z);
  const elbow = V(-0.74, TOP + 0.44, -0.3);
  mesh(new T.SphereGeometry(0.012, 16, 12), black, scene, p0);
  mesh(new T.SphereGeometry(0.012, 16, 12), black, scene, elbow);
  rod(p0, elbow, 0.0065, black, scene);
  rod(V(p0.x + 0.02, p0.y, p0.z), V(elbow.x + 0.02, elbow.y, elbow.z), 0.004, black, scene);
  const head = LAMP.head;
  rod(elbow, head, 0.0065, black, scene);
  rod(V(elbow.x, elbow.y - 0.025, elbow.z), V(head.x, head.y - 0.025, head.z), 0.004, black, scene);

  // shade: a lathe opening toward the aim point
  const dir = new T.Vector3().subVectors(LAMP.aim, head).normalize();
  const shade = new T.Group();
  shade.position.copy(head);
  shade.quaternion.setFromUnitVectors(V(0, -1, 0), dir);
  scene.add(shade);
  const profile = [new T.Vector2(0.028, 0.03), new T.Vector2(0.034, 0.0), new T.Vector2(0.06, -0.06), new T.Vector2(0.085, -0.12)];
  mesh(new T.LatheGeometry(profile, 48), physical(0xd9d2c2, 0.45, { side: T.FrontSide }), shade);
  const inner = new T.LatheGeometry(profile.map((p) => new T.Vector2(p.x - 0.002, p.y)).reverse(), 48);
  mesh(inner, physical(0xe9e5dc, 0.7, { side: T.FrontSide }), shade);
  mesh(new T.CylinderGeometry(0.028, 0.028, 0.004, 32), physical(0xd9d2c2, 0.45), shade, V(0, 0.03, 0));
  // bulb
  const bulb = new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffc58a, emissiveIntensity: 5 });
  mesh(new T.SphereGeometry(0.022, 24, 16), bulb, shade, V(0, -0.04, 0));

  const light = new T.SpotLight(0xffb77a, 22, 0, 0.5, 0.9, 2);
  light.position.copy(head).addScaledVector(dir, 0.04);
  light.target.position.copy(LAMP.aim);
  light.radius = 0.025;
  scene.add(light, light.target);
  return light;
}

