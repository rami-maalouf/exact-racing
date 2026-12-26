use crate::course::{Circuit, Station};
use crate::level::Nerve;
use crate::models::Model;
#[cfg(test)]
use crate::track::AURELIA;
use crate::vehicle::{Loads, Spec};
use exact_game::math;
use std::sync::Mutex;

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
}

// the plan of one car for one circuit, which grows by a part at a time. it takes ten milliseconds, and nobody should wait
// for it: neither a picture in the garage nor the start of a race.
pub struct Draft {
    course: &'static Circuit,
    model: Model,
    nerve: Nerve,
    fraction: f32,
    // what is left to try: shares of the measured line, or on a road without one what a metre more may cost.
    tries: std::vec::IntoIter<f32>,
    search: Option<Search>,
    profile: Option<Profile>,
    done: Vec<Profile>,
}

// the one that grows while the driver is still in the garage.
static DRAFT: Mutex<Option<Draft>> = Mutex::new(None);

impl Draft {
    // goes on with the draft of this car and driver on this circuit, or begins it.
    pub(crate) fn of(course: &'static Circuit, model: Model, nerve: Nerve) -> Self {
        let own = |draft: &mut Self| {
            std::ptr::eq(draft.course, course) && draft.model == model && draft.nerve == nerve
        };
        let kept = DRAFT.lock().unwrap().take_if(own);
        kept.unwrap_or_else(|| Self::new(course, model, nerve))
    }
    pub(crate) fn keep(self) {
        *DRAFT.lock().unwrap() = Some(self);
    }

    fn new(course: &'static Circuit, model: Model, nerve: Nerve) -> Self {
        let spec = model.spec();
        let (fraction, tries) = if course.paths.is_some() {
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
            // running two abreast leaves less track for each car. plan a
            // second speed profile so braking starts before a contested apex.
            // and a chicane between walls is quick only for a car that cuts all of it.
            let shorter = (course.cut < 1.).then_some(course.cut * nerve.width);
            let shares = [Some(nerve.width), Some(0.52), shorter];
            (fraction, shares.into_iter().flatten().collect())
        } else {
            // carrying speed matters more as aero load rises. score multiple
            // curvature/distance tradeoffs on the actual car's speed profile.
            let weight = spec.grip_at(0.) / spec.grip_at(40.);
            let costs = [0.00005, 0.0001, 0.00016, 0.00025, 0.00035];
            (0.91, costs.map(|cost| cost * weight).to_vec())
        };
        Self {
            course,
            model,
            nerve,
            fraction,
            tries: Vec::into_iter(tries),
            search: None,
            profile: None,
            done: vec![],
        }
    }

    // looks at some more stations of the road. true when nothing is left to do.
    pub(crate) fn advance(&mut self, stations: usize) -> bool {
        let course = self.course;
        let mut left = stations;
        while left > 0 {
            if let Some(profile) = &mut self.profile {
                left -= 1;
                if !profile.advance() {
                    self.done.extend(self.profile.take());
                }
            } else if let Some(search) = &mut self.search {
                // a round of the search does little at each station of the lap.
                left = left.saturating_sub(course.rows.len() / 8);
                if search.round() {
                    let mut path = self.search.take().map(Search::path).unwrap_or_default();
                    path.iter_mut().for_each(|d| *d *= self.nerve.width);
                    self.profile = Some(Profile::new(course, self.model, path, self.fraction, self.nerve));
                }
            } else if let Some(next) = self.tries.next() {
                if let Some(paths) = &course.paths {
                    let path = paths[self.model as usize].iter().map(|d| d * next).collect();
                    self.profile = Some(Profile::new(course, self.model, path, self.fraction, self.nerve));
                } else {
                    self.search = Some(Search::new(course, next));
                }
            } else {
                return true;
            }
        }
        false
    }

    pub(crate) fn finish(mut self) -> Line {
        while !self.advance(usize::MAX) {}
        let course = self.course;
        let mut done = self.done.into_iter();
        if course.paths.is_none() {
            let nodes = done
                .min_by(|a, b| a.time().total_cmp(&b.time()))
                .unwrap()
                .nodes;
            let traffic = vec![];
            return Line { course, nodes, traffic };
        }
        let mut next = || done.next().map(|profile| profile.nodes);
        let (mut nodes, traffic) = (next().unwrap(), next().unwrap());
        // who dares less in a chicane drives a tighter turn, so hold the lower one of the two speeds.
        for (node, other) in nodes.iter_mut().zip(next().iter().flatten()) {
            node.speed = node.speed.min(other.speed);
        }
        Line { course, nodes, traffic }
    }
}

// how fast a car can follow a path across the road.
struct Profile {
    course: &'static Circuit,
    spec: Spec,
    fraction: f32,
    nerve: Nerve,
    path: Vec<[f32; 3]>,
    careful: Option<Vec<[f32; 3]>>,
    segments: Vec<f32>,
    nodes: Vec<Node>,
    seen: usize,
}

fn distance(path: &[[f32; 3]], i: usize, j: usize) -> f32 {
    let dx = path[i][0] - path[j][0];
    let dz = path[i][1] - path[j][1];
    let dy = path[i][2] - path[j][2];
    (dx * dx + dz * dz + dy * dy).sqrt()
}

fn bend(path: &[[f32; 3]], i: usize, reach: usize) -> f32 {
    let n = path.len();
    let (a, b) = ((i + n - reach) % n, (i + reach) % n);
    let [x, z, _] = path[i];
    let cross = (x - path[a][0]) * (path[b][1] - z) - (z - path[a][1]) * (path[b][0] - x);
    2. * cross / (distance(path, i, a) * distance(path, i, b) * distance(path, a, b))
}

impl Profile {
    // work in metres along the chosen path, not centreline metres. a wide
    // corner and a cut apex cover different distances between two stations.
    fn new(course: &'static Circuit, model: Model, offsets: Vec<f32>, fraction: f32, nerve: Nerve) -> Self {
        let trace = |share: f32| -> Vec<[f32; 3]> {
            let point = |(road, &offset): (&Station, &f32)| {
                let (d, (sin, cos)) = (offset * share, math::sin_cos(road.h));
                [road.x + cos * d, road.z + sin * d, road.y + road.bank * d]
            };
            course.rows.iter().zip(&offsets).map(point).collect()
        };
        let node = |&offset: &f32| Node { offset, ..Default::default() };
        Self {
            course,
            spec: model.spec(),
            fraction,
            nerve,
            path: trace(1.),
            // people keep away from the edges and use about three quarters of the line. where a wide road
            // straightens a bend much, theirs is far tighter, and the speed must leave them the grip for it.
            careful: course.wide.then(|| trace(0.75)),
            segments: vec![0.; offsets.len()],
            nodes: offsets.iter().map(node).collect(),
            seen: 0,
        }
    }

    // looks at the next station. false when the speed is known all round the lap.
    fn advance(&mut self) -> bool {
        let n = self.nodes.len();
        let (pass, k) = (self.seen / n, self.seen % n);
        self.seen += 1;
        match pass {
            0 => self.corner(k),
            // propagate constraints across the lap seam in both directions, twice.
            1 | 3 => self.carry(true, n - 1 - k),
            _ => self.carry(false, k),
        }
        self.seen < 5 * n
    }

    // the speed at which the tyres hold this bend.
    fn corner(&mut self, i: usize) {
        let (spec, path) = (self.spec, &self.path);
        self.segments[i] = distance(path, i, (i + 1) % path.len());
        let curve = bend(path, i, 3);
        let tighter = self.careful.as_ref().map_or(0., |path| bend(path, i, 10));
        let road = self.course.rows[i];
        // in a street hairpin the wheels stand across the road and lose a part of
        // their force. no bend of a permanent circuit is this tight.
        let fraction = if road.bend.abs() > 0.09 {
            self.fraction * 0.9
        } else {
            self.fraction
        };
        let node = &mut self.nodes[i];
        let mut lo = 0.;
        // a driver who takes a bend slower than the tyres allow also slows for bends that nobody else notices.
        let mut hi = spec.max / self.nerve.corner;
        for _ in 0..12 {
            let v = (lo + hi) * 0.5;
            let load = |curve: f32| (v * v * curve + road.cross_slope()).abs();
            let grip = spec.on_path(road, node.offset, v, curve).grip_at(v);
            if load(curve) <= grip * fraction && load(tighter) <= grip {
                lo = v;
            } else {
                hi = v;
            }
        }
        node.speed = (lo * self.nerve.corner).min(spec.max);
        node.curve = curve;
    }

    // no station is faster than its neighbour allows, by the brakes or by the engine.
    fn carry(&mut self, braking: bool, i: usize) {
        let (n, spec, nodes) = (self.nodes.len(), self.spec, &mut self.nodes);
        let j = if braking {
            (i + 1) % n
        } else {
            (i + n - 1) % n
        };
        let ds = self.segments[if braking { i } else { j }];
        let v = nodes[j].speed;
        // the rack is already turning towards the next few metres as
        // brake pressure comes off. reserve grip for that direction.
        let mut node = nodes[j];
        if braking && spec.production() {
            let k = (j + (v * 0.17 / self.course.step).round() as usize) % n;
            if nodes[k].curve.abs() > node.curve.abs() {
                node.curve = nodes[k].curve;
            }
        }
        let share = if braking { self.nerve.brake } else { 1. };
        let limit = share * budget(spec, self.course.rows[j], node, braking, self.course.ease);
        nodes[i].speed = nodes[i].speed.min((v * v + 2. * ds * limit).max(0.).sqrt());
    }

    fn time(&self) -> f32 {
        let (n, nodes) = (self.nodes.len(), &self.nodes);
        (0..n)
            .map(|i| 2. * self.segments[i] / (nodes[i].speed + nodes[(i + 1) % n].speed))
            .sum()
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

// solve for lateral displacement d. to first order the path curvature
// is k + d'' + k²d. minimize its squared magnitude plus path length,
// projecting every step back inside the available tarmac. the wider
// stencil keeps the optimization sensitive to corners, not sample noise.
struct Search {
    course: &'static Circuit,
    distance_cost: f32,
    offset: Vec<f32>,
    guess: Vec<f32>,
    curvature: Vec<f32>,
    rounds: usize,
}

impl Search {
    const SPAN: usize = 6;

    fn new(course: &'static Circuit, distance_cost: f32) -> Self {
        let flat = || vec![0.; course.rows.len()];
        Self {
            course,
            distance_cost,
            offset: flat(),
            guess: flat(),
            curvature: flat(),
            rounds: 0,
        }
    }

    // goes round the lap once. true when the path is good.
    fn round(&mut self) -> bool {
        let Self {
            course,
            distance_cost,
            offset,
            guess,
            curvature,
            rounds,
        } = self;
        let (distance_cost, n) = (*distance_cost, course.rows.len());
        let h = course.step * Self::SPAN as f32;
        let scale = 1. / (h * h);
        let rate = 0.92 / (16. * scale * scale + 4. * scale * distance_cost);
        let second = |v: &[f32], i: usize| {
            (v[(i + n - Self::SPAN) % n] + v[(i + Self::SPAN) % n] - 2. * v[i]) * scale
        };
        for (i, c) in curvature.iter_mut().enumerate() {
            let k = course.rows[i].bend;
            *c = k + second(guess, i) + k * k * guess[i];
        }
        let momentum = *rounds as f32 / (*rounds + 3) as f32;
        for i in 0..n {
            let k = course.rows[i].bend;
            let gradient = second(curvature, i) + k * k * curvature[i]
                - distance_cost * (curvature[i] - k * k * guess[i]);
            let edge = course.rows[i].half - 1.6;
            let d = (guess[i] - rate * gradient).clamp(-edge, edge);
            guess[i] = d + momentum * (d - offset[i]);
            offset[i] = d;
        }
        *rounds += 1;
        *rounds == 124
    }

    // blend neighbouring stencils and smooth the entry to active bounds.
    fn path(self) -> Vec<f32> {
        let (mut offset, mut guess, n) = (self.offset, self.guess, self.course.rows.len());
        for _ in 0..3 {
            for (i, d) in guess.iter_mut().enumerate() {
                *d = (0..=10).map(|j| offset[(i + n - 5 + j) % n]).sum::<f32>() / 11.;
            }
            std::mem::swap(&mut offset, &mut guess);
        }
        offset
    }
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
    fn a_plan_that_grows_in_parts_is_the_same_as_one_made_at_once() {
        for course in [*AURELIA, *MONTREAL] {
            let (mut draft, mut parts) = (Draft::new(course, Model::Gt3, Nerve::WHOLE), 1);
            while !draft.advance(3_000) {
                parts += 1;
            }
            assert!(parts > 5);
            let (grown, whole) = (draft.finish(), Draft::new(course, Model::Gt3, Nerve::WHOLE).finish());
            let numbers = |line: &Line| -> Vec<[f32; 3]> {
                let nodes = line.nodes.iter().chain(&line.traffic);
                nodes.map(|n| [n.offset, n.speed, n.curve]).collect()
            };
            assert!(numbers(&grown) == numbers(&whole));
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
