<h1 align="center">Exact Racing</h1>
<p align="center">A free, open-source racing game in your browser. Twelve circuits, eleven of them measured from real survey data.</p>
<p align="center">
  <strong><a href="https://race.opencitystreets.com/">Race&nbsp;now</a></strong> ·
  <a href="#pick-a-circuit">Pick&nbsp;a&nbsp;circuit</a> ·
  <a href="#controls">Controls</a> ·
  <a href="#multiplayer">Multiplayer</a> ·
  <a href="#run-the-game-locally">Run&nbsp;it&nbsp;locally</a>
</p>

[![The Formula car at the foot of Eau Rouge, with three rivals ahead on the way up to Raidillon](docs/eau-rouge.webp)](https://race.opencitystreets.com/?track=spa)

There is nothing to install, and you need no account. Open [the game](https://race.opencitystreets.com/) on a computer or a phone, choose a circuit and a car, and press **Enter**. You race nineteen rivals in teams of two for two laps, drive alone against your own ghost, join a public race, or open a private room for up to 20 drivers. The garage lets you choose how many cars race, from 2 to 20, and your place on the grid.

The cars are not on rails. Each wheel has its own speed and grip, and the racing line gives advice but never steers. The same simulation runs in your browser and on the server that decides an online race.

## Pick a circuit

Select a picture to open that circuit. All of them run in their racing direction, on the main course and with the pits closed.

<table>
  <tr>
    <td valign="top" width="50%"><a href="https://race.opencitystreets.com/?track=spa"><img src="docs/circuits/spa.webp" alt="Four road cars on the way down to Eau Rouge, with Raidillon ahead"><br><strong>Spa-Francorchamps</strong></a> · 7.004 km<br>Use the nose camera through the compression at Eau Rouge and the blind crest at Raidillon.</td>
    <td valign="top" width="50%"><a href="https://race.opencitystreets.com/?track=monaco"><img src="docs/circuits/monaco.webp" alt="Four road cars beside the harbour of Monaco, below the houses and the mountain"><br><strong>Monaco</strong></a> · 3.337 km<br>Hold the throttle in the tunnel, then brake for the chicane in the bright light of the harbour.</td>
  </tr>
  <tr>
    <td valign="top" width="50%"><a href="https://race.opencitystreets.com/?track=vegas"><img src="docs/circuits/vegas.webp" alt="The lit hotels of the Strip at night"><br><strong>Las Vegas</strong></a> · 6.201 km<br>Race at night down the long straight to Turn 14, then brake hard between the walls.</td>
    <td valign="top" width="50%"><a href="https://race.opencitystreets.com/?track=silverstone"><img src="docs/circuits/silverstone.webp" alt="Road cars in a quick bend at Silverstone below white clouds"><br><strong>Silverstone</strong></a> · 5.891 km<br>Lift for Copse, then keep the car in balance through the quick bends from Maggotts to Chapel.</td>
  </tr>
  <tr>
    <td valign="top" width="50%"><a href="https://race.opencitystreets.com/?track=suzuka"><img src="docs/circuits/suzuka.webp" alt="The big wheel and the full stands of Suzuka near the end of the lap"><br><strong>Suzuka</strong></a> · 5.807 km<br>Find one rhythm for the S curves, then dive below your own lap behind Turn 9.</td>
    <td valign="top" width="50%"><a href="https://race.opencitystreets.com/?track=interlagos"><img src="docs/circuits/interlagos.webp" alt="The long back straight of Interlagos with São Paulo on the horizon"><br><strong>Interlagos</strong></a> · 4.309 km<br>Brake downhill for Turn 1, then hold the throttle from Junção up the long climb to the line.</td>
  </tr>
  <tr>
    <td valign="top" width="50%"><a href="https://race.opencitystreets.com/?track=austin"><img src="docs/circuits/austin.webp" alt="The start straight of Austin with the climb to Turn 1 ahead"><br><strong>Austin</strong></a> · 5.513 km<br>Climb to Turn 1, which you cannot see before you brake, and use the whole width of the road.</td>
    <td valign="top" width="50%"><a href="https://race.opencitystreets.com/?track=montreal"><img src="docs/circuits/montreal.webp" alt="The pit building of Montreal at the end of the lap"><br><strong>Montreal</strong></a> · 4.361 km<br>Brake late from the long straight into the last chicane and leave room for the wall at its exit.</td>
  </tr>
  <tr>
    <td valign="top" width="50%"><a href="https://race.opencitystreets.com/?track=monza"><img src="docs/circuits/monza.webp" alt="Four road cars at the bridge of the old oval, between the trees of the park"><br><strong>Monza</strong></a> · 5.793 km<br>Stay flat out between the old trees, then brake from top speed for the two chicanes.</td>
    <td valign="top" width="50%"><a href="https://race.opencitystreets.com/?track=miami"><img src="docs/circuits/miami.webp" alt="The full stand of the last corners, with the masts of the stadium behind it"><br><strong>Miami</strong></a> · 5.412 km<br>Creep through the chicane below the motorway, then hold the throttle down the long straight.</td>
  </tr>
  <tr>
    <td valign="top" width="50%"><a href="https://race.opencitystreets.com/?track=spielberg"><img src="docs/circuits/spielberg.webp" alt="The green hills of Styria behind the start of the climb to Turn 3"><br><strong>Red Bull Ring</strong></a> · 4.326 km<br>Brake uphill for Turn 3 and compare the downhill stop into Turn 4.</td>
    <td valign="top" width="50%"><a href="https://race.opencitystreets.com/?track=aurelia"><img src="docs/circuits/aurelia.webp" alt="A windmill and salt pans in evening light on the coast"><br><strong>Costa Aurelia</strong></a> · 2.402 km<br>Practise steering under braking on our own coastal circuit.</td>
  </tr>
</table>

The nine Grand Prix circuits use height surveys, air pictures and measured road edges. The [circuit notes](docs/circuits.md) name the source of each one, its accuracy and what we had to estimate. Costa Aurelia is a circuit of our own.

## Pick a car

| Car | What it is like |
| --- | --- |
| **Porsche 911 GT3** | It drives the rear wheels and has a large wing |
| **Porsche 911 GT3 Touring** | The GT3 without the large wing |
| **BMW M3 Competition** | A sedan that drives the rear wheels |
| **Mercedes-AMG G 63** | Tall and heavy. Brake earlier than in the other cars |
| **Formula** | The default car, an open-wheel racer of our own |

In the [garage](docs/garage.jpg), use the row of track maps or the left and right arrow keys to change the circuit. The [arrow beside the name of the car](docs/road-cars.jpg) opens the other road cars. Drag the car or press **A** and **D** to [look at it](docs/vehicles.md) from every side.

**Race** puts you at the back of a grid of twenty. You choose how many cars race, where you start, and how well your rivals drive. The cars drive in teams of two. They always have the same car as you.

| Rivals | How they drive | Time behind the reference driver |
| --- | --- | ---: |
| **Rookie** | They brake early, use part of the road and make mistakes | 19 to 23% |
| **Club** | The usual choice. Quicker in the bends, with half as many mistakes | 8 to 12% |
| **Pro** | They drive the whole racing line without mistakes | 2 to 6% |
| **Elite** | The first of them drives as fast as the reference driver in [Telemetry](docs/telemetry.md) | 0 to 2% |

No level gives the rivals more power, more grip or a push when they fall behind. The [notes on the rivals](docs/rivals.md) show how we measured them. After a win the finish screen offers the next level, and after a place in the last quarter an easier one.

**Time trial** gives you the circuit to yourself. Both sessions begin with a standing start and time three sectors in each lap.

The garage opens at **Spa-Francorchamps** with **Formula** and **two laps** selected. Use the **−** and **+** beside Start to choose 1 to 10 laps. The garage remembers the distance for solo races and time trials. Personal bests and ghosts match that distance. Multiplayer stays at two laps.

## Drive the first corner

![Formula arriving too fast for the first corner, with red markers falling away to yellow](docs/first-corner.jpg)

**You steer and operate both pedals.** Hold your starting lane while the cars beside you accelerate. When there is space, move left for the first right turn and use the distance boards to judge your braking point. You can start steering right while you slow down. Ease off the brakes to tighten the turn, then build throttle as you unwind the wheel. Allow more braking distance in the road cars, especially the G 63. If you enter too fast, the front tyres can run out of grip and carry you wide.

Each panel pivots around its own trailing edge. A steep red panel calls for heavy braking. Ease off through yellow. Flat green means the guide sees no immediate need to brake. The first panel that is no longer green marks the place for the whole brake. The dash shows the target speed just ahead on the planned path. If you run wide or arrive sideways, you may need to slow down further. Press G twice to hide both the markers and the target. The controls stay the same.

## Controls

| Action | Input |
| --- | --- |
| Accelerate, brake, steer | W, S, A, D or arrow keys. Space also brakes |
| Open Controls | K or the gamepad icon in the garage or pause menu |
| Controller | Left stick to steer, right stick to look, analogue triggers for the pedals |
| Touch | In Analog, slide your left thumb sideways to steer. Slide your right thumb up for gas or down to brake |
| Select reverse or drive | Stop, press V or tap the direction button, then use the accelerator |
| Start or resume | Enter |
| Pause, change settings or recover the car | Escape |
| Rewind the race | R |
| Restart | Shift+R |
| Cycle through chase, nose and cockpit views | C |
| Rear view | Hold Q |
| Full line, corners, off | G |
| Show or hide your ghost | H, or the Ghost button in the garage or pause menu |
| Gear up, gear down | E, F with **Gears** set to Manual. Touch screens show two paddles |
| Show or hide live tyres | T |
| Open telemetry on the finish screen | T, or the Telemetry button |

**Aids** in the garage has three levels. Standard gives full ABS, traction and stability control, and it is the best choice for a keyboard. Sport lets the wheels slip more before it helps. Off lets them lock and spin. **Gears** selects an automatic or a manual gearbox. Your choices stay in this browser, also the one for the rivals. Online races use Standard and Automatic for every driver. See [how the car works](docs/handling.md#the-current-car).

**Rewind** helps after a mistake. When you crash, spin or run off the track, a short note shows the key. Press R, tap the note, or press Circle or B on a controller. The whole race goes back to the last calm place on the road, with the clock, your tyres and your rivals. Press again to go back further, up to about 20 seconds. The note leaves when you drive on normally. Set **Rewind** to Off in the pause menu to hide the note. R then restarts the race. An online race has no rewind.

**Watch a run** starts the demonstration driver. Press a driving key or tap **Take control** to drive from that point. To set a personal best, drive from the start without using **Recover car**. You can rewind as often as you like. Records are separate for each circuit, car, session, lap count and starting position. A change to the car model starts new records. Runs from an earlier car stay in Race history with their replays, marked **Earlier car**. Green sector times on the finish screen identify the quicker lap through each section.

Chase view sits low behind the car. The car turns first and the camera follows with a level horizon. The lens widens with speed, and a little less from the driver's seat. With reduced motion the lens stays fixed. **Motion blur** in the pause menu can be off, low or full. It starts low on a computer and off on a phone or with reduced motion. Press **C** twice to enter the [Formula cockpit](docs/formula-cockpit.jpg) or the road car's cabin. The shift lights follow engine speed, and the mirrors show the cars behind you. Hold **Q** for a full rear view. On touch screens use the camera button at the top right.

### PlayStation and Xbox

Pair your controller in your device's Bluetooth settings or connect it by USB. With the game in front, press a button to wake the controller. Open **Controls > Gamepad** to check steering and trigger movement. The browser needs to expose the standard gamepad layout. Where vibration is available you can turn feedback on or off. It follows the wheels that you see: a kerb on the left shakes the left hand, first for the front wheel and then for the rear one. Gravel, impacts, gear changes and sliding tyres have their own feel. A controller with motors in its triggers also pulses the brake when a wheel locks and the throttle when one spins.

| Action | PlayStation | Xbox |
| --- | --- | --- |
| Steer / look around | Left / right stick | Left / right stick |
| Gas / brake | R2 / L2 | RT / LT |
| Rear view / switch camera | Hold L1 / tap R1 | Hold LB / tap RB |
| Change guide / reverse at a stop | Square / Triangle | X / Y |
| Gear up / gear down with manual gears | R1 / L1 | RB / LB |
| Camera / rear view with manual gears | D-pad up / hold D-pad down | D-pad up / hold D-pad down |
| Rewind the race | Circle | B |
| Pause or resume | Options | Menu |
| Navigate / select / back in a menu | D-pad / Cross / Circle | D-pad / A / B |

### Phone

**Race on your phone.** Turn the phone sideways for **Analog**. Place one thumb anywhere on each side of the road. Slide your left thumb sideways to steer. Slide your right thumb up for gas or down to brake. The farther you slide, the stronger the input. Return to where you started or lift that thumb to straighten the wheel or coast. You can lift and reposition one thumb while the other keeps driving.

In landscape Analog mode, the corner hints fade on your first touch or just after the start. The blue gauge below your speed shows steering. The gauge beside your gear rises in green for gas and drops in red for braking. When stopped, tap **Reverse** near the camera button to back up.

**Controls > Touch** lets you choose Analog, Buttons, Wheel or Tilt. The game remembers your choice of Analog, Buttons or Wheel across rotations and visits. With Buttons, Wheel or Tilt, slide between the pedals and drag on the right side of the road to look around. For Tilt, hold your phone steady as you grant motion access. Tap the wheel to recenter or drag it to switch to Wheel.

**Use your phone as a controller.** On the race screen open **Controls > Phone** and scan the QR code. Alternatively, open [the controller](https://race.opencitystreets.com/controller/) on your phone, enter the six digits and confirm that the numbers match on both screens. Keep the game in front and the controller open. Use the phone to choose a session and drive with touch or tilt. Tap **Map** to follow the field. Pairing works for guests. Disconnect from either screen and request a new code to switch phones.

## Multiplayer

Open **Multiplayer** in the garage and choose **Join public race**. You get a seat in the next open four-car race. If you’re first, your car and circuit set the two-lap race for everyone. You can press **Ready to race** while you wait. The race starts once at least two drivers are in the room and everyone is ready.

For an invite-only race, choose **Create private room**. Share the invite link or seven-character code with friends. Anyone with the link or code can join, even if they picked a different track. Public matchmaking skips private rooms.

Private rooms have **20 starting places**, including yours. As host, choose a circuit from the list or browse with the arrows. Use **−** and **+** beside Rookie, Club, Pro or Elite to mix AI drivers. **Fill** adds that difficulty to every open seat. **Clear AI** removes all computer drivers. Leave a seat open for each friend you want to invite.

Drag a driver to change their starting position, or use the up and down buttons. On a phone, drag the dotted grip beside the position number. Hold near the top or bottom of the list to scroll. Moving the host keeps them in charge. Everyone sees the new order and must ready up again after an edit. With at least two cars on the grid, the lights start as soon as all human drivers are ready.

The host's garage car sets the model for the whole grid. The room runs the same [physics](logic/src/field.rs) as the local game, including two-sided collisions. Your browser predicts movement while controls travel to the room. The server times the sector crossings and determines the result. The guide never operates the controls.

Escape opens settings and brakes your car while the others continue racing. After a disconnect, use the same browser or account and the original code to reclaim your seat within two minutes in a private race or 15 seconds in a public race. Leaving the race retires the car.

An occupied private room stays open. When everyone leaves, the room keeps its setup for ten minutes. If the code has expired, open the invite or enter the code and press **Join**, then **Renew room**. Anyone with the code can start a fresh private room this way. Friends can use the same link.

After the first finish the remaining drivers have 90 seconds to complete their laps, with a 20-minute limit for the race. At the results screen the remaining drivers can choose **Ready for rematch**. Online races are saved separately from solo records. Use **Race history** in the garage to watch a finished multiplayer race from your own car.

### Voice chat

When voice is available, open **Voice chat** in a public or private room. Choose **Join with mic** to talk or **Listen only** to hear the room without giving microphone access. Guests can join too. Everyone who joins can hear each other at any distance, from the lobby through the race, results and rematches. Voice starts off and stays out of recordings and replays.

Tap the microphone on track or press **.** to mute or unmute yourself. When muted, hold **.** to talk and release it to mute again. The name under the microphone tells you who’s speaking. The engine gets quieter while another driver speaks.

Open **Voice chat** from the race menu to see who’s listening, mute a driver or leave voice without leaving the race. Muting a driver cuts audio both ways and this browser remembers your choice. You can report someone you’ve heard after muting them. Leaving the room or reloading the page turns voice off.

Guests get a random name that stays in this browser. Open the driver icon to use your Play the 6ix / Open City Streets account, reserve a username or back up your races. After signing in you can add this device's guest races from **Driver profile**. Each account has its own local copy and private backup. Sign in on another device to see results and load recordings on demand.

## Race your ghost

Finish a race or time trial you drove from the start without using **Recover car**. If you rewind, the ghost and replay follow the route you kept. The next time you start with the same car, circuit, session, lap count and grid slot, the [translucent car](docs/ghost.jpg) follows your quickest recorded run. Its cyan diamond on the map stays visible even when the car is out of sight. The gap measures how much earlier or later you reached the same point on the same lap. A green minus means you’re ahead. An orange plus means you’re behind. Passing through the ghost has no effect on either car.

Open [Race history](docs/history.jpg) from the garage or the finish screen. Each model has separate records and ghosts. Earlier GT recordings still use the Vector GT. Choose **Race this ghost** to challenge a particular result, including a slower one. Retries keep that choice until you return to the garage. **Replay** plays the saved field at half, normal or double speed. Drag the timeline or press the left and right arrows to move five seconds at a time. Press C to change cameras and Escape to return to the results.

For older solo results without a recording, choose **Race estimated ghost**. The ghost follows a simulated line and matches your saved sector times, or just your finish time if that’s all the game saved. It appears as **Est. ghost** while you race. The estimate stays separate from your records, replays and telemetry.

Every race or time trial you finish saves a replay. If you use **Recover car** or take over a running demo, **Race history** marks the run as assisted. You can watch it from the start and review its telemetry. It won’t set a personal best or become a raceable ghost. Watching a demo to the end, restarting or leaving early creates no result.

The small numbers under lap and sector times compare the selected run with your previous unassisted finish for that car, circuit and session. **Export CSV** downloads the filtered results. Earlier personal bests appear as time-only entries.

Guest recordings stay in this browser at this game address. Clearing site data removes them. To move earlier races from the Mac build, open **Profile** then **Move races between devices** and **Save file**. On the racing site sign in and use **Import file** in the same panel. This carries the replays as well as the results. Check the backup status before clearing browser storage.

## Telemetry

![Two laps of Spa compared against the reference driver](docs/telemetry.jpg)

Press **T** on the finish screen, or select a run in Race history and choose **Telemetry**. The screen compares one of your laps with a second lap over the same metres of track. The second lap is the **Reference driver** by default. That is a full simulated lap in the same car on the same circuit, so it has pedals, slip and tyre temperatures, not only a speed. You can also choose your other lap or your personal best.

The map shows where you gain and lose time. **Where the time goes** names the most expensive corners and gives the cause of each loss. Choose a corner to zoom the map and the charts to it and see both driving lines. [The telemetry notes](docs/telemetry.md) describe every channel, the controls and the CSV export.

## Sound

The browser computes the sound while you drive, in its audio thread. Each engine has its own firing order, pipes, intake and gears. Each tyre has its own voice: it sings before it slides, rattles over the teeth of a kerb at their true rate and throws stones against the floor. The front axle meets a kerb first and the rear axle follows a wheelbase later. A compression makes the road roar through the shell of the car, a crest makes it quiet, and the brakes growl and knock when the electronics hold them at the limit. Pit walls, bridges, woods and the crowd change what you hear, and a rival passes with distance, direction and Doppler. The [mix](deck/sound/mix.js) reads one row of numbers per picture. Only the [voices of the crowd](deck/credits.txt) are recordings.

## Run the game locally

You need Git, [Bun](https://bun.sh/) and Rust via [rustup](https://rustup.rs/). The game is built with [Exact](https://github.com/expo/exact), an open-source engine. Follow the [Exact prerequisites](https://github.com/expo/exact/tree/e1d19108811792027266e7184f8c1d5321cf5aea#quick-start) for your platform, and use the revision below. Local play needs no sign-in, no Cloudflare account and no map API key.

```sh
git clone https://github.com/rami-maalouf/exact-racing.git
git clone https://github.com/expo/exact.git expo-exact
cd expo-exact
git checkout --detach e1d19108811792027266e7184f8c1d5321cf5aea
bun scripts/exact.mjs setup
cd ../exact-racing
export EXACT="$PWD/../expo-exact"
bun install --frozen-lockfile
bun exact.mjs --help
./play
```

`bun exact.mjs --help` links the engine into `.exact/checkout`. The build needs this link, so run it once before the first build. `./play` builds the game when something has changed and opens [the local game](http://127.0.0.1:8794/). Use `./play --no-open` to keep it in the terminal. Your browser needs WebGL 2. The multiplayer rooms run on a separate server, whose code is in [Open City Streets](https://github.com/rami-maalouf/open-city-streets/blob/main/hosting/README.md#running-the-racing-site).

The [development notes](docs/development.md) list every check, and explain how to change a circuit.

### iPhone prototype

On a Mac with Xcode, follow the setup above through `bun exact.mjs --help`. Run `bun run ios` to build and install Exact Racing on the iPhone 17 simulator. Open Exact Racing from its Home Screen. Use `bun run ios --device --phone "My iPhone"` for a paired iPhone with Developer Mode and an Apple development profile covering `com.exact.racing`. For an archive that another service can sign, run `bun run ios --device --archive ExactRacing.ipa --unsigned`.

The native Exact host loads the bundled game in WebKit. The Three.js renderer and the Rust simulation compiled to WebAssembly run locally, including on the first launch. Races and time trials use the Formula teams and four road car choices. The prototype leaves out the fan-made character models and hides sign-in, multiplayer and phone pairing. Your web account and Safari history stay separate.

`bun run test:mobile` stages the same local files and tests the garage, driving, camera, pause, rotation and a full grid in WebKit with external requests blocked. The app shell lives in `mobile/`. The build stages a separate Exact project under `target/` for each iOS target.

## How the driving works

The [Exact simulation](logic/src/lib.rs) samples controls 60 times a second. It integrates [vehicle motion](logic/src/vehicle.rs) and resolves [contacts](logic/src/contact.rs) four times per tick. Each wheel has its own speed, so it can lock or spin. Each tyre divides the grip it has between turning and braking or accelerating. Weight transfer, downforce, temperature, wear and the surface under that wheel affect the amount available. The car can travel sideways while its nose rotates. Steering unwinds when released, with no correction toward a path.

With Standard aids all cars have braking, traction and stability assistance. The [road car tests](docs/handling.md#road-cars) cover standing starts, stopping, short steering inputs and stability on a sloping grid. When you [brake mid-corner](docs/handling.md#braking-mid-corner), the inside rear tyre can take more braking load and the outside front can ease off to keep the car turning. If the rear slides, the outside front brake helps catch it. [Steering travel](docs/handling.md#turning-as-speed-falls) increases as you slow down. [Power on exit](docs/handling.md#power-on-exit) builds gradually at low speeds, rises and falls with revs in each gear and backs off as the rear tyres slide. These systems work with the racing line visible or hidden.

The [collision solver](logic/src/contact.rs) clips two oriented vehicle outlines, then applies normal and friction impulses at the contact points. Hit a rival squarely from behind and you can push them forward. [Clip a rear corner](docs/contact.jpg) and the offset force can rotate both cars. The same vehicles keep racing after contact, and the opponents can reverse to rejoin. On Costa Aurelia, kerbs begin 7.5 m from track centre, the painted shoulder starts at 8.8 m, gravel starts at 9.4 m and the steel barrier sits at 11.9 m. Each Grand Prix circuit has separate left and right [barrier and runoff profiles](deck/gp.js) that change along the lap.

An [offline solver](tools/apex.py) computes a dry line for each model across the entire lap of each circuit. The [planner](logic/src/line.rs) works backwards from bends to reserve braking distance, then forwards to account for acceleration. The road car plans reserve braking and turning grip together. The lateral reserve increases with load transfer, so the G 63 brakes earlier than the Porsche. The road car profiles of the rivals hold back 7.5% of available braking force. The [guide](logic/src/advice.rs) does not hold it back: it goes backwards from the same speed in the bend with the whole pedal, so [it brakes later than the rivals of most cars](docs/handling.md#where-the-guide-brakes). It combines this speed profile with the driver's actual speed and pedal input. The display hides markers obscured by cars. It does not re-plan an overtake. The reference is a deterministic estimate for a clear lap, without a learned model or a guarantee of a global optimum.

### Checks and limits

From 200 km/h, Formula stops in 67.27 m on asphalt. The original Vector GT takes 100.10 m on asphalt and 142.79 m on uniform gravel. These figures cover the two original fictional cars. See the [road car reference runs](docs/handling.md#road-cars) for the four real-world models. [Public data](docs/handling.md#braking-and-turning-references) informed braking strength and provided a check on lateral loads. [Recorded player inputs](docs/handling.md#replaying-player-telemetry) exposed a weakness in partial braking and let us check the response to rapid changes in steering and throttle.

Cars follow the road surface. Gradient and crossfall affect acceleration, and crests and compressions change normal load. Contacts use rigid rectangles in plan view. The body pitches, rolls and heaves on its springs. The simulation has no suspension travel for a single wheel. The picture derives it from the kerbs, seams and stones under each tyre ([ride](deck/ride.js)). Individual wheel impacts, rollovers, deformation, tyre pressure, fuel, weather and damage are outside this model. The [coastal road](deck/surface.js), [Grand Prix roads](deck/circuits/road.js), [smoke, dust and tyre marks](deck/traces.js), [shadows](deck/shadows.js) and [sound](deck/sound.js) render the simulation's output.

### Reference notes

In the [ChronoRush footage](https://x.com/chronorushfr/status/2134367657181012290), watch the tyre traces during the slides around 12 and 22 seconds. Here each of the four wheels leaves its own trace when it slips. The [3D line reference](https://media.contentapi.ea.com/content/dam/eacom/ea-accessibility/f1-25/common/drl-3d.png) and [Gran Turismo braking aids](https://www.gran-turismo.com/us/gt7/apex/how_to_get_started/using_driver_assistance/02) informed the visual cues. The original [Formula Racer post](https://x.com/mindblown_ai/status/2134459280837288244) was unavailable for a direct comparison of its handling. The [later video](https://x.com/mindblown_ai/status/2134706705782943940) led to a [full-throttle gravel test](docs/gravel-runoff.md). Both cars now slow down in the runoff, losing more time with four tyres in gravel than with two.

Useful technical background includes [planar vehicle motion](https://www.mathworks.com/help/vdynblks/ref/vehiclebody3dof.html), [Project Chrono's tyre models](https://api.projectchrono.org/wheeled_tire.html), [TUM's trajectory planning](https://github.com/TUMFTM/global_racetrajectory_optimization), [Box2D contact manifolds](https://box2d.org/documentation/md_simulation.html) and [collision impulses and friction](https://gafferongames.com/post/collision_response_and_coulomb_friction/). This game implements its own simplified models.

## Data and credits

See the [vehicle and circuit data credits](deck/credits.txt), [centreline licence](deck/survey/geometry-license.txt), [licence of the people](deck/crowd/rocketbox-license.txt), [scenery credits](deck/coast/credits.txt), [sky credits](deck/sky/credits.txt), [Archivo](deck/archivo-license.txt) and [Anton](deck/anton-license.txt) licences. The build copies the Three.js licence alongside the bundled library. The [meshoptimizer decoder](deck/meshopt-license.txt) is bundled for offline use.

The city game [Open City Streets](https://github.com/rami-maalouf/open-city-streets) shares the road cars and the driver accounts with this one.

### Character model credits

Thanks to the artists who made it possible to race these *Cars* characters together.

| Character | 3D artist | Original model |
| --- | --- | --- |
| Lightning McQueen | [Tri-Core Studio](https://tricorestudio.gumroad.com/) | [Lightning McQueen 3d model (Unrigged)](https://tricorestudio.gumroad.com/l/cohfck) |
| Jackson Storm | [Kreanym](https://sketchfab.com/kreanym) | [Cars 3: Jackson Storm](https://sketchfab.com/3d-models/cars-3-jackson-storm-376a9117f2c24cc0a0f4be922732f595) |
| Tow Mater | [kisterstudio](https://blendswap.com/profile/10812), original rig by [antonvdh](https://blendswap.com/profile/21569) | [TOW MATER from CARS](https://blendswap.com/blend/17496) |
| DJ | [Dazzleblaze](https://sketchfab.com/Dazzleblaze19) | [DJ cars](https://sketchfab.com/3d-models/dj-cars-204384c8084c4467bb02c268fa10eb1f) |

The [full credits](deck/credits.txt) cover all 16 character models, their sources, licence notices and the changes made for the game.

## License

The [MIT License](LICENSE) covers the original software and documentation, including commercial reuse. Include the copyright and license notice with copies or substantial portions. Third-party character models, map data, fonts, people, sounds and scenery keep their own terms. See the [credits](deck/credits.txt) before reusing these assets. The road, land and buildings of Interlagos stay under [CC BY-SA 4.0](deck/survey/interlagos-license.txt), and `deck/survey/silverstone-map.js` is available under the Open Database License.
