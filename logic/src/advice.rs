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

pub(crate) fn forecast(player: Car, model: impl Into<Model>, laps: u32) -> impl Iterator<Item = Panel> {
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
        let (limit, slower) = (line.limit(s), line.limit(s + 4.));
        let decel = (limit * limit - slower * slower) / (2. * ds);
        let drop = (decel - coast).max(0.);
        let difference = speed - limit;
        let phase = (difference + 1.).clamp(0., 1.);
        let correction = difference.max(0.) / 0.55;
        let pressure = if s < laps as f32 * course.length() {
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
            limit,
            pressure,
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::course::Circuit;
    use crate::field;
    use crate::track::CIRCUITS;
    use std::sync::Mutex;

    // the circuits side by side.
    fn everywhere(work: impl Fn(&'static Circuit, Model) + Sync) {
        std::thread::scope(|threads| {
            for course in CIRCUITS.iter() {
                let work = &work;
                threads.spawn(move || Model::ALL.map(|model| work(course, model)));
            }
        });
    }

    #[test]
    fn the_guide_brakes_later_than_the_rivals_and_meets_their_speed_in_each_bend() {
        everywhere(|course, model| {
            let line = course.plan(model);
            let (mut later, n) = (0_f32, course.rows.len());
            for i in 0..n {
                let s = i as f32 * course.step;
                let (plan, next) = (line.at(s).speed, line.at(s + course.step).speed);
                let limit = line.limit(s);
                assert!(limit > plan - 0.001 && limit <= model.spec().max);
                assert!(next < plan || limit < plan + 0.01, "{} {}: {s}", course.key, model.id());
                later = later.max(limit - plan);
            }
            assert!((0.5..12.).contains(&later), "{} {}: {later}", course.key, model.id());
        });
    }

    fn tick(car: &mut [Car; 1], model: Model, pedal: Option<f32>) {
        let (spec, line) = (model.spec(), car[0].circuit().plan(model));
        let mut controls = car[0].controller(line, spec, 1., &car[..], 0);
        controls.pedal = pedal.unwrap_or(controls.pedal);
        field::advance(car, &[controls], spec, 0., field::LAPS, &mut [], |_, _, _| {});
    }

    // flat out to a place, and there the whole brake until the car is as slow as the plan. says how long the way to the end
    // took, or nothing when a wheel left the road and its kerb.
    fn stop(start: Car, model: Model, brake: Option<f32>, end: f32) -> Option<f32> {
        let (mut car, spec) = ([start], model.spec());
        let line = start.circuit().plan(model);
        let (mut slow, mut time) = (brake.is_none(), 0.);
        while car[0].s < end {
            let Car { s, speed, .. } = car[0];
            let begun = brake.is_some_and(|place| s >= place);
            slow |= begun && speed <= line.at(s + 0.1 * speed).speed;
            tick(&mut car, model, (!slow).then_some(if begun { -1. } else { 1. }));
            time += 1. / field::HZ as f32;
            let (road, d) = (car[0].road(), car[0].offset);
            let edge = road.half + road.side(d).kerb.min(1.3) + 0.25;
            if d.abs() + spec.half_track > edge || car[0].impact > 0. || time > 40. {
                return None;
            }
        }
        Some(time)
    }

    // every place of a lap where a driver has to brake hard: how far the first orange tile lies behind the place where the
    // rivals brake, and what a person wins or loses who presses the whole brake so many metres after that tile.
    fn zones(course: &'static Circuit, model: Model, delays: &[f32]) -> Vec<(f32, Vec<Option<f32>>)> {
        let line = course.plan(model);
        let plan = |s: f32| line.at(s).speed;
        let mut car = [field::grid_car(course, model.spec(), 0, 0.)];
        let (mut from, mut zones) = (0., vec![]);
        while car[0].s < course.start + course.length() {
            tick(&mut car, model, None);
            let start = car[0];
            let Car { s, speed, throttle, .. } = start;
            if s < from || speed < 35. || plan(s + 30.) > 0.93 * speed || throttle < 0.5 {
                continue;
            }
            from = s + 120.;
            let (mut flat, mut tile, mut rivals) = ([start], None, None);
            while flat[0].s < s + 90. && (tile.is_none() || rivals.is_none()) {
                let now = flat[0];
                if now.speed >= plan(now.s) {
                    rivals.get_or_insert(now.s);
                }
                // the tile right before the car. deck/drive.js paints it orange from here on.
                let near = forecast(now, model, field::LAPS).find(|p| p.s >= now.s + 0.06 * now.speed);
                if near.is_some_and(|panel| panel.pressure > 0.4) {
                    tile.get_or_insert(now.s);
                }
                tick(&mut flat, model, Some(1.));
            }
            let (Some(tile), Some(rivals)) = (tile, rivals) else {
                continue;
            };
            let end = s + 500.;
            if let Some(usual) = stop(start, model, None, end) {
                let late = delays.iter().map(|d| stop(start, model, Some(tile + d), end));
                zones.push((tile - rivals, late.map(|time| time.map(|t| t - usual)).collect()));
            }
        }
        zones
    }

    #[test]
    fn who_brakes_hard_at_the_first_orange_tile_stays_on_the_road() {
        let count = Mutex::new([0; 2]);
        everywhere(|course, model| {
            for (_, times) in zones(course, model, &[0.]) {
                let mut count = count.lock().unwrap();
                count[0] += 1;
                count[1] += times[0].is_some() as usize;
            }
        });
        let [all, held] = count.into_inner().unwrap();
        println!("{held} of {all} braking zones");
        assert!(all > 300 && held as f32 >= 0.99 * all as f32);
    }

    // the table of docs/handling.md.
    #[test]
    #[ignore = "every braking zone with seven drivers, run with bun run test:guide"]
    fn measure_every_braking_zone() {
        let delays = [0., 4., 8., 12., 16., 24.];
        let rows = Mutex::new(vec![]);
        everywhere(|course, model| {
            let zones = zones(course, model, &delays);
            rows.lock().unwrap().extend(zones.into_iter().map(|zone| (course.key.as_str(), model, zone)));
        });
        let rows = rows.into_inner().unwrap();
        for model in Model::ALL {
            for coast in [true, false] {
                let mine = rows.iter().filter(|(key, car, _)| *car == model && (*key == "aurelia") == coast);
                let mine: Vec<_> = mine.map(|(_, _, zone)| zone).collect();
                let n = mine.len() as f32;
                let tile = mine.iter().map(|zone| zone.0).sum::<f32>() / n;
                let place = if coast { "aurelia" } else { "the others" };
                print!("{:8} {place:10} {n:3} zones, tile {tile:+.1} m", model.id());
                for (k, delay) in delays.iter().enumerate() {
                    let held: Vec<f32> = mine.iter().filter_map(|zone| zone.1[k]).collect();
                    let share = 100. * held.len() as f32 / n;
                    let won = held.iter().sum::<f32>() / held.len().max(1) as f32;
                    print!(" | {delay:.0} m {share:.0}% {won:+.2} s");
                }
                println!();
            }
        }
    }

    #[test]
    fn tile_pressure_relaxes_as_the_driver_sheds_speed() {
        for formula in [false, true] {
            let mut car = Car::grid(1700., 0.);
            car.speed = 0.9
                * if formula {
                    Spec::FORMULA.max
                } else {
                    Spec::GT.max
                };
            car.throttle = 1.;
            let high = forecast(car, formula, field::LAPS).collect::<Vec<_>>();
            car.speed = 16.;
            car.throttle = 0.;
            car.brake = 0.8;
            let low = forecast(car, formula, field::LAPS).collect::<Vec<_>>();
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
