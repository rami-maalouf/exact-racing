// count the visits, the minutes that they last and what becomes of their races. the page sends fixed words and never
// says who plays. the server only keeps totals of each hour.
const steps = [1, 2, 5, 10, 20, 30, 60];

const post = (words) =>
  fetch("/api/activity", {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: words,
    keepalive: true,
  }).catch(() => {});

export function playCounter(send = post) {
  let clock, race, raced, rewound;
  return {
    get running() { return !!clock; },
    // begin at the first moment when a race could start. a quarter of a minute counts only while the page is visible.
    start() {
      let quarters = 0;
      send("0");
      clock = setInterval(() => {
        if (document.hidden) return;
        const minutes = ++quarters / 4;
        if (steps.includes(minutes)) send(String(minutes));
        if (minutes === steps.at(-1)) clearInterval(clock);
      }, 15000);
    },
    // a race begins with the green light. one that neither ends nor begins again was left by its driver.
    follow({ phase, auto, rewinding, retired }, mode, circuit) {
      // nobody drives in a demonstration.
      if (auto || phase === "menu") {
        race = undefined;
      } else if (rewinding) {
        // soon after the start, the way back can end on the grid. that is still the same race.
        rewound = phase === "grid";
      } else if (phase === "racing") {
        rewound = false;
        if (race) return;
        race = mode + " " + circuit;
        if (!raced) send("first " + race);
        raced = true;
        send("start " + race);
      } else if (race && !rewound) {
        send((phase === "grid" ? "restart " : retired ? "retire " : "finish ") + race);
        race = undefined;
      }
    },
  };
}
