// accuratezza dell'analisi sui brani generati (verità in /tmp/gen/truth.json)
const fs=require('fs');const A=require('../src/analysis.js');
const DIR=process.argv[2]||'/tmp/gen';const T=JSON.parse(fs.readFileSync(DIR+'/truth.json'));
const src=fs.readFileSync(__dirname+'/../src/app.js','utf8');const m=src.match(/  dropOf\(b\) \{[\s\S]*?\n  \},/)[0];
const Auto=eval('({'+m+'})');
function readWav(f){const b=fs.readFileSync(f);const sr=b.readUInt32LE(24);const ch=b.readUInt16LE(22);let o=12;while(o<b.length-8&&b.toString('ascii',o,o+4)!=='data')o+=8+b.readUInt32LE(o+4);const d=b.subarray(o+8,o+8+Math.min(b.readUInt32LE(o+4),b.length-o-8));const n=Math.floor(d.length/2/ch);const x=new Float32Array(n);for(let i=0;i<n;i++){let s=0;for(let c=0;c<ch;c++)s+=d.readInt16LE((i*ch+c)*2);x[i]=s/ch/32768;}return{x,sr};}
let tot=0;
for(const t of T){const {x,sr}=readWav(`${DIR}/${t.name}.wav`);const t0=Date.now();const r=A.analyze(x,sr);const ms=Date.now()-t0;tot+=ms;
 let eb=t.bpm;while(eb<80)eb*=2;while(eb>=160)eb/=2;const half=r.bpm<eb*0.75?2:1;const bl=60/(eb/half);const ef=t.first%bl;const dF=((r.firstBeat-ef)%bl+bl)%bl;const fErr=Math.min(dF,bl-dF)*1000;
 // drop: in beat dell'analisi (stessa griglia se firstBeat coincide)
 const off=Math.round((t.first-r.firstBeat)/r.beatLen);const expDrop=t.drop*(eb/t.bpm)/half+off;
 const d=Auto.dropOf(r);
 console.log(t.name.padEnd(7),`bpm ${r.bpm.toFixed(2)}/${t.bpm}`,`fase ${fErr.toFixed(1)}ms`,`key ${r.key.name}/${t.key}`,`intro ${r.introEnd} drop ${d} atteso ${expDrop}`,`${ms}ms`);}
console.log('totale',tot,'ms');
