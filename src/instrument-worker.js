const assets=new URL('../vendor/audio-instruments/',self.location.href);
let model;

// Etiquetas AudioSet concretas. Evitamos inferir un instrumento por el género.
const families=[
  ['Voz cantada',[24,26,27,28,29,30],0.22],
  ['Coro posible',[25],0.29],
  ['Bajo',[137,189],0.14],
  ['Guitarra eléctrica',[136,139,140],0.19],
  ['Guitarra acústica',[138],0.13],
  ['Guitarra',[135,141],0.14],
  ['Ukelele',[146],0.21],
  ['Piano',[148,149],0.13],
  ['Teclado u órgano',[147,150,151,152,154,155],0.22],
  ['Sintetizador',[153],0.23],
  ['Batería',[157,158,159,160,161,162,163,166,167],0.20],
  ['Percusión',[156,164,165,168,169,170,171,172,173,174,175,176,177,178],0.23],
  ['Cuerdas frotadas',[184,185,186,187,188],0.23],
  ['Vientos',[180,181,182,183,190,191,192,193,203,205],0.24],
  ['Otros instrumentos',[142,143,144,145,194,204],0.28]
];

async function openModel(){
  const {AudioClassifier,FilesetResolver}=await import(new URL('audio_bundle.mjs',assets).href);
  const files=await FilesetResolver.forAudioTasks(new URL('wasm',assets).href);
  return AudioClassifier.createFromOptions(files,{baseOptions:{modelAssetPath:new URL('yamnet.tflite',assets).href},maxResults:-1});
}
self.onmessage=async ({data})=>{
  try{
    if(!model)model=openModel();
    const classifier=await model;
    if(data.init){self.postMessage({ready:true});return;}
    const {id,samples,sampleRate}=data,scores=new Map();
    let energy=0,loEnergy=0,lo=0;
    const lowPass=1-Math.exp(-2*Math.PI*165/sampleRate);
    for(const v of samples){
      lo+=lowPass*(v-lo);
      energy+=v*v;loEnergy+=lo*lo;
    }
    const rms=Math.sqrt(energy/samples.length);
    if(rms>0.002){
      // Las señales de micrófono y las pestañas llegan con ganancias muy distintas.
      const gain=Math.min(12,0.09/rms);
      for(let i=0;i<samples.length;i++)samples[i]=Math.max(-1,Math.min(1,samples[i]*gain));
      for(const result of classifier.classify(samples,sampleRate)){
        for(const head of result.classifications){
          for(const c of head.categories)scores.set(c.index,Math.max(scores.get(c.index)||0,c.score));
        }
      }
    }
    // Sólo reforzamos la etiqueta de bajo si también hay energía grave dominante.
    const low=Math.sqrt(loEnergy/Math.max(energy,1e-7));
    const musical=(scores.get(132)||0)>=0.55;
    const strongPercussion=Math.max(scores.get(156)||0,scores.get(157)||0,scores.get(163)||0)>=0.34;
    const bassHint=musical&&low>=0.69&&!strongPercussion;
    let heard=families.map(([label,ids,min])=>{
      const score=Math.max(...ids.map(i=>scores.get(i)||0));
      if(label==='Bajo'&&bassHint&&score>=0.018&&score<min)return {label:'Bajo probable',score,min:0.018};
      return {label,score,min};
    }).filter(c=>c.score>=c.min).sort((a,b)=>b.score-a.score);
    if(low>=0.69&&heard.some(({label})=>label.startsWith('Bajo')))
      heard=heard.filter(c=>c.label!=='Piano'||c.score>=0.32);
    if(heard.some(({label})=>label.startsWith('Guitarra ')))heard=heard.filter(({label})=>label!=='Guitarra');
    self.postMessage({id,heard:heard.slice(0,7)});
  }catch(error){self.postMessage({id:data.id,error:error.message||'Falló el reconocimiento de instrumentos.'});}
};
