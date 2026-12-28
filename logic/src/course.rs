use crate::level::Level;
use crate::line::{Draft, Line, wrap};
use crate::models::Model;
use crate::track;
use crate::vehicle::{Car, Spec};
use exact_game::Vec2;
use std::sync::OnceLock;

#[derive(Clone, Copy)]
pub struct Verge {
    pub wall: f32,
    pub kerb: f32,
    pub rise: f32,
    pub paved: f32,
    pub gravel: f32,
    // inset gravel immediately beyond an exit kerb, with more asphalt after it.
    pub strip: f32,
}

impl Verge {
    fn new([wall, kerb, rise, paved, gravel, strip]: [f32; 6]) -> Self {
        Self {
            wall,
            kerb,
            rise,
            paved,
            gravel,
            strip,
        }
    }
    fn between(self, other: Self, t: f32) -> Self {
        Self {
            wall: self.wall + (other.wall - self.wall) * t,
            kerb: self.kerb + (other.kerb - self.kerb) * t,
            rise: self.rise + (other.rise - self.rise) * t,
            paved: self.paved + (other.paved - self.paved) * t,
            gravel: if t < 0.5 { self.gravel } else { other.gravel },
            strip: self.strip + (other.strip - self.strip) * t,
        }
    }
}

#[derive(Clone, Copy)]
pub struct Station {
    pub x: f32,
    pub z: f32,
    pub h: f32,
    pub bend: f32,
    pub y: f32,
    pub grade: f32,
    pub sag: f32,
    pub bank: f32,
    pub half: f32,
    pub left: Verge,
    pub right: Verge,
}

impl Station {
    pub fn side(self, offset: f32) -> Verge {
        if offset < 0. { self.left } else { self.right }
    }
    pub fn centre(self) -> Vec2 {
        Vec2::new(self.x, self.z)
    }
    // station is distance along the three-dimensional centreline. grade is
    // rise per metre travelled. bank is rise per metre to the driver's right.
    pub fn uphill(self) -> f32 {
        9.81 * self.grade
    }
    pub fn cross_slope(self) -> f32 {
        9.81 * self.bank
    }
    pub fn loaded(self, mut spec: Spec, speed: f32) -> Spec {
        let normal = (1. - self.grade * self.grade - self.bank * self.bank).sqrt();
        spec.normal = (normal + self.sag * speed * speed / 9.81).clamp(0.08, 3.);
        spec
    }
    pub fn scale(self, d: f32) -> f32 {
        (1. - d * self.bend).max(0.2)
    }
}

pub struct Circuit {
    pub id: u8,
    pub key: String,
    pub step: f32,
    pub start: f32,
    pub sectors: [f32; 2],
    pub rows: Vec<Station>,
    // the racing line of each car, as distances from the middle of the road. tools/apex.py finds them.
    pub paths: [Vec<f32>; Model::ALL.len()],
    // the part of the brake that the plan leaves out at the full side load of a turn.
    pub ease: f32,
    // people use less of a wide road than the line does, so the plan leaves them the grip for a tighter bend.
    pub wide: bool,
    // two cars fit side by side in every bend, so nobody slows down only because another car is near. costa aurelia alone is
    // so wide all the way round.
    pub roomy: bool,
    // the part of the racing line that a driver surely uses. the plan also holds the speed for this shorter cut.
    pub cut: f32,
    plans: [[OnceLock<Line>; Level::PLANS]; Model::ALL.len()],
}

impl Circuit {
    // a file begins with the name of its circuit, in sixteen bytes.
    pub fn name(file: &[u8]) -> &str {
        let name = file[..16].split(|&letter| letter == 0).next();
        std::str::from_utf8(name.unwrap_or_default()).expect("the name of a circuit")
    }

    // after the name come numbers of four bytes: a few about the lap, then one column after the other over all stations.
    // tools/track.mjs writes them.
    pub fn read(id: u8, file: &[u8]) -> Self {
        let mut numbers = file[16..]
            .chunks_exact(4)
            .map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]));
        let mut next = || numbers.next().expect("a whole road");
        let [count, _, step, start, first, second, ease, cut, wide] =
            std::array::from_fn(|_| next());
        let mut column = || (0..count as usize).map(|_| next()).collect();
        let columns: [Vec<f32>; 21] = std::array::from_fn(|_| column());
        let rows: Vec<_> = (0..count as usize).map(|i| {
            let middle: [f32; 9] = std::array::from_fn(|c| columns[c][i]);
            let [x, z, h, bend, y, grade, sag, bank, half] = middle;
            let side = |from: usize| Verge::new(std::array::from_fn(|c| columns[from + c][i]));
            Station {
                x,
                z,
                h,
                bend,
                y,
                grade,
                sag,
                bank,
                half,
                left: side(9),
                right: side(15),
            }
        }).collect();
        Self {
            id,
            key: Self::name(file).to_owned(),
            step,
            start,
            sectors: [first, second],
            roomy: rows.iter().all(|r: &Station| r.half > 7.4),
            rows,
            paths: std::array::from_fn(|_| column()),
            ease,
            wide: wide > 0.,
            cut,
            plans: Default::default(),
        }
    }

    // how far ahead a pilot watches the others. between the walls of a street nobody can leave the road, so there
    // they have to see a car that stands from the end of a long straight.
    pub fn sight(&self) -> f32 {
        if self.key == "vegas" { 130. } else { 42. }
    }
    // no car can leave the road here to go round another one.
    pub fn walled(&self) -> bool {
        matches!(self.key.as_str(), "vegas" | "monaco" | "miami")
    }

    // most bends of montreal are ten metres wide between their walls, with room for one car. nobody tries to pass there:
    // from the braking zone on, the pilots go in single file.
    // at monaco, fall in behind before the tightest bends between the barriers.
    // the two chicanes of monza turn a car twice within 50 m, and two cars side by side push each other over the kerb.
    pub fn single_file(&self, s: f32, v: f32) -> bool {
        let (bend, half) = match self.key.as_str() {
            "monaco" => (0.05, 5.),
            "montreal" => (0.012, 5.6),
            "monza" => (0.05, 8.),
            _ => return false,
        };
        (0..12).any(|k| {
            let r = self.at(s + 0.2 * v * k as f32);
            r.bend.abs() > bend && r.half < half
        })
    }

    // a street has its barriers at the edge of the road.
    pub fn street(&self) -> bool {
        let beside = |r: &Station| r.left.wall.min(r.right.wall) - r.half;
        self.rows.iter().any(|r| beside(r) < 1.)
    }
    // the plan of the reference driver, which the guide shows.
    pub(crate) fn plan(&'static self, model: impl Into<Model>) -> &'static Line {
        self.plan_of(model.into(), Level::Pro)
    }
    // what the drivers of a level plan for this car.
    pub(crate) fn plan_of(&'static self, model: Model, level: Level) -> &'static Line {
        let model = model.pace();
        let plan = &self.plans[model as usize][level.plan()];
        plan.get_or_init(|| Draft::of(self, model, level.nerve()).finish())
    }
    // the pilots study the road while the driver is still in the garage, a part of it in each tick. so a race starts at once.
    pub(crate) fn study(&'static self, model: Model, level: Level) {
        let model = model.pace();
        let missing = |l: &Level| self.plans[model as usize][l.plan()].get().is_none();
        let Some(next) = [Level::Pro, level].into_iter().find(missing) else {
            return;
        };
        let mut draft = Draft::of(self, model, next.nerve());
        if draft.advance(3000) {
            let _ = self.plans[model as usize][next.plan()].set(draft.finish());
        } else {
            draft.keep();
        }
    }
    pub fn length(&self) -> f32 {
        self.rows.len() as f32 * self.step
    }
    pub fn split(&self, index: usize) -> f32 {
        let lap = (index / 3) as f32;
        lap * self.length()
            + self
                .sectors
                .get(index % 3)
                .copied()
                .unwrap_or(self.length())
    }
    pub fn index(&self, s: f32) -> (usize, usize, f32) {
        let n = self.rows.len();
        let u = (s / self.step).rem_euclid(n as f32);
        let i = u as usize % n;
        (i, (i + 1) % n, u.fract())
    }
    pub fn at(&self, s: f32) -> Station {
        let (i, j, t) = self.index(s);
        let a = self.rows[i];
        let b = self.rows[j];
        let lerp = |a: f32, b: f32| a + (b - a) * t;
        Station {
            x: lerp(a.x, b.x),
            z: lerp(a.z, b.z),
            y: lerp(a.y, b.y),
            h: a.h + wrap(b.h - a.h) * t,
            bend: lerp(a.bend, b.bend),
            grade: lerp(a.grade, b.grade),
            sag: lerp(a.sag, b.sag),
            bank: lerp(a.bank, b.bank),
            half: lerp(a.half, b.half),
            left: a.left.between(b.left, t),
            right: a.right.between(b.right, t),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_pilots_know_the_road_after_a_moment_in_the_garage() {
        // a circuit of its own, because other tests ask for the plans of the shared ones.
        let file = include_bytes!("../roads/monaco.road");
        let road: &'static Circuit = Box::leak(Box::new(Circuit::read(63, file)));
        for model in [Model::Gt3, Model::Formula] {
            let known = || Level::ALL.map(|level| road.plans[model as usize][level.plan()].get().is_some());
            assert_eq!(known(), [false; 4]);
            (0..60).for_each(|_| road.study(model, Level::Elite));
            assert_eq!(known(), [false, false, true, true]);
            (0..60).for_each(|_| road.study(model, Level::Rookie));
            assert_eq!(known(), [true, false, true, true]);
        }
    }
}

impl Car {
    pub(crate) fn circuit(&self) -> &'static Circuit {
        track::numbered(self.venue)
    }
    pub(crate) fn road(&self) -> Station {
        self.circuit().at(self.s)
    }
}
