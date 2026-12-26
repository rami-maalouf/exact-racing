use crate::course::{Circuit, Station};
use crate::models::Model;
#[cfg(test)]
use crate::track::AURELIA;
use crate::vehicle::{Loads, Spec};
use exact_game::math;

pub fn wrap(angle: f32) -> f32 {
    use std::f32::consts::{PI, TAU};
    (angle + PI).rem_euclid(TAU) - PI
}

#[derive(Default, Clone, Copy)]
pub struct Node {
    pub offset: f32,
    pub speed: f32,
    pub curve: f32,
}

pub struct Line {
    course: &'static Circuit,
    nodes: Vec<Node>,
    traffic: Vec<Node>,
}

#[cfg(test)]
pub fn plan(open: bool) -> &'static Line {
    AURELIA.plan(open)
}

impl Line {
    pub fn at(&self, s: f32) -> Node {
        self.sample(s, &self.nodes)
    }
    pub fn paired(&self, s: f32) -> Option<Node> {
        (!self.traffic.is_empty()).then(|| self.sample(s, &self.traffic))
    }
    fn sample(&self, s: f32, nodes: &[Node]) -> Node {
        let (i, j, f) = self.course.index(s);
        let (a, b) = (nodes[i], nodes[j]);
        Node {
            offset: a.offset + (b.offset - a.offset) * f,
            speed: a.speed + (b.speed - a.speed) * f,
            curve: a.curve + (b.curve - a.curve) * f,
        }
    }

    pub(crate) fn plan(course: &'static Circuit, model: Model) -> Self {
        let spec = model.spec();
        if let Some(paths) = &course.paths {
            let offsets = &paths[model as usize];
            // running two abreast leaves less track for each car. plan a
            // second speed profile so braking starts before a contested apex.
            assert_eq!(offsets.len(), course.rows.len());
            // the gt needs steering reserve on the long loaded turns.
            let fraction = match model {
                Model::Formula => 0.91,
                // the barriers of a street leave it no room to run wide.
                Model::Vector if course.street() => 0.73,
                Model::Vector => 0.84,
                _ => {
                    let roll = spec.grip * spec.height / (2. * 9.81 * spec.half_track);
                    0.89 - 0.32 * roll * roll
                }
            };
            let mut line = Self::profile(course, spec, offsets.to_vec(), fraction).0;
            // a chicane between walls is quick only for a car that cuts all of it. who dares
            // less drives a tighter turn, so hold the lower one of the two speeds.
            if course.cut < 1. {
                let shorter = offsets.iter().map(|d| d * course.cut).collect();
                let careful = Self::profile(course, spec, shorter, fraction).0;
                for (node, other) in line.nodes.iter_mut().zip(&careful.nodes) {
                    node.speed = node.speed.min(other.speed);
                }
            }
            line.traffic = Self::profile(
                course,
                spec,
                offsets.iter().map(|d| d * 0.52).collect(),
                fraction,
            )
            .0
            .nodes;
            return line;
        }
        // carrying speed matters more as aero load rises. score multiple
        // curvature/distance tradeoffs on the actual car's speed profile.
        let weight = spec.grip_at(0.) / spec.grip_at(40.);
        [0.00005, 0.0001, 0.00016, 0.00025, 0.00035]
            .into_iter()
            .map(|cost| Self::profile(course, spec, racing_path(course, cost * weight), 0.91))
            .min_by(|a, b| a.1.total_cmp(&b.1))
            .unwrap()
            .0
    }

    // work in metres along the chosen path, not centreline metres. a wide
    // corner and a cut apex cover different distances between two stations.
    fn profile(
        course: &'static Circuit,
        spec: Spec,
        offsets: Vec<f32>,
        fraction: f32,
    ) -> (Self, f32) {
        let n = course.rows.len();
        let trace = |share: f32| -> Vec<[f32; 3]> {
            let point = |(road, &offset): (&Station, &f32)| {
                let (d, (sin, cos)) = (offset * share, math::sin_cos(road.h));
                [road.x + cos * d, road.z + sin * d, road.y + road.bank * d]
            };
            course.rows.iter().zip(&offsets).map(point).collect()
        };
        let distance = |path: &[[f32; 3]], i: usize, j: usize| {
            let dx = path[i][0] - path[j][0];
            let dz = path[i][1] - path[j][1];
            let dy = path[i][2] - path[j][2];
            (dx * dx + dz * dz + dy * dy).sqrt()
        };
        let bend = |path: &[[f32; 3]], i: usize, reach: usize| {
            let (a, b) = ((i + n - reach) % n, (i + reach) % n);
            let [x, z, _] = path[i];
            let cross = (x - path[a][0]) * (path[b][1] - z) - (z - path[a][1]) * (path[b][0] - x);
            2. * cross / (distance(path, i, a) * distance(path, i, b) * distance(path, a, b))
        };
        let path = trace(1.);
        // people keep away from the edges and use about three quarters of the line. where a wide road
        // straightens a bend much, theirs is far tighter, and the speed must leave them the grip for it.
        let careful = course.wide.then(|| trace(0.75));
        let mut segments = Vec::with_capacity(n);
        let mut nodes = Vec::with_capacity(n);
        for i in 0..n {
            segments.push(distance(&path, i, (i + 1) % n));
            let curve = bend(&path, i, 3);
            let tighter = careful.as_ref().map_or(0., |path| bend(path, i, 10));
            // in a street hairpin the wheels stand across the road and lose a part of
            // their force. no bend of a permanent circuit is this tight.
            let fraction = if course.rows[i].bend.abs() > 0.09 {
                fraction * 0.9
            } else {
                fraction
            };
            let mut lo = 0.;
            let mut hi = spec.max;
            for _ in 0..12 {
                let v = (lo + hi) * 0.5;
                let road = course.rows[i];
                let load = |curve: f32| (v * v * curve + road.cross_slope()).abs();
                let grip = spec.on_path(road, offsets[i], v, curve).grip_at(v);
                if load(curve) <= grip * fraction && load(tighter) <= grip {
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
                    // the rack is already turning towards the next few metres as
                    // brake pressure comes off. reserve grip for that direction.
                    let mut node = nodes[j];
                    if braking && spec.production() {
                        let k = (j + (v * 0.17 / course.step).round() as usize) % n;
                        if nodes[k].curve.abs() > node.curve.abs() {
                            node.curve = nodes[k].curve;
                        }
                    }
                    let limit = budget(spec, course.rows[j], node, braking, course.ease);
                    nodes[i].speed = nodes[i].speed.min((v * v + 2. * ds * limit).max(0.).sqrt());
                }
            }
        }
        let time = (0..n)
            .map(|i| 2. * segments[i] / (nodes[i].speed + nodes[(i + 1) % n].speed))
            .sum();
        (
            Line {
                course,
                nodes,
                traffic: vec![],
            },
            time,
        )
    }
}

// the front tyres must keep turning as load moves rearward under power.
// an unloaded inside rear cannot deliver its half of the available torque.
pub(crate) fn traction(spec: Spec, v: f32, ay: f32, braking: bool) -> f32 {
    let drive = spec.thrust(v);
    let mut lo = 0.;
    let mut hi = if braking { spec.braking(v) } else { drive };
    for _ in 0..8 {
        let force = 0.5 * (lo + hi);
        let ax = if braking { -force } else { force };
        let Loads {
            front,
            rear,
            bias,
            left,
        } = spec.loads(v, ax, ay);
        let fy = ay * spec.front;
        let ry = ay - fy;
        let fx = force * if braking { bias } else { spec.front_drive };
        let rear_drive = drive * (1. - spec.front_drive);
        let rear_limit = (rear * rear - ry * ry).max(0.).sqrt();
        let available = if braking {
            rear_limit
        } else {
            (rear_limit * left).min(0.5 * rear_drive)
                + (rear_limit * (1. - left)).min(0.5 * rear_drive)
        };
        if fx * fx + fy * fy <= front * front && force - fx <= available {
            lo = force;
        } else {
            hi = force;
        }
    }
    lo
}

fn budget(spec: Spec, road: Station, node: Node, braking: bool, ease: f32) -> f32 {
    let Node {
        offset,
        speed: v,
        curve,
    } = node;
    let spec = spec.on_path(road, offset, v, curve);
    let ay = curve * v * v + road.cross_slope();
    let available = traction(spec, v, ay, braking);
    let coast = spec.resistance(v) + road.uphill();
    if braking {
        // no driver gives back the brake exactly along the edge of the grip. a little too fast at the
        // turn-in needs more side force, that leaves less brake, and the car runs wide at the exit.
        let load = ay / spec.grip_at(v);
        let available = available * (1. - ease * load * load);
        coast + available * if spec.max < 90. { 0.925 } else { 0.955 }
    } else {
        (available - coast - spec.scrub(v, ay)).max(0.)
    }
}

fn racing_path(course: &Circuit, distance_cost: f32) -> Vec<f32> {
    // solve for lateral displacement d. to first order the path curvature
    // is k + d'' + k²d. minimize its squared magnitude plus path length,
    // projecting every step back inside the available tarmac. the wider
    // stencil keeps the optimization sensitive to corners, not sample noise.
    const SPAN: usize = 6;
    let n = course.rows.len();
    let h = course.step * SPAN as f32;
    let scale = 1. / (h * h);
    let rate = 0.92 / (16. * scale * scale + 4. * scale * distance_cost);
    let mut offset = vec![0.; n];
    let mut guess = vec![0.; n];
    let mut curvature = vec![0.; n];
    let second =
        |v: &[f32], i: usize| (v[(i + n - SPAN) % n] + v[(i + SPAN) % n] - 2. * v[i]) * scale;
    for step in 0..124 {
        for (i, c) in curvature.iter_mut().enumerate() {
            let k = course.rows[i].bend;
            *c = k + second(&guess, i) + k * k * guess[i];
        }
        let momentum = step as f32 / (step + 3) as f32;
        for i in 0..n {
            let k = course.rows[i].bend;
            let gradient = second(&curvature, i) + k * k * curvature[i]
                - distance_cost * (curvature[i] - k * k * guess[i]);
            let edge = course.rows[i].half - 1.6;
            let d = (guess[i] - rate * gradient).clamp(-edge, edge);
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
    use crate::track::{AUSTIN, MONTREAL, SPA, SPIELBERG};

    #[test]
    fn class_profiles_are_distinct_closed_and_inside_the_grip_limit() {
        let mut spread = 0_f32;
        for i in 0..AURELIA.rows.len() {
            let s = i as f32 * AURELIA.step;
            spread = spread.max((plan(false).at(s).offset - plan(true).at(s).offset).abs());
            for (line, spec) in [(plan(false), Spec::GT), (plan(true), Spec::FORMULA)] {
                let node = line.at(s);
                assert!(node.offset.abs() < 6.);
                assert!(node.speed > 0. && node.speed <= spec.max);
                assert!(node.speed * node.speed * node.curve.abs() <= spec.grip_at(node.speed));
                assert!((line.at(s - AURELIA.length()).offset - node.offset).abs() < 0.001);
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

    #[test]
    fn a_wide_road_leaves_grip_for_a_driver_who_uses_three_quarters_of_the_line() {
        assert!(AUSTIN.wide && [&AURELIA, &SPA, &SPIELBERG].iter().all(|c| !c.wide));
        let n = AUSTIN.rows.len();
        for model in Model::ALL {
            let (line, spec) = (AUSTIN.plan(model), model.spec());
            let at = |i: usize| {
                let (road, d) = (AUSTIN.rows[i % n], 0.75 * line.nodes[i % n].offset);
                let (sin, cos) = math::sin_cos(road.h);
                [road.x + cos * d, road.z + sin * d]
            };
            let far = |p: [f32; 2], q: [f32; 2]| ((p[0] - q[0]).powi(2) + (p[1] - q[1]).powi(2)).sqrt();
            for i in 0..n {
                let [a, b, c] = [at(i + n - 10), at(i), at(i + 10)];
                let cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
                let tighter = 2. * cross / (far(a, b) * far(b, c) * far(a, c));
                let Node { offset, speed: v, curve } = line.nodes[i];
                let grip = spec.on_path(AUSTIN.rows[i], offset, v, curve).grip_at(v);
                let load = (v * v * tighter + AUSTIN.rows[i].cross_slope()).abs();
                assert!(load < 1.02 * grip, "{model:?} station {i}: {load} of {grip}");
            }
        }
    }

    #[test]
    fn a_plan_can_leave_brake_for_the_turn_and_the_first_circuits_keep_theirs() {
        assert!([&AURELIA, &SPA, &SPIELBERG].iter().all(|c| c.ease == 0.));
        let (road, v) = (AURELIA.rows[0], 30.);
        for spec in [Spec::GT, Spec::FORMULA] {
            let brake = |load: f32, ease| {
                let curve = load * spec.grip_at(v) / (v * v);
                budget(spec, road, Node { offset: 0., speed: v, curve }, true, ease)
            };
            assert_eq!(brake(0., 0.3), brake(0., 0.));
            assert!(brake(0.8, 0.3) < 0.9 * brake(0.8, 0.));
        }
    }

    #[test]
    fn a_plan_can_hold_for_a_shorter_cut_and_the_first_circuits_keep_theirs() {
        assert!([&AURELIA, &SPA, &SPIELBERG].iter().all(|c| c.cut == 1.));
        let file = include_bytes!("../roads/montreal.road");
        let whole = Box::leak(Box::new(Circuit::read(MONTREAL.id, file)));
        whole.cut = 1.;
        let whole: &'static Circuit = whole;
        let speeds = |s| [*MONTREAL, whole].map(|c| c.plan(Model::G63).at(s).speed);
        // the last chicane asks for more care, and the straight before it for none.
        let [careful, quick] = speeds(3_925.);
        assert!((0.8..0.99).contains(&(careful / quick)), "{careful} {quick}");
        let [careful, quick] = speeds(3_600.);
        assert!((careful - quick).abs() < 0.01, "{careful} {quick}");
    }
}
