function liveInstrumentDetector(button,status,onLabels){
  let worker=null,enabled=false,ready=false,busy=false,serial=0,timeout=0,chunks=[],length=0;
  const settings=new Map();
  let lastLabel='',sampleTime=null;
  function announce(text){
    if(lastLabel===text)return;
    lastLabel=text;status.textContent=text;
  }
  function reset(){
    serial++;busy=false;chunks=[];length=0;sampleTime=null;settings.clear();
    if(enabled&&ready)announce('Escuchando instrumentos y voces…');
  }
  function stop(message=''){
    worker?.terminate();worker=null;ready=false;enabled=false;
    clearTimeout(timeout);reset();button.setAttribute('aria-pressed','false');announce(message);
  }
  function toggle(){
    if(enabled){stop();return;}
    try{worker=new Worker('src/instrument-worker.js');}catch{announce('El detector requiere un navegador con Web Workers.');return;}
    enabled=true;button.setAttribute('aria-pressed','true');
    announce('Preparando el detector local…');
    const failed=()=>stop('No se pudo cargar el detector. Pulsa el botón para reintentar.');
    timeout=setTimeout(failed,25000);
    worker.onerror=failed;
    worker.onmessage=({data})=>{
      if(data.error){failed();return;}
      if(data.ready){clearTimeout(timeout);ready=true;reset();return;}
      if(data.id!==serial)return;
      busy=false;
      const seen=new Set(data.heard.map(c=>c.label));
      for(const [label,item] of settings){
        if(!seen.has(label)){item.value*=0.52;if(item.value<item.min*0.65)settings.delete(label);}
      }
      for(const {label,score,min} of data.heard){
        const before=settings.get(label);
        settings.set(label,{value:before?0.55*before.value+0.45*score:0.85*score,min});
      }
      const labels=Array.from(settings).filter(([,c])=>c.value>=c.min*0.8)
        .sort((a,b)=>b[1].value-a[1].value).slice(0,6).map(([label])=>label);
      if(labels.length&&sampleTime!=null)onLabels?.(labels,sampleTime);
      announce(labels.length?'Posibles fuentes: '+labels.join(' · '):'Sin instrumentos o voces identificables en este instante.');
    };
    worker.postMessage({init:true});
  }
  button.addEventListener('click',toggle);
  return {reset,stop,feed(x,sampleRate,at){
    if(!enabled||!ready)return;
    chunks.push(x);length+=x.length;
    const size=Math.round(sampleRate*1.35);
    while(chunks.length>1&&length-chunks[0].length>=size)length-=chunks.shift().length;
    if(length<size||busy)return;
    const frame=new Float32Array(size);
    let written=0,drop=length-size;
    for(const chunk of chunks){
      const part=chunk.subarray(Math.min(drop,chunk.length));
      drop=Math.max(0,drop-chunk.length);
      frame.set(part,written);written+=part.length;
    }
    // Flujo de ventanas contiguas. Nunca queda una cola de inferencias atrasadas.
    chunks=[];length=0;busy=true;sampleTime=at;
    worker.postMessage({id:++serial,samples:frame,sampleRate},[frame.buffer]);
  }};
}
