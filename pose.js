// Live pose tracking in the browser with MediaPipe Pose Landmarker (lite), run on-device.
// Nothing leaves the phone.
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

// MediaPipe landmark indices
const L = { sh: 11, el: 13, wr: 15, hip: 23, kn: 25, an: 27 }; // left side; right side = +1
const BONES = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,31],[28,32],[0,11],[0,12]];

function angle(a, b, c) {
  const v1 = [a.x - b.x, a.y - b.y], v2 = [c.x - b.x, c.y - b.y];
  const cos = (v1[0]*v2[0] + v1[1]*v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1);
  return Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
}
const vis = (p) => (p?.visibility ?? 0);

function pickSide(lm) {
  const score = (o) => [L.sh, L.el, L.hip, L.kn, L.an].reduce((t, i) => t + vis(lm[i + o]), 0);
  return score(0) >= score(1) ? 0 : 1;
}

function jointAngle(lm, joint, o) {
  const p = (i) => lm[i + o];
  if (joint === 'knee') return angle(p(L.hip), p(L.kn), p(L.an));
  if (joint === 'hip') return angle(p(L.sh), p(L.hip), p(L.kn));
  return angle(p(L.sh), p(L.el), p(L.wr));
}
function jointVisible(lm, joint, o) {
  const ids = joint === 'knee' ? [L.hip, L.kn, L.an] : joint === 'hip' ? [L.sh, L.hip, L.kn] : [L.sh, L.el, L.wr];
  return ids.every((i) => vis(lm[i + o]) > 0.5);
}
function torsoLean(lm, o) { // degrees from vertical, shoulder over hip
  const s = lm[L.sh + o], h = lm[L.hip + o];
  return Math.abs(Math.atan2(s.x - h.x, h.y - s.y) * 180 / Math.PI);
}
function wholeBody(lm) {
  const ids = [0, 11, 12, 23, 24, 27, 28];
  const inFrame = ids.every((i) => lm[i].x > 0.01 && lm[i].x < 0.99 && lm[i].y > 0.01 && lm[i].y < 0.99);
  return inFrame && ids.every((i) => vis(lm[i]) > 0.5);
}

// Rep counter: a rep is leaving the start side of [lo, hi], crossing the other threshold, and coming back.
export class RepCounter {
  constructor(track) {
    this.t = track; this.lo = Math.min(track.reach, track.back); this.hi = Math.max(track.reach, track.back);
    this.reset();
  }
  reset() { this.side = null; this.half = false; this.reps = []; this.cur = null; this.ema = null; this.frames = 0; this.seen = 0; this.full = 0; }
  update(lm, tMs) {
    this.frames++;
    if (!lm) return null;
    this.seen++;
    if (wholeBody(lm)) this.full++;
    const o = pickSide(lm), j = this.t.joint;
    if (!jointVisible(lm, j, o)) return null;
    const a = jointAngle(lm, j, o);
    this.ema = this.ema == null ? a : this.ema * 0.6 + a * 0.4;
    const x = this.ema, lean = this.t.lean ? torsoLean(lm, o) : null;
    const zone = x < this.lo ? 'lo' : x > this.hi ? 'hi' : null;
    if (!this.side) { if (zone) { this.side = zone; this.cur = this.newRep(tMs); } return { angle: x, lean }; }
    const c = this.cur;
    c.min = Math.min(c.min, x); c.max = Math.max(c.max, x);
    if (lean != null) c.lean = Math.max(c.lean, lean);
    if (!this.half && zone && zone !== this.side) { this.half = true; c.turn = tMs; }
    else if (this.half && zone === this.side) {
      c.end = tMs; this.reps.push(c); this.half = false; this.cur = this.newRep(tMs);
      return { angle: x, lean, rep: c };
    }
    return { angle: x, lean };
  }
  newRep(t) { return { start: t, turn: null, end: null, min: 999, max: 0, lean: 0 }; }
  summary() {
    const reps = this.reps.map((r, i) => {
      const dur = (r.end - r.start) / 1000, rom = r.max - r.min;
      let flag = 'good', notes = [];
      if (this.t.lean && r.lean > 60) { flag = 'fix'; notes.push(`torso leaned ${Math.round(r.lean)}°`); }
      else if (this.t.lean && r.lean > 48) { flag = 'check'; notes.push(`torso leaned ${Math.round(r.lean)}°`); }
      if (dur < 1.2) { if (flag === 'good') flag = 'check'; notes.push('quick, slow the lowering'); }
      return { n: i + 1, dur, rom, min: r.min, max: r.max, lean: r.lean, flag, notes };
    });
    const durs = reps.map((r) => r.dur), roms = reps.map((r) => r.rom);
    if (reps.length >= 3) {
      const first = avg(durs.slice(0, 2)), last = avg(durs.slice(-2));
      const romDrop = (avg(roms.slice(0, 2)) - avg(roms.slice(-2))) / (avg(roms.slice(0, 2)) || 1);
      reps.fatigue = { slow: last / first, romDrop };
    }
    return { reps, tracking: this.frames ? this.seen / this.frames : 0, fullBody: this.seen ? this.full / this.seen : 0 };
  }
}
const avg = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);

export function drawPose(ctx, lm, w, h, colour) {
  ctx.lineWidth = Math.max(3, w / 200); ctx.strokeStyle = colour; ctx.fillStyle = '#fff';
  ctx.beginPath();
  for (const [a, b] of BONES) {
    if (vis(lm[a]) < 0.4 || vis(lm[b]) < 0.4) continue;
    ctx.moveTo(lm[a].x * w, lm[a].y * h); ctx.lineTo(lm[b].x * w, lm[b].y * h);
  }
  ctx.stroke();
  for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    if (vis(lm[i]) < 0.4) continue;
    ctx.beginPath(); ctx.arc(lm[i].x * w, lm[i].y * h, ctx.lineWidth * 1.3, 0, 7); ctx.fill();
  }
}
export { wholeBody };
