import numpy as np, wave, sys
sr=44100
def track(bpm, root, minor, offset, bars=64, seed=0, swingdrift=0.0):
    rng=np.random.default_rng(seed)
    bl=60/bpm; n=int((offset+bars*4*bl+2)*sr); x=np.zeros(n)
    t=np.arange(int(0.25*sr))/sr
    kick=np.sin(2*np.pi*(50+80*np.exp(-t*30))*t)*np.exp(-t*12)
    hat=rng.standard_normal(int(0.05*sr))*np.exp(-np.arange(int(0.05*sr))/sr*80)*0.2
    crash=rng.standard_normal(int(1.0*sr))*np.exp(-np.arange(int(1.0*sr))/sr*4)*0.25
    # chord progression i - VI - III - VII (minor) or I V vi IV (major)
    if minor: prog=[(0,[0,3,7]),(8,[0,4,7]),(10,[0,4,7]),(0,[0,3,7])]
    else: prog=[(0,[0,4,7]),(7,[0,4,7]),(0,[0,4,7]),(5,[0,4,7])]
    for b in range(bars*4):
        tb=offset+b*bl; i=int(tb*sr)
        phrase=b//32; full = phrase>=1 and phrase< bars*4//32-1
        x[i:i+len(kick)]+=kick[:n-i]*0.9
        j=int((tb+bl/2)*sr); x[j:j+len(hat)]+=hat[:n-j]
        if b%32==0: x[i:i+len(crash)]+=crash[:n-i]
        bar=b//4; deg,ch=prog[bar%4]
        if b%4==0:
            L=int(4*bl*sr); tt=np.arange(L)/sr; env=np.minimum(1,tt*20)*np.exp(-tt*0.3)
            s=np.zeros(L)
            for iv in ch:
                f=440*2**((root+deg+iv-9)/12)
                s+=np.sin(2*np.pi*f*tt)*0.08+np.sin(2*np.pi*2*f*tt)*0.03
            if full:
                fb=440*2**((root+deg-9-24)/12); s+=np.sin(2*np.pi*fb*tt)*0.25*env
            x[i:i+L]+=(s*env)[:n-i]
    x/=np.abs(x).max()*1.1
    return x
def write(fn,x):
    w=wave.open(fn,'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
    w.writeframes((x*32767).astype('<i2').tobytes()); w.close()
cases=[(124,9,True,0.37),(128,0,False,0.0),(174,2,True,1.1),(90,7,False,0.12),(140,5,True,0.5),(122.5,11,True,0.2)]
for i,(b,r,m,o) in enumerate(cases):
    write(f't{i}.wav',track(b,r,m,o,seed=i)); print(i,b,r,m,o)
