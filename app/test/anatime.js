// tempo di analisi della libreria nel browser (cartella di wav)
const puppeteer=require('puppeteer-core');const path=require('path');const fs=require('fs');
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mma'+Date.now(),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve(__dirname,'../dist/index.html'));
const DIR=process.argv[2]||'/tmp/sim';const files=fs.readdirSync(DIR).filter(f=>f.endsWith('.wav')).map(f=>path.join(DIR,f));
const t0=Date.now();await (await p.$('#fileInput')).uploadFile(...files);
await p.waitForFunction(n=>__dj.lib.tracks.length===n&&__dj.lib.tracks.every(t=>t.status==='pronto'||t.status==='errore'),{timeout:300000,polling:200},files.length);
const r=await p.evaluate(()=>__dj.lib.tracks.map(t=>t.name+' '+(t.a?t.a.bpm:'ERR')).join(' | '));
console.log(files.length,'brani in',((Date.now()-t0)/1000).toFixed(1),'s');console.log(r);console.log('ERRS',errs);await b.close();})();
