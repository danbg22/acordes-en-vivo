// Modo YouTube / en vivo: buscar un video, reproducirlo con el reproductor oficial
// y "escuchar" el audio (pestaña o micrófono) para sacar los acordes en tiempo real.
// Nunca se descarga ni se guarda el audio: sólo se guardan los acordes detectados.
{
const CFG=window.APP_CONFIG||{};
const ls={get:k=>{try{return localStorage.getItem(k);}catch(e){return null;}},set:(k,v)=>{try{localStorage.setItem(k,v);}catch(e){}}};
let apiKey=CFG.youtubeApiKey||ls.get('acv-yt-key')||'';
let player=null,vid=null,vtitle='',pendingVid=null,ytReady=false;
let actx=null,analyser=null,stream=null,timer=null,freq=null,pcMap=null,bassMap=null,listenKind=null,demoSrc=null,demoT0=0;
let kTop=0,barEls=null,barsSeen=false,silentN=0,chal=-1,acc=0,since=0,ema=new Float64Array(12),bema=new Float64Array(12),tot=new Float64Array(12),key=null,cand=-1,candN=0,live=-1,lastSeg=null;
let song={segs:[],key:null,title:''};

// ---------- Modo ahorro: menos trabajo cuando el equipo va con batería o es un celular
// Automático = se activa si el equipo está desenchufado (Battery API, sólo Chrome/Edge), si es un celular o tablet,
// si tiene pocos núcleos o si el navegador pide ahorrar datos. En ahorro: no se usa la red neuronal en vivo,
// el repaso fino se hace cada 16 s (en vez de 8) sobre los últimos 45 s (en vez de 75) y la pantalla se dibuja a 30 cuadros por segundo.
const mobile=/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&/Macintosh/.test(navigator.userAgent));
let saverPref=ls.get('acv-saver')||'auto',battery=null;
const saverWhy=()=>{if(saverPref==='on')return 'lo activaste tú';if(saverPref==='off')return '';
  if(mobile)return 'es un celular o tablet';if(battery&&!battery.charging)return 'el equipo está con batería';
  if((navigator.hardwareConcurrency||8)<=2)return 'el equipo tiene pocos núcleos';if(navigator.connection&&navigator.connection.saveData)return 'el navegador pide ahorrar datos';return '';};
const saver=()=>!!saverWhy();
function saverUI(){const w=saverWhy();$('#lsaver').value=saverPref;
  $('#lsaverMsg').textContent=w?`Ahorro activo (${w}): sin la red neuronal mientras escuchas y con repasos más espaciados. Gasta mucho menos; los acordes pueden salir un poco menos precisos.`
    :'Ahorro apagado: análisis completo con la red neuronal (más preciso, gasta más). Ideal con el cargador puesto.';if(listenKind)setListenUI();}
if(navigator.getBattery)navigator.getBattery().then(b=>{battery=b;b.addEventListener('chargingchange',saverUI);saverUI();}).catch(()=>{});

// ---------- Plantillas de acordes (las mismas ideas que el análisis de archivos)
const TPL=[];for(let r=0;r<12;r++)QUAL.forEach((Q,q)=>{if(Q.noDetect)return;const v=new Array(12).fill(0);Q.iv.forEach((iv,j)=>v[(r+iv)%12]=j===3?0.75:1);TPL.push({r,q,v,w:Q.w});});

// ---------- YouTube: reproductor oficial (IFrame API)
window.onYouTubeIframeAPIReady=()=>{ytReady=true;if(pendingVid){const p=pendingVid;pendingVid=null;loadVideo(p.id,p.title);}};
function loadYT(){if(document.getElementById('ytapi'))return;const s=document.createElement('script');s.id='ytapi';s.src='https://www.youtube.com/iframe_api';document.head.appendChild(s);}
const parseId=s=>{const m=String(s).match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/)||String(s).trim().match(/^([\w-]{11})$/);return m?m[1]:null;};
function loadVideo(id,title){
  document.dispatchEvent(new Event('pause-file'));
  vid=id;vtitle=title||'';$('#lres').innerHTML='';showStage(true);
  const saved=ls.get('acv-song-'+id);song=saved?JSON.parse(saved):{segs:[],key:null,title:vtitle};if(title)song.title=title;
  tot=new Float64Array(12);if(song.tot)song.tot.forEach((v,i)=>tot[i]=v);key=song.key||null;lastSeg=null;
  $('#ltitle').textContent=song.title||'Video de YouTube';
  $('#lsaved').textContent=song.segs.length?`Ya escuchaste este video antes: tienes ${song.segs.length} acordes guardados y verás el siguiente acorde por adelantado.`:'Primera vez con este video: pulsa "Escuchar" y dale a reproducir para que la app saque los acordes.';
  useCloud(id);if(song.dirty)Cloud.queue(id,song,true); // la nube se consulta mientras carga el reproductor
  if(!ytReady){pendingVid={id,title};loadYT();return;}
  if(player)player.loadVideoById(id);
  else player=new YT.Player('lplayer',{videoId:id,playerVars:{playsinline:1,rel:0,modestbranding:1},events:{onReady:()=>{}}});
  vKey='';gKey='';document.dispatchEvent(new CustomEvent('acv-video',{detail:{id,title:song.title}}));
}
async function search(q){
  q=q.trim();if(!q)return;const id=parseId(q);if(id)return loadVideo(id,'');
  if(!apiKey){$('#lres').innerHTML=`<p class="sm warn">Para buscar por nombre hace falta una clave de la API de YouTube (ver "Configuración" abajo). Mientras tanto, pega aquí el enlace del video de YouTube y funciona igual.</p>`;return;}
  $('#lres').innerHTML='<p class="sm">Buscando…</p>';
  try{const u=`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=8&q=${encodeURIComponent(q)}&key=${encodeURIComponent(apiKey)}`;
    const r=await fetch(u),j=await r.json();if(j.error)throw new Error(j.error.message);
    $('#lres').innerHTML=(j.items||[]).map(it=>{const s=it.snippet,t=s.thumbnails&&(s.thumbnails.medium||s.thumbnails.default);
      return `<button class="ytr" data-id="${esc(it.id.videoId)}" data-t="${esc(decode(s.title))}">${t?`<img src="${esc(t.url)}" alt="" loading="lazy">`:''}<span><b>${esc(decode(s.title))}</b><small>${esc(decode(s.channelTitle))}</small></span></button>`;}).join('')||'<p class="sm">Sin resultados.</p>';}
  catch(e){$('#lres').innerHTML=`<p class="sm warn">La búsqueda falló: ${esc(e.message)}</p>`;}
}
const decode=s=>{const t=document.createElement('textarea');t.innerHTML=s;return t.value;};

// ---------- Oído en vivo
async function listen(kind){
  stopListen();
  try{
    actx=new (window.AudioContext||window.webkitAudioContext)();await actx.resume();
    const opts={echoCancellation:false,noiseSuppression:false,autoGainControl:false};let srcNode;
    if(kind==='demo'){const d=demoSong(22050),b=actx.createBuffer(1,d.x.length,22050);b.copyToChannel(d.x,0);demoSrc=actx.createBufferSource();demoSrc.buffer=b;
      srcNode=demoSrc;demoSrc.connect(actx.destination);demoSrc.start();demoT0=actx.currentTime;vid='demo';song={segs:[],key:null,title:'Demo sintetizada'};tot=new Float64Array(12);key=null;
      showStage(false);$('#lsaved').textContent='Demo: canción sintetizada, escuchada en vivo.';demoSrc.onended=()=>stopListen();}
    else{stream=kind==='tab'
        ?await navigator.mediaDevices.getDisplayMedia({video:true,audio:opts,preferCurrentTab:true,selfBrowserSurface:'include',systemAudio:'include'})
        :await navigator.mediaDevices.getUserMedia({audio:opts});
      if(!stream.getAudioTracks().length){stream.getTracks().forEach(t=>t.stop());stream=null;throw new Error('No llegó sonido. Al compartir, elige "Esta pestaña" y activa "Compartir también el audio de la pestaña".');}
      stream.getTracks().forEach(t=>t.addEventListener('ended',stopListen));srcNode=actx.createMediaStreamSource(stream);}
    analyser=actx.createAnalyser();analyser.fftSize=16384;analyser.smoothingTimeConstant=0;srcNode.connect(analyser);
    freq=new Float32Array(analyser.frequencyBinCount);pcMap=new Int8Array(freq.length).fill(-1);bassMap=new Int8Array(freq.length).fill(-1);
    kTop=2;for(let k=1;k<freq.length;k++){const f=k*actx.sampleRate/analyser.fftSize,m=Math.round(12*Math.log2(f/440)+69),pc=((m%12)+12)%12;
      if(f>=60&&f<=2100){pcMap[k]=pc;kTop=k;}if(f>=40&&f<=250)bassMap[k]=pc;}kTop=Math.min(freq.length-1,kTop+2);
    startCapture(srcNode);if(!saver())Ear.load();ema.fill(0);bema.fill(0);chal=-1;acc=0;live=-1;silentN=0;listenKind=kind;timer=setInterval(step,100);setListenUI();
  }catch(e){stopListen();$('#lmsg').textContent=e.name==='NotAllowedError'?'Permiso denegado. Vuelve a intentarlo y acepta compartir el audio.':(e.message||String(e));}
}
function stopListen(){clearInterval(timer);timer=null;clearInterval(refTimer);refTimer=null;if(proc){proc.onaudioprocess=null;proc=null;}if(run){const r=run;run=null;refine(r,true);}if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;
  if(demoSrc){try{demoSrc.stop();}catch(e){}demoSrc=null;}if(actx){actx.close().catch(()=>{});actx=null;}listenKind=null;live=-1;setListenUI();save();}
function setListenUI(){const on=!!listenKind;$('#lstop').hidden=!on;document.querySelectorAll('.lsrc').forEach(b=>b.hidden=on);if(!canTab)$('#ltab').hidden=true;
  $('#blisten').textContent=on?'Parar':'Escuchar';$('#blisten').title=on?'Dejar de escuchar':'Escuchar el audio y sacar acordes';$('#blisten').classList.toggle('on',on);
  $('#lmsg').textContent=on?({tab:'Escuchando el audio de esta pestaña…',mic:'Escuchando por el micrófono… (sube el volumen de los parlantes)',demo:'Escuchando la demo en vivo…'})[listenKind]+(saver()?' Modo ahorro.':''):'';}
// El reproductor de YouTube informa el tiempo a saltos (~4 veces por segundo). Llevamos un reloj propio que avanza
// suave, nunca retrocede salvo que saltes en el video, y se corrige poco a poco cuando YouTube da un dato nuevo.
let clk=0,clkAt=0,lastRaw=-1;
function vtime(){if(listenKind==='demo'||vid==='demo')return actx?actx.currentTime-demoT0:0;
  let raw=0;try{raw=player&&player.getCurrentTime?player.getCurrentTime():0;}catch(e){}
  const now=performance.now()/1000;
  if(!vplaying()){clk=raw;clkAt=now;lastRaw=raw;return clk;}
  const pred=clk+Math.min(0.5,now-clkAt);clkAt=now;
  if(raw!==lastRaw){lastRaw=raw;const d=raw-pred;clk=Math.abs(d)>0.6?raw:Math.max(clk,pred+d*0.3);}else clk=pred;
  return clk;}
const dtime=()=>vtime()+(st.sync||0); // tiempo para mostrar (con ajuste de sincronía)
function vplaying(){if(listenKind==='demo')return true;if(vid==='demo')return false;try{return player&&player.getPlayerState&&player.getPlayerState()===1;}catch(e){return false;}}

function step(){
  if(!analyser)return;analyser.getFloatFrequencyData(freq);
  const c=new Float64Array(12),b=new Float64Array(12);let peak=-200;
  for(let k=2;k<kTop;k++){const d=freq[k];if(d>peak)peak=d;if(d>freq[k-1]&&d>=freq[k+1]){const p=10**(d/10);if(pcMap[k]>=0)c[pcMap[k]]+=p;if(bassMap[k]>=0)b[bassMap[k]]+=p;}}
  for(let i=0;i<12;i++){c[i]=Math.sqrt(c[i]);b[i]=Math.sqrt(b[i]);}
  const silent=peak<-75,cm=Math.max(...c)||1,bm=Math.max(...b)||1,L=LV(),a=L.alpha;
  for(let i=0;i<12;i++){ema[i]=(1-a)*ema[i]+a*(silent?0:c[i]/cm);bema[i]=(1-a)*bema[i]+a*(silent?0:b[i]/bm);if(!silent)tot[i]+=c[i]/cm;}
  if(tot.reduce((x,v)=>x+v,0)>30&&!(song.key&&song.key.score===0.9))key=detectKey(Array.from(tot));
  // Puntuar cada acorde posible
  const em=Math.max(...ema),bmax=Math.max(...bema)||1,sc=new Float64Array(TPL.length).fill(-Infinity);let best=-1;
  if(em>0.15)TPL.forEach((t,i)=>{if(L.triads&&![0,1,5].includes(t.q))return;
    sc[i]=corr(ema,t.v)*t.w+0.12*bema[t.r]/bmax+(key&&isDiatonic(key,t.r,t.q)?L.dia:0);if(best<0||sc[i]>sc[best])best=i;});
  // Un acorde nuevo tiene que "ganarse" el puesto: acumula ventaja frente al actual durante varios instantes
  const now_=performance.now()/1000;
  if(best<0){silentN++;if(silentN>10)live=-1;}
  else{silentN=0;
    if(live<0||(L.triads&&![0,1,5].includes(TPL[live].q))){live=best;chal=-1;acc=0;since=now_;}
    else if(best!==live){const adv=sc[best]-sc[live];if(best!==chal){chal=best;acc=0;}acc=acc*0.9+adv;
      if(acc>=L.thr&&now_-since>=L.hold){live=best;chal=-1;acc=0;since=now_;}}
    else{acc=Math.max(0,acc*0.7);}}
  // dibujar las barras de notas
  // (sólo si se ven: con la pestaña oculta o en ahorro no se tocan)
  // Las barras se mueven con "transform" (lo hace la tarjeta gráfica sin recalcular la página) y sólo si están a la vista
  if(!document.hidden&&barsSeen){if(!barEls)barEls=[...document.querySelectorAll('#lchroma .cb')];const T=TPL[live];
    barEls.forEach((e,j)=>{const v=`scaleY(${(ema[j]/(em||1)).toFixed(2)})`;if(e._v!==v){e._v=v;e.firstChild.style.transform=v;}
      const on=!!T&&QUAL[L_q(T.q)].iv.some(iv=>(T.r+iv)%12===j);if(e._on!==on){e._on=on;e.classList.toggle('in',on);}});}
  if(vplaying())record(Math.max(0,vtime()-LV().lag));
}
function record(t){
  const T=live>=0?TPL[live]:null,r=T?T.r:-1,q=T?T.q:-1;
  if(song.segs.some(g=>g.src&&g.src!=='live'&&t>=g.s&&t<g.e)){lastSeg=null;return;} // ya hay un análisis fino o una corrección aquí
  const S=song.segs;
  if(lastSeg&&lastSeg.r===r&&lastSeg.q===q&&t>=lastSeg.e-0.05&&t-lastSeg.e<0.6)lastSeg.e=t;
  else{lastSeg={s:t,e:t+0.1,r,q,src:'live'};S.push(lastSeg);}
  for(let i=S.length-1;i>=0;i--){const g=S[i];if(g!==lastSeg&&g.s<lastSeg.e&&g.e>lastSeg.s){if(g.src&&g.src!=='live'){lastSeg.e=Math.min(lastSeg.e,g.s);continue;}if(g.s>=lastSeg.s)S.splice(i,1);else g.e=lastSeg.s;}}
  S.sort((a,b)=>a.s-b.s);song.key=key;song.ver=(song.ver||0)+1;song.dirty=true;
}
// ---------- Repaso fino: cada 8 s se analiza lo recién escuchado con pulso + Viterbi (igual que el modo archivo).
// El audio vive sólo en memoria mientras escuchas; nunca se guarda ni se descarga.
const RSR=EAR_SR,CAPLAT=0.15;let proc=null,run=null,busy=false,refTimer=null;
function startCapture(srcNode){
  proc=actx.createScriptProcessor(4096,1,1);const mute=actx.createGain();mute.gain.value=0;srcNode.connect(proc);proc.connect(mute);mute.connect(actx.destination);
  const ratio=actx.sampleRate/RSR;let ps=0,pc=0,ip=0,nb=ratio;
  proc.onaudioprocess=e=>{
    if(!vplaying()){if(run){const r=run;run=null;refine(r,true);}return;}
    const x=e.inputBuffer.getChannelData(0),vt=vtime()-x.length/actx.sampleRate-CAPLAT;
    if(!run||Math.abs(vt-(run.t0+run.n/RSR))>0.6||run.n+RSR>run.buf.length){if(run)refine(run,true);run={t0:Math.max(0,vt),buf:new Float32Array(RSR*360),n:0,done:0,sum:0,cnt:0,post:null,postN:0,cache:{}};ps=0;pc=0;ip=0;nb=ratio;}
    run.sum+=vt-run.n/RSR;run.cnt++;run.t0=run.sum/run.cnt; // promedio: el tiempo de YouTube es poco preciso
    for(let i=0;i<x.length;i++){ps+=x[i];pc++;ip++;if(ip>=nb){run.buf[run.n++]=ps/pc;ps=0;pc=0;nb+=ratio;}}
  };
  refTimer=setInterval(()=>{if(run&&run.n-run.done>(saver()?16:8)*RSR)refine(run,false);},1000);
}
const pendingFinal=[];
async function refine(r,final){
  // Si ya está analizando, el último tramo de una escucha (pausa, salto, equipo lento) se guarda en cola y no se pierde
  if(busy){if(final&&r&&!pendingFinal.includes(r))pendingFinal.push(r);return;}
  if(!r||r.n<(final?3:6)*RSR||(r.n===r.done&&(!final||r.fin))){if(pendingFinal.length)refine(pendingFinal.shift(),true);return;}busy=true;
  // Ventana: los últimos 75 s (45 en ahorro). Empieza en un múltiplo exacto del salto del análisis (2048 muestras)
  // para que los trozos ya analizados en repasos anteriores se reutilicen tal cual (r.cache) y sólo se calcule lo nuevo.
  try{const n=r.n,off=Math.floor((n-Math.min(n,(saver()?45:75)*RSR))/2048)*2048,W=n-off,t0=r.t0+off/RSR;
    // 1) Red neuronal sólo sobre lo nuevo (con 2 s de solape), guardando las notas ya calculadas
    let notes=null;
    if(saver())r.noEar=true; // si en esta escucha hubo ahorro, no se arranca la red a mitad (tendría que procesar todo de golpe)
    if(!Ear.failed&&!r.noEar){const from=Math.max(0,Math.floor((r.postN/EAR_FPS-2)*RSR)),res=await Ear.notes(r.buf.slice(from,n));
      if(res){const fo=Math.round(from/RSR*EAR_FPS),F=res.post.length/88,keep=Math.max(0,r.postN-Math.round(EAR_FPS));
        if(!r.post||r.post.length<(fo+F)*88){const L=Math.ceil((fo+F)*88*1.5),np=new Float32Array(L),no=new Float32Array(L);if(r.post){np.set(r.post.subarray(0,r.postN*88));no.set(r.on.subarray(0,r.postN*88));}r.post=np;r.on=no;}
        for(let i=0;i<F;i++)if(fo+i>=keep){r.post.set(res.post.subarray(i*88,i*88+88),(fo+i)*88);if(res.on)r.on.set(res.on.subarray(i*88,i*88+88),(fo+i)*88);}r.postN=fo+F;
        const f0=Math.floor(off/RSR*EAR_FPS);notes={post:r.post.subarray(f0*88,r.postN*88),on:r.on.subarray(f0*88,r.postN*88),fps:EAR_FPS,shift:off/RSR-f0/EAR_FPS};}
      else Ear.failed=true;}
    // 2) Pulso + acordes (Viterbi) sobre la ventana, combinando cromagrama y notas de la red
    // bpmHint: una vez conocido el tempo (con ≥25 s de audio), no dejamos que una ventana lo confunda con el doble o la mitad (eso hacía que la rejilla cambiara de velocidad)
    r.cache.x0=off/2;const o={bpmHint:(W>=25*RSR&&song.bpm)||undefined,cache:r.cache};if(notes){o.notes=notes;o.mix=EAR_MIX;}
    const A=await analyze(half(r.buf.subarray(off,n)),RSR/2,()=>{},o);
    const lo=t0+(off>0?6:0),hi=t0+W/RSR-(final?0:2);
    song.beats=(song.beats||[]).filter(b=>b<lo||b>=hi).concat(A.beats.map(b=>t0+b).filter(b=>b>=lo&&b<hi)).sort((a,b)=>a-b);
    // Guardamos los rasgos de cada pulso (qué notas sonaban) con su hora en el video
    const nf=A.beatFeat.map(f=>({...f,s:+(t0+f.s).toFixed(3),e:+(t0+f.e).toFixed(3)})).filter(f=>f.s>=lo&&f.s<hi);
    song.feat=(song.feat||[]).filter(f=>f.s<lo||f.s>=hi).concat(nf).sort((a,b)=>a.s-b.s);
    if(W<25*RSR)song.bpm=A.bpm; // con poco audio (o intro sin batería) el tempo aún no es fiable: no lo fijamos
    else if(!song.bpm||Math.abs(Math.log2(A.bpm/song.bpm))<0.3)song.bpm=song.bpm?song.bpm*0.8+A.bpm*0.2:A.bpm;
    redecode();r.done=n;if(final)r.fin=true;song.ear=!!notes;}
  catch(e){console.warn(e);}finally{busy=false;if(pendingFinal.length)setTimeout(()=>refine(pendingFinal.shift(),true),0);}
}
// Volver a decidir los acordes de TODA la canción escuchada: si el estribillo vuelve, se compara con las veces anteriores
// y se promedian, para que la misma parte reciba los mismos acordes (repeatSmooth en core.js)
function redecode(){const F=song.feat||[];if(!F.length)return;const sm=repeatSmooth(F,F.some(x=>x.off)?16:8),runs=[];let a=0;
  for(let i=1;i<=sm.length;i++)if(i===sm.length||sm[i].s-sm[i-1].e>1){runs.push(sm.slice(a,i));a=i;}
  const kc=key||song.key;for(const R of runs){const segs=decodeBeats(R,kc,{dia:LV().dia});
    integrate(R[0].s,R[R.length-1].e,segs.map(g=>({s:g.start,e:g.end,r:g.root,q:g.q,src:'beat'})).filter(g=>g.e-g.s>0.05));}}
const cut=(S,lo,hi)=>{const o=[];for(const x of S){if(x.e<=lo||x.s>=hi){o.push(x);continue;}if(x.s<lo)o.push({...x,e:lo});if(x.e>hi)o.push({...x,s:hi});}return o;};
function integrate(lo,hi,add){const users=song.segs.filter(g=>g.src==='user');let S=cut(song.segs.filter(g=>g.src!=='user'),lo,hi).concat(add);
  for(const u of users)S=cut(S,u.s,u.e).concat([u]);S.sort((a,b)=>a.s-b.s);song.segs=S;song.ver=(song.ver||0)+1;song.dirty=true;lastSeg=null;save();}
function save(){if(!vid||vid==='demo')return;song.segs=song.segs.filter(g=>g.e-g.s>0.25);song.tot=Array.from(tot);ls.set('acv-song-'+vid,JSON.stringify(song));
  Cloud.queue(vid,song,!listenKind);} // compartir (agrupado; al parar o corregir, enseguida)
// ---------- Acordes compartidos: al abrir un video se mira si alguien ya lo analizó
function useCloud(id){if(!Cloud.on)return;
  Cloud.fetchSong(id).then(c=>{if(!c||vid!==id)return;
    const mineUser=Cloud.nUser(song)>0,localCov=Cloud.cover(song);
    // Tus propias correcciones mandan; si no, se usa la versión compartida cuando cubre más canción o trae correcciones a mano
    const take=!c.mine&&!mineUser&&!listenKind&&(!song.segs.length||c.cubre>localCov+15||(c.n_user>0&&!Cloud.nUser(song)));
    if(take){Object.assign(song,{segs:c.segs,beats:c.beats,bpm:c.bpm,key:c.key,feat:[],dirty:false,cloud:{at:c.at,n_user:c.n_user}});song.ver=(song.ver||0)+1;
      key=c.key||key;lastSeg=null;vKey='';gKey='';lastIdx=null;save();}
    if(take||c.mine||(song.cloud&&!song.dirty))$('#lsaved').textContent=c.mine?`Tus acordes de este video están compartidos con la comunidad (${fmt(c.cubre)} de canción).`
      :`Acordes compartidos por la comunidad (${fmt(c.cubre)} de canción${c.n_user?`, ${c.n_user} corregidos a mano`:''}). Ya puedes tocar sin "Escuchar"; si algo está mal, corrígelo y se comparte tu versión.`;
  }).catch(e=>console.warn('Nube no disponible',e));}
document.addEventListener('acv-cloud',e=>{if(e.detail.vid===vid&&e.detail.up&&!listenKind)$('#lsaved').textContent='Tus acordes de este video quedaron compartidos: a la próxima persona le saldrán sin escuchar.';});

// ---------- Pantalla
const canTab=!!(navigator.mediaDevices&&navigator.mediaDevices.getDisplayMedia)&&!/Android|iPhone|iPad/i.test(navigator.userAgent);
function showStage(withVideo){$('#lempty').hidden=true;$('#lstage').hidden=false;$('#lplayerWrap').hidden=!withVideo;$('#lstage').classList.toggle('novid',!withVideo);
  $('#ltools').hidden=false;$('#bar').hidden=false;document.body.classList.add('hasbar');}
let lastIdx=null,curCell=-1,lastPlay=null,lastFT=0,wW=0;const txt={};
// Escribir en la página sólo cuando el valor cambia (cada escritura obliga al navegador a recalcular y repintar)
const setT=(sel,v)=>{if(txt[sel]!==v){txt[sel]=v;$(sel).textContent=v;}};
window.addEventListener('resize',()=>{wW=0;});
function frame(now){
  requestAnimationFrame(frame);
  // En ahorro se dibuja a ~30 cuadros por segundo; con la canción en pausa y sin escuchar, a ~10 (sólo para arrastrar la cuadrícula)
  const idle=!listenKind&&!vplaying()&&!drag,minDt=idle?95:saver()?30:0;if(now-lastFT<minDt)return;lastFT=now;
  if(!$('#lmode').hidden&&(vid||listenKind)){
    const t=dtime(),V=viewSegs(),i=V.findIndex(g=>t>=g.start&&t<g.end);
    let cur=listenKind&&live>=0?{root:TPL[live].r,q:L_q(TPL[live].q)}:listenKind?{root:0,q:-1}:(i>=0?{root:V[i].root,q:V[i].q}:null);
    // Si el análisis fino ya cubre este instante, manda él (va alineado al pulso)
    if(i>=0&&song.segs.some(g=>g.src&&g.src!=='live'&&t>=g.s&&t<g.e))cur={root:V[i].root,q:V[i].q};
    const n0=V.find(g=>g.start>t+0.05&&g.q>=0&&(!cur||g.root!==cur.root||g.q!==cur.q)),n=n0&&{r:n0.root,q:n0.q,s:n0.start};
    const id=JSON.stringify([cur,n&&[n.r,n.q],st.inst,st.sp,st.capo,st.level]);
    if(id!==lastIdx){lastIdx=id;const cn=cur?nm(cur.root,cur.q):'…';
      $('#lcur').textContent=cn;$('#lcur').classList.toggle('long',cn.length>4);$('#bcur').textContent=cn;
      $('#linfo').textContent=cur&&cur.q>=0&&key?roman(key,cur.root,cur.q)+(isDiatonic(key,cur.root,cur.q)?'':' · fuera de la tonalidad'):(listenKind?'escuchando…':'pulsa "Escuchar" y reproduce');
      $('#ldg').innerHTML=cur?diagram(cur,false):'';$('#lnxt').textContent=n?nm(n.r,n.q):'—';$('#bnxt').textContent=n?nm(n.r,n.q):'—';$('#ldgN').innerHTML=n?diagram({root:n.r,q:n.q},true):'';
      $('#lkey').textContent=key?`${nm(key.tonic,0)} ${key.mode}`:'—';$('#ldgNote').textContent=NOTE_TXT[st.inst];
      document.querySelectorAll('#ltabs .tab').forEach(b=>b.setAttribute('aria-selected',b.dataset.i===st.inst));$('#lcapov').textContent=st.capo;$('#lnameSel').value=st.sp?'sp':'en';}
    const segStart=i>=0?V[i].start:t;setT('#lnxtIn',n?`en ${Math.max(0,n.s-t).toFixed(1)} s`:'');
    const bw=`scaleX(${n?Math.max(0,Math.min(1,(t-segStart)/Math.max(0.1,n.s-segStart))).toFixed(3):0})`;if(txt.nbar!==bw){txt.nbar=bw;$('#lnbar').style.transform=bw;}
    setT('#btime',fmt(vtime()));const pl=vplaying();
    if(pl!==lastPlay){lastPlay=pl;$('#bplay').innerHTML=pl?'<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>':'<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>';}
    renderGrid();
    // Cuadrícula que se desliza suave bajo una línea fija (no salta de casilla en casilla)
    const C=gCells,w=$('#llaneWrap');let k=-1;for(let a=0,b=C.length-1;a<=b;){const m=(a+b)>>1;if(C[m].s<=t){k=m;a=m+1;}else b=m-1;}
    if(k!==curCell){const old=w.querySelector('.cell.cur');if(old)old.classList.remove('cur');const el=w.querySelector(`.cell[data-j="${k}"]`);if(el)el.classList.add('cur');curCell=k;}
    // Posición proporcional al tiempo: la rejilla avanza siempre a la misma velocidad (px por segundo fijos)
    if(C.length){if(!wW)wW=w.clientWidth||1;const x=Math.max(0,Math.min(t,C[C.length-1].e))*gP,ph=wW*0.3;if(pl)pan=0;const tr=`translate3d(${(ph-x+pan).toFixed(1)}px,0,0)`;if(txt.lane!==tr){txt.lane=tr;$('#llane').style.transform=tr;}}
  }
}
const L_q=q=>LV().triads?triadQ(q):q;
let vCache=null,vKey='';
function viewSegs(){const k=(song.ver||0)+':'+song.segs.length+st.level;
  if(k!==vKey){vKey=k;const kc=keyFromChords(song.segs.map(g=>({start:g.s,end:g.e,root:g.r,q:g.q})));if(kc){key=kc;song.key=kc;}setSpell(key);const md=song.bpm?LV().beats*60/song.bpm*0.85:LV().live;
    vCache=simplifySegs(song.segs.filter(g=>g.e-g.s>0.12||g.src==='user').map(g=>({start:g.s,end:g.e,root:g.r,q:g.q,user:g.src==='user'})),md,LV().triads);}return vCache;}
// ---------- Cuadrícula de tiempos (cada casilla = un pulso, 4 por compás): los nombres nunca se cortan
let gCells=[],gAt=0,gKey='',cw=0,pan=0,drag=null,moved=false;
// Píxeles por segundo: un pulso ≈ 58 px. Sólo cambia si el tempo cambia de verdad (>19 %), para que la velocidad no varíe
let gP=97,ppsBpm=0;const baseW=()=>innerWidth<=600?52:58;
function pps(){const b=song.bpm||100;if(!ppsBpm||Math.abs(Math.log2(b/ppsBpm))>0.25)ppsBpm=b;return baseW()*ppsBpm/60;}
window.addEventListener('resize',()=>{gKey='';});
function renderGrid(){
  const P=pps(),V=viewSegs(),k=vKey+'|'+(song.beats||[]).length+'|'+st.sp+'|'+P.toFixed(1)+'|'+(V.length?V[V.length-1].end.toFixed(1):0);if(k===gKey)return;
  // Mientras escuchas, la cuadrícula crece sin parar: rehacerla entera 10 veces por segundo gastaba mucho. Ahora como mucho 2 veces por segundo (1 en ahorro),
  // salvo cambios tuyos (corregir, nivel, instrumento), que se ven al instante.
  const nowMs=performance.now();if(gKey&&gCells.length&&nowMs-gAt<(saver()?1000:500))return;gAt=nowMs;gKey=k;curCell=-1;gP=P;
  if(!V.length){gCells=[];$('#llane').innerHTML='<p class="sm gempty">Aquí irán apareciendo los acordes, compás a compás.</p>';return;}
  const end=V[V.length-1].end,spb=60/(song.bpm||100),B=(song.beats||[]).filter(b=>b<end),pts=[];let t=0,p=0;
  while(t<end-0.05){pts.push(t);while(p<B.length&&B[p]<=t+spb*0.5)p++;t=(p<B.length&&B[p]-t<=spb*1.5)?B[p]:t+spb;}
  const C=[];let si=0,prev=null;
  pts.forEach((s,j)=>{const e=pts[j+1]??end,mid=(s+e)/2;while(si<V.length-1&&V[si].end<=mid)si++;const g=V[si],id=g.root+':'+g.q;
    C.push({s,e,g,lab:id!==prev,name:nm(g.root,g.q)});prev=id;});
  C.forEach((c,j)=>{c.w=(c.e-c.s)*P;c.tight=c.lab&&((C[j+1]&&C[j+1].lab&&c.name.length>3)||c.w<c.name.length*11);});
  gCells=C;
  $('#llane').innerHTML=C.map((c,j)=>`<button class="cell${j%4===0?' bar':''}${c.lab?' lab':''}${c.g.q<0?' nc':''}${c.tight?' tight':''}${c.g.user?' user':''}${isPass(c.g)?' pass':''}" data-j="${j}" style="width:${c.w.toFixed(1)}px">${c.lab?`<b>${esc(c.name)}</b>`:''}</button>`).join('');
}
// ---------- Eventos
const seekBy=d=>{if(player&&vid!=='demo')player.seekTo(Math.max(0,vtime()+d),true);};
const togglePlay=()=>{if(!player||vid==='demo')return;vplaying()?player.pauseVideo():player.playVideo();};
$('#bplay').addEventListener('click',togglePlay);$('#bback').addEventListener('click',()=>seekBy(-5));$('#bfwd').addEventListener('click',()=>seekBy(5));
$('#blisten').addEventListener('click',()=>{if(listenKind)stopListen();else listen(vid==='demo'?'demo':canTab?'tab':'mic');});
document.addEventListener('keydown',e=>{if($('#lmode').hidden||!vid||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
  if(e.code==='Space'){e.preventDefault();togglePlay();}if(e.code==='ArrowLeft'){e.preventDefault();seekBy(-5);}if(e.code==='ArrowRight'){e.preventDefault();seekBy(5);}});
const setSync=(d,abs)=>{st.sync=Math.round(Math.max(-1.5,Math.min(1.5,abs?d:(st.sync||0)+d))*20)/20;savePref();const v=(st.sync>0?'+':'')+st.sync.toFixed(Math.abs(Math.round(st.sync*20))%2?2:1).replace('.',',');$('#bsyncv').textContent=v;$('#lsyncv').textContent=v+' s';lastIdx=null;};
$('#bsyncm').addEventListener('click',()=>setSync(-0.1));$('#bsyncp').addEventListener('click',()=>setSync(0.1));$('#lsyncm').addEventListener('click',()=>setSync(-0.1));$('#lsyncp').addEventListener('click',()=>setSync(0.1));
$('#lsearch').addEventListener('submit',e=>{e.preventDefault();search($('#lq').value);});
$('#lres').addEventListener('click',e=>{const b=e.target.closest('.ytr');if(b)loadVideo(b.dataset.id,b.dataset.t);});
let editing=false,edSeg=null;
// Con la canción en pausa puedes arrastrar o usar la rueda para mirar la cuadrícula
const gw=$('#llaneWrap');gw.addEventListener('wheel',e=>{if(vplaying())return;e.preventDefault();pan-=(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY);},{passive:false});
gw.addEventListener('pointerdown',e=>{drag={x:e.clientX,p:pan};moved=false;});
window.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x;if(Math.abs(dx)>6)moved=true;if(moved)pan=drag.p+dx;});
window.addEventListener('pointerup',()=>{drag=null;});
$('#llane').addEventListener('click',e=>{const b=e.target.closest('.cell');if(!b||moved)return;const c=gCells[+b.dataset.j];if(!c)return;
  if(editing){edSeg={s:c.g.start,e:c.g.end};$('#ledR').innerHTML=NOTES.map((n,i)=>`<option value="${i}">${esc(st.sp?SOLFEO[n]:n)}</option>`).join('');
    $('#ledQ').innerHTML=QUAL.map((Q,i)=>`<option value="${i}">${esc(Q.s||'mayor')} · ${esc(Q.name)}</option>`).join('')+'<option value="-1">Sin acorde (N.C.)</option>';
    $('#ledR').value=Math.max(0,c.g.root);$('#ledQ').value=c.g.q;$('#led').hidden=false;$('#ledT').textContent=`${nm(c.g.root,c.g.q)} de ${fmt(edSeg.s)} a ${fmt(edSeg.e)}`;$('#led').scrollIntoView({block:'nearest'});return;}
  if(player&&vid!=='demo')player.seekTo(c.s,true);});
$('#ledit').addEventListener('click',()=>{editing=!editing;$('#ledit').setAttribute('aria-pressed',editing);$('#ledit').textContent=editing?'Terminar de corregir':'Corregir acordes';$('#llaneWrap').classList.toggle('editing',editing);if(!editing)$('#led').hidden=true;});
$('#ledCancel').addEventListener('click',()=>{$('#led').hidden=true;});
$('#ledSave').addEventListener('click',()=>{if(!edSeg)return;const q=+$('#ledQ').value,r=+$('#ledR').value;
  song.segs=cut(song.segs,edSeg.s,edSeg.e).concat([{s:edSeg.s,e:edSeg.e,r,q,src:'user'}]).sort((a,b)=>a.s-b.s);song.ver=(song.ver||0)+1;song.dirty=true;lastSeg=null;save();$('#led').hidden=true;lastIdx=null;gKey='';});
$('#ltab').addEventListener('click',()=>listen('tab'));$('#lmic').addEventListener('click',()=>listen('mic'));$('#ldemo').addEventListener('click',()=>listen('demo'));$('#lstop').addEventListener('click',stopListen);
$('#ltabs').addEventListener('click',e=>{const b=e.target.closest('.tab');if(!b)return;st.inst=b.dataset.i;savePref();document.dispatchEvent(new Event('prefs'));});
$('#lnameSel').addEventListener('change',e=>{st.sp=e.target.value==='sp';savePref();document.dispatchEvent(new Event('prefs'));});
$('#lcapom').addEventListener('click',()=>{st.capo=Math.max(0,st.capo-1);document.dispatchEvent(new Event('prefs'));});
$('#lcapop').addEventListener('click',()=>{st.capo=Math.min(9,st.capo+1);document.dispatchEvent(new Event('prefs'));});
document.addEventListener('prefs',()=>{lastIdx=null;vKey='';gKey='';barEls=null;$('#lchroma').innerHTML=NOTES.map(n=>`<div class="cb"><i></i><span>${esc(st.sp?SOLFEO[n]:n)}</span></div>`).join('');});
if(window.IntersectionObserver)new IntersectionObserver(es=>{barsSeen=es[0].isIntersecting;}).observe($('#lchroma'));else barsSeen=true;
if(Cloud.on){$('#lshareBox').hidden=false;$('#lshare').checked=Cloud.share();$('#lshare').addEventListener('change',e=>{Cloud.setShare(e.target.checked);if(e.target.checked)save();});}
$('#lsaver').addEventListener('change',e=>{saverPref=e.target.value;ls.set('acv-saver',saverPref);saverUI();});saverUI();
$('#lkeyForm').addEventListener('submit',e=>{e.preventDefault();apiKey=$('#lkeyIn').value.trim();ls.set('acv-yt-key',apiKey);$('#lkeyMsg').textContent=apiKey?'Clave guardada en este navegador.':'Clave borrada.';});
if(!CFG.youtubeApiKey&&apiKey)$('#lkeyIn').value=apiKey;
document.querySelectorAll('.mswitch button').forEach(b=>b.addEventListener('click',()=>{const m=b.dataset.m;
  document.querySelectorAll('.mswitch button').forEach(x=>x.setAttribute('aria-selected',x===b));$('#lmode').hidden=m!=='yt';$('#fmode').hidden=m!=='file';
  $('#lsearch').hidden=m!=='yt';document.body.classList.toggle('hasbar',m==='yt'&&!$('#bar').hidden);
  if(m==='file')stopListen();else document.dispatchEvent(new Event('pause-file'));}));
window.addEventListener('beforeunload',save);setInterval(save,10000);
$('#lchroma').innerHTML=NOTES.map(n=>`<div class="cb"><i></i><span>${esc(st.sp?SOLFEO[n]:n)}</span></div>`).join('');
setSync(0);requestAnimationFrame(frame);
// ---------- Ajuste tocando al pulso: comparamos tus toques con los pulsos detectados y corregimos el retraso del equipo
let taps=[];
function tap(){const msg=$('#ltapMsg'),B=song.beats||[];
  if(!vplaying()||B.length<8){msg.textContent='Primero pon a sonar la canción con "Escuchar" activo unos 20 s.';return;}
  const t=vtime();if(taps.length&&t-taps[taps.length-1]>3)taps=[];taps.push(t);
  if(taps.length<8){msg.textContent=`${taps.length} de 8…`;return;}
  // pulso más cercano; si aún no se ha analizado ese momento, se prolonga la rejilla con el tempo
  const spb=60/(song.bpm||100),L=B[B.length-1];
  const near=x=>{if(x>L+spb/2)return L+Math.round((x-L)/spb)*spb;let b=B[0];for(const y of B)if(Math.abs(y-x)<Math.abs(b-x))b=y;return b;};
  const d=taps.slice(-8).map(x=>near(x)-x).sort((a,b)=>a-b);
  const med=(d[3]+d[4])/2,spread=d[6]-d[1];taps=[];
  if(spread>0.12||Math.abs(med)>1.5){msg.textContent='Los toques salieron irregulares; prueba otra vez.';return;}
  setSync(med,true);msg.textContent=`Listo: sincronía ${st.sync>0?'+':''}${st.sync.toFixed(2).replace('.',',')} s`;}
$('#ltap').addEventListener('click',tap);
document.addEventListener('keydown',e=>{if(e.code!=='KeyT'||$('#lmode').hidden||!vid||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;e.preventDefault();tap();});
window.__acv=()=>({t:dtime(),v:vtime(),gP,song,tap,save,loadVideo}); // para pruebas automáticas
// Puente para la letra (src/lyrics.js): reloj del video, acordes visibles y datos del video
window.ACV={dtime,vtime,playing:vplaying,segs:()=>viewSegs(),segsKey:()=>vKey,vid:()=>vid,title:()=>{if(song.title||vtitle)return song.title||vtitle;try{return player&&player.getVideoData?player.getVideoData().title||'':'';}catch(e){return '';}},
  author:()=>{try{return player&&player.getVideoData?player.getVideoData().author||'':'';}catch(e){return '';}},
  dur:()=>{try{return player&&player.getDuration?player.getDuration()||0:0;}catch(e){return 0;}},
  seek:t=>{if(player&&vid&&vid!=='demo')player.seekTo(Math.max(0,t),true);},beats:()=>song.beats||[]};
}
