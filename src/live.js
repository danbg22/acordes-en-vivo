// YouTube, monitor en vivo y captura optativa. Cada bloque de audio pertenece a su video.
{
const defaultKey=window.APP_CONFIG?.youtubeApiKey||'',keyId='acv-yt-key';
let apiKey=localRead(keyId,null)??defaultKey;
try{const old=localStorage.getItem(keyId);if(old&&old.startsWith('AIza'))apiKey=old;}catch{}
const lsong=id=>'acv-song-'+id;
const songs=new Map(),dirty=new Map();
let vid=null,song=null,player=null,playerReady=false,ytReady=false,queuedVideo=null,ytTimer=0,searchJob=null;
let capture=null,requestId=0,run=null,working=false,jobs=[],activeJob=null;
let live=-1,challenger=-1,advantage=0,since=0,silence=0,lastSeg=null;
let ema=new Float64Array(12),bema=new Float64Array(12),tot=new Float64Array(12);
let editMode=false,edSeg=null,edSong=null;
const undo=new WeakMap();
const canTab=!!navigator.mediaDevices?.getDisplayMedia&&!/Android|iPhone|iPad/i.test(navigator.userAgent);
const detector=liveInstrumentDetector($('#ldetect'),$('#ldetectResult'),recordInstrumentLabels);
const templates=[];
for(let r=0;r<12;r++)QUAL.forEach((Q,q)=>{
  if(Q.noDetect)return;
  const v=Array(12).fill(0);Q.iv.forEach((iv,j)=>v[(r+iv)%12]=j===3?0.75:1);
  templates.push({r,q,v,w:Q.w});
});
const dia=(k,r,q)=>k&&isDiatonic(k,r,q);
const detailQ=q=>LV().triads?triadQ(q):q;
const effectiveKey=()=>song?.manual?.key||song?.key||null;
const bpm=()=>song?.manual?.bpm||song?.bpm||null;
const meter=()=>song?.manual?.meter||'4/4';
const visible=()=>!$('#lmode').hidden;
const isDemo=()=>vid==='demo';
let chartShift=0,planOn=false,plan=[],memory=false,stoppedDemoTime=0;

// ---------- Modo ahorro: menos trabajo cuando el equipo va con batería o es un celular
// Automático = se activa si el equipo está desenchufado (Battery API, sólo Chrome/Edge), si es un celular o tablet,
// si tiene pocos núcleos o si el navegador pide ahorrar datos. En ahorro: no se usa la red neuronal en vivo,
// el repaso fino se hace cada 16 s (en vez de 8) y la pantalla se dibuja a 30 cuadros por segundo.
const mobile=/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&/Macintosh/.test(navigator.userAgent));
let saverPref='auto',battery=null;try{saverPref=localStorage.getItem('acv-saver')||'auto';}catch{}
function saverWhy(){
  if(saverPref==='on')return 'lo activaste tú';if(saverPref==='off')return '';
  if(mobile)return 'es un celular o tablet';if(battery&&!battery.charging)return 'el equipo está con batería';
  if((navigator.hardwareConcurrency||8)<=2)return 'el equipo tiene pocos núcleos';
  if(navigator.connection?.saveData)return 'el navegador pide ahorrar datos';return '';
}
const saver=()=>!!saverWhy();
function saverUI(){
  const w=saverWhy();$('#lsaver').value=saverPref;
  $('#lsaverMsg').textContent=w?'Ahorro activo ('+w+'): sin la red neuronal mientras escuchas y con repasos más espaciados. Gasta mucho menos; los acordes pueden salir un poco menos precisos.':
    'Ahorro apagado: análisis completo con la red neuronal (más preciso, gasta más). Ideal con el cargador puesto.';
  if(capture)listenUI();
}
navigator.getBattery?.().then(b=>{battery=b;b.addEventListener('chargingchange',saverUI);saverUI();}).catch(()=>{});
$('#lsaver').addEventListener('change',e=>{saverPref=e.target.value;try{localStorage.setItem('acv-saver',saverPref);}catch{}saverUI();});
saverUI();
// Las barras de "Lo que suena" sólo se actualizan si están a la vista
let barsSeen=!window.IntersectionObserver,barEls=null;
if(window.IntersectionObserver)new IntersectionObserver(es=>{barsSeen=es[0].isIntersecting;}).observe($('#lchroma'));

const panel=$('#livePractice');
panel.append($('#practiceTemplate').content.cloneNode(true));
const practice=attachPractice(panel,{
  time:()=>vtime(),view:()=>viewSegs(),seek:seekVideo,
  play:playVideo,pause:pauseVideo,speed:setSpeed,rate:videoRate,isPlaying:vplaying,
  chart:()=>chartFor(song?.title||'Video de YouTube',viewSegs(),bpm(),meter(),lyricLines()),
  lyrics(lines){if(song){
    song.lyrics=lines;markSong(song);flushSongs();
    document.dispatchEvent(new CustomEvent('acv-own-lyrics',{detail:lines}));
  }},
  memory(on){memory=on;lastIdx=null;document.dispatchEvent(new Event('acv-lyrics-visibility'));},click:countClick
});
const readRhythm=attachRhythm(panel,{
  time:()=>vtime(),manual(config){if(song){song.manual=config;touch(song);flushSongs();}}
});
panel.querySelector('[data-act="positions"]').onclick=e=>{
  planOn=!planOn;e.target.setAttribute('aria-pressed',planOn);vKey='';lastIdx=null;
};
panel.querySelector('[data-act="library"]').onclick=()=>{
  if(!song)return;
  saveLibrary(vid,chartFor(song.title,viewSegs(),bpm(),meter(),lyricLines()),isDemo()?'demo':'youtube');
};

function lyricLines(){return window.currentLiveLyrics?.()||song?.lyrics||[];}
function loadSong(id,title){
  let value=songs.get(id);
  if(!value){
    value=readStoredSong(lsong(id),title);value.id=id;value.ver=0;
    value.segs=combineEdits(value.auto,value.edits);
    songs.set(id,value);
    if(songs.size>10){
      const retire=Array.from(songs.keys()).find(k=>k!==id&&k!==activeJob?.song.id&&!dirty.has(k)&&!jobs.some(j=>j.song.id===k));
      if(retire)songs.delete(retire);
    }
  }
  if(title)value.title=title;
  return value;
}
function markSong(target){if(target.id!=='demo')dirty.set(target.id,target);}
function touch(target){
  target.segs=combineEdits(target.auto,target.edits);
  target.ver=(target.ver||0)+1;target.dirty=true;markSong(target); // dirty: hay acordes nuevos para compartir
}
function flushSongs(){
  for(const [id,value] of dirty){
    const {title,key,segs,bpm,beats,feat,tot,manual,lyrics,auto,edits,instrumentMarks,dirty:share,cloud}=value;
    // La vista efectiva se guarda también para compatibilidad con historiales previos.
    const saved={version:2,title,key,segs,bpm,beats,feat,tot,manual,lyrics,edits,instrumentMarks,dirty:share,cloud};
    Cloud.queue(id,value,!capture); // compartir (agrupado; al parar o corregir, enseguida)
    if(edits.length)saved.auto=auto;
    if(localWrite(lsong(id),saved))dirty.delete(id);
    else if(value===song)$('#lsaved').textContent='El navegador no tiene espacio para guardar este cifrado.';
  }
}

function videoId(text){
  if(/^[\w-]{11}$/.test(text))return text;
  let url;
  try{url=new URL(/^https?:\/\//i.test(text)?text:'https://'+text);}catch{return null;}
  if(!['https:','http:'].includes(url.protocol))return null;
  const short=url.hostname==='youtu.be';
  const allowed=['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','www.youtube-nocookie.com'];
  if(!short&&!allowed.includes(url.hostname))return null;
  const id=short?url.pathname.split('/')[1]:url.searchParams.get('v')||
    url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})(?:\/|$)/)?.[1];
  return /^[\w-]{11}$/.test(id||'')?id:null;
}
function playerMessage(text,retry=false){
  $('#lplayerMsg').textContent=text;$('#lretry').hidden=!retry;
}
function loadYT(){
  if(ytReady||document.getElementById('ytapi'))return;
  const script=document.createElement('script');script.id='ytapi';script.src='https://www.youtube.com/iframe_api';
  const failed=()=>{
    clearTimeout(ytTimer);script.remove();
    playerMessage('No se pudo conectar con YouTube.',true);
  };
  script.onerror=failed;ytTimer=setTimeout(failed,12000);document.head.append(script);
}
window.onYouTubeIframeAPIReady=()=>{
  clearTimeout(ytTimer);ytReady=true;mountVideo();
};
function mountVideo(){
  if(!queuedVideo||!visible())return;
  if(!ytReady){loadYT();return;}
  if(player){
    if(!playerReady)return;
    const id=queuedVideo;queuedVideo=null;
    player.cueVideoById?player.cueVideoById(id):player.loadVideoById(id);
    return;
  }
  const id=queuedVideo;queuedVideo=null;
  player=new YT.Player('lplayer',{
    videoId:id,playerVars:{playsinline:1,rel:0,origin:location.origin},
    events:{
      onReady(){playerReady=true;if(!visible())pauseVideo();else mountVideo();},
      onStateChange(e){resetClock();if(e.data!==1){finishRun();detector.reset();}if(e.data===0&&visible())practice.ended();},
      onPlaybackRateChange(e){resetClock();finishRun();practice.setSpeed(e.data);},
      onError(e){
        playerMessage([100,101,150,153].includes(e.data)?'Este video no está disponible en el reproductor incrustado. Prueba con otro.':'No se pudo reproducir el video. Puedes reintentar.',true);
      }
    }
  });
}
function showStage(withVideo){
  $('#lempty').hidden=true;$('#lstage').hidden=false;$('#lplayerWrap').hidden=!withVideo;
  $('#lstage').classList.toggle('novid',!withVideo);$('#ltools').hidden=false;
  $('#bar').hidden=false;panel.hidden=false;document.body.classList.toggle('hasbar',visible());
}
function selectSong(id,value){
  vid=id;song=value;lastSeg=null;ema.fill(0);bema.fill(0);live=-1;stoppedDemoTime=0;
  tot=Float64Array.from(song.tot?.length===12?song.tot:Array(12).fill(0));
  vKey='';gKey='';lastIdx=null;pan=0;ppsBpm=0;
  updateMixLink();showInstrumentHistory();chartShift=0;$('#ltransposeValue').textContent='0';taps=[];$('#ltapMsg').textContent='';
  resetClock();closeEditor();editMode=false;editUI();practice.reset();practice.showLyrics(song.lyrics);readRhythm(song.manual);
}
function loadVideo(id,title){
  searchJob?.abort();searchJob=null;pauseVideo();stopListen();flushSongs();
  document.dispatchEvent(new Event('pause-file'));
  selectSong(id,loadSong(id,title||''));
  $('#lres').replaceChildren();showStage(true);
  $('#ltitle').textContent=song.title||'Video de YouTube';
  $('#lsaved').textContent=song.segs.length?'Cifrado guardado disponible para las secciones ya analizadas.':'Pulsa «Escuchar» y reproduce el video para reconocer sus acordes.';
  playerMessage('');queuedVideo=id;mountVideo();
  document.dispatchEvent(new CustomEvent('acv-video',{detail:{id,title:song.title,lyrics:song.lyrics}}));
  useCloud(id);if(song.dirty)Cloud.queue(id,song,true);
}
// ---------- Acordes compartidos: al abrir un video se mira si alguien ya lo analizó (src/cloud.js)
function useCloud(id){
  if(!Cloud.on)return;
  Cloud.fetchSong(id).then(c=>{
    const target=songs.get(id);if(!c||!target||vid!==id)return;
    // Tus propias correcciones mandan; si no, se usa la versión compartida cuando cubre más canción o trae correcciones a mano
    const take=!c.mine&&!target.edits.length&&capture?.song!==target&&
      (!target.segs.length||c.cubre>Cloud.cover(target)+15||c.n_user>0);
    if(take){
      target.auto=c.segs.filter(g=>g.src!=='user');target.edits=c.segs.filter(g=>g.src==='user');
      Object.assign(target,{beats:c.beats,bpm:c.bpm,key:c.key||target.key,feat:[]});
      touch(target);target.dirty=false;target.cloud={at:c.at,n_user:c.n_user};flushSongs();
      if(target===song){lastSeg=null;vKey='';gKey='';lastIdx=null;}
    }
    if(take||c.mine||(target.cloud&&!target.dirty))$('#lsaved').textContent=c.mine?
      'Tus acordes de este video están compartidos con la comunidad ('+fmt(c.cubre)+' de canción).':
      'Acordes compartidos por la comunidad ('+fmt(c.cubre)+' de canción'+(c.n_user?', '+c.n_user+' corregidos a mano':'')+'). Ya puedes tocar sin «Escuchar»; si algo está mal, corrígelo y se comparte tu versión.';
  }).catch(e=>console.warn('Nube no disponible',e));
}
document.addEventListener('acv-cloud',e=>{
  const t=songs.get(e.detail.vid);if(t){markSong(t);flushSongs();} // guardar que ya no queda nada pendiente
  if(e.detail.vid===vid&&e.detail.up&&!capture)$('#lsaved').textContent='Tus acordes de este video quedaron compartidos: a la próxima persona le saldrán sin escuchar.';
});
if(Cloud.on){
  $('#lshareBox').hidden=false;$('#lshare').checked=Cloud.share();
  $('#lshare').addEventListener('change',e=>{Cloud.setShare(e.target.checked);if(e.target.checked&&song){markSong(song);flushSongs();}});
}
async function search(text){
  const q=text.trim();if(!q)return;
  const id=videoId(q);
  if(id){loadVideo(id,'');return;}
  if(/^https?:\/\//i.test(q)){playerMessage('Pega un enlace válido de YouTube.');$('#lres').textContent='Pega un enlace válido de YouTube.';return;}
  searchJob?.abort();searchJob=null;
  const results=$('#lres');
  if(!apiKey){results.textContent='Para buscar por nombre, configura una clave de YouTube o pega un enlace.';return;}
  const job=new AbortController();searchJob=job;results.textContent='Buscando…';
  try{
    const u=new URL('https://www.googleapis.com/youtube/v3/search');
    u.search=new URLSearchParams({part:'snippet',type:'video',videoEmbeddable:'true',maxResults:'8',q,key:apiKey});
    const r=await fetch(u,{signal:job.signal}),j=await r.json();
    if(searchJob!==job||job.signal.aborted)return;
    if(!r.ok||j.error)throw new Error(j.error?.message||'El buscador no respondió.');
    const decode=s=>{const el=document.createElement('textarea');el.innerHTML=s;return el.value;};
    results.innerHTML=(j.items||[]).filter(x=>/^[\w-]{11}$/.test(x.id?.videoId||'')).map(it=>{
      const s=it.snippet,t=s.thumbnails?.medium||s.thumbnails?.default;
      return '<button class="ytr" data-id="'+esc(it.id.videoId)+'" data-t="'+esc(decode(s.title))+'">'+
        (t?'<img src="'+esc(t.url)+'" alt="" loading="lazy">':'')+
        '<span><b>'+esc(decode(s.title))+'</b><small>'+esc(decode(s.channelTitle))+'</small></span></button>';
    }).join('')||'Sin resultados.';
  }catch(e){if(searchJob===job&&!job.signal.aborted)results.textContent='La búsqueda falló: '+e.message;}
  finally{if(searchJob===job)searchJob=null;}
}

// Reloj de reproducción. Un salto reinicia la referencia de la captura y de la pantalla.
let rawLast=-1,wallLast=0,clock=0,seeking=null;
function resetClock(){rawLast=-1;wallLast=0;seeking=null;}
function videoRate(){return capture?.demo?.playbackRate||(!isDemo()&&player?.getPlaybackRate?.())||1;}
function vplaying(){return isDemo()?!!capture?.demo&&!capture.demo.paused:player?.getPlayerState?.()===1;}
function vtime(){
  if(isDemo())return capture?.demo?.currentTime??stoppedDemoTime;
  const raw=player?.getCurrentTime?.()||0,wall=performance.now()/1000;
  if(seeking&&Math.abs(raw-seeking.to)>0.65&&wall<seeking.until)return seeking.to;
  seeking=null;
  const rate=videoRate(),dt=clamp(wall-wallLast,0,0.25);
  const predicted=clock+dt*rate;
  if(rawLast<0||!vplaying()||Math.abs(raw-predicted)>0.65)clock=raw;
  else if(raw!==rawLast)clock=Math.max(clock,predicted+(raw-predicted)*0.28);
  else clock=predicted;
  const duration=player?.getDuration?.()||Infinity;
  rawLast=raw;wallLast=wall;return clamp(clock,0,duration);
}
const dtime=()=>Math.max(0,vtime()+st.sync);
function seekVideo(t){
  finishRun();detector.reset();lastSeg=null;live=-1;
  if(capture?.demo){capture.demo.currentTime=clamp(t,0,capture.demo.duration||Infinity);return;}
  if(isDemo()||!player?.seekTo)return;
  const to=clamp(t,0,player.getDuration?.()||Infinity);
  resetClock();seeking={to,until:performance.now()/1000+0.8};player.seekTo(to,true);
}
function pauseVideo(){
  practice.cancelCount();
  if(capture?.demo)capture.demo.pause();
  else if(!isDemo())player?.pauseVideo?.();
  finishRun();detector.reset();
}
function playVideo(){
  if(capture?.demo)capture.demo.play().catch(()=>{$('#lmsg').textContent='Pulsa reproducir para iniciar la demo.';});
  else if(isDemo())listen('demo');
  else player?.playVideo?.();
}
function setSpeed(rate){
  finishRun();resetClock();
  if(capture?.demo){capture.demo.playbackRate=rate;return true;}
  if(!player?.setPlaybackRate)return false;
  const rates=player.getAvailablePlaybackRates?.();
  if(rates?.length&&!rates.includes(rate))return false;
  player.setPlaybackRate(rate);return true;
}
let cueContext;
function countClick(strong){
  try{
    const ctx=capture?.ctx||(cueContext??=new (window.AudioContext||window.webkitAudioContext)());
    ctx.resume().catch(()=>{});
    midiVoice(ctx,ctx.destination,strong?90:84,ctx.currentTime+0.015,0.065,0.11,'sine');
  }catch{}
}

async function listen(kind){
  stopListen();
  if(kind!=='demo'&&!song)return;
  const attempt=++requestId;
  let ctx=null,stream=null,demo=null,url=null,session=null;
  try{
    ctx=new (window.AudioContext||window.webkitAudioContext)();
    // La captura de pantalla se solicita mientras sigue activa la interacción del botón.
    const resume=ctx.resume();resume.catch(()=>{});
    let src;
    if(kind==='demo'){
      const d=demoSong(EAR_SR);
      url=URL.createObjectURL(waveBlob(d.x,EAR_SR));demo=new Audio(url);demo.preload='auto';
      src=ctx.createMediaElementSource(demo);src.connect(ctx.destination);
      if(!isDemo()){
        pauseVideo();flushSongs();selectSong('demo',loadSong('demo','Demo sintetizada'));
      }
      showStage(false);playerMessage('');$('#lsaved').textContent='Demo sintetizada, escuchada en vivo.';
      document.dispatchEvent(new CustomEvent('acv-video',{detail:{id:'demo',title:song.title,lyrics:song.lyrics}}));
    }else{
      const options={echoCancellation:false,noiseSuppression:false,autoGainControl:false};
      if(!navigator.mediaDevices)throw new Error('La escucha requiere HTTPS o localhost.');
      stream=kind==='tab'?await navigator.mediaDevices.getDisplayMedia({video:true,audio:options,preferCurrentTab:true}):
        await navigator.mediaDevices.getUserMedia({audio:options});
      if(attempt!==requestId||!visible())return;
      if(!stream.getAudioTracks().length)throw new Error('No llegó sonido. Elige «Esta pestaña» y comparte también su audio.');
      src=ctx.createMediaStreamSource(stream);
    }
    await resume;
    if(attempt!==requestId||!visible())return;
    const analyser=ctx.createAnalyser();analyser.fftSize=16384;analyser.smoothingTimeConstant=0;
    src.connect(analyser);
    const freq=new Float32Array(analyser.frequencyBinCount),pcs=new Int8Array(freq.length).fill(-1),bass=new Int8Array(freq.length).fill(-1);
    let top=2; // sólo hace falta recorrer hasta ~2100 Hz
    for(let i=1;i<freq.length;i++){
      const f=i*ctx.sampleRate/analyser.fftSize,pc=(Math.round(12*Math.log2(f/440)+69)%12+12)%12;
      if(f>=60&&f<=2100){pcs[i]=pc;top=i;}
      if(f>=40&&f<=250)bass[i]=pc;
    }
    session={id:attempt,ctx,stream,demo,url,src,analyser,freq,pcs,bass,kTop:Math.min(freq.length-1,top+2),kind,song,buffer:null};
    capture=session;session.loop=setInterval(()=>step(session),100);
    stream?.getTracks().forEach(t=>t.addEventListener('ended',()=>{if(capture===session)stopListen();}));
    if(demo){demo.addEventListener('ended',()=>{if(capture===session){finishRun();detector.reset();practice.ended();}});await demo.play();}
    if(capture!==session)return;
    listenUI();await attachCapture(session);
  }catch(e){
    if(requestId===attempt){
      stopListen();$('#lmsg').textContent=e.name==='NotAllowedError'?'Permiso denegado. Puedes volver a iniciar la escucha.':e.message;
    }
  }finally{
    if(!session||capture!==session){
      stream?.getTracks().forEach(t=>t.stop());demo?.pause();
      if(url)URL.revokeObjectURL(url);
      if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{});
    }
  }
}
function stopListen(){
  requestId++;
  const s=capture;capture=null;
  if(s){
    clearInterval(s.loop);finishRun();
    if(s.node?.port)s.node.port.onmessage=null;
    else if(s.node)s.node.onaudioprocess=null;
    if(s.demo){stoppedDemoTime=s.demo.currentTime;s.demo.pause();URL.revokeObjectURL(s.url);}
    s.stream?.getTracks().forEach(t=>t.stop());s.ctx.close().catch(()=>{});
  }
  detector.stop();live=-1;lastSeg=null;challenger=-1;advantage=0;silence=0;
  ema.fill(0);bema.fill(0);listenUI();flushSongs();
}
function listenUI(){
  const on=!!capture;
  $('#lstop').hidden=!on;document.querySelectorAll('.lsrc').forEach(b=>b.hidden=on);
  if(!canTab)$('#ltab').hidden=true;
  $('#blisten').textContent=on?'Parar':'Escuchar';$('#blisten').classList.toggle('on',on);
  $('#ldetect').disabled=!on;
  $('#lmsg').textContent=on?({tab:'Escuchando el audio de esta pestaña…',mic:'Escuchando por el micrófono…',demo:'Escuchando la demo en vivo…'})[capture.kind]+(saver()?' Modo ahorro.':''):'';
}

async function attachCapture(s){
  let node;
  if(s.ctx.audioWorklet&&window.AudioWorkletNode){
    try{
      await s.ctx.audioWorklet.addModule('src/capture-worklet.js');
      if(capture!==s)return;
      node=new AudioWorkletNode(s.ctx,'acv-capture');
      node.port.onmessage=({data})=>onPCM(s,data.samples,data.endTime);
    }catch{}
  }
  if(capture!==s)return;
  if(!node){
    node=s.ctx.createScriptProcessor(4096,1,1);
    node.onaudioprocess=e=>onPCM(s,e.inputBuffer.getChannelData(0).slice(),e.playbackTime);
  }
  const mute=s.ctx.createGain();mute.gain.value=0;s.src.connect(node).connect(mute).connect(s.ctx.destination);
  s.node=node;
}
const RSR=EAR_SR,windowSamples=45*RSR,refineEvery=8*RSR,refineGap=()=>saver()?16*RSR:refineEvery;
let liveEarPending=null;
function onPCM(s,x,endTime){
  if(capture!==s||s.song!==song)return;
  if(!vplaying()){if(run){finishRun();detector.reset();}return;}
  detector.feed(x,s.ctx.sampleRate,vtime());
  const rate=videoRate(),ratio=s.ctx.sampleRate/RSR;
  // Ajuste del momento en el que se capturó esta ventana antes de entregarla a JavaScript.
  const observed=vtime()-(x.length/s.ctx.sampleRate+Math.max(0,s.ctx.currentTime-endTime)+(isDemo()?0:0.12))*rate;
  if(!run||run.session!==s||rate!==run.rate||Math.abs(observed-(run.t0+run.n/RSR*rate))>0.6){
    finishRun();
    run={session:s,rate,t0:observed,n:0,done:0,buf:new Float32Array(windowSamples),phase:0,sum:0,count:0};
  }
  const r=run;
  if(r.n+Math.ceil(x.length/ratio)+1>=r.buf.length){
    const drop=refineEvery;r.buf.copyWithin(0,drop,r.n);r.n-=drop;r.done=Math.max(0,r.done-drop);r.t0+=drop/RSR*rate;
  }
  for(const sample of x){
    r.sum+=sample;r.count++;r.phase++;
    if(r.phase>=ratio){r.buf[r.n++]=r.sum/r.count;r.phase-=ratio;r.sum=0;r.count=0;}
  }
  if(r.n-r.done>=refineGap())queueRefinement(r,false);
}
function recordInstrumentLabels(labels,time){
  const target=capture?.song;
  if(!target||target!==song||!vplaying())return;
  const t=Math.max(0,Math.floor(time/5)*5);
  const history=target.instrumentMarks??=[];
  let group=history.find(g=>g.t===t);
  if(!group){group={t,labels:[]};history.push(group);}
  const next=[...new Set([...group.labels,...labels])].slice(0,10);
  if(group.labels.length===next.length)return;
  group.labels=next;markSong(target);showInstrumentHistory();
}
function showInstrumentHistory(){
  const box=$('#lInstrumentHistory'),history=song?.instrumentMarks||[];
  box.hidden=!history.length;
  $('#lInstrumentHistoryList').replaceChildren(...history.slice().sort((a,b)=>a.t-b.t).map(g=>{
    const li=document.createElement('li');li.textContent=fmt(g.t)+' · '+g.labels.join(' · ');return li;
  }));
}
function finishRun(){
  if(!run)return;
  const r=run;run=null;queueRefinement(r,true);
}
function queueRefinement(r,final){
  if(r.n<RSR*3||(!final&&working))return;
  if(!final&&r.n-r.done<refineGap())return;
  const startIndex=Math.max(0,Math.min(r.n-3*RSR,r.done-4*RSR));
  const job={song:r.session.song,t0:r.t0+startIndex/RSR*r.rate,rate:r.rate,final,samples:r.buf.slice(startIndex,r.n),overlap:startIndex>0};
  r.done=r.n;
  // Conserva el trabajo activo y un último tramo por canción aunque haya saltos rápidos.
  jobs=jobs.filter(j=>j.song!==job.song);
  jobs.push(job);if(jobs.length>3)jobs.shift();
  if(!working)drainJobs();
}
async function drainJobs(){
  working=true;
  try{
    while(jobs.length){
      const j=jobs.shift();activeJob=j;
      try{await refine(j);}catch(e){console.warn('Análisis fino',e.message);}
      finally{activeJob=null;}
    }
  }finally{working=false;}
}
async function refine(j){
  const target=j.song,pcm=half(j.samples);
  const opts={bpmHint:target.bpm?target.bpm*j.rate:undefined};
  // La red es opcional: en un equipo lento la rejilla recibe primero el resultado FFT.
  // Como máximo queda una inferencia neuronal en curso para todo el modo en vivo.
  const base=AnalysisWork('analyze',[pcm,RSR/2,opts]);
  let notes=null;
  if(!liveEarPending&&!Ear.slow&&!saver()){
    const neural=Ear.notes(j.samples).catch(()=>null);
    liveEarPending=neural;
    neural.finally(()=>{if(liveEarPending===neural)liveEarPending=null;});
    let timer;
    try{notes=await Promise.race([neural,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),700);})]);}
    finally{clearTimeout(timer);}
  }
  let a=await base;
  if(notes)a=await AnalysisWork('analyze',[pcm,RSR/2,{...opts,notes,mix:EAR_MIX}]);
  const lo=Math.max(0,j.t0+(j.overlap?1*j.rate:0)),hi=j.t0+(j.samples.length/RSR-(j.final?0:1.4))*j.rate;
  if(hi<=lo)return;
  const time=t=>j.t0+t*j.rate;
  if(a.pulseReliable){
    target.beats=(target.beats||[]).filter(b=>b<lo||b>=hi).concat(a.beats.map(time).filter(t=>t>=lo&&t<hi)).sort((x,y)=>x-y);
    const next=a.bpm/j.rate;
    if(next>=30&&next<=300)target.bpm=target.bpm&&Math.abs(Math.log2(next/target.bpm))<0.3?0.8*target.bpm+0.2*next:next;
  }
  if(a.key.reliable&&(!target.key||target.key.source!=='chords'))target.key=a.key;
  const nf=a.beatFeat.map(f=>({...f,s:Math.max(lo,time(f.s)),e:Math.min(hi,time(f.e))})).filter(f=>f.e>f.s+0.025);
  target.feat=(target.feat||[]).filter(f=>f.e<=lo||f.s>=hi).concat(nf).sort((x,y)=>x.s-y.s);
  const smooth=await AnalysisWork('smooth',[target.feat,target.feat.some(f=>f.off)?16:8]);
  let start=0;
  for(let i=1;i<=smooth.length;i++){
    if(i<smooth.length&&smooth[i].s-smooth[i-1].e<0.33)continue;
    const part=smooth.slice(start,i);start=i;
    const segs=decodeBeats(part,target.manual?.key||target.key,{dia:LV().dia})
      .map(g=>({s:g.start,e:g.end,r:g.root,q:g.q,src:'beat'})).filter(g=>g.e>g.s);
    target.auto=putSpans(target.auto,part[0].s,part[part.length-1].e,segs);
  }
  const k=keyFromChords(target.auto.map(g=>({start:g.s,end:g.e,root:g.r,q:g.q})));
  if(k)target.key=k;
  if(target===song)lastSeg=null;
  touch(target);flushSongs();
}
function step(s){
  if(capture!==s||!vplaying())return;
  s.analyser.getFloatFrequencyData(s.freq);
  const c=new Float64Array(12),b=new Float64Array(12);
  let peak=-200;
  for(let k=2;k<s.kTop;k++){
    const d=s.freq[k];if(d>peak)peak=d;
    if(d>s.freq[k-1]&&d>=s.freq[k+1]){
      const p=10**(d/10);
      if(s.pcs[k]>=0)c[s.pcs[k]]+=p;
      if(s.bass[k]>=0)b[s.bass[k]]+=p;
    }
  }
  for(let i=0;i<12;i++){c[i]=Math.sqrt(c[i]);b[i]=Math.sqrt(b[i]);}
  const quiet=peak<-75,cm=Math.max(...c)||1,bm=Math.max(...b)||1,L=LV(),a=L.alpha;
  for(let i=0;i<12;i++){
    ema[i]=(1-a)*ema[i]+a*(quiet?0:c[i]/cm);
    bema[i]=(1-a)*bema[i]+a*(quiet?0:b[i]/bm);
    if(!quiet)tot[i]+=c[i]/cm;
  }
  if((!song.key||song.key.source!=='chords')&&tot.reduce((x,y)=>x+y,0)>30){
    const k=detectKey(Array.from(tot));
    if(k.reliable)song.key=k;
  }
  const em=Math.max(...ema),bassMax=Math.max(...bema)||1,sc=new Float64Array(templates.length).fill(-Infinity);
  let best=-1;
  if(em>0.15)templates.forEach((t,i)=>{
    if(L.triads&&![0,1,5].includes(t.q))return;
    sc[i]=corr(ema,t.v)*t.w+0.12*bema[t.r]/bassMax+(dia(effectiveKey(),t.r,t.q)?L.dia:0);
    if(best<0||sc[i]>sc[best])best=i;
  });
  const wall=performance.now()/1000;
  if(best<0){if(++silence>10)live=-1;}
  else{
    silence=0;
    if(live<0||sc[live]===-Infinity){live=best;challenger=-1;advantage=0;since=wall;}
    else if(best!==live){
      if(best!==challenger){challenger=best;advantage=0;}
      advantage=advantage*0.9+sc[best]-sc[live];
      if(advantage>=L.thr&&wall-since>=L.hold){live=best;challenger=-1;advantage=0;since=wall;}
    }else advantage*=0.7;
  }
  const T=templates[live];
  // Barras con "transform" (las mueve la tarjeta gráfica sin recalcular la página) y sólo si se ven.
  // Antes usaban altura + transición CSS: obligaban a recalcular la página ~50 veces por segundo.
  if(!document.hidden&&barsSeen){
    barEls??=Array.from(document.querySelectorAll('#lchroma .cb'));
    barEls.forEach((e,j)=>{
      const v='scaleY('+(ema[j]/(em||1)).toFixed(2)+')';if(e._v!==v){e._v=v;e.firstChild.style.transform=v;}
      const on=!!T&&QUAL[T.q].iv.some(iv=>(T.r+iv)%12===j);if(e._on!==on){e._on=on;e.classList.toggle('in',on);}
    });
  }
  record(Math.max(0,vtime()-L.lag*videoRate()));
}
function record(t){
  const T=templates[live],r=T?.r??-1,q=T?.q??-1,auto=song.auto;
  if(auto.some(g=>g.src==='beat'&&g.s<=t&&t<g.e)){lastSeg=null;return;}
  const nextFine=auto.find(g=>g.src==='beat'&&g.s>=t);
  const end=Math.min(t+0.1*videoRate(),nextFine?.s??Infinity);
  if(end<=t)return;
  if(lastSeg&&lastSeg.r===r&&lastSeg.q===q&&t>=lastSeg.e-0.12&&t-lastSeg.e<0.35){
    const extended={...lastSeg,e:Math.max(end,lastSeg.e)};
    song.auto=putSpans(auto,lastSeg.s,extended.e,[extended]);lastSeg=extended;
  }else{
    lastSeg={s:t,e:end,r,q,src:'live'};song.auto=putSpans(auto,t,end,[lastSeg]);
  }
  song.tot=Array.from(tot);touch(song);
}

// Capa gráfica existente: las casillas se cortan en cada cambio y en cada pulso.
let gAt=0,lastFT=0,laneW=0;const shown={};
// Escribir en la página sólo cuando el valor cambia (cada escritura obliga al navegador a recalcular y repintar)
const setText=(sel,v)=>{if(shown[sel]!==v){shown[sel]=v;$(sel).textContent=v;}};
const setStyle=(sel,prop,v)=>{const k=sel+prop;if(shown[k]!==v){shown[k]=v;$(sel).style[prop]=v;}};
window.addEventListener('resize',()=>{laneW=0;});
let vCache=[],vKey='',gKey='',grid=[],gP=97,ppsBpm=0,curCell=-1,pan=0,drag=null,moved=false,lastIdx=null,lastPlay=null;
function viewSegs(){
  if(!song)return [];
  const k=[song.id,song.ver,st.level,st.inst,st.capo,chartShift,planOn].join(':');
  if(k!==vKey){
    vKey=k;
    const known=bpm(),md=known?LV().beats*60/known*0.85:LV().live;
    const tonic=effectiveKey();setSpell(tonic?{...tonic,tonic:(tonic.tonic+chartShift+12)%12}:null);
    vCache=simplifySegs(song.segs.map(g=>({start:g.s,end:g.e,root:g.q>=0?(g.r+chartShift+12)%12:-1,q:g.q,user:g.src==='user'})),md,LV().triads);
    plan=planOn?plannedVoicings(vCache):[];
  }
  return vCache;
}
function renderGrid(V,t){
  const end=Math.max(V.at(-1)?.end||0,Math.ceil(t/15)*15);
  const b=bpm()||100;
  if(!ppsBpm||Math.abs(Math.log2(b/ppsBpm))>0.25)ppsBpm=b;
  const p=(innerWidth<=600?52:58)*ppsBpm/60;
  const key=[vKey,p,end,st.sp,meter()].join(':');
  if(key===gKey)return;
  // Mientras escuchas la cuadrícula cambia ~10 veces por segundo; rehacerla entera tantas veces gasta mucho.
  // Se rehace como mucho 2 veces por segundo (1 en ahorro); tus cambios (corregir, nivel, instrumento) vacían gKey y se ven al instante.
  const nowMs=performance.now();if(gKey&&grid.length&&nowMs-gAt<(saver()?1000:500))return;
  gAt=nowMs;gKey=key;gP=p;curCell=-1;
  if(!V.length){grid=[];$('#llane').innerHTML='<p class="sm gempty">Aquí aparecerán los acordes analizados.</p>';return;}
  const manual=song.manual;
  const pulses=pulseTimes(b,manual?.origin||0,end,meter());
  const detected=manual?.bpm||manual?.origin!=null?[]:song.beats||[];
  const threshold=60/b*0.38;
  let i=0;
  const beats=pulses.filter(t=>{
    while(i+1<detected.length&&Math.abs(detected[i+1]-t)<Math.abs(detected[i]-t))i++;
    return !detected.length||Math.abs(t-detected[i])>threshold;
  }).concat(detected.filter(t=>t>0&&t<end)).sort((a,b)=>a-b);
  const positions=[0,...beats];
  const phase=manual?.origin==null?0:positions.findIndex(t=>t>=manual.origin-0.02);
  grid=makeCells(V,positions,end);
  $('#llane').innerHTML=grid.map((c,j)=>{
    const name=c.g?nm(c.g.root,c.g.q):'Sin analizar';
    const bar=c.beat!=null&&(c.beat-Math.max(0,phase))%(parseInt(meter(),10)||4)===0;
    const style=(bar?' bar':'')+(c.lab?' lab':'')+(!c.g||c.g.q<0?' nc':'')+(c.g?.user?' user':'')+(c.g&&isPass(c.g)?' pass':'');
    const label=c.lab?'<b>'+esc(name)+'</b>':'';
    return '<button class="cell'+style+'" data-j="'+j+'" aria-label="'+esc(name+' en '+stamp(c.s))+
      '" style="width:'+((c.e-c.s)*p).toFixed(2)+'px">'+label+'</button>';
  }).join('');
}
function frame(now){
  requestAnimationFrame(frame);
  if(!visible()||!song)return;
  // En ahorro se dibuja a ~30 cuadros por segundo; en pausa y sin escuchar, a ~10 (basta para arrastrar la cuadrícula)
  const idle=!capture&&!vplaying()&&!drag,minDt=idle?95:saver()?30:0;
  if(now-lastFT<minDt)return;lastFT=now;
  const raw=vtime(),playing=vplaying(),t=Math.max(0,raw+st.sync),V=viewSegs(),i=findSpan(V,t);
  practice.tick(raw,playing);
  const immediate=playing&&capture?.song===song&&t>=raw-0.13?templates[live]:null;
  const current=i>=0?V[i]:immediate?{root:(immediate.r+chartShift+12)%12,q:detailQ(immediate.q)}:null,k=effectiveKey();
  const n=V.findIndex(g=>g.start>t+0.03&&g.q>=0&&(!current||g.root!==current.root||g.q!==current.q||g.user));
  const next=V[n];
  const id=JSON.stringify([i,n,current,next,st.inst,st.sp,st.capo,memory,k,plan[i],plan[n]]);
  if(id!==lastIdx){
    lastIdx=id;
    const name=memory?'—':current?nm(current.root,current.q):'…';
    $('#lcur').textContent=name;$('#lcur').classList.toggle('long',name.length>4);$('#bcur').textContent=name;
    const root=current?.q>=0?(current.root-chartShift+12)%12:-1;
    $('#linfo').textContent=memory?'Ensayo de memoria':root>=0&&k?roman(k,root,current.q)+(dia(k,root,current.q)?'':' · fuera de la tonalidad'):
      current?'Sin acorde':capture?'Escuchando…':'Sin analizar';
    $('#ldg').innerHTML=current&&!memory?diagram(current,false,plan[i]):'';
    $('#lnxt').textContent=$('#bnxt').textContent=next&&!memory?nm(next.root,next.q):'—';
    $('#ldgN').innerHTML=next&&!memory?diagram(next,true,plan[n]):'';
    $('#lkey').textContent=k?nm((k.tonic+chartShift+12)%12,0)+' '+k.mode:'—';
    $('#ldgNote').textContent=memory?'':(planOn?voicingTip(current,next,plan[i],plan[n]):'')||NOTE_TXT[st.inst];
    document.querySelectorAll('#ltabs .tab').forEach(b=>b.setAttribute('aria-pressed',b.dataset.i===st.inst));
    $('#lcapov').textContent=st.capo;$('#lnameSel').value=st.sp?'sp':'en';
  }
  setText('#lnxtIn',next&&!memory?'en '+Math.max(0,(next.start-t)/videoRate()).toFixed(1)+' s':'');
  setStyle('#lnbar','transform','scaleX('+(next&&!memory&&Number.isFinite(current?.start)?clamp((t-current.start)/Math.max(0.1,next.start-current.start),0,1).toFixed(3):0)+')');
  setText('#btime',fmt(raw));
  if(playing!==lastPlay){
    lastPlay=playing;$('#bplay').innerHTML=playing?'<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>':
      '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>';
  }
  gw.hidden=memory;
  if(memory)return;
  renderGrid(V,t);
  let lo=0,hi=grid.length;
  while(lo<hi){const m=(lo+hi)>>1;if(grid[m].s<=t)lo=m+1;else hi=m;}
  const j=lo-1;
  if(j!==curCell){
    gw.querySelector('.cell.cur')?.classList.remove('cur');
    gw.querySelector('.cell[data-j="'+j+'"]')?.classList.add('cur');curCell=j;
  }
  if(grid.length){
    laneW||=gw.clientWidth; // leer el ancho en cada cuadro obligaba a recalcular la página
    const x=clamp(t,0,grid.at(-1).e)*gP,ph=laneW*0.3;
    if(playing)pan=0;
    setStyle('#llane','transform','translate3d('+(ph-x+pan).toFixed(1)+'px,0,0)');
  }
}

// Edición reversible y acotada al video activo.
function closeEditor(){edSeg=null;edSong=null;$('#led').hidden=true;}
function editUI(){
  $('#ledit').setAttribute('aria-pressed',editMode);
  $('#ledit').textContent=editMode?'Terminar de corregir':'Corregir acordes';gw.classList.toggle('editing',editMode);
  $('#ledUndo').disabled=!song||!undo.get(song)?.length;
}
function openEditor(start,end){
  pauseVideo();edSong=song;
  const middle=(start+end)/2;
  const g=song.segs.find(x=>x.s<=middle&&middle<x.e);
  edSeg=g?{...g}:{s:start,e:end,r:-1,q:-1};
  chordSelects($('#ledR'),$('#ledQ'));
  $('#ledR').value=Math.max(0,edSeg.r);$('#ledQ').value=edSeg.q;
  $('#ledStart').value=edSeg.s.toFixed(3);$('#ledEnd').value=edSeg.e.toFixed(3);
  $('#ledT').textContent=nm(edSeg.r,edSeg.q)+' · '+stamp(edSeg.s)+'–'+stamp(edSeg.e);
  $('#led').hidden=false;$('#ledMsg').textContent='';
  const opts=candidates(song.feat,edSeg);
  $('#ledOptions').innerHTML=opts.length?'Alternativas: '+opts.map(c=>'<button class="btn" data-r="'+c.r+'" data-q="'+c.q+'">'+esc(chordName(c.r,c.q,st.sp))+'</button>').join(' '):'';
  $('#led').scrollIntoView({block:'nearest'});
}
function commitEdits(next){
  const stack=undo.get(song)||[];
  stack.push(song.edits);if(stack.length>40)stack.shift();
  undo.set(song,stack);song.edits=next;touch(song);flushSongs();editUI();
}
function manualEdit(){
  const s=$('#ledStart').valueAsNumber,e=$('#ledEnd').valueAsNumber,q=+$('#ledQ').value,r=+$('#ledR').value;
  const max=isDemo()?capture?.demo?.duration:player?.getDuration?.();
  if(!Number.isFinite(s)||!Number.isFinite(e)||s<0||e<=s||max>0&&e>max+0.01){
    $('#ledMsg').textContent='Indica un intervalo válido dentro del video.';return null;
  }
  return {s,e,q,r:q<0?-1:r,src:'user'};
}
const gw=$('#llaneWrap');
gw.addEventListener('wheel',e=>{if(vplaying()||!grid.length)return;e.preventDefault();pan-=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;},{passive:false});
gw.addEventListener('pointerdown',e=>{drag={x:e.clientX,p:pan};moved=false;});
window.addEventListener('pointermove',e=>{if(drag&&Math.abs(e.clientX-drag.x)>6){moved=true;pan=drag.p+e.clientX-drag.x;}});
window.addEventListener('pointerup',()=>{drag=null;});
window.addEventListener('pointercancel',()=>{drag=null;moved=false;});
$('#llane').addEventListener('click',e=>{
  const c=grid[+e.target.closest('.cell')?.dataset.j];if(!c||moved&&e.detail)return;
  if(editMode)openEditor(c.s,c.e);else seekVideo(c.s);
});
$('#ledit').onclick=()=>{editMode=!editMode;if(!editMode)closeEditor();editUI();};
$('#ledCancel').onclick=closeEditor;
$('#ledOptions').onclick=e=>{
  const b=e.target.closest('[data-r]');if(!b)return;
  $('#ledR').value=b.dataset.r;$('#ledQ').value=b.dataset.q;
  try{
    const ctx=capture?.ctx||(cueContext??=new (window.AudioContext||window.webkitAudioContext)()),at=ctx.currentTime+0.015;
    ctx.resume().catch(()=>{});
    QUAL[+b.dataset.q].iv.forEach((n,i)=>midiVoice(ctx,ctx.destination,60+Number(b.dataset.r)+n,at+i*0.035,0.85,0.10));
  }catch{}
};
$('#ledSave').onclick=()=>{
  if(edSong!==song||!edSeg)return;
  const g=manualEdit();if(!g)return;
  commitEdits(putSpans(cutSpans(song.edits,edSeg.s,edSeg.e),g.s,g.e,[g]));closeEditor();
};
$('#ledSplit').onclick=()=>{
  if(edSong!==song||!edSeg)return;
  const g=manualEdit();if(!g)return;
  const mid=(g.s+g.e)/2;
  commitEdits(putSpans(cutSpans(song.edits,edSeg.s,edSeg.e),g.s,g.e,[{...g,e:mid},{...g,s:mid}]));closeEditor();
};
$('#ledJoin').onclick=()=>{
  if(edSong!==song||!edSeg)return;
  const g=manualEdit();if(!g)return;
  const next=song.segs.find(x=>x.s>=edSeg.e-0.005&&x!==edSeg&&x.e>edSeg.e+0.005);
  if(!next||next.s>edSeg.e+0.01){$('#ledMsg').textContent='No hay otro tramo contiguo.';return;}
  g.e=next.e;commitEdits(putSpans(song.edits,g.s,g.e,[g]));closeEditor();
};
$('#ledRepeat').onclick=()=>{
  if(edSong!==song||!edSeg)return;
  const g=manualEdit();if(!g)return;
  const next=similarSpan(song.segs,edSeg);
  if(!next){$('#ledMsg').textContent='No se encontró otra transición suficientemente parecida.';return;}
  if(next.src==='user'){$('#ledMsg').textContent='La repetición ya tiene una corrección manual.';return;}
  const shifted={...g,s:next.s,e:next.e};
  commitEdits(putSpans(putSpans(song.edits,g.s,g.e,[g]),next.s,next.e,[shifted]));closeEditor();
};
$('#ledRestore').onclick=()=>{if(edSong===song&&edSeg){commitEdits(cutSpans(song.edits,edSeg.s,edSeg.e));closeEditor();}};
$('#ledUndo').onclick=()=>{const stack=undo.get(song);if(stack?.length){song.edits=stack.pop();touch(song);flushSongs();editUI();closeEditor();}};

$('#bplay').onclick=()=>vplaying()?pauseVideo():playVideo();
$('#bback').onclick=()=>seekVideo(vtime()-5);$('#bfwd').onclick=()=>seekVideo(vtime()+5);
$('#blisten').onclick=()=>{if(capture)stopListen();else listen(isDemo()?'demo':canTab?'tab':'mic');};
$('#ltab').onclick=()=>listen('tab');$('#lmic').onclick=()=>listen('mic');$('#ldemo').onclick=()=>listen('demo');$('#lstop').onclick=stopListen;
$('#lsearch').onsubmit=e=>{e.preventDefault();search($('#lq').value);};
$('#lres').onclick=e=>{const b=e.target.closest('.ytr');if(b)loadVideo(b.dataset.id,b.dataset.t);};
$('#lretry').onclick=()=>{if(vid&&!isDemo()){playerMessage('');queuedVideo=vid;mountVideo();}};
$('#ltabs').onclick=e=>{const b=e.target.closest('.tab');if(b){st.inst=b.dataset.i;savePref();document.dispatchEvent(new Event('prefs'));}};
$('#lnameSel').onchange=e=>{st.sp=e.target.value==='sp';savePref();document.dispatchEvent(new Event('prefs'));};
for(const [id,delta] of [['#lcapom',-1],['#lcapop',1]])$(id).onclick=()=>{st.capo=clamp(st.capo+delta,0,9);document.dispatchEvent(new Event('prefs'));};
for(const [id,delta] of [['#ltransposeDown',-1],['#ltransposeUp',1]])$(id).onclick=()=>{
  chartShift=clamp(chartShift+delta,-6,6);$('#ltransposeValue').textContent=(chartShift>0?'+':'')+chartShift;vKey='';
};
function setSync(d,absolute=false){
  st.sync=Math.round(clamp(absolute?d:st.sync+d,-1.5,1.5)*20)/20;savePref();
  const v=(st.sync>0?'+':'')+st.sync.toFixed(Math.round(st.sync*20)%2?2:1).replace('.',',');
  $('#bsyncv').textContent=v;$('#lsyncv').textContent=v+' s';
}
for(const [id,d] of [['#bsyncm',-0.1],['#bsyncp',0.1],['#lsyncm',-0.1],['#lsyncp',0.1]])$(id).onclick=()=>setSync(d);
let taps=[];
function tap(){
  const msg=$('#ltapMsg'),B=song?.beats||[];
  if(!vplaying()||B.length<8){msg.textContent='Reproduce con «Escuchar» hasta que se detecte el pulso.';return;}
  const t=vtime(),tempo=bpm()||100,spb=60/tempo;
  if(taps.length){const gap=t-taps.at(-1);if(gap<spb*0.32)return;if(gap>spb*1.65)taps=[];}
  taps.push(t);
  if(taps.length<8){msg.textContent=taps.length+' de 8…';return;}
  const offsets=taps.map(x=>{
    const last=B.at(-1);
    if(x>last+spb/2)return last+Math.round((x-last)/spb)*spb-x;
    return B.reduce((a,b)=>Math.abs(b-x)<Math.abs(a-x)?b:a)-x;
  }).sort((a,b)=>a-b);taps=[];
  if(offsets[6]-offsets[1]>0.12){msg.textContent='Los toques fueron irregulares. Vuelve a probar.';return;}
  setSync((offsets[3]+offsets[4])/2,true);msg.textContent='Sincronía ajustada.';
}
$('#ltap').onclick=tap;
document.addEventListener('keydown',e=>{
  if(!visible()||!vid||editableTarget(e)||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.code==='Space'){e.preventDefault();vplaying()?pauseVideo():playVideo();}
  if(e.code==='ArrowLeft'||e.code==='ArrowRight'){e.preventDefault();seekVideo(vtime()+(e.code==='ArrowLeft'?-5:5));}
  if(e.code==='KeyT'){e.preventDefault();tap();}
});
document.addEventListener('prefs',()=>{
  vKey='';gKey='';lastIdx=null;barEls=null;
  $('#lchroma').innerHTML=NOTES.map(n=>'<div class="cb"><i></i><span>'+esc(st.sp?SOLFEO[n]:n)+'</span></div>').join('');
});
$('#lkeyForm').onsubmit=e=>{
  e.preventDefault();apiKey=$('#lkeyIn').value.trim();
  const ok=localWrite(keyId,apiKey);
  $('#lkeyMsg').textContent=ok?(apiKey?'Clave personal guardada.':'Buscador por nombre desactivado.'):'No se pudo guardar la clave.';
};
if(apiKey&&apiKey!==defaultKey)$('#lkeyIn').value=apiKey;
const modeButtons=Array.from(document.querySelectorAll('.mswitch button'));
function setMode(mode){
  modeButtons.forEach(b=>{const selected=b.dataset.m===mode;b.setAttribute('aria-selected',selected);b.tabIndex=selected?0:-1;});
  $('#lmode').hidden=mode!=='yt';$('#fmode').hidden=mode!=='file';$('#lsearch').hidden=mode!=='yt';
  document.body.classList.toggle('hasbar',mode==='yt'&&!$('#bar').hidden);
  if(mode==='file'){pauseVideo();stopListen();document.dispatchEvent(new Event('show-file'));}
  else{vKey='';lastIdx=null;updateMixLink();document.dispatchEvent(new Event('pause-file'));mountVideo();}
}
modeButtons.forEach(b=>{
  b.onclick=()=>setMode(b.dataset.m);
  b.onkeydown=e=>{
    if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.code))return;
    e.preventDefault();const next=e.code==='Home'?modeButtons[0]:e.code==='End'?modeButtons.at(-1):modeButtons.find(x=>x!==b);
    setMode(next.dataset.m);next.focus();
  };
});
function approvedMixSource(){
  return vid&&!isDemo()?localRead('acv-rehearsal-'+vid,null):null;
}
function updateMixLink(){
  $('#openMixMode').textContent=approvedMixSource()?.id?'Abrir grabación vinculada':'Abrir mezcla de ensayo';
}
$('#openMixMode').onclick=()=>{
  const reference={id:isDemo()?null:vid,lyrics:lyricLines()};
  const authorized=approvedMixSource();
  setMode('file');
  document.dispatchEvent(new CustomEvent('offer-file-lyrics',{detail:reference}));
  if(authorized?.id&&typeof authorized.id==='string'){
    document.dispatchEvent(new CustomEvent('library-file',{detail:{id:authorized.id,mix:true}}));
  }else{
    $('#fDirect').open=true;$('#fLink').focus();
  }
};
document.addEventListener('library-youtube',e=>{setMode('yt');loadVideo(e.detail,'');});
document.addEventListener('library-file',()=>setMode('file'));
window.addEventListener('resize',()=>{gKey='';});
window.addEventListener('pagehide',flushSongs);setInterval(flushSongs,10000);
document.dispatchEvent(new Event('prefs'));listenUI();setSync(0);requestAnimationFrame(frame);
window.__acv=()=>({t:dtime(),v:vtime(),gP,song,tap,touch,flushSongs,songs});
function readVideoData(){
  const data=player?.getVideoData?.();
  return data?.video_id===vid?data:null;
}
window.ACV={
  dtime,vtime,playing:vplaying,segs:viewSegs,segsKey:()=>vKey,vid:()=>vid,
  title:()=>song?.title||readVideoData()?.title||'',
  author:()=>readVideoData()?.author||'',
  dur:()=>isDemo()?(capture?.demo?.duration||41):(player?.getDuration?.()||0),
  seek:seekVideo,beats:()=>song?.beats||[],memory:()=>memory
};
}
