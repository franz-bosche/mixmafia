const puppeteer=require('puppeteer-core');const path=require('path');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.goto('file://'+path.resolve('../dist/index.html'));
const inp=await p.$('#fileInput'); await inp.uploadFile(...[6,7].map(i=>path.resolve(`t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===2&&__dj.lib.tracks.every(t=>t.status==='pronto'),{timeout:60000});
const styles=process.argv.slice(2).length?process.argv.slice(2):['looproll','bassswap','xfilter','breakdown','roll','echo','brake','tapestop','backspin','scratch','filter','reverb'];
for(const fx of styles){
 await p.evaluate(async()=>{__dj.Automix.stop();const {A,B}=__dj.decks;A.stop();B.stop();A.ch.resetAuto();B.ch.resetAuto();A.rateNow=1;A.setRate(1);await A.load(__dj.lib.tracks[0],{force:true});await B.load(__dj.lib.tracks[1],{force:true});A.seek?A.seek(A.a.beatLen*64):0;A.play();});
 await sleep(600);
 await p.evaluate((fx)=>__dj.Automix.fxSwitch(fx),fx);
 let atDrop=null,maxOrate=1,t0=Date.now(),trSeen=false;
 while(Date.now()-t0<70000){
  const s=await p.evaluate(()=>{const {A,B}=__dj.decks,am=__dj.Automix,tr=am.trans;return {on:am.on,tr:!!tr,past:tr?__dj.ctx.currentTime>=tr.tStart:false,Ar:A.rate,Br:B.rate,Bp:B.playing,Ap:A.playing,lvA:A.ch.level(),lvB:B.ch.level()}}).catch(e=>({err:e.message}));
  if(s.err){errs.push(s.err);break;}
  if(s.tr)trSeen=true; maxOrate=Math.max(maxOrate,s.Ar);
  if(s.past&&!atDrop)atDrop=s;
  if(trSeen&&!s.on)break; await sleep(100);
 }
 const dur=((Date.now()-t0)/1000).toFixed(1);
 await sleep(4500);
 const end=await p.evaluate(()=>{const {A,B}=__dj.decks;return {Arate:A.rate.toFixed(3),Aplaying:A.playing,Brate:B.rate.toFixed(3),Bplaying:B.playing,Bbpm:B.effBpm().toFixed(1)}});
 console.log(fx.padEnd(10),'dur',dur,'drop: Brate',atDrop?atDrop.Br.toFixed(3):'-','lvB',atDrop?atDrop.lvB.toFixed(2):'-','| maxArate',maxOrate.toFixed(3),'| end',JSON.stringify(end));
}
console.log('ERRS',errs);await b.close();})();
