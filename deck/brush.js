// the processor paints the signs, the letters and the displays. on the graphics chip the browser first has to build a
// shader for each new kind of stroke, and that holds a first visit up for half a second.
export const brush = (canvas, options) => canvas.getContext("2d", { willReadFrequently: true, ...options });

// the graphics chip has its own copy of a picture after the first draw. only the size stays here.
export function forgetPicture({ source }) {
  const { data } = source,
    { width, height } = data;
  if (data.close) data.close();
  else if (data.getContext) data.width = data.height = 0;
  source.data = { width, height };
}
