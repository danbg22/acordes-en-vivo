// Simula el modo en vivo: cada 8 s se analiza la ventana (máx 75 s) y se re-decide la canción entera con song.feat
const fs=require('fs');const C=require(process.argv[2]);const dir=process.argv[3]||'hard';const meta=JSON.parse(fs.readFileSync(dir+'/truth.json'));
const ld=f=>{const b=fs.readFileSync(f);return new Float32Array(b.buffer,b.byteOffset,b.length/4);};const NOTES=C.NOTES,QI=C.QI;
const parse=c=>{const m=c.match(/^([A-G][#b]?)(.*)$/);let r=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'].indexOf(m[1]);if(r<0)r=['C','Db','D','D#','E','F','Gb','G','G#','A','A#','B'].indexOf(m[1]);return{r,q:QI[m[2]||'M']};};
const fam=q=>q<0?'N':C.QUAL[q].fam;
(async()=>{const agg=[];for(const noise of [0,0.08])for(const m of meta){const pre=`cache/${dir}_${m.name}_n${noise}`;const y=ld(pre+'.y'),post=ld(pre+'.post'),on=ld(pre+'.on'),sr=11025,fps=22050/256;
 // en vivo: retraso de captura desconocido → simulamos que el audio entra 0 s corrido (el ajuste fino lo hace el usuario)
 const song={feat:[],bpm:0,segs:[]},cache=process.env.CACHE?{}:null;let done=0;const N=y.length;const step=(+process.env.EVERY||8)*sr,WS=+process.env.WIN||75;
 for(let n=6*sr;;n=Math.min(N,n+step)){const fin=n>=N;let off=n-Math.min(n,WS*sr);if(process.env.ALIGN||process.env.CACHE)off=Math.floor(off/1024)*1024;const W=n-off,t0=off/sr;if(cache)cache.x0=off;
  const f0=Math.floor(t0*fps),notes={post:post.subarray(f0*88,Math.min(post.length,Math.ceil(n/sr*fps)*88)),on:on.subarray(f0*88,Math.min(on.length,Math.ceil(n/sr*fps)*88)),fps,shift:t0-f0/fps};
  const A=await C.analyze(y.subarray(off,n),sr,()=>{},Object.assign({notes,mix:0.6,bpmHint:(W/sr>=(+process.env.HM||0)&&song.bpm)||undefined,cache},JSON.parse(process.env.O||'{}')));
  const lo=t0+(off>0?6:0),hi=t0+W/sr-(fin?0:2);
  const nf=A.beatFeat.map(f=>({...f,s:t0+f.s,e:t0+f.e})).filter(f=>f.s>=lo&&f.s<hi);song.feat=song.feat.filter(f=>f.s<lo||f.s>=hi).concat(nf).sort((a,b)=>a.s-b.s);
  if(W/sr<(+process.env.HM||0))song.bpm=A.bpm;else if(!song.bpm||Math.abs(Math.log2(A.bpm/song.bpm))<0.3)song.bpm=song.bpm?song.bpm*0.8+A.bpm*0.2:A.bpm;
  if(fin)break;}
 const sm=C.repeatSmooth(song.feat,song.feat.some(x=>x.off)?16:8);let segs=C.decodeBeats(sm,null,{});const key=C.keyFromChords(segs);segs=C.decodeBeats(sm,key,{dia:0.07,penOff:+process.env.PO||undefined,pen:+process.env.PEN||undefined});
 const truth=m.truth,end=Math.min(N/sr,truth[truth.length-1][1]);let tot=0,mm=0;
 for(let t=0.05;t<end;t+=0.05){const g=truth.find(x=>t>=x[0]&&t<x[1]);if(!g)continue;const T=parse(g[2]);const s=segs.find(x=>t>=x.start&&t<x.end);tot++;if(s&&s.root===T.r&&fam(s.q)===fam(T.q))mm++;}
 const ch=segs.slice(1).map(s=>s.start),errs=[];truth.slice(1).forEach((g,i)=>{if(g[2]!==truth[i][2])errs.push(Math.min(...ch.map(c=>Math.abs(c-g[0]))));});
 agg.push({ex:Math.max(0,ch.length-errs.length)/errs.length,mm:mm/tot,h25:errs.filter(e=>e<0.25).length/errs.length,h10:errs.filter(e=>e<0.1).length/errs.length});}
 const a=k=>(agg.reduce((s,r)=>s+r[k],0)/agg.length*100).toFixed(1);console.log(process.env.O||'',dir,'acc',a('mm'),'<0.1',a('h10'),'<0.25',a('h25'),'extra',a('ex'));})();
