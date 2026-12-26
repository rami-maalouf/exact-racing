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
    Mcqueen,
    JacksonStorm,
    CruzRamirez,
    SnotRod,
    Dj,
    ShuTodoroki,
    BobbySwift,
    TowMater,
    DocHudson,
    Sally,
    Sarge,
    Fillmore,
    Guido,
    LarryRv,
    LeakLess52,
    Rpm64,
}

impl Model {
    pub const ALL: [Self; 22] = [
        Self::Vector,
        Self::Formula,
        Self::Gt3,
        Self::Touring,
        Self::M3,
        Self::G63,
        Self::Mcqueen,
        Self::JacksonStorm,
        Self::CruzRamirez,
        Self::SnotRod,
        Self::Dj,
        Self::ShuTodoroki,
        Self::BobbySwift,
        Self::TowMater,
        Self::DocHudson,
        Self::Sally,
        Self::Sarge,
        Self::Fillmore,
        Self::Guido,
        Self::LarryRv,
        Self::LeakLess52,
        Self::Rpm64,
    ];

    // the cars of the tables in the docs. the film cars are guests.
    #[cfg(test)]
    pub const RACING: [Self; 6] = [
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
            Self::Mcqueen => "mcqueen",
            Self::JacksonStorm => "jackson-storm",
            Self::CruzRamirez => "cruz-ramirez",
            Self::SnotRod => "snot-rod",
            Self::Dj => "dj",
            Self::ShuTodoroki => "shu-todoroki",
            Self::BobbySwift => "bobby-swift",
            Self::TowMater => "tow-mater",
            Self::DocHudson => "doc-hudson",
            Self::Sally => "sally",
            Self::Sarge => "sarge",
            Self::Fillmore => "fillmore",
            Self::Guido => "guido",
            Self::LarryRv => "larry-rv",
            Self::LeakLess52 => "leak-less-52",
            Self::Rpm64 => "rpm-64",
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
            "mcqueen" => Self::Mcqueen,
            "jackson-storm" => Self::JacksonStorm,
            "cruz-ramirez" => Self::CruzRamirez,
            "snot-rod" => Self::SnotRod,
            "dj" => Self::Dj,
            "shu-todoroki" => Self::ShuTodoroki,
            "bobby-swift" => Self::BobbySwift,
            "tow-mater" => Self::TowMater,
            "doc-hudson" => Self::DocHudson,
            "sally" => Self::Sally,
            "sarge" => Self::Sarge,
            "fillmore" => Self::Fillmore,
            "guido" => Self::Guido,
            "larry-rv" => Self::LarryRv,
            "leak-less-52" => Self::LeakLess52,
            "rpm-64" => Self::Rpm64,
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
            Self::Mcqueen => Spec::road(road_data::MCQUEEN),
            Self::JacksonStorm => Spec::road(road_data::JACKSON_STORM),
            Self::CruzRamirez => Spec::road(road_data::CRUZ_RAMIREZ),
            Self::SnotRod => Spec::road(road_data::SNOT_ROD),
            Self::Dj => Spec::road(road_data::DJ),
            Self::ShuTodoroki => Spec::road(road_data::SHU_TODOROKI),
            Self::BobbySwift => Spec::road(road_data::BOBBY_SWIFT),
            Self::TowMater => Spec::road(road_data::TOW_MATER),
            Self::DocHudson => Spec::road(road_data::DOC_HUDSON),
            Self::Sally => Spec::road(road_data::SALLY),
            Self::Sarge => Spec::road(road_data::SARGE),
            Self::Fillmore => Spec::road(road_data::FILLMORE),
            Self::Guido => Spec::road(road_data::GUIDO),
            Self::LarryRv => Spec::road(road_data::LARRY_RV),
            Self::LeakLess52 => Spec::road(road_data::LEAK_LESS_52),
            Self::Rpm64 => Spec::road(road_data::RPM_64),
        }
    }
}

#[cfg(test)]
impl From<bool> for Model {
    fn from(open: bool) -> Self {
        Self::choice(open, "")
    }
}
