// flight-model.js — arcade-but-honest flight physics for the courier
// plane: throttle and drag set the speed, pitch trades speed for
// altitude, bank turns the nose, and flying too slowly stalls.
// Fuel, damage, ground contact and landing quality live here too.

import { terrainHeight, overRunway, WORLD } from "./world.js";

export const PLANE = {
  stallSpeed: 24,        // m/s; below this the wing gives up
  maxSpeed: 118,         // m/s at full throttle in level flight
  cruiseThrottle: 0.62,
  maxBank: 1.15,         // radians, about 66 degrees
  maxPitch: 0.62,
  fuelCapacity: 100,
  fuelBurn: 0.55,        // units per second at full throttle
};

export function createPlane(start) {
  return {
    x: start.x, y: start.y, z: start.z,
    heading: start.heading,
    pitch: 0,            // flight-path angle, radians, + climbs
    bank: 0,             // roll angle, radians, + banks right
    speed: start.speed ?? 56,
    throttle: PLANE.cruiseThrottle,
    fuel: PLANE.fuelCapacity,
    damage: 0,           // 0 pristine .. 100 wrecked
    gearDown: false,
    onGround: false,
    engineOn: true,
    propAngle: 0,
    verticalSpeed: 0,
    stalled: false,
    windX: 0, windY: 0,  // current gust vector, m/s
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Advance the plane one step. `input` carries pitch/bank/throttle
// intentions in -1..1. Returns events the game layer reacts to:
// touchdown quality, crashes, splashes, stall warnings.
export function stepFlight(plane, input, dt, time) {
  const events = [];
  const groundZ = terrainHeight(plane.x, plane.y);
  const agl = plane.z - Math.max(groundZ, WORLD.seaLevel);

  // --- controls -----------------------------------------------------
  const authority = clamp(plane.speed / 46, 0.25, 1.15);
  if (!plane.onGround) {
    plane.bank += input.bank * 2.5 * authority * dt;
    plane.bank -= plane.bank * 1.15 * dt;              // self-levelling
    plane.bank = clamp(plane.bank, -PLANE.maxBank, PLANE.maxBank);
    plane.pitch += input.pitch * 1.05 * authority * dt;
    plane.pitch -= plane.pitch * 0.22 * dt;            // pitch stability
    plane.pitch = clamp(plane.pitch, -0.72, PLANE.maxPitch);
  } else {
    plane.bank *= Math.max(0, 1 - dt * 6);
    plane.pitch *= Math.max(0, 1 - dt * 6);
    // Nosewheel steering while rolling.
    plane.heading += input.bank * clamp(plane.speed / 22, 0, 1) * 0.5 * dt;
  }
  plane.throttle = clamp(plane.throttle + input.throttle * 0.55 * dt, 0, 1);

  // --- engine, fuel, drag ------------------------------------------
  plane.engineOn = plane.fuel > 0 && plane.damage < 100;
  if (plane.engineOn) {
    plane.fuel = Math.max(0, plane.fuel - plane.throttle * PLANE.fuelBurn * dt);
  }
  const thrust = plane.engineOn ? plane.throttle * 26 : 0;
  const drag = 0.00185 * plane.speed * plane.speed * (plane.gearDown ? 1.35 : 1)
    + (input.brake ? 7 : 0);
  const gravityAlongPath = -9.81 * Math.sin(plane.pitch);
  plane.speed += (thrust - drag + gravityAlongPath) * dt;
  plane.speed = clamp(plane.speed, 0, 165);
  plane.propAngle += dt * (plane.engineOn ? 14 + plane.throttle * 46 : 3);

  // --- stall ---------------------------------------------------------
  const wasStalled = plane.stalled;
  plane.stalled = !plane.onGround && plane.speed < PLANE.stallSpeed && agl > 4;
  if (plane.stalled) {
    plane.pitch -= 0.85 * dt;                          // nose drops
    plane.bank += Math.sin(time * 7) * 0.35 * dt;     // wing rock
    if (!wasStalled) events.push({ type: "stall" });
  }

  // --- heading from bank (coordinated turn) -------------------------
  if (!plane.onGround && plane.speed > 6) {
    const turnRate = (9.81 * Math.tan(plane.bank)) / Math.max(plane.speed, 18);
    plane.heading += turnRate * dt;
  }

  // --- gusts ----------------------------------------------------------
  plane.windX = Math.sin(time * 0.23) * 2.4 + Math.sin(time * 0.91) * 0.9;
  plane.windY = Math.cos(time * 0.19) * 2.1 + Math.cos(time * 1.13) * 0.8;

  // --- integrate position ---------------------------------------------
  const liftFactor = plane.stalled ? 0.45 : 1;
  const climb = Math.sin(plane.pitch) * plane.speed * liftFactor
    - (plane.stalled ? 6.5 : 0)
    - (plane.speed < PLANE.stallSpeed && !plane.onGround ? 3 : 0);
  plane.verticalSpeed = plane.onGround ? 0 : climb;
  const groundSpeed = Math.cos(plane.pitch) * plane.speed;
  plane.x += (Math.sin(plane.heading) * groundSpeed + plane.windX) * dt;
  plane.y += (Math.cos(plane.heading) * groundSpeed + plane.windY) * dt;
  plane.z += plane.verticalSpeed * dt;
  if (plane.z > WORLD.ceiling) {
    plane.z = WORLD.ceiling;
    plane.pitch = Math.min(plane.pitch, 0);
  }

  // --- ground contact ---------------------------------------------------
  const floor = Math.max(terrainHeight(plane.x, plane.y), WORLD.seaLevel);
  const gearHeight = plane.gearDown ? 1.6 : 0.7;
  if (plane.z <= floor + gearHeight) {
    const runway = overRunway(plane.x, plane.y, 6);
    const overWater = terrainHeight(plane.x, plane.y) < 1;
    if (!plane.onGround) {
      events.push(gradeTouchdown(plane, runway, overWater));
    }
    plane.z = floor + gearHeight;
    plane.onGround = true;
    plane.verticalSpeed = 0;
    // Rolling resistance; rough ground and water slow you fast.
    const rough = runway ? 1.6 : overWater ? 14 : 6.5;
    plane.speed = Math.max(0, plane.speed - rough * dt - plane.speed * 0.12 * dt);
    if (plane.speed > 26 && !runway && !overWater) {
      plane.damage = Math.min(100, plane.damage + dt * 26);
    }
    // Taking off again: enough speed and a pull on the stick.
    if (plane.speed > PLANE.stallSpeed + 7 && input.pitch > 0.25 && runway) {
      plane.onGround = false;
      plane.pitch = 0.16;
      plane.z += 2;
      events.push({ type: "takeoff" });
    }
  } else if (plane.z > floor + gearHeight + 3) {
    plane.onGround = false;
  }

  if (plane.damage >= 100) events.push({ type: "wrecked" });
  return events;
}

// Judge a touchdown: where, how hard, how aligned, how fast.
function gradeTouchdown(plane, runway, overWater) {
  const sink = -plane.verticalSpeed;
  const bankDeg = Math.abs(plane.bank) * 57.3;
  if (overWater) {
    if (sink > 7 || plane.speed > 62) {
      plane.damage = 100;
      return { type: "crash", reason: "You cartwheeled into the sea." };
    }
    plane.damage = Math.min(100, plane.damage + 34);
    return { type: "splash", sink };
  }
  if (!runway) {
    if (sink > 8.5 || plane.speed > 70 || bankDeg > 26) {
      plane.damage = 100;
      return { type: "crash", reason: "The hillside won that argument." };
    }
    plane.damage = Math.min(100, plane.damage + 22 + sink * 3);
    return { type: "rough-landing", sink };
  }
  // On a runway: alignment with the strip axis matters.
  let align = Math.abs(((plane.heading - runway.heading) % Math.PI + Math.PI) % Math.PI);
  if (align > Math.PI / 2) align = Math.PI - align;
  const alignDeg = align * 57.3;
  if (sink > 9 || bankDeg > 30) {
    plane.damage = 100;
    return { type: "crash", reason: "That arrival broke the airframe." };
  }
  let quality = 100 - sink * 9 - alignDeg * 1.6 - bankDeg * 1.2
    - Math.max(0, plane.speed - 58) * 0.8;
  quality = Math.max(4, Math.round(quality));
  if (sink > 4.5) plane.damage = Math.min(100, plane.damage + (sink - 4.5) * 7);
  const label = quality >= 88 ? "GREASED IT" : quality >= 70 ? "SMOOTH"
    : quality >= 48 ? "FIRM" : "A CONTROLLED CRASH";
  return { type: "touchdown", runway, sink, alignDeg, quality, label };
}

// Compass helpers shared by HUD and missions.
export function headingDegrees(plane) {
  return ((plane.heading * 57.2958) % 360 + 360) % 360;
}

export function bearingTo(fromX, fromY, toX, toY) {
  return Math.atan2(toX - fromX, toY - fromY);
}

export function angleDelta(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
