use super::{Car, Vec2, math};
use crate::line::{Line, plan};
use crate::{COUNTDOWN, Controls, ExactRacing, Game, Options, Race};

// reproduce the faster keyboard driver from tools/driver.mjs without a
// browser clock. the test driver sees no rivals and can only press keys.
fn keys(car: Car, line: &Line) -> Controls {
    let position = |s, offset| {
        let road = car.circuit().at(s);
        let (sin, cos) = math::sin_cos(road.h);
        road.centre() + Vec2::new(cos, sin) * offset
    };
    let v = car.speed.max(8.);
    let ahead = ((car.s + (v * 0.56).max(10.)) / 4.).ceil() * 4.;
    let delta = position(ahead, line.at(ahead).offset * 0.6) - position(car.s, car.offset);
    let angle = math::atan2(delta.x, -delta.y) - car.heading() - math::atan2(car.lateral, v);
    let desired = 2. * v * math::sin(angle) / delta.length();
    let steer = if desired > 0.01 && car.yaw < desired {
        1.
    } else if desired < -0.01 && car.yaw > desired {
        -1.
    } else {
        0.
    };
    let aim = car.s + car.speed * 0.27;
    let s = (aim / 4.).floor() * 4.;
    let limit = line.at(s).speed;
    let speed = 0.9 * (limit + (line.at(s + 4.).speed - limit) * (aim - s) / 4.);
    let pedal = if car.speed < speed {
        1.
    } else if car.speed < speed + 1.2 {
        0.
    } else {
        -1.
    };
    Controls {
        steer,
        pedal,
        reverse: false,
    }
}

fn drive(formula: bool, run: u32) -> (bool, bool, f32) {
    let options = Options {
        playing: true,
        formula,
        ..Default::default()
    };
    let line = plan(formula);
    let mut race = Race::grid(&options);
    race.ticks = COUNTDOWN;
    let mut seed = run * 104729_u32 + 6;
    let mut update = 1;
    let mut input = Controls {
        pedal: 1.,
        ..Default::default()
    };
    let mut touched = false;
    let mut peak = 0_f32;
    for frame in 0..210 * ExactRacing::HZ {
        if frame == update {
            input = keys(race.cars[0], line);
            // five to nine ticks between decisions, with repeatable timing.
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            let fraction = (seed >> 8) as f32 / 16777216.;
            update += (5. + 5. * fraction) as u32;
        }
        race.advance(&options, input);
        let car = race.cars[0];
        touched |= car.impact > 0.;
        assert!(
            car.offset.abs() < 8.5,
            "off track at {} m, formula={formula} run={run}",
            car.s
        );
        if car.speed * car.speed + car.lateral * car.lateral > 64. {
            let slip = math::atan2(car.lateral, car.speed).abs().to_degrees();
            peak = peak.max(slip);
            assert!(
                slip < 15.,
                "{slip:.1} degree slide at {} m, formula={formula} run={run} contact={touched}",
                car.s
            );
        }
        if car.finish > 0. {
            break;
        }
    }
    assert!(
        race.cars[0].finish > 0. && !race.assisted,
        "formula={formula} run={run}"
    );
    (touched, race.cars[0].hits > 0, peak)
}

#[test]
fn keep_room_during_an_inside_pass_and_when_closing_under_brakes() {
    // run 94 brakes into a left turn with an inside rival closing at 7 m/s.
    // the other sequences previously pushed the driver into a wall or a spin.
    for (formula, run) in [(true, 94), (true, 2545), (false, 3830)] {
        let (touched, _, _) = drive(formula, run);
        assert!(!touched, "formula={formula} run={run}");
    }
}

#[test]
#[ignore = "1,024 two-lap races, run with bun run test:traffic"]
fn race_with_uneven_key_timing() {
    for formula in [true, false] {
        let mut touches = 0;
        let mut hits = 0;
        let mut peak = 0_f32;
        for run in 0..512 {
            let (touched, hit, slip) = drive(formula, run);
            touches += touched as u32;
            hits += hit as u32;
            peak = peak.max(slip);
        }
        println!(
            "formula={formula} 512 races, {touches} with contact, {hits} with a hit, peak sideslip {peak:.2} degrees"
        );
    }
}
