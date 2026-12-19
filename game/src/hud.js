// hud.js — flight instruments and mission readouts: compass strip,
// altitude and airspeed tapes, artificial horizon, throttle/fuel/
// damage bars, island minimap, objective marker and warnings.
// Everything is drawn in a dark-glass style with amber accents so it
// stays readable over bright sky and sea alike.

import { ISLANDS, RUNWAYS } from "./world.js";
import { headingDegrees } from "./flight-model.js";

const PANEL = "rgba(10,24,38,0.62)";
const PANEL_EDGE = "rgba(150,200,235,0.35)";
const INK = "#eaf4fb";
const DIM = "#9fc3dd";
const AMBER = "#ffd166";
const RED = "#ff6b5e";
const GREEN = "#5edc8c";

function panel(ctx, x, y, w, h, r = 10) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = INK, align = "left", weight = 600) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
}

export function drawHud(ctx, camera, plane, mission, time) {
  const { width, height } = camera;
  drawCompass(ctx, width, plane);
  drawMissionPanel(ctx, mission);
  drawScorePanel(ctx, width, mission);
  drawAltitudeTape(ctx, height, plane);
  drawSpeedTape(ctx, width, height, plane);
  drawEngineBars(ctx, height, plane);
  drawArtificialHorizon(ctx, width, height, plane);
  drawMinimap(ctx, width, height, plane, mission);
  drawObjectiveMarker(ctx, camera, plane, mission, time);
  drawFlightPathMarker(ctx, width, height, plane);
  drawWarnings(ctx, width, height, plane, mission, time);
  if (mission.banner && mission.banner.until > time) {
    drawBanner(ctx, width, mission.banner.text, mission.banner.sub);
  }
}

function drawCompass(ctx, width, plane) {
  const w = 470;
  const x = width / 2 - w / 2;
  const y = 14;
  panel(ctx, x, y, w, 40);
  const heading = headingDegrees(plane);
  const pxPerDeg = w / 120;                       // 120 degrees visible
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, 40, 10);
  ctx.clip();
  const cardinals = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" };
  for (let deg = Math.floor((heading - 62) / 5) * 5; deg <= heading + 62; deg += 5) {
    const norm = ((deg % 360) + 360) % 360;
    const sx = width / 2 + (deg - heading) * pxPerDeg;
    if (norm % 45 === 0) {
      text(ctx, cardinals[norm], sx, y + 15, 17, norm === 0 ? AMBER : INK, "center", 800);
      ctx.fillStyle = DIM;
      ctx.fillRect(sx - 1, y + 27, 2, 8);
    } else if (norm % 30 === 0) {
      text(ctx, String(norm / 10).padStart(2, "0"), sx, y + 14, 12, DIM, "center", 700);
      ctx.fillStyle = DIM;
      ctx.fillRect(sx - 0.75, y + 28, 1.5, 7);
    } else {
      ctx.fillStyle = "rgba(159,195,221,0.6)";
      ctx.fillRect(sx - 0.5, y + 30, 1, 5);
    }
  }
  ctx.restore();
  // Lubber line + digital heading.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 7, y + 40);
  ctx.lineTo(width / 2 + 7, y + 40);
  ctx.lineTo(width / 2, y + 50);
  ctx.closePath();
  ctx.fill();
  panel(ctx, width / 2 - 34, y + 52, 68, 26, 7);
  text(ctx, `${String(Math.round(heading)).padStart(3, "0")}°`, width / 2, y + 66, 16, AMBER, "center", 800);
}

function drawMissionPanel(ctx, mission) {
  panel(ctx, 16, 14, 362, 78);
  text(ctx, mission.title, 30, 36, 19, AMBER, "left", 800);
  text(ctx, mission.objective, 30, 60, 15, INK, "left", 600);
  text(ctx, mission.progress, 30, 80, 13.5, DIM, "left", 600);
}

function drawScorePanel(ctx, width, mission) {
  const w = 196;
  const x = width - w - 16;
  panel(ctx, x, 14, w, 78);
  text(ctx, "SCORE", x + 16, 33, 12, DIM, "left", 700);
  text(ctx, mission.score.toLocaleString("en-US"), x + w - 16, 34, 24, INK, "right", 800);
  text(ctx, "TIME", x + 16, 66, 12, DIM, "left", 700);
  const t = Math.max(0, mission.elapsed);
  const clock = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  text(ctx, clock, x + w - 16, 66, 20, mission.timeLeft !== null && mission.timeLeft < 30 ? RED : INK, "right", 800);
}

// Vertical tape shared by altitude (left) and airspeed (right).
function drawTape(ctx, x, height, value, step, label, unit, colorFor) {
  const h = 316;
  const y = height / 2 - h / 2;
  panel(ctx, x, y, 74, h);
  text(ctx, label, x + 37, y + 18, 11.5, DIM, "center", 700);
  const pxPerUnit = h / (step * 8);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y + 30, 74, h - 58, 8);
  ctx.clip();
  const first = Math.floor((value - step * 4.2) / step) * step;
  for (let v = first; v <= value + step * 4.2; v += step) {
    if (v < 0) continue;
    const sy = height / 2 - (v - value) * pxPerUnit;
    if (sy < y + 40 || sy > y + h - 34) continue;
    ctx.fillStyle = colorFor ? colorFor(v) : DIM;
    ctx.fillRect(x + 8, sy - 0.75, 12, 1.5);
    text(ctx, String(Math.round(v)), x + 66, sy, 13, INK, "right", 600);
  }
  ctx.restore();
  // Current-value window (opaque, so tick labels never show through).
  ctx.fillStyle = "#16293c";
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x + 4, height / 2 - 17, 66, 34, 7);
  ctx.fill();
  ctx.stroke();
  text(ctx, String(Math.round(value)), x + 37, height / 2 + 1, 21, AMBER, "center", 800);
  text(ctx, unit, x + 37, y + h - 15, 11, DIM, "center", 700);
}

function drawAltitudeTape(ctx, height, plane) {
  drawTape(ctx, 16, height, plane.z * 3.281, 200, "ALTITUDE", "FEET");
  // Vertical-speed needle beside the tape.
  const x = 98;
  const cy = height / 2;
  panel(ctx, x, cy - 74, 30, 148);
  const vs = plane.verticalSpeed * 196.85;        // feet per minute
  const frac = Math.max(-1, Math.min(1, vs / 2000));
  ctx.strokeStyle = DIM;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 6, cy);
  ctx.lineTo(x + 24, cy);
  ctx.stroke();
  ctx.fillStyle = Math.abs(vs) > 1200 ? RED : GREEN;
  ctx.beginPath();
  ctx.moveTo(x + 15, cy - frac * 62 - 6);
  ctx.lineTo(x + 23, cy - frac * 62 + 5);
  ctx.lineTo(x + 7, cy - frac * 62 + 5);
  ctx.closePath();
  ctx.fill();
  text(ctx, "VS", x + 15, cy - 60, 10.5, DIM, "center", 700);
  text(ctx, `${vs >= 0 ? "+" : ""}${Math.round(vs / 10) * 10}`, x + 15, cy + 60, 10.5, INK, "center", 700);
}

function drawSpeedTape(ctx, width, height, plane) {
  const knots = plane.speed * 1.944;
  drawTape(ctx, width - 90, height, knots, 20, "AIRSPEED", "KNOTS",
    (v) => (v < 48 ? RED : v < 70 ? AMBER : DIM));
  if (plane.stalled) {
    text(ctx, "STALL", width - 53, height / 2 - 196, 17, RED, "center", 900);
  }
}

function bar(ctx, x, y, w, frac, color, label, valueText) {
  text(ctx, label, x, y + 7, 11.5, DIM, "left", 700);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.beginPath();
  ctx.roundRect(x + 62, y, w, 14, 4);
  ctx.fill();
  ctx.fillStyle = color;
  if (frac > 0.005) {
    ctx.beginPath();
    ctx.roundRect(x + 62, y, Math.max(6, w * Math.min(1, frac)), 14, 4);
    ctx.fill();
  }
  text(ctx, valueText, x + 70 + w, y + 7, 12.5, INK, "left", 700);
}

function drawEngineBars(ctx, height, plane) {
  const y = height - 118;
  panel(ctx, 16, y, 344, 102);
  bar(ctx, 30, y + 14, 104, plane.throttle, AMBER, "THROTTLE", `${Math.round(plane.throttle * 100)}%`);
  bar(ctx, 30, y + 42, 104, plane.fuel / 100,
    plane.fuel < 18 ? RED : plane.fuel < 38 ? AMBER : GREEN,
    "FUEL", `${Math.round(plane.fuel)}`);
  bar(ctx, 30, y + 70, 104, plane.damage / 100,
    plane.damage > 60 ? RED : plane.damage > 28 ? AMBER : "#7fb8d4",
    "DAMAGE", `${Math.round(plane.damage)}%`);
  // Gear + engine telltales.
  const gearColor = plane.gearDown ? GREEN : DIM;
  text(ctx, plane.gearDown ? "● GEAR DOWN" : "○ GEAR UP", 244, y + 21, 12, gearColor, "left", 800);
  text(ctx, plane.engineOn ? "● ENGINE" : "○ ENGINE OUT", 244, y + 49, 12,
    plane.engineOn ? GREEN : RED, "left", 800);
  text(ctx, plane.onGround ? "● ON GROUND" : "○ AIRBORNE", 244, y + 77, 12,
    plane.onGround ? AMBER : DIM, "left", 800);
}

function drawArtificialHorizon(ctx, width, height, plane) {
  const cx = width / 2 - 196;
  const cy = height - 67;
  const r = 50;
  panel(ctx, cx - 62, cy - 62, 124, 124, 14);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.bank);
  const pitchPx = plane.pitch * 62;
  ctx.fillStyle = "#4a90c4";
  ctx.fillRect(-r - 8, -r - 8 + pitchPx, (r + 8) * 2, r + 8 - pitchPx);
  ctx.fillStyle = "#8a6a44";
  ctx.fillRect(-r - 8, pitchPx, (r + 8) * 2, r + 8);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-r - 8, pitchPx - 1, (r + 8) * 2, 2);
  for (const deg of [-20, -10, 10, 20]) {
    const ly = pitchPx - deg * 1.08;
    ctx.fillRect(-14, ly - 0.75, 28, 1.5);
  }
  ctx.restore();
  // Fixed aircraft symbol + bank pointer.
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy);
  ctx.lineTo(cx - 10, cy);
  ctx.lineTo(cx - 10, cy + 7);
  ctx.moveTo(cx + 30, cy);
  ctx.lineTo(cx + 10, cy);
  ctx.lineTo(cx + 10, cy + 7);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
  const bankA = -Math.PI / 2 - plane.bank;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(bankA) * (r - 3), cy + Math.sin(bankA) * (r - 3));
  ctx.lineTo(cx + Math.cos(bankA + 0.14) * (r - 13), cy + Math.sin(bankA + 0.14) * (r - 13));
  ctx.lineTo(cx + Math.cos(bankA - 0.14) * (r - 13), cy + Math.sin(bankA - 0.14) * (r - 13));
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
}

function drawMinimap(ctx, width, height, plane, mission) {
  const size = 196;
  const x = width - size - 16;
  const y = height - size - 16;
  panel(ctx, x, y, size, size, 14);
  const cx = x + size / 2;
  const cy = y + size / 2;
  const scale = (size / 2 - 12) / 4600;
  const toMap = (wx, wy) => [cx + wx * scale, cy - wy * scale];

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 14);
  ctx.clip();
  ctx.fillStyle = "rgba(23,74,120,0.55)";
  ctx.fillRect(x, y, size, size);
  for (const island of ISLANDS) {
    const [ix, iy] = toMap(island.x, island.y);
    ctx.fillStyle = island.name === "Ember Peak" ? "#7a6a58" : "#4d8a52";
    ctx.beginPath();
    ctx.arc(ix, iy, island.radius * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(232,217,168,0.8)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  for (const runway of RUNWAYS) {
    const [rx, ry] = toMap(runway.x, runway.y);
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(runway.heading);
    ctx.fillStyle = "#e8ecec";
    ctx.fillRect(-2, -runway.length * scale / 2, 4, runway.length * scale);
    ctx.restore();
  }
  if (mission.target) {
    const [tx, ty] = toMap(mission.target.x, mission.target.y);
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ty, 8 + Math.sin(performance.now() / 240) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.arc(tx, ty, 3, 0, Math.PI * 2);
    ctx.fill();
    // Dashed course line from plane to target.
    const [px, py] = toMap(plane.x, plane.y);
    ctx.strokeStyle = "rgba(255,209,102,0.55)";
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Plane wedge.
  const [px, py] = toMap(plane.x, plane.y);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(plane.heading);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#e4572e";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(7, 8);
  ctx.lineTo(0, 4);
  ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  text(ctx, "N", cx, y + 13, 12, AMBER, "center", 800);
  text(ctx, "ARCHIPELAGO", x + 12, y + size - 13, 10.5, DIM, "left", 700);
}

// Diamond marker over the current objective, clamped to the screen
// edge with a distance readout when it is off-screen or behind.
function drawObjectiveMarker(ctx, camera, plane, mission, time) {
  if (!mission.target) return;
  const t = mission.target;
  const dist = Math.hypot(t.x - plane.x, t.y - plane.y, (t.z ?? plane.z) - plane.z);
  const p = camera.project(t.x, t.y, t.z ?? 120);
  const margin = 54;
  let mx;
  let my;
  let onScreen = false;
  if (p && p.x > margin && p.x < camera.width - margin && p.y > margin && p.y < camera.height - margin) {
    mx = p.x;
    my = p.y;
    onScreen = true;
  } else {
    // Direction from heading error + relative altitude.
    const bearing = Math.atan2(t.x - plane.x, t.y - plane.y);
    let err = bearing - plane.heading;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    mx = camera.width / 2 + Math.max(-1, Math.min(1, err / 1.1)) * (camera.width / 2 - margin);
    const altErr = ((t.z ?? plane.z) - plane.z) / 420;
    my = camera.height / 2 - Math.max(-1, Math.min(1, altErr)) * (camera.height / 2 - margin - 40);
    if (Math.abs(err) > 2.4) my = camera.height - margin - 30;
  }
  const pulse = 1 + Math.sin(time * 4.5) * 0.12;
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2.6;
  const r = (onScreen ? 15 : 12) * pulse;
  ctx.strokeRect(-r / 1.4, -r / 1.4, r * 1.42, r * 1.42);
  ctx.restore();
  const label = dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
  text(ctx, label, mx, my + 30, 14, AMBER, "center", 800);
}

function drawFlightPathMarker(ctx, width, height, plane) {
  const cx = width / 2;
  const cy = height / 2 - plane.pitch * 90;
  ctx.strokeStyle = "rgba(94,220,140,0.9)";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(cx, cy, 11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy);
  ctx.lineTo(cx - 12, cy);
  ctx.moveTo(cx + 12, cy);
  ctx.lineTo(cx + 26, cy);
  ctx.moveTo(cx, cy - 20);
  ctx.lineTo(cx, cy - 12);
  ctx.stroke();
}

function drawWarnings(ctx, width, height, plane, mission, time) {
  const warnings = [];
  if (plane.stalled) warnings.push(["STALL — NOSE DOWN, ADD POWER", RED]);
  if (plane.fuel <= 0) warnings.push(["FUEL EMPTY — GLIDE TO A RUNWAY", RED]);
  else if (plane.fuel < 16) warnings.push(["LOW FUEL", AMBER]);
  if (plane.damage > 62) warnings.push(["AIRFRAME CRITICAL", RED]);
  const agl = plane.z - Math.max(0, mission.groundZ ?? 0);
  if (!plane.onGround && !plane.gearDown && agl < 85 && plane.verticalSpeed < -1) {
    warnings.push(["GEAR UP — PRESS G", AMBER]);
  }
  if (Math.hypot(plane.x, plane.y) > 5200) warnings.push(["TURN BACK — OPEN OCEAN AHEAD", AMBER]);
  const flash = Math.sin(time * 6) > -0.35;
  warnings.forEach(([msg, color], i) => {
    if (color === RED && !flash) return;
    const y = height * 0.3 + i * 34;
    panel(ctx, width / 2 - 190, y - 15, 380, 30, 8);
    text(ctx, msg, width / 2, y + 1, 15.5, color, "center", 800);
  });
}

function drawBanner(ctx, width, title, sub) {
  panel(ctx, width / 2 - 260, 108, 520, sub ? 76 : 54, 12);
  text(ctx, title, width / 2, sub ? 134 : 136, 25, AMBER, "center", 900);
  if (sub) text(ctx, sub, width / 2, 162, 15, INK, "center", 600);
}
