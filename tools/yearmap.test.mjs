// Checks for the 12-month summary. Run: node tools/yearmap.test.mjs
import assert from 'node:assert';
import * as Y from '../yearmap.js';
const T='2026-12-28', S=(d,...ids)=>({date:d,log:Object.fromEntries(ids.map(i=>[i,[{done:true}]]))});
const wk=(n,ids,every=7)=>Array.from({length:n},(_,i)=>S(Y.shift(T,-every*i),...ids));
let y=Y.yearSummary({sessions:[],dayRecords:[],today:T}); assert.equal(y.workouts,0);
y=Y.yearSummary({sessions:wk(3,['goblet-box-squat']),dayRecords:[],today:T}); assert(!y.projection&&!y.focus&&!y.stopped);
y=Y.yearSummary({sessions:wk(40,['goblet-box-squat','db-row'],3.5|0),dayRecords:[],today:T});
assert.equal(Y.level(y.areas.legs.week),3); assert.equal(y.projection.rate>2,true); assert(y.projection.onTrack.includes('back'));
y=Y.yearSummary({sessions:wk(20,['goblet-box-squat']),dayRecords:[],injuries:['shoulder','back'],today:T}); assert(!y.focus.includes('shoulders')&&!y.focus.includes('back')); assert.equal(y.focus.length,2);
y=Y.yearSummary({sessions:[S('2026-06-01','db-row'),S('2025-06-01','db-row')],dayRecords:[],today:T}); assert(y.stopped&&!y.projection); assert.equal(y.workouts,1,'older than 12 months left out'); assert(y.fullYear);
y=Y.yearSummary({sessions:[{date:T,log:{'brisk-walk':[{done:true}],'db-row':[{done:false,kg:'',reps:''}]}}],dayRecords:[{date:T,extra:[{what:'Walk',mins:30}]}],today:T}); assert.equal(y.workouts,0,'walks and unticked sets do not count');
y=Y.yearSummary({sessions:[],dayRecords:[{date:T,extra:[{pt:1,focus:'Legs'}]},{date:'2026-12-27',extra:[{pt:1,areas:['arms']}]}],today:T}); assert.equal(y.workouts,2); assert.equal(y.areas.legs.main,1); assert.equal(y.areas.arms.main,1);
const W=(f)=>Array.from({length:10},(_,i)=>({date:Y.shift(T,-14*i),weight:f(i)}));
let p=Y.weightProjection(Y.fortnights(W(i=>76+i*.5),T),70,T); assert(p.low>=70&&p.low<p.high&&p.high<76,JSON.stringify(p));
assert(Y.weightProjection(Y.fortnights(W(()=>76),T),70,T).flat);
assert.equal(Y.weightProjection(Y.fortnights(W(i=>76+i*.5),T),null,T),null);
p=Y.weightProjection(Y.fortnights(W(i=>71+i),T),70,T); assert.equal(p.low,70,'never past target');
p=Y.weightProjection(Y.fortnights(W(i=>80+i*4),T),50,T); assert(p.low>=80-80*.02*6-.5,'pace capped');
// finished without ticking sets: use the planned moves; an open, unfinished session doesn't count
y=Y.yearSummary({sessions:[{date:T,log:{},pain:0,plan:['db-row']}],dayRecords:[],today:T}); assert.equal(y.areas.back.main,1);
y=Y.yearSummary({sessions:[{date:T,log:{},pain:null,plan:['db-row']}],dayRecords:[],today:T}); assert.equal(y.workouts,0);
assert(Y.weightProjection(Y.fortnights(W(()=>69),T),70,T).reached);
assert(Y.weightProjection(Y.fortnights(W(i=>80-i*.5),T),70,T).up);
assert.equal(Y.weightProjection(Y.fortnights(W(i=>76+i*.5).slice(2),T),70,T),null,'no look-ahead from an old weigh-in');
assert(Y.weighInDue([{date:Y.shift(T,-14)}],T)&&!Y.weighInDue([{date:Y.shift(T,-13)}],T));
const d1=Y.fortnights(W(i=>76+i),T), d2=Y.fortnights(W(i=>76+i),Y.shift(T,5)); assert.deepEqual(d1,d2,'past points do not move');
console.log('all checks pass');
