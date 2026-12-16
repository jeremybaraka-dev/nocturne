// No music: only the click of each lamp switching on, and a soft breath of air when you step closer.
export class Sound {
  constructor() { this.ctx = null; this.on = true; }

  start() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.on ? .8 : 0;
    this.master.connect(ctx.destination);
    // a short hall reverb so clicks sound like they happen in a big room
    const len = ctx.sampleRate * 2.4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.5);
    }
    this.verb = ctx.createConvolver(); this.verb.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = .35;
    this.verb.connect(wet).connect(this.master);
  }

  setOn(v) {
    this.on = v;
    if (!this.ctx) return;
    if (v && this.ctx.state === 'suspended') this.ctx.resume();
    this.master.gain.setTargetAtTime(v ? .8 : 0, this.ctx.currentTime, .1);
  }

  clunk(delay = 0, pan = 0, gain = 1) {
    if (!this.ctx || !this.on) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (p.pan) p.pan.value = Math.max(-1, Math.min(1, pan));
    const g0 = ctx.createGain(); g0.gain.value = gain;
    g0.connect(p); p.connect(this.master); p.connect(this.verb);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(46, t + .12);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.26, t + .004); g.gain.exponentialRampToValueAtTime(.001, t + .22);
    o.connect(g).connect(g0); o.start(t); o.stop(t + .25);
    const b = ctx.createBuffer(1, ctx.sampleRate * .04, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 6);
    const s = ctx.createBufferSource(); s.buffer = b;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 1.2;
    const sg = ctx.createGain(); sg.gain.value = .2;
    s.connect(bp).connect(sg).connect(g0); s.start(t);
  }

  whoosh() {
    if (!this.ctx || !this.on) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const b = ctx.createBuffer(1, ctx.sampleRate * 1.2, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = b;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = .8;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(1200, t + .45); f.frequency.exponentialRampToValueAtTime(400, t + 1.1);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.035, t + .35); g.gain.linearRampToValueAtTime(0, t + 1.15);
    s.connect(f).connect(g).connect(this.master); s.start(t);
  }
}
