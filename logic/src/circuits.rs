use super::*;
use crate::track::{AUSTIN, SPA, SPIELBERG};
use crate::vehicle::Spec;

fn grand_prix(key: &str, formula: bool, trial: bool) -> Options {
    Options {
        circuit: key.into(),
        formula,
        playing: true,
        automatic: true,
        trial,
        ..Default::default()
    }
}

#[test]
fn measured_laps_close_at_the_control_line() {
    // fia 2026 competition notes, circuit map on page two.
    for (track, lengths) in [
        (&SPA, [2254., 2820., 1930.]),
        (&SPIELBERG, [1215., 1697., 1414.]),
        (&AUSTIN, [1658., 2263., 1592.]),
    ] {
        for (i, length) in lengths.into_iter().cycle().take(6).enumerate() {
            let start = if i == 0 { 0. } else { track.split(i - 1) };
            assert_eq!(track.split(i) - start, length);
        }
    }
    // the road of austin is 25 m wide around the inside of turn one, so its barrier stands close to the centre of the bend.
    for (c, distance, start, relief, room) in [
        (&SPA, 7004., 122., 102.2, 0.19),
        (&SPIELBERG, 4326., 119.7, 63.4, 0.19),
        (&AUSTIN, 5513., 296., 30.9, 0.13),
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
            assert!(point.grade.abs() < 0.16 && point.bank.abs() < 0.09);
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
    for (track, alone, chasing) in [
        (&SPA, 325., 280.),
        (&SPIELBERG, 380., 280.),
        // the road bends a little beside the way out of the pits. the field moves to the right for
        // turn one before that, in front of a driver who does not steer.
        (&AUSTIN, 440., 375.),
    ] {
        for model in Model::ALL {
            for trial in [false, true] {
                let mut o = grand_prix(track.key, model == Model::Formula, trial);
                o.vehicle = model.id().into();
                o.automatic = false;
                let mut race = Race::grid(&o);
                race.ticks = COUNTDOWN;
                let lane = race.cars[0].offset;
                // with rivals ahead, stop before the slipstream carries a
                // driver who never steers into the back of one.
                let braking = if trial { alone } else { chasing };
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
                    assert_eq!((c.steer, c.wheel, c.impact), (0., 0., 0.));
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
    for track in [&SPA, &SPIELBERG, &AUSTIN] {
        for formula in [true, false] {
            for trial in [true, false] {
                let o = grand_prix(track.key, formula, trial);
                let mut race = Race::grid(&o);
                let start = race.cars[0];
                assert_eq!(start.circuit().key, track.key);
                assert!(start.s > 0. && start.s < track.start);
                let mut peak = 0f32;
                for _ in 0..60 * 360 {
                    let completed = race.sectors.len();
                    race.advance(&o, Controls::default());
                    for (i, c) in race.cars.iter().enumerate() {
                        if c.finish > 0. {
                            continue;
                        }
                        // the line crosses the wide hairpin of austin at a steeper angle.
                        let across = if track.key == "austin" { 0.68 } else { 0.6 };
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
                assert!(peak > if formula { 80. } else { 65. });
                assert!(race.cars.iter().all(|car| car.s > track.length() * 1.65));
            }
        }
    }
}

#[test]
fn recovery_and_restarts_do_not_mix_venues_or_paths() {
    for track in [&SPA, &SPIELBERG, &AUSTIN] {
        let mut o = grand_prix(track.key, true, true);
        let mut race = Race::grid(&o);
        o.automatic = false;
        race.ticks = COUNTDOWN;
        race.cars[0].s = 1380.;
        race.cars[0].offset = 10.;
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
fn production_grids_can_finish_without_cutting_corners_or_contact() {
    let mut failures = 0;
    for track in crate::track::CIRCUITS {
        for model in [Model::Gt3, Model::Touring, Model::M3, Model::G63] {
            for trial in [true, false] {
                let mut o = grand_prix(track.key, false, trial);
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
