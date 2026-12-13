// Datos del cifrado y controles de práctica, compartidos por YouTube y Archivo.
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const editableTarget=e=>e.target instanceof Element&&!!e.target.closest('input,select,textarea,button,a,summary,[contenteditable]:not([contenteditable="false"]),[role="button"]');
const localRead=(id,fallback)=>{
  try{return JSON.parse(localStorage.getItem(id))??fallback;}catch{return fallback;}
};
function localWrite(id,value){
  try{localStorage.setItem(id,JSON.stringify(value));return true;}catch{return false;}
}
function readStoredSong(id,title=''){
  const saved=localRead(id,null);
  const clean={segs:[],auto:[],edits:[],key:null,title,version:2};
  if(!saved||typeof saved!=='object'||!Array.isArray(saved.segs))return clean;
  const valid=spans=>spans.filter(g=>g&&Number.isFinite(g.s)&&Number.isFinite(g.e)&&g.s>=0&&g.e>g.s&&
    Number.isInteger(g.q)&&g.q>=-1&&g.q<QUAL.length&&(g.q<0||Number.isInteger(g.r)&&g.r>=0&&g.r<12))
    .map(g=>({...g,r:g.q<0?-1:g.r})).sort((a,b)=>a.s-b.s);
  clean.segs=valid(saved.segs);
  clean.auto=Array.isArray(saved.auto)?valid(saved.auto):clean.segs.filter(g=>g.src!=='user');
  clean.edits=Array.isArray(saved.edits)?valid(saved.edits):clean.segs.filter(g=>g.src==='user');
  clean.edits=clean.edits.map(g=>({...g,src:'user'}));
  if(saved.key&&Number.isInteger(saved.key.tonic)&&saved.key.tonic>=0&&saved.key.tonic<12&&['mayor','menor'].includes(saved.key.mode))clean.key=saved.key;
  if(Number.isFinite(saved.bpm)&&saved.bpm>=30&&saved.bpm<=300)clean.bpm=saved.bpm;
  for(const prop of ['beats','tot'])if(Array.isArray(saved[prop]))clean[prop]=saved[prop].filter(Number.isFinite);
  if(Array.isArray(saved.feat))clean.feat=saved.feat.filter(f=>f&&Number.isFinite(f.s)&&Number.isFinite(f.e)&&f.e>f.s&&
    Array.isArray(f.c)&&f.c.length===12&&f.c.every(Number.isFinite)&&Array.isArray(f.b)&&f.b.length===12&&f.b.every(Number.isFinite));
  if(Array.isArray(saved.lyrics))clean.lyrics=normalizeLyrics(saved.lyrics);
  if(Array.isArray(saved.instrumentMarks))clean.instrumentMarks=saved.instrumentMarks
    .filter(g=>g&&Number.isFinite(g.t)&&g.t>=0&&Array.isArray(g.labels))
    .map(g=>({t:g.t,labels:g.labels.filter(s=>typeof s==='string').slice(0,10)}))
    .sort((a,b)=>a.t-b.t);
  if(saved.meter&&[3,4,6].includes(saved.meter))clean.meter=saved.meter;
  if(saved.manual&&typeof saved.manual==='object'){
    const {bpm,origin,key,meter}=saved.manual,m={};
    if(Number.isFinite(bpm)&&bpm>=30&&bpm<=300)m.bpm=bpm;
    if(Number.isFinite(origin)&&origin>=0)m.origin=origin;
    if(key&&Number.isInteger(key.tonic)&&key.tonic>=0&&key.tonic<12&&['mayor','menor'].includes(key.mode))m.key=key;
    if(['3/4','4/4','6/8'].includes(meter))m.meter=meter;
    clean.manual=m;
  }
  if(!title&&typeof saved.title==='string')clean.title=saved.title;
  // Acordes compartidos: pendiente de subir (dirty) y de dónde vino la versión (cloud)
  if(saved.dirty===true)clean.dirty=true;
  if(saved.cloud&&typeof saved.cloud==='object')clean.cloud={at:String(saved.cloud.at||'').slice(0,40),n_user:Number.isInteger(saved.cloud.n_user)?saved.cloud.n_user:0};
  return clean;
}
function cutSpans(spans,start,end){
  const out=[];
  for(const g of spans){
    if(g.e<=start||g.s>=end){out.push(g);continue;}
    if(g.s<start)out.push({...g,e:start});
    if(g.e>end)out.push({...g,s:end});
  }
  return out;
}
function putSpans(spans,start,end,replace,protectEdits=false){
  const edits=protectEdits?spans.filter(g=>g.src==='user'&&g.s<end&&g.e>start):[];
  let next=cutSpans(spans,start,end).concat(replace);
  for(const edit of edits)next=cutSpans(next,edit.s,edit.e).concat(edit);
  return next.sort((a,b)=>a.s-b.s);
}
function findSpan(spans,t){
  let lo=0,hi=spans.length;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(spans[mid].start<=t)lo=mid+1;else hi=mid;
  }
  const i=lo-1;
  return i>=0&&t<spans[i].end?i:-1;
}
function makeCells(spans,beats,end){
  const points=Array.from(new Set([0,end,...beats,...spans.flatMap(g=>[g.start,g.end])]
    .filter(t=>t>=0&&t<=end).map(t=>Math.round(t*1000)/1000))).sort((a,b)=>a-b);
  const beatSet=new Map(beats.map((t,i)=>[Math.round(t*1000)/1000,i]));
  const cells=[];
  let previous,active=-1;
  for(let j=0;j+1<points.length;j++){
    const s=points[j],e=points[j+1],mid=(s+e)/2;
    while(active+1<spans.length&&spans[active+1].start<=mid)active++;
    const g=active>=0&&mid<spans[active].end?spans[active]:null;
    cells.push({s,e,g,lab:g!==previous||j===0,beat:beatSet.get(s)});
    previous=g;
  }
  return cells;
}
function normalizeLyrics(lines){
  return lines.filter(l=>l&&Number.isFinite(l.t)&&l.t>=0&&typeof l.text==='string'&&l.text.trim())
    .map(l=>{
      const line={t:l.t,text:l.text.trim()};
      if(Array.isArray(l.words)){
        const words=l.words.filter(w=>w&&Number.isFinite(w.t)&&w.t>=line.t&&typeof w.text==='string'&&w.text.trim())
          .sort((a,b)=>a.t-b.t).map(w=>({t:w.t,text:w.text}));
        if(words.length)line.words=words;
      }
      return line;
    }).sort((a,b)=>a.t-b.t);
}
function parseLyrics(text){
  const lines=[];
  const stamp=/\[(\d+):(\d+(?:[.,]\d+)?)\]/g;
  const word=/<(\d+):(\d+(?:[.,]\d+)?)>/g;
  const seconds=m=>+m[1]*60+Number(m[2].replace(',','.'));
  for(const raw of text.split(/\r?\n/)){
    const stamps=[...raw.matchAll(stamp)];
    if(!stamps.length)continue;
    const body=raw.replace(stamp,'').trim(),markers=[...body.matchAll(word)];
    const lyric=body.replace(word,'').trim(),base=seconds(stamps[0]);
    for(const m of stamps){
      const t=seconds(m),line={t,text:lyric};
      if(markers.length){
        line.words=markers.map((w,i)=>({t:t+seconds(w)-base,text:body.slice(w.index+w[0].length,markers[i+1]?.index??body.length)}));
      }
      lines.push(line);
    }
  }
  return normalizeLyrics(lines);
}
function paintLyrics(el,lines,t,view){
  if(!lines?.length){if(el.dataset.line!=='empty'){el.textContent='';el.dataset.line='empty';}return;}
  let i=lines.findIndex(l=>l.t>t);
  i=i<0?lines.length-1:i-1;
  const active=lines[i],upcoming=lines[i+1],start=active?.t??0,end=upcoming?.t??Infinity;
  const chords=active?view.filter(g=>g.q>=0&&g.start<end&&g.end>start):[];
  const tag=JSON.stringify([active,upcoming,chords.map(g=>[g.start,nm(g.root,g.q)])]);
  if(tag===el.dataset.line)return;
  el.dataset.line=tag;
  let words='';
  if(active?.words?.length){
    let last=null;
    words=active.words.map(w=>{
      const j=findSpan(view,w.t),g=view[j];
      const name=g&&g.q>=0&&g!==last?nm(g.root,g.q):'';
      last=g;
      return '<span class="lyricWord"><b>'+esc(name||' ')+'</b><span>'+esc(w.text)+'</span></span>';
    }).join('');
  }else if(active)words=(chords.length?'<b>'+esc(chords.map(g=>nm(g.root,g.q)).join(' · '))+'</b> ':'')+'<strong>'+esc(active.text)+'</strong>';
  el.innerHTML=words+(upcoming?'<p class="sm">'+esc(upcoming.text)+'</p>':'');
}
function downloadData(name,data,type){
  const url=URL.createObjectURL(new Blob([data],{type}));
  const a=document.createElement('a');a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
const songFileName=name=>String(name||'acordes').replace(/[\\/:*?"<>|]/g,'-').slice(0,90);
const stamp=t=>{
  const n=Math.round(t*100);
  return Math.floor(n/6000)+':'+String(Math.floor(n/100)%60).padStart(2,'0')+'.'+String(n%100).padStart(2,'0');
};
function chartFor(title,view,bpm,meter,lyrics=[]){
  return {format:'acordes-en-vivo',version:1,title,bpm,meter,lyrics,segs:view.map(g=>({s:g.start,e:g.end,r:g.root,q:g.q,src:g.user?'user':'beat'}))};
}
function chartText(chart){
  const lines=chart.segs.map(g=>stamp(g.s)+' – '+stamp(g.e)+'  '+chordName(g.r,g.q,st.sp));
  return [chart.title,chart.bpm?Math.round(chart.bpm)+' BPM · '+chart.meter:'Compás '+chart.meter,'',...lines].join('\n');
}
function midiChart(chart){
  const u=n=>[n>>>24,n>>>16&255,n>>>8&255,n&255];
  const vlq=n=>{
    const out=[n&127];
    while((n>>=7)>0)out.unshift(n&127|128);
    return out;
  };
  const bpm=chart.bpm||120,tempo=Math.round(60000000/bpm),ticks=t=>Math.round(t*bpm*8);
  const events=chart.segs.flatMap(g=>g.q<0?[]:QUAL[g.q].iv.flatMap(iv=>{
    const n=60+g.r+iv;
    return [[ticks(g.s),0x90,n,80],[Math.max(ticks(g.s)+1,ticks(g.e)),0x80,n,0]];
  })).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const track=[0,255,81,3,tempo>>>16,tempo>>>8&255,tempo&255];
  let last=0;
  for(const [t,status,n,v] of events){track.push(...vlq(t-last),status,n,v);last=t;}
  track.push(0,255,47,0);
  return new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,...u(track.length),...track]);
}
function attachPractice(panel,api){
  const ui=id=>panel.querySelector('[data-act="'+id+'"]');
  const state={a:null,b:null,loop:false,attempts:0,lesson:null,memory:false,count:0};
  let countTimer=0,jumpTime=0,countEnd=0,midiAccess=null,midiEnabled=false,midiStreak=0;
  const heldNotes=new Map(),midiInputs=new Set();
  const report=text=>{ui('status').textContent=text;};
  const render=()=>{
    ui('a').textContent=state.a==null?'Marcar A':'A '+stamp(state.a);
    ui('b').textContent=state.b==null?'Marcar B':'B '+stamp(state.b);
    ui('loop').setAttribute('aria-pressed',state.loop);
    ui('memory').setAttribute('aria-pressed',state.memory);
    ui('loop').textContent=state.loop?'Parar bucle':'Activar bucle';
  };
  const range=(a,b)=>{
    if(!(b-a>=0.25)){report('Marca un tramo de al menos un cuarto de segundo.');return false;}
    state.a=a;state.b=b;render();return true;
  };
  const reset=()=>{
    clearInterval(countTimer);countTimer=0;countEnd=0;
    Object.assign(state,{a:null,b:null,loop:false,attempts:0,lesson:null,memory:false});
    api.memory?.(false);report('');ui('speed').value='1';render();
  };
  ui('a').onclick=()=>{state.a=api.time();if(state.b<=state.a)state.b=null;state.loop=false;render();};
  ui('b').onclick=()=>{if(state.a==null){report('Marca A primero.');return;}range(state.a,api.time());};
  const midi=async event=>{
    const [status,n,velocity]=event.data;
    const type=status&240,channel=status&15,id=event.currentTarget.id+':'+channel+':'+n;
    if(channel===9)return;
    if(type===128||type===144&&!velocity){heldNotes.delete(id);return;}
    if(type!==144)return;
    heldNotes.set(id,n%12);
    const lesson=state.lesson;
    if(!lesson||!api.isPlaying?.()||lesson.lastAttempt===state.attempts||panel.closest('[hidden]'))return;
    const t=api.time(),target=lesson.b,dt=t-target.start;
    const candidates=QUAL[target.q].iv.map(n=>(target.root+n)%12);
    if(Math.abs(dt)>0.5||!candidates.every((pc,i)=>i===2&&QUAL[target.q].iv[i]===7&&candidates.length===4||
      Array.from(heldNotes.values()).includes(pc)))return;
    lesson.lastAttempt=state.attempts;
    const realOffset=dt/(api.rate?.()||1),hit=Math.abs(realOffset)<0.15;
    midiStreak=hit?midiStreak+1:0;
    report('Acorde MIDI '+nm(target.root,target.q)+' · '+(hit?'a tiempo':realOffset<0?'anticipado':'atrasado')+
      ' ('+Math.round(Math.abs(realOffset)*1000)+' ms).');
    if(midiStreak>=3){
      midiStreak=0;
      const next=+(api.rate?.()||1)<0.75?0.75:1;
      if((api.rate?.()||1)<next&&await api.speed(next)!==false){
        ui('speed').value=String(next);report('Tres cambios a tiempo. Velocidad: '+Math.round(next*100)+' %.');
      }
    }
  };
  function connectInputs(){
    for(const input of midiInputs)input.removeEventListener('midimessage',midi);
    midiInputs.clear();heldNotes.clear();
    if(!midiEnabled||!midiAccess)return;
    for(const input of midiAccess.inputs.values()){
      input.addEventListener('midimessage',midi);midiInputs.add(input);
    }
    report(midiInputs.size?'MIDI conectado. Elige «Practicar este cambio».':'Conecta un teclado MIDI para empezar.');
  }
  ui('midiInput').onclick=async ()=>{
    if(midiEnabled){
      midiEnabled=false;midiAccess?.removeEventListener('statechange',connectInputs);connectInputs();
      ui('midiInput').setAttribute('aria-pressed','false');report('Evaluación MIDI desactivada.');return;
    }
    if(!navigator.requestMIDIAccess){report('El navegador no ofrece entrada MIDI. Puedes practicar con «Ya me sale».');return;}
    ui('midiInput').disabled=true;
    try{
      midiAccess=await navigator.requestMIDIAccess({sysex:false});midiEnabled=true;
      midiAccess.addEventListener('statechange',connectInputs);ui('midiInput').setAttribute('aria-pressed','true');connectInputs();
    }catch{report('No se pudo conectar al teclado MIDI.');}
    finally{ui('midiInput').disabled=false;}
  };
  ui('speed').onchange=async e=>{
    const v=+e.target.value;
    if(await api.speed(v)===false){report('Este reproductor no ofrece esa velocidad.');e.target.value=String(api.rate?.()||1);}else report('Velocidad: '+Math.round(v*100)+' %.');
  };
  ui('loop').onclick=()=>{
    if(state.loop){state.loop=false;state.lesson=null;render();return;}
    if(state.a==null||state.b==null){report('Marca A y B para comenzar.');return;}
    state.lesson=null;state.loop=true;api.seek(state.a);api.play();render();
  };
  ui('transition').onclick=()=>{
    const view=api.view(),t=api.time(),i=view.findIndex(g=>g.start>t+0.04&&g.q>=0);
    if(i<1||view[i-1].q<0||Math.abs(view[i].start-view[i-1].end)>0.035){
      report('Reproduce una parte con dos acordes consecutivos ya detectados.');return;
    }
    const a=view[i-1],b=view[i],lead=60/(api.chart().bpm||100);
    if(!range(Math.max(a.start,b.start-lead),Math.min(b.end,b.start+lead)))return;
    state.lesson={a,b,baseA:state.a,baseB:state.b,phase:0,view};
    state.attempts=0;midiStreak=0;heldNotes.clear();state.loop=true;
    const name=nm(a.root,a.q)+' → '+nm(b.root,b.q);
    const key=st.inst+':'+(st.inst==='guitar'?st.capo:0)+':'+a.root+':'+a.q+':'+b.root+':'+b.q;
    const h=localRead('acv-transitions',{});
    report('Practica '+name+(h?.[key]?' · ya practicado '+h[key]+' veces.':'.'));
    api.seek(state.a);api.play();render();
  };
  ui('done').onclick=()=>{
    const l=state.lesson;if(!l){report('Abre «Practicar este cambio» primero.');return;}
    const key=st.inst+':'+(st.inst==='guitar'?st.capo:0)+':'+l.a.root+':'+l.a.q+':'+l.b.root+':'+l.b.q;
    const h=localRead('acv-transitions',{})||{};
    h[key]=(Number(h[key])||0)+1;localWrite('acv-transitions',h);
    l.phase++;
    if(l.phase===1){
      const i=l.view.indexOf(l.a);
      range(l.view[i-1]?.start??l.a.start,l.view[i+2]?.end??l.b.end);
      report('Ahora practica el cambio con los acordes de alrededor.');api.seek(state.a);
    }else{
      state.loop=false;state.lesson=null;api.speed(1);ui('speed').value='1';
      report('Vuelve a la canción al tempo original.');api.seek(l.baseA);api.play();render();
    }
  };
  ui('memory').onclick=()=>{
    state.memory=!state.memory;api.memory?.(state.memory);
    if(state.memory){
      const quiz=api.view().filter(g=>g.q>=0);
      if(quiz.length){api.seek(quiz[Math.floor(Math.random()*quiz.length)].start);api.play();}
      report('Cifrado oculto. Activa de nuevo para comprobarlo.');
    }else report('');
    render();
  };
  ui('count').onclick=()=>{
    clearInterval(countTimer);
    const chart=api.chart(),bpm=chart.bpm||100;
    state.count=Number.parseInt(chart.meter,10)||4;
    api.pause();
    const tick=()=>{
      if(state.count===0){clearInterval(countTimer);countTimer=0;countEnd=0;api.play();report('');return;}
      api.click?.(state.count===(Number.parseInt(chart.meter,10)||4));
      report('Entrada: '+state.count);state.count--;
    };
    countEnd=performance.now()+state.count*60000/bpm;
    tick();countTimer=setInterval(tick,60000/bpm);
  };
  ui('text').onclick=()=>{const c=api.chart();if(c.segs.length)downloadData(songFileName(c.title)+'.txt',chartText(c),'text/plain;charset=utf-8');};
  ui('json').onclick=()=>{const c=api.chart();if(c.segs.length)downloadData(songFileName(c.title)+'.json',JSON.stringify(c,null,2),'application/json');};
  ui('midi').onclick=()=>{const c=api.chart();if(c.segs.length)downloadData(songFileName(c.title)+'.mid',midiChart(c),'audio/midi');};
  ui('lyrics').onclick=()=>{
    const text=ui('lrc').value,lines=parseLyrics(text);
    if(text.trim()&&!lines.length){report('Usa el formato [00:12.50] Letra de la canción.');return;}
    api.lyrics(lines);report(lines.length?'Letra sincronizada guardada.':'Letra eliminada.');
  };
  ui('mark').onclick=()=>{
    const n=Math.round(api.time()*100);
    ui('lrc').value=ui('lrc').value.trimEnd()+'\n['+stamp(n/100)+'] ';
    ui('lrc').focus();
  };
  return {reset,range,ended(){
    if(!state.loop||state.a==null||state.b==null)return;
    state.attempts++;api.seek(state.a);api.play();
  },showLyrics(lines){ui('lrc').value=(lines||[]).map(l=>'['+stamp(l.t)+'] '+(l.words?l.words.map(w=>'<'+stamp(w.t)+'>'+w.text).join(''):l.text)).join('\n');},
    setSpeed(v){ui('speed').value=String(v);},
    cancelCount(){clearInterval(countTimer);countTimer=0;if(countEnd)report('');countEnd=0;},
    tick(t,playing){
      if(playing&&state.loop&&state.a!=null&&state.b!=null&&t>=state.b&&performance.now()>jumpTime){
        jumpTime=performance.now()+250;
        if(midiEnabled&&state.lesson?.lastAttempt!==state.attempts)midiStreak=0;
        state.attempts++;heldNotes.clear();api.seek(state.a);
      }
    }};
}

function waveBlob(samples,sampleRate){
  const data=new ArrayBuffer(44+samples.length*2),v=new DataView(data);
  const mark=(offset,text)=>{for(let i=0;i<text.length;i++)v.setUint8(offset+i,text.charCodeAt(i));};
  mark(0,'RIFF');v.setUint32(4,data.byteLength-8,true);mark(8,'WAVE');mark(12,'fmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,sampleRate,true);v.setUint32(28,sampleRate*2,true);
  v.setUint16(32,2,true);v.setUint16(34,16,true);mark(36,'data');v.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++)v.setInt16(44+i*2,Math.round(clamp(samples[i],-1,1)*32767),true);
  return new Blob([data],{type:'audio/wav'});
}
function combineEdits(base,edits){
  if(!edits.length)return base;
  let out=base;
  for(const edit of edits)out=putSpans(out,edit.s,edit.e,[edit]);
  return out;
}
function chordSelects(root,quality){
  root.innerHTML=NOTES.map((n,i)=>'<option value="'+i+'">'+esc(st.sp?SOLFEO[n]:n)+'</option>').join('');
  quality.innerHTML=QUAL.map((q,i)=>'<option value="'+i+'">'+esc(q.name)+'</option>').join('')+
    '<option value="-1">Sin acorde (N.C.)</option>';
}

function storedAudio(operation,id,file){
  return new Promise((resolve,reject)=>{
    if(!window.indexedDB){reject(new Error('El navegador no ofrece almacenamiento de archivos.'));return;}
    const request=indexedDB.open('acordes-audio',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('files');
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('La biblioteca está abierta en otra pestaña.'));
    request.onsuccess=()=>{
      const db=request.result,tx=db.transaction('files',operation==='get'?'readonly':'readwrite');
      const store=tx.objectStore('files'),job=operation==='get'?store.get(id):store.put(file,id);
      tx.oncomplete=()=>{db.close();resolve(job.result);};
      tx.onabort=()=>{db.close();reject(tx.error||new Error('No se pudo guardar el archivo.'));};
      tx.onerror=()=>{db.close();reject(tx.error||job.error);};
    };
  });
}
