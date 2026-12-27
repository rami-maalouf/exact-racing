use super::*;
use crate::contact;
use crate::models::Model;

const DT: f32 = 1. / 240.;

fn tyre(
    vx: f32,
    vy: f32,
    longitudinal: f32,
    grip: f32,
    peak: f32,
    stiffness: f32,
    front: Option<f32>,
) -> (f32, f32, f32) {
    crate::dynamics::Tyre {
        peak,
        stiffness,
        road: false,
    }
    .force(vx, vy, longitudinal, grip, front, 1.)
}

#[test]
fn lowered_kerbs_keep_painted_grip_but_reduce_rumble_and_drag() {
    use crate::track::{SPA, SPIELBERG};
    let right = |road: Station| Surface::at(road, road.half + 0.6);
    let regular = right(SPIELBERG.at(452.));
    assert_eq!(regular.rumble, 1.);
    for s in [1394., 4004.] {
        let low = right(SPIELBERG.at(s));
        assert_eq!(low.grip(), regular.grip());
        assert!(low.rumble > 0. && low.rumble < 0.3);
        assert!(low.drag(36., 0.) < regular.drag(36., 0.));
    }
    let left = |road: Station| Surface::at(road, -road.half - 0.6);
    assert!(SPA.at(6816.).bend < 0.);
    assert_eq!(left(SPA.at(6800.)).rumble, 0.);
    assert!((left(SPA.at(6808.)).rumble - 0.5).abs() < 0.01);
    assert_eq!(left(SPA.at(6816.)).rumble, 1.);
    assert_eq!(right(SPA.at(6824.)).rumble, 1.);
}

#[test]
fn spielberg_gravel_strips_end_before_the_paved_escape_area() {
    use crate::track::SPIELBERG;
    for s in [3860., 4060.] {
        let p = SPIELBERG.at(s);
        let edge = p.half + p.left.kerb;
        let exit = |distance: f32| Surface::at(p, -(edge + distance));
        assert_eq!(exit(-0.2).kerb, 1.);
        assert_eq!(exit(0.).gravel, 0.5);
        assert_eq!(exit(0.12).gravel, 1.);
        assert_eq!(exit(2.38).gravel, 1.);
        assert_eq!(exit(2.5).gravel, 0.5);
        assert_eq!(exit(2.62).gravel, 0.);
        assert_eq!(exit(2.62).shoulder, 1.);
        assert!(exit(1.).grip() < exit(3.).grip());
        assert!(exit(1.).drag(60., 0.) > exit(3.).drag(60., 0.));
        assert_eq!(Surface::at(p, edge + 1.).gravel, 0.);
    }
    for (s, side) in [(2260., -1.), (2860., 1.)] {
        let road = SPIELBERG.at(s);
        let verge = road.side(side);
        assert!((verge.paved - road.half - 1.8).abs() < 0.001);
        assert_eq!(Surface::at(road, side * (verge.paved + 0.2)).gravel, 1.);
    }
}

#[test]
fn hard_braking_loads_the_front_axle_and_consumes_cornering_grip() {
    for spec in [Spec::GT, Spec::FORMULA] {
        let v = 45.;
        let normal = spec.loads(v, 0., 0.);
        let braking = spec.loads(v, -13., 0.);
        assert!(braking.front > normal.front && braking.rear < normal.rear);
        let limit = normal.front;
        let (fx, fy, _) = tyre(v, 5., -limit, limit, spec.front_peak(), 1., Some(0.));
        let (_, free, _) = tyre(v, 5., 0., limit, spec.front_peak(), 1., Some(0.));
        assert!(fx < 0. && fy < 0. && fy.abs() < free.abs());
        assert!(fx * fx + fy * fy <= limit * limit + 0.0001);
        let (_, slide, _) = tyre(v, 22., 0., limit, spec.front_peak(), 1., Some(0.));
        assert!(slide.abs() < free.abs());
    }
}

#[test]
fn partial_braking_retains_fine_control_as_downforce_falls() {
    for spec in [Spec::GT, Spec::FORMULA] {
        for speed in [0., 10., 20., 40., 60., 80., 92.] {
            let limit = spec.braking(speed);
            assert_eq!(spec.brake_force(speed, 0.), 0.);
            assert_eq!(spec.brake_force(speed, 1.), limit);
            assert_eq!(spec.brake_input(speed, 2. * limit), 1.);
            assert_eq!(spec.brake_input(speed, -1.), 0.);
            let mut previous = 0.;
            for i in 1..=100 {
                let pedal = i as f32 / 100.;
                let force = spec.brake_force(speed, pedal);
                assert!(force > previous && force <= limit);
                assert!((spec.brake_input(speed, force) - pedal).abs() < 0.00001);
                previous = force;
            }
        }
    }
    let formula = Spec::FORMULA;
    let low = formula.brake_force(25., 0.5);
    let high = formula.brake_force(62.5, 0.5);
    assert!(low > 0.65 * formula.braking(25.) && low < high);
    assert!(high < 0.6 * formula.braking(62.5));
}

#[test]
fn a_light_brake_application_preserves_turn_in_until_grip_runs_out() {
    for spec in [Spec::GT, Spec::FORMULA] {
        let side_force = |brake: f32| {
            tyre(40., 0.9, -brake, 10., spec.front_peak(), 1., Some(0.))
                .1
                .abs()
        };
        let coasting = side_force(0.);
        assert!(side_force(4.) > 0.96 * coasting);
        assert!(side_force(10.) < 0.8 * coasting);
    }
}

#[test]
fn a_small_steering_tap_during_launch_settles_after_release() {
    for spec in [Spec::FORMULA, Spec::GT] {
        let mut car = Car::grid(0., 0.);
        let start = car.heading();
        for i in 0..576 {
            let steer = if (288..300).contains(&i) { 1. } else { 0. };
            car.drive(input(steer, 1.), spec, DT);
        }
        let change = wrap(car.heading() - start).to_degrees();
        println!(
            "50 ms steering tap at 1.2 s, angle after 1.2 s {change:.2} deg, yaw {:.3} rad/s",
            car.yaw
        );
        assert!((0.03..0.12).contains(&change));
        assert!(car.yaw.abs() < 0.02);
        assert_eq!(car.steer, 0.);
    }
}

// integrate in the car frame, holding the lateral position fixed.
fn stopping_distance(spec: Spec, kmh: f32, offset: f32) -> f32 {
    let mut car = rolling(spec, kmh / 3.6, offset);
    let mut distance = 0.;
    for _ in 0..2400 {
        car.offset = offset;
        let entry = car.speed;
        car.drive(input(0., -1.), spec, DT);
        distance += 0.5 * (entry + car.speed) * DT;
        assert!(car.speed >= -0.0001);
    }
    assert!(car.speed.abs() < 0.0001);
    distance
}

#[test]
fn stopping_from_200_kmh_depends_on_car_and_surface() {
    let formula = stopping_distance(Spec::FORMULA, 200., 0.);
    let gt = stopping_distance(Spec::GT, 200., 0.);
    let mixed = stopping_distance(Spec::GT, 200., 10.);
    let gravel = stopping_distance(Spec::GT, 200., 10.6);
    let gt100 = stopping_distance(Spec::GT, 100., 0.);
    println!("gt stopping distance from 100 km/h {gt100:.2} m");
    println!("200 km/h to rest in metres: formula {formula:.2}, gt {gt:.2}, gt gravel {gravel:.2}");
    assert!((50.0..70.).contains(&formula));
    assert!((95.0..103.).contains(&gt));
    assert!((25.0..29.).contains(&gt100));
    assert!(mixed > 1.42 * gt && gravel > 1.42 * gt);
}

#[test]
fn formula_speed_changes_stay_within_the_reference_ranges() {
    // enter each speed range already on the pedal, without reaction time.
    for (from, to, window) in [
        (260_f32, 140_f32, 0.93..1.10),
        (280., 120., 1.25..1.53),
        (150., 250., 2.87..3.34),
        (200., 280., 3.40..4.78),
    ] {
        let braking = from > to;
        let pedal = if braking { -1. } else { 1. };
        let mut car = rolling(Spec::FORMULA, if braking { 300. / 3.6 } else { 0. }, 0.);
        let band = |v: f32| v.clamp(from.min(to) / 3.6, from.max(to) / 3.6);
        let mut time = 0.;
        let mut distance = 0.;
        for _ in 0..3600 {
            let before = car.speed;
            car.offset = 0.;
            car.drive(input(0., pedal), Spec::FORMULA, DT);
            // linearly interpolate the two speed crossings inside each step.
            let a = band(before);
            let b = band(car.speed);
            if a != b {
                let elapsed = (a - b) / (before - car.speed) * DT;
                time += elapsed;
                distance += 0.5 * (a + b) * elapsed;
            }
            if pedal * (car.speed - to / 3.6) >= 0. {
                break;
            }
        }
        println!("{from} to {to} km/h in {time:.3} s over {distance:.2} m");
        assert!(pedal * (car.speed - to / 3.6) >= 0. && window.contains(&time));
    }
}

fn rolling(spec: Spec, speed: f32, offset: f32) -> Car {
    let mut car = Car::grid(0., offset);
    car.speed = speed;
    car.chassis.spin = [speed; 4];
    car.gear = 1 + spec
        .gear_limits
        .iter()
        .take(spec.gear_limits.len() - 1)
        .filter(|&&limit| speed > UPSHIFT * limit)
        .count() as u8;
    car
}

fn input(steer: f32, pedal: f32) -> Controls {
    Controls {
        steer,
        pedal,
        reverse: false,
        servo: false,
        ..Controls::default()
    }
}

fn sideslip(car: &Car) -> f32 {
    math::atan2(car.lateral, car.speed).abs().to_degrees()
}

#[test]
fn drive_builds_with_revs_and_falls_away_near_the_shift_point() {
    for spec in [Spec::GT, Spec::FORMULA] {
        let first = spec.gear_limits[0];
        let low = spec.thrust(first * 0.25);
        let mid = spec.thrust(first * 0.76);
        let high = spec.thrust(first * 0.96);
        assert!(spec.thrust(0.) < low);
        assert!(low < 0.9 * mid && high < 0.93 * mid);
        assert!(spec.thrust(spec.max) < 0.6 * mid);
        for step in 0..=200 {
            let v = spec.max * step as f32 / 200.;
            let force = spec.thrust(v);
            assert!(force > 0. && force <= spec.launch && force * v <= spec.power + 0.001);
        }
    }
}

#[test]
fn low_speed_pickup_is_progressive_and_never_fights_the_brake() {
    for spec in [Spec::GT, Spec::FORMULA] {
        let mut car = rolling(spec, 10., 0.);
        let mut fast = rolling(spec, 40., 0.);
        for _ in 0..4 {
            let previous = car.drive_force(spec);
            car.drive(input(0., 1.), spec, DT);
            fast.drive(input(0., 1.), spec, DT);
            assert!(car.drive_force(spec) > previous);
        }
        assert!(car.drive_force(spec) < 0.5 * fast.drive_force(spec));
        for _ in 0..48 {
            car.drive(input(0., 1.), spec, DT);
        }
        let full = car.drive_force(spec);
        assert!(full > 0.8 * spec.launch);
        car.drive(input(0., -1.), spec, DT);
        assert_eq!(car.drive_force(spec), 0.);
        car.drive(input(0., 0.2), spec, DT);
        assert!(car.drive_force(spec) > 0.);
        car.drive(input(0., 0.), spec, DT);
        assert_eq!(car.drive_force(spec), 0.);
    }
}

#[test]
fn shifts_unload_smoothly_without_cutting_the_engine() {
    for (spec, minimum) in [(Spec::GT, 0.5), (Spec::FORMULA, 0.75)] {
        let mut car = Car::grid(0., 0.);
        let mut shifts = 0;
        let mut before = 0.;
        let mut lowest = 1_f32;
        for _ in 0..4800 {
            let gear = car.gear;
            let last = car.drive_force(spec);
            car.offset = 0.;
            car.drive(input(0., 1.), spec, DT);
            let force = car.drive_force(spec);
            assert!((force - last).abs() < 0.13 * spec.launch);
            if gear != car.gear {
                before = last;
                shifts += 1;
            }
            if car.shifting > 0. {
                lowest = lowest.min(force / before);
                assert!(force > minimum * before);
            } else if car.gear as usize == spec.gear_limits.len() {
                break;
            }
        }
        assert_eq!(shifts + 1, spec.gear_limits.len());
        assert!(lowest < 0.95);
    }
}

// establish the turn before touching the brake. keep the contact patches
// on tarmac so the test measures the chassis, even in a long fast sweep.
fn in_turn(spec: Spec, kmh: f32, steer: f32, pedal: f32) -> Car {
    let mut car = rolling(spec, kmh / 3.6, 0.);
    // compare braking from the same settled rack angle at every speed.
    for _ in 0..204 {
        car.offset = 0.;
        car.drive(input(steer, pedal), spec, DT);
    }
    assert_eq!(car.steer, steer);
    assert!(car.yaw * steer.signum() > 0.1);
    car
}

#[test]
fn braking_mid_corner_keeps_the_car_turning_and_still_scrubs_speed() {
    let course = |car: &Car| car.heading() + math::atan2(car.lateral, car.speed);
    for spec in [Spec::GT, Spec::FORMULA] {
        for kmh in [55., 85., 125., 170., 230.] {
            for steer in [-1., -0.65, -0.35, 0.35, 0.65, 1.] {
                for pedal in [0., 1.] {
                    let entry = in_turn(spec, kmh, steer, pedal);
                    let mut previous = entry.speed;
                    for pressure in [0.2, 0.45, 0.75, 1.] {
                        let mut car = entry;
                        for tick in 1..=144 {
                            car.offset = 0.;
                            car.drive(input(steer, -pressure), spec, DT);
                            assert_eq!(car.steer, steer);
                            if tick <= 72 {
                                // a single key press used to reverse yaw at speed.
                                let ratio = car.yaw / entry.yaw;
                                assert!(
                                    ratio > if tick <= 4 { 0.80 } else { 0.45 },
                                    "{} kg, {kmh} km/h, steer {steer}, pedal {pedal}, brake {pressure}, tick {tick}, yaw ratio {ratio}",
                                    spec.mass
                                );
                            }
                            if car.speed > 8. {
                                assert!(sideslip(&car) < 12.);
                            }
                        }
                        // the velocity vector must follow the turn as well as the nose.
                        let arc = wrap(course(&car) - course(&entry));
                        assert!(arc / entry.yaw > 0.24);
                        assert!(car.speed < previous);
                        previous = car.speed;
                    }
                    assert!((entry.speed - previous) * 3.6 > 16.);
                }
            }
        }
    }
}

// keep the road flat and uniform. compare the same initial state at each
// pressure, measuring road speed including lateral motion.
fn compare_brake_pressures(spec: Spec, kmh: f32, steer: f32, pedal: f32, lead: usize) {
    let advance = |car: &mut Car, pedal| {
        car.s = 0.;
        car.offset = 0.;
        car.drive(input(steer, pedal), spec, DT);
    };
    let mut entry = rolling(spec, kmh / 3.6, 0.);
    for _ in 0..lead {
        advance(&mut entry, pedal);
    }
    if spec.production() {
        // high-speed road cars can be loaded laterally at low yaw rates.
        assert!(entry.yaw * steer.signum() * entry.speed > 1.);
    } else {
        assert!(entry.yaw * steer.signum() > 0.05);
    }
    let kmh_at = |car: &Car| math::hypot(car.speed, car.lateral) * 3.6;
    let samples = [12, 72, 144, 240, 480];
    let mut previous = [kmh_at(&entry); 5];
    // the engine and wheels are still turning faster than the road when the
    // throttle closes, and hand that energy over during the first tenth.
    previous[0] += 0.7;
    // the body may stop rotating for a moment while a slide unwinds. the path
    // is what the driver follows, so it has to keep bending throughout.
    let bend = |car: &Car| car.ay / car.speed;
    for step in 1..=20 {
        let pressure = step as f32 / 20.;
        let mut car = entry;
        let mut tick = 0;
        for (end, last) in samples.into_iter().zip(&mut previous) {
            while tick < end {
                tick += 1;
                advance(&mut car, -pressure);
                if tick <= 72 && car.speed > 5. {
                    let (path, yaw) = (bend(&car) / bend(&entry), car.yaw / entry.yaw);
                    assert!(
                        path > 0.5 && (spec.production() || yaw > 0.4),
                        "{} kg, {kmh} km/h, steer {steer}, pedal {pedal}, lead {lead}, brake {pressure}, tick {tick}, path {path}, yaw {yaw}",
                        spec.mass
                    );
                }
                if car.speed > 8. {
                    assert!(sideslip(&car) < 12.);
                }
            }
            let speed = kmh_at(&car);
            // near full pressure the abs already holds each wheel at its limit,
            // so a harder push changes almost nothing.
            assert!(
                speed <= *last + 0.3,
                "{} kg, {kmh} km/h, steer {steer}, pedal {pedal}, lead {lead}, brake {pressure}, tick {end}, speed {last} to {speed}",
                spec.mass
            );
            if car.speed > 8. && end <= 240 {
                assert!(car.ay * steer > 0.);
            }
            *last = speed;
        }
    }
}

#[test]
fn more_brake_keeps_scrubbing_speed_in_a_fast_sweeper() {
    for (spec, kmh, steer, pedal) in [
        (Spec::FORMULA, 255., 1., 1.),
        (Spec::FORMULA, 275., -1., 1.),
        (Spec::FORMULA, 295., 1., 1.),
        (Spec::GT, 265., -0.45, 0.),
    ] {
        compare_brake_pressures(spec, kmh, steer, pedal, 240);
    }
}

#[test]
fn road_car_brakes_stay_progressive_on_loaded_tyres() {
    for (model, kmh, steer, pedal, lead) in [
        (Model::Gt3, 155., 0.3, 0., 144),
        (Model::Touring, 160., 0.3, 0., 96),
        (Model::Touring, 315., 0.8, 0., 60),
        (Model::M3, 195., 0.45, 1., 96),
        (Model::G63, 215., 0.3, 0., 96),
        (Model::Dj, 95., 0.6, 1., 144),
        (Model::Sarge, 95., 0.6, 1., 60),
        (Model::DocHudson, 55., 1., 0., 240),
    ] {
        for sign in [-1., 1.] {
            compare_brake_pressures(model.spec(), kmh, sign * steer, pedal, lead);
        }
    }
}

#[test]
#[ignore = "run bun run test:braking for the full sweep"]
fn sweep_mid_corner_braking() {
    for model in Model::ALL {
        let spec = model.spec();
        let max = match model {
            Model::Vector => 265,
            Model::Formula => 315,
            _ => (spec.max * 3.6) as i32,
        };
        for kmh in (55..=max).step_by(10) {
            for steer in [0.15, 0.3, 0.45, 0.6, 0.8, 1.] {
                for lead in [60, 96, 144, 240] {
                    for pedal in [0., 1.] {
                        compare_brake_pressures(spec, kmh as f32, steer, pedal, lead);
                    }
                }
            }
        }
    }
}

#[test]
fn a_brake_tap_preserves_the_turn_until_the_driver_unwinds_the_wheel() {
    for spec in [Spec::GT, Spec::FORMULA] {
        for kmh in [85., 125., 200.] {
            for steer in [-1., 1.] {
                let entry = in_turn(spec, kmh, steer, 1.);
                let mut held = entry;
                let mut released = entry;
                for tick in 0..144 {
                    let pedal = if tick < 24 { -1. } else { 0. };
                    held.offset = 0.;
                    released.offset = 0.;
                    held.drive(input(steer, pedal), spec, DT);
                    released.drive(input(if tick < 24 { steer } else { 0. }, pedal), spec, DT);
                    assert!(held.yaw / entry.yaw > 0.5);
                }
                assert!(released.yaw.abs() < 0.12 && released.wheel == 0.);
                let angle = wrap(held.heading() - released.heading());
                // holding the wheel should add at least a quarter second
                // of rotation at the initial turn rate over letting go.
                assert!(angle / entry.yaw > 0.15);
            }
        }
    }
}

// approach already on the brakes, as when adding steering at a hairpin.
// measure the change in world heading, independent of the road underneath.
fn turn_in(spec: Spec, kmh: f32, steer: f32, brake: f32) -> (f32, f32) {
    let mut car = rolling(spec, (kmh + 35.) / 3.6, 0.);
    for _ in 0..240 {
        if car.speed * 3.6 <= kmh {
            break;
        }
        car.offset = 0.;
        // start moving the slower wheel just before choosing how much
        // brake to keep, while all three runs still have the same speed.
        let lead = spec.braking(car.speed) * 0.1;
        let wheel = if car.speed - kmh / 3.6 < lead { steer } else { 0. };
        car.drive(input(wheel, -1.), spec, DT);
    }
    assert!((car.speed * 3.6 - kmh).abs() < 0.5);
    let start = car.heading();
    for _ in 0..144 {
        car.offset = 0.;
        car.drive(input(steer, -brake), spec, DT);
        assert!(car.wheel * steer >= 0. && car.wheel.abs() <= spec.lock);
    }
    let angle = wrap(car.heading() - start).to_degrees() * steer.signum();
    (angle, car.speed * 3.6)
}

#[test]
fn each_step_toward_full_lock_preserves_turning_as_speed_falls() {
    for spec in [Spec::GT, Spec::FORMULA] {
        for speed in (20..=100).step_by(5) {
            for brake in [1., 0.75, 0.5, 0.25, 0.] {
                let mut previous = 0.;
                for step in 1..=20 {
                    let steer = step as f32 / 20.;
                    let (angle, _) = turn_in(spec, speed as f32, steer, brake);
                    assert!(
                        angle >= previous - 0.3,
                        "{} kg, {speed} km/h, brake {brake}, steer {steer}, {previous} to {angle}",
                        spec.mass
                    );
                    previous = angle;
                }
            }
        }
    }
}

#[test]
fn braking_into_a_slow_corner_keeps_the_last_quarter_of_steering_useful() {
    for spec in [Spec::GT, Spec::FORMULA] {
        for side in [-1., 1.] {
            let (fast, _) = turn_in(spec, 145., side, 1.);
            for entry in [45., 70.] {
                let (half, _) = turn_in(spec, entry, side * 0.5, 1.);
                let (most, _) = turn_in(spec, entry, side * 0.75, 1.);
                let (full, speed) = turn_in(spec, entry, side, 1.);
                let (trail, rolling) = turn_in(spec, entry, side, 0.5);
                let (free, coast) = turn_in(spec, entry, side, 0.);
                println!(
                    "{} kg, {entry} km/h, {side} steering, degrees in 0.6 s: {half:.2}, {most:.2}, {full:.2}, trailing {trail:.2}, coasting {free:.2}, fast {fast:.2}",
                    spec.mass
                );
                assert!(half > 0. && most > half && full > most + 0.5);
                assert!(
                    full > 1.15 * fast && full > 0.62 * free && full < trail + 0.2 && trail < free
                );
                assert!(speed < entry - 20. && speed < rolling && rolling < coast);
            }
        }
    }
}

// the optional comparison receives one row of timed controls per corner.
// positions and subsequent reference speeds never enter the simulation.
#[test]
#[ignore = "run uv run tools/corners.py with the public telemetry sample"]
fn replay_recorded_corners() {
    let mut count = 0;
    for row in std::io::stdin().lines() {
        let row = row.unwrap();
        let (class, data) = row.split_once(' ').unwrap();
        let spec = Model::ALL
            .into_iter()
            .find(|model| model.id() == class)
            .expect("unknown vehicle")
            .spec();
        let mut values = data.split_whitespace().map(|s| s.parse::<f32>().unwrap());
        let mut car = rolling(spec, values.next().unwrap() / 3.6, 0.);
        if class == "formula" {
            car.gear = values.next().unwrap() as u8;
            assert!((1..=8).contains(&car.gear));
        }
        let values: Vec<_> = values.collect();
        let (samples, remainder) = values.as_chunks::<3>();
        assert!(remainder.is_empty() && samples.len() >= 3 && samples[0][0] == 0.);
        car.steer = (samples[0][1] / spec.steer_limit(car.speed)).clamp(-1., 1.);
        let mut min_speed = car.speed;
        let mut peak = 0_f32;
        let mut turn = 0.;
        let mut bearing = None;
        let mut tick = 0;
        let mut limited = 0;
        for pair in samples.windows(2) {
            let [start, angle, pedal] = pair[0];
            let [end, next_angle, next_pedal] = pair[1];
            let (mut dx, mut dz) = (0., 0.);
            assert!((0.01..=0.501).contains(&(end - start)));
            while (tick as f32 + 0.5) * DT < end {
                let t = ((tick as f32 * DT - start) / (end - start)).clamp(0., 1.);
                let wheel = angle + t * (next_angle - angle);
                let demand = wheel / spec.steer_limit(car.speed);
                limited += i32::from(demand.abs() > 1.);
                let steer = demand.clamp(-1., 1.);
                // an open skidpad removes our circuit and barriers from the test.
                car.offset = 0.;
                car.drive(input(steer, pedal + t * (next_pedal - pedal)), spec, DT);
                let (s, c) = math::sin_cos(car.heading());
                dx += (c * car.speed - s * car.lateral) * DT;
                dz += (s * car.speed + c * car.lateral) * DT;
                peak = peak.max(sideslip(&car));
                tick += 1;
            }
            // compare speeds and directions only at the recording's sample cadence.
            min_speed = min_speed.min(car.speed);
            let direction = math::atan2(dz, dx);
            if let Some(last) = bearing {
                turn += wrap(direction - last);
            }
            bearing = Some(direction);
        }
        assert!(peak < 15. && min_speed.is_finite() && turn.is_finite());
        let clipped = 100. * limited as f32 / tick as f32;
        println!(
            "corner {} {} {peak} {clipped}",
            min_speed * 3.6,
            turn.to_degrees()
        );
        count += 1;
    }
    assert!(count > 0);
}

#[test]
fn every_tyre_stays_inside_its_friction_circle() {
    for front in [None, Some(0.), Some(-0.53), Some(0.53)] {
        for vx in [-10., 0., 10., 60.] {
            for vy in [-16., -2., -0.03, 0., 0.03, 2., 16.] {
                for demand in [-12., -3., 0., 3., 12.] {
                    for grip in [0.03, 4., 18.] {
                        for stiffness in [0.5, 1., 2.] {
                            for (road, scale) in [(false, 1.), (true, 1.), (true, 0.925)] {
                                let tyre = crate::dynamics::Tyre {
                                    peak: 0.1,
                                    stiffness,
                                    road,
                                };
                                let (fx, fy, _) = tyre.force(vx, vy, demand, grip, front, scale);
                                assert!(fx * fx + fy * fy <= grip * grip + 0.0001);
                                assert!(vy * fy <= 0. && demand * fx >= 0.);
                            }
                        }
                    }
                }
            }
        }
    }
}

#[test]
fn small_angle_stiffness_preserves_the_limit_and_measured_slip() {
    for front in [Some(0.), None] {
        for road in [false, true] {
            let side = |vy, stiffness| {
                crate::dynamics::Tyre {
                    peak: 0.1,
                    stiffness,
                    road,
                }
                .force(40., vy, 0., 10., front, 1.)
            };
            for stiffness in [0.5, 1., 1.5, 2.] {
                let mut previous = 0.;
                for index in 0..=500 {
                    let vy = index as f32 * 0.01;
                    let (_, force, slip) = side(vy, stiffness);
                    let (_, baseline, reference) = side(vy, 1.);
                    assert_eq!(slip, reference);
                    if slip >= 0.125 {
                        assert_eq!(force, baseline);
                    }
                    if slip <= 1. {
                        assert!(force <= previous);
                    }
                    previous = force;
                }
            }
        }
    }
}

#[test]
fn ordinary_turns_settle_after_release_across_speeds_and_pedals() {
    // hold the tyres on tarmac to isolate the car from the barriers.
    for spec in [Spec::FORMULA, Spec::GT] {
        for v in (10..=75).step_by(5) {
            for steer in [0.2, 0.4, 0.6, 0.8, 1.] {
                for pedal in [-1., -0.75, -0.4, 0., 0.6, 1.] {
                    for hold in [48, 120, 240, 480] {
                        let mut car = rolling(spec, v as f32, 0.);
                        let mut peak = 0_f32;
                        for tick in 0..hold + 240 {
                            let controls = if tick < hold {
                                input(steer, pedal)
                            } else {
                                input(0., if pedal < 0. { 1. } else { pedal })
                            };
                            car.offset = 0.;
                            car.drive(controls, spec, DT);
                            if car.speed * car.speed + car.lateral * car.lateral > 16. {
                                peak = peak.max(sideslip(&car));
                            }
                        }
                        let settled = car.yaw.abs() < 0.04
                            && car.steer == 0.
                            && (car.speed < 5. || sideslip(&car) < 4.);
                        assert!(
                            peak < 16. && settled,
                            "{} kg, {v} m/s, steering {steer}, pedal {pedal}, {hold} steps, peak {peak}, yaw {}",
                            spec.mass,
                            car.yaw
                        );
                    }
                }
            }
        }
    }
}

#[test]
fn reversing_the_wheel_while_changing_pedals_is_recoverable() {
    for spec in [Spec::GT, Spec::FORMULA] {
        for speed in [12., 24., 40., 58., 72.] {
            for amplitude in [0.4, 0.75, 1.] {
                for hold in [5, 10, 20, 40] {
                    let mut car = rolling(spec, speed, 0.);
                    // durations are in input frames. simulate the four chassis steps per frame.
                    for (steer, pedal, frames) in [
                        (amplitude, 1., hold),
                        (-amplitude, -1., hold),
                        (amplitude, 0., hold),
                        (-amplitude, 1., hold),
                        (0., 1., 60),
                    ] {
                        for _ in 0..frames * 4 {
                            car.offset = 0.;
                            car.drive(input(steer, pedal), spec, DT);
                            if car.speed * car.speed + car.lateral * car.lateral > 25. {
                                assert!(sideslip(&car) < 16.);
                            }
                        }
                    }
                    assert!(car.yaw.abs() < 0.04 && car.steer == 0. && sideslip(&car) < 4.);
                }
            }
        }
    }
}

#[test]
fn full_steering_can_still_reach_the_cornering_limit_in_either_direction() {
    for spec in [Spec::GT, Spec::FORMULA] {
        for v in [22., 40., 60.] {
            for side in [-1., 1.] {
                let mut car = rolling(spec, v, 0.);
                for _ in 0..240 {
                    car.offset = 0.;
                    car.drive(input(side, 0.), spec, DT);
                }
                let use_of_grip = side * car.ay / spec.grip_at(car.speed);
                assert!(
                    (0.84..1.01).contains(&use_of_grip),
                    "{v} m/s, grip {use_of_grip}"
                );
                assert!(car.yaw * side > 0. && sideslip(&car) < 6.);
            }
        }
    }
}

#[test]
fn lateral_acceleration_builds_promptly_and_matches_the_car_class() {
    // check absolute loads too. a slower rack or weaker grip can mask a spin.
    for (spec, kmh, envelope) in [
        (Spec::GT, 84., 1.25..1.55),
        (Spec::GT, 136., 1.35..1.65),
        (Spec::FORMULA, 290., 4.7..5.4),
    ] {
        let mut car = rolling(spec, kmh / 3.6, 0.);
        let mut peak = 0_f32;
        let mut half = None;
        for step in 1..=240 {
            car.offset = 0.;
            car.drive(input(1., 0.), spec, DT);
            peak = peak.max(car.ay / 9.81);
            if car.ay > 0.5 * spec.grip_at(kmh / 3.6) {
                half.get_or_insert(step as f32 * DT);
            }
        }
        let response = half.expect("never reached half of the lateral grip at turn-in");
        println!("{kmh} km/h, half load in {response:.3} s, peak {peak:.3} g");
        assert!((0.30..0.43).contains(&response));
        assert!(envelope.contains(&peak));
    }
}

#[test]
fn braking_and_power_on_exit_do_not_spin_the_car_before_contact() {
    for spec in [Spec::FORMULA, Spec::GT] {
        let mut approach = Car::grid(0., 0.);
        let mut worst = 0_f32;
        for station in (150..=210).step_by(5) {
            while approach.s < station as f32 {
                approach.drive(input(0., 1.), spec, DT);
            }
            for brake in [0, 40, 80, 120, 160, 200, 240, 280, 320] {
                for hold in [180, 240, 300, 360, 420, 480] {
                    let mut car = approach;
                    for tick in 0..hold + 96 {
                        let steer = if tick < hold { 1. } else { 0. };
                        let pedal = if tick < brake { -1. } else { 1. };
                        car.drive(input(steer, pedal), spec, DT);
                        worst = worst.max(sideslip(&car));
                        assert!(
                            worst < 15.,
                            "{} kg at {station} m, {brake} brake and {hold} steering steps, slip {worst}",
                            spec.mass
                        );
                        contact::resolve(std::slice::from_mut(&mut car), spec);
                        if car.hits > 0 {
                            break;
                        }
                    }
                }
            }
        }
        println!(
            "{} kg, peak sideslip before impact {worst:.2} deg",
            spec.mass
        );
    }
}

#[test]
fn a_modest_rear_slide_is_recoverable_with_the_wheel_centred() {
    for spec in [Spec::FORMULA, Spec::GT] {
        for v in [15., 27., 40., 50., 65.] {
            for pedal in [-0.5, 0., 0.5, 1.] {
                for side in [-1., 1.] {
                    let mut car = rolling(spec, v, 0.);
                    car.lateral = -side * 0.17 * v;
                    car.yaw = side * 0.5;
                    for _ in 0..240 {
                        car.offset = 0.;
                        car.drive(input(0., pedal), spec, DT);
                        assert_eq!(car.wheel, 0.);
                        assert!(sideslip(&car) < 15.);
                    }
                    assert!(car.yaw.abs() < 0.1 && sideslip(&car) < 4.);
                }
            }
        }
    }
}

#[test]
fn gravel_slows_both_classes_in_proportion_to_exposure_and_allows_rejoining() {
    for (spec, gear) in [(Spec::FORMULA, 7), (Spec::GT, 5)] {
        let entry = 224. / 3.6;
        let run = |offset| {
            let mut car = rolling(spec, entry, offset);
            car.gear = gear;
            let mut gate = None;
            for step in 0..240 {
                let before = car.s;
                car.drive(input(0., 1.), spec, DT);
                contact::resolve(std::slice::from_mut(&mut car), spec);
                assert_eq!(car.hits, 0);
                if before < 50. && car.s >= 50. {
                    gate = Some((step as f32 + (50. - before) / (car.s - before)) * DT);
                }
            }
            (car, gate.expect("failed to reach the 50 m timing gate"))
        };
        let (clean, baseline) = run(0.);
        assert!(clean.speed > entry);
        for side in [-1., 1.] {
            let (two, partial) = run(8.75 * side);
            let (four, deep) = run(10.64 * side);
            assert!(four.speed < two.speed && two.speed < entry);
            assert!(deep > partial + 0.03 && partial > baseline + 0.03);
            assert!(four.gravel > 0.99 && clean.gravel == 0.);
            println!("50 m splits in seconds {baseline:.3}, {partial:.3}, {deep:.3}");
            println!(
                "{} kg, side {side}, km/h after 1 s, tarmac {:.2}, two wheels {:.2}, deep gravel {:.2}",
                spec.mass,
                clean.speed * 3.6,
                two.speed * 3.6,
                four.speed * 3.6
            );
            let mut car = Car::grid(0., 10.6 * side);
            for _ in 0..1200 {
                car.drive(input(-side * 0.65, 1.), spec, DT);
                contact::resolve(std::slice::from_mut(&mut car), spec);
                if car.offset.abs() < 6.5 {
                    break;
                }
            }
            assert!(car.offset.abs() < 6.5 && car.speed > 3. && car.hits == 0);
        }
    }
}

#[test]
fn uneven_grip_during_braking_does_not_turn_a_straight_stop_into_a_spin() {
    for spec in [Spec::GT, Spec::FORMULA] {
        for offset in [8.6, 9.45, 10., 10.2, 10.4] {
            for side in [-1., 1.] {
                for pedal in [-1., -0.6, -0.3] {
                    for speed in [35., 55., 75.] {
                        let mut car = rolling(spec, speed, side * offset);
                        for _ in 0..1200 {
                            car.drive(input(0., pedal), spec, DT);
                            assert_eq!(car.steer, 0.);
                            if car.speed * car.speed + car.lateral * car.lateral < 25. {
                                break;
                            }
                            assert!(
                                sideslip(&car) < 10.,
                                "{} kg, {speed} m/s, offset {offset}, {side}, pedal {pedal}, slip {}",
                                spec.mass,
                                sideslip(&car)
                            );
                            contact::resolve(std::slice::from_mut(&mut car), spec);
                            if car.hits > 0 {
                                break;
                            }
                        }
                    }
                }
            }
        }
    }
}

#[test]
fn production_cars_meet_their_straight_line_targets() {
    let mut failures = 0;
    for (model, expected, stop) in [
        (Model::Gt3, 3.4, 29.0..34.5),
        (Model::Touring, 3.4, 29.0..35.0),
        (Model::M3, 3.9, 31.0..37.5),
        (Model::G63, 4.5, 38.0..45.0),
    ] {
        let spec = model.spec();
        let mut car = Car::grid(0., 0.);
        let mut launch = 0.;
        let mut double = 0.;
        let mut intermediate = 0.;
        let mut shifts = 0;
        for i in 1..=240 * 95 {
            car.s = 0.;
            car.relative = 0.;
            let before = car.gear;
            car.drive(input(0., 1.), spec, DT);
            if car.gear != before {
                assert_eq!(car.gear, before + 1);
                shifts += 1;
            }
            if launch == 0. && car.speed >= 100. / 3.6 {
                launch = i as f32 * DT;
            }
            if intermediate == 0. && car.speed >= 160. / 3.6 {
                intermediate = i as f32 * DT;
            }
            if double == 0. && car.speed >= 200. / 3.6 {
                double = i as f32 * DT;
            }
        }
        let distance = stopping_distance(spec, 100., 0.);
        println!(
            "{model:?} 0-100 {launch:.2} s, 0-160 {intermediate:.2} s, 0-200 {double:.2} s, 100-0 {distance:.2} m, max {:.1} km/h in gear {}",
            car.speed * 3.6,
            car.gear
        );
        let upper = match model {
            Model::Gt3 | Model::Touring => {
                (double - 10.8).abs() < 0.5 && (intermediate - 7.).abs() < 0.3
            }
            Model::M3 => (double - 12.5).abs() < 0.5,
            _ => double > launch && double < 22.,
        };
        if !(stop.contains(&distance)
            && (expected - launch).abs() <= 0.24
            && upper
            && car.speed <= spec.max
            && car.speed > spec.max - 1.5
            && shifts >= 4)
        {
            failures += 1;
        }
    }
    assert_eq!(failures, 0);
}

#[test]
fn short_corrections_leave_room_for_the_next_input() {
    for model in Model::ALL {
        let spec = model.spec();
        for kmh in [75., 140., 200.] {
            for sign in [-1., 1.] {
                let mut car = rolling(spec, kmh / 3.6, 0.);
                let begin = car.heading();
                for tick in 0..168 {
                    let demand = if tick < 24 { sign } else { 0. };
                    car.drive(input(demand, 0.), spec, DT);
                }
                let change = (car.heading() - begin).to_degrees() * sign;
                println!("{model:?} {kmh} km/h, 100 ms tap, {change:.2} degrees");
                assert!((0.1..3.0).contains(&change));
                assert!(car.steer == 0. && car.yaw.abs() < 0.035);
            }
        }
    }
}
