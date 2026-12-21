// outside the fences, trace service roads, forecourts and paths on the
// terrain itself. x and z are metres in the same frame as the survey.
// red stores sunlight, green pavement coverage and blue paint.
export function grounds(ctx, track) {
  const asphalt = "#ffff1c",
    white = "#ffffff",
    field = "#ff0000",
    concrete = "#ffff38";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const fill = (d, ink = asphalt) => {
    ctx.fillStyle = ink;
    ctx.fill(new Path2D(d));
  };
  const line = (width, d, ink = asphalt) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = ink;
    ctx.stroke(new Path2D(d));
  };
  function drive(width, d) {
    line(width, d, concrete);
    line(width - 1, d);
  }
  const circle = (x, z, r, w, ink) => {
    ctx.beginPath();
    ctx.arc(x, z, r, 0, Math.PI * 2);
    ctx.lineWidth = w;
    ctx.strokeStyle = ink;
    ctx.stroke();
  };
  function bays(x, z, angle, count) {
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(angle);
    for (let i = 0; i < count; i++) ctx.fillRect(i * 3, 0, 0.27, 5);
    ctx.restore();
  }

  if (track.key === "spa") {
    // the two paddocks are on different levels, separated by a retaining bank.
    fill("M-161 -300 Q-145 -327 -109 -301 L38 -174 112 -105 93 -60 40 -34 24 38Z", concrete);
    fill(
      "M-95 -275 Q-33 -255 53 -184 L103 -131 127 -135 298 39 251 155 162 140 110 9 115 -49 64 -111 20 -124Z",
    );
    fill("M-167 -235 L-17 19 -23 107 -45 108 -154 -110Z");
    fill(
      "M-134 -343 Q-29 -296 101 -217 L209 -166 250 -156 345 -232 423 -245 479 -209 457 -80 386 -40 394 74 354 59 240 -61 136 -158 43 -231Z",
      concrete,
    );
    drive(6, "M-282 -424 Q-246 -371 -206 -287 L-31 47 Q36 138 -36 93 L-154 -116");
    drive(9, "M-263 -394 L-149 -397 -22 -342 126 -232 234 -143 316 -209 Q351 -288 318 -404");
    drive(
      7,
      "M-141 -300 Q-104 -301 -8 -223 L95 -119 175 -199 228 -168 122 -112 81 -58 Q74 59 193 168 L308 210",
    );
    drive(7, "M192 166 Q156 103 134 33 L117 -64 Q120 -92 244 29 L311 64");
    drive(6, "M292 195 Q179 247 199 391 T309 571 L292 868 404 905");
    drive(4.6, "M20 221 Q-7 179 8 32 L34 -12 2 -47 -84 -201");
    drive(5.8, "M93 378 L114 200 Q157 164 89 56 L-117 -270");
    // access to the foot of the raidillon stand and the road over the crest.
    drive(
      6,
      "M459 -383 Q497 -205 456 -92 L339 -57 Q323 -33 403 63 L490 6 Q552 -47 556 17 L529 88 499 123 513 267 Q531 339 590 412 L810 742 943 1057",
    );
    drive(5.2, "M498 289 L453 140 476 74 420 52");
    drive(5.7, "M640 -380 Q830 -195 655 134 T748 659 L976 816");
    fill("M397 62 L432 53 471 68 456 128 428 111Z");
    fill("M236 -163 L333 -241 471 -210 436 -128 323 -44Z", concrete);
    ctx.fillStyle = white;
    bays(119, -87, 0.81, 30);
    bays(317, -173, -0.89, 24);
    bays(154, -50, 0.81, 25);
    bays(-68, -242, 1.04, 41);
    return;
  }

  // spielberg. the road wraps the paddock and climbs under the north stand.
  fill("M-376 77 L-379 36 -295 -39 -127 -89 41 -76 69 -27 15 -13Z", concrete);
  fill("M-454 -14 L-389 -72 -322 -100 -260 -81 -366 30 -381 68 -415 36Z");
  fill("M-161 -281 L-134 -287 -113 -241 -99 -111 -164 -103Z");
  fill("M-336 111 L89 -12 124 39 -23 99 -104 209 -224 224 -242 130Z", concrete);
  fill("M-681 182 L-602 109 -447 109 -455 174 -578 203Z", concrete);
  fill("M-541 -369 L-391 -402 -332 -327 -434 -258Z", concrete);
  drive(6, "M-532 161 L-399 154 114 -4 Q192 -6 287 -86");
  drive(7, "M-367 88 Q-381 20 -285 -6 L38 -81 176 -124 233 -159");
  drive(
    5,
    "M-366 46 Q-446 -17 -489 -69 L-643 -237 Q-705 -321 -670 -370 L-688 -432 -653 -508 -282 -437 Q-122 -455 -70 -552 L-62 -681",
  );
  drive(
    5.6,
    "M-481 -91 Q-566 -213 -472 -257 L-410 -258 Q-352 -397 -205 -383 L-72 -395 -51 -637 Q-60 -696 -145 -705 L-364 -676 -758 -701 -1098 -748",
  );
  drive(5, "M-172 -101 L-186 -303 -253 -300 -378 -214 -457 -122 -523 -177 -623 -352 -654 -431");
  drive(5, "M-613 -375 Q-545 -337 -515 -290 T-402 -302 L-260 -387 -61 -532");
  drive(6, "M-718 -380 Q-734 -264 -629 -141 L-538 45 -618 83 -923 108 -1142 -144");
  drive(4, "M-161 -211 Q-113 -172 -10 -174 L51 -89 245 -216");
  drive(5, "M-680 -584 L-361 -651 -247 -652 Q-54 -622 -22 -548 L-18 -395 442 -351");
  drive(5, "M-25 252 L-123 11 -12 -42 -87 102 -162 180 -246 163");
  // training centre. the dark circular skid pad sits inside the handling loop.
  fill(
    "M-476 -63 L-429 -157 -368 -211 Q-316 -281 -215 -302 L-185 -156 Q-172 -79 -239 -104 L-286 -100 -312 -65 -338 -58 -393 14 -446 1Z",
  );
  fill("M-367 -124 Q-311 -252 -244 -222 L-209 -121 -278 -107Z", field);
  fill("M-275 -270 L-196 -289 -207 -208Z", field);
  drive(
    15,
    "M-422 -65 L-341 -184 Q-301 -234 -345 -188 L-372 -129 Q-370 -85 -348 -100 L-283 -227 Q-256 -273 -235 -207 L-219 -129 Q-205 -99 -238 -108 L-280 -119 Q-340 -133 -292 -88 L-358 -63",
  );
  drive(12, "M-307 -240 Q-209 -305 -210 -234 L-205 -120");
  circle(-281, -155, 21, 39, "#ffff00");
  circle(-281, -155, 36, 0.67, concrete);
  circle(-281, -155, 23, 0.67, concrete);
  circle(-281, -155, 15, 0.55, concrete);
  circle(-356, -63, 12, 0.67, white);
  ctx.fillStyle = white;
  bays(-278, -24, -0.27, 76);
  bays(-262, -14, -0.27, 68);
  bays(-165, -241, 1.51, 34);
  bays(-150, 117, -0.29, 29);
  bays(-533, -354, 0.95, 38);
}
