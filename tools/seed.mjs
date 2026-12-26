// saves races with known times, through the recorder and the store of the game itself. it runs in a page that shows the
// garage. the page finds the races after a reload. each one: [circuit, formula, trial, seconds, assisted, model]
export async function seed(races) {
  const { raceBook } = await import("./deck/runs.js");
  const { recorder } = await import("./deck/recording.js");
  const { surveyed } = await import("./deck/track.js");
  const book = raceBook();
  const origin = JSON.parse(document.querySelector("[data-testid=race-state]").textContent);
  const date = Date.now();
  for (const [index, [name, formula, trial, total, assisted, model]] of races.entries()) {
    const track = await surveyed(name);
    const capture = recorder();
    const start = track.start ? track.start - 3 : -15;
    let sample;
    for (let i = 0; i <= 120; i++) {
      const s = start + ((2 * track.length - start) * i) / 120;
      const cars = origin.cars.slice(0, trial ? 1 : 4).map((car, j) => ({
        ...car,
        s: s + j * 5,
        h: track.at(s + j * 5).h,
        speed: 40,
      }));
      sample = {
        ...origin,
        circuit: name,
        model,
        formula,
        trial,
        assisted,
        time: (total * i) / 120,
        place: trial ? 1 : 4,
        phase: i === 120 ? "finished" : i ? "racing" : "grid",
        cars,
        sectors: Array(6).fill(total / 6),
      };
      capture.sample(sample);
    }
    const result = capture.finish(sample, track);
    result.run.date = date - index * 60000;
    if (!(await book.save(result))) throw Error("unable to seed race");
  }
}
