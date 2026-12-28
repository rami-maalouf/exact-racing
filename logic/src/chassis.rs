// four spinning wheels under a sprung body. each tyre builds force from the
// difference between its tread speed and the road, so locking a brake,
// spinning a rear wheel and catching a slide all come from the same model.
// forces are newtons per kilogram. wheels run front left, front right,
// rear left, rear right. positive slip pushes the car forward.
use crate::dynamics::{Spec, Surface};
use exact_game::{Data, math};

pub(crate) const G: f32 = 9.81;
// four wheels, tyres and discs as a share of the mass they accelerate.
const WHEELS: f32 = 0.055;
// below this road speed the slip denominator stays fixed.
const CRAWL: f32 = 3.5;
const AIR: f32 = 26.;

#[derive(Clone, Copy, Default, PartialEq, Eq, Debug, Data)]
pub enum Aids {
    #[default]
    Standard,
    Sport,
    Off,
}

impl Aids {
    pub fn level(index: u32) -> Self {
        match index {
            1 => Self::Sport,
            2 => Self::Off,
            _ => Self::Standard,
        }
    }
    pub fn id(self) -> &'static str {
        match self {
            Self::Standard => "standard",
            Self::Sport => "sport",
            Self::Off => "off",
        }
    }

    // longitudinal slip the electronics allow beside a given slip angle.
    // both are fractions of the slip at peak grip.
    fn brake_slip(self, front: bool, side: f32) -> f32 {
        let room = |limit: f32| (limit * limit - side * side).max(0.).sqrt();
        match self {
            // keep turning first. a wheel already working sideways gets less
            // pressure, and the rear always keeps the larger reserve.
            Self::Standard => {
                let free = 1. - (side * side).min(1.);
                if front {
                    0.45 + 0.53 * free * free * free * free
                } else {
                    0.3 + 0.6 * free * free
                }
            }
            Self::Sport => room(1.12).max(0.7),
            Self::Off => f32::INFINITY,
        }
    }
    fn drive_slip(self, side: f32) -> f32 {
        let room = |limit: f32| (limit * limit - side * side).max(0.).sqrt();
        match self {
            // give up drive before the rear tyres give up the corner.
            Self::Standard => {
                let free = room(1.);
                (0.98 * free * free * free).max(0.05)
            }
            Self::Sport => room(1.35).max(0.45),
            Self::Off => f32::INFINITY,
        }
    }
    pub(crate) fn stability(self) -> f32 {
        match self {
            Self::Standard => 1.,
            Self::Sport => 0.4,
            Self::Off => 0.,
        }
    }
}

#[derive(Clone, Copy, Default, Debug, PartialEq, Data)]
pub struct Chassis {
    // tread speed in metres per second, and slip angle over peak slip after
    // the carcass has rolled far enough to take up the load.
    pub spin: [f32; 4],
    pub angle: [f32; 4],
    // longitudinal slip over peak slip, and vertical load.
    pub slip: [f32; 4],
    pub load: [f32; 4],
    // degrees celsius, then the fraction of tread used.
    pub surface: [f32; 4],
    pub core: [f32; 4],
    pub disc: [f32; 4],
    pub wear: [f32; 4],
    // body motion on its springs, in units of the acceleration that would
    // hold it there. the second value is its rate of change.
    pub pitch: [f32; 2],
    pub roll: [f32; 2],
    pub heave: [f32; 2],
    pub(crate) side: f32,
    pub(crate) rack: f32,
    // brake line pressure. fluid and pads need a moment to follow the pedal.
    pub(crate) line: f32,
    // heading lost since the wheel was centred. only the standard aids use it.
    pub(crate) hold: f32,
    // how much of the driver's request each controller removed this step.
    pub abs: f32,
    pub tc: f32,
    pub esc: f32,
    // share of drag and downforce lost behind another car.
    pub tow: f32,
    pub wash: f32,
    // the most throttle used recently. an automatic gearbox reads this, so
    // easing off in a corner does not make it change up and straight back.
    pub(crate) urge: f32,
}

// everything the driver, engine and road impose on the wheels in one step.
pub(crate) struct Demand {
    pub wheel: f32,
    pub drive: f32,
    pub overrun: f32,
    pub brake: f32,
    // engine and gearbox inertia at the driven treads.
    pub rotating: f32,
    // yaw the driver did not ask for, opposed by sending torque across.
    pub trim: f32,
    // skip the carcass lag, to ask where a steering angle would settle.
    pub settled: bool,
    pub aids: Aids,
}

#[derive(Clone, Copy, Default)]
pub(crate) struct Body {
    pub speed: f32,
    pub lateral: f32,
    pub yaw: f32,
}

#[derive(Default)]
pub(crate) struct Push {
    pub forward: f32,
    pub side: f32,
    pub moment: f32,
    pub slip: f32,
    pub rear_slip: f32,
    pub kerb: f32,
    pub gravel: f32,
}

// force over peak force. it climbs to one at peak slip and then falls away
// towards sliding friction. the planner inverts the rising half exactly.
pub(crate) fn curve(slip: f32, fade: f32) -> f32 {
    if slip <= 1. {
        slip * (2. - slip)
    } else {
        let past = slip - 1.;
        1. - fade * past / (past + 1.4)
    }
}

impl Spec {
    fn springs(self) -> f32 {
        // soft tall cars take longer to lean than a stiff low one.
        std::f32::consts::TAU * (0.9 + 1.05 / self.height)
    }

    // temperatures where the tread gives all of its grip.
    pub(crate) fn window(self) -> [f32; 2] {
        if self.engine_redline() > 10000. {
            [82., 112.]
        } else if self.downforce > 0.0003 {
            [72., 106.]
        } else {
            [58., 98.]
        }
    }

    // degrees per second for each watt per kilogram of sliding. a car with
    // more grip does more work on wider, tougher tyres.
    fn warmth(self) -> f32 {
        11. / self.grip_at(42.)
    }

    pub(crate) fn heat_grip(self, tread: f32) -> f32 {
        let [low, high] = self.window();
        let cold = ((low - tread) / 60.).max(0.);
        let hot = ((tread - high) / 45.).max(0.);
        (1. - 0.12 * cold * cold - 0.1 * hot * hot).max(0.8)
    }

    // steel discs fade once they are very hot. carbon holds on much longer.
    fn disc_grip(self, heat: f32) -> f32 {
        let start = if self.engine_redline() > 10000. { 950. } else { 640. };
        1. - 0.16 * ((heat - start) / 260.).clamp(0., 1.)
    }

    // drag from the closed throttle. short gears multiply it.
    pub(crate) fn overrun(self, v: f32, top: f32) -> f32 {
        let peak = (self.power / (0.862 * top)).min(self.launch);
        let revs = (v.abs() / top).min(1.03);
        0.1 * peak * revs * ((v.abs() - 3.) / 5.).clamp(0., 1.)
    }

    // share of the car's mass added by the engine turning in this gear.
    pub(crate) fn rotating(self, top: f32) -> f32 {
        let inertia = self.road_car.map_or(0.016, |car| car.rotating);
        let ratio = self.engine_redline() * (std::f32::consts::TAU / 60.) / top;
        inertia * ratio * ratio / self.mass
    }

    // the engine map is quoted at the road, after spinning everything up.
    // give that energy back, because the wheels here carry it themselves.
    pub(crate) fn at_the_wheels(self, force: f32, v: f32, rotating: f32) -> f32 {
        let extra = WHEELS + rotating;
        if force <= 0. {
            0.
        } else {
            (force + extra * (force - self.resistance(v))).max(force)
        }
    }
}

fn spring(state: &mut [f32; 2], target: f32, omega: f32, damping: f32, dt: f32) {
    let pull = omega * omega * (target - state[0]) - 2. * damping * omega * state[1];
    state[1] += pull * dt;
    state[0] += state[1] * dt;
}

impl Chassis {
    pub fn warm(spec: Option<Spec>) -> Self {
        // tyre blankets keep the first corner honest.
        let tread = spec.map_or(84., |s| s.window()[0] + 6.);
        Self {
            surface: [tread; 4],
            core: [tread; 4],
            disc: [320.; 4],
            heave: [G, 0.],
            ..Self::default()
        }
    }

    // one list drives both directions of the network snapshot, the published
    // frame and the names in deck/chassis.js. add new values at the end.
    pub(crate) const WORDS: usize = 8 * 4 + 3 * 2 + 10;
    pub(crate) fn words(&mut self) -> [&mut f32; Self::WORDS] {
        let [a0, a1, a2, a3] = &mut self.spin;
        let [b0, b1, b2, b3] = &mut self.angle;
        let [c0, c1, c2, c3] = &mut self.slip;
        let [d0, d1, d2, d3] = &mut self.load;
        let [e0, e1, e2, e3] = &mut self.surface;
        let [f0, f1, f2, f3] = &mut self.core;
        let [g0, g1, g2, g3] = &mut self.disc;
        let [h0, h1, h2, h3] = &mut self.wear;
        let [p0, p1] = &mut self.pitch;
        let [r0, r1] = &mut self.roll;
        let [z0, z1] = &mut self.heave;
        [
            a0,
            a1,
            a2,
            a3,
            b0,
            b1,
            b2,
            b3,
            c0,
            c1,
            c2,
            c3,
            d0,
            d1,
            d2,
            d3,
            e0,
            e1,
            e2,
            e3,
            f0,
            f1,
            f2,
            f3,
            g0,
            g1,
            g2,
            g3,
            h0,
            h1,
            h2,
            h3,
            p0,
            p1,
            r0,
            r1,
            z0,
            z1,
            &mut self.side,
            &mut self.rack,
            &mut self.line,
            &mut self.hold,
            &mut self.abs,
            &mut self.tc,
            &mut self.esc,
            &mut self.tow,
            &mut self.wash,
            &mut self.urge,
        ]
    }

    // mean tread speed on the driven wheels, which is what the engine sees.
    pub(crate) fn driven(&self, spec: Spec) -> f32 {
        let [fl, fr, rl, rr] = self.spin;
        0.5 * (spec.front_drive * (fl + fr) + (1. - spec.front_drive) * (rl + rr))
    }

    pub(crate) fn step(
        &mut self,
        spec: Spec,
        body: Body,
        demand: &Demand,
        correction: f32,
        dt: f32,
        patch: impl Fn(f32, f32) -> Surface,
    ) -> Push {
        let mu = spec.grip / G;
        let omega = spec.springs();
        let settle = 2. * 0.62 / omega;
        // springs, bars and dampers carry the body's inertia to the tyres. a
        // quarter goes straight through the suspension links.
        let carried = |state: [f32; 2]| state[0] + settle * state[1];
        let long = carried(self.pitch);
        let lateral = 0.75 * carried(self.roll) + 0.25 * self.side;
        let weight = carried(self.heave).clamp(0.05 * G, 3. * G);
        let aero = spec.downforce * body.speed * body.speed / mu;
        let total = weight + aero;
        let nominal_front = spec.front * weight + spec.aero_front * aero;
        let front =
            (nominal_front - long * spec.height / spec.wheelbase).clamp(0.12 * total, 0.88 * total);
        let shift = (lateral * spec.height / (2. * spec.half_track * total)).clamp(-0.49, 0.49);
        // keep the balance close to the load on each axle as it changes.
        let bias = (front / total + 0.018).min(0.85);
        let light = 0.5 - shift.abs();
        let standard = demand.aids == Aids::Standard;
        let warmth = spec.warmth();
        let mut out = Push::default();
        let (mut cut_brake, mut cut_drive, mut asked_brake, mut asked_drive) = (0., 0., 0., 0.);
        for i in 0..4 {
            let is_front = i < 2;
            let sign = if i % 2 == 0 { -1. } else { 1. };
            let y = sign * spec.half_track;
            let (x, axle, nominal, peak, drive_share, brake_share) = if is_front {
                (
                    spec.wheelbase * (1. - spec.front),
                    front,
                    nominal_front,
                    spec.front_peak(),
                    spec.front_drive,
                    bias,
                )
            } else {
                (
                    -spec.wheelbase * spec.front,
                    total - front,
                    total - nominal_front,
                    spec.rear_peak(),
                    1. - spec.front_drive,
                    1. - bias,
                )
            };
            let surface = patch(x, y);
            let half = 0.5 - sign * shift;
            let load = axle * half;
            self.load[i] = load;
            // rubber works less hard per newton as the load on it grows.
            let sense = 1. - 0.08 * (2. * half - 1.);
            let tread = 0.6 * self.surface[i] + 0.4 * self.core[i];
            let limit = mu
                * load
                * sense
                * surface.grip()
                * spec.heat_grip(tread)
                * (1. - 0.1 * self.wear[i]);

            let vx = body.speed - body.yaw * y;
            let vy = body.lateral + body.yaw * x;
            let angle = match spec.road_car {
                _ if !is_front => 0.,
                Some(car) => car.front_angle(demand.wheel, sign),
                None => demand.wheel,
            };
            let (sin, cos) = math::sin_cos(angle);
            let u = cos * vx + sin * vy;
            let w = cos * vy - sin * vx;
            let roll = u.abs().max(CRAWL);
            // a tyre has to roll most of a metre before it leans fully
            // into a new slip angle. that is the softness at first turn-in.
            let target = (math::atan2(w, roll) / peak).clamp(-30., 30.);
            // the first degree of slip bends the carcass, which cares less
            // about load than the limit does. a crowned road then produces
            // almost no yaw while the car squats under power.
            let elastic = (nominal * peak / (axle * spec.peak_slip)).clamp(0.5, 2.);
            let small = ((target.abs() - 0.015) / 0.11).clamp(0., 1.);
            let small = 1. - small * small * (3. - 2. * small);
            let target = target * (1. + (elastic - 1.) * small);
            let lag = u.abs().max(16.) * dt / 0.28;
            let follow = if demand.settled { 1. } else { lag / (1. + lag) };
            self.angle[i] += (target - self.angle[i]) * follow;
            let side = self.angle[i];

            // torque arriving at this wheel.
            let axle_drive = demand.drive * drive_share;
            let mut drive = 0.5 * axle_drive;
            let inertia = 0.25 * WHEELS + 0.5 * demand.rotating * drive_share;
            if drive_share > 0. {
                // clutch plates drag the faster wheel back towards the slower
                // one. with the electronics on, the plates open for the
                // difference that the corner itself needs.
                let turn = if standard {
                    2. * sign * body.yaw * spec.half_track
                } else {
                    0.
                };
                let other = self.spin[i ^ 1] - self.spin[i] - turn;
                let lock = 0.3 + 0.35 * axle_drive.abs();
                drive += (0.35 * other).clamp(-lock, lock);
                let coasting = 0.5 * demand.overrun * drive_share;
                drive -= coasting * (self.spin[i] * 0.5).clamp(-1., 1.);
                if standard && axle_drive != 0. {
                    // match both sides to the lighter tyre on a straight, so a
                    // crowned road cannot steer the car under power.
                    let turning = (body.yaw.abs() * spec.half_track * 5.).min(1.);
                    let spinning = 1. + WHEELS + demand.rotating;
                    let balanced = 0.99 * mu * axle * light * spinning;
                    let common = drive.clamp(-balanced, balanced);
                    drive = common + (drive - common) * turning + sign * demand.trim;
                }
            }
            let fade = spec.disc_grip(self.disc[i]);
            // the outside wheels carry more load. brake them a little less than
            // that load allows, which helps the nose stay in the corner.
            let across = 0.5 + if standard { 0.55 } else { 0.8 } * (half - 0.5);
            let brake = (demand.brake * brake_share * across * (1. + WHEELS) * fade
                + 0.5 * demand.rotating * drive_share * demand.brake
                - sign * if is_front { correction } else { 0. })
            .max(0.);

            // solve tread speed and contact force together. the secant slope
            // of the tyre curve is stiff, so it must act on the new speed.
            let reach = spec.peak_slip * roll;
            let fall = if is_front { 0.3 } else { 0.13 };
            let braking = brake > (drive * u.signum()).max(0.);
            let cap = if u.abs() < 2. {
                f32::INFINITY
            } else if braking {
                let cap = demand.aids.brake_slip(is_front, side);
                if is_front {
                    cap.max((-sign * correction).min(0.85))
                } else {
                    cap
                }
            } else {
                demand.aids.drive_slip(side)
            };
            let force = |s: f32| {
                let combined = (s * s + side * side).sqrt();
                if combined < 0.0001 {
                    2. * limit
                } else {
                    // a sliding tread loses more grip along its own length
                    // than across it.
                    let along = s * s / (combined * combined);
                    limit * curve(combined, fall + (0.28 - fall) * along) / combined
                }
            };
            let mut spin = self.spin[i];
            for _ in 0..3 {
                let slope = force((spin - u) / reach) / reach;
                let scale = inertia + dt * slope;
                let free = (inertia * self.spin[i] + dt * (drive + slope * u)) / scale;
                let stop = dt * brake / scale;
                spin = free.signum() * (free.abs() - stop).max(0.);
            }
            let wanted = (spin - u) / reach;
            let slip = wanted.clamp(-cap, cap);
            if cap.is_finite() && wanted != slip {
                // the controllers hold the tread at the target slip.
                let excess = (wanted - slip).abs().min(4.);
                if braking {
                    cut_brake += excess;
                } else {
                    cut_drive += excess;
                }
            }
            if braking {
                asked_brake += 1.;
            } else {
                asked_drive += 1.;
            }
            self.spin[i] = u + slip * reach;
            self.slip[i] = slip;
            let grip = force(slip);
            let fx = grip * slip;
            let fy = -grip * side;
            let combined = (slip * slip + side * side).sqrt();

            let forward = cos * fx - sin * fy;
            let across = sin * fx + cos * fy;
            let drag = surface.drag(vx, vy);
            let forward = forward - vx * drag;
            let across = across - vy * drag;
            out.forward += forward;
            out.side += across;
            out.moment += x * across - y * forward;
            out.slip = out.slip.max(combined);
            if !is_front {
                out.rear_slip = out.rear_slip.max(combined);
            }
            out.kerb += 0.25 * surface.rumble;
            out.gravel += 0.25 * surface.gravel;

            // sliding heats the tread, the tread heats the carcass, and
            // passing air carries both away.
            let work = (fx * (self.spin[i] - u)).abs() + (fy * w).abs();
            let flex = 0.0085 * load * u.abs();
            let air = 0.035 + 0.0011 * u.abs();
            let flow = 0.42 * (self.surface[i] - self.core[i]);
            self.surface[i] += dt * (warmth * work - flow - air * (self.surface[i] - AIR));
            self.core[i] += dt * (0.3 * flow + 0.1 * flex - 0.004 * (self.core[i] - AIR));
            self.wear[i] = (self.wear[i] + dt * 0.000035 * work).min(1.);
            let applied = if braking {
                (-fx * u.signum()).max(0.)
            } else {
                0.
            };
            self.disc[i] += dt
                * (0.95 * applied * self.spin[i].abs()
                    - (0.012 + 0.001 * u.abs()) * (self.disc[i] - AIR));
        }
        let ease = (dt * 14.).min(1.);
        let share = |cut: f32, asked: f32| {
            if asked > 0. {
                (cut / asked).min(1.)
            } else {
                0.
            }
        };
        self.abs += (share(cut_brake, asked_brake) - self.abs) * ease;
        self.tc += (share(cut_drive, asked_drive) - self.tc) * ease;
        let esc = (correction.abs() / 2.).min(1.);
        self.esc += (esc - self.esc) * ease;

        // deep gravel ploughs against the whole car.
        if out.gravel > 0. {
            let squared = body.speed * body.speed + body.lateral * body.lateral;
            let resistance = out.gravel * out.gravel * (0.0021 * squared).min(9.7);
            let drag = resistance / squared.sqrt().max(2.);
            out.forward -= body.speed * drag;
            out.side -= body.lateral * drag;
        }
        spring(&mut self.pitch, out.forward, omega, 0.62, dt);
        spring(&mut self.roll, out.side, omega, 0.62, dt);
        spring(&mut self.heave, G * spec.normal, omega, 0.62, dt);
        self.side += (out.side - self.side) * (dt * 60.).min(1.);
        out
    }
}
