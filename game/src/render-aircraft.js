// render-aircraft.js — the courier plane drawn from behind and above
// (fuselage, striped wings, spinning prop, tail, gear, nav lights),
// plus the mission objects: target rings, cargo pads and falling
// parcels. The plane banks and pitches with the flight model.

import { terrainHeight } from "./world.js";

// Draw the player's plane at its projected position. In cockpit view
// only the nose and glareshield are drawn, low in the frame.
export function drawPlane(ctx, camera, plane, time) {
  if (camera.view === 2) {
    drawCockpit(ctx, camera, plane, time);
    return;
  }
  const p = camera.project(plane.x, plane.y, plane.z);
  if (!p) return;
  const s = p.scale;                       // pixels per metre
  const wingspan = 11.4 * s;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(plane.bank * 0.92);
  const pitchSquash = 1 - Math.abs(plane.pitch) * 0.35;
  ctx.scale(1, pitchSquash);

  drawPropDisc(ctx, plane, s, time);
  drawWings(ctx, plane, s, wingspan);
  drawFuselage(ctx, plane, s);
  drawTail(ctx, plane, s, wingspan);
  if (plane.gearDown || plane.onGround) drawGear(ctx, s);
  drawNavLights(ctx, plane, s, wingspan, time);
  ctx.restore();

  // Wingtip vapour trails in hard turns at speed.
  if (Math.abs(plane.bank) > 0.62 && plane.speed > 62) {
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.4)";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      const tipX = p.x + Math.cos(plane.bank) * side * wingspan * 0.5;
      const tipY = p.y + Math.sin(plane.bank) * side * wingspan * 0.5;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.quadraticCurveTo(
        tipX - Math.sin(plane.heading) * 6, tipY + 26,
        tipX + (Math.random() - 0.5) * 8, tipY + 58,
      );
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawPropDisc(ctx, plane, s, time) {
  // The prop is at the far end of the fuselage: a translucent disc
  // peeking above and beside the nose, blades strobing through it.
  const cy = -3.1 * s;
  const r = 1.55 * s;
  ctx.fillStyle = "rgba(30,36,44,0.16)";
  ctx.beginPath();
  ctx.ellipse(0, cy, r, r * 0.96, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(240,246,250,0.35)";
  ctx.lineWidth = Math.max(1, 0.06 * s);
  ctx.beginPath();
  ctx.ellipse(0, cy, r, r * 0.96, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(24,28,34,0.55)";
  ctx.lineWidth = Math.max(1.4, 0.16 * s);
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const a = plane.propAngle + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.16, cy + Math.sin(a) * r * 0.16);
    ctx.lineTo(Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.9);
    ctx.stroke();
  }
  void time;
}

function drawWings(ctx, plane, s, wingspan) {
  const half = wingspan / 2;
  const chordRoot = 1.9 * s;
  const chordTip = 1.15 * s;
  const dihedral = 0.34 * s;
  for (const side of [-1, 1]) {
    // Aileron deflection telegraphs the roll input.
    const aileron = plane.bank * side * 0.22 * s;
    const wing = ctx.createLinearGradient(0, 0, side * half, 0);
    wing.addColorStop(0, "#f4f1e6");
    wing.addColorStop(0.72, "#efe9d8");
    wing.addColorStop(1, "#e4572e");
    ctx.fillStyle = wing;
    ctx.beginPath();
    ctx.moveTo(side * 0.55 * s, -chordRoot * 0.52);
    ctx.lineTo(side * half, -chordTip * 0.5 - dihedral);
    ctx.lineTo(side * half, chordTip * 0.5 - dihedral + aileron);
    ctx.lineTo(side * 0.55 * s, chordRoot * 0.48);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(70,60,44,0.35)";
    ctx.lineWidth = Math.max(1, 0.045 * s);
    ctx.stroke();
    // Orange cheat stripe near the tip.
    ctx.fillStyle = "#e4572e";
    ctx.beginPath();
    const sx = side * half * 0.8;
    ctx.moveTo(sx, -chordTip * 0.56 - dihedral * 0.8);
    ctx.lineTo(side * half * 0.9, -chordTip * 0.54 - dihedral * 0.9);
    ctx.lineTo(side * half * 0.9, chordTip * 0.46 - dihedral * 0.9 + aileron * 0.9);
    ctx.lineTo(sx, chordTip * 0.5 - dihedral * 0.8 + aileron * 0.8);
    ctx.closePath();
    ctx.fill();
    // Panel line + flap split.
    ctx.strokeStyle = "rgba(70,60,44,0.3)";
    ctx.beginPath();
    ctx.moveTo(side * half * 0.34, -chordRoot * 0.4);
    ctx.lineTo(side * half * 0.34, chordRoot * 0.38);
    ctx.stroke();
  }
}

function drawFuselage(ctx, plane, s) {
  // Tapered body from nose (top, far) to tail (bottom, near camera).
  const body = ctx.createLinearGradient(-1.1 * s, 0, 1.1 * s, 0);
  body.addColorStop(0, "#d9d2bd");
  body.addColorStop(0.32, "#f7f3e6");
  body.addColorStop(0.62, "#f1ebda");
  body.addColorStop(1, "#c9c0a6");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -3.55 * s);
  ctx.bezierCurveTo(0.85 * s, -3.3 * s, 1.05 * s, -1.7 * s, 1.02 * s, -0.2 * s);
  ctx.bezierCurveTo(0.98 * s, 1.5 * s, 0.55 * s, 3.1 * s, 0.3 * s, 4.15 * s);
  ctx.lineTo(-0.3 * s, 4.15 * s);
  ctx.bezierCurveTo(-0.55 * s, 3.1 * s, -0.98 * s, 1.5 * s, -1.02 * s, -0.2 * s);
  ctx.bezierCurveTo(-1.05 * s, -1.7 * s, -0.85 * s, -3.3 * s, 0, -3.55 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(70,60,44,0.4)";
  ctx.lineWidth = Math.max(1, 0.05 * s);
  ctx.stroke();

  // Orange cheatline down each flank.
  ctx.strokeStyle = "#e4572e";
  ctx.lineWidth = Math.max(1.2, 0.17 * s);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 0.82 * s, -2.5 * s);
    ctx.bezierCurveTo(side * 1.0 * s, -0.6 * s, side * 0.8 * s, 1.8 * s, side * 0.36 * s, 3.7 * s);
    ctx.stroke();
  }

  // Canopy: tinted bubble with a sky reflection streak.
  const canopy = ctx.createLinearGradient(-0.7 * s, -2.2 * s, 0.7 * s, 0.4 * s);
  canopy.addColorStop(0, "#9fd4ec");
  canopy.addColorStop(0.45, "#2e6d96");
  canopy.addColorStop(1, "#173d57");
  ctx.fillStyle = canopy;
  ctx.beginPath();
  ctx.ellipse(0, -1.05 * s, 0.68 * s, 1.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.ellipse(-0.24 * s, -1.7 * s, 0.16 * s, 0.72 * s, 0.25, 0, Math.PI * 2);
  ctx.fill();
  // Pilot helmet dot.
  ctx.fillStyle = "#f2c14e";
  ctx.beginPath();
  ctx.arc(0, -0.55 * s, 0.3 * s, 0, Math.PI * 2);
  ctx.fill();

  // Engine cowling + exhaust stain.
  ctx.fillStyle = "#e4572e";
  ctx.beginPath();
  ctx.ellipse(0, -3.05 * s, 0.78 * s, 0.62 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(40,36,30,0.35)";
  ctx.beginPath();
  ctx.ellipse(0.55 * s, -2.2 * s, 0.16 * s, 0.6 * s, 0.2, 0, Math.PI * 2);
  ctx.fill();
  void plane;
}

function drawTail(ctx, plane, s, wingspan) {
  const tailY = 4.05 * s;
  const tailHalf = wingspan * 0.19;
  // Horizontal stabiliser with elevator deflection from pitch.
  const elevator = -plane.pitch * 0.5 * s;
  ctx.fillStyle = "#efe9d8";
  ctx.beginPath();
  ctx.moveTo(-tailHalf, tailY - 0.34 * s);
  ctx.lineTo(tailHalf, tailY - 0.34 * s);
  ctx.lineTo(tailHalf * 0.92, tailY + 0.5 * s + elevator);
  ctx.lineTo(-tailHalf * 0.92, tailY + 0.5 * s + elevator);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(70,60,44,0.35)";
  ctx.lineWidth = Math.max(1, 0.04 * s);
  ctx.stroke();
  ctx.fillStyle = "#e4572e";
  ctx.fillRect(-tailHalf, tailY - 0.34 * s, tailHalf * 0.24, 0.8 * s);
  ctx.fillRect(tailHalf * 0.76, tailY - 0.34 * s, tailHalf * 0.24, 0.8 * s);

  // Vertical fin rising toward the camera, with registration stripe.
  const fin = ctx.createLinearGradient(0, tailY, 0, tailY - 1.9 * s);
  fin.addColorStop(0, "#e4572e");
  fin.addColorStop(1, "#f07a45");
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.moveTo(-0.13 * s, tailY + 0.4 * s);
  ctx.lineTo(-0.1 * s, tailY - 1.75 * s);
  ctx.quadraticCurveTo(0, tailY - 2.05 * s, 0.34 * s, tailY - 1.7 * s);
  ctx.lineTo(0.16 * s, tailY + 0.4 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.font = `700 ${Math.max(7, 0.52 * s)}px "Segoe UI", sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("SR-1", 0.05 * s, tailY - 0.85 * s);
  // Rudder hinge line.
  ctx.strokeStyle = "rgba(90,40,20,0.5)";
  ctx.beginPath();
  ctx.moveTo(0.14 * s, tailY - 1.6 * s);
  ctx.lineTo(0.15 * s, tailY + 0.35 * s);
  ctx.stroke();
}

function drawGear(ctx, s) {
  ctx.strokeStyle = "#3a4048";
  ctx.lineWidth = Math.max(1.4, 0.13 * s);
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 0.8 * s, 0.55 * s);
    ctx.lineTo(side * 1.25 * s, 1.85 * s);
    ctx.stroke();
    ctx.fillStyle = "#22262c";
    ctx.beginPath();
    ctx.ellipse(side * 1.25 * s, 2.05 * s, 0.34 * s, 0.46 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#9aa4ae";
    ctx.beginPath();
    ctx.arc(side * 1.25 * s, 2.05 * s, 0.15 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(0, -2.4 * s);
  ctx.lineTo(0, -1.35 * s);
  ctx.stroke();
  ctx.fillStyle = "#22262c";
  ctx.beginPath();
  ctx.ellipse(0, -1.2 * s, 0.24 * s, 0.34 * s, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawNavLights(ctx, plane, s, wingspan, time) {
  const blink = Math.sin(time * 5.2) > 0.55;
  const lights = [
    { x: -wingspan / 2, y: -0.5 * s, color: "#ff3b30" },   // port red
    { x: wingspan / 2, y: -0.5 * s, color: "#2ee66b" },    // starboard green
    { x: 0, y: 4.5 * s, color: "#ffffff" },                 // tail white
  ];
  for (const light of lights) {
    ctx.fillStyle = light.color;
    ctx.beginPath();
    ctx.arc(light.x, light.y, Math.max(1.6, 0.13 * s), 0, Math.PI * 2);
    ctx.fill();
    if (blink) {
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.arc(light.x, light.y, Math.max(2.6, 0.3 * s), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  void plane;
}

function drawCockpit(ctx, camera, plane, time) {
  const { width, height } = camera;
  // Nose and cowling low in frame.
  ctx.fillStyle = "#e4572e";
  ctx.beginPath();
  ctx.moveTo(width * 0.36, height);
  ctx.quadraticCurveTo(width * 0.5, height * 0.8, width * 0.64, height);
  ctx.closePath();
  ctx.fill();
  // Prop arc.
  ctx.strokeStyle = "rgba(30,36,44,0.25)";
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.arc(width / 2, height * 0.92, width * 0.21, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();
  // Glareshield + instrument panel silhouette.
  ctx.fillStyle = "#1d2733";
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, height * 0.9);
  ctx.quadraticCurveTo(width / 2, height * 0.82, width, height * 0.9);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#ffd166";
  ctx.font = `700 15px "Segoe UI", sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("SKYWARD COURIER · SR-1", width / 2, height * 0.955);
  void plane; void time;
}

// --- mission objects ---------------------------------------------------

// A target ring: torus approximated by two projected ellipses with
// chevron markers. The active ring glows gold and pulses; cleared
// rings fade green; upcoming rings stay pale.
export function drawRing(ctx, camera, ring, state, time) {
  const centre = camera.project(ring.x, ring.y, ring.z);
  if (!centre || centre.depth > 7000) return;
  const r = ring.radius * centre.scale;
  if (r < 3) return;
  // Ellipse axes from the ring's facing: project two rim points.
  const rightX = Math.cos(ring.heading);
  const rightY = -Math.sin(ring.heading);
  const rimR = camera.project(ring.x + rightX * ring.radius, ring.y + rightY * ring.radius, ring.z);
  const rimT = camera.project(ring.x, ring.y, ring.z + ring.radius);
  if (!rimR || !rimT) return;
  const rx = Math.max(3, Math.abs(rimR.x - centre.x));
  const ry = Math.max(3, Math.abs(centre.y - rimT.y));
  const tilt = Math.atan2(rimR.y - centre.y, rimR.x - centre.x);

  const palette = {
    active: ["#ffd166", "#ff9f1c"],
    next: ["rgba(220,238,250,0.75)", "rgba(160,200,230,0.6)"],
    done: ["rgba(94,220,140,0.55)", "rgba(60,180,105,0.45)"],
  }[state];
  const pulse = state === "active" ? 1 + Math.sin(time * 4) * 0.035 : 1;

  ctx.save();
  ctx.translate(centre.x, centre.y);
  ctx.rotate(tilt);
  if (state === "active") {
    ctx.shadowColor = "rgba(255,180,60,0.9)";
    ctx.shadowBlur = 22;
  }
  ctx.strokeStyle = palette[1];
  ctx.lineWidth = Math.max(2, r * 0.085);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * pulse, ry * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = palette[0];
  ctx.lineWidth = Math.max(1.2, r * 0.04);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * pulse, ry * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Chevrons around the rim pointing through the gate.
  ctx.fillStyle = palette[0];
  const chevrons = 8;
  for (let i = 0; i < chevrons; i++) {
    const a = (i / chevrons) * Math.PI * 2 + (state === "active" ? time * 0.7 : 0);
    const cx = Math.cos(a) * rx * pulse;
    const cy = Math.sin(a) * ry * pulse;
    const cs = Math.max(2.5, r * 0.09);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -cs);
    ctx.lineTo(cs * 0.7, cs * 0.6);
    ctx.lineTo(-cs * 0.7, cs * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  if (state === "active") {
    ctx.fillStyle = "rgba(255,209,102,0.95)";
    ctx.font = `800 ${Math.max(13, Math.min(30, r * 0.34))}px "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("▼", centre.x, centre.y - ry - Math.max(10, r * 0.22) + Math.sin(time * 4) * 3);
  }
}

// Painted cargo pad: concentric rings on the ground with a beacon
// pillar of light so it can be found from altitude.
export function drawCargoPad(ctx, camera, target, state, time) {
  const z = terrainHeight(target.x, target.y);
  const centre = camera.project(target.x, target.y, z + 0.6);
  if (!centre || centre.depth > 7000) return;
  const rings = [
    [1, state === "active" ? "rgba(255,209,102,0.9)" : "rgba(220,238,250,0.55)"],
    [0.66, "rgba(255,255,255,0.85)"],
    [0.36, state === "active" ? "rgba(228,87,46,0.95)" : "rgba(150,170,190,0.7)"],
  ];
  for (const [frac, color] of rings) {
    ctx.fillStyle = color;
    ctx.beginPath();
    const segments = 36;
    let started = false;
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const p = camera.project(
        target.x + Math.cos(a) * target.radius * frac,
        target.y + Math.sin(a) * target.radius * frac,
        z + 0.6,
      );
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; }
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();
  }
  if (state === "active") {
    const top = camera.project(target.x, target.y, z + 340);
    if (top) {
      const beam = ctx.createLinearGradient(centre.x, centre.y, top.x, top.y);
      beam.addColorStop(0, "rgba(255,209,102,0.4)");
      beam.addColorStop(1, "rgba(255,209,102,0)");
      ctx.fillStyle = beam;
      const wBase = Math.max(3, target.radius * 0.5 * centre.scale);
      const wTop = Math.max(1.5, target.radius * 0.16 * top.scale);
      ctx.beginPath();
      ctx.moveTo(centre.x - wBase, centre.y);
      ctx.lineTo(top.x - wTop, top.y);
      ctx.lineTo(top.x + wTop, top.y);
      ctx.lineTo(centre.x + wBase, centre.y);
      ctx.closePath();
      ctx.fill();
    }
    void time;
  }
}

// A falling cargo parcel with a little parachute once it slows.
export function drawParcel(ctx, camera, parcel) {
  const p = camera.project(parcel.x, parcel.y, parcel.z);
  if (!p) return;
  const s = Math.max(3, 4.4 * p.scale);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.sin(parcel.spin) * 0.4);
  if (parcel.chute) {
    ctx.fillStyle = "#e4572e";
    ctx.beginPath();
    ctx.arc(0, -s * 1.5, s * 1.25, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(40,40,40,0.6)";
    ctx.lineWidth = 1;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * s * 1.2, -s * 1.5);
      ctx.lineTo(0, -s * 0.4);
      ctx.stroke();
    }
  }
  ctx.fillStyle = "#b07a45";
  ctx.fillRect(-s / 2, -s / 2, s, s * 0.85);
  ctx.strokeStyle = "#7d5527";
  ctx.lineWidth = Math.max(1, s * 0.08);
  ctx.strokeRect(-s / 2, -s / 2, s, s * 0.85);
  ctx.beginPath();
  ctx.moveTo(0, -s / 2);
  ctx.lineTo(0, s * 0.35);
  ctx.stroke();
  ctx.restore();
}
