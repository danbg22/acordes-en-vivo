// ===== Núcleo de análisis musical (sin DOM) =====
const NOTES = ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const SOLFEO = {C:'Do','C#':'Do#',Db:'Reb',D:'Re','D#':'Re#',Eb:'Mib',E:'Mi',F:'Fa','F#':'Fa#',Gb:'Solb',G:'Sol','G#':'Sol#',Ab:'Lab',A:'La','A#':'La#',Bb:'Sib',B:'Si'};
// Ortografía según la tonalidad: en Si mayor se escribe D#m, no Ebm
const NOTES_S=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],NOTES_F=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
let SPELL=null;
function setSpell(key){if(!key){SPELL=null;return;}const t=key.tonic,maj=key.mode==='mayor';
  const sharp=maj?[7,2,9,4,11,6,1]:[4,11,6,1,8,3,10],flat=maj?[5,10,3,8]:[2,7,0,5];
  SPELL=sharp.includes(t)?NOTES_S:flat.includes(t)?NOTES_F:null;}
const pcName=r=>(SPELL||NOTES)[r];
// Calidades de acorde: intervalos en semitonos desde la raíz
const QUAL = [
  {s:'',    iv:[0,4,7],    w:1,    fam:'M', name:'mayor'},
  {s:'m',   iv:[0,3,7],    w:1,    fam:'m', name:'menor'},
  {s:'7',   iv:[0,4,7,10], w:0.94, fam:'M', name:'séptima de dominante'},
  {s:'maj7',iv:[0,4,7,11], w:0.94, fam:'M', name:'séptima mayor'},
  {s:'m7',  iv:[0,3,7,10], w:0.94, fam:'m', name:'menor séptima'},
  {s:'dim', iv:[0,3,6],    w:0.88, fam:'d', name:'disminuido'},
  {s:'sus4',iv:[0,5,7],    w:0.88, fam:'M', name:'suspendido 4ª'},
  {s:'m7b5',iv:[0,3,6,10], w:0,    fam:'d', name:'semidisminuido', noDetect:true}
];
const QI = Object.fromEntries(QUAL.map((q,i)=>[q.s||'M',i]));

function makeFFT(n){
  const cos=new Float64Array(n/2), sin=new Float64Array(n/2), rev=new Uint32Array(n);
  for(let i=0;i<n/2;i++){cos[i]=Math.cos(2*Math.PI*i/n);sin[i]=Math.sin(2*Math.PI*i/n);}
  const bits=Math.log2(n);
  for(let i=0;i<n;i++){let r=0;for(let b=0;b<bits;b++)r|=((i>>b)&1)<<(bits-1-b);rev[i]=r;}
  return (re,im)=>{
    for(let i=0;i<n;i++){const j=rev[i];if(j>i){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t;}}
    for(let size=2;size<=n;size*=2){const half=size/2,step=n/size;
      for(let i=0;i<n;i+=size)for(let j=i,k=0;j<i+half;j++,k+=step){const l=j+half;
        const tre=re[l]*cos[k]+im[l]*sin[k], tim=-re[l]*sin[k]+im[l]*cos[k];
        re[l]=re[j]-tre;im[l]=im[j]-tim;re[j]+=tre;im[j]+=tim;}}
  };
}
const hann=n=>{const w=new Float64Array(n);for(let i=0;i<n;i++)w[i]=0.5-0.5*Math.cos(2*Math.PI*i/n);return w;};
const tick=()=>new Promise(r=>setTimeout(r,0));

// Perfiles de Krumhansl-Kessler (qué tan "estable" suena cada grado en una tonalidad)
const KK_MAJ=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
const KK_MIN=[6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
function corr(a,b){const n=a.length;let ma=0,mb=0;for(let i=0;i<n;i++){ma+=a[i];mb+=b[i];}ma/=n;mb/=n;
  let s=0,da=0,db=0;for(let i=0;i<n;i++){const x=a[i]-ma,y=b[i]-mb;s+=x*y;da+=x*x;db+=y*y;}return s/Math.sqrt(da*db||1);}
function detectKey(ch){
  const res=[];
  for(let t=0;t<12;t++)for(const [mode,P] of [['mayor',KK_MAJ],['menor',KK_MIN]]){
    const rot=P.map((_,i)=>P[(i-t+12)%12]);res.push({tonic:t,mode,score:corr(ch,rot)});}
  res.sort((a,b)=>b.score-a.score);
  return {...res[0],alt:res[1],ranking:res.slice(0,5)};
}
function diatonic(key){ // [grado, familia]
  return key.mode==='mayor'
    ? [[0,'M'],[2,'m'],[4,'m'],[5,'M'],[7,'M'],[9,'m'],[11,'d']]
    : [[0,'m'],[2,'d'],[3,'M'],[5,'m'],[7,'m'],[7,'M'],[8,'M'],[10,'M']];
}
function isDiatonic(key,root,q){const d=(root-key.tonic+12)%12,f=QUAL[q].fam;return diatonic(key).some(([g,fa])=>g===d&&fa===f);}
const ROM_MAJ=['I','bII','II','bIII','III','IV','#IV','V','bVI','VI','bVII','VII'];
const ROM_MIN=['I','bII','II','III','#III','IV','#IV','V','VI','#VI','VII','#VII'];
function roman(key,root,q){
  if(q<0)return '—';
  const d=(root-key.tonic+12)%12;let r=(key.mode==='mayor'?ROM_MAJ:ROM_MIN)[d];
  const Q=QUAL[q];
  if(Q.fam!=='M')r=r.replace(/[IV]+/,x=>x.toLowerCase());
  const suf={'':'','m':'','7':'7','maj7':'maj7','m7':'7','dim':'°','sus4':'sus4','m7b5':'ø7'}[Q.s];
  return r+suf;
}
const chordName=(root,q,sp)=>q<0?'N.C.':(sp?SOLFEO[pcName(root)]:pcName(root))+QUAL[q].s;
// Tonalidad a partir de los acordes (más fiable que las notas sueltas cuando ya hay acordes):
// gana la tonalidad que explica más tiempo de música con sus acordes propios y que más tiempo pasa en su tónica.
function keyFromChords(segs){let tot=0;for(const s of segs)if(s.q>=0)tot+=s.end-s.start;if(tot<20)return null;let best=null;
  for(let t=0;t<12;t++)for(const mode of ['mayor','menor']){const k={tonic:t,mode};let sc=0;
    for(const s of segs){if(s.q<0)continue;const d=s.end-s.start,g=(s.root-t+12)%12,f=QUAL[s.q].fam;
      sc+=d*(isDiatonic(k,s.root,s.q)?1:-0.4);if(g===0&&f===(mode==='mayor'?'M':'m'))sc+=d*0.7;if(g===7&&f==='M')sc+=d*0.2;}
    if(!best||sc>best.sc)best={...k,sc};}
  return {tonic:best.tonic,mode:best.mode,score:0.9,alt:{tonic:(best.tonic+(best.mode==='mayor'?9:3))%12,mode:best.mode==='mayor'?'menor':'mayor',score:0}};}

// ---- Decodificar acordes a partir de rasgos por pulso: plantillas + Viterbi.
// opt.repeat: suavizado por repetición. Si un pasaje de la canción se parece mucho a otro (estribillo, intro que vuelve…),
// se promedian sus rasgos para que la misma parte reciba los mismos acordes cada vez.
// Partes repetidas: cada pulso se compara con todos los demás usando ventanas de L pulsos y se promedia con sus "gemelos".
// Para no repetir sumas, la similitud de ventanas se calcula con sumas acumuladas por diagonales (N²·12 en vez de N²·L·12).
function repeatSmooth(bf,L=8,thr=0.82){
  const N=bf.length,cz=bf.map(x=>{const m=x.c.reduce((a,v)=>a+v,0)/12;const d=x.c.map(v=>v-m);const n=Math.hypot(...d)||1;return d.map(v=>v/n);});
  const out=bf.map(x=>({...x,c:x.c.slice(),b:x.b.slice()})),nbs=bf.map(()=>[]),h=L/2,P=new Float64Array(N+1);
  for(let d=L;d<N;d++){const M=N-d;P[0]=0;
    for(let a=0;a<M;a++){const x=cz[a],y=cz[a+d];let s=0;for(let q=0;q<12;q++)s+=x[q]*y[q];P[a+1]=P[a]+s;}
    for(let i=0;i<M;i++){const j=i+d,lo=Math.max(0,i-h),hi=Math.min(M-1,i+h-1);if(hi<lo)continue;
      const v=(P[hi+1]-P[lo])/(hi-lo+1);if(v<thr)continue;
      if(!bf[i].sil&&!bf[j].sil){nbs[i].push([v,j]);nbs[j].push([v,i]);}}}
  for(let i=0;i<N;i++){if(bf[i].sil)continue;const nb=nbs[i];
    nb.sort((a,b)=>b[0]-a[0]||a[1]-b[1]);const use=nb.slice(0,6);if(!use.length)continue;
    const w0=1,wt=w0+use.reduce((a,[v])=>a+v*0.8,0);
    for(let q=0;q<12;q++){let c=bf[i].c[q]*w0,b=bf[i].b[q]*w0;for(const [v,j] of use){c+=bf[j].c[q]*v*0.8;b+=bf[j].b[q]*v*0.8;}out[i].c[q]=c/wt;out[i].b[q]=b/wt;}}
  return out;
}
function decodeBeats(bf,key,opt={}){
  if(!bf.length)return [];const hb=bf.some(x=>x.off);if(opt.repeat)bf=repeatSmooth(bf,hb?16:8);
  const ew=hb?0.5:1;
  const tpl=[];for(let r=0;r<12;r++)QUAL.forEach((Q,q)=>{if(Q.noDetect)return;const v=new Array(12).fill(0);
    Q.iv.forEach((iv,j)=>v[(r+iv)%12]=j===3?0.75:1);tpl.push({r,q,v,w:Q.w,dia:key?isDiatonic(key,r,q):false});});
  const S=tpl.length+1,emit=bf.map(x=>{const row=new Float64Array(S);const bm=Math.max(...x.b)||1;
    tpl.forEach((T_,s)=>{row[s]=(corr(x.c,T_.v)*T_.w+0.12*x.b[T_.r]/bm+(T_.dia?(opt.dia??0.06):0))*ew;});row[S-1]=(x.sil?3:0.2)*ew;return row;});
  const pen=opt.pen??(hb?0.3:0.35);let delta=Float64Array.from(emit[0]);const bp=[];
  for(let b=1;b<emit.length;b++){let mx=-Infinity,mi=0;for(let s=0;s<S;s++)if(delta[s]>mx){mx=delta[s];mi=s;}
    const nd=new Float64Array(S),ptr=new Int32Array(S);
    const pb=bf[b].off?(opt.penOff??0.4):pen;
    for(let s=0;s<S;s++){if(delta[s]>=mx-pb){nd[s]=delta[s]+emit[b][s];ptr[s]=s;}else{nd[s]=mx-pb+emit[b][s];ptr[s]=mi;}}
    delta=nd;bp.push(ptr);}
  let s=0;for(let i=1;i<S;i++)if(delta[i]>delta[s])s=i;
  const path=[s];for(let b=bp.length-1;b>=0;b--){s=bp[b][s];path.push(s);}path.reverse();
  const segs=[];
  path.forEach((st,b)=>{const r=st===S-1?-1:tpl[st].r,q=st===S-1?-1:tpl[st].q,L_=segs[segs.length-1];
    if(L_&&L_.root===r&&L_.q===q){L_.end=bf[b].e;L_.beats++;}else segs.push({start:bf[b].s,end:bf[b].e,root:r,q,beats:1,b0:b});});
  return segs;
}
// Ajustes elegidos con las canciones de prueba (tools/bench): medios pulsos, notas de la red sin emborronar, ataques, tempo
const ANALYZE_DEF={half:1,direct:0.001,onW:6,pc:100,pw:0.7,tight:200};
async function analyze(x,sr,onProgress=()=>{},opt={}){
  opt=Object.assign({},ANALYZE_DEF,opt);
  const L=x.length, dur=L/sr;
  // ---- 1) Cromagrama: cuánta energía tiene cada una de las 12 notas en cada instante
  const N=4096,H=1024,fft=makeFFT(N),win=hann(N);
  const F=Math.max(1,Math.floor((L-N)/H)+1);
  const pcOf=new Int8Array(N/2).fill(-1), bassOf=new Int8Array(N/2).fill(-1);
  for(let k=1;k<N/2;k++){const f=k*sr/N;const m=Math.round(12*Math.log2(f/440)+69);
    if(f>=60&&f<=2100)pcOf[k]=((m%12)+12)%12; if(f>=40&&f<=250)bassOf[k]=((m%12)+12)%12;}
  const chroma=new Float32Array(F*12), bass=new Float32Array(F*12), rms=new Float32Array(F);
  const re=new Float64Array(N), im=new Float64Array(N), mag=new Float64Array(N/2);
  // Sólo hacen falta las frecuencias hasta ~2100 Hz (las notas que miramos); el resto no se calcula
  let kTop=2;for(let k=1;k<N/2;k++)if(pcOf[k]>=0||bassOf[k]>=0)kTop=k;kTop=Math.min(N/2-1,kTop+2);
  // En vivo (opt.cache): lo ya calculado en repasos anteriores se reutiliza; sólo se procesan los trozos nuevos de audio.
  // El análisis de cada trozo depende sólo de ese trozo de audio, así que el resultado es idéntico.
  const K=opt.cache||null,g0=K?Math.round(K.x0/H):0;
  if(K&&!K.ch){K.ch=new Float32Array(0);K.bs=new Float32Array(0);K.rm=new Float32Array(0);K.nF=0;K.on=new Float64Array(0);K.nT=0;K.prev=null;}
  const grow=(a,n)=>{if(a.length>=n)return a;const b=new (a.constructor)(Math.max(n,a.length*2));b.set(a);return b;};
  for(let f=0;f<F;f++){
    const G=g0+f;
    if(K&&G<K.nF){chroma.set(K.ch.subarray(G*12,G*12+12),f*12);bass.set(K.bs.subarray(G*12,G*12+12),f*12);rms[f]=K.rm[G];continue;}
    let e=0;for(let i=0;i<N;i++){const v=x[f*H+i]||0;re[i]=v*win[i];im[i]=0;e+=v*v;}
    rms[f]=Math.sqrt(e/N); fft(re,im);
    for(let k=0;k<=kTop;k++)mag[k]=Math.sqrt(re[k]*re[k]+im[k]*im[k]);
    for(let k=2;k<kTop;k++){ if(mag[k]>mag[k-1]&&mag[k]>=mag[k+1]){ // sólo picos espectrales
      const p=mag[k]*mag[k]; if(pcOf[k]>=0)chroma[f*12+pcOf[k]]+=p; if(bassOf[k]>=0)bass[f*12+bassOf[k]]+=p;}}
    for(let i=0;i<12;i++){chroma[f*12+i]=Math.sqrt(chroma[f*12+i]);bass[f*12+i]=Math.sqrt(bass[f*12+i]);}
    if(K&&G===K.nF){K.ch=grow(K.ch,(G+1)*12);K.bs=grow(K.bs,(G+1)*12);K.rm=grow(K.rm,G+1);K.ch.set(chroma.subarray(f*12,f*12+12),G*12);K.bs.set(bass.subarray(f*12,f*12+12),G*12);K.rm[G]=rms[f];K.nF++;}
    if(f%150===0){onProgress(0.05+0.45*f/F,'Escuchando las notas…');await tick();}
  }
  // ---- 1b) Opcional: notas detectadas por la red neuronal (Basic Pitch). Sustituyen o se mezclan con el cromagrama.
  const chromaF=Float32Array.from(chroma),bassF=Float32Array.from(bass);
  if(opt.notes){const {post,fps}=opt.notes,sh=opt.notes.shift||0,P=post.length/88,mix=opt.mix??1;
    for(let f=0;f<F;f++){const tc=(f*H+N/2)/sr+sh,a=Math.max(0,Math.floor((tc-0.09)*fps)),b=Math.min(P,Math.ceil((tc+0.09)*fps));
      const c=new Float64Array(12),bs=new Float64Array(12);
      for(let i=a;i<b;i++)for(let k=0;k<88;k++){const v=post[i*88+k];if(v<0.05)continue;const m=21+k,pc=m%12;c[pc]+=v;if(m<=52)bs[pc]+=v*(1.5-(m-21)/31);}
      let cm=0,dm=0,bm=0,em=0;for(let i=0;i<12;i++){cm=Math.max(cm,c[i]);dm=Math.max(dm,chroma[f*12+i]);bm=Math.max(bm,bs[i]);em=Math.max(em,bass[f*12+i]);}
      for(let i=0;i<12;i++){chroma[f*12+i]=mix*(cm?c[i]/cm:0)+(1-mix)*(dm?chroma[f*12+i]/dm:0);if(bm)bass[f*12+i]=mix*bs[i]/bm+(1-mix)*(em?bass[f*12+i]/em:0);}}}
  // ---- 2) Ataques (onsets) para encontrar el pulso
  const n2=512,h2=128,fft2=makeFFT(n2),w2=hann(n2),T=Math.max(1,Math.floor((L-n2)/h2)+1);
  const on=new Float64Array(T),r2=new Float64Array(n2),i2=new Float64Array(n2);let prev=new Float64Array(n2/2),cur=new Float64Array(n2/2);
  const t0g=K?Math.round(K.x0/h2):0;if(K&&K.prev&&t0g<=K.nT)prev.set(K.prev);
  for(let t=0;t<T;t++){const G=t0g+t;if(K&&G<K.nT){on[t]=K.on[G];continue;}
    for(let i=0;i<n2;i++){r2[i]=(x[t*h2+i]||0)*w2[i];i2[i]=0;}fft2(r2,i2);
    let s=0;for(let k=1;k<n2/2;k++){cur[k]=Math.log1p(1000*Math.sqrt(r2[k]*r2[k]+i2[k]*i2[k]));const d=cur[k]-prev[k];if(d>0)s+=d*(k<20?1:0.3);}
    on[t]=s;[prev,cur]=[cur,prev];
    if(K&&G===K.nT){K.on=grow(K.on,G+1);K.on[G]=s;K.nT++;K.prev=Float64Array.from(prev);}
    if(t%2000===0){onProgress(0.5+0.25*t/T,'Buscando el pulso…');await tick();}}
  const fps=sr/h2, mw=Math.round(fps*0.4);
  {const o2=new Float64Array(T);let acc=0;for(let t=0;t<T;t++){acc+=on[t];if(t>=mw)acc-=on[t-mw];o2[t]=Math.max(0,on[t]-acc/Math.min(t+1,mw));}
   let m=0,v=0;for(const q of o2)m+=q;m/=T;for(const q of o2)v+=(q-m)**2;const sd=Math.sqrt(v/T)||1;for(let t=0;t<T;t++)on[t]=o2[t]/sd;}
  // Tempo por autocorrelación
  let best=-1,bestLag=fps/2;
  for(let lag=Math.floor(60*fps/200);lag<=Math.ceil(60*fps/55);lag++){let s=0;for(let t=0;t+lag<T;t++)s+=on[t]*on[t+lag];s/=(T-lag);
    const bpm=60*fps/lag, w=opt.bpmHint?Math.exp(-0.5*(Math.log2(bpm/opt.bpmHint)/0.15)**2):Math.exp(-0.5*(Math.log2(bpm/(opt.pc||115))/(opt.pw||0.9))**2);if(s*w>best){best=s*w;bestLag=lag;}}
  const bpm=60*fps/bestLag;
  // Pulsos por programación dinámica (Ellis 2007)
  const p=bestLag,score=new Float64Array(T),back=new Int32Array(T).fill(-1);
  const dA=Math.round(p/2),dB=Math.round(2*p),pen=new Float64Array(dB+1);for(let d=dA;d<=dB;d++)pen[d]=(opt.tight||400)*Math.log(d/p)**2;
  for(let t=0;t<T;t++){let b=-Infinity,bi=-1;for(let q=t-dB;q<=t-dA;q++){if(q<0)continue;
    const v=score[q]-pen[t-q];if(v>b){b=v;bi=q;}}score[t]=on[t]+(bi>=0?Math.max(0,b):0);back[t]=b>0?bi:-1;}
  let end=T-1,bv=-Infinity;for(let t=Math.max(0,T-Math.round(p));t<T;t++)if(score[t]>bv){bv=score[t];end=t;}
  let beats=[];for(let t=end;t>=0;t=back[t])beats.push((t*h2+n2/2)/sr);beats.reverse();
  if(beats.length<4){beats=[];for(let t=0.25;t<dur;t+=0.5)beats.push(t);}
  // Corrección de fase: los acordes suelen cambiar EN el pulso, no entre pulsos (contratiempo)
  {const nov=t=>{const f=Math.round((t*sr-N/2)/H),w=3;if(f-w<0||f+w>=F)return 0;const a=new Float64Array(12),b=new Float64Array(12);
     for(let j=1;j<=w;j++)for(let i=0;i<12;i++){a[i]+=chroma[(f-j)*12+i];b[i]+=chroma[(f+j-1)*12+i];}return 1-corr(a,b);};
   const half=30/bpm;let on_=0,off=0;for(const b of beats){on_+=nov(b);off+=nov(b+half);}
   if(off>on_*1.15)beats=beats.map(b=>b+half).filter(b=>b<dur);}
  onProgress(0.8,'Reconociendo acordes…');await tick();
  // ---- 3) Tonalidad
  const tot=new Float64Array(12);for(let f=0;f<F;f++)for(let i=0;i<12;i++)tot[i]+=chroma[f*12+i];
  const key=detectKey(Array.from(tot));
  // ---- 4) Acordes por pulso: plantillas + suavizado (Viterbi)
  let bounds=[0,...beats.filter(b=>b>0.15&&b<dur-0.15),dur];const isOff=new Uint8Array(bounds.length*2);
  // Medios pulsos: un acorde puede entrar "anticipado" en el contratiempo (muy común en pop y música latina)
  if(opt.half){const nb=[0];for(let i=1;i<bounds.length;i++){const a=bounds[i-1],b=bounds[i];if(i>1&&i<bounds.length-1||b-a>0.3){nb.push((a+b)/2);isOff[nb.length-1]=1;}nb.push(b);}bounds=nb;}
  const frameT=f=>(f*H+N/2)/sr, rmsMax=[...rms].sort((a,b)=>a-b)[Math.floor(F*0.95)]||1;
  // Rasgos por pulso: notas (c) y bajo (b) promediados dentro de cada pulso
  const bf=[];
  // primer cuadro con frameT(f) >= t (búsqueda exacta, sin recorrer todos los cuadros)
  const fAt=t=>{let f=Math.max(0,Math.min(F,Math.ceil((t*sr-N/2)/H)));while(f>0&&frameT(f-1)>=t)f--;while(f<F&&frameT(f)<t)f++;return f;};
  for(let b=0;b+1<bounds.length;b++){
    const c=new Float64Array(12),bs=new Float64Array(12);let e=0,n=0;
    for(let f=fAt(bounds[b]),fz=fAt(bounds[b+1]);f<fz;f++){{for(let i=0;i<12;i++){c[i]+=chroma[f*12+i];bs[i]+=bass[f*12+i];}e+=rms[f];n++;}}
    if(!n){const f=Math.min(F-1,Math.max(0,Math.round((bounds[b]*sr-N/2)/H)));for(let i=0;i<12;i++){c[i]=chroma[f*12+i];bs[i]=bass[f*12+i];}e=rms[f];n=1;}
    // Directo: las notas de la red (≈12 ms de resolución) se suman sólo dentro de este tramo, sin el emborronado de la ventana FFT
    if(opt.direct&&opt.notes){const {post,fps:nf}=opt.notes,sh=opt.notes.shift||0,P=post.length/88,mix=opt.mix??1;
      const a=Math.max(0,Math.floor((bounds[b]-sh)*nf)),z=Math.min(P,Math.ceil((bounds[b+1]-sh)*nf));
      const nc=new Float64Array(12),nbs=new Float64Array(12),fc=new Float64Array(12),fb=new Float64Array(12);
      const on_=opt.notes.on,ow=opt.onW||0;for(let i=a;i<z;i++)for(let k=0;k<88;k++){const v=post[i*88+k]+(on_&&ow?ow*on_[i*88+k]:0);if(v<0.05)continue;const m=21+k,pc=m%12;nc[pc]+=v;if(m<=52)nbs[pc]+=v*(1.5-(m-21)/31);}
      let fn=0;for(let f=fAt(bounds[b]-opt.direct),fz=fAt(bounds[b+1]+opt.direct);f<fz;f++){{for(let i=0;i<12;i++){fc[i]+=chromaF[f*12+i];fb[i]+=bassF[f*12+i];}fn++;}}
      const M=v=>Math.max(...v)||1,m1=M(nc),m2=M(fc),m3=M(nbs),m4=M(fb);
      for(let i=0;i<12;i++){c[i]=mix*nc[i]/m1+(1-mix)*fc[i]/m2;bs[i]=(m3>1?mix*nbs[i]/m3:0)+(1-mix)*fb[i]/m4;}}
    const cm=Math.max(...c)||1,bm=Math.max(...bs)||1;
    bf.push({s:bounds[b],e:bounds[b+1],off:isOff[b]?1:0,c:Array.from(c,v=>Math.round(v/cm*100)/100),b:Array.from(bs,v=>Math.round(v/bm*100)/100),sil:e/n<rmsMax*0.04});
  }
  const segs=decodeBeats(bf,key,opt);
  // Compás: elegir en qué pulso caen más cambios de acorde (asumimos 4/4)
  const cnt=[0,0,0,0];segs.forEach(g=>{const bi=opt.half?bf.slice(0,g.b0).filter(x=>!x.off).length:g.b0;cnt[bi%4]++;});const phase=cnt.indexOf(Math.max(...cnt));
  onProgress(1,'¡Listo!');
  return {dur,bpm,beats:bounds.slice(1,-1).filter((b,i)=>!isOff[i+1]),phase,key,segs,beatFeat:bf,chroma,chromaHop:H/sr,chromaOff:N/2/sr,frames:F};
}

// ---- Canción de demostración sintetizada (para probar sin archivo)
function demoSong(sr=22050,spec,bpm=96){
  // spec opcional: ['Em:3','D:1',...] (acorde:tiempos)
  const items=(spec||['C','G','Am','F','C','G','F','C','Am','F','C','G','Dm','G7','C','C']).map(x=>{const [c,b]=x.split(':');return {c,b:+b||4};});
  const prog=items.map(i=>i.c),spb=60/bpm,starts=[];let acc=0;items.forEach(i=>{starts.push(acc);acc+=i.b;});const dur=acc*spb+1;
  const x=new Float32Array(Math.ceil(dur*sr));let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648*2-1;
  const parse=c=>{const m=c.match(/^([A-G][#b]?)(.*)$/);return {root:NOTES.indexOf(m[1]),q:QI[m[2]||'M']};};
  const hz=m=>440*2**((m-69)/12);
  const tone=(f,t0,len,amp,harm,decay)=>{const i0=Math.floor(t0*sr),n=Math.floor(len*sr);
    for(let i=0;i<n&&i0+i<x.length;i++){const t=i/sr,env=Math.min(1,t/0.01)*Math.exp(-t*decay)*Math.min(1,(len-t)/0.05);
      let v=0;for(let h=1;h<=harm;h++)v+=Math.sin(2*Math.PI*f*h*t)/h;x[i0+i]+=amp*env*v;}};
  prog.forEach((c,ci)=>{const {root,q}=parse(c),beatsPer=items[ci].b,t0=starts[ci]*spb,ivs=QUAL[q].iv;
    ivs.forEach(iv=>tone(hz(60+((root+iv)%12)),t0,beatsPer*spb,0.08,5,0.35)); // acorde (pad)
    for(let b=0;b<beatsPer;b++){const tb=t0+b*spb;
      tone(hz(36+root+(b===2?7:0)),tb,spb*0.95,0.22,3,2.5); // bajo: raíz y quinta
      for(let e=0;e<2;e++)tone(hz(72+((root+ivs[(b*2+e)%ivs.length])%12)),tb+e*spb/2,spb/2,0.05,3,4); // arpegio
      const ik=Math.floor(tb*sr);for(let i=0;i<sr*0.15&&ik+i<x.length;i++){const t=i/sr;x[ik+i]+=(b%2?0:0.45)*Math.sin(2*Math.PI*(50+70*Math.exp(-t*30))*t)*Math.exp(-t*18);}
      const ih=Math.floor((tb+spb/2)*sr);for(let i=0;i<sr*0.04&&ih+i<x.length;i++)x[ih+i]+=0.05*rnd()*Math.exp(-i/sr*90);}
  });
  let m=0;for(const v of x)m=Math.max(m,Math.abs(v));for(let i=0;i<x.length;i++)x[i]*=0.8/m;
  return {x,sr,prog,bpm,items};
}
if(typeof module!=='undefined')module.exports={decodeBeats,repeatSmooth,keyFromChords,setSpell,analyze,demoSong,chordName,roman,NOTES,QUAL,QI,isDiatonic,detectKey};
