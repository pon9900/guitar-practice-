"""Pack instrument samples into sounds/NNN.bin (one per GM program) and drums.bin.

Input: FluidR3_GM notes as mp3 (NNN-key.mp3) and GeneralUser GS (.sf2) for drums.
Usage: python3 tools/build-sounds.py <mp3 folder> <GeneralUser.sf2>
File layout: uint32 header length, JSON header, then concatenated mp3 files.
"""
import sys,os,glob,json,struct,subprocess
import numpy as np
from concurrent.futures import ThreadPoolExecutor
SR=44100; src,sf2=sys.argv[1:3]; out=os.path.join(os.path.dirname(__file__),'../sounds'); os.makedirs(out,exist_ok=True)
def dec(p): return np.frombuffer(subprocess.run(['ffmpeg','-v','quiet','-i',p,'-f','f32le','-ac','1','-ar',str(SR),'-'],capture_output=True).stdout,np.float32).copy()
def enc(a,br='48k'): return subprocess.run(['ffmpeg','-v','quiet','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-c:a','libmp3lame','-b:a',br,'-f','mp3','-'],input=a.astype(np.float32).tobytes(),capture_output=True).stdout
def rms(a,s,e): b=a[int(s*SR):int(e*SR)]; return float(np.sqrt((b**2).mean())) if len(b) else 0
def loud(a): w=int(.1*SR); return max(float(np.sqrt((a[i:i+w]**2).mean())) for i in range(0,max(1,min(len(a),SR)-w),w))
def write(name,notes,**more):
    head=[];body=b''
    for k,b in notes: head.append([k,len(body),len(b)]); body+=b
    h=json.dumps({'notes':head,**more}).encode(); open(os.path.join(out,name),'wb').write(struct.pack('<I',len(h))+h+body)
def one(i):
    n=[]
    for p in sorted(glob.glob(f'{src}/{i:03d}-*.mp3')):
        a=dec(p)
        if len(a)<SR//2 or abs(a).max()<.004: continue
        s=int(np.argmax(abs(a)>.02*abs(a).max())); n.append((int(p[-7:-4]),a[max(0,s-60):]))
    level=np.median([loud(a) for _,a in n]); loop=bool(np.median([rms(a,2.3,2.8)/(rms(a,.4,.9)+1e-9) for _,a in n])>.35)
    res=[]
    for k,a in n:
        g=min(.13/level,.13*2/loud(a),.95/abs(a).max()); a=a*g
        if not loop:
            q=np.nonzero(abs(a)>.0012)[0]; a=a[:min(len(a),(q[-1] if len(q) else 0)+2000)]
        f=min(len(a),600); a[-f:]*=np.linspace(1,0,f); res.append((k,enc(a)))
    write(f'{i:03d}.bin',res,loop=loop); return i,len(res),loop
with ThreadPoolExecutor(2) as x: r=list(x.map(one,range(128)))
print('few notes:',[q for q in r if q[1]<6],'looping:',[q[0] for q in r if q[2]])
import tinysoundfont
kit={'k':36,'r':37,'s':38,'c':39,'h':42,'p':44,'o':46,'x':49,'d':51,'l':45,'m':47,'t':50,'j':54,'b':56,'q':62,'g':63,'a':70,'v':75}
level={'k':.95,'s':.8,'x':.6,'h':.3,'p':.25,'o':.35,'d':.35,'a':.25,'j':.3}
n=[]
for c,key in kit.items():
    s=tinysoundfont.Synth(gain=0,samplerate=SR); f=s.sfload(sf2); s.program_select(9,f,128,0,True); s.noteon(9,key,112)
    a=np.frombuffer(s.generate(int(SR*(2 if c=='x' else 1.2))),np.float32).reshape(-1,2).mean(1).copy()
    a*=level.get(c,.6)/abs(a).max(); q=np.nonzero(abs(a)>.002)[0]; a=a[max(0,q[0]-20):q[-1]+400]; a[-400:]*=np.linspace(1,0,400); n.append((c,enc(a,'64k')))
write('drums.bin',n,loop=False)
