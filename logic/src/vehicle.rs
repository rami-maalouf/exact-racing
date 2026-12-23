use crate::chassis::{Aids, Body, Chassis, Demand};
use crate::course::Station;
pub(crate) use crate::dynamics::{Loads, Spec};
use crate::dynamics::{Motion, Surface};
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
    pub(crate) fn coast(self, v: f32) -> f32 {
        let index = self
            .gear_limits
            .partition_point(|&top| v.abs() > UPSHIFT * top);
        self.overrun(v, self.gear_limits[index.min(self.gear_limits.len() - 1)])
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
    pub aids: Aids,
    // with a manual gearbox, one step up or down. repeated requests are
    // ignored until the current shift completes.
    pub manual: bool,
    pub shift: i8,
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
    pub chassis: Chassis,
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
            chassis: Chassis::warm(None),
            ..Self::default()
        }
    }
    // blankets and pads suit the compound this car runs.
    pub(crate) fn prepare(&mut self, spec: Spec) {
        self.chassis = Chassis::warm(Some(spec));
    }
    pub fn heading(self) -> f32 {
        wrap(self.road().h + self.relative)
    }
    pub fn recover(&mut self) {
        let edge = (self.road().half - 1.5).min(5.);
        let mut fixed = Self::grid(self.s, self.offset.clamp(-edge, edge));
        fixed.venue = self.venue;
        fixed.hits = self.hits;
        // recovery straightens the car. it does not fit fresh tyres.
        fixed.chassis.surface = self.chassis.surface;
        fixed.chassis.core = self.chassis.core;
        fixed.chassis.disc = self.chassis.disc;
        fixed.chassis.wear = self.chassis.wear;
        *self = fixed;
    }

    fn top(&self, spec: Spec) -> f32 {
        if self.gear == 0 {
            12.
        } else {
            spec.gear_limits[self.gear as usize - 1]
        }
    }

    fn gearbox(&mut self, spec: Spec, c: Controls, dt: f32) {
        self.shifting = (self.shifting - dt).max(0.);
        // braking and a loaded corner both mean the driver wants the engine
        // ready. only a relaxed cruise lets it settle into a higher gear.
        let busy = self.brake > 0. || self.ay.abs() > 0.3 * spec.grip;
        let relax = if busy { 0.04 } else { 0.3 };
        self.chassis.urge = self.throttle.max(self.chassis.urge - relax * dt);
        let previous = self.gear;
        if self.speed.abs() < 1.5 {
            self.gear = if c.reverse { 0 } else { 1 };
        }
        if self.gear > 0 && self.shifting == 0. {
            let i = self.gear as usize - 1;
            if c.manual {
                // refuse a downshift that would throw the engine past its limit.
                let lower = i > 0 && self.speed < spec.gear_limits[i - 1] * 1.02;
                if c.shift > 0 && i + 1 < spec.gear_limits.len() {
                    self.gear += 1;
                } else if c.shift < 0 && lower {
                    self.gear -= 1;
                }
            } else if let Some(vehicle) = spec.road_car {
                self.gear =
                    (vehicle.gears_at(i, self.speed, self.chassis.urge, self.brake > 0.) + 1) as u8;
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
        // ease the pickup most at low speed. lifting and braking release
        // drive immediately, even partway through a shift.
        let low = (1. - self.speed.abs() / spec.gear_limits[1]).max(0.);
        let rise = 0.04 + 0.11 * low;
        let top = self.top(spec);
        let turning = self.chassis.driven(spec);
        let (rpm, pull) = spec.engine(turning, top, self.throttle);
        // the limiter cuts fuel just past the red line.
        let limiter = ((1.03 - turning.abs() / top) * 40.).clamp(0., 1.);
        // the map is also quoted at road speed, so return what ordinary tyre
        // slip takes out of it. a spinning wheel still wastes its power.
        let creep = (turning.abs() / self.speed.abs().max(5.)).clamp(1., 1.03);
        self.drive_request =
            (limiter * creep * pull).min(self.drive_request + spec.launch * dt / rise);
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
        let error = demand - self.steer;
        if input.servo {
            // the pilot commands a continuous rack position.
            let rate = if self.steer * demand >= 0. && demand.abs() >= self.steer.abs() {
                5.15 - (speed / 55.).min(1.)
            } else {
                crate::road::steering_rate(self.steer, demand, speed)
            };
            self.steer += error.clamp(-rate * dt, rate * dt);
            self.chassis.rack = 0.;
        } else {
            // hands have mass too. gather speed, then slow down before the
            // requested angle, so a key press becomes one smooth movement.
            let rate = crate::road::steering_rate(self.steer, demand, speed);
            let gather = if demand.abs() < self.steer.abs() {
                260.
            } else {
                140.
            };
            let wanted = error.signum() * rate.min((2. * 0.8 * gather * error.abs()).sqrt());
            let change = wanted - self.chassis.rack;
            // letting go or changing direction is quicker than winding on.
            let effort = if wanted * self.chassis.rack < 0. {
                4.
            } else {
                1.
            };
            let limit = effort * gather * dt;
            self.chassis.rack += change.clamp(-limit, limit);
            let step = self.chassis.rack * dt;
            if error.abs() < 0.003 || (step * error > 0. && step.abs() >= error.abs()) {
                self.steer = demand;
                self.chassis.rack = 0.;
            } else {
                self.steer = (self.steer + step).clamp(-1., 1.);
            }
        }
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

    // the other drivers plan each steering angle on a copy of their own car.
    pub(crate) fn predicted_yaw_acceleration(&self, spec: Spec, wheel: f32, force: f32) -> f32 {
        let road = self.road();
        let (sr, cr) = math::sin_cos(self.relative);
        let rotating = spec.rotating(self.top(spec));
        let demand = Demand {
            wheel,
            drive: spec.at_the_wheels(force.max(0.), self.speed, rotating),
            overrun: 0.,
            brake: (-force).max(0.),
            rotating,
            trim: 0.,
            settled: true,
            aids: Aids::Standard,
        };
        let mut chassis = self.chassis;
        let push = chassis.step(spec, self.body(), &demand, 0., 1. / 240., |x, y| {
            Surface::at(road, self.offset + sr * x + cr * y)
        });
        spec.mass * push.moment / spec.inertia
    }

    fn body(&self) -> Body {
        Body {
            speed: self.speed,
            lateral: self.lateral,
            yaw: self.yaw,
        }
    }

    // brake the outside front wheel when the rear steps out.
    fn stability(&self, spec: Spec, aids: Aids) -> f32 {
        aids.stability() * self.motion().stability_brake(spec)
    }

    // ease the engine when the front tyres wash wide under power, as any
    // modern stability program does. more throttle would only push harder.
    fn understeer(&self, aids: Aids) -> f32 {
        let [left, right, ..] = self.chassis.angle;
        let past = 0.5 * (left + right).abs() - 0.98;
        aids.stability() * (past * 2.2).clamp(0., 0.85)
    }

    // a keyboard cannot make the tiny corrections that hold a straight line
    // on a crowned road under power. the active differential makes them.
    fn trim(&mut self, spec: Spec, dt: f32) -> f32 {
        let hold = &mut self.chassis.hold;
        *hold = if self.steer == 0. && self.yaw.abs() < 0.012 {
            ((*hold + self.yaw * dt) * (1. - 0.25 * dt)).clamp(-0.02, 0.02)
        } else {
            0.
        };
        let hold = 90. * *hold;
        let asked = self.wheel * self.speed / spec.wheelbase;
        let extra = self.yaw - self.yaw.clamp(asked.min(0.), asked.max(0.));
        if self.brake > 0. {
            0.
        } else {
            (36. * extra + hold).clamp(-1., 1.)
        }
    }

    pub fn drive(&mut self, c: Controls, spec: Spec, dt: f32) {
        self.throttle = c.pedal.max(0.);
        self.brake = (-c.pedal).max(0.);
        let road = self.road();
        let (sr, cr) = math::sin_cos(self.relative);
        let mut spec = road.loaded(spec, cr * self.speed - sr * self.lateral);
        // another car ahead punches a hole in the air and leaves it dirty.
        spec.drag *= 1. - self.chassis.tow;
        spec.downforce *= 1. - self.chassis.wash;
        self.gearbox(spec, c, dt);
        self.steer_toward(c, spec, dt);
        self.impact = (self.impact * (1. - dt * 6.)).max(0.);
        let v = self.speed;
        let top = self.top(spec);
        let rotating = spec.rotating(top);
        // the launch map holds torque back to suit the tyres. switching the
        // electronics off hands over everything the lower gears can make.
        let spare = match c.aids {
            Aids::Off => (spec.power / (0.862 * top * spec.launch)).clamp(1., 1.4),
            _ => 1.,
        };
        let force = spare * self.drive_force(spec) * (1. - self.understeer(c.aids));
        let overrun = (1. - self.throttle) * spec.overrun(v, top);
        // with the electronics on, pads supply only what the engine does not.
        let line = self.chassis.line;
        // stamping on the pedal in a corner would take grip from the front tyres
        // before the nose has settled on them. the standard aids build pressure
        // as the load arrives.
        let [left, right, ..] = self.chassis.angle;
        let busy = (0.5 * (left + right).abs()).min(1.);
        let rate = if self.brake > line {
            32. * (1. - 0.85 * c.aids.stability() * busy)
        } else {
            60.
        };
        self.chassis.line += (self.brake - line) * (rate * dt);
        if self.brake == 0. && self.chassis.line < 0.01 {
            self.chassis.line = 0.;
        }
        let request = spec.brake_force(v, self.chassis.line);
        let brake = match c.aids {
            Aids::Off => request * 1.16,
            _ => (request - overrun).max(0.),
        };
        let demand = Demand {
            wheel: self.wheel,
            drive: force.signum() * spec.at_the_wheels(force.abs(), v, rotating),
            overrun,
            brake,
            rotating,
            trim: self.trim(spec, dt),
            settled: false,
            aids: c.aids,
        };
        let correction = self.stability(spec, c.aids);
        let body = self.body();
        let offset = self.offset;
        let forces = self
            .chassis
            .step(spec, body, &demand, correction, dt, |x, y| {
                Surface::at(road, offset + sr * x + cr * y)
            });
        self.slip = forces.slip;
        self.kerb = forces.kerb;
        self.gravel = forces.gravel;
        self.rear_slip = forces.rear_slip;
        let rolling = spec.resistance(v).min(0.2 * v.abs() / dt);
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
        // brakes hold a car that has already come to rest.
        if self.brake > 0. && self.speed.abs() + self.lateral.abs() + self.yaw.abs() < 0.04 {
            self.speed = 0.;
            self.lateral = 0.;
            self.yaw = 0.;
        }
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
mod grip;
#[cfg(test)]
mod tests;
