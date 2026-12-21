use crate::contact;
use crate::course::Circuit;
use crate::vehicle::{Car, Controls, Spec};

pub const HZ: u32 = 60;
pub const LAPS: u32 = 2;
pub const SECTORS: u32 = 3;

pub fn steering(wheel: f32) -> f32 {
    wheel * (0.62 + 0.38 * wheel.abs())
}

pub fn grid_car(course: &Circuit, row: usize, side: f32) -> Car {
    let s = if course.start > 0. {
        course.start - 3. - 8. * row as f32
    } else {
        -5. * row as f32
    };
    let mut car = Car::grid(s, side);
    car.venue = course.id;
    car
}

// both the local game and the race server integrate the same four substeps.
// only input selection and which drivers need sector clocks differ.
pub fn advance(
    cars: &mut [Car],
    controls: &[Controls],
    spec: Spec,
    elapsed: f32,
    splits: &mut [usize],
    mut cross: impl FnMut(usize, usize, f32),
) {
    let course = cars[0].circuit();
    let finish = course.length() * LAPS as f32;
    let dt = 1. / HZ as f32 / 4.;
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
                if *index < (LAPS * SECTORS) as usize {
                    let end = course.split(*index);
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
