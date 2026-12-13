// Mide cuánto trabajo de CPU hace el repaso fino del modo en vivo a lo largo de una canción de ~4 min.
// Uso: node tools/bench/consumo.js [ruta/core.js] [ventana_s] [cada_s]
// Simula lo que hace live.js: cada N s analiza la ventana reciente (máx. W s) y vuelve a decidir toda la canción.
const C=require(require('path').resolve(process.argv[2]||'src/core.js'));
const W_S=+(process.argv[3]||75),EVERY=+(process.argv[4]||8);
const base=['C','G','Am','F','C','G','F','C','Am','F','C','G','Dm','G7','C','C'];
const spec=[];for(let i=0;i<6;i++)spec.push(...base);
(async()=>{const d=C.demoSong(22050,spec,96),x=d.x,sr=11025,y=new Float32Array(x.length>>1);for(let i=0;i<y.length;i++)y[i]=(x[2*i]+x[2*i+1])/2;
  const N=y.length,dur=N/sr,cache=process.env.NOCACHE?null:{};let feat=[],bpm=0,tA=0,tR=0,k=0,lastR=0,lastA=0;
  for(let n=6*sr;;n=Math.min(N,n+EVERY*sr)){const fin=n>=N,off=Math.floor((n-Math.min(n,W_S*sr))/1024)*1024,W=n-off,t0=off/sr;if(cache)cache.x0=off;
    let a=performance.now();const A=await C.analyze(y.subarray(off,n),sr,()=>{},{bpmHint:(W>=25*sr&&bpm)||undefined,cache});lastA=performance.now()-a;tA+=lastA;
    const lo=t0+(off>0?6:0),hi=t0+W/sr-(fin?0:2);
    feat=feat.filter(f=>f.s<lo||f.s>=hi).concat(A.beatFeat.map(f=>({...f,s:t0+f.s,e:t0+f.e})).filter(f=>f.s>=lo&&f.s<hi)).sort((p,q)=>p.s-q.s);
    if(W<25*sr)bpm=A.bpm;else if(!bpm||Math.abs(Math.log2(A.bpm/bpm))<0.3)bpm=bpm?bpm*0.8+A.bpm*0.2:A.bpm;
    a=performance.now();const sm=C.repeatSmooth(feat,feat.some(f=>f.off)?16:8);var segs=C.decodeBeats(sm,null,{});lastR=performance.now()-a;tR+=lastR;k++;
    if(fin)break;}
  const spb=60/96;let ok=0;spec.forEach((c,i)=>{const t=(i*4+2)*spb,s=segs.find(g=>t>=g.start&&t<g.end);if(s&&C.chordName(s.root,s.q).replace('7','')===c.replace('7',''))ok++;});
  console.log(`canción ${dur.toFixed(0)} s, ventana ${W_S} s cada ${EVERY} s: ${k} repasos`);
  console.log(`  análisis: ${tA.toFixed(0)} ms en total (último ${lastA.toFixed(0)} ms)`);
  console.log(`  re-decisión de toda la canción: ${tR.toFixed(0)} ms en total (último ${lastR.toFixed(0)} ms, ${feat.length} medios pulsos)`);
  console.log(`  CPU total ${(tA+tR).toFixed(0)} ms = ${((tA+tR)/dur/10).toFixed(2)} % de un núcleo durante la canción | acordes ${ok}/${spec.length}`);
})();
