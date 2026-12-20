// render.js — true-3D WebGL renderer written for Duskwing Post (no library).
// Chase camera over a vertex-coloured terrain mesh, sea, pine forests,
// villages, golden sky-gates and a modelled mail plane. All geometry is
// generated from world.js data at load; nothing is fetched from the network.
import { terrainHeight, hash2, RINGS, DROPS, FUEL_CANS, SCATTER, CLOUDS, RUNWAY } from './world.js';
import { plane, game, target } from './flight.js';

/* ---------- small matrix library (column-major, WebGL order) ---------- */
const I = () => [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] +
                   a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
const tr = (x, y, z) => { const m = I(); m[12] = x; m[13] = y; m[14] = z; return m; };
const sc = (x, y, z) => { const m = I(); m[0] = x; m[5] = y; m[10] = z; return m; };
function rotX(a) { const c = Math.cos(a), s = Math.sin(a), m = I(); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; }
function rotY(a) { const c = Math.cos(a), s = Math.sin(a), m = I(); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; }
function rotZ(a) { const c = Math.cos(a), s = Math.sin(a), m = I(); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; }
function perspective(fov, asp, near, far) {
  const f = 1 / Math.tan(fov / 2), m = new Array(16).fill(0);
  m[0] = f / asp; m[5] = f; m[10] = (far + near) / (near - far);
  m[11] = -1; m[14] = 2 * far * near / (near - far);
  return m;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
function lookAt(eye, at, up) {
  const z = norm(sub(eye, at)), x = norm(cross(up, z)), y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
          -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]),
          -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]),
          -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]), 1];
}
const xform = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];

/* ---------- geometry builder (flat-shaded, vertex colours) ---------- */
const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; }
  tri(a, b, c, col) {
    const n = norm(cross(sub(b, a), sub(c, a)));
    for (const p of [a, b, c]) { this.pos.push(...p); this.nor.push(...n); this.col.push(...col); }
  }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  // smooth vertex: position + explicit normal + explicit colour (terrain/sea)
  vtx(p, n, col) { this.pos.push(...p); this.nor.push(...n); this.col.push(...col); }
  triV(a, b, c) { this.vtx(...a); this.vtx(...b); this.vtx(...c); }
  quadV(a, b, c, d) { this.triV(a, b, c); this.triV(a, c, d); }
  box(hx, hy, hz, col, m = I()) {
    const P = (x, y, z) => xform(m, [x, y, z]);
    const a = P(-hx,-hy,-hz), b = P(hx,-hy,-hz), c = P(hx,hy,-hz), d = P(-hx,hy,-hz);
    const e = P(-hx,-hy,hz), f = P(hx,-hy,hz), g = P(hx,hy,hz), h = P(-hx,hy,hz);
    this.quad(e, f, g, h, col); this.quad(b, a, d, c, col);
    this.quad(f, b, c, g, col); this.quad(a, e, h, d, col);
    this.quad(h, g, c, d, col); this.quad(a, b, f, e, col);
  }
  tubeZ(z0, r0, z1, r1, seg, col, m = I(), capEnd = true) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const p = (z, r, a) => xform(m, [Math.cos(a) * r, Math.sin(a) * r, z]);
      this.quad(p(z0, r0, a0), p(z0, r0, a1), p(z1, r1, a1), p(z1, r1, a0), col);
      if (capEnd) this.tri(xform(m, [0, 0, z1]), p(z1, r1, a1), p(z1, r1, a0), col);
    }
  }
  coneY(r, h, seg, col, m = I()) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      this.tri(xform(m, [Math.cos(a0) * r, 0, Math.sin(a0) * r]),
               xform(m, [Math.cos(a1) * r, 0, Math.sin(a1) * r]),
               xform(m, [0, h, 0]), col);
    }
  }
  cylY(r, h, seg, col, m = I()) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const p = (y, a) => xform(m, [Math.cos(a) * r, y, Math.sin(a) * r]);
      this.quad(p(0, a0), p(0, a1), p(h, a1), p(h, a0), col);
      this.tri(xform(m, [0, h, 0]), p(h, a0), p(h, a1), col);
    }
  }
  sphere(r, seg, rings, col, m = I()) {
    for (let j = 0; j < rings; j++) {
      const p0 = j / rings * Math.PI, p1 = (j + 1) / rings * Math.PI;
      for (let i = 0; i < seg; i++) {
        const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
        const P = (p, a) => xform(m, [r * Math.sin(p) * Math.cos(a), r * Math.cos(p), r * Math.sin(p) * Math.sin(a)]);
        this.quad(P(p0, a0), P(p0, a1), P(p1, a1), P(p1, a0), col);
      }
    }
  }
  torus(R, r, seg, tube, col) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      for (let j = 0; j < tube; j++) {
        const b0 = j / tube * Math.PI * 2, b1 = (j + 1) / tube * Math.PI * 2;
        const P = (a, b) => [(R + r * Math.cos(b)) * Math.cos(a), (R + r * Math.cos(b)) * Math.sin(a), r * Math.sin(b)];
        this.quad(P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1), col);
      }
    }
  }
  disc(r, seg, col, m = I()) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      this.tri(xform(m, [0, 0, 0]), xform(m, [Math.cos(a0) * r, Math.sin(a0) * r, 0]),
               xform(m, [Math.cos(a1) * r, Math.sin(a1) * r, 0]), col);
    }
  }
}

/* ---------- static world meshes ---------- */
const clamp01=v=>Math.max(0,Math.min(1,v));
const smooth=(a,b,v)=>{const t=clamp01((v-a)/(b-a));return t*t*(3-2*t);};
// layered colour: seabed -> wet sand -> sand -> meadow/fields -> forest ->
// alpine scrub -> rock (slope-driven) -> snow, with moisture variation
function groundColor(h, x, z, slope) {
  const moist = hash2(Math.floor(x/620)+31, Math.floor(z/620)-17);
  const grain = hash2(Math.floor(x/31), Math.floor(z/31));
  const grit = hash2(Math.floor(x/9)+57, Math.floor(z/9)-23);       // fine grit
  const blotch = hash2(Math.floor(x/170)-41, Math.floor(z/170)+13); // dry/worn patches
  let c = hex('#1d6f86');                                            // seabed
  c = mixc(c, hex('#d9bd85'), smooth(-7, 0.5, h));                   // wet sand
  c = mixc(c, hex('#eed9a4'), smooth(0.5, 4, h));                    // dry sand
  const meadow = mixc(hex('#5db356'), hex('#2e8547'), moist);
  const field  = mixc(hex('#cdb45c'), hex('#9db84e'), grain);
  const patch  = hash2(Math.floor(x/430)+7, Math.floor(z/430)-3);
  const low = patch > 0.86 ? field : meadow;
  c = mixc(c, low, smooth(3, 10, h));
  c = mixc(c, mixc(hex('#2c7a44'), hex('#1e5c38'), moist), smooth(42, 92, h)); // forest belt
  c = mixc(c, hex('#7d9a63'), smooth(102, 152, h));                  // alpine scrub
  const strata = 0.82 + 0.18 * Math.sin(h * 0.42 + grain * 5.0);     // rock banding
  const rock = mixc(hex('#5f594f'), hex('#8f8574'), grain).map(v => v * strata);
  c = mixc(c, rock, Math.max(smooth(152, 202, h), smooth(0.46, 0.78, slope)));
  c = mixc(c, hex('#8a7a5e'), smooth(0.62, 0.95, slope) * smooth(30, 70, h) * 0.32); // scree
  c = mixc(c, hex('#f8f4ea'), smooth(238, 288, h) * (1 - smooth(0.72, 1.05, slope) * 0.7));
  // worn earth / dry-grass blotches and gritty speckle break the smoothness
  const lowland = smooth(2, 9, h) * (1 - smooth(95, 150, h)) * (1 - smooth(0.4, 0.7, slope));
  c = mixc(c, hex('#a98a52'), smooth(0.72, 0.92, blotch) * lowland * 0.45);
  c = mixc(c, hex('#6e5a3c'), smooth(0.88, 0.98, grit) * lowland * 0.5);   // bare dirt flecks
  c = mixc(c, hex('#c9d66a'), smooth(0.90, 0.99, hash2(Math.floor(x/13)-7, Math.floor(z/13)+29)) * lowland * 0.35);
  const shade = 0.84 + grain * 0.22 + grit * 0.14;                   // micro variation
  return c.map(v => Math.min(1, v * shade));
}
function terrainVertex(x, z) {
  const e = 16;
  const h  = Math.max(terrainHeight(x, z), -7);
  const hx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const hz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  const n = norm([-hx / (2 * e), 1, -hz / (2 * e)]);
  const slope = Math.hypot(hx, hz) / (2 * e);
  // valley AO: darken where neighbours stand higher
  const rim = (terrainHeight(x+95,z)+terrainHeight(x-95,z)+terrainHeight(x,z+95)+terrainHeight(x,z-95))/4;
  const ao = 1 - clamp01((rim - h) / 68) * 0.40;
  const col = groundColor(h, x, z, slope).map(v => v * ao);
  return [[x, h, z], n, col];
}
function buildTerrain() {
  const b = new Builder(), step = 34;   // dense mesh so micro-relief reads
  const x0 = -4400, x1 = 4400, z0 = -2400, z1 = 8800;
  const nx = Math.round((x1 - x0) / step) + 1, nz = Math.round((z1 - z0) / step) + 1;
  const heights = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++)
    heights[j * nx + i] = terrainHeight(x0 + i * step, z0 + j * step);
  const H = (i, j) => heights[Math.max(0, Math.min(nz - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  const verts = new Array(nx * nz);
  const V = (i, j) => {
    const k = j * nx + i;
    if (!verts[k]) {
      const x = x0 + i * step, z = z0 + j * step;
      const h = Math.max(H(i, j), -7);
      const hx = H(i + 1, j) - H(i - 1, j), hz = H(i, j + 1) - H(i, j - 1);
      const n = norm([-hx / (2 * step), 1, -hz / (2 * step)]);
      const slope = Math.hypot(hx, hz) / (2 * step);
      const rim = (H(i + 2, j) + H(i - 2, j) + H(i, j + 2) + H(i, j - 2)) / 4;
      const ao = 1 - clamp01((rim - h) / 68) * 0.40;
      verts[k] = [[x, h, z], n, groundColor(h, x, z, slope).map(v => v * ao)];
    }
    return verts[k];
  };
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = V(i, j), c1 = V(i + 1, j), c2 = V(i + 1, j + 1), d = V(i, j + 1);
    if (Math.max(a[0][1], c1[0][1], c2[0][1], d[0][1]) <= -6.5) continue;
    if (((i + j) & 1) === 0) { b.triV(a, c2, c1); b.triV(a, d, c2); }
    else { b.triV(a, d, c1); b.triV(c1, d, c2); }
  }
  return b;
}
function buildSea() {
  const b = new Builder(), step = 190;
  const deep = hex('#0f6f96'), mid = hex('#1493b8'), lite = hex('#3fc6d8');
  const V = (x, z) => {
    const shore = clamp01((terrainHeight(x, z) + 16) / 18);  // pale shallows
    const swell = hash2(Math.floor(x/700), Math.floor(z/700));
    let c = mixc(deep, mid, swell);
    c = mixc(c, lite, shore * 0.75);
    return [[x, 0, z], [0, 1, 0], c];
  };
  for (let x = -7600; x < 7600; x += step) for (let z = -5200; z < 12400; z += step) {
    b.quadV(V(x, z), V(x + step, z), V(x + step, z + step), V(x, z + step));
  }
  return b;
}
function buildFarMountains() {
  // distant layered ranges beyond the playable isles (visual depth only)
  const b = new Builder();
  const near = hex('#6d8fa3'), far = hex('#9db8c6'), snow = hex('#f4f1e8');
  for (let i = 0; i < 46; i++) {
    const side = i % 4;
    const t = hash2(i, 91);
    let x, z;
    if (side === 0) { x = -6800 - t * 1400; z = -3200 + hash2(i, 92) * 13200; }
    else if (side === 1) { x = 6800 + t * 1400; z = -3200 + hash2(i, 92) * 13200; }
    else if (side === 2) { x = (hash2(i, 92) - 0.5) * 15000; z = 10800 + t * 1600; }
    else { x = (hash2(i, 92) - 0.5) * 15000; z = -4600 - t * 1400; }
    const hgt = 620 + hash2(i, 93) * 620, r = 1150 + hash2(i, 94) * 1050;
    const col = mixc(near, far, hash2(i, 95));
    const m = mul(tr(x, -30, z), sc(1, 1, 0.72 + hash2(i, 96) * 0.5));
    b.coneY(r, hgt, 11, col, m);
    b.coneY(r * 0.30, hgt * 0.32, 11, snow, mul(tr(x, hgt * 0.64 - 30, z), sc(1, 1, 0.8)));
  }
  return b;
}
function buildRocks() {
  // boulders/outcrops on steep high ground for surface texture
  const b = new Builder();
  const cols = ['#7c766a', '#948b7a', '#655e52'].map(hex);
  for (let i = 0; i < 1500; i++) {
    const x = (hash2(i, 101) - 0.5) * 8600, z = hash2(i, 103) * 10800 - 2200;
    const h = terrainHeight(x, z);
    if (h < 58) continue;
    const slope = Math.hypot(terrainHeight(x + 24, z) - h, terrainHeight(x, z + 24) - h) / 24;
    if (slope < 0.30 && hash2(i, 107) > 0.25) continue;
    const r = 5 + hash2(i, 109) * 13;
    b.sphere(r, 7, 5, cols[i % 3],
      mul(tr(x, h + r * 0.18, z), mul(rotY(hash2(i, 113) * 6.28), sc(1, 0.62 + hash2(i, 127) * 0.4, 0.8))));
  }
  return b;
}
// ground clutter: grass tufts, shrubs, pebbles, dirt patches, shore stones.
// Merged low-poly geometry, deterministic placement — kills the smooth look
// at chase-camera altitude without any textures.
function buildGroundDetail() {
  const b = new Builder();
  const tufts = ['#2f8a3e', '#4da33e', '#79b83e', '#a8b84a', '#3d7a34'].map(hex);
  const shrubs = ['#1e6338', '#2c7a3c', '#55702e'].map(hex);
  const stones = ['#8d8574', '#6f675a', '#a39a86', '#5d564b'].map(hex);
  const dirts = ['#9a7d4e', '#85683e', '#b08f58'].map(hex);
  let placed = 0;
  for (let i = 0; i < 20000 && placed < 8200; i++) {
    const x = (hash2(i, 201) - 0.5) * 8600, z = hash2(i, 203) * 10800 - 2200;
    const h = terrainHeight(x, z);
    if (h < 1.5 || h > 240) continue;
    if (Math.abs(x) < 95 && z > -420 && z < 620) continue;          // runway clear
    const slope = Math.hypot(terrainHeight(x + 18, z) - h, terrainHeight(x, z + 18) - h) / 18;
    if (slope > 0.85) continue;
    const kind = hash2(i, 207), s = 0.7 + hash2(i, 211) * 1.1;
    if (kind < 0.52 && h > 3 && slope < 0.55) {                      // grass tuft: 3 crossed blades
      const col = tufts[i % 5];
      for (let k = 0; k < 2; k++) {
        const a = hash2(i, 213 + k) * 6.28, lean = (hash2(i, 217 + k) - 0.5) * 2.6;
        b.coneY(1.9 * s, (5.5 + hash2(i, 219 + k) * 4) * s, 4, col,
          mul(tr(x + Math.cos(a) * 1.6, h - 0.4, z + Math.sin(a) * 1.6), mul(rotZ(lean * 0.16), rotX(lean * 0.1))));
      }
    } else if (kind < 0.68 && h > 3.5) {                             // shrub / bush
      const r = (3.2 + hash2(i, 223) * 3.4) * s, col = shrubs[i % 3];
      b.sphere(r, 6, 4, col, mul(tr(x, h + r * 0.42, z), sc(1.15, 0.66, 1)));
      b.coneY(r * 0.55, r * 0.8, 5, mixc(col, hex('#b7d977'), 0.3), tr(x + r * 0.5, h + r * 0.55, z - r * 0.3));
    } else if (kind < 0.90) {                                        // pebble / stone cluster
      const n = 1 + Math.floor(hash2(i, 227) * 3);
      for (let k = 0; k < n; k++) {
        const r = (1.1 + hash2(i, 229 + k) * 2.6) * s;
        const px = x + (hash2(i, 233 + k) - 0.5) * 7, pz = z + (hash2(i, 237 + k) - 0.5) * 7;
        b.sphere(r, 5, 3, stones[(i + k) % 4],
          mul(tr(px, terrainHeight(px, pz) + r * 0.25, pz),
            mul(rotY(hash2(i, 239 + k) * 6.28), sc(1.2, 0.55 + hash2(i, 241 + k) * 0.4, 0.9))));
      }
    } else {                                                         // worn dirt patch
      const r = (7 + hash2(i, 243) * 13) * s;
      b.disc(1, 10, dirts[i % 3], mul(tr(x, h + 0.5, z),
        mul(rotX(-Math.PI / 2), mul(rotZ(hash2(i, 247) * 6.28), sc(r, r * (0.55 + hash2(i, 249) * 0.4), r)))));
    }
    placed++;
  }
  return b;
}
// dirt roads draped over the terrain: home field -> villages, coast lane,
// plus hedgerow lines along lowland field edges
function buildRoads() {
  const b = new Builder();
  const road = hex('#b59a68'), roadEdge = hex('#8a7148'), hedge = hex('#1e5c34');
  const strip = (pts, width, col, lift) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
      const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1;
      const px = -dz / L * width, pz = dx / L * width;
      const P = (x, z) => [x, Math.max(terrainHeight(x, z), 0.4) + lift, z];
      b.quad(P(x0 - px, z0 - pz), P(x0 + px, z0 + pz), P(x1 + px, z1 + pz), P(x1 - px, z1 - pz), col);
    }
  };
  const route = (x0, z0, x1, z1, bend) => {
    const pts = [], n = 42;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const sway = Math.sin(t * Math.PI * 2.2 + bend) * 190 * Math.sin(t * Math.PI);
      const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1;
      pts.push([x0 + dx * t - dz / L * sway, z0 + dz * t + dx / L * sway]);
    }
    return pts;
  };
  for (const [x1, z1, bend] of [[-1250, 3950, 1.2], [1450, 5100, 3.4], [-350, 6650, 5.1], [420, 1900, 0.4]]) {
    const pts = route(90, 430, x1, z1, bend);
    strip(pts, 8.5, roadEdge, 0.55);
    strip(pts, 6.2, road, 0.85);
  }
  // hedgerows: short dark-green walls in the lowland field belt
  for (let i = 0; i < 260; i++) {
    const x = (hash2(i, 301) - 0.5) * 6800, z = hash2(i, 303) * 8200 - 600;
    const h = terrainHeight(x, z);
    if (h < 5 || h > 78 || (Math.abs(x) < 130 && z < 800)) continue;
    const a = (Math.floor(hash2(i, 307) * 4) / 4) * Math.PI + (hash2(i, 309) - 0.5) * 0.5;
    const len = 90 + hash2(i, 311) * 190;
    const pts = [];
    for (let k = 0; k <= 5; k++)
      pts.push([x + Math.cos(a) * len * (k / 5 - 0.5), z + Math.sin(a) * len * (k / 5 - 0.5)]);
    strip(pts, 3.4, hedge, 2.6);
    strip(pts, 5.2, mixc(hedge, hex('#000000'), 0.25), 0.7);
  }
  return b;
}
function buildScatter() {
  const b = new Builder();
  const trunk = hex('#5d3f24');
  const pines = ['#175c33', '#1f6e3e', '#2c8a4c', '#3a9a52'].map(hex);
  const walls = ['#f2e3c2', '#e8d3ae', '#f6ead2', '#e2c9a0'].map(hex);
  const roofs = ['#c25a3a', '#a8482f', '#8a5a34', '#6e7f8a'].map(hex);
  const winLit = hex('#ffd166'), winDark = hex('#2c4a5a');
  const house = (m, s, seed) => {
    const w = 9 * s, d = 7.5 * s, hh = 6.5 * s;
    const wall = walls[Math.floor(hash2(seed, 1) * 4)], roof = roofs[Math.floor(hash2(seed, 2) * 4)];
    b.box(w / 2, hh / 2, d / 2, wall, mul(m, tr(0, hh / 2 - 0.5, 0)));
    b.box(w * 0.56, hh * 0.30, d * 0.52, wall, mul(m, tr(0, hh + hh * 0.16, 0))); // gable infill
    b.box(w * 0.64, 0.42, d * 0.60, roof, mul(m, mul(tr(0, hh + 1.7 * s, 0), rotZ(0.60))));
    b.box(w * 0.64, 0.42, d * 0.60, mixc(roof, hex('#000000'), 0.16), mul(m, mul(tr(0, hh + 1.7 * s, 0), rotZ(-0.60))));
    b.box(0.8 * s, 2.2 * s, 0.8 * s, hex('#9a8a76'), mul(m, tr(w * 0.28, hh + 2.4 * s, 0))); // chimney
    b.box(1.15 * s, 2.3 * s, 0.22, hex('#6e4a2c'), mul(m, tr(0, 1.15 * s, d / 2 + 0.08)));    // door
    for (const sx of [-1, 1]) {
      b.box(1.0 * s, 1.15 * s, 0.2, hash2(seed, sx) > 0.45 ? winLit : winDark,
        mul(m, tr(sx * w * 0.30, hh * 0.58, d / 2 + 0.08)));
      b.box(0.2, 1.0 * s, 1.0 * s, winDark, mul(m, tr(sx * (w / 2 + 0.08), hh * 0.58, 0)));
    }
  };
  for (const s of SCATTER) {
    if (s.kind === 'pine') {
      const hgt = 26 * s.s, r = 9.5 * s.s, tone = pines[Math.floor(hash2(s.x, s.z) * 4)];
      b.cylY(1.05 * s.s, 7.5 * s.s, 6, trunk, tr(s.x, s.h - 1, s.z));
      if (hash2(s.z, s.x) > 0.82) {           // round broadleaf canopy
        b.sphere(r * 0.95, 9, 7, mixc(tone, hex('#7ec850'), 0.35),
          mul(tr(s.x, s.h + hgt * 0.62, s.z), sc(1, 0.85, 1)));
        b.sphere(r * 0.62, 8, 6, mixc(tone, hex('#a8d86a'), 0.3),
          tr(s.x + r * 0.4, s.h + hgt * 0.82, s.z + r * 0.2));
      } else {                                 // three-tier pine
        b.coneY(r, hgt * 0.52, 8, mixc(tone, hex('#000000'), 0.14), tr(s.x, s.h + 3.5 * s.s, s.z));
        b.coneY(r * 0.74, hgt * 0.48, 8, tone, tr(s.x, s.h + 3.5 * s.s + hgt * 0.30, s.z));
        b.coneY(r * 0.46, hgt * 0.44, 8, mixc(tone, hex('#bfe89a'), 0.20),
          tr(s.x, s.h + 3.5 * s.s + hgt * 0.58, s.z));
      }
    } else {
      house(mul(tr(s.x, s.h, s.z), rotY(s.rot)), s.s, s.x * 0.13 + s.z);
    }
  }
  for (const d of DROPS) {
    const gy = Math.max(terrainHeight(d.x, d.z), 2);
    for (let i = 0; i < 16; i++) {
      const a = hash2(i, d.x) * Math.PI * 2, rr = 42 + hash2(i, d.z) * 165;
      const x = d.x + Math.cos(a) * rr, z = d.z + Math.sin(a) * rr;
      const h = Math.max(terrainHeight(x, z), 1);
      if (h < 2) continue;
      const s = 1 + hash2(i, 3) * 0.75;
      house(mul(tr(x, h, z), rotY(hash2(i, 5) * 6.28)), s, i * 7 + d.x);
      if (i % 3 === 0) {  // lamp post by the lane
        b.cylY(0.32, 9, 5, hex('#3c4148'), tr(x + 9, h, z + 6));
        b.sphere(1.15, 7, 5, hex('#ffe28a'), tr(x + 9, h + 9.6, z + 6));
      }
    }
    // post tower: tapered stone base, gallery, lantern room, spire
    b.cylY(5.4, 30, 10, hex('#e8dcc0'), tr(d.x, gy, d.z));
    b.cylY(6.4, 2.2, 10, hex('#c9b48c'), tr(d.x, gy + 29, d.z));
    b.cylY(3.6, 6, 8, hex('#2c4a5a'), tr(d.x, gy + 31, d.z));
    b.sphere(2.7, 9, 7, hex('#ffe28a'), tr(d.x, gy + 34, d.z));
    b.coneY(5.2, 8, 10, roofs[0], tr(d.x, gy + 37, d.z));
    b.cylY(0.3, 6, 5, hex('#c9973f'), tr(d.x, gy + 44, d.z));
  }
  return b;
}
// soft fake contact shadows under trees/houses, offset away from the sun
function buildGroundShadows() {
  const b = new Builder(), col = [0.04, 0.10, 0.08];
  const discAt = (x, y, z, r) =>
    b.disc(1, 12, col, mul(tr(x - r * 0.45, y + 0.55, z - r * 0.3),
      mul(rotX(-Math.PI / 2), sc(r, r * 0.72, r))));
  for (const s of SCATTER) discAt(s.x, s.h, s.z, (s.kind === 'pine' ? 11 : 13) * s.s);
  for (const d of DROPS) discAt(d.x, Math.max(terrainHeight(d.x, d.z), 2), d.z, 15);
  return b;
}
function buildRunway() {
  const b = new Builder();
  const y = 3.4, z0 = RUNWAY.z0, z1 = RUNWAY.z1, hw = RUNWAY.halfWidth;
  b.quad([-hw - 7, y - 0.15, z0 - 8], [hw + 7, y - 0.15, z0 - 8],
         [hw + 7, y - 0.15, z1 + 8], [-hw - 7, y - 0.15, z1 + 8], hex('#8f8574'));
  b.quad([-hw, y, z0], [hw, y, z0], [hw, y, z1], [-hw, y, z1], hex('#3c4148'));
  for (let z = z0 + 40; z < z1 - 30; z += 78)
    b.quad([-2.2, y + 0.12, z], [2.2, y + 0.12, z], [2.2, y + 0.12, z + 38], [-2.2, y + 0.12, z + 38], hex('#f6ead2'));
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++)
    b.quad([sx * (8 + i * 9) - 2.6, y + 0.12, z0 + 14], [sx * (8 + i * 9) + 2.6, y + 0.12, z0 + 14],
           [sx * (8 + i * 9) + 2.6, y + 0.12, z0 + 52], [sx * (8 + i * 9) - 2.6, y + 0.12, z0 + 52], hex('#f6ead2'));
  for (let z = z0; z <= z1; z += 85) for (const sx of [-1, 1])
    b.sphere(1.7, 6, 5, hex('#ffe28a'), tr(sx * (hw + 4), y + 1.6, z));
  const m = tr(-150, 3, -60);
  b.box(38, 15, 30, hex('#7a4a34'), mul(m, tr(0, 15, 0)));
  b.box(42, 2, 34, hex('#5d3826'), mul(m, mul(tr(0, 33, 0), rotZ(0.16))));
  b.box(20, 11, 1, hex('#2c3438'), mul(m, tr(0, 11, 30.5)));
  b.cylY(0.5, 26, 5, hex('#dddddd'), tr(95, 3, 300));
  b.coneY(2.6, 11, 7, hex('#ff8a3c'), mul(tr(95, 28, 300), rotZ(-Math.PI / 2.25)));
  for (let i = 0; i < 6; i++)
    b.box(4, 4, 4, i % 2 ? hex('#b07c3e') : hex('#96682f'),
      mul(tr(80 + (i % 3) * 10, 7 + Math.floor(i / 3) * 8, -120), rotY(i * 0.4)));
  for (let i = 0; i < 9; i++) {
    const t = i / 8, x = -700 + t * 560, yy = 6 + Math.sin(t * Math.PI) * 26;
    b.box(36, 2.2, 13, hex('#a8482f'), mul(tr(x, yy, 1500), rotZ(Math.cos(t * Math.PI) * 0.34)));
    if (i % 2 === 0) b.cylY(2.4, yy, 6, hex('#8a8578'), tr(x, 0, 1500));
  }
  return b;
}
function buildClouds() {
  const b = new Builder();
  const top = hex('#ffffff'), mid = hex('#eef4fa'), belly = hex('#b9c9dc');
  for (const c of CLOUDS) {
    const puffs = 5;
    for (let i = 0; i < puffs; i++) {
      const t = i / (puffs - 1) - 0.5;
      const ox = t * c.s * 0.95 + (hash2(c.x, i) - 0.5) * c.s * 0.18;
      const oz = (hash2(c.z, i) - 0.5) * c.s * 0.42;
      const r = c.s * (0.20 - Math.abs(t) * 0.13) * (0.85 + hash2(i, c.y) * 0.4);
      const y = c.y + 95 + (1 - Math.abs(t) * 2) * 16 + (hash2(i, 9) - 0.5) * 14;
      b.sphere(r, 9, 6, belly, mul(tr(c.x + ox, y - r * 0.18, c.z + oz), sc(1.25, 0.72, 1)));
      b.sphere(r * 0.88, 9, 6, i % 2 ? mid : top, mul(tr(c.x + ox, y, c.z + oz), sc(1.2, 0.78, 1)));
    }
  }
  return b;
}
function buildPlane() {
  const b = new Builder();
  const teal = hex('#12808a'), tealD = hex('#0a5560'), tealL = hex('#1ba0ac'),
        cream = hex('#f6ead2'), brass = hex('#c9973f'), red = hex('#c8452c'),
        glass = hex('#7fc4de'), glassD = hex('#1d3a4a'), dark = hex('#22262a');
  // streamlined fuselage: many tapered sections, upswept tail
  const secs = [[-11.5, 0.35, 0.85], [-9, 0.95, 0.55], [-6, 1.55, 0.25], [-3, 2.05, 0.05],
                [0, 2.32, 0], [3, 2.38, 0], [5.5, 2.28, 0.05], [7.5, 1.95, 0.1],
                [9.2, 1.45, 0.12], [10.1, 0.8, 0.12]];
  for (let i = 0; i < secs.length - 1; i++) {
    const [z0, r0, y0] = secs[i], [z1, r1, y1] = secs[i + 1];
    b.tubeZ(z0, r0, z1, r1, 20, i % 2 ? teal : tealL, tr(0, (y0 + y1) / 2, 0), false);
  }
  b.tubeZ(10.1, 0.8, 10.75, 0.28, 14, brass, tr(0, 0.12, 0));        // spinner backplate
  // engine cowling vents + exhaust stubs
  for (const sd of [-1, 1]) {
    b.box(0.18, 0.85, 2.6, dark, tr(sd * 1.78, -0.55, 8.2));
    b.cylY(0.22, 1.7, 6, hex('#6e5a44'), mul(tr(sd * 1.55, -1.7, 7.4), rotX(0.9)));
    // cabin windows row with frames
    for (let i = 0; i < 3; i++) {
      b.box(0.16, 0.95, 1.05, cream, tr(sd * 2.30, 0.95, 2.6 - i * 2.0));
      b.box(0.2, 0.78, 0.88, glassD, tr(sd * 2.33, 0.95, 2.6 - i * 2.0));
    }
    // livery: cream cheatline + red pinstripe sweeping to the tail
    b.box(0.14, 0.62, 13.5, cream, mul(tr(sd * 2.18, -0.30, -0.6), rotX(0.035)));
    b.box(0.15, 0.20, 13.5, red, mul(tr(sd * 2.20, -0.78, -0.6), rotX(0.035)));
    b.box(0.15, 0.20, 13.5, brass, mul(tr(sd * 2.20, 0.14, -0.6), rotX(0.035)));
  }
  // glass canopy: bubble + frame rails + windscreen divider
  b.sphere(1.8, 16, 10, glass, mul(tr(0, 1.95, 2.2), sc(0.88, 0.68, 1.85)));
  b.sphere(1.55, 12, 8, glassD, mul(tr(0, 1.82, 2.0), sc(0.8, 0.58, 1.6)));
  for (const sd of [-1, 1])
    b.box(0.16, 0.3, 5.6, tealD, mul(tr(sd * 1.42, 1.72, 2.2), rotX(-0.06)));
  b.box(0.14, 1.15, 0.16, tealD, mul(tr(0, 2.45, 4.55), rotX(0.5)));
  b.box(2.5, 0.28, 0.5, tealD, tr(0, 1.55, 5.1));                    // glare shield
  // main wing: tapered panels, aileron hinge line, red tips, nav lights
  for (const sd of [-1, 1]) {
    b.box(5.2, 0.36, 2.9, cream, mul(tr(sd * 5.0, 1.32, 2.5), mul(rotZ(sd * 0.05), rotY(-sd * 0.045))));
    b.box(4.6, 0.30, 2.45, cream, mul(tr(sd * 9.6, 1.62, 2.35), mul(rotZ(sd * 0.05), rotY(-sd * 0.06))));
    b.box(1.55, 0.34, 2.3, red, mul(tr(sd * 12.55, 1.84, 2.25), mul(rotZ(sd * 0.05), rotY(-sd * 0.06))));
    b.box(9.6, 0.14, 0.55, teal, mul(tr(sd * 7.2, 1.66, 3.95), rotZ(sd * 0.05)));   // leading-edge cuff
    b.box(9.4, 0.10, 0.28, hex('#cbb98f'), mul(tr(sd * 7.2, 1.58, 1.02), rotZ(sd * 0.05))); // aileron line
    b.sphere(0.34, 7, 5, sd < 0 ? hex('#ff3b30') : hex('#2ee66b'), tr(sd * 13.35, 1.9, 2.25));
    // lift struts fuselage -> wing
    b.cylY(0.13, 5.4, 5, brass, mul(tr(sd * 3.6, -0.6, 3.4), rotZ(sd * 1.12)));
    b.cylY(0.13, 5.4, 5, brass, mul(tr(sd * 3.6, -0.6, 1.6), rotZ(sd * 1.12)));
    // tailplane + elevator + red tips
    b.box(2.9, 0.26, 1.7, cream, mul(tr(sd * 2.85, 1.05, -10.1), rotZ(sd * 0.04)));
    b.box(0.95, 0.3, 1.7, red, mul(tr(sd * 5.55, 1.2, -10.1), rotZ(sd * 0.04)));
    b.box(5.6, 0.09, 0.24, hex('#cbb98f'), mul(tr(sd * 3.1, 1.22, -10.85), rotZ(sd * 0.04)));
    // landing gear: oleo leg, torque link, wheel pant, tyre + hub
    b.cylY(0.30, 3.0, 7, brass, mul(tr(sd * 3.3, -3.4, 4.4), rotZ(sd * 0.14)));
    b.cylY(0.16, 2.2, 5, dark, mul(tr(sd * 2.7, -2.9, 3.3), mul(rotZ(sd * 0.5), rotX(0.35))));
    b.sphere(1.35, 10, 7, teal, mul(tr(sd * 3.55, -4.35, 4.4), sc(0.52, 0.95, 1.45))); // wheel pant
    b.box(0.72, 0.3, 3.4, red, tr(sd * 3.55, -3.75, 4.4));
    b.sphere(1.08, 10, 7, dark, mul(tr(sd * 3.55, -4.85, 4.4), sc(0.5, 1, 1)));
    b.sphere(0.48, 8, 6, brass, mul(tr(sd * 3.9, -4.85, 4.4), sc(0.4, 1, 1)));
  }
  // fin + rudder with cream flash, dorsal fillet, antenna mast + wire post
  b.box(0.3, 2.9, 2.5, red, mul(tr(0, 2.9, -10.3), rotX(-0.10)));
  b.box(0.34, 1.15, 2.54, cream, mul(tr(0, 4.15, -10.55), rotX(-0.10)));
  b.box(0.32, 2.5, 0.28, hex('#8f2f1e'), tr(0, 2.75, -11.55));
  b.box(0.26, 1.0, 4.6, teal, mul(tr(0, 2.15, -7.6), rotX(0.16)));
  b.cylY(0.09, 1.5, 5, dark, tr(0, 3.1, 0.4));
  b.sphere(0.34, 7, 5, hex('#ff3b30'), tr(0, 4.85, -10.6));          // beacon
  // tail wheel + strut
  b.cylY(0.16, 1.9, 5, brass, mul(tr(0, -0.4, -10.4), rotX(0.25)));
  b.sphere(0.72, 9, 7, dark, mul(tr(0, -1.55, -10.7), sc(0.5, 1, 1)));
  b.sphere(0.34, 7, 5, brass, mul(tr(0.3, -1.55, -10.7), sc(0.4, 1, 1)));
  return b;
}
function buildProp() {
  const b = new Builder();
  for (const sd of [-1, 1]) {
    // twisted blade: root cuff, tapered paddle, brass tip
    b.box(0.62, 1.5, 0.30, hex('#3a2a1a'), mul(tr(0, sd * 1.15, 0), rotY(0.5)));
    b.box(0.78, 3.4, 0.17, hex('#4a3220'), mul(tr(0, sd * 3.55, 0), rotY(0.34)));
    b.box(0.66, 1.15, 0.18, hex('#ffd166'), mul(tr(0, sd * 5.75, 0), rotY(0.22)));
    b.box(0.82, 0.5, 0.19, hex('#c8452c'), mul(tr(0, sd * 4.95, 0), rotY(0.28)));
  }
  b.sphere(0.92, 12, 8, hex('#c9973f'), sc(1, 1, 1.6));
  b.sphere(0.45, 9, 7, hex('#f6ead2'), mul(tr(0, 0, 1.15), sc(1, 1, 1.2)));
  return b;
}

/* ---------- WebGL plumbing ---------- */
const VS = `
attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aCol;
uniform mat4 uMVP; uniform mat4 uModel; uniform float uTime; uniform float uWave;
varying vec3 vCol; varying vec3 vNor; varying vec3 vWorld;
void main() {
  vec3 p = aPos;
  if (uWave > 0.0) p.y += sin(p.x * 0.012 + uTime * 1.4) * cos(p.z * 0.01 + uTime) * uWave;
  vec4 w = uModel * vec4(p, 1.0);
  vWorld = w.xyz;
  vNor = normalize(mat3(uModel) * aNor);
  vCol = aCol;
  gl_Position = uMVP * vec4(p, 1.0);
}`;
const FS = `
precision highp float;
varying vec3 vCol; varying vec3 vNor; varying vec3 vWorld;
uniform vec3 uCam; uniform vec3 uTint; uniform float uAlpha; uniform float uEmissive;
uniform float uSky; uniform float uTime; uniform float uWater; uniform float uSpec;
uniform float uGround;
uniform vec2 uRes;
float gHash(vec2 p) { vec2 q = fract(p * vec2(123.34, 456.21)); q += dot(q, q + 45.32); return fract(q.x * q.y); }
float gNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1, 0)), u.x),
             mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), u.x), u.y);
}
void main() {
  vec3 sunDir = normalize(vec3(0.55, 0.62, 0.35));
  if (uSky > 0.5) {
    vec3 d = normalize(vWorld - uCam);
    float h = clamp(d.y, -0.12, 1.0);
    vec3 col = mix(vec3(0.99, 0.88, 0.66), vec3(0.55, 0.82, 0.97), smoothstep(-0.02, 0.22, h));
    col = mix(col, vec3(0.22, 0.58, 0.93), smoothstep(0.18, 0.65, h));
    col = mix(col, vec3(0.10, 0.36, 0.80), smoothstep(0.6, 1.0, h));
    float s = max(dot(d, sunDir), 0.0);
    col += vec3(1.0, 0.80, 0.46) * (pow(s, 900.0) * 2.2 + pow(s, 180.0) * 0.55 + pow(s, 7.0) * 0.15);
    col = mix(col, vec3(0.92, 0.94, 0.94), (1.0 - smoothstep(0.0, 0.10, abs(d.y))) * 0.45); // horizon haze
    gl_FragColor = vec4(col, 1.0);
    return;
  }
  vec3 base = vCol * uTint;
  vec3 view = normalize(uCam - vWorld);
  float dist = length(vWorld - uCam);
  vec3 n = normalize(vNor);
  if (uGround > 0.5) {
    // procedural ground detail: multi-scale mottling, grit speckle, field
    // furrows, shore foam, and normal perturbation so light breaks up
    // instead of sliding over a smooth plastic surface
    vec2 wp = vWorld.xz;
    float fade = 1.0 - smoothstep(900.0, 3400.0, dist);       // anti-shimmer
    float mottle = gNoise(wp * 0.011) * 0.62 + gNoise(wp * 0.055) * 0.38;
    base *= 0.80 + mottle * 0.42;
    float grit = gHash(floor(wp * 0.55));
    base *= 1.0 + (grit - 0.5) * 0.17 * fade;
    float fleck = step(0.93, gHash(floor(wp * 0.34) + 17.0));
    base = mix(base, base * vec3(1.22, 1.10, 0.74), fleck * fade * 0.30);  // dry flecks
    float stone = step(0.965, gHash(floor(wp * 0.22) + 41.0));
    base = mix(base, vec3(0.55, 0.52, 0.47), stone * fade * 0.34);          // embedded stones
    // plough furrows on gentle lowland
    float low = smoothstep(4.0, 10.0, vWorld.y) * (1.0 - smoothstep(55.0, 95.0, vWorld.y));
    float furrow = sin(dot(wp, vec2(0.83, 0.55)) * 0.85 + gNoise(wp * 0.008) * 9.0);
    base *= 1.0 + furrow * 0.075 * low * fade * smoothstep(0.75, 0.95, n.y);
    // damp band + foam speckle at the shoreline
    float shore = (1.0 - smoothstep(0.0, 3.2, vWorld.y)) * step(-2.0, vWorld.y);
    float foam = smoothstep(0.55, 0.9, gNoise(wp * 0.14 + uTime * 0.05)) * shore;
    base = mix(base, vec3(0.97, 0.99, 0.98), foam * 0.75);
    base *= 1.0 - shore * 0.16;
    // normal perturbation: two octaves, stronger on steep/rocky ground
    float e = 2.6;
    float hC = gNoise(wp * 0.13);
    float hX = gNoise((wp + vec2(e, 0.0)) * 0.13);
    float hZ = gNoise((wp + vec2(0.0, e)) * 0.13);
    float rough = (0.35 + (1.0 - n.y) * 1.5) * (0.35 + fade * 0.65);
    n = normalize(n + vec3(-(hX - hC) * rough, 0.0, -(hZ - hC) * rough));
  }
  if (uWater > 0.5) {
    // animated ripple normal -> fresnel sky reflection + sun glitter path
    float r1 = sin(vWorld.x * 0.055 + uTime * 1.7) + sin(vWorld.z * 0.043 - uTime * 1.3);
    float r2 = sin((vWorld.x + vWorld.z) * 0.021 + uTime * 0.8);
    n = normalize(vec3(r1 * 0.055, 1.0, r2 * 0.075));
    float fres = pow(1.0 - max(dot(n, view), 0.0), 3.0);
    vec3 col = mix(base * 0.92, vec3(0.45, 0.78, 0.95), 0.18 + fres * 0.62);
    float glint = pow(max(dot(reflect(-sunDir, n), view), 0.0), 240.0);
    col += vec3(1.0, 0.86, 0.58) * glint * 1.6;
    col += vec3(0.9, 0.97, 1.0) * smoothstep(0.86, 1.0, sin(vWorld.x * 0.11 + uTime * 2.0) * sin(vWorld.z * 0.09 - uTime * 1.6)) * 0.05;
    float fog = smoothstep(2400.0, 10500.0, dist);
    col = mix(col, vec3(0.76, 0.89, 0.96), fog * 0.85);
    gl_FragColor = vec4(col, uAlpha);
    return;
  }
  // hemisphere ambient + wrap diffuse + specular + rim
  float hemi = n.y * 0.5 + 0.5;
  vec3 ambient = mix(vec3(0.36, 0.34, 0.28), vec3(0.52, 0.62, 0.74), hemi);
  float dif = clamp((dot(n, sunDir) + 0.14) / 1.14, 0.0, 1.0);
  vec3 sunCol = vec3(1.12, 1.02, 0.86);
  vec3 col = base * (ambient * 0.56 + sunCol * dif * 0.94);
  float spec = pow(max(dot(reflect(-sunDir, n), view), 0.0), 42.0) * uSpec;
  col += sunCol * spec;
  float rim = pow(1.0 - max(dot(n, view), 0.0), 3.0) * max(dot(n, sunDir), 0.0);
  col += vec3(0.55, 0.72, 0.95) * rim * 0.16;
  col += base * uEmissive;
  // warm aerial-perspective fog, denser low over the sea
  float fog = smoothstep(3000.0, 11500.0, dist);
  fog *= 1.0 - clamp(vWorld.y / 700.0, 0.0, 0.35);
  vec3 fogCol = mix(vec3(0.76, 0.89, 0.96), vec3(0.98, 0.88, 0.70),
                    pow(max(dot(normalize(vWorld - uCam), sunDir), 0.0), 4.0) * 0.55);
  col = mix(col, fogCol, fog * 0.78);
  // gentle grade: saturation lift + vignette
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, 1.10);
  vec2 uv = gl_FragCoord.xy / uRes - 0.5;
  col *= 1.0 - dot(uv, uv) * 0.34;
  gl_FragColor = vec4(col, uAlpha);
}`;

let gl = null, prog = null, uni = {}, meshes = {}, W = 1280, H = 720;
let camPos = [0, 60, -260], camYaw = 0, camPitch = 0, fovKick = 0;
export function snapCamera() {
  camYaw = plane.heading; camPitch = plane.pitch * 0.5;
  camPos = [plane.x - Math.sin(camYaw) * 54, plane.y + 16, plane.z - Math.cos(camYaw) * 54];
}
export function resize(canvas) {
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  W = canvas.width = Math.round(canvas.clientWidth * dpr);
  H = canvas.height = Math.round(canvas.clientHeight * dpr);
  if (gl) gl.viewport(0, 0, W, H);
}
function makeMesh(builder) {
  const mk = arr => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
    return buf;
  };
  return { pos: mk(builder.pos), nor: mk(builder.nor), col: mk(builder.col), n: builder.pos.length / 3 };
}
function initGL(canvas) {
  gl = canvas.getContext('webgl', { antialias: true }) || canvas.getContext('experimental-webgl');
  if (!gl) return false;
  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  };
  prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog); gl.useProgram(prog);
  for (const n of ['uMVP', 'uModel', 'uTime', 'uWave', 'uCam', 'uTint', 'uAlpha', 'uEmissive', 'uSky', 'uWater', 'uSpec', 'uGround', 'uRes'])
    uni[n] = gl.getUniformLocation(prog, n);
  const simple = fn => { const b = new Builder(); fn(b); return makeMesh(b); };
  meshes = {
    terrain: makeMesh(buildTerrain()),
    groundDetail: makeMesh(buildGroundDetail()),
    roads: makeMesh(buildRoads()),
    farMountains: makeMesh(buildFarMountains()),
    rocks: makeMesh(buildRocks()),
    sea: makeMesh(buildSea()),
    scatter: makeMesh(buildScatter()),
    groundShadows: makeMesh(buildGroundShadows()),
    runway: makeMesh(buildRunway()),
    clouds: makeMesh(buildClouds()),
    plane: makeMesh(buildPlane()),
    prop: makeMesh(buildProp()),
    ring: simple(b => b.torus(1, 0.035, 42, 9, [1, 1, 1])),
    ringHalo: simple(b => b.torus(1.14, 0.012, 42, 6, [1, 1, 1])),
    chevron: simple(b => b.coneY(0.16, 0.5, 6, [1, 1, 1])),
    orb: simple(b => b.sphere(1, 8, 6, [1, 1, 1])),
    beam: simple(b => b.cylY(1, 1, 14, [1, 1, 1])),
    disc: simple(b => b.disc(1, 26, [1, 1, 1])),
    can: simple(b => {
      b.cylY(3.2, 9, 10, hex('#d83a26'));
      b.cylY(3.35, 1.6, 10, hex('#f6ead2'), tr(0, 3.6, 0));
      b.box(1, 2.4, 1, hex('#7a4a12'), tr(0, 10, 0));
    }),
    crate: simple(b => { b.box(3.4, 3, 3.4, hex('#b07c3e')); b.box(3.55, 0.7, 3.55, hex('#7a4a12')); }),
    chute: simple(b => {
      b.sphere(7.5, 12, 5, hex('#f2f0e6'), sc(1, 0.45, 1));
      b.sphere(7.6, 12, 5, hex('#c8452c'), mul(tr(0, 0.4, 0), sc(0.55, 0.42, 0.55)));
    }),
    flame: simple(b => b.coneY(1.6, 13, 9, [1, 1, 1])),
    sky: simple(b => b.sphere(1, 24, 14, [1, 1, 1])),
  };
  gl.enable(gl.DEPTH_TEST);
  resize(canvas);
  return true;
}
function draw(mesh, vp, model, opts = {}) {
  const { tint = [1, 1, 1], alpha = 1, emissive = 0, wave = 0, sky = 0, time = 0, water = 0, spec = 0.10, ground = 0 } = opts;
  gl.uniformMatrix4fv(uni.uMVP, false, mul(vp, model));
  gl.uniformMatrix4fv(uni.uModel, false, model);
  gl.uniform3fv(uni.uTint, tint);
  gl.uniform1f(uni.uAlpha, alpha);
  gl.uniform1f(uni.uEmissive, emissive);
  gl.uniform1f(uni.uWave, wave);
  gl.uniform1f(uni.uSky, sky);
  gl.uniform1f(uni.uTime, time);
  gl.uniform1f(uni.uWater, water);
  gl.uniform1f(uni.uSpec, spec);
  gl.uniform1f(uni.uGround, ground);
  gl.uniform2f(uni.uRes, W, H);
  const bind = (name, buf) => {
    const loc = gl.getAttribLocation(prog, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
  };
  bind('aPos', mesh.pos); bind('aNor', mesh.nor); bind('aCol', mesh.col);
  gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
}
const blendOn = additive => {
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
};
const blendOff = () => { gl.depthMask(true); gl.disable(gl.BLEND); };

export function render(canvas, t) {
  if (!gl && !initGL(canvas)) return null;
  let dyaw = plane.heading - camYaw;
  while (dyaw > Math.PI) dyaw -= Math.PI * 2;
  while (dyaw < -Math.PI) dyaw += Math.PI * 2;
  camYaw += dyaw * 0.055;
  camPitch += (plane.pitch * 0.52 - 0.02 - camPitch) * 0.06;
  fovKick += ((game.boosting ? 0.13 : 0) - fovKick) * 0.05;
  const back = 56, up = 17;
  const fwd = [Math.sin(camYaw) * Math.cos(camPitch), Math.sin(camPitch), Math.cos(camYaw) * Math.cos(camPitch)];
  const want = [plane.x - fwd[0] * back, plane.y - fwd[1] * back + up, plane.z - fwd[2] * back];
  want[1] = Math.max(want[1], Math.max(terrainHeight(want[0], want[2]), 0) + 7);
  camPos = camPos.map((v, i) => v + (want[i] - v) * 0.16);
  const shake = game.shake * 1.6;
  const eye = camPos.map(v => v + (Math.random() - 0.5) * shake);
  const at = [plane.x + fwd[0] * 120, plane.y + 6 + fwd[1] * 120, plane.z + fwd[2] * 120];
  const upVec = [Math.sin(-plane.roll * 0.35) * Math.cos(camYaw), 1, Math.sin(plane.roll * 0.35) * Math.sin(camYaw)];
  const vp = mul(perspective(1.12 + fovKick, W / H, 1.5, 16000), lookAt(eye, at, upVec));
  gl.uniform3fv(uni.uCam, eye);

  gl.clearColor(0.55, 0.8, 0.95, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.disable(gl.BLEND);
  gl.depthMask(false);
  draw(meshes.sky, vp, mul(tr(eye[0], eye[1], eye[2]), sc(9000, 9000, 9000)), { sky: 1, time: t });
  gl.depthMask(true);

  draw(meshes.sea, vp, I(), { wave: 0.7, time: t, water: 1 });
  draw(meshes.farMountains, vp, I(), { time: t, emissive: 0.42 });
  draw(meshes.terrain, vp, I(), { time: t, ground: 1, spec: 0.03 });
  draw(meshes.roads, vp, I(), { time: t, ground: 1, spec: 0.02 });
  draw(meshes.groundDetail, vp, I(), { time: t, spec: 0.04 });
  draw(meshes.rocks, vp, I(), { time: t });
  draw(meshes.runway, vp, I(), { time: t });
  blendOn(false);
  draw(meshes.groundShadows, vp, I(), { alpha: 0.30, time: t });
  blendOff();
  draw(meshes.scatter, vp, I(), { time: t, spec: 0.06 });

  RINGS.forEach((r, i) => {
    const isNext = game.phase === 'rings' && i === game.ringIdx;
    const prev = i === 0 ? { x: 0, y: 90, z: 420 } : RINGS[i - 1];
    const axisYaw = Math.atan2(r.x - prev.x, r.z - prev.z);
    const bobY = Math.sin(t * 1.3 + i * 1.7) * 2.2;                 // gentle hover
    const pulse = 1 + Math.sin(t * (isNext ? 4.2 : 2.1) + i) * (isNext ? 0.035 : 0.016);
    const spin = t * (isNext ? 0.55 : 0.28) * (i % 2 ? -1 : 1);      // ring rotation
    const base = mul(tr(r.x, r.y + bobY, r.z), rotY(axisYaw));
    const m = mul(base, mul(rotZ(spin), sc(r.r * pulse, r.r * pulse, r.r * pulse)));
    const tint = r.done ? [0.45, 0.85, 0.6] : isNext ? [1, 0.78, 0.25] : [0.95, 0.66, 0.3];
    draw(meshes.ring, vp, m, { tint, emissive: isNext ? 0.95 : 0.42, time: t });
    // breathing halo (additive, alpha pulses)
    blendOn(true);
    const haloPulse = 1 + Math.sin(t * 2.6 + i * 0.9) * 0.07;
    draw(meshes.ringHalo, vp, mul(base, sc(r.r * haloPulse, r.r * haloPulse, r.r)),
      { tint, alpha: isNext ? 0.75 : 0.4, emissive: 1.1, time: t });
    if (isNext) {
      // shimmering inner membrane so the gate reads as a target
      draw(meshes.disc, vp, mul(base, sc(r.r * 0.97, r.r * 0.97, 1)),
        { tint: [1, 0.82, 0.4], alpha: 0.05 + Math.sin(t * 3.1) * 0.02, emissive: 0.9, time: t });
    }
    blendOff();
    // orbiting beads around the rim — rotation made visible
    const beads = isNext ? 14 : 9;
    for (let k = 0; k < beads; k++) {
      const a = spin * 1.6 + k / beads * Math.PI * 2;
      const wp = xform(base, [Math.cos(a) * r.r * pulse, Math.sin(a) * r.r * pulse, 0]);
      const bs = (isNext ? 3.4 : 2.4) * (1 + Math.sin(t * 5 + k * 1.3) * 0.3);
      draw(meshes.orb, vp, mul(tr(wp[0], wp[1], wp[2]), sc(bs, bs, bs)),
        { tint: r.done ? [0.6, 1, 0.75] : [1, 0.88, 0.45], emissive: 1.2, time: t });
    }
    if (isNext) {
      // sparkle particles drifting through the gate
      blendOn(true);
      for (let k = 0; k < 26; k++) {
        const ph = (t * 0.24 + hash2(k, i * 7 + 3)) % 1;
        const a = hash2(k, 11) * 6.28, rr = Math.sqrt(hash2(k, 13)) * r.r * 0.85;
        const wp = xform(base, [Math.cos(a) * rr, Math.sin(a) * rr, (ph - 0.5) * 130]);
        const ss = 1.4 + Math.sin(ph * Math.PI) * 2.2;
        draw(meshes.orb, vp, mul(tr(wp[0], wp[1], wp[2]), sc(ss, ss, ss)),
          { tint: [1, 0.9, 0.55], alpha: Math.sin(ph * Math.PI) * 0.85, emissive: 1.4, time: t });
      }
      blendOff();
      for (let k = 0; k < 4; k++) {
        const a = t * 1.5 + k * Math.PI / 2;
        const wp = xform(base, [Math.cos(a) * r.r * 1.14, Math.sin(a) * r.r * 1.14, 0]);
        draw(meshes.chevron, vp,
          mul(tr(wp[0], wp[1], wp[2]), mul(rotY(axisYaw), mul(rotZ(a - Math.PI / 2), sc(46, 46, 46)))),
          { tint: [1, 0.85, 0.35], emissive: 0.9, time: t });
      }
    }
  });
  // pass-through feedback: expanding shockwave rings + particle burst + flash
  if (game.ringFx) {
    const fx = game.ringFx, ft = fx.t / 1.4;
    blendOn(true);
    for (let w = 0; w < 3; w++) {
      const wt = Math.max(0, Math.min(1, ft * 1.5 - w * 0.18));
      if (wt <= 0) continue;
      const rr = fx.r * (0.55 + wt * 1.5);
      draw(meshes.ringHalo, vp, mul(tr(fx.x, fx.y, fx.z), sc(rr, rr, rr)),
        { tint: [0.65, 1, 0.8], alpha: (1 - wt) * 0.9, emissive: 1.5, time: t });
    }
    draw(meshes.disc, vp, mul(tr(fx.x, fx.y, fx.z), sc(fx.r, fx.r, 1)),
      { tint: [0.8, 1, 0.85], alpha: Math.max(0, 0.4 - ft * 0.55), emissive: 1.4, time: t });
    for (let k = 0; k < 44; k++) {
      const a = hash2(k, 31) * 6.28, sp = 55 + hash2(k, 37) * 130;
      const px = fx.x + Math.cos(a) * sp * fx.t, py = fx.y + Math.sin(a) * sp * fx.t - 26 * fx.t * fx.t;
      const pz = fx.z + (hash2(k, 41) - 0.5) * 90 * fx.t;
      const ss = 3.2 * (1 - ft) + 0.6;
      draw(meshes.orb, vp, mul(tr(px, py, pz), sc(ss, ss, ss)),
        { tint: k % 3 ? [1, 0.87, 0.45] : [0.65, 1, 0.8], alpha: 1 - ft, emissive: 1.5, time: t });
    }
    blendOff();
  }

  const tg = target();
  if (tg && (game.phase === 'rings' || game.phase === 'drops' || game.phase === 'landing')) {
    blendOn(false);
    draw(meshes.beam, vp, mul(tr(tg.x, tg.y - 310, tg.z), sc(4, 620, 4)),
      { tint: [1, 0.82, 0.3], alpha: 0.10 + Math.sin(t * 3) * 0.03, emissive: 1.0, time: t });
    blendOff();
  }
  if (game.phase === 'drops') {
    const d = DROPS[game.dropIdx];
    if (d) {
      const gy = Math.max(terrainHeight(d.x, d.z), 0);
      blendOn(false);
      draw(meshes.disc, vp, mul(tr(d.x, gy + 1.2, d.z), mul(rotX(-Math.PI / 2), sc(300, 300, 300))),
        { tint: [0.3, 1, 0.75], alpha: 0.14 + Math.sin(t * 3.4) * 0.05, emissive: 0.8, time: t });
      draw(meshes.ring, vp, mul(tr(d.x, gy + 2, d.z), mul(rotX(Math.PI / 2), sc(300, 300, 300))),
        { tint: [0.35, 1, 0.8], emissive: 0.9, time: t });
      blendOff();
    }
  }

  for (const can of FUEL_CANS) {
    if (can.taken) continue;
    const bob = Math.sin(t * 2.2 + can.z) * 4;
    draw(meshes.can, vp, mul(tr(can.x, can.y + bob - 4, can.z), rotY(t * 1.4)), { emissive: 0.25, time: t });
    blendOn(false);
    draw(meshes.beam, vp, mul(tr(can.x, can.y - 160, can.z), sc(3.2, 320, 3.2)),
      { tint: [1, 0.45, 0.3], alpha: 0.13, emissive: 1, time: t });
    blendOff();
  }
  for (const c of game.falling) {
    draw(meshes.crate, vp, mul(tr(c.x, c.y, c.z), rotY(t * 0.8)), { time: t });
    if (!c.landed && c.open > 0.15)
      draw(meshes.chute, vp, mul(tr(c.x, c.y + 9, c.z), sc(c.open, c.open, c.open)), { time: t });
  }

  blendOn(false);
  draw(meshes.clouds, vp, I(), { alpha: 0.78, emissive: 0.28, time: t });
  blendOff();

  const gy = Math.max(terrainHeight(plane.x, plane.z), 0);
  const agl = Math.max(plane.y - gy, 0);
  blendOn(false);
  const shScale = 17 + agl * 0.05;
  draw(meshes.disc, vp, mul(tr(plane.x, gy + 0.7, plane.z), mul(rotX(-Math.PI / 2), sc(shScale, shScale * 0.62, shScale))),
    { tint: [0.05, 0.1, 0.1], alpha: Math.max(0.05, 0.34 - agl * 0.0009), time: t });
  blendOff();

  const planeM = mul(tr(plane.x, plane.y, plane.z),
    mul(rotY(plane.heading), mul(rotX(-plane.pitch), rotZ(-plane.roll))));
  if (game.boosting) {
    blendOn(true);
    for (const s of [-1, 1]) {
      const flick = 1 + Math.sin(t * 47 + s) * 0.3;
      draw(meshes.flame, vp,
        mul(planeM, mul(tr(s * 5.5, 0.6, -4), mul(rotX(-Math.PI / 2), sc(1, flick, 1)))),
        { tint: [1, 0.55, 0.16], alpha: 0.75, emissive: 1.6, time: t });
    }
    blendOff();
  }
  draw(meshes.plane, vp, planeM, { time: t, spec: 0.55 });
  draw(meshes.prop, vp, mul(planeM, mul(tr(0, 0, 10.4), rotZ(plane.prop))), { time: t });
  blendOn(false);
  draw(meshes.disc, vp, mul(planeM, mul(tr(0, 0, 10.3), sc(6.4, 6.4, 1))),
    { tint: [0.9, 0.92, 0.95], alpha: 0.03 + plane.throttle * 0.04, time: t });
  blendOff();

  if (!tg) return null;
  const clip = xform(vp, [tg.x, tg.y, tg.z]);
  const cw = vp[3] * tg.x + vp[7] * tg.y + vp[11] * tg.z + vp[15];
  const dist = Math.hypot(tg.x - plane.x, tg.y - plane.y, tg.z - plane.z);
  let rel = Math.atan2(tg.x - plane.x, tg.z - plane.z) - plane.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (cw <= 0) return { x: 0, y: 0, onScreen: false, dist, rel };
  const nx = clip[0] / cw, ny = clip[1] / cw;
  return {
    x: (nx * 0.5 + 0.5) * innerWidth,
    y: (0.5 - ny * 0.5) * innerHeight,
    onScreen: Math.abs(nx) < 0.94 && Math.abs(ny) < 0.9,
    dist, rel,
  };
}
