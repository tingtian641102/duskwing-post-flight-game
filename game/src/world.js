// world.js — the Ember Isles: terrain heightfield, course, scatter, runway.
export const RUNWAY = { x: 0, z0: -260, z1: 420, halfWidth: 42, heading: 0 };
const ISLANDS = [
  [0, 900, 1450, 92], [-1500, 1800, 1150, 275], [1600, 2400, 1250, 225],
  [-900, 3600, 1050, 185], [1100, 4400, 1350, 315], [0, 5800, 1550, 165],
  [-2400, 5200, 980, 250], [2600, 6200, 1150, 205], [300, -1600, 1350, 118],
  [-2200, -600, 1050, 175], [2400, 200, 980, 150], [-400, 7600, 1750, 265],
];
// mountain spines flanking the mail course: [x1,z1,x2,z2,height,width]
const RIDGES = [
  [-1450, 250, -1950, 2650, 265, 620], [1500, 500, 2000, 3100, 285, 680],
  [-2150, 3000, -1650, 5450, 330, 720], [2200, 3600, 1800, 6250, 345, 760],
  [-1750, 6000, -750, 8350, 305, 780], [1900, 6450, 800, 8650, 325, 820],
  [-1150, -1250, -2050, 250, 205, 580], [1350, -1050, 2050, 650, 215, 600],
  [-300, 7050, 1500, 7900, 240, 700],
];
// keep sky-gates flyable and villages on gentle benches
const CLEARINGS = [
  [0, 1150, 55, 520], [420, 1900, 105, 520], [-260, 2650, 145, 520],
  [-980, 3350, 105, 520], [-420, 4100, 180, 540], [520, 4750, 140, 540],
  [1250, 5450, 205, 560], [420, 6200, 115, 540],
  [0, 900, 56, 640], [-1250, 3950, 52, 430], [1450, 5100, 78, 430], [-350, 6650, 92, 460],
];
export function hash2(x, z) {
  let n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return hash2(xi, zi) * (1 - u) * (1 - v) + hash2(xi + 1, zi) * u * (1 - v) +
         hash2(xi, zi + 1) * (1 - u) * v + hash2(xi + 1, zi + 1) * u * v;
}
function fbm(x, z) {
  return noise(x, z) * 0.52 + noise(x * 2.13 + 7.3, z * 2.13 - 3.1) * 0.30 +
         noise(x * 4.31 - 5.7, z * 4.31 + 9.2) * 0.18;
}
function segDist(x, z, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (x1 + dx * t), z - (z1 + dz * t));
}
export function terrainHeight(x, z) {
  let h = -16;
  for (const [cx, cz, r, peak] of ISLANDS) {
    const d = Math.hypot(x - cx, z - cz) / r;
    if (d < 1.7) h += peak * 0.74 * Math.exp(-d * d * 2.35);
  }
  const land = Math.max(0, Math.min(1, (h + 8) / 55));
  // rolling hills + ridged crests + gullies, scaled by how inland we are
  const hills = (fbm(x / 760, z / 760) - 0.5) * 84;
  const ridgeNoise = 1 - Math.abs(fbm(x / 520 + 13.7, z / 520 - 8.4) * 2 - 1);
  const crests = Math.pow(Math.max(ridgeNoise, 0), 2.6) * 96;
  const gullies = -Math.pow(1 - Math.abs(noise(x / 300 - 4.2, z / 300 + 6.8) * 2 - 1), 6) * 34;
  // multi-scale micro-relief so the ground is never a smooth plastic sheet:
  // hummocks, tussock bumps and stony roughness down to ~10-unit wavelength
  const detail = (noise(x / 150, z / 150) - 0.5) * 24 + (noise(x / 58, z / 58) - 0.5) * 9 +
                 (noise(x / 27 + 3.1, z / 27 - 1.7) - 0.5) * 4.6 +
                 (noise(x / 12.5 - 2.2, z / 12.5 + 4.4) - 0.5) * 1.9;
  h += (hills + crests + gullies + detail) * land;
  // explicit mountain spines, modulated so summits and saddles alternate
  for (const [x1, z1, x2, z2, peak, width] of RIDGES) {
    const d = segDist(x, z, x1, z1, x2, z2);
    if (d < width * 2.4) {
      const along = 0.68 + fbm((x + z) / 900, (z - x) / 900) * 0.62;
      const jag = 0.82 + noise(x / 210, z / 210) * 0.38;
      h += peak * 0.60 * Math.exp(-(d / width) * (d / width) * 1.75) * along * jag * Math.max(land, 0.25);
    }
  }
  // benches under gates/villages: cap height, blend out smoothly
  for (const [cx, cz, cap, r] of CLEARINGS) {
    const d = Math.hypot(x - cx, z - cz);
    if (d < r && h > cap) {
      const t = d / r, blend = t * t * (3 - 2 * t);
      h = cap + (h - cap) * blend;
    }
  }
  // flatten the home field and its approach
  const strip = Math.max(0, 1 - Math.abs(x) / 300) * Math.max(0, 1 - Math.abs(z - 80) / 820);
  h = h * (1 - strip) + 3 * strip;
  return h;
}
export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) < RUNWAY.halfWidth && z > RUNWAY.z0 && z < RUNWAY.z1;
}
// The evening mail run: eight sky-rings, three village drops, then home.
export const RINGS = [
  [0, 150, 1150], [420, 210, 1900], [-260, 260, 2650], [-980, 200, 3350],
  [-420, 300, 4100], [520, 250, 4750], [1250, 330, 5450], [420, 220, 6200],
].map(([x, y, z], i) => ({ x, y, z, r: 88 - i * 3, done: false }));
export const DROPS = [
  { x: -1250, z: 3950, name: 'Pinehollow', done: false },
  { x: 1450, z: 5100, name: 'Saltmere', done: false },
  { x: -350, z: 6650, name: 'Emberwick', done: false },
];
export const FUEL_CANS = [
  { x: 180, y: 240, z: 2300, taken: false }, { x: -700, y: 280, z: 4500, taken: false },
  { x: 900, y: 300, z: 5850, taken: false },
];
// deterministic scatter: pines on slopes, cottages near shores
export const SCATTER = [];
for (let i = 0; i < 4200; i++) {
  const x = (hash2(i, 7) - 0.5) * 7600, z = hash2(i, 13) * 9200 - 1800;
  const h = terrainHeight(x, z);
  if (h < 4 || h > 285 || onRunway(x, z) || Math.abs(x) < 120 && z < 900) continue;
  const cottage = h < 26 && hash2(i, 29) > 0.86;
  SCATTER.push({ x, z, h, kind: cottage ? 'house' : 'pine', s: 0.8 + hash2(i, 41) * 0.9, rot: hash2(i, 53) * 6.28 });
}
export const CLOUDS = [];
for (let i = 0; i < 90; i++) {
  CLOUDS.push({
    x: (hash2(i, 61) - 0.5) * 9000, y: 430 + hash2(i, 67) * 260,
    z: hash2(i, 71) * 10000 - 2000, s: 180 + hash2(i, 73) * 340,
  });
}
export function resetCourse() {
  for (const r of RINGS) r.done = false;
  for (const d of DROPS) d.done = false;
  for (const f of FUEL_CANS) f.taken = false;
}
