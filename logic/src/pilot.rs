use crate::line::{road, traction, wrap, Line, LENGTH};
use crate::vehicle::{tyre, Car, Controls, Loads, Spec};
use exact_game::math;

impl Car {
    // opponents and demonstration runs use only the driver's pedals and rack.
    pub fn controller(
        &self,
        line: &Line,
        spec: Spec,
        pace: f32,
        others: &[Car],
        id: usize,
    ) -> Controls {
        if self.relative.abs() > 0.78
            || (self.offset.abs() > 7.1 && self.speed < 12.)
            || self.gear == 0
            || self.speed < -1.
        {
            return self.rejoin();
        }
        let v = self.speed.max(0.);
        let horizon = (v * 0.38).max(7.);
        let here = line.at(self.s);
        let bend = road(self.s).1;
        let length = (1. - here.offset * bend).max(0.6);
        let slope = (line.at(self.s + 3.).offset - line.at(self.s - 3.).offset) / 6.;
        let slip = math::atan2(self.lateral, v.max(4.));
        let look = (v * 0.15).max(1.) / length;
        let mut speed = line.at(self.s + look).speed * pace;
        // leave room for a car beside us. compare displacement from a narrower
        // copy of the line so a turn alone does not reverse the passing side.
        let mut lane = 0_f32;
        for (i, other) in others.iter().enumerate() {
            if i == id || other.finish > 0. {
                continue;
            }
            let distance = (other.s - self.s + LENGTH * 0.5).rem_euclid(LENGTH) - LENGTH * 0.5;
            if !(-15.0..42.).contains(&distance) {
                continue;
            }
            let gap = self.offset - other.offset;
            let side = gap - 0.55 * (here.offset - line.at(other.s).offset);
            let closing = (v - other.speed).max(0.);
            let range = (17. + closing * 1.25).min(42.);
            let clearance = ((0.91
                - here.curve.abs() * here.speed * here.speed / spec.grip_at(here.speed))
                * 3.)
                .clamp(0., 1.);
            let committed = ((side.abs() - 0.9) * 0.8).clamp(0., 1.);
            let weight =
                clearance.max(committed) * ((range - distance.abs()) / (range - 5.5)).clamp(0., 1.);
            if weight > lane.abs() && (side.abs() > 1.0 || closing > 0.3) {
                let pass = if side.abs() > 0.5 {
                    side.signum()
                } else if other.offset > 0. {
                    -1.
                } else {
                    1.
                };
                lane = pass * weight;
            }
            if distance > 0. && side.abs() < 2.65 {
                speed = speed.min(other.speed + (distance - 6.4 - v * 0.063) * 1.12);
            }
        }
        let width = 1. - lane.abs() * 0.45;
        let offset = here.offset * width + lane * 1.95;
        let heading = math::atan2(slope * width, length);
        speed *= 1. - 0.035 * lane.abs();
        // track velocity direction, including sideslip. the preview provides
        // curvature feedforward, leaving feedback to correct the tracking error.
        let error = offset - self.offset;
        let angle = wrap(heading - self.relative - slip);
        let curve = line.at(self.s + look).curve;
        let grip = spec.grip_at(v);
        let lateral = (curve * v * v
            + 2. * v.max(7.) * v.max(7.) / horizon * (angle + error / horizon))
            .clamp(-grip * 0.98, grip * 0.98);
        let coast = spec.resistance(v);
        let command = (speed - v) / 0.15 + coast;
        let braking = command < 0.;
        // trade cornering for braking when arriving too fast, otherwise
        // saturating the tyres laterally leaves no force to shed speed.
        let overspeed = (v - here.speed * pace).max(0.);
        let share = (0.92 - 0.07 * overspeed).max(0.70);
        let required = (lateral.abs() * (v / 7.).min(1.))
            .max(self.ay.abs())
            .min(share * grip);
        let limit = traction(spec, v, required, braking);
        let force = command.clamp(-limit, limit * pace * pace);
        let pedal = if braking {
            force / spec.braking(v)
        } else {
            force / (spec.accel(v) + coast)
        };
        let steering_load = if braking && overspeed > 1. {
            lateral.clamp(-share * grip, share * grip)
        } else {
            lateral
        };
        let mut wheel = self.stabilize(spec, steering_load, force);
        if v < 9. {
            let geometric =
                2. * spec.wheelbase * (angle + error / horizon) / horizon + curve * spec.wheelbase;
            wheel += (geometric - wheel) * ((9. - v) / 4.).min(1.);
        }
        Controls {
            steer: (wheel / spec.steer_limit(v)).clamp(-1., 1.),
            pedal: pedal.clamp(-1., 1.),
            reverse: false,
        }
    }

    // predict the rear side force using the same tyre law as the vehicle.
    // solve the yaw moment for the front force we need, then invert the
    // rising side of the tyre curve to request a road wheel angle.
    fn stabilize(&self, spec: Spec, lateral: f32, force: f32) -> f32 {
        let v = self.speed.max(4.);
        let rear_arm = spec.front * spec.wheelbase;
        let front_arm = spec.wheelbase - rear_arm;
        let Loads {
            front, rear, bias, ..
        } = spec.loads(v, self.ax, self.ay);
        let fx = force.min(0.) * bias;
        let rx = force - fx;
        let rear_v = self.lateral - rear_arm * self.yaw;
        let (_, ry, _) = tyre(v, rear_v, rx, rear, spec.peak_slip);
        let slip = math::atan2(-rear_v, v);
        let limit = (rear * rear - rx * rx).max(0.01).sqrt();
        let ratio = (lateral * (1. - spec.front) / limit).clamp(-0.98, 0.98);
        let ideal_slip = spec.peak_slip * ratio.signum() * (1. - (1. - ratio.abs()).sqrt());
        let yaw = lateral / v + (ideal_slip - slip) * 2.;
        let yaw_accel = 12. * (yaw - self.yaw);
        let fy =
            (spec.inertia / spec.mass * yaw_accel + rear_arm * ry) / front_arm - self.wheel * fx;
        let weight = (fy.abs() / (front * front - fx * fx).max(0.01).sqrt()).min(1.);
        math::atan2(self.lateral + front_arm * self.yaw, v)
            + spec.peak_slip * fy.signum() * (1. - (1. - weight).sqrt())
    }

    fn rejoin(&self) -> Controls {
        let side = self.relative.signum();
        // back out of a blocked turn until there is room to steer forward.
        let threshold = if self.gear == 0 { -2. } else { 4.5 };
        let reverse = self.offset * side > threshold && self.relative.abs() > 0.42;
        let sign = if reverse { -1. } else { 1. };
        let pedal = if self.speed * sign < -1. {
            -1.
        } else {
            ((5. - self.speed.abs()) * 0.25).clamp(-1., 0.6)
        };
        Controls {
            steer: if reverse {
                side
            } else {
                (-self.relative * 1.8 - self.offset * 0.1 - self.yaw * 0.3).clamp(-1., 1.)
            },
            pedal,
            reverse,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{contact, line::plan};

    fn tick(car: &mut Car, spec: Spec, line: &Line) {
        let inputs = car.controller(line, spec, 1., &[], 0);
        assert!(inputs.steer.abs() <= 1. && inputs.pedal.abs() <= 1.);
        for _ in 0..4 {
            car.drive(inputs, spec, 1. / 240.);
            contact::resolve(std::slice::from_mut(car), spec);
        }
    }

    #[test]
    fn both_classes_can_follow_the_guide_at_speed_through_a_flying_lap() {
        for (line, spec) in [(plan(false), Spec::GT), (plan(true), Spec::FORMULA)] {
            let mut car = Car::grid(0., 0.);
            let mut error = 0.;
            let mut count = 0;
            let mut peak_brake = 0_f32;
            for _ in 0..60 * 160 {
                tick(&mut car, spec, line);
                assert!(car.offset.abs() < 6.5);
                if car.s >= LENGTH {
                    error += (line.at(car.s).speed - car.speed).abs();
                    count += 1;
                    peak_brake = peak_brake.max(car.brake);
                }
                if car.s >= 2. * LENGTH {
                    break;
                }
            }
            assert!(car.s >= 2. * LENGTH);
            assert!(error / (count as f32) < 1.5);
            assert!(peak_brake > 0.7);
        }
    }

    #[test]
    fn after_a_spin_the_pilot_can_reverse_out_and_rejoin_without_a_reset() {
        for (line, spec) in [(plan(false), Spec::GT), (plan(true), Spec::FORMULA)] {
            for (s, offset, angle) in [(0., -9., -0.85), (250., 9., 1.57), (1340., -6., 3.1)] {
                let mut car = Car::grid(s, offset);
                car.relative = angle;
                let mut reversed = false;
                for _ in 0..60 * 12 {
                    tick(&mut car, spec, line);
                    reversed |= car.gear == 0;
                    if car.s > s + 40. {
                        break;
                    }
                }
                assert!(car.s > s + 40.);
                if offset * angle > 0. {
                    assert!(reversed);
                }
            }
        }
    }
}
