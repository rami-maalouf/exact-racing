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
        // carrying speed matters more as aero load rises. score multiple
        // curvature/distance tradeoffs on the actual car's speed profile.
        let weight = spec.grip_at(0.) / spec.grip_at(40.);
        [0.00005, 0.0001, 0.00016, 0.00025, 0.00035]
            .into_iter()
            .map(|cost| Self::profile(spec, racing_path(cost * weight)))
            .min_by(|a, b| a.1.total_cmp(&b.1))
            .unwrap()
            .0
    }

    // work in metres along the chosen path, not centreline metres. a wide
    // corner and a cut apex cover different distances between two stations.
    fn profile(spec: Spec, offsets: Vec<f32>) -> (Self, f32) {
        let n = TRACK.len();
        let path: Vec<_> = TRACK
            .iter()
            .zip(&offsets)
            .map(|(&[x, z, h, _], &d)| {
                let (sin, cos) = math::sin_cos(h);
                [x + cos * d, z + sin * d]
            })
            .collect();
        let distance = |i: usize, j: usize| {
            let dx = path[i][0] - path[j][0];
            let dz = path[i][1] - path[j][1];
            (dx * dx + dz * dz).sqrt()
        };
        let mut segments = Vec::with_capacity(n);
        let mut nodes = Vec::with_capacity(n);
        for i in 0..n {
            segments.push(distance(i, (i + 1) % n));
            let a = (i + n - 3) % n;
            let b = (i + 3) % n;
            let [x, z] = path[i];
            let cross = (x - path[a][0]) * (path[b][1] - z) - (z - path[a][1]) * (path[b][0] - x);
            let curve = 2. * cross / (distance(i, a) * distance(i, b) * distance(a, b));
            let mut lo = 0.;
            let mut hi = spec.max;
            for _ in 0..12 {
                let v = (lo + hi) * 0.5;
                if v * v * curve.abs() <= spec.grip_at(v) * 0.91 {
                    lo = v;
                } else {
                    hi = v;
                }
            }
            nodes.push(Node {
                offset: offsets[i],
                speed: lo,
                curve,
            });
        }
        // propagate constraints across the lap seam in both directions.
        for _ in 0..2 {
            for braking in [true, false] {
                for k in 0..n {
                    let i = if braking { n - 1 - k } else { k };
                    let j = if braking {
                        (i + 1) % n
                    } else {
                        (i + n - 1) % n
                    };
                    let ds = segments[if braking { i } else { j }];
                    let v = nodes[j].speed;
                    let limit = budget(spec, v, nodes[j].curve, braking);
                    nodes[i].speed = nodes[i].speed.min((v * v + 2. * ds * limit).sqrt());
                }
            }
        }
        let time = (0..n)
            .map(|i| 2. * segments[i] / (nodes[i].speed + nodes[(i + 1) % n].speed))
            .sum();
        (Line(nodes), time)
    }
}

// quasi-steady load transfer for an axle pair on tarmac. force units here
// and in the chassis are newtons per kilogram.
pub(crate) fn load(spec: Spec, v: f32, ax: f32, ay: f32) -> (f32, f32, f32) {
    let grip = spec.grip_at(v);
    let roll = spec.grip * spec.height / 9.81;
    let front = ((spec.front * spec.grip + spec.aero_front * spec.downforce * v * v
        - ax * roll / spec.wheelbase)
        / grip)
        .clamp(0.16, 0.84);
    let shift = (ay * roll / (1.62 * grip)).clamp(-0.48, 0.48);
    let available = grip * (1. - 0.32 * shift * shift);
    (
        front * available,
        (1. - front) * available,
        (front + 0.018).min(0.85),
    )
}

// both axles must hold the corner. braking unloads the rear even when
// there is still ample grip on the front. accelerating does the converse.
pub(crate) fn traction(spec: Spec, v: f32, ay: f32, braking: bool) -> f32 {
    let coast = spec.resistance(v);
    let mut lo = 0.;
    let mut hi = if braking {
        spec.braking(v)
    } else {
        spec.accel(v) + coast
    };
    for _ in 0..8 {
        let force = 0.5 * (lo + hi);
        let ax = if braking {
            -force - coast
        } else {
            force - coast
        };
        let (front, rear, bias) = load(spec, v, ax, ay);
        let fx = if braking { force * bias } else { 0. };
        let rx = force - fx;
        let fy = ay * spec.front;
        let ry = ay - fy;
        if fx * fx + fy * fy <= front * front && rx * rx + ry * ry <= rear * rear {
            lo = force;
        } else {
            hi = force;
        }
    }
    lo
}

fn budget(spec: Spec, v: f32, curve: f32, braking: bool) -> f32 {
    let available = traction(spec, v, curve * v * v, braking);
    let coast = spec.resistance(v);
    if braking {
        coast + available * 0.955
    } else {
        (available - coast).max(0.)
    }
}

fn racing_path(distance_cost: f32) -> Vec<f32> {
    // solve for lateral displacement d. to first order the path curvature
    // is k + d'' + k²d. minimize its squared magnitude plus path length,
    // projecting every step back inside the available tarmac. the wider
    // stencil keeps the optimization sensitive to corners, not sample noise.
    const SPAN: usize = 6;
    let n = TRACK.len();
    let h = STEP * SPAN as f32;
    let scale = 1. / (h * h);
    let rate = 0.92 / (16. * scale * scale + 4. * scale * distance_cost);
    let mut offset = vec![0.; n];
    let mut guess = vec![0.; n];
    let mut curvature = vec![0.; n];
    let second =
        |v: &[f32], i: usize| (v[(i + n - SPAN) % n] + v[(i + SPAN) % n] - 2. * v[i]) * scale;
    for step in 0..124 {
        for (i, c) in curvature.iter_mut().enumerate() {
            let k = TRACK[i][3];
            *c = k + second(&guess, i) + k * k * guess[i];
        }
        let momentum = step as f32 / (step + 3) as f32;
        for i in 0..n {
            let k = TRACK[i][3];
            let gradient = second(&curvature, i) + k * k * curvature[i]
                - distance_cost * (curvature[i] - k * k * guess[i]);
            let d = (guess[i] - rate * gradient).clamp(-5.9, 5.9);
            guess[i] = d + momentum * (d - offset[i]);
            offset[i] = d;
        }
    }
    // blend neighbouring stencils and smooth the entry to active bounds.
    for _ in 0..3 {
        for (i, d) in guess.iter_mut().enumerate() {
            *d = (0..=10).map(|j| offset[(i + n - 5 + j) % n]).sum::<f32>() / 11.;
        }
        std::mem::swap(&mut offset, &mut guess);
    }
    offset
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn class_profiles_are_distinct_closed_and_inside_the_grip_limit() {
        let mut spread = 0_f32;
        for i in 0..TRACK.len() {
            let s = i as f32 * STEP;
            spread = spread.max((plan(false).at(s).offset - plan(true).at(s).offset).abs());
            for (line, spec) in [(plan(false), Spec::GT), (plan(true), Spec::FORMULA)] {
                let node = line.at(s);
                assert!(node.offset.abs() < 6.);
                assert!(node.speed > 0. && node.speed <= spec.max);
                assert!(node.speed * node.speed * node.curve.abs() <= spec.grip_at(node.speed));
                assert!((line.at(s - LENGTH).offset - node.offset).abs() < 0.001);
            }
        }
        assert!(spread > 0.25);
        assert!(plan(true).at(0.).speed > plan(false).at(0.).speed);
    }

    #[test]
    fn a_loaded_corner_leaves_less_braking_and_drive_force_than_a_straight() {
        for spec in [Spec::GT, Spec::FORMULA] {
            let v = 30.;
            for braking in [true, false] {
                let flat = traction(spec, v, 0., braking);
                let turning = traction(spec, v, 0.80 * spec.grip_at(v), braking);
                assert!(turning > 0. && turning < flat);
            }
        }
    }
}
