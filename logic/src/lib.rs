use exact_game::*;
use std::fmt::Write;

mod line;
mod track;
mod vehicle;
use line::{plan, LENGTH};
use vehicle::{Car, Controls, Spec};

const COUNTDOWN: u32 = 3 * ExactRacing::HZ;
const LAPS: u32 = 2;
const SECTORS: u32 = 3;

#[derive(Default, Args)]
pub struct Options {
    #[restart]
    pub restart: bool,
    pub playing: bool,
    pub trial: bool,
    pub formula: bool,
    #[live]
    pub automatic: bool,
    #[live]
    pub unassisted: bool,
    #[live]
    pub recovery: bool,
    #[live]
    pub paused: bool,
    #[live]
    pub analog: String,
}

fn manual(input: &Input, frame: &str) -> Controls {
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
    Controls { steer, pedal }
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
        let cars = if o.trial {
            vec![Car::grid(0., 0.)]
        } else {
            vec![
                Car::grid(-15., 2.),
                Car::grid(0., -2.),
                Car::grid(-5., 2.),
                Car::grid(-10., -2.),
            ]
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
        let line = plan(o.formula);
        let dt = 1. / ExactRacing::HZ as f32;
        let elapsed = self.elapsed();
        let mut controls = [Controls::default(); 4];
        for (i, c) in self.cars.iter().enumerate() {
            controls[i] = if i == 0 && !o.automatic {
                if o.unassisted {
                    manual
                } else {
                    // soften a tap around the current line while preserving full
                    // authority to pull out, defend a position or change sides.
                    let aim = c.controller(line, spec, 1., &self.cars, i).steer;
                    let assist = if manual.steer == 0. { 0.88 } else { 0.28 };
                    Controls {
                        steer: manual.steer + (aim - manual.steer) * assist,
                        pedal: manual.pedal,
                    }
                }
            } else {
                c.controller(line, spec, [1., 0.945, 0.895, 0.845][i], &self.cars, i)
            };
        }
        for (i, c) in self.cars.iter_mut().enumerate() {
            let old = c.s;
            if c.finish > 0. {
                // cruise beyond the stripe so late finishers have a clear approach.
                c.s += c.speed * dt;
                c.speed = (c.speed - 3. * dt).max(0.);
                c.offset *= 0.98;
                continue;
            }
            c.drive(controls[i], spec, dt);
            let crossed =
                |at: f32| elapsed - dt * ((c.s - at) / (c.s - old).max(0.001)).clamp(0., 1.);
            if i == 0 {
                let sector = self.sectors.len() as u32 + 1;
                let end = sector as f32 / SECTORS as f32 * LENGTH;
                if sector <= LAPS * SECTORS && c.s >= end {
                    let time = crossed(end);
                    self.sectors.push(time - self.sector_start);
                    self.sector_start = time;
                    if sector % SECTORS == 0 {
                        self.last = self.sectors[self.sectors.len() - SECTORS as usize..]
                            .iter()
                            .sum();
                        if self.best == 0. || self.last < self.best {
                            self.best = self.last;
                        }
                    }
                }
            }
            if c.s >= LENGTH * LAPS as f32 {
                c.finish = crossed(LENGTH * LAPS as f32);
            }
        }
        for i in 1..self.cars.len() {
            let (others, car) = self.cars.split_at_mut(i);
            for other in others {
                car[0].contact(other);
            }
        }
    }

    fn position(&self) -> usize {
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
        let mut json = String::with_capacity(2100);
        write!(json,r#"{{"phase":"{}","paused":{},"auto":{},"steeringAssist":{},"assisted":{},"trial":{},"formula":{},"countdown":{},"time":{:.4},"lap":{},"place":{},"last":{:.4},"best":{:.4},"sectors":{:?},"cars":["#,
            self.phase(o),o.paused,o.automatic,!o.unassisted,self.assisted,o.trial,o.formula,countdown,elapsed,lap,position,self.last,self.best,self.sectors).unwrap();
        for (i, c) in self.cars.iter().enumerate() {
            if i > 0 {
                json.push(',');
            }
            write!(json,r#"{{"s":{:.4},"offset":{:.4},"h":{:.6},"speed":{:.3},"steer":{:.3},"brake":{:.3},"throttle":{:.3},"rpm":{:.0},"gear":{},"finish":{:.4},"hits":{}}}"#,
                c.s,c.offset,c.heading(),c.speed,c.steer,c.brake,c.throttle,c.rpm,c.gear,c.finish,c.hits).unwrap();
        }
        json.push_str("],\"guide\":[");
        let line = plan(o.formula);
        let start = (player.s / 4.).floor() * 4.;
        for i in 0..36 {
            if i > 0 {
                json.push(',');
            }
            let s = start + 4. * i as f32;
            let node = line.at(s);
            write!(json, "[{:.0},{:.3},{:.2}]", s, node.offset, node.speed).unwrap();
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
            race.advance(o, manual(input, &o.analog));
            (race.publish(o), race.phase(o))
        };
        w.publish("frame", frame);
        w.publish("phase", phase);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finish_order_uses_crossing_time_after_the_checkered_flag() {
        let mut race = Race::grid(&Options::default());
        assert_eq!(race.position(), 4);
        race.cars[0].s = 2. * LENGTH;
        race.cars[0].finish = 145.;
        race.cars[1].finish = 144.;
        race.cars[2].finish = 145.001;
        race.cars[2].s = 2. * LENGTH + 0.1;
        assert_eq!(race.position(), 2);
    }

    #[test]
    fn guide_speed_with_binary_pedals_can_win_without_automatic_driving() {
        for formula in [false, true] {
            let options = Options {
                playing: true,
                formula,
                ..Default::default()
            };
            let mut sim = Sim::<ExactRacing>::new(options).unwrap();
            sim.run(3000.);
            for _ in 0..2_000 {
                let c = sim.world().resource::<Race>().cars[0];
                if c.finish > 0. {
                    break;
                }
                let target = plan(formula).at(c.s + c.speed * 0.12).speed;
                if c.speed < target {
                    sim.key_up("ArrowDown");
                    sim.key_down("ArrowUp");
                } else {
                    sim.key_up("ArrowUp");
                    sim.key_down("ArrowDown");
                }
                sim.run(100.);
            }
            let race = sim.world().resource::<Race>();
            assert!(!race.assisted);
            assert!(race.cars[0].finish > 0.);
            assert!(race.cars[1..].iter().all(|c| c.finish == 0.));
        }
    }

    #[test]
    fn passing_in_the_first_bend_keeps_grip_for_turning() {
        // cover a range of keyboard sampling intervals and braking lookaheads.
        for formula in [false, true] {
            let options = Options {
                playing: true,
                formula,
                ..Default::default()
            };
            for lookahead in [0.12, 0.2, 0.25] {
                for interval in 3..=8 {
                    let mut race = Race::grid(&options);
                    let mut manual = Controls::default();
                    for tick in 0..200 * ExactRacing::HZ {
                        let car = race.cars[0];
                        if car.finish > 0. {
                            break;
                        }
                        if tick % interval == 0 {
                            let limit = plan(formula).at(car.s + car.speed * lookahead).speed;
                            manual.pedal = if car.speed < limit { 1. } else { -1. };
                        }
                        race.advance(&options, manual);
                        assert_eq!(
                            race.cars[0].hits, 0,
                            "contact at {} m, formula={formula}, lookahead={lookahead}, interval={interval}",
                            car.s
                        );
                    }
                    assert!(race.cars[0].finish > 0.);
                }
            }
        }
    }
}
