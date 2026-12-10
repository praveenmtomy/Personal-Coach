// Training program data. Generic: no personal details live here.
// track: how the live camera counts reps.
//   joint: 'knee' | 'hip' | 'elbow'; reach: angle to get past for a rep, back: angle to return past to finish it;
//   mode 'flex' = rep is a bend then straighten (squat, press); 'extend' = straighten then bend back (bridge).
//   lean: also watch torso lean from vertical (squat/hinge patterns).
//   pattern: squat | hinge | bridge | press | pull | carry | core (sets the form checks and the ideal).
//   work: which end of the angle range is the lifting end ('hi' = straightening lifts, 'lo' = bending lifts).
//   point: the body point whose height and speed are charted (hip, wrist or ankle).
//   A track without joint shows live angles and form checks but doesn't count reps.
//   view: best camera angle for that exercise.
export const EXERCISES = {
  'goblet-box-squat': { name: 'Goblet box squat', view: 'Side-on, 45° from the front',
    cues: ['Hold the weight at your chest, elbows down', 'Sit back to the box, chest up', 'Knees follow your toes; stand by driving through the whole foot'],
    track: { joint: 'knee', mode: 'flex', reach: 115, back: 155, lean: true, pattern: 'squat', work: 'hi', point: 'hip' } },
  'chest-press': { name: 'Cable or machine chest press', view: 'Side-on',
    cues: ['Shoulder blades back and down', 'Press out smoothly, don\'t lock elbows hard', 'Two seconds on the way back'],
    track: { joint: 'elbow', mode: 'flex', reach: 100, back: 150, pattern: 'press', work: 'hi', point: 'wrist' } },
  'chest-supported-row': { name: 'Chest-supported row', view: 'Side-on',
    cues: ['Chest stays on the pad', 'Pull elbows toward your hips', 'Pause, then lower with control'],
    track: { joint: 'elbow', mode: 'flex', reach: 105, back: 150, pattern: 'pull', work: 'lo', point: 'wrist' } },
  'glute-bridge': { name: 'Glute bridge', view: 'Side-on, camera low',
    cues: ['Feet flat, hip-width', 'Squeeze glutes to lift; ribs stay down', 'Stop at a straight line, don\'t arch'],
    track: { joint: 'hip', mode: 'extend', reach: 165, back: 140, pattern: 'bridge', work: 'hi', point: 'hip' } },
  'farmer-carry': { name: 'Farmer carry', view: 'Front or side',
    cues: ['Stand tall, shoulders down', 'Short, quick steps', 'Grip hard, no leaning'], track: { pattern: 'carry' } },
  'dead-bug': { name: 'Dead bug', view: 'Side-on, camera low',
    cues: ['Low back gently pressed to the floor', 'Reach opposite arm and leg slowly', 'Breathe out as you reach'], track: { pattern: 'core' } },
  'step-up': { name: 'Step-up to a low box', view: 'Side-on',
    cues: ['Whole foot on the box', 'Push through the top leg, not the back one', 'Step down slowly'],
    track: { joint: 'knee', mode: 'flex', reach: 120, back: 155, pattern: 'squat', work: 'hi', point: 'hip' } },
  'lat-pulldown': { name: 'Lat pulldown', view: 'Side-on or from behind',
    cues: ['Lean back slightly, chest up', 'Pull the bar to upper chest', 'Arms fully straight at the top'],
    track: { joint: 'elbow', mode: 'flex', reach: 100, back: 150, pattern: 'pull', work: 'lo', point: 'wrist' } },
  'db-incline-press': { name: 'Dumbbell incline press', view: 'Side-on',
    cues: ['Bench low incline', 'Lower to the sides of your chest', 'Press up and slightly in'],
    track: { joint: 'elbow', mode: 'flex', reach: 100, back: 150, pattern: 'press', work: 'hi', point: 'wrist' } },
  'hip-hinge': { name: 'Hip hinge with dowel or light KB deadlift', view: 'Side-on',
    cues: ['Dowel touches head, upper back and tailbone', 'Push hips back, soft knees', 'Pain-free range only'],
    track: { joint: 'hip', mode: 'flex', reach: 130, back: 160, lean: true, pattern: 'hinge', work: 'hi', point: 'wrist' } },
  'pallof-press': { name: 'Pallof press', view: 'Front-on',
    cues: ['Stand side-on to the cable', 'Press straight out and resist the twist', 'Hold 2 s, return slowly'],
    track: { joint: 'elbow', mode: 'flex', reach: 100, back: 150, pattern: 'press', work: 'hi', point: 'wrist' } },
  'leg-press': { name: 'Leg press', view: 'Side-on',
    cues: ['Lower back stays on the pad', 'Shallow depth if the back is touchy', 'Don\'t lock the knees'],
    track: { joint: 'knee', mode: 'flex', reach: 110, back: 150, pattern: 'squat', work: 'hi', point: 'ankle' } },
  'seated-cable-row': { name: 'Seated cable row', view: 'Side-on',
    cues: ['Sit tall, slight knee bend', 'Pull to your belly button', 'Don\'t rock with your back'],
    track: { joint: 'elbow', mode: 'flex', reach: 105, back: 150, lean: true, pattern: 'pull', work: 'lo', point: 'wrist' } },
  'half-kneeling-press': { name: 'Half-kneeling single-arm DB press', view: 'Side-on',
    cues: ['Squeeze the glute of the down knee', 'Ribs down, press straight up', 'No leaning back'],
    track: { joint: 'elbow', mode: 'extend', reach: 150, back: 100, pattern: 'press', work: 'hi', point: 'wrist' } },
  'hamstring-curl': { name: 'Hamstring curl machine', view: 'Side-on',
    cues: ['Hips stay on the pad', 'Curl fully, lower in 2 to 3 s'],
    track: { joint: 'knee', mode: 'flex', reach: 110, back: 150, pattern: 'pull', work: 'lo', point: 'ankle' } },
  'suitcase-carry': { name: 'Suitcase carry', view: 'Front-on',
    cues: ['Weight in one hand', 'Stay perfectly upright, don\'t lean to the weight', 'Swap sides each set'], track: { pattern: 'carry' } },
  'bird-dog': { name: 'Bird-dog', view: 'Side-on, camera low',
    cues: ['Hands under shoulders, knees under hips', 'Reach long, don\'t lift high', 'Hold 5 s, back stays flat'], track: { pattern: 'core' } },
  'cat-cow': { name: 'Cat-cow', view: 'Side-on', cues: ['Slow and easy', 'Move one segment at a time'], track: { pattern: 'core' } },
  'side-plank-knees': { name: 'Side plank on knees', view: 'Front-on', cues: ['Knees, hips and shoulders in a line', 'Hold 10 s'], track: { pattern: 'core' } },
  'curl-up': { name: 'Curl-up', view: 'Side-on', cues: ['One knee bent, hands under low back', 'Lift head and shoulders just off the floor', 'Hold 8 s, breathe'], track: { pattern: 'core' } },
};

// Units: reps, or metres / seconds for carries and holds.
const s = (id, sets, reps, unit = 'reps', each = false) => ({ id, sets, reps, unit, each });

export const PROGRAM = {
  name: 'Back-friendly starter',
  note: 'Weeks 1 to 2. Leave 3 to 4 reps in the tank. Rest 60 to 90 s. Week 2: add a 3rd set if your back is calm.',
  warmup: '5 min bike or rower, then the 5-minute back routine.',
  backRoutine: [s('cat-cow', 1, 8), s('bird-dog', 3, 5, 'reps', true), s('side-plank-knees', 3, 10, 's', true), s('curl-up', 3, 5)],
  days: {
    A: { title: 'Day A', items: [s('goblet-box-squat', 2, 10), s('chest-press', 2, 10), s('chest-supported-row', 2, 12), s('glute-bridge', 2, 12), s('farmer-carry', 2, 30, 'm'), s('dead-bug', 2, 6, 'reps', true)] },
    B: { title: 'Day B', items: [s('step-up', 2, 8, 'reps', true), s('lat-pulldown', 2, 10), s('db-incline-press', 2, 10), s('hip-hinge', 2, 8), s('pallof-press', 2, 10, 'reps', true)], finisher: 'Bike: 10 min easy' },
    C: { title: 'Day C', items: [s('leg-press', 2, 12), s('seated-cable-row', 2, 12), s('half-kneeling-press', 2, 8, 'reps', true), s('hamstring-curl', 2, 12), s('suitcase-carry', 2, 20, 'm', true), s('bird-dog', 2, 5, 'reps', true)] },
  },
  // getDay(): 0 Sun ... 6 Sat
  schedule: { 1: 'A', 3: 'B', 5: 'C' },
  restDay: 'Walk 30 to 40 min at a pace where you can still talk, plus the back routine.',
};
