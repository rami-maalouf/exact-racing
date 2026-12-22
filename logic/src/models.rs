use crate::road_data;
use crate::vehicle::Spec;

// keep the original wire values for old time trials and grids.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(usize)]
pub(crate) enum Model {
    Vector,
    Formula,
    Gt3,
    Touring,
    M3,
    G63,
    Pepper,
    Marlow,
    Biscuit,
    Nightjar,
}

impl Model {
    pub const ALL: [Self; 10] = [
        Self::Vector,
        Self::Formula,
        Self::Gt3,
        Self::Touring,
        Self::M3,
        Self::G63,
        Self::Pepper,
        Self::Marlow,
        Self::Biscuit,
        Self::Nightjar,
    ];

    pub fn id(self) -> &'static str {
        match self {
            Self::Vector => "vector",
            Self::Formula => "formula",
            Self::Gt3 => "gt3",
            Self::Touring => "touring",
            Self::M3 => "m3",
            Self::G63 => "g63",
            Self::Pepper => "pepper",
            Self::Marlow => "marlow",
            Self::Biscuit => "biscuit",
            Self::Nightjar => "nightjar",
        }
    }

    pub fn choice(formula: bool, model: &str) -> Self {
        if formula {
            return Self::Formula;
        }
        match model {
            "gt3" => Self::Gt3,
            "touring" => Self::Touring,
            "m3" => Self::M3,
            "g63" => Self::G63,
            "pepper" => Self::Pepper,
            "marlow" => Self::Marlow,
            "biscuit" => Self::Biscuit,
            "nightjar" => Self::Nightjar,
            _ => Self::Vector,
        }
    }

    pub fn spec(self) -> Spec {
        match self {
            Self::Vector => Spec::GT,
            Self::Formula => Spec::FORMULA,
            Self::Gt3 => Spec::road(road_data::GT3),
            Self::Touring => Spec::road(road_data::TOURING),
            Self::M3 => Spec::road(road_data::M3),
            Self::G63 => Spec::road(road_data::G63),
            Self::Pepper => Spec::road(road_data::PEPPER),
            Self::Marlow => Spec::road(road_data::MARLOW),
            Self::Biscuit => Spec::road(road_data::BISCUIT),
            Self::Nightjar => Spec::road(road_data::NIGHTJAR),
        }
    }
}

#[cfg(test)]
impl From<bool> for Model {
    fn from(open: bool) -> Self {
        Self::choice(open, "")
    }
}
