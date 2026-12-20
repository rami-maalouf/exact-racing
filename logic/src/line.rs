use crate::track::{STEP, TRACK};
use crate::vehicle::Spec;
use exact_game::math;
use std::sync::LazyLock;

pub const LENGTH: f32 = TRACK.len() as f32 * STEP;

fn index(s: f32) -> (usize, usize, f32) {
    let u = (s / STEP).rem_euclid(TRACK.len() as f32);
    let i = u as usize % TRACK.len();
    (i, (i + 1) % TRACK.len(), u.fract())
}

pub fn wrap(angle: f32) -> f32 {
    use std::f32::consts::{PI, TAU};
    (angle + PI).rem_euclid(TAU) - PI
}

pub fn road(s: f32) -> (f32, f32) {
    let (i, j, f) = index(s);
    let [_, _, h, k] = TRACK[i];
    (h + wrap(TRACK[j][2] - h) * f, k + (TRACK[j][3] - k) * f)
}

#[derive(Default, Clone, Copy)]
pub struct Node {
    pub offset: f32,
    pub speed: f32,
    pub curve: f32,
}

pub struct Line(Vec<Node>);

static GT: LazyLock<Line> = LazyLock::new(|| Line::plan(Spec::GT));
static FORMULA: LazyLock<Line> = LazyLock::new(|| Line::plan(Spec::FORMULA));

pub fn plan(open: bool) -> &'static Line {
    if open {
        &FORMULA
    } else {
        &GT
    }
}

impl Line {
    pub fn at(&self, s: f32) -> Node {
        let (i, j, f) = index(s);
        let (a, b) = (self.0[i], self.0[j]);
        Node {
            offset: a.offset + (b.offset - a.offset) * f,
            speed: a.speed + (b.speed - a.speed) * f,
            curve: a.curve + (b.curve - a.curve) * f,
        }
    }

    fn plan(spec: Spec) -> Self {
        // score progressively wider apexes against the centerline using lap
        // time, so each class can trade distance for higher corner speeds.
        [(0., 0.), (38., 220.), (48., 260.), (58., 220.)]
            .into_iter()
            .map(|(lookahead, gain)| Self::candidate(spec, lookahead, gain))
            .min_by(|a, b| a.1.total_cmp(&b.1))
            .unwrap()
            .0
    }

    fn candidate(spec: Spec, lookahead: f32, gain: f32) -> (Self, f32) {
        let n = TRACK.len();
        let span = (lookahead / STEP).round() as usize;
        // aim inside where curvature peaks, unwinding toward the outside before and after.
        // smooth along the closed circuit so the first lap and flying lap have no seam.
        let mut offsets = vec![0.; n];
        for (i, v) in offsets.iter_mut().enumerate() {
            let a = TRACK[(i + n - span) % n][3];
            let b = TRACK[(i + span) % n][3];
            *v = ((TRACK[i][3] - (a + b) * 0.62) * gain).clamp(-3.6, 3.6);
        }
        let mut next = offsets.clone();
        for _ in 0..4 {
            for (i, v) in next.iter_mut().enumerate() {
                *v = (0..=12).map(|d| offsets[(i + d + n - 6) % n]).sum::<f32>() / 13.;
            }
            std::mem::swap(&mut offsets, &mut next);
        }
        let xy = |i: usize| {
            let i = i % n;
            let [x, z, h, _] = TRACK[i];
            [x + math::cos(h) * offsets[i], z + math::sin(h) * offsets[i]]
        };
        let mut nodes = Vec::with_capacity(n);
        for i in 0..n {
            let [x, z] = xy(i);
            let [ax, az] = xy(i + n - 5);
            let [bx, bz] = xy(i + 5);
            let change = wrap(math::atan2(bx - x, z - bz) - math::atan2(x - ax, az - z));
            let distance = ((bx - ax) * (bx - ax) + (bz - az) * (bz - az)).sqrt();
            let curve = 2. * change / distance.max(1.);
            // aero grip grows with v squared. leave reserve for small steering corrections.
            let cap = (spec.grip * 0.84 / (curve.abs() - spec.downforce * 0.84).max(0.0001)).sqrt();
            nodes.push(Node {
                offset: offsets[i],
                speed: spec.max.min(cap),
                curve,
            });
        }
        // propagate both constraints through the lap seam. a corner consumes
        // traction that would otherwise be available for braking or acceleration.
        for _ in 0..2 {
            for reverse in [true, false] {
                for k in 0..n {
                    let i = if reverse { n - 1 - k } else { k };
                    let j = if reverse {
                        (i + 1) % n
                    } else {
                        (i + n - 1) % n
                    };
                    let v = nodes[j].speed;
                    let fraction = (v * v * nodes[j].curve.abs() / spec.grip_at(v)).min(1.);
                    let reserve = (1. - fraction * fraction).sqrt();
                    let accel = if reverse {
                        spec.braking(v) * 0.81
                    } else {
                        spec.accel(v) * 0.98
                    };
                    let limit = (v * v + 2. * accel * STEP * reserve).sqrt();
                    nodes[i].speed = nodes[i].speed.min(limit);
                }
            }
        }
        let mut time = 0.;
        for (i, node) in nodes.iter().enumerate() {
            let [x, z] = xy(i);
            let [bx, bz] = xy(i + 1);
            let (dx, dz) = (bx - x, bz - z);
            time += (dx * dx + dz * dz).sqrt() / node.speed;
        }
        (Line(nodes), time)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cars_choose_distinct_lines_and_speed_plans_that_wrap_cleanly() {
        let gt = plan(false);
        let formula = plan(true);
        let mut spread = 0_f32;
        for i in 0..TRACK.len() {
            let s = i as f32 * STEP;
            let a = gt.at(s);
            let b = formula.at(s);
            spread = spread.max((a.offset - b.offset).abs());
            for node in [a, b] {
                assert!(node.offset.abs() <= 3.61);
                assert!(node.speed.is_finite() && node.speed > 0.);
            }
            assert!((gt.at(s - LENGTH).offset - a.offset).abs() < 0.001);
        }
        assert!(spread > 0.25);
        assert!(formula.at(0.).speed > gt.at(0.).speed);
    }
}
