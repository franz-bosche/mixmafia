import sqlite3, struct, zlib, os, sys
bpm0=float(sys.argv[1]); bpm1=float(sys.argv[2])
p='/tmp/eng/m.db'
if os.path.exists(p): os.remove(p)
c=sqlite3.connect(p)
c.executescript('''
CREATE TABLE Track ( id INTEGER PRIMARY KEY AUTOINCREMENT, playOrder INTEGER, length INTEGER, bpm INTEGER, year INTEGER, path TEXT, filename TEXT, bitrate INTEGER, bpmAnalyzed REAL, albumArtId INTEGER, fileBytes INTEGER, title TEXT, artist TEXT, album TEXT, genre TEXT, comment TEXT, CONSTRAINT C_path UNIQUE (path));
CREATE TABLE PerformanceData ( trackId INTEGER PRIMARY KEY, trackData BLOB, overviewWaveFormData BLOB, beatData BLOB, quickCues BLOB, loops BLOB, FOREIGN KEY (trackId) REFERENCES Track (id) ON DELETE CASCADE);
CREATE TABLE Playlist ( id INTEGER PRIMARY KEY, title TEXT, parentListId INTEGER, isPersisted BOOLEAN, nextListId INTEGER, lastEditTime DATETIME, isExplicitlyExported BOOLEAN);
CREATE TABLE PlaylistEntity ( id INTEGER PRIMARY KEY, listId INTEGER, trackId INTEGER, databaseUuid TEXT, nextEntityId INTEGER, membershipReference INTEGER);
''')
def q(b): return struct.pack('>I',len(b))+zlib.compress(b)
sr=44100.0
def td(): return q(struct.pack('>dqdi',sr,int(sr*60),0.5,3))
def cues(hot,main):
    b=struct.pack('>q',8)
    for i in range(8):
        lab=b'' if i>=len(hot) or hot[i] is None else ('Cue %d'%(i+1)).encode()
        pos=-1.0 if i>=len(hot) or hot[i] is None else hot[i]*sr
        b+=bytes([len(lab)])+lab+struct.pack('>d',pos)+bytes([255,200,50,50])
    b+=struct.pack('>d',main*sr)+b'\x01'+struct.pack('>d',main*sr)
    return q(b)
def beat(bpm,first):
    bl=60/bpm
    def mk(ms):
        out=struct.pack('>q',len(ms))
        for off,bn,nb in ms: out+=struct.pack('<dqii',off,bn,nb,0)
        return out
    ms=[(first*sr,0,64),((first+64*bl)*sr,64,0)]
    return q(struct.pack('>ddB',sr,sr*60,1)+mk([(0,0,10),(sr,1,0)])+mk(ms))
names=[]
for i in range(1500):
    fn='filler%04d.mp3'%i; names.append(fn)
    c.execute('INSERT INTO Track(path,filename,title,artist,bpm) VALUES(?,?,?,?,?)',('../Music/'+fn,fn,'Filler %d'%i,'X',120))
for fn,title,artist in [('t0.wav','Titolo Zero','Artista Engine'),('t1.wav','Titolo Uno','Altro')]:
    c.execute('INSERT INTO Track(path,filename,title,artist,bpm) VALUES(?,?,?,?,?)',('../Music/'+fn,fn,title,artist,120))
ids={r[1]:r[0] for r in c.execute('select id,filename from Track')}
pad=os.urandom(9000)
c.execute('INSERT INTO PerformanceData VALUES(?,?,?,?,?,?)',(ids['t0.wav'],td(),pad,beat(bpm0,0.37),cues([4.5,None,12.25,None,30],2.0),None))
c.execute('INSERT INTO PerformanceData VALUES(?,?,?,?,?,?)',(ids['t1.wav'],td(),pad,beat(bpm1,0.11),cues([None,8.0],0.0),None))
for i in range(50): c.execute('INSERT INTO PerformanceData VALUES(?,?,?,?,?,?)',(ids['filler%04d.mp3'%i],td(),os.urandom(3000),None,None,None))
c.execute("INSERT INTO Playlist VALUES(1,'Serate',0,1,0,0,0)")
c.execute("INSERT INTO Playlist VALUES(2,'Sabato',1,1,0,0,0)")
c.execute("INSERT INTO Playlist VALUES(3,'Vuota',0,1,0,0,0)")
# ordine: t1 -> filler5 -> t0 (inseriti in ordine diverso)
c.execute("INSERT INTO PlaylistEntity VALUES(10,2,?,'u',0,0)",(ids['t0.wav'],))
c.execute("INSERT INTO PlaylistEntity VALUES(11,2,?,'u',12,0)",(ids['t1.wav'],))
c.execute("INSERT INTO PlaylistEntity VALUES(12,2,?,'u',10,0)",(ids['filler0005.mp3'],))
c.commit(); c.close(); print(os.path.getsize(p))
