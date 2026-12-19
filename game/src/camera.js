// camera.js — chase camera and perspective projection.
// The camera trails behind and above the plane, lagging gently in
// heading and pitch so turns feel like flying instead of rotating
// a turret. Three views: chase, close chase, and cockpit.

export const VIEW = { CHASE: 0, CLOSE: 1, COCKPIT: 2 };

export class ChaseCamera {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.focal = (height / 2) / Math.tan(0.46);   // ~53 degree vertical FOV
    this.heading = 0;
    this.pitch = 0;
    this.view = VIEW.CHASE;
    this.pos = { x: 0, y: -60, z: 220 };
    this.shake = 0;
  }

  snapTo(plane) {
    this.heading = plane.heading;
    this.pitch = plane.pitch;
    this.update(plane, 1, true);
  }

  cycleView() {
    this.view = (this.view + 1) % 3;
  }

  update(plane, dt, snap = false) {
    // Heading lag: shortest-arc interpolation toward the plane.
    let dh = plane.heading - this.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    const lag = snap ? 1 : Math.min(1, dt * 3.2);
    this.heading += dh * lag;
    this.pitch += (plane.pitch - this.pitch) * (snap ? 1 : Math.min(1, dt * 2.6));

    const back = this.view === VIEW.COCKPIT ? -2 : this.view === VIEW.CLOSE ? 17 : 27;
    const up = this.view === VIEW.COCKPIT ? 2.2 : this.view === VIEW.CLOSE ? 4.6 : 7.5;
    const camPitch = this.pitch * 0.55 - (this.view === VIEW.COCKPIT ? 0 : 0.055);

    const fx = Math.sin(this.heading) * Math.cos(camPitch);
    const fy = Math.cos(this.heading) * Math.cos(camPitch);
    const fz = Math.sin(camPitch);
    this.forward = { x: fx, y: fy, z: fz };
    // Right vector stays level so the horizon rolls only with the plane
    // drawn on screen, never with the whole world.
    this.right = { x: Math.cos(this.heading), y: -Math.sin(this.heading), z: 0 };
    this.upVec = {
      x: this.right.y * fz - 0 * fy,
      y: 0 * fx - this.right.x * fz,
      z: this.right.x * fy - this.right.y * fx,
    };

    const shakeAmp = this.shake * this.shake * 1.6;
    const t = performance.now() / 1000;
    this.pos = {
      x: plane.x - Math.sin(this.heading) * back + Math.sin(t * 47) * shakeAmp,
      y: plane.y - Math.cos(this.heading) * back + Math.cos(t * 53) * shakeAmp,
      z: plane.z + up - Math.sin(camPitch) * back * 0.4,
    };
    this.shake = Math.max(0, this.shake - dt * 2.2);
  }

  // Project a world point. Returns null when behind the camera.
  project(x, y, z) {
    const dx = x - this.pos.x;
    const dy = y - this.pos.y;
    const dz = z - this.pos.z;
    const cz = dx * this.forward.x + dy * this.forward.y + dz * this.forward.z;
    if (cz < 1.5) return null;
    const cx = dx * this.right.x + dy * this.right.y;
    const cy = dx * this.upVec.x + dy * this.upVec.y + dz * this.upVec.z;
    return {
      x: this.width / 2 + (cx / cz) * this.focal,
      y: this.height / 2 - (cy / cz) * this.focal,
      depth: cz,
      scale: this.focal / cz,
    };
  }

  // Screen-space horizon line height for the sky gradient.
  horizonY() {
    const p = this.project(
      this.pos.x + this.forward.x * 9000,
      this.pos.y + this.forward.y * 9000,
      0,
    );
    return p ? p.y : this.height / 2;
  }
}
