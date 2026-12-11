// What the visitor is pointing at on the desk, and when that counts as a
// click. A mouse points by being over a thing and clicks it; a finger can't
// hover, so its first tap on a thing points at it and a second tap on the
// same thing clicks it; the keyboard points by focusing a thing's label.
//
// The state is { hover, focus }: the thing pointed at (a name from
// objects.js, or null) and the thing whose label has the keyboard's focus.
// Events:
//   { type: "move", object }   the mouse is over `object` (null: over none)
//   { type: "leave" }          the mouse left the window
//   { type: "click", object }  a mouse click on `object`
//   { type: "tap", object }    a finger's tap on `object` (null: elsewhere)
//   { type: "focus", object }  the keyboard's focus is on `object`'s label
//   { type: "blur" }           and has left it
// step() returns the next state and `act`: the thing to carry out the click
// of, or null. A label is a real link or button and clicks itself.

export const START = { hover: null, focus: null };

export function step(state, event) {
  const { hover, focus } = state;
  switch (event.type) {
    case "move":
      // while a label has the focus, the mouse resting elsewhere doesn't take it
      return { state: { hover: event.object ?? focus, focus }, act: null };
    case "leave":
      return { state: { hover: focus, focus }, act: null };
    case "click":
      return { state: { hover: event.object ?? focus, focus }, act: event.object ?? null };
    case "tap":
      if (event.object && event.object === hover) return { state, act: event.object };
      return { state: { hover: event.object ?? null, focus: null }, act: null };
    case "focus":
      return { state: { hover: event.object, focus: event.object }, act: null };
    case "blur":
      return { state: { hover: hover === focus ? null : hover, focus: null }, act: null };
  }
  return { state, act: null };
}
