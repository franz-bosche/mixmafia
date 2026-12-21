const puppeteer=require('puppeteer-core');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mmo'+Date.now(),args:['--no-sandbox']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='warning'||m.type()==='error')console.log('C',m.text())});
await p.goto('http://localhost:8765/index.html');await sleep(1500);
console.log('box',await p.evaluate(()=>document.querySelector('#usbBox').textContent));
await p.evaluate(async()=>{const files=['Music/t0.wav','Music/t1.wav','Music/t3.wav','Contents/Art/t2.wav','Engine Library/Database2/m.db','PIONEER/rekordbox/export.pdb','PIONEER/USBANLZ/P001/0001/ANLZ0000.DAT'];
 const root=await (await navigator.storage.getDirectory()).getDirectoryHandle('MIXKEY',{create:true});
 for(const f of files){const parts=f.split('/');let d=root;for(const x of parts.slice(0,-1))d=await d.getDirectoryHandle(x,{create:true});const fh=await d.getFileHandle(parts.at(-1),{create:true});const w=await fh.createWritable();await w.write(await (await fetch('MIXKEY/'+encodeURI(f))).blob());await w.close();}
 __dj.Usb.saved=root;await new Promise(r=>setTimeout(r,10));});
await p.evaluate(async()=>{const root=await (await navigator.storage.getDirectory()).getDirectoryHandle('MIXKEY');await new Promise(r=>{const q=indexedDB.open('deckmind');q.onsuccess=()=>{const tx=q.result.transaction('meta','readwrite');tx.objectStore('meta').put(root,'__usbHandle');tx.oncomplete=r}});});
// riapertura: deve ricollegarsi da sola
await p.reload();await p.waitForFunction(()=>__dj.Usb.dev&&!__dj.Usb.busy,{timeout:30000});await sleep(500);
console.log(await p.evaluate(()=>JSON.stringify({box:document.querySelector('#usbBox').textContent,tracks:__dj.lib.tracks.map(t=>[t.name,t.usb,t.hot]),pl:__dj.Playlists.list.map(x=>x.name)})));
console.log('ERRS',errs);await b.close();})();
