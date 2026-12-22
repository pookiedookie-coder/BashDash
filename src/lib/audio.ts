/** Procedural Web Audio API racing sound synthesizer (zero external audio files). */
export class RacingAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private nitroGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;

  unlock() {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.34;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Engine harmonic synth
      const engGain = ctx.createGain();
      engGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 480;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 65;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 130;

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(engGain);
      engGain.connect(master);

      osc1.start();
      osc2.start();

      this.engineOsc = osc1;
      this.engineSubOsc = osc2;
      this.engineGain = engGain;

      // Filtered noise for nitro boost
      const bufferSize = ctx.sampleRate * 1.5;
      const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      noise.loop = true;

      const nFilter = ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.value = 1100;
      nFilter.Q.value = 0.8;

      const nGain = ctx.createGain();
      nGain.gain.value = 0;

      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(master);
      noise.start();
      this.nitroGain = nGain;

      this.unlocked = true;
    } catch {
      // Audio unavailable
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.34, this.ctx.currentTime, 0.04);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  updateEngine(active: boolean, speedKmh: number, boosting: boolean) {
    if (!this.ctx || !this.engineOsc || !this.engineSubOsc || !this.engineGain || !this.nitroGain) return;
    const now = this.ctx.currentTime;
    if (!active || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.nitroGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    // Map speed through 6 simulated gears for expressive engine note
    const normalized = Math.min(1, speedKmh / 350);
    const gearPos = (normalized * 5.2) % 1;
    const baseFreq = 58 + normalized * 125 + gearPos * 55 + (boosting ? 34 : 0);

    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.05);
    this.engineGain.gain.setTargetAtTime(0.09 + normalized * 0.08, now, 0.06);
    this.nitroGain.gain.setTargetAtTime(boosting ? 0.19 : 0, now, 0.06);
  }

  playTone(freq: number, duration = 0.14, type: OscillatorType = 'triangle', volume = 0.22) {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration);
  }

  playCountdown(go: boolean) {
    this.playTone(go ? 880 : 440, go ? 0.35 : 0.18, go ? 'sawtooth' : 'triangle', go ? 0.22 : 0.18);
  }

  playBoostPad() {
    this.playTone(520, 0.12, 'sawtooth', 0.18);
    window.setTimeout(() => this.playTone(780, 0.2, 'triangle', 0.2), 60);
  }

  playCrash() {
    this.playTone(95, 0.26, 'sawtooth', 0.32);
    this.playTone(52, 0.32, 'square', 0.22);
  }

  playFinish() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((f, i) => {
      window.setTimeout(() => this.playTone(f, 0.32, 'triangle', 0.22), i * 110);
    });
  }

  dispose() {
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
  }
}
