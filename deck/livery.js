// the first column of the local sheet is shared with the garage. subsequent
// cells hold the original outlines, with the required ink already applied.
const tiles = [
  "HP", "Shell", "Mastercard", "Google", "PETRONAS", "PETRONAS wide type", "AMG", "INEOS",
  "ORACLE", "Mobil 1", "Atlassian", "Barclays", "aramco", "Honda", "McLaren wide", "BWT",
  "MSC", "Revolut", "bp", "TOYOTA type", "VISA", "Cash App", "TWG", "Telcel",
  "Cadillac type", "CEVA Logistics", "UniCredit", "V-Power", "IBM", "Gemini", "OKX", "Dropbox",
  "Workday", "Cisco", "Allwyn", "Dell", "Microsoft", "TeamViewer", "Snapdragon", "IWC",
  "CrowdStrike", "Solera", "Signify", "Richard Mille", "Groq", "RB white", "Red Bull", "Bull",
  "Ford", "ROKT", "HUGO", "Komatsu", "Duracell", "Coinbase", "MAADEN", "BOSS",
  "Valvoline", "Kraken", "HAAS", "GR", "ENI", "Visit Qatar", "Nexo", "NinjaOne",
  "Castrol", "Core Scientific", "IFS", "Ruckus wide", "Alpine wide", "DP World", "McLaren orange", "Star",
  "IBM white", "Komatsu white", "Revolut black", "Haas red", "Visa white", "Audi red", "Qatar white", "Eni black",
  "Richard black", "Cadillac white", "Core black", "Jackpot City", "Aston white", "Alpine white", "TWG black", "Atlassian icon",
  "Ambipar", "Peroni", "Keeper", "Betway", "Jim Beam", "ZYN",
];

const dark = "#111114", white = "#faf9f8";

// the origin is the top left of the 980px team profile. axle centres sit
// at 135 and 790. only the type reverses on the far side of the chassis.
function artwork(c, sheet, team, reverse = false) {
  return (name, x, y, width, height, tilt = 0) => {
    c.save();
    c.translate(x, y);
    c.rotate(tilt * Math.PI / 180);
    if (reverse && name !== "Bull") c.scale(-1, 1);
    const cell = tiles.indexOf(name);
    if (name === "badge") {
      c.drawImage(sheet, 0, team.row * 128, 128, 128, -width / 2, -height / 2, width, height);
    } else {
      if (cell < 0) throw Error("unknown formula mark " + name);
      // the final row splits in two for short wordmarks.
      const y0 = cell < 80 ? (cell >> 3) * 128 : 1280 + ((cell - 80) >> 3) * 64;
      c.drawImage(sheet, 132 + cell % 8 * 240, y0 + 4, 232, cell < 80 ? 120 : 56, -width / 2, -height / 2, width, height);
    }
    c.restore();
  };
}

export function profile(c, sheet, team, reverse) {
  paint(c, team, reverse, artwork(c, sheet, team, reverse));
  // reserve an unlettered strip for the horizontal deck, clear of the side logos.
  c.save();
  c.beginPath();
  c.rect(-16, 194, 1024, 41);
  c.clip();
  c.translate(0, 194);
  c.scale(1, 0.2);
  paint(c, team, reverse, () => {});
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
      mark("HP", 371, 54, 52, 46);
      mark("IBM", 430, 72, 25, 9);
      mark("UniCredit", 238, 103, 72, 15);
      mark("CEVA Logistics", 394, 137, 75, 22);
      mark("Shell", 486, 126, 44, 41);
      mark("badge", 622, 99, 14, 14);
      mark("Richard Mille", 665, 100, 58, 6);
      mark("UniCredit", 910, 175, 67, 15);
      break;
    case "McLaren":
      block("#ff8000", 0, 19, 150, 52);
      fill(dark, "M190 39 L307 -15 L426 103 L458 105 L476 126 L562 112 L558 168 H310 Z");
      fill("#086a8c", "M330 0 H465 V53 Q427 41 370 49 Z");
      fill("#08235d", "M593 99 L689 105 L701 125 L601 117 Z");
      mark("Dropbox", 60, 58, 81, 16);
      mark("Groq", 61, 95, 50, 13);
      mark("Dell", 216, 101, 39, 19);
      mark("Gemini", 308, 73, 123, 24, -6);
      mark("Allwyn", 400, 35, 63, 15, -3);
      mark("Cisco", 468, 82, 44, 22);
      mark("Mastercard", 339, 139, 33, 20, -13);
      mark("OKX", 408, 126, 69, 18, -10);
      mark("Richard black", 646, 95, 63, 6);
      mark("DP World", 649, 109, 71, 16, 3);
      mark("Workday", 894, 163, 48, 21);
      break;
    case "Mercedes":
      block("#0b0d10", 136, -20, 465, 240);
      fill("#aeb4b6", "M270 137 L387 92 H515 L460 119 Z");
      for (let i = 0; i < 5; i++) {
        c.save();
        c.translate(280 + 31 * i, 0);
        fill("#969da0", "M0 134 Q31 118 42 93 H59 Q49 114 19 130 Z");
        c.restore();
      }
      fill("#00e1cf", "M240 147 L475 107 Q525 89 580 94 L532 97 L501 116 Z");
      fill("#10c8bb", "M597 86 Q699 91 774 109 L641 104 Z");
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
      mark("PETRONAS wide type", 419, 134, 172, 21, -1);
      mark("AMG", 664, 117, 63, 7);
      mark("IWC", 887, 154, 41, 15);
      mark("Microsoft", 925, 174, 61, 13);
      break;
    case "Red Bull":
      block("#1739bb", 0, 5, 143, 63);
      fill("#0e1743", "M152 127 Q367 102 578 80 L548 173 H237 Z");
      fill("#243e78", "M202 142 Q405 93 563 102 Q375 107 213 155 Z");
      fill(dark, "M161 11 H381 L263 60 L177 92 Z");
      bull();
      mark("Mobil 1", 59, 50, 78, 17);
      mark("Red Bull", 335, 94, 112, 27);
      mark("ROKT", 455, 81, 50, 13);
      mark("ORACLE", 397, 136, 193, 24, -4);
      mark("Mobil 1", 893, 154, 51, 12);
      break;
    case "Williams":
      block(white, 0, 14, 154, 144);
      fill("#102893", "M0 0 H140 V73 L0 53 Z");
      fill(dark, "M312 0 H468 V62 H394 Z");
      fill("#00a9de", "M251 139 Q423 100 562 103 L509 156 Z");
      fill(white, "M245 140 L348 123 Q455 154 523 155 L486 177 H254 Z");
      block(dark, 848, 138, 162, 66);
      mark("Komatsu white", 61, 44, 86, 13);
      mark("Duracell", 400, 39, 58, 9);
      mark("Atlassian icon", 299, 65, 33, 29);
      mark("Atlassian", 300, 92, 126, 17, -2);
      mark("Kraken", 425, 86, 44, 9);
      mark("Barclays", 471, 125, 115, 17, 1);
      mark("Komatsu", 343, 146, 103, 16);
      mark("Betway", 890, 159, 47, 12);
      mark("Jackpot City", 898, 175, 63, 10);
      break;
    case "Aston Martin":
      block("#005448", 0, 8, 149, 82);
      fill(dark, "M330 7 H449 V48 H392 Z M237 143 L557 97 L541 162 L231 173 Z");
      fill("#b7d62b", "M392 200 L737 117 L789 115 L681 140 Z");
      block(dark, 848, 139, 162, 66);
      mark("Coinbase", 61, 50, 84, 16);
      mark("MAADEN", 351, 50, 71, 21);
      mark("Honda", 267, 103, 66, 15);
      mark("Valvoline", 346, 95, 63, 9);
      mark("aramco", 426, 126, 111, 20, -7);
      mark("BOSS", 519, 113, 35, 10);
      mark("Aston white", 640, 111, 49, 13);
      break;
    case "Alpine":
      block("#fd70bd", 0, 7, 138, 70);
      block("#fa70bf", 849, 117, 148, 88);
      fill(dark, "M175 0 H432 L270 60 L359 117 L251 143 L180 78 Z");
      fill("#ff70bd", "M205 80 L266 60 L347 112 L273 122 Z");
      mark("Eni black", 61, 47, 69, 25);
      mark("Alpine white", 281, 90, 76, 43, 34);
      mark("ENI", 365, 47, 90, 30);
      mark("Alpine white", 436, 34, 24, 13);
      mark("BWT", 394, 139, 119, 40, -1);
      mark("MSC", 502, 118, 69, 20);
      break;
    case "Audi":
      block(dark, -16, -20, 422, 256);
      block(dark, 842, 131, 159, 81);
      fill("#fe2414", "M242 122 Q305 96 406 69 V184 H242 Z");
      mark("bp", 220, 61, 35, 19);
      mark("Audi red", 367, 50, 49, 16);
      mark("Visit Qatar", 424, 38, 28, 15);
      mark("Castrol", 462, 81, 49, 10);
      mark("Revolut black", 469, 119, 99, 22);
      mark("Nexo", 639, 107, 66, 12);
      mark("Qatar white", 894, 164, 58, 30);
      break;
    case "Haas":
      block("#e0dfdf", 0, 21, 158, 118);
      fill(dark, "M151 96 L549 85 L302 119 L224 154 Z M355 6 H447 V54 H392 Z");
      fill("#ef0016", "M225 101 L508 89 L291 115 L275 101 Z M367 14 H448 V51 H394 Z M598 88 L771 96 L665 103 Z");
      mark("GR", 285, 59, 165, 36, -12);
      mark("Ruckus wide", 407, 35, 39, 7);
      mark("HAAS", 412, 129, 201, 40, -9);
      break;
    case "Racing Bulls":
      fill("#0635ad", "M166 87 L220 84 Q301 121 337 119 Q246 128 256 173 L475 153 Q511 146 533 108 L586 85 L597 164 L329 192 H166 Z");
      fill(dark, "M165 7 L393 8 L201 86 L165 81 Z");
      fill("#122cb9", "M611 88 L765 82 L725 114 L700 114 L712 94 Z M841 131 H976 V145 H852 Z");
      bull();
      mark("RB white", 60, 66, 41, 37);
      mark("Visa white", 60, 39, 26, 9);
      mark("Red Bull", 323, 82, 82, 19, -3);
      mark("Cash App", 457, 82, 53, 11);
      mark("VISA", 386, 137, 136, 37, -8);
      mark("HUGO", 664, 100, 46, 11);
      mark("Cash App", 908, 169, 71, 15);
      break;
    case "Cadillac":
      block("#161619", -16, -20, 618, 256);
      block(white, 0, 12, 149, 57);
      block(dark, 846, 141, 162, 65);
      fill("#37373b", "M183 99 L324 59 L302 89 L513 105 L387 109 L294 166 H238 Z");
      for (let i = 0; i < 4; i++) block("#606064", 195 + i * 29, 95 - i * 9, 30, 6);
      fill(dark, "M610 89 L769 85 L756 104 Z");
      mark("IFS", 61, 51, 61, 26);
      if (reverse) {
        fill(white, "M160 90 L402 2 H605 V178 H190 Z");
        fill("#b8b8bb", "M188 104 L324 77 L318 109 L266 136 Z");
        for (let i = 0; i < 4; i++) block("#97979b", 200 + i * 29, 99 - i * 8, 30, 6);
      }
      mark(reverse ? "badge" : "Cadillac white", 358, 60, 72, reverse ? 75 : 21);
      mark(reverse ? "Core black" : "Core Scientific", 445, 90, 96, 15);
      mark(reverse ? "TWG black" : "TWG", 410, 136, 139, 35, -3);
      mark("Cadillac type", 648, 100, 66, 14);
      mark("Telcel", 679, 121, 36, 10);
      break;
  }
}

// rear flap and nose decals lie perpendicular to the side view. each slot is
// 512 by 64 on the sheet and takes the aspect of its panel on the car.
const fittings = {
  Ferrari: [["IBM white", 138, 51, "#0054bc"], "HP", "Shell", ["HP", 204, 56], ["Ambipar", 455, 49]],
  McLaren: [["McLaren wide", 229, 41], "Mastercard", "Google", ["Mastercard", 326, 54], ["McLaren orange", 268, 59]],
  Mercedes: [["CrowdStrike", 439, 46], "PETRONAS", "INEOS", ["PETRONAS", 192, 57], ["Signify", 449, 49]],
  "Red Bull": [["ORACLE", 482, 49], "Mobil 1", "Ford", ["Mobil 1", 390, 27]],
  Williams: [["Barclays", 343, 50, "#0099c7"], "Atlassian icon", "Komatsu", ["Komatsu white", 426, 24], ["Keeper", 481, 43]],
  "Aston Martin": [["Valvoline", 370, 49], "aramco", "Honda", ["aramco", 403, 29]],
  Alpine: [["Alpine wide", 340, 34], "BWT", "MSC", ["BWT", 374, 51]],
  Audi: [["Revolut", 271, 47], "bp", "Revolut black", ["Audi red", 307, 39], ["NinjaOne", 433, 46]],
  Haas: [["Haas red", 310, 47, white], "GR", "TOYOTA type", ["Haas red", 393, 31]],
  "Racing Bulls": [["VISA", 252, 45, white], "VISA", "Cash App", ["Visa white", 335, 47]],
  Cadillac: [[], "TWG", "Cadillac white", ["Cadillac white", 305, 32], ["Jim Beam", 286, 63]],
};

export function fittingsFor(c, sheet, team, seat) {
  const [[wing, width, height, backing], tip, nose, front, fence] = fittings[team.name];
  const mark = artwork(c, sheet, team);
  if (backing) {
    c.fillStyle = backing;
    c.fillRect(0, 0, 512, 64);
  }
  if (wing) mark(wing, 256, 32, width, height);
  mark(front[0], 256, 288, front[1], front[2]);
  if (fence) mark(fence[0], 256, 480, fence[1], fence[2]);
  const round = ["HP", "PETRONAS", "Atlassian icon", "bp"];
  mark(tip, 256, 416, 409, round.includes(tip) ? 56 : 26);
  mark(nose, 256, 96, 422, ["Shell", "Google"].includes(nose) ? 60 : 25);
  if (team.name === "Ferrari") {
    mark("IBM white", 256, 336, 376, 17);
    mark("HP", 256, 363, 304, 31);
  } else mark("badge", 256, 352, 449, 47);
  const number = String(team.numbers[seat]);
  for (const slot of [2, 3]) {
    const fin = slot === 2;
    if (fin && !["Ferrari", "Mercedes", "Red Bull", "Alpine", "Racing Bulls", "Cadillac"].includes(team.name)) continue;
    const red = ["Red Bull", "Racing Bulls"].includes(team.name);
    const black = !fin && ["McLaren", "Mercedes", "Audi", "Haas", "Racing Bulls"].includes(team.name);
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
