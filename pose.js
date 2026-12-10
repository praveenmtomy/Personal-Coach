// Live pose tracking and form analysis in the browser with MediaPipe Pose Landmarker (lite).
// Runs on the phone; nothing is uploaded.
let landmarkerPromise = null;

export function loadPose(onProgress) {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      onProgress?.('Loading pose tracker…');
      const base = new URL('./vendor/mediapipe/', import.meta.url).href;
      const { FilesetResolver, PoseLandmarker } = await import('./vendor/mediapipe/vision_bundle.mjs');
      const fileset = await FilesetResolver.forVisionTasks(base + 'wasm');
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: base + 'pose_landmarker_lite.task', delegate },
        runningMode: 'VIDEO', numPoses: 1,
        minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
      });
      try { return await PoseLandmarker.createFromOptions(fileset, opts('GPU')); }
      catch (e) { console.warn('GPU delegate failed, using CPU', e); return PoseLandmarker.createFromOptions(fileset, opts('CPU')); }
    })();
    landmarkerPromise.catch(() => { landmarkerPromise = null; });
  }
  return landmarkerPromise;
}

/* ---------- geometry ---------- */
// MediaPipe indices, left side; right side = +1
const I = { sh: 11, el: 13, wr: 15, hip: 23, kn: 25, an: 27 };
const KEEP = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]; // points kept for replay
const vis = (p) => (p?.visibility ?? 0);
function ang(a, b, c) {
  const v1 = [a.x - b.x, a.y - b.y], v2 = [c.x - b.x, c.y - b.y];
  const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1);
  return Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
}
function pickSide(lm) {
  const score = (o) => [I.sh, I.el, I.wr, I.hip, I.kn, I.an].reduce((t, i) => t + vis(lm[i + o]), 0);
  return score(0) >= score(1) ? 0 : 1;
}
export function wholeBody(lm) {
  const ids = [0, 11, 12, 23, 24, 27, 28];
  return ids.every((i) => lm[i].x > 0.01 && lm[i].x < 0.99 && lm[i].y > 0.01 && lm[i].y < 0.99 && vis(lm[i]) > 0.5);
}
const avg = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

export const JOINTS = [
  { k: 'elbow', n: 1, label: 'Elbow' },
  { k: 'torso', n: 2, label: 'Torso lean' },
  { k: 'hip', n: 3, label: 'Hip (low back)' },
  { k: 'knee', n: 4, label: 'Knee' },
];
export const COL = { good: '#13b89b', check: '#f2a31b', fix: '#e0115f', none: '#ffffffb0' };
const DEPTH_LABEL = { squat: 'Depth, knee', hinge: 'Hinge, hip', bridge: 'Top, hip', press: 'Bottom, elbow', pull: 'Squeeze', carry: '', core: '' };

/* ---------- analyser ---------- */
// One per set. frame() takes each pose and returns what to show live; summary() grades the set.
export class Analyzer {
  constructor(track = { pattern: 'core' }) {
    this.t = track; this.counts = !!track.joint;
    if (this.counts) { this.lo = Math.min(track.reach, track.back); this.hi = Math.max(track.reach, track.back); }
    this.reset();
  }
  reset() {
    Object.assign(this, { side: null, half: false, reps: [], cur: null, ema: null, frames: 0, seen: 0, full: 0,
      scale: null, y0: null, prev: null, v: 0, hist: [], log: [], leanBase: [], warnRun: 0, warn: null, warns: {}, t0: null });
  }
  frame(lm, world, tMs, vw = 1, vh = 1) {
    this.frames++; this.t0 ??= tMs;
    if (!lm) { this.log.push({ t: Math.round(tMs - this.t0) }); return { ok: false }; }
    this.seen++;
    const full = wholeBody(lm); if (full) this.full++;
    const o = pickSide(lm), P = (i) => lm[i + o], ok3 = (...ids) => ids.every((i) => vis(lm[i + o]) > 0.5);
    const A = {
      elbow: ok3(I.sh, I.el, I.wr) ? ang(P(I.sh), P(I.el), P(I.wr)) : null,
      knee: ok3(I.hip, I.kn, I.an) ? ang(P(I.hip), P(I.kn), P(I.an)) : null,
      hip: ok3(I.sh, I.hip, I.kn) ? ang(P(I.sh), P(I.hip), P(I.kn)) : null,
      torso: ok3(I.sh, I.hip) ? Math.abs(Math.atan2((P(I.sh).x - P(I.hip).x) * vw, (P(I.hip).y - P(I.sh).y) * vh) * 180 / Math.PI) : null,
    };
    // metres per pixel from the world landmarks (shoulder to ankle), smoothed
    const px = (p) => [p.x * vw, p.y * vh];
    if (world && ok3(I.sh, I.an)) {
      const w1 = world[I.sh + o], w2 = world[I.an + o];
      const dm = Math.hypot(w1.x - w2.x, w1.y - w2.y, w1.z - w2.z), dp = Math.hypot(...px(P(I.sh)).map((v, k) => v - px(P(I.an))[k]));
      if (dp > 20 && dm > 0.5) this.scale = this.scale ? this.scale * 0.9 + (dm / dp) * 0.1 : dm / dp;
    }
    const pt = { hip: I.hip, wrist: I.wr, ankle: I.an }[this.t.point] ?? I.hip;
    const pp = vis(P(pt)) > 0.4 ? px(P(pt)) : null;
    let speed = null, h = null;
    if (pp && this.scale) {
      this.y0 ??= pp[1];
      h = (this.y0 - pp[1]) * this.scale * 100;
      if (this.prev) {
        const dt = (tMs - this.prev.t) / 1000;
        if (dt > 0 && dt < 0.5) this.v = this.v * 0.5 + (Math.hypot(pp[0] - this.prev.p[0], pp[1] - this.prev.p[1]) * this.scale / dt) * 0.5;
      }
      this.prev = { t: tMs, p: pp }; speed = this.v;
    }
    // live status per joint
    const S = this.status(A);
    // rep counting on the key joint
    let x = null, dir = null, rep = null;
    const key = this.t.joint && A[this.t.joint];
    if (key != null) {
      const last = this.ema; this.ema = this.ema == null ? key : this.ema * 0.6 + key * 0.4; x = this.ema;
      if (last != null) {
        const dps = (x - last) / Math.max(0.001, (tMs - (this.lastT ?? tMs)) / 1000);
        dir = Math.abs(dps) < 15 ? 'hold' : (dps > 0) === (this.t.work === 'hi') ? 'up' : 'down';
      }
      rep = this.count(x, tMs, dir, speed, A, S);
    }
    this.lastT = tMs;
    // back warning: sustained 'fix' on torso, or 'check' on hip in squat/hinge
    const bad = S.torso === 'fix' || ((this.t.pattern === 'squat' || this.t.pattern === 'hinge') && S.hip !== 'good');
    this.warnRun = bad ? this.warnRun + 1 : Math.max(0, this.warnRun - 1);
    this.warn = this.warnRun >= 5 ? this.warnText(S) : null;
    if (this.warn) this.warns[this.warn] = (this.warns[this.warn] || 0) + 1;
    this.hist.push({ t: tMs, h, v: speed }); while (this.hist.length && tMs - this.hist[0].t > 8000) this.hist.shift();
    this.log.push({ t: Math.round(tMs - this.t0), p: KEEP.flatMap((i) => [+lm[i].x.toFixed(4), +lm[i].y.toFixed(4), +vis(lm[i]).toFixed(2)]), s: JOINTS.map((j) => S[j.k][0]), o });
    return { ok: true, full, A, S, speed, h, dir, rep, warn: this.warn, angle: x, side: o };
  }
  status(A) {
    const p = this.t.pattern, S = { elbow: 'good', torso: 'good', hip: 'good', knee: 'good' };
    const g = (v, a, b) => (v == null ? 'none' : v <= a ? 'good' : v <= b ? 'check' : 'fix');
    for (const k in A) if (A[k] == null) S[k] = 'none';
    if (A.torso != null) {
      if (p === 'squat' && this.t.point !== 'ankle') S.torso = g(A.torso, 45, 55);
      else if (p === 'hinge') S.torso = g(A.torso, 75, 85);
      else if (p === 'press' || p === 'pull') {
        if (this.leanBase.length < 15) this.leanBase.push(A.torso);
        S.torso = g(Math.abs(A.torso - median(this.leanBase)), 8, 15);
      } else if (p === 'carry') S.torso = g(A.torso, 5, 10);
    }
    if (A.hip != null) {
      if (p === 'squat' && this.t.point !== 'ankle') S.hip = A.hip < 50 ? 'check' : 'good';
      if (p === 'squat' && this.t.point === 'ankle') S.hip = A.hip < 60 ? 'check' : 'good';
      if (p === 'hinge') S.hip = A.hip < 60 ? 'check' : 'good';
    }
    if (A.knee != null) {
      if (p === 'squat') S.knee = A.knee < 70 ? 'check' : 'good';
      if (p === 'hinge') S.knee = A.knee < 120 ? 'check' : 'good';
    }
    return S;
  }
  warnText(S) {
    const p = this.t.pattern;
    if (p === 'press' || p === 'pull') return 'Back: stop rocking. Brace and keep your torso still';
    if (p === 'carry') return 'Back: you\'re leaning. Stand tall, or go lighter';
    if (S.hip !== 'good' && this.t.point === 'ankle') return 'Back: too deep. Stop before your low back lifts off the pad';
    if (S.hip !== 'good') return 'Back: too deep. Stay in your pain-free range';
    if (p === 'hinge') return 'Back: hinge less far. Keep it pain-free';
    return 'Back: chest up, less forward lean';
  }
  count(x, t, dir, speed, A, S) {
    const zone = x < this.lo ? 'lo' : x > this.hi ? 'hi' : null;
    if (!this.side) { if (zone) { this.side = zone; this.cur = this.newRep(t); } return null; }
    const c = this.cur, dt = (t - c.lastT) / 1000; c.lastT = t;
    c.min = Math.min(c.min, x); c.max = Math.max(c.max, x);
    if (dir === 'up') { c.up += dt; if (speed != null) { c.vUp.push(speed); c.peak = Math.max(c.peak, speed); } }
    else if (dir === 'down') c.down += dt;
    else if (dir === 'hold') { if ((this.t.work === 'hi' ? x > this.hi : x < this.lo)) c.holdTop += dt; }
    if (A.torso != null) { c.lean = Math.max(c.lean, A.torso); c.leanMin = Math.min(c.leanMin, A.torso); }
    for (const k of ['torso', 'hip', 'knee']) { if (S[k] === 'fix') c.fix[k]++; if (S[k] === 'check') c.chk[k]++; }
    if (!this.half && zone && zone !== this.side) this.half = true;
    else if (this.half && zone === this.side) {
      c.end = t; this.half = false; const r = this.grade(c, this.reps.length); this.reps.push(r); this.cur = this.newRep(t); return r;
    }
    return null;
  }
  newRep(t) { return { start: t, lastT: t, min: 999, max: 0, up: 0, down: 0, holdTop: 0, vUp: [], peak: 0, lean: 0, leanMin: 999, fix: { torso: 0, hip: 0, knee: 0 }, chk: { torso: 0, hip: 0, knee: 0 } }; }
  grade(c, i) {
    const p = this.t.pattern, rom = c.max - c.min, ideal = (this.hi - this.lo) + 20;
    const back = [], notes = [];
    let sBack = 35;
    if (c.fix.torso >= 4) { sBack = 10; back.push(p === 'press' || p === 'pull' ? 'torso rocked' : `torso leaned ${Math.round(c.lean)}°`); }
    else if (c.chk.torso >= 4) { sBack = 25; notes.push(p === 'press' || p === 'pull' ? 'some torso sway' : `torso leaned ${Math.round(c.lean)}°`); }
    if (c.chk.hip >= 4) { sBack -= 10; back.push('went past your safe depth'); }
    if (c.chk.knee >= 4) { sBack -= 5; notes.push(p === 'hinge' ? 'knees bent too much, push hips back' : 'very deep knee bend'); }
    const sRange = clamp(rom / ideal, 0, 1) * 25;
    if (rom / ideal < 0.8) notes.push('short range');
    const sLower = clamp((c.down - 0.6) / 1.4, 0, 1) * 20;
    if (c.down < 1.2) notes.push('lower slower (2 s)');
    const sLift = c.up >= 0.5 && c.up <= 3 ? 10 : 5;
    const first = this.reps[0];
    const sCons = !first || Math.abs(rom - first.rom) / (first.rom || 1) < 0.15 ? 10 : 5;
    const score = Math.round(clamp(sBack, 0, 35) + sRange + sLower + sLift + sCons);
    const flag = back.length ? 'fix' : score >= 80 ? 'good' : score >= 60 ? 'check' : 'fix';
    const depth = p === 'bridge' ? c.max : c.min;
    return { n: i + 1, dur: (c.end - c.start) / 1000, rom, min: c.min, max: c.max, depth, depthLabel: DEPTH_LABEL[p] || 'Range',
      up: c.up, down: c.down, hold: c.holdTop, peak: c.peak, avgUp: avg(c.vUp), lean: c.lean, score, flag, back, notes };
  }
  summary() {
    const reps = this.reps;
    const out = { v: 2, pattern: this.t.pattern, reps, tracking: this.frames ? this.seen / this.frames : 0, fullBody: this.seen ? this.full / this.seen : 0,
      warns: Object.entries(this.warns).sort((a, b) => b[1] - a[1]).map(([w]) => w), log: this.log };
    if (reps.length) out.score = Math.round(avg(reps.map((r) => r.score)));
    if (reps.length >= 3) {
      const p1 = avg(reps.slice(0, 2).map((r) => r.peak)), p2 = avg(reps.slice(-2).map((r) => r.peak));
      out.velLoss = p1 ? (p1 - p2) / p1 : 0;
      out.slow = avg(reps.slice(-2).map((r) => r.dur)) / (avg(reps.slice(0, 2).map((r) => r.dur)) || 1);
    }
    return out;
  }
}

/* ---------- drawing ---------- */
const NEUTRAL = [[11, 12], [23, 24], [0, 11], [0, 12]];
// lm: array indexed like MediaPipe (or a replay frame expanded), S: status per joint, o: side
export function drawPose(ctx, lm, w, h, S, o = 0) {
  const lw = Math.max(3, w / 160);
  const X = (i) => lm[i].x * w, Y = (i) => lm[i].y * h, ok = (i) => lm[i] && vis(lm[i]) > 0.4;
  const seg = (a, b, col, width = lw, alpha = 1) => {
    if (!ok(a) || !ok(b)) return;
    ctx.globalAlpha = alpha; ctx.strokeStyle = col; ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(X(a), Y(a)); ctx.lineTo(X(b), Y(b)); ctx.stroke();
  };
  ctx.lineCap = 'round';
  const far = 1 - o;
  // far side, faint
  for (const [a, b] of [[11, 13], [13, 15], [11, 23], [23, 25], [25, 27]]) seg(a + far, b + far, '#ffffff', lw * 0.7, 0.35);
  for (const [a, b] of NEUTRAL) seg(a, b, '#ffffff', lw * 0.7, 0.5);
  const c = (k) => COL[S?.[k] ?? 'none'] || COL.none;
  seg(I.sh + o, I.el + o, c('elbow')); seg(I.el + o, I.wr + o, c('elbow'));
  seg(I.sh + o, I.hip + o, c('torso'));
  seg(I.hip + o, I.kn + o, c('hip'));
  seg(I.kn + o, I.an + o, c('knee'));
  ctx.globalAlpha = 1;
  // plumb line from the ankle
  if (ok(I.an + o)) {
    ctx.setLineDash([2, 6]); ctx.strokeStyle = '#ffffffaa'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(X(I.an + o), Y(I.an + o)); ctx.lineTo(X(I.an + o), Math.max(0, Y(0) - 40)); ctx.stroke(); ctx.setLineDash([]);
  }
  // joints
  ctx.fillStyle = '#fff';
  for (const i of [I.sh, I.el, I.wr, I.hip, I.kn, I.an]) if (ok(i + o)) { ctx.beginPath(); ctx.arc(X(i + o), Y(i + o), lw * 1.1, 0, 7); ctx.fill(); }
  // numbered markers
  const mid = (a, b) => [(X(a) + X(b)) / 2, (Y(a) + Y(b)) / 2];
  const marks = [
    ['elbow', 1, ok(I.el + o) && [X(I.el + o), Y(I.el + o)]],
    ['torso', 2, ok(I.sh + o) && ok(I.hip + o) && mid(I.sh + o, I.hip + o)],
    ['hip', 3, ok(I.hip + o) && [X(I.hip + o), Y(I.hip + o)]],
    ['knee', 4, ok(I.kn + o) && [X(I.kn + o), Y(I.kn + o)]],
  ];
  const r = Math.max(11, w / 34);
  ctx.font = `700 ${Math.round(r * 1.2)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [k, n, at] of marks) {
    if (!at) continue;
    const mx = at[0] + r * 2.6, my = at[1];
    ctx.strokeStyle = '#ffffffaa'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(at[0], at[1]); ctx.lineTo(mx - r, my); ctx.stroke();
    ctx.fillStyle = c(k); ctx.beginPath(); ctx.arc(mx, my, r, 0, 7); ctx.fill();
    ctx.strokeStyle = '#000a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = S?.[k] === 'check' ? '#2b1a00' : '#fff'; ctx.fillText(n, mx, my + 1);
  }
}
// Expand a replay log frame back to landmark-like objects
export function expandFrame(f) {
  if (!f?.p) return null;
  const lm = [];
  KEEP.forEach((idx, k) => { lm[idx] = { x: f.p[k * 3], y: f.p[k * 3 + 1], visibility: f.p[k * 3 + 2] }; });
  const S = {}; JOINTS.forEach((j, k) => { S[j.k] = { g: 'good', c: 'check', f: 'fix', n: 'none' }[f.s[k]]; });
  return { lm, S, o: f.o };
}
