# Duskwing Post — an Ember Isles flight game

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/tingtian641102/duskwing-post-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/tingtian641102/duskwing-post-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A complete, original flight game in plain static files (`game/index.html` + ES
modules, no build step, no network). True-3D WebGL renderer written from
scratch for this entry (no library): vertex-coloured terrain mesh, sea,
pine forests, villages, golden sky-gates and a modelled mail plane in a
chase view, all geometry generated in code. Open it in a desktop browser, or run
`node serve.ts` and visit http://localhost:8080.

## The morning mail run

You fly the teal-and-brass mail plane over a low-poly 3D archipelago in bright
morning light, in a chase view with a full instrument panel: altitude, airspeed,
heading compass, artificial horizon, fuel, hull, boost meter, throttle lever
and a heading-up radar minimap all live. A dusk countdown pays a time bonus;
6,700 points earns the gold medal.

1. **Sortie I — Sky-gates.** Take off from Emberfield's runway and thread eight
   grand golden gates (numbered, chevron-ringed) over islands, villages and
   pine forests. Dead-centre passes pay the most; red canisters refuel you.
2. **Sortie II — Village post.** Drop parachute mail crates (Space) onto three
   lit villages. Crates drift with your speed and the wind, so lead the target.
3. **Sortie III — Home before dark.** A crosswind rises. Land slow, flat and
   straight on the runway to finish; fuel, hull, time and accuracy set your
   S/A/B/C grade.

Throttle discipline matters: below 54 knots she stalls, climbs bleed speed,
dives pay it back, and the tank only stretches if you fly gently. Hull scrapes,
water ditchings and hillside arrivals all end the run with their own verdict.

Controls: Shift/Ctrl throttle · WASD/arrows pitch & bank · mouse gentle
steering · Space drop mail · B boost (meter refills in flight) · P pause · M mute. Synthesized WebAudio engine,
wind and chimes; original generated title art.

## Screenshots

`screenshots/01-rings.jpg` boosting through the first grand sky-gate · `02-title.jpg` title ·
`03-mail-drop.jpg` parachute delivery · `04-landing.jpg` final approach.
All real renders, 1280×800.

MIT licensed. Built in-session for the make.fun bounty
"Make the best flight game" (best-flight-game-20261219-1200).
