// missions.js — the four ways to fly Skyward Rings: an eight-gate
// ring course, a three-pad cargo run, a cross-archipelago landing,
// and free flight. Each mission owns its objective, scoring, timer
// and win/lose state; the main loop feeds it flight events.

import { RINGS, CARGO_TARGETS, RUNWAYS, terrainHeight } from "./world.js";
import { bearingTo, angleDelta } from "./flight-model.js";

export const MISSION_DEFS = [
  {
    id: "rings",
    title: "RING COURSE",
    blurb: "Thread 8 gold rings around the archipelago. Beat the clock.",
    detail: "Par 3:30 · clean gates earn bonus points",
    start: { x: -150, y: -1050, z: 265, heading: 0.62, speed: 60 },
  },
  {
    id: "cargo",
    title: "CARGO DROP",
    blurb: "Drop parcels onto 3 island pads. Space releases cargo.",
    detail: "5 parcels · bullseyes pay triple",
    start: { x: 1250, y: 350, z: 430, heading: 0.72, speed: 58 },
  },
  {
    id: "landing",
    title: "ISLAND LANDING",
    blurb: "Fly to Farhaven and grease the landing on runway 36.",
    detail: "Judged on sink rate, alignment and speed",
    start: { x: -650, y: -150, z: 520, heading: -2.25, speed: 62 },
  },
  {
    id: "free",
    title: "FREE FLIGHT",
    blurb: "No clock, no cargo. Explore, buzz the lighthouse, land anywhere.",
    detail: "Score for smooth landings and low passes",
    start: { x: -900, y: -700, z: 340, heading: 0.9, speed: 58 },
  },
];

export function createMission(def, time) {
  return {
    def,
    title: def.title,
    objective: def.blurb,
    progress: "",
    score: 0,
    elapsed: 0,
    timeLeft: def.id === "rings" ? 270 : def.id === "cargo" ? 360 : def.id === "landing" ? 420 : null,
    target: null,
    banner: null,
    state: "flying",            // flying | complete | failed
    result: null,
    ringIndex: 0,
    ringsCleared: 0,
    cargoIndex: 0,
    parcelsLeft: 5,
    parcels: [],                // falling cargo in the world
    drops: [],
    bestTouchdown: 0,
    lowPassCooldown: 0,
    startedAt: time,
    groundZ: 0,
  };
}

function banner(mission, time, text, sub = "") {
  mission.banner = { text, sub, until: time + 2.6 };
}

function finish(mission, won, headline, detail, grade) {
  mission.state = won ? "complete" : "failed";
  mission.result = { won, headline, detail, grade };
}

// Per-frame mission logic. `events` are flight-model events; the
// return value lists sound cues for the audio layer.
export function updateMission(mission, plane, events, dt, time, dropRequested) {
  const cues = [];
  if (mission.state !== "flying") return cues;
  mission.elapsed += dt;
  if (mission.timeLeft !== null) {
    mission.timeLeft -= dt;
    if (mission.timeLeft <= 0) {
      finish(mission, false, "OUT OF TIME", "The courier office recalls you home.", "—");
      cues.push("fail");
      return cues;
    }
  }
  mission.groundZ = terrainHeight(plane.x, plane.y);

  for (const event of events) {
    handleFlightEvent(mission, plane, event, time, cues);
    if (mission.state !== "flying") return cues;
  }

  const id = mission.def.id;
  if (id === "rings") updateRings(mission, plane, time, cues);
  else if (id === "cargo") updateCargo(mission, plane, dt, time, cues, dropRequested);
  else if (id === "landing") updateLanding(mission, plane, time, cues);
  else updateFreeFlight(mission, plane, dt, time, cues);

  updateParcels(mission, dt, time, cues);
  return cues;
}

function updateRings(mission, plane, time, cues) {
  const ring = RINGS[mission.ringIndex];
  mission.target = ring ?? null;
  mission.objective = ring
    ? `Fly through ring ${mission.ringIndex + 1} of ${RINGS.length}`
    : "Course complete";
  mission.progress = `Rings ${mission.ringsCleared}/${RINGS.length} · par 3:30 · bonus for centred gates`;
  if (!ring) return;

  // Gate crossing: signed distance to the ring plane changes sign
  // while the plane is inside the rim.
  const nx = Math.sin(ring.heading);
  const ny = Math.cos(ring.heading);
  const dx = plane.x - ring.x;
  const dy = plane.y - ring.y;
  const along = dx * nx + dy * ny;
  const prev = mission.prevAlong;
  mission.prevAlong = along;
  if (prev === undefined || prev === 0) return;
  if (Math.sign(prev) === Math.sign(along)) return;
  const across = dx * ny - dy * nx;
  const vertical = plane.z - ring.z;
  const offset = Math.hypot(across, vertical);
  if (offset <= ring.radius) {
    const centred = 1 - offset / ring.radius;
    const points = 300 + Math.round(centred * 300);
    mission.score += points;
    mission.ringsCleared++;
    mission.ringIndex++;
    mission.prevAlong = undefined;
    cues.push("ring");
    if (mission.ringIndex >= RINGS.length) {
      const timeBonus = Math.max(0, Math.round(mission.timeLeft)) * 6;
      mission.score += timeBonus;
      const grade = mission.elapsed <= 210 ? "S" : mission.elapsed <= 255 ? "A" : "B";
      finish(mission, true, "COURSE COMPLETE",
        `All 8 rings in ${formatTime(mission.elapsed)} · time bonus ${timeBonus}`, grade);
      cues.push("win");
    } else {
      banner(mission, time, `RING ${mission.ringsCleared} CLEAR  +${points}`,
        centred > 0.72 ? "Dead centre — beautiful flying" : "Next gate marked in gold");
    }
  } else if (offset <= ring.radius * 1.7) {
    banner(mission, time, "MISSED THE GATE", "Circle back and thread it cleanly");
    cues.push("miss");
  }
}

function updateCargo(mission, plane, dt, time, cues, dropRequested) {
  const target = CARGO_TARGETS[mission.cargoIndex];
  mission.target = target ? { ...target, z: terrainHeight(target.x, target.y) + 30 } : null;
  mission.objective = target
    ? `Drop cargo: ${target.name} — SPACE`
    : "All pads supplied";
  mission.progress = `Pads ${mission.cargoIndex}/${CARGO_TARGETS.length} · parcels left ${mission.parcelsLeft} · slow down for accuracy`;
  void dt;

  if (dropRequested && mission.parcelsLeft > 0 && !plane.onGround) {
    mission.parcelsLeft--;
    mission.parcels.push({
      x: plane.x, y: plane.y, z: plane.z - 3,
      vx: Math.sin(plane.heading) * plane.speed,
      vy: Math.cos(plane.heading) * plane.speed,
      vz: plane.verticalSpeed,
      spin: 0, chute: false, targetIndex: mission.cargoIndex,
    });
    cues.push("drop");
    banner(mission, time, "CARGO AWAY", `${mission.parcelsLeft} parcels remaining`);
  }
  if (mission.parcelsLeft === 0 && mission.parcels.length === 0
      && mission.cargoIndex < CARGO_TARGETS.length) {
    finish(mission, false, "OUT OF PARCELS",
      `${mission.cargoIndex} of ${CARGO_TARGETS.length} pads supplied.`, "—");
    cues.push("fail");
  }
}

// Parcels fall with drag; the parachute opens after a second and
// caps the descent so wind drift becomes the real challenge.
function updateParcels(mission, dt, time, cues) {
  for (const parcel of mission.parcels) {
    parcel.spin += dt * 2;
    parcel.age = (parcel.age ?? 0) + dt;
    if (parcel.age > 1.1) parcel.chute = true;
    const dragK = parcel.chute ? 0.55 : 0.08;
    parcel.vx -= parcel.vx * dragK * dt;
    parcel.vy -= parcel.vy * dragK * dt;
    parcel.vz -= 9.81 * dt;
    const maxSink = parcel.chute ? 7.5 : 55;
    parcel.vz = Math.max(parcel.vz, -maxSink);
    parcel.x += (parcel.vx + Math.sin(time * 0.23) * 2.4) * dt;
    parcel.y += (parcel.vy + Math.cos(time * 0.19) * 2.1) * dt;
    parcel.z += parcel.vz * dt;
    const ground = Math.max(terrainHeight(parcel.x, parcel.y), 0);
    if (parcel.z <= ground + 1) {
      parcel.landed = true;
      scoreParcel(mission, parcel, time, cues);
    }
  }
  mission.parcels = mission.parcels.filter((p) => !p.landed);
}

function scoreParcel(mission, parcel, time, cues) {
  if (mission.def.id !== "cargo") return;
  const target = CARGO_TARGETS[parcel.targetIndex];
  if (!target || parcel.targetIndex !== mission.cargoIndex) return;
  const dist = Math.hypot(parcel.x - target.x, parcel.y - target.y);
  if (dist <= target.radius) {
    const bullseye = dist <= target.radius * 0.36;
    const points = bullseye ? 900 : 300 + Math.round((1 - dist / target.radius) * 300);
    mission.score += points;
    mission.drops.push(dist);
    mission.cargoIndex++;
    cues.push(bullseye ? "bullseye" : "ring");
    if (mission.cargoIndex >= CARGO_TARGETS.length) {
      const bonus = mission.parcelsLeft * 200;
      mission.score += bonus;
      const avg = mission.drops.reduce((a, b) => a + b, 0) / mission.drops.length;
      const grade = avg < 20 ? "S" : avg < 34 ? "A" : "B";
      finish(mission, true, "ALL PADS SUPPLIED",
        `Average drop error ${avg.toFixed(0)} m · spare parcels +${bonus}`, grade);
      cues.push("win");
    } else {
      banner(mission, time, bullseye ? `BULLSEYE  +${points}` : `DELIVERED  +${points}`,
        `${Math.round(dist)} m from pad centre · next: ${CARGO_TARGETS[mission.cargoIndex].name}`);
    }
  } else {
    banner(mission, time, "CARGO MISSED THE PAD",
      `${Math.round(dist)} m away — lead the target less, fly slower`);
    cues.push("miss");
  }
}

function updateLanding(mission, plane, time, cues) {
  const runway = RUNWAYS[1];
  mission.target = { x: runway.x, y: runway.y, z: runway.elev + 40 };
  const dist = Math.hypot(plane.x - runway.x, plane.y - runway.y);
  mission.objective = "Land on Farhaven runway 36, roll to a stop";
  mission.progress = dist > 900
    ? `${(dist / 1000).toFixed(1)} km to Farhaven · gear down below 500 ft`
    : "Final approach — 65 knots, gentle sink, wings level";
  void time; void cues;
  if (plane.onGround && plane.speed < 3 && mission.touchdownAtFarhaven) {
    const q = mission.bestTouchdown;
    mission.score += q * 12 + Math.max(0, Math.round(mission.timeLeft)) * 3;
    const grade = q >= 88 ? "S" : q >= 72 ? "A" : q >= 52 ? "B" : "C";
    finish(mission, true, "WELCOME TO FARHAVEN",
      `Touchdown quality ${q}/100 · the islanders applaud politely`, grade);
    cues.push("win");
  }
}

function updateFreeFlight(mission, plane, dt, time, cues) {
  mission.target = null;
  mission.objective = "Free flight — explore the archipelago";
  mission.progress = "Smooth landings +points · low fast passes +points · R restarts";
  mission.lowPassCooldown -= dt;
  const agl = plane.z - Math.max(mission.groundZ, 0);
  if (!plane.onGround && agl > 12 && agl < 55 && plane.speed > 72
      && mission.lowPassCooldown <= 0) {
    mission.score += 150;
    mission.lowPassCooldown = 6;
    banner(mission, time, "LOW PASS  +150", "The gulls file a formal complaint");
    cues.push("ring");
  }
}

function handleFlightEvent(mission, plane, event, time, cues) {
  switch (event.type) {
    case "stall":
      cues.push("stall");
      break;
    case "takeoff":
      banner(mission, time, "AIRBORNE", "Gear up with G for less drag");
      cues.push("takeoff");
      break;
    case "touchdown": {
      mission.bestTouchdown = Math.max(mission.bestTouchdown, event.quality);
      if (event.runway === RUNWAYS[1]) mission.touchdownAtFarhaven = true;
      if (mission.def.id === "free") mission.score += event.quality * 6;
      banner(mission, time, `${event.label}  ·  ${event.quality}/100`,
        `${event.runway.name} · sink ${Math.abs(event.sink).toFixed(1)} m/s · alignment ${event.alignDeg.toFixed(0)}°`);
      cues.push(event.quality >= 70 ? "smooth" : "thud");
      break;
    }
    case "rough-landing":
      banner(mission, time, "ROUGH ARRIVAL", "Off-runway landings bend things. Damage taken.");
      cues.push("thud");
      break;
    case "splash":
      banner(mission, time, "DITCHED IN THE SEA", "The plane floats. Briefly. Mission over.");
      cues.push("splash");
      finish(mission, false, "DITCHED", "A fishing boat tows you home, eventually.", "—");
      break;
    case "crash":
      cues.push("crash");
      finish(mission, false, "CRASHED", event.reason, "—");
      break;
    case "wrecked":
      if (mission.state === "flying") {
        cues.push("crash");
        finish(mission, false, "AIRFRAME WRECKED", "Too much damage to keep flying.", "—");
      }
      break;
    default:
      break;
  }
  void plane;
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

// Heading error to the mission target, for the objective marker.
export function targetBearingError(mission, plane) {
  if (!mission.target) return null;
  return angleDelta(bearingTo(plane.x, plane.y, mission.target.x, mission.target.y), plane.heading);
}
