const puppeteer=require('puppeteer-core');const path=require('path');
(async()=>{
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--autoplay-policy=no-user-gesture-required','--no-sandbox']});
const p=await b.newPage(); await p.setViewport({width:1500,height:950});
const errs=[];p.on('pageerror',e=>errs.push('PAGEERR '+e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.goto('file://'+path.resolve('dist/index.html'));
const inp=await p.$('#fileInput'); await inp.uploadFile(...[5,0].map(i=>path.resolve(`test/t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===2&&__dj.lib.tracks.every(t=>t.status==='pronto'),{timeout:60000});
await p.select('#amLen','16');
await p.evaluate(()=>{__dj.lib.tracks.forEach(t=>__dj.Automix.add(t));});
await p.click('#amToggle'); await new Promise(r=>setTimeout(r,2000));
const info=await p.evaluate(()=>{const am=__dj.Automix,O=am.lead;const pl=am.plan;O.seek(O.posOfBeat(pl.m-6));return {lead:O.id,m:pl.m,L:pl.L,inBeat:pl.inBeat,ratio:pl.ratio,synced:pl.synced}});
console.log('plan',info);
for(let i=0;i<4;i++){ await new Promise(r=>setTimeout(r,2500));
console.log('t', await p.evaluate((info)=>{const am=__dj.Automix;const tr=am.trans;if(!tr)return 'none';const O=tr.O,I=tr.I;const bo=O.beatOf(O.pos)-info.m,bi=I.beatOf(I.pos)-info.inBeat;return {dO:bo.toFixed(3),dI:bi.toFixed(3),bpmO:O.effBpm().toFixed(2),bpmI:I.effBpm().toFixed(2),gI:I.ch.autoGain.gain.value.toFixed(2),gO:O.ch.autoGain.gain.value.toFixed(2),lowO:O.ch.autoLow.gain.value.toFixed(0),lowI:I.ch.autoLow.gain.value.toFixed(0)}},info));
if(i==1) await p.screenshot({path:'test/shot3.png'});}
await new Promise(r=>setTimeout(r,3000));
console.log('after', await p.evaluate(()=>{const am=__dj.Automix;return {lead:am.lead.id,trans:!!am.trans,rate:am.lead.rate.toFixed(4),bpm:am.lead.effBpm().toFixed(2),state:document.getElementById('amState').innerText}}));
console.log('ERRS',errs);await b.close();})();
