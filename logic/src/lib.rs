use exact_game::*;
use std::fmt::Write;

mod advice;
#[expect(
    clippy::excessive_precision,
    reason = "the generated lateral offsets use a uniform precision in metres"
)]
mod apex;
#[cfg(test)]
mod circuits;
mod contact;
mod course;
mod line;
mod pilot;
#[expect(
    clippy::excessive_precision,
    clippy::approx_constant,
    reason = "the generated survey preserves web geometry, including widths of 6.28 metres"
)]
mod track;
mod vehicle;

use course::Circuit;
use vehicle::{Car, Controls, Spec};

const COUNTDOWN: u32 = 3 * ExactRacing::HZ;
const LAPS: u32 = 2;
const SECTORS: u32 = 3;

#[derive(Default, Args)]
pub struct Options {
    #[restart]
    pub restart: bool,
    pub playing: bool,
    pub circuit: String,
    pub trial: bool,
    pub formula: bool,
    #[live]
    pub automatic: bool,
    #[live]
    pub reverse: bool,
    #[live]
    pub recovery: bool,
    #[live]
    pub paused: bool,
    #[live]
    pub analog: String,
}

fn manual(input: &Input, frame: &str, reverse: bool) -> Controls {
    let read = |s: &str| {
        s.parse::<f32>()
            .ok()
            .filter(|v| v.is_finite())
            .unwrap_or(0.)
            .clamp(-1., 1.)
    };
    let (x, y) = frame.split_once(',').unwrap_or(("", ""));
    let stronger = |a: f32, b: f32| if a.abs() > b.abs() { a } else { b };
    let wheel = stronger(read(x), input.stick("steer").x);
    let mut steer = wheel * (0.62 + 0.38 * wheel.abs());
    let mut pedal = stronger(read(y), input.stick("pedals").y);
    if input.held("left") || input.held("right") {
        steer = (input.held("right") as i8 - input.held("left") as i8) as f32;
    }
    if input.held("brake") {
        pedal = -1.
    } else if input.held("gas") {
        pedal = 1.
    }
    Controls {
        steer,
        pedal,
        reverse,
    }
}

#[derive(Resource, Default)]
pub struct Race {
    pub cars: Vec<Car>,
    pub ticks: u32,
    pub assisted: bool,
    pub sectors: Vec<f32>,
    pub last: f32,
    pub best: f32,
    sector_start: f32,
    recovery: bool,
}

impl Race {
    pub fn grid(o: &Options) -> Self {
        let course = Circuit::named(&o.circuit);
        let slot = |row: f32, side: f32| {
            let s = if course.start > 0. {
                course.start - 3. - 8. * row
            } else {
                -5. * row
            };
            let mut car = Car::grid(s, side);
            car.venue = course.id;
            car
        };
        let cars = if o.trial {
            vec![slot(0., 0.)]
        } else {
            vec![slot(3., 2.), slot(0., -2.), slot(1., 2.), slot(2., -2.)]
        };
        Self {
            cars,
            recovery: o.recovery,
            ..Default::default()
        }
    }
    fn elapsed(&self) -> f32 {
        self.ticks.saturating_sub(COUNTDOWN) as f32 / ExactRacing::HZ as f32
    }
    fn phase(&self, o: &Options) -> &'static str {
        if !o.playing {
            "menu"
        } else if self.cars[0].finish > 0. {
            "finished"
        } else if self.ticks < COUNTDOWN {
            "grid"
        } else {
            "racing"
        }
    }

    pub fn advance(&mut self, o: &Options, manual: Controls) {
        if o.paused || !o.playing || self.cars[0].finish > 0. {
            return;
        }
        self.ticks += 1;
        if self.ticks <= COUNTDOWN {
            self.recovery = o.recovery;
            return;
        }
        if self.recovery != o.recovery {
            self.cars[0].recover();
            self.assisted = true;
            self.recovery = o.recovery;
        }
        self.assisted |= o.automatic;
        let spec = if o.formula { Spec::FORMULA } else { Spec::GT };
        let course = self.cars[0].circuit();
        let line = course.plan(o.formula);
        let finish = course.length() * LAPS as f32;
        let dt = 1. / ExactRacing::HZ as f32 / 4.;
        let elapsed = self.elapsed();
        let mut controls = [Controls::default(); 4];
        for (i, c) in self.cars.iter().enumerate() {
            controls[i] = if i == 0 && !o.automatic {
                manual
            } else {
                c.controller(line, spec, [1., 0.982, 0.963, 0.944][i], &self.cars, i)
            };
        }
        // sample player input at the tick boundary. integrate steering, tyres and
        // rigid contacts four times before publishing one coherent set of poses.
        for substep in 0..4 {
            for (i, car) in self.cars.iter_mut().enumerate() {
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
                if i == 0 {
                    let sector = self.sectors.len() as u32 + 1;
                    let end = course.split(self.sectors.len());
                    if sector <= LAPS * SECTORS && car.s >= end && car.s > old {
                        let time = crossed(end);
                        self.sectors.push(time - self.sector_start);
                        self.sector_start = time;
                        if sector.is_multiple_of(SECTORS) {
                            self.last = self.sectors[self.sectors.len() - SECTORS as usize..]
                                .iter()
                                .sum();
                            if self.best == 0. || self.last < self.best {
                                self.best = self.last;
                            }
                        }
                    }
                }
                if car.s >= finish && car.s > old {
                    car.finish = crossed(finish);
                }
            }
            contact::resolve(&mut self.cars, spec);
        }
    }

    pub fn position(&self) -> usize {
        let player = self.cars[0];
        1 + self.cars[1..]
            .iter()
            .filter(|c| {
                if c.finish > 0. {
                    player.finish == 0. || c.finish < player.finish
                } else {
                    player.finish == 0. && c.s > player.s
                }
            })
            .count()
    }

    fn publish(&self, o: &Options) -> String {
        let player = self.cars[0];
        let position = self.position();
        let elapsed = if player.finish > 0. {
            player.finish
        } else {
            self.elapsed()
        };
        let countdown = COUNTDOWN
            .saturating_sub(self.ticks)
            .div_ceil(ExactRacing::HZ);
        let lap = (1 + self.sectors.len() as u32 / SECTORS).min(LAPS);
        let mut json = String::with_capacity(3000);
        write!(json,r#"{{"phase":"{}","circuit":"{}","paused":{},"auto":{},"assisted":{},"trial":{},"formula":{},"countdown":{},"time":{:.4},"lap":{},"place":{},"last":{:.4},"best":{:.4},"sectors":{:?},"cars":["#,
            self.phase(o),player.circuit().key,o.paused,o.automatic,self.assisted,o.trial,o.formula,countdown,elapsed,lap,position,self.last,self.best,self.sectors).unwrap();
        for (i, c) in self.cars.iter().enumerate() {
            if i > 0 {
                json.push(',');
            }
            write!(json,r#"{{"s":{:.4},"offset":{:.4},"h":{:.6},"speed":{:.3},"steer":{:.3},"brake":{:.3},"throttle":{:.3},"rpm":{:.0},"gear":{},"finish":{:.4},"hits":{},"lateral":{:.3},"yaw":{:.4},"wheel":{:.4},"impact":{:.3},"slip":{:.3},"ax":{:.2},"ay":{:.2},"kerb":{:.2},"gravel":{:.2},"rearSlip":{:.3}}}"#,
                c.s,c.offset,c.heading(),c.speed,c.steer,c.brake,c.throttle,c.rpm,c.gear,c.finish,c.hits,c.lateral,c.yaw,c.wheel,c.impact,c.slip,c.ax,c.ay,c.kerb,c.gravel,c.rear_slip).unwrap();
        }
        json.push_str("],\"guide\":[");
        for (i, panel) in advice::forecast(player, o.formula).enumerate() {
            if i > 0 {
                json.push(',');
            }
            write!(
                json,
                "[{:.0},{:.3},{:.2},{:.3}]",
                panel.s, panel.offset, panel.limit, panel.pressure
            )
            .unwrap();
        }
        json.push_str("]}");
        json
    }
}

pub struct ExactRacing;
impl Game for ExactRacing {
    const ID: &'static str = "exact-racing";
    const HZ: u32 = 60;
    type Args = Options;
    fn actions() -> Actions {
        Actions::new()
            .button("gas", &["KeyW", "ArrowUp"])
            .button("brake", &["KeyS", "ArrowDown", "Space"])
            .button("left", &["KeyA", "ArrowLeft"])
            .button("right", &["KeyD", "ArrowRight"])
            .stick("steer", Stick::pad(Pad::Left))
            .stick("pedals", Stick::pad(Pad::Triggers))
    }
    fn setup(w: &mut World, o: &Options) {
        let race = Race::grid(o);
        w.publish("frame", race.publish(o));
        w.publish("phase", race.phase(o));
        w.insert_resource(race);
        w.spawn_named("camera", (Transform::at(0., 3., 5.), Camera::default()));
    }
    fn tick(w: &mut World, input: &Input, o: &Options) {
        let (frame, phase) = {
            let mut race = w.resource_mut::<Race>();
            if !o.playing || race.cars[0].finish > 0. {
                return;
            }
            race.advance(o, manual(input, &o.analog, o.reverse && !o.automatic));
            (race.publish(o), race.phase(o))
        };
        w.publish("frame", frame);
        w.publish("phase", phase);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::track::AURELIA;

    #[test]
    fn finish_order_uses_crossing_time_after_the_checkered_flag() {
        let mut race = Race::grid(&Options::default());
        assert_eq!(race.position(), 4);
        race.cars[0].s = 2. * AURELIA.length();
        race.cars[0].finish = 145.;
        race.cars[1].finish = 144.;
        race.cars[2].finish = 145.001;
        race.cars[2].s = 2. * AURELIA.length() + 0.1;
        assert_eq!(race.position(), 2);
    }

    #[test]
    fn manual_steering_is_independent_of_the_guide_and_nearby_cars() {
        for formula in [false, true] {
            for trial in [false, true] {
                let o = Options {
                    formula,
                    trial,
                    playing: true,
                    ..Default::default()
                };
                let mut r = Race::grid(&o);
                let start = r.cars[0].heading();
                let controls = Controls {
                    pedal: 1.,
                    ..Default::default()
                };
                for _ in 0..COUNTDOWN + 10 * ExactRacing::HZ {
                    r.advance(&o, controls);
                    let c = r.cars[0];
                    assert_eq!((c.steer, c.wheel), (0., 0.));
                    assert!(r.cars.iter().all(|car| car.impact == 0.));
                    if c.s > 120. {
                        break;
                    }
                    if trial {
                        assert!(line::wrap(c.heading() - start).abs() < 0.001);
                    }
                }
                let left = Controls {
                    steer: -1.,
                    ..controls
                };
                for _ in 0..15 {
                    r.advance(&o, left);
                }
                assert_eq!(r.cars[0].steer, -1.);
            }
        }
    }

    #[test]
    fn rear_impact_changes_both_drivers_progress_after_they_separate() {
        for formula in [false, true] {
            let o = Options {
                playing: true,
                formula,
                ..Default::default()
            };
            let setup = |gap: f32| {
                let mut r = Race::grid(&o);
                r.ticks = COUNTDOWN;
                r.cars = vec![Car::grid(25., 0.), Car::grid(25. + gap, 0.)];
                r.cars[0].speed = 48.;
                r.cars[1].speed = 20.;
                r
            };
            let gap = 6.;
            let clear_gap = 70.;
            let mut hit = setup(gap);
            let mut clear = setup(clear_gap);
            for _ in 0..60 {
                hit.advance(&o, Controls::default());
                clear.advance(&o, Controls::default());
            }
            let (trailer, leader) = (hit.cars[0], hit.cars[1]);
            assert!(trailer.hits > 0 && leader.hits > 0);
            assert!(clear.cars.iter().all(|c| c.hits == 0));
            assert!(leader.s - trailer.s > 5.);
            assert!(trailer.s + 7. < clear.cars[0].s);
            assert!(leader.s - gap > clear.cars[1].s - clear_gap + 7.);
        }
    }
}
