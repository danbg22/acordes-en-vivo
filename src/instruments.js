// Utilidades compartidas y dibujo de instrumentos (guitarra, piano, bajo, ukelele)
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=t=>{t=Math.max(0,t);return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');};
let pref={};try{pref=JSON.parse(localStorage.getItem('acordes-pref')||'{}');}catch(e){}
const st={inst:pref.inst||'guitar',sp:!!pref.sp,level:pref.level||'basico',sync:+pref.sync||0,tr:0,capo:0,mode:'orig',metro:false};
const savePref=()=>{try{localStorage.setItem('acordes-pref',JSON.stringify({inst:st.inst,sp:st.sp,level:st.level,sync:st.sync}));}catch(e){}};
const nm=(r,q)=>chordName(r,q,st.sp);

// ================= Guitarra =================
const OPEN={C:[-1,3,2,0,1,0],D:[-1,-1,0,2,3,2],E:[0,2,2,1,0,0],G:[3,2,0,0,0,3],A:[-1,0,2,2,2,0],Am:[-1,0,2,2,1,0],Em:[0,2,2,0,0,0],Dm:[-1,-1,0,2,3,1],
 C7:[-1,3,2,3,1,0],D7:[-1,-1,0,2,1,2],E7:[0,2,0,1,0,0],G7:[3,2,0,0,0,1],A7:[-1,0,2,0,2,0],B7:[-1,2,1,2,0,2],Am7:[-1,0,2,0,1,0],Em7:[0,2,0,0,0,0],Dm7:[-1,-1,0,2,1,1],
 Cmaj7:[-1,3,2,0,0,0],Fmaj7:[-1,-1,3,2,1,0],Amaj7:[-1,0,2,1,2,0],Dmaj7:[-1,-1,0,2,2,2],Gmaj7:[3,2,0,0,0,2],Dsus4:[-1,-1,0,2,3,3],Asus4:[-1,0,2,2,3,0],Esus4:[0,2,2,2,0,0],
 Bdim:[-1,2,3,4,3,-1],Bm7b5:[-1,2,3,2,3,-1]};
const ESH={'':[0,2,2,1,0,0],m:[0,2,2,0,0,0],'7':[0,2,0,1,0,0],m7:[0,2,0,0,0,0],maj7:[0,-1,1,1,0,-1],sus4:[0,2,2,2,0,0],dim:[0,1,2,0,-1,-1],m7b5:[0,-1,0,0,-1,-1]};
const ASH={'':[-1,0,2,2,2,0],m:[-1,0,2,2,1,0],'7':[-1,0,2,0,2,0],m7:[-1,0,2,0,1,0],maj7:[-1,0,2,1,2,0],sus4:[-1,0,2,2,3,0],dim:[-1,0,1,2,1,-1],m7b5:[-1,0,1,0,1,-1]};
function guitarShape(root,q){
  const key=NOTES[root]+QUAL[q].s;if(OPEN[key])return {fr:OPEN[key],open:true};
  const s=QUAL[q].s,e=(root-4+12)%12||12,a=(root-9+12)%12||12;
  const useE=ESH[s]&&(e<=a||!ASH[s]),r=useE?e:a,sh=useE?ESH[s]:ASH[s];
  return {fr:sh.map(v=>v<0?-1:v+r),open:false};
}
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
function ukeShape(root,q){
  const tones=QUAL[q].iv.map(i=>(root+i)%12),need=tones.length===4?tones.filter((_,j)=>j!==2):tones,OP=[67,60,64,69];let best=null;
  for(let s=0;s<=7;s++){const cand=OP.map(o=>{const c=[];for(let f=0;f<=s+3;f++)if((f===0||f>=Math.max(1,s))&&tones.includes((o+f)%12))c.push(f);return c;});
    if(cand.some(c=>!c.length))continue;
    const rec=(i,cur)=>{if(i===4){const pcs=cur.map((f,k)=>(OP[k]+f)%12);if(!need.every(t=>pcs.includes(t)))return;
        const pr=cur.filter(f=>f>0),span=pr.length?Math.max(...pr)-Math.min(...pr):0;if(span>3)return;
        const sc=cur.reduce((a,b)=>a+b,0)+span*2+pr.length+(new Set(pcs).size<tones.length?3:0);
        if(!best||sc<best.sc)best={sc,fr:[...cur]};return;}
      for(const f of cand[i]){cur.push(f);rec(i+1,cur);cur.pop();}};rec(0,[]);}
  return best?best.fr:[0,0,0,0];
}
// ================= Piano =================
function pianoSVG(root,q,title){
  const lo=48,hi=83,ivs=QUAL[q].iv,rh=ivs.map(i=>60+root+i),lh=48+root,fing=ivs.length===3?[1,3,5]:[1,2,3,5];
  const isB=m=>[1,3,6,8,10].includes(m%12),whites=[];for(let m=lo;m<=hi;m++)if(!isB(m))whites.push(m);
  const ww=14,W=whites.length*ww,H=120,wx={};whites.forEach((m,i)=>wx[m]=i*ww);let g='',b='';
  const lab=(m,x,y,cls,f)=>`<circle cx="${x}" cy="${y}" r="6" class="${cls}"/><text x="${x}" y="${y+3.5}" class="pf" text-anchor="middle">${f}</text>`;
  for(const m of whites){const on=rh.includes(m)||m===lh,x=wx[m];g+=`<rect x="${x}" y="22" width="${ww}" height="90" class="wk${on?(m===lh?' lh':' on'):''}"/>`;
    if(rh.includes(m))g+=lab(m,x+ww/2,98,'pd',fing[rh.indexOf(m)]);if(m===lh)g+=lab(m,x+ww/2,98,'pdl',5);}
  for(let m=lo;m<=hi;m++)if(isB(m)){const x=wx[m-1]+ww-4.5,on=rh.includes(m)||m===lh;
    b+=`<rect x="${x}" y="22" width="9" height="56" class="bk${on?(m===lh?' lh':' on'):''}"/>`;
    if(rh.includes(m))b+=lab(m,x+4.5,68,'pd',fing[rh.indexOf(m)]);if(m===lh)b+=lab(m,x+4.5,68,'pdl',5);}
  const t=`<text x="${W/2}" y="14" class="t" text-anchor="middle">${esc(title)}</text>`;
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
function diagram(c,small){
  if(!c||c.q<0)return `<div class="nc">Sin acorde (silencio o percusión)</div>`;
  const r=c.root,q=c.q,title=nm(r,q);
  if(st.inst==='guitar'){const cr=(r-st.capo+12)%12,s=guitarShape(cr,q),t=st.capo?`${nm(cr,q)} (suena ${title})`:title;return fretSVG(s.fr,s.open,cr,{},t,small);}
  if(st.inst==='uke')return fretSVG(ukeShape(r,q),false,r,{},title,small);
  if(st.inst==='piano')return small?`<div class="mini">${esc(title)}</div>`:pianoSVG(r,q,title);
  return small?`<div class="mini">${esc(title)}</div>`:bassSVG(r,q,title);
}
const NOTE_TXT={guitar:'Números = dedo (1 índice … 4 meñique). × = no tocar esa cuerda, ○ = cuerda al aire. En naranja, la nota raíz.',
 uke:'Afinación GCEA. Números de abajo = intervalo de cada cuerda respecto a la raíz (R).',
 piano:'Mano derecha: acorde en posición fundamental con digitación 1-3-5 (o 1-2-3-5). Mano izquierda (azul): la raíz con el dedo 5.',
 bass:'Resaltado: el patrón más cómodo (raíz R, quinta 5, tercera 3). Lo atenuado son las mismas notas en otras zonas del mástil.'};


// ================= Nivel de detalle =================
// beats: duración mínima de un acorde (en tiempos) · live: lo mismo en segundos para el modo en vivo
// thr: cuánta "evidencia" necesita un acorde nuevo para reemplazar al actual en vivo · alpha: suavizado
const LEVELS={
 basico:{t:'Básico',beats:2,live:0.9,thr:0.8,alpha:0.22,hold:0.5,lag:0.6,triads:true,dia:0.1,d:'Acordes que duran al menos dos tiempos, sólo mayores y menores. Para tocar sin perderse.'},
 intermedio:{t:'Intermedio',beats:1,live:0.5,thr:0.5,alpha:0.27,hold:0.3,lag:0.5,triads:false,dia:0.07,d:'Todos los acordes que duran al menos un tiempo, con séptimas.'},
 completo:{t:'Completo',beats:0.5,live:0.25,thr:0.3,alpha:0.32,hold:0.2,lag:0.4,triads:false,dia:0.05,d:'Todo lo que se detecta. Los acordes muy cortos (de paso) se ven pequeños y en gris.'}};
const LV=()=>LEVELS[st.level]||LEVELS.basico;
const triadQ=q=>q<0?q:({2:0,3:0,4:1,6:0,7:5}[q]??q);
function mergeSame(v){const o=[];for(const s of v){const L=o[o.length-1];if(L&&L.root===s.root&&L.q===s.q){L.end=s.end;}else o.push({...s});}return o;}
// Quita los acordes más cortos que minDur: cada uno se absorbe en el vecino más largo
function simplifySegs(segs,minDur,triads){
  let v=mergeSame(segs.map(s=>({...s,q:triads?triadQ(s.q):s.q})));
  for(;;){let mi=-1,md=Infinity;v.forEach((s,i)=>{const d=s.end-s.start;if(d<minDur&&d<md&&v.length>1&&!s.user){md=d;mi=i;}});if(mi<0)break;
    const p=v[mi-1],n=v[mi+1],tgt=!p?n:!n?p:(p.end-p.start>=n.end-n.start?p:n);
    if(tgt===p)p.end=v[mi].end;else n.start=v[mi].start;v.splice(mi,1);v=mergeSame(v);}
  return v;
}
const isPass=s=>st.level==='completo'&&s.end-s.start<0.6;
function renderLevels(){document.querySelectorAll('.lvl').forEach(b=>b.setAttribute('aria-pressed',b.dataset.l===st.level));const d=document.getElementById('lvlD');if(d)d.textContent=LV().d;}
document.addEventListener('click',e=>{const b=e.target.closest('.lvl');if(!b)return;st.level=b.dataset.l;savePref();renderLevels();document.dispatchEvent(new Event('prefs'));});
