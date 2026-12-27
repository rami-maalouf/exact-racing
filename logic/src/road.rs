use crate::road_data::RoadCar;

impl RoadCar {
    pub fn max_speed(self) -> f32 {
        self.top / 3.6
    }

    // wheel thrust per kg. cap torque in the short gears and let the power
    // limit dominate the long ones. ratios use road speed at the rev limit.
    pub fn engine(self, speed: f32, top: f32, throttle: f32) -> (f32, f32) {
        let ratio = speed.abs() / top;
        let pickup = 0.13 + 0.27 * throttle + 0.17 * ratio;
        let revs = ratio.max(pickup).min(1.03);
        let delta = revs.min(1.) - 0.76;
        let falloff = if delta < 0. { self.falloff } else { 2.35 };
        let peak = self.power / (0.862 * top);
        let pull = (peak * (1. - falloff * delta * delta)).min(self.power / speed.abs().max(1.));
        // engine and gearbox inertia reflected through the selected gear. at
        // constant speed only the rolling and air resistance take wheel torque.
        let ratio = self.rpm * (std::f32::consts::TAU / 60.) / top;
        let resistance = 0.19 + self.drag * speed * speed;
        // wheels, tyres and brake rotors also carry rotational energy.
        let extra = 0.055 + self.rotating * ratio * ratio / self.mass;
        let available = pull - (pull - resistance).max(0.) * extra / (1. + extra);
        (self.rpm * revs, throttle * available.min(self.launch))
    }

    // on partial throttle a road gearbox can cruise in the overdrive gears.
    // the wider downshift band keeps a small pedal change from hunting.
    pub fn gears_at(self, gear: usize, speed: f32, throttle: f32, braking: bool) -> usize {
        let up = 0.48 + 0.49 * throttle;
        let down = if braking {
            0.79
        } else {
            0.33 + 0.51 * throttle
        };
        if !braking && throttle > 0. && speed > self.gears[gear] * up && gear + 1 < self.gears.len()
        {
            gear + 1
        } else if gear > 0 && speed < self.gears[gear - 1] * down {
            gear - 1
        } else {
            gear
        }
    }

    pub fn grip_at(self, speed: f32) -> f32 {
        self.grip + self.aero * speed * speed
    }

    // the outside front wheel reaches its slip limit first. move the inner
    // wheel a little farther for parking without changing the centre angle.
    pub fn front_angle(self, rack: f32, side: f32) -> f32 {
        rack / (1. - 0.83 * rack * self.half_track * side / self.axle)
    }
}

// position is a fraction of the available lock. velocity travels with the car
// in snapshots, so replay and prediction resume even halfway through a turn.
pub fn steer_toward(
    position: &mut f32,
    velocity: &mut f32,
    demand: f32,
    speed: f32,
    lock: f32,
    dt: f32,
) {
    let error = demand - *position;
    let fast = ((speed.abs() - 11.) / 59.).clamp(0., 1.);
    // road cars need more wheel travel. allow quick hands at a hairpin,
    // then take more time over the smaller angles used on a straight.
    let travel = 1.23 * (0.235 + 0.27 * fast * fast.sqrt() + 0.20 * (lock - 0.43));
    // ease the high-speed slowdown between 80 and 160 km/h.
    let high_speed = ((speed.abs() * 3.6 - 80.) / 80.).clamp(0., 1.);
    let turn_rate = (1. + 0.08 * high_speed) / travel;
    let returning = error * *position < 0.;
    let reversing = demand * *position < 0.;
    let (rate, acceleration) = if reversing {
        // unwind quickly, but slow to the new turn's rate by centre.
        // otherwise a reversal carries the unwind speed into the next bend.
        let acceleration = 105.;
        let crossing = (turn_rate * turn_rate + 1.6 * acceleration * position.abs()).sqrt();
        (crossing.min(7.), acceleration)
    } else if returning {
        (6.5, 110.)
    } else {
        // build hand speed over 160 ms. short stick corrections need less travel.
        let small = (1. - demand.abs() * 2.).max(0.);
        (turn_rate, turn_rate / 0.16 + 12. * small)
    };
    // reserve the distance needed to stop at the target, even on release.
    let target = error.signum() * rate.min((1.6 * acceleration * error.abs()).sqrt());
    let limit = if target * *velocity < 0. {
        145.
    } else {
        acceleration
    } * dt;
    *velocity += (target - *velocity).clamp(-limit, limit);
    let step = *velocity * dt;
    if error.abs() < 0.0001 || (step * error > 0. && step.abs() >= error.abs()) {
        *position = demand;
        *velocity = 0.;
    } else {
        *position = (*position + step).clamp(-1., 1.);
    }
}
