use crate::line::{road, wrap};
use exact_game::{math, Data};

#[derive(Clone, Copy)]
pub struct Spec {
    pub mass: f32,
    pub inertia: f32,
    pub wheelbase: f32,
    pub half_width: f32,
    pub half_length: f32,
    pub front: f32,
    pub peak_slip: f32,
    pub grip: f32,
    pub downforce: f32,
    pub max: f32,
    pub drag: f32,
    pub launch: f32,
    pub brake: f32,
    pub power: f32,
    pub aero_front: f32,
    pub height: f32,
    lock: f32,
    gear_limits: &'static [f32],
    redline: f32,
    shift_time: f32,
}

pub(crate) struct Loads {
    pub front: f32,
    pub rear: f32,
    pub bias: f32,
    left: f32,
}

impl Spec {
    // quasi-steady load transfer for an axle pair on tarmac. force units here
    // and in the chassis are newtons per kilogram.
    pub(crate) fn loads(self, v: f32, ax: f32, ay: f32) -> Loads {
        let grip = self.grip_at(v);
        let roll = self.grip * self.height / 9.81;
        let front = ((self.front * self.grip + self.aero_front * self.downforce * v * v
            - ax * roll / self.wheelbase)
            / grip)
            .clamp(0.16, 0.84);
        let shift = (ay * roll / (1.62 * grip)).clamp(-0.48, 0.48);
        let available = grip * (1. - 0.32 * shift * shift);
        Loads {
            front: front * available,
            rear: (1. - front) * available,
            bias: (front + 0.018).min(0.85),
            left: 0.5 + shift,
        }
    }

    pub const GT: Self = Self {
        mass: 1440.,
        inertia: 2350.,
        wheelbase: 2.72,
        half_length: 2.26,
        half_width: 1.01,
        front: 0.48,
        aero_front: 0.445,
        height: 0.48,
        lock: 0.56,
        peak_slip: 0.11,
        grip: 13.9,
        downforce: 0.0012,
        max: 78.,
        launch: 8.9,
        power: 365.,
        brake: 20.0,
        drag: 0.00072,
        gear_limits: &[19., 30., 42., 54., 67., 79.],
        redline: 8200.,
        shift_time: 0.082,
    };
    pub const FORMULA: Self = Self {
        mass: 808.,
        inertia: 1260.,
        wheelbase: 3.42,
        half_length: 2.46,
        half_width: 1.03,
        front: 0.455,
        aero_front: 0.435,
        height: 0.29,
        lock: 0.43,
        peak_slip: 0.085,
        grip: 17.9,
        downforce: 0.0058,
        max: 92.,
        launch: 13.7,
        power: 701.,
        brake: 53.,
        drag: 0.00086,
        gear_limits: &[22., 32., 42., 52., 62., 72., 82., 94.],
        redline: 13000.,
        shift_time: 0.032,
    };
    pub fn grip_at(self, v: f32) -> f32 {
        self.grip + self.downforce * v * v
    }
    pub fn braking(self, v: f32) -> f32 {
        (self.grip_at(v) * 0.975).min(self.brake)
    }
    pub fn resistance(self, v: f32) -> f32 {
        0.19 + self.drag * v * v
    }
    pub fn accel(self, v: f32) -> f32 {
        ((self.power / v.abs().max(1.)).min(self.launch) - self.resistance(v)).max(0.)
    }
    // finite steering rack travel and speed-sensitive input gearing, independent of the road.
    pub fn steer_limit(self, v: f32) -> f32 {
        (self.wheelbase * self.grip_at(v) / (v * v + 16.) + self.peak_slip * 0.60).min(self.lock)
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
    shifting: f32,
}

// forces below are expressed per unit vehicle mass. normal load is split
// between the two tyres at each axle, including lateral load transfer.
fn surface(offset: f32) -> (f32, f32) {
    match offset.abs() {
        x if x <= 7.5 => (1., 0.),
        x if x <= 8.8 => (0.84, 1.),
        _ => (0.43, 0.),
    }
}

struct Axle {
    grip: f32,
    kerb: f32,
}

fn axle(offset: f32, limit: f32, left_share: f32) -> Axle {
    let (left, kl) = surface(offset - 0.81);
    let (right, kr) = surface(offset + 0.81);
    Axle {
        grip: limit * (left_share * left + (1. - left_share) * right),
        kerb: kl + kr,
    }
}

// slip force builds progressively to a peak and drops as a sliding tyre scrubs.
// the tyre cannot allocate its full force to both braking and turning.
pub(crate) fn tyre(vx: f32, vy: f32, longitudinal: f32, grip: f32, peak: f32) -> (f32, f32, f32) {
    let q = math::atan2(vy, vx.abs().max(3.5)) / peak;
    let demand = q.abs().min(1.);
    let slide = (q.abs() - 1.).max(0.);
    let fy = -q.signum() * demand * (2. - demand) * (1. - 0.22 * slide / (1. + slide)) * grip;
    // saturate the combined demand in its own direction. allocating drive
    // force first would erase all rear cornering stiffness during launch.
    let fx = longitudinal.clamp(-grip, grip);
    let combined = (fx * fx + fy * fy).sqrt();
    let scale = grip / combined.max(grip);
    (fx * scale, fy * scale, q.abs())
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

    fn gearbox(&mut self, spec: Spec, reverse: bool, dt: f32) {
        self.shifting = (self.shifting - dt).max(0.);
        let previous = self.gear;
        if self.speed.abs() < 1.5 {
            self.gear = if reverse { 0 } else { 1 };
        }
        if self.gear > 0 && self.shifting == 0. {
            let i = self.gear as usize - 1;
            if self.speed > spec.gear_limits[i] * 0.97 && i + 1 < spec.gear_limits.len() {
                self.gear += 1;
            } else if i > 0 && self.speed < spec.gear_limits[i - 1] * 0.84 {
                self.gear -= 1;
            }
        }
        if previous != self.gear {
            self.shifting = spec.shift_time;
        }
        let top = if self.gear == 0 {
            12.
        } else {
            spec.gear_limits[self.gear as usize - 1]
        };
        let target = spec.redline
            * (self.speed.abs() / top)
                .max(0.15 + 0.19 * self.throttle)
                .min(1.03);
        self.rpm += (target - self.rpm) * dt * 22.;
    }

    pub fn drive(&mut self, c: Controls, spec: Spec, dt: f32) {
        self.throttle = c.pedal.max(0.);
        self.brake = (-c.pedal).max(0.);
        self.gearbox(spec, c.reverse, dt);
        self.impact = (self.impact * (1. - dt * 6.)).max(0.);
        let v = self.speed;
        let rate = if self.steer * c.steer <= 0. || c.steer.abs() < self.steer.abs() {
            10.
        } else {
            6.
        };
        self.steer += (c.steer - self.steer).clamp(-rate * dt, rate * dt);
        self.wheel = self.steer * spec.steer_limit(v);
        let (sw, cw) = math::sin_cos(self.wheel);
        let front_arm = spec.wheelbase * (1. - spec.front);
        let rear_arm = spec.wheelbase * spec.front;
        let (sr, cr) = math::sin_cos(self.relative);
        let loads = spec.loads(v, self.ax, self.ay);
        let front = axle(self.offset + sr * front_arm, loads.front, loads.left);
        let rear = axle(self.offset - sr * rear_arm, loads.rear, loads.left);
        self.kerb = (front.kerb + rear.kerb) * 0.25;
        let direction = if self.gear == 0 { -1. } else { 1. };
        let governor = if self.gear == 0 { 12. } else { spec.max };
        let torque = if self.shifting > 0. { 0.12 } else { 1. };
        let engine = self.throttle
            * torque
            * direction
            * (spec.launch.min(spec.power / v.abs().max(1.)))
            * ((governor - direction * v) * 2.).clamp(0., 1.);
        let rolling =
            (spec.resistance(v) + if self.offset.abs() > 8.8 { 2.2 } else { 0. } + self.kerb * 0.6)
                .min(v.abs() / dt);
        let brake = self.brake * spec.braking(v).min((v.abs() / dt - rolling).max(0.)) * v.signum();
        let bias = loads.bias;
        // transform velocities at each contact patch into that axle's wheel frame.
        let front_v = self.lateral + self.yaw * front_arm;
        let rear_v = self.lateral - self.yaw * rear_arm;
        let (fx, fy, fs) = tyre(
            cw * v + sw * front_v,
            cw * front_v - sw * v,
            -brake * bias,
            front.grip,
            spec.peak_slip,
        );
        let (rx, ry, rs) = tyre(
            v,
            rear_v,
            engine - brake * (1. - bias),
            rear.grip,
            spec.peak_slip,
        );
        let front_side = sw * fx + cw * fy;
        let ax = cw * fx - sw * fy + rx - rolling * v.signum();
        let ay = front_side + ry;
        let moment = spec.mass * (front_arm * front_side - rear_arm * ry);
        let old_yaw = self.yaw;
        self.yaw += moment / spec.inertia * dt;
        let rotation = (self.yaw + old_yaw) * 0.5 * dt;
        let (sn, cs) = math::sin_cos(rotation);
        let vx = v + ax * dt;
        let vy = self.lateral + ay * dt;
        // preserve inertial velocity as the chassis rotates beneath it.
        self.speed = cs * vx + sn * vy;
        self.lateral = cs * vy - sn * vx;
        self.ax += (ax - self.ax) * dt * 16.;
        self.ay += (ay - self.ay) * dt * 16.;
        self.slip = fs.max(rs).max(engine.abs() / rear.grip.max(0.1));
        let (h, bend) = road(self.s);
        let ds = (cr * vx - sr * vy) * dt / (1. - self.offset * bend).max(0.5);
        self.s += ds;
        self.offset += (sr * vx + cr * vy) * dt;
        self.relative = wrap(self.relative + rotation - wrap(road(self.s).0 - h));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hard_braking_loads_the_front_and_consumes_cornering_grip() {
        for spec in [Spec::GT, Spec::FORMULA] {
            let v = 45.;
            let normal = spec.loads(v, 0., 0.);
            let braking = spec.loads(v, -13., 0.);
            assert!(braking.front > normal.front && braking.rear < normal.rear);
            let limit = normal.front;
            let (fx, fy, _) = tyre(v, 5., -limit, limit, spec.peak_slip);
            let (_, free, _) = tyre(v, 5., 0., limit, spec.peak_slip);
            assert!(fx < 0. && fy < 0. && fy.abs() < free.abs());
            assert!(fx * fx + fy * fy <= limit * limit + 0.0001);
            let (_, slide, _) = tyre(v, 22., 0., limit, spec.peak_slip);
            assert!(slide.abs() < free.abs());
        }
    }

    #[test]
    fn a_small_steering_tap_during_launch_settles_after_release() {
        for spec in [Spec::FORMULA, Spec::GT] {
            let mut car = Car::grid(0., 0.);
            let start = car.heading();
            for i in 0..576 {
                let steer = if (288..300).contains(&i) { 1. } else { 0. };
                car.drive(
                    Controls {
                        steer,
                        pedal: 1.,
                        reverse: false,
                    },
                    spec,
                    1. / 240.,
                );
            }
            let change = wrap(car.heading() - start).to_degrees();
            println!(
                "50 ms steering tap at 1.2 s, angle after 1.2 s {change:.2} deg, yaw {:.3} rad/s",
                car.yaw
            );
            assert!((0.5..6.).contains(&change));
            assert!(car.yaw.abs() < 0.02);
            assert_eq!(car.steer, 0.);
        }
    }

    // integrate distance in the car frame. keep the test on uniform ground.
    fn stopping_distance(spec: Spec, offset: f32) -> f32 {
        let mut car = Car::grid(0., offset);
        car.speed = 200. / 3.6;
        let mut distance = 0.;
        let brakes = Controls {
            pedal: -1.,
            ..Default::default()
        };
        for _ in 0..2400 {
            car.offset = offset;
            car.drive(brakes, spec, 1. / 240.);
            distance += car.speed / 240.;
            assert!(car.speed >= -0.0001);
        }
        assert!(car.speed.abs() < 0.0001);
        distance
    }

    #[test]
    fn stopping_from_200_kmh_depends_on_car_and_surface() {
        let formula = stopping_distance(Spec::FORMULA, 0.);
        let gt = stopping_distance(Spec::GT, 0.);
        let gravel = stopping_distance(Spec::GT, 10.);
        println!(
            "200 km/h to rest in metres: formula {formula:.2}, gt {gt:.2}, gt gravel {gravel:.2}"
        );
        assert!((50.0..70.).contains(&formula));
        assert!((85.0..105.).contains(&gt));
        assert!(gravel > 1.45 * gt);
    }
}
