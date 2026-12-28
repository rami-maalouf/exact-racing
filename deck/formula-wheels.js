const pairs = new Map();
const pi = Math.PI;
const tau = 2 * pi;

// the four strips on the last row are pirelli, p zero, celsius and jackpot city.
// project each strip onto the wheel, with the type aligned to its own radius.
function wrap(c, marks, x, span, radius, angle, width, height) {
  c.save();
  c.rotate(angle - (width - 1) / (2 * radius));
  for (let i = 0; i < width; i++) {
    c.drawImage(marks, x + (span * i) / width, 1408, span / width, 128, -0.67, -radius - height / 2, 1.34, height);
    c.rotate(1 / radius);
  }
  c.restore();
}

function band(c, radius, width, colour, start = 0, end = tau) {
  c.beginPath();
  c.arc(0, 0, radius, start, end);
  c.lineWidth = width;
  c.strokeStyle = colour;
  c.stroke();
}

// the paired chequered flags taper into two narrow strokes on the sidewall.
function tyre(c, marks) {
  wrap(c, marks, 0, 512, 207, pi, 125, 28);
  wrap(c, marks, 512, 512, 206, 0, 230, 28);
  c.fillStyle = "#fff";
  for (let side = 0; side < 2; side++) {
    c.save();
    c.rotate(side * pi - 0.48);
    c.beginPath();
    c.arc(0, 0, 218, -0.04, 0.7);
    c.lineTo(207 * Math.cos(0.72), 207 * Math.sin(0.72));
    c.quadraticCurveTo(214, 72, 216, -8);
    c.fill();
    for (let i = 0; i < 13; i++) {
      const h = Math.min(13, 4 + 1.5 * i);
      const r = i < 6 ? 194 : i % 2 ? 206 : 193;
      c.beginPath();
      c.moveTo(r, 0);
      c.lineTo(r + h, -5);
      c.lineTo(r + h, 9);
      c.lineTo(r, 14);
      c.fill();
      c.rotate(i < 6 ? 0.119 : 0.072);
    }
    c.restore();
  }
}

function face(c, marks, name) {
  if (name === "McLaren") {
    const chrome = c.createConicGradient(0, 0, 0);
    const stops = [
      [0.28, "#1672ef"], [0.43, "#16b657"], [0.54, "#f9da17"], [0.65, "#eb291a"], [0.71, "#ad267f"], [0.76, "#1672ef"],
    ];
    for (const [at, colour] of stops) chrome.addColorStop(at, colour);
    band(c, 135, 39, chrome);
  } else if (name === "Red Bull") {
    band(c, 175, 10, "#192cdd");
  } else if (name === "Williams") {
    for (let side = 0; side < 2; side++) {
      const angle = side * pi;
      const step = 0.18;
      for (let i = 0; i < 11; i++) {
        const a = angle - 2.25 + step * i;
        band(c, 136, 42, i === 5 && !side ? "#090909" : i % 2 ? "#a008db" : "#fff", a, a + step + 0.006);
      }
      wrap(c, marks, 1536, 512, 136, angle + 1.88, 136, 17);
    }
  } else if (name === "Aston Martin") {
    wrap(c, marks, 1024, 274, 136, -0.87, 211, 29);
    wrap(c, marks, 1300, 236, 136, 0.78, 186, 29);
    wrap(c, marks, 1024, 274, 136, pi, 211, 29);
  } else if (name === "Racing Bulls") {
    band(c, 175, 11, "#e5e5ea");
    const alloy = c.createRadialGradient(0, 0, 34, 0, 0, 116);
    alloy.addColorStop(0, "#89898e");
    alloy.addColorStop(0.32, "#d0cfd0");
    alloy.addColorStop(1, "#a4a4a8");
    band(c, 75, 81, alloy);
    for (let i = 0; i < 10; i++) band(c, 95, 40, "#929297", (tau * i) / 10, (tau * i) / 10 + 0.018);
  } else if (name === "Cadillac") {
    band(c, 146, 61, "#ecebf1");
  } else if (name === "Ferrari" || name === "Haas") {
    band(c, 74, 85, "#15161a");
    if (name === "Ferrari") band(c, 84, 53, "#292a2d");
    else {
      for (let i = 0; i < 8; i++) band(c, 142, 7, "#07080a", (i * pi) / 4, (i * pi) / 4 + 0.06);
    }
  } else if (name === "Audi") {
    for (let i = 0; i < 30; i++) band(c, 34, 12, "#e5210c", (i * tau) / 30, ((i + 0.64) * tau) / 30);
  }
}

export function wheelSet(team, marks, markings) {
  const name = team.name;
  if (pairs.has(name)) return pairs.get(name);
  const left = markings(512, (c, size) => {
    c.translate(size / 2, size / 2);
    c.save();
    c.rotate(name === "Audi" || name === "Haas" ? pi : -0.41);
    tyre(c, marks);
    c.globalCompositeOperation = "source-in";
    c.fillStyle = "#e5e3df";
    c.fillRect(-size / 2, -size / 2, size, size);
    c.restore();
    face(c, marks, name);
  });
  const right = markings(512, (c, size) => {
    c.translate(size, 0);
    c.scale(-1, 1);
    c.drawImage(left.map.image, 0, 0);
  });
  const sides = [right, left];
  pairs.set(name, sides);
  return sides;
}
