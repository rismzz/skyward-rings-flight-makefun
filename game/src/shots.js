// shots.js — deterministic screenshot scenes (?shot=start|play|end).
// Each scene freezes the simulation at a composed moment that shows
// the game at its best: chase view over the islands, aircraft in
// frame, objective ahead, instruments lit. Used for the entry's
// screenshots; normal play never touches this module's state.

import { createPlane } from "./flight-model.js";
import { MISSION_DEFS, createMission } from "./missions.js";

export function shotFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get("shot");
  return ["start", "play", "end"].includes(shot) ? shot : null;
}

// Build the frozen { plane, mission, time } for a named scene.
export function buildShotScene(name) {
  const time = 40;                      // fixed clock: identical frames
  if (name === "start") return ringCourseScene(time);
  if (name === "play") return cargoDropScene(time);
  return finalApproachScene(time);
}

// Cover shot: banking toward the first gold ring over Home Atoll,
// runway and village below, Palm Cay on the horizon.
function ringCourseScene(time) {
  const plane = createPlane({ x: 300, y: -30, z: 252, heading: 0.71, speed: 63 });
  plane.bank = -0.21;
  plane.pitch = 0.045;
  plane.throttle = 0.68;
  plane.fuel = 93;
  plane.propAngle = 0.7;
  plane.verticalSpeed = 2.8;
  const mission = createMission(MISSION_DEFS[0], time);
  mission.elapsed = 14;
  mission.timeLeft = 270 - 14;
  mission.objective = "Fly through ring 1 of 8";
  mission.progress = "Rings 0/8 · par 3:30 · bonus for centred gates";
  mission.banner = {
    text: "RING COURSE",
    sub: "Thread the gold rings — first gate dead ahead",
    until: time + 99,
  };
  return { plane, mission, time };
}

// Mid-mission shot: a parcel under its parachute drifting toward the
// Palm Cay pad, village and beach below, second island beyond.
function cargoDropScene(time) {
  const plane = createPlane({ x: 1950, y: 1100, z: 398, heading: 0.79, speed: 47 });
  plane.bank = 0.3;
  plane.pitch = -0.02;
  plane.throttle = 0.44;
  plane.fuel = 71;
  plane.propAngle = 2.1;
  plane.verticalSpeed = -0.9;
  const mission = createMission(MISSION_DEFS[1], time);
  mission.elapsed = 96;
  mission.timeLeft = 360 - 96;
  mission.score = 0;
  mission.parcelsLeft = 4;
  mission.objective = "Drop cargo on Palm Cay — SPACE releases";
  mission.progress = "Pads 0/3 · parcels left 4 · slow down for accuracy";
  mission.parcels = [{
    x: 2365, y: 1265, z: 268,
    vx: 18, vy: 19, vz: -7.5,
    spin: 0.6, chute: true, targetIndex: 0, age: 3,
  }];
  mission.banner = {
    text: "CARGO AWAY",
    sub: "Parachute open — drifting for the pad",
    until: time + 99,
  };
  return { plane, mission, time };
}

// End-of-mission shot: gear-down final approach to Farhaven runway
// 36, threshold stripes and PAPI lights ahead, island rising beyond.
function finalApproachScene(time) {
  const plane = createPlane({ x: -2962, y: -2985, z: 118, heading: 0.015, speed: 34 });
  plane.bank = 0.05;
  plane.pitch = -0.055;
  plane.throttle = 0.38;
  plane.fuel = 46;
  plane.gearDown = true;
  plane.propAngle = 1.3;
  plane.verticalSpeed = -3.1;
  const mission = createMission(MISSION_DEFS[2], time);
  mission.elapsed = 214;
  mission.timeLeft = 420 - 214;
  mission.objective = "Land on Farhaven runway 36, roll to a stop";
  mission.progress = "Final approach — 65 knots, gentle sink, wings level";
  mission.banner = {
    text: "FINAL APPROACH",
    sub: "Runway 36 · gear down · three reds, one white",
    until: time + 99,
  };
  return { plane, mission, time };
}
