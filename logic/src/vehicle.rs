use crate::course::Station;
use crate::dynamics::{Forces, Motion, Surface};
pub(crate) use crate::dynamics::{Loads, Spec};
use crate::line::wrap;
use exact_game::{Data, math};

const UPSHIFT: f32 = 0.97;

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

    pub const GT: Self = Self {
        road_car: None,
        front_drive: 0.,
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
        road_car: None,
        front_drive: 0.,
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
    pub fn production(self) -> bool {
        self.road_car.is_some()
    }
    // invert the same response for the guide and the other drivers.
    pub(crate) fn brake_input(self, v: f32, force: f32) -> f32 {
        let limit = self.braking(v);
        let force = force.clamp(0., limit);
        let pressure = force / self.brake;
        pressure / (1. - force / limit + pressure)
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
}

#[derive(Clone, Copy, Default)]
pub struct Controls {
    pub steer: f32,
    pub pedal: f32,
    pub reverse: bool,
    pub servo: bool,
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
            if let Some(vehicle) = spec.road_car {
                self.gear =
                    (vehicle.gears_at(i, self.speed, self.throttle, self.brake > 0.) + 1) as u8;
            } else if self.speed > spec.gear_limits[i] * UPSHIFT && i + 1 < spec.gear_limits.len() {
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

    fn motion(&self) -> Motion {
        Motion {
            speed: self.speed,
            lateral: self.lateral,
            yaw: self.yaw,
            steer: self.steer,
            wheel: self.wheel,
            ay: self.ay,
            transfer: self.transfer,
            gravel: self.gravel,
            rear_slip: self.rear_slip,
            handbrake: 0.,
        }
    }
    fn steer_toward(&mut self, input: Controls, spec: Spec, dt: f32) {
        let demand = input.steer;
        let speed = (self.speed * self.speed + self.lateral * self.lateral).sqrt();
        // the pilot commands a continuous rack position. manual controls
        // build steering progressively from centre for fine corrections.
        let rate = if input.servo && self.steer * demand >= 0. && demand.abs() >= self.steer.abs() {
            5.15 - (speed / 55.).min(1.)
        } else {
            crate::road::steering_rate(self.steer, demand, speed)
        };
        self.steer += (demand - self.steer).clamp(-rate * dt, rate * dt);
        self.wheel = self.motion().rack_angle(spec, spec.steer_limit(speed));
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

    pub(crate) fn predicted_yaw_acceleration(&self, spec: Spec, wheel: f32, force: f32) -> f32 {
        let forces = self.forces(spec, wheel, force.max(0.), (-force).max(0.));
        spec.mass * forces.moment / spec.inertia
    }

    fn forces(&self, spec: Spec, wheel: f32, engine: f32, brake: f32) -> Forces {
        let road = self.road();
        let (sr, cr) = math::sin_cos(self.relative);
        // lateral transfer comes from the contact forces. remove gravity
        // from measured acceleration, including on a banked straight.
        let lateral = self.ay + cr * road.cross_slope() - sr * road.uphill();
        self.motion()
            .forces(spec, wheel, engine, brake, lateral, |x, y| {
                Surface::at(road, self.offset + sr * x + cr * y)
            })
    }

    pub fn drive(&mut self, c: Controls, spec: Spec, dt: f32) {
        self.throttle = c.pedal.max(0.);
        self.brake = (-c.pedal).max(0.);
        let road = self.road();
        let (sr, cr) = math::sin_cos(self.relative);
        let spec = road.loaded(spec, cr * self.speed - sr * self.lateral);
        self.gearbox(spec, c.reverse, dt);
        self.steer_toward(c, spec, dt);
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
