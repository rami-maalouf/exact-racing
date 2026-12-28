// one drawing for the garage, the controller and the painted circuit boards.
export const lime = "#ceff35";
export const ink = "#080e24";
export const white = "#f5f8ff";

// 48 units from the top of a capital to the baseline. the open end of the
// first corner breaks into three squares of a chequered flag.
const glyphs = {
  O: [70, "M16 20Q18 0 39 0H52Q70 0 70 18V28Q70 48 50 48H34Q16 48 16 32H32Q33 36 39 36H47Q54 36 54 29V19Q54 12 47 12H39Q32 12 32 20ZM0 24H8V32H0ZM8 16H16V24H8ZM16 24H24V32H16Z"],
  P: [47, "M0 0H31Q47 0 47 16V19Q47 35 31 35H15V48H0ZM15 12V23H27Q32 23 32 18V17Q32 12 27 12Z"],
  E: [42, "M0 0H42V12H15V18H39V29H15V36H42V48H0Z"],
  N: [50, "M0 0H16L36 26V0H50V48H35L14 21V48H0Z"],
  G: [49, "M49 0V12H22Q15 12 15 20V29Q15 36 22 36H35V29H24V19H49V48H20Q0 48 0 29V19Q0 0 20 0Z"],
  R: [49, "M0 0H31Q47 0 47 15V18Q47 28 39 31L50 48H33L24 33H15V48H0ZM15 12V22H27Q32 22 32 17T27 12Z"],
  A: [55, "M-1 48L17 0H38L56 48H40L37 40H18L15 48ZM22 29H33L27.5 13Z"],
  D: [49, "M0 0H28Q49 0 49 19V29Q49 48 28 48H0ZM15 12V36H26Q34 36 34 28V20Q34 12 26 12Z"],
  I: [15, "M0 0H15V48H0Z"],
  X: [51, "M0 0H18L26 13L34 0H51L35 23L52 48H34L25 34L16 48H-1L16 24Z"],
};

const letters = [];
let x = 0;
for (const letter of "OPEN GRAND PRIX") {
  if (letter === " ") {
    x += 15;
    continue;
  }
  const [advance, path] = glyphs[letter];
  letters.push({ x, path, color: letters.length < 4 ? lime : white });
  x += advance + 4;
}
const width = x + 9;

export const wordmark = `<svg preserveAspectRatio="none" role="img" aria-label="Open Grand Prix" viewBox="0 0 ${width} 48"
  xmlns="http://www.w3.org/2000/svg"><g fill-rule="evenodd" transform="translate(12 0) skewX(-14)">${letters
    .map(({ x, path, color }) => `<path fill="${color}" transform="translate(${x} 0)" d="${path}"/>`)
    .join("")}</g></svg>`;

export function paintWordmark(c) {
  const { width: w, height: h } = c.canvas;
  const sx = w * 0.91 / width, sy = Math.min(sx * 1.45, h * 0.68 / 48);
  c.save();
  c.fillStyle = ink;
  c.fillRect(0, 0, w, h);
  for (const { x, path, color } of letters) {
    c.setTransform(sx, 0, -0.25 * sx, sy, w * 0.045 + (x + 12) * sx, h / 2 - 24 * sy);
    c.fillStyle = color;
    c.fill(new Path2D(path), "evenodd");
  }
  c.restore();
}
