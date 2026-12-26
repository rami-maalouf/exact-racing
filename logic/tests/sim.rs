use exact_game::{Args, Pad, Sim};
use exact_racing_logic::{ExactRacing, Options, Race};

fn start(formula: bool, trial: bool, automatic: bool) -> Options {
    Options {
        playing: true,
        formula,
        trial,
        automatic,
        grid: "4".into(),
        ..Default::default()
    }
}

// gives the simulation the road of a circuit as the page does it: the file as text, with three bytes in four letters, and
// a quarter of it in each argument.
fn lay(options: &mut Options, key: &str) {
    let folder = concat!(env!("CARGO_MANIFEST_DIR"), "/../../logic/roads/");
    let file = std::fs::read(format!("{folder}{key}.road")).unwrap_or_default();
    let letters = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let encode = |three: &[u8]| -> String {
        let bits = (0..3).fold(0, |bits, i| {
            bits << 8 | three.get(i).map_or(0, |&b| b as usize)
        });
        (0..=three.len())
            .map(|i| letters[bits >> (18 - 6 * i) & 63] as char)
            .collect()
    };
    let quarter = 3 * file.len().div_ceil(12).max(1);
    let mut parts = file.chunks(quarter).map(|part| part.chunks(3).map(encode).collect());
    for road in [
        &mut options.road1,
        &mut options.road2,
        &mut options.road3,
        &mut options.road4,
    ] {
        *road = parts.next().unwrap_or_default();
    }
}

fn state(sim: &Sim<ExactRacing>) -> exact_game::Ref<'_, Race> {
    sim.world().resource::<Race>()
}

#[test]
fn automatic_driver_races_both_classes_and_records_six_splits() {
    for trial in [false, true] {
        let mut previous = f32::INFINITY;
        for formula in [false, true] {
            let mut sim = Sim::<ExactRacing>::new(start(formula, trial, true)).unwrap();
            sim.run(210_000.);
            let race = state(&sim);
            assert_eq!(race.cars.len(), if trial { 1 } else { 4 });
            assert!(race.assisted);
            assert_eq!(race.sectors.len(), 6);
            assert!(race.sectors.iter().all(|s| *s > 0.));
            let player = race.cars[0];
            assert_eq!(player.hits, 0);
            assert!(player.finish > 0. && player.finish < previous);
            assert!((race.sectors.iter().sum::<f32>() - player.finish).abs() < 0.001);
            assert_eq!(race.last, race.sectors[3..].iter().sum::<f32>());
            assert_eq!(
                race.best,
                race.sectors[..3].iter().sum::<f32>().min(race.last)
            );
            // faster rivals can cross first. the displayed result follows actual crossings.
            assert!(race.cars.iter().all(|c| c.hits == 0));
            let ahead = race.cars[1..]
                .iter()
                .filter(|c| c.finish > 0. && c.finish < player.finish)
                .count();
            assert_eq!(race.position(), ahead + 1);
            // it starts last. rivals defend their line on this narrow road, so
            // it has to earn each place instead of being let through.
            assert!(
                race.position() <= 3,
                "formula={formula}, times={:?}",
                race.cars.iter().map(|c| c.finish).collect::<Vec<_>>()
            );
            previous = player.finish;
            let ticks = race.ticks;
            drop(race);
            sim.run(1_000.);
            assert_eq!(state(&sim).ticks, ticks);
        }
    }
}

#[test]
fn countdown_pause_recovery_and_restart_have_distinct_timing() {
    let mut sim = Sim::<ExactRacing>::new(start(false, true, false)).unwrap();
    sim.key_down("KeyW");
    sim.run(3_000.);
    assert_eq!(state(&sim).cars[0].speed, 0.);
    sim.run(3_000.);
    sim.key_up("KeyW");
    let car = state(&sim).cars[0];
    assert!(car.speed > 20. && car.gear >= 2);
    let mut options = start(false, true, false);
    options.paused = true;
    sim.bind(&options.values(), None).unwrap();
    sim.run(1_000.);
    assert_eq!(state(&sim).ticks, 360);
    assert_eq!(car.s, state(&sim).cars[0].s);
    options.paused = false;
    sim.bind(&options.values(), None).unwrap();
    sim.key_down("ArrowLeft");
    sim.key_down("Space");
    sim.run(400.);
    let slowed = state(&sim).cars[0];
    assert!(slowed.speed < car.speed);
    assert!(slowed.offset < car.offset);
    sim.key_up("ArrowLeft");
    sim.key_up("Space");
    options.recovery = true;
    sim.bind(&options.values(), None).unwrap();
    sim.run(100.);
    assert!(state(&sim).assisted);
    assert_eq!(state(&sim).cars[0].speed, 0.);
    assert_eq!(state(&sim).cars[0].s, slowed.s);
    options.restart = true;
    sim.bind(&options.values(), None).unwrap();
    assert_eq!(state(&sim).ticks, 0);
    assert_eq!(state(&sim).cars[0].s, 0.);
    assert!(!state(&sim).assisted);
}

#[test]
fn analog_and_pad_inputs_are_proportional_and_disconnect_cleanly() {
    let mut options = start(true, true, false);
    options.analog = "0.6,0.8".into();
    let mut sim = Sim::<ExactRacing>::new(options).unwrap();
    sim.run(3_500.);
    let car = state(&sim).cars[0];
    assert!((0.45..0.6).contains(&car.steer));
    assert_eq!(car.throttle, 0.8);
    assert!(car.speed > 4.);
    let mut options = start(true, true, false);
    options.analog = "NaN,inf".into();
    sim.bind(&options.values(), None).unwrap();
    sim.pad_stick(0, Pad::Left, -1., 0.);
    sim.pad_button(0, "GamepadL2", 0.7);
    sim.run(100.);
    assert!(state(&sim).cars[0].brake > 0.5);
    sim.run(350.);
    let car = state(&sim).cars[0];
    assert!(car.steer < -0.9 && car.brake > 0.5 && car.throttle == 0.);
    sim.pad_disconnect(0);
    sim.run(250.);
    let car = state(&sim).cars[0];
    assert_eq!((car.steer, car.throttle, car.brake), (0., 0., 0.));
}

#[test]
fn rivals_lap_a_stationary_player_and_finish() {
    let mut sim = Sim::<ExactRacing>::new(start(false, false, false)).unwrap();
    sim.run(190_000.);
    let race = state(&sim);
    assert_eq!(race.cars[0].finish, 0.);
    assert!(race.cars[1..].iter().all(|c| c.finish > 0.));
}

#[test]
fn changing_the_grand_prix_resets_the_grid_but_never_steers_for_the_driver() {
    let mut options = start(true, true, false);
    let mut sim = Sim::<ExactRacing>::new(start(true, true, false)).unwrap();
    for (key, pole) in [
        ("spa", 119.),
        ("spielberg", 116.7),
        ("vegas", 89.),
        ("silverstone", 131.36),
        ("suzuka", 297.),
        ("interlagos", 57.),
        ("austin", 293.),
        ("montreal", -3.),
        ("monza", 306.),
        ("miami", 155.),
        ("unknown", 0.),
    ] {
        options.circuit = key.into();
        lay(&mut options, key);
        options.restart = !options.restart;
        sim.bind(&options.values(), None).unwrap();
        assert_eq!(state(&sim).ticks, 0);
        assert!((state(&sim).cars[0].s - pole).abs() < 0.001);
        assert!(state(&sim).sectors.is_empty());
        sim.key_down("KeyW");
        sim.run(9_000.);
        sim.key_up("KeyW");
        let race = state(&sim);
        let c = race.cars[0];
        assert!(c.s > pole + 120.);
        assert_eq!((c.steer, c.wheel, c.brake), (0., 0., 0.));
        assert!(!race.assisted);
    }
}

// a driver who never leaves the grid must not hold up the race, neither from the last place nor from the middle.
fn pass_a_stalled_player(key: &str) {
    for (grid, formula) in [("4", false), ("4", true), ("20,10", false), ("20,10", true)] {
        let mut options = start(formula, false, false);
        options.grid = grid.into();
        options.circuit = key.into();
        lay(&mut options, key);
        let mut sim = Sim::<ExactRacing>::new(options).unwrap();
        sim.run(395_000.);
        let race = state(&sim);
        let case = format!("{key}, grid={grid}, formula={formula}");
        assert_eq!(race.cars[0].finish, 0.);
        assert_eq!(race.position(), race.cars.len());
        for car in &race.cars[1..] {
            assert!(car.finish > 0., "stranded at {} on {case}", car.s);
            assert!(grid != "4" || car.hits == 0, "contact on {case}");
        }
    }
}

// one test for each circuit, so that they run side by side.
macro_rules! circuits {
    ($($key:ident)*) => {
        mod a_grid_passes_a_stalled_player_on {
            $(#[test] fn $key() { super::pass_a_stalled_player(stringify!($key)); })*
        }
    };
}
circuits!(aurelia spa spielberg vegas monaco silverstone suzuka interlagos austin montreal monza miami);

#[test]
fn a_flat_launch_leaves_room_for_the_driver_in_both_classes() {
    for formula in [true, false] {
        let mut sim = Sim::<ExactRacing>::new(start(formula, false, false)).unwrap();
        sim.key_down("KeyW");
        sim.run(3000.);
        for _ in 0..160 {
            sim.run(50.);
            let race = state(&sim);
            let car = race.cars[0];
            assert!(race.cars.iter().all(|c| c.hits == 0));
            assert_eq!((car.steer, car.wheel), (0., 0.));
            if car.s >= 180. {
                break;
            }
        }
        assert!(state(&sim).cars[0].s >= 180.);
    }
}

#[test]
fn full_throttle_cannot_win_by_riding_the_barriers() {
    for formula in [false, true] {
        let options = start(formula, false, false);
        let mut sim = Sim::<ExactRacing>::new(options).unwrap();
        sim.key_down("ArrowUp");
        sim.run(210_000.);
        let race = state(&sim);
        let player = race.cars[0];
        assert!(player.hits > 0);
        assert!(race.cars[1..].iter().any(|c| c.finish > 0.));
    }
}
