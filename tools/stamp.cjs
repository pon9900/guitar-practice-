// Give every script and style one release number, so files from two releases
// can never load together. Run before each deploy: node tools/stamp.cjs 17
const fs=require('fs'), path=require('path'), root=path.join(__dirname,'..'), v=process.argv[2];
if(!/^\d+$/.test(v||'')) throw Error('Usage: node tools/stamp.cjs <number>');
const edit=(f,fn)=>{const p=path.join(root,f), a=fs.readFileSync(p,'utf8'), b=fn(a); if(a!==b) fs.writeFileSync(p,b)};
const js=fs.readdirSync(path.join(root,'js')).filter(f=>f.endsWith('.js'));
for(const f of js) edit('js/'+f,s=>s.replace(/(from '\.\/[\w-]+\.js)(\?v=\d+)?'/g,`$1?v=${v}'`)
  .replace(/('(?:js\/rec-worklet\.js|data\/kawes-888\.json|data\/piano-songs\.json))(\?v=\d+)?'/g,`$1?v=${v}'`));
edit('index.html',s=>s.replace(/((?:href|src)="(?:js\/)?[\w-]+\.(?:css|js))(\?v=\d+)?"/g,`$1?v=${v}"`));
edit('sw.js',s=>s.replace(/const RELEASE = '\d+'/,`const RELEASE = '${v}'`)
  .replace(/"((?:js\/[\w-]+\.js|[\w-]+\.css|data\/[\w-]+\.json))(\?v=\d+)?"/g,`"$1?v=${v}"`));
console.log('Stamped release '+v);
