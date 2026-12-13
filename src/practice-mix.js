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
  const saveButton=panel.querySelector('[data-mix-save]'),forget=panel.querySelector('[data-mix-forget]');
  const storageStatus=panel.querySelector('[data-mix-storage-status]');
  const recognition=panel.querySelector('[data-mix-instruments]');
  const exportButton=panel.querySelector('[data-mix-export]'),exportTrack=panel.querySelector('[data-mix-export-track]');
  const controls=new Map(Array.from(panel.querySelectorAll('[data-mix-track]'),e=>[e.dataset.mixTrack,e]));
  const time=()=>api.media()?.currentTime||0;

  let selectedSource=null,ctx=null,worker=null,pcm=null,active=false,resumeWhenReady=false,epoch=0,timer=0;
  let inFlight=null,deadline=0,cache=null,workerRevision=0;
  let saving=false,startingSave=false,exporting=false,clearing=false,storageError='',archiveNote='';
  let classifier=null,tagJob=null,nextTag=0;
  const onDisk=new Set(),heardByPart=new Map();
  const available=new Map(),planned=new Map(),gains=new Map();
  const announce=text=>{if(status.textContent!==text)status.textContent=text;};
  const countParts=()=>pcm?Math.ceil(pcm.length/MIX_BLOCK):0;
  const frameCount=index=>Math.max(0,Math.min(MIX_BLOCK,(pcm?.length||0)-index*MIX_BLOCK));
  const partAt=t=>Math.max(0,Math.min(Math.floor(t*MIX_RATE/MIX_BLOCK),countParts()-1));
  const complete=()=>countParts()>0&&onDisk.size===countParts();
  const loadedText=text=>{if(storageStatus.textContent!==text)storageStatus.textContent=text;};

  function reportStorage(){
    const total=countParts(),n=onDisk.size;
    const size=pcm?Math.ceil(pcm.length*MIX_TRACKS.length*4/1024/1024):0;
    let text=storageError;
    if(!text&&saving)text='Guardando: '+n+' de '+total+' tramos de la grabación.';
    else if(!text&&complete())text='Las cuatro pistas completas están guardadas en este navegador.';
    else if(!text&&n)text='Pistas guardadas parcialmente: '+n+' de '+total+' tramos.';
    else if(!text&&cache)text='Guardar las cuatro pistas utilizará unos '+size+' MiB.';
    if(archiveNote)text+=(text?' ':'')+archiveNote;
    loadedText(text);
    saveButton.disabled=!active||!cache||startingSave||clearing||complete();
    saveButton.textContent=saving?'Pausar guardado':n&&!complete()?'Continuar guardado':'Guardar las cuatro pistas';
    forget.disabled=!cache||!n||saving||startingSave||clearing||exporting||!!inFlight;
    exportButton.disabled=!complete()||exporting||clearing;
    exportTrack.disabled=exportButton.disabled;
    const labels=heardByPart.get(partAt(time()))||[];
    const found=labels.length?'Instrumentos probables en este tramo: '+labels.join(' · '):'';
    if(recognition.textContent!==found)recognition.textContent=found;
  }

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
    reportStorage();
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
    workerRevision++;worker?.terminate();worker=null;
    classifier?.terminate();classifier=null;
    if(tagJob){tagJob.finish([]);tagJob=null;}
    cache?.close();cache=null;
    onDisk.clear();heardByPart.clear();
    saving=startingSave=exporting=clearing=false;storageError=archiveNote='';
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

  function identify(id){
    // Analiza el tramo de la grabación original, no una pista seleccionada.
    // Las etiquetas se guardan como información, separadas de las cuatro pistas.
    if(!pcm||tagJob)return Promise.resolve([]);
    const frames=frameCount(id);
    if(frames<MIX_RATE/2)return Promise.resolve([]);
    try{
      if(!classifier){
        classifier=new Worker('src/instrument-worker.js');
        classifier.onerror=()=>tagJob?.finish([]);
        classifier.onmessage=({data})=>{
          if(tagJob&&data.id===tagJob.id)tagJob.finish(data.heard?.map(c=>c.label)||[]);
        };
      }
      const start=id*MIX_BLOCK;
      const src=pcm.getChannelData(0),other=pcm.numberOfChannels>1?pcm.getChannelData(1):src;
      const samples=new Float32Array(frames);
      for(let i=0;i<frames;i++)samples[i]=(src[start+i]+other[start+i])*0.5;
      return new Promise(resolve=>{
        const token=++nextTag;
        const finish=labels=>{
          clearTimeout(timeout);if(tagJob?.id===token)tagJob=null;resolve(labels);
        };
        const timeout=setTimeout(()=>finish([]),5500);
        tagJob={id:token,finish};
        try{classifier.postMessage({id:token,samples,sampleRate:MIX_RATE},[samples.buffer]);}
        catch{finish([]);}
      });
    }catch{return Promise.resolve([]);}
  }

  async function persist(job,channels){
    const store=cache;
    if(!saving||!store||onDisk.has(job.id))return;
    const labels=await (job.tags||identify(job.id));
    if(job.revision!==epoch||!saving||store!==cache)return;
    try{
      const tracks=Object.fromEntries(MIX_TRACKS.map(name=>[name,packStem(channels[name])]));
      await store.save(job.id,tracks,labels);
      if(job.revision===epoch&&store===cache){onDisk.add(job.id);heardByPart.set(job.id,labels);}
    }catch(error){
      if(job.revision!==epoch)return;
      console.warn('Biblioteca de pistas:',error);
      saving=false;storageError='El navegador no pudo guardar más pistas. Los tramos guardados se conservan.';
    }
  }

  function install(id,stems){
    const center=partAt(time());
    if(Math.abs(id-center)<=2){
      const tracks={};
      for(const name of MIX_TRACKS){
        const channels=stems[name],audio=ctx.createBuffer(channels.length,channels[0].length,MIX_RATE);
        channels.forEach((ch,c)=>audio.copyToChannel(ch,c));
        tracks[name]=audio;
      }
      available.set(id,tracks);
    }
    for(const k of available.keys())if(Math.abs(k-center)>2)available.delete(k);
  }

  function finish(job){
    if(inFlight!==job)return;
    clearTimeout(deadline);inFlight=null;
    if(saving&&complete())saving=false;
    reportStorage();tick();
  }

  function startWorker(){
    if(worker)return;
    worker=new Worker('src/mix-worker.mjs',{type:'module'});
    const generation=++workerRevision;
    worker.onerror=e=>{if(workerRevision===generation&&active)fail(e.message);};
    worker.onmessage=async ({data})=>{
      const job=inFlight;
      if(!job||workerRevision!==generation||data.id!==job.id||job.revision!==epoch)return;
      if(data.error){fail(data.error);return;}
      clearTimeout(deadline);
      try{
        install(data.id,data.stems);
        await persist(job,data.stems);
        finish(job);
      }catch(e){if(job.revision===epoch)fail(e.message);}
    };
  }

  async function request(id){
    if(!active||!pcm||inFlight||clearing||id<0||id>=countParts())return;
    const nearby=available.get(id);
    if(nearby&&(!saving||onDisk.has(id)))return;
    const job={id,revision:epoch};
    inFlight=job;
    try{
      if(nearby){
        const channels=Object.fromEntries(MIX_TRACKS.map(k=>[k,[nearby[k].getChannelData(0),nearby[k].getChannelData(1)]]));
        await persist(job,channels);
        finish(job);return;
      }
      if(cache&&onDisk.has(id)){
        try{
          const fromDisk=await cache.read(id);
          if(inFlight!==job)return;
          const restored=Object.fromEntries(MIX_TRACKS.map(k=>[k,unpackStem(fromDisk?.[k],frameCount(id))]));
          install(id,restored);finish(job);return;
        }catch{
          if(inFlight!==job)return;
          onDisk.delete(id);heardByPart.delete(id);
        }
      }
      if(inFlight!==job)return;
      const start=id*MIX_BLOCK,end=start+frameCount(id);
      const from=Math.max(0,start-MIX_CONTEXT),to=Math.min(pcm.length,end+MIX_CONTEXT);
      const channels=Array.from({length:Math.min(pcm.numberOfChannels,2)},(_,c)=>pcm.getChannelData(c).slice(from,to));
      if(channels.length===1)channels.push(channels[0].slice());
      if(saving)job.tags=identify(id);
      startWorker();
      deadline=setTimeout(()=>fail(new Error('Se agotó el tiempo de separación.')),90000);
      worker.postMessage({id,channels,first:start-from,length:end-start},channels.map(ch=>ch.buffer));
    }catch(e){if(inFlight===job)fail(e.message);}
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
    reportStorage();
    if(!available.has(id)){
      request(id);announce('Preparando pistas desde '+fmt(id*seconds)+'…');
      if(!media.paused){resumeWhenReady=true;media.pause();}
      return;
    }
    announce('Mezcla activa · elige las pistas que quieres escuchar.');
    if(saving&&!inFlight){
      const missing=Array.from({length:countParts()},(_,i)=>i).find(i=>!onDisk.has(i));
      if(!onDisk.has(id))request(id);
      else if(!media.paused&&!available.has(id+1)&&id+1<countParts())request(id+1);
      else if(missing!=null)request(missing);
    }else if(!saving)request(id+1);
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
      await resume;
      const offline=new (window.OfflineAudioContext||window.webkitOfflineAudioContext)(2,1,MIX_RATE);
      const bytes=await blob.arrayBuffer();
      const digest=await recordingDigest(bytes);
      const decoded=await offline.decodeAudioData(bytes);
      if(revision!==epoch)return;
      try{
        const next=await openStemCache(digest);
        if(revision!==epoch){next.close();return;}
        cache=next;
        const stored=await cache.inventory();
        if(revision!==epoch)return;
        stored.indexes.filter(i=>Number.isInteger(i)&&i>=0&&i<Math.ceil(decoded.length/MIX_BLOCK)).forEach(i=>onDisk.add(i));
        for(const {index,labels} of stored.labels)if(onDisk.has(index)&&Array.isArray(labels))heardByPart.set(index,labels);
      }catch{
        if(revision!==epoch)return;
        cache?.close();cache=null;
        storageError='El navegador permite escuchar la mezcla, pero no guardar las pistas en esta sesión.';
      }
      pcm=decoded;tick();timer=setInterval(tick,35);
    }catch(e){if(revision===epoch)fail(e.message);}
  }

  saveButton.onclick=async ()=>{
    if(!cache||complete())return;
    if(saving){saving=false;storageError='Guardado en pausa. Puedes continuarlo desde aquí.';reportStorage();return;}
    const revision=epoch;
    saving=startingSave=true;storageError=archiveNote='';reportStorage();tick();
    try{
      const saved=await api.rememberSource();
      if(revision===epoch&&!saved)archiveNote='Para volver a abrir la mezcla, selecciona esta misma grabación.';
    }catch{
      if(revision===epoch)archiveNote='Para volver a abrir la mezcla, selecciona esta misma grabación.';
    }finally{
      if(revision===epoch){startingSave=false;reportStorage();}
    }
  };

  forget.onclick=async ()=>{
    if(!cache||clearing||saving||!onDisk.size||inFlight)return;
    if(!window.confirm('¿Borrar las pistas guardadas de esta grabación en este navegador?'))return;
    const revision=epoch;
    clearing=true;reportStorage();
    try{
      await cache.clear();
      if(revision===epoch){onDisk.clear();heardByPart.clear();storageError='Pistas locales borradas.';}
    }catch{
      if(revision===epoch)storageError='No se pudieron borrar las pistas locales.';
    }finally{
      if(revision===epoch){clearing=false;reportStorage();tick();}
    }
  };

  exportButton.onclick=async ()=>{
    if(!complete()||exporting||!cache)return;
    const revision=epoch,track=exportTrack.value,frames=pcm.length,total=countParts();
    if(!MIX_TRACKS.includes(track))return;
    exporting=true;storageError='Preparando WAV…';reportStorage();
    try{
      const parts=[stereoWavHeader(frames,MIX_RATE)];
      for(let index=0;index<total;index++){
        const packed=await cache.read(index);
        if(revision!==epoch)return;
        const bytes=packed?.[track];
        if(bytes?.byteLength!==frameCount(index)*4)throw new Error('Falta un tramo en la biblioteca.');
        parts.push(bytes);
      }
      const label={vocals:'voz',drums:'percusion',bass:'bajo',other:'otros'}[track];
      downloadData(songFileName(api.title())+'-'+label+'.wav',new Blob(parts,{type:'audio/wav'}),'audio/wav');
      storageError='';
    }catch{
      if(revision===epoch)storageError='No se pudo completar el WAV de esta pista.';
    }finally{
      if(revision===epoch){exporting=false;reportStorage();}
    }
  };

  toggle.onclick=()=>{if(active)stop({resume:true});else start();};
  controls.forEach(element=>element.onchange=updateGains);
  panel.querySelector('[data-mix-voice-drums]').onclick=()=>{
    for(const [name,element] of controls)element.checked=name==='vocals'||name==='drums';
    updateGains();
  };
  updateControls();

  return {
    source(blob){stop();selectedSource=blob;updateControls();},
    activate:start,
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
