// Letra con los acordes encima (como un cancionero) que avanza sola mientras suena la canción.
// De dónde sale la letra:
//  1) LRCLIB (lrclib.net): base de datos comunitaria y gratuita de letras sincronizadas (.lrc: cada línea con su minuto y segundo).
//     No es una fuente licenciada: sirve para el prototipo; para cobrar habría que pasar a un proveedor con licencia (p. ej. Musixmatch).
//  2) Pegarla o escribirla tú. Si no trae tiempos, la marcas tocando una tecla al empezar cada línea.
// Los acordes NO vienen de internet: son los que la app saca escuchando, con su hora exacta, y se colocan sobre la palabra
// que se está cantando en ese momento.
{
const ls={get:k=>{try{return localStorage.getItem(k);}catch(e){return null;}},set:(k,v)=>{try{localStorage.setItem(k,v);}catch(e){}},del:k=>{try{localStorage.removeItem(k);}catch(e){}}};
const API='https://lrclib.net/api';
let id=null,L=null,alts=[],state='idle',lview=ls.get('acv-view')==='lyrics'?'lyrics':'chords',marking=false,rows=[],rKey='',curRow=-1,curCh=null,userScrollAt=0,searchTok=0;

// ---------- Leer formatos
// LRC: "[01:23.45] texto". Una línea puede tener varias marcas (estribillos repetidos).
function parseLRC(txt){const out=[];let off=0;
  for(const raw of String(txt).split(/\r?\n/)){const m=raw.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]/i);if(m){off=+m[1]/1000;continue;}
    const tags=[...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];if(!tags.length)continue;
    const text=raw.replace(/\[[^\]]*\]/g,'').replace(/<\d+:\d+(?:\.\d+)?>/g,'').trim();
    for(const g of tags)out.push({t:Math.max(0,+g[1]*60+parseFloat(g[2].replace(':','.'))-off),text});}
  return out.sort((a,b)=>a.t-b.t);}
const isLRC=txt=>/^\s*\[\d{1,3}:\d{1,2}(?:[.:]\d+)?\]/m.test(txt);
// Texto normal: una línea por renglón; los renglones vacíos separan estrofas
function parsePlain(txt){const out=[];let br=false;
  for(const raw of String(txt).split(/\r?\n/)){const text=raw.trim();if(!text){br=out.length>0;continue;}out.push({t:null,text,br});br=false;}return out;}
const toLRC=lines=>lines.map(l=>l.t==null?l.text:`[${String(Math.floor(l.t/60)).padStart(2,'0')}:${(l.t%60).toFixed(2).padStart(5,'0')}] ${l.text}`).join('\n');

// ---------- Buscar en LRCLIB a partir del título del video
// "Soda Stereo - De Música Ligera (Official Video)" → artista "Soda Stereo", canción "De Música Ligera"
function cleanTitle(s){return String(s||'').replace(/\(.*?\)|\[.*?\]|【.*?】|「.*?」/g,' ').replace(/\s[|•·]\s.*$/,'')
  .replace(/\s+-?\s*(official|oficial)\s+(music\s+)?(video|v[ií]deo|audio|lyric\s+video|videoclip)\s*$/i,'').replace(/["“”]/g,'')
  .replace(/\s+(ft|feat|featuring)\.?\s.*$/i,'').replace(/\s+/g,' ').trim();}
const cleanAuthor=s=>String(s||'').replace(/\s*-\s*Topic$/i,'').replace(/VEVO$/i,'').replace(/\s*(official|oficial)\s*$/i,'').trim();
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9ñ ]+/g,' ').split(/\s+/).filter(w=>w.length>1);
function guess(title,author){const c=cleanTitle(title),p=c.split(/\s+[-–—~]\s+/);
  return p.length>=2?{artist:p[0].trim(),track:p.slice(1).join(' ').trim(),q:c}:{artist:cleanAuthor(author),track:c,q:(cleanAuthor(author)+' '+c).trim()};}
async function get(path){const ac=new AbortController(),to=setTimeout(()=>ac.abort(),10000);
  try{const r=await fetch(API+path,{signal:ac.signal});if(!r.ok)throw new Error('LRCLIB respondió '+r.status);return await r.json();}finally{clearTimeout(to);}}
// Puntuación de cada resultado: que coincidan las palabras del título, que dure lo mismo que el video y que traiga tiempos
function score(it,g,dur){const want=new Set(norm(g.artist+' '+g.track)),have=new Set(norm(it.artistName+' '+it.trackName));
  let hit=0;want.forEach(w=>{if(have.has(w))hit++;});const sim=want.size?hit/want.size:0;
  const dd=dur>0&&it.duration?Math.abs(it.duration-dur):0;
  return sim*4+(it.syncedLyrics?1.5:it.plainLyrics?0.5:0)-Math.min(2,dd/20)+(it.instrumental?-1:0);}
async function search(manual){
  const tok=++searchTok,vid=id;if(!vid||vid==='demo')return;
  let title=ACV.title();for(let i=0;!title&&i<8;i++){await new Promise(r=>setTimeout(r,700));title=ACV.title();}
  if(tok!==searchTok)return;if(!title){setState('none','No sé el nombre de la canción: pega la letra a mano.');return;}
  const g=guess(title,ACV.author()),dur=ACV.dur();setState('busy',`Buscando la letra de "${g.track}"…`);
  try{let res=[];const qs=[];
    if(g.artist&&g.track)qs.push(`/search?track_name=${encodeURIComponent(g.track)}&artist_name=${encodeURIComponent(g.artist)}`);
    qs.push(`/search?q=${encodeURIComponent(g.q)}`);
    if(g.artist&&g.track)qs.push(`/search?track_name=${encodeURIComponent(g.artist)}&artist_name=${encodeURIComponent(g.track)}`); // por si el título es "Canción - Artista"
    for(const q of qs){const r=await get(q);if(Array.isArray(r))res=res.concat(r.filter(x=>!res.some(y=>y.id===x.id)));if(res.some(x=>score(x,g,dur)>=4.5))break;}
    if(tok!==searchTok||vid!==id)return;
    alts=res.filter(x=>x.syncedLyrics||x.plainLyrics||x.instrumental).map(x=>({...x,sc:score(x,g,dur)})).sort((a,b)=>b.sc-a.sc).slice(0,8);
    const best=alts[0];
    if(!best||best.sc<2.5){setState('none',alts.length?'No encontré una letra que coincida seguro. Mira las opciones o pégala tú.':'Esta canción no está en LRCLIB. Puedes pegar la letra tú.');renderAlts();render(true);return;}
    useResult(best,manual);
  }catch(e){if(tok===searchTok)setState('none',`No pude buscar la letra (${e.name==='AbortError'?'tardó demasiado':e.message}). Puedes pegarla tú.`);}
}
function useResult(it,keepOff){
  const lines=it.syncedLyrics?parseLRC(it.syncedLyrics):parsePlain(it.plainLyrics||'');
  L={lines,synced:!!it.syncedLyrics,src:'lrclib',instrumental:!!it.instrumental,meta:{id:it.id,artist:it.artistName,track:it.trackName,dur:it.duration},off:keepOff&&L?L.off||0:0};
  state='ok';$('#lyMsg').textContent=L.synced?'':'Esta letra no trae tiempos: márcalos con "Marcar tiempos".';save();renderAlts();render(true);
}
function setState(s,msg){state=s;$('#lyMsg').textContent=msg||'';updBadge();}
function updBadge(){const b=$('#blyr');if(!b)return;const ok=L&&L.lines.length;b.dataset.s=state==='busy'?'busy':ok?(L.synced?'ok':'plain'):'none';
  b.title=state==='busy'?'Buscando la letra…':ok?(L.synced?'Letra sincronizada disponible':'Letra sin tiempos: márcalos tú'):'Sin letra todavía (L)';}

// ---------- Guardado por video (sólo en este navegador)
function save(){if(id&&id!=='demo'&&L)ls.set('acv-lyr-'+id,JSON.stringify(L));updBadge();}
function load(vid){id=vid;L=null;alts=[];marking=false;curRow=-1;rKey='';$('#lyAlt').hidden=true;$('#lyEd').hidden=true;setMark(false);
  if(!vid||vid==='demo'){setState('none',vid==='demo'?'La demo es instrumental: no tiene letra.':'');render(true);return;}
  const s=ls.get('acv-lyr-'+vid);if(s){try{L=JSON.parse(s);}catch(e){L=null;}}
  if(L){setState('ok','');render(true);}else{render(true);search(false);}if(lview==='lyrics')toStage();}

// ---------- Colocar los acordes sobre la letra
// Cada línea de LRC dice cuándo EMPIEZA. Suponemos que la línea se canta repartida de forma pareja en el tiempo
// (≈0,11 s por letra, sin pasar de la siguiente línea) y ponemos cada cambio de acorde sobre la palabra que toca en ese instante.
// Los cambios que caen después de cantar la línea (relleno instrumental) van al final; si el hueco es largo, en una fila aparte.
const ANT=0.3; // un cambio que llega un poquito antes de la línea pertenece a esa línea
function chordsList(){const V=ACV.segs()||[],out=[];let prev='';
  for(const g of V){const n=g.q>=0?nm(g.root,g.q):'';if(!n||n===prev){prev=n;continue;}out.push({t:g.start,name:n,user:!!g.user});prev=n;}return out;}
function chordAt(C,t){let c=null;for(const x of C){if(x.t<=t)c=x;else break;}return c;}
function build(){
  rows=[];if(!L||!L.lines.length)return;const C=chordsList(),off=L.off||0;
  const T=L.lines.map((l,i)=>({...l,i,te:l.t==null?null:l.t+off}));const timed=T.filter(l=>l.te!=null);
  const inst=(a,b,label)=>{const ch=C.filter(c=>c.t>=a&&c.t<b);if(ch.length)rows.push({kind:'inst',t:ch[0].t,label,chunks:[{text:'',ch}]});};
  if(timed.length)inst(-1,timed[0].te-ANT,'Intro');
  const end=Math.max(ACV.dur()||0,C.length?C[C.length-1].t+4:0);
  T.forEach(l=>{
    if(l.te==null){rows.push({kind:'line',t:null,i:l.i,br:l.br,chunks:[{text:l.text,ch:[]}]});return;}
    const k=timed.indexOf(l),nx=timed[k+1],a=l.te,b=nx?nx.te:Math.max(a+8,end),words=l.text.split(/\s+/).filter(Boolean);
    const chars=Math.max(1,l.text.length),D=Math.max(0.6,Math.min(b-a,Math.max(1.5,chars*0.11)));
    const chunks=(words.length?words:['']).map(w=>({text:w,ch:[]}));const starts=[];let p=0;words.forEach(w=>{starts.push(p);p+=w.length+1;});
    const inWin=C.filter(c=>c.t>=a-ANT&&c.t<b-ANT),tail=[];
    const first=chordAt(C,a+0.05);if(first&&!inWin.some(c=>c.t<a+0.5))chunks[0].ch.push({...first,carry:first.t<a-ANT});
    for(const c of inWin){
      if(c.t<a+D){const pos=Math.max(0,(c.t-a)/D*chars);let w=0;for(let j=0;j<starts.length;j++)if(Math.abs(starts[j]-pos)<Math.abs(starts[w]-pos))w=j;chunks[w].ch.push(c);}
      else tail.push(c);}
    const row={kind:'line',t:a,i:l.i,br:l.br,text:l.text,chunks,empty:!l.text};
    if(!l.text){row.chunks=[{text:'',ch:inWin.length?inWin:(first?[first]:[])}];row.kind='inst';rows.push(row);return;}
    if(tail.length&&b-(a+D)>6){rows.push(row);rows.push({kind:'inst',t:tail[0].t,label:nx?'':'Final',chunks:[{text:'',ch:tail}]});return;}
    if(tail.length)chunks.push({text:'',ch:tail});rows.push(row);});
}
function chordHtml(c){return `<b class="ch${c.carry?' carry':''}${c.user?' user':''}" data-t="${c.t.toFixed(2)}">${esc(c.name)}</b>`;}
function render(force){
  const box=$('#lyBody');if(!box)return;const k=[ACV.segsKey&&ACV.segsKey(),st.sp,st.capo,st.level,L&&L.off,L&&L.lines.length,L&&L.lines.filter(l=>l.t!=null).length,marking].join('|');
  if(!force&&k===rKey)return;rKey=k;build();curRow=-1;curCh=null;
  $('#lyMark').hidden=!(L&&L.lines.length);$('#lyOffBox').hidden=!(L&&L.lines.some(l=>l.t!=null));$('#lyOffV').textContent=fmtOff();
  $('#lySrc').innerHTML=!L?'':L.src==='lrclib'?`Letra: <a href="https://lrclib.net" target="_blank" rel="noopener">LRCLIB</a> (comunidad) · ${esc(L.meta.artist||'')} — ${esc(L.meta.track||'')}${L.synced?'':' · sin tiempos'}`:'Letra: pegada por ti'+(L.lines.some(l=>l.t==null)?' · faltan tiempos':'');
  if(!L||!L.lines.length){box.innerHTML=`<div class="lyempty">${L&&L.instrumental?'<p>Según LRCLIB esta canción es <b>instrumental</b>.</p>':''}<p>${state==='busy'?'Buscando la letra…':'Sin letra para este video.'}</p><button class="btn" data-act="paste">Pegar la letra</button></div>`;return;}
  const untimed=L.lines.some(l=>l.t==null);
  box.innerHTML=(untimed&&!marking?`<div class="lyhint">Esta letra no trae tiempos. Pulsa <b>Marcar tiempos</b>, reproduce la canción y toca <kbd>Enter</kbd> justo cuando empiece cada línea. Después los acordes se colocan solos encima.</div>`:'')+
    rows.map((r,j)=>{const hasCh=r.chunks.some(c=>c.ch.length);
      return `<div class="lr ${r.kind}${r.br?' br':''}${hasCh?'':' noch'}${r.t==null?' untimed':''}" data-j="${j}"${r.t!=null?` data-t="${r.t.toFixed(2)}"`:''}>${r.label?`<span class="lyl">${r.label}</span>`:''}${
        r.chunks.map(c=>`<span class="ck${c.text?'':' bare'}"><span class="chs">${c.ch.map(chordHtml).join('')}</span><span class="tx">${esc(c.text)||'&nbsp;'}</span></span>`).join('')}</div>`;}).join('');
}
const fmtOff=()=>{const o=L&&L.off||0;return (o>0?'+':'')+o.toFixed(Number.isInteger(Math.round(o*100)/10)?1:2).replace('.',',')+' s';};
function renderAlts(){const s=$('#lyAlt');if(alts.length<2&&!(alts.length&&(!L||L.meta&&L.meta.id!==alts[0].id))){s.hidden=true;return;}s.hidden=false;
  s.innerHTML='<option value="">Otras versiones…</option>'+alts.map((a,i)=>`<option value="${i}"${L&&L.meta&&L.meta.id===a.id?' selected':''}>${esc(a.artistName)} — ${esc(a.trackName)} (${fmt(a.duration||0)}${a.syncedLyrics?', con tiempos':a.instrumental?', instrumental':', sin tiempos'})</option>`).join('');}

// ---------- Movimiento: resaltar la línea que suena y desplazar la letra suave
function lyrTick(){
  if(lview==='lyrics'&&!$('#lmode').hidden&&!$('#lyr').hidden){render(false);
    const box=$('#lyBody'),t=ACV.dtime();let j=-1;for(let i=0;i<rows.length;i++)if(rows[i].t!=null&&rows[i].t-0.15<=t)j=i;
    if(marking){const nx=L.lines.findIndex(l=>l.t==null);j=rows.findIndex(r=>r.i===nx);}
    if(j!==curRow){box.querySelectorAll('.lr.on').forEach(e=>e.classList.remove('on'));box.querySelectorAll('.lr').forEach((e,i)=>e.classList.toggle('past',!marking&&j>=0&&+e.dataset.j<j));
      const el=box.querySelector(`.lr[data-j="${j}"]`);if(el)el.classList.add('on');curRow=j;}
    // acorde que suena ahora dentro de la letra
    const cur=chordAt(chordsList(),t),sel=cur&&`.ch[data-t="${cur.t.toFixed(2)}"]`;let best=null;
    if(sel)best=box.querySelector('.lr.on '+sel)||[...box.querySelectorAll(sel)].pop()||null;
    if(best!==curCh){if(curCh)curCh.classList.remove('now');if(best)best.classList.add('now');curCh=best;}
    // desplazamiento: la línea actual queda a un tercio de la altura; si tú mueves la letra, esperamos 4 s
    const el=curRow>=0&&box.querySelector(`.lr[data-j="${curRow}"]`);
    if(el&&performance.now()-userScrollAt>4000){const target=el.offsetTop-box.clientHeight*0.33,d=target-box.scrollTop;if(Math.abs(d)>1)box.scrollTop+=d*0.12;}
  }
  requestAnimationFrame(lyrTick);
}

// ---------- Marcar tiempos tocando (para letras sin tiempos)
function setMark(on){marking=on;$('#lyMarkBar').hidden=!on;$('#lyMark').setAttribute('aria-pressed',on);$('#lyMark').textContent=on?'Terminar de marcar':'Marcar tiempos';rKey='';updMark();}
function updMark(){if(!marking||!L)return;const i=L.lines.findIndex(l=>l.t==null);
  $('#lyMarkInfo').textContent=i<0?'¡Listo! Todas las líneas tienen tiempo.':`Línea ${i+1} de ${L.lines.length}: «${L.lines[i].text}»`;if(i<0)setTimeout(()=>{if(marking)setMark(false);},1200);}
function stamp(){if(!L)return;const i=L.lines.findIndex(l=>l.t==null);if(i<0)return;
  const t=Math.max(0,ACV.dtime()-(L.off||0)-0.15);if(i>0&&L.lines[i-1].t!=null&&t<L.lines[i-1].t)return; // 0,15 s: lo que tardamos en reaccionar
  L.lines[i].t=+t.toFixed(2);L.synced=L.lines.every(l=>l.t!=null);save();rKey='';updMark();}
function unstamp(){if(!L)return;let i=L.lines.findIndex(l=>l.t==null);i=i<0?L.lines.length-1:i-1;if(i<0)return;L.lines[i].t=null;L.synced=false;save();rKey='';updMark();}

// ---------- Vista: alternar Acordes / Letra
function setView(v){lview=v;ls.set('acv-view',v);const on=v==='lyrics';$('#lyr').hidden=!on;$('#lstage').classList.toggle('lyrmode',on);
  $('#blyr').setAttribute('aria-pressed',on);$('#blyr').querySelector('span').textContent=on?'Acordes':'Letra';rKey='';curRow=-1;if(on)render(true);}

// ---------- Eventos
document.addEventListener('acv-video',e=>load(e.detail.id));
$('#blyr').addEventListener('click',()=>{setView(lview==='lyrics'?'chords':'lyrics');if(lview==='lyrics')toStage();});
$('#lyOpt').addEventListener('click',()=>{const o=$('#lyr').classList.toggle('open');$('#lyOpt').setAttribute('aria-expanded',o);});
// En el celular: al abrir la letra, deja el video arriba y la letra debajo, sin tener que desplazar la página
function toStage(){if(innerWidth<=900&&!$('#lstage').hidden)setTimeout(()=>$('#lstage').scrollIntoView({block:'start',behavior:'smooth'}),60);}
$('#lyFind').addEventListener('click',()=>{L=null;if(id)ls.del('acv-lyr-'+id);render(true);search(true);});
$('#lyAlt').addEventListener('change',e=>{const a=alts[+e.target.value];if(a)useResult(a,true);});
$('#lyPaste').addEventListener('click',()=>{const ed=$('#lyEd');ed.hidden=!ed.hidden;if(!ed.hidden){$('#lyTxt').value=L?toLRC(L.lines):'';$('#lyTxt').focus();}});
$('#lyCancel').addEventListener('click',()=>{$('#lyEd').hidden=true;});
$('#lySave').addEventListener('click',()=>{const txt=$('#lyTxt').value;$('#lyEd').hidden=true;
  if(!txt.trim()){L=null;if(id)ls.del('acv-lyr-'+id);setState('none','Letra borrada.');render(true);return;}
  // Si pegas texto normal y había tiempos para esas mismas líneas, se conservan
  let lines=isLRC(txt)?parseLRC(txt):parsePlain(txt);
  if(!isLRC(txt)&&L&&L.lines.length){lines=lines.map((l,i)=>({...l,t:L.lines[i]&&L.lines[i].text===l.text?L.lines[i].t:l.t}));}
  L={lines,synced:lines.every(l=>l.t!=null),src:'user',meta:{},off:L?L.off||0:0};setState('ok','');save();render(true);
  if(!L.synced){setMark(true);}});
$('#lyMark').addEventListener('click',()=>setMark(!marking));
$('#lyTap').addEventListener('click',stamp);$('#lyUndo').addEventListener('click',unstamp);
$('#lyRestart').addEventListener('click',()=>{if(!L)return;L.lines.forEach(l=>l.t=null);L.synced=false;save();setMark(true);});
const setOff=d=>{if(!L)return;L.off=Math.round(Math.max(-30,Math.min(30,(L.off||0)+d))*20)/20;save();rKey='';};
$('#lyOffM').addEventListener('click',()=>setOff(-0.25));$('#lyOffP').addEventListener('click',()=>setOff(0.25));
const box=$('#lyBody');['wheel','touchstart','pointerdown','keydown'].forEach(ev=>box.addEventListener(ev,()=>{userScrollAt=performance.now();},{passive:true}));
box.addEventListener('click',e=>{const b=e.target.closest('[data-act="paste"]');if(b){$('#lyPaste').click();return;}
  if(marking)return;const ch=e.target.closest('.ch'),r=e.target.closest('.lr');const t=ch?+ch.dataset.t:r&&r.dataset.t!=null?+r.dataset.t:NaN;
  if(!isNaN(t)){ACV.seek(t-(st.sync||0)-0.4);userScrollAt=0;curRow=-1;}});
document.addEventListener('keydown',e=>{if($('#lmode').hidden||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
  if(marking&&(e.code==='Enter'||e.code==='ArrowDown'||e.code==='NumpadEnter')){e.preventDefault();stamp();}
  else if(marking&&e.code==='Backspace'){e.preventDefault();unstamp();}
  else if(e.code==='KeyL'&&!e.ctrlKey&&!e.metaKey&&ACV.vid()){e.preventDefault();setView(lview==='lyrics'?'chords':'lyrics');}});
document.addEventListener('prefs',()=>{rKey='';});
setView(lview);updBadge();requestAnimationFrame(lyrTick);
window.__lyr=()=>({L,rows,alts,state,lview,parseLRC,parsePlain,guess,cleanTitle,useResult,load,setView,build}); // para pruebas automáticas
}
