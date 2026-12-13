const STEM_CACHE_VERSION='scnet-e71bcdb-pcm16-stereo-44100-9s-v1';

async function recordingDigest(bytes){
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

async function openStemCache(digest){
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('acordes-pistas',1);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('La biblioteca de pistas está ocupada por otra pestaña.'));
    request.onsuccess=()=>resolve(request.result);
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('audio');
      request.result.createObjectStore('labels');
    };
  });
  const recording=STEM_CACHE_VERSION+':'+digest;
  const range=IDBKeyRange.bound([recording,0],[recording,Number.MAX_SAFE_INTEGER]);

  function work(names,mode,operation){
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(names,mode),requests=operation(tx);
      tx.oncomplete=()=>resolve(requests.map(r=>r.result));
      tx.onabort=()=>reject(tx.error||new Error('Se canceló el acceso a las pistas.'));
    });
  }
  return {
    async inventory(){
      const [keys,labels]=await work(['audio','labels'],'readonly',tx=>[
        tx.objectStore('audio').getAllKeys(range),tx.objectStore('labels').getAll(range)
      ]);
      return {indexes:keys.map(key=>key[1]),labels};
    },
    async read(index){
      const [data]=await work(['audio'],'readonly',tx=>[tx.objectStore('audio').get([recording,index])]);
      return data;
    },
    async save(index,tracks,labels){
      await work(['audio','labels'],'readwrite',tx=>[
        tx.objectStore('audio').put(tracks,[recording,index]),
        tx.objectStore('labels').put({index,labels},[recording,index])
      ]);
    },
    async clear(){
      await work(['audio','labels'],'readwrite',tx=>[
        tx.objectStore('audio').delete(range),tx.objectStore('labels').delete(range)
      ]);
    },
    close(){db.close();}
  };
}

function packStem(channels){
  const [left,right]=channels;
  const bytes=new ArrayBuffer(left.length*4),view=new DataView(bytes);
  const pcm=x=>Math.round(Math.max(-1,Math.min(1,x))*(x<0?32768:32767));
  for(let i=0;i<left.length;i++){
    view.setInt16(i*4,pcm(left[i]),true);
    view.setInt16(i*4+2,pcm(right[i]),true);
  }
  return bytes;
}

function unpackStem(bytes,expectedFrames){
  if(!bytes||bytes.byteLength!==expectedFrames*4)throw new Error('Pista incompleta en el navegador.');
  const view=new DataView(bytes),left=new Float32Array(expectedFrames),right=new Float32Array(expectedFrames);
  const sample=x=>x/(x<0?32768:32767);
  for(let i=0;i<expectedFrames;i++){
    left[i]=sample(view.getInt16(i*4,true));right[i]=sample(view.getInt16(i*4+2,true));
  }
  return [left,right];
}

function stereoWavHeader(frames,rate){
  const payload=frames*4;
  if(payload>0xffffffff-36)throw new Error('El archivo supera el tamaño de un WAV estándar.');
  const bytes=new ArrayBuffer(44),view=new DataView(bytes);
  const text=(offset,value)=>{for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i));};
  text(0,'RIFF');view.setUint32(4,payload+36,true);text(8,'WAVE');text(12,'fmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,2,true);
  view.setUint32(24,rate,true);view.setUint32(28,rate*4,true);view.setUint16(32,4,true);
  view.setUint16(34,16,true);text(36,'data');view.setUint32(40,payload,true);
  return bytes;
}
