/**
 * Aurora Wishes' small Web Audio ensemble: a synthesized music-box reading
 * public-domain carols and an original lullaby, plus procedurally generated
 * firework and UI effects. No recorded audio files are shipped.
 */

const NOTE_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function noteToMidi(name) {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!match) throw new Error(`Unknown note: ${name}`);
  const accidental = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  return 12 * (Number(match[3]) + 1) + NOTE_SEMITONES[match[1]] + accidental;
}

function midiToHz(midi) {
  return 440 * 2 ** ((midi - 69) / 12);
}

function seq(...events) {
  let beat = 0;
  return events.map(([name, beats]) => {
    const item = name === 'rest'
      ? { beat, rest: true, beats }
      : { beat, midi: noteToMidi(name), beats };
    beat += beats;
    return item;
  }).filter((item) => !item.rest || item.beats > 0);
}

const CHORDS = {
  C: [48, 55, 60, 64],
  F: [53, 57, 60, 65],
  G: [55, 59, 62, 67],
  G7: [55, 59, 62, 65],
  Am: [45, 52, 57, 64],
  Em: [52, 59, 64, 67],
  Dm: [50, 57, 62, 65],
};

const JINGLE_MELODY = seq(
  ['E4', 1], ['E4', 1], ['E4', 2],
  ['E4', 1], ['E4', 1], ['E4', 2],
  ['E4', 1], ['G4', 1], ['C4', 1], ['D4', 1],
  ['E4', 4],
  ['F4', 1], ['F4', 1], ['F4', 1], ['F4', 1],
  ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 1],
  ['E4', 1], ['D4', 1], ['D4', 1], ['E4', 1],
  ['D4', 2], ['G4', 1], ['rest', 1],
  ['E4', 1], ['E4', 1], ['E4', 2],
  ['E4', 1], ['E4', 1], ['E4', 2],
  ['E4', 1], ['G4', 1], ['C4', 1], ['D4', 1],
  ['E4', 4],
  ['F4', 1], ['F4', 1], ['F4', 1], ['F4', 1],
  ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 1],
  ['G4', 1], ['G4', 1], ['F4', 1], ['D4', 1],
  ['C4', 4],
);

const SILENT_MELODY = seq(
  ['G4', 0.75], ['A4', 0.25], ['G4', 0.5], ['E4', 1.5],
  ['G4', 0.75], ['A4', 0.25], ['G4', 0.5], ['E4', 1.5],
  ['D5', 1.5], ['D5', 0.5], ['B4', 1],
  ['C5', 1.5], ['C5', 0.5], ['G4', 1],
  ['A4', 0.5], ['A4', 0.25], ['C5', 0.25], ['B4', 0.5], ['A4', 0.75], ['G4', 0.75],
  ['G4', 0.75], ['A4', 0.25], ['G4', 0.5], ['E4', 1], ['rest', 0.5],
  ['A4', 0.5], ['A4', 0.25], ['C5', 0.25], ['B4', 0.5], ['A4', 0.75], ['G4', 0.75],
  ['G4', 0.75], ['A4', 0.25], ['G4', 0.5], ['E4', 1], ['rest', 0.5],
  ['D5', 1.5], ['D5', 0.25], ['F5', 0.25], ['D5', 0.5], ['B4', 0.5],
  ['C5', 1.5], ['E5', 0.75], ['rest', 0.75],
  ['C5', 0.5], ['G4', 0.5], ['E4', 0.5], ['G4', 0.5], ['F4', 0.5], ['D4', 0.5],
  ['C4', 3],
);

const AURORA_MELODY = seq(
  ['A4', 0.75], ['E5', 0.25], ['D5', 0.5], ['C5', 0.5], ['B4', 1], ['G4', 1],
  ['A4', 0.5], ['C5', 0.5], ['A4', 0.5], ['F4', 0.5], ['G4', 1], ['A4', 1],
  ['E4', 0.5], ['G4', 0.5], ['C5', 0.5], ['E5', 0.5], ['D5', 1], ['C5', 1],
  ['B4', 0.75], ['D5', 0.25], ['G5', 0.5], ['E5', 0.5], ['D5', 1], ['G4', 1],
  ['A4', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 0.5], ['B4', 1.5], ['A4', 0.5],
  ['C5', 0.5], ['A4', 0.5], ['F4', 0.5], ['A4', 0.5], ['C5', 1], ['D5', 1],
  ['B4', 0.5], ['D5', 0.5], ['G4', 0.5], ['B4', 0.5], ['D5', 1], ['E5', 1],
  ['E5', 0.75], ['D5', 0.25], ['C5', 0.5], ['G4', 0.5], ['C5', 2],
);

export const TRACKS = [
  {
    id: 'jingle',
    name: 'Jingle Bells',
    subtitle: '星铃',
    bpm: 106,
    barBeats: 4,
    melody: JINGLE_MELODY,
    chords: ['C', 'C', 'C', 'C', 'F', 'C', 'G', 'G', 'C', 'C', 'C', 'C', 'F', 'C', 'G7', 'C'],
    note: '公版旋律 · 原创八音盒编曲',
  },
  {
    id: 'silent',
    name: 'Silent Night',
    subtitle: '静夜',
    bpm: 74,
    barBeats: 3,
    melody: SILENT_MELODY,
    chords: ['C', 'C', 'G7', 'C', 'F', 'C', 'F', 'C', 'G7', 'C', 'C', 'C'],
    note: '公版旋律 · 原创八音盒编曲',
  },
  {
    id: 'aurora',
    name: 'Aurora Lullaby',
    subtitle: '极光',
    bpm: 76,
    barBeats: 4,
    melody: AURORA_MELODY,
    chords: ['Am', 'F', 'C', 'G', 'Am', 'F', 'G', 'C'],
    note: 'Aurora Wishes 原创旋律',
  },
];

export class Soundscape {
  constructor() {
    this.ctx = null;
    this.musicOn = false;
    this.trackIndex = 0;
    this.timer = null;
    this.master = null;
    this.musicBus = null;
    this.effectsBus = null;
    this.reverb = null;
    this.noiseBuffer = null;
    this._sparkIndex = 0;
    this._shimmerIndex = 0;
  }

  get track() {
    return TRACKS[this.trackIndex];
  }

  get isOn() {
    return this.musicOn && Boolean(this.ctx);
  }

  _createContext() {
    if (this.ctx) return true;
    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContextClass) return false;
    const ctx = new AudioContextClass();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.72;
    this.master.connect(ctx.destination);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.58;
    this.musicBus.connect(this.master);
    this.effectsBus = ctx.createGain();
    this.effectsBus.gain.value = 0.84;
    this.effectsBus.connect(this.master);

    // A generated noise impulse turns the dry synth into a small snowy hall.
    const length = Math.floor(ctx.sampleRate * 2.6);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = impulse.getChannelData(channel);
      let last = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        last = last * 0.56 + white * 0.44;
        data[i] = last * Math.pow(1 - i / length, 3.3);
      }
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = impulse;
    this.reverb.connect(this.master);
    const musicSend = ctx.createGain();
    musicSend.gain.value = 0.34;
    this.musicBus.connect(musicSend);
    musicSend.connect(this.reverb);
    const sfxSend = ctx.createGain();
    sfxSend.gain.value = 0.25;
    this.effectsBus.connect(sfxSend);
    sfxSend.connect(this.reverb);

    const noiseLength = Math.floor(ctx.sampleRate * 2.2);
    this.noiseBuffer = ctx.createBuffer(2, noiseLength, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = this.noiseBuffer.getChannelData(channel);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    }
    return true;
  }

  async start() {
    try {
      if (!this._createContext()) return false;
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      this.musicOn = true;
      this.musicBus.gain.cancelScheduledValues(this.ctx.currentTime);
      this.musicBus.gain.setValueAtTime(0.58, this.ctx.currentTime);
      this._resetSchedule(0.12);
      return true;
    } catch {
      this.musicOn = false;
      return false;
    }
  }

  stop() {
    this.musicOn = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx && this.musicBus) {
      const now = this.ctx.currentTime;
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setTargetAtTime(0, now, 0.09);
    }
  }

  async toggle() {
    if (this.musicOn) {
      this.stop();
      return false;
    }
    const started = await this.start();
    return started ? true : false;
  }

  nextTrack() {
    this.trackIndex = (this.trackIndex + 1) % TRACKS.length;
    if (this.ctx && this.musicOn) {
      this._resetSchedule(0.14);
      const now = this.ctx.currentTime;
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setValueAtTime(0.001, now);
      this.musicBus.gain.linearRampToValueAtTime(0.58, now + 0.28);
    }
    return this.track;
  }

  _resetSchedule(delay = 0.12) {
    if (!this.ctx) return;
    if (this.timer) clearInterval(this.timer);
    this._loopStart = this.ctx.currentTime + delay;
    this._melodyIndex = 0;
    this._melodyBeat = 0;
    this._padIndex = 0;
    this._padBeat = 0;
    this._schedule();
    this.timer = setInterval(() => this._schedule(), 55);
  }

  _schedule() {
    if (!this.ctx || !this.musicOn) return;
    const now = this.ctx.currentTime;
    const horizon = now + 0.34;
    const track = this.track;
    const secondsPerBeat = 60 / track.bpm;
    let guard = 0;
    while (this._loopStart + this._melodyBeat * secondsPerBeat < horizon && guard < 64) {
      const event = track.melody[this._melodyIndex];
      const time = this._loopStart + this._melodyBeat * secondsPerBeat;
      if (!event.rest) {
        const pan = Math.sin(this._melodyBeat * 0.37) * 0.24;
        this._playBell(event.midi, time, event.beats * secondsPerBeat, {
          velocity: 0.073 + (event.beats >= 1 ? 0.012 : 0),
          pan,
          bus: this.musicBus,
          tail: Math.min(2.1, Math.max(0.75, event.beats * secondsPerBeat * 2.4)),
        });
      }
      this._melodyBeat += event.beats;
      this._melodyIndex += 1;
      if (this._melodyIndex >= track.melody.length) this._melodyIndex = 0;
      guard += 1;
    }
    guard = 0;
    while (this._loopStart + this._padBeat * secondsPerBeat < horizon && guard < 16) {
      const name = track.chords[this._padIndex % track.chords.length];
      const chord = CHORDS[name] || CHORDS.C;
      const time = this._loopStart + this._padBeat * secondsPerBeat;
      this._playPad(chord, time, track.barBeats * secondsPerBeat);
      this._padBeat += track.barBeats;
      this._padIndex += 1;
      guard += 1;
    }
  }

  _playBell(midi, when, seconds, { velocity = 0.07, pan = 0, bus = null, tail = 1.4 } = {}) {
    const ctx = this.ctx;
    if (!ctx) return;
    const start = Math.max(when, ctx.currentTime + 0.004);
    const freq = midiToHz(midi);
    const stopAt = start + tail + 0.08;
    const destination = bus || this.musicBus;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
    panner.connect(destination);

    const partials = [
      { ratio: 1, type: 'sine', gain: 1 },
      { ratio: 2.003, type: 'sine', gain: 0.22 },
      { ratio: 3.006, type: 'triangle', gain: 0.055 },
    ];
    for (const partial of partials) {
      const oscillator = ctx.createOscillator();
      oscillator.type = partial.type;
      oscillator.frequency.value = freq * partial.ratio;
      const envelope = ctx.createGain();
      const peak = Math.max(0.0001, velocity * partial.gain);
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.linearRampToValueAtTime(peak, start + 0.012);
      envelope.gain.exponentialRampToValueAtTime(peak * 0.32, start + Math.max(0.2, Math.min(tail * 0.6, seconds * 0.85)));
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + tail);
      oscillator.connect(envelope);
      envelope.connect(panner);
      oscillator.start(start);
      oscillator.stop(stopAt);
    }
  }

  _playPad(notes, when, duration) {
    const ctx = this.ctx;
    if (!ctx || !notes.length) return;
    const start = Math.max(when, ctx.currentTime + 0.005);
    const release = 1.15;
    const end = start + Math.max(0.8, duration + release);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 680;
    filter.Q.value = 0.55;
    filter.connect(this.musicBus);
    for (let n = 0; n < notes.length; n += 1) {
      const midi = notes[n];
      for (const detune of [-4, 4]) {
        const oscillator = ctx.createOscillator();
        oscillator.type = n === 0 ? 'sine' : 'triangle';
        oscillator.frequency.value = midiToHz(midi);
        oscillator.detune.value = detune;
        const envelope = ctx.createGain();
        const peak = (n === 0 ? 0.033 : 0.023) / (n === 0 ? 1 : 1.25);
        envelope.gain.setValueAtTime(0.0001, start);
        envelope.gain.linearRampToValueAtTime(peak, start + 0.68);
        envelope.gain.setValueAtTime(peak, start + Math.max(0.68, duration * 0.76));
        envelope.gain.exponentialRampToValueAtTime(0.0001, end);
        oscillator.connect(envelope);
        envelope.connect(filter);
        oscillator.start(start);
        oscillator.stop(end + 0.08);
      }
    }
    // A quiet sub-octave sine anchors the harmony without a percussion track.
    const bass = ctx.createOscillator();
    bass.type = 'sine';
    bass.frequency.value = midiToHz(notes[0] - 12);
    const bassGain = ctx.createGain();
    bassGain.gain.setValueAtTime(0.0001, start);
    bassGain.gain.linearRampToValueAtTime(0.022, start + 0.8);
    bassGain.gain.setValueAtTime(0.022, start + Math.max(0.8, duration * 0.8));
    bassGain.gain.exponentialRampToValueAtTime(0.0001, end);
    bass.connect(bassGain);
    bassGain.connect(filter);
    bass.start(start);
    bass.stop(end + 0.08);
  }

  playSpark(pan = 0) {
    if (!this.isOn) return;
    const scale = [88, 91, 93, 95, 98, 100, 103];
    const midi = scale[this._sparkIndex % scale.length];
    this._sparkIndex += 1;
    this._playBell(midi, this.ctx.currentTime + 0.01, 0.2, {
      velocity: 0.028, pan: pan * 0.6, bus: this.effectsBus, tail: 0.8,
    });
  }

  playShimmer(pan = 0) {
    if (!this.isOn) return;
    const notes = [76, 79, 83, 86, 88, 91, 95];
    const base = this._shimmerIndex % 3;
    this._shimmerIndex += 1;
    notes.forEach((midi, index) => {
      this._playBell(midi + base * 2, this.ctx.currentTime + 0.01 + index * 0.048, 0.22, {
        velocity: 0.026 * (1 - index * 0.04),
        pan: pan + (index - 3) * 0.16,
        bus: this.effectsBus,
        tail: 0.95,
      });
    });
  }

  playBurst({ pan = 0, intensity = 1 } = {}) {
    if (!this.isOn) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.006;
    const output = ctx.createGain();
    output.gain.value = Math.max(0.4, Math.min(1.3, intensity));
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-0.8, Math.min(0.8, pan * 0.72));
    output.connect(panner);
    panner.connect(this.effectsBus);

    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(104, now);
    thump.frequency.exponentialRampToValueAtTime(39, now + 0.38);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.0001, now);
    thumpGain.gain.linearRampToValueAtTime(0.27, now + 0.012);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
    thump.connect(thumpGain);
    thumpGain.connect(output);
    thump.start(now);
    thump.stop(now + 0.58);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.65;
    band.frequency.setValueAtTime(2200, now);
    band.frequency.exponentialRampToValueAtTime(380, now + 1.25);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.linearRampToValueAtTime(0.17, now + 0.012);
    noiseGain.gain.exponentialRampToValueAtTime(0.035, now + 0.25);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
    noise.connect(band);
    band.connect(noiseGain);
    noiseGain.connect(output);
    noise.start(now);
    noise.stop(now + 1.5);

    const crackle = ctx.createBufferSource();
    crackle.buffer = this.noiseBuffer;
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 3200;
    const crackleGain = ctx.createGain();
    crackleGain.gain.setValueAtTime(0.0001, now);
    crackleGain.gain.linearRampToValueAtTime(0.035, now + 0.24);
    crackleGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
    crackle.connect(highpass);
    highpass.connect(crackleGain);
    crackleGain.connect(output);
    crackle.start(now + 0.13);
    crackle.stop(now + 1.35);
  }

  handleSoundEvent(kind, detail = {}) {
    if (!this.isOn) return;
    if (kind === 'boom') this.playBurst(detail);
    else if (kind === 'spark') this.playSpark(detail.pan || 0);
    else if (kind === 'shimmer' || kind === 'text' || kind === 'photo') this.playShimmer(detail.pan || 0);
  }

  dispose() {
    this.stop();
    if (this.ctx) this.ctx.close?.();
    this.ctx = null;
  }
}
