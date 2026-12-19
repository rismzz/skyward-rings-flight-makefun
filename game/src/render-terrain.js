// render-terrain.js — islands as nested contour bands (sand, grass,
// forest, rock, snow), runways with markings and edge lights, trees,
// village buildings, boats and the Mistral lighthouse. Everything is
// painter-sorted by depth so nearer scenery covers farther scenery.

import {
  ISLANDS, RUNWAYS, SCENERY, LIGHTHOUSE,
  islandRadiusAt, terrainHeight,
} from "./world.js";

const BANDS = [
  { upTo: 0.015, color: "#e8d9a8" },   // wet sand
  { upTo: 0.05,  color: "#dcc98f" },   // dry sand
  { upTo: 0.16,  color: "#8fbf6a" },   // meadow
  { upTo: 0.34,  color: "#5da154" },   // grass
  { upTo: 0.55,  color: "#3f7d46" },   // forest
  { upTo: 0.76,  color: "#6d7a5e" },   // scrub rock
  { upTo: 0.92,  color: "#8a8578" },   // bare rock
  { upTo: 1.01,  color: "#f4f7f5" },   // summit snow / pale cap
];

function bandColor(fraction, island) {
  for (const band of BANDS) {
    if (fraction <= band.upTo) {
      // Ember Peak is volcanic: dark basalt instead of green.
      if (island.name === "Ember Peak" && fraction > 0.16 && fraction <= 0.92) {
        return fraction > 0.55 ? "#5d534c" : "#77685a";
      }
      return band.color;
    }
  }
  return "#f4f7f5";
}

// One island: foam ring, shallow-water halo, then contour bands from
// the shoreline up to the summit. Contour radius shrinks with height
// using the same profile the physics heightfield uses.
function drawIsland(ctx, camera, island) {
  const segments = 56;
  const ringPoint = (fraction, i) => {
    const angle = (i / segments) * Math.PI * 2;
    const edge = islandRadiusAt(island, angle);
    // Invert the height profile h = peak * (1 - d/edge)^1.55.
    const dist = edge * (1 - Math.pow(Math.max(0, fraction), 1 / 1.55));
    const x = island.x + Math.cos(angle) * dist;
    const y = island.y + Math.sin(angle) * dist;
    return camera.project(x, y, Math.max(0, island.peak * fraction - 6));
  };

  // Shallow turquoise halo + foam line at the water's edge.
  for (const [grow, color] of [[1.16, "rgba(94,196,205,0.35)"], [1.045, "rgba(255,255,255,0.55)"]]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const edge = islandRadiusAt(island, angle) * grow;
      const p = camera.project(
        island.x + Math.cos(angle) * edge,
        island.y + Math.sin(angle) * edge, 0,
      );
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; }
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Slope strips between consecutive contour rings, painter-sorted
  // far-to-near and shaded by aspect against the sun, so hills read
  // as solid ground from a low approach as well as from altitude.
  const levels = [0, 0.015, 0.05, 0.11, 0.2, 0.32, 0.46, 0.62, 0.78, 0.9, 1];
  const rings = levels.map((fraction) => {
    const pts = [];
    for (let i = 0; i < segments; i++) pts.push(ringPoint(fraction, i));
    return pts;
  });
  const strips = [];
  for (let l = 0; l < levels.length - 1; l++) {
    const base = bandColor(levels[l + 1], island);
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      const quadPts = [rings[l][i], rings[l][j], rings[l + 1][j], rings[l + 1][i]];
      if (quadPts.some((p) => !p)) continue;
      const depth = quadPts.reduce((sum, p) => sum + p.depth, 0) / 4;
      const angle = ((i + 0.5) / segments) * Math.PI * 2;
      // Sun sits south-east (azimuth 2.25 rad from north); slopes
      // facing it catch light, opposite slopes fall into shade.
      const aspect = Math.cos(angle - (Math.PI / 2 - 2.25));
      const light = Math.round(aspect * 17 - levels[l] * 6);
      strips.push({ quadPts, depth, color: shade(base, light) });
    }
  }
  strips.sort((a, b) => b.depth - a.depth);
  for (const strip of strips) {
    ctx.fillStyle = strip.color;
    // Stroking in the same colour seals anti-aliasing seams between
    // neighbouring slope strips.
    ctx.strokeStyle = strip.color;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(strip.quadPts[0].x, strip.quadPts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(strip.quadPts[i].x, strip.quadPts[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Summit cap shading so peaks read as three-dimensional.
  const summit = camera.project(island.x, island.y, island.peak - 6);
  if (summit && island.peak > 130) {
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.beginPath();
    ctx.ellipse(summit.x, summit.y, 26 * summit.scale, 9 * summit.scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Projected quad from four world corners; returns false if clipped.
function quad(ctx, camera, corners, fill) {
  const pts = corners.map(([x, y, z]) => camera.project(x, y, z));
  if (pts.some((p) => !p)) return false;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fill();
  return true;
}

function runwayCorners(runway, along0, along1, across0, across1, lift = 0) {
  const s = Math.sin(runway.heading);
  const c = Math.cos(runway.heading);
  const at = (along, across) => [
    runway.x + along * s + across * c,
    runway.y + along * c - across * s,
    runway.elev + lift,
  ];
  return [at(along0, across0), at(along1, across0), at(along1, across1), at(along0, across1)];
}

function drawRunway(ctx, camera, runway, time) {
  const half = runway.length / 2;
  const w = runway.width / 2;
  // Apron, asphalt, edge stripes.
  quad(ctx, camera, runwayCorners(runway, -half - 26, half + 26, -w - 15, w + 15, 0.1), "#9aa39b");
  quad(ctx, camera, runwayCorners(runway, -half, half, -w, w, 0.25), "#3c4249");
  quad(ctx, camera, runwayCorners(runway, -half, half, -w, -w + 1.6, 0.4), "#e8ecec");
  quad(ctx, camera, runwayCorners(runway, -half, half, w - 1.6, w, 0.4), "#e8ecec");
  // Centreline dashes.
  for (let a = -half + 30; a < half - 20; a += 52) {
    quad(ctx, camera, runwayCorners(runway, a, a + 26, -0.9, 0.9, 0.4), "#f5f7f7");
  }
  // Threshold piano keys at both ends.
  for (const end of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      const a0 = end > 0 ? half - 34 : -half + 8;
      quad(ctx, camera,
        runwayCorners(runway, a0, a0 + 26, i * 6 - 1.7, i * 6 + 1.7, 0.4), "#f5f7f7");
    }
    // Touchdown zone bars.
    for (const off of [70, 120]) {
      const a0 = end > 0 ? half - off - 22 : -half + off;
      quad(ctx, camera, runwayCorners(runway, a0, a0 + 22, -9, -4.5, 0.4), "#dfe6e6");
      quad(ctx, camera, runwayCorners(runway, a0, a0 + 22, 4.5, 9, 0.4), "#dfe6e6");
    }
  }
  // Edge lights, gently pulsing.
  const pulse = 0.65 + 0.35 * Math.sin(time * 2.4);
  for (let a = -half; a <= half; a += 64) {
    for (const side of [-1, 1]) {
      const [x, y, z] = runwayCorners(runway, a, a, side * (w + 3), side * (w + 3), 1.2)[0];
      const p = camera.project(x, y, z);
      if (!p || p.depth > 4200) continue;
      ctx.fillStyle = `rgba(255,214,120,${pulse.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.2, 0.55 * p.scale), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // PAPI-style glidepath lights beside the near threshold.
  for (let i = 0; i < 4; i++) {
    const [x, y, z] = runwayCorners(runway, -half + 90, -half + 90, -w - 9 - i * 5, -w - 9 - i * 5, 1.4)[0];
    const p = camera.project(x, y, z);
    if (!p) continue;
    ctx.fillStyle = i < 2 ? "#ff5a4e" : "#ffffff";
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1.4, 0.7 * p.scale), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTree(ctx, camera, tree) {
  const base = camera.project(tree.x, tree.y, tree.z);
  if (!base || base.depth > 3400) return;
  const s = tree.size * base.scale;
  if (s < 2.2) return;
  ctx.save();
  ctx.translate(base.x, base.y);
  if (tree.palm) {
    ctx.strokeStyle = "#8a6b48";
    ctx.lineWidth = Math.max(1, s * 0.07);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(tree.lean * s * 0.4, -s * 0.55, tree.lean * s, -s);
    ctx.stroke();
    ctx.strokeStyle = tree.tone > 0.5 ? "#3e8f4f" : "#2f7d43";
    ctx.lineWidth = Math.max(1, s * 0.06);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + tree.tone * 2;
      ctx.beginPath();
      ctx.moveTo(tree.lean * s, -s);
      ctx.quadraticCurveTo(
        tree.lean * s + Math.cos(a) * s * 0.42, -s - Math.abs(Math.sin(a)) * s * 0.2 - s * 0.12,
        tree.lean * s + Math.cos(a) * s * 0.62, -s + s * 0.16,
      );
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = "#6e5138";
    ctx.fillRect(-s * 0.045, -s * 0.22, s * 0.09, s * 0.22);
    const greens = ["#2e6b3a", "#357a41", "#2a5f36"];
    ctx.fillStyle = greens[Math.floor(tree.tone * 3) % 3];
    for (let tier = 0; tier < 3; tier++) {
      const wTier = s * (0.52 - tier * 0.13);
      const yBase = -s * (0.18 + tier * 0.27);
      ctx.beginPath();
      ctx.moveTo(-wTier / 2, yBase);
      ctx.lineTo(wTier / 2, yBase);
      ctx.lineTo(0, yBase - s * 0.42);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawBuilding(ctx, camera, b) {
  const c = Math.cos(b.heading);
  const s = Math.sin(b.heading);
  const corner = (dx, dy, dz) => [
    b.x + dx * c - dy * s,
    b.y + dx * s + dy * c,
    b.z + dz,
  ];
  const hw = b.w / 2;
  const hd = b.d / 2;
  // Walls sink 5 m into the slope so downhill corners never float.
  quad(ctx, camera, [corner(-hw, -hd, -5), corner(hw, -hd, -5), corner(hw, -hd, b.h), corner(-hw, -hd, b.h)], shade(b.wall, -18));
  quad(ctx, camera, [corner(hw, -hd, -5), corner(hw, hd, -5), corner(hw, hd, b.h), corner(hw, -hd, b.h)], shade(b.wall, -38));
  quad(ctx, camera, [corner(-hw, hd, -5), corner(-hw, -hd, -5), corner(-hw, -hd, b.h), corner(-hw, hd, b.h)], b.wall);
  quad(ctx, camera, [corner(-hw - 2, -hd - 2, b.h), corner(hw + 2, -hd - 2, b.h), corner(hw + 2, hd + 2, b.h), corner(-hw - 2, hd + 2, b.h)], b.roof);
  const ridge0 = corner(-hw, 0, b.h + b.d * 0.22);
  const ridge1 = corner(hw, 0, b.h + b.d * 0.22);
  quad(ctx, camera, [corner(-hw - 2, -hd - 2, b.h), corner(hw + 2, -hd - 2, b.h), ridge1, ridge0], shade(b.roof, 16));
  quad(ctx, camera, [corner(hw + 2, hd + 2, b.h), corner(-hw - 2, hd + 2, b.h), ridge0, ridge1], shade(b.roof, -14));
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amount));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (n & 255) + amount));
  return `rgb(${r},${g},${b})`;
}

function drawBoat(ctx, camera, boat, time) {
  const bob = Math.sin(time * 1.3 + boat.x * 0.01) * 0.5;
  const p = camera.project(boat.x, boat.y, bob);
  if (!p || p.depth > 4500) return;
  const s = boat.size * p.scale;
  if (s < 3) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  // Wake.
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = Math.max(1, s * 0.05);
  ctx.beginPath();
  ctx.moveTo(-s * 0.2, s * 0.1);
  ctx.lineTo(-s * 1.5, s * 0.34);
  ctx.moveTo(s * 0.2, s * 0.1);
  ctx.lineTo(s * 1.5, s * 0.34);
  ctx.stroke();
  // Hull and sail.
  ctx.fillStyle = boat.tone > 0.5 ? "#c94f38" : "#31597e";
  ctx.beginPath();
  ctx.moveTo(-s * 0.55, 0);
  ctx.lineTo(s * 0.55, 0);
  ctx.lineTo(s * 0.34, s * 0.2);
  ctx.lineTo(-s * 0.34, s * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#5a4632";
  ctx.lineWidth = Math.max(1, s * 0.04);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -s * 1.15);
  ctx.stroke();
  ctx.fillStyle = "rgba(250,248,240,0.95)";
  ctx.beginPath();
  ctx.moveTo(s * 0.05, -s * 1.12);
  ctx.lineTo(s * 0.05, -s * 0.08);
  ctx.lineTo(s * 0.52, -s * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(240,236,224,0.9)";
  ctx.beginPath();
  ctx.moveTo(-s * 0.05, -s * 1.05);
  ctx.lineTo(-s * 0.05, -s * 0.08);
  ctx.lineTo(-s * 0.4, -s * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawLighthouse(ctx, camera, time) {
  const base = camera.project(LIGHTHOUSE.x, LIGHTHOUSE.y, LIGHTHOUSE.z);
  if (!base || base.depth > 6000) return;
  const h = 64 * base.scale;
  const w = 9 * base.scale;
  if (h < 4) return;
  ctx.save();
  ctx.translate(base.x, base.y);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i % 2 ? "#e8e2d4" : "#c23b2e";
    const y0 = -h * (i / 5);
    const y1 = -h * ((i + 1) / 5);
    const w0 = w * (1 - i * 0.09);
    const w1 = w * (1 - (i + 1) * 0.09);
    ctx.beginPath();
    ctx.moveTo(-w0 / 2, y0);
    ctx.lineTo(w0 / 2, y0);
    ctx.lineTo(w1 / 2, y1);
    ctx.lineTo(-w1 / 2, y1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = "#2c3540";
  ctx.fillRect(-w * 0.34, -h - w * 0.5, w * 0.68, w * 0.5);
  // Rotating beam.
  const beamAngle = time * 0.55;
  const lampY = -h - w * 0.25;
  const beam = ctx.createLinearGradient(0, lampY, Math.cos(beamAngle) * h * 3.4, lampY + Math.sin(beamAngle) * h * 0.5);
  beam.addColorStop(0, "rgba(255,240,180,0.5)");
  beam.addColorStop(1, "rgba(255,240,180,0)");
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(0, lampY);
  ctx.lineTo(Math.cos(beamAngle) * h * 3.4, lampY + Math.sin(beamAngle) * h * 0.5 - h * 0.22);
  ctx.lineTo(Math.cos(beamAngle) * h * 3.4, lampY + Math.sin(beamAngle) * h * 0.5 + h * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#fff3b0";
  ctx.beginPath();
  ctx.arc(0, lampY, Math.max(1.6, w * 0.2), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Full terrain pass: islands far-to-near, then runways, then the
// sorted scatter (trees, buildings, boats, lighthouse).
export function drawTerrain(ctx, camera, time) {
  const islands = [...ISLANDS].sort((a, b) => {
    const da = (a.x - camera.pos.x) ** 2 + (a.y - camera.pos.y) ** 2;
    const db = (b.x - camera.pos.x) ** 2 + (b.y - camera.pos.y) ** 2;
    return db - da;
  });
  for (const island of islands) {
    const dist = Math.hypot(island.x - camera.pos.x, island.y - camera.pos.y);
    if (dist > 9500) continue;
    drawIsland(ctx, camera, island);
  }

  for (const runway of RUNWAYS) drawRunway(ctx, camera, runway, time);

  const scatter = [];
  for (const tree of SCENERY.trees) scatter.push({ kind: "tree", item: tree, x: tree.x, y: tree.y });
  for (const b of SCENERY.buildings) scatter.push({ kind: "building", item: b, x: b.x, y: b.y });
  for (const boat of SCENERY.boats) scatter.push({ kind: "boat", item: boat, x: boat.x, y: boat.y });
  scatter.push({ kind: "lighthouse", item: LIGHTHOUSE, x: LIGHTHOUSE.x, y: LIGHTHOUSE.y });
  scatter.sort((a, b) => {
    const da = (a.x - camera.pos.x) ** 2 + (a.y - camera.pos.y) ** 2;
    const db = (b.x - camera.pos.x) ** 2 + (b.y - camera.pos.y) ** 2;
    return db - da;
  });
  for (const entry of scatter) {
    if (entry.kind === "tree") drawTree(ctx, camera, entry.item);
    else if (entry.kind === "building") drawBuilding(ctx, camera, entry.item);
    else if (entry.kind === "boat") drawBoat(ctx, camera, entry.item, time);
    else drawLighthouse(ctx, camera, time);
  }
}

// Soft blob shadow on the ground below the plane — the single best
// altitude cue in a chase view.
export function drawPlaneShadow(ctx, camera, plane) {
  const groundZ = Math.max(terrainHeight(plane.x, plane.y), 0);
  const agl = plane.z - groundZ;
  if (agl > 700) return;
  const p = camera.project(plane.x, plane.y, groundZ + 0.4);
  if (!p) return;
  const alpha = Math.max(0.05, 0.42 - agl / 1600);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(-plane.bank * 0.4);
  ctx.fillStyle = `rgba(10,26,38,${alpha.toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, 6.4 * p.scale, 1.7 * p.scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 1.1 * p.scale, 1.1 * p.scale, 3.4 * p.scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
