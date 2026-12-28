use crate::course::{Circuit, Verge};
use crate::level::Hand;
use crate::line::{Line, traction, wrap};
use crate::vehicle::{Car, Controls, Spec};
use exact_game::math;

// a wide start leads far from one side of the road to the other. there a pilot looks farther back, and does not
// return in front of a faster car that took the free way behind it.
fn watchful(course: &Circuit) -> bool {
    course.key == "austin"
}

// use the same signed distance when the pack straddles the finish line.
fn separation(delta: f32, lap: f32) -> f32 {
    (delta + lap * 0.5).rem_euclid(lap) - lap * 0.5
}

impl Car {
    // opponents and demonstration runs use only the driver's pedals and rack.
    pub(crate) fn controller(
        &self,
        line: &Line,
        spec: Spec,
        hand: impl Into<Hand>,
        others: &[Car],
        id: usize,
    ) -> Controls {
        let Hand { pace, drift } = hand.into();
        let course = self.circuit();
        let road = self.road();
        let lap = course.length();
        // beside another car, a barrier at the edge of a street asks for more room than a kerb.
        let margin = (road.half - 1.5).min(road.left.wall.min(road.right.wall) - 2.55);
        if self.speed.abs() < 10. {
            if let Some(input) = self.make_room(spec, others, id) {
                return input;
            }
        }
        if self.relative.abs() > 0.78
            || (self.offset.abs() > road.half - 0.4 && self.speed < 12.)
            || self.gear == 0
            || self.speed < -1.
        {
            return self.rejoin(spec, false);
        }
        let v = self.speed.max(0.);
        let mut spec = road.loaded(spec, v);
        // dirty air takes grip that the solo line counts on.
        let clean = spec.grip_at(v);
        spec.downforce *= 1. - self.chassis.wash;
        let dirty = (spec.grip_at(v) / clean).sqrt();
        let here = line.at(self.s);
        let bend = road.bend;
        let length = (1. - here.offset * bend).max(0.6);
        let slope = (line.at(self.s + 3.).offset - line.at(self.s - 3.).offset) / 6.;
        let slip = math::atan2(self.lateral, v.max(4.));
        let look = (v * 0.15).max(1.) / length;
        let mut speed = line.at(self.s + look).speed * pace * dirty;
        // the solo plan never expects a tow. stay flat out in one while the
        // road is straight and the next braking zone is still some way off.
        let turning = here.curve.abs() * v * v / spec.grip_at(v);
        let straight = (1. - 2.5 * turning).clamp(0., 1.);
        let building = (line.at(self.s + 1.3 * v).speed - here.speed).clamp(0., 1.);
        speed += 28. * self.chassis.tow * straight * building;
        // leave room for a car beside us. compare displacement from a narrower
        // copy of the line so a turn alone does not reverse the passing side.
        let watchful = watchful(course);
        let rear = if watchful { 24. } else { 15. };
        let mut lane = 0_f32;
        let mut passing_lane = 0_f32;
        let mut holding = 0_f32;
        let mut defend = false;
        let mut attack: Option<(f32, f32)> = None;
        let mut traffic = 0_f32;
        let mut speed_risk = 0_f32;
        let cornering = turning >= 0.4 || self.ay.abs() >= 0.35 * spec.grip_at(v);
        let mut blocked = 0_f32;
        let mut around: Option<(f32, f32, f32)> = None;
        let mut care = 0_f32;
        let paired = line.paired(self.s + look);
        let mut left = f32::NEG_INFINITY;
        let mut right = f32::INFINITY;
        let file = course.single_file(self.s, v);
        let queued = v < 8. && others.iter().any(|c| {
            c.finish == 0. && c.speed.abs() < 8.
                && (c.brake > 0. || c.gear == 0 || c.relative.abs() > 0.55)
                && separation(c.s - self.s, lap).abs() < 40.
        });
        for (i, other) in others.iter().enumerate() {
            if i == id || other.finish > 0. {
                continue;
            }
            let distance = separation(other.s - self.s, lap);
            // creeping through a queue, let the driver in front pick the exit.
            if queued && other.speed.abs() < 8. && distance < -spec.half_length {
                continue;
            }
            // a car that stands on the road leaves one way: round it, on its wider side or on the side where this
            // car already is. the road ends at the kerbs, and between the walls of a street at the walls.
            let there = course.at(other.s);
            let edge = |side: &Verge| {
                if course.walled() { side.wall } else { side.wall.min(there.half + side.kerb) }
            };
            let walls = (edge(&there.left), edge(&there.right));
            // at the start of a race everyone stands for a moment, with the foot down. behind a car that stays there,
            // this one has stopped with the foot on the brake.
            let stands = other.speed.abs() < 2.
                && (v > 8. || (other.throttle < 0.1 && (v > 0. || self.brake > 0.)));
            let gap = self.offset - other.offset;
            // nobody slows for a car that stands beside the road or away from the line.
            let close = |apart: f32| apart.abs() < 2. * spec.half_width + 1.1;
            let blocks = course.walled()
                || (other.offset.abs() < there.half + 1.
                    && (close(line.at(other.s).offset - other.offset)
                        || (close(gap) && (0.0..25. + 2.2 * v).contains(&distance))));
            if stands && blocks && (-60.0..170.0).contains(&distance) {
                let room = |side: f32| if side < 0. { walls.0 } else { walls.1 } - spec.half_width - 0.45 - side.signum() * other.offset;
                let side = if gap.abs() > 0.8 && room(gap) > 2. * spec.half_width + 0.6 {
                    gap.signum()
                } else {
                    (walls.1 - walls.0 - 2. * other.offset).signum()
                };
                let (sin, cos) = math::sin_cos(other.relative);
                let across = spec.half_length * sin.abs() + spec.half_width * cos.abs() - spec.half_width;
                let aim = other.offset + side * (2. * spec.half_width + 1.1 + across).min(room(side));
                let near = ((25. + 2.2 * v - distance) / 25.).clamp(0., 1.);
                // slow, as for a yellow flag, until the car is back on the line.
                care = care.max(0.5 * near.min((60. + distance) / 25.));
                if distance > -2. * spec.half_length && near > 0. {
                    if around.is_none_or(|(ahead, _, _)| distance < ahead) {
                        around = Some((distance, aim, near));
                    }
                    // the sideways way that is left takes its time, so come slowly enough to have it.
                    let left = 2. * spec.half_width + 0.6 - side * gap;
                    let ahead = distance - 2. * spec.half_length - 1.;
                    if left > 0. && ahead > -1. {
                        speed = speed.min((ahead / (1.6 * left.sqrt())).max(3.));
                    }
                }
                continue;
            }
            if !(-rear..course.sight()).contains(&distance) {
                continue;
            }
            // in single file the car in front keeps its line until the other one is beside it.
            let apart = file && distance.abs() > 2. * spec.half_length;
            if apart && distance < 0. {
                continue;
            }
            // a follower can affect where we steer without setting our pace.
            // in a bend check whether we still follow the same arc over the
            // next 0.35 s, the same horizon used for lateral clearance below.
            let parallel = (other.relative - self.relative).abs() * v < 0.6
                && (other.lateral - self.lateral).abs() < 0.6;
            let same_arc = parallel && (self.yaw - other.yaw).abs() * v * 0.35 <= 0.6;
            let contested = distance > -2. * spec.half_length
                || gap.abs() > 2. * spec.half_width
                || (cornering && !same_arc);
            let side = gap - 0.55 * (here.offset - line.at(other.s).offset);
            let closing = (v - other.speed).max(0.);
            let gain = other.speed - v - 0.7;
            // hold our line as a faster car passes in a clear lane. check both
            // our body and the narrower line we follow in traffic.
            let conflict = if course.wide && !file {
                let room = side.signum() * (0.55 * here.offset + drift - other.offset);
                let clear = (room.min(gap.abs()) - 2. * spec.half_width - 0.6).clamp(0., 1.);
                1. - clear * (gain / 4.).clamp(0., 1.)
            } else {
                1.
            };
            if !course.roomy {
                let extent = if distance < 0. { 15. } else { 34. };
                let risk = conflict * ((extent - distance.abs()) / (extent - 7.)).clamp(0., 1.);
                traffic = traffic.max(risk);
                if contested {
                    speed_risk = speed_risk.max(risk);
                }
            }
            // reserve room for the neighbour's body before our bumpers overlap.
            // use actual sideways travel here, including a neighbour moving away.
            // a car arriving quickly from behind needs that room sooner.
            let notice = if distance < 0. {
                10. + if watchful {
                    (8. * gain).clamp(0., 14.)
                } else {
                    (5. * gain).clamp(0., 6.)
                }
            } else {
                10.
            };
            // a faster driver arriving in a parallel lane need not push us
            // off ours. keep the larger margins for converging cars and bends.
            let arriving = (-notice..0.).contains(&distance)
                && gain > 1.
                && building > 0.
                && parallel
                && !others.iter().enumerate().any(|(j, c)| {
                    j != id && j != i && c.finish == 0. && separation(c.s - self.s, lap).abs() < 15.
                });
            // when both cars cross the grid diagonally, their offsets can
            // look a lane apart even with the nose tucked behind a bumper.
            let (sin, cos) = math::sin_cos(other.relative);
            let across = if spec.production() {
                gap.abs().min((gap * cos + distance * sin).abs())
            } else {
                gap.abs()
            };
            let room = across - 2. * spec.half_width;
            let racing = v > 8.
                && (0.05..1.1).contains(&room)
                && (arriving || distance.abs() < 2. * spec.half_length)
                && (v - other.speed).abs() < 15.
                && self.offset.abs() < margin
                && !cornering
                && (other.relative - self.relative).abs() < 0.08;
            if side.abs() > 0.75 && distance.abs() < notice && !apart {
                // when braking with a faster car close behind, open the gap
                // before its nose reaches the outside corner of the bumper.
                let closing_from_rear = if distance < 0. && spec.production() {
                    let turning = (self.ay.abs() / spec.grip_at(v)).min(1.);
                    let room = (1. - turning * 2.).max(0.);
                    ((other.speed - v) * 0.5).clamp(0., 2.4) * room
                } else {
                    0.
                };
                let overlap = 2. * spec.half_length + 0.8 + closing_from_rear;
                let near = ((notice - distance.abs()) / (notice - overlap)).min(1.);
                // hold the arc once level. a car still behind must yield.
                holding = holding.max(near * (1. - distance / spec.half_length).clamp(0., 1.));
                let clearance = 2. * spec.half_width + if racing { 0.32 } else { 1.6 };
                let travel = 0.2 * (sin * other.speed + cos * other.lateral).clamp(-6., 6.);
                let edge = other.offset + side.signum() * clearance + travel;
                // yield if the car ahead is squeezing us onto the kerb.
                // never aim beyond it, even if that leaves less passing room.
                if distance > 0. && near > 0.5 && side.signum() * edge > road.half - spec.half_width
                {
                    speed = speed.min(v);
                }
                let limit = road.half + road.side(edge).kerb - spec.half_width;
                let edge = edge.clamp(-limit, limit);
                if side > 0. {
                    left = left.max(-margin + near * (edge + margin));
                } else {
                    right = right.min(margin + near * (edge - margin));
                }
            }
            if racing {
                defend = true;
                continue;
            }
            // pick a side early enough to be off the slower car's bumper
            // before we catch it. keep following until the bodies clear.
            if !file && (2. * spec.half_length..22.).contains(&distance)
                && attack.is_none_or(|(ahead, _)| distance < ahead)
                && other.speed > 12. && closing > 0.2 && speed > other.speed + 5.
                && other.brake == 0. && other.throttle < 0.8
                && gap.abs() < 2. * spec.half_width + 0.9
                && turning < 0.2 && building > 0.
                && other.relative.abs() < 0.08
            {
                let side = if gap.abs() > 0.4 { gap.signum() } else {
                    (line.at(self.s + v).offset - other.offset).signum()
                };
                let aim = other.offset + side * (2. * spec.half_width + 0.65);
                let occupied = others.iter().enumerate().any(|(j, c)| {
                    j != id && j != i && c.finish == 0.
                        && (c.offset - aim).abs() < 2. * spec.half_width + 0.6
                        && (-12.0..distance + 10.).contains(&separation(c.s - self.s, lap))
                });
                if aim.abs() < margin && !occupied {
                    attack = Some((distance, aim));
                    if gap.abs() > 2. * spec.half_width + 0.3 {
                        continue;
                    }
                }
            }
            let range = if distance < 0. {
                10.
            } else {
                (17. + closing * 1.25).min(course.sight())
            };
            let clearance = ((0.91
                - here.curve.abs() * here.speed * here.speed / spec.grip_at(here.speed))
                * 3.)
                .clamp(0., 1.);
            let committed = ((side.abs() - 0.9) * 0.8).clamp(0., 1.);
            let weight = clearance.max(committed) * conflict
                * ((range - distance.abs()) / (range - 5.5)).clamp(0., 1.);
            if weight > lane.abs() && (side.abs() > 1.0 || closing > 0.3) && !apart {
                let pass = if side.abs() > 0.5 {
                    side.signum()
                } else if other.offset > 0. {
                    -1.
                } else {
                    1.
                };
                lane = pass * weight;
                passing_lane = if contested { lane } else { 0. };
            }
            // a gap on the inside can close as the leader brakes and turns.
            // project closing speed 200 ms ahead. leave extra space only
            // while still behind and already using grip to corner.
            let approach = if distance > spec.half_length {
                let gain = v - other.speed - 0.2 * other.ax;
                let load = (self.ay.abs() / spec.grip_at(v)).min(1.);
                (gain / 6.).clamp(0., 1.) * load
            } else {
                0.
            };
            let narrow = file && course.walled();
            let behind = distance > spec.half_length
                && (apart || narrow || gap.abs() < 2. * spec.half_width + 0.9 + 3. * approach);
            if distance > 0. && (side.abs() < 2.65 || behind) {
                // leave time to scrub off 1.5 m/s of closing speed even
                // when the car has little downforce to help it brake.
                let headway = (1.5 / spec.braking(v)).max(if narrow { 0.14 } else { 0.075 }) + 0.09 * approach;
                // reserve room for the nose of a long car and the distance
                // lost while matching a braking driver's speed. a car that
                // has already drawn alongside can continue its pass.
                let gain = (closing - 0.2 * other.ax).max(0.);
                let follow = if behind && (spec.max < 90. || narrow) {
                    (2. * spec.half_length - 4.4).max(0.)
                        + 0.22 * gain
                        + gain * gain / (2. * spec.braking(v))
                } else {
                    0.
                };
                let safe = other.speed + (distance - 6.4 - v * headway - follow) * 1.12;
                speed = speed.min(safe);
                if behind {
                    blocked = blocked.max(v - safe);
                }
            }
        }
        let upcoming = course.at(self.s + v * 0.5).bend;
        let load = upcoming * here.speed * here.speed / spec.grip_at(here.speed);
        if course.roomy {
            // only who passes on the outside of a bend leaves the line there, and would run wide at its speed.
            traffic = (-lane * load).clamp(0., 1.);
            speed_risk = traffic;
        }
        let pass = paired.speed * pace * 0.93;
        speed += (pass - speed).min(0.) * speed_risk;
        let width = 1. - lane.abs().max(traffic) * 0.45;
        let mut offset = here.offset * width + lane * 1.95 + drift;
        let mut heading = math::atan2(slope * width, length);
        if defend {
            offset = self.offset;
            heading = 0.;
        } else if let Some((_, aim)) = attack {
            offset = aim;
            heading = 0.;
        }
        speed *= 1. - care;
        // use a tighter turning circle to clear a stopped car at walking pace.
        let mut horizon = (v * 0.45).max(7.);
        if let Some((_, aim, near)) = around {
            horizon = horizon.min((v * 0.5).max(4.5));
            offset += (aim - offset) * near;
            heading *= 1. - near;
        }
        if care > 0. {
            // a late turn back to the line overshoots it, so keep more room to both walls there.
            let spare = if around.is_some() { 0.45 } else { 1. };
            for place in [road, course.at(self.s + 0.5 * v)] {
                let room = |wall: f32| wall - spec.half_width - spare;
                offset = offset.clamp(-room(place.left.wall), room(place.right.wall));
            }
        }
        if watchful && left > right {
            // cars come up on both sides and want more room than there is: stay in the middle between them.
            left = 0.5 * (left + right);
            right = left;
        }
        let alongside = left <= right && (left.is_finite() || right.is_finite());
        if alongside {
            // the racing line can cross an occupied lane even when the target
            // point itself is clear. constrain the approach angle as well.
            offset = offset.clamp(left, right).clamp(-margin, margin);
            heading = heading.clamp((left - offset) / horizon, (right - offset) / horizon);
        }
        // an inside pass has a tighter radius than the solo line. allow
        // extra turning grip before reaching the bend, while there is still
        // room to brake. on a straight the additional margin falls to zero.
        let inside = (passing_lane * load).clamp(0., 1.);
        speed *= 1. - 0.035 * passing_lane.abs() - 0.03 * inside;
        // check the radius of the actual passing lane. start shedding the
        // excess speed now if holding it would push us across the other car.
        let required = speed * speed * upcoming.abs() / (1. - offset * upcoming).max(0.6);
        let load = required / spec.grip_at(speed);
        if load > 0.91 {
            speed *= 1. - 0.5 * inside * (1. - (0.91 / load).sqrt());
        }
        // track velocity direction, including sideslip. the preview provides
        // curvature feedforward, leaving feedback to correct the tracking error.
        // close a large gap at a shallow angle. a sudden swerve would need more
        // grip to straighten up again than the corner leaves.
        let reach = if around.is_some() {
            (3. / v.max(1.)).min(0.65)
        } else if alongside {
            0.2
        } else {
            0.06
        };
        let error = (offset - self.offset).clamp(-reach * horizon, reach * horizon);
        let angle = wrap(heading - self.relative - slip);
        // the solo line can unwind while an outside car is still beside
        // us. keep turning along our own radius until we clear its nose.
        let mut curve = line.at(self.s + look).curve;
        curve += traffic * (paired.curve - curve);
        if holding > 0. {
            let next = course.at(self.s + look).bend;
            let lane_curve = next / (1. - offset * next).max(0.6);
            if lane * next > 0. && lane_curve.abs() > curve.abs() {
                curve += (lane_curve - curve) * holding * lane.abs();
            }
        }
        let grip = spec.grip_at(v);
        let mut lateral =
            curve * v * v + 2. * v.max(7.) * v.max(7.) / horizon * (angle + error / horizon);
        if alongside {
            // solve y(t) = y + vy*t + (ay - road_ay)*t²/2 for each boundary.
            // the pilot can ask for less turn-in, never move either car directly.
            let t = 0.35;
            let (sin, cos) = math::sin_cos(self.relative);
            let projected = self.offset + t * (sin * v + cos * self.lateral);
            let road_ay = course.at(self.s + 0.5 * t * v).bend * v * v;
            let to_ay = |bound| road_ay + 2. * (bound - projected) / (t * t);
            lateral = lateral.clamp(to_ay(left), to_ay(right));
        }
        let lateral = (lateral + road.cross_slope()).clamp(-grip * 0.98, grip * 0.98);
        let coast = spec.resistance(v) + road.uphill();
        let command = (speed - v) / 0.15 + coast + spec.scrub(v, self.ay);
        // lifting already slows the car through the engine. brake only for
        // the rest, and hold a little throttle when that is too much.
        let engine = spec.coast(v);
        let braking = command < -engine;
        // trade cornering for braking when arriving too fast, otherwise
        // saturating the tyres laterally leaves no force to shed speed.
        // the same applies when closing on the car ahead.
        let overspeed = (v - here.speed * pace).max(blocked).max(0.);
        let share = (0.90 - 0.07 * overspeed).max(0.70);
        let required = (lateral.abs() * (v / 7.).min(1.))
            .max(self.ay.abs())
            .min(share * grip);
        // on exit the traction control at each driven wheel limits delivered
        // force. clipping the engine request as well would count that loss twice.
        let (force, pedal) = if braking {
            let force = command.max(-traction(spec, v, required, true));
            (force, -spec.brake_input(v, -force))
        } else {
            let force = command.min(spec.thrust(v) * pace * pace);
            // wait on the throttle while the front tyres are washing wide.
            let [a, b, ..] = self.chassis.angle;
            let wash = ((0.5 * (a + b).abs() - 0.6) * 2.5).clamp(0., 1.);
            let force = if force > 0. {
                force * (1. - 0.8 * wash)
            } else {
                force
            };
            // squeeze the pedal towards the target instead of tapping at it.
            let target = (force + engine) / (spec.thrust(v) + engine);
            let pedal = if v > 9. && target > 0. {
                self.throttle + 0.22 * (target - self.throttle)
            } else {
                target
            };
            (force, pedal)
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
            servo: true,
            ..Controls::default()
        }
    }

    // solve for the steering input that produces the desired yaw acceleration.
    // keep the front tyres on the rising side of their force curve.
    fn stabilize(&self, spec: Spec, lateral: f32, force: f32) -> f32 {
        let v = self.speed.max(4.);
        let rear_arm = spec.front * spec.wheelbase;
        let front_arm = spec.wheelbase - rear_arm;
        let rear_slip = math::atan2(self.yaw * rear_arm - self.lateral, v);
        let steady = spec.rear_peak() * spec.slip_fraction(v, lateral);
        let yaw = lateral / v + (steady - rear_slip) * 2.;
        let target = 14. * (yaw - self.yaw);
        let rolling = math::atan2(self.lateral + front_arm * self.yaw, v);
        let mut lo = rolling - spec.front_peak();
        let mut hi = rolling + spec.front_peak();
        for _ in 0..8 {
            let angle = (lo + hi) * 0.5;
            if self.predicted_yaw_acceleration(spec, angle, force) < target {
                lo = angle;
            } else {
                hi = angle;
            }
        }
        (lo + hi) * 0.5
    }

    // a driver backing out of a spin needs room behind. pass that request
    // down a stopped queue with the reverse lights, even while braking.
    fn make_room(&self, spec: Spec, others: &[Car], id: usize) -> Option<Controls> {
        let lap = self.circuit().length();
        // a spun car can be nose to door with another driver well before
        // the wall. back away and straighten just as for a blocked turn.
        if self.relative.abs() > 0.55 {
            if self.speed.abs() >= 1. || self.gear == 0 {
                return None;
            }
            let (sin, cos) = math::sin_cos(self.relative);
            let blocked = others.iter().enumerate().any(|(i, c)| {
                let along = separation(c.s - self.s, lap);
                let across = c.offset - self.offset;
                i != id && c.finish == 0. && c.speed.abs() < 2.
                    && (0. ..2. * spec.half_length + 0.5).contains(&(along * cos + across * sin))
                    && (across * cos - along * sin).abs() < 2. * spec.half_width
            });
            return blocked.then(|| self.rejoin(spec, true));
        }
        let length = 2. * spec.half_length;
        let mut front = f32::INFINITY;
        let mut trapped = false;
        let mut rear = f32::INFINITY;
        for (i, other) in others.iter().enumerate() {
            if i == id || other.finish > 0. {
                continue;
            }
            let distance = separation(other.s - self.s, lap);
            if distance > length + 8. {
                continue;
            }
            let across = (other.offset - self.offset).abs();
            let sideways = other.relative.abs() > 0.55;
            let parked = other.speed.abs() < 0.5 && other.throttle < 0.1 && other.gear != 0;
            if distance > 0. && other.speed.abs() < 5.5 {
                // a parked car needs a run-up to go round it. start backing
                // only when pinned, then stay in reverse until we can turn.
                if parked && across < 2. * spec.half_width + 0.2 && self.speed < 1. {
                    trapped |= distance < length + if self.gear == 0 { 8. } else { 1. };
                } else if (other.gear == 0 || (sideways && !parked))
                    && across < 2. * spec.half_width + if sideways { 2. } else { 0.6 }
                {
                    front = front.min(distance - length);
                }
            } else if distance < 0. && across < 2. * spec.half_width + 0.4 {
                // reserve half a second for the next driver to react.
                rear = rear.min(-distance - length - 0.5 * other.speed);
            }
        }
        if !trapped && front > 4. {
            return None;
        }
        let reverse = trapped || front < if self.gear == 0 { 2. } else { 1. };
        let speed = (rear * 1.8).clamp(0., 2.5);
        let pedal = if reverse && speed > 0. && self.speed < 0.5 {
            ((speed + self.speed) * 0.4).clamp(-1., 0.5)
        } else {
            -1.
        };
        Some(Controls {
            steer: (self.relative * 2. + self.offset * 0.15).clamp(-1., 1.),
            pedal,
            reverse,
            servo: true,
            ..Controls::default()
        })
    }

    fn rejoin(&self, spec: Spec, blocked: bool) -> Controls {
        let side = self.relative.signum();
        // back out of a blocked turn until there is room to steer forward. on a street the nose meets the wall early.
        let nose = spec.half_length * math::sin_cos(self.relative).0.abs();
        let threshold = if self.gear == 0 {
            -2.
        } else {
            4.5_f32.min(self.road().side(side).wall - nose - 0.4)
        };
        let reverse = blocked || (self.offset * side > threshold && self.relative.abs() > 0.42);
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
            servo: true,
            ..Controls::default()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::track::AURELIA;
    use crate::{contact, line::plan};
    const ASPHALT_EDGE: f32 = 7.5;

    fn tick(car: &mut Car, spec: Spec, line: &Line) {
        let inputs = car.controller(line, spec, 1., &[], 0);
        assert!(inputs.steer.abs() <= 1. && inputs.pedal.abs() <= 1.);
        for _ in 0..4 {
            car.drive(inputs, spec, 1. / 240.);
            contact::resolve(std::slice::from_mut(car), spec);
        }
    }

    #[test]
    fn a_car_on_the_tail_does_not_trigger_the_brakes() {
        use crate::{field, level::Level, models::Model, track::SPA};

        // compare the same driver at race speed on the kemmel straight,
        // then keep checking through the braking zone for les combes.
        let model = Model::Formula;
        let spec = model.spec();
        for level in Level::ALL {
            let line = SPA.plan_of(model, level);
            let mut lead = field::grid_car(&SPA, spec, 0, 0.);
            let mut accelerating = false;
            let mut braking = false;
            for _ in 0..60 * field::HZ {
                let hand = level.hand(1, 1, &lead);
                let alone = lead.controller(line, spec, hand, &[], 0);
                if (1350. ..2390.).contains(&lead.s) {
                    accelerating |= alone.pedal > 0.9;
                    braking |= alone.pedal < -0.5;
                    for (distance, offset) in [(6., 0.), (8., 0.5), (13., -0.5)] {
                        let mut player = lead;
                        player.s -= distance;
                        player.offset += offset;
                        let chased = lead.controller(line, spec, hand, &[player, lead], 1);
                        if alone.pedal >= 0. {
                            assert_eq!(chased.pedal, alone.pedal, "{level:?} at {} m, gap {distance}", lead.s);
                        } else if alone.pedal < -0.5 {
                            assert!(chased.pedal < 0.);
                        }
                    }
                }
                if lead.s >= 2390. {
                    break;
                }
                field::advance(
                    std::slice::from_mut(&mut lead), &[alone], spec, 0., field::LAPS,
                    &mut [], |_, _, _| {},
                );
            }
            assert!(accelerating && braking, "{level:?} reached {} m", lead.s);
        }
    }

    #[test]
    fn a_clear_pass_on_either_side_does_not_pull_the_leader_off_line() {
        use crate::{field, models::Model, track::AUSTIN};

        let spec = Model::G63.spec();
        let line = AUSTIN.plan(Model::G63);
        for side in [-1., 1.] {
            let mut cars = [
                field::grid_car(&AUSTIN, spec, 0, 0.),
                field::grid_car(&AUSTIN, spec, 1, side * 5.),
            ];
            cars[0].offset = line.at(cars[0].s).offset;
            cars[0].speed = 22.;
            cars[1].speed = 31.;
            for car in &mut cars {
                car.gear = 4;
            }
            let mut alone = cars[0];
            let pass = Controls {
                pedal: 1.,
                ..Controls::default()
            };
            let mut worst = 0_f32;
            for frame in 1..=2 * field::HZ {
                let time = frame as f32 / field::HZ as f32;
                tick(&mut alone, spec, line);
                let lead = cars[0].controller(line, spec, 1., &cars, 0);
                field::advance(&mut cars, &[lead, pass], spec, time, field::LAPS, &mut [], |_, _, _| {});
                worst = worst.max((cars[0].offset - alone.offset).abs());
            }
            println!("austin g63, pass on side {side}, peak deviation {worst:.3} m");
            assert!(cars[1].s - cars[0].s > 2. * spec.half_length);
            assert_eq!(cars[0].hits, 0);
            assert!(worst < 0.1, "leader moved {worst} m away from a clear pass");
        }
    }

    #[test]
    fn outside_driver_leaves_room_on_the_first_corner_entry() {
        let spec = Spec::FORMULA;
        let line = plan(true);
        // the outside car starts two metres ahead. both arrive under power
        // and the inside driver begins trail braking as the road bends right.
        for speed in [54., 58., 60., 62.] {
            for closing in [0., 1.5, 3.] {
                let mut cars = [Car::grid(130., -1.), Car::grid(132., -4.)];
                cars[0].speed = speed;
                cars[1].speed = speed - closing;
                for car in &mut cars {
                    car.gear = 6;
                }
                for frame in 0..90 {
                    let inside = Controls {
                        steer: if frame > 10 { 0.2 } else { 0. },
                        pedal: if cars[0].s > 180. { -0.2 } else { 0.7 },
                        reverse: false,
                        servo: false,
                        ..Controls::default()
                    };
                    let outside = cars[1].controller(line, spec, 0.944, &cars, 1);
                    for _ in 0..4 {
                        cars[0].drive(inside, spec, 1. / 240.);
                        cars[1].drive(outside, spec, 1. / 240.);
                        contact::resolve(&mut cars, spec);
                        assert!(
                            cars.iter()
                                .all(|c| c.impact == 0. && c.offset.abs() < ASPHALT_EDGE)
                        );
                        if (cars[0].s - cars[1].s).abs() < 2. * spec.half_length {
                            assert!(cars[0].offset - cars[1].offset > 2. * spec.half_width + 0.2);
                        }
                    }
                    if cars[0].s > 215. {
                        break;
                    }
                }
                assert!(cars.iter().all(|c| c.s > 200.));
            }
        }
    }

    #[test]
    fn an_inside_pass_holds_its_lane_through_a_tight_left_turn() {
        let spec = Spec::FORMULA;
        let line = plan(true);
        for lead in [0., 0.5, 1., 1.5, 2.] {
            let mut outside = Car::grid(690., -1.5);
            outside.speed = 43.;
            outside.gear = 4;
            outside.relative = 0.05;
            outside.yaw = -0.56;
            outside.steer = -0.72;
            let mut inside = Car::grid(690. + lead, -5.);
            inside.speed = 45.5;
            inside.gear = 4;
            inside.relative = -0.01;
            inside.yaw = -0.3;
            inside.steer = -0.22;
            let mut cars = [outside, inside];
            for frame in 0..120 {
                let player = Controls {
                    steer: -0.6,
                    pedal: if frame < 28 { -0.5 } else { 0. },
                    reverse: false,
                    servo: false,
                    ..Controls::default()
                };
                let rival = cars[1].controller(line, spec, 0.944, &cars, 1);
                for _ in 0..4 {
                    cars[0].drive(player, spec, 1. / 240.);
                    cars[1].drive(rival, spec, 1. / 240.);
                    contact::resolve(&mut cars, spec);
                    assert!(
                        cars.iter()
                            .all(|c| c.impact == 0. && c.offset.abs() < ASPHALT_EDGE)
                    );
                }
            }
            assert!(cars.iter().all(|c| c.s > 755.));
        }
    }

    #[test]
    fn the_trailing_car_yields_when_pinned_against_either_edge() {
        for (line, spec) in [(plan(false), Spec::GT), (plan(true), Spec::FORMULA)] {
            for side in [-1., 1.] {
                let mut cars = [Car::grid(12., side * 5.), Car::grid(10., side * 7.75)];
                for car in &mut cars {
                    car.speed = 40.;
                    car.gear = 4;
                }
                let inside = Controls {
                    pedal: 1.,
                    ..Default::default()
                };
                for frame in 0..96 {
                    let outside = cars[1].controller(line, spec, 0.944, &cars, 1);
                    if frame == 0 {
                        assert!(outside.pedal <= 0.);
                    }
                    for _ in 0..4 {
                        cars[0].drive(inside, spec, 1. / 240.);
                        cars[1].drive(outside, spec, 1. / 240.);
                        contact::resolve(&mut cars, spec);
                        assert_eq!(cars[1].impact, 0.);
                        assert_eq!(cars[1].gravel, 0.);
                    }
                }
                assert!(cars[0].s - cars[1].s > 2. * spec.half_length);
                assert!(cars[1].offset.abs() < ASPHALT_EDGE);
            }
        }
    }

    #[test]
    fn a_gt_closing_on_the_rear_quarter_brakes_before_turn_in() {
        let spec = Spec::GT;
        let line = plan(false);
        // approaching the right turn at 1,800 m with converging headings.
        // the racing line separates the cars by more than their actual gap.
        for distance in [6.5, 7., 7.5] {
            let mut lead = Car::grid(1788., 2.4);
            lead.speed = 28.;
            lead.gear = 2;
            lead.relative = 0.1;
            lead.steer = 0.88;
            lead.lateral = -0.5;
            lead.yaw = 0.42;
            let mut rival = Car::grid(lead.s - distance, lead.offset + 2.75);
            rival.speed = 31.6;
            rival.gear = 3;
            rival.relative = -0.07;
            rival.steer = 0.9;
            rival.yaw = 0.5;
            let mut cars = [lead, rival];
            for frame in 0..54 {
                let player = Controls {
                    steer: if frame < 7 { 0. } else { 1. },
                    pedal: if frame < 10 { 0. } else { 0.27 },
                    reverse: false,
                    servo: false,
                    ..Controls::default()
                };
                let following = cars[1].controller(line, spec, 0.944, &cars, 1);
                if frame == 0 {
                    assert!(following.pedal < 0.);
                }
                for _ in 0..4 {
                    cars[0].drive(player, spec, 1. / 240.);
                    cars[1].drive(following, spec, 1. / 240.);
                    contact::resolve(&mut cars, spec);
                    assert_eq!(cars[0].impact, 0.);
                    assert!(cars[0].s - cars[1].s > 2. * spec.half_length);
                }
            }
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
                assert!(car.offset.abs() < car.road().half);
                if car.s >= AURELIA.length() {
                    error += (line.at(car.s).speed - car.speed).abs();
                    count += 1;
                    peak_brake = peak_brake.max(car.brake);
                }
                if car.s >= 2. * AURELIA.length() {
                    break;
                }
            }
            assert!(car.s >= 2. * AURELIA.length());
            let mean = error / count as f32;
            println!("mean speed error over a flying lap {mean:.3} m/s");
            assert!(mean < 0.75, "guide speed error {mean:.3} m/s");
            assert_eq!(car.hits, 0);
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
