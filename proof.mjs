#!/usr/bin/env bun
// sdk pin, render and serialization checks. the web driving checks live in tools/.
import { resolve } from "node:path";
import { readFileSync } from "node:fs";

// the cli sets exact to the installed sdk. a proof snapshot only contains
// its js imports, without the sdk's dependencies, manifests or build tools.
const { proof, completedWorldFrame, worldPixels } = process.env.EXACT
  ? await import(resolve(process.env.EXACT, "game/proof.mjs"))
  : await import("./.exact/checkout/game/proof.mjs");

// include the ignored browser bundle produced by bun run vendor in the snapshot.
export const proofData = ["deck/three.js", "deck/three-license.txt"];

// the world exists from the moment the garage opens.
const play = async (session) => session.world("world");
if (import.meta.main)
  await proof(import.meta, async ({ open, check, out, host, pin, pinSave, say }) => {
    if (process.argv.includes("--screenshot-only")) {
      check("screenshot uses web", host === "web");
      const shot = await open();
      await play(shot);
      await shot.screenshot(resolve(out, "game.png"));
      await shot.close();
      return;
    }

    // Engine facts: they hold for any game, so keep them as they are.
    const first = await open();
    const world = await play(first);
    pin(0, await world.snapshot());
    await world.run(500);
    // The GPU-less Linux host draws no world; every other host's renderer must report
    // itself ready and its canvas, outside the HUD, must not be one cleared colour.
    let shown;
    if (host !== "linux") {
      const shot = await first.screenshot(resolve(out, "game.png"));
      shown = worldPixels(
        readFileSync(resolve(out, "game.png")),
        shot,
        await first.layout(),
        await first.tree(),
      );
      const frame = completedWorldFrame(shown, (await first.state()).world?.[0]);
      if (frame.fallback)
        say("NOTE the HUD covers the whole canvas: the frame fact rests on ready and the first-draw report");
      check("the GPU host presents a completed frame of the world", frame.ok, frame);
    }
    await world.save(resolve(out, "checkpoint.world"));
    const checkpoint = await world.snapshot();
    await world.run(500);
    const continued = await world.snapshot();
    await world.save(resolve(out, "continued.world"));
    pinSave("continuation", resolve(out, "continued.world"));
    await first.close();
    const restored = await open({ fresh: true, world: resolve(out, "checkpoint.world") });
    const loaded = await play(restored);
    check(
      "a fresh process restores the save",
      JSON.stringify(await loaded.snapshot()) === JSON.stringify(checkpoint),
    );
    await loaded.run(500);
    check(
      "a fresh process continues identically",
      JSON.stringify(await loaded.snapshot()) === JSON.stringify(continued),
    );
    await loaded.save(resolve(out, "restored.world"));
    check(
      "continuation saves are byte-identical",
      readFileSync(resolve(out, "continued.world")).equals(readFileSync(resolve(out, "restored.world"))),
    );
    await restored.close();

    const garage = await open({ fresh: true });
    const node = (tree, id) => tree.nodes.find((n) => n.props?.testId === id);
    const tree = await garage.tree();
    const frame = JSON.parse(node(tree, "race-state").props.text);
    check("the garage starts with four cars on the grid", frame.phase === "menu" && frame.cars.length === 4);
    check("the driver starts behind three opponents", frame.place === 4 && frame.cars[0].s < 0);
    check(
      "the guide looks ahead in track order",
      frame.guide.length === 48 &&
        frame.guide.every(
          ([s, offset, v], i) => v > 0 && Math.abs(offset) < 6 && (i === 0 || s > frame.guide[i - 1][0]),
        ),
    );
    await garage.world("world").hold("KeyW", 800);
    const idle = JSON.parse(node(await garage.tree(), "race-state").props.text);
    check("gas in the garage does not start the race", idle.time === 0 && idle.cars[0].speed === 0);
    await garage.close();
  });
