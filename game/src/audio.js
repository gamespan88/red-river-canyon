// audio.js — a tiny WebAudio synth: engine hum, ring chime, touchdown thud,
// crash noise. Everything is guarded: no AudioContext, no sound, no crash.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engOsc = null;
  let engOsc2 = null;
  let engGain = null;
  let engFilter = null;

  function unlock() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.16;
      master.connect(ctx.destination);

      engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 420;
      engGain = ctx.createGain();
      engGain.gain.value = 0.0;
      engOsc = ctx.createOscillator();
      engOsc.type = 'sawtooth';
      engOsc.frequency.value = 52;
      engOsc2 = ctx.createOscillator();
      engOsc2.type = 'square';
      engOsc2.frequency.value = 26.5;
      engOsc.connect(engFilter);
      engOsc2.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(master);
      engOsc.start();
      engOsc2.start();
    } catch (err) {
      ctx = null;
    }
  }

  function setEngine(throttle, running) {
    if (!ctx || !engOsc) return;
    const t = ctx.currentTime;
    const f = 46 + throttle * 105;
    engOsc.frequency.setTargetAtTime(f, t, 0.08);
    engOsc2.frequency.setTargetAtTime(f * 0.5 + 1.5, t, 0.08);
    engFilter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
    engGain.gain.setTargetAtTime(running ? 0.05 + throttle * 0.13 : 0.0, t, 0.12);
  }

  function blip(freq, at, dur, gain, type = 'sine') {
    if (!ctx) return;
    const t0 = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, freq, gain) {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const len = Math.max(1, (dur * ctx.sampleRate) | 0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0);
  }

  return {
    unlock,
    setEngine,
    chime() { blip(880, 0, 0.22, 0.20); blip(1318, 0.07, 0.3, 0.18); },
    missed() { blip(196, 0, 0.25, 0.16, 'triangle'); },
    thud() { noiseBurst(0.16, 300, 0.5); blip(64, 0, 0.18, 0.3, 'sine'); },
    crash() { noiseBurst(0.7, 900, 0.6); blip(48, 0, 0.6, 0.4, 'sine'); },
    click() { blip(660, 0, 0.06, 0.08, 'square'); },
  };
}
