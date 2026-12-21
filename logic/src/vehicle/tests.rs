use super::*;
use crate::contact;

const DT: f32 = 1. / 240.;

#[test]
fn hard_braking_loads_the_front_axle_and_consumes_cornering_grip() {
    for spec in [Spec::GT, Spec::FORMULA] {
        let v = 45.;
        let normal = spec.loads(v, 0., 0.);
        let braking = spec.loads(v, -13., 0.);
        assert!(braking.front > normal.front && braking.rear < normal.rear);
        let limit = normal.front;
        let (fx, fy, _) = tyre(v, 5., -limit, limit, spec.front_peak(), true);
        let (_, free, _) = tyre(v, 5., 0., limit, spec.front_peak(), true);
        assert!(fx < 0. && fy < 0. && fy.abs() < free.abs());
        assert!(fx * fx + fy * fy <= limit * limit + 0.0001);
        let (_, slide, _) = tyre(v, 22., 0., limit, spec.front_peak(), true);
        assert!(slide.abs() < free.abs());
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
        assert!((0.5..6.).contains(&change));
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
    assert!(mixed > 1.45 * gt && gravel > 1.45 * gt);
}

#[test]
fn formula_mid_braking_times_stay_within_the_reference_range() {
    // enter already braking so the comparison does not include reaction time.
    for (from, to, window) in [(260., 140., 0.93..1.10), (280., 120., 1.25..1.53)] {
        let mut car = rolling(Spec::FORMULA, 300. / 3.6, 0.);
        let mut time = 0.;
        let mut distance = 0.;
        for _ in 0..720 {
            let before = car.speed;
            car.offset = 0.;
            car.drive(input(0., -1.), Spec::FORMULA, DT);
            // linearly interpolate the two speed crossings inside each step.
            let a = before.min(from / 3.6);
            let b = car.speed.max(to / 3.6);
            if a > b {
                let elapsed = (a - b) / (before - car.speed) * DT;
                time += elapsed;
                distance += 0.5 * (a + b) * elapsed;
            }
            if car.speed <= to / 3.6 {
                break;
            }
        }
        println!("{from} to {to} km/h in {time:.3} s over {distance:.2} m");
        assert!(car.speed <= to / 3.6 && window.contains(&time));
    }
}

fn rolling(spec: Spec, speed: f32, offset: f32) -> Car {
    let mut car = Car::grid(0., offset);
    car.speed = speed;
    car.gear = 1 + spec
        .gear_limits
        .iter()
        .filter(|&&limit| speed > 0.97 * limit)
        .count() as u8;
    car
}

fn input(steer: f32, pedal: f32) -> Controls {
    Controls {
        steer,
        pedal,
        reverse: false,
    }
}

fn sideslip(car: &Car) -> f32 {
    math::atan2(car.lateral, car.speed).abs().to_degrees()
}

#[test]
fn every_tyre_stays_inside_its_friction_circle() {
    for front in [true, false] {
        for vx in [-10., 0., 10., 60.] {
            for vy in [-16., -2., 0., 2., 16.] {
                for demand in [-12., -3., 0., 3., 12.] {
                    for grip in [0.03, 4., 18.] {
                        let (fx, fy, _) = tyre(vx, vy, demand, grip, 0.1, front);
                        assert!(fx * fx + fy * fy <= grip * grip + 0.0001);
                        assert!(vy * fy <= 0. && demand * fx >= 0.);
                    }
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
        assert!((0.1..0.3).contains(&response));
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
                        assert!(worst < 15., "{} kg at {station} m, {brake} brake and {hold} steering steps, slip {worst}", spec.mass);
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
