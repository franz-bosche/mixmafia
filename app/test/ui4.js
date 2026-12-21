const puppeteer=require('puppeteer-core');const path=require('path');
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/u4'+Date.now(),args:['--no-sandbox'],defaultViewport:{width:1440,height:900,deviceScaleFactor:1}});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve('../dist/index.html'));await new Promise(r=>setTimeout(r,1500));
const q1=await p.evaluate(()=>{const q=document.querySelector('#quantize');const a=[q.checked,q.className];q.click();return a.concat([q.checked,q.className,localStorage.mmQuantize])});
await p.evaluate(()=>document.querySelector('#quantize').click());
await p.screenshot({path:'hdr4.png',clip:{x:0,y:0,width:1440,height:70}});
await p.click('#settingsBtn');await new Promise(r=>setTimeout(r,600));await p.screenshot({path:'st4.png'});
await p.click('[data-sec="logo"]');await new Promise(r=>setTimeout(r,500));await p.screenshot({path:'st4logo.png'});
await p.click('#settings .st-close');await new Promise(r=>setTimeout(r,400));
const stOpen=await p.evaluate(()=>getComputedStyle(document.querySelector('#settings')).display);
// requests panel
const rq=await p.evaluate(()=>{const t=[...document.querySelectorAll('button,.tab')].find(x=>/richiest/i.test(x.title||x.textContent||''));if(t)t.click();return !!t});
await new Promise(r=>setTimeout(r,500));
const r2=await p.evaluate(()=>{const i=document.querySelector('[data-rq] input, input[data-rq], #rqTitle, .rq input');const x=document.querySelector('[data-rq="close"]');return {inp:!!i,x:!!x,xv:x&&x.offsetParent!==null}});
await p.screenshot({path:'rq4.png'});
console.log(JSON.stringify({q1,stOpen,rq,r2,errs}));await b.close();})();
