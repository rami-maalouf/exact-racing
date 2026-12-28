// a driver who has crashed can take the race back to a moment before it. the tape keeps the last seconds of the whole
// race, so the clock, the rivals and the tyres go back together with the car.
use crate::field::HZ;
use crate::line::Line;
use crate::vehicle::{Car, Spec};
use crate::{Options, Race};
use exact_game::{Data, math};

const LENGTH: usize = 24 * HZ as usize;
// a driver needs this long to see again what comes, and to do it better.
const LEAD: u32 = 5 * HZ / 2;
// a better place is not worth a longer way back than this.
const REACH: u32 = 12 * HZ;
// a blow changes the speed of the car at once, in metres per second. doors that touch in a turn stay far below this.
const CRASH: f32 = 4.;
// the wheels may cut a corner, and a slide may be caught. both take less than this.
const DOUBT: u32 = HZ / 4;
const CALM: u32 = 5 * HZ / 2;

// the worst one counts.
#[derive(Clone, Copy, Default, PartialEq, PartialOrd, Debug, Data)]
enum Trouble {
    #[default]
    None,
    Off,
    Spin,
    Crash,
}

#[derive(Clone, Default, Data)]
struct Moment {
    ticks: u32,
    cars: Vec<Car>,
    sectors: u32,
    last: f32,
    best: f32,
    sector_start: f32,
}

#[derive(Default, Data)]
pub(crate) struct Tape {
    // the last one is the present.
    moments: Vec<Moment>,
    trouble: Trouble,
    since: u32,
    doubt: u32,
    calm: u32,
    // while the race runs back: the moment that it goes to, and the longest step to it.
    target: Option<u32>,
    stride: u32,
}

impl Car {
    // under control: along the road, with the whole car on it, now and half a second later.
    fn steady(&self, spec: Spec) -> bool {
        let road = self.road();
        let (sin, cos) = math::sin_cos(self.relative);
        let across = sin * self.speed + cos * self.lateral;
        let room = road.half - spec.half_width;
        self.speed > 8.
            && self.impact < 0.1
            && self.relative.abs() < 0.3
            && self.offset.abs() < room
            && (self.offset + 0.5 * across).abs() < room
    }

    // slow enough for the road ahead, with a second left before the brakes have to work.
    fn in_time(&self, line: &Line) -> bool {
        let limit = |s| line.at(s).speed + 1.;
        self.speed < limit(self.s) && self.speed < limit(self.s + self.speed)
    }
}

impl Tape {
    pub fn rolling(&self) -> bool {
        self.target.is_some()
    }

    // what the page tells the driver. nobody needs it while the race already runs back.
    pub fn trouble(&self) -> &'static str {
        match self.trouble {
            _ if self.rolling() => "",
            Trouble::None => "",
            Trouble::Off => "off",
            Trouble::Spin => "spin",
            Trouble::Crash => "crash",
        }
    }

    pub fn forgive(&mut self) {
        self.trouble = Trouble::None;
        (self.doubt, self.calm) = (0, 0);
    }

    pub fn watch(&mut self, car: &Car, spec: Spec, ticks: u32) {
        let loose = car.loose(spec);
        let seen = if car.impact > CRASH {
            Trouble::Crash
        } else if car.relative.abs() > 1.4 {
            Trouble::Spin
        } else if loose > 0.6 {
            Trouble::Off
        } else {
            Trouble::None
        };
        let bad = seen != Trouble::None;
        self.doubt = if bad { self.doubt + 1 } else { 0 };
        let sure = seen == Trouble::Crash || self.doubt >= DOUBT;
        if sure {
            if self.trouble == Trouble::None {
                self.since = ticks.saturating_sub(self.doubt);
            }
            if seen > self.trouble {
                self.trouble = seen;
            }
        }
        let fine = !bad && loose < 0.3 && car.relative.abs() < 0.5 && car.speed > 10.;
        self.calm = if fine { self.calm + 1 } else { 0 };
        if self.calm >= CALM {
            self.trouble = Trouble::None;
        }
    }

    fn keep(&mut self, moment: Moment) {
        if self.moments.len() == LENGTH {
            // who stands in the gravel for a minute still gets back to the road.
            if self.trouble != Trouble::None {
                return;
            }
            self.moments.remove(0);
        }
        self.moments.push(moment);
    }

    // the last good moment that lies far enough before the trouble.
    fn place(&self, from: u32, line: &Line, spec: Spec) -> usize {
        let count = self.moments.partition_point(|m| m.ticks + LEAD <= from);
        let find = |good: &dyn Fn(&Car) -> bool| {
            (0..count)
                .rev()
                .take_while(|&i| self.moments[i].ticks + LEAD + REACH > from)
                .find(|&i| good(&self.moments[i].cars[0]))
        };
        find(&|car| car.steady(spec) && car.in_time(line))
            .or_else(|| find(&|car| car.steady(spec)))
            // so soon after the start there is only the grid.
            .unwrap_or(count.saturating_sub(REACH as usize))
    }

    // one more wish while the race runs back takes it back further.
    fn wind(&mut self, ticks: u32, line: &Line, spec: Spec) {
        let from = match (self.target, self.trouble) {
            (Some(target), _) => self.moments[target as usize].ticks,
            (None, Trouble::None) => ticks,
            _ => self.since,
        };
        let target = self.place(from, line, spec);
        let way = self.moments.len().saturating_sub(target + 1);
        if way > 0 {
            self.target = Some(target as u32);
            self.stride = (way as u32 / 30).max(12);
        }
    }

    // the film runs back fast and slows down before it stops, so the driver sees where the race goes on.
    fn roll(&mut self) -> Option<Moment> {
        let target = self.target? as usize;
        let way = self.moments.len() - 1 - target;
        self.moments
            .truncate(self.moments.len() - (way / 10).clamp(1, self.stride as usize));
        if self.moments.len() == target + 1 {
            self.target = None;
            self.forgive();
        }
        self.moments.last().cloned()
    }
}

impl Race {
    pub(crate) fn record(&mut self) {
        self.tape.keep(Moment {
            ticks: self.ticks,
            cars: self.cars.clone(),
            sectors: self.sectors.len() as u32,
            last: self.last,
            best: self.best,
            sector_start: self.sector_start,
        });
    }

    // true while the race runs back. then nobody drives.
    pub(crate) fn rewinds(&mut self, o: &Options, line: &Line, spec: Spec) -> bool {
        if self.rewind != o.rewind {
            self.rewind = o.rewind;
            if !o.automatic {
                self.tape.wind(self.ticks, line, spec);
            }
        }
        let Some(moment) = self.tape.roll() else {
            return false;
        };
        // a rewind leaves the same continuous drive. keep any earlier recovery or demo flag.
        // what the driver asked for on the way back does not count.
        self.recovery = o.recovery;
        self.shifts = 0;
        self.ticks = moment.ticks;
        self.cars = moment.cars;
        self.sectors.truncate(moment.sectors as usize);
        self.last = moment.last;
        self.best = moment.best;
        self.sector_start = moment.sector_start;
        true
    }
}

#[cfg(test)]
mod tests;
