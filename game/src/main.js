// main.js — input, HUD wiring, screens, game loop, screenshot presets.
import { plane, game, resetGame, stepFlight, dropCrate, target, headingDeg, banner, say, PAR_TIME, GOLD_SCORE } from './flight.js';
import { terrainHeight } from './world.js';
import { render, resize, snapCamera } from './render.js';
import { RINGS, DROPS } from './world.js';
import { initAudio, setEngine, sfx, toggleMute } from './audio.js';

const $ = id => document.getElementById(id);
const canvas = $('scene'); // WebGL canvas, renderer owns the context
let mode = 'title'; // title | help | flying | paused | ended
const keys = {};
let mouseSteer = null;
const input = { pitch: 0, roll: 0, throttleUp: false, throttleDown: false, boost: false };

function show(id) {
  for (const s of ['titleScreen', 'helpScreen', 'pauseScreen', 'endScreen'])
    $(s).classList.toggle('hidden', s !== id);
  $('hud').classList.toggle('hidden', !(mode === 'flying' || mode === 'paused' || mode === 'ended'));
  $('muteBtn').classList.toggle('hidden', mode === 'title');
}
function startRun() {
  initAudio(); sfx.click();
  resetGame(); mode = 'flying'; show(null);
  banner('DUSKWING POST', 'Beat the dusk countdown — gold at 6,700!');
  say('Full throttle (Shift), then ease back with S / ↓ at 65 kt.');
}
function endRun() {
  mode = 'ended'; show('endScreen');
  const won = game.phase === 'won', r = game.result || {};
  $('grade').textContent = won ? r.grade : '✕';
  $('grade').style.color = won ? '#ffd166' : '#ff8a70';
  $('endTitle').textContent = won ? 'MAIL DELIVERED' : 'DOWN IN THE DUSK';
  $('endText').textContent = won
    ? 'Every village lit, every letter home. The kettle at Emberfield is still warm.'
    : r.reason;
  const mm = Math.floor(game.time / 60), ss = String(Math.floor(game.time % 60)).padStart(2, '0');
  const rows = [
    ['Rings threaded', RINGS.filter(x => x.done).length + ' / ' + RINGS.length],
    ['Villages served', DROPS.filter(x => x.done).length + ' / ' + DROPS.length],
    ['Flight time', mm + ':' + ss],
    ['Fuel remaining', Math.round(game.fuel) + '%'],
    ['Hull', Math.round(game.hull) + '%'],
  ];
  if (won) rows.push(['Landing + time bonus', (1200 + r.timeBonus) + ''], ['Fuel & hull bonus', (r.fuelBonus + r.hullBonus) + ''],
    ['Dusk countdown', r.parLeft >= 0 ? r.parLeft + 's to spare ☀' : Math.abs(r.parLeft) + 's after dusk'],
    ['Medal', r.gold ? '★ GOLD' : '— gold at ' + GOLD_SCORE.toLocaleString()]);
  rows.push(['FINAL SCORE', game.score.toLocaleString()]);
  $('endTable').innerHTML = rows.map(([a, b]) => '<tr><td>' + a + '</td><td>' + b + '</td></tr>').join('');
}

addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'Space' && mode === 'flying') dropCrate();
  if (e.code === 'KeyM') $('muteBtn').textContent = toggleMute() ? '✕' : '♪';
  if (e.code === 'KeyP' && (mode === 'flying' || mode === 'paused')) {
    mode = mode === 'flying' ? 'paused' : 'flying';
    show(mode === 'paused' ? 'pauseScreen' : null);
  }
  if (e.code === 'Enter' && mode === 'title') startRun();
});
addEventListener('keyup', e => keys[e.code] = false);
canvas.addEventListener('pointermove', e => {
  mouseSteer = { x: (e.clientX / innerWidth - 0.5) * 2, y: (e.clientY / innerHeight - 0.5) * 2 };
});
canvas.addEventListener('pointerleave', () => mouseSteer = null);
$('startBtn').onclick = startRun;
$('helpBtn').onclick = () => { initAudio(); sfx.click(); mode = 'help'; show('helpScreen'); };
$('helpBack').onclick = () => { mode = 'title'; show('titleScreen'); };
$('resumeBtn').onclick = () => { mode = 'flying'; show(null); };
$('restartBtn').onclick = startRun;
$('againBtn').onclick = startRun;
$('menuBtn').onclick = () => { mode = 'title'; resetGame(); show('titleScreen'); };
$('muteBtn').onclick = () => $('muteBtn').textContent = toggleMute() ? '✕' : '♪';
addEventListener('resize', () => resize(canvas));
resize(canvas);

const MISSIONS = {
  takeoff: ['Sortie I — Sky-gates', 'Take off', 'Shift = throttle. At 65 kt pull back (S / ↓) and climb north.'],
  rings: ['Sortie I — Sky-gates', 'Thread the grand gates', 'Follow the golden beacon. Centre passes pay best; B = boost.'],
  drops: ['Sortie II — Village post', 'Drop the mail', 'SPACE over the lit village. Lead the target — crates drift.'],
  landing: ['Sortie III — Home before dark', 'Land at Emberfield', 'Crosswind rising. Slow, flat, straight, on the lit runway.'],
};
const radarCtx = $('radar').getContext('2d');
function drawRadar() {
  const c = radarCtx, S = 148, cx = S / 2, cy = S / 2, R = 68, RANGE = 3400;
  c.clearRect(0, 0, S, S);
  c.beginPath(); c.arc(cx, cy, R, 0, 7);
  c.fillStyle = 'rgba(8,44,64,.88)'; c.fill();
  c.strokeStyle = '#c9973f'; c.lineWidth = 2; c.stroke();
  c.strokeStyle = 'rgba(140,220,240,.28)'; c.lineWidth = 1;
  for (const rr of [R / 3, 2 * R / 3]) { c.beginPath(); c.arc(cx, cy, rr, 0, 7); c.stroke(); }
  // landmass dots, heading-up
  const cos = Math.cos(-plane.heading), sin = Math.sin(-plane.heading);
  const plot = (x, z) => {
    const dx = x - plane.x, dz = z - plane.z;
    const rx = dx * cos - dz * sin, rz = dx * sin + dz * cos;
    return [cx + rx / RANGE * R, cy - rz / RANGE * R, Math.hypot(dx, dz)];
  };
  c.fillStyle = 'rgba(110,210,130,.5)';
  for (let gx = -3000; gx <= 3000; gx += 375) for (let gz = -3000; gz <= 3000; gz += 375) {
    const wx = Math.round(plane.x / 375) * 375 + gx, wz = Math.round(plane.z / 375) * 375 + gz;
    if (terrainHeight(wx, wz) < 2) continue;
    const [px, py, d] = plot(wx, wz);
    if (d < RANGE) { c.beginPath(); c.arc(px, py, 2.1, 0, 7); c.fill(); }
  }
  // sweep wedge with fading trail
  const sa = performance.now() / 900;
  for (let k = 0; k < 14; k++) {
    const a0 = sa - k * 0.045;
    c.beginPath(); c.moveTo(cx, cy);
    c.arc(cx, cy, R - 1, a0 - Math.PI / 2 - 0.05, a0 - Math.PI / 2);
    c.closePath(); c.fillStyle = 'rgba(110,255,190,' + (0.16 * (1 - k / 14)) + ')'; c.fill();
  }
  c.strokeStyle = 'rgba(140,255,200,.8)'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.sin(sa) * R, cy - Math.cos(sa) * R); c.stroke();
  const blip = (x, z, col, r) => {
    const [px, py, d] = plot(x, z);
    const cl = Math.min(1, (R - 4) / Math.max(1, Math.hypot(px - cx, py - cy)));
    c.beginPath(); c.arc(cx + (px - cx) * cl, cy + (py - cy) * cl, r, 0, 7);
    c.fillStyle = col; c.shadowColor = col; c.shadowBlur = d < RANGE ? 7 : 3; c.fill(); c.shadowBlur = 0;
  };
  blip(0, 60, '#ffffff', 3.5);                                   // home runway
  RINGS.forEach((r, i) => { if (!r.done && i >= game.ringIdx) blip(r.x, r.z, i === game.ringIdx && game.phase === 'rings' ? '#ffd166' : 'rgba(255,209,102,.45)', i === game.ringIdx ? 4.5 : 2.6); });
  DROPS.forEach((d, i) => { if (!d.done) blip(d.x, d.z, i === game.dropIdx && game.phase === 'drops' ? '#7ef0c9' : 'rgba(126,240,201,.45)', i === game.dropIdx ? 4.5 : 2.6); });
  // own ship triangle, heading up
  c.fillStyle = '#fff6de'; c.strokeStyle = '#7a4a12'; c.lineWidth = 1.2;
  c.beginPath(); c.moveTo(cx, cy - 8); c.lineTo(cx + 5.5, cy + 6); c.lineTo(cx, cy + 2.5); c.lineTo(cx - 5.5, cy + 6); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = '#ffd166'; c.font = '700 11px Georgia,serif'; c.textAlign = 'center';
  c.fillText('N', cx + Math.sin(-plane.heading) * (R - 9), cy - Math.cos(-plane.heading) * (R - 9) + 4);
}
function updateHud(marker) {
  const m = MISSIONS[game.phase];
  if (m) { $('missionKicker').textContent = m[0]; $('missionTitle').textContent = m[1]; $('missionText').textContent = m[2]; }
  if (updateHud._lastScore !== undefined && game.score > updateHud._lastScore) {
    $('score').classList.remove('pop'); void $('score').offsetWidth; $('score').classList.add('pop');
  }
  updateHud._lastScore = game.score;
  $('score').textContent = game.score.toLocaleString();
  const left = Math.max(0, PAR_TIME - game.time);
  const lm = Math.floor(left / 60), ls = String(Math.floor(left % 60)).padStart(2, '0');
  $('countdown').textContent = (left > 0 ? '☀ ' : '🌆 ') + lm + ':' + ls + ' to dusk';
  $('countdown').style.color = left < 60 ? '#ff9a7a' : '#bff3ff';
  $('countdown').classList.toggle('urgent', left < 60 && left > 0);
  $('goldFill').style.width = Math.min(100, game.score / GOLD_SCORE * 100) + '%';
  $('goldLine').textContent = game.score >= GOLD_SCORE ? '★ GOLD PACE!' :
    '★ GOLD ' + GOLD_SCORE.toLocaleString() + ' · ' + (GOLD_SCORE - game.score).toLocaleString() + ' to go';
  $('boostFill').style.width = game.boost + '%';
  $('boostPct').textContent = Math.round(game.boost) + '%' + (game.boosting ? ' BOOSTING' : '');
  const total = game.phase === 'rings' || game.phase === 'takeoff' ? RINGS.length
    : game.phase === 'drops' ? DROPS.length : 0;
  const doneN = game.phase === 'drops' ? game.dropIdx : game.ringIdx;
  $('pips').textContent = total ? '●'.repeat(doneN) + '○'.repeat(Math.max(0, total - doneN)) : '';
  drawRadar();
  const mm = Math.floor(game.time / 60), ss = String(Math.floor(game.time % 60)).padStart(2, '0');
  $('clock').textContent = mm + ':' + ss + ' · HDG ' + String(Math.round(headingDeg())).padStart(3, '0') + '°' +
    (Math.abs(game.wind) > 2 ? ' · wind ' + (game.wind > 0 ? '→' : '←') + Math.abs(game.wind).toFixed(0) : '');
  $('alt').textContent = Math.round(plane.y * 3.28).toLocaleString();
  $('spd').textContent = Math.round(plane.speed);
  $('spd').className = 'big' + (plane.airborne && plane.speed < 60 ? ' warn' : '');
  $('fuelFill').style.width = game.fuel + '%';
  $('hullFill').style.width = Math.max(0, game.hull) + '%';
  $('fuelPct').textContent = Math.round(game.fuel) + '%';
  $('fuelPct').classList.toggle('lowwarn', game.fuel < 25);
  $('hullPct').classList.toggle('lowwarn', game.hull < 40);
  $('hullPct').textContent = Math.round(Math.max(0, game.hull)) + '%';
  $('crateLine').textContent = 'Crates ×' + game.crates +
    (game.phase === 'rings' ? ' · Rings ' + game.ringIdx + '/' + RINGS.length : '') +
    (game.phase === 'drops' ? ' · ' + (DROPS[game.dropIdx]?.name || '') : '');
  $('throttleFill').style.height = 'calc(' + plane.throttle * 100 + '% - 4px)';
  $('throttleKnob').style.bottom = 'calc(' + plane.throttle * 100 + '% - 8px)';
  $('throttlePct').textContent = Math.round(plane.throttle * 100) + '%';
  $('horizonInner').style.transform =
    'rotate(' + (plane.roll * 57.3) + 'deg) translateY(' + (plane.pitch * 90) + 'px)';
  // compass tape
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  let tape = '';
  const base = Math.round(headingDeg() / 45);
  for (let i = -3; i <= 3; i++) {
    const idx = ((base + i) % 8 + 8) % 8;
    tape += '<span>' + (i === 0 ? '<b>' + names[idx] + '</b>' : names[idx]) + '</span>';
  }
  $('tape').innerHTML = tape;
  const rel = headingDeg() - base * 45;
  $('tape').style.transform = 'translateX(' + (-rel / 45 * 64) + 'px)';
  // toast + banner
  $('toast').textContent = game.message;
  $('toast').style.opacity = game.messageT > 0 ? 1 : 0;
  $('bannerTitle').textContent = game.banner;
  $('bannerSub').textContent = game.bannerSub;
  $('banner').classList.toggle('show', game.bannerT > 0);
  // target marker
  const tg = target();
  if (tg && marker && mode === 'flying') {
    $('marker').style.display = 'block';
    const distTxt = marker.dist > 950 ? (marker.dist / 1000).toFixed(1) + ' km' : Math.round(marker.dist) + ' m';
    $('markerText').textContent = tg.label + ' · ' + distTxt;
    if (marker.onScreen) {
      $('marker').style.left = marker.x + 'px'; $('marker').style.top = Math.min(marker.y, innerHeight * 0.60) + 'px';
    } else {
      const rel = marker.rel || 0;
      $('marker').style.left = (innerWidth / 2 + Math.sin(rel) * innerWidth * 0.36) + 'px';
      $('marker').style.top = (innerHeight * 0.30) + 'px';
    }
  } else $('marker').style.display = 'none';
}

// deterministic screenshot presets (?shot=fly|drop|land|win) — real renders
const shot = new URLSearchParams(location.search).get('shot');
function applyShot() {
  if (!shot) return;
  resetGame(); mode = 'flying'; show(null);
  Object.assign(plane, { airborne: true, speed: 118, throttle: 0.78, roll: -0.18 });
  if (shot === 'fly') {
    Object.assign(plane, { x: 8, y: 168, z: 600, heading: -0.01, pitch: 0.05 });
    game.phase = 'rings'; game.score = 1250; game.time = 42; game.boost = 72; game.boosting = true;
    say('Ring 1 dead ahead — centre it for bonus points!');
  } else if (shot === 'drop') {
    Object.assign(plane, { x: -980, y: 300, z: 3600, heading: -0.66, pitch: -0.03, roll: 0.22 });
    game.phase = 'drops'; game.score = 3980; game.time = 178; game.fuel = 64; game.boost = 88;
    RINGS.forEach(r => r.done = true); game.ringIdx = RINGS.length;
    game.falling.push({ x: -1090, y: 215, z: 3780, vx: 0, vz: 0, vy: -8, open: 1 });
    say('Mail away — lead the village, mind the drift!');
  } else if (shot === 'land') {
    Object.assign(plane, { x: -24, y: 108, z: -1080, heading: 0.02, pitch: -0.06, speed: 86, throttle: 0.32 });
    game.phase = 'landing'; game.score = 6420; game.time = 296; game.fuel = 38; game.crates = 0; game.boost = 54;
    RINGS.forEach(r => r.done = true); DROPS.forEach(d => d.done = true);
    banner('SORTIE III — HOME BEFORE DARK', 'Crosswind rising — land gently');
  } else if (shot === 'win') {
    Object.assign(plane, { x: 0, y: 8, z: 120, heading: 0, pitch: 0, roll: 0, speed: 22, throttle: 0, airborne: false });
    game.phase = 'won'; game.score = 7612; game.time = 318; game.fuel = 34; game.hull = 88;
    game.result = { grade: 'S', timeBonus: 302, fuelBonus: 306, hullBonus: 616, gold: true, parLeft: 42 };
    RINGS.forEach(r => r.done = true); DROPS.forEach(d => d.done = true);
    endRun();
  }
  snapCamera(); window.__shotReady = true;
}
applyShot();
window.__game = { plane, game, resetGame, startRun };

let last = performance.now(), endedAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;
  if (mode === 'flying' && !shot) {
    input.pitch = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    input.roll = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    if (!input.roll && mouseSteer && Math.abs(mouseSteer.x) > 0.14) input.roll = mouseSteer.x * 0.85;
    if (!input.pitch && mouseSteer && Math.abs(mouseSteer.y) > 0.2) input.pitch = -mouseSteer.y * 0.7;
    input.throttleUp = !!(keys.ShiftLeft || keys.ShiftRight || keys.KeyR);
    input.throttleDown = !!(keys.ControlLeft || keys.ControlRight || keys.KeyF);
    input.boost = !!keys.KeyB;
    stepFlight(dt, input);
    setEngine(plane.throttle, plane.speed, plane.airborne);
    if ((game.phase === 'won' || game.phase === 'crashed') && !endedAt) endedAt = now + 2100;
    if (endedAt && now > endedAt) { endedAt = 0; endRun(); }
  }
  const marker = render(canvas, t);
  if (mode === 'flying' || mode === 'paused' || mode === 'ended') updateHud(marker);
}
requestAnimationFrame(frame);
show('titleScreen');
if (shot) { mode = shot === 'win' ? 'ended' : 'flying'; show(shot === 'win' ? 'endScreen' : null); }
