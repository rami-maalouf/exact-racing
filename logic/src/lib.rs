use exact_game::*;
use std::fmt::Write;

mod advice;
mod chassis;
#[cfg(test)]
mod circuits;
mod contact;
mod course;
#[allow(
    dead_code,
    reason = "the city game vendors this module and still uses its single-track forces"
)]
mod dynamics;
mod field;
mod level;
mod line;
mod models;
mod pilot;
mod rewind;
mod road;
mod road_data;
mod track;
mod vehicle;

use chassis::Aids;
use level::Level;
use models::Model;
use vehicle::{Car, Controls};

const COUNTDOWN: u32 = 3 * ExactRacing::HZ;
// recordings and personal bests from a different car model do not compare.
const PHYSICS: u32 = 3;
use field::{LAPS, SECTORS};

#[derive(Default, Args)]
pub struct Options {
    #[restart]
    pub restart: bool,
    pub playing: bool,
    pub circuit: String,
    // the file of its road as text, in four parts. the page gives them before the first race on a circuit, one after the
    // other, because so much text at once would stop the picture.
    #[live]
    pub road1: String,
    #[live]
    pub road2: String,
    #[live]
    pub road3: String,
    #[live]
    pub road4: String,
    pub trial: bool,
    pub formula: bool,
    pub vehicle: String,
    // how many cars race and the place where the driver starts, as in "20,8". a race keeps the grid that it began with.
    #[live]
    pub grid: String,
    #[live]
    pub laps: String,
    // how well the rivals drive: rookie, club, pro or elite. a race keeps the level that it began with.
    #[live]
    pub rivals: String,
    #[live]
    pub automatic: bool,
    #[live]
    pub reverse: bool,
    #[live]
    pub recovery: bool,
    #[live]
    pub rewind: bool,
    #[live]
    pub paused: bool,
    #[live]
    pub analog: String,
}

// a grid holds two cars or more. without a word about it there are twenty, and the driver starts last.
pub const GRID: usize = 20;
fn lineup(grid: &str) -> (usize, usize) {
    let mut numbers = grid.split(',').map(|n| n.parse().ok());
    let mut next = || numbers.next().flatten();
    let cars = next().unwrap_or(GRID).clamp(2, GRID);
    (cars, next().unwrap_or(cars).clamp(1, cars))
}

// the last value counts the driver's gear changes, up minus down. a count
// survives any number of skipped or repeated frames between ticks.
fn manual(input: &Input, frame: &str, reverse: bool) -> (Controls, i32) {
    let read = |s: &str| {
        s.parse::<f32>()
            .ok()
            .filter(|v| v.is_finite())
            .unwrap_or(0.)
            .clamp(-1., 1.)
    };
    // the browser selects one active pad and merges it with touch and phone
    // controls. never mix a second, unfiltered copy of the host pad into it.
    let browser = frame.strip_prefix("web:");
    let mut fields = browser.unwrap_or(frame).split(',');
    let mut next = || fields.next().unwrap_or("");
    let (x, y) = (next(), next());
    let aids = Aids::level(next().parse().unwrap_or(0));
    let own_gears = next() == "1";
    let lever = next().parse().unwrap_or(0);
    let stronger = |a: f32, b: f32| if a.abs() > b.abs() { a } else { b };
    let (wheel, mut pedal) = if browser.is_some() {
        (read(x), read(y))
    } else {
        (
            stronger(read(x), input.stick("steer").x),
            stronger(read(y), input.stick("pedals").y),
        )
    };
    let mut steer = field::steering(wheel);
    if input.held("left") || input.held("right") {
        steer = (input.held("right") as i8 - input.held("left") as i8) as f32;
    }
    if input.held("brake") {
        pedal = -1.
    } else if pedal >= 0. && input.held("gas") {
        pedal = 1.
    }
    let controls = Controls {
        steer,
        pedal,
        reverse,
        aids,
        manual: own_gears,
        ..Controls::default()
    };
    (controls, lever)
}

#[derive(Resource, Default)]
pub struct Race {
    // the driver, the other car of the same team, and then team after team from the front of the grid.
    pub cars: Vec<Car>,
    // where each of them stands among the rivals, 1 for the one ahead of all others and 0 for the driver.
    ranks: Vec<u32>,
    level: Level,
    pub ticks: u32,
    pub assisted: bool,
    pub laps: u32,
    pub sectors: Vec<f32>,
    pub last: f32,
    pub best: f32,
    sector_start: f32,
    recovery: bool,
    rewind: bool,
    tape: rewind::Tape,
    aids: Aids,
    manual: bool,
    lever: Option<i32>,
    shifts: i32,
}

impl Race {
    pub fn grid(o: &Options) -> Self {
        if track::named(&o.circuit).is_none() && !o.road1.is_empty() {
            track::lay(&track::unpack([&o.road1, &o.road2, &o.road3, &o.road4]));
        }
        // a race on a circuit without its road is on the coast, and the page follows it there.
        let course = track::named(&o.circuit).unwrap_or_else(track::coast);
        let spec = Model::choice(o.formula, &o.vehicle).spec();
        let slot = |row, side| field::grid_car(course, spec, row, side);
        let (cars, ranks) = if o.trial {
            (vec![slot(0, 0.)], vec![0])
        } else {
            let (count, place) = lineup(&o.grid);
            let own = place - 1;
            // a team stands side by side. behind an odd number of cars the last driver joins the one ahead.
            let mate = if own ^ 1 < count { own ^ 1 } else { own - 1 };
            let others = (0..count).filter(|&row| row != own && row != mate);
            let rows: Vec<usize> = [own, mate].into_iter().chain(others).collect();
            // the fastest rival starts first.
            let rank = |&row: &usize| if row == own { 0 } else { (row + (row < own) as usize) as u32 };
            let ranks = rows.iter().map(rank).collect();
            let car = |&row: &usize| slot(row, if row % 2 == 0 { -2. } else { 2. });
            (rows.iter().map(car).collect(), ranks)
        };
        Self {
            cars,
            ranks,
            laps: o.laps.parse().ok().filter(|n| (1..=10).contains(n)).unwrap_or(LAPS),
            level: Level::named(&o.rivals),
            recovery: o.recovery,
            rewind: o.rewind,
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

    // queue what the driver asked for since the last tick. the first reading
    // of a race only sets the reference.
    fn lever(&mut self, count: i32) {
        let change = count.wrapping_sub(self.lever.unwrap_or(count));
        self.lever = Some(count);
        self.shifts = if self.ticks < COUNTDOWN {
            0
        } else {
            self.shifts.saturating_add(change).clamp(-3, 3)
        };
    }

    pub fn advance(&mut self, o: &Options, mut manual: Controls) {
        if o.paused || !o.playing || self.cars[0].finish > 0. {
            return;
        }
        let model = Model::choice(o.formula, &o.vehicle);
        let spec = model.spec();
        let course = self.cars[0].circuit();
        let line = course.plan(model);
        if self.rewinds(o, line, spec) {
            return;
        }
        self.ticks += 1;
        (self.aids, self.manual) = (manual.aids, manual.manual);
        if self.ticks <= COUNTDOWN {
            self.recovery = o.recovery;
            if self.ticks == COUNTDOWN {
                self.record();
            }
            return;
        }
        if self.recovery != o.recovery {
            self.cars[0].recover();
            self.tape.forgive();
            self.assisted = true;
            self.recovery = o.recovery;
        }
        self.assisted |= o.automatic;
        if manual.manual && self.cars[0].shifting == 0. {
            manual.shift = self.shifts.signum() as i8;
            self.shifts -= self.shifts.signum();
        }
        let elapsed = self.elapsed();
        let rivals = self.cars.len() - 1;
        let control = |(i, c): (usize, &Car)| {
            if i > 0 {
                let hand = self.level.hand(self.ranks[i] as usize, rivals, c);
                c.controller(course.plan_of(model, self.level), spec, hand, &self.cars, i)
            } else if o.automatic {
                c.controller(course.plan(model), spec, 1., &self.cars, i)
            } else {
                manual
            }
        };
        let controls: Vec<_> = self.cars.iter().enumerate().map(control).collect();
        // sample player input at the tick boundary. integrate steering, tyres and
        // rigid contacts four times before publishing one coherent set of poses.
        field::advance(
            &mut self.cars,
            &controls,
            spec,
            elapsed,
            self.laps,
            &mut [self.sectors.len()],
            |_, index, time| {
                self.sectors.push(time - self.sector_start);
                self.sector_start = time;
                if (index as u32 + 1).is_multiple_of(SECTORS) {
                    self.last = self.sectors[self.sectors.len() - SECTORS as usize..]
                        .iter()
                        .sum();
                    if self.best == 0. || self.last < self.best {
                        self.best = self.last;
                    }
                }
            },
        );
        if !o.automatic {
            self.tape.watch(&self.cars[0], spec, self.ticks);
        }
        self.record();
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
        let model = Model::choice(o.formula, &o.vehicle);
        let position = self.position();
        let elapsed = if player.finish > 0. {
            player.finish
        } else {
            self.elapsed()
        };
        let countdown = COUNTDOWN
            .saturating_sub(self.ticks)
            .div_ceil(ExactRacing::HZ);
        let lap = (1 + self.sectors.len() as u32 / SECTORS).min(self.laps);
        let mut json = String::with_capacity(2000 + 900 * self.cars.len());
        write!(json,r#"{{"physics":{PHYSICS},"aids":"{}","manual":{},"phase":"{}","circuit":"{}","paused":{},"auto":{},"assisted":{},"rewinding":{},"trouble":"{}","trial":{},"rivals":"{}","formula":{},"model":"{}","countdown":{},"time":{:.4},"lap":{},"laps":{},"place":{},"last":{:.4},"best":{:.4},"sectors":{:?},"cars":["#,
            self.aids.id(),self.manual,self.phase(o),player.circuit().key,o.paused,o.automatic,self.assisted,self.tape.rolling(),self.tape.trouble(),o.trial,self.level.id(),o.formula,model.id(),countdown,elapsed,lap,self.laps,position,self.last,self.best,self.sectors).unwrap();
        for (i, c) in self.cars.iter().enumerate() {
            if i > 0 {
                json.push(',');
            }
            write!(json,r#"{{"s":{:.4},"offset":{:.4},"h":{:.6},"speed":{:.3},"steer":{:.3},"brake":{:.3},"throttle":{:.3},"rpm":{:.0},"gear":{},"finish":{:.4},"hits":{},"lateral":{:.3},"yaw":{:.4},"wheel":{:.4},"impact":{:.3},"slip":{:.3},"ax":{:.2},"ay":{:.2},"kerb":{:.2},"gravel":{:.2},"rearSlip":{:.3},"chassis":["#,
                c.s,c.offset,c.heading(),c.speed,c.steer,c.brake,c.throttle,c.rpm,c.gear,c.finish,c.hits,c.lateral,c.yaw,c.wheel,c.impact,c.slip,c.ax,c.ay,c.kerb,c.gravel,c.rear_slip).unwrap();
            let mut chassis = c.chassis;
            for (j, value) in chassis.words().into_iter().enumerate() {
                let comma = if j > 0 { "," } else { "" };
                write!(json, "{comma}{value:.3}").unwrap();
            }
            json.push_str("]}");
        }
        json.push_str("],\"guide\":[");
        // nobody drives in the garage, so nobody needs the panels of the guide there.
        let panels = o.playing.then(|| advice::forecast(player, model, self.laps));
        for (i, panel) in panels.into_iter().flatten().enumerate() {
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
    const HZ: u32 = field::HZ;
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
    // the page draws the race with webgl and covers the picture of the engine. so that one is as plain as it can be: one
    // sample for a pixel, and no haze, glow or tone curve, each of which would be a pass and a shader of its own.
    fn quality(_: &Options) -> Quality {
        Quality::Low
    }
    fn setup(w: &mut World, o: &Options) {
        let race = Race::grid(o);
        w.publish("frame", race.publish(o));
        w.publish("phase", race.phase(o));
        w.insert_resource(race);
        w.insert_resource(Environment {
            tone_mapping: ToneMapping::None,
            fog: None,
            bloom: None,
            ..Environment::default()
        });
        w.spawn_named("camera", (Transform::at(0., 3., 5.), Camera::default()));
    }
    fn tick(w: &mut World, input: &Input, o: &Options) {
        if !o.playing {
            let course = w.resource::<Race>().cars[0].circuit();
            return course.study(Model::choice(false, &o.vehicle), Level::named(&o.rivals));
        }
        let (frame, phase) = {
            let mut race = w.resource_mut::<Race>();
            if race.cars[0].finish > 0. {
                return;
            }
            let (controls, lever) = manual(input, &o.analog, o.reverse && !o.automatic);
            race.lever(lever);
            race.advance(o, controls);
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
        let mut race = Race::grid(&Options { grid: "4".into(), ..Default::default() });
        assert_eq!(race.position(), 4);
        race.cars[0].s = 2. * AURELIA.length();
        race.cars[0].finish = 145.;
        race.cars[1].finish = 144.;
        race.cars[2].finish = 145.001;
        race.cars[2].s = 2. * AURELIA.length() + 0.1;
        assert_eq!(race.position(), 2);
    }

    #[test]
    fn the_driver_chooses_how_many_cars_race_and_where_to_start() {
        let of = |grid: &str| Race::grid(&Options { grid: grid.into(), ..Default::default() });
        // a garage that says nothing, or nonsense, shows the usual grid.
        for (grid, cars, place) in [
            ("", 20, 20),
            ("x,y", 20, 20),
            ("99,99", 20, 20),
            ("0,0", 2, 1),
            ("12", 12, 12),
            ("20,1", 20, 1),
        ] {
            let race = of(grid);
            assert_eq!((race.cars.len(), race.position()), (cars, place), "{grid}");
        }
        for count in 2..=GRID {
            for place in 1..=count {
                let race = of(&format!("{count},{place}"));
                assert_eq!((race.cars.len(), race.position()), (count, place));
                // the cars of a team stand beside each other, and every place is taken once.
                let row = |car: &Car| (-car.s / 5.).round() as usize;
                let rows: Vec<_> = race.cars.iter().map(row).collect();
                assert!(rows.chunks_exact(2).all(|team| team[0].abs_diff(team[1]) == 1));
                let mut places = rows.clone();
                places.sort();
                assert!(places.into_iter().eq(0..count));
                // who starts further ahead has the lower number.
                let mut rivals: Vec<_> = (1..count).map(|i| (rows[i], race.ranks[i])).collect();
                rivals.sort_by_key(|rival| rival.0);
                assert!(rivals.into_iter().map(|rival| rival.1).eq(1..count as u32));
                assert_eq!(race.ranks[0], 0);
            }
        }
    }

    #[test]
    fn manual_steering_is_independent_of_the_guide_and_nearby_cars() {
        for formula in [false, true] {
            for trial in [false, true] {
                let o = Options {
                    formula,
                    trial,
                    grid: "4".into(),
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
                for _ in 0..42 {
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
                grid: "2".into(),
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
