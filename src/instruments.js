// Utilidades compartidas y dibujo de instrumentos (guitarra, piano, bajo, ukelele)
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=t=>{t=Math.max(0,t);return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');};
let pref={};try{pref=JSON.parse(localStorage.getItem('acordes-pref')||'{}');}catch(e){}
if(!pref||typeof pref!=='object')pref={};
const st={inst:pref.inst||'guitar',sp:!!pref.sp,level:pref.level||'basico',sync:+pref.sync||0,tr:0,capo:0,mode:'orig',metro:false,pos:pref.pos||{}};
const savePref=()=>{try{localStorage.setItem('acordes-pref',JSON.stringify({inst:st.inst,sp:st.sp,level:st.level,sync:st.sync,pos:st.pos}));}catch(e){}};
const nm=(r,q)=>chordName(r,q,st.sp);

// ================= Guitarra =================
const OPEN={C:[-1,3,2,0,1,0],D:[-1,-1,0,2,3,2],E:[0,2,2,1,0,0],G:[3,2,0,0,0,3],A:[-1,0,2,2,2,0],Am:[-1,0,2,2,1,0],Em:[0,2,2,0,0,0],Dm:[-1,-1,0,2,3,1],
 C7:[-1,3,2,3,1,0],D7:[-1,-1,0,2,1,2],E7:[0,2,0,1,0,0],G7:[3,2,0,0,0,1],A7:[-1,0,2,0,2,0],B7:[-1,2,1,2,0,2],Am7:[-1,0,2,0,1,0],Em7:[0,2,0,0,0,0],Dm7:[-1,-1,0,2,1,1],
 Cmaj7:[-1,3,2,0,0,0],Fmaj7:[-1,-1,3,2,1,0],Amaj7:[-1,0,2,1,2,0],Dmaj7:[-1,-1,0,2,2,2],Gmaj7:[3,2,0,0,0,2],Dsus4:[-1,-1,0,2,3,3],Asus4:[-1,0,2,2,3,0],Esus4:[0,2,2,2,0,0],
 Bdim:[-1,2,3,4,3,-1],Bm7b5:[-1,2,3,2,3,-1]};
const ESH={'':[0,2,2,1,0,0],m:[0,2,2,0,0,0],'7':[0,2,0,1,0,0],m7:[0,2,0,0,0,0],maj7:[0,-1,1,1,0,-1],sus4:[0,2,2,2,0,0],dim:[0,1,2,0,-1,-1],m7b5:[0,-1,0,0,-1,-1]};
const ASH={'':[-1,0,2,2,2,0],m:[-1,0,2,2,1,0],'7':[-1,0,2,0,2,0],m7:[-1,0,2,0,1,0],maj7:[-1,0,2,1,2,0],sus4:[-1,0,2,2,3,0],dim:[-1,0,1,2,1,-1],m7b5:[-1,0,1,0,1,-1]};
// Más formas (CAGED): D = raíz en la 4ª cuerda, C = raíz en la 5ª con forma de Do
const DSH={'':[-1,-1,0,2,3,2],m:[-1,-1,0,2,3,1],'7':[-1,-1,0,2,1,2],m7:[-1,-1,0,2,1,1],maj7:[-1,-1,0,2,2,2],sus4:[-1,-1,0,2,3,3],dim:[-1,-1,0,1,3,1],m7b5:[-1,-1,0,1,1,1]};
const CSH={'':[-1,3,2,0,1,0],'7':[-1,3,2,3,1,0],maj7:[-1,3,2,0,0,0]};
// Formas fáciles para principiantes (sin cejilla completa)
const EASY={F:[-1,-1,3,2,1,1],Fm:[-1,-1,3,1,1,1],Bm:[-1,2,4,4,3,-1],B:[-1,2,4,4,4,-1],Fmaj7:[-1,-1,3,2,1,0],'F#m':[-1,-1,4,2,2,2],Bb:[-1,1,3,3,3,-1],Gm:[-1,-1,5,3,3,3]};
const GT=[40,45,50,55,59,64];
// ¿Suena de verdad el acorde? (todas sus notas, la quinta puede faltar, ninguna nota ajena, el bajo no puede ser una nota rara)
function validFr(fr,root,q,T){T=T||GT;const iv=QUAL[q].iv,tones=iv.map(i=>(root+i)%12),pcs=[];
  fr.forEach((f,i)=>{if(f>=0)pcs.push((T[i]+f)%12);});if(pcs.length<3||pcs.some(p=>!tones.includes(p)))return false;
  return tones.every((t,j)=>pcs.includes(t)||(iv[j]===7&&iv.length===4));}
// Todas las posiciones razonables de un acorde en la guitarra, de la más fácil a la más difícil
function guitarShapes(root,q){
  const s=QUAL[q].s,key=NOTES[root]+s,out=[],seen=new Set();
  const add=(fr,kind,cost)=>{const k=fr.join(',');if(seen.has(k)||Math.max(...fr)>15||!validFr(fr,root,q))return;seen.add(k);
    const pr=fr.filter(f=>f>0),pos=pr.length?pr.reduce((a,b)=>a+b,0)/pr.length:0,span=pr.length?Math.max(...pr)-Math.min(...pr):0;
    if(span>3)return;out.push({fr,kind,pos,cost:cost+span*0.3+(pr.length?Math.min(...pr):0)*0.08});};
  if(OPEN[key])add(OPEN[key],'primera posición',0);
  if(EASY[key])add(EASY[key],'fácil',0.8);
  const shift=(sh,k)=>sh.map(v=>v<0?-1:v+k);
  for(const [SH,str,name,c] of [[ESH,4,'cejilla en 6ª',2],[ASH,9,'cejilla en 5ª',2],[DSH,2,'forma de Re',2.6],[CSH,0,'forma de Do',3.6]]){
    if(!SH[s])continue;const base=(root-str+12)%12;
    for(const k of [base,base+12])if(k<=12)add(shift(SH[s],k),k===0?'primera posición':name,k===0?0.4:c);}
  out.sort((a,b)=>a.cost-b.cost);return out;
}
function guitarShape(root,q){const L=guitarShapes(root,q);return L.length?{fr:L[0].fr,open:L[0].kind==='primera posición'}:{fr:[-1,-1,-1,-1,-1,-1],open:false};}
function fingers(fr){
  const pr=fr.map((f,i)=>({f,i})).filter(o=>o.f>0),res=fr.map(()=>0);if(!pr.length)return {res,barre:null};
  const min=Math.min(...pr.map(o=>o.f)),at=pr.filter(o=>o.f===min),lo=at[0].i,hi=at[at.length-1].i;
  let barre=null,rest=pr;
  if(at.length>=2&&pr.length>4&&!fr.slice(lo,hi+1).some(f=>f===0)){barre={f:min,lo,hi};at.forEach(o=>res[o.i]=1);rest=pr.filter(o=>o.f!==min);}
  rest.sort((a,b)=>a.f-b.f||a.i-b.i).forEach((o,k)=>res[o.i]=Math.min(4,(barre?2:1)+k));
  return {res,barre};
}
function fretSVG(fr,open,root,ivs,title,small){
  const n=fr.length,pr=fr.filter(f=>f>0),mx=Math.max(0,...pr),mn=pr.length?Math.min(...pr):1;
  const start=mx<=4?1:mn,rows=Math.max(4,mx-start+1),W=small?120:220,sx=small?14:24,gx=(W-2*sx)/(n-1),top=small?30:44,gy=small?20:34,H=top+gy*rows+(small?10:30);
  const {res,barre}=fingers(fr);let g='';
  g+=`<text x="${W/2}" y="${small?14:20}" class="t" text-anchor="middle">${esc(title)}</text>`;
  if(start===1)g+=`<rect x="${sx-2}" y="${top-5}" width="${gx*(n-1)+4}" height="5" class="nut"/>`;
  else g+=`<text x="${sx-8}" y="${top+gy*0.65}" class="fl" text-anchor="end">${start}</text>`;
  for(let r=0;r<=rows;r++)g+=`<line x1="${sx}" x2="${sx+gx*(n-1)}" y1="${top+r*gy}" y2="${top+r*gy}" class="fret"/>`;
  for(let i=0;i<n;i++)g+=`<line x1="${sx+i*gx}" x2="${sx+i*gx}" y1="${top}" y2="${top+rows*gy}" class="str"/>`;
  const OPENM=n===6?[40,45,50,55,59,64]:n===4&&ivs.bass?[28,33,38,43]:[67,60,64,69];
  if(barre)g+=`<rect x="${sx+barre.lo*gx-9}" y="${top+(barre.f-start+0.5)*gy-9}" width="${(barre.hi-barre.lo)*gx+18}" height="18" rx="9" class="dot"/>`;
  fr.forEach((f,i)=>{const x=sx+i*gx,pc=(OPENM[i]+Math.max(0,f))%12,isR=pc===root;
    if(f<0)g+=`<text x="${x}" y="${top-10}" class="mx" text-anchor="middle">×</text>`;
    else if(f===0)g+=`<circle cx="${x}" cy="${top-13}" r="${small?4:6}" class="${isR?'oR':'o'}"/>`;
    else{const y=top+(f-start+0.5)*gy;g+=`<circle cx="${x}" cy="${y}" r="${small?7:12}" class="${isR?'dotR':'dot'}"/>`;
      if(!small&&res[i])g+=`<text x="${x}" y="${y+5}" class="fn" text-anchor="middle">${res[i]}</text>`;}
    if(!small&&f>=0){const iv=(pc-root+12)%12,lab={0:'R',3:'3m',4:'3',5:'4',6:'5b',7:'5',10:'7',11:'7M'}[iv]||'';g+=`<text x="${x}" y="${H-8}" class="iv" text-anchor="middle">${lab}</text>`;}
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="fsvg${small?' sm':''}" role="img" aria-label="${esc(title)}">${g}</svg>`;
}
// ================= Ukelele (búsqueda automática de posición) =================
function ukeShapes(root,q){
  const tones=QUAL[q].iv.map(i=>(root+i)%12),need=tones.length===4&&QUAL[q].iv[2]===7?tones.filter((_,j)=>j!==2):tones,OP=[67,60,64,69],out=[],seen=new Set();
  for(let s=0;s<=9;s++){let best=null;const cand=OP.map(o=>{const c=[];for(let f=0;f<=s+3;f++)if((f===0||f>=Math.max(1,s))&&tones.includes((o+f)%12))c.push(f);return c;});
    if(cand.some(c=>!c.length))continue;
    const rec=(i,cur)=>{if(i===4){const pcs=cur.map((f,k)=>(OP[k]+f)%12);if(!need.every(t=>pcs.includes(t)))return;
        const pr=cur.filter(f=>f>0),span=pr.length?Math.max(...pr)-Math.min(...pr):0;if(span>3)return;
        const sc=cur.reduce((a,b)=>a+b,0)*0.25+span*2+pr.length+(new Set(pcs).size<tones.length?3:0);
        if(!best||sc<best.sc)best={sc,fr:[...cur]};return;}
      for(const f of cand[i]){cur.push(f);rec(i+1,cur);cur.pop();}};rec(0,[]);
    if(best&&!seen.has(best.fr.join(','))){seen.add(best.fr.join(','));const pr=best.fr.filter(f=>f>0);
      out.push({fr:best.fr,kind:pr.length&&Math.min(...pr)>3?'arriba en el mástil':'',pos:pr.length?pr.reduce((a,b)=>a+b,0)/pr.length:0,cost:best.sc});}}
  out.sort((a,b)=>a.cost-b.cost);return out.slice(0,5);
}
function ukeShape(root,q){const L=ukeShapes(root,q);return L.length?L[0].fr:[0,0,0,0];}
// ================= Elegir la posición: la más fácil, pero cerca de la anterior para no saltar por el mástil =================
// st.pos[nombre] = posición elegida a mano por el usuario (tocando el diagrama)
const VL={prev:{},cur:{}};
const voicingDist=(a,b)=>!a||!b?0:a.notes?a.notes.reduce((s,n,i)=>s+Math.abs(n-(b.notes[i]??b.notes[b.notes.length-1])),0)/4:Math.abs(a.pos-b.pos);
function pickVoicing(list,id,ref){if(!list.length)return {v:null,i:0,n:0};
  const man=(st.pos||{})[st.inst+':'+id];if(man!=null)return {v:list[man%list.length],i:man%list.length,n:list.length};
  let bi=0,bs=Infinity;list.forEach((v,i)=>{const sc=v.cost+(ref?voicingDist(v,ref)*(st.inst==='piano'?0.5:0.55):v.pos*0.05);if(sc<bs){bs=sc;bi=i;}});
  return {v:list[bi],i:bi,n:list.length};}
// ================= Piano =================
const INV=['posición fundamental','1ª inversión','2ª inversión','3ª inversión'];
function pianoShapes(root,q){const ivs=QUAL[q].iv,base=ivs.map(i=>root+i),out=[];
  for(let k=0;k<ivs.length;k++){let n=base.slice(k).concat(base.slice(0,k).map(x=>x+12));
    while(n[0]<53)n=n.map(x=>x+12);while(n[0]>=65)n=n.map(x=>x-12);
    out.push({notes:n,kind:INV[k],cost:k?0.6:0,pos:n[0]});}
  return out;}
function pianoSVG(root,q,title,rhNotes,kind){
  const lo=48,hi=83,ivs=QUAL[q].iv,rh=rhNotes||ivs.map(i=>60+root+i),lh=48+root,fing=rh.length===3?[1,3,5]:[1,2,3,5];
  const isB=m=>[1,3,6,8,10].includes(m%12),whites=[];for(let m=lo;m<=hi;m++)if(!isB(m))whites.push(m);
  const ww=14,W=whites.length*ww,H=120,wx={};whites.forEach((m,i)=>wx[m]=i*ww);let g='',b='';
  const lab=(m,x,y,cls,f)=>`<circle cx="${x}" cy="${y}" r="6" class="${cls}"/><text x="${x}" y="${y+3.5}" class="pf" text-anchor="middle">${f}</text>`;
  for(const m of whites){const on=rh.includes(m)||m===lh,x=wx[m];g+=`<rect x="${x}" y="22" width="${ww}" height="90" class="wk${on?(m===lh?' lh':' on'):''}"/>`;
    if(rh.includes(m))g+=lab(m,x+ww/2,98,'pd',fing[rh.indexOf(m)]);if(m===lh)g+=lab(m,x+ww/2,98,'pdl',5);}
  for(let m=lo;m<=hi;m++)if(isB(m)){const x=wx[m-1]+ww-4.5,on=rh.includes(m)||m===lh;
    b+=`<rect x="${x}" y="22" width="9" height="56" class="bk${on?(m===lh?' lh':' on'):''}"/>`;
    if(rh.includes(m))b+=lab(m,x+4.5,68,'pd',fing[rh.indexOf(m)]);if(m===lh)b+=lab(m,x+4.5,68,'pdl',5);}
  const t=`<text x="${W/2}" y="14" class="t" text-anchor="middle">${esc(title)}${kind?' · '+esc(kind):''}</text>`;
  return `<svg viewBox="-1 0 ${W+2} ${H}" class="psvg" role="img" aria-label="${esc(title)}">${t}${g}${b}</svg>`;
}
// ================= Bajo =================
function bassSVG(root,q,title){
  const OP=[28,33,38,43],names=['E','A','D','G'],F=12,W=560,sx=26,gx=(W-sx-10)/F,top=26,gy=22,H=top+gy*3+34,ivs=QUAL[q].iv;let g='';
  g+=`<text x="${W/2}" y="14" class="t" text-anchor="middle">${esc(title)}</text>`;
  for(let f=0;f<=F;f++){const x=sx+f*gx;g+=`<line x1="${x}" x2="${x}" y1="${top}" y2="${top+3*gy}" class="${f?'fret':'nutl'}"/>`;
    if([3,5,7,9,12].includes(f))g+=`<text x="${x-gx/2}" y="${H-6}" class="fl" text-anchor="middle">${f}</text>`;}
  const er=(root-4+12)%12,useE=er<=7,sr_=useE?0:1,rf=useE?er:(root-9+12)%12;
  OP.forEach((o,s)=>{const y=top+(3-s)*gy;g+=`<line x1="${sx}" x2="${sx+F*gx}" y1="${y}" y2="${y}" class="str b"/><text x="${sx-10}" y="${y+4}" class="fl" text-anchor="end">${names[s]}</text>`;
    for(let f=0;f<=F;f++){const pc=(o+f)%12,iv=(pc-root+12)%12;if(!ivs.includes(iv))continue;
      const box=(s===sr_&&f===rf)||(s===sr_+1&&(f===rf+2||f===rf+(iv===4?-1:iv===3?-2:99)))||(s===sr_+2&&f===rf+2),x=f?sx+(f-0.5)*gx:sx-3;
      const lab={0:'R',3:'3',4:'3',6:'5',7:'5',10:'7',11:'7'}[iv];
      g+=`<circle cx="${x}" cy="${y}" r="9" class="${iv===0?'dotR':'dot'}${box?' box':' faint'}"/><text x="${x}" y="${y+4}" class="fn" text-anchor="middle">${lab}</text>`;}});
  return `<svg viewBox="0 0 ${W} ${H}" class="bsvg" role="img" aria-label="${esc(title)}">${g}</svg>`;
}
// small=true es el diagrama de "siguiente": se elige cerca del actual. El actual se elige cerca del anterior.
function diagram(c,small,planned){
  if(!c||c.q<0)return `<div class="nc">Sin acorde (silencio o percusión)</div>`;
  const r=c.root,q=c.q,title=nm(r,q),inst=st.inst;
  if(inst==='bass')return small?`<div class="mini">${esc(title)}</div>`:bassSVG(r,q,title);
  const cr=inst==='guitar'?(r-st.capo+12)%12:r,id=cr+':'+q,list=inst==='guitar'?guitarShapes(cr,q):inst==='uke'?ukeShapes(r,q):pianoShapes(r,q);
  if(!small&&VL.cur[inst]&&VL.cur[inst].id!==id)VL.prev[inst]=VL.cur[inst].v;
  const ref=small?(VL.cur[inst]||{}).v:VL.prev[inst];
  const P=planned!=null&&list[planned]?{v:list[planned],i:planned,n:list.length}:pickVoicing(list,id,ref);if(!P.v)return `<div class="mini">${esc(title)}</div>`;
  if(!small)VL.cur[inst]={id,v:P.v};
  const more=!small&&P.n>1?`<button class="pos" data-id="${id}" data-n="${P.n}" data-i="${P.i}" title="Ver otra forma de tocarlo">Posición ${P.i+1} de ${P.n}${P.v.kind?' · '+esc(P.v.kind):''} ↻</button>`:'';
  if(inst==='piano')return pianoSVG(r,q,title,P.v.notes,P.v.kind)+more;
  const t=inst==='guitar'&&st.capo?`${nm(cr,q)} (suena ${title})`:title;
  return fretSVG(P.v.fr,P.v.kind==='primera posición',cr,{},t,small)+more;
}
// Tocar "Posición X de N" pasa a la siguiente forma y la recuerda para ese acorde
document.addEventListener('click',e=>{const b=e.target.closest('.pos');if(!b)return;e.stopPropagation();st.pos=st.pos||{};
  st.pos[st.inst+':'+b.dataset.id]=(+b.dataset.i+1)%(+b.dataset.n);savePref();document.dispatchEvent(new Event('prefs'));},true);
const NOTE_TXT={guitar:'Números = dedo (1 índice … 4 meñique). × = no tocar esa cuerda, ○ = cuerda al aire. En naranja, la nota raíz.',
 uke:'Afinación GCEA. Números de abajo = intervalo de cada cuerda respecto a la raíz (R).',
 piano:'Mano derecha: se elige la inversión más cercana al acorde anterior, para mover poco la mano (dedos 1-3-5 o 1-2-3-5). Mano izquierda (azul): la raíz con el dedo 5.',
 bass:'Resaltado: el patrón más cómodo (raíz R, quinta 5, tercera 3). Lo atenuado son las mismas notas en otras zonas del mástil.'};


// ================= Nivel de detalle =================
// beats: duración mínima de un acorde (en tiempos) · live: lo mismo en segundos para el modo en vivo
// thr: cuánta "evidencia" necesita un acorde nuevo para reemplazar al actual en vivo · alpha: suavizado
const LEVELS={
 basico:{t:'Básico',beats:2,live:0.9,thr:0.8,alpha:0.22,hold:0.5,lag:0.6,triads:true,dia:0.1,d:'Acordes que duran al menos dos tiempos, mayores, menores y disminuidos, sin extensiones. Para tocar sin perderse.'},
 intermedio:{t:'Intermedio',beats:1,live:0.5,thr:0.5,alpha:0.27,hold:0.3,lag:0.5,triads:false,dia:0.07,d:'Todos los acordes que duran al menos un tiempo, con séptimas.'},
 completo:{t:'Completo',beats:0.5,live:0.25,thr:0.3,alpha:0.32,hold:0.2,lag:0.4,triads:false,dia:0.05,d:'Todo lo que se detecta. Los acordes muy cortos (de paso) se ven pequeños y en gris.'}};
const LV=()=>LEVELS[st.level]||LEVELS.basico;
const triadQ=q=>q<0?q:({2:0,3:0,4:1,6:0,7:5}[q]??q);
function mergeSame(v){
  const out=[];
  for(const s of v){
    const last=out[out.length-1];
    if(last&&!last.user&&!s.user&&last.root===s.root&&last.q===s.q&&Math.abs(last.end-s.start)<0.01)last.end=s.end;
    else out.push({...s});
  }
  return out;
}
function simplifySegs(segs,minDur,triads){
  let v=mergeSame(segs.map(s=>({...s,q:triads&&!s.user?triadQ(s.q):s.q})));
  for(;;){
    let index=-1,shortest=Infinity,target=-1;
    v.forEach((s,i)=>{
      const d=s.end-s.start;
      if(s.user||s.q<0||d>=minDur||d>=shortest)return;
      const p=v[i-1],n=v[i+1];
      const left=p&&!p.user&&p.q>=0&&Math.abs(p.end-s.start)<0.01?p.end-p.start:-1;
      const right=n&&!n.user&&n.q>=0&&Math.abs(s.end-n.start)<0.01?n.end-n.start:-1;
      if(left<0&&right<0)return;
      index=i;shortest=d;target=left>=right?i-1:i+1;
    });
    if(index<0)return v;
    if(target<index)v[target].end=v[index].end;
    else v[target].start=v[index].start;
    v.splice(index,1);v=mergeSame(v);
  }
}
const isPass=s=>st.level==='completo'&&s.end-s.start<0.6;
function renderLevels(){document.querySelectorAll('.lvl').forEach(b=>b.setAttribute('aria-pressed',b.dataset.l===st.level));const d=document.getElementById('lvlD');if(d)d.textContent=LV().d;}
document.addEventListener('click',e=>{const b=e.target.closest('.lvl');if(!b)return;st.level=b.dataset.l;savePref();renderLevels();document.dispatchEvent(new Event('prefs'));});
