// Oído neuronal: Basic Pitch (Spotify, licencia Apache 2.0) convierte el audio en probabilidades de notas
// (88 teclas del piano, ~86 veces por segundo). Se combina con el cromagrama clásico para reconocer acordes.
// Se descarga sólo la primera vez que hace falta (~2,5 MB) y luego queda en la caché del navegador.
const EAR_SR=22050,EAR_FPS=22050/256,EAR_MIX=0.6;
const Ear={ready:null,bp:null,
  load(){if(this.ready)return this.ready;
    this.ready=new Promise((res,rej)=>{const s=document.createElement('script');s.src='vendor/basic-pitch.bundle.js';s.onload=res;s.onerror=rej;document.head.appendChild(s);})
      .then(async()=>{const {tf,BasicPitch}=window.BPLib;try{await tf.setBackend('webgl');}catch(e){await tf.setBackend('cpu');}await tf.ready();
        this.bp=new BasicPitch(tf.loadGraphModel('vendor/basic-pitch-model/model.json'));})
      .catch(e=>{console.warn('Oído neuronal no disponible; sigo con el método clásico',e);this.bp=null;});
    return this.ready;},
  // x: audio mono a 22050 Hz. Devuelve {post, on, fps} o null si la red no está disponible.
  // Si en este equipo la red va más lenta que la música, en vivo se desactiva y queda el método clásico.
  async notes(x,onPct,force){await this.load();if(!this.bp||(this.slow&&!force))return null;const fr=[],on=[],t0=performance.now();
    try{await this.bp.evaluateModel(x,(f,o)=>{for(const r of f)fr.push(r);if(o)for(const r of o)on.push(r);},p=>onPct&&onPct(p));}catch(e){console.warn(e);return null;}
    const speed=(x.length/EAR_SR)/((performance.now()-t0)/1000);if(this.warm&&x.length>EAR_SR*4&&speed<1.5){this.slow=true;console.warn('Oído neuronal lento en este equipo (x'+speed.toFixed(1)+')');}
    this.warm=true; // la primera vez incluye preparar la tarjeta gráfica: no cuenta para medir la velocidad
    const post=new Float32Array(fr.length*88);fr.forEach((f,i)=>post.set(f,i*88));
    // on = probabilidad de que una nota EMPIECE en ese instante (ataques): ayuda a ubicar el cambio de acorde
    const onp=on.length===fr.length?new Float32Array(on.length*88):null;if(onp)on.forEach((f,i)=>onp.set(f,i*88));return {post,on:onp,fps:EAR_FPS};}
};
const half=x=>{const y=new Float32Array(x.length>>1);for(let i=0;i<y.length;i++)y[i]=(x[2*i]+x[2*i+1])/2;return y;};
