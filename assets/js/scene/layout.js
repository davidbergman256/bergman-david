// The three trial arrangements of what had to move when the notebook took
// the violin's place by the left speaker. One will be kept; the other two
// and this switch then go.
//
// In the desk's own frame: x across (left is negative), z toward whoever
// sits at it. A placement is [x, z, turn about y].
//   keyboard  z of its middle (x stays 0)
//   violin    where its tail sits; it points along (cos turn, -sin turn)
//   bow       where its frog end sits; it points the same way
//   poker     where the middle of the chips and cards sits; null: where
//             they always were, between the monitor stand and right speaker
//   cable     the keyboard cable's way to the laptop, [x, z] on the desk top
const BACK_LEFT = [-0.31, -0.115, Math.PI]; // in the lamp's pool, left of the monitor stand
const hug = (z) => [[0.062, z - 0.086], [0.1, z - 0.08], [0.17, z - 0.076]]; // along the keyboard's back edge

export const LAYOUTS = {
  // the violin along the front edge, the keyboard pushed back to make room
  a: {
    keyboard: 0.085,
    violin: [-0.2, 0.27, 0.02],
    bow: [0.065, -0.025, 0.16],
    poker: BACK_LEFT,
    cable: [...hug(0.085), [0.25, 0.024], [0.33, 0.037], [0.395, 0.038], [0.435, 0.034]],
  },
  // the violin behind the keyboard, under the monitor
  b: {
    keyboard: 0.19,
    violin: [0.03, 0.005, Math.PI - 0.06],
    bow: [0.245, 0.355, Math.PI - 0.01],
    poker: null,
    cable: [...hug(0.19), [0.25, 0.103], [0.33, 0.084], [0.395, 0.059], [0.435, 0.034]],
  },
  // the violin right of the keyboard, its neck toward the back
  c: {
    keyboard: 0.17,
    violin: [0.33, 0.33, 1.772],
    bow: [0.2, 0.355, Math.PI - 0.01],
    poker: BACK_LEFT,
    // back and under the violin's neck, then forward to the laptop
    cable: [[0.075, 0.07], [0.13, 0.03], [0.19, -0.05], [0.245, -0.1], [0.31, -0.095], [0.38, -0.05], [0.42, 0.0], [0.435, 0.034]],
  },
};

export const layout = (name) => LAYOUTS[name] ?? LAYOUTS.a;
