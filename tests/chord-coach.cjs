// Run: node tests/chord-coach.cjs
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const {chordModel}=new Function(read('js/chord-coach.js').replace(/^export /gm,'')+'\nreturn {chordModel};')();
const {songFromJson}=new Function(read('js/music.js').replace(/^export /gm,'')+'\nreturn {songFromJson};')();
const entries=JSON.parse(read('songs/index.json')).filter(e=>e.kind==='chord');
let count=0;
for(const e of entries){const song=songFromJson(JSON.parse(read('songs/'+e.file)));for(const c of song.chords){const m=chordModel(song,c.t);assert.equal(m.cur.name,c.name);assert.equal(m.lanes.length,6);assert.ok(m.fingers,'Unknown voicing: '+m.shape);for(let k=0;k<6;k++)assert.ok(m.shape[k]>0?m.fingers[k]>=1&&m.fingers[k]<=4:m.fingers[k]===0);assert.ok(m.start>=1&&m.start<=6);count++;}}
const unknown=chordModel({chords:[{t:0,name:'Custom'}],notes:[{t:0,string:6,fret:9,midi:49}],total:4},0);
assert.equal(unknown.fingers,null);assert.equal(unknown.continuous,false);assert.equal(unknown.start,6);
const empty=chordModel({chords:[],notes:[]},0);assert.equal(empty,null);
console.log('PASS: '+count+' chord occurrences across '+entries.length+' exercises, plus unknown and empty shape checks');
