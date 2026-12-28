// one instance per race, both in the room and in each predicting browser.
// controls are the only part of this interface reachable by a remote driver.
use std::cell::RefCell;

// reuse the entire game, including the solo opponents and telemetry, on
// browsers where webgl can draw the track but webgpu cannot host a world.
include!("../logic/src/lib.rs");
mod solo;

const DRIVERS: usize = GRID;
// the chassis comes last, so every earlier position stays where the room
// and older recordings of this layout expect it.
const CHASSIS: usize = 29 + SPLITS;
const WIDTH: usize = CHASSIS + chassis::Chassis::WORDS;
const SIZE: usize = 2 + DRIVERS * WIDTH;
const SPLITS: usize = (field::LAPS * field::SECTORS) as usize;

struct Grid {
    model: Model,
    count: usize,
    tick: i32,
    cars: [Car; DRIVERS],
    opponents: [Option<Level>; DRIVERS],
    input: [Controls; DRIVERS],
    sequence: [u32; DRIVERS],
    split: [usize; DRIVERS],
    stamps: [[f32; SPLITS]; DRIVERS],
    wire: [f32; SIZE],
    guide: [f32; 48 * 4],
}

impl Grid {
    fn new(venue: usize, model: Model, count: usize) -> Self {
        let track = track::numbered(venue as u8);
        Self {
            model,
            count,
            tick: -3 * field::HZ as i32,
            cars: std::array::from_fn(|i| {
                field::grid_car(track, model.spec(), i, if i % 2 == 0 { -2. } else { 2. })
            }),
            input: [Controls::default(); DRIVERS],
            opponents: [None; DRIVERS],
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
        let spec = self.model.spec();
        let cars = &self.cars[..self.count];
        for (i, car) in cars.iter().enumerate() {
            let Some(level) = self.opponents[i] else {
                continue;
            };
            let same = |other: &&Option<Level>| **other == Some(level);
            let rank = self.opponents[..i].iter().filter(same).count() + 1;
            let total = self.opponents.iter().filter(same).count();
            let line = car.circuit().plan_of(self.model, level);
            self.input[i] = car.controller(line, spec, level.hand(rank, total, car), cars, i);
        }
        // keep the raw pedals for the next tick and for client prediction.
        let mut controls = self.input;
        for (i, car) in self.cars[..self.count].iter_mut().enumerate() {
            if self.opponents[i].is_none() {
                controls[i] = car.player_controls(self.input[i]);
            }
        }
        field::advance(
            &mut self.cars[..self.count],
            &controls,
            spec,
            self.tick as f32 / field::HZ as f32,
            field::LAPS,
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
                // keep the existing slot: zero is brake only, one arms
                // reverse, and each additional tick counts toward engagement.
                if input.reverse { 1. + c.reverse_ticks as f32 } else { 0. },
                self.sequence[i] as f32,
            ]);
            self.wire[base + 29..base + CHASSIS].copy_from_slice(&self.stamps[i]);
            let mut chassis = c.chassis;
            for (word, value) in self.wire[base + CHASSIS..].iter_mut().zip(chassis.words()) {
                *word = *value;
            }
        }
    }

    fn restore(&mut self) {
        self.tick = self.wire[0] as i32;
        for i in 0..self.count {
            let a = 2 + i * WIDTH;
            let row = &self.wire[a..a + WIDTH];
            let mut chassis = chassis::Chassis::default();
            for (value, word) in chassis.words().into_iter().zip(&row[CHASSIS..]) {
                *value = *word;
            }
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
                reverse_ticks: (row[27] - 1.).max(0.) as u32,
                shifting: row[21],
                drive_request: row[22],
                transfer: row[23],
                chassis,
            };
            self.input[i] = Controls {
                steer: row[25],
                pedal: row[26],
                reverse: row[27] >= 1.,
                ..Controls::default()
            };
            self.sequence[i] = row[28] as u32;
            self.stamps[i].copy_from_slice(&row[29..CHASSIS]);
            self.split[i] = self.stamps[i].iter().take_while(|v| **v > 0.).count();
        }
    }
}

thread_local! {
    static RACE: RefCell<Grid> = RefCell::new(Grid::new(0, Model::Vector, 2));
    static FILE: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

// a road arrives as a file. who brings it writes it into this place, and lay() tells the number of its circuit.
#[no_mangle]
pub extern "C" fn road(bytes: usize) -> *mut u8 {
    FILE.with_borrow_mut(|file| {
        *file = vec![0; bytes];
        file.as_mut_ptr()
    })
}

#[no_mangle]
pub extern "C" fn lay() -> usize {
    FILE.with_borrow_mut(|file| track::lay(&std::mem::take(file)).id as usize)
}

#[no_mangle]
pub extern "C" fn grid(venue: usize, model: usize, count: usize) -> *const f32 {
    RACE.with_borrow_mut(|race| {
        *race = Grid::new(venue, Model::ALL[model], count);
        race.wire.as_ptr()
    })
}

#[no_mangle]
pub extern "C" fn start_position(slot: usize, row: usize) {
    RACE.with_borrow_mut(|race| {
        let track = race.cars[slot].circuit();
        let side = if row % 2 == 0 { -2. } else { 2. };
        race.cars[slot] = field::grid_car(track, race.model.spec(), row, side);
    });
}

#[no_mangle]
pub extern "C" fn opponent(slot: usize, difficulty: usize) {
    RACE.with_borrow_mut(|race| race.opponents[slot] = Some(Level::ALL[difficulty]));
}

#[no_mangle]
pub extern "C" fn control(i: usize, sequence: u32, wheel: f32, pedal: f32, reverse: bool) {
    RACE.with_borrow_mut(|race| {
        race.sequence[i] = sequence;
        race.input[i] = Controls {
            steer: field::steering(wheel),
            pedal,
            reverse,
            ..Controls::default()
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
        for (i, p) in advice::forecast(race.cars[driver], race.model, field::LAPS).enumerate() {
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
