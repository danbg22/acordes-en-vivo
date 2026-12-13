import {load,separate} from '../vendor/audio-mix/separate.mjs';

const assets=new URL('../vendor/audio-mix/',import.meta.url).href;
const rate=44100;
const names=['vocals','drums','bass','other'];
const sha256='98228931494151762a1c4ab1ec7899a894b1f81fd4a509921a9d2f9bacc50845';
let session=null;

async function open(){
  const response=await fetch(new URL('scnet/scnet.int8.onnx',assets));
  if(!response.ok)throw new Error('No se pudo cargar el modelo de separación.');
  const bytes=await response.arrayBuffer();
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==sha256)
    throw new Error('El modelo descargado está incompleto o dañado.');
  return load(bytes,{
    backend:'wasm',threads:1,wasmPaths:assets,
    sessionOptions:{enableCpuMemArena:false,enableMemPattern:false}
  });
}

self.onmessage=async ({data:{id,channels,first,length}})=>{
  try{
    session??=open();
    const retained=await session;
    const result=await separate(channels,{
      sampleRate:rate,model:'scnet',weights:assets,step:1,
      session:()=>({...retained,free(){}})
    });
    const out={};
    for(const name of names)out[name]=result.stems[name].map((track,c)=>{
      const chunk=track.slice(first,first+length);
      // Al escuchar las cuatro pistas, la suma conserva la mezcla original.
      if(name==='other')for(let i=0;i<chunk.length;i++)chunk[i]+=result.residual[c][first+i];
      return chunk;
    });
    self.postMessage({id,stems:out},Object.values(out).flat().map(track=>track.buffer));
  }catch(error){self.postMessage({id,error:error.message});}
};
