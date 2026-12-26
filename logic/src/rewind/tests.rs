use super::*;
use crate::track::{AURELIA, CIRCUITS};
use crate::{COUNTDOWN, Controls};

const FLAT: Controls = Controls {
    steer: 0.,
    pedal: 1.,
    reverse: false,
    servo: false,
    aids: crate::Aids::Standard,
    manual: false,
    shift: 0,
};

fn options(circuit: &str, formula: bool, trial: bool) -> Options {
    Options {
        circuit: circuit.into(),
        playing: true,
        formula,
        trial,
        ..Default::default()
    }
}

// the demonstration driver takes the car to its place and hands it over there.
fn race(o: &mut Options, seconds: u32) -> Race {
    let mut race = Race::grid(o);
    o.automatic = true;
    for _ in 0..COUNTDOWN + seconds * HZ {
        race.advance(o, FLAT);
    }
    o.automatic = false;
    race
}

fn until_trouble(race: &mut Race, o: &Options) -> bool {
    (0..20 * HZ).any(|_| {
        race.advance(o, FLAT);
        !race.tape.trouble().is_empty()
    })
}

fn rewind(race: &mut Race, o: &mut Options) -> u32 {
    o.rewind = !o.rewind;
    let mut film = 0;
    loop {
        let before = race.ticks;
        race.advance(o, FLAT);
        film += 1;
        assert!(race.ticks < before, "the film stands still");
        assert!(film < 5 * HZ);
        if !race.tape.rolling() {
            return film;
        }
    }
}

#[test]
fn a_driver_who_left_the_road_gets_a_place_from_which_the_road_can_be_driven() {
    for track in CIRCUITS.iter() {
        for formula in [false, true] {
            for seconds in [9, 24, 41, 58, 73] {
                let mut o = options(&track.key, formula, true);
                let mut race = race(&mut o, seconds);
                let name = format!("{} formula={formula} after {seconds} s", track.key);
                assert!(until_trouble(&mut race, &o), "{name}: no trouble");
                let (since, hits) = (race.tape.since, race.cars[0].hits);
                let film = rewind(&mut race, &mut o);
                let car = race.cars[0];
                let line = track.plan(formula);
                let spec = if formula { Spec::FORMULA } else { Spec::GT };
                assert!(race.ticks + LEAD <= since, "{name}: too late");
                assert!(race.ticks + LEAD + REACH >= since, "{name}: too far");
                assert!((HZ / 2..3 * HZ).contains(&film), "{name}: film of {film}");
                assert!(car.steady(spec) && car.in_time(line), "{name}: {}", car.s);
                assert!(car.hits <= hits && car.loose(spec) == 0. && race.assisted);
                assert_eq!(race.tape.trouble(), "");
                // a good driver goes on from there without a fault.
                o.automatic = true;
                for _ in 0..12 * HZ {
                    race.advance(&o, FLAT);
                    let c = race.cars[0];
                    assert!(c.impact == 0. && c.loose(spec) < 0.6, "{name}: lost at {}", c.s);
                }
            }
        }
    }
}

#[test]
fn the_whole_race_goes_back_to_the_same_moment() {
    let mut o = options("aurelia", false, false);
    let mut race = race(&mut o, 12);
    let mut past = vec![];
    while race.tape.trouble().is_empty() {
        race.advance(&o, FLAT);
        past.push(race.tape.moments.last().unwrap().clone());
    }
    let earlier = race.tape.moments.clone();
    rewind(&mut race, &mut o);
    let then = earlier.iter().find(|m| m.ticks == race.ticks).unwrap();
    assert_eq!(race.cars.len(), 20);
    for (car, was) in race.cars.iter().zip(&then.cars) {
        assert_eq!((car.s, car.offset, car.speed), (was.s, was.offset, was.speed));
        assert_eq!((car.gear, car.hits, car.finish), (was.gear, was.hits, was.finish));
        assert_eq!(car.chassis.surface, was.chassis.surface);
    }
    // the same drive leads to the same end.
    while race.tape.trouble().is_empty() {
        o.automatic = race.ticks < COUNTDOWN + 12 * HZ;
        race.advance(&o, FLAT);
    }
    let (again, first) = (race.cars[0], past.last().unwrap());
    assert_eq!((race.ticks, again.s), (first.ticks, first.cars[0].s));
}

#[test]
fn each_wish_goes_further_back_until_the_start() {
    let mut o = options("aurelia", false, true);
    let mut race = race(&mut o, 20);
    let mut from = race.ticks;
    while race.ticks > COUNTDOWN {
        rewind(&mut race, &mut o);
        assert!(race.ticks + LEAD <= from || race.ticks == COUNTDOWN);
        from = race.ticks;
    }
    assert_eq!((race.cars[0].speed, race.cars[0].s), (0., 0.));
    // there is nothing before the start. the race just goes on.
    o.rewind = !o.rewind;
    race.advance(&o, FLAT);
    assert_eq!(race.ticks, COUNTDOWN + 1);
}

#[test]
fn a_wish_on_the_way_back_adds_to_it() {
    let mut o = options("aurelia", false, true);
    let mut once = race(&mut o, 20);
    let mut p = options("aurelia", false, true);
    let mut twice = race(&mut p, 20);
    rewind(&mut once, &mut o);
    p.rewind = true;
    twice.advance(&p, FLAT);
    assert!(twice.tape.rolling());
    rewind(&mut twice, &mut p);
    assert!(twice.ticks + LEAD <= once.ticks);
}

#[test]
fn a_long_wait_in_the_gravel_does_not_lose_the_road() {
    let mut o = options("aurelia", false, true);
    let mut race = race(&mut o, 10);
    assert!(until_trouble(&mut race, &o));
    let since = race.tape.since;
    let brake = Controls { pedal: -1., ..FLAT };
    for _ in 0..90 * HZ {
        race.advance(&o, brake);
    }
    assert!(!race.tape.trouble().is_empty());
    assert!(race.tape.moments.len() <= LENGTH);
    rewind(&mut race, &mut o);
    assert!(race.ticks + LEAD <= since && race.cars[0].steady(Spec::GT));
}

#[test]
fn a_sector_that_was_not_driven_yet_is_open_again() {
    let mut o = options("aurelia", true, true);
    let mut race = race(&mut o, 5);
    o.automatic = true;
    while race.sectors.len() < 3 {
        race.advance(&o, FLAT);
    }
    o.automatic = false;
    assert!(race.best > 0.);
    rewind(&mut race, &mut o);
    assert_eq!((race.sectors.len(), race.last, race.best), (2, 0., 0.));
    assert!(race.cars[0].s < AURELIA.length());
    o.automatic = true;
    while race.sectors.len() < 3 {
        race.advance(&o, FLAT);
    }
    assert_eq!(race.last, race.sectors.iter().sum::<f32>());
}

#[test]
fn a_clean_race_is_never_called_trouble() {
    for track in CIRCUITS.iter() {
        for formula in [false, true] {
            let mut o = options(&track.key, formula, false);
            // twenty cars sometimes do hit each other hard. four never do.
            o.grid = "4".into();
            o.automatic = true;
            let mut race = Race::grid(&o);
            let spec = if formula { Spec::FORMULA } else { Spec::GT };
            let mut tapes: Vec<Tape> = race.cars.iter().map(|_| Tape::default()).collect();
            for _ in 0..COUNTDOWN + 100 * HZ {
                race.advance(&o, FLAT);
                for (tape, car) in tapes.iter_mut().zip(&race.cars) {
                    tape.watch(car, spec, race.ticks);
                    assert_eq!(tape.trouble(), "", "{} at {}", track.key, car.s);
                }
            }
        }
    }
}

#[test]
fn the_note_leaves_when_the_driver_goes_on() {
    let mut o = options("aurelia", false, true);
    let mut race = race(&mut o, 10);
    assert!(until_trouble(&mut race, &o));
    o.recovery = !o.recovery;
    race.advance(&o, FLAT);
    assert_eq!(race.tape.trouble(), "");
    let mut tape = Tape {
        trouble: Trouble::Crash,
        ..Default::default()
    };
    let mut car = Car::grid(100., 0.);
    car.speed = 30.;
    let ticks = (0..).take_while(|_| {
        tape.watch(&car, Spec::GT, 1000);
        tape.trouble() == "crash"
    });
    assert_eq!(ticks.count() as u32, CALM - 1);
}
