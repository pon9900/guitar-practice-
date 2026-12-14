// Finger suggestions are only shown for a known, exact voicing (strings 6 to 1).
const shapes = {
 '0,2,2,0,0,0':[0,2,3,0,0,0],
 '-1,0,2,2,1,0':[0,0,2,3,1,0],
 '-1,3,2,0,1,0':[0,3,2,0,1,0],
 '3,2,0,0,0,3':[2,1,0,0,0,3],
 '-1,-1,0,2,3,2':[0,0,0,1,3,2],
 '-1,0,2,2,2,0':[0,0,1,2,3,0],
 '-1,-1,0,2,3,1':[0,0,0,2,3,1],
 '0,2,2,1,0,0':[0,2,3,1,0,0],
 '-1,-1,3,2,1,1':[0,0,3,2,1,1],
 '0,2,0,1,0,0':[0,2,0,1,0,0],
 '-1,0,2,0,2,0':[0,0,2,0,3,0],
 '-1,-1,0,2,1,2':[0,0,0,2,1,3],
 '3,2,0,0,0,1':[3,2,0,0,0,1],
 '-1,2,1,2,0,2':[0,2,1,3,0,4],
 '-1,-1,3,2,1,0':[0,0,3,2,1,0]
};
// Wait mode follows the actual target, not the interpolated TAB animation.
export function chordDisplayBeat(beat,target,dragging=false){
 return !dragging&&target&&Number.isFinite(target.t)?target.t:beat;
}
export function chordIndex(song,beat){
 const cs=song.chords||[];if(!cs.length)return -1;
 let lo=0,hi=cs.length-1;
 while(lo<hi){const mid=(lo+hi+1)>>1;if(cs[mid].t<=beat+0.001)lo=mid;else hi=mid-1;}
 return lo;
}
export function chordModel(song,beat) {
 const cs=song.chords||[],i=chordIndex(song,beat);if(i<0)return null;
 const cur=cs[i], end=cs[i+1]?.t??song.total;
 const notes=song.notes.filter(n=>n.t>=cur.t-0.001&&n.t<end-0.001);
 const lanes=Array.from({length:6},(_,k)=>{const string=6-k,frets=[...new Set(notes.filter(n=>n.string===string).map(n=>n.fret))].sort((a,b)=>a-b);return {string,frets};});
 const shape=lanes.map(l=>l.frets.length===1?l.frets[0]:l.frets.length?-2:-1);
 const exact=shape.join(','), fingers=shapes[exact]||null;
 const used=lanes.filter(l=>l.frets.length).map(l=>l.string);
 const start=used.length?Math.max(...used):null;
 const continuous=used.length>0&&used.length===Math.max(...used)-Math.min(...used)+1&&Math.min(...used)===1&&shape.every(f=>f!==-2);
 const positive=shape.filter(f=>f>0);
 const allFrets=lanes.flatMap(l=>l.frets).filter(f=>f>0);
 const first=allFrets.length?Math.max(1,Math.min(...allFrets)):1;
 const last=Math.max(first+3,...allFrets);
 const barre=exact==='-1,-1,3,2,1,1';
 let next=null;for(let j=i+1;j<cs.length;j++)if(cs[j].name!==cur.name){next=cs[j];break;}
 let prev=null;for(let j=i-1;j>=0;j--)if(cs[j].name!==cur.name){prev=cs[j];break;}
 return {i,cur,next,prev,lanes,shape,fingers,start,continuous,first,last,barre,midis:[...new Set(notes.map(n=>n.midi))]};
}
