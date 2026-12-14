// Run: node tests/tab-and-detection.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../js/tab-layout.js'),'utf8').replace(/^export /gm,'');
const {createTabLayout,confirmEvidence,isNewOnset}=new Function(source+'\nreturn {createTabLayout,confirmEvidence,isNewOnset};')();
const ok=v=>assert.ok(v);
const notes=[{t:0,string:1,fret:12,id:1,dur:.0625},{t:.0625,string:1,fret:10,id:2,dur:.0625},{t:.125,string:1,fret:7,id:3,dur:.0625},{t:.125,string:2,fret:3,id:4,dur:.0625},{t:.125,string:1,fret:8,id:5,dur:.0625},{t:2,string:1,fret:0,id:6,dur:1}];
const l=createTabLayout(notes,3);
ok(l.x(.0625)-l.x(0)>=44);ok(l.x(.125)-l.x(.0625)>=44);ok(l.visual.find(n=>n.ids.includes(3)).label==='7/8');ok(l.visual.find(n=>n.ids.includes(4)).t===.125);
for(const t of [-1,0,.03,.0625,.12,.125,.7,2,3,4])ok(Math.abs(l.beat(l.x(t))-t)<1e-8);
const m=new Map();ok(!confirmEvidence(m,1,1,1.07,true,2));ok(!confirmEvidence(m,1,1,1.07,true,2));ok(confirmEvidence(m,1,1,1.09,true,2));ok(!confirmEvidence(m,1,1,1.1,false,2));ok(!confirmEvidence(m,1,1,1.12,true,2));ok(!confirmEvidence(m,1,1,1.3,true,2));ok(!confirmEvidence(m,1,1.3,1.37,true,2));ok(!isNewOnset(1,.9,1));ok(isNewOnset(1.08,1.05,1));ok(!isNewOnset(1,1.05,0));
console.log('PASS: 24 layout and evidence assertions');