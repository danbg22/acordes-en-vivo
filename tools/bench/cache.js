// Cachea salidas de Basic Pitch (notas y ataques) para cada wav, con y sin ruido
const fs=require('fs');const tf=require('@tensorflow/tfjs-node');const {BasicPitch}=require('@spotify/basic-pitch');
const src=fs.readFileSync(__dirname+'/bench.js','utf8');eval(src.slice(src.indexOf('function readWav'),src.indexOf('const parse')));
const dir=process.argv[2]||'bench';const meta=JSON.parse(fs.readFileSync(dir+'/truth.json'));fs.mkdirSync('cache',{recursive:true});
(async()=>{const bp=new BasicPitch(tf.loadGraphModel('file://'+require.resolve('@spotify/basic-pitch/model/model.json')));
for(const noise of [0,0.08])for(const m of meta){const out=`cache/${dir}_${m.name}_n${noise}`;if(fs.existsSync(out+'.y'))continue;
 const {x}=readWav(m.wav);let s=1;const rnd=()=>{s=(s*16807)%2147483647;return s/2147483647-0.5;};if(noise)for(let i=0;i<x.length;i++)x[i]+=noise*rnd();
 const y=new Float32Array(x.length>>1);for(let i=0;i<y.length;i++)y[i]=(x[2*i]+x[2*i+1])/2;
 const fr=[],on=[];await bp.evaluateModel(x,(f,o)=>{fr.push(...f);on.push(...o);},()=>{});
 const P=new Float32Array(fr.length*88),O=new Float32Array(on.length*88);fr.forEach((f,i)=>P.set(f,i*88));on.forEach((f,i)=>O.set(f,i*88));
 fs.writeFileSync(out+'.y',Buffer.from(y.buffer));fs.writeFileSync(out+'.post',Buffer.from(P.buffer));fs.writeFileSync(out+'.on',Buffer.from(O.buffer));console.log(out);}})();
