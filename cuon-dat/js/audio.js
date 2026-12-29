// ===== Âm thanh tổng hợp bằng WebAudio (không dùng file) =====
let ctx = null, master = null, noiseBuf = null, muted = false;
let volume = 0.8;
let wind = null, windGain = null, cricketGain = null, cricketOsc = null, cricketAm = null, nextChirp = 0, vacNode = null;

export function audioInit() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : volume; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // gió nền: tiếng ồn nâu (trầm) + gợn chậm, không lặp ngắn
  const wl = ctx.sampleRate * 8;
  const windBuf = ctx.createBuffer(1, wl, ctx.sampleRate); const wd = windBuf.getChannelData(0);
  let last = 0; for (let i = 0; i < wl; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; wd[i] = last * 3.5; }
  wind = ctx.createBufferSource(); wind.buffer = windBuf; wind.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
  windGain = ctx.createGain(); windGain.gain.value = 0.06;
  const wl2 = ctx.createOscillator(); wl2.frequency.value = 0.11;
  const wl2g = ctx.createGain(); wl2g.gain.value = 0.025; wl2.connect(wl2g).connect(windGain.gain); wl2.start();
  wind.connect(lp).connect(windGain).connect(master); wind.start();
  // dế đêm: một dao động im lặng, mỗi lần kêu mở cổng theo vài nhịp ngắn
  cricketOsc = ctx.createOscillator(); cricketOsc.frequency.value = 3600;
  cricketAm = ctx.createGain(); cricketAm.gain.value = 0;
  cricketGain = ctx.createGain(); cricketGain.gain.value = 0;
  cricketOsc.connect(cricketAm).connect(cricketGain).connect(master); cricketOsc.start();
}
function chirp() {
  const t = ctx.currentTime + 0.02, f = 3300 + Math.random() * 600, n = 3 + (Math.random() * 3 | 0);
  cricketOsc.frequency.setValueAtTime(f, t);
  for (let i = 0; i < n; i++) {
    const t0 = t + i * 0.085, g = cricketAm.gain;
    g.setValueAtTime(0, t0); g.linearRampToValueAtTime(1, t0 + 0.012); g.linearRampToValueAtTime(0, t0 + 0.05);
  }
  nextChirp = t + n * 0.085 + 0.7 + Math.random() * 2.2;
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : volume; }
export function setVolume(v) { volume = Math.max(0, Math.min(1, v)); if (master) master.gain.value = muted ? 0 : volume; }
export function isMuted() { return muted; }
export function setNight(n) {
  if (!cricketGain) return;
  cricketGain.gain.value = 0.02 * n;
  if (n > 0.08 && ctx.currentTime >= nextChirp) chirp();
}

function noise(dur, f0, f1, gain, q = 1.2, type = 'bandpass', delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function tone(freq, dur, type = 'sine', gain = 0.2, delay = 0, f2 = null) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  peel(size = 1, combo = 0) {
    const k = Math.pow(2, Math.min(combo, 14) / 14);          // combo càng cao, âm càng cao (tối đa 1 quãng tám)
    noise(0.22 + size * 0.03, 700 * k, 3800 * k, 0.35, 1.4); noise(0.12, 200, 90, 0.4, 0.8, 'lowpass');
    tone(260 * k, 0.09, 'triangle', 0.07, 0.01, 520 * k); noise(0.05, 5200, 7000, 0.07, 1.5, 'highpass', 0.02);
  },
  scratch(p = 0) { noise(0.05, 1800 + p * 2600, 2600 + p * 3000, 0.11, 1.8); },
  coin(i = 0) { const f = 1318 * Math.pow(1.0595, [0, 2, 4, 7, 9][i % 5] + (i / 5 | 0) * 12 % 24); tone(f, 0.16, 'triangle', 0.1); tone(f * 2, 0.1, 'sine', 0.04, 0.01); },
  cash() { [880, 1175, 1568, 2093].forEach((f, i) => tone(f, 0.28, 'triangle', 0.16, i * 0.07)); noise(0.15, 5000, 6500, 0.08, 2, 'highpass', 0.05); noise(0.3, 300, 90, 0.25, 0.8, 'lowpass'); },
  buy() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.2, 'square', 0.06, i * 0.055)); tone(1568, 0.5, 'triangle', 0.09, 0.28); noise(0.2, 3000, 8000, 0.06, 1.5, 'highpass', 0.2); },
  land() { noise(0.16, 500, 110, 0.35, 0.8, 'lowpass'); tone(90, 0.16, 'sine', 0.3, 0, 45); },
  chime(l = 1) { const base = 660 * Math.pow(1.0595, Math.min(l, 6) * 2); [0, 4, 7, 12].forEach((st, i) => tone(base * Math.pow(1.0595, st), 0.35, 'triangle', 0.1, i * 0.06)); },
  ui() { tone(740, 0.05, 'square', 0.04, 0, 600); },
  deny() { tone(160, 0.2, 'sawtooth', 0.12, 0, 100); },
  tape() { noise(0.55, 400, 2600, 0.3, 1.0); tone(200, 0.3, 'sawtooth', 0.05, 0, 600); },
  place() { noise(0.12, 300, 100, 0.5, 0.8, 'lowpass'); tone(110, 0.2, 'sine', 0.3, 0, 60); },
  pick() { tone(400, 0.12, 'triangle', 0.15, 0, 800); },
  step() { noise(0.09, 1800 + Math.random() * 800, 900, 0.05, 0.6); },
  jump() { noise(0.12, 500, 900, 0.08, 0.7); },
  win() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.45, 'triangle', 0.15, i * 0.12)); },
  vacStart() {
    if (!ctx) return;
    const t = ctx.currentTime; const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(1800, t + 0.9);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.2); g.gain.setValueAtTime(0.35, t + 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + 1.6);
    tone(90, 1.4, 'sawtooth', 0.08, 0, 260);
  },
};
