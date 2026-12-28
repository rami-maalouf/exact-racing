use crate::contact;
use crate::course::Circuit;
use crate::vehicle::{Car, Controls, Spec};

pub const HZ: u32 = 60;
pub const LAPS: u32 = 2;
pub const SECTORS: u32 = 3;

pub fn steering(wheel: f32) -> f32 {
    wheel * (0.62 + 0.38 * wheel.abs())
}

impl Controls {
    pub(crate) fn player(steer: f32, pedal: f32, aids: crate::Aids) -> Self {
        Self { steer, pedal, reverse: pedal < 0., aids, ..Self::default() }
    }
}

impl Car {
    // sample once per tick, before the four physics steps. give the driver
    // a moment to release the brake at a stop without backing up.
    pub(crate) fn player_controls(&mut self, mut input: Controls) -> Controls {
        let stopped = self.speed.abs() < 0.1;
        let backing = self.gear == 0;
        if input.reverse && !backing && stopped {
            self.reverse_ticks += 1;
        } else {
            self.reverse_ticks = 0;
        }
        // a room braking an unattended car never requests reverse.
        if input.pedal < 0. && !input.reverse {
            return input;
        }
        input.reverse = if backing {
            !stopped || input.pedal <= 0.
        } else {
            self.reverse_ticks >= HZ / 5
        };
        // in reverse the brake supplies power and gas slows the car first.
        if input.reverse {
            input.pedal = -input.pedal;
        }
        input
    }
}

pub fn grid_car(course: &Circuit, spec: Spec, row: usize, side: f32) -> Car {
    // on costa aurelia the first row stands on the line itself, and the rows are closer.
    let s = if course.id == 0 {
        -5. * row as f32
    } else {
        course.start - 3. - 8. * row as f32
    };
    let mut car = Car::grid(s, side);
    car.venue = course.id;
    car.prepare(spec);
    car
}

// a car punches a hole in the air that closes over the next few lengths. the
// driver behind loses drag on the straight and downforce in the corner.
fn draft(cars: &mut [Car], spec: Spec, dt: f32) {
    let lap = cars[0].circuit().length();
    // wings and diffusers leave a stronger wake than a road car's body.
    let wing = (spec.downforce / (spec.downforce + 0.0012)).min(1.);
    for i in 0..cars.len() {
        let car = cars[i];
        let mut wake = 0_f32;
        for (j, ahead) in cars.iter().enumerate() {
            if i == j || ahead.finish > 0. {
                continue;
            }
            let distance = (ahead.s - car.s).rem_euclid(lap) - 2. * spec.half_length;
            if !(-0.5..70.).contains(&distance) {
                continue;
            }
            let apart = distance.max(0.) / 24.;
            let reach = 1. / (1. + apart * apart);
            let across = (ahead.offset - car.offset) / (1.7 + 0.03 * distance.max(0.));
            let moving = ((ahead.speed - 15.) / 20.).clamp(0., 1.);
            wake = wake.max(reach * moving * (1. - 0.25 * across * across).max(0.));
        }
        let ease = (6. * dt).min(1.);
        let car = &mut cars[i].chassis;
        car.tow += ((0.2 + 0.1 * wing) * wake - car.tow) * ease;
        car.wash += (0.16 * wing * wake - car.wash) * ease;
    }
}

// both the local game and the race server integrate the same four substeps.
// only input selection and which drivers need sector clocks differ.
pub fn advance(
    cars: &mut [Car],
    controls: &[Controls],
    spec: Spec,
    elapsed: f32,
    laps: u32,
    splits: &mut [usize],
    mut cross: impl FnMut(usize, usize, f32),
) {
    let course = cars[0].circuit();
    let finish = course.length() * laps as f32;
    let dt = 1. / HZ as f32 / 4.;
    draft(cars, spec, 1. / HZ as f32);
    for substep in 0..4 {
        for (i, car) in cars.iter_mut().enumerate() {
            if car.finish > 0. {
                car.s += car.speed * dt;
                car.speed = (car.speed - 3. * dt).max(0.);
                car.offset *= 0.995;
                continue;
            }
            let old = car.s;
            car.drive(controls[i], spec, dt);
            // sample time from actual travel, never from penetration correction.
            let crossed = |at: f32| {
                elapsed - (4 - substep) as f32 * dt
                    + dt * ((at - old) / (car.s - old).max(0.001)).clamp(0., 1.)
            };
            if let Some(index) = splits.get_mut(i) {
                if *index < (laps * SECTORS) as usize {
                    // use exactly the same rounded distance for the final split and the flag.
                    let end = if *index + 1 == (laps * SECTORS) as usize {
                        finish
                    } else {
                        course.split(*index)
                    };
                    if car.s >= end && car.s > old {
                        cross(i, *index, crossed(end));
                        *index += 1;
                    }
                }
            }
            if car.s >= finish && car.s > old {
                car.finish = crossed(finish);
            }
        }
        contact::resolve(cars, spec);
    }
}
