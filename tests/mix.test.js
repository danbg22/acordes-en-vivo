const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const test=require('node:test');
const source=fs.readFileSync(require.resolve('../src/practice-mix'),'utf8');
const context=vm.createContext({});
vm.runInContext(source,context);

test('se distingue el contenido incrustado de los enlaces directos',()=>{
  const detect=vm.runInContext('isYouTubeMedia',context);
  for(const url of ['https://youtube.com/watch?v=abc','https://youtu.be/abc','https://a.googlevideo.com/video','https://www.youtube-nocookie.com/embed/abc']){
    assert.equal(detect(new URL(url)),true);
  }
  assert.equal(detect(new URL('https://mi-banda.example/cancion.mp3')),false);
  assert.equal(detect(new URL('https://youtube.com.example/ensayo.webm')),false);
});

test('la ventana de separación deja contexto dentro del tamaño del modelo',()=>{
  const length=vm.runInContext('MIX_BLOCK+2*MIX_CONTEXT',context);
  assert.ok(length<=44100*11);
  assert.ok(length>44100*9);
});
