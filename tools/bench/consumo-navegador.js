// Mide el consumo real de la página en Chromium mientras "Escucha" la demo larga (≈4 min) durante S segundos.
// Uso: (sirve el repo en :8000) node tools/bench/consumo-navegador.js [segundos] [url]
const {chromium}=require('playwright');
const S=+(process.argv[2]||90),URL=process.argv[3]||'http://localhost:8000/index.html';
(async()=>{const b=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required','--enable-unsafe-swiftshader']});
  const p=await b.newPage();const cdp=await p.context().newCDPSession(p);await cdp.send('Performance.enable');
  await p.goto(URL);if(process.env.SAVER){await p.evaluate(v=>localStorage.setItem('acv-saver',v),process.env.SAVER);await p.reload();}await p.waitForTimeout(1500);
  await p.evaluate(()=>{const o=window.demoSong,base=['C','G','Am','F','C','G','F','C','Am','F','C','G','Dm','G7','C','C'],sp=[];for(let i=0;i<6;i++)sp.push(...base);window.demoSong=(sr)=>o(sr,sp,96);});
  await p.click('#ldemo');await p.waitForTimeout(3000);
  const m=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
  const a=await m();await p.waitForTimeout(S*1000);const z=await m();
  const d=k=>z[k]-a[k];
  const info=await p.evaluate(()=>({ear:typeof Ear!=='undefined'?{failed:!!Ear.failed,slow:!!Ear.slow,bp:!!Ear.bp}:null,segs:window.__acv?window.__acv().song.segs.length:0,saver:document.getElementById('lsaverMsg')?document.getElementById('lsaverMsg').textContent.slice(0,40):null}));
  console.log(JSON.stringify({segundos:S,cpu_tareas_pct:+(d('TaskDuration')/S*100).toFixed(1),js_pct:+(d('ScriptDuration')/S*100).toFixed(1),layout_ms:+(d('LayoutDuration')*1000).toFixed(0),estilos_ms:+(d('RecalcStyleDuration')*1000).toFixed(0),layouts:d('LayoutCount'),...info}));
  await b.close();})();
