// audio.js — procedural WebAudio: engine growl that follows the
// throttle, wind rush that follows airspeed, and one-shot cues for
// rings, cargo, touchdowns and warnings. No audio files needed.
// Starts on the first user interaction, as browsers require.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch by throttle.
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc = [];
    for (const detune of [0, 7, -5]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = 58;
      osc.detune.value = detune;
      osc.connect(this.engineFilter);
      osc.start();
      this.engineOsc.push(osc);
    }
    // Propeller chop: amplitude wobble on the engine bus.
    this.chop = ctx.createOscillator();
    this.chop.frequency.value = 26;
    const chopGain = ctx.createGain();
    chopGain.gain.value = 0.012;
    this.chop.connect(chopGain).connect(this.engineGain.gain);
    this.chop.start();

    // Wind: filtered noise, gain by airspeed.
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.windSource = ctx.createBufferSource();
    this.windSource.buffer = noiseBuffer;
    this.windSource.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.windSource.connect(this.windFilter).connect(this.windGain).connect(this.master);
    this.windSource.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  // Continuous engine + wind update, called every frame while flying.
  update(plane, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = plane.engineOn ? 0.25 + plane.throttle * 0.95 : 0.06;
    const freq = 44 + rpm * 74;
    for (const osc of this.engineOsc) {
      osc.frequency.setTargetAtTime(freq, t, 0.08);
    }
    this.chop.frequency.setTargetAtTime(14 + rpm * 34, t, 0.1);
    this.engineFilter.frequency.setTargetAtTime(260 + rpm * 720, t, 0.1);
    this.engineGain.gain.setTargetAtTime(
      flying ? 0.028 + plane.throttle * 0.05 : 0, t, 0.12);
    const wind = flying ? Math.min(0.16, (plane.speed / 115) ** 2 * 0.16) : 0;
    this.windGain.gain.setTargetAtTime(wind, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(420 + plane.speed * 9, t, 0.2);
  }

  tone(freq, dur, type = "sine", gain = 0.16, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noiseBurst(dur, gain, filterFreq) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * dur, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = filterFreq;
    const env = this.ctx.createGain();
    env.gain.value = gain;
    src.connect(filter).connect(env).connect(this.master);
    src.start(t0);
  }

  cue(name) {
    if (!this.ctx) return;
    switch (name) {
      case "ring":
        this.tone(880, 0.22, "sine", 0.18);
        this.tone(1318, 0.34, "sine", 0.16, 0.09);
        break;
      case "bullseye":
        [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.3, "triangle", 0.18, i * 0.09));
        break;
      case "miss":
        this.tone(220, 0.3, "triangle", 0.14, 0, 164);
        break;
      case "drop":
        this.tone(520, 0.4, "sine", 0.12, 0, 180);
        break;
      case "smooth":
        this.noiseBurst(0.25, 0.1, 500);
        this.tone(523, 0.3, "triangle", 0.14, 0.1);
        this.tone(784, 0.42, "triangle", 0.14, 0.22);
        break;
      case "thud":
        this.noiseBurst(0.35, 0.3, 320);
        this.tone(72, 0.4, "sine", 0.3, 0, 44);
        break;
      case "splash":
        this.noiseBurst(0.9, 0.32, 900);
        break;
      case "crash":
        this.noiseBurst(1.1, 0.5, 700);
        this.tone(58, 1.0, "sine", 0.4, 0, 30);
        break;
      case "stall":
        for (let i = 0; i < 3; i++) this.tone(1244, 0.13, "square", 0.05, i * 0.18);
        break;
      case "takeoff":
        this.tone(392, 0.25, "triangle", 0.13);
        this.tone(587, 0.35, "triangle", 0.13, 0.12);
        break;
      case "win":
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.45, "triangle", 0.17, i * 0.13));
        break;
      case "fail":
        [392, 330, 262].forEach((f, i) => this.tone(f, 0.45, "triangle", 0.15, i * 0.17));
        break;
      case "click":
        this.tone(660, 0.08, "triangle", 0.1);
        break;
      default:
        break;
    }
  }
}
