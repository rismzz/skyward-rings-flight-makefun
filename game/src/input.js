// input.js — keyboard and mouse flight controls.
//   Pitch: ArrowUp / ArrowDown (or W / S)
//   Bank:  ArrowLeft / ArrowRight (or A / D)
//   Throttle: Shift raises, Ctrl lowers, mouse wheel trims
//   Space: drop cargo · G: gear · B: brake · C: camera
//   P / Esc: pause · R: restart · M: mute · 1-4: pick mission
// Dragging the mouse also steers: horizontal drag banks, vertical
// drag pitches, for players who prefer a stick feel.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();       // one-shot actions this frame
    this.mouseSteer = { bank: 0, pitch: 0, active: false };
    this.wheelTrim = 0;
    this.click = null;

    window.addEventListener("keydown", (e) => {
      const key = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
        e.preventDefault();
      }
      if (!e.repeat) this.pressed.add(key);
      this.keys.add(key);
    });
    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.key.toLowerCase());
    });
    window.addEventListener("blur", () => this.keys.clear());

    let dragging = false;
    let startX = 0;
    let startY = 0;
    // Pointer offsets are CSS pixels; the stage is 1280x720 logical.
    const toStage = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) * (canvas.width / rect.width),
        y: (e.clientY - rect.top) * (canvas.height / rect.height),
      };
    };
    canvas.addEventListener("pointerdown", (e) => {
      dragging = true;
      const pos = toStage(e);
      startX = pos.x;
      startY = pos.y;
      this.click = pos;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const pos = toStage(e);
      const dx = pos.x - startX;
      const dy = pos.y - startY;
      if (Math.hypot(dx, dy) > 14) {
        this.mouseSteer.active = true;
        this.mouseSteer.bank = clamp(dx / 190, -1, 1);
        this.mouseSteer.pitch = clamp(-dy / 190, -1, 1);
      }
    });
    const endDrag = () => {
      dragging = false;
      this.mouseSteer.active = false;
      this.mouseSteer.bank = 0;
      this.mouseSteer.pitch = 0;
    };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.wheelTrim += e.deltaY < 0 ? 0.06 : -0.06;
    }, { passive: false });
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  // Consume a one-shot key press.
  take(name) {
    if (this.pressed.has(name)) {
      this.pressed.delete(name);
      return true;
    }
    return false;
  }

  takeClick() {
    const click = this.click;
    this.click = null;
    return click;
  }

  // Continuous flight intentions for the physics step.
  flightIntent() {
    let pitch = 0;
    let bank = 0;
    let throttle = 0;
    if (this.down("arrowup", "w")) pitch += 1;
    if (this.down("arrowdown", "s")) pitch -= 1;
    if (this.down("arrowleft", "a")) bank -= 1;
    if (this.down("arrowright", "d")) bank += 1;
    if (this.down("shift")) throttle += 1;
    if (this.down("control")) throttle -= 1;
    if (this.mouseSteer.active) {
      bank = this.mouseSteer.bank;
      pitch = this.mouseSteer.pitch;
    }
    const trim = this.wheelTrim;
    this.wheelTrim = 0;
    return {
      pitch, bank,
      throttle: throttle + trim * 4,
      brake: this.down("b"),
    };
  }

  endFrame() {
    this.pressed.clear();
  }
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
