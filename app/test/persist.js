const puppeteer=require('puppeteer-core');const path=require('path');
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mmprof'+Date.now(),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();await p.setViewport({width:1440,height:900});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve('../dist/index.html'));
const inp=await p.$('#fileInput'); await inp.uploadFile(...[0,1,2,3,5,6,7].map(i=>path.resolve(`t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===7&&__dj.lib.tracks.every(t=>t.status==='pronto'),{timeout:90000});
await new Promise(r=>setTimeout(r,800));
await p.reload();
await p.waitForFunction(()=>__dj.lib.tracks.length===7&&__dj.lib.tracks.every(t=>t.status==='pronto'),{timeout:30000});
console.log('after reload', await p.evaluate(()=>__dj.lib.tracks.map(t=>t.title+':'+t.a.bpm).join(', ')));
// play a restored track
await p.evaluate(async()=>{await __dj.decks.A.load(__dj.lib.tracks[0]);__dj.decks.A.play();});
await new Promise(r=>setTimeout(r,800));
console.log('A playing', await p.evaluate(()=>__dj.decks.A.playing&&__dj.decks.A.buffer.duration.toFixed(1)));
await p.click('#libBody tr[data-id="1"] button[data-act="M"]');
await new Promise(r=>setTimeout(r,400));
await p.screenshot({path:'abbina.png'});
await p.click('[data-mf="armonico"]');await new Promise(r=>setTimeout(r,300));
console.log('armonico rows', await p.evaluate(()=>document.querySelectorAll('#mashList .sug').length), await p.evaluate(()=>document.querySelector('.mexpl').textContent));
// remove
await p.click('#libBody tr[data-id="7"] button[data-act="X"]');await new Promise(r=>setTimeout(r,300));
await p.evaluate(()=>__dj.decks.A.stop());await p.reload();await new Promise(r=>setTimeout(r,2500));
console.log('after remove+reload', await p.evaluate(()=>__dj.lib.tracks.length));
console.log('ERRS',errs);await b.close();})();
