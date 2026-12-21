// one instance per race, both in the room and in each predicting browser.
// controls are the only part of this interface reachable by a remote driver.
use std::cell::RefCell;

#[path = "../logic/src/advice.rs"]
mod advice;
#[path = "../logic/src/apex.rs"]
mod apex;
#[path = "../logic/src/contact.rs"]
mod contact;
#[path = "../logic/src/course.rs"]
#[allow(dead_code)]
mod course;
#[path = "../logic/src/field.rs"]
mod field;
#[path = "../logic/src/line.rs"]
#[allow(dead_code)]
mod line;
#[path = "../logic/src/track.rs"]
mod track;
#[path = "../logic/src/vehicle.rs"]
#[allow(dead_code)]
mod vehicle;

use vehicle::{Car, Controls, Spec};

const DRIVERS: usize = 4;
const WIDTH: usize = 35;
const SIZE: usize = 2 + DRIVERS * WIDTH;
const SPLITS: usize = (field::LAPS * field::SECTORS) as usize;

struct Grid {
    formula: bool,
    count: usize,
    tick: i32,
    cars: [Car; DRIVERS],
    input: [Controls; DRIVERS],
    sequence: [u32; DRIVERS],
    split: [usize; DRIVERS],
    stamps: [[f32; SPLITS]; DRIVERS],
    wire: [f32; SIZE],
    guide: [f32; 48 * 4],
}

impl Grid {
    fn new(venue: usize, formula: bool, count: usize) -> Self {
        let track = track::CIRCUITS[venue];
        Self {
            formula,
            count,
            tick: -3 * field::HZ as i32,
            cars: std::array::from_fn(|i| {
                field::grid_car(track, i, if i % 2 == 0 { -2. } else { 2. })
            }),
            input: [Controls::default(); DRIVERS],
            sequence: [0; DRIVERS],
            split: [0; DRIVERS],
            stamps: [[0.; SPLITS]; DRIVERS],
            wire: [0.; SIZE],
            guide: [0.; 48 * 4],
        }
    }

    fn advance(&mut self) {
        self.tick += 1;
        if self.tick <= 0 {
            return;
        }
        let spec = if self.formula {
            Spec::FORMULA
        } else {
            Spec::GT
        };
        field::advance(
            &mut self.cars[..self.count],
            &self.input,
            spec,
            self.tick as f32 / field::HZ as f32,
            &mut self.split,
            |driver, sector, time| self.stamps[driver][sector] = time,
        );
    }

    // explicit floats avoid layout, padding and allocator dependencies.
    // include tyre transfer and shift state so prediction resumes exactly.
    fn publish(&mut self) {
        self.wire[0] = self.tick as f32;
        self.wire[1] = self.count as f32;
        for i in 0..self.count {
            let c = self.cars[i];
            let input = self.input[i];
            let base = 2 + i * WIDTH;
            self.wire[base..base + 29].copy_from_slice(&[
                c.s,
                c.offset,
                c.speed,
                c.lateral,
                c.yaw,
                c.relative,
                c.steer,
                c.wheel,
                c.throttle,
                c.brake,
                c.gear as f32,
                c.rpm,
                if c.finish == f32::MAX { -1. } else { c.finish },
                c.hits as f32,
                c.impact,
                c.slip,
                c.ax,
                c.ay,
                c.kerb,
                c.gravel,
                c.rear_slip,
                c.shifting,
                c.drive_request,
                c.transfer,
                c.heading(),
                input.steer,
                input.pedal,
                input.reverse as u8 as f32,
                self.sequence[i] as f32,
            ]);
            self.wire[base + 29..base + WIDTH].copy_from_slice(&self.stamps[i]);
        }
    }

    fn restore(&mut self) {
        self.tick = self.wire[0] as i32;
        for i in 0..self.count {
            let a = 2 + i * WIDTH;
            let row = &self.wire[a..a + WIDTH];
            self.cars[i] = Car {
                venue: self.cars[i].venue,
                s: row[0],
                offset: row[1],
                speed: row[2],
                lateral: row[3],
                yaw: row[4],
                relative: row[5],
                steer: row[6],
                wheel: row[7],
                throttle: row[8],
                brake: row[9],
                gear: row[10] as u8,
                rpm: row[11],
                finish: if row[12] < 0. { f32::MAX } else { row[12] },
                hits: row[13] as u32,
                impact: row[14],
                slip: row[15],
                ax: row[16],
                ay: row[17],
                kerb: row[18],
                gravel: row[19],
                rear_slip: row[20],
                shifting: row[21],
                drive_request: row[22],
                transfer: row[23],
            };
            self.input[i] = Controls {
                steer: row[25],
                pedal: row[26],
                reverse: row[27] == 1.,
            };
            self.sequence[i] = row[28] as u32;
            self.stamps[i].copy_from_slice(&row[29..]);
            self.split[i] = self.stamps[i].iter().take_while(|v| **v > 0.).count();
        }
    }
}

thread_local! {
    static RACE: RefCell<Grid> = RefCell::new(Grid::new(0, false, 2));
}

#[no_mangle]
pub extern "C" fn grid(venue: usize, formula: bool, count: usize) -> *const f32 {
    RACE.with_borrow_mut(|race| {
        *race = Grid::new(venue, formula, count);
        race.wire.as_ptr()
    })
}

#[no_mangle]
pub extern "C" fn control(i: usize, sequence: u32, wheel: f32, pedal: f32, reverse: bool) {
    RACE.with_borrow_mut(|race| {
        race.sequence[i] = sequence;
        race.input[i] = Controls {
            steer: field::steering(wheel),
            pedal,
            reverse,
        };
    })
}

#[no_mangle]
pub extern "C" fn retire(i: usize) {
    RACE.with_borrow_mut(|race| {
        if race.cars[i].finish == 0. {
            race.cars[i].finish = f32::MAX;
            race.cars[i].speed = 0.;
        }
    })
}

#[no_mangle]
pub extern "C" fn step(ticks: u32) {
    RACE.with_borrow_mut(|race| {
        for _ in 0..ticks {
            race.advance();
        }
        race.publish();
    })
}

#[no_mangle]
pub extern "C" fn restore() {
    RACE.with_borrow_mut(Grid::restore);
}

#[no_mangle]
pub extern "C" fn guide(driver: usize) -> *const f32 {
    RACE.with_borrow_mut(|race| {
        for (i, p) in advice::forecast(race.cars[driver], race.formula).enumerate() {
            race.guide[i * 4..i * 4 + 4].copy_from_slice(&[
                p.s.round(),
                p.offset,
                p.limit,
                p.pressure,
            ]);
        }
        race.guide.as_ptr()
    })
}
