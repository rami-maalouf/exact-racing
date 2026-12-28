// how far the still picture reaches from the car to each side, in the same measure as the span. no window shows more.
export const reach = { left: 1.3, right: 0.6, up: 0.8, down: 1.1 };

// what the page leaves free for the car: the space beside the choices, or between the track controls and the choices.
export function room(garage) {
  const { right, top } = garage.querySelector(".settings").getBoundingClientRect();
  const track = garage.querySelector(".circuit-nav") ?? garage.querySelector("h1");
  return { left: right, top: track.getBoundingClientRect().bottom, bottom: top };
}

// how the garage looks at the car. the still picture behind it is laid out with the same numbers.
export function framing(width, height, free) {
  const mobile = width / Math.max(1, height) < 0.96;
  const edge = Math.min(32, Math.max(14, 0.025 * width));
  const space = Math.max(1, width - free.left - 2 * edge);
  // half the width of the view, one metre in front of the eye.
  const span = mobile ? 0.37 : 0.568 * Math.max(1, (0.55 * width) / space);
  return {
    // leave clearance for a full revolution, including the longer nose
    // of the formula car. the controls stack below it on portrait phones.
    distance: mobile ? 8.75 : 9.25,
    span,
    // how far the car stands from the middle of the page, in pixels.
    x: mobile ? 0 : Math.max(width * 0.146, free.left / 2),
    y: mobile
      ? Math.max((free.top + free.bottom - height) / 2, height / 2 - (reach.down * width) / 2 / span)
      : height * 0.025,
  };
}
