// the first column of the local sheet is shared with the garage. subsequent
// cells hold the original outlines, with the required ink already applied.
const tiles = [
  "HP", "Shell", "Mastercard", "Google", "PETRONAS", "PETRONAS wide type", "AMG", "INEOS",
  "ORACLE", "Mobil 1", "Atlassian", "Barclays", "aramco", "Honda", "McLaren wide", "BWT",
  "MSC", "Revolut", "bp", "TOYOTA type", "VISA", "Cash App", "TWG", "BWTBlue",
  "Alpine white", "CEVA Logistics", "UniCredit", "V-Power", "Atlassian icon", "Gemini", "Red Bull", "Bull",
  "Workday", "Cisco", "Allwyn", "Dell", "Microsoft", "TeamViewer", "Snapdragon", "IWC",
  "CrowdStrike", "Solera", "Signify", "Richard Mille", "Groq", "RB white", "OKX", "Dropbox",
  "Ford", "ROKT", "HUGO", "Komatsu", "Duracell", "Coinbase", "MAADEN", "BOSS",
  "Valvoline", "Kraken", "HAAS", "GR", "ENI", "Visit Qatar", "Nexo", "NinjaOne",
  "Castrol", "Core Scientific", "IFS", "Ruckus wide", "Alpine wide", "DP World", "McLaren orange", "Star",
  "IBM white", "Komatsu white", "Revolut black", "Haas red", "Visa white", "Audi red", "Qatar white", "Eni black",
  "Richard black", "Cadillac white", "Core black", "Jackpot City", "Aston white", "Cadillac type", "TWG black", "IBM",
  "Ambipar", "Peroni", "Keeper", "Betway", "Jim Beam", "ZYN", "CoreWeave", "Mobil",
  "Carlyle", "Hard Rock", "1Password", "Siemens", "Clear", "Hexagon", "Heineken", "VELO",
  "Moser", "Businessolver", "Avature", "ModoCasino", "IndraMind", "BWTEarth", "Castore", "Gasly10",
  "JAAQ", "Trak", "Mission", "Delphi", "Claude", "Wilkinson", "Brillio", "Stephens",
  "Puma", "OMR", "ZCG", "PoweredBy", "Pepperstone", "ServiceNow", "ProForce", "bp wide",
  "Octave", "Hugo white", "Claro", "Fix Network", "Orion180", "Yugo", "GM", "MSC black",
  "Pegasus",
];

const dark = "#111114", white = "#faf9f8";

// the origin is the top left of the 980px team profile. axle centres sit
// at 135 and 790. only the type reverses on the far side of the chassis.
function artwork(c, sheet, team, reverse = false) {
  return (name, x, y, width, height, tilt = 0) => {
    c.save();
    c.translate(x, y);
    c.rotate(tilt * Math.PI / 180);
    const directional = name === "Alpine white" || name === "Puma";
    if (directional || (reverse && name !== "Bull" && name !== "Pegasus")) c.scale(-1, 1);
    const cell = tiles.indexOf(name);
    if (name === "badge") {
      c.drawImage(sheet, 0, team.row * 128, 128, 128, -width / 2, -height / 2, width, height);
    } else {
      if (cell < 0) throw Error("unknown formula mark " + name);
      // tall emblems occupy the first four rows. the wordmarks use half rows.
      const y0 = cell < 32 ? (cell >> 3) * 128 : 512 + ((cell - 32) >> 3) * 64;
      c.drawImage(sheet, 132 + cell % 8 * 240, y0 + 4, 232, cell < 32 ? 120 : 56, -width / 2, -height / 2, width, height);
    }
    c.restore();
  };
}

export function haloColour(team) {
  return { Alpine: "#ff7abd", "Aston Martin": "#00614f", Haas: white, Audi: team.base }[team.name] ?? "#10141d";
}

export function profile(c, sheet, team, reverse) {
  const mark = artwork(c, sheet, team, reverse);
  paint(c, team, reverse, mark);
  // reserve an unlettered strip for the horizontal deck, clear of the side logos.
  c.save();
  c.beginPath();
  c.rect(-16, 194, 1024, 41);
  c.clip();
  c.translate(0, 194);
  c.scale(1, 0.2);
  paint(c, team, reverse, () => {});
  c.restore();
  // the top of the nose and the halo use the space above the side profile.
  c.fillStyle = haloColour(team);
  c.fillRect(620, -18, 191, 50);
  c.fillStyle = team.base;
  c.fillRect(814, -19, 178, 50);
  c.fillRect(585, 34, 407, 42);
  if (team.name === "Alpine") {
    mark("Businessolver", 714, -3, 37, 5, -10);
    c.fillStyle = "#0b3f94";
    c.fill(new Path2D("M585 46 L842 45 Q885 45 885 55 Q885 65 842 65 L585 64 Z"));
    c.fillStyle = "#ff73b7";
    c.fill(new Path2D("M585 47 L842 46 Q882 46 882 55 Q882 64 842 64 L585 63 Z"));
  } else if (team.name === "Red Bull") {
    c.fillStyle = fade(c, 38, 72, "#070e42", "#051c8b", "#070e42");
    c.fillRect(585, 34, 407, 42);
    c.fillStyle = fade(c, -12, 23, "#031588", "#071044", "#070913");
    c.fillRect(814, -19, 178, 50);
    c.fillStyle = dark;
    c.fillRect(814, 20, 178, 11);
    c.fillStyle = "#ffcf05";
    c.fillRect(880, 34, 112, 42);
    c.fill(new Path2D("M900 -19 H992 V19 H908 Q881 12 900 -19 Z"));
    mark("Bull", 870, 4, 86, 36, 4);
  } else if (team.name === "Racing Bulls") {
    c.fillStyle = "#163ec8";
    c.fillRect(885, 34, 107, 42);
    c.fillRect(905, -19, 87, 50);
    mark("Bull", 870, 4, 86, 36, 4);
  }
  c.fillStyle = "#101115";
  c.fillRect(155, 169, 425, 24);
  if (team.name === "Alpine") {
    mark("JAAQ", 350, 177, 14, 5);
    mark("Trak", 372, 177, 23, 4);
    mark("Mission", 398, 177, 21, 4);
    mark("Delphi", 425, 176, 26, 7);
  } else if (team.name === "Red Bull") {
    mark("Clear", 334, 176, 24, 7);
    mark("Siemens", 374, 176, 37, 6);
    mark("Hexagon", 416, 176, 22, 6);
  }
}

function fade(c, from, to, ...colours) {
  const gradient = c.createLinearGradient(0, from, 0, to);
  colours.forEach((colour, i) => gradient.addColorStop(i / (colours.length - 1), colour));
  return gradient;
}

// two threads over, two under. offset each row to form the diagonal twill.
let twill;
function carbon(c) {
  if (!twill) {
    twill = document.createElement("canvas");
    twill.width = twill.height = 4;
    const ink = twill.getContext("2d");
    ink.fillStyle = "#101013";
    ink.fillRect(0, 0, 4, 4);
    ink.fillStyle = "#1b1b20";
    for (let i = 0; i < 4; i++) ink.fillRect(i, i, 2, 1);
    ink.fillRect(0, 3, 1, 1);
  }
  return c.createPattern(twill, "repeat");
}

// the rb22 print breaks into small runs of diamonds on a diagonal grid.
// keep the cutouts fixed across the two sides, the shoulder and the wing tips.
function jacquard(c, mark) {
  c.save();
  c.clip(new Path2D("M0 21 H140 V66 H0 Z M157 18 H595 V82 L200 144 H157 Z M595 80 H843 V112 H595 Z M847 132 H988 V196 H847 Z"));
  let seed = 22;
  const sample = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  c.fillStyle = "#01051b";
  for (const [x, y, count] of [[4, 27, 8], [166, 88, 25], [262, 47, 11], [599, 88, 11], [852, 148, 8]]) {
    for (let i = 0; i < count; i++) {
      c.save();
      c.translate(x + 17 * i, y + 33 * sample() - (x === 166 ? 1.4 * i : 0));
      c.rotate(sample() < 0.7 ? 0.79 : -0.79);
      c.globalAlpha = (x === 599 ? 0.26 : 0.63) + sample() * 0.34;
      const step = 1.1 + sample() * 1.1;
      const length = 5 + Math.floor(sample() * 10);
      c.beginPath();
      for (let row = -2; row <= 2; row++) {
        for (let j = -length; j <= length; j++) {
          if (sample() < 0.12 + 0.15 * Math.abs(row) + 0.37 * Math.abs(j / length)) continue;
          const size = step * (sample() < 0.15 ? 0.45 : 0.88);
          c.rect(j * step, row * step, size, size);
        }
      }
      c.fill();
      c.restore();
    }
  }
  c.globalCompositeOperation = "multiply";
  c.globalAlpha = 0.44;
  for (const [x, y] of [[41, 44], [242, 99], [312, 78], [387, 85], [514, 77], [903, 162]]) {
    mark("Red Bull", x, y, 46, 11, 42);
  }
  c.restore();
}

function paint(c, team, reverse, mark) {
  const fill = (color, path) => {
    c.fillStyle = color;
    c.fill(new Path2D(path));
  };
  const block = (color, x, y, w, h) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const bull = () => {
    c.fillStyle = "#ffda08";
    c.beginPath();
    c.ellipse(397, 30, 63, 41, 0, 0, Math.PI * 2);
    c.fill();
    mark("Bull", 341, 46, 184, 55, -5);
    mark("Ford", 218, 106, 36, 20);
  };
  block(team.base, -16, -20, 1024, 256);
  block(dark, -16, -20, 173, 238);
  switch (team.name) {
    case "Ferrari":
      fill(white, "M267 -5 V49 Q267 56 280 55 L290 55 L315 90 Q325 105 346 103 L497 87 L511 72 L465 4 Z");
      fill("#d00619", "M272 19 V48 Q272 55 284 54 L291 54 L317 89 Q326 103 346 101 L510 84 V82 L346 98 Q328 100 319 87 L292 53 H284 Q275 53 275 48 V19 Z");
      block("#555558", 848, 131, 143, 68);
      mark("Shell", 31, 46, 16, 15);
      mark("V-Power", 71, 48, 61, 12);
      mark("Peroni", 59, 76, 56, 19);
      mark("ZYN", 472, 77, 24, 8);
      mark("ZCG", 425, 35, 23, 8);
      mark("HP", 371, 54, 52, 46);
      mark("IBM", 430, 72, 25, 9);
      mark("UniCredit", 238, 103, 72, 15);
      mark("CEVA Logistics", 394, 137, 75, 22);
      mark("Shell", 486, 126, 44, 41);
      mark("Puma", 528, 112, 16, 12);
      mark("badge", 622, 102, 16, 16);
      mark("Richard Mille", 665, 107, 58, 6);
      mark("OMR", 664, 122, 31, 14);
      mark("UniCredit", 910, 175, 67, 15);
      break;
    case "McLaren":
      block("#ff8000", 0, 19, 150, 52);
      fill(dark, "M190 39 L307 -15 L426 103 L458 105 L476 126 L562 112 L558 168 H310 Z");
      fill("#086a8c", "M330 0 H465 V53 Q427 41 370 49 Z");
      fill("#08235d", "M602 100 L689 105 L701 125 L601 119 Z");
      mark("Dropbox", 60, 58, 81, 16);
      mark("Groq", 61, 95, 50, 13);
      mark("Dell", 216, 101, 39, 19);
      mark("Gemini", 308, 73, 123, 24, -6);
      mark("Allwyn", 400, 35, 63, 15, -3);
      mark("Cisco", 468, 82, 44, 22);
      mark("Mastercard", 339, 139, 33, 20, -13);
      mark("OKX", 408, 126, 69, 18, -10);
      mark("VELO", 504, 111, 61, 12, -4);
      mark("Richard black", 646, 96, 63, 6);
      mark("DP World", 653, 112, 77, 14, 3);
      mark("Workday", 894, 163, 48, 21);
      break;
    case "Mercedes":
      block("#0b0d10", 136, -20, 465, 240);
      fill(fade(c, 93, 137, "#afb4b5", "#6a7174"),
        "M274 136 Q303 122 321 94 H339 Q321 120 289 134 Z M300 131 Q332 117 349 94 H369 Q355 116 318 129 Z " +
        "M329 126 Q360 114 379 94 H410 Q384 116 354 123 Z M370 120 Q403 111 420 94 H458 Q430 112 405 116 Z " +
        "M424 113 Q452 107 468 94 H525 Q491 110 457 112 Z");
      fill("#00decb", "M240 147 L475 107 Q525 89 580 94 L532 97 L501 116 Z");
      fill("#10c8bb", "M597 86 Q699 91 774 109 L641 104 Z");
      block(fade(c, 138, 189, "#3f4145", "#1a1c20"), 848, 131, 143, 68);
      if (reverse) {
        for (let row = 0; row < 3; row++) {
          for (let j = 0; j < 5 - row; j++) {
            mark("Star", 248 + j * 25 + row * 12, 77 - j * 5 + row * 17, 15, 15);
          }
        }
      }
      mark("Snapdragon", 60, 52, 94, 18);
      mark("CrowdStrike", 58, 80, 70, 10);
      mark("Microsoft", 406, 34, 73, 14, -5);
      mark("Solera", 372, 54, 53, 8);
      mark("TeamViewer", 424, 81, 100, 13, 1);
      mark("PETRONAS wide type", 419, 136, 172, 21, -1);
      mark("AMG", 664, 117, 63, 7);
      mark("IWC", 887, 154, 41, 15);
      mark("Microsoft", 925, 174, 61, 13);
      break;
    case "Red Bull":
      block(fade(c, 20, 69, "#061bb3", "#0514a4", "#050e77"), 0, 5, 143, 63);
      block(fade(c, 50, 120, "#020731", "#02159b", "#010b6b", "#020629"), 145, 0, 702, 190);
      block(fade(c, 140, 189, "#112bda", "#304480", "#1d212c"), 847, 130, 150, 70);
      jacquard(c, mark);
      fill("#060814", "M152 137 Q373 100 578 85 L604 110 L843 111 V173 H237 Z");
      fill(fade(c, 103, 172, "#091537", "#04091e", "#18365a", "#030616"),
        "M204 146 Q370 102 578 94 Q563 132 514 155 L310 167 Z");
      fill("#030924", "M210 151 Q429 107 565 108 L542 121 Q354 134 258 166 Z");
      fill(white, "M161 11 H385 Q339 28 174 91 Z");
      fill(carbon(c), "M161 11 H385 Q339 27 174 90 Z");
      bull();
      mark("Mobil 1", 59, 50, 78, 17);
      mark("Heineken", 64, 83, 47, 25);
      mark("Red Bull", 323, 91, 112, 27);
      mark("ROKT", 455, 81, 50, 13);
      mark("ORACLE", 397, 136, 193, 24, -4);
      mark("Carlyle", 665, 105, 59, 8);
      mark("Hard Rock", 619, 116, 21, 12);
      mark("1Password", 662, 116, 48, 8);
      mark("Mobil", 893, 154, 44, 13);
      mark("Pegasus", 883, 174, 24, 18);
      break;
    case "Williams":
      block(white, 0, 14, 154, 144);
      fill("#102893", "M0 0 H140 V73 L0 53 Z");
      fill(dark, "M312 0 H468 V62 H394 Z");
      block("#b36621", 433, 20, 24, 36);
      for (let i = 435; i < 456; i += 3) block("#fea851", i, 20, 1.5, 36);
      fill("#00a9de", "M251 139 Q423 100 562 103 L509 156 Z");
      fill(white, "M245 140 L348 123 Q455 154 523 155 L486 177 H254 Z");
      block(dark, 848, 138, 162, 66);
      fill(dark, "M608 105 L781 111 L786 145 H607 Z");
      mark("Komatsu white", 61, 44, 86, 13);
      mark("Duracell", 400, 39, 58, 9);
      mark("Atlassian icon", 299, 65, 33, 29);
      mark("Atlassian", 300, 92, 126, 17, -2);
      mark("Kraken", 425, 86, 44, 9);
      mark("Claude", 475, 85, 49, 10);
      mark("Wilkinson", 226, 60, 35, 14);
      mark("Brillio", 640, 97, 34, 13);
      mark("Stephens", 649, 115, 55, 13);
      mark("Barclays", 471, 125, 115, 17, 1);
      mark("Komatsu", 343, 146, 103, 16);
      mark("Betway", 890, 159, 47, 12);
      mark("Jackpot City", 898, 175, 63, 10);
      break;
    case "Aston Martin":
      block(fade(c, 55, 108, "#00594b", "#004339", "#141416"), 0, 8, 149, 104);
      block(fade(c, 32, 144, "#005646", "#00745f", "#005443"), 156, 0, 693, 170);
      fill(dark, "M327 5 H451 V48 H397 Q387 48 379 42 Z M229 147 Q409 102 482 106 L503 123 L547 119 L516 167 H230 Z");
      fill("#dcdf39", "M395 197 Q614 128 784 109 L737 124 Z M449 18 H457 V53 H449 Z");
      block(dark, 848, 139, 162, 66);
      mark("Coinbase", 61, 50, 84, 16);
      mark("ServiceNow", 59, 92, 61, 9);
      mark("CoreWeave", 408, 32, 56, 7.5);
      mark("MAADEN", 351, 50, 71, 21);
      mark("PoweredBy", reverse ? 273 : 261, 102, 54, 6);
      mark("Honda", 267, 111, 66, 9.5);
      mark("Valvoline", 344, 101, 66, 9, -2);
      mark("ProForce", 327, 143, 65, 12, -7);
      mark("aramco", 426, 126, 111, 20, -7);
      mark("BOSS", 519, 113, 35, 10);
      mark("Pepperstone", 640, 104, 44, 7);
      mark("Aston white", 639, 116, 48, 11);
      break;
    case "Alpine": {
      const pink = fade(c, 60, 122, "#fc5da7", "#ff8fcb", "#ee4c95");
      block(fade(c, 33, 167, "#238fe4", "#0773be", "#2094e4", "#004c98"), 145, 0, 701, 186);
      fill("#fc78b9", "M7 30 Q7 26 14 27 L119 30 L120 48 Q120 85 78 78 L24 72 Q9 70 8 51 Z");
      block(dark, 848, 131, 143, 68);
      fill("#ff86c4", "M855 142 L982 122 V186 H852 Z");
      fill(carbon(c), "M143 0 H442 Q365 21 271 60 L356 113 Q272 123 260 148 L286 170 H144 Z");
      const sash = new Path2D("M205 80 L266 60 L348 111 L269 122 Z");
      c.save();
      c.clip(sash);
      c.fillStyle = pink;
      c.fill(sash);
      mark("Alpine white", 291, 99, 112, 52, -5);
      c.restore();
      mark("Eni black", 61, 47, 69, 25);
      mark("IndraMind", 61, 91, 38, 15);
      mark("ENI", 365, 47, 90, 30);
      mark("Alpine white", 428, 34, 23, 12);
      mark("Avature", 437, 84, 46, 8);
      mark("Castore", 485, 69, 15, 12);
      mark("ModoCasino", 487, 83, 36, 13);
      mark("BWTEarth", 313, 153, 18, 19);
      mark("BWT", 394, 142, 120, 43, -1);
      mark("MSC", 502, 119, 69, 23);
      mark("Moser", 671, 111, 86, 10);
      break;
    }
    case "Audi":
      block(carbon(c), -16, -20, 422, 256);
      block(carbon(c), 842, 131, 159, 81);
      fill("#fe2414", "M242 122 Q305 96 406 69 V184 H242 Z");
      mark("bp wide", 220, 61, 37, 20);
      mark("Audi red", 367, 50, 49, 16);
      mark("Visit Qatar", 424, 38, 28, 15);
      mark("Castrol", 462, 81, 49, 10);
      mark("Revolut black", 469, 119, 99, 22);
      mark("Nexo", 647, 111, 66, 12);
      mark("Qatar white", 894, 164, 58, 30);
      break;
    case "Haas":
      block("#e0dfdf", 0, 21, 158, 118);
      fill(dark, "M151 96 L549 85 L302 119 L224 154 Z M355 6 H447 V54 H392 Z M146 102 L272 117 L321 172 H148 Z");
      fill("#ef0016", "M225 101 L508 89 L291 115 L275 101 Z M367 14 H448 V51 H394 Z M598 88 L771 96 L665 103 Z");
      mark("GR", 285, 59, 165, 36, -12);
      mark("Ruckus wide", 407, 35, 39, 7);
      mark("HAAS", 412, 129, 201, 40, -9);
      mark("Fix Network", 546, 111, 22, 22);
      mark("Orion180", 644, 111, 55, 14);
      break;
    case "Racing Bulls":
      fill("#0635ad", "M166 87 L220 84 Q301 121 337 119 Q246 128 256 173 L475 153 Q511 146 533 108 L586 85 L597 164 L329 192 H166 Z");
      fill(dark, "M165 7 L393 8 L201 86 L165 81 Z");
      fill("#122cb9", "M611 88 L765 82 L725 114 L700 114 L712 94 Z M841 131 H976 V145 H852 Z");
      fill(dark, "M603 111 H720 L714 158 H603 Z M848 182 L991 188 V204 H848 Z");
      bull();
      mark("RB white", 60, 66, 41, 37);
      mark("Visa white", 60, 39, 26, 9);
      mark("Hugo white", 61, 106, 32, 6);
      mark("Red Bull", 323, 82, 82, 19, -3);
      mark("Cash App", 457, 82, 53, 11);
      mark("VISA", 386, 137, 136, 37, -8);
      mark("HUGO", 664, 104, 46, 11);
      mark("Mobil", 645, 120, 38, 12);
      mark("Cash App", 908, 169, 71, 15);
      break;
    case "Cadillac":
      block("#161619", -16, -20, 618, 256);
      block(white, 0, 12, 149, 57);
      block(dark, 846, 141, 162, 65);
      fill("#37373b", "M183 99 L324 59 L302 89 L513 105 L387 109 L294 166 H238 Z");
      for (let i = 0; i < 4; i++) block("#606064", 195 + i * 29, 95 - i * 9, 30, 6);
      fill(dark, "M610 89 L769 85 L756 102 Z M601 112 L767 115 V158 H601 Z");
      mark("IFS", 61, 51, 61, 26);
      if (reverse) {
        fill(white, "M160 90 L402 2 H605 V178 H190 Z");
        fill("#b8b8bb", "M188 104 L324 77 L318 109 L266 136 Z");
        for (let i = 0; i < 4; i++) block("#97979b", 200 + i * 29, 99 - i * 8, 30, 6);
      }
      mark(reverse ? "badge" : "Cadillac white", 358, 60, 72, reverse ? 75 : 21);
      mark(reverse ? "Core black" : "Core Scientific", 445, 90, 96, 15);
      mark(reverse ? "TWG black" : "TWG", 410, 136, 139, 35, -3);
      mark("Cadillac type", 648, 104, 66, 14);
      mark("Claro", 674, 123, 40, 14);
      break;
  }
}

// rear flap and nose decals lie perpendicular to the side view. each slot is
// 512 by 64 on the sheet and takes the aspect of its panel on the car.
const fittings = {
  Ferrari: [["IBM white", 138, 51, "#0054bc"], "HP", "Shell", ["HP", 204, 56], ["Ambipar", 455, 49]],
  McLaren: [["McLaren wide", 229, 41], "Mastercard", "Google", ["Mastercard", 326, 54], ["McLaren orange", 268, 59]],
  Mercedes: [["CrowdStrike", 439, 46], "PETRONAS", "INEOS", ["PETRONAS", 192, 57], ["Signify", 449, 49]],
  "Red Bull": [["ORACLE", 482, 49], "Ford", "Mobil 1", ["Mobil 1", 390, 27]],
  Williams: [["Barclays", 343, 50, "#0099c7"], "Atlassian icon", "Komatsu", ["Komatsu white", 426, 24], ["Keeper", 481, 43]],
  "Aston Martin": [["Valvoline", 370, 49], "aramco", "Honda", ["aramco", 403, 29]],
  Alpine: [["Alpine wide", 340, 34], "badge", "BWTBlue", ["BWTBlue", 424, 56]],
  Audi: [["Revolut", 271, 47], "bp", "Revolut black", ["Audi red", 307, 39], ["NinjaOne", 433, 46]],
  Haas: [["Haas red", 310, 47, white], "GR", "TOYOTA type", ["Haas red", 393, 31]],
  "Racing Bulls": [["VISA", 252, 45, white], "VISA", "Cash App", ["Visa white", 335, 47]],
  Cadillac: [[], "TWG", "Cadillac white", ["Cadillac white", 305, 32]],
};

export function fittingsFor(c, sheet, team, seat) {
  const [[wing, width, height, backing], tip, nose, front, fence] = fittings[team.name];
  const mark = artwork(c, sheet, team);
  if (backing) {
    c.fillStyle = backing;
    c.fillRect(0, 0, 512, 64);
  }
  if (wing) mark(wing, 256, 32, width, height);
  if (team.name === "Alpine") {
    c.fillStyle = "#ff77b7";
    c.fillRect(0, 256, 512, 64);
    mark(front[0], 256, 288, front[1], front[2]);
  } else mark(front[0], 256, 288, front[1] * 0.6, front[2]);
  if (fence) mark(fence[0], 256, 480, fence[1], fence[2] * 0.55);
  if (team.name === "Racing Bulls") {
    mark("Octave", 155, 470, 281, 13);
    mark("Yugo", 407, 470, 155, 38);
  } else if (team.name === "Cadillac") {
    mark("GM", 80, 500, 76, 18);
    mark("Jim Beam", 341, 480, 326, 60);
  }
  // the nose sponsors read from in front of the car.
  const round = ["HP", "PETRONAS", "Atlassian icon", "bp"];
  if (team.name === "Alpine") {
    mark(tip, 256, 416, 448, 54);
    mark("MSC black", 256, 82, 318, 13);
    mark("Eni black", 256, 111, 374, 16);
  } else {
    mark(tip, 256, 416, 409, round.includes(tip) ? 56 : tip === "Ford" ? 29 : 16);
    mark(nose, 256, 96, 422, { Shell: 60, Google: 60, Honda: 10, "Mobil 1": 15 }[nose] ?? 25);
  }
  if (team.name === "Ferrari") {
    mark("IBM white", 256, 336, 376, 17);
    mark("HP", 256, 363, 304, 31);
  } else if (team.name === "Aston Martin") {
    mark("Aston white", 256, 352, 449, 12);
  } else if (team.name === "Alpine") {
    mark(nose, 256, 352, 425, 15);
  } else mark("badge", 256, 352, 449, 47);
  const number = String(team.numbers[seat]);
  for (const slot of [2, 3]) {
    const fin = slot === 2;
    if (fin && !["Ferrari", "Mercedes", "Red Bull", "Alpine", "Racing Bulls", "Cadillac"].includes(team.name)) continue;
    if (fin && team.name === "Alpine" && number === "10") {
      mark("Gasly10", 256, 160, 346, 61);
      continue;
    }
    const red = ["Red Bull", "Racing Bulls"].includes(team.name);
    const black = !fin && ["McLaren", "Mercedes", "Alpine", "Audi", "Haas", "Racing Bulls"].includes(team.name);
    c.save();
    c.translate(256, 64 * slot + 32);
    c.font = (red || team.name === "Ferrari" ? "italic " : "") + "1000 64px Arial";
    c.scale((number.length === 1 ? 245 : 411) / c.measureText(number).width, 1.12);
    c.textAlign = "center";
    c.lineWidth = 5;
    c.strokeStyle = team.name === "Mercedes" && fin ? "#00e1cf" : white;
    if (red || team.name === "Mercedes" && fin) c.strokeText(number, 0, 23);
    c.fillStyle = red ? "#db071f" : black || team.name === "Mercedes" ? dark : white;
    c.fillText(number, 0, 23);
    c.restore();
  }
}
