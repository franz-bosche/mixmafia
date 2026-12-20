const puppeteer=require('puppeteer-core');const path=require('path');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mms'+Date.now(),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve('dist/index.html'));
await (await p.$('#fileInput')).uploadFile(...[0,1].map(i=>path.resolve(`test/t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===2&&__dj.lib.tracks.every(t=>t.status==='pronto'),{timeout:60000});
await p.evaluate(async()=>{await __dj.decks.A.load(__dj.lib.tracks[0]);await __dj.decks.B.load(__dj.lib.tracks[1]);__dj.decks.A.play(undefined,40);});
await sleep(1500);
// mix manuale: B parte, abbasso i bassi di A, poi A si ferma
for(let k=0;k<2;k++){
 await p.evaluate(()=>{__dj.decks.B.play(undefined,10);});await sleep(1500);
 await p.evaluate(()=>{const k=document.querySelector('.ch[data-ch="A"] .knob[data-k="low"]');k.dataset.v=-1;k.dispatchEvent(new PointerEvent('pointerdown'));});
 // usa l'API diretta
 await p.evaluate(()=>{__dj.SetMemory.note('A','low',-1);});await sleep(2000);
 await p.evaluate(()=>{__dj.decks.A.stop();});await sleep(2500);
 console.log('after mix',k+1,JSON.stringify(__dj_data=await p.evaluate(()=>__dj.SetMemory.data)), await p.evaluate(()=>document.querySelector('#amLearnInfo').textContent));
 await p.evaluate(()=>{__dj.decks.A.play(undefined,40);__dj.decks.B.stop();});await sleep(1500);
}
const picks=await p.evaluate(()=>{const c={};for(let i=0;i<200;i++){const s=__dj.Automix.chooseStyle('random',0.03,false,false);c[s]=(c[s]||0)+1;}return c;});
console.log('picks',JSON.stringify(picks));
console.log('ERRS',errs);await p.evaluate(()=>{__dj.decks.A.stop();__dj.decks.B.stop();});await b.close();})();
