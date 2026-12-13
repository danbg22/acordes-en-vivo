// Acordes compartidos: una base de datos en la nube (Supabase) guarda los acordes de cada video de YouTube,
// para que una canción que alguien ya escuchó (y corrigió) le salga a cualquiera, en cualquier equipo, sin micrófono.
// Sólo se guardan acordes, tiempos y pulsos; nunca audio. Cada navegador recibe una identidad anónima (sin correo)
// y sólo puede crear o cambiar SU versión de cada video (reglas en supabase/esquema.sql).
const Cloud=(()=>{
  const CFG=window.APP_CONFIG||{},URL_=(CFG.supabaseUrl||'').replace(/\/+$/,''),KEY=CFG.supabaseKey||'';
  const on=!!(URL_&&KEY);
  const ls={get:k=>{try{return localStorage.getItem(k);}catch(e){return null;}},set:(k,v)=>{try{localStorage.setItem(k,v);}catch(e){}},del:k=>{try{localStorage.removeItem(k);}catch(e){}}};
  const share=()=>ls.get('acv-share')!=='0';
  // ---- Identidad anónima (Supabase Auth): se pide una vez y se renueva sola
  let auth=null;try{auth=JSON.parse(ls.get('acv-sb-auth')||'null');}catch(e){}
  async function authReq(path,body){const r=await fetch(URL_+'/auth/v1/'+path,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const j=await r.json().catch(()=>({}));if(!r.ok||!j.access_token)throw new Error(j.msg||j.error_description||j.message||('auth '+r.status));
    auth={at:j.access_token,rt:j.refresh_token,exp:Date.now()/1000+(j.expires_in||3600),uid:j.user&&j.user.id};ls.set('acv-sb-auth',JSON.stringify(auth));return auth;}
  async function session(){
    if(auth&&auth.exp-60>Date.now()/1000)return auth;
    if(auth&&auth.rt){try{return await authReq('token?grant_type=refresh_token',{refresh_token:auth.rt});}catch(e){}}
    return authReq('signup',{}); // registro anónimo
  }
  // ---- Validar lo que llega de la nube (puede venir de cualquiera)
  const num=(v,a,b)=>typeof v==='number'&&isFinite(v)&&v>=a&&v<=b;
  const nQ=()=>typeof QUAL!=='undefined'?QUAL.length:30;
  function clean(d){if(!d||!Array.isArray(d.segs))return null;
    const segs=d.segs.slice(0,4000).filter(g=>g&&num(g.s,0,7200)&&num(g.e,0,7200)&&g.e>g.s&&Number.isInteger(g.r)&&g.r>=-1&&g.r<12&&Number.isInteger(g.q)&&g.q>=-1&&g.q<nQ()&&(g.r>=0||g.q<0))
      .map(g=>({s:+g.s.toFixed(3),e:+g.e.toFixed(3),r:g.r,q:g.q,src:g.src==='user'?'user':'beat'})).sort((a,b)=>a.s-b.s);
    if(!segs.length)return null;
    const beats=Array.isArray(d.beats)?d.beats.slice(0,20000).filter(b=>num(b,0,7200)).sort((a,b)=>a-b):[];
    const key=d.key&&Number.isInteger(d.key.tonic)&&d.key.tonic>=0&&d.key.tonic<12&&(d.key.mode==='mayor'||d.key.mode==='menor')?{tonic:d.key.tonic,mode:d.key.mode,score:num(d.key.score,-1,1)?d.key.score:0.5}:null;
    return {segs,beats,bpm:num(d.bpm,30,300)?d.bpm:undefined,key};}
  const cover=s=>(s.segs||[]).reduce((a,g)=>a+(g.q>=0?g.e-g.s:0),0);
  const nUser=s=>(s.segs||[]).filter(g=>g.src==='user').length;
  // ---- Leer: la mejor versión de un video (más correcciones a mano, luego más canción cubierta, luego la más reciente)
  async function fetchSong(vid){if(!on||!/^[\w-]{11}$/.test(vid))return null;
    const q=`video_id=eq.${vid}&select=autor,datos,n_user,cubre,actualizado&order=n_user.desc,cubre.desc,actualizado.desc&limit=3`;
    const r=await fetch(`${URL_}/rest/v1/acordes?${q}`,{headers:{apikey:KEY}});if(!r.ok)throw new Error('nube '+r.status);
    const rows=await r.json();for(const row of rows){const d=clean(row.datos);if(d)return {...d,autor:row.autor,mine:!!(auth&&row.autor===auth.uid),at:row.actualizado,n_user:row.n_user,cubre:row.cubre};}return null;}
  // ---- Subir mi versión (agrupado: como mucho cada 30 s mientras escuchas; 3 s después de parar o corregir)
  const pend=new Map();let tmr=null,last=0,busy=false;
  function queue(vid,song,soon){if(!on||!share()||!vid||vid==='demo'||!song||!song.dirty)return;if(cover(song)<20&&!nUser(song))return;
    pend.set(vid,song);clearTimeout(tmr);const wait=soon?3000:Math.max(3000,30000-(Date.now()-last));tmr=setTimeout(flush,wait);}
  async function flush(){if(busy){tmr=setTimeout(flush,3000);return;}busy=true;
    try{for(const [vid,song] of [...pend]){pend.delete(vid);const ver=song.ver;
      const datos={v:1,segs:song.segs.map(g=>({s:+g.s.toFixed(3),e:+g.e.toFixed(3),r:g.r,q:g.q,src:g.src==='user'?'user':'beat'})),
        beats:(song.beats||[]).map(b=>+b.toFixed(3)),bpm:song.bpm?+song.bpm.toFixed(2):undefined,key:song.key?{tonic:song.key.tonic,mode:song.key.mode,score:song.key.score}:undefined};
      const a=await session();
      const r=await fetch(`${URL_}/rest/v1/acordes?on_conflict=video_id,autor`,{method:'POST',
        headers:{apikey:KEY,Authorization:'Bearer '+a.at,'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'},
        body:JSON.stringify({video_id:vid,autor:a.uid,datos,n_user:Math.min(2000,nUser(song)),cubre:Math.min(7200,Math.round(cover(song)))})});
      if(!r.ok){const t=await r.text();throw new Error('subir '+r.status+' '+t.slice(0,200));}
      if(song.ver===ver)song.dirty=false;last=Date.now();document.dispatchEvent(new CustomEvent('acv-cloud',{detail:{vid,up:true}}));}}
    catch(e){console.warn('No se pudieron compartir los acordes',e);}finally{busy=false;}}
  return {on,share,setShare:v=>ls.set('acv-share',v?'1':'0'),fetchSong,queue,flush,cover,nUser,uid:()=>auth&&auth.uid,_session:session};
})();
