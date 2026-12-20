use crate::line::{road, wrap, Line, LENGTH};
use exact_game::{math, Data};

#[derive(Clone, Copy)]
pub struct Spec {
    pub grip: f32,
    pub downforce: f32,
    pub max: f32,
    launch: f32,
    power: f32,
    brake: f32,
    drag: f32,
    gear_limits: &'static [f32],
    redline: f32,
    response: f32,
}
impl Spec {
    pub const GT: Self = Self {
        grip: 13.9,
        downforce: 0.0012,
        max: 78.,
        launch: 8.9,
        power: 365.,
        brake: 14.4,
        drag: 0.00072,
        gear_limits: &[19., 30., 42., 54., 67., 79.],
        redline: 8200.,
        response: 10.,
    };
    pub const FORMULA: Self = Self {
        grip: 17.9,
        downforce: 0.0058,
        max: 92.,
        launch: 13.7,
        power: 701.,
        brake: 20.2,
        drag: 0.00086,
        gear_limits: &[22., 32., 42., 52., 62., 72., 82., 94.],
        redline: 13000.,
        response: 15.,
    };
    pub fn grip_at(self, v: f32) -> f32 {
        self.grip + self.downforce * v * v
    }
    pub fn braking(self, v: f32) -> f32 {
        self.brake + self.downforce * v * v * 0.72
    }
    pub fn accel(self, v: f32) -> f32 {
        ((self.power / v.max(1.)).min(self.launch) - self.drag * v * v - 0.29).max(0.)
    }
}

#[derive(Clone, Copy, Default)]
pub struct Controls {
    pub steer: f32,
    pub pedal: f32,
}

#[derive(Clone, Copy, Default, Data)]
pub struct Car {
    pub s: f32,
    pub offset: f32,
    pub speed: f32,
    pub steer: f32,
    pub throttle: f32,
    pub brake: f32,
    pub gear: u8,
    pub rpm: f32,
    pub finish: f32,
    pub hits: u32,
    relative: f32,
    yaw: f32,
    shifting: f32,
    impact_time: f32,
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
        wrap(road(self.s).0 + self.relative)
    }
    pub fn recover(&mut self) {
        let mut fixed = Self::grid(self.s, self.offset.clamp(-5., 5.));
        fixed.hits = self.hits;
        *self = fixed;
    }

    // local track coordinates also cover lapped cars straddling the start line.
    // split lateral overlap, allowing the car against a barrier to hold its line.
    pub fn contact(&mut self, other: &mut Car) {
        if self.finish > 0. || other.finish > 0. {
            return;
        }
        let gap = (other.s - self.s + LENGTH * 0.5).rem_euclid(LENGTH) - LENGTH * 0.5;
        let side = self.offset - other.offset;
        let overlap = 1.98 - side.abs();
        let depth = 4.6 - gap.abs();
        if overlap <= 0. || depth <= 0. {
            return;
        }
        if depth < overlap {
            // only the trailing vehicle yields distance. a collision cannot
            // push a stationary leader over a timing line.
            let (trailing, leading) = if gap >= 0. {
                (self, other)
            } else {
                (other, self)
            };
            trailing.s -= depth;
            let closing = (trailing.speed - leading.speed).max(0.);
            trailing.speed -= closing * 0.8;
            leading.speed += closing * 0.28;
            if closing > 2. {
                trailing.hits += 1;
                leading.hits += 1;
            }
        } else {
            let sign = side.signum();
            let margin = (overlap * 0.5).min(6.58 - self.offset * sign);
            let shift = (overlap - margin).min(6.58 + other.offset * sign);
            self.offset += sign * (overlap - shift);
            other.offset -= sign * shift;
            if (self.relative - other.relative) * sign < 0. {
                let mean = (self.relative + other.relative) * 0.5;
                self.relative = mean + sign * 0.015;
                other.relative = mean - sign * 0.015;
                self.speed *= 0.987;
                other.speed *= 0.987;
            }
        }
    }

    fn gearbox(&mut self, spec: Spec, dt: f32) {
        self.shifting = (self.shifting - dt).max(0.);
        let previous = self.gear;
        if self.speed > spec.gear_limits[self.gear as usize - 1] * 0.97
            && (self.gear as usize) < spec.gear_limits.len()
        {
            self.gear += 1;
        } else if self.gear > 1 && self.speed < spec.gear_limits[self.gear as usize - 2] * 0.85 {
            self.gear -= 1;
        }
        if self.gear > previous {
            self.shifting = 0.65 / spec.response;
        }
        let target = spec.redline
            * (self.speed / spec.gear_limits[self.gear as usize - 1])
                .max(0.16 + 0.23 * self.throttle);
        self.rpm += (target - self.rpm) * dt * 18.;
    }

    // bounded tyre force with speed-dependent aerodynamic load. velocity is resolved
    // along the road tangent and normal, so a wide exit costs actual distance.
    pub fn drive(&mut self, c: Controls, spec: Spec, dt: f32) {
        let v = self.speed;
        self.gearbox(spec, dt);
        self.throttle = c.pedal.max(0.);
        self.brake = (-c.pedal).max(0.);
        let requested = c.steer;
        let rate = if self.steer * requested <= 0. { 9. } else { 5. };
        self.steer += (requested - self.steer).clamp(-rate * dt, rate * dt);
        let available = spec.grip_at(v);
        let grip = available * (1. - 0.34 * ((self.offset.abs() - 6.2) / 0.85).clamp(0., 1.));
        let lateral = self.steer * (v * v * 0.17).min(available * 1.08);
        let load = (lateral.abs() / grip).min(1.);
        let reserve = (1. - 0.83 * load * load).sqrt();
        let coast = 0.29 + spec.drag * v * v;
        let gear = if self.shifting > 0. { 0.32 } else { 1. };
        self.impact_time = (self.impact_time - dt).max(0.);
        // a hard barrier impact costs more recovery time than a scrape.
        // let the player start pulling away immediately at reduced torque.
        let torque = (1. - self.impact_time * 0.28).max(0.12);
        let drive = (spec.accel(v) + coast) * self.throttle * gear * torque;
        let accel = drive.min(grip * reserve) - coast - self.brake * spec.braking(v) * reserve;
        let usage = (accel / grip).clamp(-1., 1.);
        let limit = grip * (1. - 0.72 * usage * usage).sqrt();
        let target = lateral.clamp(-limit, limit) / v.max(0.1);
        self.yaw += (target - self.yaw) * spec.response * dt;
        self.speed = (v + accel * dt).clamp(0., spec.max);

        let (h, bend) = road(self.s);
        let (sin, cos) = math::sin_cos(self.relative + self.yaw * dt * 0.5);
        self.s += self.speed * cos * dt / (1. - self.offset * bend).max(0.6);
        self.offset += self.speed * sin * dt;
        self.relative = wrap(self.relative + self.yaw * dt - wrap(road(self.s).0 - h));
        if self.offset.abs() > 6.58 {
            let side = self.offset.signum();
            self.offset = side * 6.48;
            if side * self.relative > 0. {
                let impact = (sin.abs() * self.speed / 5.).min(1.);
                self.impact_time = 2.5 + 2.0 * impact;
                self.speed *= (0.75 - 0.45 * impact) * cos.max(0.15);
                self.relative = -side * 0.045;
                self.yaw = 0.;
                self.hits += 1;
            }
        }
    }

    pub fn controller(
        &self,
        line: &Line,
        spec: Spec,
        pace: f32,
        others: &[Car],
        id: usize,
    ) -> Controls {
        let v = self.speed;
        let ahead = (7. + v * 0.30).clamp(8., 24.);
        let look = line.at(self.s + ahead);
        let current = line.at(self.s);
        let mut offset = look.offset;
        let mut target = line.at(self.s + 1.).speed * pace;
        // take the side with room to pass and leave a braking gap when boxed in.
        for (i, other) in others.iter().enumerate() {
            if i == id || other.finish > 0. {
                continue;
            }
            let distance = (other.s - self.s + LENGTH * 0.5).rem_euclid(LENGTH) - LENGTH * 0.5;
            if !(-4.8..36.).contains(&distance) {
                continue;
            }
            let gap = self.offset - other.offset;
            let side = if gap.abs() > 0.7 {
                gap.signum()
            } else if other.offset > 0. {
                -1.
            } else {
                1.
            };
            let space = (other.offset + 3.0 * side).clamp(-5., 5.);
            if (offset - other.offset) * side < 2.8 {
                // leave more of the steering budget for the bend as lateral load rises.
                let urgency = ((36. - distance) / 20.).clamp(0., 1.);
                let load = (look.curve.abs() * v * v / spec.grip_at(v)).min(1.);
                let weight = urgency * (1. - load * 0.55);
                offset += (space - offset) * weight;
            }
            if distance > 0. && gap.abs() < 2.1 {
                target = target.min(other.speed + (distance - 6.).max(0.) * 0.9);
            }
        }
        let error = offset - self.offset;
        let correction = 2. * (error - self.relative * ahead) / (ahead * ahead);
        let path = line.at(self.s + ahead * 0.35);
        let desired = (path.curve + correction) * v.max(6.) * v.max(6.);
        let steer = (desired / spec.grip_at(v) / 1.08).clamp(-1., 1.);
        let feed = (look.speed - current.speed) * v / ahead;
        let command = feed + (target - v) * 3.8;
        let pedal = if command >= 0. {
            (command + 0.29 + spec.drag * v * v) / (spec.accel(v) + 0.29 + spec.drag * v * v)
        } else {
            command / spec.braking(v)
        };
        Controls {
            steer,
            pedal: pedal.clamp(-1., 1.),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rear_contact_across_lap_boundary_costs_speed_without_pushing_leader_over_line() {
        let mut trailer = Car::grid(LENGTH - 4., 1.);
        let mut leader = Car::grid(0., 1.);
        trailer.speed = 40.;
        leader.speed = 10.;
        trailer.contact(&mut leader);
        assert!(trailer.speed < 20. && leader.speed > 10.);
        assert_eq!(leader.s, 0.);
        assert_eq!((trailer.hits, leader.hits), (1, 1));
        assert!((LENGTH - trailer.s - 4.6).abs() < 0.001);
    }

    #[test]
    fn side_contact_respects_the_barrier() {
        let mut outer = Car::grid(30., 6.58);
        let mut inner = Car::grid(30., 5.);
        outer.contact(&mut inner);
        assert!(outer.offset <= 6.58);
        assert!(outer.offset - inner.offset >= 1.979);
    }
}
