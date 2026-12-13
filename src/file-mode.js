// Archivo: la última carga completa publica juntos audio, análisis y preferencias de canción.
{
let A=null,view=[],media=null,mediaURL=null,sourceFile=null,fileId=null,songName='',ctx=null,scheduler=null,raf=0;
let lyricReference=[],videoReference=null,fileVideo=null,linkRequest=null,loadId=0,loading=false,curIdx=-1,nextBeat=0,seeking=false,manual={},lyrics=[],edits=[],history=[],selected=null,plan=[],planOn=false,memory=false;
const activeKey=()=>manual.key||(A?.key?.reliable?A.key:null);
const activeBPM=()=>manual.bpm||(A?.pulseReliable?A.bpm:null);
const activeMeter=()=>manual.meter||'4/4';
const beatsPerBar=()=>parseInt(activeMeter(),10);
const beatPhase=beats=>customBeats?upperBeat(beats,(manual.origin||0)+0.01)%beatsPerBar():A.phase||0;
let customBeats=null;
const activeBeats=()=>customBeats||(A?.pulseReliable?A.beats:[]);
const now=()=>media?.currentTime||0;
const playing=()=>!!media&&!media.paused;

const FUNC={0:'tónica',2:'supertónica',4:'mediante',5:'subdominante',7:'dominante',9:'superdominante',11:'sensible',3:'mediante',8:'submediante',10:'subtónica'};
function info(c){if(c.q<0)return 'sin acorde';const k=activeKey();if(!k)return "";const d=(c.root-k.tonic-st.tr+24)%12,dia=isDiatonic(k,(c.root-st.tr+12)%12,c.q);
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
  const k=activeKey(),spb=60/(activeBPM()||120);
  const base=combineEdits(A.segs.map(g=>({s:g.start,e:g.end,r:g.root,q:g.q})),edits)
    .map(g=>({start:g.s,end:g.e,root:g.r,q:g.q,user:g.src==='user'}));
  const original=simplifySegs(base,LV().beats*spb*0.9,LV().triads).map(s=>({...s,beats:Math.round((s.end-s.start)/spb)}));
  let v=original.map(s=>({...s}));const nxt=i=>v[i+1]?.q>=0&&Math.abs(v[i+1].start-v[i].end)<0.02?v[i+1]:null;
  if(st.mode==='simple')v.forEach(s=>{if(s.q>=0)s.q={2:0,3:0,4:1,6:0,7:5}[s.q]??s.q;});
  if(k&&(st.mode==='jazz'||st.mode==='tritone'))v.forEach(s=>{if(s.q>=0)s.q=jazzQ(k,s.root,s.q);});
  if(st.mode==='tritone')v.forEach((s,i)=>{const n=nxt(i);if(s.q===2&&n&&n.root===(s.root+5)%12){s.root=(s.root+6)%12;s.sub=1;}});
  if(st.mode==='relative'){const seen={};v.forEach(s=>{if(s.q<0)return;const id=s.root+'-'+s.q;seen[id]=(seen[id]||0)+1;if(seen[id]%2===0){const f=QUAL[s.q].fam;
    if(f==='M'){s.root=(s.root+9)%12;s.q=1;s.sub=1;}else if(f==='m'){s.root=(s.root+3)%12;s.q=0;s.sub=1;}}});}
  if(st.mode==='secdom'){const out=[];v.forEach((s,i)=>{const n=nxt(i);
    if(s.q>=0&&n&&s.beats>=beatsPerBar()&&n.root!==(s.root+5)%12){const mid=activeBeats().reduce((b,x)=>Math.abs(x-(s.start+s.end)/2)<Math.abs(b-(s.start+s.end)/2)?x:b,s.start);
      if(mid>s.start&&mid<s.end){out.push({...s,end:mid});out.push({...s,start:mid,root:(n.root+7)%12,q:2,sub:1});return;}}out.push(s);});v=out;}
  v.forEach(s=>{
    const old=original[findSpan(original,(s.start+s.end)/2)];
    if(old&&(old.q!==s.q||old.root!==s.root))s.sub=1;
    if(s.q>=0)s.root=(s.root+st.tr+12)%12;
  });return v;}
function findRes(){
  const k=activeKey();if(!k)return [];const seq=A.segs.filter(s=>s.q>=0),tok=s=>((s.root-k.tonic+12)%12)+QUAL[s.q].fam,out={};
  const add=(id,t,d,time)=>{(out[id]||(out[id]={t,d,times:[]})).times.push(time);};
  const P=k.mode==='mayor'?[[['0M','7M','9m','5M'],'Progresión pop I–V–vi–IV','La progresión de cuatro acordes más usada del pop (Let It Be, No Woman No Cry…).'],
    [['9m','5M','0M','7M'],'Progresión pop vi–IV–I–V','La misma progresión pop empezando desde el acorde menor: suena más melancólica.'],
    [['0M','9m','5M','7M'],'Progresión doo-wop I–vi–IV–V','Típica de los años 50 y de muchas baladas.'],
    [['2m','7M','0M'],'ii–V–I','El "motor" de la armonía de jazz: preparación, tensión y resolución.']]
   :[[['0m','10M','8M','7M'],'Cadencia andaluza i–VII–VI–V','Bajada por grados típica del flamenco y la música latina.'],
    [['0m','8M','10M'],'i–VI–VII','Progresión épica muy usada en rock y música de cine.']];
  seq.forEach((s,i)=>{const a=tok(s),n=seq[i+1]?.start<=s.end+0.04?seq[i+1]:null,b=n&&tok(n),d=(s.root-k.tonic+12)%12,dn=n&&(n.root-k.tonic+12)%12;
    for(const [pat,t,dd] of P)if(pat.every((p,j)=>seq[i+j]&&tok(seq[i+j])===p&&(!j||seq[i+j].start<=seq[i+j-1].end+0.04)))add(t,t,dd,s.start);
    if(n&&d===7&&QUAL[s.q].fam==='M'&&dn===0)add('aut','Cadencia auténtica (V → I)','La dominante resuelve en la tónica: la sensación de "llegar a casa".',s.start);
    if(n&&d===5&&dn===0&&QUAL[s.q].fam===(k.mode==='mayor'?'M':'m'))add('plag','Cadencia plagal (IV → I)','Del cuarto grado a la tónica: el "amén" de la música de iglesia, muy usado en rock.',s.start);
    if(n&&d===7&&QUAL[s.q].fam==='M'&&((k.mode==='mayor'&&b==='9m')||(k.mode==='menor'&&b==='8M')))add('rota','Cadencia rota (V → vi)','La dominante "engaña" al oído y va a un acorde distinto de la tónica.',s.start);
    if(n&&QUAL[s.q].fam==='M'&&!isDiatonic(k,s.root,s.q)&&n.root===(s.root+5)%12&&isDiatonic(k,n.root,n.q))add('sec','Dominante secundaria',`Un acorde que no pertenece a la tonalidad pero funciona como "V" del siguiente (por ejemplo ${pcName(s.root)} → ${pcName(n.root)}).`,s.start);
    if(k.mode==='mayor'&&!isDiatonic(k,s.root,s.q)&&((QUAL[s.q].fam==='M'&&[3,8,10].includes(d))||(QUAL[s.q].fam==='m'&&d===5)))add('mix','Intercambio modal (acorde prestado)','Un acorde tomado de la tonalidad menor paralela (bIII, iv, bVI o bVII). Da un color nostálgico o épico.',s.start);
    if(n&&s.q===6&&n.root===s.root&&[0,2,3].includes(n.q))add('sus','Suspensión que resuelve','El acorde sus4 retrasa la tercera y luego resuelve al acorde mayor.',s.start);});
  return Object.values(out);
}
function capoSuggest(){const u=[...new Set(view.filter(s=>s.q>=0).map(s=>s.root+'-'+s.q))].map(x=>x.split('-').map(Number));let best={c:0,n:-1};
  for(let c=0;c<=7;c++){const n=u.filter(([r,q])=>OPEN[NOTES[(r-c+12)%12]+QUAL[q].s]).length;if(n>best.n+(c?0:0)&&(c===0||n>=best.n+1))best={c,n};}return {...best,total:u.length};}

const mixer=attachPracticeMix($('#fileMix'),{
  media:()=>media,context:ensureCtx,play,title:()=>songName,
  async rememberSource(){
    const id=fileId,blob=sourceFile,video=fileVideo;
    const chart=chartFor(songName,view,activeBPM(),activeMeter(),lyrics);
    if(!id||(!blob&&id!=='file-demo'))return false;
    if(blob)await storedAudio('put',id,blob);
    if(video)localWrite('acv-rehearsal-'+video,{id});
    return saveLibrary(id,chart,'file');
  },
  setMix(on){
    if(on){
      $('#fband').checked=false;
      media.playbackRate=1;practice.setSpeed(1);
    }
    if(media)media.muted=on||$('#fband').checked;
    syncScheduler();setBtn();
  }
});
const panel=$('#filePractice');
panel.append($('#practiceTemplate').content.cloneNode(true));
const practice=attachPractice(panel,{
  time:now,view:()=>view,seek,play,pause,speed:setSpeed,rate:()=>media?.playbackRate||1,isPlaying:playing,
  chart:()=>chartFor(songName,view,activeBPM(),activeMeter(),lyrics),
  lyrics(lines){lyrics=lines;saveFileState();update(true);},
  memory(on){memory=on;update(true);},click:countClick
});
const setRhythmUI=attachRhythm(panel,{time:now,manual(config){
  if(!A)return;manual=config;refreshBeats();saveFileState();renderAll();
}});
panel.querySelector('[data-act="positions"]').onclick=e=>{
  planOn=!planOn;e.target.setAttribute('aria-pressed',planOn);renderAll();
};
panel.querySelector('[data-act="library"]').onclick=async ()=>{
  if(!A)return;
  const status=panel.querySelector('[data-act="status"]'),id=fileId;
  const chart=chartFor(songName,view,activeBPM(),activeMeter(),lyrics);
  if(id==='file-demo'){saveLibrary(id,chart,'file');status.textContent='Demo guardada.';return;}
  try{
    if(sourceFile)await storedAudio('put',id,sourceFile);
    status.textContent=saveLibrary(id,chart,sourceFile?'file':'chart')?'Canción guardada en este navegador.':'No se pudo guardar el cifrado.';
  }catch{
    saveLibrary(id,chart,'chart');status.textContent='Se guardó el cifrado. El navegador no pudo conservar una copia local del audio.';
  }
};
function saveFileState(){
  if(!fileId)return;
  const ok=localWrite('acv-file-'+fileId,{version:1,manual,lyrics,edits});
  if(!ok)$('#fedMsg').textContent='El navegador no tiene espacio para guardar los cambios.';
}
function refreshBeats(){
  customBeats=A&&(manual.bpm||manual.origin!=null||manual.meter==='6/8')?
    pulseTimes(activeBPM()||A.bpm||100,manual.origin||0,A.dur,activeMeter()):null;
  syncScheduler();
}
function renderAll(){
  if(!A)return;
  const k=activeKey(),tk=k?(k.tonic+st.tr+12)%12:null;
  setSpell(k?{...k,tonic:tk}:null);
  view=buildView();plan=planOn?plannedVoicings(view):[];curIdx=-1;
  const lane=$('#lane'),pps=70;
  lane.style.width=Math.ceil(A.dur*pps)+'px';
  lane.innerHTML=view.map((s,i)=>{
    const mark=(s.q<0?' ncs':'')+(s.sub||s.user?' sub':'')+(isPass(s)?' pass':'');
    const degree=k&&s.q>=0?esc(roman(k,(s.root-st.tr+12)%12,s.q)):'';
    return '<button class="seg'+mark+'" data-i="'+i+'" aria-label="'+esc(nm(s.root,s.q)+' en '+stamp(s.start))+
      '" style="left:'+(s.start*pps)+'px;width:'+Math.max(2,(s.end-s.start)*pps-3)+'px"><b>'+
      esc(nm(s.root,s.q))+'</b><small>'+degree+'</small></button>';
  }).join('')+'<div id="ph" class="ph"></div>';
  const tempo=activeBPM();
  const scale=k?(k.mode==='mayor'?[0,2,4,5,7,9,11]:[0,2,3,5,7,8,10]).map(i=>(tk+i)%12):[];
  const dia=k?diatonic(k).map(([g,f])=>({root:(tk+g)%12,q:f==='M'?0:f==='m'?1:5})):[];
  const names=scale.map(p=>esc(noteLabel(p,st.sp))).join(' · ');
  $('#keyCard').innerHTML='<h3>Tonalidad y pulso</h3><div class="big">'+(k?esc(nm(tk,0))+' '+k.mode:'Tonalidad indeterminada')+
    '</div><p>'+(tempo?'<b>'+Math.round(tempo)+' BPM</b>':'Pulso indeterminado')+' · '+activeMeter()+
    (manual.meter?'':' (supuesto)')+' · '+view.filter(s=>s.q>=0).length+' acordes</p>'+
    (k?'<p class="sm">Escala: '+names+'</p><div class="chips">'+dia.map(c=>'<button class="chip" data-r="'+c.root+
      '" data-q="'+c.q+'">'+esc(nm(c.root,c.q))+'</button>').join('')+'</div>':'');
  const resources=findRes();
  $('#resCard').innerHTML='<h3>Recursos musicales detectados</h3>'+(resources.length?resources.map(r=>
    '<div class="res"><b>'+esc(r.t)+'</b> <span class="cnt">×'+r.times.length+'</span><p class="sm">'+esc(r.d)+
    '</p><div class="chips">'+r.times.slice(0,6).map(t=>'<button class="chip go" data-t="'+t+'">'+fmt(t)+'</button>').join('')+'</div></div>'
  ).join(''):'<p class="sm">No se encontraron patrones conocidos todavía.</p>');
  $('#chroma').innerHTML=NOTES.map(n=>'<div class="cb"><i></i><span>'+esc(st.sp?SOLFEO[n]:n)+'</span></div>').join('');
  $('#modes').innerHTML=MODES.map(m=>'<button class="mode'+(m.id===st.mode?' on':'')+'" data-m="'+m.id+
    '" aria-pressed="'+(m.id===st.mode)+'">'+esc(m.t)+'</button>').join('');
  $('#modeExp').textContent=MODES.find(m=>m.id===st.mode).d;
  $('#trv').textContent=(st.tr>0?'+':'')+st.tr;
  const cs=capoSuggest();$('#capoBox').hidden=st.inst!=='guitar';
  $('#capoTip').textContent=cs.c?'Sugerencia: cejilla en traste '+cs.c+' ('+cs.n+' de '+cs.total+' acordes con formas abiertas)':
    'Sin cejilla ya tienes '+cs.n+' de '+cs.total+' acordes con formas abiertas';
  $('#capov').textContent=st.capo;$('#capoSug').dataset.c=cs.c;
  document.querySelectorAll('#tabs .tab').forEach(b=>b.setAttribute('aria-pressed',b.dataset.i===st.inst));
  $('#nameSel').value=st.sp?'sp':'en';$('#song').textContent=songName;
  update(true);
}
function update(force=false){
  if(!A||!view.length)return;
  const t=now(),index=findSpan(view,t);
  const i=index<0?(t>=A.dur?view.length-1:0):index;
  const c=view[i],nIndex=view.findIndex((s,j)=>j>i&&s.q>=0),n=view[nIndex];
  const sound=c&&c.q>=0?nm(c.root,c.q):'N.C.';
  $('#hearChord').disabled=memory||c.q<0;
  if(i!==curIdx||force){
    curIdx=i;$('#cur').textContent=memory?'—':sound;$('#curInfo').textContent=memory?'Ensayo de memoria':info(c);
    $('#dg').innerHTML=memory?'':diagram(c,false,plan[i]);$('#dgN').innerHTML=n&&!memory?diagram(n,true,plan[nIndex]):'';
    $('#nxt').textContent=n&&!memory?nm(n.root,n.q):'—';
    $('#lane .seg.cur')?.classList.remove('cur');$('#lane .seg[data-i="'+i+'"]')?.classList.add('cur');
    $('#dgNote').textContent=memory?'':(planOn?voicingTip(c,n,plan[i],plan[nIndex]):'')||NOTE_TXT[st.inst];
  }
  $('#nxtIn').textContent=n&&!memory?'en '+Math.max(0,(n.start-t)/(media.playbackRate||1)).toFixed(1)+' s':'';
  $('#nbar').style.transform='scaleX('+(!memory?clamp((t-c.start)/Math.max(0.01,c.end-c.start),0,1).toFixed(3):0)+')';
  const beats=activeBeats(),count=beatsPerBar(),beat=upperBeat(beats,t),phase=beatPhase(beats);
  const pos=(beat-phase+count)%count;
  const group=$('#beats');
  if(group.children.length!==count)group.replaceChildren(...Array.from({length:count},()=>document.createElement('i')));
  Array.from(group.children).forEach((dot,j)=>dot.classList.toggle('on',j===pos));
  const pps=70,ph=$('#ph');if(ph)ph.style.left=(t*pps)+'px';
  $('#laneWrap').hidden=memory;
  if(!memory&&(playing()||force))$('#laneWrap').scrollLeft=t*pps-$('#laneWrap').clientWidth*0.3;
  $('#time').textContent=fmt(t)+' / '+fmt(A.dur);if(!seeking)$('#seek').value=Math.round(t/A.dur*1000);
  const f=clamp(Math.round((t-A.chromaOff)/A.chromaHop),0,A.frames-1),ch=A.chroma.subarray(f*12,f*12+12),mx=Math.max(...ch)||1;
  const tones=c.q>=0?QUAL[c.q].iv.map(x=>(c.root-st.tr+x+24)%12):[];
  document.querySelectorAll('#chroma .cb').forEach((el,j)=>{
    const jj=(j-st.tr+12)%12;el.firstChild.style.transform='scaleY('+(ch[jj]/mx).toFixed(2)+')';el.classList.toggle('in',tones.includes(jj));
  });
  $('#lyricFile').hidden=memory||!lyrics.length;paintLyrics($('#lyricFile'),lyrics,t,view);
  practice.tick(t,playing());
}
function frame(){
  raf=0;update();
  if(playing()&&!raf)raf=requestAnimationFrame(frame);
}
function stopFrame(){if(raf)cancelAnimationFrame(raf);raf=0;}
function setBtn(){
  $('#play').innerHTML=playing()||mixer.waiting()?'<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>Pausa':
    '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>Reproducir';
}
function play(){
  if(!media)return;
  if(media.ended||now()>=A.dur-0.035)seek(0);
  if(!mixer.play()){setBtn();return;}
  resumeSynth();
  media.play().catch(()=>{$('#fedMsg').textContent='El navegador no pudo reproducir el audio. Pulsa reproducir para reintentar.';});
}
function pause(){
  practice.cancelCount();mixer.pause();media?.pause();stopFrame();stopScheduler();setBtn();
}
function seek(t){
  if(!media||!A)return;
  media.currentTime=clamp(t,0,Math.max(0,A.dur-0.01));
  mixer.seek();syncScheduler();update(true);
}
function setSpeed(v){
  if(!media||mixer.active()&&v!==1)return false;
  media.preservesPitch=true;media.webkitPreservesPitch=true;media.playbackRate=v;syncScheduler();return true;
}

function ensureCtx(){return ctx??=new (window.AudioContext||window.webkitAudioContext)();}
function resumeSynth(){try{ensureCtx().resume().catch(()=>{});}catch{}}
function countClick(strong){
  resumeSynth();if(ctx)midiVoice(ctx,ctx.destination,strong?90:84,ctx.currentTime+0.015,0.065,0.12,'sine');
}
function hear(root,q){
  if(q<0)return;
  resumeSynth();if(!ctx)return;
  const at=ctx.currentTime+0.015;
  [48+root,...QUAL[q].iv.map(i=>60+root+i)].forEach((m,k)=>midiVoice(ctx,ctx.destination,m,at+k*0.04,1.5,0.13));
}
function upperBeat(beats,t){
  let l=0,r=beats.length;
  while(l<r){const m=(l+r)>>1;if(beats[m]<=t)l=m+1;else r=m;}
  return l;
}
let synthBus=null;
function stopScheduler(){
  clearInterval(scheduler);scheduler=null;
  if(synthBus){synthBus.disconnect();synthBus=null;}
}
function syncScheduler(){
  stopScheduler();
  if(!playing()||!A||!ctx||!$('#metro').checked&&!$('#fband').checked)return;
  const beats=activeBeats(),count=beatsPerBar(),phase=beatPhase(beats);
  nextBeat=upperBeat(beats,now()-0.04);
  synthBus=ctx.createGain();synthBus.connect(ctx.destination);
  const tick=()=>{
    if(!playing()||!synthBus||media.seeking)return;
    const t=now(),speed=media.playbackRate;
    while(nextBeat<beats.length&&beats[nextBeat]<t-0.045)nextBeat++;
    while(nextBeat<beats.length&&beats[nextBeat]<=t+0.13*speed){
      const target=beats[nextBeat],at=ctx.currentTime+Math.max(0.005,(target-t)/speed);
      const strong=(nextBeat+1-phase+count)%count===0;
      if($('#metro').checked)midiVoice(ctx,synthBus,strong?91:85,at,0.05,0.09,'sine');
      if($('#fband').checked){
        const chord=view[findSpan(view,target+0.002)];
        const len=(beats[nextBeat+1]?beats[nextBeat+1]-target:60/(activeBPM()||100))/speed;
        bandAt(ctx,synthBus,chord,at,len,nextBeat+1-phase,{
          bass:$('#fbandBass').checked,piano:$('#fbandPiano').checked,guitar:$('#fbandGuitar').checked,drum:$('#fbandDrum').checked
        });
      }
      nextBeat++;
    }
  };
  tick();scheduler=setInterval(tick,35);
}

function publish(id,result,file,name,blob,prefs,associatedVideo=null){
  pause();mixer.source(null);if(mediaURL)URL.revokeObjectURL(mediaURL);
  mediaURL=URL.createObjectURL(blob);
  const visual=$('#fvisual'),video=blob.type.startsWith('video/')||!blob.type.startsWith('audio/')&&/\.(mp4|webm|mov|m4v)$/i.test(file?.name||'');
  media=video?document.createElement('video'):new Audio();
  media.preload='auto';media.src=mediaURL;
  visual.hidden=!video;visual.replaceChildren();
  if(video){media.playsInline=true;visual.append(media);}
  mixer.source(blob);
  media.preservesPitch=true;
  const current=media;
  media.onplay=()=>{
    if(current!==media)return;
    setBtn();syncScheduler();mixer.tick();if(!raf)raf=requestAnimationFrame(frame);
  };
  media.onpause=()=>{if(current===media){mixer.mediaPaused();stopScheduler();stopFrame();setBtn();update(true);}};
  media.onended=()=>{if(current===media)practice.ended();};
  media.muted=$('#fband').checked;
  media.onseeking=()=>{if(current===media)mixer.mediaPaused();};
  media.onseeked=()=>{if(current===media){mixer.seek();syncScheduler();}};
  media.onerror=()=>{if(current===media)$('#fedMsg').textContent='El archivo se analizó, pero el navegador no reproduce este formato.';};
  A=result;sourceFile=file;fileId=id;fileVideo=associatedVideo;songName=name;lyrics=normalizeLyrics(Array.isArray(prefs?.lyrics)?prefs.lyrics:[]);
  manual=prefs?.manual||{};edits=Array.isArray(prefs?.edits)?prefs.edits.filter(g=>g&&Number.isFinite(g.s)&&Number.isFinite(g.e)&&
    g.s>=0&&g.e>g.s&&g.e<=result.dur+0.01&&Number.isInteger(g.q)&&g.q>=-1&&g.q<QUAL.length&&
    (g.q<0||Number.isInteger(g.r)&&g.r>=0&&g.r<12)):[];
  history=[];selected=null;st.tr=0;st.mode='orig';$('#fedUndo').disabled=true;$('#fedTarget').textContent='';
  practice.reset();practice.showLyrics(lyrics);setRhythmUI(manual);refreshBeats();
  $('#app').hidden=false;$('#prog').hidden=true;setBtn();renderAll();
}
function progress(id,value,label){
  if(id!==loadId)return;
  $('#prog').hidden=false;$('#prog i').style.width=(value*100)+'%';$('#prog span').textContent=label;
}
async function calculate(id,mono,notes,commit){
  if(id!==loadId)return;
  const opts=notes?{notes,mix:EAR_MIX,repeat:true}:{repeat:true};
  const a=await AnalysisWork('analyze',[mono,EAR_SR/2,opts],(p,m)=>progress(id,0.42+p*0.58,m));
  if(id!==loadId)return;
  if(a.key.reliable){const k=keyFromChords(a.segs);if(k)a.key={...a.key,...k};}
  commit(a);
}
async function loadFile(file,identity,openMix=false){
  const reference=$('#useReferenceLyrics').checked?lyricReference:null;
  const associatedVideo=$('#linkAuthorizedAudio').checked?videoReference:null;
  linkRequest?.abort();linkRequest=null;
  const id=++loadId;loading=true;
  const key=identity||'file:'+file.name+':'+file.size+':'+file.lastModified;
  progress(id,0.03,'Decodificando audio…');
  try{
    const bytes=await file.arrayBuffer(),OAC=window.OfflineAudioContext||window.webkitOfflineAudioContext;
    if(id!==loadId)return;
    const decoded=await new OAC(1,1,EAR_SR).decodeAudioData(bytes);
    if(id!==loadId)return;
    const audio=new OAC(1,Math.max(2,Math.ceil(decoded.duration*EAR_SR)),EAR_SR);
    const source=audio.createBufferSource();source.buffer=decoded;source.connect(audio.destination);source.start();
    const mono=(await audio.startRendering()).getChannelData(0);
    if(id!==loadId)return;
    progress(id,0.06,'Escuchando con la red neuronal…');
    const notes=await Ear.notes(mono,p=>progress(id,0.06+p*0.35,'Escuchando con la red neuronal…'),true);
    if(id!==loadId)return;
    const name=file.name.replace(/\.[^.]+$/,'')||file.name;
    await calculate(id,half(mono),notes,result=>{
      const prefs=localRead('acv-file-'+key,{})||{};
      if(reference?.length&&!prefs.lyrics?.length){
        prefs.lyrics=reference.filter(line=>line.t<=result.dur);
      }
      publish(key,result,file,name,file,prefs,associatedVideo);
      if(associatedVideo)$('#linkAuthorizedAudio').checked=false;
      if(reference){saveFileState();$('#useReferenceLyrics').checked=false;}
      if(openMix&&!$('#fmode').hidden)mixer.activate();
    });
  }catch(e){progress(id,0,'No se pudo cargar el archivo. Prueba con MP3 o WAV.');}
  finally{if(id===loadId)loading=false;}
}
async function loadDemo(){
  linkRequest?.abort();linkRequest=null;
  const id=++loadId;loading=true;progress(id,0.03,'Preparando la demo…');
  try{
    const d=demoSong(EAR_SR);
    await calculate(id,half(d.x),null,result=>publish('file-demo',result,null,'Demo: canción sintetizada en Do mayor, 96 BPM',
      waveBlob(d.x,EAR_SR),localRead('acv-file-file-demo',{})));
  }catch(e){progress(id,0,'No se pudo cargar la demo: '+e.message);}
  finally{if(id===loadId)loading=false;}
}

function chooseEdit(s){
  if(!A||!s)return;
  const spans=combineEdits(A.segs.map(g=>({s:g.start,e:g.end,r:g.root,q:g.q})),edits);
  selected=spans.find(g=>s.start>=g.s-0.001&&s.start<g.e-0.0001)||null;
  if(!selected)return;
  chordSelects($('#fedR'),$('#fedQ'));$('#fedR').value=Math.max(0,selected.r);$('#fedQ').value=selected.q;
  $('#fedStart').value=selected.s.toFixed(3);$('#fedEnd').value=selected.e.toFixed(3);
  $('#fedTarget').textContent=chordName(selected.r,selected.q,st.sp)+' '+stamp(selected.s)+'–'+stamp(selected.e);
  const alternatives=candidates(A.beatFeat,selected);
  $('#fedOptions').innerHTML=alternatives.length?'Alternativas: '+alternatives.map(c=>
    '<button class="btn" data-r="'+c.r+'" data-q="'+c.q+'">'+esc(chordName(c.r,c.q,st.sp))+'</button>').join(' '):'';
  $('#fedMsg').textContent='';
}
function commitEdits(next){
  history.push(edits);if(history.length>40)history.shift();edits=next;
  $('#fedUndo').disabled=false;saveFileState();renderAll();syncScheduler();
  chooseEdit({start:selected?.s??now()});
}
function editValue(){
  if(!selected)return null;
  const s=$('#fedStart').valueAsNumber,e=$('#fedEnd').valueAsNumber,q=+$('#fedQ').value;
  if(!Number.isFinite(s)||!Number.isFinite(e)||s<0||e<=s||e>A.dur+0.001){
    $('#fedMsg').textContent='El intervalo debe estar dentro de la grabación.';return null;
  }
  return {s,e,q,r:q<0?-1:+$('#fedR').value,src:'user'};
}
$('#fedOptions').onclick=e=>{
  const b=e.target.closest('[data-r]');if(!b)return;
  $('#fedR').value=b.dataset.r;$('#fedQ').value=b.dataset.q;hear(+b.dataset.r,+b.dataset.q);
};
$('#fedSave').onclick=()=>{
  const g=editValue();if(g)commitEdits(putSpans(cutSpans(edits,selected.s,selected.e),g.s,g.e,[g]));
};
$('#fedSplit').onclick=()=>{
  const g=editValue();if(!g)return;
  const mid=(g.s+g.e)/2;
  commitEdits(putSpans(cutSpans(edits,selected.s,selected.e),g.s,g.e,[{...g,e:mid},{...g,s:mid}]));
};
$('#fedJoin').onclick=()=>{
  const g=editValue();if(!g)return;
  const next=combineEdits(A.segs.map(x=>({s:x.start,e:x.end,r:x.root,q:x.q})),edits)
    .find(x=>Math.abs(x.s-selected.e)<0.01&&x.e>selected.e);
  if(!next){$('#fedMsg').textContent='No hay un tramo contiguo.';return;}
  g.e=next.e;commitEdits(putSpans(edits,g.s,g.e,[g]));
};
$('#fedRepeat').onclick=()=>{
  const g=editValue();if(!g)return;
  const span=similarSpan(combineEdits(A.segs.map(x=>({s:x.start,e:x.end,r:x.root,q:x.q})),edits),selected);
  if(!span||span.src==='user'){$('#fedMsg').textContent='No hay una repetición similar sin editar.';return;}
  commitEdits(putSpans(putSpans(edits,g.s,g.e,[g]),span.s,span.e,[{...g,s:span.s,e:span.e}]));
};
$('#fedRestore').onclick=()=>{if(selected)commitEdits(cutSpans(edits,selected.s,selected.e));};
$('#fedUndo').onclick=()=>{
  if(!history.length)return;
  edits=history.pop();$('#fedUndo').disabled=!history.length;saveFileState();renderAll();syncScheduler();
  chooseEdit({start:selected?.s??now()});
};

async function loadDirect(text){
  let url;
  try{url=new URL(text.trim());}catch{return;}
  const allowed=url.protocol==='https:'||url.origin===location.origin&&url.protocol==='http:';
  if(!allowed||url.username||url.password||isYouTubeMedia(url)){
    const id=++loadId;linkRequest?.abort();linkRequest=null;loading=false;
    progress(id,0,'Introduce un enlace directo HTTPS a una grabación. Los enlaces de YouTube se abren en su propio modo.');
    return;
  }
  linkRequest?.abort();
  const request=new AbortController(),id=++loadId;linkRequest=request;loading=true;
  progress(id,0.03,'Abriendo enlace directo…');
  try{
    const response=await fetch(url,{credentials:'omit',signal:request.signal});
    if(!response.ok||response.url&&isYouTubeMedia(new URL(response.url)))throw new Error('Fuente no compatible');
    const blob=await response.blob();
    if(id!==loadId)return;
    if(!blob.size||blob.type.includes('text/html'))throw new Error('El enlace no apunta a una grabación');
    const path=url.pathname.split('/').filter(Boolean).at(-1);
    let name=path||'Grabación del enlace';
    try{name=decodeURIComponent(name);}catch{}
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url.href));
    if(id!==loadId)return;
    const key='url:'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    linkRequest=null;
    await loadFile(new File([blob],name,{type:blob.type,lastModified:0}),key);
  }catch(error){
    if(id===loadId&&error.name!=='AbortError')progress(id,0,'No se pudo abrir el enlace. Usa un enlace directo a una grabación de un servidor que permita el acceso (CORS).');
  }finally{if(id===loadId){linkRequest=null;loading=false;}}
}
$('#fLinkForm').onsubmit=e=>{e.preventDefault();loadDirect($('#fLink').value);};
$('#chooseFile').onclick=()=>$('#file').click();
$('#file').addEventListener('change',e=>{const f=e.target.files[0];if(f)loadFile(f);e.target.value='';});
document.addEventListener('dragover',e=>{if(!$('#fmode').hidden&&e.dataTransfer?.types.includes('Files'))e.preventDefault();});
document.addEventListener('drop',e=>{
  if($('#fmode').hidden)return;
  const f=e.dataTransfer?.files[0];if(!f)return;e.preventDefault();
  if(!f.type||/^(audio|video)\//.test(f.type))loadFile(f);
});
$('#demo').onclick=loadDemo;
$('#play').onclick=()=>playing()||mixer.waiting()?pause():play();
$('#seek').oninput=e=>{if(A){seeking=true;$('#time').textContent=fmt(+e.target.value/1000*A.dur)+' / '+fmt(A.dur);}};
$('#seek').onchange=e=>{seeking=false;if(A)seek(+e.target.value/1000*A.dur);};
$('#lane').onclick=e=>{
  const s=view[+e.target.closest('.seg')?.dataset.i];if(!s)return;
  seek(s.start+0.001);chooseEdit(s);if(!playing())hear(s.root,s.q);
};
$('#app').addEventListener('click',e=>{
  const c=e.target.closest('.chip');if(!c)return;
  if(c.dataset.t!=null)seek(+c.dataset.t);else if(c.dataset.q!=null)hear(+c.dataset.r,+c.dataset.q);
});
$('#dg').onclick=$('#hearChord').onclick=()=>{const c=view[curIdx];if(c&&!memory)hear(c.root,c.q);};
$('#tabs').onclick=e=>{const b=e.target.closest('.tab');if(b){st.inst=b.dataset.i;savePref();document.dispatchEvent(new Event('prefs'));}};
$('#modes').onclick=e=>{const b=e.target.closest('.mode');if(b){st.mode=b.dataset.m;renderAll();syncScheduler();}};
for(const [id,d] of [['#trm',-1],['#trp',1]])$(id).onclick=()=>{st.tr=clamp(st.tr+d,-6,6);renderAll();syncScheduler();};
for(const [id,d] of [['#capom',-1],['#capop',1]])$(id).onclick=()=>{st.capo=clamp(st.capo+d,0,9);renderAll();syncScheduler();};
$('#capoSug').onclick=e=>{st.capo=+e.target.dataset.c||0;renderAll();};
$('#nameSel').onchange=e=>{st.sp=e.target.value==='sp';savePref();document.dispatchEvent(new Event('prefs'));};
$('#metro').onchange=()=>{st.metro=$('#metro').checked;resumeSynth();syncScheduler();};
$('#fband').onchange=()=>{
  if(!media)return;
  if($('#fband').checked&&mixer.active())mixer.stop();
  media.muted=$('#fband').checked;resumeSynth();syncScheduler();
};
$('#fbandGuide').onclick=()=>{
  if(A){const chart=chartFor(songName,view,activeBPM(),activeMeter(),lyrics);
    const role=$('#fbandRole').value;
    downloadData(songFileName(songName)+'-'+(role==='all'?'banda':role)+'.txt',bandGuide(chart,role),'text/plain;charset=utf-8');}
};
document.addEventListener('keydown',e=>{
  if(!A||$('#fmode').hidden||editableTarget(e)||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.code==='Space'){e.preventDefault();playing()||mixer.waiting()?pause():play();}
  if(e.code==='ArrowRight'&&view[curIdx+1]){e.preventDefault();seek(view[curIdx+1].start+0.001);}
  if(e.code==='ArrowLeft'&&view[curIdx]){
    e.preventDefault();seek(view[Math.max(0,now()-view[curIdx].start<1?curIdx-1:curIdx)].start+0.001);
  }
});
document.addEventListener('prefs',()=>{if(!$('#fmode').hidden)renderAll();});
document.addEventListener('pause-file',pause);
document.addEventListener('offer-file-lyrics',e=>{
  lyricReference=normalizeLyrics(e.detail?.lyrics||[]);
  videoReference=/^[\w-]{11}$/.test(e.detail?.id||'')?e.detail.id:null;
  $('#fileLyricReference').hidden=!lyricReference.length&&!videoReference;
  $('#fileReferenceLyrics').hidden=!lyricReference.length;
  $('#fileReferenceAudio').hidden=!videoReference;
  $('#useReferenceLyrics').checked=false;
  $('#linkAuthorizedAudio').checked=false;
});
document.addEventListener('show-file',()=>{if(!A&&!loading)loadDemo();else if(A)renderAll();});
document.addEventListener('library-file',async e=>{
  linkRequest?.abort();linkRequest=null;
  const item=e.detail,openId=++loadId;loading=true;
  if(item.mix)resumeSynth();
  if(item.id==='file-demo'){loadDemo();return;}
  progress(openId,0,'Abriendo archivo local…');
  try{
    const file=await storedAudio('get',item.id);
    if(loadId!==openId)return;
    if(file){loadFile(file,item.id,!!item.mix);return;}
    progress(openId,0,'Selecciona el archivo original para volver a reproducir esta canción.');
  }catch{progress(openId,0,'No se pudo recuperar la grabación local.');}
  finally{if(openId===loadId)loading=false;}
});
setBtn();
}
