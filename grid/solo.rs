use super::{Aids, Controls, Level, Model, Options, Race, field, track};
use std::cell::RefCell;

#[derive(Default)]
struct Solo {
    options: Options,
    race: Race,
    frame: String,
}

thread_local! {
    static SOLO: RefCell<Solo> = RefCell::new(Solo::default());
}

#[no_mangle]
pub extern "C" fn solo_grid(
    venue: usize,
    index: usize,
    cars: usize,
    place: usize,
    rivals: usize,
    trial: bool,
    playing: bool,
    laps: u32,
) {
    let model = Model::ALL[index];
    let options = Options {
        circuit: track::numbered(venue as u8).key.clone(),
        formula: model == Model::Formula,
        vehicle: model.id().to_owned(),
        laps: laps.to_string(),
        grid: format!("{cars},{place}"),
        rivals: Level::ALL[rivals].id().to_owned(),
        trial,
        playing,
        ..Options::default()
    };
    SOLO.with_borrow_mut(|s| {
        s.race = Race::grid(&options);
        s.options = options;
    });
}

#[allow(clippy::too_many_arguments, reason = "the browser calls this with plain numbers")]
#[no_mangle]
pub extern "C" fn solo_step(
    ticks: u32,
    steer: f32,
    pedal: f32,
    reverse: bool,
    automatic: bool,
    paused: bool,
    recovery: bool,
    rewind: bool,
    aids: u32,
    manual: bool,
    lever: i32,
) -> usize {
    SOLO.with_borrow_mut(|s| {
        let options = &mut s.options;
        options.reverse = reverse;
        options.automatic = automatic;
        options.paused = paused;
        options.recovery = recovery;
        options.rewind = rewind;
        let input = Controls {
            steer: field::steering(steer),
            pedal,
            reverse: reverse && !automatic,
            aids: Aids::level(aids),
            manual,
            ..Controls::default()
        };
        s.race.lever(lever);
        for _ in 0..ticks {
            s.race.advance(options, input);
        }
        s.frame = s.race.publish(options);
        s.frame.len()
    })
}

#[no_mangle]
pub extern "C" fn solo_frame() -> *const u8 {
    SOLO.with_borrow(|s| s.frame.as_ptr())
}
