// Modo YouTube / en vivo: buscar un video, reproducirlo con el reproductor oficial
// y "escuchar" el audio (pestaña o micrófono) para sacar los acordes en tiempo real.
// Nunca se descarga ni se guarda el audio: sólo se guardan los acordes detectados.
{
const CFG=window.APP_CONFIG||{};
const ls={get:k=>{try{return localStorage.getItem(k);}catch(e){return null;}},set:(k,v)=>{try{localStorage.setItem(k,v);}catch(e){}}};
let apiKey=CFG.youtubeApiKey||ls.get('acv-yt-key')||'';
let player=null,vid=null,vtitle='',pendingVid=null,ytReady=false;
let actx=null,analyser=null,stream=null,timer=null,freq=null,pcMap=null,bassMap=null,listenKind=null,demoSrc=null,demoT0=0;
let ema=new Float64Array(12),bema=new Float64Array(12),tot=new Float64Array(12),key=null,cand=-1,candN=0,live=-1,lastSeg=null;
let song={segs:[],key:null,title:''};
const PPS=40,LAG=0.35;

// ---------- Plantillas de acordes (las mismas ideas que el análisis de archivos)
const TPL=[];for(let r=0;r<12;r++)QUAL.forEach((Q,q)=>{if(Q.noDetect)return;const v=new Array(12).fill(0);Q.iv.forEach((iv,j)=>v[(r+iv)%12]=j===3?0.75:1);TPL.push({r,q,v,w:Q.w});});

// ---------- YouTube: reproductor oficial (IFrame API)
window.onYouTubeIframeAPIReady=()=>{ytReady=true;if(pendingVid){const p=pendingVid;pendingVid=null;loadVideo(p.id,p.title);}};
function loadYT(){if(document.getElementById('ytapi'))return;const s=document.createElement('script');s.id='ytapi';s.src='https://www.youtube.com/iframe_api';document.head.appendChild(s);}
const parseId=s=>{const m=String(s).match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/)||String(s).trim().match(/^([\w-]{11})$/);return m?m[1]:null;};
function loadVideo(id,title){
  document.dispatchEvent(new Event('pause-file'));
  vid=id;vtitle=title||'';$('#lres').innerHTML='';$('#lplayerWrap').hidden=false;$('#lstage').hidden=false;
  const saved=ls.get('acv-song-'+id);song=saved?JSON.parse(saved):{segs:[],key:null,title:vtitle};if(title)song.title=title;
  tot=new Float64Array(12);if(song.tot)song.tot.forEach((v,i)=>tot[i]=v);key=song.key||null;lastSeg=null;
  $('#ltitle').textContent=song.title||'Video de YouTube';
  $('#lsaved').textContent=song.segs.length?`Ya escuchaste este video antes: tienes ${song.segs.length} acordes guardados y verás el siguiente acorde por adelantado.`:'Primera vez con este video: pulsa "Escuchar" y dale a reproducir para que la app saque los acordes.';
  if(!ytReady){pendingVid={id,title};loadYT();return;}
  if(player)player.loadVideoById(id);
  else player=new YT.Player('lplayer',{videoId:id,playerVars:{playsinline:1,rel:0,modestbranding:1},events:{onReady:()=>{}}});
  renderLane(true);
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
      $('#lstage').hidden=false;$('#lplayerWrap').hidden=true;$('#ltitle').textContent='Demo: canción sintetizada (escuchada en vivo)';$('#lsaved').textContent='';demoSrc.onended=()=>stopListen();}
    else{stream=kind==='tab'
        ?await navigator.mediaDevices.getDisplayMedia({video:true,audio:opts,preferCurrentTab:true,selfBrowserSurface:'include',systemAudio:'include'})
        :await navigator.mediaDevices.getUserMedia({audio:opts});
      if(!stream.getAudioTracks().length){stream.getTracks().forEach(t=>t.stop());stream=null;throw new Error('No llegó sonido. Al compartir, elige "Esta pestaña" y activa "Compartir también el audio de la pestaña".');}
      stream.getTracks().forEach(t=>t.addEventListener('ended',stopListen));srcNode=actx.createMediaStreamSource(stream);}
    analyser=actx.createAnalyser();analyser.fftSize=16384;analyser.smoothingTimeConstant=0;srcNode.connect(analyser);
    freq=new Float32Array(analyser.frequencyBinCount);pcMap=new Int8Array(freq.length).fill(-1);bassMap=new Int8Array(freq.length).fill(-1);
    for(let k=1;k<freq.length;k++){const f=k*actx.sampleRate/analyser.fftSize,m=Math.round(12*Math.log2(f/440)+69),pc=((m%12)+12)%12;
      if(f>=60&&f<=2100)pcMap[k]=pc;if(f>=40&&f<=250)bassMap[k]=pc;}
    ema.fill(0);bema.fill(0);cand=-1;candN=0;live=-1;listenKind=kind;timer=setInterval(step,100);setListenUI();
  }catch(e){stopListen();$('#lmsg').textContent=e.name==='NotAllowedError'?'Permiso denegado. Vuelve a intentarlo y acepta compartir el audio.':(e.message||String(e));}
}
function stopListen(){clearInterval(timer);timer=null;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;
  if(demoSrc){try{demoSrc.stop();}catch(e){}demoSrc=null;}if(actx){actx.close().catch(()=>{});actx=null;}listenKind=null;live=-1;setListenUI();save();}
function setListenUI(){const on=!!listenKind;$('#lstop').hidden=!on;document.querySelectorAll('.lsrc').forEach(b=>b.hidden=on);
  $('#lmsg').textContent=on?({tab:'Escuchando el audio de esta pestaña…',mic:'Escuchando por el micrófono… (sube el volumen de los parlantes)',demo:'Escuchando la demo en vivo…'})[listenKind]:'';}
function vtime(){if(listenKind==='demo')return actx?actx.currentTime-demoT0:0;try{return player&&player.getCurrentTime?player.getCurrentTime():0;}catch(e){return 0;}}
function vplaying(){if(listenKind==='demo')return true;try{return player&&player.getPlayerState&&player.getPlayerState()===1;}catch(e){return false;}}

function step(){
  if(!analyser)return;analyser.getFloatFrequencyData(freq);
  const c=new Float64Array(12),b=new Float64Array(12);let peak=-200;
  for(let k=2;k<freq.length-1;k++){const d=freq[k];if(d>peak)peak=d;if(d>freq[k-1]&&d>=freq[k+1]){const p=10**(d/10);if(pcMap[k]>=0)c[pcMap[k]]+=p;if(bassMap[k]>=0)b[bassMap[k]]+=p;}}
  for(let i=0;i<12;i++){c[i]=Math.sqrt(c[i]);b[i]=Math.sqrt(b[i]);}
  const silent=peak<-75,cm=Math.max(...c)||1,bm=Math.max(...b)||1;
  for(let i=0;i<12;i++){ema[i]=0.7*ema[i]+0.3*(silent?0:c[i]/cm);bema[i]=0.7*bema[i]+0.3*(silent?0:b[i]/bm);if(!silent)tot[i]+=c[i]/cm;}
  if(tot.reduce((a,v)=>a+v,0)>30)key=detectKey(Array.from(tot));
  let best=-1,bs=-Infinity;const em=Math.max(...ema);
  if(em>0.15)TPL.forEach((t,s)=>{const v=corr(ema,t.v)*t.w+0.12*bema[t.r]/(Math.max(...bema)||1)+(key&&isDiatonic(key,t.r,t.q)?0.06:0);if(v>bs){bs=v;best=s;}});
  if(best===cand)candN++;else{cand=best;candN=1;}
  if(candN>=3&&best!==live)live=best;
  // dibujar las barras de notas
  document.querySelectorAll('#lchroma .cb').forEach((e,j)=>{e.firstChild.style.height=(ema[j]/(em||1)*100)+'%';const T=TPL[live];e.classList.toggle('in',!!T&&QUAL[T.q].iv.some(iv=>(T.r+iv)%12===j));});
  if(vplaying())record(Math.max(0,vtime()-LAG));
}
function record(t){
  const T=live>=0?TPL[live]:null,r=T?T.r:-1,q=T?T.q:-1,S=song.segs;
  if(lastSeg&&lastSeg.r===r&&lastSeg.q===q&&t>=lastSeg.e-0.05&&t-lastSeg.e<0.6)lastSeg.e=t;
  else{lastSeg={s:t,e:t+0.1,r,q};S.push(lastSeg);}
  for(let i=S.length-1;i>=0;i--){const g=S[i];if(g!==lastSeg&&g.s<lastSeg.e&&g.e>lastSeg.s){if(g.s>=lastSeg.s)S.splice(i,1);else g.e=lastSeg.s;}}
  S.sort((a,b)=>a.s-b.s);song.key=key;
}
function save(){if(!vid||vid==='demo')return;song.segs=song.segs.filter(g=>g.e-g.s>0.25);song.tot=Array.from(tot);ls.set('acv-song-'+vid,JSON.stringify(song));}

// ---------- Pantalla
let lastIdx=null,laneAt=0;
function frame(){
  if(!$('#lmode').hidden&&(vid||listenKind)){
    const t=vtime(),S=song.segs,i=S.findIndex(g=>t>=g.s&&t<g.e);
    let cur=listenKind&&live>=0?{root:TPL[live].r,q:TPL[live].q}:listenKind?{root:0,q:-1}:(i>=0?{root:S[i].r,q:S[i].q}:null);
    const n=S.find(g=>g.s>t+0.3&&g.q>=0&&(!cur||g.r!==cur.root||g.q!==cur.q));
    const id=JSON.stringify([cur,n&&[n.r,n.q],st.inst,st.sp,st.capo]);
    if(id!==lastIdx){lastIdx=id;
      $('#lcur').textContent=cur?nm(cur.root,cur.q):'…';
      $('#linfo').textContent=cur&&cur.q>=0&&key?roman(key,cur.root,cur.q)+(isDiatonic(key,cur.root,cur.q)?'':' · fuera de la tonalidad'):(listenKind?'escuchando…':'pulsa "Escuchar" para detectar acordes');
      $('#ldg').innerHTML=cur?diagram(cur,false):'';$('#lnxt').textContent=n?nm(n.r,n.q):'—';$('#ldgN').innerHTML=n?diagram({root:n.r,q:n.q},true):'';
      $('#lkey').textContent=key?`${nm(key.tonic,0)} ${key.mode}`:'—';$('#ldgNote').textContent=NOTE_TXT[st.inst];
      document.querySelectorAll('#ltabs .tab').forEach(b=>b.setAttribute('aria-selected',b.dataset.i===st.inst));$('#lcapov').textContent=st.capo;$('#lnameSel').value=st.sp?'sp':'en';}
    $('#lnxtIn').textContent=n?`en ${Math.max(0,n.s-t).toFixed(1)} s`:'';
    if(performance.now()-laneAt>800){renderLane(false);laneAt=performance.now();}
    const ph=$('#lph');if(ph)ph.style.left=t*PPS+'px';const w=$('#llaneWrap');if(vplaying())w.scrollLeft=t*PPS-w.clientWidth*0.3;
  }
  requestAnimationFrame(frame);
}
function renderLane(){const S=song.segs.filter(g=>g.e-g.s>0.25),end=Math.max(10,...S.map(g=>g.e));$('#llane').style.width=Math.ceil(end*PPS+200)+'px';
  $('#llane').innerHTML=S.map(g=>`<button class="seg${g.q<0?' ncs':''}" data-s="${g.s}" style="left:${g.s*PPS}px;width:${Math.max(2,(g.e-g.s)*PPS-3)}px"><b>${esc(nm(g.r,g.q))}</b></button>`).join('')+'<div id="lph" class="ph"></div>';}

// ---------- Eventos
$('#lsearch').addEventListener('submit',e=>{e.preventDefault();search($('#lq').value);});
$('#lres').addEventListener('click',e=>{const b=e.target.closest('.ytr');if(b)loadVideo(b.dataset.id,b.dataset.t);});
$('#llane').addEventListener('click',e=>{const b=e.target.closest('.seg');if(b&&player&&listenKind!=='demo')player.seekTo(+b.dataset.s,true);});
$('#ltab').addEventListener('click',()=>listen('tab'));$('#lmic').addEventListener('click',()=>listen('mic'));$('#ldemo').addEventListener('click',()=>listen('demo'));$('#lstop').addEventListener('click',stopListen);
$('#ltabs').addEventListener('click',e=>{const b=e.target.closest('.tab');if(!b)return;st.inst=b.dataset.i;savePref();document.dispatchEvent(new Event('prefs'));});
$('#lnameSel').addEventListener('change',e=>{st.sp=e.target.value==='sp';savePref();document.dispatchEvent(new Event('prefs'));});
$('#lcapom').addEventListener('click',()=>{st.capo=Math.max(0,st.capo-1);document.dispatchEvent(new Event('prefs'));});
$('#lcapop').addEventListener('click',()=>{st.capo=Math.min(9,st.capo+1);document.dispatchEvent(new Event('prefs'));});
$('#ldg').addEventListener('click',()=>{});
document.addEventListener('prefs',()=>{lastIdx=null;renderLane();$('#lchroma').innerHTML=NOTES.map(n=>`<div class="cb"><i></i><span>${esc(st.sp?SOLFEO[n]:n)}</span></div>`).join('');});
$('#lkeyForm').addEventListener('submit',e=>{e.preventDefault();apiKey=$('#lkeyIn').value.trim();ls.set('acv-yt-key',apiKey);$('#lkeyMsg').textContent=apiKey?'Clave guardada en este navegador.':'Clave borrada.';});
if(!CFG.youtubeApiKey&&apiKey)$('#lkeyIn').value=apiKey;
if(!(navigator.mediaDevices&&navigator.mediaDevices.getDisplayMedia)||/Android|iPhone|iPad/i.test(navigator.userAgent))$('#ltab').hidden=true;
document.querySelectorAll('.mswitch button').forEach(b=>b.addEventListener('click',()=>{const m=b.dataset.m;
  document.querySelectorAll('.mswitch button').forEach(x=>x.setAttribute('aria-selected',x===b));$('#lmode').hidden=m!=='yt';$('#fmode').hidden=m!=='file';
  if(m==='file')stopListen();else document.dispatchEvent(new Event('pause-file'));}));
window.addEventListener('beforeunload',save);setInterval(save,10000);
$('#lchroma').innerHTML=NOTES.map(n=>`<div class="cb"><i></i><span>${esc(st.sp?SOLFEO[n]:n)}</span></div>`).join('');
requestAnimationFrame(frame);
}
