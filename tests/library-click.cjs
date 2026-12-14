// Run: node tests/library-click.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
const handler=app.match(/document\.addEventListener\('click', async \(ev\) => \{[\s\S]*?\n\}\);/)[0];
let click, opened=[];
const entries={'b:exercise':{kind:'scale'},'b:song':{kind:'g'},'u:import':{user:true}};
new Function('document','entries','openSong',handler)({addEventListener:(type,fn)=>click=fn},entries,e=>opened.push(e));
(async()=>{
for(const k of Object.keys(entries))await click({target:{closest:sel=>sel==='button[data-k]'?{dataset:{k}}:null}});
await click({target:{closest:sel=>sel==='button[data-k]'?{dataset:{k:'unknown'}}:null}});
await click({target:{closest:()=>null}});
assert.deepEqual(opened,Object.values(entries));
console.log('PASS: exercise, built-in song, imported song, unknown card, unrelated element');
})().catch(e=>{console.error(e);process.exitCode=1;});