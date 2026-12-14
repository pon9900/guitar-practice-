// Independent audio-clock metronome. Note scheduling cannot advance or reset its cursor.
export function makeBeatClock({measures,step,bps,lo,hi,start,when,repeat=false}){
 if(!(step>0&&bps>0&&hi>lo))return null;
 const beats=[];
 for(const m of measures){
   const end=Math.min(hi,m.t+m.len);
   if(end<=lo||m.t>=hi)continue;
   const first=Math.max(0,Math.ceil((lo-m.t)/step-1e-6));
   for(let k=first;k<10000;k++){const t=m.t+k*step;if(t>=end-1e-6)break;beats.push({offset:(t-lo)/bps,accent:k===0});}
 }
 if(!beats.length)return null;
 const period=(hi-lo)/bps, origin=when-(start-lo)/bps;
 return {beats,period,origin,when,repeat,cycle:0,index:0};
}
export function drainBeatClock(c,now,horizon=0.15){
 if(!c||!Number.isFinite(now))return [];
 const out=[],cut=Math.max(c.when-1e-6,now-0.035),end=now+horizon;
 if(c.repeat){const cycle=Math.max(0,Math.floor((cut-c.origin)/c.period));if(cycle>c.cycle){c.cycle=cycle;c.index=0;}}
 for(let guard=0;guard<2048;guard++){
   if(c.index>=c.beats.length){if(!c.repeat)break;c.index=0;c.cycle++;}
   const b=c.beats[c.index],time=c.origin+c.cycle*c.period+b.offset;
   if(time>end+1e-6)break;
   c.index++;
   if(time>=cut)out.push({time,accent:b.accent});
 }
 return out;
}
