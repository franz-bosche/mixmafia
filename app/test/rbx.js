const puppeteer=require('puppeteer-core');const path=require('path');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mmr'+Date.now(),args:['--no-sandbox']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve('dist/index.html'));
await (await p.$('#fileInput')).uploadFile(path.resolve('test/t0.wav'));
await p.waitForFunction(()=>__dj.lib.tracks.length===1&&__dj.lib.tracks[0].a,{timeout:90000});
await (await p.$('#rbInput')).uploadFile('/tmp/rbx/rb.xml');await sleep(1500);
await p.evaluate(()=>__dj.decks.A.load(__dj.lib.tracks[0],{force:true}));await sleep(800);
console.log(await p.evaluate(()=>{const t=__dj.lib.tracks[0],A=__dj.decks.A;return JSON.stringify({t:[t.title,t.hot,t.cue,t.grid],A:[A.a.bpm,A.a.firstBeat,A.cue],toast:document.querySelector('.toast').textContent})}));
// persistenza: ricarica pagina
await p.reload();await p.waitForFunction(()=>__dj.lib.tracks.length===1&&__dj.lib.tracks[0].grid!==undefined,{timeout:60000});await sleep(500);
console.log('dopo ricarica',await p.evaluate(()=>JSON.stringify([__dj.lib.tracks[0].cue,__dj.lib.tracks[0].grid])));
console.log('ERRS',errs);await b.close();})();
