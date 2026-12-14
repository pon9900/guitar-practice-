// Run: node tests/beat-clock.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../js/beat-clock.js'),'utf8').replace(/^export /gm,'');
const {makeBeatClock,drainBeatClock}=new Function(source+'\nreturn {makeBeatClock,drainBeatClock};')();
const equal=(a,b)=>assert.deepEqual(a,b);
const bars=[{t:0,len:1},{t:1,len:3},{t:4,len:3}];
const make=(opts={})=>makeBeatClock({measures:bars,step:1,bps:2,lo:0,hi:7,start:0,when:10,...opts});
let c=make();equal(drainBeatClock(c,9.9,.2),[{time:10,accent:true}]);equal(drainBeatClock(c,10,.2),[]);equal(drainBeatClock(c,10.45,.15),[{time:10.5,accent:true}]);equal(drainBeatClock(c,10.95,.15),[{time:11,accent:false}]);equal(drainBeatClock(c,11.45,.15),[{time:11.5,accent:false}]);equal(drainBeatClock(c,11.95,.15),[{time:12,accent:true}]);equal(drainBeatClock(c,12.45,.15),[{time:12.5,accent:false}]);equal(drainBeatClock(c,12.95,.15),[{time:13,accent:false}]);equal(drainBeatClock(c,13.45,.15),[]);
c=make({repeat:true,lo:1,hi:4,start:1});equal(drainBeatClock(c,9.95),[{time:10,accent:true}]);equal(drainBeatClock(c,10.45),[{time:10.5,accent:false}]);equal(drainBeatClock(c,10.95),[{time:11,accent:false}]);equal(drainBeatClock(c,11.45),[{time:11.5,accent:true}]);equal(drainBeatClock(c,100.45),[{time:100.5,accent:false}]);
c=make({start:2});equal(drainBeatClock(c,9.95),[{time:10,accent:false}]);equal(drainBeatClock(c,10.45),[{time:10.5,accent:false}]);
c=make({bps:1,step:.5});equal(drainBeatClock(c,9.95),[{time:10,accent:true}]);equal(drainBeatClock(c,10.45),[{time:10.5,accent:false}]);equal(drainBeatClock(c,10.95),[{time:11,accent:true}]);
equal(make({bps:0}),null);equal(drainBeatClock(null,10),[]);

console.log('PASS: 21 beat-clock checks');