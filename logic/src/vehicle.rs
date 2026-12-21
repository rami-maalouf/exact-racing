use crate::course::Station;
use crate::line::wrap;
use exact_game::{math, Data};

const UPSHIFT: f32 = 0.97;

#[derive(Clone, Copy)]
pub struct Spec {
    pub mass: f32,
    pub inertia: f32,
    pub wheelbase: f32,
    pub half_width: f32,
    pub half_track: f32,
    pub half_length: f32,
    pub front: f32,
    pub peak_slip: f32,
    pub grip: f32,
    pub normal: f32,
    pub downforce: f32,
    pub max: f32,
    pub drag: f32,
    pub launch: f32,
    // brake grip as a fraction of lateral grip, then the hardware ceiling
    // in n/kg. calibration and limitations are in docs/handling.md.
    brake_grip: f32,
    brake: f32,
    pub power: f32,
    pub aero_front: f32,
    pub height: f32,
    lock: f32,
    gear_limits: &'static [f32],
    redline: f32,
    shift_time: f32,
    shift_cut: f32,
    low_rev_falloff: f32,
}

pub(crate) struct Loads {
    pub front: f32,
    pub rear: f32,
    pub bias: f32,
    pub left: f32,
}

impl Spec {
    // grip available on a proposed path. weight the two contact patches
    // by lateral transfer, so running the loaded outer tyre over the kerb
    // costs more than clipping it with the light inside tyre.
    pub(crate) fn on_path(self, road: Station, offset: f32, speed: f32, curve: f32) -> Self {
        let mut spec = road.loaded(self, speed);
        if offset.abs() + self.half_track + 0.11 > road.half {
            let ay = curve * speed * speed + road.cross_slope();
            let left = spec.loads(speed, 0., ay).left;
            let grip = left * Surface::at(road, offset - self.half_track).grip()
                + (1. - left) * Surface::at(road, offset + self.half_track).grip();
            spec.grip *= grip;
            spec.downforce *= grip;
        }
        spec
    }

    // quasi-steady load transfer for an axle pair on tarmac. force units here
    // and in the chassis are newtons per kilogram.
    pub(crate) fn loads(self, v: f32, ax: f32, ay: f32) -> Loads {
        let grip = self.grip_at(v);
        let roll = self.grip * self.height / 9.81;
        let front = ((self.front * self.grip * self.normal
            + self.aero_front * self.downforce * v * v
            - ax * roll / self.wheelbase)
            / grip)
            .clamp(0.16, 0.84);
        let shift = (ay * roll / (2. * self.half_track * grip)).clamp(-0.48, 0.48);
        let available = grip * (1. - 0.32 * shift * shift);
        Loads {
            front: front * available,
            rear: (1. - front) * available,
            bias: (front + 0.018).min(0.85),
            left: 0.5 + shift,
        }
    }

    pub(crate) fn front_peak(self) -> f32 {
        self.peak_slip * 1.12
    }
    pub(crate) fn rear_peak(self) -> f32 {
        self.peak_slip * 0.85
    }
    pub const GT: Self = Self {
        mass: 1440.,
        inertia: 2350.,
        wheelbase: 2.72,
        half_length: 2.26,
        half_width: 1.01,
        half_track: 0.938,
        front: 0.48,
        aero_front: 0.445,
        height: 0.48,
        lock: 0.56,
        peak_slip: 0.11,
        grip: 13.9,
        normal: 1.,
        downforce: 0.0012,
        max: 78.,
        launch: 8.9,
        power: 365.,
        brake_grip: 0.98,
        brake: 14.7,
        drag: 0.00072,
        gear_limits: &[19., 30., 42., 54., 67., 79.],
        redline: 8200.,
        shift_time: 0.082,
        shift_cut: 0.42,
        low_rev_falloff: 1.15,
    };
    pub const FORMULA: Self = Self {
        mass: 808.,
        inertia: 1260.,
        wheelbase: 3.42,
        half_length: 2.46,
        half_width: 1.03,
        half_track: 0.824,
        front: 0.455,
        aero_front: 0.435,
        height: 0.29,
        lock: 0.43,
        peak_slip: 0.085,
        grip: 17.9,
        normal: 1.,
        downforce: 0.0058,
        max: 92.,
        launch: 13.7,
        power: 701.,
        brake_grip: 0.86,
        brake: 46.,
        drag: 0.00086,
        gear_limits: &[22., 32., 42., 52., 62., 72., 82., 94.],
        redline: 13000.,
        shift_time: 0.032,
        shift_cut: 0.2,
        low_rev_falloff: 0.75,
    };
    pub fn grip_at(self, v: f32) -> f32 {
        self.grip * self.normal + self.downforce * v * v
    }
    pub fn braking(self, v: f32) -> f32 {
        (self.grip_at(v) * self.brake_grip).min(self.brake)
    }
    // light pedal pressure acts on the brake hardware. as downforce falls,
    // blend smoothly towards the tyre limit, keeping the full pedal travel.
    fn brake_force(self, v: f32, pedal: f32) -> f32 {
        let limit = self.braking(v);
        limit * pedal / (pedal + (1. - pedal) * limit / self.brake)
    }
    // invert the same response for the guide and the other drivers.
    pub(crate) fn brake_input(self, v: f32, force: f32) -> f32 {
        let limit = self.braking(v);
        let force = force.clamp(0., limit);
        let pressure = force / self.brake;
        pressure / (1. - force / limit + pressure)
    }
    pub fn resistance(self, v: f32) -> f32 {
        0.19 + self.drag * v * v
    }
    // return engine rpm and drive force per kg. let revs rise during
    // clutch take-up, then follow the selected gear's speed at redline.
    fn engine(self, v: f32, top: f32, throttle: f32) -> (f32, f32) {
        let ratio = v.abs() / top;
        let pickup = 0.15 + 0.19 * throttle + 0.2 * ratio;
        let revs = ratio.max(pickup).min(1.03);
        // torque peaks at 76% of redline. revs times torque peaks near
        // 92%, at about 0.85 on this curve.
        let delta = revs.min(1.) - 0.76;
        let falloff = if delta < 0. { self.low_rev_falloff } else { 3. };
        let peak = (self.power / (0.85 * top)).min(self.launch);
        let pull = peak * (1. - falloff * delta * delta);
        (
            self.redline * revs,
            throttle * pull.min(self.power / v.abs().max(1.)),
        )
    }
    // the driving line forecasts steady acceleration through the same gears.
    pub(crate) fn thrust(self, v: f32) -> f32 {
        let index = self
            .gear_limits
            .partition_point(|&top| v.abs() > UPSHIFT * top);
        let top = self.gear_limits[index.min(self.gear_limits.len() - 1)];
        self.engine(v, top, 1.).1
    }
    // invert the rising side of the lateral force curve for the planner.
    pub(crate) fn slip_fraction(self, v: f32, ay: f32) -> f32 {
        let load = (ay.abs() / self.grip_at(v)).min(1.);
        ay.signum() * (1. - (1. - load).sqrt())
    }
    pub(crate) fn scrub(self, v: f32, ay: f32) -> f32 {
        ay * self.peak_slip * self.slip_fraction(v, ay)
    }
    // finite steering rack travel and speed-sensitive input gearing, independent of the road.
    pub fn steer_limit(self, v: f32) -> f32 {
        (self.wheelbase * self.grip_at(v) / (v * v + 16.) + self.peak_slip * 0.44).min(self.lock)
    }
}

#[derive(Clone, Copy, Default)]
pub struct Controls {
    pub steer: f32,
    pub pedal: f32,
    pub reverse: bool,
}

#[derive(Clone, Copy, Default, Data)]
pub struct Car {
    pub(crate) venue: u8,
    pub s: f32,
    pub offset: f32,
    // vehicle frame in metres per second. positive yaw and lateral motion go right.
    pub speed: f32,
    pub lateral: f32,
    pub yaw: f32,
    pub relative: f32,
    pub steer: f32,
    pub wheel: f32,
    pub throttle: f32,
    pub brake: f32,
    pub gear: u8,
    pub rpm: f32,
    pub finish: f32,
    pub hits: u32,
    pub impact: f32,
    pub slip: f32,
    pub ax: f32,
    pub ay: f32,
    pub kerb: f32,
    pub gravel: f32,
    pub rear_slip: f32,
    pub(crate) shifting: f32,
    pub(crate) drive_request: f32,
    // pitch transfer follows contact forces. aerodynamic drag also affects
    // measured acceleration but acts through the centre of mass here.
    pub(crate) transfer: f32,
}

// interpolate over a contact patch so crossing an edge does not switch an
// entire axle to gravel. positive y is the right side of the chassis.
struct Surface {
    kerb: f32,
    rumble: f32,
    gravel: f32,
    grass: f32,
    shoulder: f32,
}
impl Surface {
    fn at(road: Station, offset: f32) -> Self {
        let past = |edge: f32| ((offset.abs() - edge) / 0.22 + 0.5).clamp(0., 1.);
        let verge = road.side(offset);
        let outside = past(verge.paved);
        let past_kerb = past(road.half + verge.kerb);
        let strip = past_kerb - past(road.half + verge.kerb + verge.strip);
        let kerb = past(road.half) - past_kerb;
        Self {
            kerb,
            // the paint still limits grip on a low kerb, but it shakes the
            // car less and costs less energy than a full-height rib.
            rumble: kerb * (verge.rise / 0.052),
            shoulder: past_kerb - strip - outside,
            gravel: strip + outside * verge.gravel,
            grass: outside * (1. - verge.gravel),
        }
    }
    fn grip(&self) -> f32 {
        1. - 0.16 * self.kerb - 0.1 * self.shoulder - 0.70 * self.gravel - 0.62 * self.grass
    }
    // an additional resistive force at each tyre, opposite its actual motion.
    fn drag(&self, vx: f32, vy: f32) -> f32 {
        if self.kerb == 0. && self.gravel == 0. && self.grass == 0. {
            return 0.;
        }
        let squared = vx * vx + vy * vy;
        let loose = self.gravel * (1.2 + 0.0011 * squared).min(6.3);
        0.25 * (loose + self.grass * 0.9 + 0.6 * self.rumble) / squared.sqrt().max(2.)
    }
}

#[derive(Default)]
struct Forces {
    forward: f32,
    side: f32,
    moment: f32,
    gravel: f32,
    rear_slip: f32,
    slip: f32,
    kerb: f32,
}

// difference between two feasible forces at the same contact patch.
// duty cycling between them also stays inside that tyre's friction circle.
#[derive(Default)]
struct BrakeChange {
    forward: f32,
    side: f32,
    moment: f32,
}

impl BrakeChange {
    fn at(x: f32, y: f32, forward: f32, side: f32) -> Self {
        Self {
            forward,
            side,
            moment: x * side - y * forward,
        }
    }
}

// a shared friction circle per contact. lateral demand climbs smoothly to
// peak slip and then falls, with more reserve at the rear for stability.
fn tyre(
    vx: f32,
    vy: f32,
    longitudinal: f32,
    grip: f32,
    peak: f32,
    stiffness: f32,
    front_sine: Option<f32>,
) -> (f32, f32, f32) {
    let q = math::atan2(vy, vx.abs().max(3.5)) / peak;
    // blend out the small-angle stiffness correction in the first eighth
    // of the slip range. peak force and the subsequent slide stay unchanged.
    let elastic = (1. - 8. * q.abs()).max(0.);
    let demand = q.abs().min(1.) * (1. + (stiffness - 1.) * elastic * elastic);
    let slide = (q.abs() - 1.).max(0.);
    let fade = if front_sine.is_some() { 0.32 } else { 0.12 };
    let side = -q.signum() * demand * (2. - demand) * (1. - fade * slide / (1. + slide));
    let remaining = |force: f32| (grip * grip - force * force).max(0.).sqrt();
    if let Some(sw) = front_sine {
        // at large rack angles part of the brake force points out of the
        // corner. ease pressure only where it opposes the tyre's side force.
        let limit = grip * (0.985 - 0.31 * side.abs());
        let opposing = (sw * vx.signum() * side.signum() - 0.08).max(0.);
        let fx = longitudinal.clamp(-limit, limit) * (1. - 1.3 * opposing * side.abs());
        // light trail braking leaves the initial steering response intact.
        // as brake demand approaches available grip, reduce lateral stiffness.
        let available = remaining(fx);
        let lateral = (side * grip).clamp(-available, available);
        let usage = (longitudinal.abs() / grip).min(1.);
        let fy = lateral + (side * available - lateral) * usage * usage;
        (fx, fy, q.abs())
    } else {
        // let the rear brakes use more of the contact patch than the engine.
        // reserving almost all of it for cornering leaves only the front
        // wheels slowing the car when the driver brakes mid-turn.
        let share = if vx * longitudinal < 0. { 0.5 } else { 0.245 };
        let fy = side * remaining(share * longitudinal.clamp(-grip, grip));
        let limit = remaining(fy);
        (longitudinal.clamp(-limit, limit), fy, q.abs())
    }
}

impl Car {
    pub fn grid(s: f32, offset: f32) -> Self {
        Self {
            s,
            offset,
            rpm: 1300.,
            gear: 1,
            ..Self::default()
        }
    }
    pub fn heading(self) -> f32 {
        wrap(self.road().h + self.relative)
    }
    pub fn recover(&mut self) {
        let edge = (self.road().half - 1.5).min(5.);
        let mut fixed = Self::grid(self.s, self.offset.clamp(-edge, edge));
        fixed.venue = self.venue;
        fixed.hits = self.hits;
        *self = fixed;
    }

    fn gearbox(&mut self, spec: Spec, reverse: bool, dt: f32) {
        self.shifting = (self.shifting - dt).max(0.);
        let previous = self.gear;
        if self.speed.abs() < 1.5 {
            self.gear = if reverse { 0 } else { 1 };
        }
        if self.gear > 0 && self.shifting == 0. {
            let i = self.gear as usize - 1;
            if self.speed > spec.gear_limits[i] * UPSHIFT && i + 1 < spec.gear_limits.len() {
                self.gear += 1;
            } else if i > 0 && self.speed < spec.gear_limits[i - 1] * 0.84 {
                self.gear -= 1;
            }
        }
        if previous != self.gear {
            self.shifting = spec.shift_time;
            if self.gear == 0 || previous == 0 {
                self.drive_request = 0.;
            }
        }
        let top = if self.gear == 0 {
            12.
        } else {
            spec.gear_limits[self.gear as usize - 1]
        };
        // ease the pickup most at low speed. trim drive as the rear tyres
        // reach peak slip, before they lose side grip. lifting and braking
        // release drive immediately, even partway through a shift.
        let low = (1. - self.speed.abs() / spec.gear_limits[1]).max(0.);
        let rise = 0.04 + 0.11 * low;
        let traction = (1. - 2. * (self.rear_slip - 0.85).max(0.)).max(0.);
        let (rpm, pull) = spec.engine(self.speed, top, self.throttle);
        self.drive_request = (traction * pull).min(self.drive_request + spec.launch * dt / rise);
        self.rpm += (rpm - self.rpm) * dt * 22.;
    }

    fn steer_toward(&mut self, demand: f32, spec: Spec, dt: f32) {
        let speed = (self.speed * self.speed + self.lateral * self.lateral).sqrt();
        let returning = self.steer * demand < 0. || demand.abs() < self.steer.abs();
        let rate = if returning {
            8.5
        } else {
            5.15 - (speed / 55.).min(1.)
        };
        self.steer += (demand - self.steer).clamp(-rate * dt, rate * dt);
        self.wheel = self.rack_angle(spec, spec.steer_limit(speed));
    }

    fn rack_angle(&self, spec: Spec, lock: f32) -> f32 {
        let requested = self.steer * lock;
        if self.speed <= 2. || lock <= spec.front_peak() || self.steer == 0. {
            return requested;
        }
        // the outside front wheel travels faster than the axle centre,
        // so it reaches peak slip at a smaller steering angle. let lock
        // build with its direction of travel as the car rotates.
        let across = self.lateral + spec.wheelbase * (1. - spec.front) * self.yaw;
        let outer = self.speed + spec.half_track * self.yaw.abs();
        let rolling = math::atan2(across * self.steer.signum(), outer).max(0.);
        let useful = rolling + spec.front_peak();
        if useful >= lock {
            return requested;
        }
        // keep small corrections direct. spread the remaining input over
        // the last fifth of useful travel and allow full lock at a crawl.
        let knee = 0.8 * useful;
        let progress = (requested.abs() - knee).max(0.) / (lock - knee);
        let blend = ((self.speed - 2.) / 5.).min(1.);
        requested - requested.signum() * progress * (lock - useful) * blend
    }

    fn drive_force(&self, spec: Spec) -> f32 {
        let (direction, governor) = if self.gear == 0 {
            (-1., 12.)
        } else {
            (1., spec.max)
        };
        // unload and re-engage the driveline progressively.
        let phase = self.shifting / spec.shift_time;
        let engagement = 1. - spec.shift_cut * 4. * phase * (1. - phase);
        self.drive_request
            * engagement
            * direction
            * ((governor - direction * self.speed) * 2.).clamp(0., 1.)
    }

    // brake the outside front wheel and release the inside one when the
    // rear steps out. both requests stay inside the tyre friction circles.
    fn stability_brake(&self, spec: Spec) -> f32 {
        let v = self.speed;
        let rear = spec.wheelbase * spec.front * self.yaw - self.lateral;
        if v <= 5. || rear * self.yaw <= 0. {
            return 0.;
        }
        let slip = rear.abs() / v;
        let limit = spec.grip_at(v) * 0.95 / v;
        let excess = (self.yaw.abs() - limit).max(0.);
        // when only one side digs into gravel, oppose the unrequested yaw.
        // the reference is the rack angle, never the tangent of the road.
        let requested = (self.wheel * v / spec.wheelbase * self.yaw.signum()).max(0.);
        let pull = (self.yaw.abs() - requested - 0.02).max(0.);
        let loose = (2. * self.gravel).min(1.);
        let split = pull * 6. * loose * (4. * slip / spec.peak_slip).min(1.);
        let drift = (slip - spec.peak_slip * 0.54).max(0.);
        let moment = (12. * excess.max(split) + 27. * drift) * spec.inertia / spec.mass;
        self.yaw.signum() * moment / spec.half_track
    }

    pub(crate) fn predicted_yaw_acceleration(&self, spec: Spec, wheel: f32, force: f32) -> f32 {
        let forces = self.forces(spec, wheel, force.max(0.), (-force).max(0.));
        spec.mass * forces.moment / spec.inertia
    }

    // at a fixed radius yaw rate falls in proportion to speed. allow that
    // loss plus a faster unwind of any rotation the rack or tyres no longer
    // support. the result is a moment per kg, in the same units as forces.
    fn brake_moment_limit(&self, spec: Spec, wheel: f32, brake: f32, forward: f32) -> f32 {
        let v = self.speed;
        let yaw = self.yaw.abs();
        let rack = wheel.abs() * v / spec.wheelbase;
        // estimate the remaining side force using only as much of the
        // requested braking as the four contact patches could deliver.
        let grip = spec.grip_at(v);
        let braking = brake.min(-forward).max(0.);
        let lateral = (grip * grip - braking * braking).max(0.).sqrt();
        let supported = rack.min(lateral / v).min(self.ay.abs() / v);
        // ease off the intervention as rear slip builds. the same slip
        // angle means more sideways speed in a fast corner.
        let slide = 0.011 * v * yaw * (self.rear_slip - 0.25).max(0.);
        let unwind = 3. * (yaw - supported).max(0.) + slide;
        (brake / v * yaw + unwind) * spec.inertia / spec.mass
    }

    fn forces(&self, spec: Spec, wheel: f32, engine: f32, brake: f32) -> Forces {
        let road = self.road();
        let (sw, cw) = math::sin_cos(wheel);
        let (sr, cr) = math::sin_cos(self.relative);
        // lateral transfer comes from the contact forces. remove gravity
        // from measured acceleration, including on a banked straight.
        let lateral = self.ay + cr * road.cross_slope() - sr * road.uphill();
        let loads = spec.loads(self.speed, self.transfer, lateral);
        let mut result = Forces::default();
        let turning =
            brake > 0. && self.speed > 2. && self.yaw * wheel > 0. && self.yaw * self.ay > 0.;
        let direction = self.yaw.signum();
        let mut inside_rear = BrakeChange::default();
        let mut outside_front = BrakeChange::default();
        for front in [true, false] {
            let (x, load, bias, peak) = if front {
                (
                    spec.wheelbase * (1. - spec.front),
                    loads.front,
                    loads.bias,
                    spec.front_peak(),
                )
            } else {
                (
                    -spec.wheelbase * spec.front,
                    loads.rear,
                    1. - loads.bias,
                    spec.rear_peak(),
                )
            };
            // around zero slip the tyre's elastic response is less sensitive
            // to pitch transfer than its peak force. scale the initial slope
            // by static axle share so a road crown produces little yaw on launch.
            let share_at_rest = if front { spec.front } else { 1. - spec.front };
            let nominal = share_at_rest * (loads.front + loads.rear);
            let stiffness = (nominal * peak / (load * spec.peak_slip)).clamp(0.5, 2.);
            let vy = self.lateral + self.yaw * x;
            let drive = if front { 0. } else { engine * 0.5 };
            let correction = if front {
                self.stability_brake(spec)
            } else {
                0.
            };
            for (y, share) in [
                (-spec.half_track, loads.left),
                (spec.half_track, 1. - loads.left),
            ] {
                let surface = Surface::at(road, self.offset + sr * x + cr * y);
                let vx = self.speed - self.yaw * y;
                let grip = load * share * surface.grip();
                let (u, w) = if front {
                    (cw * vx + sw * vy, cw * vy - sw * vx)
                } else {
                    (vx, vy)
                };
                let pressure =
                    brake * bias * (0.5 + 0.86 * (share - 0.5)) - y.signum() * correction;
                let longitudinal = drive - pressure.max(0.) * u.signum();
                let (fx, fy, slip) = tyre(
                    u,
                    w,
                    longitudinal,
                    grip,
                    peak,
                    stiffness,
                    front.then_some(sw),
                );
                let (forward, side) = if front {
                    (cw * fx - sw * fy, sw * fx + cw * fy)
                } else {
                    (fx, fy)
                };
                if turning && front && direction * y < 0. {
                    // release only the driver's pressure. retain any brake
                    // already needed to catch a slide at the rear.
                    let base = -correction.abs() * u.signum();
                    let (rx, ry, _) = tyre(u, w, base, grip, peak, stiffness, Some(sw));
                    outside_front = BrakeChange::at(
                        x,
                        y,
                        cw * rx - sw * ry - forward,
                        sw * rx + cw * ry - side,
                    );
                }
                if turning && !front && direction * y > 0. && direction * fy > 0. && vx > 0. {
                    // use the rest of the requested pressure on the inside
                    // rear, leaving at least 31% of grip for lateral force.
                    let target = pressure.min(0.95 * grip);
                    if target > -fx {
                        let lateral = (grip * grip - target * target).max(0.).sqrt();
                        inside_rear = BrakeChange::at(x, y, -target - fx, direction * lateral - fy);
                    }
                }
                let drag = surface.drag(vx, vy);
                let forward = forward - vx * drag;
                let side = side - vy * drag;
                result.forward += forward;
                result.side += side;
                result.moment += x * side - y * forward;
                result.slip = result.slip.max(slip);
                result.kerb += 0.25 * surface.rumble;
                result.gravel += 0.25 * surface.gravel;
                if !front {
                    result.rear_slip = result.rear_slip.max(slip);
                }
            }
        }
        if turning {
            // keep as much stopping force as possible. spend unused rear
            // pressure first and only then ease the outside front brake.
            let limit = self.brake_moment_limit(spec, wheel, brake, result.forward);
            let mut excess = -direction * result.moment - limit;
            for change in [inside_rear, outside_front] {
                let available = direction * change.moment;
                if excess > 0. && available > 0.0001 {
                    let duty = (excess / available).min(1.);
                    result.forward += duty * change.forward;
                    result.side += duty * change.side;
                    result.moment += duty * change.moment;
                    excess -= duty * available;
                }
            }
        }
        // extra drag in deep gravel acts against the chassis velocity.
        // a single tyre in the stones contributes very little to this term.
        if result.gravel > 0. {
            let speed_sq = self.speed * self.speed + self.lateral * self.lateral;
            let resistance = result.gravel * result.gravel * (0.0021 * speed_sq).min(9.7);
            let drag = resistance / speed_sq.sqrt().max(2.);
            result.forward -= self.speed * drag;
            result.side -= self.lateral * drag;
        }
        result
    }

    pub fn drive(&mut self, c: Controls, spec: Spec, dt: f32) {
        self.throttle = c.pedal.max(0.);
        self.brake = (-c.pedal).max(0.);
        let road = self.road();
        let (sr, cr) = math::sin_cos(self.relative);
        let spec = road.loaded(spec, cr * self.speed - sr * self.lateral);
        self.gearbox(spec, c.reverse, dt);
        self.steer_toward(c.steer, spec, dt);
        self.impact = (self.impact * (1. - dt * 6.)).max(0.);
        let v = self.speed;
        let rolling = spec.resistance(v).min(v.abs() / dt);
        let brake = spec
            .brake_force(v, self.brake)
            .min((v.abs() / dt - rolling).max(0.));
        let forces = self.forces(spec, self.wheel, self.drive_force(spec), brake);
        self.slip = forces.slip;
        self.kerb = forces.kerb;
        self.gravel = forces.gravel;
        self.rear_slip = forces.rear_slip;
        // resolve gravity into the car's own axes even while sliding or
        // reversing. static friction holds a stationary car on the grid.
        let moving = ((v.abs() + self.lateral.abs()) * 2.).min(1.);
        let along = moving * road.uphill();
        let across = moving * road.cross_slope();
        let ax = forces.forward - rolling * v.signum() - cr * along - sr * across;
        let ay = forces.side + sr * along - cr * across;
        let old_yaw = self.yaw;
        self.yaw += spec.mass * forces.moment / spec.inertia * dt;
        let rotation = (self.yaw + old_yaw) * 0.5 * dt;
        let (sn, cs) = math::sin_cos(rotation);
        let vx = v + ax * dt;
        let vy = self.lateral + ay * dt;
        // preserve inertial velocity as the chassis rotates beneath it.
        self.speed = cs * vx + sn * vy;
        self.lateral = cs * vy - sn * vx;
        self.transfer += (forces.forward - self.transfer) * dt * 16.;
        self.ax += (ax - self.ax) * dt * 16.;
        self.ay += (ay - self.ay) * dt * 16.;

        let ds = (cr * vx - sr * vy) * dt / road.scale(self.offset);
        self.s += ds;
        self.offset += (sr * vx + cr * vy) * dt;
        self.relative = wrap(self.relative + rotation - wrap(self.road().h - road.h));
    }
}

#[cfg(test)]
mod tests;
