// Run: node tests/live-chord.cjs
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'../js/chord-coach.js'),'utf8').replace(/^export /gm,'');
const {chordIndex,chordModel,chordDisplayBeat}=new Function(src+'\nreturn {chordIndex,chordModel,chordDisplayBeat};')();
const eq=(a,b)=>assert.equal(a,b);
const song={chords:[{t:0,name:'Am'},{t:4,name:'Dm'},{t:8,name:'E'},{t:12,name:'Am'}],notes:[],total:16};
eq(chordIndex(song,0),0);eq(chordIndex(song,3.8),0);eq(chordIndex(song,4),1);eq(chordIndex(song,8),2);eq(chordIndex(song,16),3);eq(chordIndex({chords:[]},0),-1);
eq(chordDisplayBeat(3.8,{t:4}),4);eq(chordDisplayBeat(7.8,{t:8}),8);eq(chordDisplayBeat(9,{t:0}),0);eq(chordDisplayBeat(5,{t:8},true),5);eq(chordDisplayBeat(6,null),6);eq(chordDisplayBeat(6,{t:NaN}),6);
eq(chordModel(song,chordDisplayBeat(3.8,{t:4})).cur.name,'Dm');eq(chordModel(song,chordDisplayBeat(9,{t:0})).cur.name,'Am');

console.log('PASS: 14 live chord timing checks');