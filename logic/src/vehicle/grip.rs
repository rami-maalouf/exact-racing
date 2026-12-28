// what the four tyres, springs and electronics have to do, whatever the
// numbers in the model become.
use super::*;
use crate::chassis::curve;
use crate::models::Model;

const DT: f32 = 1. / 240.;

fn rolling(spec: Spec, kmh: f32) -> Car {
    let mut car = Car::grid(0., 0.);
    car.prepare(spec);
    car.speed = kmh / 3.6;
    car.chassis.spin = [car.speed; 4];
    car.gear = 1 + spec
        .gear_limits
        .iter()
        .filter(|&&limit| car.speed > UPSHIFT * limit)
        .count() as u8;
    car.gear = car.gear.min(spec.gear_limits.len() as u8);
    car
}

fn hold(car: &mut Car, spec: Spec, controls: Controls, seconds: f32, mut each: impl FnMut(&Car)) {
    for _ in 0..(seconds / DT) as usize {
        // stay on one piece of road, so only the car changes.
        car.s = 0.;
        car.offset = 0.;
        car.drive(controls, spec, DT);
        each(car);
    }
}

fn pedal(pedal: f32, aids: Aids) -> Controls {
    Controls {
        pedal,
        aids,
        ..Controls::default()
    }
}

#[test]
fn tyre_force_rises_to_one_peak_and_then_falls() {
    let mut last = 0.;
    for step in 1..=100 {
        let force = curve(step as f32 / 100., 0.3);
        assert!(force > last);
        last = force;
    }
    assert!((last - 1.).abs() < 1e-6);
    for step in 101..800 {
        let force = curve(step as f32 / 100., 0.3);
        assert!(force < last && force > 0.7);
        last = force;
    }
}

#[test]
fn only_a_car_without_aids_can_lock_its_wheels() {
    for model in Model::ALL {
        let spec = model.spec();
        let stop = |aids| {
            let mut car = rolling(spec, 160.);
            let (mut slowest, mut metres) = (1_f32, 0.);
            while car.speed > 5. {
                hold(&mut car, spec, pedal(-1., aids), DT * 1.5, |car| {
                    metres += car.speed * DT;
                    slowest = slowest.min(car.chassis.spin[0] / car.speed);
                });
            }
            (slowest, metres)
        };
        let (rolling, standard) = stop(Aids::Standard);
        let (locked, off) = stop(Aids::Off);
        println!(
            "{model:?} slowest front tread {rolling:.2} with abs, {locked:.2} without. {standard:.1} m and {off:.1} m"
        );
        assert!(rolling > 0.8);
        assert!(locked < 0.2);
        // a locked tyre slides, so it stops the car later.
        assert!(off > 1.03 * standard);
    }
}

#[test]
fn a_locked_wheel_turns_again_when_the_driver_eases_off() {
    let spec = Model::Gt3.spec();
    let mut car = rolling(spec, 180.);
    hold(&mut car, spec, pedal(-1., Aids::Off), 0.6, |_| {});
    assert!(car.chassis.spin[0] < 0.3 * car.speed);
    hold(&mut car, spec, pedal(-0.3, Aids::Off), 0.3, |_| {});
    assert!(car.chassis.spin[0] > 0.9 * car.speed);
}

#[test]
fn full_throttle_spins_the_driven_wheels_only_without_aids() {
    for model in [Model::Vector, Model::Formula, Model::Gt3, Model::M3] {
        let spec = model.spec();
        let launch = |aids| {
            let mut car = rolling(spec, 25.);
            let mut worst = 0_f32;
            hold(&mut car, spec, pedal(1., aids), 1.5, |car| {
                worst = worst.max(car.chassis.slip[2])
            });
            (worst, car.speed)
        };
        let (held, quick) = launch(Aids::Standard);
        let (spun, slow) = launch(Aids::Off);
        println!("{model:?} rear slip {held:.2} and {spun:.2}, {quick:.1} m/s and {slow:.1} m/s");
        assert!(held < 1.05);
        assert!(spun > 3. * held);
        assert!(quick > slow - 0.4);
    }
}

#[test]
fn braking_moves_load_forward_and_cornering_moves_it_outside() {
    for model in Model::ALL {
        let spec = model.spec();
        let mut still = rolling(spec, 120.);
        hold(&mut still, spec, pedal(0.1, Aids::Standard), 0.8, |_| {});
        let mut braking = rolling(spec, 160.);
        hold(&mut braking, spec, pedal(-1., Aids::Standard), 0.6, |_| {});
        let front = |car: &Car| {
            let [a, b, c, d] = car.chassis.load;
            (a + b) / (a + b + c + d)
        };
        assert!(front(&braking) > front(&still) + 0.06);
        assert!(braking.chassis.pitch[0] < -4.);

        let mut right = rolling(spec, 120.);
        hold(
            &mut right,
            spec,
            Controls {
                steer: 1.,
                ..pedal(0.2, Aids::Standard)
            },
            1.,
            |_| {},
        );
        let [left, inside, ..] = right.chassis.load;
        assert!(right.ay > 5. && left > 1.5 * inside);
    }
}

#[test]
fn the_wheel_moves_smoothly_and_slower_at_speed() {
    let spec = Model::Gt3.spec();
    let turn = |kmh: f32| {
        let mut car = rolling(spec, kmh);
        let (mut last, mut rate, mut time, mut jerk) = (0., 0., 0., 0_f32);
        while car.steer < 0.98 && time < 2. {
            hold(
                &mut car,
                spec,
                Controls {
                    steer: 1.,
                    ..pedal(0., Aids::Standard)
                },
                DT * 1.5,
                |_| {},
            );
            let now = (car.steer - last) / DT;
            jerk = jerk.max((now - rate).abs());
            (last, rate) = (car.steer, now);
            time += DT;
        }
        (time, jerk, car.wheel)
    };
    let (slow, first, wide) = turn(50.);
    let (fast, _, narrow) = turn(230.);
    println!(
        "full lock in {slow:.3} s at 50 km/h and {fast:.3} s at 230 km/h, {wide:.3} and {narrow:.3} rad"
    );
    assert!(slow > 0.1 && fast > slow);
    assert!(wide > 2. * narrow);
    // a key press never jumps to its full rate in one step.
    assert!(first < 1.2);
}

#[test]
fn keyboard_turns_build_progressively_and_a_reversal_crosses_centre() {
    for model in Model::ALL {
        let spec = model.spec();
        for (kmh, half, near, formula_at_200ms) in [
            (60., 0.22..0.27, 0.36..0.42, 0.40..0.42),
            (150., 0.28..0.32, 0.44..0.50, 0.31..0.32),
            (250., 0.35..0.40, 0.58..0.65, 0.21..0.22),
        ] {
            if kmh > spec.max * 3.6 {
                continue;
            }
            let mut car = rolling(spec, kmh);
            let turn = |steer| Controls {
                steer,
                ..pedal(0., Aids::Standard)
            };
            let mut press = [0.; 45];
            let mut jerk = 0_f32;
            let mut last = car.ay;
            for steer in &mut press {
                hold(&mut car, spec, turn(1.), 4. * DT, |_| {});
                *steer = car.steer;
                jerk = jerk.max((car.ay - last).abs() * 60.);
                last = car.ay;
            }
            let time = |target| (1 + press.iter().position(|x| *x >= target).unwrap()) as f32 / 60.;
            println!(
                "{model:?} {kmh} half {:.3} near {:.3} jerk {jerk:.1}",
                time(0.5),
                time(0.9)
            );
            assert!(half.contains(&time(0.5)) && near.contains(&time(0.9)));
            assert!(press[0] > 0. && press[0] < 0.005 && press[5] < 0.11);
            assert!(press.windows(2).all(|pair| pair[1] >= pair[0]));
            if model == Model::Formula {
                assert!(formula_at_200ms.contains(&press[11]), "{kmh} km/h: {}", press[11]);
                assert!(jerk < if kmh < 200. { 80. } else { 100. });
            }
            hold(&mut car, spec, turn(-1.), 0.21, |_| {});
            assert!((-0.16..0.).contains(&car.steer));
            hold(&mut car, spec, turn(-1.), 0.75, |_| {});
            assert_eq!(car.steer, -1.);
        }
    }
}

#[test]
fn releasing_the_key_centres_the_wheel_without_overshoot() {
    let spec = Model::Formula.spec();
    let mut car = rolling(spec, 140.);
    hold(
        &mut car,
        spec,
        Controls {
            steer: 1.,
            ..pedal(0.3, Aids::Standard)
        },
        0.6,
        |_| {},
    );
    let mut last = car.steer;
    hold(&mut car, spec, pedal(0.3, Aids::Standard), 0.6, |car| {
        assert!(car.steer <= last && car.steer >= 0.);
        last = car.steer;
    });
    assert_eq!(car.steer, 0.);
}

#[test]
fn tyres_have_a_temperature_window_and_brakes_glow_under_load() {
    for model in Model::ALL {
        let spec = model.spec();
        let [low, high] = spec.window();
        assert_eq!(spec.heat_grip(0.5 * (low + high)), 1.);
        assert!(spec.heat_grip(low - 40.) < 0.97 && spec.heat_grip(high + 40.) < 0.94);

        let mut car = rolling(spec, 180.);
        let before = car.chassis;
        hold(&mut car, spec, pedal(-1., Aids::Standard), 1., |_| {});
        assert!(car.chassis.disc[0] > before.disc[0] + 60.);
        assert!(car.chassis.disc[0] > car.chassis.disc[2]);
        // passing air cools a rolling tyre, so compare with one that coasts.
        let mut coast = rolling(spec, 180.);
        hold(&mut coast, spec, pedal(0., Aids::Standard), 1., |_| {});
        assert!(car.chassis.surface[0] > coast.chassis.surface[0] + 2.);
        assert!(car.chassis.wear[0] > 0.);
    }
}

#[test]
fn holding_the_brake_reverses_only_after_stopping_and_gas_drives_forward_again() {
    for model in Model::ALL {
        let spec = model.spec();
        let mut car = rolling(spec, 45.);
        let mut tick = |pressure| {
            let input = car.player_controls(Controls::player(0., pressure, Aids::Standard));
            hold(&mut car, spec, input, 4. * DT, |_| {});
            car
        };
        let mut c = tick(-1.);
        assert!(c.brake > 0. && c.throttle == 0.);
        for _ in 0..180 {
            if c.speed == 0. {
                break;
            }
            c = tick(-1.);
            assert_ne!(c.gear, 0, "{model:?}");
        }
        assert_eq!(c.speed, 0., "{model:?}");
        for _ in 0..6 {
            assert_eq!(tick(-1.).gear, 1);
        }
        assert_eq!(tick(0.).gear, 1);
        for _ in 0..6 {
            assert_eq!(tick(-0.6).gear, 1);
        }
        for _ in 0..60 {
            c = tick(-0.6);
        }
        assert!(c.speed < -1. && c.gear == 0, "{model:?}");
        assert_eq!((c.throttle, c.brake), (0.6, 0.));
        assert_eq!(tick(0.).throttle, 0.);
        assert_eq!(tick(1.).brake, 1.);
        for _ in 0..120 {
            c = tick(1.);
        }
        assert!(c.speed > 1. && c.gear > 0, "{model:?}");
    }
}

#[test]
fn a_snapshot_carries_every_wheel_and_spring() {
    let mut chassis = Chassis::default();
    for (index, word) in chassis.words().into_iter().enumerate() {
        *word = index as f32 + 1.;
    }
    let mut copy = Chassis::default();
    for (to, from) in copy.words().into_iter().zip(chassis.words()) {
        *to = *from;
    }
    assert_eq!(copy, chassis);
    let words = std::mem::size_of::<Chassis>() / std::mem::size_of::<f32>();
    assert_eq!(words, Chassis::WORDS);
}

#[test]
fn a_feathered_throttle_in_a_corner_does_not_hunt_between_gears() {
    for model in Model::ALL {
        let spec = model.spec();
        for kmh in [70., 110., 150.] {
            let mut car = rolling(spec, kmh);
            let warm = Controls { steer: 0.35, ..pedal(1., Aids::Standard) };
            hold(&mut car, spec, warm, 0.5, |_| {});
            let (mut last, mut direction, mut undone) = (car.gear, 0, 0);
            for beat in 0..12 {
                let throttle = if beat % 2 == 0 { 0.25 } else { 0.95 };
                let input = Controls { steer: 0.35, ..pedal(throttle, Aids::Standard) };
                hold(&mut car, spec, input, 0.3, |car| {
                    let step = (car.gear as i32 - last as i32).signum();
                    undone += (step != 0 && step == -direction) as i32;
                    if step != 0 {
                        direction = step;
                    }
                    last = car.gear;
                });
            }
            assert!(undone <= 1, "{model:?} at {kmh}: {undone} changes undone");
        }
    }
}
