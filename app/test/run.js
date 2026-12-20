const fs=require('fs'); const A=require('../src/analysis.js');
const cases=[[124,9,true,0.37],[128,0,false,0.0],[174,2,true,1.1],[90,7,false,0.12],[140,5,true,0.5],[122.5,11,true,0.2]];
function readWav(f){const b=fs.readFileSync(f);const sr=b.readUInt32LE(24);const d=b.subarray(44);const x=new Float32Array(d.length/2);for(let i=0;i<x.length;i++)x[i]=d.readInt16LE(i*2)/32768;return{x,sr};}
cases.forEach((c,i)=>{const {x,sr}=readWav(`t${i}.wav`);const t0=Date.now();const r=A.analyze(x,sr);
 const bl=60/c[0];let expBpm=c[0];while(expBpm>=160)expBpm/=2;const ebl=60/expBpm;const fb=c[3]%ebl;const idx=Math.round((c[3]-fb)/ebl);
 const k=A.keyName(c[1],c[2]);
 console.log(i,`bpm ${r.bpm.toFixed(2)} (exp ${expBpm})`,`first ${r.firstBeat.toFixed(3)} (exp ${fb.toFixed(3)})`,`bar ${r.barOffset} phrase ${r.phraseOffset} (exp idx ${idx%4}/${idx%32})`,`key ${r.key.name} ${r.key.camelot} (exp ${k}) conf ${r.key.confidence.toFixed(2)}`,`intro ${r.introEnd} outro ${r.outroStart} mixIn ${r.mixIn} energy ${r.energy}`, (Date.now()-t0)+'ms');});
