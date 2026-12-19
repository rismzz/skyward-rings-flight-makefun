// main.js — bootstrap and game loop for Skyward Rings: Island
// Courier. Owns the screen state machine (menu, flying, paused,
// mission end), wires input/physics/missions/audio together, and
// paints each frame: sky, terrain, mission objects, plane, HUD.

import { ChaseCamera } from "./camera.js";
import { createPlane, stepFlight } from "./flight-model.js";
import { RINGS, CARGO_TARGETS, terrainHeight } from "./world.js";
import { drawSky, drawClouds, drawBirds } from "./render-sky.js";
import { drawTerrain, drawPlaneShadow } from "./render-terrain.js";
import { drawPlane, drawRing, drawCargoPad, drawParcel } from "./render-aircraft.js";
import { drawHud } from "./hud.js";
import { MISSION_DEFS, createMission, updateMission, formatTime } from "./missions.js";
import { Input } from "./input.js";
import { FlightAudio } from "./audio.js";
import { shotFromUrl, buildShotScene } from "./shots.js";

const WIDTH = 1280;
const HEIGHT = 720;
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const camera = new ChaseCamera(WIDTH, HEIGHT);
const input = new Input(canvas);
const audio = new FlightAudio();

// Fit the 1280x720 stage into the window, keeping the aspect ratio.
function fitCanvas() {
  const scale = Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT);
  canvas.style.width = `${Math.floor(WIDTH * scale)}px`;
  canvas.style.height = `${Math.floor(HEIGHT * scale)}px`;
}
window.addEventListener("resize", fitCanvas);
fitCanvas();

const shotName = shotFromUrl();
let screen = "menu";               // menu | flying | paused | ended
let plane = createPlane({ x: 0, y: -900, z: 360, heading: 0.4, speed: 58 });
let mission = null;
let selectedMission = 0;
let clock = 0;                     // seconds since boot (render time)
let endTimer = 0;
const bestScores = loadBestScores();

if (shotName) {
  const scene = buildShotScene(shotName);
  plane = scene.plane;
  mission = scene.mission;
  clock = scene.time;
  screen = "flying";
  camera.snapTo(plane);
  // Prime the mission target so the HUD marker is correct frame one.
  updateMission(mission, plane, [], 0, clock, false);
  mission.banner.until = clock + 99;
}

function loadBestScores() {
  try {
    return JSON.parse(window.localStorage.getItem("skyward-rings-best") || "{}");
  } catch {
    return {};
  }
}

function saveBestScore(id, score) {
  if (score <= (bestScores[id] ?? 0)) return;
  bestScores[id] = score;
  try {
    window.localStorage.setItem("skyward-rings-best", JSON.stringify(bestScores));
  } catch { /* private mode: best scores simply do not persist */ }
}

function startMission(index) {
  selectedMission = index;
  const def = MISSION_DEFS[index];
  plane = createPlane(def.start);
  mission = createMission(def, clock);
  camera.view = 0;
  camera.snapTo(plane);
  screen = "flying";
  endTimer = 0;
  audio.ensureStarted();
  audio.cue("click");
  mission.banner = {
    text: def.title,
    sub: def.blurb,
    until: clock + 3.2,
  };
}

// Menu backdrop: the courier plane circling Home Atoll on autopilot.
function menuBackdrop(dt) {
  const a = clock * 0.055;
  plane.x = Math.cos(a) * 1550;
  plane.y = 250 + Math.sin(a) * 1550;
  plane.z = 385 + Math.sin(clock * 0.3) * 26;
  plane.heading = Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI;
  plane.bank = 0.44;
  plane.pitch = 0.02;
  plane.speed = 58;
  plane.throttle = 0.62;
  plane.propAngle += dt * 42;
  camera.update(plane, dt);
}

function handleGlobalKeys() {
  if (input.take("m")) {
    audio.ensureStarted();
    audio.toggleMute();
  }
  if (screen === "menu") {
    for (let i = 0; i < MISSION_DEFS.length; i++) {
      if (input.take(String(i + 1))) startMission(i);
    }
    if (input.take("enter")) startMission(selectedMission);
    if (input.take("arrowdown") || input.take("s")) {
      selectedMission = (selectedMission + 1) % MISSION_DEFS.length;
    }
    if (input.take("arrowup") || input.take("w")) {
      selectedMission = (selectedMission + MISSION_DEFS.length - 1) % MISSION_DEFS.length;
    }
  } else if (screen === "flying") {
    if (input.take("p") || input.take("escape")) screen = "paused";
    if (input.take("c")) camera.cycleView();
    if (input.take("g") && !plane.onGround) {
      plane.gearDown = !plane.gearDown;
      audio.cue("click");
    }
    if (input.take("r")) startMission(selectedMission);
  } else if (screen === "paused") {
    if (input.take("p") || input.take("escape") || input.take("enter")) screen = "flying";
    if (input.take("r")) startMission(selectedMission);
    if (input.take("q")) screen = "menu";
  } else if (screen === "ended") {
    if (input.take("r") || input.take("enter")) startMission(selectedMission);
    if (input.take("escape") || input.take("q")) screen = "menu";
  }
}

function stepGame(dt) {
  const intent = input.flightIntent();
  const dropRequested = input.take(" ");
  const substeps = 2;
  let events = [];
  for (let i = 0; i < substeps; i++) {
    events = events.concat(stepFlight(plane, intent, dt / substeps, clock));
  }
  for (const event of events) {
    if (event.type === "touchdown" || event.type === "rough-landing") camera.shake = 0.55;
    if (event.type === "crash" || event.type === "splash") camera.shake = 1;
  }
  const cues = updateMission(mission, plane, events, dt, clock, dropRequested);
  for (const cue of cues) audio.cue(cue);
  camera.update(plane, dt);
  audio.update(plane, true);

  if (mission.state !== "flying") {
    endTimer += dt;
    if (endTimer > 1.6) {
      screen = "ended";
      saveBestScore(mission.def.id, mission.score);
    }
  }
}

function drawWorld() {
  drawSky(ctx, camera, clock);
  drawTerrain(ctx, camera, clock);
  drawPlaneShadow(ctx, camera, plane);
  if (mission && screen !== "menu") drawMissionObjects();
  drawBirds(ctx, camera, clock);
  drawPlane(ctx, camera, plane, clock);
  drawClouds(ctx, camera, clock, true);
}

function drawMissionObjects() {
  if (mission.def.id === "rings") {
    // Farthest first so the gold ring paints over pale ones.
    const order = RINGS.map((ring, i) => ({ ring, i }))
      .sort((a, b) => dist2(b.ring) - dist2(a.ring));
    for (const { ring, i } of order) {
      const state = i < mission.ringIndex ? "done"
        : i === mission.ringIndex ? "active" : "next";
      drawRing(ctx, camera, ring, state, clock);
    }
  }
  if (mission.def.id === "cargo") {
    CARGO_TARGETS.forEach((target, i) => {
      const state = i < mission.cargoIndex ? "done"
        : i === mission.cargoIndex ? "active" : "next";
      drawCargoPad(ctx, camera, target, state, clock);
    });
    for (const parcel of mission.parcels) drawParcel(ctx, camera, parcel);
  }
}

function dist2(p) {
  return (p.x - camera.pos.x) ** 2 + (p.y - camera.pos.y) ** 2;
}

// --- overlay screens ----------------------------------------------------

function panel(x, y, w, h, r = 16) {
  ctx.fillStyle = "rgba(8,22,36,0.78)";
  ctx.strokeStyle = "rgba(150,200,235,0.4)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
}

function label(str, x, y, size, color = "#eaf4fb", align = "left", weight = 600) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
}

const missionCards = [];
function drawMenu() {
  panel(56, 44, 620, 632);
  label("SKYWARD RINGS", 92, 102, 52, "#ffd166", "left", 900);
  label("ISLAND COURIER", 94, 142, 25, "#eaf4fb", "left", 800);
  label("Fly the archipelago mail run: rings, cargo and one tricky landing.",
    94, 176, 16, "#9fc3dd");

  missionCards.length = 0;
  MISSION_DEFS.forEach((def, i) => {
    const x = 92 + (i % 2) * 282;
    const y = 208 + Math.floor(i / 2) * 150;
    const w = 266;
    const h = 134;
    missionCards.push({ x, y, w, h, index: i });
    const selected = i === selectedMission;
    ctx.fillStyle = selected ? "rgba(255,209,102,0.18)" : "rgba(255,255,255,0.06)";
    ctx.strokeStyle = selected ? "#ffd166" : "rgba(150,200,235,0.35)";
    ctx.lineWidth = selected ? 2.2 : 1.1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 12);
    ctx.fill();
    ctx.stroke();
    label(`${i + 1} · ${def.title}`, x + 18, y + 28, 18, selected ? "#ffd166" : "#eaf4fb", "left", 800);
    wrapText(def.blurb, x + 18, y + 58, w - 36, 14.5, "#cfe5f2");
    label(def.detail, x + 18, y + h - 20, 12.5, "#9fc3dd");
    const best = bestScores[def.id];
    if (best) label(`BEST ${best.toLocaleString("en-US")}`, x + w - 18, y + 28, 12.5, "#5edc8c", "right", 800);
  });

  label("CONTROLS", 94, 532, 15, "#ffd166", "left", 800);
  const controls = [
    "↑ ↓ pitch      ← → bank      Shift / Ctrl throttle (or wheel)",
    "SPACE drop cargo    G gear    B brake    C camera    P pause",
    "Drag mouse to steer · R restart · M mute · Enter / click to fly",
  ];
  controls.forEach((line, i) => label(line, 94, 560 + i * 26, 15, "#cfe5f2"));
  label("Pick a mission — the mail will not fly itself.",
    94, 650, 14, "#9fc3dd", "left", 600);
}

function wrapText(str, x, y, maxWidth, size, color) {
  ctx.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
  const words = str.split(" ");
  let line = "";
  let ly = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      label(line, x, ly, size, color);
      line = word;
      ly += size + 6;
    } else {
      line = trial;
    }
  }
  if (line) label(line, x, ly, size, color);
}

function drawPaused() {
  ctx.fillStyle = "rgba(6,16,28,0.45)";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  panel(WIDTH / 2 - 240, HEIGHT / 2 - 150, 480, 300);
  label("PAUSED", WIDTH / 2, HEIGHT / 2 - 96, 40, "#ffd166", "center", 900);
  const lines = [
    "P / Esc — resume",
    "R — restart mission",
    "Q — back to menu",
    "C — camera view · G — landing gear",
    "Shift / Ctrl — throttle · SPACE — drop cargo",
  ];
  lines.forEach((line, i) =>
    label(line, WIDTH / 2, HEIGHT / 2 - 34 + i * 34, 17, "#eaf4fb", "center"));
}

function drawEnded() {
  const result = mission.result;
  ctx.fillStyle = "rgba(6,16,28,0.42)";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  panel(WIDTH / 2 - 300, HEIGHT / 2 - 210, 600, 420);
  label(result.won ? "MISSION COMPLETE" : "MISSION FAILED",
    WIDTH / 2, HEIGHT / 2 - 152, 20, result.won ? "#5edc8c" : "#ff6b5e", "center", 800);
  label(result.headline, WIDTH / 2, HEIGHT / 2 - 104, 38, "#ffd166", "center", 900);
  label(result.detail, WIDTH / 2, HEIGHT / 2 - 58, 16.5, "#cfe5f2", "center");

  // Grade medallion.
  ctx.strokeStyle = "#ffd166";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(WIDTH / 2, HEIGHT / 2 + 26, 44, 0, Math.PI * 2);
  ctx.stroke();
  label(result.grade, WIDTH / 2, HEIGHT / 2 + 28, 48, "#ffd166", "center", 900);
  label("GRADE", WIDTH / 2, HEIGHT / 2 + 88, 12, "#9fc3dd", "center", 700);

  const stats = [
    ["SCORE", mission.score.toLocaleString("en-US")],
    ["TIME", formatTime(mission.elapsed)],
    ["FUEL LEFT", `${Math.round(plane.fuel)}`],
    ["DAMAGE", `${Math.round(plane.damage)}%`],
  ];
  stats.forEach(([name, value], i) => {
    const x = WIDTH / 2 - 225 + i * 150;
    label(name, x, HEIGHT / 2 + 128, 12, "#9fc3dd", "center", 700);
    label(value, x, HEIGHT / 2 + 154, 24, "#eaf4fb", "center", 800);
  });
  label("R / Enter — fly it again      Esc — mission menu",
    WIDTH / 2, HEIGHT / 2 + 192, 15, "#9fc3dd", "center");
}

function handleClicks() {
  const click = input.takeClick();
  if (!click) return;
  audio.ensureStarted();
  if (screen === "menu") {
    for (const card of missionCards) {
      if (click.x >= card.x && click.x <= card.x + card.w
          && click.y >= card.y && click.y <= card.y + card.h) {
        startMission(card.index);
        return;
      }
    }
  } else if (screen === "ended") {
    startMission(selectedMission);
  }
}

// --- main loop ------------------------------------------------------------

let lastTimestamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;

  if (shotName) {
    // Frozen screenshot scene: draw the identical frame every time.
    drawWorld();
    drawHud(ctx, camera, plane, mission, clock);
    window.__gameReady = true;
    return;
  }

  clock += dt;
  handleGlobalKeys();
  handleClicks();

  if (screen === "menu") {
    menuBackdrop(dt);
    drawWorld();
    drawMenu();
    audio.update(plane, false);
  } else if (screen === "flying") {
    stepGame(dt);
    drawWorld();
    drawHud(ctx, camera, plane, mission, clock);
  } else if (screen === "paused") {
    drawWorld();
    drawHud(ctx, camera, plane, mission, clock);
    drawPaused();
    audio.update(plane, false);
  } else if (screen === "ended") {
    camera.update(plane, dt);
    drawWorld();
    drawEnded();
    audio.update(plane, false);
  }
  input.endFrame();
  window.__gameReady = true;
}
requestAnimationFrame(frame);

// Small handle for automated playtests (state inspection only).
window.__skyward = {
  get screen() { return screen; },
  get plane() { return plane; },
  get mission() { return mission; },
  startMission,
  terrainHeight,
};
