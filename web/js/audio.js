/*
 * web/js/audio.js - tiny sound system made of synthesized tones (no audio files needed)
 * ----------------------------------------------------------------------------------------
 * WHY: sound gives feedback (crystal chime, coins, crafting) and atmosphere (wind, water).
 *      Making them with the Web Audio API means no copyrighted audio and nothing to download.
 * HOW: a browser only allows sound after the first click, so init() is called from a click.
 *      beep() plays a short note, noise() plays filtered noise (wind, splash). A looping wind
 *      sound gets louder with altitude and softer near towns. Volumes come from Settings.
 * IMPROVE: drop in real CC0 sound files (freesound.org), 3D positional audio for waterfalls
 *      and NPC chatter, and a music track that changes with the biome and time of day.
 */
export class Audio3 {
  constructor(settings) { this.s = settings; this.ctx = null; this.wind = null; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
      const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate), d = buf.getChannelData(0);
      let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }   // brown-ish noise
      this.noiseBuf = buf;
      const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      this.windF = this.ctx.createBiquadFilter(); this.windF.type = 'lowpass'; this.windF.frequency.value = 500;
      this.windG = this.ctx.createGain(); this.windG.gain.value = 0;
      src.connect(this.windF); this.windF.connect(this.windG); this.windG.connect(this.master); src.start();
      this.apply(); this.loadSamples();
    } catch (e) { this.ctx = null; }
  }
  apply() { if (this.master) this.master.gain.value = this.s.master; if (this.bgm) this.bgm.volume = this.musicTarget * this.s.music; }

  /* ---- real recorded sounds (CC0) ----
   * WHY: synthesized beeps are the fallback; if a recorded file exists for a sound name we use it.
   * HOW: loadSamples() reads assets/audio/manifest.json and decodes each file once into memory.
   *      play(name) then picks one variant at random and changes its pitch a little (+-8%).
   * IMPROVE: stream long ambience loops, add 3D panning with a PannerNode. */
  async loadSamples() {
    if (this.samples || !this.ctx) return; this.samples = {};
    try {
      const m = await (await fetch('assets/audio/manifest.json')).json(); this.manifest = m;
      await Promise.all(Object.entries(m.sounds).map(async ([name, d]) => {
        const bufs = [];
        for (const f of d.files) { try { bufs.push(await this.ctx.decodeAudioData(await (await fetch('assets/audio/' + f)).arrayBuffer())); } catch (e) { /* skip a bad file */ } }
        if (bufs.length) this.samples[name] = { bufs, gain: d.gain };
      }));
    } catch (e) { /* no sample pack: synth sounds still work */ }
  }
  playSample(name) {
    const d = this.samples && this.samples[name]; if (!d || !this.ctx) return false;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = d.bufs[(Math.random() * d.bufs.length) | 0]; src.playbackRate.value = 0.92 + Math.random() * 0.16;
    g.gain.value = d.gain * this.s.sfx; src.connect(g); g.connect(this.master); src.start(); return true;
  }
  /* background music: one HTML audio element that fades in/out. music('battle') starts it, music(null) fades out. */
  music(name) {
    if (!this.manifest || !this.manifest.music) return;
    this.musicTarget = this.musicTarget || 0;
    if (name && !this.bgm) { this.bgm = new window.Audio('assets/audio/' + this.manifest.music[name]); this.bgm.loop = true; this.bgm.volume = 0; this.bgm.play().catch(() => {}); }
    this.musicWant = name ? 1 : 0;
  }
  tickMusic(dt) {
    if (!this.bgm) return; this.musicTarget = this.musicTarget || 0;
    this.musicTarget += Math.sign(this.musicWant - this.musicTarget) * Math.min(Math.abs(this.musicWant - this.musicTarget), dt * 0.4);
    this.bgm.volume = Math.max(0, Math.min(1, this.musicTarget * this.s.music * this.s.master));
    if (this.musicTarget === 0 && !this.musicWant) { this.bgm.pause(); this.bgm = null; }
  }
  beep(freq, dur = 0.15, type = 'sine', vol = 0.25, when = 0, slide = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * this.s.sfx, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur = 0.3, freq = 1200, vol = 0.2) {
    if (!this.ctx) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; const g = this.ctx.createGain();
    const t = this.ctx.currentTime; g.gain.setValueAtTime(vol * this.s.sfx, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur);
  }
  play(name) {
    if (this.playSample(name)) return;                    // a real recording exists: use it
    switch (name) {
      case 'crystal': this.beep(880, 0.25, 'sine', 0.3); this.beep(1320, 0.35, 'sine', 0.22, 0.08); this.beep(1760, 0.4, 'triangle', 0.12, 0.16); break;
      case 'coin': this.beep(1500, 0.09, 'square', 0.1); this.beep(2000, 0.14, 'square', 0.1, 0.07); break;
      case 'craft': [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.3, 'triangle', 0.22, i * 0.09)); break;
      case 'place': this.beep(140, 0.25, 'sine', 0.4, 0, -80); this.noise(0.2, 300, 0.25); break;
      case 'splash': this.noise(0.5, 900, 0.3); break;
      case 'jump': this.beep(300, 0.12, 'sine', 0.08, 0, 160); break;
      case 'land': this.noise(0.12, 200, 0.15); break;
      case 'click': this.beep(600, 0.05, 'square', 0.06); break;
      case 'error': this.beep(180, 0.2, 'sawtooth', 0.12); break;
      case 'door': this.beep(200, 0.4, 'sine', 0.25, 0, 300); this.noise(0.4, 500, 0.15); break;
      case 'save': this.beep(700, 0.1, 'sine', 0.15); this.beep(1000, 0.15, 'sine', 0.15, 0.08); break;
      case 'build': this.beep(120, 0.1, 'square', 0.06); break;
      /* spell and fight sounds - all made from tones and noise, no sound files */
      case 'whoosh': this.noise(0.45, 700, 0.22); this.beep(220, 0.4, 'sawtooth', 0.06, 0, 260); break;
      case 'fire': this.noise(0.7, 1800, 0.22); this.beep(90, 0.6, 'sawtooth', 0.12, 0, 120); break;
      case 'boom': this.beep(70, 0.9, 'sine', 0.55, 0, -40); this.noise(0.9, 220, 0.5); this.noise(0.5, 1400, 0.25); break;
      case 'thunder': this.noise(0.15, 5000, 0.5); this.noise(1.6, 160, 0.55); this.beep(50, 1.4, 'sine', 0.4, 0.05, -20); break;
      case 'frost': [1800, 2400, 3000, 2200].forEach((f, i) => this.beep(f, 0.5, 'triangle', 0.1, i * 0.05, -600)); this.noise(0.5, 4500, 0.18); break;
      case 'grow': [330, 415, 523, 660].forEach((f, i) => this.beep(f, 0.4, 'sine', 0.14, i * 0.1)); break;
      case 'blackhole': this.beep(260, 1.6, 'sawtooth', 0.2, 0, -230); this.beep(60, 1.8, 'sine', 0.35); this.noise(1.4, 300, 0.2); break;
      case 'hit': this.noise(0.1, 900, 0.3); this.beep(160, 0.12, 'square', 0.15, 0, -80); break;
      case 'step': this.noise(0.07, 380 + Math.random() * 200, 0.07); break;
      case 'fall': this.noise(0.25, 180, 0.35); this.beep(80, 0.25, 'sine', 0.3, 0, -40); break;
      case 'roar': this.beep(110, 1.1, 'sawtooth', 0.28, 0, -50); this.beep(165, 1.0, 'square', 0.1, 0.05, -70); this.noise(1.0, 500, 0.25); break;
      case 'crumble': this.noise(0.8, 260, 0.4); this.noise(0.5, 900, 0.2); this.beep(60, 0.7, 'sine', 0.3, 0, -20); break;
    }
  }
  /* altitude 0..1 and indoors flag shape the ambient wind */
  ambient(alt, speed) { if (!this.windG || !isFinite(alt + speed)) return; const t = this.ctx.currentTime; this.windG.gain.setTargetAtTime((0.03 + alt * 0.22) * this.s.sfx, t, 0.5); this.windF.frequency.setTargetAtTime(300 + alt * 900 + speed * 20, t, 0.5); }
}
