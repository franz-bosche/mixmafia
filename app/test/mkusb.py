import struct, os, shutil, sys, subprocess
U='/tmp/usb/MIXKEY'
shutil.rmtree('/tmp/usb',ignore_errors=True)
os.makedirs(U+'/Engine Library/Database2'); os.makedirs(U+'/Music'); os.makedirs(U+'/Contents/Art'); os.makedirs(U+'/PIONEER/rekordbox'); os.makedirs(U+'/PIONEER/USBANLZ/P001/0001')
T='/home/claude/mixmafia/app/test/'
shutil.copy(T+'t0.wav',U+'/Music/t0.wav'); shutil.copy(T+'t1.wav',U+'/Music/t1.wav'); shutil.copy(T+'t2.wav',U+'/Contents/Art/t2.wav'); shutil.copy(T+'t3.wav',U+'/Music/t3.wav')
os.makedirs(U+'/System Volume Information'); open(U+'/System Volume Information/x.mp3','wb').write(b'x')
# Engine: riuso il generatore (scrive /tmp/eng/m.db)
subprocess.run(['python3','/home/claude/scripts/mkengine.py','124.5','128'],check=True)
shutil.copy('/tmp/eng/m.db',U+'/Engine Library/Database2/m.db')
# rekordbox pdb
PS=4096
def s(txt): b=txt.encode('latin1'); return bytes([((len(b)+1)<<1)|1])+b
def page(idx,typ,nxt,rows):
    p=bytearray(PS); struct.pack_into('<IIII',p,0,0,idx,typ,nxt)
    heap=0x28; offs=[]
    for r in rows: offs.append(heap-0x28); p[heap:heap+len(r)]=r; heap+=len(r)
    n=len(rows); p[0x18]=n; p[0x1b]=0x24; struct.pack_into('<H',p,0x22,n)
    for g in range((n+15)//16):
        base=PS-g*0x24; flags=0
        for r in range(16):
            i=g*16+r
            if i<n: flags|=1<<r; struct.pack_into('<H',p,base-(6+2*r),offs[i])
        struct.pack_into('<H',p,base-4,flags)
    return bytes(p)
def track(id,artist,title,fname,path,anlz,bpm):
    strs=['']*21; strs[17]=title; strs[19]=fname; strs[20]=path; strs[14]=anlz
    head=bytearray(0x5e+42); struct.pack_into('<HH',head,0,0x24,0)
    struct.pack_into('<I',head,0x38,int(bpm*100)); struct.pack_into('<I',head,0x44,artist); struct.pack_into('<I',head,0x48,id)
    body=b''; offs=[]
    for x in strs: offs.append(len(head)+len(body)); body+=s(x)
    for i,o in enumerate(offs): struct.pack_into('<H',head,0x5e+i*2,o)
    return bytes(head)+body
def artist(id,name): r=bytearray(10); struct.pack_into('<HHI',r,0,0x60,0,id); r[8]=3; r[9]=10; return bytes(r)+s(name)
def plt(parent,sort,id,folder,name): return struct.pack('<IIIII',parent,0,sort,id,1 if folder else 0)+s(name)
def ent(idx,tr,pl): return struct.pack('<III',idx,tr,pl)
# tante righe di tracce su 2 pagine (gruppi >16) per provare i gruppi di righe
trows=[track(1,1,'RB Zero','t0.wav','/Music/t0.wav','/PIONEER/USBANLZ/P001/0001/ANLZ0000.DAT',124),track(2,1,'RB Due','t2.wav','/Contents/Art/t2.wav','',128)]
trows+= [track(100+i,1,'Fill %d'%i,'fill%d.mp3'%i,'/Contents/fill%d.mp3'%i,'',120) for i in range(20)]
pages={1:page(1,0,2,trows[:14]),2:page(2,0,3,trows[14:]),3:page(3,2,4,[artist(1,'DJ Pdb')]),4:page(4,7,5,[plt(0,0,10,True,'Club'),plt(10,1,11,False,'Sabato'),plt(0,2,12,False,'Warmup')]),5:page(5,8,6,[ent(2,1,11),ent(1,2,11),ent(1,1,12)])}
tables=[(0,0,1,2),(2,0,3,3),(7,0,4,4),(8,0,5,5)]
hdr=bytearray(PS); struct.pack_into('<IIIIIII',hdr,0,0,PS,len(tables),7,0,1,0)
for i,t in enumerate(tables): struct.pack_into('<IIII',hdr,28+i*16,*t)
open(U+'/PIONEER/rekordbox/export.pdb','wb').write(bytes(hdr)+b''.join(pages[i] for i in range(1,6)))
# ANLZ
bpm=float(sys.argv[1]) if len(sys.argv)>1 else 124
bl=60/bpm; n=64
pq=b'PQTZ'+struct.pack('>II',24,24+8*n)+struct.pack('>III',0,0x80000,n)+b''.join(struct.pack('>HHI',i%4+1,int(bpm*100),int(round((0.25+i*bl)*1000))) for i in range(n))
def pcpt(hc,ms): e=bytearray(56); e[0:4]=b'PCPT'; struct.pack_into('>III',e,4,28,56,hc); e[28]=1; struct.pack_into('>I',e,32,ms); return bytes(e)
def pcob(typ,ents): body=b''.join(ents); return b'PCOB'+struct.pack('>II',24,24+len(body))+struct.pack('>IHHI',typ,0,len(ents),0)+body
secs=pq+pcob(1,[pcpt(1,3000),pcpt(3,7500)])+pcob(0,[pcpt(0,20000),pcpt(0,9000)])
d=b'PMAI'+struct.pack('>II',28,28+len(secs))+bytes(16)+secs
open(U+'/PIONEER/USBANLZ/P001/0001/ANLZ0000.DAT','wb').write(d)
print('ok')
