use crate::course::Circuit;
use std::sync::OnceLock;

// a car knows its circuit by a number. the coast is number 0 and is always here. every other road arrives as a file while
// the game runs, so a player loads only the road that they drive. bun tools/track.mjs writes the files.
static ROADS: [OnceLock<Circuit>; 64] = [const { OnceLock::new() }; 64];

pub fn coast() -> &'static Circuit {
    ROADS[0].get_or_init(|| Circuit::read(0, include_bytes!("../roads/aurelia.road")))
}

pub fn numbered(id: u8) -> &'static Circuit {
    ROADS[id as usize].get().unwrap_or_else(coast)
}

pub fn named(key: &str) -> Option<&'static Circuit> {
    ROADS
        .iter()
        .map_while(OnceLock::get)
        .find(|road| road.key == key)
}

// takes the file of a road. the first file of a circuit stays, because cars may already drive on it.
pub fn lay(file: &[u8]) -> &'static Circuit {
    coast();
    let key = Circuit::name(file);
    ROADS
        .iter()
        .zip(0..)
        .map(|(place, id)| place.get_or_init(|| Circuit::read(id, file)))
        .find(|road| road.key == key)
        .expect("a place for every circuit")
}

// text carries three bytes in four letters. a road comes to the world of the page like this.
pub fn unpack(text: &str) -> Vec<u8> {
    let value = |letter: u8| match letter {
        b'A'..=b'Z' => letter - b'A',
        b'a'..=b'z' => letter - b'a' + 26,
        b'0'..=b'9' => letter - b'0' + 52,
        b'+' => 62,
        _ => 63,
    };
    let text = text.trim_end_matches('=').as_bytes();
    let bytes = text.chunks(4).flat_map(|four| {
        let bits = (0..4).fold(0, |bits, i| {
            bits << 6 | u32::from(four.get(i).map_or(0, |&letter| value(letter)))
        });
        bits.to_be_bytes().into_iter().skip(1).take(four.len() - 1)
    });
    bytes.collect()
}

#[cfg(test)]
macro_rules! roads {
    ($($title:ident $file:literal)*) => {
        $(pub static $title: std::sync::LazyLock<&'static Circuit> =
            std::sync::LazyLock::new(|| lay(include_bytes!(concat!("../roads/", $file, ".road"))));)*
        pub static CIRCUITS: std::sync::LazyLock<Vec<&'static Circuit>> =
            std::sync::LazyLock::new(|| vec![$(&$title),*]);
    };
}
#[cfg(test)]
roads! {
    AURELIA "aurelia" SPA "spa" SPIELBERG "spielberg" VEGAS "vegas" MONACO "monaco" SILVERSTONE "silverstone"
    SUZUKA "suzuka" INTERLAGOS "interlagos" AUSTIN "austin" MONTREAL "montreal" MONZA "monza"
    MIAMI "miami"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_road_arrives_once_and_a_circuit_without_one_is_not_there() {
        let file = include_bytes!("../roads/spielberg.road");
        let road = lay(file);
        assert!(std::ptr::eq(road, lay(file)) && std::ptr::eq(road, numbered(road.id)));
        assert!(std::ptr::eq(road, named("spielberg").unwrap()));
        assert_eq!((road.length(), road.start), (4326., 119.7));
        assert!(
            road.paths
                .as_ref()
                .is_some_and(|lines| lines.iter().all(|line| line.len() == road.rows.len()))
        );
        assert!(named("nowhere").is_none());
        assert_eq!((coast().id, coast().key.as_str()), (0, "aurelia"));
        assert!(coast().paths.is_none());
    }

    #[test]
    fn text_carries_every_byte() {
        for (text, bytes) in [
            ("", &b""[..]),
            ("Zg==", b"f"),
            ("Zm8=", b"fo"),
            ("Zm9v", b"foo"),
            ("Zm9vYmE=", b"fooba"),
            ("AP/+gA==", &[0, 255, 254, 128]),
        ] {
            assert_eq!(unpack(text), bytes);
        }
    }
}
