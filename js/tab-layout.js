// Display-only mapping; musical timing stays unchanged.
export function createTabLayout(notes,total,pxPerBeat=80){
  const groups=[];
  for(const n of notes){
    let g=groups[groups.length-1];
    if(!g||n.t-g.t>1e-6){g={t:n.t,strings:new Map(),half:0};groups.push(g);}
    let items=g.strings.get(n.string);if(!items)g.strings.set(n.string,items=[]);items.push(n);
  }
  const visual=[];
  for(const g of groups)for(const items of g.strings.values()){
    const n=items[0],label=[...new Set(items.map(x=>x.fret))].join('/'),width=Math.max(24,label.length*9+12);
    g.half=Math.max(g.half,width/2);
    visual.push({...n,t:g.t,label,width,ids:items.map(x=>x.id),dur:Math.max(...items.map(x=>x.dur)),ring:Math.max(...items.map(x=>x.ring??x.dur))});
  }
  const beats=[0],positions=[0];let previousHalf=0;
  for(const g of groups){const i=beats.length-1,delta=g.t-beats[i];if(delta<=1e-6){previousHalf=Math.max(previousHalf,g.half);continue;}beats.push(g.t);positions.push(positions[i]+Math.max(delta*pxPerBeat,previousHalf+g.half+14));previousHalf=g.half;}
  if(total>beats[beats.length-1]+1e-6){const i=beats.length-1;beats.push(total);positions.push(positions[i]+(total-beats[i])*pxPerBeat);}
  function interpolate(v,xs,ys,slope){if(xs.length===1||v<=xs[0])return ys[0]+(v-xs[0])*slope;const end=xs.length-1;if(v>=xs[end])return ys[end]+(v-xs[end])*slope;let a=0,b=end;while(b-a>1){const m=(a+b)>>1;if(xs[m]<=v)a=m;else b=m;}return ys[a]+(v-xs[a])*(ys[b]-ys[a])/(xs[b]-xs[a]);}
  return {visual,x:t=>interpolate(t,beats,positions,pxPerBeat),beat:x=>interpolate(x,positions,beats,1/pxPerBeat)};
}
export function confirmEvidence(map,key,onset,time,ok,frames){
  let v=map.get(key);if(!ok){map.delete(key);return false;}
  if(!v||v.onset!==onset||time-v.last>0.075){v={onset,first:time,last:time,count:1};map.set(key,v);}
  else if(time-v.last>=0.008){v.last=time;v.count++;}
  return v.count>=frames&&(frames<=1||time-v.first>=0.012);
}
export function isNewOnset(onset,after,consumed){return Number.isFinite(onset)&&onset>=0&&onset>=after&&onset>consumed+0.0001;}
