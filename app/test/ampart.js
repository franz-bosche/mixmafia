const puppeteer=require('puppeteer-core');const path=require('path');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mmp'+Date.now(),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve('dist/index.html'));
await (await p.$('#fileInput')).uploadFile(...[0,1,2,3].map(i=>path.resolve(`test/t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===4&&__dj.lib.tracks.every(t=>t.a),{timeout:120000});
const st=()=>p.evaluate(()=>{const am=__dj.Automix;return JSON.stringify({A:__dj.decks.A.track&&__dj.decks.A.track.name,B:__dj.decks.B.track&&__dj.decks.B.track.name,lead:am.lead&&am.lead.id,plan:am.plan&&[am.plan.style,am.plan.pace,am.plan.where],trans:!!am.trans,msg:(document.querySelector('#amState .am-msg')||{}).textContent})});
const waitMix=async()=>{await p.evaluate(()=>__dj.Automix.mixNow());await p.waitForFunction(()=>__dj.Automix.trans,{timeout:20000});await p.waitForFunction(()=>!__dj.Automix.trans,{timeout:40000});await sleep(1500);};
for(const mode of ['completo','parziale']){
 await p.evaluate(async(mode)=>{const am=__dj.Automix;am.stop();am.played.clear();am.lastOut=null;const {A,B}=__dj.decks;A.stop();B.stop();const ck=document.querySelector('#amAuto');ck.checked=mode==='completo';ck.onchange();const T=__dj.lib.tracks;await A.load(T[0],{force:true});await B.load(T[1],{force:true});A.play();await am.start();},mode);
 await sleep(800);console.log(mode,'start',await st());
 await waitMix();console.log(mode,'dopo 1',await st());
 if(mode==='parziale'){
  await p.evaluate(async()=>{await __dj.decks.A.load(__dj.lib.tracks[2],{force:true})});await sleep(800);
  console.log(mode,'caricato a mano',await st());
  await waitMix();console.log(mode,'dopo 2',await st());
 } else { await waitMix();console.log(mode,'dopo 2',await st()); }
}
console.log('ERRS',errs);await b.close();})();
