// Modo archivo: analiza una canción completa y la sigue en tiempo real
{
let A=null,view=[],buf=null,ctx=null,src=null,playing=false,startedAt=0,offset=0,token=0,curIdx=-1,nextBeat=0,songName='';
// ================= Funciones armónicas, rearmonización, recursos =================
const FUNC={0:'tónica',2:'supertónica',4:'mediante',5:'subdominante',7:'dominante',9:'superdominante',11:'sensible',3:'mediante',8:'submediante',10:'subtónica'};
function info(c){if(c.q<0)return 'sin acorde';const k=A.key,d=(c.root-k.tonic-st.tr+24)%12,dia=isDiatonic(k,(c.root-st.tr+12)%12,c.q===7?5:c.q);
  return `${roman(k,(c.root-st.tr+12)%12,c.q)} · ${dia?FUNC[d]||'':'fuera de la tonalidad'}`;}
const MODES=[
 {id:'orig',t:'Original',d:'Los acordes tal como se detectaron en la grabación.'},
 {id:'simple',t:'Simplificada',d:'Quita séptimas y suspensiones: sólo tríadas mayores y menores. Ideal para empezar a tocar la canción.'},
 {id:'jazz',t:'Con séptimas',d:'Cada acorde recibe la séptima que le corresponde según su función: maj7 en I y IV, 7 en V, m7 en ii, iii y vi. Suena más rico, tipo jazz o bossa.'},
 {id:'secdom',t:'Dominantes secundarias',d:'En la segunda mitad de cada acorde largo se inserta el V7 del acorde que viene. Crea tensión que "empuja" hacia el siguiente acorde.'},
 {id:'tritone',t:'Sustitución tritonal',d:'Sobre la versión con séptimas, cada acorde dominante que resuelve una quinta abajo se cambia por el dominante que está a un tritono (por ejemplo G7 → Db7). El bajo baja por semitonos.'},
 {id:'relative',t:'Relativos',d:'Una de cada dos veces, cada acorde se cambia por su relativo (C ↔ Am, F ↔ Dm). Comparten dos notas, así que la melodía sigue encajando con otro color.'}];
function jazzQ(key,root,q){const d=(root-key.tonic+12)%12,f=QUAL[q].fam;
  if(isDiatonic(key,root,q)){const M=key.mode==='mayor'?{0:'maj7',5:'maj7',7:'7',2:'m7',4:'m7',9:'m7',11:'m7b5'}:{0:'m7',2:'m7b5',3:'maj7',5:'m7',7:'7',8:'maj7',10:'7'};return QI[M[d]]??q;}
  return f==='M'?QI['7']:f==='m'?QI['m7']:q;}
function buildView(){
  const k=A.key,spb=60/A.bpm;let v=simplifySegs(A.segs,LV().beats*spb*0.9,LV().triads).map(s=>({...s,beats:Math.round((s.end-s.start)/spb)}));const nxt=i=>v.slice(i+1).find(s=>s.q>=0);
  if(st.mode==='simple')v.forEach(s=>{if(s.q>=0)s.q={2:0,3:0,4:1,6:0,7:5}[s.q]??s.q;});
  if(st.mode==='jazz'||st.mode==='tritone')v.forEach(s=>{if(s.q>=0)s.q=jazzQ(k,s.root,s.q);});
  if(st.mode==='tritone')v.forEach((s,i)=>{const n=nxt(i);if(s.q===2&&n&&n.root===(s.root+5)%12){s.root=(s.root+6)%12;s.sub=1;}});
  if(st.mode==='relative'){const seen={};v.forEach(s=>{if(s.q<0)return;const id=s.root+'-'+s.q;seen[id]=(seen[id]||0)+1;if(seen[id]%2===0){const f=QUAL[s.q].fam;
    if(f==='M'){s.root=(s.root+9)%12;s.q=1;s.sub=1;}else if(f==='m'){s.root=(s.root+3)%12;s.q=0;s.sub=1;}}});}
  if(st.mode==='secdom'){const out=[];v.forEach((s,i)=>{const n=nxt(i);
    if(s.q>=0&&n&&s.beats>=4&&n.root!==(s.root+5)%12){const mid=A.beats.reduce((b,x)=>Math.abs(x-(s.start+s.end)/2)<Math.abs(b-(s.start+s.end)/2)?x:b,s.start);
      if(mid>s.start&&mid<s.end){out.push({...s,end:mid});out.push({...s,start:mid,root:(n.root+7)%12,q:2,sub:1});return;}}out.push(s);});v=out;}
  v.forEach(s=>{if(s.q>=0)s.root=(s.root+st.tr+12)%12;});return v;}
function findRes(){
  const k=A.key,seq=A.segs.filter(s=>s.q>=0),tok=s=>((s.root-k.tonic+12)%12)+QUAL[s.q].fam,out={};
  const add=(id,t,d,time)=>{(out[id]||(out[id]={t,d,times:[]})).times.push(time);};
  const P=k.mode==='mayor'?[[['0M','7M','9m','5M'],'Progresión pop I–V–vi–IV','La progresión de cuatro acordes más usada del pop (Let It Be, No Woman No Cry…).'],
    [['9m','5M','0M','7M'],'Progresión pop vi–IV–I–V','La misma progresión pop empezando desde el acorde menor: suena más melancólica.'],
    [['0M','9m','5M','7M'],'Progresión doo-wop I–vi–IV–V','Típica de los años 50 y de muchas baladas.'],
    [['2m','7M','0M'],'ii–V–I','El "motor" de la armonía de jazz: preparación, tensión y resolución.']]
   :[[['0m','10M','8M','7M'],'Cadencia andaluza i–VII–VI–V','Bajada por grados típica del flamenco y la música latina.'],
    [['0m','8M','10M'],'i–VI–VII','Progresión épica muy usada en rock y música de cine.']];
  seq.forEach((s,i)=>{const a=tok(s),n=seq[i+1],b=n&&tok(n),d=(s.root-k.tonic+12)%12,dn=n&&(n.root-k.tonic+12)%12;
    for(const [pat,t,dd] of P)if(pat.every((p,j)=>seq[i+j]&&tok(seq[i+j])===p))add(t,t,dd,s.start);
    if(n&&d===7&&QUAL[s.q].fam==='M'&&dn===0)add('aut','Cadencia auténtica (V → I)','La dominante resuelve en la tónica: la sensación de "llegar a casa".',s.start);
    if(n&&d===5&&dn===0)add('plag','Cadencia plagal (IV → I)','Del cuarto grado a la tónica: el "amén" de la música de iglesia, muy usado en rock.',s.start);
    if(n&&d===7&&QUAL[s.q].fam==='M'&&((k.mode==='mayor'&&b==='9m')||(k.mode==='menor'&&b==='8M')))add('rota','Cadencia rota (V → vi)','La dominante "engaña" al oído y va a un acorde distinto de la tónica.',s.start);
    if(n&&QUAL[s.q].fam==='M'&&!isDiatonic(k,s.root,s.q)&&n.root===(s.root+5)%12&&isDiatonic(k,n.root,n.q))add('sec','Dominante secundaria',`Un acorde que no pertenece a la tonalidad pero funciona como "V" del siguiente (por ejemplo ${pcName(s.root)} → ${pcName(n.root)}).`,s.start);
    if(k.mode==='mayor'&&!isDiatonic(k,s.root,s.q)&&((QUAL[s.q].fam==='M'&&[3,8,10].includes(d))||(QUAL[s.q].fam==='m'&&d===5)))add('mix','Intercambio modal (acorde prestado)','Un acorde tomado de la tonalidad menor paralela (bIII, iv, bVI o bVII). Da un color nostálgico o épico.',s.start);
    if(n&&s.q===6&&n.root===s.root)add('sus','Suspensión que resuelve','El acorde sus4 retrasa la tercera y luego resuelve al acorde mayor.',s.start);});
  return Object.values(out);
}
function capoSuggest(){const u=[...new Set(view.filter(s=>s.q>=0).map(s=>s.root+'-'+s.q))].map(x=>x.split('-').map(Number));let best={c:0,n:-1};
  for(let c=0;c<=7;c++){const n=u.filter(([r,q])=>OPEN[NOTES[(r-c+12)%12]+QUAL[q].s]).length;if(n>best.n+(c?0:0)&&(c===0||n>=best.n+1))best={c,n};}return {...best,total:u.length};}

// ================= Pintar la interfaz =================
function renderAll(){
  setSpell({tonic:(A.key.tonic+st.tr+12)%12,mode:A.key.mode});view=buildView();curIdx=-1;
  const lane=$('#lane'),pps=70;lane.style.width=Math.ceil(A.dur*pps)+'px';
  lane.innerHTML=view.map((s,i)=>`<button class="seg${s.q<0?' ncs':''}${s.sub?' sub':''}${isPass(s)?' pass':''}" data-i="${i}" style="left:${s.start*pps}px;width:${Math.max(2,(s.end-s.start)*pps-3)}px"><b>${esc(nm(s.root,s.q))}</b><small>${s.q<0?'':esc(roman(A.key,(s.root-st.tr+12)%12,s.q))}</small></button>`).join('')+'<div id="ph" class="ph"></div>';
  const k=A.key,tk=(k.tonic+st.tr)%12,scale=(k.mode==='mayor'?[0,2,4,5,7,9,11]:[0,2,3,5,7,8,10]).map(i=>(tk+i)%12);
  const conf=Math.round(Math.max(0,Math.min(1,(k.score-k.alt.score)*6+0.5))*100);
  const dia=diatonic(k).filter(([g,f],i,a)=>a.findIndex(x=>x[0]===g)===i).map(([g,f])=>({root:(tk+g)%12,q:f==='M'?0:f==='m'?1:5}));
  $('#keyCard').innerHTML=`<h3>Tonalidad y pulso</h3><div class="big">${esc(nm(tk,k.mode==='mayor'?0:1).replace(/m$/,''))} ${k.mode}</div>
   <div class="meter"><i style="width:${conf}%"></i></div><p class="sm">Seguridad ${conf}% · alternativa: ${esc(nm((k.alt.tonic+st.tr)%12,0).replace(/m$/,''))} ${k.alt.mode}</p>
   <p><b>${Math.round(A.bpm)} BPM</b> · compás de 4/4 (supuesto) · ${view.filter(s=>s.q>=0).length} cambios de acorde</p>
   <p class="sm">Escala: ${scale.map(p=>esc(st.sp?SOLFEO[pcName(p)]:pcName(p))).join(' · ')}</p>
   <p class="sm">Acordes de la tonalidad (toca para escuchar):</p><div class="chips">${dia.map(c=>`<button class="chip" data-r="${c.root}" data-q="${c.q}">${esc(nm(c.root,c.q))}</button>`).join('')}</div>`;
  const res=findRes();
  $('#resCard').innerHTML=`<h3>Recursos musicales detectados</h3>`+(res.length?res.map(r=>`<div class="res"><b>${esc(r.t)}</b> <span class="cnt">×${r.times.length}</span><p class="sm">${esc(r.d)}</p><div class="chips">${r.times.slice(0,6).map(t=>`<button class="chip go" data-t="${t}">${fmt(t)}</button>`).join('')}</div></div>`).join(''):'<p class="sm">No se encontraron patrones conocidos todavía.</p>');
  $('#chroma').innerHTML=NOTES.map(n=>`<div class="cb"><i></i><span>${esc(st.sp?SOLFEO[n]:n)}</span></div>`).join('');
  $('#modes').innerHTML=MODES.map(m=>`<button class="mode${m.id===st.mode?' on':''}" data-m="${m.id}">${esc(m.t)}</button>`).join('');
  $('#modeExp').textContent=MODES.find(m=>m.id===st.mode).d;
  $('#trv').textContent=(st.tr>0?'+':'')+st.tr;
  const cs=capoSuggest();$('#capoBox').hidden=st.inst!=='guitar';
  $('#capoTip').textContent=cs.c?`Sugerencia: cejilla en traste ${cs.c} (${cs.n} de ${cs.total} acordes con formas abiertas)`:`Sin cejilla ya tienes ${cs.n} de ${cs.total} acordes con formas abiertas`;
  $('#capov').textContent=st.capo;$('#capoSug').dataset.c=cs.c;
  document.querySelectorAll('.tab').forEach(b=>b.setAttribute('aria-selected',b.dataset.i===st.inst));
  $('#nameSel').value=st.sp?'sp':'en';$('#song').textContent=songName;
  update(true);
}
function now(){return playing?ctx.currentTime-startedAt:offset;}
function update(force){
  if(!A)return;const t=now();let i=view.findIndex(s=>t>=s.start&&t<s.end);if(i<0)i=t>=A.dur?view.length-1:0;
  const c=view[i],n=view.slice(i+1).find(s=>s.q>=0);
  if(i!==curIdx||force){curIdx=i;$('#cur').textContent=nm(c.root,c.q);$('#curInfo').textContent=info(c);
    $('#dg').innerHTML=diagram(c,false);$('#dgN').innerHTML=n?diagram(n,true):'';$('#nxt').textContent=n?nm(n.root,n.q):'—';
    document.querySelectorAll('.seg.cur').forEach(e=>e.classList.remove('cur'));const el=document.querySelector(`.seg[data-i="${i}"]`);if(el)el.classList.add('cur');
    $('#dgNote').textContent=NOTE_TXT[st.inst];}
  const rem=c.end-t;$('#nxtIn').textContent=n?`en ${rem.toFixed(1)} s`:'';$('#nbar').style.transform=`scaleX(${Math.max(0,Math.min(1,1-rem/(c.end-c.start))).toFixed(3)})`;
  let b=0;while(b<A.beats.length&&A.beats[b]<=t)b++;const pos=((b-A.phase)%4+4)%4;
  document.querySelectorAll('#beats i').forEach((e,j)=>e.classList.toggle('on',j===pos));
  const pps=70,ph=$('#ph');if(ph)ph.style.left=(t*pps)+'px';const wrap=$('#laneWrap');
  if(playing||force)wrap.scrollLeft=t*pps-wrap.clientWidth*0.3;
  $('#time').textContent=fmt(t)+' / '+fmt(A.dur);if(!seeking)$('#seek').value=Math.round(t/A.dur*1000);
  const f=Math.max(0,Math.min(A.frames-1,Math.round((t-A.chromaOff)/A.chromaHop))),ch=A.chroma.subarray(f*12,f*12+12),mx=Math.max(...ch)||1;
  const tones=c.q>=0?QUAL[c.q].iv.map(x=>(c.root-st.tr+x+24)%12):[];
  document.querySelectorAll('#chroma .cb').forEach((e,j)=>{const jj=(j-st.tr+12)%12;e.firstChild.style.transform=`scaleY(${(ch[jj]/mx).toFixed(2)})`;e.classList.toggle('in',tones.includes(jj));});
  if(playing&&st.metro){while(nextBeat<A.beats.length&&A.beats[nextBeat]<t)nextBeat++;
    while(nextBeat<A.beats.length&&A.beats[nextBeat]<t+0.15){click(startedAt+A.beats[nextBeat],((nextBeat+1-A.phase)%4+4)%4===0);nextBeat++;}}
}
let seeking=false;
function loop(){update(false);if(playing)requestAnimationFrame(loop);}

// ================= Audio =================
function ensureCtx(){if(!ctx){const AC=window.AudioContext||window.webkitAudioContext;ctx=new AC();}return ctx;}
function play(){ensureCtx();ctx.resume();if(!buf)return;if(offset>=A.dur-0.05)offset=0;
  const my=++token;src=ctx.createBufferSource();src.buffer=buf;src.connect(ctx.destination);src.start(0,offset);startedAt=ctx.currentTime-offset;playing=true;
  nextBeat=A.beats.findIndex(b=>b>=offset);if(nextBeat<0)nextBeat=A.beats.length;
  src.onended=()=>{if(my!==token)return;playing=false;offset=A.dur;setBtn();update(true);};setBtn();requestAnimationFrame(loop);}
function pause(){if(!playing)return;offset=now();token++;try{src.stop();}catch(e){}playing=false;setBtn();}
function seek(t){const was=playing;if(was)pause();offset=Math.max(0,Math.min(A.dur-0.01,t));if(was)play();else update(true);}
function setBtn(){$('#play').innerHTML=playing?'<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>Pausa':'<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>Reproducir';}
function click(at,strong){const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=strong?1600:1000;g.gain.setValueAtTime(0.25,at);g.gain.exponentialRampToValueAtTime(0.001,at+0.05);o.connect(g).connect(ctx.destination);o.start(at);o.stop(at+0.06);}
function hear(root,q){ensureCtx();ctx.resume();const t=ctx.currentTime;[48+root,...QUAL[q].iv.map(i=>60+root+i)].forEach((m,k)=>{
  const o=ctx.createOscillator(),g=ctx.createGain();o.type='triangle';o.frequency.value=440*2**((m-69)/12);
  g.gain.setValueAtTime(0,t+k*0.04);g.gain.linearRampToValueAtTime(0.16,t+k*0.04+0.02);g.gain.exponentialRampToValueAtTime(0.001,t+1.6);o.connect(g).connect(ctx.destination);o.start(t+k*0.04);o.stop(t+1.7);});}

async function runAnalysis(mono,sr,name,notes){
  $('#prog').hidden=false;const bar=$('#prog i'),lab=$('#prog span');
  try{A=await analyze(mono,sr,(p,m)=>{bar.style.width=(p*100)+"%";lab.textContent=m;},notes?{notes,mix:EAR_MIX,repeat:true}:{repeat:true});}
  catch(e){lab.textContent='No se pudo analizar este audio: '+e.message;return;}
  {const kc=keyFromChords(A.segs);if(kc)A.key={...A.key,...kc,ranking:A.key.ranking};}
  songName=name;st.tr=0;st.capo=0;offset=0;$('#app').hidden=false;$('#prog').hidden=true;renderAll();
}
async function loadFile(file){
  pause();$('#prog').hidden=false;$('#prog span').textContent='Decodificando audio…';$('#prog i').style.width='3%';
  try{const ab=await file.arrayBuffer(),OAC=window.OfflineAudioContext||window.webkitOfflineAudioContext;
    const dec=await new OAC(1,1,44100).decodeAudioData(ab);buf=dec;
    const off=new OAC(1,Math.ceil(dec.duration*11025),11025),s=off.createBufferSource();s.buffer=dec;s.connect(off.destination);s.start();
    const r=await off.startRendering();
    // Oído neuronal (si el navegador lo soporta): notas a 22050 Hz
    $('#prog span').textContent='Escuchando con la red neuronal…';const off2=new OAC(1,Math.ceil(dec.duration*EAR_SR),EAR_SR),s2=off2.createBufferSource();s2.buffer=dec;s2.connect(off2.destination);s2.start();
    const r2=await off2.startRendering(),notes=await Ear.notes(r2.getChannelData(0),p=>{$('#prog i').style.width=(5+p*40)+'%';},true);
    await runAnalysis(r.getChannelData(0),11025,file.name.replace(/\.[^.]+$/,''),notes);}
  catch(e){$('#prog span').textContent='No se pudo leer el archivo. Prueba con MP3 o WAV.';}
}
async function loadDemo(){pause();const d=demoSong(22050);
  try{buf=new AudioBuffer({length:d.x.length,sampleRate:22050,numberOfChannels:1});buf.copyToChannel(d.x,0);}catch(e){buf=null;}
  const y=new Float32Array(d.x.length>>1);for(let i=0;i<y.length;i++)y[i]=(d.x[2*i]+d.x[2*i+1])/2;
  await runAnalysis(y,11025,'Demo: canción sintetizada en Do mayor, 96 BPM');}

// ================= Eventos =================
$('#file').addEventListener('change',e=>{const f=e.target.files[0];if(f)loadFile(f);e.target.value='';});
document.addEventListener('dragover',e=>e.preventDefault());
document.addEventListener('drop',e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(f&&/audio|video/.test(f.type||'audio'))loadFile(f);});
$('#demo').addEventListener('click',loadDemo);
$('#play').addEventListener('click',()=>{if(!buf&&A){ensureCtx();}playing?pause():play();});
$('#seek').addEventListener('input',e=>{seeking=true;$('#time').textContent=fmt(e.target.value/1000*A.dur)+' / '+fmt(A.dur);});
$('#seek').addEventListener('change',e=>{seeking=false;seek(e.target.value/1000*A.dur);});
$('#lane').addEventListener('click',e=>{const b=e.target.closest('.seg');if(b){const s=view[+b.dataset.i];seek(s.start+0.001);if(!playing)hear(s.root,s.q<0?0:s.q);}});
document.addEventListener('click',e=>{const c=e.target.closest('.chip');if(!c)return;if(c.dataset.t)seek(+c.dataset.t);else hear(+c.dataset.r,+c.dataset.q);});
$('#dg').addEventListener('click',()=>{const c=view[curIdx];if(c&&c.q>=0)hear(c.root,c.q);});
$('#tabs').addEventListener('click',e=>{const b=e.target.closest('.tab');if(!b)return;st.inst=b.dataset.i;savePref();document.dispatchEvent(new Event('prefs'));});
$('#modes').addEventListener('click',e=>{const b=e.target.closest('.mode');if(!b)return;st.mode=b.dataset.m;renderAll();});
$('#trm').addEventListener('click',()=>{st.tr=Math.max(-6,st.tr-1);renderAll();});
$('#trp').addEventListener('click',()=>{st.tr=Math.min(6,st.tr+1);renderAll();});
$('#capom').addEventListener('click',()=>{st.capo=Math.max(0,st.capo-1);renderAll();});
$('#capop').addEventListener('click',()=>{st.capo=Math.min(9,st.capo+1);renderAll();});
$('#capoSug').addEventListener('click',e=>{st.capo=+e.target.dataset.c||0;renderAll();});
$('#nameSel').addEventListener('change',e=>{st.sp=e.target.value==='sp';savePref();document.dispatchEvent(new Event('prefs'));});
$('#metro').addEventListener('change',e=>{st.metro=e.target.checked;if(A)nextBeat=A.beats.findIndex(b=>b>=now());});
document.addEventListener('keydown',e=>{if(!A||document.getElementById('fmode').hidden||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
  if(e.code==='Space'){e.preventDefault();playing?pause():play();}
  if(e.code==='ArrowRight'&&view[curIdx+1])seek(view[curIdx+1].start+0.001);
  if(e.code==='ArrowLeft'&&curIdx>=0)seek(view[Math.max(0,now()-view[curIdx].start<1?curIdx-1:curIdx)].start+0.001);});
document.addEventListener('prefs',()=>{if(A)renderAll();});
document.addEventListener('pause-file',pause);
setBtn();loadDemo();
}
