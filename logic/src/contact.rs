// resolve rigid bodies in the same (east, south) plane as the renderer.
// positive yaw rotates forward towards the driver's right.
use crate::line::wrap;
use crate::vehicle::{Car, Spec};
use exact_game::{Vec2, math};

fn direction(h: f32) -> Vec2 {
    let (sin, cos) = math::sin_cos(h);
    Vec2::new(sin, -cos)
}

#[derive(Clone, Copy, Default)]
struct Body {
    centre: Vec2,
    forward: Vec2,
    velocity: Vec2,
    spin: f32,
    inv_mass: f32,
    inv_inertia: f32,
}

impl Body {
    fn car(c: &Car, spec: Spec) -> Self {
        let forward = direction(c.heading());
        Self {
            centre: c.road().centre() + direction(c.road().h).perp() * c.offset,
            forward,
            velocity: forward * c.speed + forward.perp() * c.lateral,
            spin: c.yaw,
            inv_mass: 1. / spec.mass,
            inv_inertia: 1. / spec.inertia,
        }
    }

    fn at(self, point: Vec2) -> Vec2 {
        self.velocity + (point - self.centre).perp() * self.spin
    }

    fn push(&mut self, point: Vec2, impulse: Vec2) {
        self.velocity += impulse * self.inv_mass;
        self.spin += (point - self.centre).perp_dot(impulse) * self.inv_inertia;
    }

    fn apply(self, c: &mut Car, shift: Vec2) {
        // separate geometry without turning the car or adding kinetic energy.
        let road = c.road();
        let tangent = direction(road.h);
        c.s += shift.dot(tangent) / road.scale(c.offset);
        c.offset += shift.dot(tangent.perp());
        c.relative = wrap(c.relative + wrap(road.h - c.road().h));

        let speed = self.velocity.dot(self.forward);
        let lateral = self.velocity.dot(self.forward.perp());
        let delta = Vec2::new(speed - c.speed, lateral - c.lateral).length();
        if delta > 1. && (c.impact <= 1. || delta > c.impact * 1.5) {
            c.hits += 1;
        }
        c.impact = c.impact.max(delta);
        c.speed = speed;
        c.lateral = lateral;
        c.yaw = self.spin;
    }
}

// the normal points from the first body to the second. a single corner
// touching a face is represented by two coincident points.
struct Contact {
    normal: Vec2,
    depth: f32,
    points: [Vec2; 2],
}

fn between(a: Body, b: Body, spec: Spec) -> Option<Contact> {
    let delta = b.centre - a.centre;
    let l = spec.half_length;
    let w = spec.half_width;
    if delta.length_squared() > 4. * (l * l + w * w) {
        return None;
    }

    // the shallowest overlapping slab gives both the separation direction
    // and the reference face. keep both axes of each oriented box.
    let radius = |body: Body, axis: Vec2| {
        l * body.forward.dot(axis).abs() + w * body.forward.perp_dot(axis).abs()
    };
    let mut depth = f32::INFINITY;
    let mut normal = Vec2::ZERO;
    let mut face = a;
    let mut incident = b;
    for (body, other) in [(a, b), (b, a)] {
        for axis in [body.forward, body.forward.perp()] {
            let distance = axis.dot(delta);
            let overlap = radius(a, axis) + radius(b, axis) - distance.abs();
            if overlap <= 0. {
                return None;
            }
            if overlap < depth {
                depth = overlap;
                normal = axis * distance.signum();
                face = body;
                incident = other;
            }
        }
    }

    // clip the incident edge against the two ends of the reference face.
    let normal_out = normal * (incident.centre - face.centre).dot(normal).signum();
    let tangent = normal_out.perp();
    let midpoint = face.centre + normal_out * radius(face, normal_out);
    let half_span = radius(face, tangent);
    let f = incident.forward;
    let r = f.perp();
    let (axis, extent, width) = if f.dot(normal_out).abs() > r.dot(normal_out).abs() {
        (f, l, w)
    } else {
        (r, w, l)
    };
    let edge = incident.centre - axis * (extent * axis.dot(normal_out).signum());
    let start = tangent.dot(edge - midpoint);
    let end_point = |side: f32| {
        // the incident edge differs from the reference by at most 45 degrees.
        let d = (side * half_span - start) / tangent.dot(axis.perp());
        edge + axis.perp() * d.clamp(-width, width)
    };
    let mut points = [end_point(-1.), end_point(1.)];
    for i in 0..2 {
        if (points[i] - midpoint).dot(normal_out) > 0. {
            points[i] = points[1 - i];
        }
    }
    Some(Contact {
        normal,
        depth,
        points,
    })
}

fn barrier(car: &Car, body: Body, spec: Spec) -> Option<Contact> {
    let side = car.offset.signum();
    let course = car.circuit();
    let road = car.road();
    let tangent = direction(road.h);
    let mut normal = Vec2::ZERO;
    let mut depth = 0.;
    let mut points = [Vec2::ZERO; 2];
    let mut lo = f32::INFINITY;
    let mut hi = f32::NEG_INFINITY;
    for x in [-spec.half_length, 0., spec.half_length] {
        for y in [-spec.half_width, 0., spec.half_width] {
            if x == 0. && y == 0. {
                continue;
            }
            // sample the wall abreast of each corner and side midpoint.
            // the inside of a bend can catch a door between the axles.
            let arm = body.forward * x + body.forward.perp() * y;
            let point = body.centre + arm;
            let s = car.s + arm.dot(tangent) / road.scale(car.offset);
            let foot = course.at(s);
            let outward = direction(foot.h).perp() * side;
            let wall = foot.side(side).wall;
            // a tapering guardrail has a longitudinal component to its normal.
            let slope =
                (course.at(s + 1.).side(side).wall - course.at(s - 1.).side(side).wall) * 0.5;
            let n = (outward - direction(foot.h) * (slope / foot.scale(side * wall))).normalize();
            let overlap = (point - foot.centre() - outward * wall).dot(n);
            if overlap > 0. {
                if overlap > depth {
                    depth = overlap;
                    normal = n;
                }
                if s < lo {
                    lo = s;
                    points[0] = point;
                }
                if s > hi {
                    hi = s;
                    points[1] = point;
                }
            }
        }
    }
    (depth > 0.).then_some(Contact {
        normal,
        depth,
        points,
    })
}

impl Contact {
    fn respond(&self, a: &mut Body, b: &mut Body, friction: f32) {
        let n = self.normal;
        let [p, q] = self.points;
        let approach = |point| {
            let v = (a.at(point) - b.at(point)).dot(n);
            // suppress chatter at walking pace and limit high speed rebound.
            v + if v > 1. { (0.2 * v).min(3.) } else { 0. }
        };
        let vp = approach(p);
        let vq = approach(q);
        if vp <= 0. && vq <= 0. {
            return;
        }

        // solve both normal constraints together. when only one corner
        // bears load, the other cannot pull the bodies towards each other.
        let k = |p: Vec2, q: Vec2, axis| {
            let term = |body: Body| {
                let lever = |point: Vec2| (point - body.centre).perp_dot(axis);
                body.inv_mass + lever(p) * lever(q) * body.inv_inertia
            };
            term(*a) + term(*b)
        };
        let pp = k(p, p, n);
        let qq = k(q, q, n);
        let pq = k(p, q, n);
        let det = pp * qq - pq * pq;
        let jp = vp * qq - vq * pq;
        let jq = vq * pp - vp * pq;
        let (point, impulse) = if det > pp * qq * 0.0001 && jp > 0. && jq > 0. {
            (p.lerp(q, jq / (jp + jq)), (jp + jq) / det)
        } else if vp.max(0.) / pp.sqrt() >= vq.max(0.) / qq.sqrt() {
            (p, vp / pp)
        } else {
            (q, vq / qq)
        };
        let t = n.perp();
        let tangent_mass = 1. / k(point, point, t);
        a.push(point, -n * impulse);
        b.push(point, n * impulse);

        // use post-impact slip and the coulomb limit. a glancing scrape
        // cannot take as much longitudinal speed as a square impact.
        let slip = (a.at(point) - b.at(point)).dot(t);
        let cap = friction * impulse;
        let drag = t * (slip * tangent_mass).clamp(-cap, cap);
        a.push(point, -drag);
        b.push(point, drag);
    }
}

pub fn resolve(cars: &mut [Car], spec: Spec) {
    // a contact can push a third car or pin a car against a wall.
    // repeat only while there is penetration to resolve.
    let radius = (spec.half_length * spec.half_length + spec.half_width * spec.half_width).sqrt();
    for pass in 0..6 {
        let mut touched = false;
        for i in 1..cars.len() {
            let (left, right) = cars.split_at_mut(i);
            let b = &mut right[0];
            if b.finish > 0. {
                continue;
            }
            for a in left {
                let lap = a.circuit().length();
                let ds = ((a.s - b.s + lap * 0.5).rem_euclid(lap) - lap * 0.5).abs();
                if a.finish > 0. || ds > radius * 10. || (a.offset - b.offset).abs() > radius * 2. {
                    continue;
                }
                let mut first = Body::car(a, spec);
                let mut second = Body::car(b, spec);
                if let Some(contact) = between(first, second, spec) {
                    // undo only the closing motion of each body, so a
                    // stopped car stays at the stripe until its next tick.
                    // split residual overlap when a wall blocks the correction.
                    let towards_b = first.velocity.dot(contact.normal).max(0.);
                    let towards_a = (-second.velocity.dot(contact.normal)).max(0.);
                    let share = if pass == 0 && towards_a + towards_b > 0. {
                        towards_b / (towards_a + towards_b)
                    } else {
                        0.5
                    };
                    contact.respond(&mut first, &mut second, 0.4);
                    let shift = contact.normal * (contact.depth + 0.001);
                    first.apply(a, -shift * share);
                    second.apply(b, shift * (1. - share));
                    touched = true;
                }
            }
        }
        for car in cars.iter_mut() {
            if car.finish > 0. || car.offset.abs() + 2. * radius < car.road().side(car.offset).wall
            {
                continue;
            }
            let mut body = Body::car(car, spec);
            if let Some(contact) = barrier(car, body, spec) {
                contact.respond(&mut body, &mut Body::default(), 0.31);
                body.apply(car, -contact.normal * (contact.depth + 0.001));
                touched = true;
            }
        }
        if !touched {
            break;
        }
    }
}

#[cfg(test)]
mod traffic;

#[cfg(test)]
mod tests {
    use super::*;
    use crate::track::AURELIA;

    fn energy(b: Body) -> f32 {
        0.5 * (b.velocity.length_squared() / b.inv_mass + b.spin * b.spin / b.inv_inertia)
    }

    #[test]
    fn a_tapering_barrier_deflects_a_car_running_parallel_to_the_track() {
        for (track, s, side) in [
            (&crate::track::SPA, 4555., -1.),
            (&crate::track::SPIELBERG, 1062., 1.),
            (&crate::track::AUSTIN, 2420., 1.),
        ] {
            let spec = Spec::FORMULA;
            let mut car = Car::grid(
                s,
                side * (track.at(s).side(side).wall - spec.half_width - 0.3),
            );
            car.venue = track.id;
            car.speed = 47.;
            let before = Body::car(&car, spec);
            let bump = barrier(&car, before, spec).unwrap();
            assert!(bump.normal.dot(before.forward) > 0.18);
            resolve(std::slice::from_mut(&mut car), spec);
            assert!(car.hits > 0 && car.speed < 46. && car.lateral * side < 0.);
            let after = Body::car(&car, spec);
            assert!(energy(after) < energy(before));
            assert!(barrier(&car, after, spec).is_none());
        }
    }

    #[test]
    fn rear_impact_transfers_speed_across_each_grand_prix_timing_stripe() {
        for track in [
            &crate::track::SPA,
            &crate::track::SPIELBERG,
            &crate::track::SILVERSTONE,
            &crate::track::SUZUKA,
            &crate::track::INTERLAGOS,
            &crate::track::AUSTIN,
            &crate::track::MONTREAL,
            &crate::track::MONZA,
            &crate::track::MIAMI,
        ] {
            for spec in [Spec::GT, Spec::FORMULA] {
                let s = track.length() - 2. * spec.half_length + 0.09;
                let mut cars = [Car::grid(s, 0.), Car::grid(0., 0.)];
                for car in &mut cars {
                    car.venue = track.id;
                }
                cars[0].speed = 57.;
                cars[1].speed = 30.;
                resolve(&mut cars, spec);
                assert!(cars[0].speed < 45. && cars[1].speed > 42.);
                assert_eq!((cars[0].hits, cars[1].hits), (1, 1));
            }
        }
    }

    #[test]
    fn rear_contact_transfers_speed_to_the_lapped_car_across_the_stripe() {
        let spec = Spec::GT;
        let mut cars = [Car::grid(AURELIA.length() - 4.45, 0.), Car::grid(0., 0.)];
        cars[0].speed = 42.;
        cars[1].speed = 18.;
        resolve(&mut cars, spec);
        let [trailer, leader] = cars;
        assert!(trailer.speed < 31. && leader.speed > 30.);
        assert!((trailer.speed + leader.speed - 60.).abs() < 0.05);
        assert_eq!((trailer.hits, leader.hits), (1, 1));
        assert!(trailer.impact > 10. && leader.impact > 10.);
        assert!(leader.s + AURELIA.length() - trailer.s >= 2. * spec.half_length - 0.005);
        resolve(&mut cars, spec);
        assert_eq!((cars[0].hits, cars[1].hits), (1, 1));
    }

    #[test]
    fn a_stopped_leader_moves_from_the_impulse_not_from_position_correction() {
        let spec = Spec::GT;
        for order in [0, 1] {
            let mut cars = [Car::grid(AURELIA.length() - 0.01, 0.); 2];
            let start = cars[order].s;
            cars[1 - order].s -= 4.25;
            cars[1 - order].speed = 30.;
            resolve(&mut cars, spec);
            assert_eq!(cars[order].s, start);
            assert!(cars[order].speed > 10.);
            assert!(cars[order].s - cars[1 - order].s >= 2. * spec.half_length - 0.005);
        }
    }

    #[test]
    fn quarter_panel_contact_deflects_both_cars_and_scrubs_speed() {
        let mut cars = [Car::grid(40., -0.98), Car::grid(42.8, 0.98)];
        cars[0].speed = 52.;
        cars[0].lateral = 9.;
        cars[1].speed = 28.;
        resolve(&mut cars, Spec::FORMULA);
        assert!(cars[0].speed < 51.8 && cars[1].speed > 28.2);
        assert!(cars[1].lateral > 1. && cars[0].lateral < 8.);
        assert!(cars[0].yaw < -0.3 && cars[1].yaw < -0.3);
        assert_eq!((cars[0].hits, cars[1].hits), (1, 1));
    }

    #[test]
    fn contact_propagates_through_a_queue() {
        let spec = Spec::GT;
        let mut cars = [Car::grid(20., 0.), Car::grid(24.5, 0.), Car::grid(29.0, 0.)];
        cars[0].speed = 30.;
        resolve(&mut cars, spec);
        assert!(cars.iter().all(|c| c.impact > 3. && c.hits > 0));
        assert!(cars[2].speed > 5.);
        assert!((cars.iter().map(|c| c.speed).sum::<f32>() - 30.).abs() < 0.02);
    }

    #[test]
    fn receding_cars_separate_without_a_second_bounce() {
        let spec = Spec::GT;
        let mut cars = [Car::grid(80., 0.), Car::grid(84.4, 0.)];
        cars[0].speed = 17.;
        cars[1].speed = 31.;
        resolve(&mut cars, spec);
        assert!(cars[1].s - cars[0].s >= 2. * spec.half_length - 0.005);
        assert!(cars.iter().all(|c| c.hits == 0 && c.impact < 0.001));
        assert!((cars[0].speed - 17.).abs() < 0.001);
        assert!((cars[1].speed - 31.).abs() < 0.001);
    }

    #[test]
    fn kerbs_do_not_hit_the_wall_and_grazes_differ_from_head_on_impacts() {
        for side in [-1., 1.] {
            let spec = Spec::FORMULA;
            let mut car = Car::grid(35., 8.5 * side);
            car.speed = 55.;
            resolve(std::slice::from_mut(&mut car), spec);
            assert_eq!(car.hits, 0);
            assert_eq!(car.speed, 55.);
            let mut graze = car;
            graze.offset = side * 10.75;
            graze.relative = side * 0.1;
            let mut head_on = car;
            head_on.offset = side * 9.55;
            head_on.relative = side * std::f32::consts::FRAC_PI_2;
            for c in [&mut graze, &mut head_on] {
                let before = c.heading();
                resolve(std::slice::from_mut(c), spec);
                assert!(wrap(c.heading() - before).abs() < 0.001);
                assert_eq!(c.hits, 1);
                assert!(barrier(c, Body::car(c, spec), spec).is_none());
            }
            assert!(graze.speed > 50. && graze.speed < 55.);
            assert!(graze.yaw * side < -0.2);
            assert!(head_on.speed.abs() < 4. && head_on.impact > 50.);
        }
    }

    #[test]
    fn a_car_caught_between_a_rival_and_the_wall_cannot_pass_through_either() {
        use crate::vehicle::Controls;
        let spec = Spec::GT;
        let mut cars = [Car::grid(50., 8.74), Car::grid(50., 10.87)];
        cars[0].lateral = 10.;
        for c in &mut cars {
            c.speed = 40.;
        }
        for _ in 0..48 {
            for c in &mut cars {
                c.drive(Controls::default(), spec, 1. / 240.);
            }
            resolve(&mut cars, spec);
            let [a, b] = cars.map(|c| Body::car(&c, spec));
            assert!(barrier(&cars[1], b, spec).is_none());
            assert!(between(a, b, spec).is_none_or(|contact| contact.depth < 0.005));
        }
        assert!(cars.iter().all(|c| c.hits > 0 && c.speed < 40.));
    }

    #[test]
    fn oblique_impulses_conserve_momentum_and_never_add_energy() {
        for spec in [Spec::FORMULA, Spec::GT] {
            let base = Body {
                centre: Vec2::ZERO,
                forward: Vec2::X,
                ..Body::car(&Car::grid(0., 0.), spec)
            };
            let momentum = |a: Body| a.velocity * spec.mass;
            let angular = |a: Body| a.centre.perp_dot(momentum(a)) + a.spin * spec.inertia;
            for i in -18..=18 {
                for j in -10..=10 {
                    let mut a = Body {
                        velocity: Vec2::new(45., j as f32),
                        spin: 1.5,
                        ..base
                    };
                    let mut b = Body {
                        centre: Vec2::new(3.3, 0.2 * j as f32),
                        forward: direction(i as f32 * 0.16),
                        velocity: Vec2::new(-23., 6.),
                        spin: -2.,
                        ..base
                    };
                    let Some(contact) = between(a, b, spec) else {
                        continue;
                    };
                    let p = momentum(a) + momentum(b);
                    let angular_momentum = angular(a) + angular(b);
                    let initial = energy(a) + energy(b);
                    contact.respond(&mut a, &mut b, 0.4);
                    assert!((momentum(a) + momentum(b) - p).length() < 0.1);
                    assert!((angular(a) + angular(b) - angular_momentum).abs() < 0.15);
                    assert!(energy(a) + energy(b) < initial * 1.00001);
                }
            }
        }
    }
}
