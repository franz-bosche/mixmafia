const puppeteer=require('puppeteer-core');const path=require('path');
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();p.on('console',m=>console.log('C',m.type(),m.text()));p.on('pageerror',e=>console.log('E',e.message));
await p.goto('file://'+path.resolve('../dist/index.html'));await new Promise(r=>setTimeout(r,2000));
console.log(await p.evaluate(async()=>{return [!!__dj.decks.A.ch.stems]}));await b.close();})();
