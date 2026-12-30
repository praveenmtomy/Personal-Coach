// Training program data. Generic: no personal details live here.
import { AREAS } from './bodymap.js';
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
  'brisk-walk': { name: 'Brisk walk', view: 'Side-on',
    cues: ['Stand tall, eyes ahead', 'Swing the arms, quick light steps', 'Breathing harder but you can still talk'], track: { pattern: 'carry' } },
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
  'bw-box-squat': { name: 'Box squat (bodyweight)', view: 'Side-on, 45° from the front',
    cues: ['Sit to a chair or box, stand straight back up', 'Arms forward for balance', 'Knees follow your toes'],
    track: { joint: 'knee', mode: 'flex', reach: 115, back: 155, lean: true, pattern: 'squat', work: 'hi', point: 'hip' } },
  'incline-push-up': { name: 'Incline push-up', view: 'Side-on',
    cues: ['Hands on a bench or kitchen bench', 'Body in one straight line', 'Chest to the edge, push away'],
    track: { joint: 'elbow', mode: 'flex', reach: 100, back: 150, pattern: 'press', work: 'hi', point: 'wrist' } },
  'db-row': { name: 'One-arm dumbbell row', view: 'Side-on',
    cues: ['Hand and knee on a bench, back flat', 'Pull the dumbbell to your hip', 'Lower slowly'],
    track: { joint: 'elbow', mode: 'flex', reach: 105, back: 150, lean: true, pattern: 'pull', work: 'lo', point: 'wrist' } },
  'db-floor-press': { name: 'Dumbbell floor press', view: 'Side-on',
    cues: ['Lie on the floor, knees bent', 'Lower until elbows touch the floor', 'Press up, don\'t bounce'],
    track: { joint: 'elbow', mode: 'flex', reach: 100, back: 150, pattern: 'press', work: 'hi', point: 'wrist' } },
  'db-rdl': { name: 'Dumbbell Romanian deadlift', view: 'Side-on',
    cues: ['Soft knees, push hips back', 'Dumbbells slide down the thighs', 'Stop when hamstrings are tight, back flat'],
    track: { joint: 'hip', mode: 'flex', reach: 130, back: 160, lean: true, pattern: 'hinge', work: 'hi', point: 'wrist' } },
  'reverse-lunge': { name: 'Reverse lunge', view: 'Side-on',
    cues: ['Step back, drop the back knee gently', 'Front knee over the middle of the foot', 'Push through the front heel'],
    track: { joint: 'knee', mode: 'flex', reach: 115, back: 155, pattern: 'squat', work: 'hi', point: 'hip' } },
  'inverted-row': { name: 'Table or bar row', view: 'Side-on',
    cues: ['Under a sturdy table or low bar, body straight', 'Pull chest to the edge', 'Lower with control'],
    track: { joint: 'elbow', mode: 'flex', reach: 105, back: 150, pattern: 'pull', work: 'lo', point: 'wrist' } },
  // resistance bands: a cheap home option (stand on the band, or anchor it in a door or to a post)
  'band-squat': { name: 'Band squat', view: 'Side-on, 45° from the front',
    cues: ['Stand on the band, feet shoulder-width, handles at your shoulders', 'Sit back and down, chest up', 'Drive up through the whole foot'],
    track: { joint: 'knee', mode: 'flex', reach: 115, back: 155, lean: true, pattern: 'squat', work: 'hi', point: 'hip' } },
  'band-split-squat': { name: 'Band split squat', view: 'Side-on',
    cues: ['Front foot on the band, handles at your shoulders', 'Drop the back knee gently toward the floor', 'Push up through the front heel'],
    track: { joint: 'knee', mode: 'flex', reach: 115, back: 155, pattern: 'squat', work: 'hi', point: 'hip' } },
  'band-chest-press': { name: 'Band chest press', view: 'Side-on',
    cues: ['Band anchored behind you at chest height, one foot forward', 'Press forward until the arms are long', 'Come back slowly, elbows about 45° from the body'],
    track: { joint: 'elbow', mode: 'flex', reach: 100, back: 150, pattern: 'press', work: 'hi', point: 'wrist' } },
  'band-shoulder-press': { name: 'Half-kneeling band press', view: 'Side-on',
    cues: ['Kneel on one knee, band under the front foot', 'Press straight up, ribs down, no arching', 'Lower slowly back to the shoulders'],
    track: { joint: 'elbow', mode: 'flex', reach: 100, back: 150, pattern: 'press', work: 'hi', point: 'wrist' } },
  'band-row': { name: 'Seated band row', view: 'Side-on',
    cues: ['Sit tall, legs long, band around the soles of your feet', 'Pull the elbows back past your ribs', 'Pause, then let the arms go long slowly'],
    track: { joint: 'elbow', mode: 'flex', reach: 105, back: 150, pattern: 'pull', work: 'lo', point: 'wrist' } },
  'band-bent-row': { name: 'Band bent-over row', view: 'Side-on',
    cues: ['Stand on the band, soft knees, hinge forward with a flat back', 'Pull the handles to your hips', 'Lower with control, back stays still'],
    track: { joint: 'elbow', mode: 'flex', reach: 105, back: 150, lean: true, pattern: 'pull', work: 'lo', point: 'wrist' } },
  'band-pulldown': { name: 'Kneeling band pulldown', view: 'Side-on',
    cues: ['Band anchored high in front, kneel tall', 'Pull the elbows down to your sides', 'Let the arms go back up slowly'],
    track: { joint: 'elbow', mode: 'flex', reach: 100, back: 150, pattern: 'pull', work: 'lo', point: 'wrist' } },
  'band-rdl': { name: 'Band Romanian deadlift', view: 'Side-on',
    cues: ['Stand on the band, soft knees', 'Push the hips back, hands slide down the thighs', 'Stand tall by squeezing the glutes, back flat'],
    track: { joint: 'hip', mode: 'flex', reach: 130, back: 160, lean: true, pattern: 'hinge', work: 'hi', point: 'wrist' } },
  'band-glute-bridge': { name: 'Band glute bridge', view: 'Side-on, camera low',
    cues: ['Mini band just above the knees, feet flat', 'Push the knees out gently and lift the hips', 'Stop at a straight line, don\'t arch'],
    track: { joint: 'hip', mode: 'extend', reach: 165, back: 140, pattern: 'bridge', work: 'hi', point: 'hip' } },
  'band-pallof-press': { name: 'Band Pallof press', view: 'Front or side',
    cues: ['Band anchored at chest height to your side', 'Press the hands straight out and hold 2 s', 'Don\'t let the band twist you'], track: { pattern: 'core' } },
  // arms, calves and shoulders: used when someone picks them as a focus area
  'calf-raise': { name: 'Calf raise', view: 'Side-on, camera low',
    cues: ['Fingertips on a wall for balance', 'Rise onto the balls of your feet and pause at the top', 'Lower the heels slowly. Too easy? Hold a weight'], track: { pattern: 'core' } },
  'db-curl': { name: 'Dumbbell curl', view: 'Side-on',
    cues: ['Stand tall, elbows by your sides', 'Curl the weights up without swinging', 'Lower for 2 to 3 seconds'],
    track: { joint: 'elbow', mode: 'flex', reach: 80, back: 145, pattern: 'pull', work: 'lo', point: 'wrist' } },
  'band-curl': { name: 'Band curl', view: 'Side-on',
    cues: ['Stand on the band, elbows by your sides', 'Curl the handles up without swinging', 'Lower for 2 to 3 seconds'],
    track: { joint: 'elbow', mode: 'flex', reach: 80, back: 145, pattern: 'pull', work: 'lo', point: 'wrist' } },
  'close-push-up': { name: 'Close-hands incline push-up', view: 'Side-on',
    cues: ['Hands under your shoulders on a sturdy bench', 'Elbows brush your ribs as you lower', 'Body in one straight line, push away'],
    track: { joint: 'elbow', mode: 'flex', reach: 100, back: 150, pattern: 'press', work: 'hi', point: 'wrist' } },
  'pike-push-up': { name: 'Pike push-up', view: 'Side-on',
    cues: ['Hands on the floor, hips high like an upside-down V', 'Bend the elbows and lower your head toward the floor', 'Push the floor away. Stop if you feel dizzy'], track: { pattern: 'core' } },
  'wall-slide': { name: 'Wall slide', view: 'Side-on',
    cues: ['Stand with your forearms on a wall', 'Slide the arms up as high as is comfortable', 'Ribs down, slide back slowly'], track: { pattern: 'core' } },
  // tougher versions that need no equipment (see TOUGHER)
  'push-up': { name: 'Push-up', view: 'Side-on, camera low',
    cues: ['Hands on the floor, a little wider than your shoulders', 'Body in one straight line, chest just off the floor', 'Push the floor away, hips and chest rise together'],
    track: { joint: 'elbow', mode: 'flex', reach: 100, back: 150, pattern: 'press', work: 'hi', point: 'wrist' } },
  'feet-up-push-up': { name: 'Feet-up push-up', view: 'Side-on, camera low',
    cues: ['Feet on a sturdy chair or step, hands on the floor', 'Squeeze belly and glutes so your back doesn\'t sag', 'Lower slowly, then push the floor away'],
    track: { joint: 'elbow', mode: 'flex', reach: 100, back: 150, pattern: 'press', work: 'hi', point: 'wrist' } },
  'floor-close-push-up': { name: 'Close-hands push-up', view: 'Side-on, camera low',
    cues: ['Hands on the floor under your shoulders', 'Elbows brush your ribs as you lower', 'Body in one straight line, push away'],
    track: { joint: 'elbow', mode: 'flex', reach: 100, back: 150, pattern: 'press', work: 'hi', point: 'wrist' } },
  'slow-squat': { name: 'Slow squat', view: 'Side-on, 45° from the front',
    cues: ['No chair this time, arms forward for balance', 'Take 3 seconds down, until your thighs are level', 'Hold for 1 second, then stand tall'],
    track: { joint: 'knee', mode: 'flex', reach: 110, back: 155, lean: true, pattern: 'squat', work: 'hi', point: 'hip' } },
  'bulgarian-split-squat': { name: 'Back-foot-up split squat', view: 'Side-on',
    cues: ['Top of your back foot on a chair or sofa, front foot well forward', 'Lower the back knee toward the floor, chest tall', 'Push up through the front heel. Hold a wall if you wobble'],
    track: { joint: 'knee', mode: 'flex', reach: 115, back: 155, pattern: 'squat', work: 'hi', point: 'hip' } },
  'single-leg-bridge': { name: 'Single-leg glute bridge', view: 'Side-on, camera low',
    cues: ['On your back, one foot flat, the other leg straight', 'Push through the heel, keep the hips level', 'Stop at a straight line, lower slowly'],
    track: { joint: 'hip', mode: 'extend', reach: 165, back: 140, pattern: 'bridge', work: 'hi', point: 'hip' } },
  'single-leg-hinge': { name: 'Single-leg hip hinge', view: 'Side-on',
    cues: ['Stand on one leg, knee soft', 'Tip forward as the other leg goes back, back flat', 'Squeeze the glute to stand. Touch a wall for balance'],
    track: { joint: 'hip', mode: 'flex', reach: 130, back: 160, lean: true, pattern: 'hinge', work: 'hi', point: 'wrist' } },
  'single-leg-calf-raise': { name: 'Single-leg calf raise', view: 'Side-on, camera low',
    cues: ['Stand on one foot, fingertips on a wall', 'Rise as high as you can, pause at the top', 'Lower the heel slowly'], track: { pattern: 'core' } },
  'side-plank': { name: 'Full side plank', view: 'Front-on',
    cues: ['Elbow under your shoulder, legs straight, feet stacked', 'Hips up, one straight line', 'Breathe, stop before the hips sag'], track: { pattern: 'core' } },
  'plank-shoulder-tap': { name: 'Plank with shoulder taps', view: 'Side-on',
    cues: ['Top of a push-up, feet a little wider than your hips', 'Tap one shoulder with the opposite hand, then swap', 'Keep the hips still, go slowly'], track: { pattern: 'core' } },
  'feet-up-row': { name: 'Feet-up table row', view: 'Side-on',
    cues: ['Under a heavy table or low bar that can\'t tip, heels on a chair', 'Body in one straight line, pull your chest to the edge', 'Lower slowly until the arms are long'],
    track: { joint: 'elbow', mode: 'flex', reach: 105, back: 150, pattern: 'pull', work: 'lo', point: 'wrist' } },
  'plank': { name: 'Plank', view: 'Side-on', cues: ['Elbows under shoulders', 'Squeeze glutes, ribs down', 'Breathe, hold 20 to 30 s'], track: { pattern: 'core' } },
};


/* ---------- Plan builder: runs on the phone from the setup answers ---------- */
// Units: reps, or metres / seconds for carries and holds.
const s = (id, sets, reps, unit = 'reps', each = false) => ({ id, sets, reps, unit, each });

// profile.place: 'gym', 'bodyweight' (home with nothing), or the home gear joined with '+': 'dumbbells', 'bands', 'dumbbells+bands'.
const HOME_GEAR = ['dumbbells', 'bands'];
export const gearOf = (place) => HOME_GEAR.filter((g) => String(place || '').split('+').includes(g));
// Tap a choice: gear adds up, anything else replaces it. none: what is left when the last piece of gear is taken off.
export function tapPlace(place, v, none = 'bodyweight') {
  if (!HOME_GEAR.includes(v)) return v;
  const had = gearOf(place); return HOME_GEAR.filter((g) => (g === v ? !had.includes(g) : had.includes(g))).join('+') || none;
}
// Three full-body templates per training place. Gym is the back-friendly starter.
const TEMPLATES = {
  gym: {
    A: [s('goblet-box-squat', 2, 10), s('chest-press', 2, 10), s('chest-supported-row', 2, 12), s('glute-bridge', 2, 12), s('farmer-carry', 2, 30, 'm'), s('dead-bug', 2, 6, 'reps', true)],
    B: [s('step-up', 2, 8, 'reps', true), s('lat-pulldown', 2, 10), s('db-incline-press', 2, 10), s('hip-hinge', 2, 8), s('pallof-press', 2, 10, 'reps', true)],
    C: [s('leg-press', 2, 12), s('seated-cable-row', 2, 12), s('half-kneeling-press', 2, 8, 'reps', true), s('hamstring-curl', 2, 12), s('suitcase-carry', 2, 20, 'm', true), s('bird-dog', 2, 5, 'reps', true)],
    finisher: { B: 'Bike: 10 min easy' },
  },
  dumbbells: {
    A: [s('goblet-box-squat', 2, 10), s('db-floor-press', 2, 10), s('db-row', 2, 10, 'reps', true), s('glute-bridge', 2, 12), s('farmer-carry', 2, 30, 'm'), s('dead-bug', 2, 6, 'reps', true)],
    B: [s('step-up', 2, 8, 'reps', true), s('db-row', 2, 12, 'reps', true), s('db-incline-press', 2, 10), s('db-rdl', 2, 8), s('plank', 2, 20, 's')],
    C: [s('reverse-lunge', 2, 8, 'reps', true), s('chest-supported-row', 2, 12), s('half-kneeling-press', 2, 8, 'reps', true), s('glute-bridge', 2, 15), s('suitcase-carry', 2, 20, 'm', true), s('bird-dog', 2, 5, 'reps', true)],
    finisher: { B: 'Brisk walk or bike: 10 min' },
  },
  bands: {
    A: [s('band-squat', 2, 12), s('band-chest-press', 2, 12), s('band-row', 2, 12), s('band-glute-bridge', 2, 15), s('band-pallof-press', 2, 10, 'reps', true), s('dead-bug', 2, 6, 'reps', true)],
    B: [s('step-up', 2, 8, 'reps', true), s('band-pulldown', 2, 12), s('band-shoulder-press', 2, 10), s('band-rdl', 2, 10), s('plank', 2, 20, 's')],
    C: [s('band-split-squat', 2, 8, 'reps', true), s('band-bent-row', 2, 12), s('band-chest-press', 2, 12), s('band-glute-bridge', 2, 15), s('side-plank-knees', 2, 15, 's', true), s('bird-dog', 2, 5, 'reps', true)],
    finisher: { B: 'Brisk walk: 10 min' },
  },
  'dumbbells+bands': { // each does what it's best at: dumbbells load the squats and presses, bands add the pulldown, glute and core work
    A: [s('goblet-box-squat', 2, 10), s('db-floor-press', 2, 10), s('db-row', 2, 10, 'reps', true), s('band-glute-bridge', 2, 15), s('farmer-carry', 2, 30, 'm'), s('dead-bug', 2, 6, 'reps', true)],
    B: [s('step-up', 2, 8, 'reps', true), s('band-pulldown', 2, 12), s('db-incline-press', 2, 10), s('db-rdl', 2, 8), s('band-pallof-press', 2, 10, 'reps', true)],
    C: [s('reverse-lunge', 2, 8, 'reps', true), s('band-row', 2, 12), s('half-kneeling-press', 2, 8, 'reps', true), s('band-glute-bridge', 2, 15), s('suitcase-carry', 2, 20, 'm', true), s('bird-dog', 2, 5, 'reps', true)],
    finisher: { B: 'Brisk walk or bike: 10 min' },
  },
  bodyweight: {
    A: [s('bw-box-squat', 2, 12), s('incline-push-up', 2, 10), s('inverted-row', 2, 8), s('glute-bridge', 2, 15), s('dead-bug', 2, 6, 'reps', true)],
    B: [s('step-up', 2, 10, 'reps', true), s('incline-push-up', 2, 12), s('inverted-row', 2, 10), s('hip-hinge', 2, 10), s('plank', 2, 20, 's')],
    C: [s('reverse-lunge', 2, 8, 'reps', true), s('inverted-row', 2, 8), s('incline-push-up', 2, 10), s('glute-bridge', 2, 15), s('side-plank-knees', 2, 15, 's', true), s('bird-dog', 2, 5, 'reps', true)],
    finisher: { B: 'Brisk walk: 10 min' },
  },
};
// Swaps when an area hurts. First match that isn't already in the day wins.
const SWAPS = {
  back: { 'band-rdl': ['band-glute-bridge', 'hip-hinge'], 'band-bent-row': ['band-row', 'band-pulldown'], 'band-split-squat': ['band-squat', 'step-up'], 'db-rdl': ['hip-hinge', 'glute-bridge'], 'reverse-lunge': ['step-up', 'goblet-box-squat'], plank: ['dead-bug', 'bird-dog'],
    'bulgarian-split-squat': ['step-up', 'bw-box-squat'], 'single-leg-hinge': ['hip-hinge', 'glute-bridge'], 'single-leg-bridge': ['glute-bridge'], 'feet-up-push-up': ['incline-push-up'], 'feet-up-row': ['inverted-row'], 'plank-shoulder-tap': ['dead-bug', 'bird-dog'] },
  knee: { 'band-squat': ['band-glute-bridge', 'hip-hinge'], 'band-split-squat': ['band-glute-bridge', 'band-rdl'], 'step-up': ['glute-bridge', 'hip-hinge'], 'reverse-lunge': ['glute-bridge', 'hip-hinge'], 'leg-press': ['hamstring-curl', 'glute-bridge'],
    'slow-squat': ['bw-box-squat', 'glute-bridge'], 'bulgarian-split-squat': ['glute-bridge', 'hip-hinge'], 'single-leg-hinge': ['hip-hinge', 'glute-bridge'] },
  shoulder: { 'pike-push-up': ['wall-slide'], 'band-shoulder-press': ['band-chest-press', 'incline-push-up'], 'band-pulldown': ['band-row', 'band-bent-row'], 'half-kneeling-press': ['chest-press', 'db-floor-press', 'incline-push-up'], 'db-incline-press': ['chest-press', 'db-floor-press', 'incline-push-up'], 'lat-pulldown': ['seated-cable-row', 'chest-supported-row'], plank: ['dead-bug'],
    'push-up': ['incline-push-up'], 'feet-up-push-up': ['incline-push-up'], 'floor-close-push-up': ['close-push-up'], 'side-plank': ['side-plank-knees', 'dead-bug'], 'plank-shoulder-tap': ['dead-bug'], 'feet-up-row': ['inverted-row'] },
};
const DOSE = { 'hip-hinge': [8], 'glute-bridge': [12], 'step-up': [8, 'reps', true], 'goblet-box-squat': [10], 'hamstring-curl': [12], 'chest-press': [10],
  'db-floor-press': [10], 'incline-push-up': [10], 'seated-cable-row': [12], 'chest-supported-row': [12], 'dead-bug': [6, 'reps', true], 'bird-dog': [5, 'reps', true],
  'bw-box-squat': [12], 'reverse-lunge': [8, 'reps', true], 'inverted-row': [8], 'db-row': [10, 'reps', true], plank: [30, 's'], 'side-plank-knees': [20, 's', true],
  'curl-up': [8], 'db-rdl': [10], 'lat-pulldown': [10], 'half-kneeling-press': [8, 'reps', true], 'db-incline-press': [10], 'leg-press': [12],
  'band-squat': [12], 'band-split-squat': [8, 'reps', true], 'band-chest-press': [12], 'band-shoulder-press': [10], 'band-row': [12], 'band-bent-row': [12],
  'band-pulldown': [12], 'band-rdl': [10], 'band-glute-bridge': [15], 'band-pallof-press': [10, 'reps', true],
  'calf-raise': [15], 'db-curl': [12], 'band-curl': [12], 'close-push-up': [8], 'pike-push-up': [6], 'wall-slide': [10],
  'push-up': [8], 'feet-up-push-up': [6], 'floor-close-push-up': [6], 'slow-squat': [10], 'bulgarian-split-squat': [6, 'reps', true], 'single-leg-bridge': [8, 'reps', true], 'single-leg-hinge': [6, 'reps', true],
  'single-leg-calf-raise': [10, 'reps', true], 'side-plank': [20, 's', true], 'plank-shoulder-tap': [8, 'reps', true], 'feet-up-row': [6],
  'pallof-press': [10, 'reps', true], 'farmer-carry': [30, 'm'], 'suitcase-carry': [20, 'm', true] };
// The next step up for a move without equipment. "Harder" puts these in, nothing else adds them on its own.
export const TOUGHER = { 'incline-push-up': 'push-up', 'push-up': 'feet-up-push-up', 'close-push-up': 'floor-close-push-up', 'bw-box-squat': 'slow-squat', 'slow-squat': 'bulgarian-split-squat',
  'step-up': 'bulgarian-split-squat', 'reverse-lunge': 'bulgarian-split-squat', 'glute-bridge': 'single-leg-bridge', 'hip-hinge': 'single-leg-hinge', 'calf-raise': 'single-leg-calf-raise',
  'side-plank-knees': 'side-plank', plank: 'plank-shoulder-tap', 'inverted-row': 'feet-up-row' };
export const isTough = (id) => Object.values(TOUGHER).includes(id);
const BAND_IDS = ['band-squat', 'band-split-squat', 'band-chest-press', 'band-shoulder-press', 'band-row', 'band-bent-row', 'band-pulldown', 'band-rdl', 'band-glute-bridge', 'band-pallof-press', 'band-curl'];
const NO_GEAR = ['chest-press', 'seated-cable-row', 'lat-pulldown', 'pallof-press', 'leg-press', 'hamstring-curl', 'db-floor-press', 'db-incline-press', 'db-row', 'db-rdl', 'half-kneeling-press', 'chest-supported-row', 'farmer-carry', 'suitcase-carry', 'goblet-box-squat', 'db-curl'];
const MACHINES = ['chest-press', 'seated-cable-row', 'lat-pulldown', 'pallof-press', 'leg-press', 'hamstring-curl'];
const EQUIP_OK = { gym: null, dumbbells: [...MACHINES, ...BAND_IDS], 'dumbbells+bands': MACHINES, bands: NO_GEAR, bodyweight: [...NO_GEAR, ...BAND_IDS] };
// Every 4 weeks, moves rotate to a similar variation (same muscles). Injury swaps and equipment still apply after.
const VARIANTS = {
  'goblet-box-squat': ['leg-press', 'step-up'], 'bw-box-squat': ['step-up', 'reverse-lunge'], 'step-up': ['reverse-lunge', 'goblet-box-squat'],
  'leg-press': ['goblet-box-squat', 'step-up'], 'reverse-lunge': ['step-up', 'bw-box-squat'],
  'chest-press': ['db-incline-press', 'db-floor-press'], 'db-incline-press': ['chest-press', 'db-floor-press'], 'db-floor-press': ['db-incline-press', 'incline-push-up'],
  'incline-push-up': ['db-floor-press', 'incline-push-up'], 'half-kneeling-press': ['db-incline-press', 'chest-press'],
  'chest-supported-row': ['seated-cable-row', 'db-row'], 'seated-cable-row': ['db-row', 'chest-supported-row'], 'db-row': ['chest-supported-row', 'inverted-row'],
  'lat-pulldown': ['chest-supported-row', 'seated-cable-row'], 'inverted-row': ['db-row', 'inverted-row'],
  'glute-bridge': ['hip-hinge', 'hamstring-curl'], 'hip-hinge': ['glute-bridge', 'db-rdl'], 'db-rdl': ['hip-hinge', 'glute-bridge'], 'hamstring-curl': ['glute-bridge', 'hip-hinge'],
  'farmer-carry': ['suitcase-carry', 'farmer-carry'], 'suitcase-carry': ['farmer-carry', 'suitcase-carry'],
  'band-squat': ['band-split-squat', 'step-up'], 'band-split-squat': ['band-squat', 'reverse-lunge'], 'band-chest-press': ['incline-push-up', 'band-chest-press'],
  'band-shoulder-press': ['band-chest-press', 'band-shoulder-press'], 'band-row': ['band-bent-row', 'band-pulldown'], 'band-bent-row': ['band-row', 'inverted-row'],
  'band-pulldown': ['band-row', 'band-bent-row'], 'band-rdl': ['band-glute-bridge', 'hip-hinge'], 'band-glute-bridge': ['band-rdl', 'glute-bridge'], 'band-pallof-press': ['dead-bug', 'bird-dog'],
  'dead-bug': ['bird-dog', 'plank'], 'bird-dog': ['plank', 'dead-bug'], plank: ['dead-bug', 'bird-dog'], 'pallof-press': ['dead-bug', 'bird-dog'], 'side-plank-knees': ['plank', 'side-plank-knees'],
};
// What each move works on the body map: [main areas, areas that help]
const WORK = Object.fromEntries([
  [['goblet-box-squat', 'bw-box-squat', 'step-up', 'reverse-lunge', 'leg-press', 'band-squat', 'band-split-squat', 'slow-squat', 'bulgarian-split-squat'], ['legs', 'glutes'], ['core', 'calves']],
  [['hamstring-curl'], ['legs'], ['calves']],
  [['glute-bridge', 'band-glute-bridge', 'single-leg-bridge'], ['glutes'], ['legs', 'core']],
  [['hip-hinge', 'db-rdl', 'band-rdl', 'single-leg-hinge'], ['glutes', 'legs'], ['back', 'core']],
  [['chest-press', 'db-incline-press', 'db-floor-press', 'incline-push-up', 'band-chest-press', 'push-up', 'feet-up-push-up'], ['chest'], ['arms', 'shoulders']],
  [['half-kneeling-press', 'band-shoulder-press'], ['shoulders'], ['arms', 'core']],
  [['chest-supported-row', 'seated-cable-row', 'lat-pulldown', 'db-row', 'inverted-row', 'band-row', 'band-bent-row', 'band-pulldown', 'feet-up-row'], ['back'], ['arms', 'shoulders']],
  [['pallof-press', 'band-pallof-press', 'dead-bug', 'plank', 'side-plank-knees', 'curl-up', 'side-plank'], ['core'], []],
  [['plank-shoulder-tap'], ['core'], ['shoulders', 'arms']],
  [['bird-dog'], ['core', 'back'], ['glutes', 'shoulders']],
  [['cat-cow'], ['back'], ['core']],
  [['farmer-carry', 'suitcase-carry'], ['core'], ['arms', 'shoulders', 'legs']],
  [['brisk-walk'], ['legs', 'calves'], ['glutes']],
  [['calf-raise', 'single-leg-calf-raise'], ['calves'], []],
  [['db-curl', 'band-curl'], ['arms'], []],
  [['close-push-up', 'floor-close-push-up'], ['arms'], ['chest', 'shoulders']],
  [['pike-push-up'], ['shoulders'], ['arms', 'core']],
  [['wall-slide'], ['shoulders'], ['back']],
].flatMap(([ids, main, help]) => ids.map((id) => [id, [main, help]])));
export const worked = (id) => WORK[id] || [[], []];
// All areas for a list of moves: [main, only helping], in body order
export function areasOf(ids) {
  const m = new Set(ids.flatMap((id) => worked(id)[0])), h = new Set(ids.flatMap((id) => worked(id)[1])), all = Object.keys(AREAS);
  return [all.filter((a) => m.has(a)), all.filter((a) => h.has(a) && !m.has(a))];
}
// Moves that can be added for a focus area. Equipment and injury rules pick from these.
const FOCUS_MOVES = {
  chest: ['chest-press', 'db-floor-press', 'band-chest-press', 'incline-push-up'], shoulders: ['half-kneeling-press', 'band-shoulder-press', 'pike-push-up', 'wall-slide'],
  arms: ['db-curl', 'band-curl', 'close-push-up'], back: ['seated-cable-row', 'db-row', 'band-row', 'inverted-row', 'bird-dog'], core: ['pallof-press', 'band-pallof-press', 'dead-bug', 'plank'],
  glutes: ['glute-bridge', 'band-glute-bridge', 'hip-hinge'], legs: ['goblet-box-squat', 'band-squat', 'bw-box-squat', 'step-up'], calves: ['calf-raise'],
};
const FOCUS_EASY = { chest: 'incline-push-up', shoulders: 'wall-slide', arms: 'close-push-up', back: 'bird-dog', core: 'dead-bug', glutes: 'glute-bridge', legs: 'bw-box-squat', calves: 'calf-raise' };
// Every area picked means "no preference"
const focusOf = (p) => { const f = Object.keys(AREAS).filter((a) => (p.focus || []).includes(a)); return f.length === Object.keys(AREAS).length ? [] : f; };
const areaNames = (l) => l.map((a) => AREAS[a].toLowerCase()).join(', ');
const DAY_SETS = { 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6] }; // weekday numbers, 0 = Sunday

// "Just starting": tiny wins that grow every 2 weeks. Any movement counts.
const START = [
  { walk: 10, sets: 1, days: 3, moves: { A: [['bw-box-squat', 8], ['incline-push-up', 6]], B: [['glute-bridge', 8], ['bird-dog', 4, true]], C: [['bw-box-squat', 8], ['incline-push-up', 6]] } },
  { walk: 15, sets: 2, days: 3, moves: { A: [['bw-box-squat', 8], ['incline-push-up', 6], ['glute-bridge', 10]], B: [['glute-bridge', 10], ['bird-dog', 5, true], ['bw-box-squat', 8]], C: [['incline-push-up', 8], ['bw-box-squat', 10], ['bird-dog', 5, true]] } },
  { walk: 20, sets: 2, days: 4, moves: { A: [['bw-box-squat', 10], ['incline-push-up', 8], ['glute-bridge', 12], ['bird-dog', 5, true]], B: [['step-up', 8, true], ['incline-push-up', 8], ['glute-bridge', 12], ['dead-bug', 5, true]], C: [['bw-box-squat', 12], ['incline-push-up', 10], ['bird-dog', 6, true], ['side-plank-knees', 15, true, 's']] } },
];
export const START_WEEKS = 8;
// People who signed up with a goal (profile.wants) get a first week that fits it. Losing weight keeps the moves above with longer walks.
// Moves are in order of importance: the first two or three to begin with, one more every stage.
const START_GOAL = {
  strength: { walk: [5, 8, 10], more: 1, A: [['bw-box-squat', 8], ['incline-push-up', 6], ['glute-bridge', 8], ['side-plank-knees', 15, true, 's']], B: [['step-up', 6, true], ['wall-slide', 8], ['bird-dog', 4, true], ['glute-bridge', 10]], C: [['bw-box-squat', 8], ['incline-push-up', 6], ['dead-bug', 4, true], ['calf-raise', 10]] },
  fitness: { walk: [10, 15, 20], more: 0, A: [['step-up', 6, true], ['bw-box-squat', 8], ['bird-dog', 4, true], ['calf-raise', 10]], B: [['bw-box-squat', 10], ['incline-push-up', 6], ['step-up', 6, true], ['dead-bug', 4, true]], C: [['step-up', 6, true], ['glute-bridge', 10], ['incline-push-up', 6], ['bird-dog', 4, true]] },
  move: { walk: [10, 15, 20], more: 0, A: [['cat-cow', 6], ['glute-bridge', 8], ['bw-box-squat', 8], ['wall-slide', 8]], B: [['bird-dog', 4, true], ['wall-slide', 8], ['bw-box-squat', 8], ['calf-raise', 10]], C: [['cat-cow', 6], ['bw-box-squat', 8], ['glute-bridge', 8], ['bird-dog', 4, true]] },
};
// The stage of the starter plan for this person: their goals take turns over the days
function startStage(p, i) {
  const base = START[i], kinds = p.wants ? goalKinds(p) : []; if (!kinds.length) return base;
  const plus = kinds.includes('weight') ? 5 : 0, own = kinds.filter((k) => START_GOAL[k]);
  const grow = ([id, reps, each, unit]) => [id, reps + i * (unit ? 5 : each ? 1 : 2), each, unit];
  const day = (k, n) => { const g = START_GOAL[kinds[n % kinds.length]]; return g ? g[k].slice(0, 2 + g.more + i).map(grow) : base.moves[k]; };
  return { ...base, walk: plus || !own.length ? base.walk + plus : Math.max(...own.map((k) => START_GOAL[k].walk[i])), moves: Object.fromEntries(['A', 'B', 'C'].map((k, n) => [k, day(k, n)])) };
}

// Alternatives for the Swap button: same main muscle, sorted by least equipment, never one that's risky for a sore area
const GEAR = ['Bodyweight', 'Resistance band', 'Dumbbell or kettlebell', 'Machine'];
// Tougher versions aren't offered to someone just starting or with a health condition
const mayTough = (p) => p.exp !== 'starting' && p.conditions !== true;
export function swapOptions(id, p = {}) {
  const main = META[id]?.muscles?.[0]; if (!main) return [];
  const risky = new Set((p.injuries || []).flatMap((a) => Object.keys(SWAPS[a] || {})));
  const group = main === 'Glutes' ? ['Glutes', 'Legs'] : main === 'Legs' ? ['Legs', 'Glutes'] : [main];
  return Object.keys(META).filter((x) => x !== id && x !== 'cat-cow' && x !== 'brisk-walk' && EXERCISES[x] && group.includes(META[x].muscles[0]) && !risky.has(x) && !(isTough(x) && !mayTough(p)))
    .sort((a, b) => GEAR.indexOf(META[a].equip) - GEAR.indexOf(META[b].equip));
}
function startPlan(p, week) {
  const stage = startStage(p, Math.min(2, Math.floor(week / 2)));
  const injuries = p.injuries || [];
  const n = Math.min(stage.days, Math.max(2, p.days || 3));
  const keys = ['A', 'B', 'C'].slice(0, Math.min(3, n));
  const mk = (list) => list.map(([id, reps, each, unit]) => {
    for (const area of injuries) { const alt = SWAPS[area]?.[id]; if (alt) id = alt.find((a) => (META[a]?.equip === 'Bodyweight')) || id; }
    return { id, sets: stage.sets, reps, unit: unit || 'reps', each: !!each };
  }).filter((x, i, all) => all.findIndex((y) => y.id === x.id) === i);
  const days = {};
  // focus areas: one easy extra move a day at most, taking turns
  const focus = focusOf(p), given = new Set();
  const addFocus = (items, i) => {
    const todo = focus.filter((a) => !items.some((x) => worked(x.id)[0].includes(a)));
    const id = todo.length && FOCUS_EASY[todo.find((a) => !given.has(a)) || todo[i % todo.length]];
    if (id && !items.some((x) => x.id === id)) { const [reps, unit = 'reps', each = false] = DOSE[id]; items.push({ id, sets: stage.sets, reps: Math.min(reps, 10), unit, each }); }
    items.forEach((x) => worked(x.id)[0].forEach((a) => given.add(a)));
    return items.map((x) => worked(x.id)[0].some((a) => focus.includes(a)) ? { ...x, focus: true } : x);
  };
  keys.forEach((k, i) => { days[k] = { title: 'Day ' + k, items: [{ id: 'brisk-walk', sets: 1, reps: stage.walk, unit: 'min', each: false }, ...addFocus(mk(stage.moves[k]), i)] }; });
  if (n >= 4) days.D = { title: 'Day D', items: [{ id: 'brisk-walk', sets: 2, reps: stage.walk, unit: 'min', each: false }] };
  const order = Object.keys(days), schedule = {};
  DAY_SETS[order.length].forEach((wd, i) => { schedule[wd] = order[i]; });
  const left = Math.max(0, START_WEEKS - week);
  return {
    block: 0, beginner: true, week,
    name: `Just starting · week ${week + 1}`,
    note: `Small wins build the habit. Any movement counts: a walk with a friend, gardening, a swim. Log it in History.${left ? ` Every 2 weeks it grows a little. In ${left} week${left > 1 ? 's' : ''} you'll be ready for a full plan.` : ' You\'re ready for a full plan: tap Change my plan, then How much you exercise, and pick "Coming back after a break".'}`,
    days, schedule,
    restDay: 'Rest, or a short easy walk if you feel like it. Any movement counts.',
    targets: targets(p),
  };
}

/* ---------- Goals: people can have several, all shaping one plan ---------- */
// profile.goals = [{ kind, targetWeight or targetText, date, why, startDate, startWeight, reached }], weight first.
// Profiles saved before v75 had one goal, in profile.target. profile.wants = the goals tapped at sign-up, before they have a target.
export const goalsOf = (p) => p?.goals || (p?.target?.kind ? [{ ...p.target, reached: p.goalReached || null }] : []);
export const goalKinds = (p) => { const g = goalsOf(p); return g.length ? g.map((x) => x.kind) : p?.wants ? p.wants : p?.goal ? [p.goal === 'fat' ? 'weight' : p.goal] : []; };
/* ---------- Experience: how much work a plan starts with ---------- */
// profile.exp: 'starting' (own small plan), 'new' and 'returning' (gentle), 'steady' (in between, v89), 'regular' (full).
// 45 or over, or a sore area, always starts gentle.
const isCareful = (p) => !['steady', 'regular'].includes(p.exp) || p.age >= 45 || (p.injuries || []).length > 0;
const isSteady = (p) => p.exp === 'steady' && !isCareful(p);
// Sets per move: gentle 2, in between 3 on the big moves and 2 on the small ones, full 3. The check-in's extra set makes all of them 3.
const setsOf = (p, id) => (p.extraSet ? 3 : isCareful(p) || (isSteady(p) && orderOf(id) > 1) ? 2 : 3);
// Is there still a 3rd set for the check-in to add?
export function canAddSet(p) {
  const sets = (extraSet) => Object.values(buildPlan({ ...p, extraSet, deloadUntil: null }).days).flatMap((d) => d.items).reduce((t, x) => t + x.sets, 0);
  return p.exp !== 'starting' && !p.extraSet && sets(1) > sets(0);
}
const wantsStrength = (p) => ['steady', 'regular'].includes(p?.exp) && goalKinds(p).includes('strength');
// Strength means fewer, heavier reps; in between goes half as far
const strongReps = (p, reps) => (p.exp === 'steady' ? Math.min(reps, Math.max(8, reps - 2)) : Math.max(6, reps - 4));

export function buildPlan(p, opt = {}) {
  if (p.exp === 'starting') return startPlan(p, opt.week || 0);
  const block = opt.block || 0;
  const place = TEMPLATES[p.place] ? p.place : 'gym', T = TEMPLATES[place];
  const injuries = p.injuries || [];
  const careful = isCareful(p), steady = isSteady(p);
  const strength = wantsStrength(p);
  const deload = p.deloadUntil && p.deloadUntil >= ymdLocal();
  const perDay = p.minutes <= 30 ? 4 : p.minutes <= 45 ? 5 : 6;
  const banned = EQUIP_OK[place] || [];
  const fix = (items) => {
    const out = [];
    for (let it of items) {
      let id = it.id;
      if (block) { const alts = [id, ...(VARIANTS[id] || [])]; const pick = alts[block % alts.length]; if (pick !== id) { it = { ...it, from: id }; id = pick; } }
      // the person's own swap (e.g. no machine at home) wins over the rotation
      const own = p.swaps?.[id]; if (own && EXERCISES[own]) { it = { ...it, from: it.from || id, swapped: id }; id = own; }
      for (const area of injuries) {
        const alt = SWAPS[area]?.[id];
        if (alt) id = alt.find((a) => !banned.includes(a) && !out.some((o) => o.id === a)) || id;
      }
      if (banned.includes(id) || out.some((o) => o.id === id)) { if (it.from && !banned.includes(it.from) && !out.some((o) => o.id === it.from)) { id = it.from; delete it.from; } else continue; }
      if (id !== (it.from || it.id) && DOSE[id]) { const [r, u = 'reps', e = false] = DOSE[id]; it = { ...it, reps: r, unit: u, each: e }; }
      const reps = it.unit !== 'reps' ? it.reps : strength ? strongReps(p, it.reps) : it.reps;
      if (it.from === id) { it = { ...it }; delete it.from; }
      out.push({ ...it, id, reps, sets: deload ? 2 : setsOf(p, id) });
    }
    return out.slice(0, perDay);
  };
  // Focus areas: each strength day gets a move for them, and up to 2 of those moves get one more set.
  // A move that repeats an area makes room for it, no other area loses its only move, and sore areas and equipment always win.
  const focus = focusOf(p), hits = (id) => worked(id)[0].some((a) => focus.includes(a));
  const risky = new Set(injuries.flatMap((a) => Object.keys(SWAPS[a] || {})));
  const allowed = (id) => !banned.includes(id) && !risky.has(id) && !(place === 'gym' && BAND_IDS.includes(id)) && !(id === 'pike-push-up' && (careful || p.conditions));
  const given = new Set(), lastDay = Math.min(4, Math.max(2, p.days || 3)) - 1;
  const withFocus = (items, dayNo) => {
    if (!focus.length) return items;
    const out = [...items];
    // areas not trained yet this week go first, then they take turns
    const turn = (block + dayNo) % focus.length, order = [...focus.slice(turn), ...focus.slice(0, turn)];
    for (const a of [...order.filter((x) => !given.has(x)), ...order.filter((x) => given.has(x))]) {
      if (out.some((x) => worked(x.id)[0].includes(a))) continue;
      const alts = FOCUS_MOVES[a].filter((id) => allowed(id) && !out.some((x) => x.id === id)); if (!alts.length) continue;
      let id = alts[(block + dayNo) % alts.length], swapped;
      const own = p.swaps?.[id]; if (own && EXERCISES[own] && !out.some((x) => x.id === own)) { swapped = id; id = own; }
      if (out.length >= perDay) {
        const spare = out.filter((x) => worked(x.id)[0].every((m) => out.some((y) => y !== x && worked(y.id)[0].includes(m))));
        const drop = spare.findLast((x) => !hits(x.id)) || spare.at(-1);
        // nothing to spare: on the last strength day, add a move on top if this area would otherwise be left out this week
        if (drop) out.splice(out.indexOf(drop), 1); else if (dayNo < lastDay || given.has(a) || out.length > perDay) continue;
      }
      const [reps, unit = 'reps', each = false] = DOSE[id] || [10];
      out.push({ id, sets: deload ? 2 : setsOf(p, id), reps: strength && unit === 'reps' ? strongReps(p, reps) : reps, unit, each, ...(swapped ? { swapped } : {}) });
    }
    out.forEach((x) => worked(x.id)[0].forEach((a) => given.add(a)));
    let extra = deload || out.length > perDay ? 0 : p.minutes <= 30 ? 1 : 2;
    return out.map((x) => hits(x.id) ? { ...x, focus: true, sets: extra-- > 0 ? x.sets + 1 : x.sets } : x);
  };
  const n = Math.min(5, Math.max(2, p.days || 3));
  const keys = ['A', 'B', 'C'].slice(0, Math.min(3, n));
  const days = {};
  keys.forEach((k, i) => { days[k] = { title: 'Day ' + k, items: withFocus(fix(T[k]), i), finisher: T.finisher[k] }; });
  if (n >= 4) days.D = { title: 'Day D', items: withFocus(fix([...T.A.slice(0, 3), ...T.C.slice(3)]), 3), finisher: 'Easy cardio: 15 min, can still talk' };
  if (n >= 5) days.E = { title: 'Cardio', items: fix([s('dead-bug', 2, 6, 'reps', true), s('bird-dog', 2, 5, 'reps', true)]), finisher: 'Easy cardio 30 to 40 min: bike, swim or brisk walk', cardio: true };
  // the goals shape the end of each session; with several, the one that needs the most cardio decides
  const kinds = goalKinds(p), kind = ['weight', 'fitness', 'move', 'strength'].find((k) => kinds.includes(k));
  const long = p.minutes >= 45, walkFirst = place !== 'gym';
  const GOAL_FIN = {
    weight: long ? `Fat-burn finisher, 12 min: ${walkFirst ? 'brisk walk or march' : 'bike or incline walk'}, 1 min faster, 1 min easy` : `Fat-burn finisher, 8 min: ${walkFirst ? 'brisk walk' : 'bike'}, 1 min faster, 1 min easy`,
    fitness: long ? `Conditioning, 10 min: ${walkFirst ? 'brisk walk, step-ups or march' : 'bike or rower'}, 30 s hard, 30 s easy` : `Conditioning, 6 min: ${walkFirst ? 'brisk walk or march' : 'bike or rower'}, 30 s hard, 30 s easy`,
    move: 'A 10 min easy walk',
    strength: 'Optional: 5 min easy bike or walk',
  }[kind];
  if (GOAL_FIN) for (const k of keys) days[k].finisher = p.conditions === true && kind !== 'strength' ? 'Easy cardio, 10 min, at a pace where you can still talk' : GOAL_FIN;
  const order = Object.keys(days), schedule = {};
  DAY_SETS[n].forEach((wd, i) => { schedule[wd] = order[i]; });
  const notes = [deload ? 'Lighter week: same moves, 2 sets, about 60% of your usual weights. Then back to normal.' : careful && !p.extraSet ? 'Weeks 1 to 2: 2 sets. Your check-in will add a 3rd set when you\'re ready.'
    : steady && Object.values(days).some((d) => d.items.some((x) => x.sets === 2)) ? '3 sets on the big moves, 2 on the smaller ones. Your check-in will add a 3rd set to those when you\'re ready.' : '3 sets per move.',
    strength ? 'Rest 2 min. Leave 2 to 3 reps in the tank.' : 'Rest 60 to 90 s. Leave 3 to 4 reps in the tank.'];
  if (focus.length) notes.push(`Extra work for your focus areas: ${areaNames(focus)}.`);
  if (injuries.length) notes.push(`Swapped moves to go easy on your ${injuries.join(', ')}. Up to 3/10 discomfort that settles by next morning is OK; sharper pain means stop that move.`);
  return {
    block,
    name: `${n}-day ${{ gym: 'gym', dumbbells: 'dumbbell', bands: 'resistance band', 'dumbbells+bands': 'dumbbell and band' }[place] || 'bodyweight'} plan`,
    note: notes.join(' '),
    days, schedule,
    restDay: 'Walk 30 to 40 min at a pace where you can still talk. Build toward 8,000 to 10,000 steps a day.',
    targets: targets(p),
  };
}

/* ---------- Quick workout: built on the spot from areas and a time ---------- */
// Easy moves for someone who is just starting
const EASY_IDS = ['bw-box-squat', 'incline-push-up', 'close-push-up', 'glute-bridge', 'bird-dog', 'dead-bug', 'step-up', 'side-plank-knees', 'wall-slide', 'calf-raise'];
const PLACE_GEAR = { gym: ['Machine', 'Dumbbell or kettlebell', 'Bodyweight'], dumbbells: ['Dumbbell or kettlebell', 'Bodyweight'], bands: ['Resistance band', 'Bodyweight'], 'dumbbells+bands': ['Dumbbell or kettlebell', 'Resistance band', 'Bodyweight'], bodyweight: ['Bodyweight'] };
// Best gear first. With dumbbells and bands, both count the same, so a workout mixes them.
const gearRank = (place, equip) => (place === 'dumbbells+bands' ? +(equip === 'Bodyweight') : PLACE_GEAR[place].indexOf(equip));
// Moves that feel alike: a second one is only used when there's nothing fresher
export const KIND = Object.fromEntries(Object.entries({
  squat: ['goblet-box-squat', 'bw-box-squat', 'leg-press', 'band-squat', 'slow-squat'], lunge: ['step-up', 'reverse-lunge', 'band-split-squat', 'bulgarian-split-squat'], hinge: ['hip-hinge', 'db-rdl', 'band-rdl', 'single-leg-hinge'], bridge: ['glute-bridge', 'band-glute-bridge', 'single-leg-bridge'],
  press: ['chest-press', 'db-floor-press', 'band-chest-press'], incline: ['db-incline-press', 'incline-push-up', 'close-push-up', 'push-up', 'feet-up-push-up', 'floor-close-push-up'], overhead: ['half-kneeling-press', 'band-shoulder-press', 'pike-push-up'],
  row: ['chest-supported-row', 'seated-cable-row', 'db-row', 'inverted-row', 'band-row', 'band-bent-row', 'feet-up-row'], pulldown: ['lat-pulldown', 'band-pulldown'], carry: ['farmer-carry', 'suitcase-carry'], twist: ['pallof-press', 'band-pallof-press'],
  curl: ['db-curl', 'band-curl'], calf: ['calf-raise', 'single-leg-calf-raise'], side: ['side-plank-knees', 'side-plank'], plank: ['plank', 'plank-shoulder-tap'] }).flatMap(([k, ids]) => ids.map((id) => [id, k])));
// When time is short, the big areas go first
const BIG_FIRST = ['legs', 'back', 'chest', 'glutes', 'shoulders', 'core', 'arms', 'calves'];
const SMALL = ['calf-raise', 'db-curl', 'band-curl', 'close-push-up', 'wall-slide', 'single-leg-calf-raise', 'floor-close-push-up'];
const orderOf = (id) => (worked(id)[0][0] === 'core' ? 3 : SMALL.includes(id) ? 2 : 1); // big moves first, core last
// Rest after a set, in line with the plan's own note: 2 min for strength, otherwise 60 to 90 s
export const restSecs = (id, p) => (wantsStrength(p) ? 120 : orderOf(id) === 1 ? 90 : 60);
const WARM = 5, COOL = 3; // minutes, see guide.js
export const SHORT_REST = 45; // a 10-minute workout keeps every rest short
// Minutes one move takes: the sets, the rest between them and a minute to set up (half a minute in a 10-minute workout)
export function moveMinutes(it, short = false) {
  const side = it.each ? 2 : 1, work = it.unit === 'min' ? it.reps * 60 : it.reps * side * (it.unit === 'reps' ? 4 : 1);
  return short ? (it.sets * (work + SHORT_REST) + 30) / 60 : (it.sets * (work + (orderOf(it.id) === 1 ? 75 : 45)) + 60) / 60;
}
// Is a move fine with this person's sore areas and health?
export const safeFor = (id, p) => !(p.injuries || []).some((a) => SWAPS[a]?.[id]) && !(id === 'pike-push-up' && (isCareful(p) || p.conditions)) && !(isTough(id) && !mayTough(p));
// Does a move suit this person with the equipment they have today?
export const quickFits = (id, p, place) => !!(META[id] && DOSE[id]) && PLACE_GEAR[place].includes(META[id].equip) && safeFor(id, p) && (p.exp !== 'starting' || EASY_IDS.includes(id));
// A move that does the same job for someone who can't do this one, or undefined
export function safeMove(id, p, place, taken = []) {
  const main = worked(id)[0], fits = (x) => quickFits(x, p, PLACE_GEAR[place] ? place : 'gym') && !taken.includes(x) && !isTough(x) && worked(x)[0].some((a) => main.includes(a));
  return [...(p.injuries || []).flatMap((a) => [SWAPS[a]?.[id] || []].flat()), ...swapOptions(id, p)].find(fits);
}
export const quickDose = (id) => { const [reps, unit = 'reps', each = false] = DOSE[id] || [10]; return { reps, unit, each }; };
/* areas: what to train; minutes: 10, 30, 45 or 60. 10 has short rests and only 2 to 4 moves
   opt.easy: with 10 minutes, an easy way back in after a break (one set of a few simple moves)
   opt.place: what they have today; opt.light: areas trained yesterday or planned tomorrow (fewer sets);
   opt.avoid: moves from those days, used only if nothing else fits; opt.keep: moves already started, never removed; opt.seed: a different mix */
export function buildQuick(p, areas, minutes, opt = {}) {
  const picked = Object.keys(AREAS).filter((a) => areas.includes(a)), light = opt.light || [], avoid = opt.avoid || [], seed = opt.seed || 0;
  const place = PLACE_GEAR[opt.place || p.place] ? opt.place || p.place : 'gym', starting = p.exp === 'starting';
  const careful = isCareful(p), steady = isSteady(p), deload = p.deloadUntil && p.deloadUntil >= ymdLocal();
  const strength = wantsStrength(p);
  const short = minutes <= 10, easy = short && !!opt.easy, warm = short ? 2 : WARM, cool = short ? 1.5 : COOL;
  const ok = (id) => quickFits(id, p, place) && (!easy || (EASY_IDS.includes(id) && id !== 'step-up')); // no step needed
  const baseSets = (id) => (easy || (short && picked.length > 2) ? 1 : short || starting || deload || (minutes <= 30 && picked.length >= 4) ? 2 : setsOf(p, id));
  // hard sets one area gets in a single workout: past this, more sets only add soreness
  const cap = (a) => (light.includes(a) ? 4 : starting || deload ? 4 : careful ? 6 : steady ? 8 : 9);
  const maxMoves = { 10: easy ? 3 : 4, 30: 4, 45: 6, 60: 7 }[minutes] || 5;
  const items = [...(opt.keep || [])], sets = Object.fromEntries(Object.keys(AREAS).map((a) => [a, 0]));
  const count = (it) => worked(it.id)[0].forEach((a) => { sets[a] += it.sets; });
  items.forEach(count);
  const used = () => items.reduce((t, x) => t + moveMinutes(x, short && !easy), 0), room = minutes - warm - cool;
  const make = (id) => {
    const own = p.swaps?.[id], swapped = own && ok(own) && !items.some((x) => x.id === own) ? id : null; if (swapped) id = own;
    const [reps, unit = 'reps', each = false] = DOSE[id];
    return { id, sets: worked(id)[0].some((a) => light.includes(a)) ? Math.min(2, baseSets(id)) : baseSets(id), reps: unit !== 'reps' ? reps : starting || easy ? Math.min(reps, 10) : strength && !short ? strongReps(p, reps) : reps, unit, each, ...(swapped ? { swapped } : {}) };
  };
  const shuffle = (id) => { let h = seed * 7919 + 17; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973; return h / 9973; };
  const score = (id) => {
    const kinds = items.map((x) => KIND[x.id] || x.id), [main] = worked(id);
    return gearRank(place, META[id].equip) * 0.8 + (kinds.includes(KIND[id] || id) ? 3 : 0) + (avoid.includes(id) ? 1.5 : 0) + main.filter((a) => !picked.includes(a)).length * 0.5 + shuffle(id) * 1.6;
  };
  const add = (pool) => {
    const free = pool.filter((id) => ok(id) && !items.some((x) => x.id === id || x.swapped === id)).sort((a, b) => score(a) - score(b));
    for (const id of free) {
      const it = make(id), main = worked(it.id)[0];
      if (used() + moveMinutes(it, short && !easy) > room + 1.5) continue;
      if (main.some((a) => sets[a] + it.sets > cap(a))) continue;
      items.push(it); count(it); return true;
    }
    return false;
  };
  const all = Object.keys(WORK).filter((id) => !isTough(id)), full = () => items.length >= Math.max(maxMoves, (opt.keep || []).length);
  // the picked area with the fewest sets goes next, so every one gets its share
  const open = new Set(picked);
  while (!full() && open.size) {
    const a = [...open].sort((x, y) => sets[x] - sets[y] || BIG_FIRST.indexOf(x) - BIG_FIRST.indexOf(y))[0];
    if (!add(all.filter((id) => worked(id)[0].includes(a)))) open.delete(a);
  }
  // still time: moves where a picked area helps, then core, which is fine on most days
  let extra = 0;
  while (!full() && extra < 2 && add(all.filter((id) => !worked(id)[0].some((a) => light.includes(a)) && worked(id)[1].some((a) => picked.includes(a) && !light.includes(a))))) extra++;
  if (!picked.includes('core')) for (let i = 0; i < 2 && !full(); i++) if (!add(all.filter((id) => worked(id)[0].join() === 'core'))) break;
  const rank = (x) => orderOf(x.id) + (orderOf(x.id) < 3 && !worked(x.id)[0].some((a) => picked.includes(a)) ? 1.5 : 0);
  items.sort((a, b) => rank(a) - rank(b));
  const spare = Math.round(minutes - warm - cool - used()), cardio = spare >= 4 ? Math.min(20, spare) : 0;
  const est = Math.round((warm + cool + used() + cardio) / 5) * 5;
  const left = picked.filter((a) => !items.some((x) => worked(x.id).flat().includes(a))), fits = (a) => all.some((id) => ok(id) && worked(id)[0].includes(a));
  const how = place === 'gym' ? 'bike, rower or walk' : 'brisk walk or march on the spot';
  return {
    title: easy ? 'Easy 10 minutes' : 'Quick workout', ...(easy ? { easy } : {}), areas: picked, mins: minutes, place, seed, est, items,
    noMove: left.filter((a) => !fits(a)), noTime: left.filter(fits),
    light: picked.filter((a) => light.includes(a)),
    finisher: cardio ? `${cardio} min ${how}, at a pace where you can still talk.` : '',
    note: `${starting || careful ? 'Stop each set while you could still do 3 or 4 more.' : 'Stop each set while you could still do 2 or 3 more.'} Your usual plan stays the same.`,
  };
}

function ymdLocal(d = new Date()) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
// Weight step for progressive overload: bigger jumps for big leg moves
export const STEP = (id) => (['leg-press'].includes(id) ? 5 : 2.5);

export function targets(p) {
  const w = +p.weight, h = +p.height, a = +p.age;
  if (!w || !h || !a) return null;
  const bmr = 10 * w + 6.25 * h - 5 * a + (p.sex === 'female' ? -161 : 5);
  const tdee = bmr * (p.days >= 4 ? 1.465 : 1.375);
  const floor = p.sex === 'female' ? 1200 : 1500;
  const kcal = Math.max(floor, (p.goal === 'fat' ? tdee - 500 : tdee) + (+p.kcalAdj || 0));
  const goalW = p.goal === 'fat' ? (+goalsOf(p).find((g) => g.kind === 'weight')?.targetWeight || w * 0.9) : w;
  const kinds = goalKinds(p);
  const steps = p.exp === 'starting' ? 6000 : kinds.length ? Math.max(...kinds.map((k) => ({ weight: 9000, fitness: 8000, move: 7000, strength: 6000 }[k] || 7000))) : 7000;
  return {
    maintain: Math.round(tdee / 50) * 50, kcal: Math.round(kcal / 50) * 50,
    protein: Math.round((1.6 * goalW) / 5) * 5,
    bmi: w / (h / 100) ** 2, goal10: w * 0.9, goal15: w * 0.85, steps,
  };
}

// Doctor check: true when the person should see their doctor before starting.
export const needsDoctor = (p) => p.age >= 45 || (p.injuries || []).length > 0 || p.conditions === true;

// Library filters: main muscles and equipment for each exercise
const M = (muscles, equip) => ({ muscles, equip });
export const META = {
  'brisk-walk': M(['Heart', 'Legs'], 'Bodyweight'),
  'goblet-box-squat': M(['Legs', 'Glutes'], 'Dumbbell or kettlebell'), 'bw-box-squat': M(['Legs', 'Glutes'], 'Bodyweight'),
  'step-up': M(['Legs', 'Glutes'], 'Bodyweight'), 'reverse-lunge': M(['Legs', 'Glutes'], 'Bodyweight'), 'leg-press': M(['Legs', 'Glutes'], 'Machine'),
  'hamstring-curl': M(['Legs'], 'Machine'), 'glute-bridge': M(['Glutes'], 'Bodyweight'), 'hip-hinge': M(['Glutes', 'Back'], 'Bodyweight'),
  'db-rdl': M(['Glutes', 'Legs', 'Back'], 'Dumbbell or kettlebell'),
  'chest-press': M(['Chest', 'Arms'], 'Machine'), 'db-incline-press': M(['Chest', 'Shoulders'], 'Dumbbell or kettlebell'),
  'db-floor-press': M(['Chest', 'Arms'], 'Dumbbell or kettlebell'), 'incline-push-up': M(['Chest', 'Arms'], 'Bodyweight'),
  'half-kneeling-press': M(['Shoulders', 'Core'], 'Dumbbell or kettlebell'),
  'chest-supported-row': M(['Back', 'Arms'], 'Dumbbell or kettlebell'), 'seated-cable-row': M(['Back', 'Arms'], 'Machine'),
  'lat-pulldown': M(['Back', 'Arms'], 'Machine'), 'db-row': M(['Back', 'Arms'], 'Dumbbell or kettlebell'), 'inverted-row': M(['Back', 'Arms'], 'Bodyweight'),
  'farmer-carry': M(['Core', 'Grip'], 'Dumbbell or kettlebell'), 'suitcase-carry': M(['Core', 'Grip'], 'Dumbbell or kettlebell'),
  'pallof-press': M(['Core'], 'Machine'), 'dead-bug': M(['Core'], 'Bodyweight'), 'bird-dog': M(['Core', 'Back'], 'Bodyweight'),
  'band-squat': M(['Legs', 'Glutes'], 'Resistance band'), 'band-split-squat': M(['Legs', 'Glutes'], 'Resistance band'),
  'band-chest-press': M(['Chest', 'Arms'], 'Resistance band'), 'band-shoulder-press': M(['Shoulders', 'Core'], 'Resistance band'),
  'band-row': M(['Back', 'Arms'], 'Resistance band'), 'band-bent-row': M(['Back', 'Arms'], 'Resistance band'), 'band-pulldown': M(['Back', 'Arms'], 'Resistance band'),
  'band-rdl': M(['Glutes', 'Legs', 'Back'], 'Resistance band'), 'band-glute-bridge': M(['Glutes'], 'Resistance band'), 'band-pallof-press': M(['Core'], 'Resistance band'),
  'calf-raise': M(['Calves'], 'Bodyweight'), 'db-curl': M(['Arms'], 'Dumbbell or kettlebell'), 'band-curl': M(['Arms'], 'Resistance band'), 'close-push-up': M(['Arms', 'Chest'], 'Bodyweight'),
  'pike-push-up': M(['Shoulders', 'Arms'], 'Bodyweight'), 'wall-slide': M(['Shoulders'], 'Bodyweight'),
  'push-up': M(['Chest', 'Arms'], 'Bodyweight'), 'feet-up-push-up': M(['Chest', 'Arms'], 'Bodyweight'), 'floor-close-push-up': M(['Arms', 'Chest'], 'Bodyweight'),
  'slow-squat': M(['Legs', 'Glutes'], 'Bodyweight'), 'bulgarian-split-squat': M(['Legs', 'Glutes'], 'Bodyweight'), 'single-leg-bridge': M(['Glutes'], 'Bodyweight'), 'single-leg-hinge': M(['Glutes', 'Back'], 'Bodyweight'),
  'single-leg-calf-raise': M(['Calves'], 'Bodyweight'), 'side-plank': M(['Core'], 'Bodyweight'), 'plank-shoulder-tap': M(['Core'], 'Bodyweight'), 'feet-up-row': M(['Back', 'Arms'], 'Bodyweight'),
  'plank': M(['Core'], 'Bodyweight'), 'side-plank-knees': M(['Core'], 'Bodyweight'), 'curl-up': M(['Core'], 'Bodyweight'), 'cat-cow': M(['Mobility'], 'Bodyweight'),
};
