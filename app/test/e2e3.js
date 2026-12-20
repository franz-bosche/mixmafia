const puppeteer=require('puppeteer-core');const path=require('path');
(async()=>{
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--autoplay-policy=no-user-gesture-required','--no-sandbox']});
const p=await b.newPage(); await p.setViewport({width:1500,height:950});
const errs=[];p.on('pageerror',e=>errs.push('PAGEERR '+e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.goto('file://'+path.resolve('../dist/index.html'));
const inp=await p.$('#fileInput'); await inp.uploadFile(...[6,7].map(i=>path.resolve(`t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===2&&__dj.lib.tracks.every(t=>t.status==='pronto'),{timeout:60000});
await p.click('#libBody tr:nth-child(1) button[data-act="A"]'); await p.click('#libBody tr:nth-child(2) button[data-act="B"]');
await p.waitForFunction(()=>__dj.decks.A.a&&__dj.decks.B.a);
await p.click('#deckA .title'); await p.keyboard.press('Space'); await new Promise(r=>setTimeout(r,800));
console.log('space playing A', await p.evaluate(()=>__dj.decks.A.playing));
await p.select('#amLen','16');
await p.click('#amToggle'); await new Promise(r=>setTimeout(r,800));
const info=await p.evaluate(()=>{const am=__dj.Automix,pl=am.plan,O=am.lead;const r={lead:O.id,cur:O.beatOf(O.pos).toFixed(1),m:pl.m,R:pl.R,L:pl.L,where:pl.where,style:pl.style,meet:pl.meet.toFixed(1),ratio:pl.ratio.toFixed(3),rO:pl.rO.toFixed(3)};O.seek(O.posOfBeat(pl.m-pl.R-4));return r});
console.log('plan',info);
for(let i=0;i<9;i++){await new Promise(r=>setTimeout(r,2000));
 console.log(await p.evaluate((info)=>{const am=__dj.Automix,tr=am.trans;if(!tr)return 'notrans lead '+am.lead.id+' rate '+am.lead.rate.toFixed(3);const O=tr.O,I=tr.I;const fo=O.beatOf(O.pos),fi=I.beatOf(I.pos);return `O ${O.effBpm().toFixed(1)} I ${I.playing?I.effBpm().toFixed(1):'-'} dO ${(fo-info.m).toFixed(2)} dI ${(fi-am.trans?.I&&0||fi).toFixed(2)} gI ${I.ch.autoGain.gain.value.toFixed(2)} gO ${O.ch.autoGain.gain.value.toFixed(2)} echo ${O.ch.echoSend.gain.value.toFixed(2)}`},info));}
console.log(await p.evaluate(()=>document.getElementById('amState').innerText));
await p.click('#libBody tr:nth-child(1) button[data-act="M"]');await new Promise(r=>setTimeout(r,300));
console.log(await p.evaluate(()=>document.getElementById('mashList').innerText.replace(/\s+/g,' ')));
console.log('ERRS',errs);await b.close();})();
