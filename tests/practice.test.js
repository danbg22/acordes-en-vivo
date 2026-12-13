const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const Core=require('../src/core');

const fields=new Map();
const node=id=>{
  if(!fields.has(id))fields.set(id,{value:'',addEventListener(){}});
  return fields.get(id);
};
const storage=new Map();
const context=vm.createContext({
  document:{querySelector:node,addEventListener(){}},
  localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
  setTimeout,URL,Blob
});
for(const file of ['core','instruments','practice','arrangement']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',file+'.js'),'utf8'),context,{filename:file+'.js'});
}
const script=s=>JSON.parse(vm.runInContext('JSON.stringify('+s+')',context));

test('la edición breve sobrevive a un repaso y a los niveles simplificados',()=>{
  const edits=script(`(()=>{
    const user={s:1,e:1.2,r:7,q:3,src:'user'};
    const raw=[{s:0,e:2,r:0,q:0,src:'beat'}];
    const rebuilt=combineEdits(putSpans(raw,0,2,[{s:0,e:2,r:2,q:1,src:'beat'}]),[user]);
    const view=simplifySegs(rebuilt.map(g=>({start:g.s,end:g.e,root:g.r,q:g.q,user:g.src==='user'})),1,true);
    return view;
  })()`);
  assert.deepEqual(edits.find(g=>g.user),{start:1,end:1.2,root:7,q:3,user:true});
  assert.equal(edits[0].end,1);
  assert.equal(edits.at(-1).start,1.2);
});

test('la rejilla distingue huecos, silencio y cambios de medio pulso',()=>{
  const cells=script(`makeCells([
    {start:1.8,end:2,root:0,q:0},
    {start:2,end:2.2,root:5,q:0},
    {start:2.2,end:3,root:-1,q:-1}
  ],[0,0.5,1,1.5,2,2.5],3)`);
  assert.equal(cells[0].g,null);
  assert.equal(cells.find(g=>g.s===1.8).g.root,0);
  assert.equal(cells.find(g=>g.s===2).g.root,5);
  assert.equal(cells.find(g=>g.s===2.2).g.q,-1);
});

test('el lector recupera JSON inválido y migra correcciones de historiales anteriores',()=>{
  storage.set('bad','{inválido');assert.deepEqual(script("readStoredSong('bad').segs"),[]);
  storage.set('old',JSON.stringify({segs:[{s:1,e:1.19,r:0,q:3,src:'user'},{s:0,e:1,r:7,q:0,src:'beat'}]}));
  assert.equal(script("readStoredSong('old').edits[0].q"),3);
  assert.equal(script("readStoredSong('old').auto.length"),1);
});

test('LRC conserva varios marcadores y las letras se ordenan por tiempo',()=>{
  assert.deepEqual(script("parseLyrics("+JSON.stringify("[00:03.10][00:01.20] Letra\n[ti:Demo]")+")"),[{t:1.2,text:'Letra'},{t:3.1,text:'Letra'}]);
});

test('la comparación detecta el cambio de tono y un acorde insertado',()=>{
  const result=script(`compareCharts(
    {segs:[{s:0,r:0,q:0},{s:1,r:7,q:0},{s:2,r:9,q:1},{s:3,r:5,q:0}]},
    {segs:[{s:0,r:2,q:0},{s:1,r:9,q:0},{s:2,r:11,q:1},{s:3,r:0,q:1},{s:4,r:7,q:0}]}
  )`);
  assert.equal(result.shift,2);
  assert.equal(result.pairs.filter(p=>p.same).length,4);
  assert.equal(result.pairs.filter(p=>!p.a&&p.b).length,1);
});

test('el silencio conserva N.C. y no obtiene tonalidad ni pulso fiables',async ()=>{
  const result=await Core.analyze(new Float32Array(2*11025),11025);
  assert.equal(result.key.reliable,false);
  assert.equal(result.pulseReliable,false);
  assert.ok(result.segs.every(g=>g.q<0));
  const c={tonic:0,mode:'mayor'};
  assert.equal(Core.isDiatonic(c,0,Core.QI['7']),false);
  assert.equal(Core.isDiatonic(c,7,Core.QI['7']),true);
});

test('exportar el cifrado a MIDI genera una pista estándar',()=>{
  const octets=script("Array.from(midiChart({bpm:100,segs:[{s:0,e:1,r:0,q:0}]}))");
  assert.equal(Buffer.from(octets.slice(0,4)).toString(),'MThd');
  assert.equal(Buffer.from(octets.slice(14,18)).toString(),'MTrk');
  assert.deepEqual(octets.slice(-4),[0,255,47,0]);
});

test('la métrica temporal penaliza cambios omitidos o sobrantes',()=>{
  const score=require('../tools/bench/boundaries')([1,1.07,2],[1.04,2.01,3],0.1);
  assert.equal(score.missed,1);
  assert.equal(score.extra,1);
  assert.equal(score.recall,2/3);
  assert.equal(require('../tools/bench/boundaries')([1],[],0.25).recall,0);
});

test('LRC avanzado conserva tiempos por palabra y permite guías separadas',()=>{
  const input='[00:12.50]<00:12.50>Primera <00:13.20>frase';
  assert.deepEqual(script('parseLyrics('+JSON.stringify(input)+')'),[
    {t:12.5,text:'Primera frase',words:[{t:12.5,text:'Primera '},{t:13.2,text:'frase'}]}
  ]);
  const chart={title:'Prueba',bpm:96,meter:'4/4',segs:[{s:0,e:1,r:0,q:0}]};
  const guitar=script('bandGuide('+JSON.stringify(chart)+',"guitar")');
  const bass=script('bandGuide('+JSON.stringify(chart)+',"bass")');
  assert.match(guitar,/Guitarra rítmica: C/);assert.doesNotMatch(guitar,/Bajo:/);
  assert.match(bass,/Bajo: C al entrar/);
});
