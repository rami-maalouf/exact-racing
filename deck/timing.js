export function time(s) {
  const ms = Math.round(s * 1000);
  return (
    Math.floor(ms / 60000) +
    ":" +
    String(Math.floor(ms / 1000) % 60).padStart(2, "0") +
    "." +
    String(ms % 1000).padStart(3, "0")
  );
}

export function gap(seconds, precision = 2) {
  const magnitude = Math.abs(seconds).toFixed(precision);
  if (Number(magnitude) === 0) return { label: "Level", value: magnitude };
  return seconds < 0
    ? { label: "Ahead", value: "−" + magnitude }
    : { label: "Behind", value: "+" + magnitude };
}

export const lapTime = (sectors, i) => sectors[i] + sectors[i + 1] + sectors[i + 2];

function change(seconds) {
  const { label, value } = gap(seconds, 3);
  return `<small data-gap="${label}">${value}</small>`;
}

export function lapTable(sec, previous) {
  const rows = [0, 3].map((start, j) => {
    const row = sec.slice(start, start + 3);
    const cells = row.map((n, i) => {
      const fast = !previous && n <= sec[3 - start + i];
      const delta = previous ? change(n - previous[start + i]) : "";
      return `<td class="${fast ? "fast" : ""}"><span>${n.toFixed(3)}</span>${delta}</td>`;
    });
    const lap = lapTime(sec, start);
    const delta = previous ? change(lap - lapTime(previous, start)) : "";
    return `<tr><th>${j + 1}</th>${cells.join("")}<td><span>${time(lap)}</span>${delta}</td></tr>`;
  });
  return `<table><thead><tr><th>Lap</th><th>S1</th><th>S2</th><th>S3</th><th>Time</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}
