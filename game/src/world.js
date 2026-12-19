// world.js — the island archipelago: terrain heights, runways, rings,
// cargo targets, trees, clouds and other fixed scenery of Skyward Rings.
// World units are metres. x points east, y points north, z is altitude.
// Headings are radians clockwise from north, the way a compass reads.

export const WORLD = {
  seaLevel: 0,
  ceiling: 1600,          // soft service ceiling of the courier plane
  bounds: 5200,           // turn-back warning past this radius
};

// Deterministic pseudo-random generator so every run (and every
// screenshot) sees the same archipelago.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Each island is a radial height profile with angular ridge noise.
// `flatten` runways are carved into the profile afterwards.
export const ISLANDS = [
  { name: "Home Atoll",   x: 0,     y: 0,     radius: 980,  peak: 150, seed: 11, lush: 0.9 },
  { name: "Palm Cay",     x: 2750,  y: 1950,  radius: 760,  peak: 215, seed: 23, lush: 1.0 },
  { name: "Ember Peak",   x: -2550, y: 2750,  radius: 1080, peak: 460, seed: 37, lush: 0.45 },
  { name: "Turtle Sands", x: 1950,  y: -2350, radius: 700,  peak: 70,  seed: 41, lush: 0.7 },
  { name: "Farhaven",     x: -2950, y: -1950, radius: 900,  peak: 280, seed: 53, lush: 0.85 },
  { name: "Gull Rock",    x: 420,   y: 3350,  radius: 430,  peak: 120, seed: 67, lush: 0.55 },
  { name: "Mistral Isle", x: 3450,  y: -650,  radius: 560,  peak: 170, seed: 71, lush: 0.8 },
];

// Runways are rectangles; heading is the direction of the strip axis.
export const RUNWAYS = [
  { name: "Home Atoll 09", x: -60,   y: -330,  heading: Math.PI / 2, length: 760, width: 48, elev: 9 },
  { name: "Farhaven 36",   x: -2950, y: -2150, heading: 0,           length: 680, width: 44, elev: 14 },
];

// The ring course: eight gates threading the archipelago. Each ring
// faces the direction of travel from the previous gate.
export const RINGS = [
  { x: 850,   y: 620,   z: 240, radius: 46 },
  { x: 1750,  y: 1250,  z: 320, radius: 44 },
  { x: 2680,  y: 2080,  z: 380, radius: 44 },
  { x: 1750,  y: 2900,  z: 470, radius: 42 },
  { x: 430,   y: 3320,  z: 520, radius: 42 },
  { x: -1050, y: 3050,  z: 560, radius: 42 },
  { x: -2150, y: 2350,  z: 480, radius: 44 },
  { x: -2950, y: 1250,  z: 380, radius: 48 },
];
for (let i = 0; i < RINGS.length; i++) {
  const prev = i === 0 ? { x: 0, y: -330 } : RINGS[i - 1];
  RINGS[i].heading = Math.atan2(RINGS[i].x - prev.x, RINGS[i].y - prev.y);
}

// Cargo drop targets: painted pads on three different islands.
export const CARGO_TARGETS = [
  { name: "Palm Cay village", x: 2620,  y: 1780,  radius: 55 },
  { name: "Turtle Sands camp", x: 1880, y: -2280, radius: 55 },
  { name: "Mistral lighthouse", x: 3380, y: -560, radius: 50 },
];

// Angular ridge noise, precomputed per island so contour rings nest.
const ridgeCache = new Map();
function ridgeFactors(island) {
  if (!ridgeCache.has(island.seed)) {
    const rng = makeRng(island.seed * 7919);
    const phases = [rng() * 6.28, rng() * 6.28, rng() * 6.28];
    const amps = [0.16, 0.1, 0.05];
    ridgeCache.set(island.seed, { phases, amps });
  }
  return ridgeCache.get(island.seed);
}

export function islandRadiusAt(island, angle) {
  const { phases, amps } = ridgeFactors(island);
  let f = 1;
  for (let i = 0; i < 3; i++) {
    f += amps[i] * Math.sin(angle * (i + 2) + phases[i]);
  }
  return island.radius * f;
}

// Raw island profile height at a point (before runway flattening).
function islandHeight(island, x, y) {
  const dx = x - island.x;
  const dy = y - island.y;
  const dist = Math.hypot(dx, dy);
  const edge = islandRadiusAt(island, Math.atan2(dy, dx));
  if (dist >= edge) return -30 * (1 - Math.min(1, (dist - edge) / 400));
  const t = 1 - dist / edge;                       // 1 at centre, 0 at shore
  const profile = Math.pow(t, 1.55);
  const ridges = 1 + 0.22 * Math.sin(Math.atan2(dy, dx) * 5 + island.seed) * t;
  return island.peak * profile * ridges - 6;
}

// Distance from a point to a runway rectangle (0 when inside).
export function runwayDistance(runway, x, y) {
  const dx = x - runway.x;
  const dy = y - runway.y;
  const along = dx * Math.sin(runway.heading) + dy * Math.cos(runway.heading);
  const across = dx * Math.cos(runway.heading) - dy * Math.sin(runway.heading);
  const overAlong = Math.max(0, Math.abs(along) - runway.length / 2);
  const overAcross = Math.max(0, Math.abs(across) - runway.width / 2);
  return { dist: Math.hypot(overAlong, overAcross), along, across };
}

// Terrain elevation anywhere in the world, runways carved flat.
export function terrainHeight(x, y) {
  let h = -26;                                     // open-ocean floor
  for (const island of ISLANDS) {
    const dx = x - island.x;
    const dy = y - island.y;
    if (dx * dx + dy * dy < (island.radius * 1.45) ** 2) {
      h = Math.max(h, islandHeight(island, x, y));
    }
  }
  for (const runway of RUNWAYS) {
    const { dist } = runwayDistance(runway, x, y);
    if (dist < 190) {
      const blend = Math.min(1, dist / 190);
      const smooth = blend * blend * (3 - 2 * blend);
      h = runway.elev * (1 - smooth) + h * smooth;
    }
  }
  return h;
}

// True when the point is over a runway strip (with a small margin).
export function overRunway(x, y, margin = 0) {
  for (const runway of RUNWAYS) {
    const { along, across } = runwayDistance(runway, x, y);
    if (Math.abs(along) <= runway.length / 2 + margin &&
        Math.abs(across) <= runway.width / 2 + margin) {
      return runway;
    }
  }
  return null;
}

// Scenery scatter, generated once with a fixed seed: palm and pine
// trees on green slopes, houses near the strips, boats, clouds, birds.
function scatterScenery() {
  const rng = makeRng(20261219);
  const trees = [];
  for (const island of ISLANDS) {
    const wanted = Math.round(150 * island.lush);
    let placed = 0;
    for (let tries = 0; tries < wanted * 6 && placed < wanted; tries++) {
      const angle = rng() * Math.PI * 2;
      const dist = Math.sqrt(rng()) * island.radius * 0.92;
      const x = island.x + Math.cos(angle) * dist;
      const y = island.y + Math.sin(angle) * dist;
      const z = terrainHeight(x, y);
      if (z < 7 || z > island.peak * 0.72) continue;
      if (overRunway(x, y, 55)) continue;
      trees.push({
        x, y, z,
        size: 13 + rng() * 12,
        palm: z < 42 && rng() < 0.75,
        lean: (rng() - 0.5) * 0.5,
        tone: rng(),
      });
      placed++;
    }
  }

  const buildings = [];
  const villageSpots = [
    { x: -320, y: -180 }, { x: 210, y: -470 }, { x: 2620, y: 1720 },
    { x: 1880, y: -2340 }, { x: -2720, y: -2050 }, { x: 3380, y: -700 },
  ];
  for (const spot of villageSpots) {
    const count = 5 + Math.floor(rng() * 5);
    for (let i = 0; i < count; i++) {
      const x = spot.x + (rng() - 0.5) * 230;
      const y = spot.y + (rng() - 0.5) * 170;
      const z = terrainHeight(x, y);
      if (z < 4 || overRunway(x, y, 40)) continue;
      buildings.push({
        x, y, z,
        w: 22 + rng() * 20, d: 18 + rng() * 16, h: 11 + rng() * 13,
        heading: rng() * Math.PI,
        wall: ["#f2e4c8", "#e8b4a0", "#cfe0ea", "#f6f0dc", "#e5cfa8"][Math.floor(rng() * 5)],
        roof: ["#b5502f", "#8c4a34", "#546e7a", "#a03d2d"][Math.floor(rng() * 4)],
      });
    }
  }

  const boats = [];
  for (let i = 0; i < 14; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = 1300 + rng() * 3200;
    const x = Math.cos(angle) * dist;
    const y = Math.sin(angle) * dist;
    if (terrainHeight(x, y) > -4) continue;
    boats.push({ x, y, heading: rng() * Math.PI * 2, size: 26 + rng() * 22, tone: rng() });
  }

  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rng() - 0.5) * 11000,
      y: (rng() - 0.5) * 11000,
      z: 620 + rng() * 520,
      size: 190 + rng() * 330,
      puffs: 4 + Math.floor(rng() * 4),
      seed: rng() * 100,
    });
  }

  const birds = [];
  for (let i = 0; i < 5; i++) {
    birds.push({
      cx: (rng() - 0.5) * 4200, cy: (rng() - 0.5) * 4200,
      z: 260 + rng() * 220, radius: 160 + rng() * 220,
      speed: 0.05 + rng() * 0.05, phase: rng() * 6.28, count: 5 + Math.floor(rng() * 4),
    });
  }

  return { trees, buildings, boats, clouds, birds };
}

export const SCENERY = scatterScenery();

// The lighthouse on Mistral Isle gets a rotating beam at render time.
export const LIGHTHOUSE = { x: 3450, y: -650 };
LIGHTHOUSE.z = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.y);
