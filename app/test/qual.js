const puppeteer=require('puppeteer-core');const path=require('path');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mmq'+Date.now(),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve('dist/index.html'));
await (await p.$('#fileInput')).uploadFile(...[0,1,2,3,4,5,6,7].map(i=>path.resolve(`test/t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===8&&__dj.lib.tracks.every(t=>t.a),{timeout:180000});
console.log(await p.evaluate(()=>__dj.lib.tracks.map(t=>{const a=t.a;return `${t.name} bpm ${a.bpm.toFixed(1)} key ${a.key.camelot} intro ${a.introEnd} drop ${__dj.Automix.dropOf(a)} mixIn ${a.mixIn} ff ${__dj.Automix.fourFloor(a).toFixed(2)} fast ${__dj.Automix.genreFast(a)}`}).join('\n')));
// piani con lunghezza automatica
console.log(await p.evaluate(async()=>{const T=__dj.lib.tracks,{A,B}=__dj.decks,out=[];document.querySelector('#amSwitch').value='bassswap';
 for(const [i,j] of [[0,1],[0,2],[1,0],[6,7],[3,4]]){await A.load(T[i],{force:true});await B.load(T[j],{force:true});const pl=__dj.Automix.makePlan(A,B,'smart');out.push(`${T[i].name}->${T[j].name} L ${pl.L} diff ${pl.diff.toFixed(3)} key ${pl.keyLabel} pace ${pl.pace} where ${pl.where} in ${pl.inBeat} drop ${pl.drop}`);}
 return out.join('\n')}));
// scambio bassi: valori a metà blend
await p.evaluate(async()=>{const T=__dj.lib.tracks,{A,B}=__dj.decks;await A.load(T[0],{force:true});await B.load(T[1],{force:true});A.play();document.querySelector('#amSwitch').value='bassswap';await __dj.Automix.fxSwitch('bassswap');});
await p.waitForFunction(()=>__dj.Automix.trans,{timeout:30000});
const r=await p.evaluate(async()=>{const tr=__dj.Automix.trans,c=__dj.ctx,half=tr.tStart+tr.L/2*tr.bd,out=[];while(c.currentTime<half+0.25){if(c.currentTime>half-0.25){const {A,B}=__dj.decks;out.push([(c.currentTime-half).toFixed(3),A.ch.autoLow.gain.value.toFixed(0),B.ch.autoLow.gain.value.toFixed(0),A.ch.autoMid.gain.value.toFixed(0),B.ch.autoMid.gain.value.toFixed(0)].join('/'))}await new Promise(r=>setTimeout(r,20));}return {L:tr.L,out}});
console.log('swap L',r.L,r.out.join(' '));console.log('stems',await p.evaluate(()=>[!!__dj.decks.A.ch.stems,!!__dj.decks.B.ch.stems]));
console.log('ERRS',errs);await b.close();})();
