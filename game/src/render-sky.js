// render-sky.js — gradient sky, sun, drifting clouds, birds and the
// open ocean with sun glints. Drawn first; terrain paints over it.

import { SCENERY, makeRng } from "./world.js";

// Fixed sun direction (late morning, high in the south-east).
export const SUN = { azimuth: 2.25, elevation: 0.72 };

const glintRng = makeRng(99173);
const GLINTS = Array.from({ length: 420 }, () => ({
  x: (glintRng() - 0.5) * 12000,
  y: (glintRng() - 0.5) * 12000,
  phase: glintRng() * 6.28,
  len: 14 + glintRng() * 30,
}));

export function drawSky(ctx, camera, time) {
  const { width, height } = camera;
  const horizon = Math.max(-80, Math.min(height + 80, camera.horizonY()));

  const sky = ctx.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
  sky.addColorStop(0, "#2e6fb8");
  sky.addColorStop(0.45, "#5fa8dc");
  sky.addColorStop(0.8, "#a8d4ef");
  sky.addColorStop(1, "#d9eef7");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  drawSun(ctx, camera);
  drawClouds(ctx, camera, time, false);

  // Ocean: deep blue at the horizon to teal in the foreground.
  const sea = ctx.createLinearGradient(0, horizon, 0, height);
  sea.addColorStop(0, "#7fb8d4");
  sea.addColorStop(0.12, "#3d84b4");
  sea.addColorStop(0.55, "#1f6396");
  sea.addColorStop(1, "#144a78");
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizon, width, height - horizon);

  drawGlints(ctx, camera, time);
}

function drawSun(ctx, camera) {
  const dist = 9000;
  const p = camera.project(
    camera.pos.x + Math.sin(SUN.azimuth) * Math.cos(SUN.elevation) * dist,
    camera.pos.y + Math.cos(SUN.azimuth) * Math.cos(SUN.elevation) * dist,
    camera.pos.z + Math.sin(SUN.elevation) * dist,
  );
  if (!p) return;
  const glow = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 190);
  glow.addColorStop(0, "rgba(255,248,214,0.95)");
  glow.addColorStop(0.18, "rgba(255,238,175,0.55)");
  glow.addColorStop(1, "rgba(255,238,175,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 190, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fffbe8";
  ctx.beginPath();
  ctx.arc(p.x, p.y, 30, 0, Math.PI * 2);
  ctx.fill();
}

// Clouds are billboarded puff clusters; near clouds are drawn again
// after the terrain so you can fly through their skirts.
export function drawClouds(ctx, camera, time, nearOnly) {
  const sorted = SCENERY.clouds
    .map((cloud) => {
      const drift = (time * 6 + cloud.seed * 40) % 12000;
      const x = cloud.x + drift - 6000 > 6000 ? cloud.x + drift - 12000 : cloud.x + drift - 0;
      const p = camera.project(x, cloud.y, cloud.z);
      return { cloud, p };
    })
    .filter((c) => c.p && c.p.depth > 320)
    .sort((a, b) => b.p.depth - a.p.depth);

  for (const { cloud, p } of sorted) {
    const near = p.depth < 1500;
    if (nearOnly !== near) continue;
    if (p.x < -500 || p.x > camera.width + 500 || p.y < -300 || p.y > camera.height + 200) continue;
    const s = Math.min(cloud.size * p.scale, 350);
    if (s < 6) continue;
    // Fade clouds that are close to the camera so they never white
    // out the whole frame when the plane skims one.
    const fade = Math.min(1, Math.max(0.25, (p.depth - 320) / 900));
    ctx.globalAlpha = fade;
    const rng = makeRng(Math.floor(cloud.seed * 1000) + 7);
    ctx.save();
    for (let i = 0; i < cloud.puffs; i++) {
      const ox = (rng() - 0.5) * s * 1.5;
      const oy = (rng() - 0.5) * s * 0.34;
      const r = s * (0.3 + rng() * 0.3);
      const shade = ctx.createRadialGradient(
        p.x + ox, p.y + oy - r * 0.35, r * 0.1,
        p.x + ox, p.y + oy, r,
      );
      shade.addColorStop(0, "rgba(255,255,255,0.92)");
      shade.addColorStop(0.7, "rgba(244,249,253,0.75)");
      shade.addColorStop(1, "rgba(220,234,245,0)");
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.arc(p.x + ox, p.y + oy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

function drawGlints(ctx, camera, time) {
  ctx.save();
  ctx.lineCap = "round";
  for (const glint of GLINTS) {
    const p = camera.project(glint.x, glint.y, 0);
    if (!p || p.depth > 6500) continue;
    if (p.x < -40 || p.x > camera.width + 40 || p.y < 0 || p.y > camera.height) continue;
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(time * 1.7 + glint.phase));
    const fade = Math.max(0, 1 - p.depth / 6500);
    ctx.strokeStyle = `rgba(214,240,252,${(0.5 * twinkle * fade).toFixed(3)})`;
    ctx.lineWidth = Math.max(1, 2.4 * fade);
    const len = glint.len * p.scale * 2.2;
    ctx.beginPath();
    ctx.moveTo(p.x - len / 2, p.y);
    ctx.lineTo(p.x + len / 2, p.y);
    ctx.stroke();
  }
  ctx.restore();
}

// Small flocks circling the islands — pure life, no gameplay.
export function drawBirds(ctx, camera, time) {
  ctx.save();
  ctx.strokeStyle = "rgba(28,44,58,0.8)";
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  for (const flock of SCENERY.birds) {
    for (let i = 0; i < flock.count; i++) {
      const a = flock.phase + time * flock.speed + i * 0.16;
      const x = flock.cx + Math.cos(a) * flock.radius + (i % 3) * 14;
      const y = flock.cy + Math.sin(a) * flock.radius + Math.floor(i / 3) * 16;
      const p = camera.project(x, y, flock.z + Math.sin(time * 2 + i) * 3);
      if (!p || p.depth > 2600) continue;
      const s = Math.max(2, 3.4 * p.scale);
      const flap = Math.sin(time * 9 + i * 1.7) * s * 0.55;
      ctx.beginPath();
      ctx.moveTo(p.x - s, p.y + flap);
      ctx.quadraticCurveTo(p.x - s * 0.3, p.y - s * 0.3, p.x, p.y);
      ctx.quadraticCurveTo(p.x + s * 0.3, p.y - s * 0.3, p.x + s, p.y + flap);
      ctx.stroke();
    }
  }
  ctx.restore();
}
