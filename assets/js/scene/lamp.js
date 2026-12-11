// The architect's lamp and the light it throws. lamp(parent) adds both and
// returns the light (a SpotLight); the scene uses it for the homepage glow.
//
// The lamp is Poly Haven's "Desk Lamp Arm 01" (CC0, see assets/models/
// CREDITS.md). Its glTF is one static mesh (no skeleton), 0.89 m tall, in
// meters, with the mount's top at y = 0. So it isn't posed: the whole model
// is placed and turned so its shade looks down at the notebook and keyboard.

import { T, TOP, V } from "./util.js";

const URL = "/assets/models/desk_lamp_arm_01/desk_lamp_arm_01_1k.gltf";

// Measured in the model's own coordinates: the bulb's center and the axis of
// the shade (pointing out of it, down at the desk).
const BULB = V(-0.0016, 0.6913, -0.1746);
const AXIS = V(-0.251, -0.871, -0.422).normalize();

// Where the mount sits (back left corner of the desk, clear of the monitor),
// and the direction from it the shade should face. The light then lands
// about 0.53 m from the mount, near (-0.28, TOP, 0): on the notebook and
// the keyboard, and far enough back that the pool stays off the floor in front.
const MOUNT = V(-0.74, TOP, -0.18);
const AIM = V(-0.34, TOP, -0.03);

export const LAMP = {};

export async function lamp(scene) {
  const gltf = await new T.GLTFLoader().loadAsync(URL);
  const model = gltf.scene;

  // Where the shade's axis meets the desk top, relative to the mount; turn
  // the model about its mount so that point lands on AIM.
  const t = BULB.y / -AXIS.y;
  const hit = BULB.clone().addScaledVector(AXIS, t);
  const yaw = Math.atan2(hit.x, hit.z) - Math.atan2(AIM.x - MOUNT.x, AIM.z - MOUNT.z);
  model.rotation.y = -yaw;
  model.position.copy(MOUNT);
  model.userData.object = "lamp"; // for the homepage's object map
  scene.add(model);
  model.updateMatrix();

  model.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (m.name.endsWith("_light")) {
      // the bulb: a warm emissive surface, glowing a little inside the shade
      m.emissive.set(0xffc58a);
      m.emissiveIntensity = 5;
    }
    m.transparent = false;
    m.alphaTest = 0;
  });

  // The light sits just past the bulb's tip, inside the shade.
  const toScene = (p) => p.clone().applyMatrix4(model.matrix); // into the desk's frame
  const head = toScene(BULB.clone().addScaledVector(AXIS, 0.06));
  const aim = toScene(hit);
  LAMP.head = head;
  LAMP.aim = aim;

  // The head is ~0.74 m from the desk (the old hand-built one was ~0.44 m),
  // so the intensity is raised to keep the pool about as bright. A cone of
  // 0.45 rad keeps its rim from spilling past the desk's front edge.
  const light = new T.SpotLight(0xffb77a, 60, 0, 0.45, 0.9, 2);
  light.position.copy(head);
  light.target.position.copy(aim);
  light.radius = 0.025;
  scene.add(light, light.target);
  return light;
}
