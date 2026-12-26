// the processor paints the signs, the letters and the displays. on the graphics chip the browser first has to build a
// shader for each new kind of stroke, and that holds a first visit up for half a second.
export const brush = (canvas, options) => canvas.getContext("2d", { willReadFrequently: true, ...options });
