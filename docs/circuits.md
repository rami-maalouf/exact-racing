# The Grand Prix circuits

Open [Spa-Francorchamps](https://race.opencitystreets.com/?track=spa), the [Red Bull Ring](https://race.opencitystreets.com/?track=spielberg), [Las Vegas](https://race.opencitystreets.com/?track=vegas), [Monaco](https://race.opencitystreets.com/?track=monaco), [Silverstone](https://race.opencitystreets.com/?track=silverstone), [Suzuka](https://race.opencitystreets.com/?track=suzuka), [Interlagos](https://race.opencitystreets.com/?track=interlagos), [Austin](https://race.opencitystreets.com/?track=austin), [Montreal](https://race.opencitystreets.com/?track=montreal), [Monza](https://race.opencitystreets.com/?track=monza) or [Miami](https://race.opencitystreets.com/?track=miami) in the browser. To test your own build instead, start the [local game](../README.md#run-the-game-locally) and add the same `?track=` name to its address. All layouts run in their Grand Prix direction. Choose **Watch a run** in Formula to see the course. Use C to switch to the nose camera, or take control with a driving key. The line only gives advice in manual driving.

In a four-car race, hold your starting lane until there is space to move across. Every circuit except Las Vegas and Interlagos opens with a right-hand turn, so there the line leads you toward the left. Following it immediately can put your front wheel alongside another driver's rear wheel. Press G twice if you want to practise the start without the panels or target speed.

## Spa-Francorchamps

![Formula approaching the left at Eau Rouge, with Raidillon ahead](spa.jpg)

The first turn doubles back on itself. Look for the second pit complex on the descent to Eau Rouge. Load builds as you cross the bottom, then drops as you clear Raidillon. The climb continues well beyond the blind crest. The lowest point on this course is much later, near the exit of Stavelot. The corner labels follow the [circuit's guide](https://www.spa-francorchamps.be/en/news/96_the-corners-of-the-spa-francorchamps-circuit) and use [Jacky Ickx for Turn 9](https://www.total-motorsport.com/spa-francorchamps-corner-names-belgian-gp/).

### Try Eau Rouge in both cars

Choose **Time trial**, then **Watch a run**. Look for the red and yellow kerb on the left at the bottom of the hill. In the Formula car the demonstration driver holds full throttle through the climb. The GT needs to slow down for the right turn. Watch the panels ahead tilt up as the braking point approaches. Taking control gives you the wheel immediately, even with the guide on.

| Formula at 313 km/h | 911 GT3 at 241 km/h |
| --- | --- |
| ![Flat green panels on the Formula approach to Raidillon](eau-formula.jpg) | ![Red braking panels ahead of the 911 GT3 on the same approach](eau-gt.jpg) |

![Nose camera through the left at Pouhon, with the spectators on the outside bank](pouhon.jpg)

## Red Bull Ring

![The run from Turn 1 toward Turn 3, with the valley and the wooded hills ahead](spielberg.jpg)

Turn right at the end of the uphill start straight. Keep going through the gentle left kink past the motorcycle chicane. The approach to Turn 3 climbs sharply. The next heavy stop, at Turn 4, is downhill, so the same pedal input buys less deceleration. The two quick right turns at the end bring you back past the pits.

The [circuit's Formula 1 guide](https://www.redbullring.com/en/events-tickets/formula-1/formula-1-circuit/) gives the corner names and lists 65 m of elevation change. The smoothed centreline in this game spans 63.4 m. We kept the surveyed profile through each corner.

On a flying lap, look for the distance boards on the left before Turn 1. In a clear time trial the Formula demonstration driver starts braking near the 100 m board, the GT near the 150 m board. Their minimum speeds through the corner are about 128 and 92 km/h respectively. Try braking a little earlier on the first attempt. The standing start gives you a shorter run to the same corner.

![The descent toward Graz and the mountains on the far side of the valley](valley.jpg)

## Las Vegas

The Strip runs at night, between concrete walls. There is no gravel and no grass, so a mistake ends at a wall, most often about 2 m beyond the white line. Turn 1 is a hairpin after a very short run from the grid. Turns 5 to 9 go round the lit hall. Turn 12 opens the long straight past the hotels and the fountains: 1.9 km with two gentle bends, and the Formula demonstration driver passes 325 km/h there. It brakes for Turn 14 over the last 110 m, a GT3 over the last 250 m.

The lamps are part of the light of the circuit. A [picture of the lap from above](../deck/night.js) holds how much of their light reaches each place, so a night costs the same as a day. Signs and lamps hang in the asphalt as long streaks towards the eye. The skin of the hall, the screens and the names on them are our own. No sponsor, hotel or casino appears.

## Monaco

![The Vector GT at Tabac, between the harbour and the town](monaco.jpg)

The barriers stand beside the white lines for the whole lap, so a small mistake ends at the steel. The road climbs from Sainte Dévote to the square in front of the casino, 43 m above the sea. It then falls through the hairpin to Portier. Use the chase camera first, because the walls hide the next corner from the nose camera. In this game the Grand Hotel hairpin is the slowest corner: the Formula car passes it at about 47 km/h.

The tunnel bends to the right at full throttle. Your eyes come out of the dark into the braking zone of the chicane, so choose the braking point before you see the harbour.

![The end of the tunnel, with the chicane ahead](monaco-tunnel.jpg)

### Sources and accuracy in Monaco

The route is Tomislav Bacinger's [Monaco outline](https://github.com/bacinger/f1-circuits/blob/master/circuits/mc-1929.geojson), scaled to the published lap of 3,337 m. The [laser survey, the air photograph and the building plans of IGN France](https://geoservices.ign.fr/) cover the principality. They are open under the Licence Ouverte 2.0. The laser grid has a step of 0.5 m and the photograph a step of 0.2 m. [The road tool](../tools/monaco/road.py) keeps each reading of a barrier in two lists: what the photograph shows, and what trees or roofs hide. [The land tool](../tools/monaco/land.py) takes the ground, the houses and the trees from the same survey.

| Part | Where it comes from |
| --- | --- |
| Lap length and direction | Published: 3,337 m, clockwise, 19 corners |
| Height of the road outside the tunnel | Measured by laser. The range in the game is 41.8 m |
| Barriers | Read by eye on the air photograph where it shows them, otherwise estimated |
| Plan and height of each house | Measured. Windows, balconies and shops are drawn by [rules for each kind of house](../deck/circuits/blocks.js) |
| Places of trees and yachts | Trees measured by laser, berths read on the photograph. The shapes of the yachts are our own |
| New district on the sea, left of Portier | **Estimate.** The survey shows a building site. Its outline is measured, the park on it is our own |
| Tunnel | The middle follows the open road axis of IGN France (BD TOPO, stated accuracy 2.5 m). **Heights are an estimate.** A smooth curve joins the measured heights and slopes of both ends |
| Kerbs, crossings, lids, stands, screens, fences, lamps and light panels | Estimate |

To check the finished road we compared it with positions from the [OpenF1 feed](https://openf1.org/docs/#location). Nothing in the game comes from that feed, and nothing was corrected with it. Outside the tunnel the heights differ by 0.09 m at the median and by 0.48 m at the 95th percentile. In the tunnel they differ by 0.21 m at the median and by 0.41 m at most. Sideways the difference in the tunnel is at most 1.5 m. The feed describes its own positions as approximate, so part of this difference can be its error.

## Silverstone

![The start straight between the hotel and the pit building](silverstone.jpg)

The start straight runs between the hotel and the long pit building with its sharp roof. Abbey is a fast right-hand bend, and Farm follows at once. Brake hard for Village, take the slow Loop, and accelerate past the old runways to Brooklands. The wall of the old pits stands less than a metre from the white line on the straight before Copse, so stay in the middle there.

Maggotts and Becketts are one long movement: left, right, left, right. The Formula goes through the first two bends close to full speed, and then every bend is slower than the one before. Give up some speed early. A car that is late for the second bend is late for all of them. Then the Hangar Straight leads to Stowe, where the gravel begins 12 m from the road.

The circuit is an old airfield and nearly flat. The road changes its height by 11.4 m. The wide areas behind the kerbs are asphalt with a green band, and grass or gravel begins behind them.

## Suzuka

![The Formula car behind Turn 9, about to dive below its own lap](suzuka.jpg)

The lap crosses over itself. Behind Turn 9 the road dives below a bridge, and two and a half kilometres later you drive over that bridge at full speed, on the way from Spoon to 130R. The two roads are about 6.2 m apart.

The first corner tightens as it goes, so the braking ends in the turn. The S curves climb the hill after it. Each one sets up the next, and a car that is late in the first is late in all of them. Turn 8 comes fast, on a narrow road, with gravel right behind the kerb of its exit. Then the road turns away below the bridge. The hairpin is the slowest place of the lap. The big wheel of the park stands behind the last corner, and you see it from the chicane on.

![The last curve, with the wheel of the park behind the stands](suzuka-home.jpg)

### Sources and accuracy in Suzuka

| Part | Where it comes from |
| --- | --- |
| Lap length, direction, start line and sectors | Published by the FIA for the race of 2026: 5,807 m, clockwise, 18 turns |
| Course and edges of the road, kerbs, walls, gravel and asphalt | Read on the picture from the air, 0.5 m for a pixel |
| Height of the road and of the land | Measured by laser on a 5 m grid |
| Upper road on the bridge, 68 m | **Estimate.** The slope of both sides, carried across |
| Places and plans of stands, pit building and halls | Read on the picture from the air. Their heights are estimates from photographs |
| Light panels and marshal posts | Places published by the FIA |
| Trees | Places and heights from the open canopy map. The kinds are a guess. Bushes stand by a rule on steep green banks |
| Wheel, railway and houses of the park | Places read on the picture. The shapes are our own |
| Lamps, loudspeakers and fences | Estimate. Photographs show them all around the lap |
| Boards at the chicane and in the last corner | Places from the picture from the air and from photographs, heights from photographs |

The names on the boards are our own.

## Interlagos

The lap lies in a bowl with a lake, and São Paulo stands on the hills around it. It runs anticlockwise, and the pits are on the left. From the end of the start straight you see half of the lap below you.

Turns 1 and 2 drop into the bowl. The wall on the left hides the first apex, so turn in later than you want to. The straight after them ends at Turn 4, also downhill. Then the road climbs to Ferradura and folds back on itself in the slow corners from Laranjinha to Bico de Pato. The road leans there, up to 16% in the steepest place, and it helps you in some corners and not in others. Junção is the corner that decides the lap. From its exit to Turn 1 you hold the throttle for 1.3 km, first uphill between the walls and then past the stands.

Three things tell you where you are: the white tents over the pits, the red and white mast at the last bend, and the white tower beside the back straight. The names on the boards are our own.

## Austin

The lap begins with a wall. From the grid the road climbs 27 m to Turn 1, at the end with a slope of 13%, and it turns left at the top. You brake before you can see the corner. The road is up to 29 m wide there, so four cars find four different ways in. Behind the top it falls almost as steeply.

Turns 3 to 6 are fast, and each one sets up the next. A car that is late in Turn 3 is late in all of them. The hairpin of Turn 11 leads onto the longest straight of the lap, more than a kilometre down to Turn 12. Turns 13 to 15 are slow and lie in front of the stands. Turns 16 to 18 are one long bend to the right around the tower, with stars and stripes on the ground outside. The last corner is wide again and leads back to the pit wall.

The black pylon behind the start shows the real order of your race. The names on the boards are our own.

## Montreal

![The Formula car on the long straight, between the rowing basin and the casino](montreal.jpg)

The lap goes round a long, narrow island in the river. Water lies on both sides, and concrete walls stand close to the road under tall trees. Three chicanes and a hairpin end the straights, so the lap is about late braking and a clean way out.

The first corner turns left and leads at once into a long right around the grass. Then the road follows the shore. The walls come closest there, and the city stands across the water. After the bridge comes the fast chicane of Turns 8 and 9, then the hairpin at the far end of the island. The long straight back runs beside the rowing basin, past the round casino. It ends in the last chicane. Its exit takes you to the edge of a wall on the right.

A driver who uses the whole kerb there is quick, and one who uses a little more hits the wall. The guide keeps a small distance from it. In the narrow bends the rivals drive one behind the other and do not try to pass.

![The way out of the last chicane, with the wall at the edge of the road](montreal-wall.jpg)

## Monza

![The Formula car under the bridge of the old oval](monza.jpg)

Monza is the fast one. The road runs through the woods of a royal park, and for most of the lap the throttle stays open. Three heavy brakings from top speed decide the lap: the two chicanes and the first of the last bends.

The start straight is more than a kilometre long. At its end the road narrows into a slow right and left between green, white and red kerbs. Look for the boards at the side, because from this speed the first turn comes earlier than you think. Then the road bends right for half a kilometre under the trees, and you do not lift. The second chicane goes left and right. The two right-hand bends after it want patience, because each one leads onto a straight.

Then the road dips below the old banking. The steep concrete of the oval crosses above you and goes on between the trees. The three fast Turns 8, 9 and 10 follow as one movement, and the back straight ends in the long right of Turn 11. Turn in late there and let the car run out to the kerb. All the speed of the start straight comes from that exit.

There is no short way through a chicane. Rows of orange and white foam blocks close the inside, and a car that hits them loses its speed.

![The Formula car in the first chicane, with the foam blocks on the inside and the Alps on the horizon](monza-chicane.jpg)

## Miami

![Three Formula cars at the painted harbour in Turn 7, with the stadium behind the boats](miami.jpg)

The lap goes round a football stadium in a flat suburb. For most of the year this is a car park. For one week in May it has 19 turns, walls, stands and a harbour without water. The land rises by less than four metres on the whole lap, so you find your braking points on the boards, the bridges and the walls.

Turns 4 to 8 are one fast chain. The line through each one decides the next. The painted harbour lies on the inside of Turn 7: boats on trailers, on a picture of water. Then the road bends past the back of the campus, with its white tents and tennis courts, to the slow left of Turn 11.

Then the road goes in between the walls, below the ramps of the motorway. Turns 14 and 15 are a chicane on top of a short rise, and you see its exit late. A careful car is quicker here than a brave one. Turn 16 opens onto the longest straight of the lap, 1.2 km beside a canal to the hairpin of Turn 17. This is the place to pass. Turn 19 is fast, and it brings you back to the stand and the pit house.

![The way into the chicane, between the walls and below the ramps of the motorway](miami-chicane.jpg)

## Dimensions and timing

The 2026 FIA competition documents set the lap lengths and start offsets. Distance runs from the timing stripe, with the start line further along the lap. The first lap begins at the grid box. The second is a full lap between timing crossings. Sector lengths come directly from the 2026 FIA drawings for [Spa](https://www.fia.com/system/files/decision-document/2026_belgian_grand_prix_-_competition_notes_-_circuit_map_pit_lane_drawing_emergency_exits_map_and_red_zone.pdf#page=2) and [Spielberg](https://www.fia.com/system/files/decision-document/2026_austrian_grand_prix_-_competition_notes_-_circuit_map_pit_lane_drawing_emergency_exits_map_and_red_zone.pdf#page=2).

| Course and FIA reference | Lap | Start offset | Sector ends from timing stripe | Elevation range in game |
| --- | ---: | ---: | --- | ---: |
| [Spa, Belgium](https://www.fia.com/system/files/decision-document/2026_belgian_grand_prix_-_competition_visa.pdf#page=4) | 7,004 m | 122 m | 2,254 m, 5,074 m, 7,004 m | 366.6 to 468.8 m |
| [Spielberg, Austria](https://www.fia.com/system/files/decision-document/2026_austrian_grand_prix_-_competition_visa.pdf#page=4) | 4,326 m | 119.7 m | 1,215 m, 2,912 m, 4,326 m | 677.5 to 741.0 m |
| Las Vegas, United States | 6,201 m | 92 m | 1,693 m, 3,428 m, 6,201 m | 628.4 to 644.7 m |
| [Monaco](https://www.fia.com/system/files/decision-document/2026_monaco_grand_prix_-_competition_visa.pdf) | 3,337 m | 0 m | 1,051 m, 2,470 m, 3,337 m | 1.2 to 43.0 m |
| Silverstone, Great Britain | 5,891 m | 134.36 m | 1,823 m, 4,287 m, 5,891 m | 144.8 to 156.2 m |
| [Suzuka, Japan](https://www.fia.com/system/files/decision-document/2026_japanese_grand_prix_-_competition_visa_v2.pdf) | 5,807 m | 300 m | 2,184 m, 4,710 m, 5,807 m | 17.3 to 57.7 m |
| Interlagos, Brazil | 4,309 m | 60 m | 1,236 m, 3,179 m, 4,309 m | 739.9 to 782.9 m |
| [Austin, United States](https://www.fia.com/system/files/decision-document/2026_united_states_grand_prix_-_competition_visa.pdf) | 5,513 m | 296 m | 1,658 m, 3,921 m, 5,513 m | 151.1 to 181.9 m |
| [Montreal, Canada](https://www.fia.com/system/files/decision-document/2026_canadian_grand_prix_-_competition_visa.pdf) | 4,361 m | none | 1,092 m, 2,488 m, 4,361 m | 10.5 to 15.7 m |
| Monza, Italy | 5,793 m | 309 m | 1,909 m, 3,732 m, 5,793 m | 178.9 to 191.5 m |
| Miami, United States | 5,412 m | 158 m | 1,796 m, 3,681 m, 5,412 m | 0.9 to 4.4 m |

### How the road was measured

The starting outlines were Tomislav Bacinger's [Belgium](https://github.com/bacinger/f1-circuits/blob/master/circuits/be-1925.geojson) and [Austria](https://github.com/bacinger/f1-circuits/blob/master/circuits/at-1969.geojson) lines, used under the [MIT licence](../deck/survey/geometry-license.txt). They provide the route and direction. The two edges of the racing surface were traced using the white lines in aerial imagery, with continuity checks at lane merges and smoothing through shadows and worn paint.

At Spa the sources were the Service public de Wallonie [spring 2026 imagery](https://geoportail.wallonie.be/catalogue/529f7bfd-ad1c-402e-94c9-4c6c1e88d5ae.html), [2021-22 terrain](https://geoportail.wallonie.be/catalogue/a004e570-99d6-4fe5-b83d-49b774409278.html) and [surface heights](https://geoservices.wallonie.be/arcgis/rest/services/RELIEF/WALLONIE_MNS_2021_2022/MapServer). At Spielberg the sources were [basemap.at aerial imagery](https://basemap.at/) and the Land Steiermark laser surveys of [ground](https://gis.stmk.gv.at/arcgis/rest/services/OGD/ALSGelaendeinformation_1m_UTM33N/MapServer) and [surface](https://gis.stmk.gv.at/arcgis/rest/services/OGD/ALSHoeheninformation_1m_UTM33N/MapServer). See [data and artwork credits](../deck/credits.txt) for attribution and modifications.

For each cross-section, the heights came from the centre and 2 m and 3.75 m to either side. The median gives the centre elevation and a fitted slope gives crossfall. The profile is smoothed around the full loop. Short gaps at underpasses use interpolation between sound road samples. The plan was scaled by about 0.15% at Spa and 0.24% at Spielberg to match official lap distances while preserving elevation. Estimates of forest cover come from the difference between the surface and ground surveys.

The shipped [Spa](../deck/survey/spa.js) and [Spielberg](../deck/survey/spielberg.js) tables sample the resulting three-dimensional centreline every 2 m. They store east, south and elevation in millimetres, half-width in centimetres, and rise to the driver's right in parts per ten thousand. These are storage units. The source imagery, survey date, smoothing and choice of painted edge all limit accuracy.

Everything behind the barriers is one surface that reaches from the fence to the last ridge: a square of 16 km around Spa and of 66 km around Spielberg. The heights are the laser surveys, at one and two metres close to the road and at 25 m across the country. [The land tool](../tools/land.py) keeps small triangles only where somebody on the lap can see them. Inside a forest the surface climbs to a roof below the tops of the trees, because nobody sees the ground there. Every 50 m of road has a list of the parts that can come into sight, so the game never draws what a hill or a forest hides.

The land has the colours of aerial pictures around the circuit and of the [Sentinel-2 satellites](https://esa-worldcover.org/en/data-access) up to the horizon. The tool takes trees, buildings and shade out of the ground, because the game lights the land with [its own sun](../deck/light.js). Every tree near the road stands where the survey measured a crown, and it has the measured height. Infrared light tells needles from leaves. A forest that grew after the laser survey gets young trees. The survey finds no small tree under a tall one, so the tool plants the edge of each forest close, with bushes and ferns in front.

[A script](../tools/flora/forest.py) grows twelve kinds of plants, from spruce and birch to fern. Blender draws each of them from eight sides, once under the open sky and once in the sun. In the game a far tree is one of these pictures, and the light of the circuit falls on it. Closer than 58 m it has a trunk and some hundred branches of its own.

The distance between the white lines in the game ranges from about 8.8 to 15.2 m at Spa and 11.3 to 15.0 m at Spielberg. Spa narrows noticeably on the approach to Fagnes. After the fast left at Pouhon, leave room for the car to settle before turning right.

### How Las Vegas was measured

The two edges of the track were read every 10 m from the [NAIP pictures](https://naip-usdaonline.hub.arcgis.com/) of May 2024. They show the painted lines, kerbs and walls of the closed part from Turn 17 to Turn 4. On the public streets they show the kerbstones, and the drawing of the FIA gives the edges between them. The plan was scaled by 0.17% to the official lap. The timing line, the start line and the sectors agree with the FIA map within 7 m.

The heights come from the [USGS ground survey](https://www.usgs.gov/3d-elevation-program) of 2022 at one metre. **The heights of the pits are an estimate.** The builders raised that land after the survey. From about 120 m before the timing line to 800 m after it, the road stands on a level platform. Its height comes from public documents about the site and its walls of 16 feet.

We compared the finished profile with public car positions from 82 qualifying laps. Those positions are no source of the road, and nothing in the game is made from them. Outside the pits the median difference is 0.15 m, and 95% of the lap lies within 0.37 m. At the pits the median is 0.47 m, 95% lies within 0.77 m, and the largest difference is 1.11 m.

[The city tool](../tools/vegas/city.py) cuts 1,059 parts of buildings and 1,333 trees out of the laser points of 2022. Their outlines and heights are measured. Their windows, colours, signs and shop fronts are invented. The hall, the wheel, the tower and the fountains are built by hand at their measured places. The [survey tool](../tools/vegas/survey.py) fetches all of this data.

### How Silverstone was measured

No open photograph from the air shows the circuit. The road comes from the [National LIDAR Programme](https://environment.data.gov.uk/survey) of the Environment Agency, flown in early 2019. The laser also records how bright each point is, so the white lines, kerbs, walls and gravel are visible in the points. [The road tool](../tools/silverstone/road.py) follows both painted edges. 95% of the lap lies within 0.10 m of the middle between them. The plan was scaled by 0.11% to the official lap. The heights are the ground points themselves.

What changed after 2019 comes from documents of the FIA: gravel closer to the road at Stowe, and asphalt at the exit of Village and before Stowe. The surface of the road is not in any of these sources, so its wear is computed from the racing lines and is **an estimate**.

The roofs, the trees and the shape of the land come from the same laser survey. The survey also shows three bridges as roofs over the road. The game leaves them out. Buildings that are newer come from [OS OpenMap Local](https://osdatahub.os.uk/downloads/open), which gives outlines and no heights. The hotel, its bridge, the pit lanes and the car parks come from [OpenStreetMap](https://www.openstreetmap.org/copyright), and they stand in [a file of their own](../deck/survey/silverstone-map.js). **Estimates** are the rows below the roofs of the stands, the storeys of the pit building, the heights of the newer buildings, the place and size of the stands that were new in 2026, and the storeys and sails of the clubhouse between Luffield and the old pits. The two long halls near Copse and Maggotts are drawn as plain halls, because no source says what they are.

### How Suzuka was measured

Suzuka uses the open tiles of the [Geospatial Information Authority of Japan](https://maps.gsi.go.jp/development/ichiran.html): the seamless aerial picture at about 0.5 m for a pixel, and the airborne laser heights on a 5 m grid. [Its own script](../tools/suzuka/road.py) follows the painted edges and lays a smooth road between them. The traced lap is 5,806.5 m long, the official one 5,807 m. The finished line lies within 0.19 m of the middle of the paint for 95% of the lap, and 0.55 m away at most. The game road is 8.5 to 15.4 m wide.

One part of Suzuka is an estimate. A picture from the air and a laser see only the upper road at the crossing. We took each road from the survey on both sides of the bridge and carried its slope across, for 68 m of the upper road. This gives about 6.2 m from road to road. Photographs show the shape of the bridge, but no open source gives its clearance. In the comparison below, the recorded cars lie within 0.1 m of both roads there.

The trees of Suzuka stand where the [canopy height map](https://registry.opendata.aws/dataforgood-fb-forestsv2/) of Meta and the World Resources Institute shows a crown. Its kinds of trees are a guess from that height and from the colour of the satellite picture. In March the grass there is still dry, so [the land tool](../tools/land.py) gives it the hue of straw.

### How Interlagos was measured

The city of São Paulo publishes [air pictures and a laser survey](https://geosampa.prefeitura.sp.gov.br/) of its whole area. The pictures of 2020 have a pixel of 0.10 m, and the survey of 2017 has about ten points for each square metre. [The road script](../tools/interlagos/road.py) follows both white lines in the pictures and reads the heights from the points. The traced lap is 4,299.6 m long, and the plan was scaled by 0.22% to the official 4,309 m. The road climbs 10% and falls 13% at most, and its crossfall runs from -9.6% to +16.0%.

[The city script](../tools/interlagos/city.py) looks from every place of the lap over the land, the trees and the houses. It keeps the 2,074 houses that somebody on the lap can see, out of 30,759. Their plans and heights are measured. Their windows and the colours of their walls are our choice. The mast, the water tower, the stands, the garages and the footbridge stand at their measured places.

**What changed after 2020 is an estimate.** The FIA papers of 2026 name new asphalt from Turn 3 to Turn 5 and from Turn 8 to Turn 9, concrete before Turns 1, 4 and 12, and lower kerbs at Turns 2, 8 and 10. No open survey shows them, so the game has the kerbs and the asphalt of 2020 with the colours of later photographs. The covered stand at the line and the two white towers come from photographs of February 2026, so their size is an estimate too. The glass side of the race control and the navy edge of the house behind the pits come from photographs of the same month. How far their windows go down behind the pit lane is our estimate. The same holds for the long stand beside the back straight, which has [29,000 seats since 2025](https://abcdoabc.com.br/f1-sp-estruturas-olimpiadas-paris-2024/): a photograph of that year shows its place and its two tiers. The stand on the bank above Laranjinha has the size that the survey measured in 2017. It [grew from 650 to 1,624 seats](https://timesbrasil.com.br/esportes/interlagos-investe-em-expansao-e-tera-quase-8-mil-novos-assentos-para-o-gp-de-sao-paulo-de-2026/) in 2026, and we found no picture that shows how. The paint of the pit entry is that of 2020. A wall may not cross its neighbour in the game. In the four places where two parts of the lap lie close together, the walls stand nearer to the road than the real ones.

The road, the land and the houses are made from data of the city, so they stay under [CC BY-SA 4.0](../deck/survey/interlagos-license.txt).

### How Austin was measured

[A script](../tools/austin/road.py) follows the painted edges in the air picture of the state from January 2021, with 0.15 m for a pixel, and lays a smooth road between them. The heights and the crossfall come from the laser survey of the [USGS](https://www.usgs.gov/3d-elevation-program) of 2017. The plan was scaled by 0.22% to the official lap. The road in the game is 12.4 to 29.5 m wide.

The table of the FIA gives 1.941 km for the second sector. Its own text and drawing, and the line painted on the road, put the end of that sector at 3,921 m. The game uses 3,921 m.

[A second script](../tools/austin/verges.py) reads the walls from the laser points, and the asphalt, the gravel and the grass from the [NAIP picture](https://naip-usdaonline.hub.arcgis.com/) of August 2024. The same two sources give the tower, the bridges, the light gantries, the pit building, the stands and the trees their places. What came after 2017 has a place from the picture, but its height is an estimate. The [painted ground](../deck/circuits/austin/paint.js) beside the road was traced from the picture too: the stars and stripes, the flag of Texas and the green of Turn 15.

These parts are estimates: the colours and the inside of all buildings, the rows of the stands, the cushions in front of the walls (only those of Turns 1 and 6 stand in the notes of the FIA), the places of the large screens, and how many cars stand in the lots. The picture is older than the race of 2026, so some things are missing: the cable car over the road at Turn 1 and most of the park that opened behind Turn 19.

### How Montreal was measured

Montreal uses the [picture of Quebec from the air of June 2018](https://www.donneesquebec.ca/recherche/dataset/imagerie-orthorectifiee-du-quebec) at 0.2 m for a pixel, taken twelve days after the race of that year, the [map of the city](https://donnees.montreal.ca/dataset/cartographie-de-base) and the federal height surveys of 2023 and 2024 at 1 m. [Its own script](../tools/montreal/road.py) reads both white lines. They are clear on 87% of the lap at the left and 92% at the right. Where trees hide them, the line follows the paved edge of the map. The traced lap is 4,362 m long, the official one 4,361 m. The walls come from the [laser points of the city](https://donnees.montreal.ca/dataset/lidar-aerien-2015) of 2015 and were checked by eye against the picture.

Some parts of Montreal are estimates. The changes for 2026 at Turns 6, 13 and 14 come from the notes of the FIA, which give no measures. No wall in the game stands closer than 1.7 m to the edge of the road, so some stand up to 1 m further out than the real ones. The height of the stands follows from their depth in the picture. The towers of the city and the bridges have their measured places and heights, but their fronts are our own. The pit building has its measured plan and heights. Its look, the sails beside the pool and the walks at Turn 2 are estimates. 180 plants stand a little farther from the walls than in the survey, 4.5 m at most, because their drawn branches are wider than the real ones.

### How Monza was measured

Monza uses the [aerial picture of Italy of 2024](https://geoportale.agea.gov.it/), made by AGEA with 0.4 m for a pixel, and the [1 m laser model of the ministry of the environment](https://gn.mase.gov.it/portale/distribuzione-dati-pst) from 2009 and 2010. [Its own script](../tools/monza/road.py) reads both white lines. They are clear on 98% of the lap at the left and 97% at the right. Where a tree, a bridge or a shadow hides the paint, the edge goes straight on between its clear neighbours. The traced lap is 5,792.5 m long, the official one 5,793 m. The line of the game lies within 0.15 m of the middle of the paint on 95% of the lap, and 1.0 m away at most. The road is 8.3 to 14.4 m wide.

Height, slope and crossfall come from the laser cells on the road. Below the old banking the laser sees only the bridge, so there the height is carried across from both sides. The laser model is older than the asphalt of 2024, and we could not measure that difference. The check below shows how well both agree with a car of 2026.

The trees and the tower at the stripe have their places and heights from the same two sources. The [old oval](../tools/monza/banking.py) beside and above the lap is measured too: its line, its width and how steep it stands. The Alps on the horizon are [computed](../tools/monza/skyline.py) from the Copernicus height model, as an eye at the start would see them on a clear day.

The aerial picture shows the building works of 2024, so the paint, the kerbs and the gravel at Turns 1, 2, 4 and 5 were corrected by eye with photographs taken after the works. The papers of the FIA for 2026 give the length, the start, the sectors, the light panels and what changed since. These parts are estimates: the height and the colours of kerbs and foam blocks, the fronts and the inside of all buildings, the rows of the stands, four of the five large screens, and where people stand between the trees. The names on the boards are our own.

### How Miami was measured

Both white lines come from the [laser survey](https://www.usgs.gov/3d-elevation-program) that the USGS flew in the night of 22 February 2024. The laser records how bright each point is, so the paint shows on the dark asphalt. [The road script](../tools/miami/road.py) follows it. The traced lap is 5,405.9 m long, and the plan was scaled by 0.12% to the official 5,412 m. The heights and the crossfall are the ground points of the same survey, about 90 for each metre of the lap. The road in the game is 8.9 to 16.5 m wide. The control line and the ends of the sectors are the lines painted on the road. The sector lengths on the map of the FIA do not fit its own text, so the game does not use them.

Everything else here stands for a few weeks in a year, so no single source shows all of it. The laser found the barriers, the foot bridges and most stands, because the crews were already building for the race. A [radar picture](https://registry.opendata.aws/umbra-open-data/) of a satellite, taken on the Saturday of the race of 2023, shows the finished site. The [NAIP picture](https://naip-usdaonline.hub.arcgis.com/) of November 2025 gives the paint, the grass and the canal. [Four](../tools/miami/verges.py) [scripts](../tools/miami/paint.py) [read](../tools/miami/survey.py) [them](../tools/miami/country.py). The stadium has its measured plan, roof and masts. The ramps, the pit house, the trees and the houses have measured places and heights.

**These parts are estimates**: the boats and how they lie in the harbour, all signs and the colours of the boards, the seats and the inside of the stadium, the rows of the stands, the places of the large screens, the fronts of the houses, how deep the girders of the ramps are, the palms in pots, and where the crowd stands. We wrote our own words on every board. The stadium carries no name.

### Elevation check

To check the climbs and dips, we compared the finished roads with one 2026 qualifying lap each from the [OpenF1 position feed](https://openf1.org/docs/#location). The [comparison script](../tools/elevation.py) reads the positions in [decimetres](https://github.com/theOehrly/Fast-F1/blob/main/fastf1/_api.py). It aligns the horizontal coordinates by rotation and translation, preserving scale. It then compares the feed height with the road at each matched position, subtracting one constant per lap to account for the different height origins.

| Qualifying lap | Samples | Height range in feed | Height range in game | Median absolute difference | 95th percentile |
| --- | ---: | ---: | ---: | ---: | ---: |
| Spa, car 12, lap 14 | 395 | 102.4 m | 102.2 m | 0.16 m | 0.48 m |
| Spielberg, car 63, lap 19 | 255 | 63.4 m | 63.4 m | 0.11 m | 0.68 m |
| Silverstone, car 12, fastest lap | 339 | 11.3 m | 11.4 m | 0.06 m | 0.18 m |
| Suzuka, car 12, lap 11 | 348 | 40.2 m | 40.4 m | 0.12 m | 0.37 m |
| Interlagos, car 1, lap 23 | 334 | 43.2 m | 42.9 m | 0.18 m | 0.71 m |
| Austin, car 12, lap 14 | 349 | 30.3 m | 30.9 m | 0.09 m | 0.35 m |
| Montreal, car 63, lap 23 | 288 | 5.2 m | 5.2 m | 0.05 m | 0.35 m |
| Monza, car 10, lap 17 | 313 | 12.4 m | 12.6 m | 0.06 m | 0.18 m |
| Miami, car 12, lap 14 | 324 | 3.7 m | 3.5 m | 0.05 m | 0.15 m |

These figures measure agreement between two profiles. OpenF1 describes the positions as approximate and unsuitable for determining a driver's precise lateral placement, so they cannot verify road edges or kerb widths. Run `uv run tools/elevation.py` to repeat the comparison. It fetches one short trace for each of them. The game itself works offline.

### Lap time check

We used the qualifying laps as a reference for pace too. To reproduce the game times, select **Formula**, **Time trial** and **Watch a run**. Let the car finish both laps without taking control and read the second lap. That avoids the standing start, the start offset and traffic.

| Track | 2026 pole lap | Formula demonstration, lap 2 |
| --- | ---: | ---: |
| Spa | [1:44.361](https://www.formula1.com/en/results/2026/races/1290/belgium/qualifying) | [1:46.667](spa-time.jpg) |
| Spielberg | [1:06.113](https://www.formula1.com/en/results/2026/races/1288/austria/qualifying) | [1:08.877](spielberg-time.jpg) |
| Las Vegas | 1:33.893 | 1:34.95 |
| Monaco | 1:12.051 | 1:19.475 |
| Silverstone | 1:28.111 | 1:30.861 |
| Suzuka | [1:28.778](https://api.openf1.org/v1/laps?session_key=11249&driver_number=12&lap_number=11) | [1:33.476](suzuka-time.jpg) |
| Interlagos | [1:27.470](https://api.openf1.org/v1/laps?session_key=11408&driver_number=1&lap_number=23) in the rain | 1:19.180 |
| Austin | [1:34.035](https://api.openf1.org/v1/laps?session_key=11392&driver_number=12&lap_number=14) | 1:41.537 |
| Montreal | [1:12.578](https://api.openf1.org/v1/laps?session_key=11287&driver_number=63&lap_number=23) | 1:17.854 |
| Monza | [1:21.786](https://api.openf1.org/v1/laps?session_key=11357&driver_number=10&lap_number=17) | 1:26.234 |
| Miami | [1:27.798](https://api.openf1.org/v1/laps?session_key=11276&driver_number=12&lap_number=14) | 1:32.009 |

The demonstration in Monaco is 7.4 s slower than the pole lap. It leaves room to the barriers and plans tight corners with 90% of the grip.

It rained during the qualifying of Interlagos, so its pole lap says nothing about a dry road. The fastest dry lap of that weekend was [1:10.763](https://api.openf1.org/v1/laps?session_key=11406&driver_number=12&lap_number=13), in the second practice. The demonstration is 8.4 s slower than that. The circuit also lies about 765 m above the sea, where the standard atmosphere has 93% of its density at sea level. A real car there has less drag on the climb and less downforce in the corners. The simulation uses the same air at every circuit, and we did not change a car for this one.

The demonstration in Austin is 7.5 s slower. On its wide road the plan keeps some grip for a driver who does not use the whole width.

The simulated lap follows the game's own grip, power and braking limits. The qualifying data never supplies steering, throttle or braking inputs. Similar overall times can still hide differences in individual corners.

### What affects driving

The renderer, tyre contacts, walls, minimap and timing use the same [track geometry](../tools/courses.js), which reaches them in one [road file](../deck/roads.js). The [course model](../logic/src/course.rs) resolves gravity along and across the road and estimates normal load from speed and vertical curvature. The [left and right verge profiles](../deck/gp.js) put kerbs, pavement, grass, gravel and barriers at different distances around the lap. These are hand-fitted. The game simplifies individual kerb shapes and does not resolve suspension travel or airborne motion.

Each car has its own dry trajectory. The [path solver](../tools/apex.py) varies speed and lateral position together over a complete lap, including the join across the timing stripe. It allows limited use of kerbs and penalises abrupt changes in direction and pedal demand. Only the lateral positions ship. The [runtime planner](../logic/src/line.rs) calculates target speeds using the corresponding car, road and tyre loads. This is a reference for clear conditions. It cannot predict a rival's next move.

At Spielberg, take a look at the outside of the last two turns in the nose camera. A narrow gravel bed separates the blue and white outer kerb from the paved escape area. The [FIA specifies a 2.5 m gravel strip](https://www.fia.com/news/f1-ringing-changes-how-fia-finding-limit-red-bull-ring-thanks-key-circuit-updates) there, and 1.8 m from the white line to gravel at the exits of Turns 4 and 6. We estimated where each strip tapers. Each tyre can cross into gravel, lose grip and pick up grip again on the pavement beyond.

![The blue and white kerb, narrow gravel strip and paved runoff to the left at Spielberg](gravel.jpg)

The [Austrian competition notes, section 27](https://www.fia.com/system/files/decision-document/2026_austrian_grand_prix_-_race_directors_competition_notes.pdf) record the removal of the high inside kerbs at Turns 3 and 10. The [Belgian notes, section 30](https://www.fia.com/system/files/decision-document/2026_belgian_grand_prix_-_race_directors_competition_notes.pdf) describe the eased kerb entry at Turn 19 and the asphalt behind the Turn 5 kerb. We estimated the heights and used them for the visible profile, rolling resistance, vibration and sound. Painted surfaces keep the same grip on the lower kerbs. The rain grooves on the Kemmel Straight are a visual detail in dry conditions.

The marshal posts and [light panels](../deck/circuits/marshalling.js) follow the locations marked on the FIA drawings, fitted to the barriers. There are 21 panels at Spa, 16 at Spielberg, 29 at Suzuka, 20 at Austin, 15 at Montreal, 17 at Monza and 21 at Miami. A panel turns yellow upstream of an impact or a car going the wrong way. After the opening seven seconds it also warns of cars moving slower than 4 m/s. The next panel shows green if the road ahead is clear. The [marshals](../deck/circuits/flags.js) do the same by hand: the last post before the trouble waves yellow, and the first one after it green. When the leader comes home, the chequered flag flies over the pit wall just before the line. At Spa, panel 4 repeats yellow warnings from 5 and 6, and panel 5 repeats panel 6, following [section 26.1 of the Belgian notes](https://www.fia.com/system/files/decision-document/2026_belgian_grand_prix_-_race_directors_competition_notes.pdf). That gives drivers approaching Eau Rouge a warning about incidents beyond the blind crest. These warnings carry no automatic penalties.

The grandstands, bridges, paddocks, marshal posts, billboards and landmarks are original approximations. Temporary event installations, sponsor positions and individual trees can differ from a given race weekend. The sprint uses the main course with closed pits. These are unofficial reconstructions, with no claim of survey certification or identical handling to a real car.

### Two landmarks from the road

At Spa the left side of the hill falls away under the Raidillon stand. A lower glazed terrace sits between the exposed rock and the seating. The roof reaches out over the rows from the rear columns. The [steel contractor describes the 22 m cantilever](https://bouwenaanvlaanderen.be/en/general/new-grandstand-for-an-iconic-race-circuit/), and [construction photos](https://www.architectura.be/nl/projecten/tribune-spa-francorchamps-raidillon/) show the taper of the beams and the supports behind the seats.

![The climb through Raidillon in the Formula car](raidillon.jpg)

At Spielberg, look to the left on the grid. The two sections of the main stand step down to make room for a glazed lounge. The press room sits above it on two angled supports. We took the 92 m span from the [Wing project drawing](https://www.voestalpine.com/group/static/sites/group/.downloads/de/presse/2014-04-10-infografik-voestalpine-wing.PDF#page=1) and used the [venue photographs](https://www.redbullring.com/de/wp-content/uploads/sites/5/2024/05/Meetings-Incentives-Conventions-Events-B2B-Business-Red-Bull-Ring-Spielberg-Broschuere-240523.pdf#page=5) to shape the ends. This view uses a fixed camera beside the pit wall.

![The Wing overlooking the start straight at Spielberg](wing.jpg)

Both buildings are original Blender models. Their [positions](../deck/circuits/sites.js) use the same coordinate system as the road. We estimated individual seat rows, cladding, foundations and the shape of the rock. The crowds and venue lettering are added in the game.

### Maintaining the circuits

Run `uv run tools/survey.py` to fetch the open survey data for the land, about 500 MB, and `uv run tools/land.py` to build the three files of each circuit in `deck/survey/`. `blender -b -P tools/flora/lawn.py` grows a square of mown lawn and draws it from above, for the blades of every verge and meadow. Set `LAND` to keep the data in another folder than `artifacts/land`. Build the land again after a change of the road or its barriers, because the ground meets their foot. Each file starts with one line of JSON that names its parts, and the [reader](../deck/circuits/land.js) unfolds them in about 40 ms.

Run `uv run tools/stands.py` to regenerate both buildings with Blender 5.3. Set `BLENDER` to the executable path if needed. This starts an empty background process, saves editable copies in `artifacts/stands/` and writes the game models in `deck/circuits/`. Save hand edits separately before regenerating. The [Blender script](../tools/stands.py) links repeated bays, bakes shade into the surface colours and stores one bit of sunlight per seat. The browser uses the same row dimensions and shadow pattern when it places spectators.

When the scenery or the light of a garage changes, run `bun run stills`. It takes a small, soft picture of each garage, which a player sees until the scene is ready. The glass of the stands mirrors the sky of the circuit.

After a change of the scenery, the road or its barriers, run `bun run test:clearway`. A car stops only at the barriers, so it would drive through anything that stands before them. [The check](../tools/clearway.mjs) looks along each lap for such things and says where they are.

After changing the road or verges, run `uv run tools/apex.py`, then `bun tools/track.mjs`. The [generator](../tools/track.mjs) checks both boundaries for intersections and refuses stale paths. It writes the road of each circuit to a file of its own in `logic/roads/`, and a packed copy for the page to `deck/roads/`. The page fetches the file of the chosen circuit and [gives it to the simulation](../deck/roads.js), alone and in a room. The [reader](../logic/src/course.rs) finds the same numbers in it as the generator wrote. `bun run test` checks geometry, grip over crests, lap timing, both cars in both sessions, resets and traffic passing a stationary player.

For a live check, run `FULL=1 bun run test:circuits` with the game open. This exercises the garage and both classes through the finish. The following checks use the same public keyboard and controller inputs as a player, with a test driver outside the game aiming for 97% of the guide speed. The controller run hides the guide.

```sh
for track in spa spielberg vegas; do
  TRIAL=1 bun tools/driver.mjs "http://127.0.0.1:8794/?track=$track" || exit 1
  PAD=1 TRIAL=1 bun tools/driver.mjs "http://127.0.0.1:8794/?track=$track" || exit 1
done
```
