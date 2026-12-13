const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const test=require('node:test');
const context=vm.createContext({crypto:require('node:crypto').webcrypto});
vm.runInContext(fs.readFileSync(require.resolve('../src/mix-storage'),'utf8'),context);
const get=name=>vm.runInContext(name,context);

test('la identidad de pistas depende de los bytes de la grabación',async ()=>{
  const hash=get('recordingDigest');
  assert.equal(await hash(Uint8Array.of(3,2,1)),await hash(Uint8Array.of(3,2,1)));
  assert.notEqual(await hash(Uint8Array.of(3,2,1)),await hash(Uint8Array.of(1,2,3)));
});

test('cada pista conserva estéreo, orden, extremos y longitud al guardarse',()=>{
  const pack=get('packStem'),unpack=get('unpackStem');
  const left=Float32Array.of(-1,0.25,0),right=Float32Array.of(1,-0.5,0.0625);
  const data=pack([left,right]);
  assert.equal(data.byteLength,12);
  const out=unpack(data,3);
  for(let i=0;i<3;i++){
    assert.ok(Math.abs(out[0][i]-left[i])<0.0001);
    assert.ok(Math.abs(out[1][i]-right[i])<0.0001);
  }
  assert.throws(()=>unpack(data,4),/Pista incompleta/);
});

test('el encabezado WAV describe el tamaño completo de una pista estéreo',()=>{
  const raw=get('stereoWavHeader')(44100,44100),data=Buffer.from(raw);
  assert.equal(data.toString('ascii',0,4),'RIFF');
  assert.equal(data.toString('ascii',36,40),'data');
  assert.equal(data.readUInt16LE(22),2);
  assert.equal(data.readUInt32LE(24),44100);
  assert.equal(data.readUInt32LE(40),44100*4);
});
