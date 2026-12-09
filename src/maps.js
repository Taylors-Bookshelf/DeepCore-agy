// Procedural world map generator & pixel-craft canvas renderer.
// Guarantees clean non-overlapping layer headers and Mining Camp placement on each layer's first board.
import { ZONES, BOARD_COUNT, Z_START, zoneOfIdx, rng, hashStr } from './data.js';
import { spriteImg } from './assets.js';

export const COLS = 10;
export const SURFACE = 5;
export const PITCH = 1.65;
export const HEADER_BAND = 1.55; // Dedicated vertical room above each layer's first node so headers NEVER overlap nodes!
export const CORE_ROWS = 11;
export const NZ = ZONES.length;
export const NB = BOARD_COUNT;

export const ZONE_TOP = [0];
for (let i = 1; i < NZ; i++) {
  const prev = ZONES[i - 1];
  if (i === 1) {
    ZONE_TOP[i] = Math.round(SURFACE + HEADER_BAND + (prev.boards - 1) * PITCH + 2.1);
  } else {
    ZONE_TOP[i] = Math.round(ZONE_TOP[i - 1] + HEADER_BAND + (prev.boards - 1) * PITCH + 2.3);
  }
}
export const ROWS = ZONE_TOP[NZ - 1] + CORE_ROWS;

export function zoneAt(row) {
  let z = 0;
  for (let k = 1; k < ZONE_TOP.length; k++) if (row >= ZONE_TOP[k]) z = k;
  return z;
}

const WEATHER = ['clear', 'clear', 'cloudy', 'sunset', 'dusk', 'snow'];
const SCENERY = ['mountains', 'hills', 'mountains'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function genMap(seed, day = seed) {
  const rnd = rng(hashStr('map-agy:' + seed) + 7);
  const sky = rng(hashStr('sky-agy:' + day) + 11);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const spick = (a) => a[Math.floor(sky() * a.length)];
  const rr = (a, b) => a + rnd() * (b - a);
  const sr = (a, b) => a + sky() * (b - a);

  const m = {
    day,
    seed,
    weather: spick(WEATHER),
    scenery: spick(SCENERY),
    nodes: [],
    segs: [],
    camps: [],
    clouds: [],
    peaks: [],
    trees: [],
    sun: { x: sr(1.5, 8.5), y: sr(1.0, 2.0) },
  };

  // Place nodes strictly below each layer's dedicated header band
  const ys = [];
  for (let z = 0; z < NZ; z++) {
    const zn = ZONES[z];
    if (zn.core) {
      ys.push(ZONE_TOP[z] + CORE_ROWS * 0.56);
      continue;
    }
    const baseY = z === 0 ? SURFACE + 1.35 : ZONE_TOP[z] + HEADER_BAND + 0.75;
    for (let k = 0; k < zn.boards; k++) {
      ys.push(baseY + k * PITCH + (k === 0 ? 0 : rr(-0.12, 0.12)));
    }
  }

  let x = rr(2.4, 7.6);
  let dir = rnd() < 0.5 ? -1 : 1;
  for (let i = 0; i < NB; i++) {
    if (ZONES[zoneOfIdx(i)].core) {
      m.nodes.push({ x: 5, y: +ys[i].toFixed(2) });
      continue;
    }
    if (i > 0) {
      let step = dir * rr(1.7, 3.3);
      let nx = x + step;
      if (nx < 1.8 || nx > 8.2) {
        dir = -dir;
        nx = x + dir * rr(1.7, 3.3);
      }
      x = clamp(nx, 1.8, 8.2);
      if (rnd() < 0.35) dir = -dir;
    }
    m.nodes.push({ x: +x.toFixed(2), y: +ys[i].toFixed(2) });
  }

  for (let i = 1; i < NB; i++) {
    const a = m.nodes[i - 1];
    const b = m.nodes[i];
    const z = zoneOfIdx(i);
    const style = ZONES[z].core ? 'diag' : pick(['diag', 'elbowV', 'wiggle', 'diag']);
    let pts = [[a.x, a.y], [b.x, b.y]];
    if (style === 'elbowV') pts = [[a.x, a.y], [a.x, b.y], [b.x, b.y]];
    if (style === 'wiggle') {
      const mx = clamp((a.x + b.x) / 2 + rr(-1.0, 1.0), 1.2, 8.8);
      pts = [[a.x, a.y], [mx, (a.y + b.y) / 2], [b.x, b.y]];
    }
    m.segs.push({ from: i - 1, to: i, pts, w: ZONES[z].core ? 0.85 : 0.55 });
  }

  // Mining Camp beside the first board of EVERY layer (spaced cleanly so Camp never overlaps node even with Larger Text!)
  for (let z = 0; z < NZ; z++) {
    if (ZONES[z].core) continue;
    const idx = Z_START[z];
    const n = m.nodes[idx];
    const side = n.x < 5 ? 2.15 : -2.15;
    m.camps.push({
      zone: z,
      idx,
      x: +clamp(n.x + side, 1.45, 8.55).toFixed(2),
      y: n.y,
    });
  }

  for (let i = 0; i < 4; i++) m.clouds.push({ x: sr(0, 8.5), y: sr(0.6, 2.8), w: sr(1.5, 3.0) });
  for (let i = 0; i < 4; i++) m.peaks.push({ x: sr(0, 10), h: sr(1.5, 2.8), w: sr(2.0, 3.6) });
  for (let tx = 0.6; tx < 9.6; tx += sr(1.3, 2.2)) {
    if (Math.abs(tx - m.nodes[0].x) < 1.1) continue;
    m.trees.push({ x: +tx.toFixed(2), h: +sr(1.2, 2.2).toFixed(2), tone: sky() });
  }
  return m;
}

const ROCK_SPRITE = {
  grass: 'block_topsoil',
  dirt: 'block_dirt',
  stone: 'block_limestone',
  deep: 'block_slate',
  granite: 'block_granite',
  obsidian: 'block_basalt',
  ember: 'block_magma',
  crust: 'block_crust',
};

export function drawMap(cv, ts, m, st, dpr = 1) {
  const W = COLS * ts;
  const H = ROWS * ts;
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  cv.style.width = `${W}px`;
  cv.style.height = `${H}px`;
  const x = cv.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.imageSmoothingEnabled = false;

  // Atmospheric dark twilight sky (matches always-dark luminous cavern aesthetic!)
  const skyGrad = x.createLinearGradient(0, 0, 0, SURFACE * ts);
  if (m.weather === 'sunset') {
    skyGrad.addColorStop(0, '#1B1633');
    skyGrad.addColorStop(1, '#5A3248');
  } else if (m.weather === 'dusk') {
    skyGrad.addColorStop(0, '#0F152B');
    skyGrad.addColorStop(1, '#2B2B52');
  } else {
    skyGrad.addColorStop(0, '#132038');
    skyGrad.addColorStop(1, '#263B59');
  }
  x.fillStyle = skyGrad;
  x.fillRect(0, 0, W, SURFACE * ts);

  // Stars & moon/sun glow
  const R = rng(hashStr('skypts:' + m.day));
  for (let i = 0; i < 24; i++) {
    x.fillStyle = i % 3 === 0 ? 'rgba(254,240,138,0.75)' : 'rgba(226,232,240,0.5)';
    x.fillRect(R() * W, R() * (SURFACE - 1.2) * ts, 2, 2);
  }
  x.fillStyle = m.weather === 'sunset' ? '#FDBA74' : '#FEF3C7';
  x.fillRect((m.sun.x - 0.35) * ts, (m.sun.y - 0.35) * ts, 0.7 * ts, 0.7 * ts);

  // Distant mountain silhouettes
  m.peaks.forEach((p) => {
    const px = p.x * ts;
    x.fillStyle = '#1E293B';
    for (let r = 0; r < p.h * 6; r++) {
      const wd = p.w * ts * (1 - r / (p.h * 6));
      x.fillRect(px - wd / 2, (SURFACE - r / 6) * ts, wd, ts / 6 + 1);
    }
  });

  // Underground strata drawn with finalized 32x32 pixel-art blocks
  for (let row = SURFACE; row < ROWS; row++) {
    const zi = zoneAt(row);
    const rockKey = zi === 0 ? (row === SURFACE ? 'grass' : 'dirt') : ZONES[zi].rock;
    const img = spriteImg(ROCK_SPRITE[rockKey] || 'block_dirt');
    for (let col = 0; col < COLS; col++) {
      if (img) x.drawImage(img, col * ts, row * ts, ts, ts);
      else {
        x.fillStyle = '#242028';
        x.fillRect(col * ts, row * ts, ts, ts);
      }
    }
  }

  // Subtle depth shading so nodes & paths pop clearly without muddying rock textures
  x.fillStyle = 'rgba(8, 7, 14, 0.22)';
  x.fillRect(0, (SURFACE + 1) * ts, W, (ROWS - SURFACE - 1) * ts);

  // Surface pixel trees
  const woodImg = spriteImg('block_wood');
  m.trees.forEach((t) => {
    const base = SURFACE * ts;
    const tx = t.x * ts;
    const h = t.h * ts;
    if (woodImg) x.drawImage(woodImg, tx - ts * 0.16, base - h * 0.55, ts * 0.32, h * 0.55);
    else { x.fillStyle = '#5C3A21'; x.fillRect(tx - ts * 0.14, base - h * 0.55, ts * 0.28, h * 0.55); }
    x.fillStyle = t.tone < 0.5 ? '#265935' : '#2E6B3E';
    x.fillRect(tx - ts * 0.52, base - h, ts * 1.04, h * 0.62);
    x.fillStyle = '#3E8C50';
    x.fillRect(tx - ts * 0.38, base - h - ts * 0.18, ts * 0.76, h * 0.32);
  });

  // Core fragment glints on the grass
  for (let k = 0; k < (st.fragments || 0); k++) {
    const gx = (m.nodes[0].x + (k % 2 ? 1 : -1) * (1.2 + k * 0.4)) * ts;
    const gy = (SURFACE + 0.12) * ts;
    x.fillStyle = '#C084FC';
    x.fillRect(gx - 3, gy - 3, 6, 6);
    x.fillStyle = '#FFFFFF';
    x.fillRect(gx - 1, gy - 1, 2, 2);
  }

  // Carved tunnels through dug boards
  const carve = new Set();
  const brush = (px, py, r, top = SURFACE + 1) => {
    for (let dy = -r; dy <= r; dy += 0.28) {
      for (let dx = -r; dx <= r; dx += 0.28) {
        if (dx * dx + dy * dy > r * r) continue;
        const cx = Math.floor(px + dx);
        const cy = Math.floor(py + dy);
        if (cy >= top && cx >= 0 && cx < COLS) carve.add(cy * COLS + cx);
      }
    }
  };
  const walk = (pts, w, top) => {
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
      const len = Math.hypot(bx - ax, by - ay);
      for (let s = 0; s <= len; s += 0.2) {
        const t = len ? s / len : 0;
        brush(ax + (bx - ax) * t, ay + (by - ay) * t, w, top);
      }
    }
  };

  m.segs.forEach((sg) => {
    if (st.dug(sg.to)) walk(sg.pts, sg.w, sg.from === 0 ? SURFACE : SURFACE + 1);
  });
  m.nodes.forEach((n, i) => {
    if (st.dug(i)) brush(n.x, n.y, 0.78, SURFACE);
  });
  m.camps.forEach((c) => {
    if (st.dug(c.idx)) brush(c.x, c.y, 0.72, SURFACE);
  });

  carve.forEach((k) => {
    const row = Math.floor(k / COLS);
    const col = k % COLS;
    x.fillStyle = 'rgba(10, 9, 16, 0.84)';
    x.fillRect(col * ts, row * ts, ts, ts);
  });

  // Warm lantern-gold trail line connecting dug boards
  x.strokeStyle = 'rgba(250, 204, 107, 0.75)';
  x.lineWidth = Math.max(2, ts * 0.075);
  x.setLineDash([ts * 0.16, ts * 0.16]);
  m.segs.forEach((sg) => {
    if (!st.dug(sg.to)) return;
    x.beginPath();
    sg.pts.forEach(([px, py], k) => {
      if (k === 0) x.moveTo(px * ts, py * ts);
      else x.lineTo(px * ts, py * ts);
    });
    x.stroke();
  });
  x.setLineDash([]);

  // Layer separator ledges
  for (let z = 1; z < NZ; z++) {
    const y = ZONE_TOP[z] * ts;
    x.fillStyle = 'rgba(0, 0, 0, 0.55)';
    x.fillRect(0, y - 2, W, 4);
  }

  // Unexplored cavern fog below frontier
  const fy = (st.maxY + 2.8) * ts;
  const fg = x.createLinearGradient(0, fy, 0, fy + 4.2 * ts);
  fg.addColorStop(0, 'rgba(11, 9, 15, 0)');
  fg.addColorStop(1, 'rgba(11, 9, 15, 0.96)');
  x.fillStyle = fg;
  x.fillRect(0, fy, W, Math.max(0, H - fy));
  x.fillStyle = 'rgba(11, 9, 15, 0.96)';
  x.fillRect(0, fy + 4.2 * ts, W, Math.max(0, H - (fy + 4.2 * ts)));

  // Ancient Core chamber shimmer when close
  const cz = NZ - 1;
  if (st.maxY > ZONE_TOP[cz] - 6) {
    const cy = (ZONE_TOP[cz] + CORE_ROWS * 0.56) * ts;
    const g = x.createRadialGradient(W / 2, cy, 0, W / 2, cy, ts * 3.8);
    g.addColorStop(0, 'rgba(192, 132, 252, 0.42)');
    g.addColorStop(0.6, 'rgba(249, 115, 22, 0.16)');
    g.addColorStop(1, 'rgba(11, 9, 15, 0)');
    x.fillStyle = g;
    x.fillRect(0, ZONE_TOP[cz] * ts, W, CORE_ROWS * ts);
  }
}
