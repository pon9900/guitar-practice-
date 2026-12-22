// Turn a MIDI file into a practice song: times in beats, with the hand that plays each note.
const text = (b,i,n) => String.fromCharCode(...b.slice(i,i+n));
export function midiSong(b, title='') {
  const u32=i=>((b[i]<<24)|(b[i+1]<<16)|(b[i+2]<<8)|b[i+3])>>>0;
  if (text(b,0,4)!=='MThd') throw Error('format');
  const division=(b[12]<<8)|b[13]; if (!division || division&0x8000) throw Error('timing');
  const parts=new Map(), tempos=[], meters=[]; let at=8+u32(4), track=0, count=0;
  while (at+8<=b.length) {
    const end=Math.min(b.length,at+8+u32(at+4)), use=text(b,at,4)==='MTrk'; let i=at+8, tick=0, status=0, name=''; at=end; track++;
    const open=new Map(), vary=()=>{let v=0,x;do{if(i>=end)throw Error('end');x=b[i++];v=v*128+(x&127)}while(x&128);return v};
    const close=(k,t)=>{const n=open.get(k); if(n){n.d=Math.max(t-n.t,division/16);open.delete(k)}};
    while (use && i<end) {
      tick+=vary(); if (b[i]&128) status=b[i++];
      if (status===0xFF) {
        const type=b[i++], n=vary();
        if (type===3) name=text(b,i,Math.min(n,60)); if (type===0x51) tempos.push([tick,(b[i]<<16)|(b[i+1]<<8)|b[i+2]]);
        if (type===0x58) meters.push([tick/division,b[i],2**b[i+1]]); i+=n; if (type===0x2F) break;
      } else if (status===0xF0 || status===0xF7) i+=vary();
      else {
        const type=status&240, ch=status&15, n=type===0xC0||type===0xD0?1:2, k=b[i], v=b[i+1]; i+=n;
        if (ch===9 || (type!==0x90 && type!==0x80)) continue;
        close(ch*128+k,tick);
        if (type===0x90 && v && k>=21 && k<=108) {
          const id=track+':'+ch; if (!parts.has(id)) parts.set(id,{name,notes:[]});
          const note={t:tick,d:division/4,n:k}; parts.get(id).notes.push(note); parts.get(id).name=name; open.set(ch*128+k,note);
          if (++count>12000) throw Error('long');
        }
      }
    }
    for (const n of open.values()) n.d=Math.max(division/4,tick-n.t);
  }
  const list=[...parts.values()]; if (!list.length) throw Error('empty');
  const mean=p=>p.notes.reduce((s,n)=>s+n.n,0)/p.notes.length, named=(p,r)=>r.test(p.name);
  const left=/\bleft|\blh\b|bass|lower|down/i, right=/\bright|\brh\b|treble|upper|\bup\b|melody/i; let hands=null;
  if (list.length===2) hands=mean(list[0])>=mean(list[1])?[0,1]:[1,0];
  else if (list.length>2 && list.every(p=>named(p,left)!==named(p,right))) hands=list.map(p=>named(p,left)?1:0);
  if (hands && new Set(hands).size<2) hands=null;
  const notes=list.flatMap((p,k)=>p.notes.map(n=>[n.t/division,n.d/division,n.n,hands?hands[k]:0])).sort((x,y)=>x[0]-y[0]||x[2]-y[2]);
  const end=Math.max(...notes.map(n=>n[0]+n[1]));
  // The tempo that lasts longest, so a slow introduction does not set the pace.
  const spans=new Map(); tempos.sort((x,y)=>x[0]-y[0]);
  if (!tempos.length || tempos[0][0]>0) tempos.unshift([0,500000]);
  tempos.forEach(([t,v],k)=>{const len=Math.min(end*division,tempos[k+1]?.[0]??Infinity)-t; if (len>0) spans.set(v,(spans.get(v)||0)+len)});
  const us=[...spans].sort((x,y)=>y[1]-x[1])[0]?.[0] || 500000;
  meters.sort((x,y)=>x[0]-y[0]); if (!meters.length || meters[0][0]>0) meters.unshift([0,4,4]);
  const measures=[]; let t=0,m=0;
  while (t<end-1e-6 && measures.length<3000) { while (meters[m+1] && meters[m+1][0]<=t+1e-6) m++; const len=Math.max(0.5,meters[m][1]*4/meters[m][2]); measures.push([+t.toFixed(4),len]); t+=len; }
  const r=x=>Math.round(x*1000)/1000;
  return {title,composer:'',bpm:Math.round(6e7/us),beats:meters[0][1],beatType:meters[0][2],measures,...(hands?{hands:1}:{}),stride:4,gap:0.06,notes:notes.flatMap(n=>[r(n[0]),r(n[1]),n[2],n[3]])};
}
// 1 easy, 2 medium, 3 hard: from how many keys must be found each second.
export function levelOf(song) {
  const s=song.stride||3, n=song.notes.length/s, end=song.notes[(n-1)*s]||1, low=Math.min(...song.notes.filter((_,i)=>i%s===2)), high=Math.max(...song.notes.filter((_,i)=>i%s===2));
  const rate=n/(end*60/song.bpm)+(high-low>48?1:0); return rate<3.6?1:rate<7?2:3;
}
