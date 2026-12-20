const puppeteer=require('puppeteer-core');const path=require('path');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function run(_,pair,style){const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mmi'+Date.now(),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required'],defaultViewport:{width:1440,height:900}});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve('../dist/index.html'));
await (await p.$('#fileInput')).uploadFile(...pair.map(i=>path.resolve(`t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===2&&__dj.lib.tracks.every(t=>t.status==='pronto'),{timeout:60000});
await p.evaluate(async(style)=>{document.querySelector('#amSwitch').value=style;await __dj.decks.A.load(__dj.lib.tracks[0]);await __dj.decks.B.load(__dj.lib.tracks[1]);await __dj.Automix.start();},style);
await sleep(400);
const pl=await p.evaluate(()=>{__dj.Automix.mixNow();const x=__dj.Automix.plan;return {ib:x.ib,inBeat:x.inBeat,style:x.style,R:x.R,diff:x.diff.toFixed(3)}});
await p.waitForFunction(()=>__dj.Automix.trans&&__dj.ctx.currentTime>__dj.Automix.trans.tStart+6,{timeout:40000});
await p.screenshot({path:'hud_'+style+'.png',clip:{x:0,y:40,width:1440,height:160}});
const mid=await p.evaluate(()=>{const t=__dj.Automix.trans,A=t.O,B=t.I;return {style:t.style,Amid:A.ch.autoMid.gain.value.toFixed(1),Bmid:B.ch.autoMid.gain.value.toFixed(1),stA:[A.ch.stemV,A.ch.stemI],stB:[B.ch.stemV,B.ch.stemI],hud:document.querySelector('#mixHud').innerText,Ap:A.playing,Bp:B.playing,Bbeat:B.beatOf(B.pos).toFixed(1),Brate:B.rate.toFixed(3),Arate:A.rate.toFixed(3),Again:A.ch.autoGain.gain.value.toFixed(2),Ahp:Math.round(A.ch.autoHP.frequency.value),overlapSec:(t.tEnd-t.tStart).toFixed(1)}});
await p.waitForFunction(()=>!__dj.Automix.trans,{timeout:90000});
await sleep(6000);
const end=await p.evaluate(()=>{const A=__dj.decks.A,B=__dj.decks.B;return {stA:[A.ch.stemV,A.ch.stemI],stB:[B.ch.stemV,B.ch.stemI],hudHidden:document.querySelector('#mixHud').hidden,lead:__dj.Automix.lead.id,Ap:A.playing,Arate:A.rate.toFixed(3),Bbeat:B.beatOf(B.pos).toFixed(1),Brate:B.rate.toFixed(3),introEnd:B.a.introEnd}});
console.log(pair.join('→'),style,JSON.stringify(pl),'\n  mid',JSON.stringify(mid),'\n  end',JSON.stringify(end),'ERRS',errs);
await p.evaluate(()=>{__dj.Automix.stop();__dj.decks.A.stop();__dj.decks.B.stop();});await b.close();}
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mmi'+Date.now(),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
await run(b,[0,1],'eqblend');await run(b,[0,1],'vocalswap');await b.close();})();
