const puppeteer=require('puppeteer-core');const path=require('path');
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
const p=await b.newPage(); await p.setViewport({width:1500,height:950});
await p.goto('file://'+path.resolve('dist/index.html'));
const inp=await p.$('#fileInput'); await inp.uploadFile(path.resolve('test/t0.wav'));
await p.waitForFunction(()=>__dj.lib.tracks.length===1&&__dj.lib.tracks[0].status==='pronto',{timeout:30000});
console.log(await p.evaluate(()=>{const bt=document.querySelector('#libBody tr button[data-act="A"]');const r=bt.getBoundingClientRect();const el=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return [JSON.stringify(r),el&&el.outerHTML.slice(0,100), document.querySelector('.bottom').getBoundingClientRect().height, innerHeight]}));
await p.screenshot({path:'test/dbg.png'});await b.close();})();
