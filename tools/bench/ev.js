// Evalúa una versión de core.js: pulso (F-measure ±70 ms), acordes, fronteras
const fs=require('fs');const corePath=process.argv[2]||require('path').join(__dirname,'../../src/core.js');const C=require(corePath);
const optName=process.argv[3]||'base';const dir=process.argv[4]||'bench';
const meta=JSON.parse(fs.readFileSync(dir+'/truth.json'));const NOTES=C.NOTES,QI=C.QI;
const parse=c=>{const m=c.match(/^([A-G][#b]?)(.*)$/);let r=NOTES.indexOf(m[1]);if(r<0)r=['C','Db','D','D#','E','F','Gb','G','G#','A','A#','B'].indexOf(m[1]);if(r<0)r=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'].indexOf(m[1]);return{r,q:QI[m[2]||'M']};};
const fam=q=>q<0?'N':C.QUAL[q].fam;const ld=f=>{const b=fs.readFileSync(f);return new Float32Array(b.buffer,b.byteOffset,b.length/4);};
(async()=>{const agg={};const rows=[];
for(const noise of [0,0.08])for(const m of meta){const pre=`cache/${dir}_${m.name}_n${noise}`;if(!fs.existsSync(pre+'.y'))continue;
 const y=ld(pre+'.y'),post=ld(pre+'.post'),on=ld(pre+'.on'),dur=y.length/11025;
 const A=await C.analyze(y,11025,()=>{},Object.assign({notes:{post,on,fps:22050/256,shift:0},mix:0.6,repeat:true},JSON.parse(process.env.O||'{}')));
 const segs=A.segs,truth=m.truth,end=Math.min(dur,truth[truth.length-1][1]);
 // pulso
 const tb=m.tb||(()=>{const o=[];for(let t=0;t<end;t+=60/m.bpm)o.push(t);return o;})();const B=A.beats.filter(b=>b<end);
 let hit=0;const used=new Set();for(const t of tb){let bi=-1,bd=0.07;B.forEach((b,i)=>{const d=Math.abs(b-t);if(d<bd&&!used.has(i)){bd=d;bi=i;}});if(bi>=0){used.add(bi);hit++;}}
 const P=hit/(B.length||1),R=hit/tb.length,F=2*P*R/(P+R||1);
 // acordes
 let tot=0,mm=0;for(let t=0.05;t<end;t+=0.05){const g=truth.find(x=>t>=x[0]&&t<x[1]);if(!g)continue;const T=parse(g[2]);const s=segs.find(x=>t>=x.start&&t<x.end);tot++;if(s&&s.root===T.r&&fam(s.q)===fam(T.q))mm++;}
 const ch=segs.slice(1).map(s=>s.start),errs=[],sg=[];truth.slice(1).forEach((g,i)=>{if(g[2]!==truth[i][2]&&ch.length){let best=ch[0];for(const c of ch)if(Math.abs(c-g[0])<Math.abs(best-g[0]))best=c;errs.push(Math.abs(best-g[0]));sg.push(best-g[0]);}});
 if(process.env.D&&m.name===process.env.D){truth.slice(1).forEach((g,i)=>{if(g[2]!==truth[i][2]){let best=ch[0];for(const c of ch)if(Math.abs(c-g[0])<Math.abs(best-g[0]))best=c;console.log(g[0].toFixed(2),g[2],'det',best.toFixed(2),segs.find(x=>x.start===best)&&C.chordName(segs.find(x=>x.start===best).root,segs.find(x=>x.start===best).q));}});}
 const r={F,mm:mm/tot,h10:errs.filter(e=>e<0.1).length/errs.length,h25:errs.filter(e=>e<0.25).length/errs.length,bias:sg.filter(e=>Math.abs(e)<0.3).reduce((a,b)=>a+b,0)/(sg.filter(e=>Math.abs(e)<0.3).length||1),extra:Math.max(0,ch.length-errs.length)/errs.length};
 rows.push([m.name+'_n'+noise,A.bpm.toFixed(0)+'/'+m.bpm,r]);const k='n'+noise;(agg[k]=agg[k]||[]).push(r);}
const f=v=>(v*100).toFixed(0).padStart(4);
if(process.env.V)for(const [n,b,r] of rows)console.log(n.padEnd(16),b.padEnd(8),'F',f(r.F),'acc',f(r.mm),'<0.1',f(r.h10),'<0.25',f(r.h25),'bias',(r.bias*1000).toFixed(0)+'ms','extra',f(r.extra));
for(const[k,v]of Object.entries(agg)){const a=x=>v.reduce((s,r)=>s+r[x],0)/v.length;console.log(optName,k,'beatF',f(a('F')),'acc',f(a('mm')),'<0.1s',f(a('h10')),'<0.25s',f(a('h25')),'bias',(a('bias')*1000).toFixed(0)+'ms','extra',f(a('extra')));}})();
