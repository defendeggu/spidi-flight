import { airData, density, LAND, stallSpeed, TUNING, type FlightSim } from '@spidi-flight/shared';

const MASTER = 0.5;
interface Voice {
  gain: GainNode;
  filter: BiquadFilterNode;
}

interface Crew {
  engine: Voice & { a: OscillatorNode; b: OscillatorNode; whine: OscillatorNode; whineGain: GainNode };
  wind: Voice;
  roll: Voice;
  horn: Voice;
  motor: Voice;
  /** position of the flaps at the last picture */
  flaps: number;
}

/** All sounds are made live with WebAudio, nothing is loaded. Starts with the first key or click (rule of the browsers). */
class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noiseBuffer!: AudioBuffer;
  /** lasting sounds per player */
  private crews: Crew[] = [];
  private volume = 0.6;
  private nextBell = 0;

  setVolume(v: number) {
    this.volume = v;
    if (this.ctx) this.master.gain.setTargetAtTime(v * MASTER, this.ctx.currentTime, 0.05);
  }

  unlock() {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      this.build(this.ctx);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  private build(c: AudioContext) {
    this.master = c.createGain();
    this.master.gain.value = this.volume * MASTER;
    const limit = c.createDynamicsCompressor();
    this.master.connect(limit).connect(c.destination);
    this.noiseBuffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  /** The lasting sounds of player `nr` of `count`: a little to his side, and not louder together than alone. */
  private crew(nr: number, count: number): Crew {
    const c = this.ctx!, out = c.createGain(), pan = c.createStereoPanner();
    out.gain.value = count > 1 ? 0.65 : 1;
    pan.pan.value = count > 1 ? (nr / (count - 1) - 0.5) * 1.2 : 0;
    out.connect(pan).connect(this.master);
    const voice = (type: BiquadFilterType, f: number, q = 0.7): Voice => {
      const filter = c.createBiquadFilter(), gain = c.createGain();
      filter.type = type;
      filter.frequency.value = f;
      filter.Q.value = q;
      gain.gain.value = 0;
      filter.connect(gain).connect(out);
      return { filter, gain };
    };
    const osc = (type: OscillatorType, to: AudioNode, level: number) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type;
      g.gain.value = level;
      o.connect(g).connect(to);
      o.start();
      return [o, g] as const;
    };
    const hiss = (to: AudioNode, level: number) => {
      const s = c.createBufferSource(), g = c.createGain();
      s.buffer = this.noiseBuffer;
      s.loop = true;
      g.gain.value = level;
      s.connect(g).connect(to);
      s.start();
    };
    const e = voice('lowpass', 600);
    const [a] = osc('sawtooth', e.filter, 0.5), [b] = osc('square', e.filter, 0.35), [whine, whineGain] = osc('sine', e.gain, 0);
    hiss(e.filter, 0.18);
    const wind = voice('bandpass', 500, 0.5), roll = voice('lowpass', 160), motor = voice('bandpass', 700, 2), horn = voice('lowpass', 1600);
    hiss(wind.filter, 1);
    hiss(roll.filter, 1);
    osc('sawtooth', motor.filter, 0.6)[0].frequency.value = 176;
    osc('square', horn.filter, 0.5)[0].frequency.value = 415;
    return { engine: { ...e, a, b, whine, whineGain }, wind, roll, horn, motor, flaps: 0 };
  }

  /** Once per picture while flying. */
  flight(sim: FlightSim, inside: boolean, nr = 0, count = 1) {
    const c = this.ctx;
    if (!c || !this.volume) return;
    const st = sim.state, t = c.currentTime, { speed } = airData(st, sim.env.wind), to = (p: AudioParam, v: number, lag = 0.06) => p.setTargetAtTime(v, t, lag);
    const crew = (this.crews[nr] ??= this.crew(nr, count));
    if (st.crashed) return this.hush(crew);
    // the propeller turns faster with power, and a little with the wind of the flight
    const rpm = 750 + st.power * 1550 + Math.min(speed, 75) * 4, f = (rpm / 60) * 2, rotor = sim.spec.rotor !== undefined, { jet, id } = sim.spec, turbine = rotor || !!jet || ['porter', 'pc21', 'a400m'].includes(id), burn = jet && jet.full > jet.dry ? Math.max(0, (st.power - TUNING.burner) / (1 - TUNING.burner)) : 0;
    // four blades beat the air about 27 times a second
    if (rotor) {
      to(crew.engine.a.frequency, 53);
      to(crew.engine.b.frequency, 26.5);
    } else if (jet || id === 'a400m') {
      // a deep hum under the roar; eight blades turn at an even pace
      to(crew.engine.a.frequency, jet ? 46 + st.power * 30 : 112);
      to(crew.engine.b.frequency, jet ? 31 : 56);
    } else {
      to(crew.engine.a.frequency, turbine ? f * 1.15 : f);
      to(crew.engine.b.frequency, turbine ? f * 2.3 : f / 2);
    }
    to(crew.engine.filter.frequency, (inside ? 260 : 380) + st.power * (inside ? 420 : jet ? 2600 : 900));
    // a glider is silent, behind the tow plane one hears its engine
    const loud = sim.spec.glider ? (st.tow ? 0.4 : 0) : 1;
    to(crew.engine.gain.gain, (0.1 + st.power * 0.2) * loud);
    to(crew.engine.whine.frequency, (jet ? 1500 : 2300) + st.power * (jet ? 2200 : 1100), 0.3);
    to(crew.engine.whineGain.gain, turbine ? 0.035 : 0);
    to(crew.wind.filter.frequency, 250 + speed * 13);
    to(crew.wind.gain.gain, Math.min(0.5, (speed / 75) ** 2 * (inside ? 0.45 : 0.32)));
    // the afterburner rumbles like the wheels, only louder
    to(crew.roll.gain.gain, Math.max(burn, st.onGround ? Math.min(0.7, Math.hypot(st.vel.x, st.vel.z) * 0.03) : 0), 0.04);
    const vs = stallSpeed(sim.spec, density(st.pos.y), st.flaps);
    to(crew.horn.gain.gain, !rotor && sim.mode === 'pilot' && !st.onGround && speed < vs * 1.08 ? 0.12 : 0, 0.02);
    // electric motor of the flaps
    to(crew.motor.gain.gain, Math.abs(st.flaps - crew.flaps) > 1e-4 && (rotor || sim.spec.cdFlaps) ? 0.16 : 0, 0.03);
    crew.flaps = st.flaps;
    // cows on the meadows, only heard low and not too fast
    const height = st.pos.y - sim.field.heightAt(st.pos.x, st.pos.z);
    if (t > this.nextBell && height < 160) {
      this.nextBell = t + 0.12 + Math.random() * 0.7;
      const x = st.pos.x + (Math.random() - 0.5) * 300, z = st.pos.z + (Math.random() - 0.5) * 300;
      if (sim.field.landAt(x, z) === LAND.meadow && !sim.field.isWater(x, z)) this.bell(0.09 * (1 - height / 160));
    }
  }

  private hush(crew: Crew) {
    for (const v of [crew.engine, crew.wind, crew.roll, crew.horn, crew.motor]) v.gain.gain.setTargetAtTime(0, this.ctx!.currentTime, 0.08);
  }

  /** Fades all lasting sounds (pause, menu, crash). */
  quiet() {
    if (this.ctx) this.crews.forEach((c) => this.hush(c));
  }

  /** New players: their sounds are built again when they are needed. */
  reset() {
    this.quiet();
    this.crews = [];
  }

  private bell(level: number) {
    const c = this.ctx!, t = c.currentTime, base = 520 + Math.random() * 520, pan = c.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(this.master);
    // a sheet of metal rings in crooked ratios
    for (const [k, v, dur] of [[1, 1, 0.7], [1.52, 0.6, 0.45], [2.41, 0.4, 0.25], [3.9, 0.2, 0.12]]) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = base * k;
      g.gain.setValueAtTime(level * v, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(pan);
      o.start(t);
      o.stop(t + dur);
    }
  }

  private burst(type: BiquadFilterType, f0: number, f1: number, dur: number, level: number) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuffer;
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random(), dur);
  }

  private notes(list: [f: number, at: number, dur: number][], type: OscillatorType, level: number) {
    const c = this.ctx;
    if (!c || !this.volume) return;
    for (const [f, at, dur] of list) {
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
      o.type = type;
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(level, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + dur);
    }
  }

  /** a ring: rising the more there have been */
  /** Click of a camera. */
  shutter() {
    this.burst('bandpass', 3900, 3200, 0.05, 0.5);
    setTimeout(() => this.burst('bandpass', 2500, 1900, 0.06, 0.4), 90);
  }

  /** The rope lets go. */
  release() {
    this.burst('bandpass', 1100, 500, 0.12, 0.7);
  }

  ring(nr: number) {
    const f = 659 * 2 ** (Math.min(nr, 12) / 12);
    this.notes([[f, 0, 0.35], [f * 1.5, 0.08, 0.5]], 'triangle', 0.3);
  }

  /** countdown */
  beep(go: boolean) {
    this.notes([[go ? 880 : 440, 0, go ? 0.6 : 0.2]], 'square', 0.12);
  }

  miss() {
    this.notes([[196, 0, 0.25], [147, 0.16, 0.4]], 'square', 0.12);
  }

  done(stars: number) {
    this.notes([523, 659, 784, 1047].slice(0, stars + 1).map((f, i): [number, number, number] => [f, i * 0.14, i === stars ? 0.9 : 0.3]), 'triangle', 0.35);
  }

  /** `sink` (m/s): the harder, the louder; grass swishes instead of squealing */
  touchdown(sink: number) {
    this.burst('lowpass', 240, 70, 0.35, Math.min(1, 0.25 + sink * 0.25));
    this.burst('bandpass', 1400, 700, 0.25, 0.15);
  }

  /** Floats on the water. */
  splash(sink: number) {
    this.burst('bandpass', 1500, 380, 0.9, Math.min(1.1, 0.45 + sink * 0.25));
    this.burst('lowpass', 320, 90, 0.3, Math.min(0.8, 0.2 + sink * 0.2));
  }

  /** Through the sound barrier: two bangs close together and a long rumble. */
  boom() {
    this.burst('lowpass', 500, 45, 0.5, 1.6);
    setTimeout(() => this.burst('lowpass', 420, 35, 2.2, 1.5), 110);
  }

  crash(water: boolean) {
    if (water) this.burst('bandpass', 900, 200, 1.4, 1.2);
    this.burst('lowpass', 900, 50, 1.3, 1.4);
  }
}

export const audio = new Audio();
for (const e of ['keydown', 'pointerdown']) window.addEventListener(e, () => audio.unlock());
