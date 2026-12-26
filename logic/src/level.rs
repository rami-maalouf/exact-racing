use crate::vehicle::Car;
use exact_game::Data;

// who the player races against. every level drives the player's car. only the person at the wheel differs.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Data)]
#[repr(usize)]
pub enum Level {
    Rookie,
    #[default]
    Club,
    Pro,
    Elite,
}

// how much of the car a driver dares to use, as shares of what the reference driver uses.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Nerve {
    // of the way from the middle of the road to the racing line.
    pub width: f32,
    // of the speed that the tyres hold in a bend.
    pub corner: f32,
    // of the brakes. who trusts them less begins earlier.
    pub brake: f32,
}

impl Nerve {
    pub const WHOLE: Self = Self {
        width: 1.,
        corner: 1.,
        brake: 1.,
    };
}

// what a driver manages at one moment: a share of the planned speed, and metres to the right of the planned line.
#[derive(Clone, Copy)]
pub(crate) struct Hand {
    pub pace: f32,
    pub drift: f32,
}

impl From<f32> for Hand {
    fn from(pace: f32) -> Self {
        Self { pace, drift: 0. }
    }
}

impl Level {
    pub const ALL: [Self; 4] = [Self::Rookie, Self::Club, Self::Pro, Self::Elite];
    // the two upper levels share the plan of the reference driver.
    pub const PLANS: usize = 3;

    pub fn id(self) -> &'static str {
        ["rookie", "club", "pro", "elite"][self as usize]
    }
    pub fn named(id: &str) -> Self {
        let named = Self::ALL.into_iter().find(|level| level.id() == id);
        named.unwrap_or_default()
    }
    pub fn plan(self) -> usize {
        (self as usize).min(Self::PLANS - 1)
    }

    pub fn nerve(self) -> Nerve {
        match self {
            Self::Rookie => Nerve {
                width: 0.7,
                corner: 0.83,
                brake: 0.55,
            },
            Self::Club => Nerve {
                width: 0.85,
                corner: 0.93,
                brake: 0.75,
            },
            Self::Pro | Self::Elite => Nerve::WHOLE,
        }
    }

    // one of the rivals of a grid. number 1 is the quickest, and the last number the slowest.
    pub fn hand(self, rival: usize, rivals: usize, car: &Car) -> Hand {
        let mut pace = among([0.982, 0.963, 0.944], rival, rivals);
        if self == Self::Elite {
            // nobody risks the crowded first bends. after them these drivers use the whole car.
            let since = car.s - car.circuit().start;
            let own = among([1., 0.99, 0.98], rival, rivals);
            pace += (own - pace) * ((since - 300.) / 300.).clamp(0., 1.);
        }
        let slips = match self {
            Self::Rookie => 1.,
            Self::Club => 0.5,
            Self::Pro | Self::Elite => return pace.into(),
        };
        let slip = slips * slip(rival as u32, car.s);
        // a mistake carries the car to the outside of the bend and costs time there.
        let outside = -(car.road().bend * 100.).clamp(-1., 1.);
        Hand {
            pace: pace * (1. - 0.07 * slip),
            drift: 1.4 * slip * outside,
        }
    }
}

// the first, the middle and the last rival have these values, and everybody else stands between them.
fn among(values: [f32; 3], rival: usize, rivals: usize) -> f32 {
    let way = 2. * (rival - 1) as f32 / (rivals - 1).max(1) as f32;
    let from = values[way as usize];
    let to = values[(way as usize + 1).min(2)];
    from + (to - from) * way.fract()
}

// where a driver makes mistakes, from none to a whole one. they come and go gently, at places that depend only on the
// driver and the way since the start. so a race can be repeated, but its second lap is not like the first.
fn slip(driver: u32, s: f32) -> f32 {
    let stretch = s.max(0.) / 170.;
    let mut dice =
        (stretch as u32 + 1).wrapping_mul(0x9e37_79b9) ^ driver.wrapping_mul(0x85eb_ca6b);
    dice = (dice ^ dice >> 15).wrapping_mul(0x2c1b_3c6d);
    dice = (dice ^ dice >> 12).wrapping_mul(0x297a_2d39);
    let luck = (dice >> 8) as f32 / 16_777_216.;
    let t = stretch.fract();
    let arch = 4. * t * (1. - t);
    let swell = arch * arch;
    // two of three stretches go well.
    (3. * luck - 2.).max(0.) * swell
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::course::Circuit;
    use crate::field;
    use crate::models::Model;
    use crate::track::CIRCUITS;
    use crate::vehicle::Controls;
    use std::sync::Mutex;

    // the circuits side by side.
    fn everywhere(work: impl Fn(&'static Circuit, usize) + Sync) {
        std::thread::scope(|threads| {
            for (i, course) in CIRCUITS.iter().enumerate() {
                let work = &work;
                threads.spawn(move || work(course, i));
            }
        });
    }
    // one car for each circuit, so that all cars take part.
    fn car_for(i: usize) -> Model {
        Model::ALL[i % Model::ALL.len()]
    }

    // a level and a place among its rivals, or a person who drives the plan of the reference driver at a share of its pace.
    enum Driver {
        Rival(Level, usize),
        Person(f32),
    }
    use Driver::{Person, Rival};

    // drives until the first car of the list finishes. says when and in which place that was, and what a rival did wrong.
    fn race(cars: &mut [Car], model: Model, drivers: &[Driver]) -> (f32, usize, Option<String>) {
        let (course, spec) = (cars[0].circuit(), model.spec());
        let (mut time, mut fault) = (0., None);
        while cars[0].finish == 0. {
            time += 1. / field::HZ as f32;
            let mut controls = vec![Controls::default(); cars.len()];
            for (i, driver) in drivers.iter().enumerate() {
                let (line, hand) = match *driver {
                    Rival(level, rival) => (level, level.hand(rival, 3, &cars[i])),
                    Person(pace) => (Level::Pro, pace.into()),
                };
                let line = course.plan_of(model, line);
                controls[i] = cars[i].controller(line, spec, hand, cars, i);
            }
            field::advance(cars, &controls, spec, time, field::LAPS, &mut [], |_, _, _| {});
            assert!(time < 900., "{} {}", course.key, model.id());
            for (car, driver) in cars.iter().zip(drivers) {
                let Rival(level, rival) = driver else {
                    continue;
                };
                let off = car.offset.abs() > car.road().half;
                if fault.is_none() && car.finish == 0. && (off || car.hits > 0) {
                    let place = format!("{} {} {:.0}", course.key, model.id(), car.s);
                    fault = Some(format!("{level:?} {rival}: {place} off {off}"));
                }
            }
        }
        let ahead = cars[1..].iter().filter(|car| car.finish > 0.).count();
        (cars[0].finish, 1 + ahead, fault)
    }
    fn alone(course: &'static Circuit, model: Model, driver: Driver) -> f32 {
        let mut car = [field::grid_car(course, model.spec(), 0, 0.)];
        let (time, _, fault) = race(&mut car, model, &[driver]);
        assert_eq!(fault, None);
        time
    }
    // a person at the back of the grid of a race.
    fn against(
        level: Level,
        course: &'static Circuit,
        model: Model,
        pace: f32,
    ) -> (usize, Option<String>) {
        let slot = |row, side| field::grid_car(course, model.spec(), row, side);
        let mut cars = [slot(3, 2.), slot(0, -2.), slot(1, 2.), slot(2, -2.)];
        let rival = |i| Rival(level, i);
        let (_, place, fault) = race(
            &mut cars,
            model,
            &[Person(pace), rival(1), rival(2), rival(3)],
        );
        (place, fault)
    }

    #[test]
    fn a_higher_level_is_faster_everywhere_and_stays_on_the_road() {
        everywhere(|course, i| {
            let model = car_for(i);
            // the first and the last rival of each level.
            let times =
                Level::ALL.map(|level| [1, 3].map(|i| alone(course, model, Rival(level, i))));
            let [rookie, club, pro, elite] = times;
            let place = format!("{} {}: {times:?}", course.key, model.id());
            assert!(times.iter().all(|[first, last]| first < last), "{place}");
            // the best driver of a level is slower than the last one of the next. only the two upper levels overlap.
            assert!(
                rookie[0] > club[1] * 1.01 && club[0] > pro[1] * 1.005,
                "{place}"
            );
            assert!(
                pro[0] > elite[0] * 1.005 && pro[1] > elite[1] * 1.02,
                "{place}"
            );
        });
    }

    #[test]
    fn the_same_person_finishes_farther_back_against_a_higher_level() {
        let places = Mutex::new([0; 4]);
        everywhere(|course, i| {
            for level in Level::ALL {
                let (place, fault) = against(level, course, car_for(i), 0.92);
                assert_eq!(fault, None);
                places.lock().unwrap()[level as usize] += place;
            }
        });
        let [rookie, club, pro, elite] = places.into_inner().unwrap();
        assert!(rookie <= 30 && club >= 42 && pro == 48 && elite == 48);
    }

    // the tables of docs/rivals.md.
    #[test]
    #[ignore = "1,440 races and 1,296 runs alone, run with bun run test:rivals"]
    fn measure_the_racing_cars_on_every_circuit() {
        let people = [0.78, 0.85, 0.91, 0.96, 1.];
        let runs = (CIRCUITS.len() * Model::RACING.len()) as f32;
        let times = Mutex::new([[0.; 3]; 4]);
        let results = Mutex::new([[(0, 0); 5]; 4]);
        let slower = Mutex::new([0.; 5]);
        everywhere(|course, _| {
            for model in Model::RACING {
                let best = alone(course, model, Person(1.));
                for (i, pace) in people.into_iter().enumerate() {
                    slower.lock().unwrap()[i] += alone(course, model, Person(pace)) / best / runs;
                }
                for level in Level::ALL {
                    for i in 0..3 {
                        let time = alone(course, model, Rival(level, i + 1));
                        times.lock().unwrap()[level as usize][i] += time / best / runs;
                    }
                    for (i, pace) in people.into_iter().enumerate() {
                        let (place, fault) = against(level, course, model, pace);
                        if let Some(fault) = &fault {
                            println!("person {pace}, {fault}");
                        }
                        let cell = &mut results.lock().unwrap()[level as usize][i];
                        *cell = (cell.0 + place, cell.1 + fault.is_some() as usize);
                    }
                }
            }
        });
        println!("time of a person: {:.3?}", slower.into_inner().unwrap());
        let results = results.into_inner().unwrap();
        for (level, times) in Level::ALL.iter().zip(times.into_inner().unwrap()) {
            let row =
                results[*level as usize].map(|(places, faults)| (places as f32 / runs, faults));
            println!(
                "{:7} times {times:.3?}, places and races with a fault {row:.1?}",
                level.id()
            );
        }
    }

    #[test]
    fn mistakes_are_rare_and_the_same_in_each_race() {
        for driver in 1..=3 {
            let way = || (0..12_000).map(|s| slip(driver, s as f32));
            assert!(way().all(|size| (0. ..=1.).contains(&size)));
            assert!(way().zip(way().skip(1)).all(|(a, b)| (a - b).abs() < 0.03));
            let clean = way().filter(|&size| size == 0.).count();
            assert!((6_500..9_500).contains(&clean), "{clean}");
        }
        let apart = |s: i32| slip(1, s as f32) != slip(2, s as f32);
        assert!((0..12_000).filter(|&s| apart(s)).count() > 3_000);
    }

    #[test]
    fn a_grid_of_any_size_has_the_same_first_and_last_rival() {
        let paces = [0.982, 0.963, 0.944];
        let field = |rivals| (1..=rivals).map(move |rival| among(paces, rival, rivals));
        // three rivals have these numbers to the last bit.
        assert!(field(3).eq(paces));
        assert!(field(1).eq([0.982]));
        for rivals in 2..20 {
            assert_eq!(field(rivals).next(), Some(0.982));
            assert_eq!(field(rivals).last(), Some(0.944));
            assert!(field(rivals).zip(field(rivals).skip(1)).all(|(a, b)| a > b));
        }
    }

    #[test]
    fn an_unknown_level_is_the_usual_one() {
        assert!(Level::ALL
            .into_iter()
            .all(|level| Level::named(level.id()) == level));
        assert!(["", "nightmare"]
            .into_iter()
            .all(|id| Level::named(id) == Level::Club));
    }
}
