use super::*;
use crate::track::{AUSTIN, INTERLAGOS, MIAMI, MONACO, MONTREAL, MONZA, SILVERSTONE, SPA, SPIELBERG, SUZUKA, VEGAS};
use crate::vehicle::Spec;

fn grand_prix(key: &str, formula: bool, trial: bool) -> Options {
    Options {
        circuit: key.into(),
        formula,
        playing: true,
        automatic: true,
        trial,
        grid: "4".into(),
        // the distances of these tests were measured behind them.
        rivals: "pro".into(),
        ..Default::default()
    }
}

#[test]
fn measured_laps_close_at_the_control_line() {
    // fia 2026 competition notes, circuit map on page two. miami: the lines on the road, which the text beside its map fits.
    for (track, lengths) in [
        (&SPA, [2254., 2820., 1930.]),
        (&SPIELBERG, [1215., 1697., 1414.]),
        (&VEGAS, [1693., 1735., 2773.]),
        (&MONACO, [1051., 1419., 867.]),
        (&SILVERSTONE, [1823., 2464., 1604.]),
        (&SUZUKA, [2184., 2526., 1097.]),
        (&INTERLAGOS, [1236., 1943., 1130.]),
        (&AUSTIN, [1658., 2263., 1592.]),
        (&MONTREAL, [1092., 1396., 1873.]),
        (&MONZA, [1909., 1823., 2061.]),
        (&MIAMI, [1796., 1885., 1731.]),
    ] {
        for (i, length) in lengths.into_iter().cycle().take(6).enumerate() {
            let start = if i == 0 { 0. } else { track.split(i - 1) };
            assert_eq!(track.split(i) - start, length);
        }
    }
    for (c, distance, start, relief, camber, room) in [
        (&SPA, 7004., 122., 102.2, 0.09, 0.19),
        (&SPIELBERG, 4326., 119.7, 63.4, 0.09, 0.19),
        (&VEGAS, 6201., 92., 16.3, 0.09, 0.19),
        (&MONACO, 3337., 0., 41.8, 0.09, 0.19),
        (&SILVERSTONE, 5891., 134.36, 11.35, 0.09, 0.19),
        (&SUZUKA, 5807., 300., 40.4, 0.09, 0.19),
        // the left turns at the foot of the hill lean inwards by nine degrees.
        (&INTERLAGOS, 4309., 60., 43., 0.161, 0.19),
        // the road is 25 m wide around the inside of turn one, so its barrier stands close to the centre of the bend.
        (&AUSTIN, 5513., 296., 30.9, 0.09, 0.13),
        (&MONTREAL, 4361., 0., 5.2, 0.09, 0.19),
        // turn one is 14 m wide too.
        (&MONZA, 5793., 309., 12.6, 0.09, 0.17),
        (&MIAMI, 5412., 158., 3.5, 0.09, 0.19),
    ] {
        assert_eq!((c.length(), c.start), (distance, start));
        let (mut low, mut high) = (f32::MAX, f32::MIN);
        let mut measured = 0.;
        for (i, point) in c.rows.iter().enumerate() {
            let next = c.rows[(i + 1) % c.rows.len()];
            let rise = point.y - next.y;
            let step = ((point.centre() - next.centre()).length_squared() + rise * rise).sqrt();
            assert!((step - c.step).abs() < 0.01);
            measured += step;
            low = low.min(point.y);
            high = high.max(point.y);
            assert!(point.grade.abs() < 0.16 && point.bank.abs() < camber);
            for side in [-1., 1.] {
                let verge = point.side(side);
                assert!(
                    verge.wall >= verge.paved
                        && verge.strip >= 0.
                        && verge.paved >= point.half + verge.kerb + verge.strip - 0.001
                );
                assert!(1. - point.bend * side * verge.wall >= room);
            }
        }
        assert!((measured - distance).abs() < 0.5);
        assert!((high - low - relief).abs() < 0.2);
        // a lap that is no whole number of double metres closes to a part of a millimetre.
        for s in [0., -2.] {
            let gap = c.at(s).centre() - c.at(s + distance).centre();
            assert!(gap.length_squared() < 1e-6);
        }
        assert_eq!(c.split(2), distance);
        assert_eq!(c.split(5), distance * 2.);
    }
}

#[test]
fn hills_change_coasting_and_vertical_load_without_steering_the_car() {
    let coast = |s: f32| {
        let mut c = Car::grid(s, 0.);
        c.venue = SPA.id;
        c.speed = 40.;
        c.drive(Controls::default(), Spec::FORMULA, 1. / 240.);
        assert_eq!(c.steer, 0.);
        c.speed
    };
    assert!(coast(1170.) < coast(3040.));
    let grip = |s: f32| SPA.at(s).loaded(Spec::FORMULA, 50.).grip_at(50.);
    assert!(grip(1100.) > Spec::FORMULA.grip_at(50.));
    assert!(grip(1280.) < Spec::FORMULA.grip_at(50.));
}

#[test]
fn a_straight_launch_stays_in_lane_on_a_crowned_grid() {
    use crate::models::Model;
    let mut worst = 0.0_f32;
    for (track, alone, behind) in [
        // behind the rivals the leak less 52 reaches the car in front at 220 m.
        (&SPA, 325., 210.),
        (&SPIELBERG, 380., 280.),
        // behind the rivals the 6.1 m rv reaches the car in front at 183 m.
        (&SILVERSTONE, 330., 170.),
        // behind the rivals the 6.1 m rv reaches the car in front at 361 m.
        (&SUZUKA, 560., 350.),
        // this straight bends 1.5 m away from a car that goes straight on, so the one behind the rivals stops early.
        (&INTERLAGOS, 280., 100.),
        // the road bends a little beside the way out of the pits. the field moves to the right for turn one before
        // that, and it leaves room for a driver who comes from behind with full throttle.
        (&AUSTIN, 440., 440.),
        // the road bends to the right soon after the stripe.
        (&MONTREAL, 30., 30.),
        (&MONZA, 440., 280.),
        // behind the rivals the 6.1 m rv reaches the car in front at 214 m.
        (&MIAMI, 330., 200.),
    ] {
        for model in Model::ALL {
            for trial in [false, true] {
                let mut o = grand_prix(&track.key, model == Model::Formula, trial);
                o.vehicle = model.id().into();
                o.automatic = false;
                let mut race = Race::grid(&o);
                race.ticks = COUNTDOWN;
                let lane = race.cars[0].offset;
                // with rivals ahead, stop before the slipstream carries a
                // driver who never steers into the back of one.
                let braking = if trial { alone } else { behind };
                let mut drift = 0.0_f32;
                for _ in 0..60 * 14 {
                    race.advance(
                        &o,
                        Controls {
                            pedal: 1.,
                            ..Default::default()
                        },
                    );
                    let c = race.cars[0];
                    let who = format!("{} at {}, {:.0} m, trial {trial}", model.id(), track.key, c.s);
                    assert_eq!((c.steer, c.wheel, c.impact), (0., 0., 0.), "{who}");
                    drift = drift.max((c.offset - lane).abs());
                    if c.s >= braking {
                        break;
                    }
                }
                assert!(race.cars[0].s >= braking && !race.assisted);
                println!("{} {model:?} trial={trial} {drift:.3} m", track.key);
                worst = worst.max(drift);
            }
        }
    }
    assert!(worst < 1.25, "maximum lane drift {worst:.3} m");
}

#[test]
fn the_line_respects_which_tyre_is_on_a_kerb() {
    let mut road = SPA.at(392.);
    road.left = road.right;
    road.bank = 0.;
    assert!(road.right.kerb > 1.);
    for spec in [Spec::GT, Spec::FORMULA] {
        let (v, curve) = (18., 0.041);
        let grip = |d| spec.on_path(road, d, v, curve).grip_at(v);
        let offset = road.half - 0.61;
        assert!(grip(-offset) < grip(offset) && grip(offset) < grip(0.));
    }
}

#[test]
fn both_cars_complete_each_session_with_six_correct_splits() {
    // the streets of monaco have no place for a high speed.
    for (track, fast, slow) in [
        (&SPA, 80., 65.),
        (&SPIELBERG, 80., 65.),
        (&VEGAS, 80., 65.),
        (&MONACO, 70., 55.),
        (&SILVERSTONE, 80., 65.),
        (&SUZUKA, 80., 65.),
        (&INTERLAGOS, 80., 65.),
        (&AUSTIN, 80., 65.),
        (&MONTREAL, 80., 65.),
        (&MONZA, 80., 65.),
        (&MIAMI, 80., 65.),
    ] {
        for formula in [true, false] {
            for trial in [true, false] {
                let o = grand_prix(&track.key, formula, trial);
                let mut race = Race::grid(&o);
                let start = race.cars[0];
                assert_eq!(start.circuit().key, track.key);
                assert!(start.s < track.start && start.s > track.start - 30.);
                let mut peak = 0f32;
                for _ in 0..60 * 360 {
                    let completed = race.sectors.len();
                    race.advance(&o, Controls::default());
                    for (i, c) in race.cars.iter().enumerate() {
                        if c.finish > 0. {
                            continue;
                        }
                        // the line itself crosses the wide hairpin of austin at 0.68, and the first chicane of monza at 0.62.
                        let across = if ["austin", "monza"].contains(&track.key.as_str()) { 0.72 } else { 0.6 };
                        assert!(
                            c.offset.abs() <= c.road().half
                                && c.relative.abs() < across
                                && c.hits == 0,
                            "{} formula={formula} trial={trial} car {i} at {} m, offset {}, hits {}, half {}",
                            track.key,
                            c.s,
                            c.offset,
                            c.hits,
                            c.road().half
                        );
                    }
                    let player = race.cars[0];
                    peak = peak.max(player.speed);
                    if race.sectors.len() != completed {
                        let distance = player.s - track.split(completed);
                        assert!((0.0..1.6).contains(&distance));
                    }
                    if player.finish > 0. {
                        break;
                    }
                }
                let player = race.cars[0];
                assert!(player.finish > 0. && player.s >= 2. * track.length());
                assert_eq!(race.sectors.len(), 6);
                assert!(race.sectors.iter().all(|&s| s > 0.));
                assert!((race.sectors.iter().sum::<f32>() - player.finish).abs() < 0.001);
                assert!(peak > if formula { fast } else { slow });
                assert!(race.cars.iter().all(|car| car.s > track.length() * 1.65));
            }
        }
    }
}

#[test]
fn recovery_and_restarts_do_not_mix_venues_or_paths() {
    // 10 m beside the middle is still in front of the barrier on a permanent circuit, 6 m in miami and 4 m in monaco.
    for (track, aside) in [
        (&SPA, 10.),
        (&SPIELBERG, 10.),
        (&MONACO, 4.),
        (&SILVERSTONE, 10.),
        (&SUZUKA, 10.),
        (&INTERLAGOS, 10.),
        (&AUSTIN, 10.),
        (&MONTREAL, 10.),
        (&MONZA, 10.),
        (&MIAMI, 6.),
    ] {
        let mut o = grand_prix(&track.key, true, true);
        let mut race = Race::grid(&o);
        o.automatic = false;
        race.ticks = COUNTDOWN;
        race.cars[0].s = 1380.;
        race.cars[0].offset = aside;
        o.recovery = true;
        race.advance(&o, Controls::default());
        let c = race.cars[0];
        assert_eq!(c.circuit().key, track.key);
        assert!(c.offset.abs() + 1. < c.road().half);
        assert!(race.assisted);
        let fresh = Race::grid(&o);
        assert_eq!(fresh.cars[0].s, track.start - 3.);
        assert_ne!(
            track.plan(true).at(0.).speed,
            track.plan(false).at(0.).speed
        );
        for formula in [true, false] {
            let line = track.plan(formula);
            for (i, road) in track.rows.iter().enumerate() {
                let station = i as f32 * track.step;
                let node = line.at(station);
                assert!(node.offset.abs() < road.half && node.speed > 8.);
                assert!((line.at(station + track.length()).offset - node.offset).abs() < 0.001);
            }
        }
    }
}

#[test]
fn cars_on_the_two_roads_of_a_crossing_never_meet() {
    // the lap of suzuka runs below itself after turn 9. on a map, both cars are at the same place.
    let (below, above) = (2556., 4932.);
    let (low, high) = (SUZUKA.at(below), SUZUKA.at(above));
    assert!((low.centre() - high.centre()).length() < 1.5 && high.y - low.y > 4.5);
    for model in [Model::Gt3, Model::Formula] {
        let (spec, line) = (model.spec(), SUZUKA.plan(model));
        for (own, other) in [(below, above), (above, below)] {
            let car = |s: f32, speed: f32| {
                let mut car = Car::grid(s, line.at(s).offset);
                car.venue = SUZUKA.id;
                car.prepare(spec);
                car.speed = speed;
                car
            };
            // one driver passes the crossing with nobody there, and again while a car stands at the other road.
            let start = car(own - 80., line.at(own - 80.).speed);
            let mut alone = [start];
            let mut pair = [start, car(other, 0.)];
            while alone[0].s < own + 40. {
                let solo = alone[0].controller(line, spec, 1., &alone, 0);
                field::advance(&mut alone, &[solo], spec, 0., field::LAPS, &mut [], |_, _, _| {});
                let same = pair[0].controller(line, spec, 1., &pair, 0);
                field::advance(&mut pair, &[same, Controls::default()], spec, 0., field::LAPS, &mut [], |_, _, _| {});
                let state = |c: Car| [c.s, c.offset, c.relative, c.speed, c.lateral, c.yaw, c.chassis.tow];
                assert_eq!(state(alone[0]), state(pair[0]));
            }
            assert_eq!((pair[0].hits, pair[1].hits, pair[1].speed), (0, 0, 0.));
        }
    }
}

#[test]
fn production_grids_can_finish_without_cutting_corners_or_contact() {
    let mut failures = 0;
    for track in crate::track::CIRCUITS.iter() {
        for model in [Model::Gt3, Model::Touring, Model::M3, Model::G63] {
            for trial in [true, false] {
                let mut o = grand_prix(&track.key, false, trial);
                o.vehicle = model.id().into();
                let mut race = Race::grid(&o);
                let mut max_speed = 0f32;
                let mut worst = 0f32;
                let mut outside = 0f32;
                for _ in 0..60 * 480 {
                    race.advance(&o, Controls::default());
                    max_speed = max_speed.max(race.cars[0].speed);
                    for c in &race.cars {
                        let margin = c.road().half - c.offset.abs();
                        if margin < worst {
                            worst = margin;
                            outside = c.s;
                        }
                    }
                    if race.cars[0].finish > 0. {
                        break;
                    }
                }
                let hits: u32 = race.cars.iter().map(|c| c.hits).sum();
                let time = race.cars[0].finish;
                let ok = hits == 0
                    && worst == 0.
                    && race.sectors.len() == 6
                    && time > 0.
                    && (race.sectors.iter().sum::<f32>() - time).abs() < 0.001;
                println!(
                    "{} {} trial={trial} {time:.2} s {:.1} km/h, outside {:.2} m at {:.1} m, hits {hits} {}",
                    track.key,
                    model.id(),
                    max_speed * 3.6,
                    -worst,
                    outside,
                    if ok { "ok" } else { "failed" }
                );
                if !ok {
                    failures += 1;
                }
            }
        }
    }
    assert_eq!(failures, 0);
}

// run through the same race and contact steps as the local game. loading the
// named road here keeps each case independent of the order of the tests.
fn traffic(circuit: &'static course::Circuit, level: Level, formula: bool, grid: &str) -> (Options, Race) {
    let mut options = grand_prix(&circuit.key, formula, false);
    options.rivals = level.id().into();
    options.grid = grid.into();
    let mut race = Race::grid(&options);
    assert_eq!(race.cars[0].venue, circuit.id);
    race.ticks = COUNTDOWN;
    (options, race)
}

#[test]
fn a_rival_holds_a_parallel_lane_as_the_player_draws_level() {
    for level in Level::ALL {
        for side in [-2.35, 2.35] {
            // 29 cm between the cars. start level, then repeat from behind.
            for (behind, speed, ticks) in [(0., 40., 60), (8., 46., 90)] {
                let (mut o, mut race) = traffic(&MONZA, level, true, "2");
                o.automatic = false;
                for car in &mut race.cars {
                    car.s = 50.;
                    car.offset = 0.;
                    car.gear = 4;
                    car.speed = 40.;
                }
                race.cars[0].offset = side;
                race.cars[0].speed = speed;
                race.cars[1].s += behind;
                for _ in 0..ticks {
                    race.advance(&o, Controls { pedal: 1., ..Default::default() });
                    let rival = race.cars[1];
                    assert_eq!(rival.impact, 0., "{level:?} {side}");
                    assert!(rival.brake == 0. && rival.offset.abs() < 0.5, "{level:?} {side}");
                }
                let lead = race.cars[0].s - race.cars[1].s;
                assert!(lead.abs() < 2., "{level:?} {side} lead {lead}");
            }
        }
    }
}

#[test]
fn a_rival_pulls_out_and_passes_a_slower_driver_on_a_straight() {
    for level in Level::ALL {
        let (mut o, mut race) = traffic(&MONZA, level, true, "2");
        o.automatic = false;
        for (car, (s, speed)) in race.cars.iter_mut().zip([(55., 36.), (42., 40.)]) {
            car.s = s;
            car.speed = speed;
            car.offset = 0.;
            car.gear = 3;
        }
        for _ in 0..field::HZ * 4 {
            race.advance(&o, Controls { pedal: 0.3, ..Default::default() });
            assert_eq!(race.cars[1].impact, 0., "{level:?}");
        }
        assert!(race.cars[1].s > race.cars[0].s + 5., "{level:?}");
    }
}

#[test]
fn a_full_grid_gets_through_the_first_monaco_corner_without_contact() {
    for level in Level::ALL {
        for formula in [false, true] {
            let (o, mut race) = traffic(&MONACO, level, formula, "20");
            for _ in 0..field::HZ * 35 {
                race.advance(&o, Controls::default());
            }
            for car in race.cars {
                assert!(car.s > 230. && car.hits == 0, "{level:?} {formula} at {}", car.s);
            }
        }
    }
}

#[test]
fn a_queue_makes_room_for_two_spun_cars_at_the_monaco_hairpin() {
    for level in Level::ALL {
        for formula in [false, true] {
            let (o, mut race) = traffic(&MONACO, level, formula, "20,1");
            // opposite spins with less than a metre between the following cars.
            for (i, car) in race.cars.iter_mut().enumerate() {
                car.s = 1250. - i as f32 * 5.5;
                (car.offset, car.relative, car.speed) = match i {
                    0 => (1.8, 1.45, 0.),
                    1 => (-1.8, -1.25, 0.),
                    _ => (0., 0., 8.),
                };
            }
            for _ in 0..field::HZ * 35 {
                race.advance(&o, Controls::default());
            }
            for car in race.cars {
                assert!(car.s > 1280., "{level:?} {formula} stuck at {}", car.s);
            }
        }
    }
}

#[test]
fn a_boxed_in_rival_can_back_out_and_pass_a_driver_holding_the_brake() {
    for heading in [0., 0.65, 1.45] {
        let (mut o, mut race) = traffic(&MONACO, Level::Pro, true, "8,1");
        o.automatic = false;
        for (i, car) in race.cars.iter_mut().enumerate() {
            car.s = 1250. - i as f32 * 5.5;
            car.offset = if i == 0 { 1.8 } else { 1.5 };
            car.speed = if i == 0 { 0. } else { 4. };
        }
        race.cars[0].relative = heading;
        for _ in 0..field::HZ * 40 {
            race.advance(&o, Controls { pedal: -1., ..Default::default() });
        }
        assert!((race.cars[0].s - 1250.).abs() < 2.);
        for car in &race.cars[1..] {
            assert!(car.s > 1280., "heading {heading}, stuck at {}", car.s);
        }
    }
}
