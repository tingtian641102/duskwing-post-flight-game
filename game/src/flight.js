// flight.js — aircraft state, flight model, mission phases, scoring.
import { terrainHeight, onRunway, RINGS, DROPS, FUEL_CANS, resetCourse } from './world.js';
import { sfx } from './audio.js';

export const PHASES = ['takeoff', 'rings', 'drops', 'landing', 'won', 'crashed'];
export const PAR_TIME = 360;          // beat the dusk countdown
export const GOLD_SCORE = 6700;       // gold-medal target (grade S)
export const plane = {};
export const game = {};
export function resetGame() {
  resetCourse();
  Object.assign(plane, {
    x: 0, y: 6, z: -190, heading: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0, vy: 0, airborne: false, prop: 0,
  });
  Object.assign(game, {
    phase: 'takeoff', ringIdx: 0, dropIdx: 0, crates: 3, falling: [],
    fuel: 100, hull: 100, score: 0, time: 0, boost: 100, boosting: false, message: '', messageT: 0,
    banner: '', bannerSub: '', bannerT: 0, wind: 0, gust: 0, stallWarned: 0,
    result: null, shake: 0, trail: [], ringFx: null,
  });
}
resetGame();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function say(msg) { game.message = msg; game.messageT = 4.2; }
export function banner(title, sub) { game.banner = title; game.bannerSub = sub; game.bannerT = 3.4; }

export function target() {
  if (game.phase === 'rings') { const r = RINGS[game.ringIdx]; return r && { ...r, label: 'Sky-ring ' + (game.ringIdx + 1) + ' / ' + RINGS.length }; }
  if (game.phase === 'drops') { const d = DROPS[game.dropIdx]; return d && { x: d.x, y: terrainHeight(d.x, d.z) + 30, z: d.z, label: 'Deliver to ' + d.name }; }
  if (game.phase === 'landing') return { x: 0, y: 40, z: 60, label: 'Land at Emberfield' };
  if (game.phase === 'takeoff') return { x: 0, y: 60, z: 700, label: 'Take off — full throttle (Shift)' };
  return null;
}

export function dropCrate() {
  if (game.phase !== 'drops' || game.crates <= 0 || !plane.airborne) return;
  game.crates--;
  const f = forward();
  game.falling.push({ x: plane.x, y: plane.y - 4, z: plane.z, vx: f.x * plane.speed * 0.45, vz: f.z * plane.speed * 0.45, vy: 0, open: 0 });
  sfx.drop(); say('Mail away! Watch the parachute…');
}
export function forward() {
  return { x: Math.sin(plane.heading) * Math.cos(plane.pitch), y: Math.sin(plane.pitch), z: Math.cos(plane.heading) * Math.cos(plane.pitch) };
}

function crash(reason) {
  game.phase = 'crashed'; game.result = { reason }; game.shake = 1.4; sfx.thud();
}
function win() {
  game.phase = 'won';
  const timeBonus = Math.max(0, Math.round((PAR_TIME - game.time) * 7.2));
  const fuelBonus = Math.round(game.fuel * 9), hullBonus = Math.round(game.hull * 7);
  game.score += 1200 + timeBonus + fuelBonus + hullBonus;
  const grade = game.score >= 6700 ? 'S' : game.score >= 5600 ? 'A' : game.score >= 4300 ? 'B' : 'C';
  game.result = { grade, timeBonus, fuelBonus, hullBonus, gold: game.score >= GOLD_SCORE, parLeft: Math.round(PAR_TIME - game.time) };
  banner('MAIL DELIVERED', 'The Ember Isles sleep easy tonight');
  sfx.fanfare();
}

export function stepFlight(dt, input) {
  if (game.phase === 'won' || game.phase === 'crashed') {
    plane.speed = Math.max(0, plane.speed - 30 * dt);
    const f = forward(); plane.x += f.x * plane.speed * dt; plane.z += f.z * plane.speed * dt;
    plane.roll *= 0.98; plane.pitch *= 0.98;
    return;
  }
  game.time += dt;
  game.messageT = Math.max(0, game.messageT - dt);
  game.bannerT = Math.max(0, game.bannerT - dt);
  game.shake = Math.max(0, game.shake - dt * 1.6);
  if (game.ringFx) { game.ringFx.t += dt; if (game.ringFx.t > 1.4) game.ringFx = null; }
  // evening crosswind, stronger on the way home
  game.gust = Math.sin(game.time * 0.7) * Math.sin(game.time * 0.23 + 2);
  game.wind = (game.phase === 'landing' ? 4.5 : 2.5) * game.gust;

  if (input.throttleUp) plane.throttle = clamp(plane.throttle + dt * 0.55, 0, 1);
  if (input.throttleDown) plane.throttle = clamp(plane.throttle - dt * 0.7, 0, 1);
  game.boosting = !!(input.boost && plane.airborne && game.boost > 1 && game.fuel > 0);
  if (game.boosting) { game.boost = Math.max(0, game.boost - dt * 26); plane.throttle = clamp(plane.throttle + dt * 1.6, 0, 1); }
  else game.boost = Math.min(100, game.boost + dt * (plane.airborne ? 7.5 : 16));

  const ground = Math.max(terrainHeight(plane.x, plane.z), 0);
  const agl = plane.y - ground;
  // pitch & roll answer at every speed, softer when slow
  const authority = clamp(plane.speed / 85, 0.25, 1);
  const targetRoll = input.roll * 0.95;
  plane.roll += (targetRoll - plane.roll) * Math.min(1, dt * 3.4);
  if (plane.airborne || plane.speed > 52) {
    plane.pitch = clamp(plane.pitch + input.pitch * dt * 0.62 * authority, -0.62, 0.55);
    if (!input.pitch) plane.pitch += (0 - plane.pitch) * dt * 0.35;
  }
  if (plane.airborne) plane.heading += Math.sin(plane.roll) * dt * (52 / Math.max(plane.speed, 40)) * 1.15;

  // energy: throttle pushes, climb and drag bleed, dive pays back
  const thrust = (plane.throttle * 46 + (game.boosting ? 30 : 0)) * (game.fuel > 0 ? 1 : 0);
  const drag = plane.speed * plane.speed * 0.0026 + Math.abs(plane.roll) * 4;
  plane.speed = clamp(plane.speed + (thrust - drag - Math.sin(plane.pitch) * 34) * dt, 0, game.boosting ? 205 : 178);
  if (plane.throttle > 0.02 && game.fuel > 0) game.fuel = Math.max(0, game.fuel - dt * (0.08 + plane.throttle * 0.27 + (game.boosting ? 0.22 : 0)));

  const stalled = plane.airborne && plane.speed < 54;
  if (stalled) {
    plane.pitch = clamp(plane.pitch - dt * 0.55, -0.7, 0.55);
    game.shake = Math.max(game.shake, 0.35);
    if (game.time - game.stallWarned > 1.6) { sfx.stall(); say('⚠ STALL — nose down, add throttle!'); game.stallWarned = game.time; }
  }
  const lift = plane.airborne ? clamp((plane.speed - 40) / 45, 0, 1) : (plane.speed > 62 && plane.pitch > 0.04 ? 1 : 0);
  const f = forward();
  plane.vy = f.y * plane.speed * 0.72 - (1 - lift) * (plane.airborne ? 17 : 0);
  plane.x += (f.x * plane.speed + game.wind) * dt;
  plane.z += f.z * plane.speed * dt;
  plane.y += plane.vy * dt;
  plane.prop += dt * (4 + plane.throttle * 46);

  // wingtip trail memory
  game.trail.push({ x: plane.x, y: plane.y, z: plane.z, roll: plane.roll, h: plane.heading });
  if (game.trail.length > 46) game.trail.shift();

  const newGround = Math.max(terrainHeight(plane.x, plane.z), 0);
  if (!plane.airborne) {
    plane.y = newGround + 5;
    if (plane.speed > 64 && plane.pitch > 0.05) {
      plane.airborne = true;
      if (game.phase === 'takeoff') {
        game.phase = 'rings';
        banner('SORTIE I — THE SKY-RINGS', 'Thread all eight golden rings');
        say('Airborne! Follow the golden beacon.');
      }
    }
    if (!onRunway(plane.x, plane.z) && plane.speed > 38 && newGround > 8) crash('You ran off the field into the pines.');
  } else if (plane.y <= newGround + 7 && plane.vy < 2) {
    plane.y = newGround + 5;
    const sink = -plane.vy, aligned = Math.abs(Math.sin(plane.heading)) < 0.34;
    if (onRunway(plane.x, plane.z) && aligned && plane.speed < 105 && sink < 17 && Math.abs(plane.roll) < 0.4) {
      plane.airborne = false; plane.pitch = 0; plane.roll = 0;
      sfx.thud();
      if (game.phase === 'landing') { win(); }
      else { say('Touchdown at Emberfield — throttle up to fly again.'); game.hull = Math.min(100, game.hull + 12); game.fuel = Math.min(100, game.fuel + 25); }
    } else if (newGround <= 0.5) crash('You ditched in the Ember Sea. The mail is soggy.');
    else if (sink > 26 || plane.speed > 125) crash('Too fast, too steep — the hillside won.');
    else {
      game.hull -= 18; game.shake = 1; sfx.thud();
      plane.y = newGround + 26; plane.pitch = Math.max(plane.pitch, 0.12); plane.speed *= 0.82;
      say('Hull scraped! (' + Math.round(game.hull) + '% left)');
      if (game.hull <= 0) crash('The old girl broke up on the rocks.');
    }
  }
  plane.y = Math.min(plane.y, 980);

  // rings: pass near the centre while crossing its plane
  if (game.phase === 'rings') {
    const r = RINGS[game.ringIdx];
    const d = Math.hypot(plane.x - r.x, plane.y - r.y, plane.z - r.z);
    if (d < r.r * 0.92) {
      r.done = true;
      const centre = Math.round(520 * (1 - d / (r.r * 0.92)) + 300);
      game.score += centre; sfx.ring(game.ringIdx);
      game.ringFx = { x: r.x, y: r.y, z: r.z, r: r.r, t: 0, pts: centre }; game.shake = Math.max(game.shake, 0.12);
      game.ringIdx++;
      if (game.ringIdx >= RINGS.length) {
        game.phase = 'drops';
        banner('SORTIE II — VILLAGE POST', 'Press SPACE over each lit village to drop the mail');
      } else say('Ring ' + game.ringIdx + ' of ' + RINGS.length + ' — +' + centre + ' pts');
    }
  }
  for (const can of FUEL_CANS) {
    if (!can.taken && Math.hypot(plane.x - can.x, plane.y - can.y, plane.z - can.z) < 55) {
      can.taken = true; game.fuel = Math.min(100, game.fuel + 38); game.score += 150;
      sfx.fuel(); say('Fuel canister caught! +38% fuel');
    }
  }
  // falling mail
  for (const c of game.falling) {
    c.open = Math.min(1, c.open + dt * 1.6);
    c.vy = Math.max(c.vy - 30 * dt, -13 - (1 - c.open) * 30);
    c.vx *= (1 - dt * 0.7); c.vz *= (1 - dt * 0.7);
    c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt;
    const g = Math.max(terrainHeight(c.x, c.z), 0);
    if (c.y <= g + 2 && !c.landed) {
      c.landed = true; c.y = g + 2;
      const d = DROPS[game.dropIdx];
      if (d) {
        const dist = Math.hypot(c.x - d.x, c.z - d.z);
        if (dist < 300) {
          d.done = true;
          const pts = Math.round(900 - dist * 1.8);
          game.score += Math.max(pts, 320); sfx.delivered();
          say('Delivered to ' + d.name + '! +' + Math.max(pts, 320) + ' pts');
          game.dropIdx++;
          if (game.dropIdx >= DROPS.length) {
            game.phase = 'landing';
            banner('SORTIE III — HOME BEFORE DARK', 'Crosswind rising — land gently on the lit runway');
          }
        } else say('The crate landed ' + Math.round(dist) + 'm from ' + d.name + '… ' + game.crates + ' crates left. Circle back!');
        if (!d.done && game.crates <= 0 && game.falling.every(k => k.landed)) {
          say('Out of crates — the village will wait. Head home and land.');
          game.phase = 'landing';
          banner('SORTIE III — HOME BEFORE DARK', 'Land gently on the lit runway');
        }
      }
    }
  }
  game.falling = game.falling.filter(c => !c.landed || game.time % 1 < 2);
}
export function headingDeg() {
  return ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
}
