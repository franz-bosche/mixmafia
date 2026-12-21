const puppeteer=require('puppeteer-core');const path=require('path');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mms'+Date.now(),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve('../dist/index.html'));
await (await p.$('#fileInput')).uploadFile(...[6,7].map(i=>path.resolve(`t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===2&&__dj.lib.tracks.every(t=>t.a),{timeout:60000});
for(const fx of ['slam','silence']){
 await p.evaluate(async()=>{__dj.Automix.stop();const {A,B}=__dj.decks;A.stop();B.stop();A.ch.resetAuto();B.ch.resetAuto();await A.load(__dj.lib.tracks[0],{force:true});await B.load(__dj.lib.tracks[1],{force:true});A.play();});
 await sleep(500);await p.evaluate(fx=>__dj.Automix.fxSwitch(fx),fx);
 await p.waitForFunction(()=>__dj.Automix.trans,{timeout:20000});
 const rows=await p.evaluate(async()=>{const tr=__dj.Automix.trans,c=__dj.ctx,out=[];const bd=tr.bd;const t0=tr.tStart;while(c.currentTime<t0+1.2){const {A,B}=__dj.decks;out.push([(c.currentTime-t0).toFixed(2),A.ch.level().toFixed(2),B.ch.level().toFixed(2)]);await new Promise(r=>setTimeout(r,90));}return {bd:bd.toFixed(2),out};});
 console.log(fx,'beat',rows.bd,rows.out.filter((_,i)=>i%2===0).map(r=>r.join('/')).join(' '));
 await sleep(4000);
}
console.log('ERRS',errs);await b.close();})();
