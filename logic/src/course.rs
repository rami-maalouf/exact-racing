use crate::line::{Line, wrap};
use crate::models::Model;
use crate::track::{AURELIA, CIRCUITS};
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
    const fn new([wall, kerb, rise, paved, gravel, strip]: [f32; 6]) -> Self {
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

pub const fn station(
    [x, z, h, bend, y, grade, sag, bank, half]: [f32; 9],
    left: [f32; 6],
    right: [f32; 6],
) -> Station {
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
        left: Verge::new(left),
        right: Verge::new(right),
    }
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
    pub key: &'static str,
    pub step: f32,
    pub start: f32,
    pub sectors: [f32; 2],
    pub rows: &'static [Station],
    pub paths: Option<&'static [&'static [f32]; Model::ALL.len()]>,
    // the part of the brake that the plan leaves out at the full side load of a turn.
    pub ease: f32,
    // people use less of a wide road than the line does, so the plan leaves them the grip for a tighter bend.
    pub wide: bool,
    // the part of the racing line that a driver surely uses. the plan also holds the speed for this shorter cut.
    pub cut: f32,
    plans: [OnceLock<Line>; Model::ALL.len()],
}

impl Circuit {
    // how far ahead a pilot watches the others. between the walls of a street nobody can leave the road, so there
    // they have to see a car that stands from the end of a long straight.
    pub fn sight(&self) -> f32 {
        if self.key == "vegas" { 130. } else { 42. }
    }

    // most bends of montreal are ten metres wide between their walls, with room for one car. nobody tries to pass there:
    // from the braking zone on, the pilots go in single file.
    pub fn single_file(&self, s: f32, v: f32) -> bool {
        self.key == "montreal"
            && (0..12).any(|k| {
                let r = self.at(s + 0.2 * v * k as f32);
                r.bend.abs() > 0.012 && r.half < 5.6
            })
    }

    pub const fn new(
        id: u8,
        key: &'static str,
        step: f32,
        start: f32,
        sectors: [f32; 2],
        paths: Option<&'static [&'static [f32]; Model::ALL.len()]>,
        rows: &'static [Station],
    ) -> Self {
        Self {
            id,
            key,
            step,
            start,
            sectors,
            paths,
            rows,
            ease: 0.,
            wide: false,
            cut: 1.,
            plans: [const { OnceLock::new() }; Model::ALL.len()],
        }
    }
    pub const fn easing(mut self, ease: f32) -> Self {
        self.ease = ease;
        self
    }
    pub const fn wide(mut self) -> Self {
        self.wide = true;
        self
    }
    pub const fn cutting(mut self, cut: f32) -> Self {
        self.cut = cut;
        self
    }
    pub fn named(key: &str) -> &'static Self {
        CIRCUITS
            .iter()
            .copied()
            .find(|c| c.key == key)
            .unwrap_or(&AURELIA)
    }
    // a street has its barriers at the edge of the road.
    pub fn street(&self) -> bool {
        let beside = |r: &Station| r.left.wall.min(r.right.wall) - r.half;
        self.rows.iter().any(|r| beside(r) < 1.)
    }
    pub(crate) fn plan(&'static self, model: impl Into<Model>) -> &'static Line {
        let model = model.into();
        self.plans[model as usize].get_or_init(|| Line::plan(self, model))
    }
    pub const fn length(&self) -> f32 {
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

impl Car {
    pub(crate) fn circuit(&self) -> &'static Circuit {
        CIRCUITS[self.venue as usize]
    }
    pub(crate) fn road(&self) -> Station {
        self.circuit().at(self.s)
    }
}
