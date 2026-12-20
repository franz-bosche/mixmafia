const puppeteer=require('puppeteer-core');const path=require('path');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mmr'+Date.now(),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve('../dist/index.html'));
const inp=await p.$('#fileInput'); await inp.uploadFile(...[7,6].map(i=>path.resolve(`t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===2&&__dj.lib.tracks.every(t=>t.status==='pronto'),{timeout:60000});
const sw=process.argv[2]||'random';
console.log('breaks t7', await p.evaluate(()=>{const a=__dj.lib.tracks[0].a;return JSON.stringify(__dj.Automix.breaks(a,a.introEnd))+' nBeats '+a.nBeats+' introEnd '+a.introEnd}));
await p.evaluate(async(sw)=>{document.querySelector('#amSwitch').value=sw;document.querySelector('#amPoint').value='break';
 // simula bassi sempre presenti sul brano da 140
 const a=__dj.lib.tracks[0].a; a.lowBeats=a.lowBeats.map(()=>200);
 await __dj.decks.A.load(__dj.lib.tracks[0],{force:true}); __dj.Automix.add(__dj.lib.tracks[1]); await __dj.Automix.start();
 // timer lento come in una scheda in background
 clearInterval(__dj.Automix.timer); __dj.Automix.timer=setInterval(()=>__dj.Automix.tick(),1000);},sw);
await sleep(300);
const pl=await p.evaluate(()=>{const pl=__dj.Automix.plan,A=__dj.decks.A;return pl&&{where:pl.where,style:pl.style,m:pl.m,secsAway:((A.timeAtPos(A.posOfBeat(pl.m))-__dj.ctx.currentTime)).toFixed(1)}});
console.log('plan',JSON.stringify(pl));
let t0=Date.now(),drop=null,seen=false,maxIr=0;
while(Date.now()-t0<90000){const s=await p.evaluate(()=>{const am=__dj.Automix,tr=am.trans,{A,B}=__dj.decks;return {tr:!!tr,past:tr?__dj.ctx.currentTime>=tr.tStart:false,Ar:A.rate,Br:B.rate,lead:am.lead&&am.lead.id,style:tr&&tr.style}});
 if(s.tr){seen=true; if(s.past&&!drop)drop=s;} if(seen) maxIr=Math.max(maxIr,s.Br);
 if(seen&&!s.tr)break; await sleep(100);}
await sleep(4500);
const end=await p.evaluate(()=>{const {A,B}=__dj.decks;return {lead:__dj.Automix.lead.id,Arate:A.rate.toFixed(3),Aplaying:A.playing,Brate:B.rate.toFixed(3),Bplaying:B.playing}});
console.log('switch after',((Date.now()-t0)/1000).toFixed(1),'s; drop',JSON.stringify(drop),'maxBrate',maxIr.toFixed(3),'end',JSON.stringify(end));
console.log('ERRS',errs);await b.close();})();
