const MIX_RATE=44100;
const MIX_BLOCK=9*MIX_RATE;
const MIX_CONTEXT=Math.round(0.6*MIX_RATE);
const MIX_TRACKS=['vocals','drums','bass','other'];

function isYouTubeMedia(url){
  const host=url.hostname.toLowerCase().replace(/\.$/,'');
  return ['youtube.com','youtube-nocookie.com','youtu.be','googlevideo.com'].some(x=>host===x||host.endsWith('.'+x));
}

function attachPracticeMix(panel,api){
  const toggle=panel.querySelector('[data-mix-toggle]');
  const options=panel.querySelector('[data-mix-options]');
  const status=panel.querySelector('[data-mix-status]');
  const controls=new Map(Array.from(panel.querySelectorAll('[data-mix-track]'),e=>[e.dataset.mixTrack,e]));
  const time=()=>api.media()?.currentTime||0;

  let selectedSource=null,ctx=null,worker=null,pcm=null,active=false,resumeWhenReady=false,epoch=0,timer=0;
  let inFlight=null,deadline=0;
  const available=new Map(),planned=new Map(),gains=new Map();
  const announce=text=>{if(status.textContent!==text)status.textContent=text;};
  const partAt=t=>Math.max(0,Math.min(Math.floor(t*MIX_RATE/MIX_BLOCK),Math.ceil((pcm?.length||1)/MIX_BLOCK)-1));

  function stopOutput(){
    for(const chunk of planned.values())for(const node of chunk.nodes){
      try{node.stop();}catch{}
      node.disconnect();
    }
    planned.clear();
  }

  function updateControls(){
    toggle.setAttribute('aria-pressed',active);
    toggle.textContent=active?'Volver al audio original':'Mezcla de ensayo';
    toggle.disabled=!selectedSource;
    options.hidden=!active;
  }

  function updateGains(){
    for(const [name,gain] of gains){
      gain.gain.setTargetAtTime(controls.get(name).checked?1:0,ctx.currentTime,0.012);
    }
  }

  function stop({resume=false,message=''}={}){
    const wasActive=active,shouldResume=resume&&resumeWhenReady;
    epoch++;active=false;resumeWhenReady=false;inFlight=null;pcm=null;
    clearInterval(timer);clearTimeout(deadline);timer=deadline=0;
    worker?.terminate();worker=null;
    stopOutput();available.clear();
    for(const gain of gains.values())gain.disconnect();
    gains.clear();
    if(wasActive)api.setMix(false);
    updateControls();announce(message);
    if(shouldResume)api.play();
  }

  function fail(error){
    console.warn('Mezcla de ensayo:',error);
    stop({resume:true,message:'No se pudo separar esta fuente en el dispositivo. Audio original disponible.'});
  }

  function request(id){
    if(!active||!pcm||!worker||inFlight!=null||available.has(id)||id*MIX_BLOCK>=pcm.length)return;
    const start=id*MIX_BLOCK,end=Math.min(start+MIX_BLOCK,pcm.length);
    const from=Math.max(0,start-MIX_CONTEXT),to=Math.min(pcm.length,end+MIX_CONTEXT);
    const channels=Array.from({length:Math.min(pcm.numberOfChannels,2)},(_,c)=>pcm.getChannelData(c).slice(from,to));
    if(channels.length===1)channels.push(channels[0].slice());
    inFlight=id;
    deadline=setTimeout(()=>fail(new Error('Se agotó el tiempo de separación.')),90000);
    worker.postMessage({id,channels,first:start-from,length:end-start},channels.map(ch=>ch.buffer));
  }

  function install({id,stems}){
    const tracks={};
    for(const name of MIX_TRACKS){
      const channels=stems[name];
      const audio=ctx.createBuffer(channels.length,channels[0].length,MIX_RATE);
      channels.forEach((ch,c)=>audio.copyToChannel(ch,c));
      tracks[name]=audio;
    }
    const center=partAt(time());
    if(Math.abs(id-center)<=2)available.set(id,tracks);
    for(const k of available.keys())if(Math.abs(k-center)>2)available.delete(k);
    tick();
  }

  function schedule(id,start,offset){
    const tracks=available.get(id);
    if(!tracks||planned.has(id))return;
    const nodes=[];
    for(const name of MIX_TRACKS){
      const buffer=tracks[name],remain=buffer.duration-offset;
      if(remain<0.007)continue;
      const source=ctx.createBufferSource();source.buffer=buffer;
      const fade=ctx.createGain(),edge=Math.min(0.008,remain*0.4);
      fade.gain.setValueAtTime(0,start);
      fade.gain.linearRampToValueAtTime(1,start+edge);
      fade.gain.setValueAtTime(1,start+remain-edge);
      fade.gain.linearRampToValueAtTime(0,start+remain);
      source.connect(fade).connect(gains.get(name));source.start(start,offset);
      source.onended=()=>fade.disconnect();
      nodes.push(source);
    }
    if(!nodes.length)return;
    planned.set(id,{nodes,start,offset});
    nodes[0].addEventListener('ended',()=>{if(planned.get(id)?.nodes===nodes)planned.delete(id);});
  }

  function tick(){
    if(!active||!pcm)return;
    const media=api.media(),t=media.currentTime,id=partAt(t),seconds=MIX_BLOCK/MIX_RATE;
    if(!available.has(id)){
      request(id);announce('Preparando pistas desde '+fmt(id*seconds)+'…');
      if(!media.paused){resumeWhenReady=true;media.pause();}
      return;
    }
    announce('Mezcla activa · elige las pistas que quieres escuchar.');
    request(id+1);
    if(resumeWhenReady){
      resumeWhenReady=false;
      if(!media.ended)api.play();
    }
    if(media.paused||media.seeking||media.readyState<2)return;
    const at=ctx.currentTime,elapsed=t-id*seconds,current=planned.get(id);
    if(current&&at>current.start+0.06&&Math.abs(current.offset+at-current.start-elapsed)>0.095)stopOutput();
    if(!planned.has(id))schedule(id,at+0.02,elapsed+0.02);
    const remaining=seconds-elapsed;
    if(remaining<0.28&&remaining>0)schedule(id+1,at+remaining,0);
  }

  async function start(){
    if(!selectedSource||active)return;
    const media=api.media(),revision=++epoch,blob=selectedSource;
    resumeWhenReady=!media.paused;
    media.pause();
    try{
      ctx=api.context();const resume=ctx.resume();resume.catch(()=>{});
      active=true;api.setMix(true);updateControls();announce('Cargando el separador de pistas…');
      for(const name of MIX_TRACKS){
        const gain=ctx.createGain();gain.gain.value=controls.get(name).checked?1:0;
        gain.connect(ctx.destination);gains.set(name,gain);
      }
      worker=new Worker('src/mix-worker.mjs',{type:'module'});
      worker.onerror=e=>{if(revision===epoch)fail(e.message);};
      worker.onmessage=({data})=>{
        if(revision!==epoch||data.id!==inFlight)return;
        clearTimeout(deadline);inFlight=null;
        if(data.error)fail(data.error);else install(data);
      };
      await resume;
      const offline=new (window.OfflineAudioContext||window.webkitOfflineAudioContext)(2,1,MIX_RATE);
      const decoded=await offline.decodeAudioData(await blob.arrayBuffer());
      if(revision!==epoch)return;
      pcm=decoded;tick();timer=setInterval(tick,35);
    }catch(e){if(revision===epoch)fail(e.message);}
  }

  toggle.onclick=()=>{if(active)stop({resume:true});else start();};
  controls.forEach(element=>element.onchange=updateGains);
  panel.querySelector('[data-mix-voice-drums]').onclick=()=>{
    for(const [name,element] of controls)element.checked=name==='vocals'||name==='drums';
    updateGains();
  };
  updateControls();

  return {
    source(blob){stop();selectedSource=blob;updateControls();},
    active:()=>active,
    waiting:()=>resumeWhenReady,
    stop,
    play(){
      if(!active)return true;
      if(pcm&&available.has(partAt(time())))return true;
      resumeWhenReady=true;tick();return false;
    },
    pause(){resumeWhenReady=false;stopOutput();},
    mediaPaused:stopOutput,
    seek(){stopOutput();tick();},
    tick
  };
}
