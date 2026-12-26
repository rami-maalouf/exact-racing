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

// what each letter counts in a text of bytes.
const LETTERS: [u8; 256] = {
    let (mut values, mut i) = ([0; 256], 0);
    while i < 64 {
        values[b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"[i] as usize] = i as u8;
        i += 1;
    }
    values
};

// text carries three bytes in four letters. a road comes to the world of the page like this, in some parts. each of them
// ends with whole bytes, and only the last one may be filled up with signs that count nothing.
pub fn unpack<'a>(parts: impl IntoIterator<Item = &'a String>) -> Vec<u8> {
    let mut bytes = vec![];
    for part in parts {
        let text = part.trim_end_matches('=').as_bytes();
        let start = bytes.len();
        bytes.resize(start + text.len() * 3 / 4, 0);
        for (three, four) in bytes[start..].chunks_mut(3).zip(text.chunks(4)) {
            let mut bits = 0;
            for &letter in four {
                bits = bits << 6 | u32::from(LETTERS[letter as usize]);
            }
            bits <<= 6 * (4 - four.len());
            for (i, byte) in three.iter_mut().enumerate() {
                *byte = (bits >> (16 - 8 * i)) as u8;
            }
        }
    }
    bytes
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
            assert_eq!(unpack([&text.to_string()]), bytes);
        }
        let parts = ["Zm9v", "", "YmFy", "Zg=="].map(String::from);
        assert_eq!(unpack(&parts), b"foobarf");
    }
}
