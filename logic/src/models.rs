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
}

impl Model {
    pub const ALL: [Self; 6] = [
        Self::Vector,
        Self::Formula,
        Self::Gt3,
        Self::Touring,
        Self::M3,
        Self::G63,
    ];

    pub fn id(self) -> &'static str {
        match self {
            Self::Vector => "vector",
            Self::Formula => "formula",
            Self::Gt3 => "gt3",
            Self::Touring => "touring",
            Self::M3 => "m3",
            Self::G63 => "g63",
        }
    }

    pub fn choice(formula: bool, model: &str) -> Self {
        if formula {
            return Self::Formula;
        }
        match model {
            "formula" => Self::Formula,
            "gt3" => Self::Gt3,
            "touring" => Self::Touring,
            "m3" => Self::M3,
            "g63" => Self::G63,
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
        }
    }
}

#[cfg(test)]
impl From<bool> for Model {
    fn from(open: bool) -> Self {
        Self::choice(open, "")
    }
}
