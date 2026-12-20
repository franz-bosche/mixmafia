const puppeteer=require('puppeteer-core');const path=require('path');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mmc'+Date.now(),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--window-size=1440,900'],defaultViewport:{width:1440,height:900}});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve('dist/index.html'));
await (await p.$('#fileInput')).uploadFile(...[0,1].map(i=>path.resolve(`test/t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===2&&__dj.lib.tracks.every(t=>t.status==='pronto'),{timeout:60000});
await p.evaluate(async()=>{await __dj.decks.A.load(__dj.lib.tracks[0]);await __dj.decks.B.load(__dj.lib.tracks[1]);const A=__dj.decks.A;A.play(undefined,A.buffer.duration-70);});
const seen=new Set();
for(let i=0;i<60;i++){await sleep(500);const s=await p.evaluate(()=>{const c=__dj.Coach;return c.el?c.why:'-'});seen.add(s);}
console.log('manual A only:',[...seen]);
// seg indicator moves
await p.click('[data-tab="fx"]');await sleep(700);
const ind=await p.evaluate(()=>{const i=document.querySelector('.tabs .seg-ind');const on=document.querySelector('.tabs button.on');return {tf:i.style.transform,on:on.offsetLeft,w:i.style.width}});
console.log('tab ind',JSON.stringify(ind));
await p.click('[data-tab="automix"]');
await p.evaluate(()=>{const A=__dj.decks.A;A.seek(15);__dj.Automix.start();});await sleep(800);
await p.click('[data-ent="intro"]');await sleep(150);
await p.screenshot({path:'test/seg_mid.png',clip:{x:1070,y:580,width:370,height:160}});
await sleep(800);
const e=await p.evaluate(()=>{const i=document.querySelector('#amState .seg-ind');const on=document.querySelector('#amState .seg button.on');return {tf:i&&i.style.transform,on:on&&on.offsetLeft}});
console.log('entry ind',JSON.stringify(e));
// suggestion with automix on
seen.clear();for(let i=0;i<40;i++){await sleep(500);seen.add(await p.evaluate(()=>__dj.Coach.el?__dj.Coach.why:'-'));}
console.log('automix:',[...seen]);
await p.screenshot({path:'test/coach.png'});
console.log('ERRS',errs);await p.evaluate(()=>{__dj.Automix.stop();__dj.decks.A.stop();__dj.decks.B.stop();});await b.close();})();
