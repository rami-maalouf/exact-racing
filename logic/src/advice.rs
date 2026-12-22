use crate::line::traction;
use crate::models::Model;
use crate::vehicle::Car;
#[cfg(test)]
use crate::vehicle::Spec;

// read-only forecast. it has no access to controls, opponent decisions or the race clock.
pub struct Panel {
    pub s: f32,
    pub offset: f32,
    pub limit: f32,
    pub pressure: f32,
}

pub(crate) fn forecast(player: Car, model: impl Into<Model>) -> impl Iterator<Item = Panel> {
    let course = player.circuit();
    let model = model.into();
    let line = course.plan(model);
    let spec = model.spec();
    let first = (player.s / 4.).floor() * 4.;
    let mut speed = (player.speed * player.speed + player.lateral * player.lateral).sqrt();
    (0..48).map(move |i| {
        let s = first + i as f32 * 4.;
        let here = line.at(s);
        let next = line.at(s + 4.);
        // estimate distance travelled between the two panels on the chosen line.
        let across = next.offset - here.offset;
        let road = course.at(s + 2.);
        let spec = spec.on_path(road, (here.offset + next.offset) * 0.5, speed, here.curve);
        let along = 4. * road.scale((here.offset + next.offset) * 0.5);
        let ds = (along * along + across * across).sqrt();
        let coast = spec.resistance(speed) + road.uphill();
        let decel = (here.speed * here.speed - next.speed * next.speed) / (2. * ds);
        let drop = (decel - coast).max(0.);
        let difference = speed - here.speed;
        let phase = ((difference + 2.) / 2.).clamp(0., 1.);
        let correction = difference.max(0.) / 0.55;
        let pressure = if s < 2. * course.length() {
            spec.brake_input(speed, phase * (drop + correction))
        } else {
            0.
        };
        // carry the current throttle ahead until the braking zone. on a braking
        // trajectory, sample the required pressure anew as speed comes off.
        let remaining = ((s + 4. - player.s) * 0.25).clamp(0., 1.);
        let ay = here.curve * speed * speed + road.cross_slope();
        let power = (player.throttle * spec.thrust(speed)).min(traction(spec, speed, ay, false));
        let accel = if difference >= 0. && decel > 0. {
            -decel
        } else if player.brake > 0. {
            0.
        } else {
            power - coast - spec.scrub(speed, ay)
        };
        speed = (speed * speed + 2. * ds * remaining * accel)
            .max(0.)
            .sqrt()
            .min(spec.max);
        Panel {
            s,
            offset: here.offset,
            limit: here.speed,
            pressure,
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tile_pressure_relaxes_as_the_driver_sheds_speed() {
        for formula in [false, true] {
            let mut car = Car::grid(116., 0.);
            car.speed = 0.9
                * if formula {
                    Spec::FORMULA.max
                } else {
                    Spec::GT.max
                };
            car.throttle = 1.;
            let high = forecast(car, formula).collect::<Vec<_>>();
            car.speed = 16.;
            car.throttle = 0.;
            car.brake = 0.8;
            let low = forecast(car, formula).collect::<Vec<_>>();
            assert!(high.iter().any(|p| p.pressure > 0.65));
            for (fast, slow) in high.iter().zip(low) {
                assert_eq!(fast.s, slow.s);
                assert_eq!(fast.limit, slow.limit);
                assert_eq!(fast.offset, slow.offset);
                assert_eq!(slow.pressure, 0.);
                assert!((0.0..=1.0).contains(&fast.pressure));
            }
        }
    }
}
